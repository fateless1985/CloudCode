package main

import (
	"fmt"
	"runtime"
	"runtime/debug"
	"strings"
)

// SystemHardwareInfo reports lightweight local hardware specs so the desktop UI
// can offer Potato Mode automatically on low-RAM / low-CPU machines.
type SystemHardwareInfo struct {
	TotalRAMMB uint64 `json:"totalRamMB"`
	AvailRAMMB uint64 `json:"availRamMB"`
	CPUCores   int    `json:"cpuCores"`
	LowSpec    bool   `json:"lowSpec"`
	Reason     string `json:"reason"`
}

const (
	lowSpecTotalRAMMBThreshold = 8192 // <= 8 GB total RAM
	lowSpecAvailRAMMBThreshold = 2048 // <= 2 GB currently available RAM
	lowSpecCPUCoresThreshold   = 4    // <= 4 logical CPU cores
)

// evaluateLowSpec determines whether the machine qualifies for a Potato Mode recommendation.
func evaluateLowSpec(totalRAMMB, availRAMMB uint64, cpuCores int) (bool, string) {
	var reasons []string
	if totalRAMMB > 0 && totalRAMMB <= lowSpecTotalRAMMBThreshold {
		reasons = append(reasons, fmt.Sprintf("%.1f GB total RAM", float64(totalRAMMB)/1024.0))
	}
	if cpuCores > 0 && cpuCores <= lowSpecCPUCoresThreshold {
		reasons = append(reasons, fmt.Sprintf("%d CPU threads", cpuCores))
	}
	if availRAMMB > 0 && availRAMMB <= lowSpecAvailRAMMBThreshold {
		reasons = append(reasons, fmt.Sprintf("%.1f GB free RAM", float64(availRAMMB)/1024.0))
	}
	if len(reasons) == 0 {
		return false, ""
	}
	return true, strings.Join(reasons, ", ")
}

// GetSystemHardwareInfo returns basic RAM and CPU counts for Potato Mode detection.
func (a *App) GetSystemHardwareInfo() SystemHardwareInfo {
	totalMB, availMB := querySystemMemoryMB()
	cores := runtime.NumCPU()
	lowSpec, reason := evaluateLowSpec(totalMB, availMB, cores)
	return SystemHardwareInfo{
		TotalRAMMB: totalMB,
		AvailRAMMB: availMB,
		CPUCores:   cores,
		LowSpec:    lowSpec,
		Reason:     reason,
	}
}

// applyPotatoModeGC tightens Go's GC target when Potato Mode is active so the
// backend releases unused heap pages back to Windows more aggressively.
func applyPotatoModeGC(enabled bool) {
	if enabled {
		debug.SetGCPercent(25)
		runtime.GC()
		debug.FreeOSMemory()
	} else {
		debug.SetGCPercent(50)
	}
}
