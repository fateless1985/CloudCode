package main

import (
	"context"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/cloudcode-oss/cloudcode-desktop/internal/mcp"
)

// ---------------------------------------------------------------------------
// Cloud Agent — full-computer tools for the AI.
//
// Cloud Agent is the mode where the AI stops being Roblox-Studio-only and
// gets real access to the machine: run commands, capture the screen, record
// it, read and write files. It is OFF by default and only exposed while the
// Cloud Agent pill is enabled in the app (or toggled from a browser chat).
// ---------------------------------------------------------------------------

const (
	agentServerName     = "cloudcode-agent"
	agentCommandTimeout = 120 * time.Second
	agentMaxFileRead    = 256 * 1024
	agentMaxFileWrite   = 2 * 1024 * 1024
	agentMaxRounds      = 8
)

func builtinAgentTools() []mcp.ToolInfo {
	argStr := func(desc string) map[string]any {
		return map[string]any{"type": "string", "description": desc}
	}
	return []mcp.ToolInfo{
		{
			Server: agentServerName,
			Name:   "agent_run_command",
			Description: "Run a shell command on the user's computer (Cloud Agent mode — full access). " +
				"Windows runs it via cmd /c, macOS/Linux via sh -c. Returns stdout, stderr and the exit code. " +
				"Use it for anything: check installed software, run scripts, install tools, control apps, ffmpeg, git, etc.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"command":         argStr("The shell command to execute"),
					"cwd":             argStr("Optional working directory"),
					"timeout_seconds": map[string]any{"type": "number", "description": "Optional timeout in seconds (default 120, max 600)"},
				},
				"required": []string{"command"},
			},
		},
		{
			Server: agentServerName,
			Name:   "agent_screenshot",
			Description: "Capture a full screenshot of the user's primary screen and save it as a PNG. " +
				"Returns the absolute file path — read it back with agent_read_file or tell the user where it is.",
			InputSchema: map[string]any{
				"type":       "object",
				"properties": map[string]any{},
			},
		},
		{
			Server: agentServerName,
			Name:   "agent_screen_record_start",
			Description: "Start recording the user's primary screen to an .mp4 file (uses ffmpeg when installed). " +
				"Returns the recording path. Stop with agent_screen_record_stop.",
			InputSchema: map[string]any{
				"type":       "object",
				"properties": map[string]any{},
			},
		},
		{
			Server:      agentServerName,
			Name:        "agent_screen_record_stop",
			Description: "Stop the running screen recording and finalize the .mp4 file. Returns the saved path.",
			InputSchema: map[string]any{
				"type":       "object",
				"properties": map[string]any{},
			},
		},
		{
			Server:      agentServerName,
			Name:        "agent_list_dir",
			Description: "List a directory on the user's computer: names, sizes, types and modification times.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"path": argStr("Absolute directory path"),
				},
				"required": []string{"path"},
			},
		},
		{
			Server:      agentServerName,
			Name:        "agent_read_file",
			Description: "Read a text file from the user's computer (up to 256 KB per call).",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"path": argStr("Absolute file path"),
				},
				"required": []string{"path"},
			},
		},
		{
			Server:      agentServerName,
			Name:        "agent_write_file",
			Description: "Write a text file on the user's computer (creates parent folders automatically).",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"path":    argStr("Absolute file path"),
					"content": argStr("Text content to write"),
				},
				"required": []string{"path", "content"},
			},
		},
	}
}

func isAgentTool(toolName string) bool {
	for _, t := range builtinAgentTools() {
		if t.Name == toolName {
			return true
		}
	}
	return false
}

// agentDir is the working directory for screenshots and recordings.
func agentDir() string {
	return filepath.Join(os.TempDir(), "cloudcode-agent")
}

// ---------------------------------------------------------------------------
// Agent state (enable flag + running recorder), guarded by App.mu
// ---------------------------------------------------------------------------

// SetCloudAgentEnabled turns Cloud Agent mode on or off. While enabled, the
// cloudcode-agent builtin server is listed and its tools callable, and the
// app's AI Chat runs the agentic tool loop.
func (a *App) SetCloudAgentEnabled(enabled bool) ActionResult {
	a.mu.Lock()
	changed := a.agentEnabled != enabled
	a.agentEnabled = enabled
	rec := a.agentRecorder
	a.mu.Unlock()

	if changed {
		if !enabled && rec != nil {
			_ = rec.stop()
		}
		if a.logger != nil {
			if enabled {
				a.logger.Info("agent", "Cloud Agent ENABLED — full computer access granted to the AI")
			} else {
				a.logger.Info("agent", "Cloud Agent disabled")
			}
		}
		a.emit("agent:state", map[string]any{"enabled": enabled})
	}
	return ActionResult{OK: true, Message: fmt.Sprintf("Cloud Agent %s", map[bool]string{true: "enabled", false: "disabled"}[enabled])}
}

// CloudAgentEnabled reports the current Cloud Agent state to the frontend.
func (a *App) CloudAgentEnabled() bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.agentEnabled
}

type agentRecorder struct {
	cmd    *exec.Cmd
	stdin  io.WriteCloser
	outDir string
}

