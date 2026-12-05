package bridge

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"

	"github.com/cloudcode-oss/cloudcode-desktop/internal/config"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/logs"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/mcp"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/skills"
)

const (
	defaultVersion    = "1.0.0"
	defaultShutdown   = 3 * time.Second
	maxWSMessageBytes = 16 * 1024 * 1024
)

// BridgeStatus describes the runtime state of the localhost HTTP/WebSocket bridge.
type BridgeStatus struct {
	Running   bool   `json:"running"`
	Host      string `json:"host"`
	Port      int    `json:"port"`
	WSURL     string `json:"wsUrl"`
	Clients   int    `json:"clients"`
	Version   string `json:"version"`
	UptimeSec int64  `json:"uptimeSec"`
}

// BuiltinToolProvider exposes in-process built-in tools (such as CloudCode 3D Studio)
// alongside external stdio MCP servers over the WebSocket bridge.
type BuiltinToolProvider interface {
	ListBuiltinServers() []mcp.ServerStatus
	ListBuiltinTools() []mcp.ToolInfo
	HasBuiltinTool(serverName, toolName string) bool
	CallBuiltinTool(ctx context.Context, serverName, toolName string, args map[string]any) mcp.CallToolResult
}

// Options configures a Bridge Server instance.
type Options struct {
	Host      string
	Port      int
	Version   string
	MCP       *mcp.Manager
	Builtins  BuiltinToolProvider
	Logger    *logs.Logger
	SkillsDir func() string
	OnStatus  func(BridgeStatus)
	// Appearance supplies the sanitized appearance snapshot served to
	// extension clients via the config/appearance op (never secrets).
	Appearance func() config.Appearance
	// AgentEnabled reports whether Cloud Agent (full-computer tools) is
	// currently enabled; SetAgentEnabled toggles it (agent/state + agent/set).
	AgentEnabled    func() bool
	SetAgentEnabled func(bool)
}

// WSRequest is the inbound JSON envelope accepted over the WebSocket bridge.
type WSRequest struct {
	ID        any            `json:"id,omitempty"`
	Type      string         `json:"type,omitempty"`
	Method    string         `json:"method,omitempty"`
	Action    string         `json:"action,omitempty"`
	Params    map[string]any `json:"params,omitempty"`
	Server    string         `json:"server,omitempty"`
	Tool      string         `json:"tool,omitempty"`
	Name      string         `json:"name,omitempty"`
	Arguments any            `json:"arguments,omitempty"`
	Args      any            `json:"args,omitempty"`
	Filename  string         `json:"filename,omitempty"`
}

// WSResponse is the outbound JSON envelope sent over the WebSocket bridge.
type WSResponse struct {
	ID    any    `json:"id,omitempty"`
	Type  string `json:"type"`
	OK    bool   `json:"ok"`
	Data  any    `json:"data,omitempty"`
	Error string `json:"error,omitempty"`
}

type wsClient struct {
	conn    *websocket.Conn
	writeMu sync.Mutex
	cancel  context.CancelFunc
}

// Server serves the localhost-only WebSocket bridge and HTTP /health endpoint.
type Server struct {
	mu         sync.RWMutex
	host       string
	cfgPort    int
	boundPort  int
	version    string
	mcp        *mcp.Manager
	builtins   BuiltinToolProvider
	logger     *logs.Logger
	skillsDir  func() string
	onStatus   func(BridgeStatus)
	appearance func() config.Appearance
	// agentEnabled / setAgentEnabled power the agent/state + agent/set ops
	agentEnabled    func() bool
	setAgentEnabled func(bool)
	// ccHook routes cloudconnect/* ops arriving from extension clients
	// (e.g. pending-approval announcements, prompt receipts) into the
	// CloudConnect hub. Set via SetCloudConnectHook.
	ccHook func(op string, params map[string]any) (any, error)

	running   bool
	startedAt time.Time
	epoch     uint64
	listener  net.Listener
	httpSrv   *http.Server
	serveDone chan struct{}
	clients   map[*wsClient]struct{}
	upgrader  websocket.Upgrader
}

