package main

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/cloudcode-oss/cloudcode-desktop/internal/cloudconnect"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/config"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/logs"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/mcp"
	"github.com/cloudcode-oss/cloudcode-desktop/internal/skills"
)

// cloudConnectShutdownTimeout bounds CloudConnect server shutdown.
const cloudConnectShutdownTimeout = 3 * time.Second

// newCloudConnectServer constructs the CloudConnect companion server wired
// into the App's status, tools, config, vault, and bridge broadcast channels.
func (a *App) newCloudConnectServer() *cloudconnect.Server {
	a.mu.RLock()
	cfg := a.cfg
	cfgDir := filepath.Dir(a.cfgPath)
	a.mu.RUnlock()

	opts := cloudconnect.Options{
		Version:   appVersion,
		Port:      cfg.CloudConnectPort,
		Logger:    a.logger,
		StatePath: filepath.Join(cfgDir, "cloudconnect_devices.json"),

		Status:    a.cloudConnectSnapshot,
		Logs:      a.getLogsSnapshot,
		ListTools: a.listToolsSnapshot,
		CallTool:  a.callToolForRemote,

		ApplyAppearance:  a.applyAppearanceFromRemote,
		LatestCheckpoint: a.latestCheckpointID,
		Broadcast:        a.broadcastToExtensionClients,
		OnEvent:          a.forwardCloudConnectEvent,
	}

	return cloudconnect.NewServer(opts)
}

// GetCloudConnectStatus returns the CloudConnect companion server status.
func (a *App) GetCloudConnectStatus() cloudconnect.Status {
	a.mu.RLock()
	srv := a.ccSrv
	a.mu.RUnlock()
	if srv == nil {
		return cloudconnect.Status{Version: appVersion, Devices: []cloudconnect.DeviceInfo{}}
	}
	return srv.Status()
}

// StartCloudConnect starts the CloudConnect companion server.
func (a *App) StartCloudConnect() ActionResult {
	a.opMu.Lock()
	defer a.opMu.Unlock()

	a.mu.RLock()
	srv := a.ccSrv
	ctx := a.getContext()
	logger := a.logger
	a.mu.RUnlock()

	if srv == nil {
		return ActionResult{OK: false, Error: "CloudConnect is not available"}
	}
	if a.isShuttingDownLocked() {
		return ActionResult{OK: false, Error: "app is shutting down"}
	}

	if err := srv.Start(ctx); err != nil {
		if logger != nil {
			logger.Error("cloudconnect", fmt.Sprintf("start failed: %v", err))
		}
		return ActionResult{OK: false, Error: err.Error()}
	}

	if logger != nil {
		logger.Info("cloudconnect", fmt.Sprintf("CloudConnect started on port %d", srv.Status().Port))
	}
	a.emit("cloudconnect:status", a.GetCloudConnectStatus())
	return ActionResult{OK: true, Message: "CloudConnect started"}
}

// StopCloudConnect stops the CloudConnect companion server.
func (a *App) StopCloudConnect() ActionResult {
	a.opMu.Lock()
	defer a.opMu.Unlock()

	a.mu.RLock()
	srv := a.ccSrv
	logger := a.logger
	a.mu.RUnlock()

	if srv == nil {
		return ActionResult{OK: false, Error: "CloudConnect is not available"}
	}

	stopCtx, cancel := context.WithTimeout(context.Background(), cloudConnectShutdownTimeout)
	defer cancel()
	if err := srv.Stop(stopCtx); err != nil {
		return ActionResult{OK: false, Error: err.Error()}
	}

	if logger != nil {
		logger.Info("cloudconnect", "CloudConnect stopped")
	}
	a.emit("cloudconnect:status", a.GetCloudConnectStatus())
	return ActionResult{OK: true, Message: "CloudConnect stopped"}
}

// GenerateCloudConnectPairing creates a fresh rotating one-time QR pairing.
func (a *App) GenerateCloudConnectPairing() cloudconnect.PairingInfo {
	a.opMu.Lock()
	defer a.opMu.Unlock()

	a.mu.RLock()
	srv := a.ccSrv
	logger := a.logger
	a.mu.RUnlock()

	if srv == nil {
		return cloudconnect.PairingInfo{}
	}

	// Starting the server on demand makes "Regenerate Pairing" work even when
	// the server was stopped — the QR must be scannable right away.
	status := srv.Status()
	if !status.Running {
		ctx := a.getContext()
		if err := srv.Start(ctx); err != nil {
			if logger != nil {
				logger.Error("cloudconnect", fmt.Sprintf("pairing auto-start failed: %v", err))
			}
			return cloudconnect.PairingInfo{}
		}
	}

	info, err := srv.GeneratePairing()
	if err != nil {
		if logger != nil {
			logger.Error("cloudconnect", fmt.Sprintf("pairing generation failed: %v", err))
		}
		return cloudconnect.PairingInfo{}
	}

	if logger != nil {
		logger.Info("cloudconnect", fmt.Sprintf("new pairing generated (expires in %s, PIN %s)", time.Until(time.Unix(info.ExpiresAt, 0)).Round(time.Second), info.PIN))
	}
	a.emit("cloudconnect:status", a.GetCloudConnectStatus())
	return info
}

