package main

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"

	"github.com/cloudcode-oss/cloudcode-desktop/internal/config"
)

// buildRootLayout creates a synthetic v1.0.0 root layout with the executable
// placed directly in the project root next to skills/, data/, extension/,
// frontend/, and build/bin/.
func buildRootLayout(t *testing.T) string {
	t.Helper()
	root := t.TempDir()
	for _, dir := range []string{"skills", "data", "extension", "frontend/dist", "build/bin"} {
		if err := os.MkdirAll(filepath.Join(root, filepath.FromSlash(dir)), 0o755); err != nil {
			t.Fatalf("mkdir %s: %v", dir, err)
		}
	}
	if err := os.WriteFile(filepath.Join(root, "skills", "hello.md"), []byte("# Hello"), 0o644); err != nil {
		t.Fatalf("seed skill: %v", err)
	}
	if err := os.WriteFile(filepath.Join(root, "build", "bin", "cloudcode-vault-windows-amd64.exe"), []byte("bin"), 0o644); err != nil {
		t.Fatalf("seed helper binary: %v", err)
	}
	return root
}

func TestRootExeLayoutResolvesAllResourceDirs(t *testing.T) {
	root := buildRootLayout(t)
	exePath := filepath.Join(root, "CloudCodeDesktopOSS.exe")

	// appDataRoot resolves via the working directory: chdir into the root.
	prevWd, err := os.Getwd()
	if err != nil {
		t.Fatalf("getwd: %v", err)
	}
	if err := os.Chdir(root); err != nil {
		t.Fatalf("chdir: %v", err)
	}
	t.Cleanup(func() { _ = os.Chdir(prevWd) })

	if dir, ok := resolveResourceDirWithPaths(root, exePath, "skills"); !ok || dir != filepath.Join(root, "skills") {
		t.Fatalf("skills should resolve next to the root exe, got %q ok=%v", dir, ok)
	}
	if dir, ok := resolveResourceDirWithPaths(root, exePath, "extension"); !ok || dir != filepath.Join(root, "extension") {
		t.Fatalf("extension should resolve next to the root exe, got %q ok=%v", dir, ok)
	}
	if dir := resolveDataDirWithPaths(root, exePath); dir != filepath.Join(root, "data") {
		t.Fatalf("data dir mismatch: %q", dir)
	}
	if dir := resolveFrontendDirWithPaths(root, exePath); dir != filepath.Join(root, "frontend") {
		t.Fatalf("frontend dir mismatch: %q", dir)
	}
	if dir := resolveHelperBinDirWithPaths(root, exePath); dir != filepath.Join(root, "build", "bin") {
		t.Fatalf("helper bin dir mismatch: %q", dir)
	}
	if got := resolveResourceRoot(root, exePath); got != root {
		t.Fatalf("resource root should be the exe dir itself, got %q", got)
	}
	if got := appDataRoot(filepath.Join(t.TempDir(), "config.json")); got != filepath.Join(root, "data") {
		t.Fatalf("app data should prefer the bundled data/ dir in root layout, got %q", got)
	}
}

func TestLegacyBuildBinLayoutStillResolves(t *testing.T) {
	root := buildRootLayout(t)
	binExe := filepath.Join(root, "build", "bin", "CloudCodeDesktopOSS.exe")

	if dir, ok := resolveResourceDirWithPaths(root, binExe, "skills"); !ok || dir != filepath.Join(root, "skills") {
		t.Fatalf("skills should resolve via exeDir/../.. from build/bin, got %q ok=%v", dir, ok)
	}
	if got := resolveResourceRoot(root, binExe); got != root {
		t.Fatalf("legacy layout should still find the root, got %q", got)
	}
}

