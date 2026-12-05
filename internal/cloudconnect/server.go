// Package cloudconnect implements the CloudConnect remote-control companion
// server: a LAN/Wi-Fi (or USB-tunneled) HTTP + WebSocket service with
// rotating one-time QR pairing tokens and session PINs. Phones, tablets, and
// laptops open the pairing URL to get a responsive remote UI that mirrors
// Studio status, streams live logs, sends prompts into the active chat tab,
// approves or undoes tool actions, runs tools, and switches themes.
package cloudconnect

import (
        "context"
        "encoding/base64"
        "encoding/json"
        "errors"
        "fmt"
        "net"
        "net/http"
        "strings"
        "sync"
        "time"

        "github.com/gorilla/websocket"
        qrcode "github.com/skip2/go-qrcode"

        "github.com/cloudcode-oss/cloudcode-desktop/internal/config"
        "github.com/cloudcode-oss/cloudcode-desktop/internal/logs"
        "github.com/cloudcode-oss/cloudcode-desktop/internal/mcp"
)

const (
        // DefaultPort is the default CloudConnect companion server port.
        DefaultPort = 17616
        // DefaultBindHost binds all interfaces so LAN peers can reach the server.
        DefaultBindHost = "0.0.0.0"

        pairingTTL     = 10 * time.Minute
        sessionTTL     = 24 * time.Hour
        maxPINAttempts = 5
        wsReadLimit    = 1 << 20 // 1 MB
        writeDeadline  = 10 * time.Second
        shutdownGrace  = 3 * time.Second
        pinLength      = 6
)

// Snapshot is the sanitized desktop status snapshot served to remote clients.
// It is assembled by the host application and never contains secrets.
type Snapshot struct {
        BridgeRunning    bool              `json:"bridgeRunning"`
        BridgeURL        string            `json:"bridgeUrl"`
        BridgeClients    int               `json:"bridgeClients"`
        StudioFound      bool              `json:"studioFound"`
        StudioPath       string            `json:"studioPath"`
        MCPServers       int               `json:"mcpServers"`
        ToolsCount       int               `json:"toolsCount"`
        SkillsCount      int               `json:"skillsCount"`
        Version          string            `json:"version"`
        UptimeSec        int64             `json:"uptimeSec"`
        Appearance       config.Appearance `json:"appearance"`
        PendingApprovals int               `json:"pendingApprovals"`
}

// DeviceInfo describes a paired CloudConnect remote device.
type DeviceInfo struct {
        ID         string `json:"id"`
        Name       string `json:"name"`
        IP         string `json:"ip"`
        UserAgent  string `json:"userAgent,omitempty"`
        PairedAt   int64  `json:"pairedAt"`
        LastSeenAt int64  `json:"lastSeenAt"`
        Connected  bool   `json:"connected"`
}

// PairingInfo is the payload returned when the desktop generates a QR pairing.
type PairingInfo struct {
        Token     string `json:"token"`
        PIN       string `json:"pin"`
        URL       string `json:"url"`
        QRCodePNG string `json:"qrCodePng"`
        ExpiresAt int64  `json:"expiresAt"`
        USBURL    string `json:"usbUrl"`
}

// Status is the GetCloudConnectStatus payload for the desktop UI.
type Status struct {
        Running bool         `json:"running"`
        Host    string       `json:"host"`
        Port    int          `json:"port"`
        URL     string       `json:"url"`
        Clients int          `json:"clients"`
        Devices []DeviceInfo `json:"devices"`
        Version string       `json:"version"`
}

// PendingItem mirrors an extension approval-queue entry announced over the bridge.
type PendingItem struct {
        ID      string `json:"id"`
        Tool    string `json:"tool"`
        Title   string `json:"title"`
        Preview string `json:"preview,omitempty"`
}