// NewServer constructs a Bridge Server from opts.
func NewServer(opts Options) *Server {
	host := strings.TrimSpace(opts.Host)
	if host == "" {
		host = "127.0.0.1"
	}
	version := strings.TrimSpace(opts.Version)
	if version == "" {
		version = defaultVersion
	}

	s := &Server{
		host:            host,
		cfgPort:         opts.Port,
		version:         version,
		mcp:             opts.MCP,
		builtins:        opts.Builtins,
		logger:          opts.Logger,
		skillsDir:       opts.SkillsDir,
		onStatus:        opts.OnStatus,
		appearance:      opts.Appearance,
		agentEnabled:    opts.AgentEnabled,
		setAgentEnabled: opts.SetAgentEnabled,
		clients:         make(map[*wsClient]struct{}),
	}
	s.upgrader = websocket.Upgrader{
		ReadBufferSize:  8192,
		WriteBufferSize: 8192,
		CheckOrigin: func(r *http.Request) bool {
			return IsAllowedOrigin(r.Header.Get("Origin"))
		},
	}
	return s
}

// UpdateConfig updates host, port, or skillsDir resolver while stopped (or for next Start).
func (s *Server) UpdateConfig(host string, port int, skillsDir func() string) {
	s.mu.Lock()
	if strings.TrimSpace(host) != "" {
		s.host = strings.TrimSpace(host)
	}
	if port >= 0 && port <= 65535 {
		s.cfgPort = port
	}
	if skillsDir != nil {
		s.skillsDir = skillsDir
	}
	s.mu.Unlock()
}

// SetOnStatus updates the status change callback.
func (s *Server) SetOnStatus(fn func(BridgeStatus)) {
	s.mu.Lock()
	s.onStatus = fn
	s.mu.Unlock()
}

// SetCloudConnectHook routes cloudconnect/* WebSocket ops from extension
// clients into the CloudConnect hub. The hook returns the data payload for
// the response envelope or an error.
func (s *Server) SetCloudConnectHook(fn func(op string, params map[string]any) (any, error)) {
	s.mu.Lock()
	s.ccHook = fn
	s.mu.Unlock()
}

// BroadcastMessage pushes an unsolicited {type, data} envelope to every
// connected bridge client (used for CloudConnect remote prompts, approvals,
// and appearance sync). Clients without an id treat these as push events.
func (s *Server) BroadcastMessage(eventType string, payload any) error {
	eventType = strings.TrimSpace(eventType)
	if eventType == "" {
		return errors.New("broadcast event type is required")
	}
	s.mu.RLock()
	if !s.running {
		s.mu.RUnlock()
		return errors.New("bridge server is not running")
	}
	clients := make([]*wsClient, 0, len(s.clients))
	for c := range s.clients {
		clients = append(clients, c)
	}
	s.mu.RUnlock()

	envelope := WSResponse{Type: eventType, OK: true, Data: payload}
	raw, err := json.Marshal(envelope)
	if err != nil {
		return fmt.Errorf("marshal broadcast payload: %w", err)
	}

	var firstErr error
	for _, c := range clients {
		if err := c.writeJSONRaw(raw); err != nil {
			firstErr = err
		}
	}
	return firstErr
}

// Status returns a point-in-time snapshot of the bridge status.
func (s *Server) Status() BridgeStatus {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.statusLocked()
}

func (s *Server) statusLocked() BridgeStatus {
	host := canonicalLoopback(s.host)
	if host == "" {
		host = "127.0.0.1"
	}
	port := s.cfgPort
	var uptime int64
	if s.running {
		if s.boundPort > 0 {
			port = s.boundPort
		}
		uptime = int64(time.Since(s.startedAt).Seconds())
		if uptime < 0 {
			uptime = 0
		}
	}
	return BridgeStatus{
		Running:   s.running,
		Host:      host,
		Port:      port,
		WSURL:     fmt.Sprintf("ws://%s:%d", host, port),
		Clients:   len(s.clients),
		Version:   s.version,
		UptimeSec: uptime,
	}
}

