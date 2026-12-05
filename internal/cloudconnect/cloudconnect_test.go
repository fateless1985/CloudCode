package cloudconnect

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"

	"github.com/cloudcode-oss/cloudcode-desktop/internal/config"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/logs"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/mcp"
)

type testHub struct {
	mu chan struct{}

	status       Snapshot
	logEntries   []logs.LogEntry
	tools        []mcp.ToolInfo
	callToolFn   func(ctx context.Context, server, tool string, args map[string]any) mcp.CallToolResult
	appliedTheme []config.Appearance
	applyErr     error
	checkpoint   string
	broadcasts   []string
	events       []string
	runCommands  []string
	cmdOutputs   map[string]string
	cmdErrs      map[string]error
}

func freePort(t *testing.T) int {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("reserve port: %v", err)
	}
	defer ln.Close()
	return ln.Addr().(*net.TCPAddr).Port
}

func newTestServer(t *testing.T, opts Options) *Server {
	t.Helper()
	port := freePort(t)
	opts.Port = port
	opts.AdvertiseIP = "192.168.7.5"
	if opts.RunCommand == nil {
		opts.RunCommand = func(ctx context.Context, name string, args ...string) (string, error) {
			return "", fmt.Errorf("command not available in tests")
		}
	}
	srv := NewServer(opts)
	if err := srv.Start(context.Background()); err != nil {
		t.Fatalf("start cloudconnect: %v", err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		_ = srv.Stop(ctx)
	})
	return srv
}

func wsURL(t *testing.T, srv *Server, token string) string {
	t.Helper()
	st := srv.Status()
	return fmt.Sprintf("ws://127.0.0.1:%d/ws?token=%s", st.Port, token)
}

