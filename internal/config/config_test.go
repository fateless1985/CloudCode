package config

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestDefaultConfigAndNormalize(t *testing.T) {
	if DefaultLanguage != "en" {
		t.Fatalf("expected DefaultLanguage \"en\", got %q", DefaultLanguage)
	}
	if DefaultTheme != "liquid-glass" {
		t.Fatalf("expected DefaultTheme \"liquid-glass\", got %q", DefaultTheme)
	}

	cfg := DefaultConfig()
	if cfg.Host != "127.0.0.1" {
		t.Fatalf("expected default host 127.0.0.1, got %q", cfg.Host)
	}
	if cfg.Port != 17615 {
		t.Fatalf("expected default port 17615, got %d", cfg.Port)
	}
	if !cfg.AutoStartBridge {
		t.Fatalf("expected autoStartBridge true by default")
	}
	if cfg.Language != "en" {
		t.Fatalf("expected default language en, got %q", cfg.Language)
	}
	if cfg.Theme != "liquid-glass" {
		t.Fatalf("expected default theme liquid-glass, got %q", cfg.Theme)
	}
	if cfg.MCPServers == nil {
		t.Fatalf("expected non-nil MCPServers slice")
	}

	for _, lang := range []string{"", "tr", "TR", "FR", "en"} {
		custom := AppConfig{Port: -5, Language: lang, Theme: "unknown-theme"}
		custom.Normalize()
		if custom.Host != "127.0.0.1" || custom.Port != 17615 || custom.Language != "en" || custom.Theme != "liquid-glass" {
			t.Fatalf("Normalize did not restore defaults for lang %q: %+v", lang, custom)
		}
	}

	validCases := []struct {
		in   string
		want string
	}{
		{"liquid-glass", "liquid-glass"},
		{"cloud-sky", "cloud-sky"},
		{"cloud-dark", "cloud-dark"},
		{"midnight-oled", "midnight-oled"},
		{" Cloud-Sky ", "cloud-sky"},
		{"MIDNIGHT-OLED", "midnight-oled"},
		{"", "liquid-glass"},
		{"   ", "liquid-glass"},
		{"dark-purple", "liquid-glass"},
	}
	for _, tc := range validCases {
		c := AppConfig{Theme: tc.in, Language: "tr"}
		c.Normalize()
		if c.Theme != tc.want {
			t.Fatalf("Normalize theme(%q) = %q, want %q", tc.in, c.Theme, tc.want)
		}
		if c.Language != "en" {
			t.Fatalf("Normalize language(%q) = %q, want \"en\"", tc.in, c.Language)
		}
	}
}

