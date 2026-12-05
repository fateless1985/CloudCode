package main

const appVersion = "1.0.0"

// ActionResult is the standard response envelope returned by Wails action methods.
type ActionResult struct {
        OK      bool   `json:"ok"`
        Message string `json:"message"`
        Error   string `json:"error"`
}

// BridgeStatusPayload represents the full desktop status snapshot emitted to the UI.
type BridgeStatusPayload struct {
        Running     bool   `json:"running"`
        Host        string `json:"host"`
        Port        int    `json:"port"`
        WSURL       string `json:"wsUrl"`
        Clients     int    `json:"clients"`
        StudioFound bool   `json:"studioFound"`
        StudioPath  string `json:"studioPath"`
        MCPCount    int    `json:"mcpCount"`
        ToolCount   int    `json:"toolCount"`
        Version     string `json:"version"`
        UptimeSec   int64  `json:"uptimeSec"`
}

// APIProviderTestResult reports the outcome of a provider connection test,
// including latency and up to 40 discovered model IDs.
type APIProviderTestResult struct {
        OK        bool     `json:"ok"`
        Message   string   `json:"message"`
        LatencyMs int64    `json:"latencyMs"`
        Models    []string `json:"models"`
}