func dialWS(t *testing.T, url string) *websocket.Conn {
	t.Helper()
	conn, _, err := websocket.DefaultDialer.Dial(url, nil)
	if err != nil {
		t.Fatalf("dial %s: %v", url, err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	return conn
}

func readMsg(t *testing.T, conn *websocket.Conn) map[string]any {
	t.Helper()
	_ = conn.SetReadDeadline(time.Now().Add(4 * time.Second))
	_, raw, err := conn.ReadMessage()
	if err != nil {
		t.Fatalf("read ws message: %v", err)
	}
	var msg map[string]any
	if err := json.Unmarshal(raw, &msg); err != nil {
		t.Fatalf("unmarshal %s: %v", raw, err)
	}
	return msg
}

func sendMsg(t *testing.T, conn *websocket.Conn, payload map[string]any) {
	t.Helper()
	if err := conn.WriteJSON(payload); err != nil {
		t.Fatalf("write ws message: %v", err)
	}
}

// readResponse reads messages until the response with the given id arrives,
// skipping unsolicited event pushes.
func readResponse(t *testing.T, conn *websocket.Conn, id float64) map[string]any {
	t.Helper()
	for i := 0; i < 20; i++ {
		msg := readMsg(t, conn)
		if msg["type"] == "event" {
			continue
		}
		if msgID, ok := msg["id"].(float64); ok && msgID == id {
			return msg
		}
	}
	t.Fatalf("response with id %v never arrived", id)
	return nil
}

func pairDevice(t *testing.T, srv *Server, name string) (string, DeviceInfo) {
	t.Helper()
	pairing, err := srv.GeneratePairing()
	if err != nil {
		t.Fatalf("generate pairing: %v", err)
	}
	conn := dialWS(t, wsURL(t, srv, pairing.Token))
	req := readMsg(t, conn)
	if req["type"] != "pairing_required" {
		t.Fatalf("expected pairing_required, got %v", req["type"])
	}
	sendMsg(t, conn, map[string]any{"id": 1, "type": "pin", "params": map[string]any{"pin": pairing.PIN, "name": name}})
	resp := readMsg(t, conn)
	if resp["type"] != "paired" || resp["ok"] != true {
		t.Fatalf("expected paired ok, got %v", resp)
	}
	data := resp["data"].(map[string]any)
	session := data["sessionToken"].(string)
	deviceMap := data["device"].(map[string]any)
	raw, _ := json.Marshal(deviceMap)
	var device DeviceInfo
	_ = json.Unmarshal(raw, &device)
	// hello follows the paired envelope
	hello := readMsg(t, conn)
	if hello["type"] != "hello" {
		t.Fatalf("expected hello after pairing, got %v", hello["type"])
	}
	return session, device
}

// ---------------------------------------------------------------------------
// Pairing & session lifecycle
// ---------------------------------------------------------------------------

func TestGeneratePairingProducesQRAndRotates(t *testing.T) {
	hub := &testHub{status: Snapshot{BridgeRunning: true}}
	srv := newTestServer(t, Options{
		Version: "1.0.0",
		Logger:  logs.New(10),
		Status:  func() Snapshot { return hub.status },
	})

	first, err := srv.GeneratePairing()
	if err != nil {
		t.Fatalf("pairing: %v", err)
	}
	if len(first.Token) != 64 || len(first.PIN) != 6 {
		t.Fatalf("unexpected token/pin shapes: %q %q", first.Token, first.PIN)
	}
	if !strings.Contains(first.URL, "192.168.7.5") || !strings.Contains(first.URL, "#token="+first.Token) {
		t.Fatalf("pairing URL should embed the advertise IP + token: %q", first.URL)
	}
	if !strings.Contains(first.QRCodePNG, "data:image/png;base64,") {
		t.Fatalf("QR code should be a base64 PNG data URL: %q", first.QRCodePNG[:40])
	}
	if !strings.Contains(first.USBURL, "http://127.0.0.1:") {
		t.Fatalf("USB URL should use loopback: %q", first.USBURL)
	}
	if time.Until(time.Unix(first.ExpiresAt, 0)) <= 0 {
		t.Fatalf("pairing should expire in the future")
	}

	// Regenerating invalidates the previous one-time token.
	if _, ok := srv.CurrentPairing(); !ok {
		t.Fatalf("current pairing should be active")
	}
	second, err := srv.GeneratePairing()
	if err != nil {
		t.Fatalf("second pairing: %v", err)
	}
	if second.Token == first.Token || second.PIN == first.PIN {
		t.Fatalf("rotation should produce fresh token + PIN")
	}
}

func TestPairingPINFlowAndSessionReconnect(t *testing.T) {
	hub := &testHub{status: Snapshot{BridgeRunning: true, Appearance: config.Appearance{
		Theme: "liquid-glass", GlassMode: "frosted", AccentColors: []string{"", "", ""},
	}}}
	srv := newTestServer(t, Options{
		Status: func() Snapshot { return hub.status },
	})

	pairing, err := srv.GeneratePairing()
	if err != nil {
		t.Fatalf("pairing: %v", err)
	}
	conn := dialWS(t, wsURL(t, srv, pairing.Token))
	req := readMsg(t, conn)
	if req["type"] != "pairing_required" {
		t.Fatalf("expected pairing_required, got %v", req["type"])
	}

	// Ops are rejected before the PIN is confirmed.
	sendMsg(t, conn, map[string]any{"id": 7, "type": "status"})
	denied := readMsg(t, conn)
	if denied["ok"] != false || !strings.Contains(denied["error"].(string), "PIN required") {
		t.Fatalf("pre-pairing op should be denied, got %v", denied)
	}

	// Wrong PIN reports remaining attempts without consuming the token.
	sendMsg(t, conn, map[string]any{"id": 8, "type": "pin", "params": map[string]any{"pin": "000000"}})
	wrong := readMsg(t, conn)
	if wrong["ok"] != false || !strings.Contains(wrong["error"].(string), "attempts left") {
		t.Fatalf("wrong pin should report attempts, got %v", wrong)
	}

	// Correct PIN pairs the device and issues a session token.
	sendMsg(t, conn, map[string]any{"id": 9, "type": "pin", "params": map[string]any{"pin": pairing.PIN, "name": "Pixel 9"}})
	paired := readMsg(t, conn)
	if paired["type"] != "paired" || paired["ok"] != true {
		t.Fatalf("expected paired ok, got %v", paired)
	}
	data := paired["data"].(map[string]any)
	sessionToken := data["sessionToken"].(string)
	device := data["device"].(map[string]any)
	if device["name"] != "Pixel 9" || device["connected"] != true {
		t.Fatalf("unexpected device info: %v", device)
	}
	hello := readMsg(t, conn)
	if hello["type"] != "hello" {
		t.Fatalf("expected hello, got %v", hello["type"])
	}

	// The one-time token is consumed: a second dial with it fails.
	badConn, resp, err := websocket.DefaultDialer.Dial(wsURL(t, srv, pairing.Token), nil)
	if err == nil {
		_ = badConn.Close()
		t.Fatalf("dial with consumed one-time token should fail")
	}
	if resp == nil || resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 for consumed token, got %v", resp)
	}

	// Reconnecting with the session token authenticates directly.
	devices := srv.ListDevices()
	if len(devices) != 1 {
		t.Fatalf("expected 1 paired device, got %d", len(devices))
	}
	conn2 := dialWS(t, wsURL(t, srv, sessionToken))
	hello2 := readMsg(t, conn2)
	if hello2["type"] != "hello" {
		t.Fatalf("expected hello on session reconnect, got %v", hello2["type"])
	}

	// Revoking the device kills its session.
	if err := srv.RevokeDevice(devices[0].ID); err != nil {
		t.Fatalf("revoke: %v", err)
	}
	revokedConn, resp2, err := websocket.DefaultDialer.Dial(wsURL(t, srv, sessionToken), nil)
	if err == nil {
		_ = revokedConn.Close()
		t.Fatalf("dial with revoked session should fail")
	}
	if resp2 == nil || resp2.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 for revoked session, got %v", resp2)
	}
}

