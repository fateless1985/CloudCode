package bridge

import (
        "context"
        "encoding/json"
        "strings"
        "testing"
        "time"

        "github.com/gorilla/websocket"

        "github.com/cloudcode-oss/cloudcode-desktop/internal/config"
        "github.com/cloudcode-oss/cloudcode-desktop/internal/logs"
        "github.com/cloudcode-oss/cloudcode-desktop/internal/mcp"
)

func startAppearanceServer(t *testing.T, appearance config.Appearance, hook func(op string, params map[string]any) (any, error)) *Server {
        t.Helper()
        srv := NewServer(Options{
                Host:       "127.0.0.1",
                Port:       0,
                Version:    "1.0.0-test",
                Logger:     logs.New(20),
                MCP:        nil,
                Appearance: func() config.Appearance { return appearance },
        })
        srv.SetCloudConnectHook(hook)
        if err := srv.Start(context.Background()); err != nil {
                t.Fatalf("start bridge: %v", err)
        }
        t.Cleanup(func() {
                ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
                defer cancel()
                _ = srv.Stop(ctx)
        })
        return srv
}

func dialBridgeWS(t *testing.T, srv *Server) *websocket.Conn {
        t.Helper()
        st := srv.Status()
        url := strings.Replace(st.WSURL, "ws://", "ws://", 1) + "/ws"
        conn, _, err := websocket.DefaultDialer.Dial(url, nil)
        if err != nil {
                t.Fatalf("dial bridge ws: %v", err)
        }
        t.Cleanup(func() { _ = conn.Close() })
        return conn
}

func requestRaw(t *testing.T, conn *websocket.Conn, payload string) map[string]any {
        t.Helper()
        if err := conn.WriteMessage(websocket.TextMessage, []byte(payload)); err != nil {
                t.Fatalf("write: %v", err)
        }
        _ = conn.SetReadDeadline(time.Now().Add(4 * time.Second))
        _, raw, err := conn.ReadMessage()
        if err != nil {
                t.Fatalf("read: %v", err)
        }
        var msg map[string]any
        if err := json.Unmarshal(raw, &msg); err != nil {
                t.Fatalf("unmarshal %s: %v", raw, err)
        }
        return msg
}

func TestConfigAppearanceOpServesSanitizedSnapshot(t *testing.T) {
        appearance := config.Appearance{
                Theme:        "midnight-ink",
                GlassMode:    "reflective",
                AccentColors: []string{"#ffffff", "#a1a1a6", ""},
                XmasSnow:     true,
        }
        srv := startAppearanceServer(t, appearance, nil)
        conn := dialBridgeWS(t, srv)

        resp := requestRaw(t, conn, `{"id": 1, "type": "config/appearance"}`)
        if resp["ok"] != true {
                t.Fatalf("config/appearance failed: %v", resp)
        }
        data := resp["data"].(map[string]any)
        if data["theme"] != "midnight-ink" || data["glassMode"] != "reflective" {
                t.Fatalf("unexpected appearance: %v", data)
        }
        accents := data["accentColors"].([]any)
        if len(accents) != 3 || accents[0] != "#ffffff" {
                t.Fatalf("accent palette should always have 3 slots: %v", accents)
        }
        if _, hasSecrets := data["apiProviders"]; hasSecrets {
                t.Fatalf("appearance op must never leak secrets")
        }
}

func TestConfigAppearanceWithoutProviderFails(t *testing.T) {
        srv := startAppearanceServer(t, config.Appearance{}, nil)
        srv.mu.Lock()
        srv.appearance = nil
        srv.mu.Unlock()
        conn := dialBridgeWS(t, srv)

        resp := requestRaw(t, conn, `{"id": 2, "type": "config/appearance"}`)
        if resp["ok"] != false {
                t.Fatalf("expected failure without appearance provider, got %v", resp)
        }
}

