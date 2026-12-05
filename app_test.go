package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"github.com/cloudcode-oss/cloudcode-desktop/internal/config"
)

func reserveFreePort(t *testing.T) int {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen ephemeral port: %v", err)
	}
	defer ln.Close()
	addr, ok := ln.Addr().(*net.TCPAddr)
	if !ok || addr.Port <= 0 {
		t.Fatalf("unexpected listener addr %v", ln.Addr())
	}
	return addr.Port
}

func TestAppConfigAndBridgeLifecycle(t *testing.T) {
	tmpDir := t.TempDir()
	cfgPath := filepath.Join(tmpDir, "config.json")
	skillsDir := filepath.Join(tmpDir, "skills")

	app := newAppWithConfigPath(cfgPath)
	t.Cleanup(func() {
		app.OnShutdown(context.Background())
	})

	// Verify initial defaults before OnStartup
	initCfg := app.GetConfig()
	if initCfg.Host != config.DefaultHost {
		t.Fatalf("expected default host %q, got %q", config.DefaultHost, initCfg.Host)
	}
	if initCfg.Port != config.DefaultPort {
		t.Fatalf("expected default port %d, got %d", config.DefaultPort, initCfg.Port)
	}
	if config.DefaultLanguage != "en" {
		t.Fatalf("expected config.DefaultLanguage %q, got %q", "en", config.DefaultLanguage)
	}
	if config.DefaultTheme != "liquid-glass" {
		t.Fatalf("expected config.DefaultTheme %q, got %q", "liquid-glass", config.DefaultTheme)
	}
	if initCfg.Language != config.DefaultLanguage {
		t.Fatalf("expected default language %q, got %q", config.DefaultLanguage, initCfg.Language)
	}
	if initCfg.Theme != config.DefaultTheme {
		t.Fatalf("expected default theme %q, got %q", config.DefaultTheme, initCfg.Theme)
	}
	if !initCfg.AutoStartBridge {
		t.Fatalf("expected AutoStartBridge=true by default")
	}

	// Non-loopback host must be rejected
	badCfg := initCfg
	badCfg.Host = "0.0.0.0"
	badRes := app.SaveConfig(badCfg)
	if badRes.OK || badRes.Error == "" {
		t.Fatalf("expected SaveConfig to reject 0.0.0.0, got %+v", badRes)
	}

	p1 := reserveFreePort(t)
	p2 := reserveFreePort(t)

	cfg := initCfg
	cfg.Port = p1
	cfg.Language = "tr"
	cfg.Theme = "cloud-sky"
	cfg.SkillsDir = skillsDir
	cfg.AutoStartBridge = false

	saveRes := app.SaveConfig(cfg)
	if !saveRes.OK {
		t.Fatalf("SaveConfig failed: %+v", saveRes)
	}

	gotCfg := app.GetConfig()
	if gotCfg.Port != p1 || gotCfg.Language != "en" || gotCfg.Theme != "cloud-sky" || gotCfg.SkillsDir != skillsDir || gotCfg.AutoStartBridge {
		t.Fatalf("unexpected saved config: %+v", gotCfg)
	}

	// Reload from disk to confirm persistence
	loaded, err := config.Load(cfgPath)
	if err != nil {
		t.Fatalf("config.Load failed: %v", err)
	}
	if loaded.Port != p1 || loaded.Language != "en" || loaded.Theme != "cloud-sky" {
		t.Fatalf("persisted config mismatch: %+v", loaded)
	}

	// Validate all 4 supported themes plus invalid fallback via SaveConfig
	themeCases := []struct {
		in   string
		want string
	}{
		{"liquid-glass", "liquid-glass"},
		{"cloud-sky", "cloud-sky"},
		{"cloud-dark", "cloud-dark"},
		{"midnight-oled", "midnight-oled"},
		{"unknown-theme", "liquid-glass"},
	}
	for _, tc := range themeCases {
		cfg.Theme = tc.in
		cfg.Language = "TR"
		if res := app.SaveConfig(cfg); !res.OK {
			t.Fatalf("SaveConfig theme %q failed: %+v", tc.in, res)
		}
		if cur := app.GetConfig(); cur.Theme != tc.want || cur.Language != "en" {
			t.Fatalf("GetConfig after SaveConfig(%q): got theme=%q lang=%q, want theme=%q lang=en", tc.in, cur.Theme, cur.Language, tc.want)
		}
		persisted, err := config.Load(cfgPath)
		if err != nil {
			t.Fatalf("config.Load after SaveConfig(%q) failed: %v", tc.in, err)
		}
		if persisted.Theme != tc.want || persisted.Language != "en" {
			t.Fatalf("disk config after SaveConfig(%q): got theme=%q lang=%q, want theme=%q lang=en", tc.in, persisted.Theme, persisted.Language, tc.want)
		}
	}

	st := app.GetStatus()
	if st.Running || st.Port != p1 || st.WSURL != fmt.Sprintf("ws://127.0.0.1:%d", p1) {
		t.Fatalf("unexpected stopped status: %+v", st)
	}

	// Start bridge cleanly with nil ctx
	startRes := app.StartBridge()
	if !startRes.OK {
		t.Fatalf("StartBridge failed: %+v", startRes)
	}
	st = app.GetStatus()
	if !st.Running || st.Port != p1 || st.Version != appVersion {
		t.Fatalf("unexpected running status: %+v", st)
	}

	resp, err := http.Get(fmt.Sprintf("http://127.0.0.1:%d/health", p1))
	if err != nil {
		t.Fatalf("GET /health failed: %v", err)
	}
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 from /health, got %d", resp.StatusCode)
	}

	// Changing port while running must restart the bridge onto p2
	cfg.Port = p2
	rebindRes := app.SaveConfig(cfg)
	if !rebindRes.OK {
		t.Fatalf("SaveConfig rebind failed: %+v", rebindRes)
	}
	st = app.GetStatus()
	if !st.Running || st.Port != p2 || st.WSURL != fmt.Sprintf("ws://127.0.0.1:%d", p2) {
		t.Fatalf("expected bridge restarted on port %d, got %+v", p2, st)
	}

	// Stop bridge cleanly
	stopRes := app.StopBridge()
	if !stopRes.OK {
		t.Fatalf("StopBridge failed: %+v", stopRes)
	}
	st = app.GetStatus()
	if st.Running {
		t.Fatalf("expected bridge stopped, got %+v", st)
	}
}