func TestPairingWrongPINTooManyTimesInvalidates(t *testing.T) {
	hub := &testHub{status: Snapshot{}}
	srv := newTestServer(t, Options{Status: func() Snapshot { return hub.status }})
	pairing, err := srv.GeneratePairing()
	if err != nil {
		t.Fatalf("pairing: %v", err)
	}
	conn := dialWS(t, wsURL(t, srv, pairing.Token))
	_ = readMsg(t, conn)
	for i := 0; i < 5; i++ {
		sendMsg(t, conn, map[string]any{"id": i, "type": "pin", "params": map[string]any{"pin": "000000"}})
		resp := readMsg(t, conn)
		if resp["ok"] != false {
			t.Fatalf("wrong pin must fail (attempt %d): %v", i+1, resp)
		}
	}
	if _, ok := srv.CurrentPairing(); ok {
		t.Fatalf("pairing should be invalidated after 5 wrong attempts")
	}
}

// ---------------------------------------------------------------------------
// Remote ops
// ---------------------------------------------------------------------------

func TestRemoteOpsStatusLogsPromptApproveThemeToolUndo(t *testing.T) {
	hub := &testHub{
		status: Snapshot{
			BridgeRunning: true, BridgeURL: "ws://127.0.0.1:17615/ws", BridgeClients: 2,
			StudioFound: true, StudioPath: "C:/Studio.exe", MCPServers: 3, ToolsCount: 42,
			SkillsCount: 8, Version: "1.0.0", UptimeSec: 65,
			Appearance: config.Appearance{Theme: "xmas", GlassMode: "pearl", AccentColors: []string{"#e0443e", "#f2c14e", ""}},
		},
		logEntries: []logs.LogEntry{
			{Level: "info", Source: "bridge", Message: "listening"},
			{Level: "warn", Source: "studio", Message: "studio not found"},
		},
		tools:      []mcp.ToolInfo{{Server: "cloudcode-system", Name: "checkpoint_save"}},
		checkpoint: "cp-123",
	}
	hub.callToolFn = func(ctx context.Context, server, tool string, args map[string]any) mcp.CallToolResult {
		if tool == "checkpoint_load" {
			if args["id"] != "cp-123" {
				return mcp.CallToolResult{OK: false, Error: "unknown checkpoint"}
			}
			return mcp.CallToolResult{OK: true, Server: server, Tool: tool}
		}
		return mcp.CallToolResult{OK: true, Server: server, Tool: tool}
	}

	srv := newTestServer(t, Options{
		Status:    func() Snapshot { return hub.status },
		Logs:      func(limit int) []logs.LogEntry { return hub.logEntries },
		ListTools: func() []mcp.ToolInfo { return hub.tools },
		CallTool:  hub.callToolFn,
		ApplyAppearance: func(ap config.Appearance) error {
			hub.appliedTheme = append(hub.appliedTheme, ap)
			return hub.applyErr
		},
		LatestCheckpoint: func() (string, bool) { return hub.checkpoint, hub.checkpoint != "" },
		Broadcast: func(eventType string, payload any) error {
			hub.broadcasts = append(hub.broadcasts, eventType)
			return nil
		},
		OnEvent: func(name string, data any) { hub.events = append(hub.events, name) },
	})

	session, _ := pairDevice(t, srv, "iPhone")
	conn := dialWS(t, wsURL(t, srv, session))
	_ = readMsg(t, conn) // hello

	// status
	sendMsg(t, conn, map[string]any{"id": 10, "type": "status"})
	resp := readResponse(t, conn, 10)
	if resp["type"] != "status" || resp["ok"] != true {
		t.Fatalf("status failed: %v", resp)
	}
	snap := resp["data"].(map[string]any)
	if snap["bridgeRunning"] != true || snap["toolsCount"] != float64(42) {
		t.Fatalf("unexpected snapshot: %v", snap)
	}

	// logs
	sendMsg(t, conn, map[string]any{"id": 11, "type": "logs", "params": map[string]any{"limit": 10}})
	resp = readResponse(t, conn, 11)
	if resp["ok"] != true {
		t.Fatalf("logs failed: %v", resp)
	}
	entries := resp["data"].([]any)
	if len(entries) != 2 {
		t.Fatalf("expected 2 log entries, got %d", len(entries))
	}

	// prompt → broadcast to extension + desktop event
	sendMsg(t, conn, map[string]any{"id": 12, "type": "prompt", "params": map[string]any{"text": "build me a snow script"}})
	resp = readResponse(t, conn, 12)
	if resp["ok"] != true {
		t.Fatalf("prompt failed: %v", resp)
	}
	found := false
	for _, b := range hub.broadcasts {
		if b == "cloudconnect:remote_prompt" {
			found = true
		}
	}
	if !found {
		t.Fatalf("prompt should broadcast cloudconnect:remote_prompt, got %v", hub.broadcasts)
	}
	hasEvent := false
	for _, e := range hub.events {
		if e == "cloudconnect:remote_prompt" {
			hasEvent = true
		}
	}
	if !hasEvent {
		t.Fatalf("prompt should emit cloudconnect:remote_prompt to the UI")
	}

	// empty prompt rejected
	sendMsg(t, conn, map[string]any{"id": 13, "type": "prompt", "params": map[string]any{"text": "   "}})
	resp = readResponse(t, conn, 13)
	if resp["ok"] != false {
		t.Fatalf("blank prompt should fail, got %v", resp)
	}

	// approve run/skip validation
	sendMsg(t, conn, map[string]any{"id": 14, "type": "approve", "params": map[string]any{"id": "ap-1", "action": "run"}})
	resp = readResponse(t, conn, 14)
	if resp["ok"] != true {
		t.Fatalf("approve failed: %v", resp)
	}
	sendMsg(t, conn, map[string]any{"id": 15, "type": "approve", "params": map[string]any{"id": "ap-1", "action": "explode"}})
	resp = readResponse(t, conn, 15)
	if resp["ok"] != false {
		t.Fatalf("invalid approve action should fail, got %v", resp)
	}

	// theme change persists + rebroadcasts to extension HUDs
	sendMsg(t, conn, map[string]any{"id": 16, "type": "theme", "params": map[string]any{
		"theme": "midnight-ink", "glassMode": "reflective", "accentColors": []string{"#ffffff", "#a1a1a6", ""},
	}})
	resp = readResponse(t, conn, 16)
	if resp["ok"] != true {
		t.Fatalf("theme failed: %v", resp)
	}
	if len(hub.appliedTheme) != 1 || hub.appliedTheme[0].Theme != "midnight-ink" {
		t.Fatalf("appearance not applied: %+v", hub.appliedTheme)
	}
	themeBroadcast := false
	for _, b := range hub.broadcasts {
		if b == "cloudconnect:theme" {
			themeBroadcast = true
		}
	}
	if !themeBroadcast {
		t.Fatalf("theme change should broadcast cloudconnect:theme to extension HUDs")
	}

	// tool call
	sendMsg(t, conn, map[string]any{"id": 17, "type": "tool_call", "params": map[string]any{
		"server": "cloudcode-system", "tool": "checkpoint_save", "arguments": map[string]any{"name": "test"},
	}})
	resp = readResponse(t, conn, 17)
	if resp["ok"] != true {
		t.Fatalf("tool_call failed: %v", resp)
	}

	// undo: clears approvals via broadcast and loads the latest checkpoint
	sendMsg(t, conn, map[string]any{"id": 18, "type": "undo", "params": map[string]any{}})
	resp = readResponse(t, conn, 18)
	if resp["ok"] != true {
		t.Fatalf("undo failed: %v", resp)
	}
	undoData := resp["data"].(map[string]any)
	if undoData["checkpoint"] != "cp-123" || undoData["ok"] != true {
		t.Fatalf("undo should restore the latest checkpoint, got %v", undoData)
	}

	// unsupported op
	sendMsg(t, conn, map[string]any{"id": 19, "type": "teleport"})
	resp = readResponse(t, conn, 19)
	if resp["ok"] != false || !strings.Contains(resp["error"].(string), "unsupported") {
		t.Fatalf("unsupported op should error, got %v", resp)
	}
}

