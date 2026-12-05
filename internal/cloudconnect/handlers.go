package cloudconnect

import (
        "context"
        "encoding/json"
        "errors"
        "fmt"
        "net"
        "net/http"
        "strings"
        "sync"
        "time"

        "github.com/gorilla/websocket"

        "github.com/cloudcode-oss/cloudcode-desktop/internal/config"
        "github.com/cloudcode-oss/cloudcode-desktop/internal/logs"
        "github.com/cloudcode-oss/cloudcode-desktop/internal/mcp"
)

// handleHealth serves a public unauthenticated health probe.
func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
        s.mu.RLock()
        running := s.running
        port := s.boundPort
        version := s.version
        s.mu.RUnlock()
        if !running {
                port = s.port
        }
        writeHTTPJSON(w, http.StatusOK, map[string]any{
                "running": running,
                "port":    port,
                "version": version,
                "service": "cloudconnect",
        })
}

// handleRoot serves the embedded responsive CloudConnect remote UI.
func (s *Server) handleRoot(w http.ResponseWriter, r *http.Request) {
        if r.URL.Path != "/" && r.URL.Path != "/index.html" {
                writeHTTPJSON(w, http.StatusNotFound, map[string]any{"error": "not found"})
                return
        }
        page := remoteUIHTML()
        if len(page) == 0 {
                writeHTTPJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "remote UI unavailable"})
                return
        }
        w.Header().Set("Content-Type", "text/html; charset=utf-8")
        w.Header().Set("Cache-Control", "no-store")
        w.Header().Set("X-Content-Type-Options", "nosniff")
        _, _ = w.Write(page)
}

// Attach the log helpers used across the package.
func (s *Server) logInfo(source, msg string) {
        if s.logger != nil {
                s.logger.Info(source, msg)
        }
}

func (s *Server) logWarn(source, msg string) {
        if s.logger != nil {
                s.logger.Warn(source, msg)
        }
}

func (s *Server) logError(source, msg string) {
        if s.logger != nil {
                s.logger.Error(source, msg)
        }
}

