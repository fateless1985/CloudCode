package mcp

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/cloudcode-oss/cloudcode-desktop/internal/config"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/logs"
)

// TestHelperMCPProcess acts as a real stdio JSON-RPC 2.0 MCP child process when invoked
// with "helper-mcp" (or "helper-mcp-hang-tools") via os.Executable().
func TestHelperMCPProcess(t *testing.T) {
	mode := ""
	for _, arg := range os.Args {
		if arg == "helper-mcp" || arg == "helper-mcp-hang-tools" {
			mode = arg
			break
		}
	}
	if mode == "" {
		return
	}

	fmt.Fprintln(os.Stderr, "helper-mcp starting on stdio")
	reader := bufio.NewReader(os.Stdin)
	writer := bufio.NewWriter(os.Stdout)

	for {
		line, err := reader.ReadBytes('\n')
		if len(line) > 0 {
			var req struct {
				JSONRPC string          `json:"jsonrpc"`
				ID      json.RawMessage `json:"id"`
				Method  string          `json:"method"`
				Params  json.RawMessage `json:"params"`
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
							"capabilities":    map[string]any{"tools": map[string]any{}},
							"serverInfo":      map[string]any{"name": "mock-mcp", "version": "1.0.0"},
						},
					}
				case "tools/list":
					if mode == "helper-mcp-hang-tools" {
						// Simulate StudioMCP.exe waiting while Roblox Studio is closed.
						continue
					}
					var p struct {
						Cursor string `json:"cursor"`
					}
					_ = json.Unmarshal(req.Params, &p)
					if p.Cursor == "" {
						resp = map[string]any{
							"jsonrpc": "2.0",
							"id":      json.RawMessage(req.ID),
							"result": map[string]any{
								"tools": []map[string]any{
									{
										"name":        "echo",
										"description": "Echoes a message",
										"inputSchema": map[string]any{
											"type": "object",
											"properties": map[string]any{
												"text": map[string]any{"type": "string"},
											},
										},
									},
								},
								"nextCursor": "page2",
							},
						}
					} else {
						resp = map[string]any{
							"jsonrpc": "2.0",
							"id":      json.RawMessage(req.ID),
							"result": map[string]any{
								"tools": []map[string]any{
									{
										"name":        "fail_tool",
										"description": "Returns an MCP tool error",
										"inputSchema": map[string]any{"type": "object"},
									},
								},
							},
						}
					}
				case "tools/call":
					var p struct {
						Name      string         `json:"name"`
						Arguments map[string]any `json:"arguments"`
					}
					_ = json.Unmarshal(req.Params, &p)
					switch p.Name {
					case "echo":
						text, _ := p.Arguments["text"].(string)
						time.Sleep(15 * time.Millisecond)
						resp = map[string]any{
							"jsonrpc": "2.0",
							"id":      json.RawMessage(req.ID),
							"result": map[string]any{
								"content": []map[string]any{
									{"type": "text", "text": "echo:" + text},
								},
								"isError": false,
							},
						}
					case "fail_tool":
						resp = map[string]any{
							"jsonrpc": "2.0",
							"id":      json.RawMessage(req.ID),
							"result": map[string]any{
								"content": []map[string]any{
									{"type": "text", "text": "intentional tool error"},
								},
								"isError": true,
							},
						}
					default:
						resp = map[string]any{
							"jsonrpc": "2.0",
							"id":      json.RawMessage(req.ID),
							"error":   map[string]any{"code": -32601, "message": "tool not found"},
						}
					}
				default:
					resp = map[string]any{
						"jsonrpc": "2.0",
						"id":      json.RawMessage(req.ID),
						"error":   map[string]any{"code": -32601, "message": "method not found"},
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

func TestManagerLifecycleAndToolRoundTrip(t *testing.T) {
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}

	logger := logs.New(100)
	mgr := NewManager(logger)
	mgr.SetTimeouts(5*time.Second, 5*time.Second, 5*time.Second)

	mgr.SyncServers([]config.MCPServerConfig{
		{
			Name:        "mock",
			Command:     exe,
			Args:        []string{"-test.run=^TestHelperMCPProcess$", "--", "helper-mcp"},
			Enabled:     true,
			Description: "Mock stdio MCP server",
		},
		{
			Name:        "missing",
			Command:     `Z:\nonexistent-path\does-not-exist-mcp.exe`,
			Args:        []string{},
			Enabled:     true,
			Description: "Missing binary test",
		},
		{
			Name:    "disabled",
			Command: exe,
			Args:    []string{},
			Enabled: false,
		},
	})

	mgr.StartEnabled()
	defer mgr.StopAll()

	servers := mgr.ListServers()
	if len(servers) != 3 {
		t.Fatalf("expected 3 servers, got %d", len(servers))
	}
	if !servers[0].Running || servers[0].ToolCount != 2 || servers[0].LastError != "" {
		t.Fatalf("mock server expected running with 2 tools, got %+v", servers[0])
	}
	if servers[1].Running || servers[1].LastError == "" {
		t.Fatalf("missing server expected stopped with lastError, got %+v", servers[1])
	}
	if servers[2].Running || servers[2].Enabled {
		t.Fatalf("disabled server expected disabled and stopped, got %+v", servers[2])
	}

	tools := mgr.ListTools()
	if len(tools) != 2 || tools[0].Name != "echo" || tools[1].Name != "fail_tool" {
		t.Fatalf("unexpected tools list: %+v", tools)
	}

	// Concurrent CallTool calls must serialize safely via per-server mutex.
	var wg sync.WaitGroup
	for i := 0; i < 4; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			res, callErr := mgr.CallTool(context.Background(), "mock", "echo", map[string]any{
				"text": fmt.Sprintf("msg-%d", idx),
			})
			if callErr != nil || !res.OK {
				t.Errorf("CallTool #%d failed: err=%v res=%+v", idx, callErr, res)
			}
			raw, _ := json.Marshal(res.Output)
			if !strings.Contains(string(raw), fmt.Sprintf("echo:msg-%d", idx)) {
				t.Errorf("CallTool #%d unexpected output: %s", idx, string(raw))
			}
		}(i)
	}
	wg.Wait()

	// Tool returning isError=true sets OK=false and Error.
	failRes, failErr := mgr.CallTool(context.Background(), "mock", "fail_tool", nil)
	if failErr == nil || failRes.OK || !strings.Contains(failRes.Error, "intentional tool error") {
		t.Fatalf("expected tool error result, got err=%v res=%+v", failErr, failRes)
	}

	// RestartServer cleanly restarts mock server.
	if err := mgr.RestartServer("mock"); err != nil {
		t.Fatalf("RestartServer failed: %v", err)
	}
	resAfter, err := mgr.CallTool(context.Background(), "mock", "echo", map[string]any{"text": "restarted"})
	if err != nil || !resAfter.OK {
		t.Fatalf("CallTool after restart failed: err=%v res=%+v", err, resAfter)
	}

	// Verify stderr drain logged helper startup message.
	foundStderr := false
	for _, entry := range logger.GetLogs(50) {
		if entry.Source == "mcp:mock" && strings.Contains(entry.Message, "helper-mcp starting on stdio") {
			foundStderr = true
			break
		}
	}
	if !foundStderr {
		t.Fatalf("expected stderr line from mock server in logger, logs=%+v", logger.GetLogs(50))
	}

	mgr.StopAll()
	afterStop := mgr.ListServers()
	if afterStop[0].Running {
		t.Fatalf("expected mock server stopped after StopAll, got %+v", afterStop[0])
	}
}

