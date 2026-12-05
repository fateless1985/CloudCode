package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"

	wailsruntime "github.com/wailsapp/wails/v2/pkg/runtime"

	"github.com/cloudcode-oss/cloudcode-desktop/internal/bridge"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/cloudconnect"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/cloudvault"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/config"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/localvault"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/logs"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/mcp"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/skills"
)

const (
	bridgeShutdownTimeout = 3 * time.Second
	toolCallTimeout       = 30 * time.Second
	maxExportBytes        = 64 << 20
)

// App exposes the Wails v2 backend API for CloudCode Desktop OSS.
type App struct {
	// opMu serializes lifecycle and configuration mutations.
	opMu       sync.Mutex
	vaultCfgMu sync.Mutex

	// chatMu guards the in-flight AI chat stream cancel func.
	chatMu     sync.Mutex
	chatCancel context.CancelFunc

	// mu is a leaf lock protecting fields below; never hold mu across external calls.
	mu              sync.RWMutex
	ctx             context.Context
	cfgPath         string
	cfg             config.AppConfig
	studioDet       config.RobloxDetection
	logger          *logs.Logger
	mcpMgr          *mcp.Manager
	bridgeSrv       *bridge.Server
	ccSrv           *cloudconnect.Server
	unsubLog        func()
	shuttingDown    bool
	version         string
	emitFn          func(ctx context.Context, eventName string, data ...any)
	openURLFn       func(ctx context.Context, rawURL string) error
	openPathFn      func(ctx context.Context, path string) error
	saveDialogFn    func(ctx context.Context, suggestedName string) (string, error)
	studio3dPending map[string]chan string
	studio3dSeq     uint64
	agentEnabled    bool
	agentRecorder   *agentRecorder
	cloudVault      *cloudvault.Manager
	localVault      *localvault.Store

	startWG sync.WaitGroup
}

// NewApp constructs an App backed by the default OS configuration path.
func NewApp() *App {
	return newAppWithConfigPath(config.DefaultConfigPath())
}

func newAppWithConfigPath(cfgPath string) *App {
	logger := logs.New(logs.DefaultCapacity)
	cfg := config.DefaultConfig()
	cfg.Normalize()
	mcpMgr := mcp.NewManager(logger)

	a := &App{
		cfgPath:         cfgPath,
		cfg:             cfg,
		logger:          logger,
		mcpMgr:          mcpMgr,
		version:         appVersion,
		emitFn:          defaultEmitEvent,
		openURLFn:       defaultOpenExternalURL,
		openPathFn:      defaultOpenPath,
		saveDialogFn:    defaultSaveFileDialog,
		studio3dPending: make(map[string]chan string),
	}

	bridgeSrv := bridge.NewServer(bridge.Options{
		Host:            cfg.Host,
		Port:            cfg.Port,
		Version:         appVersion,
		MCP:             mcpMgr,
		Builtins:        a,
		Logger:          logger,
		SkillsDir:       a.skillsDir,
		Appearance:      a.currentAppearance,
		AgentEnabled:    a.CloudAgentEnabled,
		SetAgentEnabled: func(enabled bool) { _ = a.SetCloudAgentEnabled(enabled) },
	})
	a.bridgeSrv = bridgeSrv

	ccSrv := a.newCloudConnectServer()
	a.ccSrv = ccSrv
	bridgeSrv.SetCloudConnectHook(a.handleCloudConnectBridgeOp)

	bridgeSrv.SetOnStatus(func(bridge.BridgeStatus) {
		a.emitStatus()
	})
	mcpMgr.SetOnChange(func() {
		a.emitStatus()
	})

	return a
}

func defaultEmitEvent(ctx context.Context, eventName string, data ...any) {
	// Wails v2 runtime panics/fatals if ctx lacks the internal "events" frontend service.
	if ctx == nil || ctx.Value("events") == nil {
		return
	}
	wailsruntime.EventsEmit(ctx, eventName, data...)
}

func defaultOpenExternalURL(ctx context.Context, rawURL string) error {
	// Wails BrowserOpenURL fatals unless both Wails runtime frontend and events keys exist on ctx.
	if ctx != nil && ctx.Value("events") != nil && ctx.Value("frontend") != nil {
		wailsruntime.BrowserOpenURL(ctx, rawURL)
		return nil
	}
	switch runtime.GOOS {
	case "windows":
		return exec.Command("rundll32", "url.dll,FileProtocolHandler", rawURL).Start()
	case "darwin":
		return exec.Command("open", rawURL).Start()
	default:
		return exec.Command("xdg-open", rawURL).Start()
	}
}

func defaultOpenPath(_ context.Context, path string) error {
	switch runtime.GOOS {
	case "windows":
		return exec.Command("explorer.exe", path).Start()
	case "darwin":
		return exec.Command("open", path).Start()
	default:
		return exec.Command("xdg-open", path).Start()
	}
}

func defaultSaveFileDialog(ctx context.Context, suggestedName string) (string, error) {
	cleanName := sanitizeExportFilename(suggestedName)
	// Wails SaveFileDialog fatals unless both Wails runtime frontend and events keys exist on ctx.
	if ctx != nil && ctx.Value("events") != nil && ctx.Value("frontend") != nil {
		return wailsruntime.SaveFileDialog(ctx, wailsruntime.SaveDialogOptions{
			Title:           "Export from CloudCode 3D Studio",
			DefaultFilename: cleanName,
			Filters:         exportFileFilters(cleanName),
		})
	}
	return filepath.Join("exports", cleanName), nil
}

