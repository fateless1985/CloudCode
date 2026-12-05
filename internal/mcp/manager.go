package mcp

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os/exec"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/cloudcode-oss/cloudcode-desktop/internal/config"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/logs"
)

const (
	defaultInitTimeout  = 5 * time.Second
	defaultToolsTimeout = 3 * time.Second
	defaultCallTimeout  = 30 * time.Second
	stopGraceTimeout    = 500 * time.Millisecond
)

// ServerStatus describes the runtime state of a configured MCP server.
type ServerStatus struct {
	Name      string `json:"name"`
	Enabled   bool   `json:"enabled"`
	Running   bool   `json:"running"`
	ToolCount int    `json:"toolCount"`
	LastError string `json:"lastError"`
	Command   string `json:"command"`
}

// ToolInfo describes a single MCP tool exposed by a running server.
type ToolInfo struct {
	Server      string         `json:"server"`
	Name        string         `json:"name"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema"`
}

// CallToolResult represents the outcome of invoking an MCP tool.
type CallToolResult struct {
	OK         bool   `json:"ok"`
	Server     string `json:"server"`
	Tool       string `json:"tool"`
	DurationMs int64  `json:"durationMs"`
	Output     any    `json:"output"`
	Error      string `json:"error,omitempty"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
	Data    any    `json:"data,omitempty"`
}

type rpcRequest struct {
	JSONRPC string `json:"jsonrpc"`
	ID      *int64 `json:"id,omitempty"`
	Method  string `json:"method"`
	Params  any    `json:"params,omitempty"`
}

type rpcEnvelope struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method,omitempty"`
	Params  json.RawMessage `json:"params,omitempty"`
	Result  json.RawMessage `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
}

type rpcResponse struct {
	Result json.RawMessage
	Error  *rpcError
	Err    error
}

type mcpProcess struct {
	name      string
	cmd       *exec.Cmd
	guard     *processGuard
	stdin     io.WriteCloser
	writeMu   sync.Mutex
	pendingMu sync.Mutex
	nextID    int64
	pending   map[int64]chan rpcResponse
	doneCh    chan struct{}
	doneOnce  sync.Once
	waitCh    chan struct{}
	stopping  atomic.Bool
}

type managedServer struct {
	lifeMu    sync.Mutex
	callMu    sync.Mutex
	mu        sync.Mutex
	cfg       config.MCPServerConfig
	running   bool
	lastError string
	tools     []ToolInfo
	proc      *mcpProcess
}

// Manager manages stdio JSON-RPC 2.0 MCP child processes and tool calls.
type Manager struct {
	logger       *logs.Logger
	initTimeout  time.Duration
	toolsTimeout time.Duration
	callTimeout  time.Duration

	mu       sync.RWMutex
	order    []string
	servers  map[string]*managedServer
	onChange func()
}

// NewManager creates an MCP Manager using the provided logger (optional).
func NewManager(logger *logs.Logger) *Manager {
	return &Manager{
		logger:       logger,
		initTimeout:  defaultInitTimeout,
		toolsTimeout: defaultToolsTimeout,
		callTimeout:  defaultCallTimeout,
		servers:      make(map[string]*managedServer),
	}
}

// SetOnChange registers a callback invoked whenever server state or tool lists change.
func (m *Manager) SetOnChange(fn func()) {
	m.mu.Lock()
	m.onChange = fn
	m.mu.Unlock()
}

// SetTimeouts overrides default handshake, tool discovery, and call timeouts (useful in tests).
func (m *Manager) SetTimeouts(initTimeout, toolsTimeout, callTimeout time.Duration) {
	m.mu.Lock()
	if initTimeout > 0 {
		m.initTimeout = initTimeout
	}
	if toolsTimeout > 0 {
		m.toolsTimeout = toolsTimeout
	}
	if callTimeout > 0 {
		m.callTimeout = callTimeout
	}
	m.mu.Unlock()
}

// SyncServers reconciles the managed server registry with configs, stopping removed,
// disabled, or reconfigured servers cleanly while preserving unchanged running servers.
func (m *Manager) SyncServers(configs []config.MCPServerConfig) {
	desired := make(map[string]config.MCPServerConfig, len(configs))
	order := make([]string, 0, len(configs))
	for _, raw := range configs {
		name := strings.TrimSpace(raw.Name)
		if name == "" {
			continue
		}
		if _, dup := desired[name]; dup {
			continue
		}
		norm := raw
		norm.Name = name
		norm.Command = strings.TrimSpace(raw.Command)
		if norm.Args == nil {
			norm.Args = []string{}
		} else {
			norm.Args = append([]string(nil), raw.Args...)
		}
		desired[name] = norm
		order = append(order, name)
	}

	var toStop []*managedServer

	m.mu.Lock()
	for name, srv := range m.servers {
		newCfg, ok := desired[name]
		if !ok {
			toStop = append(toStop, srv)
			delete(m.servers, name)
			continue
		}
		srv.mu.Lock()
		changed := !sameServerExec(srv.cfg, newCfg) || !newCfg.Enabled
		srv.cfg = newCfg
		if !newCfg.Enabled && srv.proc == nil {
			srv.lastError = ""
			srv.tools = nil
		}
		srv.mu.Unlock()
		if changed {
			toStop = append(toStop, srv)
		}
	}

	for _, name := range order {
		if _, exists := m.servers[name]; !exists {
			m.servers[name] = &managedServer{
				cfg: desired[name],
			}
		}
	}
	m.order = order
	m.mu.Unlock()

	for _, srv := range toStop {
		srv.lifeMu.Lock()
		m.stopServerLocked(srv)
		srv.lifeMu.Unlock()
	}
	m.notifyChange()
}

// StartEnabled starts all enabled servers that are not currently running.
func (m *Manager) StartEnabled() {
	m.mu.RLock()
	var targets []*managedServer
	for _, name := range m.order {
		srv := m.servers[name]
		if srv == nil {
			continue
		}
		srv.mu.Lock()
		shouldStart := srv.cfg.Enabled && !srv.running
		srv.mu.Unlock()
		if shouldStart {
			targets = append(targets, srv)
		}
	}
	m.mu.RUnlock()

	if len(targets) == 0 {
		return
	}

	var wg sync.WaitGroup
	for _, srv := range targets {
		wg.Add(1)
		go func(s *managedServer) {
			defer wg.Done()
			s.lifeMu.Lock()
			err := m.startServerLocked(s)
			s.lifeMu.Unlock()
			if err != nil {
				m.logWarn("mcp:"+s.name(), err.Error())
			}
		}(srv)
	}
	wg.Wait()
}

// StopAll gracefully terminates every running MCP child process.
func (m *Manager) StopAll() {
	m.mu.RLock()
	list := make([]*managedServer, 0, len(m.servers))
	for _, name := range m.order {
		if srv := m.servers[name]; srv != nil {
			list = append(list, srv)
		}
	}
	m.mu.RUnlock()

	var wg sync.WaitGroup
	for _, srv := range list {
		wg.Add(1)
		go func(s *managedServer) {
			defer wg.Done()
			s.lifeMu.Lock()
			m.stopServerLocked(s)
			s.lifeMu.Unlock()
		}(srv)
	}
	wg.Wait()
	m.notifyChange()
}

// RestartServer stops (if running) and starts the named MCP server.
func (m *Manager) RestartServer(name string) error {
	trimmed := strings.TrimSpace(name)
	m.mu.RLock()
	srv := m.servers[trimmed]
	m.mu.RUnlock()
	if srv == nil {
		return fmt.Errorf("mcp server %q not found", name)
	}

	srv.lifeMu.Lock()
	defer srv.lifeMu.Unlock()

	m.stopServerLocked(srv)

	srv.mu.Lock()
	enabled := srv.cfg.Enabled
	if !enabled {
		srv.lastError = "server is disabled"
		srv.mu.Unlock()
		m.notifyChange()
		return fmt.Errorf("mcp server %q is disabled", name)
	}
	srv.mu.Unlock()

	return m.startServerLocked(srv)
}

// ListServers returns a snapshot of all configured MCP servers in registration order.
func (m *Manager) ListServers() []ServerStatus {
	m.mu.RLock()
	order := append([]string(nil), m.order...)
	servers := make([]*managedServer, 0, len(order))
	for _, name := range order {
		if srv := m.servers[name]; srv != nil {
			servers = append(servers, srv)
		}
	}
	m.mu.RUnlock()

	out := make([]ServerStatus, 0, len(servers))
	for _, srv := range servers {
		srv.mu.Lock()
		out = append(out, ServerStatus{
			Name:      srv.cfg.Name,
			Enabled:   srv.cfg.Enabled,
			Running:   srv.running,
			ToolCount: len(srv.tools),
			LastError: srv.lastError,
			Command:   srv.cfg.Command,
		})
		srv.mu.Unlock()
	}
	return out
}

// ListTools returns all discovered tools across running MCP servers.
func (m *Manager) ListTools() []ToolInfo {
	m.mu.RLock()
	order := append([]string(nil), m.order...)
	servers := make([]*managedServer, 0, len(order))
	for _, name := range order {
		if srv := m.servers[name]; srv != nil {
			servers = append(servers, srv)
		}
	}
	m.mu.RUnlock()

	out := make([]ToolInfo, 0)
	for _, srv := range servers {
		srv.mu.Lock()
		if srv.running && len(srv.tools) > 0 {
			for _, t := range srv.tools {
				out = append(out, ToolInfo{
					Server:      t.Server,
					Name:        t.Name,
					Description: t.Description,
					InputSchema: cloneMap(t.InputSchema),
				})
			}
		}
		srv.mu.Unlock()
	}
	return out
}

// FindServerForTool returns the name of the server whose discovered tools match toolName,
// preferring currently running servers before non-running configured servers.
func (m *Manager) FindServerForTool(toolName string) string {
	trimmed := strings.TrimSpace(toolName)
	if m == nil || trimmed == "" {
		return ""
	}

	m.mu.RLock()
	order := append([]string(nil), m.order...)
	servers := make([]*managedServer, 0, len(order))
	for _, name := range order {
		if srv := m.servers[name]; srv != nil {
			servers = append(servers, srv)
		}
	}
	m.mu.RUnlock()

	var configuredMatch string
	for _, srv := range servers {
		srv.mu.Lock()
		running := srv.running
		name := srv.cfg.Name
		matched := false
		for _, t := range srv.tools {
			if t.Name == trimmed {
				matched = true
				break
			}
		}
		srv.mu.Unlock()

		if matched {
			if running {
				return name
			}
			if configuredMatch == "" {
				configuredMatch = name
			}
		}
	}
	return configuredMatch
}

// CallTool invokes a named tool on a running MCP server using a per-server mutex.
// When serverName is empty, it automatically resolves the target server via FindServerForTool.
func (m *Manager) CallTool(ctx context.Context, serverName, toolName string, args map[string]any) (CallToolResult, error) {
	started := time.Now()
	serverName = strings.TrimSpace(serverName)
	toolName = strings.TrimSpace(toolName)
	res := CallToolResult{
		Server: serverName,
		Tool:   toolName,
	}

	if toolName == "" {
		err := errors.New("tool name is required")
		res.Error = err.Error()
		return res, err
	}
	if serverName == "" {
		serverName = m.FindServerForTool(toolName)
		if serverName == "" {
			err := fmt.Errorf("no running MCP server exposes tool %q", toolName)
			res.Error = err.Error()
			return res, err
		}
		res.Server = serverName
	}

	m.mu.RLock()
	srv := m.servers[serverName]
	callTimeout := m.callTimeout
	m.mu.RUnlock()

	if srv == nil {
		err := fmt.Errorf("mcp server %q not found", serverName)
		res.Error = err.Error()
		return res, err
	}

	srv.callMu.Lock()
	defer srv.callMu.Unlock()

	srv.mu.Lock()
	proc := srv.proc
	running := srv.running
	srv.mu.Unlock()

	if !running || proc == nil {
		err := fmt.Errorf("mcp server %q is not running", serverName)
		res.Error = err.Error()
		res.DurationMs = time.Since(started).Milliseconds()
		return res, err
	}

	if ctx == nil {
		ctx = context.Background()
	}
	if _, hasDeadline := ctx.Deadline(); !hasDeadline {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, callTimeout)
		defer cancel()
	}

	if args == nil {
		args = map[string]any{}
	}

	rawResult, rpcErr, err := m.sendRequest(ctx, proc, "tools/call", map[string]any{
		"name":      toolName,
		"arguments": args,
	})
	res.DurationMs = time.Since(started).Milliseconds()

	if err != nil {
		res.Error = err.Error()
		m.logWarn("mcp:"+serverName, fmt.Sprintf("tools/call %s failed: %v", toolName, err))
		return res, err
	}
	if rpcErr != nil {
		err = fmt.Errorf("rpc error %d: %s", rpcErr.Code, rpcErr.Message)
		res.Error = err.Error()
		m.logWarn("mcp:"+serverName, fmt.Sprintf("tools/call %s failed: %v", toolName, err))
		return res, err
	}

	var parsed any
	if len(bytes.TrimSpace(rawResult)) > 0 {
		if unmarshalErr := json.Unmarshal(rawResult, &parsed); unmarshalErr != nil {
			parsed = string(rawResult)
		}
	}
	res.Output = parsed

	if resultMap, ok := parsed.(map[string]any); ok {
		if isErr, _ := resultMap["isError"].(bool); isErr {
			msg := extractErrorText(resultMap)
			if msg == "" {
				msg = "tool reported an error"
			}
			res.OK = false
			res.Error = msg
			res.Output = ""
			return res, errors.New(msg)
		}
	}

	res.OK = true
	srv.mu.Lock()
	if srv.proc == proc && srv.lastError != "" {
		srv.lastError = ""
	}
	srv.mu.Unlock()
	return res, nil
}

func (m *Manager) startServerLocked(srv *managedServer) error {
	srv.mu.Lock()
	cfg := srv.cfg
	if srv.running && srv.proc != nil {
		srv.mu.Unlock()
		return nil
	}
	if !cfg.Enabled {
		srv.lastError = "server is disabled"
		srv.mu.Unlock()
		return errors.New("server is disabled")
	}
	if cfg.Command == "" {
		err := errors.New("command path is empty")
		srv.lastError = err.Error()
		srv.running = false
		srv.tools = nil
		srv.mu.Unlock()
		m.notifyChange()
		return err
	}
	srv.lastError = ""
	srv.mu.Unlock()

	cmd := exec.Command(cfg.Command, cfg.Args...)
	configureCmd(cmd)

	stdin, err := cmd.StdinPipe()
	if err != nil {
		m.setStartFailure(srv, fmt.Errorf("stdin pipe: %w", err))
		return err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		_ = stdin.Close()
		m.setStartFailure(srv, fmt.Errorf("stdout pipe: %w", err))
		return err
	}
	stderr, err := cmd.StderrPipe()
	if err != nil {
		_ = stdin.Close()
		m.setStartFailure(srv, fmt.Errorf("stderr pipe: %w", err))
		return err
	}

	if err := cmd.Start(); err != nil {
		startErr := fmt.Errorf("start %q: %w", cfg.Command, err)
		m.setStartFailure(srv, startErr)
		return startErr
	}

	proc := &mcpProcess{
		name:    cfg.Name,
		cmd:     cmd,
		guard:   attachProcessGuard(cmd),
		stdin:   stdin,
		pending: make(map[int64]chan rpcResponse),
		doneCh:  make(chan struct{}),
		waitCh:  make(chan struct{}),
	}

	var pipesWG sync.WaitGroup
	pipesWG.Add(2)
	go m.readStdout(srv, proc, stdout, &pipesWG)
	go m.drainStderr(proc, stderr, &pipesWG)
	go m.waitProcess(srv, proc, &pipesWG)

	m.mu.RLock()
	initTimeout := m.initTimeout
	toolsTimeout := m.toolsTimeout
	m.mu.RUnlock()

	initCtx, cancelInit := context.WithTimeout(context.Background(), initTimeout)
	defer cancelInit()

	_, rpcErr, err := m.sendRequest(initCtx, proc, "initialize", map[string]any{
		"protocolVersion": "2024-11-05",
		"capabilities":    map[string]any{},
		"clientInfo": map[string]any{
			"name":    "CloudCodeDesktopOSS",
			"version": "0.1.0",
		},
	})
	if err != nil || rpcErr != nil {
		if err == nil {
			err = fmt.Errorf("initialize rpc error %d: %s", rpcErr.Code, rpcErr.Message)
		} else {
			err = fmt.Errorf("initialize: %w", err)
		}
		m.terminateProcess(proc)
		m.setStartFailure(srv, err)
		return err
	}

	if err := m.sendNotification(proc, "notifications/initialized", map[string]any{}); err != nil {
		m.terminateProcess(proc)
		m.setStartFailure(srv, fmt.Errorf("notifications/initialized: %w", err))
		return err
	}

	srv.mu.Lock()
	srv.proc = proc
	srv.running = true
	srv.lastError = ""
	srv.mu.Unlock()
	m.logInfo("mcp:"+cfg.Name, "initialized MCP server")
	m.notifyChange()

	toolsCtx, cancelTools := context.WithTimeout(context.Background(), toolsTimeout)
	defer cancelTools()

	tools, toolsErr := m.fetchTools(toolsCtx, proc, cfg.Name)
	srv.mu.Lock()
	if srv.proc == proc {
		if toolsErr != nil {
			srv.lastError = fmt.Sprintf("tools/list pending: %v", toolsErr)
			srv.tools = nil
			m.logWarn("mcp:"+cfg.Name, srv.lastError)
		} else {
			srv.tools = tools
			srv.lastError = ""
			m.logInfo("mcp:"+cfg.Name, fmt.Sprintf("discovered %d tool(s)", len(tools)))
		}
	}
	srv.mu.Unlock()
	m.notifyChange()
	return nil
}

func (m *Manager) setStartFailure(srv *managedServer, err error) {
	srv.mu.Lock()
	srv.running = false
	srv.proc = nil
	srv.tools = nil
	srv.lastError = err.Error()
	name := srv.cfg.Name
	srv.mu.Unlock()
	m.logError("mcp:"+name, err.Error())
	m.notifyChange()
}

func (m *Manager) stopServerLocked(srv *managedServer) {
	if srv == nil {
		return
	}
	srv.mu.Lock()
	proc := srv.proc
	srv.proc = nil
	srv.running = false
	srv.tools = nil
	srv.mu.Unlock()

	if proc != nil {
		m.terminateProcess(proc)
	}
}

func (m *Manager) terminateProcess(proc *mcpProcess) {
	if proc == nil {
		return
	}
	proc.stopping.Store(true)

	proc.writeMu.Lock()
	if proc.stdin != nil {
		_ = proc.stdin.Close()
	}
	proc.writeMu.Unlock()

	select {
	case <-proc.waitCh:
		proc.failAllPending(errors.New("mcp server stopped"))
		return
	case <-time.After(stopGraceTimeout):
	}

	proc.guard.Terminate()
	if proc.cmd != nil && proc.cmd.Process != nil {
		_ = proc.cmd.Process.Kill()
	}

	select {
	case <-proc.waitCh:
	case <-time.After(2 * time.Second):
	}
	proc.guard.Close()
	proc.closeDone()
	proc.failAllPending(errors.New("mcp server stopped"))
}

func (m *Manager) readStdout(srv *managedServer, proc *mcpProcess, stdout io.Reader, pipesWG *sync.WaitGroup) {
	defer pipesWG.Done()
	defer proc.closeDone()

	reader := bufio.NewReaderSize(stdout, 64*1024)
	for {
		line, err := reader.ReadBytes('\n')
		trimmed := bytes.TrimSpace(line)
		if len(trimmed) > 0 {
			m.handleStdoutLine(srv, proc, trimmed)
		}
		if err != nil {
			if !errors.Is(err, io.EOF) && !proc.stopping.Load() {
				m.logWarn("mcp:"+proc.name, fmt.Sprintf("stdout read error: %v", err))
			}
			proc.failAllPending(errors.New("mcp process closed stdout"))
			return
		}
	}
}

func (m *Manager) handleStdoutLine(srv *managedServer, proc *mcpProcess, line []byte) {
	var env rpcEnvelope
	if err := json.Unmarshal(line, &env); err != nil {
		m.logWarn("mcp:"+proc.name, fmt.Sprintf("non-JSON stdout: %s", string(line)))
		return
	}

	trimmedID := bytes.TrimSpace(env.ID)
	hasID := len(trimmedID) > 0 && !bytes.Equal(trimmedID, []byte("null"))

	// Server-initiated JSON-RPC requests carry both "method" and "id"; never route them as responses.
	if env.Method != "" && hasID {
		rawID := append(json.RawMessage(nil), trimmedID...)
		method := env.Method
		go func() {
			if method == "ping" {
				_ = proc.writeMessage(map[string]any{
					"jsonrpc": "2.0",
					"id":      rawID,
					"result":  map[string]any{},
				})
				return
			}
			_ = proc.writeMessage(map[string]any{
				"jsonrpc": "2.0",
				"id":      rawID,
				"error": map[string]any{
					"code":    -32601,
					"message": fmt.Sprintf("client does not support server request %q", method),
				},
			})
		}()
		return
	}

	if hasID {
		var id int64
		if err := json.Unmarshal(trimmedID, &id); err != nil {
			m.logWarn("mcp:"+proc.name, fmt.Sprintf("unexpected JSON-RPC id %s", string(trimmedID)))
			return
		}
		proc.deliver(id, rpcResponse{
			Result: env.Result,
			Error:  env.Error,
		})
		return
	}

	if env.Method == "notifications/tools/list_changed" {
		go m.refreshToolsAsync(srv, proc)
	}
}

func (m *Manager) refreshToolsAsync(srv *managedServer, proc *mcpProcess) {
	if proc.stopping.Load() {
		return
	}
	srv.callMu.Lock()
	defer srv.callMu.Unlock()

	srv.mu.Lock()
	active := srv.proc == proc && srv.running
	name := srv.cfg.Name
	srv.mu.Unlock()
	if !active {
		return
	}

	m.mu.RLock()
	timeout := m.toolsTimeout
	m.mu.RUnlock()

	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()

	tools, err := m.fetchTools(ctx, proc, name)
	srv.mu.Lock()
	if srv.proc == proc && srv.running {
		if err != nil {
			srv.lastError = fmt.Sprintf("tools refresh failed: %v", err)
		} else {
			srv.tools = tools
			srv.lastError = ""
		}
	}
	srv.mu.Unlock()
	m.notifyChange()
}

func (m *Manager) drainStderr(proc *mcpProcess, stderr io.Reader, pipesWG *sync.WaitGroup) {
	defer pipesWG.Done()
	reader := bufio.NewReaderSize(stderr, 16*1024)
	for {
		line, err := reader.ReadString('\n')
		msg := strings.TrimSpace(line)
		if msg != "" {
			m.logWarn("mcp:"+proc.name, msg)
		}
		if err != nil {
			return
		}
	}
}

func (m *Manager) waitProcess(srv *managedServer, proc *mcpProcess, pipesWG *sync.WaitGroup) {
	defer close(proc.waitCh)
	pipesWG.Wait()

	waitErr := proc.cmd.Wait()
	proc.guard.Close()
	proc.closeDone()
	proc.failAllPending(errors.New("mcp process exited"))

	srv.mu.Lock()
	if srv.proc == proc {
		srv.proc = nil
		srv.running = false
		srv.tools = nil
		if !proc.stopping.Load() {
			if waitErr != nil {
				srv.lastError = fmt.Sprintf("process exited: %v", waitErr)
			} else {
				srv.lastError = "process exited unexpectedly"
			}
			m.logWarn("mcp:"+proc.name, srv.lastError)
		}
	}
	srv.mu.Unlock()
	m.notifyChange()
}

func (m *Manager) sendRequest(ctx context.Context, proc *mcpProcess, method string, params any) (json.RawMessage, *rpcError, error) {
	id, ch := proc.registerPending()
	defer proc.removePending(id)

	req := rpcRequest{
		JSONRPC: "2.0",
		ID:      &id,
		Method:  method,
		Params:  params,
	}
	if err := proc.writeMessage(req); err != nil {
		return nil, nil, err
	}

	select {
	case resp := <-ch:
		return resp.Result, resp.Error, resp.Err
	case <-proc.doneCh:
		return nil, nil, errors.New("mcp process exited before responding")
	case <-ctx.Done():
		return nil, nil, ctx.Err()
	}
}

func (m *Manager) sendNotification(proc *mcpProcess, method string, params any) error {
	return proc.writeMessage(rpcRequest{
		JSONRPC: "2.0",
		Method:  method,
		Params:  params,
	})
}

func (m *Manager) fetchTools(ctx context.Context, proc *mcpProcess, serverName string) ([]ToolInfo, error) {
	var all []ToolInfo
	var cursor string

	for {
		params := map[string]any{}
		if cursor != "" {
			params["cursor"] = cursor
		}
		raw, rpcErr, err := m.sendRequest(ctx, proc, "tools/list", params)
		if err != nil {
			return nil, err
		}
		if rpcErr != nil {
			return nil, fmt.Errorf("rpc error %d: %s", rpcErr.Code, rpcErr.Message)
		}

		var page struct {
			Tools []struct {
				Name        string         `json:"name"`
				Description string         `json:"description"`
				InputSchema map[string]any `json:"inputSchema"`
			} `json:"tools"`
			NextCursor string `json:"nextCursor"`
		}
		if err := json.Unmarshal(raw, &page); err != nil {
			return nil, fmt.Errorf("decode tools/list response: %w", err)
		}

		for _, t := range page.Tools {
			schema := cloneMap(t.InputSchema)
			if schema == nil {
				schema = map[string]any{"type": "object", "properties": map[string]any{}}
			}
			all = append(all, ToolInfo{
				Server:      serverName,
				Name:        t.Name,
				Description: t.Description,
				InputSchema: schema,
			})
		}

		if page.NextCursor == "" || page.NextCursor == cursor {
			break
		}
		cursor = page.NextCursor
	}

	sort.Slice(all, func(i, j int) bool {
		return all[i].Name < all[j].Name
	})
	return all, nil
}

func (p *mcpProcess) registerPending() (int64, chan rpcResponse) {
	p.pendingMu.Lock()
	p.nextID++
	id := p.nextID
	ch := make(chan rpcResponse, 1)
	p.pending[id] = ch
	p.pendingMu.Unlock()
	return id, ch
}

func (p *mcpProcess) removePending(id int64) {
	p.pendingMu.Lock()
	delete(p.pending, id)
	p.pendingMu.Unlock()
}

func (p *mcpProcess) deliver(id int64, resp rpcResponse) {
	p.pendingMu.Lock()
	ch, ok := p.pending[id]
	if ok {
		delete(p.pending, id)
	}
	p.pendingMu.Unlock()
	if ok {
		ch <- resp
	}
}

func (p *mcpProcess) failAllPending(err error) {
	p.pendingMu.Lock()
	for id, ch := range p.pending {
		delete(p.pending, id)
		ch <- rpcResponse{Err: err}
	}
	p.pendingMu.Unlock()
}

func (p *mcpProcess) closeDone() {
	p.doneOnce.Do(func() {
		close(p.doneCh)
	})
}

func (p *mcpProcess) writeMessage(msg any) error {
	payload, err := json.Marshal(msg)
	if err != nil {
		return fmt.Errorf("marshal json-rpc: %w", err)
	}
	payload = append(payload, '\n')

	p.writeMu.Lock()
	defer p.writeMu.Unlock()
	if p.stdin == nil {
		return errors.New("stdin is closed")
	}
	_, err = p.stdin.Write(payload)
	return err
}

func (s *managedServer) name() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.cfg.Name
}

func (m *Manager) notifyChange() {
	m.mu.RLock()
	fn := m.onChange
	m.mu.RUnlock()
	if fn != nil {
		fn()
	}
}

func (m *Manager) logInfo(source, msg string) {
	if m.logger != nil {
		m.logger.Info(source, msg)
	}
}

func (m *Manager) logWarn(source, msg string) {
	if m.logger != nil {
		m.logger.Warn(source, msg)
	}
}

func (m *Manager) logError(source, msg string) {
	if m.logger != nil {
		m.logger.Error(source, msg)
	}
}

func sameServerExec(a, b config.MCPServerConfig) bool {
	if a.Command != b.Command || len(a.Args) != len(b.Args) {
		return false
	}
	for i := range a.Args {
		if a.Args[i] != b.Args[i] {
			return false
		}
	}
	return true
}

func extractErrorText(resultMap map[string]any) string {
	rawContent, ok := resultMap["content"].([]any)
	if !ok {
		return ""
	}
	var parts []string
	for _, item := range rawContent {
		obj, ok := item.(map[string]any)
		if !ok {
			continue
		}
		if txt, ok := obj["text"].(string); ok && strings.TrimSpace(txt) != "" {
			parts = append(parts, strings.TrimSpace(txt))
		}
	}
	return strings.Join(parts, "\n")
}

func cloneMap(src map[string]any) map[string]any {
	if src == nil {
		return nil
	}
	raw, err := json.Marshal(src)
	if err != nil {
		return nil
	}
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil
	}
	return out
}