func TestManagerToolsListTimeoutAndCleanStop(t *testing.T) {
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}

	logger := logs.New(50)
	mgr := NewManager(logger)
	mgr.SetTimeouts(2*time.Second, 250*time.Millisecond, 1*time.Second)

	mgr.SyncServers([]config.MCPServerConfig{
		{
			Name:    "roblox-closed",
			Command: exe,
			Args:    []string{"-test.run=^TestHelperMCPProcess$", "--", "helper-mcp-hang-tools"},
			Enabled: true,
		},
	})

	start := time.Now()
	mgr.StartEnabled()
	elapsed := time.Since(start)
	defer mgr.StopAll()

	if elapsed > 3*time.Second {
		t.Fatalf("StartEnabled hung too long on pending tools/list: %v", elapsed)
	}

	servers := mgr.ListServers()
	if len(servers) != 1 {
		t.Fatalf("expected 1 server, got %d", len(servers))
	}
	if !servers[0].Running || servers[0].ToolCount != 0 || servers[0].LastError == "" {
		t.Fatalf("expected running server with 0 tools and lastError set, got %+v", servers[0])
	}

	mgr.StopAll()
	if mgr.ListServers()[0].Running {
		t.Fatalf("expected server stopped cleanly after StopAll")
	}
}

func TestManagerFindServerForToolAndAutoResolve(t *testing.T) {
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}

	mgr := NewManager(logs.New(50))
	mgr.SetTimeouts(5*time.Second, 5*time.Second, 5*time.Second)

	mgr.SyncServers([]config.MCPServerConfig{
		{
			Name:    "stopped-cached",
			Command: exe,
			Args:    []string{},
			Enabled: false,
		},
		{
			Name:    "mock",
			Command: exe,
			Args:    []string{"-test.run=^TestHelperMCPProcess$", "--", "helper-mcp"},
			Enabled: true,
		},
	})

	// Seed cached tools on the non-running configured server to verify running-server priority
	// and configured-server fallback.
	mgr.mu.RLock()
	stoppedSrv := mgr.servers["stopped-cached"]
	mgr.mu.RUnlock()
	stoppedSrv.mu.Lock()
	stoppedSrv.tools = []ToolInfo{
		{Server: "stopped-cached", Name: "echo"},
		{Server: "stopped-cached", Name: "cached_only"},
	}
	stoppedSrv.mu.Unlock()

	mgr.StartEnabled()
	defer mgr.StopAll()

	if got := mgr.FindServerForTool("echo"); got != "mock" {
		t.Fatalf("expected running server 'mock' to take precedence for 'echo', got %q", got)
	}
	if got := mgr.FindServerForTool("  fail_tool "); got != "mock" {
		t.Fatalf("expected 'mock' for trimmed 'fail_tool', got %q", got)
	}
	if got := mgr.FindServerForTool("cached_only"); got != "stopped-cached" {
		t.Fatalf("expected configured fallback 'stopped-cached' for 'cached_only', got %q", got)
	}
	if got := mgr.FindServerForTool("does_not_exist"); got != "" {
		t.Fatalf("expected empty server for unknown tool, got %q", got)
	}
	if got := mgr.FindServerForTool("   "); got != "" {
		t.Fatalf("expected empty server for blank tool name, got %q", got)
	}

	// CallTool with empty serverName resolves to running server automatically.
	res, callErr := mgr.CallTool(context.Background(), "", "echo", map[string]any{"text": "auto"})
	if callErr != nil || !res.OK || res.Server != "mock" || res.Tool != "echo" {
		t.Fatalf("expected auto-resolved CallTool on 'mock' to succeed, got err=%v res=%+v", callErr, res)
	}
	rawOut, _ := json.Marshal(res.Output)
	if !strings.Contains(string(rawOut), "echo:auto") {
		t.Fatalf("unexpected auto-resolved output: %s", string(rawOut))
	}

	// Whitespace serverName also auto-resolves and preserves tool error semantics.
	failRes, failErr := mgr.CallTool(context.Background(), "   ", "fail_tool", nil)
	if failErr == nil || failRes.OK || failRes.Server != "mock" || !strings.Contains(failRes.Error, "intentional tool error") {
		t.Fatalf("expected auto-resolved fail_tool error on 'mock', got err=%v res=%+v", failErr, failRes)
	}

	// Tool only present on non-running configured server fails clearly as not running.
	stoppedRes, stoppedErr := mgr.CallTool(context.Background(), "", "cached_only", nil)
	if stoppedErr == nil || stoppedRes.OK || stoppedRes.Server != "stopped-cached" || !strings.Contains(stoppedRes.Error, "not running") {
		t.Fatalf("expected non-running server error for cached_only, got err=%v res=%+v", stoppedErr, stoppedRes)
	}

	// Unknown tool with empty serverName returns a clear error.
	unknownRes, unknownErr := mgr.CallTool(context.Background(), "", "missing_tool", nil)
	if unknownErr == nil || unknownRes.OK || !strings.Contains(unknownRes.Error, "missing_tool") {
		t.Fatalf("expected missing_tool error, got err=%v res=%+v", unknownErr, unknownRes)
	}

	// Empty tool name returns a clear error even when serverName is omitted.
	emptyToolRes, emptyToolErr := mgr.CallTool(context.Background(), "", "", nil)
	if emptyToolErr == nil || emptyToolRes.OK || !strings.Contains(emptyToolRes.Error, "tool name is required") {
		t.Fatalf("expected empty tool name error, got err=%v res=%+v", emptyToolErr, emptyToolRes)
	}
}
