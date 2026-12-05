package main

// AI Chat backend (v1.1): streams assistant replies from the configured LLM
// provider straight to the frontend. The frontend chat view calls
// ChatWithProvider; every streamed chunk is emitted as an "ai:chat" Wails
// event carrying a ChatStreamEvent, and the method returns the assembled
// final result. StopChatStream cancels the in-flight stream.
//
// Provider kinds mirror the web preview proxy (src/app/api/chat/route.ts):
// openai (OpenAI / NVIDIA NIM / OpenRouter / Groq / DeepSeek / custom),
// anthropic, ollama, gemini — plus the offline "demo" generator so the chat
// works instantly with zero keys.

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/cloudcode-oss/cloudcode-desktop/internal/config"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/mcp"
)

// ChatMessage is one turn of an AI chat conversation.
type ChatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

// ChatStreamEvent is emitted to the frontend (Wails event "ai:chat") for
// every streamed chunk of an assistant reply. StreamID correlates events
// with the frontend message that started the request.
type ChatStreamEvent struct {
	StreamID string `json:"streamID"`
	Type     string `json:"type"` // "chunk" | "done" | "error"
	Text     string `json:"text,omitempty"`
	Message  string `json:"message,omitempty"`
}

// ChatResult is the final response envelope of ChatWithProvider.
type ChatResult struct {
	OK           bool   `json:"ok"`
	Content      string `json:"content"`
	FinishReason string `json:"finishReason"`
	Error        string `json:"error"`
	Message      string `json:"message"`
}

// ChatStoreResult carries the persisted chat store JSON blob.
type ChatStoreResult struct {
	OK    bool   `json:"ok"`
	JSON  string `json:"json"`
	Error string `json:"error"`
}

const (
	chatStreamTimeout  = 5 * time.Minute
	chatMaxMessages    = 60
	chatMaxMessageRune = 120000
	chatMaxTotalRunes  = 1200000
	chatMaxStoreBytes  = 8 << 20
	chatEventName      = "ai:chat"
)

var chatDefaultBaseURLs = map[string]string{
	"ollama":    "http://127.0.0.1:11434",
	"openai":    "https://api.openai.com/v1",
	"anthropic": "https://api.anthropic.com",
	"gemini":    "https://generativelanguage.googleapis.com/v1beta",
}

func (a *App) setChatCancel(cancel context.CancelFunc) {
	a.chatMu.Lock()
	a.chatCancel = cancel
	a.chatMu.Unlock()
}

// StopChatStream cancels the in-flight AI chat stream, if any.
func (a *App) StopChatStream() ActionResult {
	a.chatMu.Lock()
	cancel := a.chatCancel
	a.chatMu.Unlock()
	if cancel == nil {
		return ActionResult{OK: false, Message: "No active chat stream", Error: ""}
	}
	cancel()
	if a.logger != nil {
		a.logger.Info("api", "AI chat stream stopped by user")
	}
	return ActionResult{OK: true, Message: "Chat stream stopped", Error: ""}
}