func TestConfigLoadSaveRoundTrip(t *testing.T) {
	dir := t.TempDir()
	cfgPath := filepath.Join(dir, "nested", "config.json")

	// Missing file returns defaults with nil error.
	missingCfg, err := Load(cfgPath)
	if err != nil {
		t.Fatalf("Load missing file returned unexpected error: %v", err)
	}
	if missingCfg.Port != 17615 || missingCfg.Language != "en" || missingCfg.Theme != "liquid-glass" {
		t.Fatalf("expected default config on missing file, got %+v", missingCfg)
	}

	// Legacy config file without theme and with language="tr" normalizes to liquid-glass + en.
	if err := os.MkdirAll(filepath.Dir(cfgPath), 0o755); err != nil {
		t.Fatal(err)
	}
	legacyJSON := []byte("{\n  \"host\": \"127.0.0.1\",\n  \"port\": 17615,\n  \"language\": \"tr\"\n}\n")
	if err := os.WriteFile(cfgPath, legacyJSON, 0o600); err != nil {
		t.Fatalf("write legacy config: %v", err)
	}
	legacyCfg, err := Load(cfgPath)
	if err != nil {
		t.Fatalf("Load legacy config failed: %v", err)
	}
	if legacyCfg.Language != "en" || legacyCfg.Theme != "liquid-glass" {
		t.Fatalf("legacy config normalization mismatch: got %+v", legacyCfg)
	}

	for _, theme := range []string{"liquid-glass", "cloud-sky", "cloud-dark", "midnight-oled"} {
		want := AppConfig{
			Host:             "127.0.0.1",
			Port:             17613,
			AutoStartBridge:  false,
			Language:         "tr",
			Theme:            theme,
			RobloxStudioPath: `C:\Roblox\RobloxStudioBeta.exe`,
			SkillsDir:        filepath.Join(dir, "skills"),
			MCPServers: []MCPServerConfig{
				{
					Name:        "roblox",
					Command:     `C:\Roblox\StudioMCP.exe`,
					Args:        []string{"--stdio"},
					Enabled:     true,
					Description: "Roblox MCP",
				},
			},
		}

		if err := Save(cfgPath, want); err != nil {
			t.Fatalf("Save failed for theme %q: %v", theme, err)
		}

		got, err := Load(cfgPath)
		if err != nil {
			t.Fatalf("Load after Save failed for theme %q: %v", theme, err)
		}
		if got.Port != want.Port || got.AutoStartBridge != want.AutoStartBridge || got.Language != "en" || got.Theme != theme {
			t.Fatalf("round-trip mismatch for theme %q: got %+v, want theme=%q lang=en", theme, got, theme)
		}
		if got.RobloxStudioPath != want.RobloxStudioPath || got.SkillsDir != want.SkillsDir {
			t.Fatalf("path mismatch: got %+v, want %+v", got, want)
		}
		if len(got.MCPServers) != 1 || got.MCPServers[0].Name != "roblox" || len(got.MCPServers[0].Args) != 1 {
			t.Fatalf("MCPServers mismatch: %+v", got.MCPServers)
		}
	}

	// Corrupt JSON returns error and safe defaults.
	if err := os.WriteFile(cfgPath, []byte("{bad-json"), 0o600); err != nil {
		t.Fatalf("write corrupt config: %v", err)
	}
	corruptCfg, err := Load(cfgPath)
	if err == nil {
		t.Fatalf("expected error loading corrupt JSON")
	}
	if corruptCfg.Port != 17615 || corruptCfg.Language != "en" || corruptCfg.Theme != "liquid-glass" {
		t.Fatalf("expected fallback defaults on corrupt JSON, got %+v", corruptCfg)
	}
}

func TestResolveSkillsDir(t *testing.T) {
	abs := filepath.Join(t.TempDir(), "custom-skills")
	if got := ResolveSkillsDir(abs); got != filepath.Clean(abs) {
		t.Fatalf("expected %q, got %q", abs, got)
	}

	tmp := t.TempDir()
	skillsSub := filepath.Join(tmp, "skills")
	if err := os.MkdirAll(skillsSub, 0o755); err != nil {
		t.Fatal(err)
	}
	prevWD, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = os.Chdir(prevWD) }()
	if err := os.Chdir(tmp); err != nil {
		t.Fatal(err)
	}

	if got := ResolveSkillsDir("./skills"); got != skillsSub {
		t.Fatalf("expected %q, got %q", skillsSub, got)
	}
	if got := ResolveSkillsDir(""); got != skillsSub {
		t.Fatalf("expected empty ResolveSkillsDir to resolve to %q, got %q", skillsSub, got)
	}

	// Simulate launching build/bin/CloudCodeDesktopOSS.exe when skills/ lives at repo root.
	simRoot := t.TempDir()
	rootSkills := filepath.Join(simRoot, "skills")
	binDir := filepath.Join(simRoot, "build", "bin")
	if err := os.MkdirAll(rootSkills, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(binDir, 0o755); err != nil {
		t.Fatal(err)
	}
	fakeExe := filepath.Join(binDir, "CloudCodeDesktopOSS.exe")

	if got := resolveSkillsDirWithPaths("./skills", binDir, fakeExe); got != rootSkills {
		t.Fatalf("expected exeDir/../../skills %q, got %q", rootSkills, got)
	}
	if got := resolveSkillsDirWithPaths("", binDir, fakeExe); got != rootSkills {
		t.Fatalf("expected empty configured path to resolve to %q, got %q", rootSkills, got)
	}

	// Also verify exeDir/../rel and exeDir/rel resolution.
	oneUpExe := filepath.Join(simRoot, "build", "CloudCodeDesktopOSS.exe")
	if got := resolveSkillsDirWithPaths("./skills", binDir, oneUpExe); got != rootSkills {
		t.Fatalf("expected exeDir/../skills %q, got %q", rootSkills, got)
	}
	sameDirExe := filepath.Join(simRoot, "CloudCodeDesktopOSS.exe")
	if got := resolveSkillsDirWithPaths("./skills", binDir, sameDirExe); got != rootSkills {
		t.Fatalf("expected exeDir/skills %q, got %q", rootSkills, got)
	}

	// Working directory match takes precedence over executable parent directories.
	wdSkills := filepath.Join(binDir, "skills")
	if err := os.MkdirAll(wdSkills, 0o755); err != nil {
		t.Fatal(err)
	}
	if got := resolveSkillsDirWithPaths("./skills", binDir, fakeExe); got != wdSkills {
		t.Fatalf("expected wd/skills %q to take precedence, got %q", wdSkills, got)
	}
}

