package config

import (
        "encoding/json"
        "errors"
        "fmt"
        "os"
        "path/filepath"
        "runtime"
        "sort"
        "strings"
        "time"
)

const (
        DefaultHost             = "127.0.0.1"
        DefaultPort             = 17615
        DefaultCloudConnectPort = 17616
        DefaultLanguage         = "en"
        DefaultTheme            = "liquid-glass"
        DefaultGlassMode        = "clear"
        DefaultWallpaper        = "theme"
        DefaultGlassTint        = "theme"
        DefaultFontFamily       = "system"
        DefaultUIScale          = 1.0
        DefaultAccentColor      = ""
        appDirName              = "CloudCodeDesktopOSS"
        configFileName          = "config.json"
)

// MCPServerConfig describes a single configured stdio MCP server entry.
type MCPServerConfig struct {
        Name        string   `json:"name"`
        Command     string   `json:"command"`
        Args        []string `json:"args"`
        Enabled     bool     `json:"enabled"`
        Description string   `json:"description"`
}

// APIProviderConfig stores connection settings (and optionally an API key)
// for a supported LLM provider such as Ollama, NVIDIA NIM, or Anthropic.
type APIProviderConfig struct {
        ID      string `json:"id"`
        Enabled bool   `json:"enabled"`
        APIKey  string `json:"apiKey"`
        BaseURL string `json:"baseURL"`
        Model   string `json:"model"`
}

// SupportedAPIProviderKinds lists provider kinds recognized by TestAPIProvider
// and ChatWithProvider (the offline "demo" assistant included).
var SupportedAPIProviderKinds = map[string]bool{
        "ollama":    true,
        "openai":    true,
        "anthropic": true,
        "gemini":    true,
        "demo":      true,
}

// AppConfig holds persistent desktop application settings.
type AppConfig struct {
        Host                string              `json:"host"`
        Port                int                 `json:"port"`
        AutoStartBridge     bool                `json:"autoStartBridge"`
        Language            string              `json:"language"`
        Theme               string              `json:"theme"`
        AccentColor         string              `json:"accentColor"`
        AccentColors        []string            `json:"accentColors,omitempty"`
        GlassMode           string              `json:"glassMode"`
        Wallpaper           string              `json:"wallpaper,omitempty"`
        GlassTint           string              `json:"glassTint,omitempty"`
        FontFamily          string              `json:"fontFamily,omitempty"`
        UIScale             float64             `json:"uiScale,omitempty"`
        XmasSnow              *bool               `json:"xmasSnow,omitempty"`
        PotatoMode            bool                `json:"potatoMode,omitempty"`
        PotatoPromptDismissed bool                `json:"potatoPromptDismissed,omitempty"`
        CloudConnectEnabled   bool                `json:"cloudConnectEnabled"`
        CloudConnectPort    int                 `json:"cloudConnectPort"`
        RobloxStudioPath    string              `json:"robloxStudioPath"`
        BlenderPath         string              `json:"blenderPath,omitempty"`
        SkillsDir           string              `json:"skillsDir"`
        CloudVaultURLs      []string            `json:"cloudVaultUrls,omitempty"`
        APIProviders        []APIProviderConfig `json:"apiProviders"`
        MCPServers          []MCPServerConfig   `json:"mcpServers"`
}

// Appearance is the sanitized appearance subset shared with the browser
// extension and CloudConnect remote clients. It never includes secrets.
type Appearance struct {
        Theme        string   `json:"theme"`
        GlassMode    string   `json:"glassMode"`
        AccentColors []string `json:"accentColors"`
        XmasSnow     bool     `json:"xmasSnow"`
        Wallpaper    string   `json:"wallpaper"`
        GlassTint    string   `json:"glassTint"`
        FontFamily   string   `json:"fontFamily"`
        UIScale      float64  `json:"uiScale"`
}

// Appearance returns the sanitized appearance snapshot of the config.
func (c AppConfig) Appearance() Appearance {
        accents := c.AccentColors
        if len(accents) > 3 {
                accents = accents[:3]
        }
        for len(accents) < 3 {
                accents = append(accents, "")
        }
        return Appearance{
                Theme:        c.Theme,
                GlassMode:    c.GlassMode,
                AccentColors: accents,
                XmasSnow:     c.WantsSnow(),
                Wallpaper:    c.Wallpaper,
                GlassTint:    c.GlassTint,
                FontFamily:   c.FontFamily,
                UIScale:      c.UIScale,
        }
}