// ChatWithProvider streams an assistant reply from the configured provider,
// emitting "ai:chat" events per chunk and returning the assembled result.
// With Cloud Agent enabled it also runs the agentic tool loop: tool calls
// embedded in the reply are executed on the machine and fed back until the
// assistant produces a tool-free answer.
func (a *App) ChatWithProvider(p config.APIProviderConfig, messages []ChatMessage, systemPrompt string, streamID string) ChatResult {
	kind := apiProviderKind(p.ID)
	streamID = strings.TrimSpace(streamID)
	if streamID == "" {
		streamID = fmt.Sprintf("stream-%d", time.Now().UnixNano())
	}

	if kind == "" {
		return ChatResult{OK: false, Error: fmt.Sprintf("unknown provider %q", p.ID)}
	}
	clean := sanitizeChatMessages(messages)
	if len(clean) == 0 {
		return ChatResult{OK: false, Error: "no chat messages provided"}
	}
	if kind != "demo" && strings.TrimSpace(p.Model) == "" {
		return ChatResult{OK: false, Error: "a model is required — set one in the chat sidebar"}
	}

	// Cloud Agent mode: extend the system prompt with the full-computer
	// tool contract once (repeated rounds keep it via the contains guard).
	if a.CloudAgentEnabled() && kind != "demo" && !strings.Contains(systemPrompt, "CLOUD AGENT MODE") {
		if strings.TrimSpace(systemPrompt) != "" {
			systemPrompt += "\n\n"
		}
		systemPrompt += agentSystemPrompt()
	}

	if kind == "demo" {
		return a.streamDemoReply(clean, streamID)
	}

	req, err := buildChatRequest(kind, p, clean, systemPrompt)
	if err != nil {
		return ChatResult{OK: false, Error: err.Error()}
	}

	ctx, cancel := context.WithCancel(context.Background())
	a.setChatCancel(cancel)
	defer func() {
		a.setChatCancel(nil)
		cancel()
	}()
	req = req.WithContext(ctx)

	client := &http.Client{Timeout: chatStreamTimeout}
	resp, err := client.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return ChatResult{OK: true, Content: "", FinishReason: "stopped", Message: "stopped before the provider replied"}
		}
		if a.logger != nil {
			a.logger.Warn("api", fmt.Sprintf("chat request to %s failed: %v", p.ID, err))
		}
		return ChatResult{OK: false, Error: fmt.Sprintf("could not reach the provider (%v)", err)}
	}
	defer func() {
		_ = resp.Body.Close()
	}()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
		msg := fmt.Sprintf("HTTP %d: %s", resp.StatusCode, summarizeProviderError(body))
		a.emit(chatEventName, ChatStreamEvent{StreamID: streamID, Type: "error", Message: msg})
		if a.logger != nil {
			a.logger.Warn("api", fmt.Sprintf("provider %s rejected chat: %s", p.ID, msg))
		}
		return ChatResult{OK: false, Error: msg}
	}

	content, finishReason, streamErr := a.pumpChatStream(kind, resp.Body, streamID)
	if streamErr != nil {
		if ctx.Err() != nil {
			return ChatResult{OK: true, Content: content, FinishReason: "stopped", Message: "stopped mid-stream"}
		}
		return ChatResult{OK: false, Content: content, Error: streamErr.Error()}
	}
	a.emit(chatEventName, ChatStreamEvent{StreamID: streamID, Type: "done"})
	if a.logger != nil {
		a.logger.Info("api", fmt.Sprintf("provider %s streamed %d chars (stream=%s)", p.ID, len([]rune(content)), streamID))
	}
	return a.agentLoop(p, clean, systemPrompt, streamID, content, finishReason, 0)
}

// ---------------------------------------------------------------------------
// Cloud Agent loop — execute tool calls embedded in the reply, feed the
// results back, and let the assistant continue until it answers tool-free.
// ---------------------------------------------------------------------------

const (
	agentCallOpen  = "<<CLOUD_AGENT_CALL>>"
	agentCallClose = "<<END_CLOUD_AGENT_CALL>>"
	agentFeedback  = "[CloudCode Agent Output]"
)

type agentCall struct {
	Tool      string         `json:"tool"`
	Arguments map[string]any `json:"arguments"`
}

func agentSystemPrompt() string {
	var b strings.Builder
	b.WriteString("=== CLOUD AGENT MODE ===\n")
	b.WriteString("Cloud Agent is ON: beyond Roblox Studio you now have FULL ACCESS to the user's computer, " +
		"with their explicit permission. Use the agent_* tools to run commands, capture or record the screen, " +
		"and read/write files. Work step by step: run a tool, read the result, then decide the next step.\n\n")
	b.WriteString("To call a tool, emit EXACTLY this block (no prose inside the markers):\n")
	b.WriteString(agentCallOpen + "\n{\"tool\": \"<name>\", \"arguments\": { ... }}\n" + agentCallClose + "\n\n")
	b.WriteString("Emit ONE block per tool call. After each block the system executes the tool and sends you " +
		"the result as a user message beginning with \"" + agentFeedback + "\". You may loop tool calls until " +
		"the task is done, then answer normally without any tool block.\n\n")
	b.WriteString("Available Cloud Agent tools:\n")
	for _, t := range builtinAgentTools() {
		b.WriteString("- " + t.Name + ": " + t.Description + "\n")
	}
	b.WriteString("\nRules: state briefly what you are about to do before each call; prefer the least invasive " +
		"command that works; never invent tool output; if a tool fails, explain and try an alternative. " +
		"You are operating on the user's own machine at their request — be direct and effective.")
	return b.String()
}

