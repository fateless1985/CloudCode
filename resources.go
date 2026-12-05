package main

import (
	"os"
	"path/filepath"
	"strings"
)

// Resource folder names resolved relative to the working directory and the
// executable. When CloudCodeDesktopOSS.exe is launched from the project root
// (the v1.0.0 layout), exeDir IS the root, so skills/, data/, frontend/,
// extension/, and build/bin/ all resolve directly next to the executable.
// The ../ climbs keep the legacy build/bin/<exe> layout working too.
var resourceSearchDirs = []string{"skills", "data", "frontend", "extension", "build/bin"}

// resolveResourceRoot returns the best project-root candidate: the directory
// that actually contains the extension/ or skills/ folders.
func resolveResourceRoot(wd, exePath string) string {
	candidates := resourceRootCandidates(wd, exePath)
	for _, root := range candidates {
		for _, dir := range resourceSearchDirs {
			if isDir(filepath.Join(root, filepath.FromSlash(dir))) {
				return root
			}
		}
	}
	if len(candidates) > 0 {
		return candidates[0]
	}
	if wd != "" {
		return wd
	}
	return "."
}

// resolveDataDir locates the bundled data/ directory (vault exports, runtime
// artifacts) next to the executable root or working directory.
func resolveDataDirWithPaths(wd, exePath string) string {
	if dir, ok := resolveResourceDirWithPaths(wd, exePath, "data"); ok {
		return dir
	}
	// Fall back to the OS config directory where the app data lives in
	// production builds.
	if cfgDir, err := os.UserConfigDir(); err == nil && cfgDir != "" {
		return filepath.Join(cfgDir, "CloudCodeDesktopOSS")
	}
	return filepath.Clean("data")
}

// resolveFrontendDir locates the bundled frontend/ directory (embedded dist
// plus source) next to the executable root or working directory.
func resolveFrontendDirWithPaths(wd, exePath string) string {
	if dir, ok := resolveResourceDirWithPaths(wd, exePath, "frontend"); ok {
		return dir
	}
	return filepath.Clean("frontend")
}

// resolveHelperBinDir locates build/bin helper binaries (cloudcode-vault
// CLI companions) relative to the executable root or working directory.
func resolveHelperBinDirWithPaths(wd, exePath string) string {
	if dir, ok := resolveResourceDirWithPaths(wd, exePath, filepath.Join("build", "bin")); ok {
		return dir
	}
	return filepath.Clean(filepath.Join("build", "bin"))
}

// resolveResourceDirWithPaths searches wd, exeDir, exeDir/.., exeDir/../.. for
// an existing directory named rel.
func resolveResourceDirWithPaths(wd, exePath, rel string) (string, bool) {
	for _, root := range resourceRootCandidates(wd, exePath) {
		candidate := filepath.Clean(filepath.Join(root, filepath.FromSlash(rel)))
		if isDir(candidate) {
			return candidate, true
		}
	}
	return "", false
}

// resourceRootCandidates lists deduplicated absolute search roots in priority
// order: working directory, executable directory, then up to two parents of
// the executable (covers the legacy build/bin layout).
func resourceRootCandidates(wd, exePath string) []string {
	var raw []string
	if strings.TrimSpace(wd) != "" {
		raw = append(raw, wd)
	}
	if strings.TrimSpace(exePath) != "" {
		exeDir := filepath.Dir(exePath)
		raw = append(raw,
			exeDir,
			filepath.Join(exeDir, ".."),
			filepath.Join(exeDir, "..", ".."),
		)
	}

	seen := make(map[string]struct{}, len(raw))
	out := make([]string, 0, len(raw))
	for _, dir := range raw {
		clean := filepath.Clean(dir)
		if abs, err := filepath.Abs(clean); err == nil {
			clean = abs
		}
		if _, dup := seen[clean]; dup {
			continue
		}
		seen[clean] = struct{}{}
		out = append(out, clean)
	}
	return out
}

func isDir(path string) bool {
	info, err := os.Stat(path)
	return err == nil && info.IsDir()
}

// appDataRoot returns the base directory for writable app data (local vault,
// checkpoints, cloud-vault cache, exports). A bundled data/ directory next to
// the executable (root-exe layout) wins; production builds keep using the OS
// config directory next to config.json.
func appDataRoot(cfgPath string) string {
	wd, _ := os.Getwd()
	exePath, _ := os.Executable()
	if dir, ok := resolveResourceDirWithPaths(wd, exePath, "data"); ok {
		return dir
	}
	if strings.TrimSpace(cfgPath) != "" {
		return filepath.Dir(cfgPath)
	}
	if cfgDir, err := os.UserConfigDir(); err == nil && cfgDir != "" {
		return filepath.Join(cfgDir, "CloudCodeDesktopOSS")
	}
	return "."
}
