package main

import (
	"context"
	"path/filepath"
	"strings"
	"testing"
)

// Cloud Agent: enabling the pill must expose the cloudcode-agent builtin
// server and its full-computer tools; disabling must hide them again.
func TestCloudAgentToggleExposesAgentServer(t *testing.T) {
	tmpDir := t.TempDir()
	cfgPath := filepath.Join(tmpDir, "config.json")
	app := newAppWithConfigPath(cfgPath)
	t.Cleanup(func() {
		app.OnShutdown(context.Background())
	})

	if app.CloudAgentEnabled() {
		t.Fatal("Cloud Agent must be off by default")
	}
	for _, s := range app.ListBuiltinServers() {
		if s.Name == agentServerName {
			t.Fatal("agent server must not be listed while disabled")
		}
	}
	for _, tl := range app.ListBuiltinTools() {
		if tl.Server == agentServerName || strings.HasPrefix(tl.Name, "agent_") {
			t.Fatal("agent tools must not be listed while disabled")
		}
	}

	res := app.SetCloudAgentEnabled(true)
	if !res.OK {
		t.Fatalf("enabling Cloud Agent failed: %+v", res)
	}
	if !app.CloudAgentEnabled() {
		t.Fatal("Cloud Agent should report enabled after toggle")
	}

	foundServer := false
	for _, s := range app.ListBuiltinServers() {
		if s.Name == agentServerName {
			foundServer = true
			if !s.Enabled || !s.Running || s.ToolCount != len(builtinAgentTools()) {
				t.Fatalf("unexpected agent server entry: %+v", s)
			}
		}
	}
	if !foundServer {
		t.Fatal("agent server missing from ListBuiltinServers after enabling")
	}

	toolNames := map[string]bool{}
	for _, tl := range app.ListBuiltinTools() {
		if tl.Server == agentServerName {
			toolNames[tl.Name] = true
		}
	}
	for _, want := range []string{
		"agent_run_command", "agent_screenshot", "agent_screen_record_start",
		"agent_screen_record_stop", "agent_list_dir", "agent_read_file", "agent_write_file",
	} {
		if !toolNames[want] {
			t.Fatalf("agent tool %s not listed after enabling", want)
		}
	}

	// While enabled, tool routing + execution must work end to end.
	r := app.CallBuiltinTool(context.Background(), agentServerName, "agent_list_dir",
		map[string]any{"path": tmpDir})
	if !r.OK || r.Server != agentServerName {
		t.Fatalf("agent_list_dir failed while enabled: %+v", r)
	}
}

func TestCloudAgentDisabledBlocksTools(t *testing.T) {
	tmpDir := t.TempDir()
	app := newAppWithConfigPath(filepath.Join(tmpDir, "config.json"))
	t.Cleanup(func() {
		app.OnShutdown(context.Background())
	})

	r := app.CallBuiltinTool(context.Background(), agentServerName, "agent_run_command",
		map[string]any{"command": "echo nope"})
	if r.OK {
		t.Fatal("agent_run_command must refuse to run while Cloud Agent is off")
	}
	if !strings.Contains(r.Error, "Cloud Agent is off") {
		t.Fatalf("expected Cloud Agent off error, got %q", r.Error)
	}
}

func TestCloudAgentRunCommandAndFileOps(t *testing.T) {
	tmpDir := t.TempDir()
	app := newAppWithConfigPath(filepath.Join(tmpDir, "config.json"))
	t.Cleanup(func() {
		app.OnShutdown(context.Background())
	})
	_ = app.SetCloudAgentEnabled(true)

	cmd := "printf cloudcode-agent-ok"
	r := app.CallBuiltinTool(context.Background(), agentServerName, "agent_run_command",
		map[string]any{"command": cmd})
	if !r.OK {
		t.Fatalf("agent_run_command failed: %+v", r)
	}
	out, _ := r.Output.(map[string]any)
	if out == nil || !strings.Contains(string(safeJSON(out["stdout"])), "cloudcode-agent-ok") {
		t.Fatalf("expected command output to contain marker, got: %+v", r.Output)
	}

	target := filepath.Join(tmpDir, "agent-test", "note.txt")
	w := app.CallBuiltinTool(context.Background(), agentServerName, "agent_write_file",
		map[string]any{"path": target, "content": "hello from cloud agent"})
	if !w.OK {
		t.Fatalf("agent_write_file failed: %+v", w)
	}
	rd := app.CallBuiltinTool(context.Background(), agentServerName, "agent_read_file",
		map[string]any{"path": target})
	if !rd.OK {
		t.Fatalf("agent_read_file failed: %+v", rd)
	}
	rdOut, _ := rd.Output.(map[string]any)
	if rdOut == nil || rdOut["content"] != "hello from cloud agent" {
		t.Fatalf("unexpected read-back content: %+v", rd.Output)
	}
}

// extractAgentCalls must parse the <<CLOUD_AGENT_CALL>> protocol blocks and
// tolerate surrounding prose, multiple calls and malformed JSON.
func TestExtractAgentCalls(t *testing.T) {
	text := "I'll check the screen first.\n" +
		"<<CLOUD_AGENT_CALL>>\n" +
		`{"tool": "agent_screenshot", "arguments": {}}` + "\n" +
		"<<END_CLOUD_AGENT_CALL>>\n" +
		"Now a second one:\n" +
		"<<CLOUD_AGENT_CALL>>\n" +
		`{"tool": "agent_run_command", "arguments": {"command": "dir"}}` + "\n" +
		"<<END_CLOUD_AGENT_CALL>>\n" +
		"Done — both captured above."

	calls := extractAgentCalls(text)
	if len(calls) != 2 {
		t.Fatalf("expected 2 agent calls, got %d", len(calls))
	}
	if calls[0].Tool != "agent_screenshot" {
		t.Fatalf("expected agent_screenshot first, got %q", calls[0].Tool)
	}
	if calls[1].Arguments["command"] != "dir" {
		t.Fatalf("expected command argument, got %+v", calls[1].Arguments)
	}

	if got := extractAgentCalls("no calls here at all"); len(got) != 0 {
		t.Fatalf("plain text must yield no calls, got %d", len(got))
	}
	if got := extractAgentCalls("<<CLOUD_AGENT_CALL>> broken"); len(got) != 0 {
		t.Fatalf("unterminated block must yield no calls, got %d", len(got))
	}
	if got := extractAgentCalls("<<CLOUD_AGENT_CALL>>\nnot json\n<<END_CLOUD_AGENT_CALL>>"); len(got) != 0 {
		t.Fatalf("malformed JSON must be skipped, got %d", len(got))
	}
}

// The Cloud Agent system prompt must advertise the protocol and the tools.
func TestAgentSystemPrompt(t *testing.T) {
	p := agentSystemPrompt()
	for _, want := range []string{"CLOUD AGENT MODE", agentCallOpen, "agent_run_command", "agent_screenshot"} {
		if !strings.Contains(p, want) {
			t.Fatalf("agent system prompt missing %q", want)
		}
	}
}

func safeJSON(v any) []byte {
	if s, ok := v.(string); ok {
		return []byte(s)
	}
	return []byte{}
}