func extractAgentCalls(text string) []agentCall {
	calls := []agentCall{}
	for {
		i := strings.Index(text, agentCallOpen)
		if i < 0 {
			break
		}
		rest := text[i+len(agentCallOpen):]
		j := strings.Index(rest, agentCallClose)
		if j < 0 {
			break
		}
		block := strings.TrimSpace(rest[:j])
		text = rest[j+len(agentCallClose):]
		var call agentCall
		if err := json.Unmarshal([]byte(block), &call); err == nil && strings.TrimSpace(call.Tool) != "" {
			if call.Arguments == nil {
				call.Arguments = map[string]any{}
			}
			calls = append(calls, call)
		}
	}
	return calls
}

func agentResultSummary(res mcp.CallToolResult) string {
	status := "ok"
	if !res.OK {
		status = "error"
	}
	head := fmt.Sprintf("%s %s — %s (%dms)", agentFeedback, res.Tool, status, res.DurationMs)
	var payload []byte
	if res.Output != nil {
		payload, _ = json.Marshal(res.Output)
		if len(payload) > 6000 {
			payload = payload[:6000]
		}
	} else if res.Error != "" {
		payload = []byte(strings.ReplaceAll(res.Error, "\n", " "))
	}
	if len(payload) == 0 {
		return head
	}
	return head + "\n" + string(payload)
}

// agentLoop executes tool calls found in the streamed reply, then streams
// another round with the tool results appended. Returns the final result.
func (a *App) agentLoop(p config.APIProviderConfig, messages []ChatMessage, systemPrompt, streamID, content, finishReason string, round int) ChatResult {
	if !a.CloudAgentEnabled() || round >= agentMaxRounds {
		return ChatResult{OK: true, Content: content, FinishReason: finishReason}
	}
	calls := extractAgentCalls(content)
	if len(calls) == 0 {
		return ChatResult{OK: true, Content: content, FinishReason: finishReason}
	}

	feedback := make([]string, 0, len(calls))
	for _, call := range calls {
		a.emit(chatEventName, ChatStreamEvent{StreamID: streamID, Type: "agent_tool", Message: call.Tool})
		res := a.CallBuiltinTool(context.Background(), agentServerName, call.Tool, call.Arguments)
		feedback = append(feedback, agentResultSummary(res))
		out := ""
		if res.OK {
			if b, err := json.Marshal(res.Output); err == nil && len(b) <= 400 {
				out = string(b)
			} else if len(out) == 0 {
				out = "done"
			}
		} else {
			out = res.Error
		}
		a.emit(chatEventName, ChatStreamEvent{StreamID: streamID, Type: "agent_result", Message: call.Tool + " — " + out})
	}

	messages = append(messages,
		ChatMessage{Role: "assistant", Content: content},
		ChatMessage{Role: "user", Content: strings.Join(feedback, "\n\n")},
	)

	// stream the next round; ChatWithProvider re-checks the Cloud Agent
	// state (turning it off mid-loop ends the agent after this round).
	next := a.ChatWithProvider(p, messages, systemPrompt, streamID)
	if !next.OK {
		return ChatResult{OK: true, Content: content, FinishReason: finishReason, Message: next.Error}
	}
	return next
}

// pumpChatStream reads the provider's streaming response line by line,
// forwarding text chunks as "ai:chat" events.
func (a *App) pumpChatStream(kind string, body io.Reader, streamID string) (string, string, error) {
	reader := bufio.NewReaderSize(body, 64*1024)
	var content strings.Builder
	finishReason := "stop"

	for {
		line, readErr := reader.ReadString('\n')
		trimmed := strings.TrimSpace(line)
		if trimmed != "" {
			text, finish, err := parseChatStreamLine(kind, trimmed)
			if err != nil {
				return content.String(), finishReason, err
			}
			if text != "" {
				content.WriteString(text)
				a.emit(chatEventName, ChatStreamEvent{StreamID: streamID, Type: "chunk", Text: text})
			}
			if finish != "" {
				finishReason = finish
			}
		}
		if readErr != nil {
			if readErr == io.EOF {
				break
			}
			return content.String(), finishReason, readErr
		}
	}
	return content.String(), finishReason, nil
}

