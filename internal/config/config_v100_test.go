package config

import (
	"os"
	"path/filepath"
	"testing"
)

func TestNormalizeAcceptsMidnightInkTheme(t *testing.T) {
	if got := normalizeTheme("midnight-ink"); got != "midnight-ink" {
		t.Fatalf("midnight-ink should be accepted, got %q", got)
	}
	if got := normalizeTheme("Midnight-Ink"); got != "midnight-ink" {
		t.Fatalf("theme should be case-insensitive, got %q", got)
	}
	if got := normalizeTheme("unknown-theme"); got != DefaultTheme {
		t.Fatalf("unknown theme should fall back to default, got %q", got)
	}
}

func TestNormalizeAccentColorsMigrationFromLegacy(t *testing.T) {
	// Legacy single accent seeds slot 1 when accentColors is absent.
	cfg := DefaultConfig()
	cfg.AccentColor = "#e0443e"
	cfg.Normalize()
	if len(cfg.AccentColors) != 3 {
		t.Fatalf("accent palette must always have 3 slots, got %v", cfg.AccentColors)
	}
	if cfg.AccentColors[0] != "#e0443e" || cfg.AccentColors[1] != "" || cfg.AccentColors[2] != "" {
		t.Fatalf("legacy migration mismatch: %v", cfg.AccentColors)
	}
	if cfg.AccentColor != "#e0443e" {
		t.Fatalf("legacy field should stay synced to slot 1: %q", cfg.AccentColor)
	}

	// accentColors wins over legacy when both are present.
	cfg2 := DefaultConfig()
	cfg2.AccentColor = "#e0443e"
	cfg2.AccentColors = []string{"#34d399", "#2dd4bf", "#f2c14e"}
	cfg2.Normalize()
	if cfg2.AccentColors[0] != "#34d399" {
		t.Fatalf("accentColors should win over legacy, got %v", cfg2.AccentColors)
	}

	// Invalid values normalize to empty slots, palette stays size 3.
	cfg3 := DefaultConfig()
	cfg3.AccentColors = []string{"nope", "#2dd4bf", "zzz", "#extra"}
	cfg3.Normalize()
	if cfg3.AccentColors[0] != "" || cfg3.AccentColors[1] != "#2dd4bf" || cfg3.AccentColors[2] != "" {
		t.Fatalf("invalid accents should normalize to empty: %v", cfg3.AccentColors)
	}
	if len(cfg3.AccentColors) != 3 {
		t.Fatalf("palette must be clamped to 3 slots, got %v", cfg3.AccentColors)
	}
}

func TestXmasSnowDefaultsOnAndRoundTrips(t *testing.T) {
	cfg := DefaultConfig()
	cfg.Normalize()
	if !cfg.WantsSnow() {
		t.Fatalf("missing xmasSnow should default to ON")
	}

	dir := t.TempDir()
	path := filepath.Join(dir, "config.json")
	snowOff := false
	cfg.XmasSnow = &snowOff
	if err := Save(path, cfg); err != nil {
		t.Fatalf("save: %v", err)
	}
	loaded, err := Load(path)
	if err != nil {
		t.Fatalf("load: %v", err)
	}
	if loaded.XmasSnow == nil || *loaded.XmasSnow {
		t.Fatalf("xmasSnow=false should round-trip, got %+v", loaded.XmasSnow)
	}
	if loaded.WantsSnow() {
		t.Fatalf("WantsSnow should be false")
	}
}

func TestCloudConnectPortDefaults(t *testing.T) {
	cfg := DefaultConfig()
	cfg.Normalize()
	if cfg.CloudConnectPort != DefaultCloudConnectPort {
		t.Fatalf("cloudConnectPort default mismatch: %d", cfg.CloudConnectPort)
	}
	if cfg.CloudConnectEnabled {
		t.Fatalf("cloudConnect should default to disabled")
	}

	cfg.CloudConnectPort = -5
	cfg.Normalize()
	if cfg.CloudConnectPort != DefaultCloudConnectPort {
		t.Fatalf("invalid cloudConnectPort should reset to default, got %d", cfg.CloudConnectPort)
	}
	cfg.CloudConnectPort = 99999
	cfg.Normalize()
	if cfg.CloudConnectPort != DefaultCloudConnectPort {
		t.Fatalf("out-of-range cloudConnectPort should reset to default, got %d", cfg.CloudConnectPort)
	}
}