func exportFileFilters(suggestedName string) []wailsruntime.FileFilter {
	type extFilter struct {
		ext    string
		filter wailsruntime.FileFilter
	}
	specific := []extFilter{
		{ext: ".glb", filter: wailsruntime.FileFilter{DisplayName: "GLB Binary (*.glb)", Pattern: "*.glb"}},
		{ext: ".gltf", filter: wailsruntime.FileFilter{DisplayName: "glTF JSON (*.gltf)", Pattern: "*.gltf"}},
		{ext: ".obj", filter: wailsruntime.FileFilter{DisplayName: "Wavefront OBJ (*.obj)", Pattern: "*.obj"}},
		{ext: ".mtl", filter: wailsruntime.FileFilter{DisplayName: "Wavefront MTL (*.mtl)", Pattern: "*.mtl"}},
		{ext: ".stl", filter: wailsruntime.FileFilter{DisplayName: "STL Mesh (*.stl)", Pattern: "*.stl"}},
		{ext: ".py", filter: wailsruntime.FileFilter{DisplayName: "Blender Python (*.py)", Pattern: "*.py"}},
		{ext: ".rbxmx", filter: wailsruntime.FileFilter{DisplayName: "Roblox XML Model (*.rbxmx)", Pattern: "*.rbxmx"}},
		{ext: ".lua", filter: wailsruntime.FileFilter{DisplayName: "Roblox Luau Script (*.lua)", Pattern: "*.lua"}},
		{ext: ".luau", filter: wailsruntime.FileFilter{DisplayName: "Roblox Luau Script (*.luau)", Pattern: "*.luau"}},
		{ext: ".json", filter: wailsruntime.FileFilter{DisplayName: "Animation Project JSON (*.json)", Pattern: "*.json"}},
		{ext: ".png", filter: wailsruntime.FileFilter{DisplayName: "PNG Image (*.png)", Pattern: "*.png"}},
	}

	// Put the matching extension first so Windows SaveFileDialog uses its extension by default.
	targetExt := strings.ToLower(filepath.Ext(suggestedName))
	filters := make([]wailsruntime.FileFilter, 0, len(specific)+1)
	for _, item := range specific {
		if item.ext == targetExt {
			filters = append(filters, item.filter)
			break
		}
	}
	for _, item := range specific {
		if item.ext != targetExt {
			filters = append(filters, item.filter)
		}
	}
	filters = append(filters, wailsruntime.FileFilter{
		DisplayName: "All Files (*.*)",
		Pattern:     "*.*",
	})
	return filters
}

// OnStartup initializes runtime logging, config, Roblox Studio detection, MCP manager,
// and starts the localhost WebSocket bridge without blocking UI launch on MCP handshakes.
func (a *App) OnStartup(ctx context.Context) {
	a.opMu.Lock()
	defer a.opMu.Unlock()

	a.mu.RLock()
	prevUnsub := a.unsubLog
	cfgPath := a.cfgPath
	logger := a.logger
	mcpMgr := a.mcpMgr
	bridgeSrv := a.bridgeSrv
	version := a.version
	a.mu.RUnlock()

	if prevUnsub != nil {
		prevUnsub()
	}

	unsub := logger.Subscribe(func(entry logs.LogEntry) {
		a.emit("bridge:log", entry)
	})

	a.mu.Lock()
	a.ctx = ctx
	a.shuttingDown = false
	a.unsubLog = unsub
	a.mu.Unlock()

	cfg, err := config.Load(cfgPath)
	if err != nil {
		logger.Warn("config", fmt.Sprintf("failed to load %s, using defaults: %v", cfgPath, err))
	}

	det := config.DetectRobloxStudio(cfg.RobloxStudioPath)
	config.EnsureDefaultRobloxServer(&cfg, det)

	a.mu.Lock()
	a.cfg = cloneConfig(cfg)
	a.studioDet = det
	a.mu.Unlock()
	applyPotatoModeGC(cfg.PotatoMode)
	// Lazy-load Cloud Vault (41k+ entries) on first Vault view/search/MCP call
	// instead of eagerly unpacking it into Go RAM at startup.
	_ = a.ensureLocalVault()

	bridgeSrv.UpdateConfig(cfg.Host, cfg.Port, a.skillsDir)
	mcpMgr.SyncServers(cfg.MCPServers)

	if a.ccSrv != nil {
		a.ccSrv.UpdatePort(cfg.CloudConnectPort)
	}

	logger.Info("app", fmt.Sprintf("CloudCode Desktop OSS v%s initialized", version))
	if det.Found {
		logger.Info("studio", det.Message)
	} else {
		logger.Warn("studio", det.Message)
	}

	if cfg.AutoStartBridge {
		if startErr := bridgeSrv.Start(ctx); startErr != nil {
			logger.Error("bridge", fmt.Sprintf("auto-start failed: %v", startErr))
		}
	}

	if cfg.CloudConnectEnabled && a.ccSrv != nil && !a.ccSrv.Status().Running {
		if ccErr := a.ccSrv.Start(ctx); ccErr != nil {
			logger.Error("cloudconnect", fmt.Sprintf("auto-start failed: %v", ccErr))
		} else {
			logger.Info("cloudconnect", fmt.Sprintf("CloudConnect companion server ready on port %d", a.ccSrv.Status().Port))
		}
	}

	a.startEnabledMCPAsync()
	a.emitStatus()
}