func TestGetResourcePathsReportsRootLayout(t *testing.T) {
	root := buildRootLayout(t)
	skillsSeed := filepath.Join(root, "skills")
	cfgDir := t.TempDir()

	prevWd, err := os.Getwd()
	if err != nil {
		t.Fatalf("getwd: %v", err)
	}
	if err := os.Chdir(root); err != nil {
		t.Fatalf("chdir: %v", err)
	}
	t.Cleanup(func() { _ = os.Chdir(prevWd) })

	a := newAppWithConfigPath(filepath.Join(cfgDir, "config.json"))
	paths := a.GetResourcePaths()
	if paths.RootDir != root {
		t.Fatalf("root mismatch: %q", paths.RootDir)
	}
	if paths.SkillsDir != skillsSeed {
		t.Fatalf("skills mismatch: %q", paths.SkillsDir)
	}
	if paths.ExtensionDir != filepath.Join(root, "extension") {
		t.Fatalf("extension mismatch: %q", paths.ExtensionDir)
	}
	if paths.DataDir != filepath.Join(root, "data") {
		t.Fatalf("data mismatch: %q", paths.DataDir)
	}
	if paths.FrontendDir != filepath.Join(root, "frontend") {
		t.Fatalf("frontend mismatch: %q", paths.FrontendDir)
	}
	if paths.HelperBinDir != filepath.Join(root, "build", "bin") {
		t.Fatalf("helper bin mismatch: %q", paths.HelperBinDir)
	}
	if paths.ConfigPath != filepath.Join(cfgDir, "config.json") {
		t.Fatalf("config path mismatch: %q", paths.ConfigPath)
	}
}

func TestAppCloudConnectLifecycleAndBindings(t *testing.T) {
	cfgDir := t.TempDir()
	cfgPath := filepath.Join(cfgDir, "config.json")
	a := newAppWithConfigPath(cfgPath)

	events := []string{}
	a.mu.Lock()
	a.emitFn = func(ctx context.Context, eventName string, data ...any) {
		events = append(events, eventName)
	}
	a.mu.Unlock()

	ctx := context.Background()
	a.OnStartup(ctx)
	t.Cleanup(func() { a.OnShutdown(ctx) })

	// Start CloudConnect via the Wails binding.
	res := a.StartCloudConnect()
	if !res.OK {
		t.Fatalf("StartCloudConnect failed: %v", res.Error)
	}
	status := a.GetCloudConnectStatus()
	if !status.Running || status.Port == 0 {
		t.Fatalf("unexpected status: %+v", status)
	}
	if status.Devices == nil {
		t.Fatalf("devices slice must never be nil")
	}

	// Duplicate start fails cleanly.
	if again := a.StartCloudConnect(); again.OK {
		t.Fatalf("double start should fail")
	}

	// Pairing generation returns a scannable QR payload.
	pairing := a.GenerateCloudConnectPairing()
	if pairing.Token == "" || len(pairing.PIN) != 6 {
		t.Fatalf("unexpected pairing: %+v", pairing)
	}
	if !strings.Contains(pairing.QRCodePNG, "data:image/png;base64,") {
		t.Fatalf("pairing should embed a QR PNG, got %q", pairing.QRCodePNG[:40])
	}
	if !strings.Contains(pairing.USBURL, "127.0.0.1") {
		t.Fatalf("USB URL mismatch: %q", pairing.USBURL)
	}

	// Full remote pairing over the real companion WS.
	connURL := "ws://127.0.0.1:" + itoa(status.Port) + "/ws?token=" + pairing.Token
	conn, _, err := websocket.DefaultDialer.Dial(connURL, nil)
	if err != nil {
		t.Fatalf("dial cloudconnect ws: %v", err)
	}
	defer conn.Close()

	var hello map[string]any
	if err := conn.ReadJSON(&hello); err != nil || hello["type"] != "pairing_required" {
		t.Fatalf("expected pairing_required, got %v err=%v", hello, err)
	}
	if err := conn.WriteJSON(map[string]any{"id": 1, "type": "pin", "params": map[string]any{"pin": pairing.PIN, "name": "Test Phone"}}); err != nil {
		t.Fatalf("send pin: %v", err)
	}
	var paired map[string]any
	if err := conn.ReadJSON(&paired); err != nil || paired["type"] != "paired" {
		t.Fatalf("expected paired, got %v err=%v", paired, err)
	}
	session := paired["data"].(map[string]any)["sessionToken"].(string)

	// Remote theme change flows into the saved config.
	if err := conn.WriteJSON(map[string]any{"id": 2, "type": "theme", "params": map[string]any{
		"theme": "midnight-ink", "glassMode": "reflective",
	}}); err != nil {
		t.Fatalf("send theme: %v", err)
	}
	var themeResp map[string]any
	if err := readUntilResponse(conn, 2, &themeResp); err != nil || themeResp["ok"] != true {
		t.Fatalf("theme change failed: %v err=%v", themeResp, err)
	}

	saved, err := config.Load(cfgPath)
	if err != nil {
		t.Fatalf("reload config: %v", err)
	}
	if saved.Theme != "midnight-ink" || saved.GlassMode != "reflective" {
		t.Fatalf("remote theme should persist, got theme=%s glass=%s", saved.Theme, saved.GlassMode)
	}

	// Device list + revoke.
	devices := a.ListCloudConnectDevices()
	if len(devices) != 1 || devices[0].Name != "Test Phone" {
		t.Fatalf("unexpected devices: %+v", devices)
	}
	if res := a.RevokeCloudConnectDevice(devices[0].ID); !res.OK {
		t.Fatalf("revoke failed: %v", res.Error)
	}

	// Revoked session can no longer connect.
	revoked, resp, err := websocket.DefaultDialer.Dial("ws://127.0.0.1:"+itoa(status.Port)+"/ws?token="+session, nil)
	if err == nil {
		_ = revoked.Close()
		t.Fatalf("revoked session should not reconnect")
	}
	if resp == nil || resp.StatusCode != 401 {
		t.Fatalf("expected 401 for revoked session, got %v", resp)
	}

	// USB status returns structured data.
	usb := a.GetCloudConnectUSB()
	if usb.LANIPs == nil || usb.Devices == nil || usb.TetherIPs == nil {
		t.Fatalf("USB status slices must never be nil: %+v", usb)
	}

	// Stop via binding.
	if res := a.StopCloudConnect(); !res.OK {
		t.Fatalf("StopCloudConnect failed: %v", res.Error)
	}
	if a.GetCloudConnectStatus().Running {
		t.Fatalf("status should report stopped")
	}
}