// WantsSnow reports whether the Xmas snowfall canvas is enabled.
// Missing/nil values default to true (snow on) for the Xmas theme.
func (c AppConfig) WantsSnow() bool {
        return c.XmasSnow == nil || *c.XmasSnow
}

// RobloxDetection describes the result of scanning for a Roblox Studio installation.
type RobloxDetection struct {
        Found        bool   `json:"found"`
        ExePath      string `json:"exePath"`
        VersionDir   string `json:"versionDir"`
        MCPSupported bool   `json:"mcpSupported"`
        MCPExePath   string `json:"mcpExePath,omitempty"`
        Message      string `json:"message"`
}

// DefaultConfig returns a new AppConfig populated with safe defaults.
func DefaultConfig() AppConfig {
        return AppConfig{
                Host:            DefaultHost,
                Port:            DefaultPort,
                AutoStartBridge: true,
                Language:        DefaultLanguage,
                Theme:           DefaultTheme,
                SkillsDir:       "./skills",
                CloudVaultURLs:  []string{},
                MCPServers:      []MCPServerConfig{},
        }
}

// Normalize fills missing defaults and ensures slice fields are non-nil.
func (c *AppConfig) Normalize() {
        if strings.TrimSpace(c.Host) == "" {
                c.Host = DefaultHost
        } else {
                c.Host = strings.TrimSpace(c.Host)
        }
        if c.Port <= 0 || c.Port > 65535 {
                c.Port = DefaultPort
        }
        c.Language = DefaultLanguage
        c.Theme = normalizeTheme(c.Theme)
        c.AccentColors = normalizeAccentColors(c.AccentColors, normalizeAccentColor(c.AccentColor))
        c.AccentColor = c.AccentColors[0] // keep the legacy field synced to slot 1
        c.GlassMode = normalizeGlassMode(c.GlassMode)
        c.Wallpaper = normalizeWallpaper(c.Wallpaper)
        c.GlassTint = normalizeGlassTint(c.GlassTint)
        c.FontFamily = normalizeFontFamily(c.FontFamily)
        c.UIScale = normalizeUIScale(c.UIScale)
        if c.CloudConnectPort <= 0 || c.CloudConnectPort > 65535 {
                c.CloudConnectPort = DefaultCloudConnectPort
        }
        if c.XmasSnow == nil {
                snowOn := true
                c.XmasSnow = &snowOn
        }
        c.RobloxStudioPath = strings.TrimSpace(c.RobloxStudioPath)
        c.BlenderPath = strings.TrimSpace(c.BlenderPath)
        c.SkillsDir = strings.TrimSpace(c.SkillsDir)
        if c.SkillsDir == "" {
                c.SkillsDir = "./skills"
        }
        if c.APIProviders == nil {
                c.APIProviders = []APIProviderConfig{}
        } else {
                seen := make(map[string]bool, len(c.APIProviders))
                cleaned := make([]APIProviderConfig, 0, len(c.APIProviders))
                for _, p := range c.APIProviders {
                        p.ID = strings.ToLower(strings.TrimSpace(p.ID))
                        p.BaseURL = strings.TrimSpace(p.BaseURL)
                        p.Model = strings.TrimSpace(p.Model)
                        p.APIKey = strings.TrimSpace(p.APIKey)
                        if p.ID == "" || seen[p.ID] {
                                continue
                        }
                        seen[p.ID] = true
                        cleaned = append(cleaned, p)
                }
                c.APIProviders = cleaned
        }
        if c.CloudVaultURLs == nil {
                c.CloudVaultURLs = []string{}
        } else {
                cleaned := make([]string, 0, len(c.CloudVaultURLs))
                seen := make(map[string]bool, len(c.CloudVaultURLs))
                for _, u := range c.CloudVaultURLs {
                        trimmed := strings.TrimSpace(u)
                        if trimmed == "" || seen[trimmed] {
                                continue
                        }
                        seen[trimmed] = true
                        cleaned = append(cleaned, trimmed)
                }
                c.CloudVaultURLs = cleaned
        }
        if c.MCPServers == nil {
                c.MCPServers = []MCPServerConfig{}
        }
        for i := range c.MCPServers {
                c.MCPServers[i].Name = strings.TrimSpace(c.MCPServers[i].Name)
                c.MCPServers[i].Command = strings.TrimSpace(c.MCPServers[i].Command)
                if c.MCPServers[i].Args == nil {
                        c.MCPServers[i].Args = []string{}
                }
        }
}