func TestDetectRobloxStudioInAndOverride(t *testing.T) {
	root := t.TempDir()
	versionsDir := filepath.Join(root, "Versions")

	// Player-only dir must be ignored.
	playerDir := filepath.Join(versionsDir, "version-player")
	if err := os.MkdirAll(playerDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(playerDir, "RobloxPlayerBeta.exe"), []byte("player"), 0o600); err != nil {
		t.Fatal(err)
	}

	// Older Studio dir without StudioMCP.exe.
	olderDir := filepath.Join(versionsDir, "version-older")
	if err := os.MkdirAll(olderDir, 0o755); err != nil {
		t.Fatal(err)
	}
	olderExe := filepath.Join(olderDir, "RobloxStudioBeta.exe")
	if err := os.WriteFile(olderExe, []byte("studio-old"), 0o600); err != nil {
		t.Fatal(err)
	}
	oldTime := time.Now().Add(-48 * time.Hour)
	_ = os.Chtimes(olderExe, oldTime, oldTime)
	_ = os.Chtimes(olderDir, oldTime, oldTime)

	// Newer Studio dir with StudioMCP.exe.
	newerDir := filepath.Join(versionsDir, "version-newer")
	if err := os.MkdirAll(newerDir, 0o755); err != nil {
		t.Fatal(err)
	}
	newerExe := filepath.Join(newerDir, "RobloxStudioBeta.exe")
	newerMCP := filepath.Join(newerDir, "StudioMCP.exe")
	if err := os.WriteFile(newerExe, []byte("studio-new"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(newerMCP, []byte("mcp-new"), 0o600); err != nil {
		t.Fatal(err)
	}
	newTime := time.Now().Add(-1 * time.Hour)
	_ = os.Chtimes(newerExe, newTime, newTime)
	_ = os.Chtimes(newerDir, newTime, newTime)

	det := DetectRobloxStudioIn("", versionsDir)
	if !det.Found || !det.MCPSupported {
		t.Fatalf("expected newest Studio with MCP supported, got %+v", det)
	}
	if det.VersionDir != newerDir || det.ExePath != newerExe || det.MCPExePath != newerMCP {
		t.Fatalf("unexpected detection paths: %+v", det)
	}

	// Default server helper builds enabled roblox entry when StudioMCP.exe exists.
	srv := DefaultRobloxMCPServer(det)
	if srv.Name != "roblox" || !srv.Enabled || srv.Command != newerMCP {
		t.Fatalf("unexpected default MCP server: %+v", srv)
	}

	// Override pointing directly to olderExe takes priority and detects missing MCP binary.
	detOverride := DetectRobloxStudioIn(olderExe, versionsDir)
	if !detOverride.Found || detOverride.MCPSupported || detOverride.ExePath != olderExe {
		t.Fatalf("expected override detection without MCP support, got %+v", detOverride)
	}
	disabledSrv := DefaultRobloxMCPServer(detOverride)
	if disabledSrv.Enabled {
		t.Fatalf("expected disabled MCP entry when StudioMCP.exe missing: %+v", disabledSrv)
	}

	// Override pointing to a directory with StudioMCP.exe.
	detDirOverride := DetectRobloxStudioIn(newerDir, filepath.Join(root, "empty"))
	if !detDirOverride.Found || !detDirOverride.MCPSupported {
		t.Fatalf("expected dir override detection, got %+v", detDirOverride)
	}

	// Missing directory returns Found: false.
	detMissing := DetectRobloxStudioIn("", filepath.Join(root, "missing"))
	if detMissing.Found {
		t.Fatalf("expected Found=false for missing versions dir, got %+v", detMissing)
	}
	notFoundSrv := DefaultRobloxMCPServer(detMissing)
	if notFoundSrv.Enabled || notFoundSrv.Command != "" {
		t.Fatalf("expected disabled empty server entry when Studio not found: %+v", notFoundSrv)
	}
}