func TestSaveConfigCloudConnectRestartAndAppearanceBroadcast(t *testing.T) {
	cfgDir := t.TempDir()
	cfgPath := filepath.Join(cfgDir, "config.json")
	a := newAppWithConfigPath(cfgPath)

	events := []string{}
	a.mu.Lock()
	a.emitFn = func(ctx context.Context, eventName string, data ...any) {
		events = append(events, eventName)
	}
	a.mu.Unlock()

	ctx := context.Background()
	a.OnStartup(ctx)
	t.Cleanup(func() { a.OnShutdown(ctx) })

	// Start both servers.
	if res := a.StartBridge(); !res.OK {
		t.Fatalf("start bridge: %v", res.Error)
	}
	if res := a.StartCloudConnect(); !res.OK {
		t.Fatalf("start cloudconnect: %v", res.Error)
	}
	firstPort := a.GetCloudConnectStatus().Port

	// Saving a new port restarts CloudConnect and flips appearance broadcast.
	cfg := a.GetConfig()
	cfg.CloudConnectPort = firstPort + 1
	cfg.CloudConnectEnabled = true
	cfg.Theme = "xmas"
	cfg.GlassMode = "pearl"
	cfg.AccentColors = []string{"#e0443e", "#f2c14e", "#34d399"}
	res := a.SaveConfig(cfg)
	if !res.OK {
		t.Fatalf("SaveConfig failed: %v", res.Error)
	}

	newStatus := a.GetCloudConnectStatus()
	if !newStatus.Running || newStatus.Port != firstPort+1 {
		t.Fatalf("CloudConnect should restart on the new port, got %+v", newStatus)
	}

	saved, err := config.Load(cfgPath)
	if err != nil {
		t.Fatalf("reload: %v", err)
	}
	if saved.CloudConnectEnabled != true || saved.CloudConnectPort != firstPort+1 {
		t.Fatalf("cloudconnect settings not persisted: %+v", saved)
	}
	if saved.Theme != "xmas" || saved.AccentColors[0] != "#e0443e" {
		t.Fatalf("appearance not persisted: %+v", saved)
	}

	// Appearance change emitted a live broadcast event through the bridge.
	sawAppearance := false
	for _, e := range events {
		if e == "cloudconnect:status" {
			sawAppearance = true
		}
	}
	if !sawAppearance {
		t.Fatalf("SaveConfig should emit cloudconnect:status after restart, got %v", events)
	}
}