// Options wires the host application into the CloudConnect server.
type Options struct {
        Version   string
        Port      int
        Logger    *logs.Logger
        StatePath string // optional JSON file persisting paired devices

        Status    func() Snapshot
        Logs      func(limit int) []logs.LogEntry
        ListTools func() []mcp.ToolInfo
        CallTool  func(ctx context.Context, server, tool string, args map[string]any) mcp.CallToolResult

        // ApplyAppearance persists an appearance change requested from a remote
        // device (theme, glass mode, 3-slot accents, snow toggle).
        ApplyAppearance func(ap config.Appearance) error
        // LatestCheckpoint returns the most recent local-vault checkpoint id.
        LatestCheckpoint func() (string, bool)
        // Broadcast pushes an unsolicited envelope to all bridge (extension) clients.
        Broadcast func(eventType string, payload any) error
        // OnEvent emits a Wails runtime event to the desktop UI.
        OnEvent func(name string, data any)
        // RunCommand executes an external command (ADB). Injectable for tests.
        RunCommand func(ctx context.Context, name string, args ...string) (string, error)
        // AdvertiseIP overrides the LAN IP used in pairing URLs (tests).
        AdvertiseIP string
}

// remoteWSRequest is the inbound envelope from remote clients.
type remoteWSRequest struct {
        ID     any            `json:"id,omitempty"`
        Type   string         `json:"type,omitempty"`
        Method string         `json:"method,omitempty"`
        Params map[string]any `json:"params,omitempty"`
}

// remoteWSResponse is the outbound envelope to remote clients.
type remoteWSResponse struct {
        ID    any    `json:"id,omitempty"`
        Type  string `json:"type"`
        OK    bool   `json:"ok"`
        Data  any    `json:"data,omitempty"`
        Error string `json:"error,omitempty"`
}

type pairingSession struct {
        token     string
        pin       string
        expiresAt time.Time
        attempts  int
        consumed  bool
}

// remoteClient is one authenticated (or pending-PIN) remote WebSocket client.
type remoteClient struct {
        ws           *wsClient
        device       *DeviceInfo
        sessionToken string
        awaitingPIN  *pairingSession
        userAgent    string
        cancel       context.CancelFunc
}

type wsClient struct {
        conn    *websocket.Conn
        writeMu sync.Mutex
}

func (c *wsClient) writeJSON(v any) error {
        raw, err := json.Marshal(v)
        if err != nil {
                return err
        }
        return c.writeRaw(raw)
}

func (c *wsClient) writeRaw(raw []byte) error {
        c.writeMu.Lock()
        defer c.writeMu.Unlock()
        _ = c.conn.SetWriteDeadline(time.Now().Add(writeDeadline))
        return c.conn.WriteMessage(websocket.TextMessage, raw)
}

func (c *wsClient) close() {
        c.writeMu.Lock()
        _ = c.conn.WriteControl(
                websocket.CloseMessage,
                websocket.FormatCloseMessage(websocket.CloseGoingAway, "cloudconnect stopping"),
                time.Now().Add(250*time.Millisecond),
        )
        _ = c.conn.Close()
        c.writeMu.Unlock()
}

// Server is the CloudConnect companion server.
type Server struct {
        mu        sync.RWMutex
        version   string
        port      int
        boundPort int
        opts      Options
        logger    *logs.Logger

        running   bool
        startedAt time.Time
        epoch     uint64
        listener  net.Listener
        httpSrv   *http.Server
        serveDone chan struct{}
        upgrader  websocket.Upgrader

        pairing   *pairingSession
        sessions  map[string]DeviceInfo // sessionToken → device snapshot
        devices   map[string]*DeviceInfo
        remotes   map[*remoteClient]struct{}
        pending   []PendingItem
        statePath string

        // adb manages the USB tunnel state.
        adb adbManager
}

// NewServer constructs a CloudConnect server from opts.
func NewServer(opts Options) *Server {
        port := opts.Port
        if port <= 0 || port > 65535 {
                port = DefaultPort
        }
        version := strings.TrimSpace(opts.Version)
        if version == "" {
                version = "1.0.0"
        }
        statePath := strings.TrimSpace(opts.StatePath)
        s := &Server{
                version:   version,
                port:      port,
                opts:      opts,
                logger:    opts.Logger,
                sessions:  make(map[string]DeviceInfo),
                devices:   make(map[string]*DeviceInfo),
                remotes:   make(map[*remoteClient]struct{}),
                statePath: statePath,
                adb:       newADBManager(opts),
        }
        s.upgrader = websocket.Upgrader{
                ReadBufferSize:  8192,
                WriteBufferSize: 8192,
                CheckOrigin:     func(r *http.Request) bool { return sameOrigin(r) },
        }
        s.loadPersistedDevices()
        return s
}