func TestAppSkillsCRUD(t *testing.T) {
	tmpDir := t.TempDir()
	cfgPath := filepath.Join(tmpDir, "config.json")
	skillsDir := filepath.Join(tmpDir, "skills")

	app := newAppWithConfigPath(cfgPath)
	t.Cleanup(func() {
		app.OnShutdown(context.Background())
	})

	cfg := app.GetConfig()
	cfg.SkillsDir = skillsDir
	if res := app.SaveConfig(cfg); !res.OK {
		t.Fatalf("SaveConfig failed: %+v", res)
	}

	initial := app.ListSkills()
	if initial == nil || len(initial) != 0 {
		t.Fatalf("expected empty non-nil skills slice, got %+v", initial)
	}

	saveRes := app.SaveSkill("luau-helper.md", "# Luau Helper\n\nAlways validate remote args.\n")
	if !saveRes.OK {
		t.Fatalf("SaveSkill failed: %+v", saveRes)
	}

	items := app.ListSkills()
	if len(items) != 1 {
		t.Fatalf("expected 1 skill, got %d", len(items))
	}
	if items[0].Filename != "luau-helper.md" || items[0].Name != "Luau Helper" {
		t.Fatalf("unexpected skill item: %+v", items[0])
	}

	// Path traversal must fail safely without panicking
	badSave := app.SaveSkill("../escape.md", "# bad")
	if badSave.OK || badSave.Error == "" {
		t.Fatalf("expected traversal SaveSkill to fail, got %+v", badSave)
	}

	delRes := app.DeleteSkill("luau-helper.md")
	if !delRes.OK {
		t.Fatalf("DeleteSkill failed: %+v", delRes)
	}
	if after := app.ListSkills(); len(after) != 0 {
		t.Fatalf("expected 0 skills after delete, got %+v", after)
	}

	missingDel := app.DeleteSkill("does-not-exist.md")
	if missingDel.OK || missingDel.Error == "" {
		t.Fatalf("expected missing DeleteSkill to fail, got %+v", missingDel)
	}
}