// OnShutdown stops the WebSocket bridge and terminates all managed MCP child processes.
func (a *App) OnShutdown(ctx context.Context) {
	a.opMu.Lock()
	defer a.opMu.Unlock()

	a.mu.Lock()
	a.shuttingDown = true
	a.ctx = nil
	unsub := a.unsubLog
	a.unsubLog = nil
	bridgeSrv := a.bridgeSrv
	mcpMgr := a.mcpMgr
	logger := a.logger
	a.mu.Unlock()

	if unsub != nil {
		unsub()
	}

	if logger != nil {
		logger.Info("app", "shutting down CloudCode Desktop OSS")
	}

	if bridgeSrv != nil {
		stopCtx, cancel := context.WithTimeout(context.Background(), bridgeShutdownTimeout)
		_ = bridgeSrv.Stop(stopCtx)
		cancel()
	}

	a.mu.RLock()
	ccSrv := a.ccSrv
	a.mu.RUnlock()
	if ccSrv != nil {
		ccStopCtx, ccCancel := context.WithTimeout(context.Background(), cloudConnectShutdownTimeout)
		_ = ccSrv.Stop(ccStopCtx)
		ccCancel()
	}

	if mcpMgr != nil {
		mcpMgr.StopAll()
		a.startWG.Wait()
		mcpMgr.StopAll()
	} else {
		a.startWG.Wait()
	}
}

// GetStatus returns the unified runtime status of the bridge, Studio detection, and MCP servers.
func (a *App) GetStatus() BridgeStatusPayload {
	a.mu.RLock()
	bridgeSrv := a.bridgeSrv
	mcpMgr := a.mcpMgr
	det := a.studioDet
	cfg := cloneConfig(a.cfg)
	version := a.version
	a.mu.RUnlock()

	var st bridge.BridgeStatus
	if bridgeSrv != nil {
		st = bridgeSrv.Status()
	} else {
		st = bridge.BridgeStatus{
			Host:    cfg.Host,
			Port:    cfg.Port,
			WSURL:   fmt.Sprintf("ws://%s:%d", cfg.Host, cfg.Port),
			Version: version,
		}
	}

	mcpCount := len(cfg.MCPServers)
	toolCount := 0
	if mcpMgr != nil {
		mcpCount = len(mcpMgr.ListServers())
		toolCount = len(mcpMgr.ListTools())
	}
	mcpCount += len(a.ListBuiltinServers())
	toolCount += len(a.ListBuiltinTools())

	studioPath := det.ExePath
	if studioPath == "" {
		studioPath = cfg.RobloxStudioPath
	}

	return BridgeStatusPayload{
		Running:     st.Running,
		Host:        st.Host,
		Port:        st.Port,
		WSURL:       st.WSURL,
		Clients:     st.Clients,
		StudioFound: det.Found,
		StudioPath:  studioPath,
		MCPCount:    mcpCount,
		ToolCount:   toolCount,
		Version:     st.Version,
		UptimeSec:   st.UptimeSec,
	}
}

// StartBridge starts the localhost HTTP/WebSocket bridge using the configured host and port.
func (a *App) StartBridge() ActionResult {
	a.opMu.Lock()
	defer a.opMu.Unlock()

	a.mu.RLock()
	bridgeSrv := a.bridgeSrv
	cfg := cloneConfig(a.cfg)
	ctx := a.ctx
	logger := a.logger
	a.mu.RUnlock()

	if bridgeSrv == nil {
		return ActionResult{OK: false, Error: "bridge server is not initialized"}
	}
	if bridgeSrv.Status().Running {
		return ActionResult{OK: true, Message: "Bridge is already running"}
	}

	bridgeSrv.UpdateConfig(cfg.Host, cfg.Port, a.skillsDir)
	if err := bridgeSrv.Start(ctx); err != nil {
		if logger != nil {
			logger.Error("bridge", fmt.Sprintf("start failed: %v", err))
		}
		return ActionResult{OK: false, Error: err.Error()}
	}

	return ActionResult{
		OK:      true,
		Message: fmt.Sprintf("Bridge listening on %s", bridgeSrv.Status().WSURL),
	}
}

// StopBridge stops the localhost HTTP/WebSocket bridge if running.
func (a *App) StopBridge() ActionResult {
	a.opMu.Lock()
	defer a.opMu.Unlock()

	a.mu.RLock()
	bridgeSrv := a.bridgeSrv
	a.mu.RUnlock()

	if bridgeSrv == nil {
		return ActionResult{OK: false, Error: "bridge server is not initialized"}
	}
	if !bridgeSrv.Status().Running {
		return ActionResult{OK: true, Message: "Bridge is already stopped"}
	}

	stopCtx, cancel := context.WithTimeout(context.Background(), bridgeShutdownTimeout)
	defer cancel()
	if err := bridgeSrv.Stop(stopCtx); err != nil {
		return ActionResult{OK: false, Error: err.Error()}
	}

	return ActionResult{OK: true, Message: "Bridge stopped"}
}