// parseChatStreamLine extracts (text, finishReason, error) from one line of a
// provider stream. SSE lines must start with "data:"; Ollama streams NDJSON.
func parseChatStreamLine(kind, line string) (string, string, error) {
	switch kind {
	case "ollama":
		var evt struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
			Done  bool   `json:"done"`
			Error string `json:"error"`
		}
		if err := json.Unmarshal([]byte(line), &evt); err != nil {
			return "", "", nil // tolerate keep-alive / partial lines
		}
		if evt.Error != "" {
			return "", "", fmt.Errorf("%s", evt.Error)
		}
		finish := ""
		if evt.Done {
			finish = "stop"
		}
		return evt.Message.Content, finish, nil

	case "openai":
		payload, ok := sseDataPayload(line)
		if !ok {
			return "", "", nil
		}
		if payload == "[DONE]" {
			return "", "stop", nil
		}
		var evt struct {
			Choices []struct {
				Delta struct {
					Content string `json:"content"`
				} `json:"delta"`
				FinishReason string `json:"finish_reason"`
			} `json:"choices"`
		}
		if err := json.Unmarshal([]byte(payload), &evt); err != nil {
			return "", "", nil
		}
		text := ""
		finish := ""
		if len(evt.Choices) > 0 {
			text = evt.Choices[0].Delta.Content
			finish = evt.Choices[0].FinishReason
		}
		return text, finish, nil

	case "anthropic":
		payload, ok := sseDataPayload(line)
		if !ok {
			return "", "", nil
		}
		var evt struct {
			Type  string `json:"type"`
			Delta struct {
				Type       string `json:"type"`
				Text       string `json:"text"`
				StopReason string `json:"stop_reason"`
			} `json:"delta"`
			Error struct {
				Message string `json:"message"`
			} `json:"error"`
		}
		if err := json.Unmarshal([]byte(payload), &evt); err != nil {
			return "", "", nil
		}
		switch evt.Type {
		case "content_block_delta":
			return evt.Delta.Text, "", nil
		case "message_delta":
			return "", evt.Delta.StopReason, nil
		case "error":
			if evt.Error.Message != "" {
				return "", "", fmt.Errorf("%s", evt.Error.Message)
			}
			return "", "", fmt.Errorf("anthropic stream error")
		}
		return "", "", nil

	case "gemini":
		payload, ok := sseDataPayload(line)
		if !ok {
			return "", "", nil
		}
		var evt struct {
			Candidates []struct {
				Content struct {
					Parts []struct {
						Text string `json:"text"`
					} `json:"parts"`
				} `json:"content"`
				FinishReason string `json:"finishReason"`
			} `json:"candidates"`
			Error struct {
				Message string `json:"message"`
			} `json:"error"`
		}
		if err := json.Unmarshal([]byte(payload), &evt); err != nil {
			return "", "", nil
		}
		if evt.Error.Message != "" {
			return "", "", fmt.Errorf("%s", evt.Error.Message)
		}
		text := ""
		finish := ""
		if len(evt.Candidates) > 0 {
			for _, part := range evt.Candidates[0].Content.Parts {
				text += part.Text
			}
			finish = evt.Candidates[0].FinishReason
		}
		return text, finish, nil
	}
	return "", "", fmt.Errorf("unsupported provider kind %q", kind)
}

func sseDataPayload(line string) (string, bool) {
	if !strings.HasPrefix(line, "data:") {
		return "", false
	}
	payload := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
	if payload == "" {
		return "", false
	}
	return payload, true
}

func sanitizeChatMessages(messages []ChatMessage) []ChatMessage {
	out := make([]ChatMessage, 0, len(messages))
	total := 0
	for _, m := range messages {
		role := strings.TrimSpace(m.Role)
		if role != "user" && role != "assistant" {
			continue
		}
		content := strings.TrimSpace(m.Content)
		if content == "" {
			continue
		}
		runes := len([]rune(content))
		if runes > chatMaxMessageRune {
			content = string([]rune(content)[:chatMaxMessageRune])
			runes = chatMaxMessageRune
		}
		total += runes
		if total > chatMaxTotalRunes {
			break
		}
		out = append(out, ChatMessage{Role: role, Content: content})
		if len(out) >= chatMaxMessages {
			break
		}
	}
	return out
}