func normalizeTheme(raw string) string {
        theme := strings.ToLower(strings.TrimSpace(raw))
        switch theme {
        case "liquid-glass", "cloud-sky", "cloud-dark", "midnight-oled", "midnight-ink", "xmas":
                return theme
        default:
                return DefaultTheme
        }
}

// normalizeGlassMode validates the liquid glass material finish selection.
func normalizeGlassMode(raw string) string {
        mode := strings.ToLower(strings.TrimSpace(raw))
        switch mode {
        case "clear", "frosted", "pearl", "reflective":
                return mode
        default:
                return DefaultGlassMode
        }
}

// normalizeFontFamily validates the interface font family id against the
// set shipped by the frontend (web-safe stacks that render offline).
func normalizeFontFamily(raw string) string {
        family := strings.ToLower(strings.TrimSpace(raw))
        switch family {
        case "system", "segoe", "helvetica", "roboto", "verdana", "tahoma",
                "trebuchet", "georgia", "times", "palatino", "consolas",
                "courier", "comic", "impact":
                return family
        default:
                return DefaultFontFamily
        }
}

// normalizeUIScale clamps the manual UI size multiplier (0.90–1.15).
func normalizeUIScale(raw float64) float64 {
        if raw < 0.9 {
                return DefaultUIScale
        }
        if raw > 1.15 {
                return DefaultUIScale
        }
        return raw
}

// normalizeWallpaper validates the background wallpaper selection. Keys must
// match the frontend wallpaper registry in frontend/dist/app.js.
func normalizeWallpaper(raw string) string {
        wallpaper := strings.ToLower(strings.TrimSpace(raw))
        switch wallpaper {
        case "theme", "twilight", "aurora", "mist", "nebula", "dune", "tidal", "frost", "silk":
                return wallpaper
        default:
                return DefaultWallpaper
        }
}

// normalizeGlassTint validates the clear glass tint selection: "theme"
// (default tinted glass) or "clear" (all glass colourless crystal).
func normalizeGlassTint(raw string) string {
        tint := strings.ToLower(strings.TrimSpace(raw))
        switch tint {
        case "clear":
                return "clear"
        default:
                return DefaultGlassTint
        }
}

// normalizeAccentColor validates a #RRGGBB accent color, returning "" for the theme default.
func normalizeAccentColor(raw string) string {
        value := strings.ToLower(strings.TrimSpace(raw))
        if value == "" || value == "default" || value == "theme" {
                return ""
        }
        if len(value) == 7 && value[0] == '#' {
                for i := 1; i < 7; i++ {
                        c := value[i]
                        if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f')) {
                                return ""
                        }
                }
                return value
        }
        return ""
}

// normalizeAccentColors validates the 3-slot accent palette. When the new
// accentColors field is absent, the legacy single accentColor seeds slot 1.
func normalizeAccentColors(raw []string, legacy string) []string {
        slots := make([]string, 3)
        for i := 0; i < 3; i++ {
                if i < len(raw) {
                        slots[i] = normalizeAccentColor(raw[i])
                } else {
                        slots[i] = ""
                }
        }
        if legacy != "" && slots[0] == "" && allSlotsEmpty(raw) {
                slots[0] = normalizeAccentColor(legacy)
        }
        return slots
}

func allSlotsEmpty(raw []string) bool {
        for _, v := range raw {
                if normalizeAccentColor(v) != "" {
                        return false
                }
        }
        return true
}

// ResolveSkillsDir resolves the skills directory, falling back to bundled ./skills
// in the working directory or near the executable so bundled skills work out of the box.
func (c AppConfig) ResolveSkillsDir() string {
        return ResolveSkillsDir(c.SkillsDir)
}

// ResolveSkillsDir resolves a configured skills directory path.
func ResolveSkillsDir(configured string) string {
        trimmed := strings.TrimSpace(configured)
        if trimmed != "" && filepath.IsAbs(trimmed) {
                return filepath.Clean(trimmed)
        }
        wd, _ := os.Getwd()
        exe, _ := os.Executable()
        return resolveSkillsDirWithPaths(trimmed, wd, exe)
}

