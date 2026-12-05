package bridge

import (
	"bufio"
	"context"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gorilla/websocket"

	"github.com/cloudcode-oss/cloudcode-desktop/internal/config"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/logs"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/mcp"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/skills"
)

// TestHelperBridgeMCP provides a lightweight stdio MCP server for bridge_test.go.
func TestHelperBridgeMCP(t *testing.T) {
	isHelper := false
	for _, arg := range os.Args {
		if arg == "helper-bridge-mcp" {
			isHelper = true
			break
		}
	}
	if !isHelper {
		return
	}

	reader := bufio.NewReader(os.Stdin)
	writer := bufio.NewWriter(os.Stdout)
	for {
		line, err := reader.ReadBytes('\n')
		if len(line) > 0 {
			var req struct {
				ID     json.RawMessage `json:"id"`
				Method string          `json:"method"`
				Params json.RawMessage `json:"params"`
			}
			if uErr := json.Unmarshal(line, &req); uErr == nil && len(req.ID) > 0 && string(req.ID) != "null" {
				var resp map[string]any
				switch req.Method {
				case "initialize":
					resp = map[string]any{
						"jsonrpc": "2.0",
						"id":      json.RawMessage(req.ID),
						"result": map[string]any{
							"protocolVersion": "2024-11-05",
							"capabilities":    map[string]any{},
							"serverInfo":      map[string]any{"name": "bridge-mock", "version": "1.0.0"},
						},
					}
				case "tools/list":
					resp = map[string]any{
						"jsonrpc": "2.0",
						"id":      json.RawMessage(req.ID),
						"result": map[string]any{
							"tools": []map[string]any{
								{
									"name":        "ping_tool",
									"description": "Returns pong",
									"inputSchema": map[string]any{"type": "object"},
								},
							},
						},
					}
				case "tools/call":
					var p struct {
						Name      string         `json:"name"`
						Arguments map[string]any `json:"arguments"`
					}
					_ = json.Unmarshal(req.Params, &p)
					val, _ := p.Arguments["value"].(string)
					resp = map[string]any{
						"jsonrpc": "2.0",
						"id":      json.RawMessage(req.ID),
						"result": map[string]any{
							"content": []map[string]any{
								{"type": "text", "text": "pong:" + val},
							},
							"isError": false,
						},
					}
				}
				b, _ := json.Marshal(resp)
				_, _ = writer.Write(append(b, '\n'))
				_ = writer.Flush()
			}
		}
		if err != nil {
			os.Exit(0)
		}
	}
}

func TestIsAllowedOrigin(t *testing.T) {
	allowed := []string{
		"",
		"http://localhost",
		"http://localhost:5173",
		"https://127.0.0.1:8080",
		"http://[::1]:3000",
		"http://wails.localhost:34115",
		"chrome-extension://abcdefghijklmnop",
		"moz-extension://1234-5678",
	}
	for _, orig := range allowed {
		if !IsAllowedOrigin(orig) {
			t.Fatalf("expected origin %q to be allowed", orig)
		}
	}

	rejected := []string{
		"null",
		"https://evil.com",
		"http://example.org:8080",
		"http://localhost.evil.com",
		"http://192.168.1.100:3000",
		"file://",
	}
	for _, orig := range rejected {
		if IsAllowedOrigin(orig) {
			t.Fatalf("expected origin %q to be rejected", orig)
		}
	}
}