func TestAppCallToolAndLogsAndDetection(t *testing.T) {
	tmpDir := t.TempDir()
	app := newAppWithConfigPath(filepath.Join(tmpDir, "config.json"))
	t.Cleanup(func() {
		app.OnShutdown(context.Background())
	})

	// Invalid JSON arguments must return a clean JSON-serializable CallToolResult error
	badJSONRes := app.CallTool("roblox", "execute_luau", "{not-valid-json")
	if badJSONRes.OK || !strings.Contains(badJSONRes.Error, "invalid arguments JSON") {
		t.Fatalf("expected invalid JSON error result, got %+v", badJSONRes)
	}
	if _, err := json.Marshal(badJSONRes); err != nil {
		t.Fatalf("CallToolResult marshal failed: %v", err)
	}

	// Non-object JSON arguments (array) must return error without panicking
	arrayRes := app.CallTool("roblox", "execute_luau", "[1, 2, 3]")
	if arrayRes.OK || arrayRes.Error == "" {
		t.Fatalf("expected array args error result, got %+v", arrayRes)
	}

	// Missing server with empty args must return error cleanly
	missingRes := app.CallTool("missing-server", "ping", "")
	if missingRes.OK || missingRes.Error == "" || missingRes.Output != "" {
		t.Fatalf("expected missing server error result, got %+v", missingRes)
	}

	// Detection, MCP listing, restart error, and logs should all work nil-ctx safe
	_ = app.DetectRobloxStudio()
	if servers := app.ListMCPServers(); servers == nil {
		t.Fatalf("expected non-nil servers slice")
	}
	if tools := app.ListTools(); tools == nil {
		t.Fatalf("expected non-nil tools slice")
	}
	restartRes := app.RestartMCPServer("nonexistent")
	if restartRes.OK || restartRes.Error == "" {
		t.Fatalf("expected missing server restart failure, got %+v", restartRes)
	}

	app.logger.Info("test", "hello log")
	entries := app.GetLogs(10)
	if len(entries) == 0 {
		t.Fatalf("expected at least 1 log entry")
	}
	if clearRes := app.ClearLogs(); !clearRes.OK {
		t.Fatalf("ClearLogs failed: %+v", clearRes)
	}
	if entriesAfter := app.GetLogs(10); len(entriesAfter) != 0 {
		t.Fatalf("expected 0 logs after ClearLogs, got %d", len(entriesAfter))
	}
}

func TestAppStartupShutdownAndEventsNilSafe(t *testing.T) {
	tmpDir := t.TempDir()
	cfgPath := filepath.Join(tmpDir, "config.json")
	port := reserveFreePort(t)

	initial := config.DefaultConfig()
	initial.Port = port
	initial.AutoStartBridge = true
	initial.SkillsDir = filepath.Join(tmpDir, "skills")
	if err := config.Save(cfgPath, initial); err != nil {
		t.Fatalf("seed config failed: %v", err)
	}

	// Ensure defaultEmitEvent never panics with nil or plain context.Background()
	defaultEmitEvent(nil, "bridge:status", map[string]any{})
	defaultEmitEvent(context.Background(), "bridge:log", map[string]any{})

	app := newAppWithConfigPath(cfgPath)

	var mu sync.Mutex
	events := make(map[string]int)
	app.emitFn = func(_ context.Context, eventName string, _ ...any) {
		mu.Lock()
		events[eventName]++
		mu.Unlock()
	}

	app.OnStartup(context.Background())

	st := app.GetStatus()
	if !st.Running || st.Port != port {
		t.Fatalf("expected AutoStartBridge to start on port %d, got %+v", port, st)
	}

	mu.Lock()
	logEvents := events["bridge:log"]
	statusEvents := events["bridge:status"]
	mu.Unlock()
	if logEvents == 0 || statusEvents == 0 {
		t.Fatalf("expected both bridge:log and bridge:status events on startup, got logs=%d status=%d", logEvents, statusEvents)
	}

	app.OnShutdown(context.Background())
	if after := app.GetStatus(); after.Running {
		t.Fatalf("expected bridge stopped after OnShutdown, got %+v", after)
	}
}

func TestAppSaveConfigEmitsStatusAndMigratesLegacyConfig(t *testing.T) {
	tmpDir := t.TempDir()
	cfgPath := filepath.Join(tmpDir, "config.json")
	port := reserveFreePort(t)

	// Seed an older config without "theme" and with "language": "tr".
	legacyPayload := fmt.Sprintf("{\n  \"host\": \"127.0.0.1\",\n  \"port\": %d,\n  \"autoStartBridge\": false,\n  \"language\": \"tr\",\n  \"skillsDir\": %q\n}\n", port, filepath.Join(tmpDir, "skills"))
	if err := os.WriteFile(cfgPath, []byte(legacyPayload), 0o600); err != nil {
		t.Fatalf("write legacy config failed: %v", err)
	}

	app := newAppWithConfigPath(cfgPath)
	t.Cleanup(func() {
		app.OnShutdown(context.Background())
	})

	var mu sync.Mutex
	statusCount := 0
	app.emitFn = func(_ context.Context, eventName string, _ ...any) {
		if eventName == "bridge:status" {
			mu.Lock()
			statusCount++
			mu.Unlock()
		}
	}

	app.OnStartup(context.Background())

	startupCfg := app.GetConfig()
	if startupCfg.Language != "en" || startupCfg.Theme != "liquid-glass" {
		t.Fatalf("expected legacy config normalized to en/liquid-glass on startup, got %+v", startupCfg)
	}

	mu.Lock()
	statusCount = 0
	mu.Unlock()

	updated := startupCfg
	updated.Theme = "midnight-oled"
	updated.Language = "tr"
	if res := app.SaveConfig(updated); !res.OK {
		t.Fatalf("SaveConfig failed: %+v", res)
	}

	mu.Lock()
	emitted := statusCount
	mu.Unlock()
	if emitted == 0 {
		t.Fatalf("expected SaveConfig to emit bridge:status event")
	}

	got := app.GetConfig()
	if got.Theme != "midnight-oled" || got.Language != "en" {
		t.Fatalf("expected normalized midnight-oled/en config after SaveConfig, got %+v", got)
	}
}