// GetConfig returns a copy of the current persistent application configuration.
func (a *App) GetConfig() config.AppConfig {
	a.mu.RLock()
	defer a.mu.RUnlock()
	return cloneConfig(a.cfg)
}

// SaveConfig normalizes, validates, persists, and applies updated configuration.
func (a *App) SaveConfig(cfg config.AppConfig) ActionResult {
	a.opMu.Lock()
	defer a.opMu.Unlock()

	cfg.Normalize()
	if canonicalLoopbackHost(cfg.Host) == "" {
		return ActionResult{
			OK:    false,
			Error: fmt.Sprintf("bridge host %q rejected: must be 127.0.0.1 or localhost", cfg.Host),
		}
	}

	a.mu.RLock()
	prevCfg := cloneConfig(a.cfg)
	det := a.studioDet
	cfgPath := a.cfgPath
	bridgeSrv := a.bridgeSrv
	mcpMgr := a.mcpMgr
	logger := a.logger
	ctx := a.ctx
	a.mu.RUnlock()

	if cfg.RobloxStudioPath != prevCfg.RobloxStudioPath {
		det = config.DetectRobloxStudio(cfg.RobloxStudioPath)
	}

	if err := config.Save(cfgPath, cfg); err != nil {
		if logger != nil {
			logger.Error("config", fmt.Sprintf("save failed: %v", err))
		}
		return ActionResult{OK: false, Error: err.Error()}
	}

	a.mu.Lock()
	a.cfg = cloneConfig(cfg)
	a.studioDet = det
	a.mu.Unlock()
	applyPotatoModeGC(cfg.PotatoMode)

	a.ensureCloudVault().SetSources(cloudvault.DefaultPackURLs(), cfg.CloudVaultURLs)

	if mcpMgr != nil {
		mcpMgr.SyncServers(cfg.MCPServers)
		a.startEnabledMCPAsync()
	}

	if bridgeSrv != nil {
		prevStatus := bridgeSrv.Status()
		hostChanged := canonicalLoopbackHost(prevCfg.Host) != canonicalLoopbackHost(cfg.Host)
		portChanged := prevCfg.Port != cfg.Port || (prevStatus.Running && prevStatus.Port != cfg.Port)

		if prevStatus.Running && (hostChanged || portChanged) {
			stopCtx, cancel := context.WithTimeout(context.Background(), bridgeShutdownTimeout)
			_ = bridgeSrv.Stop(stopCtx)
			cancel()

			bridgeSrv.UpdateConfig(cfg.Host, cfg.Port, a.skillsDir)
			if err := bridgeSrv.Start(ctx); err != nil {
				if logger != nil {
					logger.Error("bridge", fmt.Sprintf("restart after config save failed: %v", err))
				}
				a.emitStatus()
				return ActionResult{
					OK:    false,
					Error: fmt.Sprintf("config saved, but bridge restart failed: %v", err),
				}
			}
		} else {
			bridgeSrv.UpdateConfig(cfg.Host, cfg.Port, a.skillsDir)
		}
	}

	// CloudConnect: restart when the port changed, start/stop on enable flips.
	a.mu.RLock()
	ccSrv := a.ccSrv
	a.mu.RUnlock()
	if ccSrv != nil {
		ccStatus := ccSrv.Status()
		ccPortChanged := ccStatus.Running && ccStatus.Port != cfg.CloudConnectPort
		if ccPortChanged {
			ccStopCtx, ccCancel := context.WithTimeout(context.Background(), cloudConnectShutdownTimeout)
			_ = ccSrv.Stop(ccStopCtx)
			ccCancel()
			ccStatus = ccSrv.Status()
		}
		ccSrv.UpdatePort(cfg.CloudConnectPort)
		wantRunning := cfg.CloudConnectEnabled
		if wantRunning && !ccStatus.Running && ctx != nil {
			if err := ccSrv.Start(ctx); err != nil && logger != nil {
				logger.Error("cloudconnect", fmt.Sprintf("restart after config save failed: %v", err))
			}
		} else if !wantRunning && ccStatus.Running {
			ccStopCtx, ccCancel := context.WithTimeout(context.Background(), cloudConnectShutdownTimeout)
			_ = ccSrv.Stop(ccStopCtx)
			ccCancel()
		}
		a.emit("cloudconnect:status", ccSrv.Status())
	}

	// Appearance changes propagate live to every connected extension HUD.
	appearanceChanged := prevCfg.Theme != cfg.Theme ||
		prevCfg.GlassMode != cfg.GlassMode ||
		accentsDiffer(prevCfg.AccentColors, cfg.AccentColors) ||
		prevCfg.WantsSnow() != cfg.WantsSnow()
	if appearanceChanged && bridgeSrv != nil && bridgeSrv.Status().Running {
		_ = bridgeSrv.BroadcastMessage("cloudconnect:theme", map[string]any{
			"theme":        cfg.Theme,
			"glassMode":    cfg.GlassMode,
			"accentColors": cfg.Appearance().AccentColors,
			"xmasSnow":     cfg.WantsSnow(),
		})
	}

	if logger != nil {
		logger.Info("config", fmt.Sprintf("configuration saved (host=%s, port=%d, theme=%s, lang=%s)", cfg.Host, cfg.Port, cfg.Theme, cfg.Language))
	}
	a.emitStatus()

	return ActionResult{OK: true, Message: "Configuration saved"}
}