func TestBridgeHTTPHealthAndWebSocketRoundTrip(t *testing.T) {
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}

	skillsDir := filepath.Join(t.TempDir(), "skills")
	if err := skills.SaveSkill(skillsDir, "guide.md", "# Guide\n\nHelpful Roblox notes."); err != nil {
		t.Fatal(err)
	}

	logger := logs.New(100)
	mgr := mcp.NewManager(logger)
	mgr.SyncServers([]config.MCPServerConfig{
		{
			Name:    "studio",
			Command: exe,
			Args:    []string{"-test.run=^TestHelperBridgeMCP$", "--", "helper-bridge-mcp"},
			Enabled: true,
		},
	})
	mgr.StartEnabled()
	defer mgr.StopAll()

	var statusMu sync.Mutex
	var statusUpdates []BridgeStatus
	srv := NewServer(Options{
		Host:      "127.0.0.1",
		Port:      0,
		Version:   "0.1.0-test",
		MCP:       mgr,
		Logger:    logger,
		SkillsDir: func() string { return skillsDir },
		OnStatus: func(st BridgeStatus) {
			statusMu.Lock()
			statusUpdates = append(statusUpdates, st)
			statusMu.Unlock()
		},
	})

	if err := srv.Start(context.Background()); err != nil {
		t.Fatalf("Start bridge failed: %v", err)
	}
	defer func() { _ = srv.Stop(context.Background()) }()

	st := srv.Status()
	if !st.Running || st.Host != "127.0.0.1" || st.Port <= 0 {
		t.Fatalf("unexpected running status: %+v", st)
	}

	// Verify HTTP /health endpoint.
	resp, err := http.Get("http://127.0.0.1:" + itoa(st.Port) + "/health")
	if err != nil {
		t.Fatalf("GET /health failed: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on /health, got %d", resp.StatusCode)
	}
	var health BridgeStatus
	if err := json.NewDecoder(resp.Body).Decode(&health); err != nil {
		t.Fatalf("decode /health failed: %v", err)
	}
	if !health.Running || health.Version != "0.1.0-test" || health.Port != st.Port {
		t.Fatalf("unexpected /health payload: %+v", health)
	}

	// Verify non-localhost origin is rejected on WebSocket dial.
	badHeader := http.Header{}
	badHeader.Set("Origin", "https://evil.example.com")
	badConn, badHTTPResp, badErr := websocket.DefaultDialer.Dial(st.WSURL, badHeader)
	if badErr == nil {
		_ = badConn.Close()
		t.Fatalf("expected non-localhost origin to be rejected")
	}
	if badHTTPResp != nil && badHTTPResp.StatusCode != http.StatusForbidden {
		t.Fatalf("expected 403 Forbidden for bad origin, got %d", badHTTPResp.StatusCode)
	}

	// Connect allowed chrome-extension origin.
	goodHeader := http.Header{}
	goodHeader.Set("Origin", "chrome-extension://cloudcodeextensionid")
	ws, _, err := websocket.DefaultDialer.Dial(st.WSURL, goodHeader)
	if err != nil {
		t.Fatalf("allowed WS dial failed: %v", err)
	}
	defer ws.Close()

	// Wait briefly for server to register client count.
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) && srv.Status().Clients != 1 {
		time.Sleep(10 * time.Millisecond)
	}
	if srv.Status().Clients != 1 {
		t.Fatalf("expected 1 connected client, got %d", srv.Status().Clients)
	}

	sendAndRead := func(req map[string]any) WSResponse {
		if err := ws.WriteJSON(req); err != nil {
			t.Fatalf("WriteJSON failed: %v", err)
		}
		var out WSResponse
		if err := ws.ReadJSON(&out); err != nil {
			t.Fatalf("ReadJSON failed: %v", err)
		}
		return out
	}

	// 1. ping -> pong
	pong := sendAndRead(map[string]any{"id": "1", "type": "ping"})
	if !pong.OK || pong.Type != "pong" || pong.ID != "1" {
		t.Fatalf("unexpected pong: %+v", pong)
	}

	// 2. status
	wsStatus := sendAndRead(map[string]any{"id": "2", "type": "status"})
	if !wsStatus.OK || wsStatus.Type != "status" {
		t.Fatalf("unexpected ws status: %+v", wsStatus)
	}

	// 3. tools/list
	toolsResp := sendAndRead(map[string]any{"id": "3", "type": "tools/list"})
	if !toolsResp.OK || toolsResp.Type != "tools/list" {
		t.Fatalf("unexpected tools/list: %+v", toolsResp)
	}
	rawTools, _ := json.Marshal(toolsResp.Data)
	var toolList []mcp.ToolInfo
	_ = json.Unmarshal(rawTools, &toolList)
	if len(toolList) != 1 || toolList[0].Name != "ping_tool" {
		t.Fatalf("expected ping_tool in WS tools/list, got %+v", toolList)
	}

	// 4. tools/call
	callResp := sendAndRead(map[string]any{
		"id":        "4",
		"type":      "tools/call",
		"server":    "studio",
		"tool":      "ping_tool",
		"arguments": map[string]any{"value": "abc"},
	})
	if !callResp.OK || callResp.Type != "tools/call" {
		t.Fatalf("unexpected tools/call response: %+v", callResp)
	}
	rawCall, _ := json.Marshal(callResp.Data)
	if string(rawCall) == "" || !containsSubstr(string(rawCall), "pong:abc") {
		t.Fatalf("expected pong:abc in call output, got %s", string(rawCall))
	}

	// 5. skills/list
	skillsListResp := sendAndRead(map[string]any{"id": "5", "type": "skills/list"})
	if !skillsListResp.OK || skillsListResp.Type != "skills/list" {
		t.Fatalf("unexpected skills/list: %+v", skillsListResp)
	}

	// 6. skills/read (valid + traversal rejection)
	skillReadResp := sendAndRead(map[string]any{"id": "6", "type": "skills/read", "filename": "guide.md"})
	if !skillReadResp.OK || skillReadResp.Type != "skills/read" {
		t.Fatalf("unexpected skills/read: %+v", skillReadResp)
	}
	skillBadResp := sendAndRead(map[string]any{"id": "7", "type": "skills/read", "filename": "../secret.md"})
	if skillBadResp.OK || skillBadResp.Error == "" {
		t.Fatalf("expected traversal rejection in skills/read, got %+v", skillBadResp)
	}

	// Stop closes listener and connections cleanly.
	if err := srv.Stop(context.Background()); err != nil {
		t.Fatalf("Stop failed: %v", err)
	}
	if srv.Status().Running || srv.Status().Clients != 0 {
		t.Fatalf("expected stopped status with 0 clients, got %+v", srv.Status())
	}

	statusMu.Lock()
	if len(statusUpdates) < 3 {
		t.Fatalf("expected start, connect, and stop OnStatus callbacks, got %d", len(statusUpdates))
	}
	statusMu.Unlock()

	// Verify server can cleanly restart after Stop.
	srv.UpdateConfig("127.0.0.1", 0, nil)
	if err := srv.Start(context.Background()); err != nil {
		t.Fatalf("Restart Start failed: %v", err)
	}
	if !srv.Status().Running {
		t.Fatalf("expected running after restart")
	}
	if err := srv.Stop(context.Background()); err != nil {
		t.Fatalf("Restart Stop failed: %v", err)
	}
}