func TestAppOpenExternalURL(t *testing.T) {
	tmpDir := t.TempDir()
	app := newAppWithConfigPath(filepath.Join(tmpDir, "config.json"))
	t.Cleanup(func() {
		app.OnShutdown(context.Background())
	})

	var launched []string
	var nextErr error
	app.openURLFn = func(_ context.Context, rawURL string) error {
		launched = append(launched, rawURL)
		return nextErr
	}

	res := app.OpenExternalURL("https://gemini.google.com/")
	if !res.OK || res.Message != "Opened gemini.google.com" || res.Error != "" {
		t.Fatalf("expected OpenExternalURL to accept https://gemini.google.com/, got %+v", res)
	}
	if len(launched) != 1 || launched[0] != "https://gemini.google.com/" {
		t.Fatalf("expected mock openURLFn called once with https://gemini.google.com/, got %+v", launched)
	}

	foundLog := false
	for _, entry := range app.GetLogs(20) {
		if strings.Contains(entry.Message, "Opening external AI URL: gemini.google.com") {
			foundLog = true
			break
		}
	}
	if !foundLog {
		t.Fatalf("expected logger entry for Opening external AI URL: gemini.google.com, got %+v", app.GetLogs(20))
	}

	// Leading/trailing spaces should be trimmed cleanly.
	trimmedRes := app.OpenExternalURL("  https://aistudio.google.com/  ")
	if !trimmedRes.OK || trimmedRes.Message != "Opened aistudio.google.com" {
		t.Fatalf("expected trimmed HTTPS URL to succeed, got %+v", trimmedRes)
	}
	if len(launched) != 2 || launched[1] != "https://aistudio.google.com/" {
		t.Fatalf("expected trimmed URL passed to openURLFn, got %+v", launched)
	}

	// Launch errors from openURLFn must surface cleanly as ActionResult errors.
	nextErr = errors.New("browser launch failed")
	failRes := app.OpenExternalURL("https://claude.ai/")
	if failRes.OK || !strings.Contains(failRes.Error, "browser launch failed") {
		t.Fatalf("expected OpenExternalURL to return launch error, got %+v", failRes)
	}
	nextErr = nil

	callsBeforeInvalid := len(launched)
	invalidURLs := []string{
		"javascript:alert(1)",
		"http://example.com",
		"file:///C:/foo",
		"data:text/html,<script>alert(1)</script>",
		"",
		"   ",
		"https://gemini.google.com/foo bar",
		"https://gemini.google.com/\tfoo",
		"https://gemini.google.com/\n",
		"https://gemini.google.com/\r\n",
		"https://gemini.google.com/\x00",
		"https://",
		"https://:443/path",
		"/relative/path",
	}
	for _, badURL := range invalidURLs {
		badRes := app.OpenExternalURL(badURL)
		if badRes.OK || badRes.Error == "" {
			t.Fatalf("expected OpenExternalURL(%q) to fail, got %+v", badURL, badRes)
		}
	}
	if len(launched) != callsBeforeInvalid {
		t.Fatalf("expected openURLFn not to be called for invalid URLs, got extra calls: %+v", launched[callsBeforeInvalid:])
	}
}