func TestAppearanceSnapshotIsSanitized(t *testing.T) {
	cfg := DefaultConfig()
	cfg.Theme = "midnight-ink"
	cfg.GlassMode = "reflective"
	cfg.AccentColors = []string{"#ffffff", "#a1a1a6"}
	snowOff := false
	cfg.XmasSnow = &snowOff
	cfg.Normalize()

	ap := cfg.Appearance()
	if ap.Theme != "midnight-ink" || ap.GlassMode != "reflective" {
		t.Fatalf("unexpected appearance: %+v", ap)
	}
	if len(ap.AccentColors) != 3 || ap.AccentColors[0] != "#ffffff" || ap.AccentColors[2] != "" {
		t.Fatalf("appearance palette should always pad to 3 slots: %v", ap.AccentColors)
	}
	if ap.XmasSnow {
		t.Fatalf("appearance snow flag mismatch: %+v", ap.XmasSnow)
	}
}

func TestLegacyConfigFileMigratesCleanly(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "config.json")
	legacy := `{
		"host": "127.0.0.1",
		"port": 17615,
		"autoStartBridge": true,
		"language": "en",
		"theme": "xmas",
		"accentColor": "#f2c14e",
		"glassMode": "pearl"
	}`
	if err := os.WriteFile(path, []byte(legacy), 0o644); err != nil {
		t.Fatalf("write legacy config: %v", err)
	}
	cfg, err := Load(path)
	if err != nil {
		t.Fatalf("load legacy config: %v", err)
	}
	if cfg.AccentColors[0] != "#f2c14e" {
		t.Fatalf("legacy accent should migrate into the 3-slot palette, got %v", cfg.AccentColors)
	}
	if cfg.CloudConnectPort != DefaultCloudConnectPort {
		t.Fatalf("missing cloudConnectPort should default, got %d", cfg.CloudConnectPort)
	}
	if !cfg.WantsSnow() {
		t.Fatalf("missing xmasSnow should default to ON")
	}
	if cfg.Theme != "xmas" || cfg.GlassMode != "pearl" {
		t.Fatalf("theme/glass should survive migration: %q %q", cfg.Theme, cfg.GlassMode)
	}
}

func TestWallpaperAndGlassTintPersistAndNormalize(t *testing.T) {
	cfg := DefaultConfig()
	cfg.Wallpaper = "aurora"
	cfg.GlassTint = "clear"
	cfg.Normalize()
	if cfg.Wallpaper != "aurora" || cfg.GlassTint != "clear" {
		t.Fatalf("valid wallpaper/glass tint should survive normalize: %q %q", cfg.Wallpaper, cfg.GlassTint)
	}

	cfg.Wallpaper = "not-a-wallpaper"
	cfg.GlassTint = "somehow"
	cfg.Normalize()
	if cfg.Wallpaper != DefaultWallpaper {
		t.Fatalf("invalid wallpaper should reset to default, got %q", cfg.Wallpaper)
	}
	if cfg.GlassTint != DefaultGlassTint {
		t.Fatalf("invalid glass tint should reset to default, got %q", cfg.GlassTint)
	}

	ap := cfg.Appearance()
	if ap.Wallpaper != DefaultWallpaper || ap.GlassTint != DefaultGlassTint {
		t.Fatalf("appearance snapshot should carry wallpaper/glass tint: %+v", ap)
	}

	// Round-trip through disk so the keys persist exactly as the frontend writes them.
	dir := t.TempDir()
	path := filepath.Join(dir, "config.json")
	cfg.Wallpaper = "silk"
	cfg.GlassTint = "clear"
	if err := Save(path, cfg); err != nil {
		t.Fatalf("save config: %v", err)
	}
	loaded, err := Load(path)
	if err != nil {
		t.Fatalf("load config: %v", err)
	}
	if loaded.Wallpaper != "silk" || loaded.GlassTint != "clear" {
		t.Fatalf("wallpaper/glass tint should round-trip, got %q %q", loaded.Wallpaper, loaded.GlassTint)
	}
}