// Start binds strictly to 127.0.0.1:<port> and starts serving HTTP /health and WebSocket connections.
// It returns as soon as the TCP listener is active.
func (s *Server) Start(ctx context.Context) error {
	s.mu.Lock()
	if s.running {
		s.mu.Unlock()
		return errors.New("bridge server is already running")
	}

	bindHost := canonicalLoopback(s.host)
	if bindHost == "" {
		s.mu.Unlock()
		return fmt.Errorf("bridge host %q rejected: bridge must bind strictly to 127.0.0.1", s.host)
	}
	if s.cfgPort < 0 || s.cfgPort > 65535 {
		s.mu.Unlock()
		return fmt.Errorf("invalid bridge port %d", s.cfgPort)
	}

	addr := fmt.Sprintf("%s:%d", bindHost, s.cfgPort)
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		s.mu.Unlock()
		return fmt.Errorf("listen %s: %w", addr, err)
	}

	actualPort := s.cfgPort
	if tcpAddr, ok := ln.Addr().(*net.TCPAddr); ok {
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
	mux.HandleFunc("/health", s.handleHealth)
	mux.HandleFunc("/ws", s.handleWS)
	mux.HandleFunc("/", s.handleRoot)

	httpSrv := &http.Server{
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
	}
	s.httpSrv = httpSrv
	status := s.statusLocked()
	s.mu.Unlock()

	s.logInfo("bridge", fmt.Sprintf("listening on %s (http://%s:%d/health)", status.WSURL, status.Host, status.Port))
	s.emitStatus(status)

	go func() {
		defer close(serveDone)
		if serveErr := httpSrv.Serve(ln); serveErr != nil && !errors.Is(serveErr, http.ErrServerClosed) {
			s.logError("bridge", fmt.Sprintf("http serve error: %v", serveErr))
		}
	}()

	if ctx != nil {
		go func() {
			<-ctx.Done()
			s.mu.RLock()
			stillSame := s.running && s.epoch == myEpoch
			s.mu.RUnlock()
			if stillSame {
				stopCtx, cancel := context.WithTimeout(context.Background(), defaultShutdown)
				defer cancel()
				_ = s.Stop(stopCtx)
			}
		}()
	}

	return nil
}

// Stop shuts down the HTTP/WebSocket server, closes all active clients, and waits for listener cleanup.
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

	clients := make([]*wsClient, 0, len(s.clients))
	for c := range s.clients {
		clients = append(clients, c)
	}
	s.clients = make(map[*wsClient]struct{})
	status := s.statusLocked()
	s.mu.Unlock()

	for _, c := range clients {
		c.closeGracefully()
	}

	if ctx == nil {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(context.Background(), defaultShutdown)
		defer cancel()
	} else if _, hasDeadline := ctx.Deadline(); !hasDeadline {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, defaultShutdown)
		defer cancel()
	}

	var shutdownErr error
	if httpSrv != nil {
		if err := httpSrv.Shutdown(ctx); err != nil && !errors.Is(err, http.ErrServerClosed) {
			shutdownErr = err
		}
	}
	if ln != nil {
		_ = ln.Close()
	}
	if serveDone != nil {
		select {
		case <-serveDone:
		case <-ctx.Done():
		}
	}

	s.logWarn("bridge", "bridge stopped")
	s.emitStatus(status)
	return shutdownErr
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	origin := r.Header.Get("Origin")
	if origin != "" && IsAllowedOrigin(origin) {
		w.Header().Set("Access-Control-Allow-Origin", origin)
		w.Header().Set("Vary", "Origin")
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	if r.Method == http.MethodHead {
		return
	}
	_ = json.NewEncoder(w).Encode(s.Status())
}

func (s *Server) handleRoot(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" {
		http.NotFound(w, r)
		return
	}
	if websocket.IsWebSocketUpgrade(r) {
		s.handleWS(w, r)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusUpgradeRequired)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"ok":      false,
		"error":   "WebSocket upgrade required on / or /ws; use GET /health for HTTP status",
		"wsUrl":   s.Status().WSURL,
		"version": s.version,
	})
}