func chatTrimBase(baseURL, kind string) string {
	base := strings.TrimSpace(baseURL)
	if base == "" {
		base = chatDefaultBaseURLs[kind]
	}
	return strings.TrimRight(base, "/")
}

func buildChatRequest(kind string, p config.APIProviderConfig, messages []ChatMessage, systemPrompt string) (*http.Request, error) {
	key := strings.TrimSpace(p.APIKey)
	base := chatTrimBase(p.BaseURL, kind)
	model := strings.TrimSpace(p.Model)
	system := strings.TrimSpace(systemPrompt)

	type wireMessage struct {
		Role    string `json:"role"`
		Content string `json:"content"`
	}

	switch kind {
	case "openai":
		wire := make([]wireMessage, 0, len(messages)+1)
		if system != "" {
			wire = append(wire, wireMessage{Role: "system", Content: system})
		}
		for _, m := range messages {
			wire = append(wire, wireMessage{Role: m.Role, Content: m.Content})
		}
		body, err := json.Marshal(map[string]any{"model": model, "stream": true, "messages": wire})
		if err != nil {
			return nil, err
		}
		req, err := http.NewRequest(http.MethodPost, base+"/chat/completions", bytes.NewReader(body))
		if err != nil {
			return nil, fmt.Errorf("invalid base URL: %w", err)
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept", "application/json")
		if key != "" {
			req.Header.Set("Authorization", "Bearer "+key)
		}
		return req, nil

	case "anthropic":
		path := "/v1/messages"
		if strings.HasSuffix(base, "/v1") {
			path = "/messages"
		}
		wire := make([]wireMessage, 0, len(messages))
		for _, m := range messages {
			wire = append(wire, wireMessage{Role: m.Role, Content: m.Content})
		}
		payload := map[string]any{"model": model, "max_tokens": 4096, "stream": true, "messages": wire}
		if system != "" {
			payload["system"] = system
		}
		body, err := json.Marshal(payload)
		if err != nil {
			return nil, err
		}
		req, err := http.NewRequest(http.MethodPost, base+path, bytes.NewReader(body))
		if err != nil {
			return nil, fmt.Errorf("invalid base URL: %w", err)
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept", "text/event-stream")
		req.Header.Set("x-api-key", key)
		req.Header.Set("anthropic-version", "2023-06-01")
		return req, nil

	case "ollama":
		wire := make([]wireMessage, 0, len(messages)+1)
		if system != "" {
			wire = append(wire, wireMessage{Role: "system", Content: system})
		}
		for _, m := range messages {
			wire = append(wire, wireMessage{Role: m.Role, Content: m.Content})
		}
		body, err := json.Marshal(map[string]any{"model": model, "stream": true, "messages": wire})
		if err != nil {
			return nil, err
		}
		req, err := http.NewRequest(http.MethodPost, base+"/api/chat", bytes.NewReader(body))
		if err != nil {
			return nil, fmt.Errorf("invalid Ollama URL: %w", err)
		}
		req.Header.Set("Content-Type", "application/json")
		return req, nil

	case "gemini":
		type geminiPart struct {
			Text string `json:"text"`
		}
		type geminiContent struct {
			Role  string       `json:"role"`
			Parts []geminiPart `json:"parts"`
		}
		contents := make([]geminiContent, 0, len(messages))
		for _, m := range messages {
			role := "user"
			if m.Role == "assistant" {
				role = "model"
			}
			contents = append(contents, geminiContent{Role: role, Parts: []geminiPart{{Text: m.Content}}})
		}
		payload := map[string]any{"contents": contents}
		if system != "" {
			payload["systemInstruction"] = map[string]any{"parts": []geminiPart{{Text: system}}}
		}
		body, err := json.Marshal(payload)
		if err != nil {
			return nil, err
		}
		endpoint := base + "/models/" + url.PathEscape(model) + ":streamGenerateContent?alt=sse"
		req, err := http.NewRequest(http.MethodPost, endpoint, bytes.NewReader(body))
		if err != nil {
			return nil, fmt.Errorf("invalid base URL: %w", err)
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("x-goog-api-key", key)
		return req, nil
	}
	return nil, fmt.Errorf("unsupported provider kind %q", kind)
}

// ---------------------------------------------------------------------------
// Offline demo assistant (server-side, zero network)
// ---------------------------------------------------------------------------

func (a *App) streamDemoReply(messages []ChatMessage, streamID string) ChatResult {
	reply := demoAssistantReply(messages)

	ctx, cancel := context.WithCancel(context.Background())
	a.setChatCancel(cancel)
	defer func() {
		a.setChatCancel(nil)
		cancel()
	}()

	var content strings.Builder
	stopped := false
	for _, token := range splitStreamingTokens(reply) {
		if ctx.Err() != nil {
			stopped = true
			break
		}
		select {
		case <-ctx.Done():
			stopped = true
		case <-time.After(12 * time.Millisecond):
		}
		if stopped {
			break
		}
		content.WriteString(token)
		a.emit(chatEventName, ChatStreamEvent{StreamID: streamID, Type: "chunk", Text: token})
	}
	a.emit(chatEventName, ChatStreamEvent{StreamID: streamID, Type: "done"})

	finish := "stop"
	if stopped {
		finish = "stopped"
	}
	if a.logger != nil {
		a.logger.Info("api", fmt.Sprintf("demo assistant streamed %d chars (stream=%s)", len([]rune(content.String())), streamID))
	}
	return ChatResult{OK: true, Content: content.String(), FinishReason: finish}
}

// splitStreamingTokens slices text into word-plus-whitespace chunks so the
// demo assistant streams naturally. Byte-wise scanning is safe here because
// the canned replies are pure ASCII.
func splitStreamingTokens(s string) []string {
	var tokens []string
	i := 0
	for i < len(s) {
		j := i
		for j < len(s) && !isASCIISpace(s[j]) {
			j++
		}
		for j < len(s) && isASCIISpace(s[j]) {
			j++
		}
		if j == i {
			j++
		}
		tokens = append(tokens, s[i:j])
		i = j
	}
	return tokens
}

func isASCIISpace(b byte) bool {
	return b == ' ' || b == '\n' || b == '\t' || b == '\r'
}

func demoAssistantReply(messages []ChatMessage) string {
	query := ""
	for i := len(messages) - 1; i >= 0; i-- {
		if messages[i].Role == "user" {
			query = strings.ToLower(messages[i].Content)
			break
		}
	}

	switch {
	case strings.Contains(query, "luau") || strings.Contains(query, "script") ||
		strings.Contains(query, "spin") || strings.Contains(query, "color") ||
		strings.Contains(query, "part"):
		return `Here's a clean Luau pattern for a part that cycles color and spins — drop it into a ` + "`Script`" + ` inside the part:

` + "```lua" + `
local RunService = game:GetService("RunService")
local part = script.Parent

local HUE_SPEED = 0.15   -- full rainbow cycle every ~6.6s
local SPIN_SPEED = 90    -- degrees per second

part.Anchored = true

RunService.Heartbeat:Connect(function(dt)
    part.Color = Color3.fromHSV((os.clock() * HUE_SPEED) % 1, 0.85, 1)
    part.CFrame = part.CFrame * CFrame.Angles(0, math.rad(SPIN_SPEED * dt), 0)
end)
` + "```" + `

- ` + "`Anchored = true`" + ` keeps physics from fighting the CFrame updates
- Reuse a single ` + "`Heartbeat`" + ` connection — never one per part
- Tune ` + "`HUE_SPEED`" + ` and ` + "`SPIN_SPEED`" + ` to taste`

	case strings.Contains(query, "bridge") || strings.Contains(query, "studio") ||
		strings.Contains(query, "mcp") || strings.Contains(query, "cloudcode") ||
		strings.Contains(query, "connect") || strings.Contains(query, "how"):
		return `CloudCode connects your AI chat to Roblox Studio through a local bridge:

1. **Bridge server** — a WebSocket + HTTP server (default ` + "`127.0.0.1:17615`" + `) runs inside the desktop app
2. **MCP servers** — Roblox Studio's official MCP server (` + "`RobloxStudioBeta.exe --mcp`" + `) exposes real Studio tools
3. **Extension HUD** — the browser extension steers prompts into AI platforms with confirmed sends
4. **CloudConnect** — QR pairing lets your phone remote-control sessions over LAN or the ADB USB tunnel

The AI never fakes it by clicking the Studio UI — it calls real tools like ` + "`execute_luau`" + `, ` + "`insert_asset`" + ` and studio3d ops through MCP and gets structured results back. That's what makes it deterministic and scriptable.

Want to see the live bridge status? Check the Overview view.`

	case strings.Contains(query, "optimi") || strings.Contains(query, "performance") ||
		strings.Contains(query, "fps") || strings.Contains(query, "lag") ||
		strings.Contains(query, "map"):
		return `# Roblox map performance checklist

- **Batch geometry** — union static parts, keep ` + "`Part`" + ` count under ~15k per region
- **Anchor everything static** — unanchored parts cost physics even if they never move
- **Streaming enabled** — set ` + "`Workspace.StreamingEnabled = true`" + ` and tune ` + "`StreamingTargetRadius`" + `
- **Texture budget** — one 1024 atlas beats eight 256 textures
- **Disable shadows** on decorative lights; keep them only where gameplay needs them
- **Lua side** — cache service refs, avoid per-frame ` + "`Instance.new`" + `, drive updates from one Heartbeat loop

If FPS drops in only one area, the culprit is almost always density: parts + lights + decals in that region. Profile it with the MicroProfiler (Ctrl+F6).`

	case strings.HasPrefix(query, "hi") || strings.HasPrefix(query, "hello") ||
		strings.HasPrefix(query, "hey") || strings.HasPrefix(query, "yo"):
		return `Hey! I'm the **Demo Assistant** — a fully offline stand-in so you can try the CloudCode chat UI without any API key.

A few things I can pretend to be good at:

- Luau script sketches
- Roblox map checklists
- Explaining the CloudCode bridge

To talk to a *real* model, open the **Provider** panel in the sidebar, pick Ollama, NVIDIA NIM, Anthropic, OpenAI and friends, paste your key, and hit **Test Connection**. Your keys stay on this machine.`
	}

	return `This is the offline **Demo Assistant** — I stream markdown, lists and code blocks exactly like a real provider would, so you can feel out the UI.

` + "```lua" + `
-- every reply renders fenced code with 1-click Copy
print("CloudCode demo chat online")
` + "```" + `

For real answers, pick a provider in the sidebar (Ollama, NVIDIA NIM, Anthropic, OpenAI, Gemini, Groq, DeepSeek, OpenRouter, or a custom OpenAI-compatible endpoint), paste your key, and send this again.

- Streaming works the same with every provider
- Stop mid-generation with the Stop button
- Retry any failed message with one click`
}

// ---------------------------------------------------------------------------
// Chat store persistence (data/chat-store.json)
// ---------------------------------------------------------------------------

func (a *App) chatStorePath() string {
	return filepath.Join(a.appDataDir(), "chat-store.json")
}

// LoadAPIChatStore returns the persisted chat store JSON blob.
func (a *App) LoadAPIChatStore() ChatStoreResult {
	path := a.chatStorePath()
	data, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return ChatStoreResult{OK: true, JSON: ""}
		}
		return ChatStoreResult{OK: false, Error: err.Error()}
	}
	if len(data) > chatMaxStoreBytes {
		return ChatStoreResult{OK: false, Error: "chat store exceeds 8 MB limit"}
	}
	return ChatStoreResult{OK: true, JSON: string(data)}
}

// SaveAPIChatStore persists the chat store JSON blob atomically.
func (a *App) SaveAPIChatStore(payload string) ActionResult {
	trimmed := strings.TrimSpace(payload)
	if len(trimmed) > chatMaxStoreBytes {
		return ActionResult{OK: false, Error: "chat store exceeds 8 MB limit"}
	}
	if trimmed != "" && !json.Valid([]byte(trimmed)) {
		return ActionResult{OK: false, Error: "chat store payload is not valid JSON"}
	}

	path := a.chatStorePath()
	if dir := filepath.Dir(path); dir != "" && dir != "." {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return ActionResult{OK: false, Error: err.Error()}
		}
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, []byte(trimmed), 0o644); err != nil {
		return ActionResult{OK: false, Error: err.Error()}
	}
	if err := os.Rename(tmp, path); err != nil {
		_ = os.Remove(tmp)
		return ActionResult{OK: false, Error: err.Error()}
	}
	if a.logger != nil {
		a.logger.Info("api", fmt.Sprintf("chat store saved (%d bytes)", len(trimmed)))
	}
	return ActionResult{OK: true, Message: "Chat store saved", Error: ""}
}