func TestAppSaveBinaryFile(t *testing.T) {
	tmpDir := t.TempDir()
	app := newAppWithConfigPath(filepath.Join(tmpDir, "config.json"))
	t.Cleanup(func() {
		app.OnShutdown(context.Background())
	})

	var gotSuggested []string
	var nextDest string
	var nextErr error
	app.saveDialogFn = func(_ context.Context, suggestedName string) (string, error) {
		gotSuggested = append(gotSuggested, suggestedName)
		return nextDest, nextErr
	}

	// 1. Valid .glb raw standard base64 write into t.TempDir(), creating nested parent dir and logging.
	glbBytes := []byte("glTF\x02\x00\x00\x00\x14\x00\x00\x00JSON{}")
	glbB64 := base64.StdEncoding.EncodeToString(glbBytes)
	nextDest = filepath.Join(tmpDir, "nested", "scene.glb")
	res := app.SaveBinaryFile("scene.glb", glbB64)
	if !res.OK || res.Message != "Saved scene.glb" || res.Error != "" {
		t.Fatalf("expected SaveBinaryFile to succeed, got %+v", res)
	}
	written, err := os.ReadFile(nextDest)
	if err != nil {
		t.Fatalf("read exported file failed: %v", err)
	}
	if !bytes.Equal(written, glbBytes) {
		t.Fatalf("exported bytes mismatch: got %x, want %x", written, glbBytes)
	}
	wantLog := fmt.Sprintf("Exported 3D file: %s (%d bytes)", nextDest, len(glbBytes))
	foundLog := false
	for _, entry := range app.GetLogs(20) {
		if entry.Message == wantLog {
			foundLog = true
			break
		}
	}
	if !foundLog {
		t.Fatalf("expected log entry %q, got %+v", wantLog, app.GetLogs(20))
	}

	// 2. data:model/gltf-binary;base64,... prefix handling.
	prefixedBytes := []byte{0x67, 0x6c, 0x54, 0x46, 0x02, 0x00, 0x00, 0x00}
	prefixedPayload := "data:model/gltf-binary;base64," + base64.StdEncoding.EncodeToString(prefixedBytes)
	nextDest = filepath.Join(tmpDir, "prefixed.glb")
	prefixRes := app.SaveBinaryFile("prefixed.glb", prefixedPayload)
	if !prefixRes.OK || prefixRes.Message != "Saved prefixed.glb" {
		t.Fatalf("expected data-URI SaveBinaryFile to succeed, got %+v", prefixRes)
	}
	gotPrefixed, err := os.ReadFile(nextDest)
	if err != nil {
		t.Fatalf("read prefixed export failed: %v", err)
	}
	if !bytes.Equal(gotPrefixed, prefixedBytes) {
		t.Fatalf("prefixed exported bytes mismatch: got %x, want %x", gotPrefixed, prefixedBytes)
	}

	// 3. User-cancel returns OK: true and "Export canceled".
	nextDest = ""
	cancelRes := app.SaveBinaryFile("canceled.glb", glbB64)
	if !cancelRes.OK || cancelRes.Message != "Export canceled" || cancelRes.Error != "" {
		t.Fatalf("expected canceled SaveBinaryFile to return OK:true Export canceled, got %+v", cancelRes)
	}

	// 4. Dialog error returns OK: false cleanly.
	nextErr = errors.New("dialog unavailable")
	dlgErrRes := app.SaveBinaryFile("error.glb", glbB64)
	if dlgErrRes.OK || !strings.Contains(dlgErrRes.Error, "dialog unavailable") {
		t.Fatalf("expected dialog error result, got %+v", dlgErrRes)
	}
	nextErr = nil

	// 5. Invalid base64 returns OK: false without invoking saveDialogFn.
	callsBeforeBad := len(gotSuggested)
	badPayloads := []string{
		"",
		"   ",
		"not-valid-base64!!!",
		"data:model/gltf-binary;base64,not*valid!",
		"data:text/plain,hello",
		"data:model/gltf-binary;base64",
		"data:model/gltf-binary;base64,",
	}
	for _, bad := range badPayloads {
		badRes := app.SaveBinaryFile("bad.glb", bad)
		if badRes.OK || badRes.Error == "" {
			t.Fatalf("expected SaveBinaryFile(%q) to fail, got %+v", bad, badRes)
		}
	}
	if len(gotSuggested) != callsBeforeBad {
		t.Fatalf("expected saveDialogFn not called on invalid base64, got %+v", gotSuggested[callsBeforeBad:])
	}

	// 6. Strict 64 MB decoded size limit rejects (64 << 20) + 1 bytes without invoking saveDialogFn.
	oversizedRaw := make([]byte, maxExportBytes+1)
	oversizedB64 := base64.StdEncoding.EncodeToString(oversizedRaw)
	oversizedRes := app.SaveBinaryFile("huge.glb", oversizedB64)
	if oversizedRes.OK || oversizedRes.Error == "" {
		t.Fatalf("expected >64MB export to fail, got %+v", oversizedRes)
	}
	if len(gotSuggested) != callsBeforeBad {
		t.Fatalf("expected saveDialogFn not called on oversized export, got %+v", gotSuggested[callsBeforeBad:])
	}

	// 7. Path-traversal and invalid filename sanitization.
	sanitizationCases := []struct {
		in   string
		want string
	}{
		{"../../evil.glb", "evil.glb"},
		{`..\..\evil.glb`, "evil.glb"},
		{`C:\Users\attacker\payload.stl`, "payload.stl"},
		{"", "model.glb"},
		{"   ", "model.glb"},
		{".", "model.glb"},
		{"..", "model.glb"},
		{"../..", "model.glb"},
		{".hidden.glb", "model.glb"},
		{"dir/.secret", "model.glb"},
		{"bad:name*?.obj", "bad_name__.obj"},
	}
	for _, tc := range sanitizationCases {
		nextDest = "" // cancel so we only inspect suggestedName passed to saveDialogFn
		res := app.SaveBinaryFile(tc.in, glbB64)
		if !res.OK || res.Message != "Export canceled" {
			t.Fatalf("expected SaveBinaryFile(%q) cancel result, got %+v", tc.in, res)
		}
		got := gotSuggested[len(gotSuggested)-1]
		if got != tc.want {
			t.Fatalf("sanitizeExportFilename(%q): got %q, want %q", tc.in, got, tc.want)
		}
	}

	// 8. Non-Wails headless fallback writes under exports/<suggestedName> safely.
	headlessDir := t.TempDir()
	t.Chdir(headlessDir)
	headlessApp := newAppWithConfigPath(filepath.Join(headlessDir, "config.json"))
	t.Cleanup(func() {
		headlessApp.OnShutdown(context.Background())
	})
	headlessRes := headlessApp.SaveBinaryFile("../../cube.obj", base64.StdEncoding.EncodeToString([]byte("v 0 0 0\n")))
	if !headlessRes.OK || headlessRes.Message != "Saved cube.obj" {
		t.Fatalf("expected headless fallback to save exports/cube.obj, got %+v", headlessRes)
	}
	if _, err := os.Stat(filepath.Join(headlessDir, "exports", "cube.obj")); err != nil {
		t.Fatalf("expected exports/cube.obj on disk: %v", err)
	}

	// 9. Dialog filters cover all expected export types and prioritize matching extension first.
	filters := exportFileFilters("render.png")
	if len(filters) != 8 || filters[0].Pattern != "*.png" || filters[len(filters)-1].Pattern != "*.*" {
		t.Fatalf("unexpected exportFileFilters for render.png: %+v", filters)
	}
}