func (s *Server) handleWS(w http.ResponseWriter, r *http.Request) {
	conn, err := s.upgrader.Upgrade(w, r, nil)
	if err != nil {
		s.logWarn("bridge", fmt.Sprintf("websocket upgrade rejected (origin=%q): %v", r.Header.Get("Origin"), err))
		return
	}

	connCtx, cancel := context.WithCancel(context.Background())
	client := &wsClient{
		conn:   conn,
		cancel: cancel,
	}
	conn.SetReadLimit(maxWSMessageBytes)

	s.mu.Lock()
	if !s.running {
		s.mu.Unlock()
		client.closeGracefully()
		return
	}
	s.clients[client] = struct{}{}
	status := s.statusLocked()
	s.mu.Unlock()

	s.logInfo("bridge", fmt.Sprintf("client connected from %s (total=%d)", r.RemoteAddr, status.Clients))
	s.emitStatus(status)

	defer func() {
		cancel()
		_ = conn.Close()
		var removed bool
		var nextStatus BridgeStatus
		s.mu.Lock()
		if _, ok := s.clients[client]; ok {
			delete(s.clients, client)
			removed = true
			nextStatus = s.statusLocked()
		}
		s.mu.Unlock()
		if removed {
			s.logInfo("bridge", fmt.Sprintf("client disconnected (total=%d)", nextStatus.Clients))
			s.emitStatus(nextStatus)
		}
	}()

	const maxConcurrentWSRequests = 8
	sem := make(chan struct{}, maxConcurrentWSRequests)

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
			break
		}

		wg.Add(1)
		go func(raw []byte) {
			defer wg.Done()
			defer func() { <-sem }()
			resp := s.dispatchWSMessage(connCtx, raw)
			if writeErr := client.writeJSON(resp); writeErr != nil && connCtx.Err() == nil {
				s.logWarn("bridge", fmt.Sprintf("write response error: %v", writeErr))
			}
		}(append([]byte(nil), payload...))
	}
	// Cancel all in-flight RPC/tool calls immediately when the client disconnects.
	cancel()
	wg.Wait()
}