// ---------------------------------------------------------------------------
// Bridge op routing (extension announcements)
// ---------------------------------------------------------------------------

func TestHandleBridgeOpAnnounceAndReceipt(t *testing.T) {
	hub := &testHub{status: Snapshot{}}
	srv := newTestServer(t, Options{
		Status:  func() Snapshot { return hub.status },
		OnEvent: func(name string, data any) { hub.events = append(hub.events, name) },
	})

	data, err := srv.HandleBridgeOp("cloudconnect/announce", map[string]any{
		"pending": []any{
			map[string]any{"id": "cc_1", "tool": "execute_luau", "title": "Run code", "preview": "print(1)"},
			map[string]any{"id": "", "tool": "broken"},
		},
	})
	if err != nil {
		t.Fatalf("announce: %v", err)
	}
	if stored := data.(map[string]any)["stored"].(int); stored != 1 {
		t.Fatalf("announce should drop entries without ids, got %v", stored)
	}
	if srv.PendingCount() != 1 {
		t.Fatalf("pending count mismatch: %d", srv.PendingCount())
	}

	if _, err := srv.HandleBridgeOp("cloudconnect/prompt_receipt", map[string]any{"ok": true, "detail": "Confirmed sent", "device": "Pixel"}); err != nil {
		t.Fatalf("receipt: %v", err)
	}
	if _, err := srv.HandleBridgeOp("cloudconnect/unknown", nil); err == nil {
		t.Fatalf("unknown op should fail")
	}
}