// handleWS upgrades remote clients after validating their one-time pairing
// token or persistent session token.
func (s *Server) handleWS(w http.ResponseWriter, r *http.Request) {
        token := strings.TrimSpace(r.URL.Query().Get("token"))
        if token == "" {
                writeHTTPJSON(w, http.StatusUnauthorized, map[string]any{"error": "pairing token is required"})
                return
        }

        s.mu.Lock()
        if !s.running {
                s.mu.Unlock()
                writeHTTPJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "CloudConnect server is stopping"})
                return
        }

        // Auth resolution: session token first, then one-time pairing token.
        sessionDevice, hasSession := s.sessions[token]
        var pendingPairing *pairingSession
        if !hasSession {
                p := s.pairing
                if p == nil || p.consumed || p.token != token || time.Now().After(p.expiresAt) {
                        s.mu.Unlock()
                        writeHTTPJSON(w, http.StatusUnauthorized, map[string]any{"error": "invalid or expired pairing token"})
                        return
                }
                pendingPairing = p
        }
        s.mu.Unlock()

        conn, err := s.upgrader.Upgrade(w, r, nil)
        if err != nil {
                s.logWarn("cloudconnect", fmt.Sprintf("websocket upgrade rejected: %v", err))
                return
        }

        connCtx, cancel := context.WithCancel(context.Background())
        client := &remoteClient{
                ws:          &wsClient{conn: conn},
                cancel:      cancel,
                awaitingPIN: pendingPairing,
                userAgent:   r.UserAgent(),
        }
        if hasSession {
                s.attachSession(client, token, sessionDevice)
        }
        conn.SetReadLimit(wsReadLimit)

        s.mu.Lock()
        if !s.running {
                s.mu.Unlock()
                client.ws.close()
                cancel()
                return
        }
        s.remotes[client] = struct{}{}
        s.mu.Unlock()

        // Initial envelope: either request the PIN (one-time token flow) or a
        // direct hello for an already-paired session.
        if client.awaitingPIN != nil {
                s.mu.RLock()
                expires := client.awaitingPIN.expiresAt.Unix()
                s.mu.RUnlock()
                _ = client.ws.writeJSON(remoteWSResponse{Type: "pairing_required", OK: true, Data: map[string]any{
                        "expiresAt": expires,
                        "hint":      "Enter the 6-digit PIN shown on the CloudCode desktop app",
                }})
        } else {
                s.sendHello(client)
                s.markDeviceSeen(client)
                s.emitDevices()
        }

        defer func() {
                cancel()
                var disconnected DeviceInfo
                var hadDevice bool
                s.mu.Lock()
                if _, ok := s.remotes[client]; ok {
                        delete(s.remotes, client)
                }
                if client.device != nil {
                        if dev, ok := s.devices[client.device.ID]; ok {
                                dev.Connected = false
                                disconnected = cloneDevice(dev)
                                hadDevice = true
                        }
                }
                s.mu.Unlock()
                client.ws.close()
                if hadDevice {
                        s.emitEvent("cloudconnect:device", map[string]any{"event": "disconnected", "device": disconnected})
                        s.emitDevices()
                }
        }()

        const maxConcurrent = 4
        sem := make(chan struct{}, maxConcurrent)
        var wg sync.WaitGroup
        for {
                msgType, payload, err := conn.ReadMessage()
                if err != nil {
                        break
                }
                if msgType != websocket.TextMessage && msgType != websocket.BinaryMessage {
                        continue
                }
                select {
                case sem <- struct{}{}:
                case <-connCtx.Done():
                        goto drain
                }
                wg.Add(1)
                go func(raw []byte) {
                        defer wg.Done()
                        defer func() { <-sem }()
                        resp := s.dispatchRemoteMessage(connCtx, client, raw)
                        if resp.Type != "" {
                                if writeErr := client.ws.writeJSON(resp); writeErr != nil {
                                        s.logWarn("cloudconnect", fmt.Sprintf("write response error: %v", writeErr))
                                }
                                // Pairing completes only after the paired envelope is on the wire;
                                // hello and device fan-out follow it.
                                if resp.Type == "paired" {
                                        s.sendHello(client)
                                        s.emitDevices()
                                }
                        }
                }(append([]byte(nil), payload...))
        }
drain:
        cancel()
        wg.Wait()
}