func (r *agentRecorder) stop() error {
	if r == nil || r.cmd == nil || r.cmd.Process == nil {
		return fmt.Errorf("no recording is running")
	}
	if r.stdin != nil {
		// graceful stop: ffmpeg finalizes the mp4 index on 'q'
		_, _ = r.stdin.Write([]byte("q\n"))
		done := make(chan error, 1)
		go func() { done <- r.cmd.Wait() }()
		select {
		case <-done:
			return nil
		case <-time.After(5 * time.Second):
			_ = r.cmd.Process.Kill()
			return r.cmd.Wait()
		}
	}
	_ = r.cmd.Process.Kill()
	return r.cmd.Wait()
}

// ---------------------------------------------------------------------------
// Tool dispatch
// ---------------------------------------------------------------------------

func (a *App) callAgentTool(ctx context.Context, tool string, args map[string]any, started time.Time) mcp.CallToolResult {
	fail := func(msg string) mcp.CallToolResult {
		return mcp.CallToolResult{OK: false, Server: agentServerName, Tool: tool, DurationMs: time.Since(started).Milliseconds(), Error: msg}
	}
	done := func(out any) mcp.CallToolResult {
		return mcp.CallToolResult{OK: true, Server: agentServerName, Tool: tool, DurationMs: time.Since(started).Milliseconds(), Output: out}
	}

	if !a.CloudAgentEnabled() {
		return fail("Cloud Agent is off — enable the Cloud Agent pill first")
	}
	if args == nil {
		args = map[string]any{}
	}
	if a.logger != nil {
		a.logger.Info("agent", fmt.Sprintf("Cloud Agent executing %s", tool))
	}

	switch tool {
	case "agent_run_command":
		command := strings.TrimSpace(str(args["command"]))
		if command == "" {
			return fail("command is required")
		}
		cwd := strings.TrimSpace(str(args["cwd"]))
		timeout := agentCommandTimeout
		if v := toFloat(args["timeout_seconds"]); v > 0 {
			timeout = time.Duration(v * float64(time.Second))
		}
		if timeout > 600*time.Second {
			timeout = 600 * time.Second
		}
		out, err := agentRunCommand(ctx, command, cwd, timeout)
		if err != nil {
			return fail(err.Error())
		}
		return done(out)

	case "agent_screenshot":
		path, err := agentScreenshot()
		if err != nil {
			return fail(err.Error())
		}
		return done(map[string]any{"path": path, "note": "PNG screenshot saved — open it with agent_read_file if you need its bytes"})

	case "agent_screen_record_start":
		a.mu.Lock()
		rec := a.agentRecorder
		a.mu.Unlock()
		if rec != nil {
			return fail("a recording is already running — stop it with agent_screen_record_stop first")
		}
		newRec, err := agentRecordStart()
		if err != nil {
			return fail(err.Error())
		}
		a.mu.Lock()
		a.agentRecorder = newRec
		a.mu.Unlock()
		return done(map[string]any{"path": newRec.outDir, "note": "recording started — stop with agent_screen_record_stop"})

	case "agent_screen_record_stop":
		a.mu.Lock()
		rec := a.agentRecorder
		a.agentRecorder = nil
		a.mu.Unlock()
		if rec == nil {
			return fail("no recording is running")
		}
		if err := rec.stop(); err != nil {
			return fail(fmt.Sprintf("recorder stop failed: %v", err))
		}
		return done(map[string]any{"path": rec.outDir, "note": "recording saved"})

	case "agent_list_dir":
		dir := strings.TrimSpace(str(args["path"]))
		if dir == "" {
			return fail("path is required")
		}
		entries, err := os.ReadDir(dir)
		if err != nil {
			return fail(fmt.Sprintf("could not read %s: %v", dir, err))
		}
		list := make([]map[string]any, 0, len(entries))
		for i, e := range entries {
			if i >= 500 {
				list = append(list, map[string]any{"name": fmt.Sprintf("… and %d more", len(entries)-i), "type": "info"})
				break
			}
			info := map[string]any{"name": e.Name(), "dir": e.IsDir()}
			if st, err := e.Info(); err == nil {
				info["size"] = st.Size()
				info["modified"] = st.ModTime().Format(time.RFC3339)
			}
			list = append(list, info)
		}
		return done(map[string]any{"path": dir, "entries": list})

	case "agent_read_file":
		path := strings.TrimSpace(str(args["path"]))
		if path == "" {
			return fail("path is required")
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return fail(fmt.Sprintf("could not read %s: %v", path, err))
		}
		content := string(data)
		truncated := false
		if len(data) > agentMaxFileRead {
			content = string(data[:agentMaxFileRead])
			truncated = true
		}
		return done(map[string]any{"path": path, "content": content, "bytes": len(data), "truncated": truncated})

	case "agent_write_file":
		path := strings.TrimSpace(str(args["path"]))
		content := str(args["content"])
		if path == "" {
			return fail("path is required")
		}
		if len(content) > agentMaxFileWrite {
			return fail("content too large (max 2 MB per call)")
		}
		if dir := filepath.Dir(path); dir != "" {
			if err := os.MkdirAll(dir, 0o755); err != nil {
				return fail(fmt.Sprintf("could not create folders for %s: %v", path, err))
			}
		}
		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
			return fail(fmt.Sprintf("could not write %s: %v", path, err))
		}
		return done(map[string]any{"path": path, "bytes": len(content)})
	}
	return fail(fmt.Sprintf("unknown Cloud Agent tool %q", tool))
}