// ListCloudConnectDevices returns all paired CloudConnect devices.
func (a *App) ListCloudConnectDevices() []cloudconnect.DeviceInfo {
	a.mu.RLock()
	srv := a.ccSrv
	a.mu.RUnlock()
	if srv == nil {
		return []cloudconnect.DeviceInfo{}
	}
	return srv.ListDevices()
}

// RevokeCloudConnectDevice revokes a paired device and drops its session.
func (a *App) RevokeCloudConnectDevice(deviceID string) ActionResult {
	a.opMu.Lock()
	defer a.opMu.Unlock()

	a.mu.RLock()
	srv := a.ccSrv
	a.mu.RUnlock()
	if srv == nil {
		return ActionResult{OK: false, Error: "CloudConnect is not available"}
	}
	if err := srv.RevokeDevice(strings.TrimSpace(deviceID)); err != nil {
		return ActionResult{OK: false, Error: err.Error()}
	}
	a.emit("cloudconnect:status", a.GetCloudConnectStatus())
	return ActionResult{OK: true, Message: "Device revoked"}
}

// GetCloudConnectUSB returns ADB tunnel and network interface status for the
// USB Connect tab (zero-Wi-Fi pairing via `adb reverse`).
func (a *App) GetCloudConnectUSB() cloudconnect.USBStatus {
	a.mu.RLock()
	srv := a.ccSrv
	a.mu.RUnlock()
	if srv == nil {
		return cloudconnect.USBStatus{Devices: []string{}, LANIPs: []string{}, TetherIPs: []string{}}
	}
	return srv.USBStatus()
}

// SetCloudConnectADBTunnel enables or disables the ADB USB reverse tunnel.
func (a *App) SetCloudConnectADBTunnel(enabled bool) ActionResult {
	a.opMu.Lock()
	defer a.opMu.Unlock()

	a.mu.RLock()
	srv := a.ccSrv
	logger := a.logger
	a.mu.RUnlock()
	if srv == nil {
		return ActionResult{OK: false, Error: "CloudConnect is not available"}
	}

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	if err := srv.SetADBTunnel(ctx, enabled); err != nil {
		if logger != nil {
			logger.Warn("cloudconnect", fmt.Sprintf("adb tunnel change failed: %v", err))
		}
		return ActionResult{OK: false, Error: err.Error()}
	}

	if logger != nil {
		logger.Info("cloudconnect", fmt.Sprintf("ADB USB tunnel %s", map[bool]string{true: "enabled", false: "disabled"}[enabled]))
	}
	return ActionResult{OK: true, Message: map[bool]string{true: "USB tunnel enabled", false: "USB tunnel disabled"}[enabled]}
}

// GetResourcePaths reports where the app resolves its runtime resource folders.
// With CloudCodeDesktopOSS.exe launched from the project root, every folder
// (skills/, data/, frontend/, extension/, build/bin/) resolves next to the
// executable directly.
func (a *App) GetResourcePaths() ResourcePaths {
	wd, _ := os.Getwd()
	exePath, _ := os.Executable()

	a.mu.RLock()
	cfgPath := a.cfgPath
	a.mu.RUnlock()

	extDir, extErr := resolveExtensionDirWithPaths(wd, exePath)
	extDirValue := ""
	if extErr == nil {
		extDirValue = extDir
	}

	return ResourcePaths{
		RootDir:      resolveResourceRoot(wd, exePath),
		SkillsDir:    a.skillsDir(),
		ExtensionDir: extDirValue,
		DataDir:      resolveDataDirWithPaths(wd, exePath),
		FrontendDir:  resolveFrontendDirWithPaths(wd, exePath),
		HelperBinDir: resolveHelperBinDirWithPaths(wd, exePath),
		ConfigPath:   cfgPath,
		Executable:   exePath,
	}
}

// ResourcePaths describes resolved runtime paths for the settings UI.
type ResourcePaths struct {
	RootDir      string `json:"rootDir"`
	SkillsDir    string `json:"skillsDir"`
	ExtensionDir string `json:"extensionDir"`
	DataDir      string `json:"dataDir"`
	FrontendDir  string `json:"frontendDir"`
	HelperBinDir string `json:"helperBinDir"`
	ConfigPath   string `json:"configPath"`
	Executable   string `json:"executable"`
}