func TestBridgeRejectsNonLoopbackHost(t *testing.T) {
	srv := NewServer(Options{Host: "0.0.0.0", Port: 0})
	if err := srv.Start(context.Background()); err == nil {
		_ = srv.Stop(context.Background())
		t.Fatalf("expected non-loopback host 0.0.0.0 to be rejected")
	}
}

func TestBridgeServersListAndAutoResolveToolCall(t *testing.T) {
	if maxWSMessageBytes != 16*1024*1024 {
		t.Fatalf("expected maxWSMessageBytes=16MB, got %d", maxWSMessageBytes)
	}

	// 1. servers/list with nil MCP manager returns an empty JSON array [].
	nilMCPSrv := NewServer(Options{Host: "127.0.0.1", Port: 0})
	nilResp := nilMCPSrv.dispatchWSMessage(context.Background(), []byte(`{"id":"nil-1","type":"servers/list"}`))
	if !nilResp.OK || nilResp.Type != "servers/list" {
		t.Fatalf("expected OK servers/list response with nil MCP, got %+v", nilResp)
	}
	encodedNil, err := json.Marshal(nilResp)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(encodedNil), `"data":[]`) {
		t.Fatalf("expected servers/list with nil MCP to encode data as [], got %s", string(encodedNil))
	}

	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}

	logger := logs.New(100)
	mgr := mcp.NewManager(logger)
	mgr.SyncServers([]config.MCPServerConfig{
		{
			Name:    "studio",
			Command: exe,
			Args:    []string{"-test.run=^TestHelperBridgeMCP$", "--", "helper-bridge-mcp"},
			Enabled: true,
		},
		{
			Name:    "offline",
			Command: exe,
			Args:    []string{},
			Enabled: false,
		},
	})
	mgr.StartEnabled()
	defer mgr.StopAll()

	srv := NewServer(Options{
		Host:   "127.0.0.1",
		Port:   0,
		MCP:    mgr,
		Logger: logger,
	})
	if err := srv.Start(context.Background()); err != nil {
		t.Fatalf("Start bridge failed: %v", err)
	}
	defer func() { _ = srv.Stop(context.Background()) }()

	hdr := http.Header{}
	hdr.Set("Origin", "chrome-extension://cloudcodeextensionid")
	ws, _, err := websocket.DefaultDialer.Dial(srv.Status().WSURL+"/ws", hdr)
	if err != nil {
		t.Fatalf("WS dial failed: %v", err)
	}
	defer ws.Close()

	sendAndRead := func(req map[string]any) WSResponse {
		if err := ws.WriteJSON(req); err != nil {
			t.Fatalf("WriteJSON failed: %v", err)
		}
		var out WSResponse
		if err := ws.ReadJSON(&out); err != nil {
			t.Fatalf("ReadJSON failed: %v", err)
		}
		return out
	}

	// 2. servers/list returns configured and running MCP server statuses.
	srvListResp := sendAndRead(map[string]any{"id": "srv-1", "type": "servers/list"})
	if !srvListResp.OK || srvListResp.Type != "servers/list" {
		t.Fatalf("unexpected servers/list response: %+v", srvListResp)
	}
	rawServers, _ := json.Marshal(srvListResp.Data)
	var servers []mcp.ServerStatus
	if err := json.Unmarshal(rawServers, &servers); err != nil {
		t.Fatalf("unmarshal servers/list data failed: %v", err)
	}
	if len(servers) != 2 || servers[0].Name != "studio" || !servers[0].Running || servers[0].ToolCount != 1 || servers[1].Name != "offline" || servers[1].Running {
		t.Fatalf("unexpected servers/list payload: %+v", servers)
	}

	// 3. tools/call without explicit server auto-resolves server via FindServerForTool.
	autoResp := sendAndRead(map[string]any{
		"id":        "auto-1",
		"type":      "tools/call",
		"tool":      "ping_tool",
		"arguments": map[string]any{"value": "ws-auto"},
	})
	if !autoResp.OK || autoResp.Type != "tools/call" {
		t.Fatalf("expected auto-resolved tools/call to succeed, got %+v", autoResp)
	}
	rawAuto, _ := json.Marshal(autoResp.Data)
	var callResult mcp.CallToolResult
	if err := json.Unmarshal(rawAuto, &callResult); err != nil {
		t.Fatalf("unmarshal CallToolResult failed: %v", err)
	}
	if callResult.Server != "studio" || !strings.Contains(string(rawAuto), "pong:ws-auto") {
		t.Fatalf("unexpected auto-resolved tools/call result: %s", string(rawAuto))
	}

	// 4. tools/call with explicit empty server and "name" field also resolves cleanly.
	emptyServerResp := sendAndRead(map[string]any{
		"id":     "auto-2",
		"type":   "tools/call",
		"server": " ",
		"name":   "ping_tool",
		"args":   map[string]any{"value": "named"},
	})
	if !emptyServerResp.OK || !strings.Contains(func() string { b, _ := json.Marshal(emptyServerResp.Data); return string(b) }(), "pong:named") {
		t.Fatalf("expected empty server + name tools/call to succeed, got %+v", emptyServerResp)
	}

	// 5. tools/call without server for an unknown tool returns a clear error.
	missingToolResp := sendAndRead(map[string]any{
		"id":   "auto-3",
		"type": "tools/call",
		"tool": "nonexistent_tool",
	})
	if missingToolResp.OK || !strings.Contains(missingToolResp.Error, "nonexistent_tool") {
		t.Fatalf("expected clear error for unknown tool without server, got %+v", missingToolResp)
	}

	// 6. tools/call missing tool/name returns requires 'tool'.
	noToolResp := sendAndRead(map[string]any{
		"id":     "auto-4",
		"type":   "tools/call",
		"server": "studio",
	})
	if noToolResp.OK || !strings.Contains(noToolResp.Error, "requires 'tool'") {
		t.Fatalf("expected requires 'tool' error, got %+v", noToolResp)
	}

	// 7. Messages >4 MB (within 16 MB limit) succeed without hitting read limit.
	largeValue := strings.Repeat("A", 5*1024*1024)
	largeResp := sendAndRead(map[string]any{
		"id":        "big-1",
		"type":      "tools/call",
		"tool":      "ping_tool",
		"arguments": map[string]any{"value": largeValue},
	})
	if !largeResp.OK {
		t.Fatalf("expected >4MB WS tools/call to succeed within 16MB limit, got error=%q", largeResp.Error)
	}
}

func itoa(n int) string {
	b, _ := json.Marshal(n)
	return string(b)
}

func containsSubstr(s, sub string) bool {
	return len(sub) == 0 || (len(s) >= len(sub) && indexString(s, sub) >= 0)
}

func indexString(s, sub string) int {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return i
		}
	}
	return -1
}
