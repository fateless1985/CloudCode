package main

import (
	"bytes"
	"encoding/json"
	"strings"
	"testing"
)

func TestMCPInitializeAndToolsList(t *testing.T) {
	mgr := newVaultManager(t.TempDir())
	input := strings.Join([]string{
		`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}`,
		`{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}`,
	}, "\n") + "\n"

	var out bytes.Buffer
	if err := runStdioMCP(mgr, strings.NewReader(input), &out); err != nil {
		t.Fatalf("runStdioMCP: %v", err)
	}
	lines := strings.Split(strings.TrimSpace(out.String()), "\n")
	if len(lines) != 2 {
		t.Fatalf("expected 2 JSON-RPC responses, got %d: %s", len(lines), out.String())
	}
	var resp2 struct {
		Result struct {
			Tools []struct {
				Name string `json:"name"`
			} `json:"tools"`
		} `json:"result"`
	}
	if err := json.Unmarshal([]byte(lines[1]), &resp2); err != nil {
		t.Fatalf("parse tools/list: %v", err)
	}
	if len(resp2.Result.Tools) != 7 {
		t.Fatalf("expected 7 vault MCP tools, got %d", len(resp2.Result.Tools))
	}
}