// ---------------------------------------------------------------------------
// CloudConnect → App plumbing
// ---------------------------------------------------------------------------

// cloudConnectSnapshot assembles the sanitized status snapshot for remotes.
func (a *App) cloudConnectSnapshot() cloudconnect.Snapshot {
	status := a.GetStatus()
	a.mu.RLock()
	cfg := a.cfg
	det := a.studioDet
	a.mu.RUnlock()

	skillsCount := 0
	if items, err := skills.ListSkills(a.skillsDir()); err == nil {
		skillsCount = len(items)
	}

	return cloudconnect.Snapshot{
		BridgeRunning:    status.Running,
		BridgeURL:        status.WSURL,
		BridgeClients:    status.Clients,
		StudioFound:      det.Found,
		StudioPath:       det.ExePath,
		MCPServers:       status.MCPCount,
		ToolsCount:       status.ToolCount,
		SkillsCount:      skillsCount,
		Version:          status.Version,
		UptimeSec:        status.UptimeSec,
		Appearance:       cfg.Appearance(),
		PendingApprovals: a.cloudConnectPendingCount(),
	}
}

func (a *App) getLogsSnapshot(limit int) []logs.LogEntry {
	return a.GetLogs(limit)
}

func (a *App) listToolsSnapshot() []mcp.ToolInfo {
	return a.ListTools()
}

// callToolForRemote executes a tool call requested from a remote device.
func (a *App) callToolForRemote(ctx context.Context, server, tool string, args map[string]any) mcp.CallToolResult {
	return a.CallToolContext(ctx, server, tool, args)
}

// applyAppearanceFromRemote persists an appearance change requested by a
// remote device and rebroadcasts it to the extension HUD.
func (a *App) applyAppearanceFromRemote(ap config.Appearance) error {
	a.opMu.Lock()
	defer a.opMu.Unlock()

	a.mu.RLock()
	cfg := cloneConfig(a.cfg)
	cfgPath := a.cfgPath
	logger := a.logger
	a.mu.RUnlock()

	cfg.Theme = ap.Theme
	cfg.GlassMode = ap.GlassMode
	cfg.AccentColors = ap.AccentColors
	cfg.AccentColor = firstAccent(cfg.AccentColors)
	snow := ap.XmasSnow
	cfg.XmasSnow = &snow

	cfg.Normalize()
	if err := config.Save(cfgPath, cfg); err != nil {
		return err
	}

	a.mu.Lock()
	a.cfg = cloneConfig(cfg)
	a.mu.Unlock()

	if logger != nil {
		logger.Info("config", fmt.Sprintf("appearance updated from CloudConnect (theme=%s glass=%s)", cfg.Theme, cfg.GlassMode))
	}
	a.emitStatus()
	return nil
}

// latestCheckpointID returns the newest local-vault checkpoint id (undo).
func (a *App) latestCheckpointID() (string, bool) {
	store := a.ensureLocalVault()
	if store == nil {
		return "", false
	}
	cps, err := store.ListCheckpoints(1)
	if err != nil || len(cps) == 0 {
		return "", false
	}
	return cps[0].ID, true
}

// broadcastToExtensionClients pushes an unsolicited envelope over the bridge.
func (a *App) broadcastToExtensionClients(eventType string, payload any) error {
	a.mu.RLock()
	bridgeSrv := a.bridgeSrv
	a.mu.RUnlock()
	if bridgeSrv == nil {
		return fmt.Errorf("bridge server is not available")
	}
	return bridgeSrv.BroadcastMessage(eventType, payload)
}

// forwardCloudConnectEvent relays CloudConnect events to the desktop UI.
func (a *App) forwardCloudConnectEvent(name string, data any) {
	a.emit(name, data)
}

func (a *App) cloudConnectPendingCount() int {
	a.mu.RLock()
	srv := a.ccSrv
	a.mu.RUnlock()
	if srv == nil {
		return 0
	}
	return srv.PendingCount()
}

// handleCloudConnectBridgeOp routes cloudconnect/* ops from extension clients.
func (a *App) handleCloudConnectBridgeOp(op string, params map[string]any) (any, error) {
	a.mu.RLock()
	srv := a.ccSrv
	a.mu.RUnlock()
	if srv == nil {
		return nil, fmt.Errorf("CloudConnect is not active on this desktop")
	}
	return srv.HandleBridgeOp(op, params)
}

// isShuttingDownLocked reports shutdown state without extra locking; callers
// must already hold opMu (or accept a best-effort read).
func (a *App) isShuttingDownLocked() bool {
	a.mu.RLock()
	defer a.mu.RUnlock()
	return a.shuttingDown
}

func firstAccent(colors []string) string {
	if len(colors) > 0 {
		return colors[0]
	}
	return ""
}