// dispatchRemoteMessage routes one JSON envelope from a remote client.
func (s *Server) dispatchRemoteMessage(ctx context.Context, client *remoteClient, raw []byte) remoteWSResponse {
        var req remoteWSRequest
        if err := json.Unmarshal(raw, &req); err != nil {
                return remoteWSResponse{Type: "error", OK: false, Error: fmt.Sprintf("invalid JSON message: %v", err)}
        }
        op := firstNonEmpty(req.Type, req.Method)
        op = strings.ToLower(strings.TrimSpace(op))

        // The PIN confirmation is the only op allowed before pairing completes.
        if client.awaitingPIN != nil {
                if op != "pin" {
                        return remoteWSResponse{ID: req.ID, Type: "error", OK: false, Error: "pairing PIN required before any other request"}
                }
                return s.handleRemotePIN(req, client)
        }

        switch op {
        case "ping":
                return remoteWSResponse{ID: req.ID, Type: "pong", OK: true, Data: map[string]any{"ts": time.Now().UTC().Format(time.RFC3339Nano)}}

        case "hello":
                s.sendHello(client)
                return remoteWSResponse{Type: ""}

        case "status":
                snap := s.safeSnapshot()
                return remoteWSResponse{ID: req.ID, Type: "status", OK: true, Data: snap}

        case "logs":
                limit := 200
                if v, ok := intFromMap(req.Params, "limit"); ok && v > 0 && v <= 2000 {
                        limit = v
                }
                entries := s.safeLogs(limit)
                return remoteWSResponse{ID: req.ID, Type: "logs", OK: true, Data: entries}

        case "servers/list":
                tools := s.safeListTools()
                servers := map[string]int{}
                for _, t := range tools {
                        servers[t.Server]++
                }
                list := make([]map[string]any, 0, len(servers))
                for name, count := range servers {
                        list = append(list, map[string]any{"name": name, "tools": count})
                }
                return remoteWSResponse{ID: req.ID, Type: "servers/list", OK: true, Data: list}

        case "tools/list":
                return remoteWSResponse{ID: req.ID, Type: "tools/list", OK: true, Data: s.safeListTools()}

        case "prompt":
                text := strings.TrimSpace(stringFromMap(req.Params, "text"))
                if text == "" {
                        return remoteWSResponse{ID: req.ID, Type: "prompt", OK: false, Error: "prompt text is required"}
                }
                if len(text) > 24000 {
                        return remoteWSResponse{ID: req.ID, Type: "prompt", OK: false, Error: "prompt too long (max 24000 chars)"}
                }
                payload := map[string]any{
                        "text":   text,
                        "device": client.deviceName(),
                        "ts":     time.Now().Unix(),
                }
                s.broadcastToExtension("cloudconnect:remote_prompt", payload)
                s.emitEvent("cloudconnect:remote_prompt", payload)
                s.pushEvent("prompt_sent", map[string]any{"queued": true})
                s.logInfo("cloudconnect", fmt.Sprintf("remote prompt from %s (%d chars)", client.deviceName(), len(text)))
                return remoteWSResponse{ID: req.ID, Type: "prompt", OK: true, Data: map[string]any{"queued": true}}

        case "clipboard/push":
                // Universal Clipboard: text copied on a paired phone/second
                // laptop lands in CloudCode with a 1-tap "Paste to CloudCode /
                // Studio" affordance (broadcast to every extension tab + UI).
                text := stringFromMap(req.Params, "text")
                target := strings.ToLower(strings.TrimSpace(stringFromMap(req.Params, "target")))
                if target != "studio" && target != "cloudcode" {
                        target = "cloudcode"
                }
                if strings.TrimSpace(text) == "" {
                        return remoteWSResponse{ID: req.ID, Type: "clipboard/push", OK: false, Error: "clipboard text is required"}
                }
                if len(text) > 60000 {
                        return remoteWSResponse{ID: req.ID, Type: "clipboard/push", OK: false, Error: "clipboard too long (max 60000 chars)"}
                }
                clipPayload := map[string]any{
                        "text":   text,
                        "target": target,
                        "device": client.deviceName(),
                        "ts":     time.Now().Unix(),
                }
                s.broadcastToExtension("cloudconnect:clipboard", clipPayload)
                s.emitEvent("cloudconnect:clipboard", clipPayload)
                s.pushEvent("clipboard_received", map[string]any{"chars": len(text), "target": target})
                s.logInfo("cloudconnect", fmt.Sprintf("universal clipboard from %s (%d chars → %s)", client.deviceName(), len(text), target))
                return remoteWSResponse{ID: req.ID, Type: "clipboard/push", OK: true, Data: map[string]any{"received": true, "target": target}}

        case "session/continue":
                // Instant Session Handoff: the remote device asks to land on the
                // live log stream + prompt box of the currently active session.
                snap := s.safeSnapshot()
                logs := s.safeLogs(60)
                s.broadcastToExtension("cloudconnect:session_continue", map[string]any{
                        "device": client.deviceName(),
                        "ts":     time.Now().Unix(),
                })
                s.logInfo("cloudconnect", fmt.Sprintf("session handoff requested from %s", client.deviceName()))
                return remoteWSResponse{ID: req.ID, Type: "session/continue", OK: true, Data: map[string]any{
                        "snapshot":  snap,
                        "logs":      logs,
                        "continued": true,
                }}

        case "approve":
                id := strings.TrimSpace(stringFromMap(req.Params, "id"))
                action := strings.ToLower(strings.TrimSpace(stringFromMap(req.Params, "action")))
                if id == "" {
                        return remoteWSResponse{ID: req.ID, Type: "approve", OK: false, Error: "approval id is required"}
                }
                if action != "run" && action != "skip" {
                        return remoteWSResponse{ID: req.ID, Type: "approve", OK: false, Error: `action must be "run" or "skip"`}
                }
                payload := map[string]any{"id": id, "action": action, "device": client.deviceName()}
                s.broadcastToExtension("cloudconnect:approval", payload)
                s.emitEvent("cloudconnect:approval", payload)
                s.logInfo("cloudconnect", fmt.Sprintf("remote %s for approval %s from %s", action, id, client.deviceName()))
                return remoteWSResponse{ID: req.ID, Type: "approve", OK: true, Data: map[string]any{"sent": true}}

        case "undo":
                reason := strings.TrimSpace(stringFromMap(req.Params, "reason"))
                if reason == "" {
                        reason = "requested from " + client.deviceName()
                }
                // 1. Tell every extension tab to clear its pending approvals.
                s.broadcastToExtension("cloudconnect:undo", map[string]any{"reason": reason})
                // 2. Roll the local vault back to the latest checkpoint when one exists.
                resultData := map[string]any{"cleared": true}
                if s.opts.LatestCheckpoint != nil {
                        if cpID, ok := s.opts.LatestCheckpoint(); ok {
                                if s.opts.CallTool != nil {
                                        res := s.opts.CallTool(ctx, "cloudcode-system", "checkpoint_load", map[string]any{"id": cpID})
                                        resultData["checkpoint"] = cpID
                                        resultData["ok"] = res.OK
                                        if !res.OK {
                                                resultData["error"] = res.Error
                                        }
                                }
                        } else {
                                resultData["checkpoint"] = ""
                        }
                }
                s.emitEvent("cloudconnect:undo", map[string]any{"reason": reason, "device": client.deviceName()})
                return remoteWSResponse{ID: req.ID, Type: "undo", OK: true, Data: resultData}

        case "theme":
                ap := s.currentAppearance()
                if theme := strings.TrimSpace(stringFromMap(req.Params, "theme")); theme != "" {
                        ap.Theme = theme
                }
                if glass := strings.TrimSpace(stringFromMap(req.Params, "glassMode")); glass != "" {
                        ap.GlassMode = glass
                }
                if accents, ok := stringSliceFromMap(req.Params, "accentColors"); ok {
                        ap.AccentColors = padTo3(accents)
                }
                if ap.Theme == "" || ap.GlassMode == "" {
                        return remoteWSResponse{ID: req.ID, Type: "theme", OK: false, Error: "theme and glassMode are required"}
                }
                if err := s.applyAppearance(ap); err != nil {
                        return remoteWSResponse{ID: req.ID, Type: "theme", OK: false, Error: err.Error()}
                }
                return remoteWSResponse{ID: req.ID, Type: "theme", OK: true, Data: ap}

        case "tool_call":
                serverName := strings.TrimSpace(stringFromMap(req.Params, "server"))
                toolName := strings.TrimSpace(stringFromMap(req.Params, "tool"))
                if toolName == "" {
                        return remoteWSResponse{ID: req.ID, Type: "tool_call", OK: false, Error: "tool is required"}
                }
                args, ok := mapFromMap(req.Params, "arguments")
                if !ok {
                        args, _ = mapFromMap(req.Params, "args")
                }
                if s.opts.CallTool == nil {
                        return remoteWSResponse{ID: req.ID, Type: "tool_call", OK: false, Error: "tool execution is not available"}
                }
                callCtx, cancel := context.WithTimeout(ctx, 60*time.Second)
                defer cancel()
                res := s.opts.CallTool(callCtx, serverName, toolName, args)
                return remoteWSResponse{ID: req.ID, Type: "tool_call", OK: res.OK, Data: res, Error: res.Error}

        default:
                return remoteWSResponse{ID: req.ID, Type: "error", OK: false, Error: fmt.Sprintf("unsupported message type %q", op)}
        }
}