func (s *Server) dispatchWSMessage(ctx context.Context, raw []byte) WSResponse {
	var req WSRequest
	if err := json.Unmarshal(raw, &req); err != nil {
		return WSResponse{
			Type:  "error",
			OK:    false,
			Error: fmt.Sprintf("invalid JSON message: %v", err),
		}
	}

	op := firstNonEmpty(req.Type, req.Method, req.Action)
	op = strings.ToLower(strings.TrimSpace(op))

	switch op {
	case "ping":
		return WSResponse{
			ID:   req.ID,
			Type: "pong",
			OK:   true,
			Data: map[string]any{
				"ts": time.Now().UTC().Format("2006-01-02T15:04:05.000Z"),
			},
		}

	case "status":
		return WSResponse{
			ID:   req.ID,
			Type: "status",
			OK:   true,
			Data: s.Status(),
		}

	case "config/appearance":
		s.mu.RLock()
		appearanceFn := s.appearance
		s.mu.RUnlock()
		if appearanceFn == nil {
			return WSResponse{
				ID:    req.ID,
				Type:  "config/appearance",
				OK:    false,
				Error: "appearance is not available",
			}
		}
		appearance := appearanceFn()
		appearance.AccentColors = padAccentColors(appearance.AccentColors)
		return WSResponse{
			ID:   req.ID,
			Type: "config/appearance",
			OK:   true,
			Data: appearance,
		}

	case "agent/state":
		s.mu.RLock()
		agentFn := s.agentEnabled
		s.mu.RUnlock()
		if agentFn == nil {
			return WSResponse{ID: req.ID, Type: "agent/state", OK: false, Error: "agent state is not available"}
		}
		return WSResponse{
			ID:   req.ID,
			Type: "agent/state",
			OK:   true,
			Data: map[string]any{"enabled": agentFn()},
		}

	case "agent/set":
		s.mu.RLock()
		setAgentFn := s.setAgentEnabled
		s.mu.RUnlock()
		if setAgentFn == nil {
			return WSResponse{ID: req.ID, Type: "agent/set", OK: false, Error: "agent control is not available"}
		}
		enabled := false
		if v, ok := req.Params["enabled"]; ok {
			switch t := v.(type) {
			case bool:
				enabled = t
			case string:
				enabled = strings.EqualFold(strings.TrimSpace(t), "true") || strings.TrimSpace(t) == "1"
			}
		}
		setAgentFn(enabled)
		return WSResponse{
			ID:   req.ID,
			Type: "agent/set",
			OK:   true,
			Data: map[string]any{"enabled": enabled},
		}

	case "servers/list":
		var servers []mcp.ServerStatus
		if s.mcp != nil {
			servers = append(servers, s.mcp.ListServers()...)
		}
		if s.builtins != nil {
			servers = append(servers, s.builtins.ListBuiltinServers()...)
		}
		if servers == nil {
			servers = []mcp.ServerStatus{}
		}
		return WSResponse{
			ID:   req.ID,
			Type: "servers/list",
			OK:   true,
			Data: servers,
		}

	case "tools/list":
		var tools []mcp.ToolInfo
		if s.mcp != nil {
			tools = append(tools, s.mcp.ListTools()...)
		}
		if s.builtins != nil {
			tools = append(tools, s.builtins.ListBuiltinTools()...)
		}
		if tools == nil {
			tools = []mcp.ToolInfo{}
		}
		return WSResponse{
			ID:   req.ID,
			Type: "tools/list",
			OK:   true,
			Data: tools,
		}

	case "tools/call":
		serverName, toolName, args, err := extractToolCallParams(req)
		if err != nil {
			return WSResponse{
				ID:    req.ID,
				Type:  "tools/call",
				OK:    false,
				Error: err.Error(),
			}
		}
		callCtx, callCancel := context.WithTimeout(ctx, 60*time.Second)
		defer callCancel()
		if s.builtins != nil && s.builtins.HasBuiltinTool(serverName, toolName) {
			res := s.builtins.CallBuiltinTool(callCtx, serverName, toolName, args)
			return WSResponse{
				ID:    req.ID,
				Type:  "tools/call",
				OK:    res.OK,
				Data:  res,
				Error: res.Error,
			}
		}
		if s.mcp == nil {
			return WSResponse{
				ID:    req.ID,
				Type:  "tools/call",
				OK:    false,
				Error: "MCP manager is not configured",
			}
		}
		if serverName == "" && s.mcp != nil {
			serverName = s.mcp.FindServerForTool(toolName)
			if serverName == "" {
				return WSResponse{
					ID:    req.ID,
					Type:  "tools/call",
					OK:    false,
					Error: fmt.Sprintf("no running MCP server found for tool %q", toolName),
				}
			}
		}
		res, _ := s.mcp.CallTool(callCtx, serverName, toolName, args)
		return WSResponse{
			ID:    req.ID,
			Type:  "tools/call",
			OK:    res.OK,
			Data:  res,
			Error: res.Error,
		}

	case "skills/list":
		dir := s.resolveSkillsDir()
		items, err := skills.ListSkills(dir)
		if err != nil {
			return WSResponse{
				ID:    req.ID,
				Type:  "skills/list",
				OK:    false,
				Error: err.Error(),
			}
		}
		return WSResponse{
			ID:   req.ID,
			Type: "skills/list",
			OK:   true,
			Data: items,
		}

	case "skills/read":
		dir := s.resolveSkillsDir()
		filename := firstNonEmpty(
			req.Filename,
			req.Name,
			stringFromMap(req.Params, "filename"),
			stringFromMap(req.Params, "name"),
		)
		item, err := skills.ReadSkill(dir, filename)
		if err != nil {
			return WSResponse{
				ID:    req.ID,
				Type:  "skills/read",
				OK:    false,
				Error: err.Error(),
			}
		}
		return WSResponse{
			ID:   req.ID,
			Type: "skills/read",
			OK:   true,
			Data: item,
		}

	default:
		// cloudconnect/* ops from extension clients are relayed to
		// the CloudConnect hub (pending-approval announcements,
		// prompt receipts, and pairing pins).
		if strings.HasPrefix(op, "cloudconnect/") {
			s.mu.RLock()
			hook := s.ccHook
			s.mu.RUnlock()
			if hook == nil {
				return WSResponse{
					ID:    req.ID,
					Type:  op,
					OK:    false,
					Error: "CloudConnect is not active on this desktop",
				}
			}
			params := req.Params
			if params == nil {
				params = map[string]any{}
			}
			data, err := hook(op, params)
			if err != nil {
				return WSResponse{
					ID:    req.ID,
					Type:  op,
					OK:    false,
					Error: err.Error(),
				}
			}
			return WSResponse{
				ID:   req.ID,
				Type: op,
				OK:   true,
				Data: data,
			}
		}
		return WSResponse{
			ID:    req.ID,
			Type:  "error",
			OK:    false,
			Error: fmt.Sprintf("unsupported message type %q", op),
		}
	}
}

// padAccentColors ensures the accent palette always has exactly 3 slots.
func padAccentColors(colors []string) []string {
	out := make([]string, 3)
	for i := 0; i < 3; i++ {
		if i < len(colors) {
			out[i] = colors[i]
		} else {
			out[i] = ""
		}
	}
	return out
}