// DetectRobloxStudio scans for a local Roblox Studio installation using any configured override.
func (a *App) DetectRobloxStudio() config.RobloxDetection {
	a.opMu.Lock()
	defer a.opMu.Unlock()

	a.mu.RLock()
	overridePath := a.cfg.RobloxStudioPath
	logger := a.logger
	a.mu.RUnlock()

	det := config.DetectRobloxStudio(overridePath)

	a.mu.Lock()
	a.studioDet = det
	a.mu.Unlock()

	if logger != nil {
		if det.Found {
			logger.Info("studio", det.Message)
		} else {
			logger.Warn("studio", det.Message)
		}
	}
	a.emitStatus()
	return det
}

// ListMCPServers returns the status of all configured MCP servers plus built-in providers.
func (a *App) ListMCPServers() []mcp.ServerStatus {
	a.mu.RLock()
	mcpMgr := a.mcpMgr
	a.mu.RUnlock()

	servers := make([]mcp.ServerStatus, 0, 4)
	if mcpMgr != nil {
		servers = append(servers, mcpMgr.ListServers()...)
	}
	servers = append(servers, a.ListBuiltinServers()...)
	return servers
}

// RestartMCPServer stops and restarts the named MCP server process.
func (a *App) RestartMCPServer(name string) ActionResult {
	trimmed := strings.TrimSpace(name)
	if trimmed == "" {
		return ActionResult{OK: false, Error: "server name is required"}
	}

	a.mu.RLock()
	mcpMgr := a.mcpMgr
	logger := a.logger
	a.mu.RUnlock()

	if mcpMgr == nil {
		return ActionResult{OK: false, Error: "MCP manager is not initialized"}
	}
	if logger != nil {
		logger.Info("mcp", fmt.Sprintf("restarting MCP server %q", trimmed))
	}

	if err := mcpMgr.RestartServer(trimmed); err != nil {
		return ActionResult{OK: false, Error: err.Error()}
	}
	a.emitStatus()
	return ActionResult{OK: true, Message: fmt.Sprintf("Restarted %s", trimmed)}
}

// ListTools returns all tools discovered from running MCP servers plus built-in providers.
func (a *App) ListTools() []mcp.ToolInfo {
	a.mu.RLock()
	mcpMgr := a.mcpMgr
	a.mu.RUnlock()

	tools := make([]mcp.ToolInfo, 0, 8)
	if mcpMgr != nil {
		tools = append(tools, mcpMgr.ListTools()...)
	}
	tools = append(tools, a.ListBuiltinTools()...)
	return tools
}

// CallTool parses JSON arguments and invokes an MCP tool, always returning a structured result.
func (a *App) CallTool(server, tool, argsJSON string) mcp.CallToolResult {
	started := time.Now()
	serverName := strings.TrimSpace(server)
	toolName := strings.TrimSpace(tool)

	args, err := parseArgsJSON(argsJSON)
	if err != nil {
		return mcp.CallToolResult{
			OK:         false,
			Server:     serverName,
			Tool:       toolName,
			DurationMs: time.Since(started).Milliseconds(),
			Output:     "",
			Error:      err.Error(),
		}
	}

	a.mu.RLock()
	mcpMgr := a.mcpMgr
	a.mu.RUnlock()

	if mcpMgr == nil {
		return mcp.CallToolResult{
			OK:         false,
			Server:     serverName,
			Tool:       toolName,
			DurationMs: time.Since(started).Milliseconds(),
			Output:     "",
			Error:      "MCP manager is not initialized",
		}
	}

	ctx, cancel := context.WithTimeout(context.Background(), toolCallTimeout)
	defer cancel()

	if a.HasBuiltinTool(serverName, toolName) {
		return a.CallBuiltinTool(ctx, serverName, toolName, args)
	}

	res, callErr := mcpMgr.CallTool(ctx, serverName, toolName, args)
	if res.Server == "" {
		res.Server = serverName
	}
	if res.Tool == "" {
		res.Tool = toolName
	}
	if callErr != nil && res.Error == "" {
		res.Error = callErr.Error()
	}
	if !res.OK && res.Output == nil {
		res.Output = ""
	}
	return res
}

