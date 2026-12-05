package main

import (
        "encoding/json"
        "fmt"
        "io"
        "net/http"
        "strings"
        "time"

        "github.com/cloudcode-oss/cloudcode-desktop/internal/config"
)

const apiProviderTestTimeout = 12 * time.Second
const apiProviderMaxBodyBytes = 1 << 20

// apiProviderKind maps a configured provider ID to its protocol kind.
func apiProviderKind(providerID string) string {
        switch strings.ToLower(strings.TrimSpace(providerID)) {
        case "demo":
                return "demo"
        case "ollama":
                return "ollama"
        case "nvidia-nim", "openai", "openrouter", "groq", "deepseek", "custom":
                return "openai"
        case "anthropic":
                return "anthropic"
        case "gemini":
                return "gemini"
        default:
                return ""
        }
}

// apiProviderRequiresKey reports whether a provider ID cannot be tested without a key.
func apiProviderRequiresKey(providerID string) bool {
        switch strings.ToLower(strings.TrimSpace(providerID)) {
        case "ollama", "custom", "demo":
                return false
        default:
                return true
        }
}

// TestAPIProvider performs a live connectivity + authentication check against a
// configured LLM provider and returns the discovered model IDs when available.
// The provider payload arrives straight from the UI so freshly typed (unsaved)
// keys and base URLs are honored.
func (a *App) TestAPIProvider(p config.APIProviderConfig) APIProviderTestResult {
        kind := apiProviderKind(p.ID)
        if kind == "" {
                return APIProviderTestResult{OK: false, Message: fmt.Sprintf("unknown provider %q", p.ID)}
        }
        // The offline demo assistant needs no network round-trip.
        if kind == "demo" {
                return APIProviderTestResult{
                        OK:      true,
                        Message: "Demo assistant ready (offline)",
                        Models:  []string{"demo-assistant"},
                }
        }
        if strings.TrimSpace(p.BaseURL) == "" && kind != "ollama" {
                return APIProviderTestResult{OK: false, Message: "Base URL is required"}
        }
        if strings.TrimSpace(p.APIKey) == "" && apiProviderRequiresKey(p.ID) {
                return APIProviderTestResult{OK: false, Message: "API key is required for this provider"}
        }

        req, err := buildProviderTestRequest(kind, p)
        if err != nil {
                return APIProviderTestResult{OK: false, Message: err.Error()}
        }

        client := &http.Client{Timeout: apiProviderTestTimeout}
        start := time.Now()
        resp, err := client.Do(req)
        latency := time.Since(start).Milliseconds()
        if err != nil {
                if a.logger != nil {
                        a.logger.Warn("api", fmt.Sprintf("test provider %s failed: %v", p.ID, err))
                }
                return APIProviderTestResult{OK: false, LatencyMs: latency, Message: fmt.Sprintf("request failed: %v", err)}
        }
        defer func() {
                _ = resp.Body.Close()
        }()

        body, _ := io.ReadAll(io.LimitReader(resp.Body, apiProviderMaxBodyBytes))

        if resp.StatusCode < 200 || resp.StatusCode >= 300 {
                msg := fmt.Sprintf("HTTP %d: %s", resp.StatusCode, summarizeProviderError(body))
                if a.logger != nil {
                        a.logger.Warn("api", fmt.Sprintf("provider %s rejected: %s", p.ID, msg))
                }
                return APIProviderTestResult{OK: false, LatencyMs: latency, Message: msg}
        }

        models := extractProviderModelIDs(kind, body)
        msg := fmt.Sprintf("Connected (HTTP %d)", resp.StatusCode)
        if len(models) > 0 {
                msg = fmt.Sprintf("Connected — %d models available", len(models))
        }
        if a.logger != nil {
                a.logger.Info("api", fmt.Sprintf("provider %s tested OK in %dms (models=%d)", p.ID, latency, len(models)))
        }
        return APIProviderTestResult{OK: true, LatencyMs: latency, Message: msg, Models: models}
}