// ---------------------------------------------------------------------------
// HTTP surface
// ---------------------------------------------------------------------------

func TestHTTPSurfaceServesRemoteUIAndHealth(t *testing.T) {
	hub := &testHub{status: Snapshot{}}
	srv := newTestServer(t, Options{Status: func() Snapshot { return hub.status }})
	st := srv.Status()
	base := fmt.Sprintf("http://127.0.0.1:%d", st.Port)

	resp, err := http.Get(base + "/")
	if err != nil {
		t.Fatalf("GET /: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("GET / status = %d", resp.StatusCode)
	}
	if ct := resp.Header.Get("Content-Type"); !strings.HasPrefix(ct, "text/html") {
		t.Fatalf("GET / content-type = %q", ct)
	}
	buf := make([]byte, 512)
	n, _ := resp.Body.Read(buf)
	body := string(buf[:n])
	if !strings.Contains(body, "CloudConnect") {
		t.Fatalf("remote UI should mention CloudConnect, got %q", body[:min(120, len(body))])
	}

	resp2, err := http.Get(base + "/health")
	if err != nil {
		t.Fatalf("GET /health: %v", err)
	}
	defer resp2.Body.Close()
	var health map[string]any
	_ = json.NewDecoder(resp2.Body).Decode(&health)
	if health["running"] != true || health["service"] != "cloudconnect" {
		t.Fatalf("unexpected health payload: %v", health)
	}

	// WS without a token is rejected with 401.
	noTokenConn, wsResp, err := websocket.DefaultDialer.Dial(fmt.Sprintf("ws://127.0.0.1:%d/ws", st.Port), nil)
	if err == nil {
		_ = noTokenConn.Close()
		t.Fatalf("ws without token should fail")
	}
	if wsResp == nil || wsResp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 without token, got %v", wsResp)
	}
}