// CallToolContext invokes an MCP tool with an explicit context and parsed
// arguments (used by the CloudConnect remote runner and the bridge).
func (a *App) CallToolContext(ctx context.Context, server, tool string, args map[string]any) mcp.CallToolResult {
	started := time.Now()
	serverName := strings.TrimSpace(server)
	toolName := strings.TrimSpace(tool)
	if args == nil {
		args = map[string]any{}
	}

	a.mu.RLock()
	mcpMgr := a.mcpMgr
	a.mu.RUnlock()

	if mcpMgr == nil {
		return mcp.CallToolResult{
			OK:         false,
			Server:     serverName,
			Tool:       toolName,
			DurationMs: time.Since(started).Milliseconds(),
			Output:     "",
			Error:      "MCP manager is not initialized",
		}
	}

	if ctx == nil {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(context.Background(), toolCallTimeout)
		defer cancel()
	}

	if a.HasBuiltinTool(serverName, toolName) {
		return a.CallBuiltinTool(ctx, serverName, toolName, args)
	}

	res, callErr := mcpMgr.CallTool(ctx, serverName, toolName, args)
	if res.Server == "" {
		res.Server = serverName
	}
	if res.Tool == "" {
		res.Tool = toolName
	}
	if callErr != nil && res.Error == "" {
		res.Error = callErr.Error()
	}
	if !res.OK && res.Output == nil {
		res.Output = ""
	}
	return res
}

// currentAppearance returns the sanitized appearance snapshot served to
// extension clients via the config/appearance bridge op.
func (a *App) currentAppearance() config.Appearance {
	a.mu.RLock()
	cfg := a.cfg
	a.mu.RUnlock()
	return cfg.Appearance()
}

// ListSkills returns markdown skill items from the configured skills directory.
func (a *App) ListSkills() []skills.SkillItem {
	dir := a.skillsDir()
	items, err := skills.ListSkills(dir)
	if err != nil {
		a.mu.RLock()
		logger := a.logger
		a.mu.RUnlock()
		if logger != nil {
			logger.Warn("skills", fmt.Sprintf("list skills failed: %v", err))
		}
		return []skills.SkillItem{}
	}
	if items == nil {
		return []skills.SkillItem{}
	}
	return items
}

// SaveSkill writes a markdown skill file inside the configured skills directory.
func (a *App) SaveSkill(filename, content string) ActionResult {
	dir := a.skillsDir()
	if err := skills.SaveSkill(dir, filename, content); err != nil {
		return ActionResult{OK: false, Error: err.Error()}
	}

	a.mu.RLock()
	logger := a.logger
	a.mu.RUnlock()
	if logger != nil {
		logger.Info("skills", fmt.Sprintf("saved skill %s", filename))
	}
	return ActionResult{OK: true, Message: fmt.Sprintf("Saved %s", filename)}
}

// DeleteSkill deletes a markdown skill file from the configured skills directory.
func (a *App) DeleteSkill(filename string) ActionResult {
	dir := a.skillsDir()
	if err := skills.DeleteSkill(dir, filename); err != nil {
		return ActionResult{OK: false, Error: err.Error()}
	}

	a.mu.RLock()
	logger := a.logger
	a.mu.RUnlock()
	if logger != nil {
		logger.Warn("skills", fmt.Sprintf("deleted skill %s", filename))
	}
	return ActionResult{OK: true, Message: fmt.Sprintf("Deleted %s", filename)}
}

// GetLogs returns up to limit recent structured log entries in chronological order.
func (a *App) GetLogs(limit int) []logs.LogEntry {
	a.mu.RLock()
	logger := a.logger
	a.mu.RUnlock()

	if logger == nil {
		return []logs.LogEntry{}
	}
	entries := logger.GetLogs(limit)
	if entries == nil {
		return []logs.LogEntry{}
	}
	return entries
}

// ClearLogs clears all buffered log entries.
func (a *App) ClearLogs() ActionResult {
	a.mu.RLock()
	logger := a.logger
	a.mu.RUnlock()

	if logger != nil {
		logger.Clear()
	}
	return ActionResult{OK: true, Message: "Logs cleared"}
}

// OpenExternalURL validates an HTTPS URL and opens it in the user's default system browser.
func (a *App) OpenExternalURL(rawURL string) ActionResult {
	parsed, err := validateExternalHTTPSURL(rawURL)
	if err != nil {
		return ActionResult{OK: false, Error: err.Error()}
	}

	a.mu.RLock()
	ctx := a.ctx
	logger := a.logger
	openFn := a.openURLFn
	a.mu.RUnlock()

	if openFn == nil {
		openFn = defaultOpenExternalURL
	}
	if logger != nil {
		logger.Info("app", fmt.Sprintf("Opening external AI URL: %s", parsed.Host))
	}
	if err := openFn(ctx, parsed.String()); err != nil {
		if logger != nil {
			logger.Warn("app", fmt.Sprintf("Failed to open external AI URL %s: %v", parsed.Host, err))
		}
		return ActionResult{OK: false, Error: err.Error()}
	}
	return ActionResult{OK: true, Message: "Opened " + parsed.Host}
}

// OpenExtensionFolder resolves the bundled Chrome extension folder and opens it in the file manager.
func (a *App) OpenExtensionFolder() ActionResult {
	wd, _ := os.Getwd()
	exePath, _ := os.Executable()
	extDir, err := resolveExtensionDirWithPaths(wd, exePath)
	if err != nil {
		a.mu.RLock()
		logger := a.logger
		a.mu.RUnlock()
		if logger != nil {
			logger.Warn("app", fmt.Sprintf("Extension folder unavailable: %v", err))
		}
		return ActionResult{OK: false, Error: err.Error()}
	}

	a.mu.RLock()
	ctx := a.ctx
	logger := a.logger
	openFn := a.openPathFn
	a.mu.RUnlock()

	if openFn == nil {
		openFn = defaultOpenPath
	}
	if logger != nil {
		logger.Info("app", fmt.Sprintf("Opening extension folder: %s", extDir))
	}
	if err := openFn(ctx, extDir); err != nil {
		if logger != nil {
			logger.Warn("app", fmt.Sprintf("Failed to open extension folder %s: %v", extDir, err))
		}
		return ActionResult{OK: false, Error: err.Error()}
	}
	return ActionResult{OK: true, Message: "Opened " + extDir}
}