// buildProviderTestRequest constructs the list-models request for each protocol kind.
func buildProviderTestRequest(kind string, p config.APIProviderConfig) (*http.Request, error) {
        base := strings.TrimRight(strings.TrimSpace(p.BaseURL), "/")
        key := strings.TrimSpace(p.APIKey)

        var urlStr string
        var req *http.Request
        var err error

        switch kind {
        case "ollama":
                if base == "" {
                        base = "http://127.0.0.1:11434"
                }
                urlStr = base + "/api/tags"
                req, err = http.NewRequest(http.MethodGet, urlStr, nil)
                if err != nil {
                        return nil, fmt.Errorf("invalid Ollama URL: %w", err)
                }
        case "openai":
                urlStr = base + "/models"
                req, err = http.NewRequest(http.MethodGet, urlStr, nil)
                if err != nil {
                        return nil, fmt.Errorf("invalid base URL: %w", err)
                }
                if key != "" {
                        req.Header.Set("Authorization", "Bearer "+key)
                }
        case "anthropic":
                path := "/v1/models"
                if strings.HasSuffix(base, "/v1") {
                        path = "/models"
                }
                urlStr = base + path
                req, err = http.NewRequest(http.MethodGet, urlStr, nil)
                if err != nil {
                        return nil, fmt.Errorf("invalid base URL: %w", err)
                }
                req.Header.Set("x-api-key", key)
                req.Header.Set("anthropic-version", "2023-06-01")
        case "gemini":
                urlStr = base + "/models"
                req, err = http.NewRequest(http.MethodGet, urlStr, nil)
                if err != nil {
                        return nil, fmt.Errorf("invalid base URL: %w", err)
                }
                req.Header.Set("x-goog-api-key", key)
        default:
                return nil, fmt.Errorf("unsupported provider kind %q", kind)
        }

        req.Header.Set("Accept", "application/json")
        return req, nil
}

// extractProviderModelIDs parses provider-specific model list payloads.
func extractProviderModelIDs(kind string, body []byte) []string {
        models := []string{}

        type ollamaModelsPayload struct {
                Models []struct {
                        Name string `json:"name"`
                } `json:"models"`
        }
        type openAIModelsPayload struct {
                Data []struct {
                        ID string `json:"id"`
                } `json:"data"`
        }
        type geminiModelsPayload struct {
                Models []struct {
                        Name string `json:"name"`
                } `json:"models"`
        }

        switch kind {
        case "ollama":
                var payload ollamaModelsPayload
                if json.Unmarshal(body, &payload) == nil {
                        for _, m := range payload.Models {
                                if strings.TrimSpace(m.Name) != "" {
                                        models = append(models, m.Name)
                                }
                        }
                }
        case "openai", "anthropic":
                var payload openAIModelsPayload
                if json.Unmarshal(body, &payload) == nil {
                        for _, m := range payload.Data {
                                if strings.TrimSpace(m.ID) != "" {
                                        models = append(models, m.ID)
                                }
                        }
                }
        case "gemini":
                var payload geminiModelsPayload
                if json.Unmarshal(body, &payload) == nil {
                        for _, m := range payload.Models {
                                name := strings.TrimSpace(m.Name)
                                name = strings.TrimPrefix(name, "models/")
                                if name != "" {
                                        models = append(models, name)
                                }
                        }
                }
        }

        if len(models) > 40 {
                models = models[:40]
        }
        return models
}

// summarizeProviderError extracts a human-readable error message from a provider
// error response body, falling back to a generic description.
func summarizeProviderError(body []byte) string {
        trimmed := strings.TrimSpace(string(body))
        if trimmed == "" {
                return "no response body"
        }

        var nested struct {
                Error struct {
                        Message string `json:"message"`
                        Type    string `json:"type"`
                } `json:"error"`
                Message string `json:"message"`
                Detail  string `json:"detail"`
        }
        if json.Unmarshal(body, &nested) == nil {
                if nested.Error.Message != "" {
                        return nested.Error.Message
                }
                if nested.Message != "" {
                        return nested.Message
                }
                if nested.Detail != "" {
                        return nested.Detail
                }
        }

        if len(trimmed) > 220 {
                trimmed = trimmed[:220] + "…"
        }
        return trimmed
}