// handleRemotePIN verifies the pairing PIN, promotes the one-time token to a
// persistent session, and registers the device.
func (s *Server) handleRemotePIN(req remoteWSRequest, client *remoteClient) remoteWSResponse {
        pin := strings.TrimSpace(stringFromMap(req.Params, "pin"))
        name := strings.TrimSpace(stringFromMap(req.Params, "name"))

        s.mu.Lock()
        p := s.pairing
        if p == nil || p.token != client.awaitingPIN.token || p.consumed {
                s.mu.Unlock()
                return remoteWSResponse{ID: req.ID, Type: "pin", OK: false, Error: "pairing expired; scan the QR code again"}
        }
        if time.Now().After(p.expiresAt) {
                s.mu.Unlock()
                return remoteWSResponse{ID: req.ID, Type: "pin", OK: false, Error: "pairing expired; scan the QR code again"}
        }
        if pin != p.pin {
                p.attempts++
                remaining := maxPINAttempts - p.attempts
                if remaining <= 0 {
                        p.consumed = true
                        s.mu.Unlock()
                        client.cancel()
                        s.logWarn("cloudconnect", "pairing invalidated after too many wrong PIN attempts")
                        return remoteWSResponse{ID: req.ID, Type: "pin", OK: false, Error: "too many wrong PIN attempts; generate a new pairing"}
                }
                s.mu.Unlock()
                return remoteWSResponse{ID: req.ID, Type: "pin", OK: false, Error: fmt.Sprintf("wrong PIN (%d attempts left)", remaining)}
        }

        // PIN matches: consume the one-time token and issue a session.
        p.consumed = true
        sessionToken, err := randomToken(32)
        if err != nil {
                s.mu.Unlock()
                return remoteWSResponse{ID: req.ID, Type: "pin", OK: false, Error: "failed to issue session token"}
        }
        if name == "" {
                name = defaultDeviceName(client.ws.conn.RemoteAddr())
        }
        deviceID, err := randomToken(8)
        if err != nil {
                deviceID = fmt.Sprintf("dev-%d", time.Now().UnixNano())
        }
        now := time.Now().Unix()
        device := &DeviceInfo{
                ID:         deviceID,
                Name:       name,
                IP:         remoteIP(client.ws.conn.RemoteAddr()),
                UserAgent:  client.userAgent,
                PairedAt:   now,
                LastSeenAt: now,
                Connected:  true,
        }
        s.devices[device.ID] = device
        s.sessions[sessionToken] = cloneDevice(device)
        client.device = device
        client.sessionToken = sessionToken
        client.awaitingPIN = nil
        s.persistDevicesLocked()
        s.mu.Unlock()

        s.logInfo("cloudconnect", fmt.Sprintf("device paired: %s (%s) from %s", device.Name, device.ID, device.IP))
        s.emitEvent("cloudconnect:device", map[string]any{"event": "paired", "device": cloneDevice(device)})

        return remoteWSResponse{ID: req.ID, Type: "paired", OK: true, Data: map[string]any{
                "sessionToken": sessionToken,
                "device":       cloneDevice(device),
        }}
}

