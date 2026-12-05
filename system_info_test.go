package main

import (
	"path/filepath"
	"testing"

	"github.com/cloudcode-oss/cloudcode-desktop/internal/config"
)

func TestEvaluateLowSpec(t *testing.T) {
	if low, _ := evaluateLowSpec(16384, 8192, 12); low {
		t.Fatalf("expected 16GB/12-core machine not to be flagged as low-spec")
	}
	if low, reason := evaluateLowSpec(8192, 4096, 8); !low || reason == "" {
		t.Fatalf("expected 8GB machine to be flagged as low-spec, got low=%v reason=%q", low, reason)
	}
	if low, reason := evaluateLowSpec(16384, 6000, 4); !low || reason == "" {
		t.Fatalf("expected 4-core machine to be flagged as low-spec, got low=%v reason=%q", low, reason)
	}
	if low, reason := evaluateLowSpec(16384, 1500, 8); !low || reason == "" {
		t.Fatalf("expected machine with 1.5GB free RAM to be flagged as low-spec, got low=%v reason=%q", low, reason)
	}
}

func TestSystemHardwareInfoLive(t *testing.T) {
	app := NewApp()
	info := app.GetSystemHardwareInfo()
	if info.CPUCores <= 0 {
		t.Fatalf("expected positive CPUCores, got %d", info.CPUCores)
	}
	if info.TotalRAMMB == 0 {
		t.Fatalf("expected non-zero TotalRAMMB on Windows, got 0")
	}
}

func TestPotatoConfigRoundTrip(t *testing.T) {
	cfgPath := filepath.Join(t.TempDir(), "config.json")
	cfg := config.DefaultConfig()
	cfg.PotatoMode = true
	cfg.PotatoPromptDismissed = true
	if err := config.Save(cfgPath, cfg); err != nil {
		t.Fatalf("save config: %v", err)
	}
	loaded, err := config.Load(cfgPath)
	if err != nil {
		t.Fatalf("load config: %v", err)
	}
	if !loaded.PotatoMode || !loaded.PotatoPromptDismissed {
		t.Fatalf("expected potato flags persisted, got %+v", loaded)
	}
}