func resolveExtensionDirWithPaths(wd, exePath string) (string, error) {
	var candidates []string
	if strings.TrimSpace(wd) != "" {
		candidates = append(candidates, filepath.Join(wd, "extension"))
	}
	if strings.TrimSpace(exePath) != "" {
		exeDir := filepath.Dir(exePath)
		candidates = append(candidates,
			filepath.Join(exeDir, "extension"),
			filepath.Join(exeDir, "..", "extension"),
			filepath.Join(exeDir, "..", "..", "extension"),
		)
	}

	seen := make(map[string]struct{}, len(candidates))
	for _, raw := range candidates {
		clean := filepath.Clean(raw)
		if abs, err := filepath.Abs(clean); err == nil {
			clean = abs
		}
		if _, dup := seen[clean]; dup {
			continue
		}
		seen[clean] = struct{}{}
		info, err := os.Stat(clean)
		if err == nil && info.IsDir() {
			return clean, nil
		}
	}

	return "", errors.New("extension folder not found")
}

func validateExternalHTTPSURL(rawURL string) (*url.URL, error) {
	for _, r := range rawURL {
		if unicode.IsControl(r) {
			return nil, errors.New("URL must not contain control characters")
		}
	}
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" {
		return nil, errors.New("URL is required")
	}
	for _, r := range trimmed {
		if unicode.IsSpace(r) {
			return nil, errors.New("URL must not contain spaces")
		}
	}
	if _, err := url.ParseRequestURI(trimmed); err != nil {
		return nil, fmt.Errorf("invalid URL: %w", err)
	}
	parsed, err := url.Parse(trimmed)
	if err != nil {
		return nil, fmt.Errorf("invalid URL: %w", err)
	}
	if parsed.Scheme != "https" || parsed.Host == "" || parsed.Hostname() == "" {
		return nil, errors.New("only https URLs with a valid host are allowed")
	}
	return parsed, nil
}

// SaveBinaryFile decodes base64-encoded export data (with optional data URI prefix), prompts
// for a destination path, and writes the exported bytes to disk.
func (a *App) SaveBinaryFile(suggestedName string, base64Data string) ActionResult {
	cleanName := sanitizeExportFilename(suggestedName)
	raw, err := decodeExportBase64(base64Data)
	if err != nil {
		return ActionResult{OK: false, Error: err.Error()}
	}

	a.mu.RLock()
	ctx := a.ctx
	logger := a.logger
	dialogFn := a.saveDialogFn
	a.mu.RUnlock()

	if dialogFn == nil {
		dialogFn = defaultSaveFileDialog
	}

	destPath, err := dialogFn(ctx, cleanName)
	if err != nil {
		if logger != nil {
			logger.Warn("app", fmt.Sprintf("Failed to open save dialog for %s: %v", cleanName, err))
		}
		return ActionResult{OK: false, Error: err.Error()}
	}
	destPath = strings.TrimSpace(destPath)
	if destPath == "" {
		return ActionResult{OK: true, Message: "Export canceled"}
	}

	if parentDir := filepath.Dir(destPath); parentDir != "" && parentDir != "." {
		if err := os.MkdirAll(parentDir, 0o755); err != nil {
			if logger != nil {
				logger.Warn("app", fmt.Sprintf("Failed to create export directory %s: %v", parentDir, err))
			}
			return ActionResult{OK: false, Error: err.Error()}
		}
	}

	if err := os.WriteFile(destPath, raw, 0o644); err != nil {
		if logger != nil {
			logger.Warn("app", fmt.Sprintf("Failed to write exported file %s: %v", destPath, err))
		}
		return ActionResult{OK: false, Error: err.Error()}
	}

	if logger != nil {
		logger.Info("app", "Exported 3D file: "+destPath+" ("+strconv.Itoa(len(raw))+" bytes)")
	}
	return ActionResult{OK: true, Message: "Saved " + filepath.Base(destPath)}
}

func sanitizeExportFilename(suggestedName string) string {
	trimmed := strings.TrimSpace(suggestedName)
	if trimmed == "" {
		return "model.glb"
	}

	// Apply filepath.Base across both native and slash separators to block traversal on all OSes.
	base := filepath.Base(trimmed)
	base = filepath.Base(strings.ReplaceAll(base, "\\", "/"))
	base = strings.TrimSpace(base)
	if base == "" || base == "." || base == ".." || strings.HasPrefix(base, ".") || strings.Trim(base, `/\`) == "" {
		return "model.glb"
	}

	var b strings.Builder
	b.Grow(len(base))
	for _, r := range base {
		switch {
		case unicode.IsControl(r), strings.ContainsRune(`<>:"/\|?*`, r):
			b.WriteByte('_')
		default:
			b.WriteRune(r)
		}
	}

	clean := strings.TrimRight(strings.TrimSpace(b.String()), " .")
	if clean == "" || clean == "." || clean == ".." || strings.HasPrefix(clean, ".") {
		return "model.glb"
	}
	return clean
}