func TestAppOpenExtensionFolder(t *testing.T) {
	tmpDir := t.TempDir()
	extDir := filepath.Join(tmpDir, "extension")
	if err := os.MkdirAll(extDir, 0o755); err != nil {
		t.Fatalf("create extension dir: %v", err)
	}

	t.Chdir(tmpDir)

	app := newAppWithConfigPath(filepath.Join(tmpDir, "config.json"))
	t.Cleanup(func() {
		app.OnShutdown(context.Background())
	})

	var opened []string
	var nextErr error
	app.openPathFn = func(_ context.Context, path string) error {
		opened = append(opened, path)
		return nextErr
	}

	res := app.OpenExtensionFolder()
	if !res.OK || res.Error != "" || !strings.Contains(res.Message, extDir) {
		t.Fatalf("expected OpenExtensionFolder to succeed for %s, got %+v", extDir, res)
	}
	if len(opened) != 1 || opened[0] != extDir {
		t.Fatalf("expected openPathFn called with %q, got %+v", extDir, opened)
	}

	// Launch errors from openPathFn must surface cleanly as ActionResult errors.
	nextErr = errors.New("explorer unavailable")
	errRes := app.OpenExtensionFolder()
	if errRes.OK || !strings.Contains(errRes.Error, "explorer unavailable") {
		t.Fatalf("expected OpenExtensionFolder to return openPathFn error, got %+v", errRes)
	}
	nextErr = nil

	// Missing extension folder returns a clean error without calling openPathFn.
	emptyDir := t.TempDir()
	t.Chdir(emptyDir)
	callsBeforeMissing := len(opened)
	missingRes := app.OpenExtensionFolder()
	if missingRes.OK || !strings.Contains(missingRes.Error, "extension folder not found") {
		t.Fatalf("expected missing extension folder error, got %+v", missingRes)
	}
	if len(opened) != callsBeforeMissing {
		t.Fatalf("expected openPathFn not called when extension folder is missing, got %+v", opened[callsBeforeMissing:])
	}

	// Verify exact resolution precedence across wd and exeDir fallbacks.
	base := t.TempDir()
	wdRoot := filepath.Join(base, "wd")
	repoRoot := filepath.Join(base, "repo")
	exePath := filepath.Join(repoRoot, "build", "bin", "CloudCodeDesktopOSS.exe")
	if err := os.MkdirAll(filepath.Join(repoRoot, "build", "bin"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(wdRoot, 0o755); err != nil {
		t.Fatal(err)
	}

	// 1) Not found anywhere (even when a regular file named "extension" exists).
	if err := os.WriteFile(filepath.Join(wdRoot, "extension"), []byte("not a dir"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := resolveExtensionDirWithPaths(wdRoot, exePath); err == nil {
		t.Fatalf("expected resolveExtensionDirWithPaths to reject non-directory extension file")
	}
	_ = os.Remove(filepath.Join(wdRoot, "extension"))

	// 2) exeDir/../../extension (build/bin/App.exe -> repoRoot/extension).
	repoExt := filepath.Join(repoRoot, "extension")
	if err := os.MkdirAll(repoExt, 0o755); err != nil {
		t.Fatal(err)
	}
	if got, err := resolveExtensionDirWithPaths(wdRoot, exePath); err != nil || got != repoExt {
		t.Fatalf("expected exeDir/../../extension %q, got %q (err=%v)", repoExt, got, err)
	}

	// 3) exeDir/../extension takes precedence over exeDir/../../extension.
	parentExt := filepath.Join(repoRoot, "build", "extension")
	if err := os.MkdirAll(parentExt, 0o755); err != nil {
		t.Fatal(err)
	}
	if got, err := resolveExtensionDirWithPaths(wdRoot, exePath); err != nil || got != parentExt {
		t.Fatalf("expected exeDir/../extension %q, got %q (err=%v)", parentExt, got, err)
	}

	// 4) exeDir/extension takes precedence over exeDir/../extension.
	exeExt := filepath.Join(repoRoot, "build", "bin", "extension")
	if err := os.MkdirAll(exeExt, 0o755); err != nil {
		t.Fatal(err)
	}
	if got, err := resolveExtensionDirWithPaths(wdRoot, exePath); err != nil || got != exeExt {
		t.Fatalf("expected exeDir/extension %q, got %q (err=%v)", exeExt, got, err)
	}

	// 5) wd/extension takes highest precedence.
	wdExt := filepath.Join(wdRoot, "extension")
	if err := os.MkdirAll(wdExt, 0o755); err != nil {
		t.Fatal(err)
	}
	if got, err := resolveExtensionDirWithPaths(wdRoot, exePath); err != nil || got != wdExt {
		t.Fatalf("expected wd/extension %q, got %q (err=%v)", wdExt, got, err)
	}
}

func TestAppBuiltinStudio3DToolsRoundTrip(t *testing.T) {
	tmpDir := t.TempDir()
	app := newAppWithConfigPath(filepath.Join(tmpDir, "config.json"))
	t.Cleanup(func() {
		app.OnShutdown(context.Background())
	})

	var lastReq Studio3DExecRequest
	app.emitFn = func(_ context.Context, eventName string, data ...any) {
		if eventName != "studio3d:exec" || len(data) == 0 {
			return
		}
		req, ok := data[0].(Studio3DExecRequest)
		if !ok {
			return
		}
		lastReq = req
		go func(r Studio3DExecRequest) {
			if r.Action == "render" {
				_ = app.CompleteStudio3DExec(r.ID, `{"ok":true,"text":"Rendered 3D Studio viewport","images":[{"data":"AQID","mimeType":"image/jpeg"}]}`)
				return
			}
			_ = app.CompleteStudio3DExec(r.ID, `{"ok":true,"name":"StudVoxelHouse","parts":12,"text":"Built StudVoxelHouse (12 parts)"}`)
		}(req)
	}

	app.OnStartup(context.Background())

	servers := app.ListMCPServers()
	foundSrv := false
	for _, s := range servers {
		if s.Name == "cloudcode-3d" && s.Running && s.ToolCount == 6 {
			foundSrv = true
		}
	}
	if !foundSrv {
		t.Fatalf("expected running cloudcode-3d built-in server with 6 tools, got %+v", servers)
	}

	tools := app.ListTools()
	foundBuild := false
	foundRig := false
	for _, tl := range tools {
		if tl.Server == "cloudcode-3d" && tl.Name == "studio3d_build" {
			foundBuild = true
		}
		if tl.Server == "cloudcode-3d" && tl.Name == "studio3d_rig" {
			foundRig = true
		}
	}
	if !foundBuild || !foundRig {
		t.Fatalf("expected studio3d_build and studio3d_rig in ListTools, got %+v", tools)
	}

	buildRes := app.CallTool("", "studio3d_build", `{"name":"StudVoxelHouse","parts":[{"name":"Base","type":"box","size":[8,1,8],"texture":"studs"}]}`)
	if !buildRes.OK || buildRes.Server != "cloudcode-3d" || buildRes.Tool != "studio3d_build" {
		t.Fatalf("expected studio3d_build success, got %+v", buildRes)
	}
	if lastReq.Action != "build" || !lastReq.AutoFocus {
		t.Fatalf("expected build action with autoFocus=true, got %+v", lastReq)
	}

	renderRes := app.CallTool("cloudcode-3d", "studio3d_render", `{"angle":"three_quarter"}`)
	if !renderRes.OK {
		t.Fatalf("expected studio3d_render success, got %+v", renderRes)
	}
	outMap, ok := renderRes.Output.(map[string]any)
	if !ok {
		t.Fatalf("expected map output from studio3d_render, got %T", renderRes.Output)
	}
	blocks, ok := outMap["content"].([]map[string]any)
	if !ok || len(blocks) != 2 || blocks[1]["type"] != "image" || blocks[1]["data"] != "AQID" {
		t.Fatalf("expected text + image MCP content blocks, got %#v", outMap["content"])
	}

	rigRes := app.CallTool("cloudcode-3d", "studio3d_rig", `{"action":"quadruped","showSkeleton":true}`)
	if !rigRes.OK || rigRes.Tool != "studio3d_rig" || lastReq.Action != "rig" {
		t.Fatalf("expected studio3d_rig success, got %+v req=%+v", rigRes, lastReq)
	}
}

func TestAppBuiltinSkillsVaultAndSystemTools(t *testing.T) {
	tmpDir := t.TempDir()
	cfgPath := filepath.Join(tmpDir, "config.json")
	skillsDir := filepath.Join(tmpDir, "skills")

	app := newAppWithConfigPath(cfgPath)
	app.OnStartup(context.Background())
	t.Cleanup(func() {
		app.OnShutdown(context.Background())
	})

	cfg := app.GetConfig()
	cfg.SkillsDir = skillsDir
	if res := app.SaveConfig(cfg); !res.OK {
		t.Fatalf("SaveConfig failed: %+v", res)
	}
	if res := app.SaveSkill("studio3d-pro-modeling.md", "# Studio 3D Pro\nUse +Z forward and render check."); !res.OK {
		t.Fatalf("SaveSkill failed: %+v", res)
	}

	// Verify all 4 built-in servers appear in ListMCPServers.
	servers := app.ListMCPServers()
	serverSet := make(map[string]bool)
	for _, s := range servers {
		if s.Running {
			serverSet[s.Name] = true
		}
	}
	for _, expected := range []string{"cloudcode-3d", "cloudcode-vault", "cloudcode-skills", "cloudcode-system"} {
		if !serverSet[expected] {
			t.Fatalf("expected running built-in server %q, got %+v", expected, servers)
		}
	}

	// Skill tools
	sl := app.CallTool("cloudcode-skills", "skill_list", `{}`)
	if !sl.OK {
		t.Fatalf("skill_list failed: %+v", sl)
	}
	sr := app.CallTool("cloudcode-skills", "skill_read", `{"filename":"studio3d-pro-modeling.md"}`)
	if !sr.OK {
		t.Fatalf("skill_read failed: %+v", sr)
	}

	// Local Vault & Checkpoint tools
	lvs := app.CallTool("cloudcode-system", "local_vault_save", `{"title":"Stud Cottage","kind":"model3d","tags":["stud","house"],"content":"{\"name\":\"StudCottage\"}"}`)
	if !lvs.OK {
		t.Fatalf("local_vault_save failed: %+v", lvs)
	}
	lvq := app.CallTool("cloudcode-system", "local_vault_search", `{"query":"cottage"}`)
	if !lvq.OK {
		t.Fatalf("local_vault_search failed: %+v", lvq)
	}
	cps := app.CallTool("cloudcode-system", "checkpoint_save", `{"name":"Initial Build","note":"Before roof","data":{"parts":10}}`)
	if !cps.OK {
		t.Fatalf("checkpoint_save failed: %+v", cps)
	}
	cpl := app.CallTool("cloudcode-system", "checkpoint_load", `{"id":"Initial Build"}`)
	if !cpl.OK {
		t.Fatalf("checkpoint_load failed: %+v", cpl)
	}

	// Cloud Vault status (empty configured URLs should succeed cleanly)
	cvs := app.CallTool("cloudcode-vault", "cloud_vault_status", `{}`)
	if !cvs.OK {
		t.Fatalf("cloud_vault_status failed: %+v", cvs)
	}
}