func resolveSkillsDirWithPaths(configured, wd, exePath string) string {
        trimmed := strings.TrimSpace(configured)
        if trimmed != "" && filepath.IsAbs(trimmed) {
                return filepath.Clean(trimmed)
        }

        rel := trimmed
        if rel == "" {
                rel = "skills"
        }

        if wd != "" {
                candidate := filepath.Clean(filepath.Join(wd, rel))
                if isExistingDir(candidate) {
                        return candidate
                }
        }

        if exePath != "" {
                exeDir := filepath.Dir(exePath)
                searchRoots := []string{
                        exeDir,
                        filepath.Join(exeDir, ".."),
                        filepath.Join(exeDir, "..", ".."),
                }
                for _, root := range searchRoots {
                        candidate := filepath.Clean(filepath.Join(root, rel))
                        if isExistingDir(candidate) {
                                return candidate
                        }
                }
        }

        if abs, err := filepath.Abs(rel); err == nil {
                return filepath.Clean(abs)
        }
        return filepath.Clean(rel)
}

func isExistingDir(path string) bool {
        info, err := os.Stat(path)
        return err == nil && info.IsDir()
}

// DefaultConfigPath returns the persistent configuration file location, preferring
// the OS user config directory (%APPDATA% on Windows) with executable/working dir fallbacks.
func DefaultConfigPath() string {
        if cfgDir, err := os.UserConfigDir(); err == nil && cfgDir != "" {
                return filepath.Join(cfgDir, appDirName, configFileName)
        }
        if exe, err := os.Executable(); err == nil && exe != "" {
                return filepath.Join(filepath.Dir(exe), configFileName)
        }
        if wd, err := os.Getwd(); err == nil && wd != "" {
                return filepath.Join(wd, configFileName)
        }
        return configFileName
}

// Load reads configuration from path (or DefaultConfigPath when path is empty).
// When the file does not exist, DefaultConfig() is returned with a nil error.
func Load(path string) (AppConfig, error) {
        if strings.TrimSpace(path) == "" {
                path = DefaultConfigPath()
        }

        cfg := DefaultConfig()
        data, err := os.ReadFile(path)
        if err != nil {
                if errors.Is(err, os.ErrNotExist) {
                        cfg.Normalize()
                        return cfg, nil
                }
                cfg.Normalize()
                return cfg, fmt.Errorf("read config %q: %w", path, err)
        }

        if len(strings.TrimSpace(string(data))) == 0 {
                cfg.Normalize()
                return cfg, nil
        }

        if err := json.Unmarshal(data, &cfg); err != nil {
                // Preserve a backup of the corrupt config so a subsequent save never silently wipes user data.
                backupPath := fmt.Sprintf("%s.corrupt.%s", path, time.Now().Format("20060102_150405"))
                _ = os.WriteFile(backupPath, data, 0o600)
                fallback := DefaultConfig()
                fallback.Normalize()
                return fallback, fmt.Errorf("parse config %q (backup saved to %s): %w", path, backupPath, err)
        }
        cfg.Normalize()
        return cfg, nil
}

// Save writes cfg to path (or DefaultConfigPath when path is empty) atomically.
func Save(path string, cfg AppConfig) error {
        if strings.TrimSpace(path) == "" {
                path = DefaultConfigPath()
        }
        cfg.Normalize()

        dir := filepath.Dir(path)
        if err := os.MkdirAll(dir, 0o755); err != nil {
                return fmt.Errorf("create config directory %q: %w", dir, err)
        }

        payload, err := json.MarshalIndent(cfg, "", "  ")
        if err != nil {
                return fmt.Errorf("marshal config: %w", err)
        }
        payload = append(payload, '\n')

        tmpFile, err := os.CreateTemp(dir, "config-*.tmp")
        if err != nil {
                return fmt.Errorf("create temp config file: %w", err)
        }
        tmpPath := tmpFile.Name()
        cleanup := true
        defer func() {
                if cleanup {
                        _ = os.Remove(tmpPath)
                }
        }()

        if _, err := tmpFile.Write(payload); err != nil {
                _ = tmpFile.Close()
                return fmt.Errorf("write temp config: %w", err)
        }
        if err := tmpFile.Close(); err != nil {
                return fmt.Errorf("close temp config: %w", err)
        }

        if err := os.Rename(tmpPath, path); err != nil {
                return fmt.Errorf("replace config %q: %w", path, err)
        }
        cleanup = false
        return nil
}