// attachSession re-attaches an already-paired session to a fresh connection.
func (s *Server) attachSession(client *remoteClient, token string, snapshot DeviceInfo) {
        s.mu.Lock()
        dev, ok := s.devices[snapshot.ID]
        if !ok {
                dev = &snapshot
                s.devices[dev.ID] = dev
        }
        dev.Connected = true
        dev.LastSeenAt = time.Now().Unix()
        client.device = dev
        client.sessionToken = token
        s.persistDevicesLocked()
        s.mu.Unlock()
}

// clientSessionToken is set after WS auth; see handleWS.
func (s *Server) sendHello(client *remoteClient) {
        s.mu.RLock()
        var device DeviceInfo
        if client.device != nil {
                device = cloneDevice(client.device)
        }
        pending := append([]PendingItem(nil), s.pending...)
        s.mu.RUnlock()

        status := s.Status()
        data := map[string]any{
                "device":   device,
                "status":   status,
                "pending":  pending,
                "snapshot": s.safeSnapshot(),
        }
        _ = client.ws.writeJSON(remoteWSResponse{Type: "hello", OK: true, Data: data})
}

func (s *Server) markDeviceSeen(client *remoteClient) {
        s.mu.Lock()
        if client.device != nil {
                if dev, ok := s.devices[client.device.ID]; ok {
                        dev.LastSeenAt = time.Now().Unix()
                        dev.Connected = true
                }
        }
        s.mu.Unlock()
}