func TestSameOriginRejectsForeignOrigins(t *testing.T) {
	cases := []struct {
		origin string
		host   string
		want   bool
	}{
		{"", "any", true},
		{"http://192.168.7.5:17616", "192.168.7.5:17616", true},
		{"http://evil.example.com", "192.168.7.5:17616", false},
		{"null", "192.168.7.5:17616", false},
	}
	for _, tc := range cases {
		r, _ := http.NewRequest("GET", "http://x/ws", nil)
		r.Header.Set("Origin", tc.origin)
		r.Host = tc.host
		if got := sameOrigin(r); got != tc.want {
			t.Fatalf("sameOrigin(origin=%q, host=%q) = %v, want %v", tc.origin, tc.host, got, tc.want)
		}
	}
}

// ---------------------------------------------------------------------------
// Device persistence
// ---------------------------------------------------------------------------

func TestDevicePersistenceRoundTrip(t *testing.T) {
	dir := t.TempDir()
	statePath := filepath.Join(dir, "devices.json")
	hub := &testHub{status: Snapshot{}}
	srv := newTestServer(t, Options{
		Status:    func() Snapshot { return hub.status },
		StatePath: statePath,
	})

	session, device := pairDevice(t, srv, "Tablet")
	_ = session
	if _, err := os.Stat(statePath); err != nil {
		t.Fatalf("devices file should persist after pairing: %v", err)
	}

	// A brand new server instance loads the persisted device and its session.
	srv2 := newTestServer(t, Options{
		Status:    func() Snapshot { return hub.status },
		StatePath: statePath,
	})
	devices := srv2.ListDevices()
	if len(devices) != 1 || devices[0].ID != device.ID || devices[0].Name != "Tablet" {
		t.Fatalf("persisted device mismatch: %+v", devices)
	}
	if devices[0].Connected {
		t.Fatalf("persisted devices should start disconnected")
	}
}

// ---------------------------------------------------------------------------
// USB / ADB
// ---------------------------------------------------------------------------