// sameOrigin allows empty origins (native/WebSocket tools) and origins whose
// host matches the request Host header (the remote UI itself). Any other
// origin — e.g. a random website attempting cross-site WebSocket hijacking —
// is rejected.
func sameOrigin(r *http.Request) bool {
        origin := strings.TrimSpace(r.Header.Get("Origin"))
        if origin == "" {
                return true
        }
        if origin == "null" {
                return false
        }
        for _, prefix := range []string{"http://", "https://"} {
                if strings.HasPrefix(origin, prefix) {
                        host := strings.TrimPrefix(origin, prefix)
                        if host == r.Host {
                                return true
                        }
                }
        }
        return false
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

// Start binds the companion server on all interfaces and begins serving the
// remote UI, pairing endpoints, and authenticated WebSocket.
func (s *Server) Start(ctx context.Context) error {
        s.mu.Lock()
        if s.running {
                s.mu.Unlock()
                return errors.New("CloudConnect server is already running")
        }
        if s.port <= 0 || s.port > 65535 {
                s.mu.Unlock()
                return fmt.Errorf("invalid CloudConnect port %d", s.port)
        }

        ln, err := net.Listen("tcp", fmt.Sprintf("%s:%d", DefaultBindHost, s.port))
        if err != nil {
                s.mu.Unlock()
                return fmt.Errorf("listen %s:%d: %w", DefaultBindHost, s.port, err)
        }

        actualPort := s.port
        if tcpAddr, ok := ln.Addr().(*net.TCPAddr); ok && tcpAddr.Port != 0 {
                actualPort = tcpAddr.Port
        }

        s.epoch++
        myEpoch := s.epoch
        s.running = true
        s.boundPort = actualPort
        s.startedAt = time.Now()
        s.listener = ln
        serveDone := make(chan struct{})
        s.serveDone = serveDone

        mux := http.NewServeMux()
        mux.HandleFunc("/", s.handleRoot)
        mux.HandleFunc("/logo.png", func(w http.ResponseWriter, r *http.Request) {
                logo := remoteUILogo()
                if len(logo) == 0 {
                        http.NotFound(w, r)
                        return
                }
                w.Header().Set("Content-Type", "image/png")
                w.Header().Set("Cache-Control", "public, max-age=86400")
                _, _ = w.Write(logo)
        })
        mux.HandleFunc("/health", s.handleHealth)
        mux.HandleFunc("/ws", s.handleWS)

        httpSrv := &http.Server{Handler: mux, ReadHeaderTimeout: 5 * time.Second}
        s.httpSrv = httpSrv
        s.mu.Unlock()

        s.logInfo("cloudconnect", fmt.Sprintf("companion server listening on port %d (http://%s:%d)", actualPort, s.advertiseIP(), actualPort))

        go func() {
                defer close(serveDone)
                if serveErr := httpSrv.Serve(ln); serveErr != nil && !errors.Is(serveErr, http.ErrServerClosed) {
                        s.logError("cloudconnect", fmt.Sprintf("http serve error: %v", serveErr))
                }
        }()

        if ctx != nil {
                go func() {
                        <-ctx.Done()
                        s.mu.RLock()
                        stillSame := s.running && s.epoch == myEpoch
                        s.mu.RUnlock()
                        if stillSame {
                                stopCtx, cancel := context.WithTimeout(context.Background(), shutdownGrace)
                                defer cancel()
                                _ = s.Stop(stopCtx)
                        }
                }()
        }

        return nil
}

// Stop shuts down the companion server and closes all remote connections.
func (s *Server) Stop(ctx context.Context) error {
        s.mu.Lock()
        if !s.running {
                s.mu.Unlock()
                return nil
        }
        s.epoch++
        s.running = false
        httpSrv := s.httpSrv
        ln := s.listener
        serveDone := s.serveDone
        s.httpSrv = nil
        s.listener = nil
        s.serveDone = nil
        s.boundPort = 0
        s.pairing = nil

        remotes := make([]*remoteClient, 0, len(s.remotes))
        for c := range s.remotes {
                remotes = append(remotes, c)
        }
        s.remotes = make(map[*remoteClient]struct{})
        for id := range s.devices {
                s.devices[id].Connected = false
        }
        s.persistDevicesLocked()
        s.mu.Unlock()

        for _, c := range remotes {
                c.cancel()
                c.ws.close()
        }

        grace := shutdownGrace
        if ctx != nil {
                if dl, ok := ctx.Deadline(); ok {
                        if d := time.Until(dl); d > grace {
                                grace = d
                        }
                }
        }
        if httpSrv != nil {
                shutdownCtx, cancel := context.WithTimeout(context.Background(), grace)
                _ = httpSrv.Shutdown(shutdownCtx)
                cancel()
        }
        _ = ln.Close()
        if serveDone != nil {
                select {
                case <-serveDone:
                case <-time.After(grace + time.Second):
                }
        }
        s.logInfo("cloudconnect", "companion server stopped")
        s.emitDevices()
        return nil
}

// Status returns the runtime status snapshot for the desktop UI.
func (s *Server) Status() Status {
        s.mu.RLock()
        defer s.mu.RUnlock()
        port := s.port
        if s.running && s.boundPort > 0 {
                port = s.boundPort
        }
        return Status{
                Running: s.running,
                Host:    s.advertiseIP(),
                Port:    port,
                URL:     fmt.Sprintf("http://%s:%d", s.advertiseIP(), port),
                Clients: len(s.remotes),
                Devices: s.snapshotDevicesLocked(),
                Version: s.version,
        }
}

// UpdatePort applies a new port for the next Start (restart required).
func (s *Server) UpdatePort(port int) {
        s.mu.Lock()
        if port > 0 && port <= 65535 {
                s.port = port
        }
        s.mu.Unlock()
}

// ---------------------------------------------------------------------------
// Pairing
// ---------------------------------------------------------------------------

// GeneratePairing creates a fresh rotating one-time QR pairing. Issuing a new
// pairing invalidates any previous one-time token.
func (s *Server) GeneratePairing() (PairingInfo, error) {
        s.mu.Lock()
        defer s.mu.Unlock()

        token, err := randomToken(32)
        if err != nil {
                return PairingInfo{}, fmt.Errorf("generate pairing token: %w", err)
        }
        pin, err := randomPIN()
        if err != nil {
                return PairingInfo{}, fmt.Errorf("generate pairing pin: %w", err)
        }
        expiresAt := time.Now().Add(pairingTTL)
        s.pairing = &pairingSession{
                token:     token,
                pin:       pin,
                expiresAt: expiresAt,
        }

        ip := strings.TrimSpace(s.opts.AdvertiseIP)
        if ip == "" {
                ip = s.advertiseIP()
        }
        port := s.port
        if s.running && s.boundPort > 0 {
                port = s.boundPort
        }
        baseURL := fmt.Sprintf("http://%s:%d", ip, port)
        url := fmt.Sprintf("%s/#token=%s", baseURL, token)
        usbURL := fmt.Sprintf("http://127.0.0.1:%d/#token=%s", port, token)

        qr, err := qrcode.New(url, qrcode.Medium)
        if err == nil {
                qr.DisableBorder = true
                if png, pngErr := qr.PNG(256); pngErr == nil {
                        return PairingInfo{
                                Token:     token,
                                PIN:       pin,
                                URL:       url,
                                QRCodePNG: "data:image/png;base64," + base64.StdEncoding.EncodeToString(png),
                                ExpiresAt: expiresAt.Unix(),
                                USBURL:    usbURL,
                        }, nil
                }
        }

        // QR rendering failed (extremely unlikely); still return the pairing so
        // the desktop UI can display the URL and PIN manually.
        s.logWarn("cloudconnect", "QR code rendering failed; serving URL/PIN only")
        return PairingInfo{
                Token:     token,
                PIN:       pin,
                URL:       url,
                ExpiresAt: expiresAt.Unix(),
                USBURL:    usbURL,
        }, nil
}

// CurrentPairing returns the active one-time pairing (desktop status display).
func (s *Server) CurrentPairing() (PairingInfo, bool) {
        s.mu.RLock()
        p := s.pairing
        port := s.port
        ip := strings.TrimSpace(s.opts.AdvertiseIP)
        s.mu.RUnlock()
        if p == nil || p.consumed || time.Now().After(p.expiresAt) {
                return PairingInfo{}, false
        }
        if ip == "" {
                ip = s.advertiseIP()
        }
        baseURL := fmt.Sprintf("http://%s:%d", ip, port)
        return PairingInfo{
                Token:     p.token,
                PIN:       p.pin,
                URL:       fmt.Sprintf("%s/#token=%s", baseURL, p.token),
                ExpiresAt: p.expiresAt.Unix(),
                USBURL:    fmt.Sprintf("http://127.0.0.1:%d/#token=%s", port, p.token),
        }, true
}

// RevokeDevice removes a paired device and invalidates its session token.
func (s *Server) RevokeDevice(deviceID string) error {
        deviceID = strings.TrimSpace(deviceID)
        if deviceID == "" {
                return errors.New("device id is required")
        }
        s.mu.Lock()
        dev, ok := s.devices[deviceID]
        if !ok {
                s.mu.Unlock()
                return fmt.Errorf("device %q is not paired", deviceID)
        }
        delete(s.devices, deviceID)
        for token, d := range s.sessions {
                if d.ID == deviceID {
                        delete(s.sessions, token)
                }
        }
        s.persistDevicesLocked()
        s.mu.Unlock()

        s.disconnectDevice(deviceID)
        s.emitDevices()
        s.emitEvent("cloudconnect:device", map[string]any{"event": "revoked", "device": dev})
        s.logInfo("cloudconnect", fmt.Sprintf("revoked device %s (%s)", dev.Name, dev.ID))
        return nil
}

// ListDevices returns all paired devices newest first.
func (s *Server) ListDevices() []DeviceInfo {
        s.mu.RLock()
        defer s.mu.RUnlock()
        return s.snapshotDevicesLocked()
}

// PendingCount returns the number of extension approvals awaiting a decision.
func (s *Server) PendingCount() int {
        s.mu.RLock()
        defer s.mu.RUnlock()
        return len(s.pending)
}

// AnnouncePending stores the latest extension pending-approval snapshot and
// pushes it to every connected remote.
func (s *Server) AnnouncePending(items []PendingItem) {
        s.mu.Lock()
        s.pending = normalizePending(items)
        pending := s.pending
        count := len(pending)
        s.mu.Unlock()

        s.pushEvent("pending", map[string]any{"items": pending, "count": count})
        s.emitEvent("cloudconnect:pending", pending)
}

// HandleBridgeOp processes cloudconnect/* ops arriving from extension
// clients through the bridge server.
func (s *Server) HandleBridgeOp(op string, params map[string]any) (any, error) {
        op = strings.ToLower(strings.TrimSpace(strings.TrimPrefix(op, "cloudconnect/")))
        switch op {
        case "announce":
                var items []PendingItem
                raw, _ := json.Marshal(params["pending"])
                if err := json.Unmarshal(raw, &items); err != nil {
                        return nil, fmt.Errorf("invalid pending payload: %v", err)
                }
                normalized := normalizePending(items)
                s.AnnouncePending(normalized)
                return map[string]any{"stored": len(normalized)}, nil
        case "prompt_receipt":
                payload := map[string]any{
                        "ok":     params["ok"],
                        "detail": params["detail"],
                        "device": params["device"],
                }
                s.pushEvent("prompt_receipt", payload)
                s.emitEvent("cloudconnect:prompt_receipt", payload)
                return map[string]any{"delivered": true}, nil
        default:
                return nil, fmt.Errorf("unsupported cloudconnect op %q", op)
        }
}

func normalizePending(items []PendingItem) []PendingItem {
        if items == nil {
                return []PendingItem{}
        }
        cleaned := make([]PendingItem, 0, len(items))
        for _, it := range items {
                it.ID = strings.TrimSpace(it.ID)
                it.Tool = strings.TrimSpace(it.Tool)
                if it.ID == "" {
                        continue
                }
                cleaned = append(cleaned, it)
        }
        return cleaned
}