// DetectRobloxStudio checks overridePath first (if non-empty) and then scans
// %LOCALAPPDATA%\Roblox\Versions\*\RobloxStudioBeta.exe sorted newest first.
func DetectRobloxStudio(overridePath string) RobloxDetection {
        var versionsRoot string
        if localAppData := os.Getenv("LOCALAPPDATA"); localAppData != "" {
                versionsRoot = filepath.Join(localAppData, "Roblox", "Versions")
        } else if home, err := os.UserHomeDir(); err == nil && home != "" {
                versionsRoot = filepath.Join(home, "AppData", "Local", "Roblox", "Versions")
        }
        return DetectRobloxStudioIn(overridePath, versionsRoot)
}

// DetectRobloxStudioIn scans overridePath first (if non-empty) and then versionsRoot.
// Exported for deterministic testing without relying on host environment paths.
func DetectRobloxStudioIn(overridePath string, versionsRoot string) RobloxDetection {
        override := strings.TrimSpace(overridePath)
        overrideTried := override != ""
        if overrideTried {
                if det, ok := inspectOverride(override); ok {
                        return det
                }
        }

        if versionsRoot != "" {
                if det, ok := scanVersionsRoot(versionsRoot); ok {
                        if overrideTried {
                                det.Message = fmt.Sprintf("Override path %q not found; %s", override, det.Message)
                        }
                        return det
                }
        }

        msg := "Roblox Studio installation not found"
        if overrideTried {
                msg = fmt.Sprintf("Roblox Studio not found at override %q or default Versions directory", override)
        }
        return RobloxDetection{
                Found:   false,
                Message: msg,
        }
}

// DefaultRobloxMCPServer builds a ready-to-use (or safely disabled) "roblox" MCP server entry
// from a RobloxDetection result so UI and MCP manager handle closed/missing Studio gracefully.
func DefaultRobloxMCPServer(det RobloxDetection) MCPServerConfig {
        if det.Found && det.MCPSupported && det.MCPExePath != "" {
                return MCPServerConfig{
                        Name:        "roblox",
                        Command:     det.MCPExePath,
                        Args:        []string{"--stdio"},
                        Enabled:     true,
                        Description: "Official Roblox Studio MCP proxy (StudioMCP.exe)",
                }
        }
        if det.Found {
                return MCPServerConfig{
                        Name:        "roblox",
                        Command:     det.ExePath,
                        Args:        []string{"--mcp"},
                        Enabled:     false,
                        Description: "Roblox Studio detected without StudioMCP.exe (disabled until StudioMCP is available)",
                }
        }
        return MCPServerConfig{
                Name:        "roblox",
                Command:     "",
                Args:        []string{},
                Enabled:     false,
                Description: "Roblox Studio not detected (disabled)",
        }
}

// EnsureDefaultRobloxServer inserts or refreshes the built-in "roblox" MCP server entry
// if none is configured yet or if the existing "roblox" entry has no command configured.
func EnsureDefaultRobloxServer(cfg *AppConfig, det RobloxDetection) {
        if cfg == nil {
                return
        }
        cfg.Normalize()
        entry := DefaultRobloxMCPServer(det)
        for i := range cfg.MCPServers {
                if strings.EqualFold(cfg.MCPServers[i].Name, "roblox") {
                        if strings.TrimSpace(cfg.MCPServers[i].Command) == "" && entry.Command != "" {
                                cfg.MCPServers[i] = entry
                        }
                        return
                }
        }
        cfg.MCPServers = append([]MCPServerConfig{entry}, cfg.MCPServers...)
}

func inspectOverride(override string) (RobloxDetection, bool) {
        clean := filepath.Clean(override)
        info, err := os.Stat(clean)
        if err != nil {
                return RobloxDetection{}, false
        }

        if !info.IsDir() {
                versionDir := filepath.Dir(clean)
                base := strings.ToLower(filepath.Base(clean))
                mcpExe := findMCPBinary(versionDir)
                if isMCPBinaryName(base) {
                        mcpExe = clean
                }
                studioExe := clean
                if isMCPBinaryName(base) {
                        if candidate := findStudioExe(versionDir); candidate != "" {
                                studioExe = candidate
                        }
                }
                mcpSupported := mcpExe != ""
                msg := fmt.Sprintf("Roblox Studio found via override at %s", studioExe)
                if mcpSupported {
                        msg = fmt.Sprintf("Roblox Studio and MCP binary (%s) detected via override", filepath.Base(mcpExe))
                } else {
                        msg = fmt.Sprintf("Roblox Studio found via override at %s, but StudioMCP binary was not found", studioExe)
                }
                return RobloxDetection{
                        Found:        true,
                        ExePath:      studioExe,
                        VersionDir:   versionDir,
                        MCPSupported: mcpSupported,
                        MCPExePath:   mcpExe,
                        Message:      msg,
                }, true
        }

        if det, ok := inspectVersionDir(clean, "override"); ok {
                return det, true
        }
        return scanVersionsRoot(clean)
}