func (s *Server) resolveSkillsDir() string {
	s.mu.RLock()
	fn := s.skillsDir
	s.mu.RUnlock()
	if fn != nil {
		if d := strings.TrimSpace(fn()); d != "" {
			return d
		}
	}
	return "./skills"
}

func (s *Server) emitStatus(st BridgeStatus) {
	s.mu.RLock()
	fn := s.onStatus
	s.mu.RUnlock()
	if fn != nil {
		fn(st)
	}
}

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

func (c *wsClient) writeJSON(v any) error {
	raw, err := json.Marshal(v)
	if err != nil {
		return err
	}
	return c.writeJSONRaw(raw)
}

// writeJSONRaw sends a pre-marshaled JSON envelope with a write deadline.
func (c *wsClient) writeJSONRaw(raw []byte) error {
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	_ = c.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
	return c.conn.WriteMessage(websocket.TextMessage, raw)
}

func (c *wsClient) closeGracefully() {
	if c.cancel != nil {
		c.cancel()
	}
	c.writeMu.Lock()
	_ = c.conn.WriteControl(
		websocket.CloseMessage,
		websocket.FormatCloseMessage(websocket.CloseGoingAway, "bridge stopping"),
		time.Now().Add(250*time.Millisecond),
	)
	_ = c.conn.Close()
	c.writeMu.Unlock()
}

// IsAllowedOrigin validates WebSocket/CORS origins: allows empty, browser extensions,
// and loopback localhost/127.0.0.1/::1 origins, while rejecting external web origins.
func IsAllowedOrigin(origin string) bool {
	trimmed := strings.TrimSpace(origin)
	if trimmed == "" {
		return true
	}
	if strings.EqualFold(trimmed, "null") {
		return false
	}

	u, err := url.Parse(trimmed)
	if err != nil {
		return false
	}

	scheme := strings.ToLower(u.Scheme)
	switch scheme {
	case "chrome-extension", "moz-extension", "edge-extension", "safari-web-extension", "wails":
		return u.Host != ""
	case "http", "https":
		host := strings.ToLower(u.Hostname())
		return host == "localhost" || host == "127.0.0.1" || host == "::1" || strings.HasSuffix(host, ".localhost")
	default:
		return false
	}
}

func canonicalLoopback(host string) string {
	switch strings.ToLower(strings.TrimSpace(host)) {
	case "", "127.0.0.1", "localhost":
		return "127.0.0.1"
	default:
		return ""
	}
}

func extractToolCallParams(req WSRequest) (string, string, map[string]any, error) {
	serverName := firstNonEmpty(
		req.Server,
		stringFromMap(req.Params, "server"),
	)
	toolName := firstNonEmpty(
		req.Tool,
		req.Name,
		stringFromMap(req.Params, "tool"),
		stringFromMap(req.Params, "name"),
	)
	if toolName == "" {
		return "", "", nil, errors.New("tools/call requires 'tool'")
	}

	var rawArgs any
	switch {
	case req.Arguments != nil:
		rawArgs = req.Arguments
	case req.Args != nil:
		rawArgs = req.Args
	case req.Params != nil && req.Params["arguments"] != nil:
		rawArgs = req.Params["arguments"]
	case req.Params != nil && req.Params["args"] != nil:
		rawArgs = req.Params["args"]
	}

	argsMap, err := coerceArgsMap(rawArgs)
	if err != nil {
		return "", "", nil, err
	}
	return serverName, toolName, argsMap, nil
}

func coerceArgsMap(raw any) (map[string]any, error) {
	if raw == nil {
		return map[string]any{}, nil
	}
	switch v := raw.(type) {
	case map[string]any:
		return v, nil
	case string:
		trimmed := strings.TrimSpace(v)
		if trimmed == "" {
			return map[string]any{}, nil
		}
		var out map[string]any
		if err := json.Unmarshal([]byte(trimmed), &out); err != nil {
			return nil, fmt.Errorf("invalid arguments JSON string: %w", err)
		}
		if out == nil {
			out = map[string]any{}
		}
		return out, nil
	default:
		return nil, errors.New("tools/call arguments must be a JSON object")
	}
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if trimmed := strings.TrimSpace(v); trimmed != "" {
			return trimmed
		}
	}
	return ""
}

func stringFromMap(m map[string]any, key string) string {
	if m == nil {
		return ""
	}
	v, ok := m[key]
	if !ok {
		return ""
	}
	s, _ := v.(string)
	return strings.TrimSpace(s)
}