func TestBridgeCloudConnectHookRoutesAnnounce(t *testing.T) {
	cfgDir := t.TempDir()
	a := newAppWithConfigPath(filepath.Join(cfgDir, "config.json"))
	ctx := context.Background()
	a.OnStartup(ctx)
	t.Cleanup(func() { a.OnShutdown(ctx) })

	if res := a.StartBridge(); !res.OK {
		t.Fatalf("start bridge: %v", res.Error)
	}
	if res := a.StartCloudConnect(); !res.OK {
		t.Fatalf("start cloudconnect: %v", res.Error)
	}

	// Extension client announces pending approvals through the bridge.
	wsURL := a.GetStatus().WSURL + "/ws"
	conn, _, err := websocket.DefaultDialer.Dial(wsURL, nil)
	if err != nil {
		t.Fatalf("dial bridge: %v", err)
	}
	defer conn.Close()

	if err := conn.WriteJSON(map[string]any{
		"id":   1,
		"type": "cloudconnect/announce",
		"params": map[string]any{
			"pending": []map[string]any{{"id": "cc_9", "tool": "run_code", "title": "Run code"}},
		},
	}); err != nil {
		t.Fatalf("send announce: %v", err)
	}
	var resp map[string]any
	if err := conn.ReadJSON(&resp); err != nil {
		t.Fatalf("read announce response: %v", err)
	}
	if resp["ok"] != true {
		t.Fatalf("announce failed: %v", resp)
	}
	stored, _ := json.Marshal(resp["data"])
	if !strings.Contains(string(stored), "1") {
		t.Fatalf("announce should store the pending item: %s", stored)
	}
	if a.ccSrv.PendingCount() != 1 {
		t.Fatalf("pending count should be 1")
	}
}

func TestCloudConnectSnapshotShape(t *testing.T) {
	cfgDir := t.TempDir()
	a := newAppWithConfigPath(filepath.Join(cfgDir, "config.json"))
	ctx := context.Background()
	a.OnStartup(ctx)
	t.Cleanup(func() { a.OnShutdown(ctx) })

	snap := a.cloudConnectSnapshot()
	if snap.Version != appVersion {
		t.Fatalf("snapshot version mismatch: %q", snap.Version)
	}
	if len(snap.Appearance.AccentColors) != 3 {
		t.Fatalf("snapshot appearance palette must have 3 slots: %v", snap.Appearance.AccentColors)
	}
	if snap.UptimeSec != 0 && snap.UptimeSec > time.Now().Unix() {
		t.Fatalf("implausible uptime: %d", snap.UptimeSec)
	}
}

func itoa(n int) string {
	raw, _ := json.Marshal(n)
	return string(raw)
}

// readUntilResponse reads messages until the response carrying the given id
// arrives (skipping unsolicited pushes like hello/devices events), then
// decodes it into out.
func readUntilResponse(conn *websocket.Conn, id float64, out *map[string]any) error {
	_ = conn.SetReadDeadline(time.Now().Add(5 * time.Second))
	for i := 0; i < 30; i++ {
		var msg map[string]any
		if err := conn.ReadJSON(&msg); err != nil {
			return err
		}
		if msg["type"] == "event" {
			continue
		}
		if msgID, ok := msg["id"].(float64); ok && msgID == id {
			*out = msg
			return nil
		}
	}
	return context.DeadlineExceeded
}