func TestADBTunnelWithFakeAdb(t *testing.T) {
	hub := &testHub{status: Snapshot{}}
	calls := []string{}
	srv := newTestServer(t, Options{
		Status:      func() Snapshot { return hub.status },
		AdvertiseIP: "192.168.7.5",
		RunCommand: func(ctx context.Context, name string, args ...string) (string, error) {
			cmd := filepath.Base(name) + " " + strings.Join(args, " ")
			calls = append(calls, cmd)
			switch {
			case strings.HasPrefix(cmd, "adb devices"):
				return "List of devices attached\n29a3ffb1\tdevice\nemulator-5554\toffline\n", nil
			case strings.HasPrefix(cmd, "adb reverse"):
				return "30000", nil
			default:
				return "", fmt.Errorf("unexpected command %q", cmd)
			}
		},
	})

	// Inject a fake adb path by overriding DetectADB via PATH-like seam:
	// the tunnel path uses DetectADB(); point it at our fake via temp dir.
	fakeDir := t.TempDir()
	fakePath := filepath.Join(fakeDir, "adb")
	script := "#!/bin/sh\nexit 0\n"
	if err := os.WriteFile(fakePath, []byte(script), 0o755); err != nil {
		t.Fatalf("write fake adb: %v", err)
	}

	// USBStatus without adb found still reports network info + a clear message.
	status := srv.USBStatus()
	if status.ADBFound && status.ADBPath == "" {
		t.Fatalf("adbFound without a path is inconsistent")
	}

	// Enable the tunnel through the injectable runner by faking DetectADB output.
	// DetectADB uses exec.LookPath; run the tunnel with the fake binary on PATH.
	t.Setenv("PATH", fakeDir+":"+os.Getenv("PATH"))
	if err := srv.SetADBTunnel(context.Background(), true); err != nil {
		t.Fatalf("enable tunnel: %v", err)
	}
	if !srv.USBStatus().TunnelActive {
		t.Fatalf("tunnel should be active after enabling")
	}

	// Disable removes it.
	if err := srv.SetADBTunnel(context.Background(), false); err != nil {
		t.Fatalf("disable tunnel: %v", err)
	}
	if srv.USBStatus().TunnelActive {
		t.Fatalf("tunnel should be inactive after disabling")
	}
}

func TestTunnelFailsWithoutDevices(t *testing.T) {
	hub := &testHub{status: Snapshot{}}
	srv := newTestServer(t, Options{
		Status: func() Snapshot { return hub.status },
		RunCommand: func(ctx context.Context, name string, args ...string) (string, error) {
			if strings.HasPrefix(name, "fake-adb") || strings.HasSuffix(name, "adb") {
				if len(args) > 0 && args[0] == "devices" {
					return "List of devices attached\n", nil
				}
				return "", nil
			}
			return "", fmt.Errorf("no adb")
		},
	})

	fakeDir := t.TempDir()
	fakePath := filepath.Join(fakeDir, "adb")
	script := "#!/bin/sh\nexit 0\n"
	if err := os.WriteFile(fakePath, []byte(script), 0o755); err != nil {
		t.Fatalf("write fake adb: %v", err)
	}
	t.Setenv("PATH", fakeDir+":"+os.Getenv("PATH"))

	err := srv.SetADBTunnel(context.Background(), true)
	if err == nil || !strings.Contains(err.Error(), "no Android device") {
		t.Fatalf("expected no-device error, got %v", err)
	}
}

func TestPrimaryLANIPSane(t *testing.T) {
	ip := PrimaryLANIP()
	if ip != "" {
		parts := strings.Split(ip, ".")
		if len(parts) != 4 {
			t.Fatalf("expected IPv4, got %q", ip)
		}
	}
}

func TestStatusPayloadShape(t *testing.T) {
	hub := &testHub{status: Snapshot{}}
	srv := newTestServer(t, Options{Status: func() Snapshot { return hub.status }})
	st := srv.Status()
	if !st.Running || st.Host != "192.168.7.5" || st.Version != "1.0.0" {
		t.Fatalf("unexpected status: %+v", st)
	}
	if st.URL != "http://192.168.7.5:17616" && !strings.Contains(st.URL, "192.168.7.5") {
		t.Fatalf("unexpected advertised URL: %q", st.URL)
	}
	if st.Devices == nil {
		t.Fatalf("devices slice must never be nil for JSON encoding")
	}
}

func min(a, b int) int {
	if a < b {
		return a
	}
	return b
}