type versionCandidate struct {
        det     RobloxDetection
        modTime time.Time
        dirName string
}

func scanVersionsRoot(root string) (RobloxDetection, bool) {
        entries, err := os.ReadDir(root)
        if err != nil {
                return RobloxDetection{}, false
        }

        var candidates []versionCandidate
        for _, entry := range entries {
                if !entry.IsDir() {
                        continue
                }
                dirPath := filepath.Join(root, entry.Name())
                det, ok := inspectVersionDir(dirPath, "auto-scan")
                if !ok {
                        continue
                }
                modTime := dirOrFileModTime(dirPath, det.ExePath)
                candidates = append(candidates, versionCandidate{
                        det:     det,
                        modTime: modTime,
                        dirName: entry.Name(),
                })
        }

        if len(candidates) == 0 {
                return RobloxDetection{}, false
        }

        sort.Slice(candidates, func(i, j int) bool {
                if !candidates[i].modTime.Equal(candidates[j].modTime) {
                        return candidates[i].modTime.After(candidates[j].modTime)
                }
                if candidates[i].det.MCPSupported != candidates[j].det.MCPSupported {
                        return candidates[i].det.MCPSupported
                }
                return candidates[i].dirName > candidates[j].dirName
        })

        return candidates[0].det, true
}

func inspectVersionDir(dirPath string, source string) (RobloxDetection, bool) {
        studioExe := findStudioExe(dirPath)
        mcpExe := findMCPBinary(dirPath)
        if studioExe == "" && mcpExe == "" {
                return RobloxDetection{}, false
        }
        exePath := studioExe
        if exePath == "" {
                exePath = mcpExe
        }
        mcpSupported := mcpExe != ""
        var msg string
        if mcpSupported {
                msg = fmt.Sprintf("Roblox Studio and %s detected (%s)", filepath.Base(mcpExe), source)
        } else {
                msg = fmt.Sprintf("Roblox Studio found (%s), but StudioMCP binary was not found", source)
        }
        return RobloxDetection{
                Found:        true,
                ExePath:      exePath,
                VersionDir:   filepath.Clean(dirPath),
                MCPSupported: mcpSupported,
                MCPExePath:   mcpExe,
                Message:      msg,
        }, true
}

func findStudioExe(dir string) string {
        names := []string{"RobloxStudioBeta.exe"}
        if runtime.GOOS != "windows" {
                names = append(names, "RobloxStudioBeta", "RobloxStudio")
        }
        return findFirstExistingFile(dir, names)
}

func findMCPBinary(dir string) string {
        names := []string{"StudioMCP.exe", "roblox-studio-mcp.exe"}
        if runtime.GOOS != "windows" {
                names = append(names, "StudioMCP", "roblox-studio-mcp")
        }
        return findFirstExistingFile(dir, names)
}

func findFirstExistingFile(dir string, candidates []string) string {
        for _, name := range candidates {
                p := filepath.Join(dir, name)
                if info, err := os.Stat(p); err == nil && !info.IsDir() {
                        return p
                }
        }
        entries, err := os.ReadDir(dir)
        if err != nil {
                return ""
        }
        for _, entry := range entries {
                if entry.IsDir() {
                        continue
                }
                for _, name := range candidates {
                        if strings.EqualFold(entry.Name(), name) {
                                return filepath.Join(dir, entry.Name())
                        }
                }
        }
        return ""
}

func isMCPBinaryName(lowerBase string) bool {
        return lowerBase == "studiomcp.exe" || lowerBase == "studiomcp" ||
                lowerBase == "roblox-studio-mcp.exe" || lowerBase == "roblox-studio-mcp"
}

func dirOrFileModTime(dirPath, exePath string) time.Time {
        var latest time.Time
        if info, err := os.Stat(dirPath); err == nil {
                latest = info.ModTime()
        }
        if exePath != "" {
                if info, err := os.Stat(exePath); err == nil && info.ModTime().After(latest) {
                        latest = info.ModTime()
                }
        }
        return latest
}