func str(v any) string {
	if s, ok := v.(string); ok {
		return s
	}
	return ""
}

func toFloat(v any) float64 {
	switch t := v.(type) {
	case float64:
		return t
	case int:
		return float64(t)
	case int64:
		return float64(t)
	case string:
		f, _ := strconv.ParseFloat(t, 64)
		return f
	}
	return 0
}

// ---------------------------------------------------------------------------
// Command execution
// ---------------------------------------------------------------------------

func agentRunCommand(ctx context.Context, command, cwd string, timeout time.Duration) (map[string]any, error) {
	shell := "sh"
	flag := "-c"
	if runtime.GOOS == "windows" {
		shell = "cmd"
		flag = "/C"
	}
	cmdCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	cmd := exec.CommandContext(cmdCtx, shell, flag, command)
	if cwd != "" {
		if abs, err := filepath.Abs(cwd); err == nil {
			cmd.Dir = abs
		}
	}
	var stdout, stderr strings.Builder
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	err := cmd.Run()
	exitCode := 0
	if err != nil {
		if ee, ok := err.(*exec.ExitError); ok {
			exitCode = ee.ExitCode()
		} else {
			return nil, fmt.Errorf("failed to start: %v", err)
		}
	}
	return map[string]any{
		"command":   command,
		"stdout":    truncateAgentText(stdout.String(), 20_000),
		"stderr":    truncateAgentText(stderr.String(), 8_000),
		"exit_code": exitCode,
	}, nil
}

func truncateAgentText(s string, max int) string {
	if len(s) <= max {
		return s
	}
	return s[:max] + fmt.Sprintf("\n… truncated (%d bytes total)", len(s))
}

// ---------------------------------------------------------------------------
// Screen capture / recording
// ---------------------------------------------------------------------------

func agentScreenshot() (string, error) {
	if err := os.MkdirAll(agentDir(), 0o755); err != nil {
		return "", err
	}
	path := filepath.Join(agentDir(), fmt.Sprintf("screenshot-%d.png", time.Now().UnixMilli()))
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		script := fmt.Sprintf(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing; `+
			`$b=[System.Windows.Forms.SystemInformation]::VirtualScreen; `+
			`$bmp=New-Object System.Drawing.Bitmap $b.Width,$b.Height; `+
			`$g=[System.Drawing.Graphics]::FromImage($bmp); `+
			`$g.CopyFromScreen($b.X,$b.Y,0,0,$bmp.Size); `+
			`$bmp.Save('%s',[System.Drawing.Imaging.ImageFormat]::Png)`, filepath.ToSlash(path))
		cmd = exec.Command("powershell", "-NoProfile", "-NonInteractive", "-Command", script)
	case "darwin":
		cmd = exec.Command("screencapture", "-x", path)
	default:
		cmd = exec.Command("import", "-window", "root", path) // ImageMagick
	}
	out, err := cmd.CombinedOutput()
	if err != nil {
		// fallback for Linux without ImageMagick
		if runtime.GOOS == "linux" {
			if err2 := exec.Command("gnome-screenshot", "-f", path).Run(); err2 == nil {
				return path, nil
			}
		}
		return "", fmt.Errorf("screenshot failed: %v (%s)", err, truncateAgentText(string(out), 300))
	}
	if st, statErr := os.Stat(path); statErr != nil || st.Size() == 0 {
		return "", fmt.Errorf("screenshot produced no file")
	}
	return path, nil
}

func agentRecordStart() (*agentRecorder, error) {
	ffmpeg, err := exec.LookPath("ffmpeg")
	if err != nil {
		return nil, fmt.Errorf("ffmpeg is not installed — screen recording needs it (screenshot via agent_screenshot still works; or install ffmpeg and retry)")
	}
	if err := os.MkdirAll(agentDir(), 0o755); err != nil {
		return nil, err
	}
	path := filepath.Join(agentDir(), fmt.Sprintf("recording-%d.mp4", time.Now().UnixMilli()))

	var args []string
	switch runtime.GOOS {
	case "windows":
		args = []string{"-f", "gdigrab", "-framerate", "30", "-i", "desktop", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-y", path}
	case "darwin":
		args = []string{"-f", "avfoundation", "-framerate", "30", "-i", "1", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-y", path}
	default:
		args = []string{"-f", "x11grab", "-framerate", "30", "-i", ":0.0", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-y", path}
	}

	cmd := exec.Command(ffmpeg, args...)
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		return nil, fmt.Errorf("ffmpeg failed to start: %v", err)
	}
	return &agentRecorder{cmd: cmd, stdin: stdin, outDir: path}, nil
}