func decodeExportBase64(base64Data string) ([]byte, error) {
	trimmed := strings.TrimSpace(base64Data)
	if trimmed == "" {
		return nil, errors.New("export data is required")
	}

	payload := trimmed
	if len(trimmed) >= 5 && strings.EqualFold(trimmed[:5], "data:") {
		commaIdx := strings.IndexByte(trimmed, ',')
		if commaIdx < 0 {
			return nil, errors.New("invalid data URI export payload")
		}
		header := strings.ToLower(strings.TrimSpace(trimmed[:commaIdx]))
		if !strings.HasSuffix(header, ";base64") {
			return nil, errors.New("data URI export payload must use ;base64 encoding")
		}
		payload = strings.TrimSpace(trimmed[commaIdx+1:])
		if payload == "" {
			return nil, errors.New("export data is empty")
		}
	}

	// Fast guard before decoding oversized payloads into memory.
	if len(payload) > 96<<20 {
		return nil, errors.New("export exceeds 64 MB limit")
	}

	raw, err := base64.StdEncoding.DecodeString(payload)
	if err != nil {
		return nil, fmt.Errorf("invalid base64 export data: %w", err)
	}
	if len(raw) > maxExportBytes {
		return nil, fmt.Errorf("export size %d bytes exceeds 64 MB limit", len(raw))
	}
	return raw, nil
}

func (a *App) skillsDir() string {
	a.mu.RLock()
	cfg := a.cfg
	a.mu.RUnlock()
	return cfg.ResolveSkillsDir()
}

func (a *App) getContext() context.Context {
	a.mu.RLock()
	defer a.mu.RUnlock()
	return a.ctx
}

func (a *App) isShuttingDown() bool {
	a.mu.RLock()
	defer a.mu.RUnlock()
	return a.shuttingDown
}

func (a *App) emit(eventName string, data ...any) {
	a.mu.RLock()
	ctx := a.ctx
	fn := a.emitFn
	a.mu.RUnlock()
	if ctx == nil || fn == nil {
		return
	}
	fn(ctx, eventName, data...)
}

func (a *App) emitStatus() {
	if a.getContext() == nil {
		return
	}
	a.emit("bridge:status", a.GetStatus())
}

func (a *App) startEnabledMCPAsync() {
	a.mu.RLock()
	shuttingDown := a.shuttingDown
	mcpMgr := a.mcpMgr
	a.mu.RUnlock()
	if shuttingDown || mcpMgr == nil {
		return
	}

	a.startWG.Add(1)
	go func() {
		defer a.startWG.Done()
		if a.isShuttingDown() {
			return
		}
		mcpMgr.StartEnabled()
	}()
}

func parseArgsJSON(argsJSON string) (map[string]any, error) {
	trimmed := strings.TrimSpace(argsJSON)
	if trimmed == "" {
		return map[string]any{}, nil
	}
	var args map[string]any
	if err := json.Unmarshal([]byte(trimmed), &args); err != nil {
		return nil, fmt.Errorf("invalid arguments JSON: %w", err)
	}
	if args == nil {
		args = map[string]any{}
	}
	return args, nil
}

func canonicalLoopbackHost(host string) string {
	switch strings.ToLower(strings.TrimSpace(host)) {
	case "", "127.0.0.1", "localhost":
		return "127.0.0.1"
	default:
		return ""
	}
}

func accentsDiffer(a, b []string) bool {
	for i := 0; i < 3; i++ {
		va, vb := "", ""
		if i < len(a) {
			va = a[i]
		}
		if i < len(b) {
			vb = b[i]
		}
		if va != vb {
			return true
		}
	}
	return false
}

func cloneConfig(cfg config.AppConfig) config.AppConfig {
	out := cfg
	out.Normalize()
	out.CloudVaultURLs = append([]string{}, out.CloudVaultURLs...)
	// Deep-copy the accent palette and snow toggle so cloned configs never
	// share backing arrays or pointers with the original.
	accents := make([]string, 3)
	copy(accents, out.AccentColors)
	out.AccentColors = accents
	if out.XmasSnow != nil {
		snow := *out.XmasSnow
		out.XmasSnow = &snow
	}
	if cfg.APIProviders == nil {
		out.APIProviders = []config.APIProviderConfig{}
	} else {
		out.APIProviders = make([]config.APIProviderConfig, len(cfg.APIProviders))
		copy(out.APIProviders, cfg.APIProviders)
	}
	if cfg.MCPServers == nil {
		out.MCPServers = []config.MCPServerConfig{}
		return out
	}
	out.MCPServers = make([]config.MCPServerConfig, len(cfg.MCPServers))
	for i, srv := range cfg.MCPServers {
		out.MCPServers[i] = srv
		if srv.Args == nil {
			out.MCPServers[i].Args = []string{}
		} else {
			out.MCPServers[i].Args = append([]string(nil), srv.Args...)
		}
	}
	return out
}