func (s *Server) disconnectDevice(deviceID string) {
        s.mu.Lock()
        var victim *remoteClient
        for c := range s.remotes {
                if c.device != nil && c.device.ID == deviceID {
                        victim = c
                        break
                }
        }
        s.mu.Unlock()
        if victim != nil {
                victim.cancel()
                victim.ws.close()
        }
}

// ---------------------------------------------------------------------------
// Push events & broadcast fan-out
// ---------------------------------------------------------------------------

// pushEvent fans an event out to every connected remote client.
func (s *Server) pushEvent(kind string, payload any) {
        envelope := map[string]any{"kind": kind, "payload": payload}
        raw, err := json.Marshal(map[string]any{"type": "event", "ok": true, "data": envelope})
        if err != nil {
                return
        }
        s.mu.RLock()
        clients := make([]*wsClient, 0, len(s.remotes))
        for c := range s.remotes {
                if c.awaitingPIN == nil {
                        clients = append(clients, c.ws)
                }
        }
        s.mu.RUnlock()
        for _, c := range clients {
                _ = c.writeRaw(raw)
        }
}

// broadcastToExtension pushes an unsolicited envelope to extension bridge clients.
func (s *Server) broadcastToExtension(eventType string, payload any) {
        if s.opts.Broadcast == nil {
                return
        }
        if err := s.opts.Broadcast(eventType, payload); err != nil {
                s.logWarn("cloudconnect", fmt.Sprintf("bridge broadcast %s failed: %v", eventType, err))
        }
}

// emitEvent notifies the desktop UI via the Wails event channel.
func (s *Server) emitEvent(name string, data any) {
        if s.opts.OnEvent != nil {
                s.opts.OnEvent(name, data)
        }
}

// emitDevices pushes the device list + status to remotes and the desktop UI.
func (s *Server) emitDevices() {
        st := s.Status()
        s.pushEvent("devices", map[string]any{"devices": st.Devices, "clients": st.Clients})
        s.emitEvent("cloudconnect:status", st)
}

// ---------------------------------------------------------------------------
// Safe option accessors
// ---------------------------------------------------------------------------

func (s *Server) safeSnapshot() Snapshot {
        if s.opts.Status == nil {
                return Snapshot{Version: s.version, Appearance: config.Appearance{
                        Theme: config.DefaultTheme, GlassMode: config.DefaultGlassMode, AccentColors: []string{"", "", ""},
                }}
        }
        snap := s.opts.Status()
        if snap.Appearance.AccentColors == nil {
                snap.Appearance.AccentColors = []string{"", "", ""}
        }
        return snap
}