func TestCloudConnectOpsRouteThroughHook(t *testing.T) {
        hookCalls := []string{}
        srv := startAppearanceServer(t, config.Appearance{}, func(op string, params map[string]any) (any, error) {
                hookCalls = append(hookCalls, op)
                if op == "cloudconnect/announce" {
                        return map[string]any{"stored": 1}, nil
                }
                return nil, nil
        })
        conn := dialBridgeWS(t, srv)

        resp := requestRaw(t, conn, `{"id": 3, "type": "cloudconnect/announce", "params": {"pending": [{"id": "cc_1", "tool": "run_code"}]}}`)
        if resp["ok"] != true {
                t.Fatalf("cloudconnect/announce failed: %v", resp)
        }
        if resp["type"] != "cloudconnect/announce" {
                t.Fatalf("response type should echo the op, got %v", resp["type"])
        }

        resp = requestRaw(t, conn, `{"id": 4, "type": "cloudconnect/prompt_receipt", "params": {"ok": true, "detail": "Confirmed sent"}}`)
        if resp["ok"] != true {
                t.Fatalf("cloudconnect/prompt_receipt failed: %v", resp)
        }
        if len(hookCalls) != 2 || hookCalls[0] != "cloudconnect/announce" || hookCalls[1] != "cloudconnect/prompt_receipt" {
                t.Fatalf("hook routing mismatch: %v", hookCalls)
        }
}

func TestCloudConnectOpsFailWithoutHook(t *testing.T) {
        srv := startAppearanceServer(t, config.Appearance{}, nil)
        conn := dialBridgeWS(t, srv)

        resp := requestRaw(t, conn, `{"id": 5, "type": "cloudconnect/announce", "params": {}}`)
        if resp["ok"] != false || !strings.Contains(resp["error"].(string), "CloudConnect is not active") {
                t.Fatalf("expected cloudconnect not-active error, got %v", resp)
        }
}

func TestBroadcastMessagePushesUnsolicitedEnvelopes(t *testing.T) {
        srv := startAppearanceServer(t, config.Appearance{}, nil)
        conn := dialBridgeWS(t, srv)

        // Ping first so the connection is fully established.
        resp := requestRaw(t, conn, `{"id": 6, "type": "ping"}`)
        if resp["ok"] != true {
                t.Fatalf("ping failed: %v", resp)
        }

        if err := srv.BroadcastMessage("cloudconnect:remote_prompt", map[string]any{"text": "hello from phone", "device": "Pixel"}); err != nil {
                t.Fatalf("broadcast: %v", err)
        }

        _ = conn.SetReadDeadline(time.Now().Add(4 * time.Second))
        _, raw, err := conn.ReadMessage()
        if err != nil {
                t.Fatalf("read broadcast: %v", err)
        }
        var msg map[string]any
        if err := json.Unmarshal(raw, &msg); err != nil {
                t.Fatalf("unmarshal %s: %v", raw, err)
        }
        if msg["type"] != "cloudconnect:remote_prompt" || msg["ok"] != true {
                t.Fatalf("unexpected broadcast envelope: %v", msg)
        }
        data := msg["data"].(map[string]any)
        if data["text"] != "hello from phone" || data["device"] != "Pixel" {
                t.Fatalf("unexpected broadcast payload: %v", data)
        }

        // Broadcasting with an empty event type fails.
        if err := srv.BroadcastMessage("", nil); err == nil {
                t.Fatalf("empty event type should fail")
        }
}

func TestBroadcastWithoutClientsOrServer(t *testing.T) {
        srv := NewServer(Options{Host: "127.0.0.1", Port: 0, Version: "t"})
        if err := srv.BroadcastMessage("cloudconnect:theme", nil); err == nil {
                t.Fatalf("broadcast while stopped should fail")
        }
}

// Compile-time guard ensuring the BuiltinToolProvider interface stays stable
// for the App implementation in package main.
var _ = func() bool {
        var _ BuiltinToolProvider = nil
        var _ mcp.ServerStatus
        return true
}