func (s *Server) safeLogs(limit int) []logs.LogEntry {
        if s.opts.Logs == nil {
                return []logs.LogEntry{}
        }
        entries := s.opts.Logs(limit)
        if entries == nil {
                return []logs.LogEntry{}
        }
        return entries
}

func (s *Server) safeListTools() []mcp.ToolInfo {
        if s.opts.ListTools == nil {
                return []mcp.ToolInfo{}
        }
        tools := s.opts.ListTools()
        if tools == nil {
                return []mcp.ToolInfo{}
        }
        return tools
}

func (s *Server) currentAppearance() config.Appearance {
        return s.safeSnapshot().Appearance
}

func (s *Server) applyAppearance(ap config.Appearance) error {
        if s.opts.ApplyAppearance == nil {
                return errors.New("appearance changes are not available")
        }
        if err := s.opts.ApplyAppearance(ap); err != nil {
                return err
        }
        // Keep extension HUDs in sync with the new appearance.
        s.broadcastToExtension("cloudconnect:theme", map[string]any{
                "theme":        ap.Theme,
                "glassMode":    ap.GlassMode,
                "accentColors": padTo3(ap.AccentColors),
        })
        s.pushEvent("theme", ap)
        s.logInfo("cloudconnect", fmt.Sprintf("appearance updated from remote: theme=%s glass=%s", ap.Theme, ap.GlassMode))
        return nil
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

func (c *remoteClient) deviceName() string {
        if c == nil || c.device == nil {
                return "remote device"
        }
        if strings.TrimSpace(c.device.Name) != "" {
                return c.device.Name
        }
        return "remote device"
}

func cloneDevice(d *DeviceInfo) DeviceInfo {
        if d == nil {
                return DeviceInfo{}
        }
        return *d
}

func remoteIP(addr net.Addr) string {
        if addr == nil {
                return ""
        }
        host, _, err := net.SplitHostPort(addr.String())
        if err != nil {
                return addr.String()
        }
        return host
}

func defaultDeviceName(addr net.Addr) string {
        ip := remoteIP(addr)
        if ip != "" {
                return "Device " + ip
        }
        return "Remote device"
}

func writeHTTPJSON(w http.ResponseWriter, code int, v any) {
        w.Header().Set("Content-Type", "application/json")
        w.WriteHeader(code)
        _ = json.NewEncoder(w).Encode(v)
}

func firstNonEmpty(values ...string) string {
        for _, v := range values {
                if strings.TrimSpace(v) != "" {
                        return v
                }
        }
        return ""
}

func stringFromMap(m map[string]any, key string) string {
        if m == nil {
                return ""
        }
        if v, ok := m[key]; ok {
                if str, ok := v.(string); ok {
                        return str
                }
        }
        return ""
}

func intFromMap(m map[string]any, key string) (int, bool) {
        if m == nil {
                return 0, false
        }
        if v, ok := m[key]; ok {
                switch n := v.(type) {
                case float64:
                        return int(n), true
                case int:
                        return n, true
                }
        }
        return 0, false
}

func mapFromMap(m map[string]any, key string) (map[string]any, bool) {
        if m == nil {
                return nil, false
        }
        if v, ok := m[key]; ok {
                switch typed := v.(type) {
                case map[string]any:
                        return typed, true
                case string:
                        var parsed map[string]any
                        if err := json.Unmarshal([]byte(typed), &parsed); err == nil {
                                return parsed, true
                        }
                }
        }
        return nil, false
}

func stringSliceFromMap(m map[string]any, key string) ([]string, bool) {
        if m == nil {
                return nil, false
        }
        raw, err := json.Marshal(m[key])
        if err != nil {
                return nil, false
        }
        var out []string
        if err := json.Unmarshal(raw, &out); err != nil {
                return nil, false
        }
        return out, true
}

func padTo3(colors []string) []string {
        out := make([]string, 3)
        for i := 0; i < 3; i++ {
                if i < len(colors) {
                        out[i] = colors[i]
                }
        }
        return out
}
