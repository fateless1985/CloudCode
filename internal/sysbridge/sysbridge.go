package sysbridge

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"time"
)

var (
	allowedWebHosts = map[string]bool{
		"devforum.roblox.com": true,
		"create.roblox.com":   true,
	}
	scriptStyleRe = regexp.MustCompile(`(?is)<(script|style|noscript)[^>]*>.*?</(script|style|noscript)>`)
	htmlTagRe     = regexp.MustCompile(`(?s)<[^>]+>`)
	multiSpaceRe  = regexp.MustCompile(`[ \t\r\f\v]+`)
	multiNewline  = regexp.MustCompile(`\n{3,}`)
)

// WebFetchResult holds clean plain text extracted from an allowlisted Roblox documentation page.
type WebFetchResult struct {
	URL       string `json:"url"`
	Status    int    `json:"status"`
	Truncated bool   `json:"truncated"`
	Content   string `json:"content"`
}

// BlenderConvertResult describes the result of converting a .glb into a real .blend or .fbx file.
type BlenderConvertResult struct {
	OK             bool   `json:"ok"`
	BlenderMissing bool   `json:"blenderMissing,omitempty"`
	BlenderPath    string `json:"blenderPath,omitempty"`
	Format         string `json:"format"`
	OutputPath     string `json:"outputPath,omitempty"`
	SizeBytes      int64  `json:"sizeBytes,omitempty"`
	Message        string `json:"message"`
}

// ValidateRobloxDocURL strictly allows only HTTPS URLs on devforum.roblox.com or create.roblox.com.
func ValidateRobloxDocURL(raw string) (*url.URL, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, errors.New("url is required")
	}
	u, err := url.Parse(trimmed)
	if err != nil {
		return nil, fmt.Errorf("invalid url: %w", err)
	}
	if u.Scheme != "https" {
		return nil, errors.New("only https URLs are allowed")
	}
	host := strings.ToLower(u.Hostname())
	if !allowedWebHosts[host] {
		return nil, fmt.Errorf("host %q is not in allowlist (allowed: devforum.roblox.com, create.roblox.com)", host)
	}
	return u, nil
}

// FetchRobloxDoc fetches an allowlisted Roblox DevForum or Creator Docs page and returns clean readable text.
func FetchRobloxDoc(ctx context.Context, rawURL string, maxChars int) (WebFetchResult, error) {
	if _, err := ValidateRobloxDocURL(rawURL); err != nil {
		return WebFetchResult{}, err
	}
	if maxChars <= 0 {
		maxChars = 14000
	} else if maxChars > 40000 {
		maxChars = 40000
	}

	client := &http.Client{
		Timeout: 20 * time.Second,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 5 {
				return errors.New("too many redirects")
			}
			if _, err := ValidateRobloxDocURL(req.URL.String()); err != nil {
				return fmt.Errorf("blocked redirect: %w", err)
			}
			return nil
		},
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return WebFetchResult{}, err
	}
	req.Header.Set("User-Agent", "CloudCode-Desktop-OSS/1.0")
	req.Header.Set("Accept", "text/html,application/json,text/plain")

	resp, err := client.Do(req)
	if err != nil {
		return WebFetchResult{}, err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 2*1024*1024))
	if err != nil {
		return WebFetchResult{}, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return WebFetchResult{URL: resp.Request.URL.String(), Status: resp.StatusCode}, fmt.Errorf("HTTP %d from %s", resp.StatusCode, rawURL)
	}

	text := stripHTML(string(body))
	truncated := false
	text, truncated = truncateRunes(text, maxChars)
	return WebFetchResult{
		URL:       resp.Request.URL.String(),
		Status:    resp.StatusCode,
		Truncated: truncated,
		Content:   text,
	}, nil
}

func stripHTML(raw string) string {
	cleaned := scriptStyleRe.ReplaceAllString(raw, "\n")
	cleaned = htmlTagRe.ReplaceAllString(cleaned, "\n")
	cleaned = html.UnescapeString(cleaned)
	lines := strings.Split(cleaned, "\n")
	out := make([]string, 0, len(lines))
	for _, line := range lines {
		line = strings.TrimSpace(multiSpaceRe.ReplaceAllString(line, " "))
		if line != "" {
			out = append(out, line)
		}
	}
	joined := strings.Join(out, "\n")
	return strings.TrimSpace(multiNewline.ReplaceAllString(joined, "\n\n"))
}

// DetectBlender locates a local Blender executable via override, PATH, Program Files, or Downloads.
func DetectBlender(overridePath string) string {
	if trimmed := strings.TrimSpace(overridePath); trimmed != "" {
		if info, err := os.Stat(trimmed); err == nil && !info.IsDir() {
			return trimmed
		}
	}
	if p, err := exec.LookPath("blender"); err == nil && p != "" {
		return p
	}
	if runtime.GOOS == "windows" {
		candidates := []string{}
		if pf := os.Getenv("ProgramFiles"); pf != "" {
			matches, _ := filepath.Glob(filepath.Join(pf, "Blender Foundation", "Blender*", "blender.exe"))
			candidates = append(candidates, matches...)
		}
		if home, err := os.UserHomeDir(); err == nil && home != "" {
			matches, _ := filepath.Glob(filepath.Join(home, "Downloads", "*blender*", "blender.exe"))
			candidates = append(candidates, matches...)
			matches2, _ := filepath.Glob(filepath.Join(home, "Downloads", "*Blender*", "*", "blender.exe"))
			candidates = append(candidates, matches2...)
		}
		sort.Slice(candidates, func(i, j int) bool {
			return compareBlenderPathVersion(candidates[i], candidates[j]) < 0
		})
		for i := len(candidates) - 1; i >= 0; i-- {
			if info, err := os.Stat(candidates[i]); err == nil && !info.IsDir() {
				return candidates[i]
			}
		}
	}
	return ""
}

var blenderVerRe = regexp.MustCompile(`(\d+)\.(\d+)(?:\.(\d+))?`)

func extractBlenderSemver(p string) (int, int, int, bool) {
	m := blenderVerRe.FindStringSubmatch(p)
	if len(m) < 3 {
		return 0, 0, 0, false
	}
	maj, _ := strconv.Atoi(m[1])
	min, _ := strconv.Atoi(m[2])
	pat := 0
	if len(m) >= 4 && m[3] != "" {
		pat, _ = strconv.Atoi(m[3])
	}
	return maj, min, pat, true
}

func compareBlenderPathVersion(a, b string) int {
	aMaj, aMin, aPat, aOK := extractBlenderSemver(a)
	bMaj, bMin, bPat, bOK := extractBlenderSemver(b)
	if aOK && bOK {
		if aMaj != bMaj {
			if aMaj < bMaj {
				return -1
			}
			return 1
		}
		if aMin != bMin {
			if aMin < bMin {
				return -1
			}
			return 1
		}
		if aPat != bPat {
			if aPat < bPat {
				return -1
			}
			return 1
		}
	}
	return strings.Compare(strings.ToLower(a), strings.ToLower(b))
}

// ConvertGLBWithBlender converts a .glb file (or base64 payload) into a genuine binary .blend or .fbx file.
func ConvertGLBWithBlender(ctx context.Context, blenderOverride, inputPath, glbBase64, format, filename, outDir string) (BlenderConvertResult, error) {
	fmtLower := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(format), "."))
	if fmtLower != "blend" && fmtLower != "fbx" {
		return BlenderConvertResult{}, fmt.Errorf("unsupported target format %q (use 'blend' or 'fbx')", format)
	}

	blenderExe := DetectBlender(blenderOverride)
	if blenderExe == "" {
		return BlenderConvertResult{
			OK:             false,
			BlenderMissing: true,
			Format:         fmtLower,
			Message:        "Blender executable not found on this machine. Install Blender or set Blender Path in Settings; 3D Studio still exports GLB/OBJ/STL without Blender.",
		}, nil
	}

	if strings.TrimSpace(outDir) == "" {
		if cfgDir, err := os.UserConfigDir(); err == nil && cfgDir != "" {
			outDir = filepath.Join(cfgDir, "CloudCodeDesktopOSS", "exports")
		} else {
			outDir = filepath.Join(".", "exports")
		}
	}
	if err := os.MkdirAll(outDir, 0o755); err != nil {
		return BlenderConvertResult{}, err
	}

	tmpDir, err := os.MkdirTemp("", "cloudcode-blender-*")
	if err != nil {
		return BlenderConvertResult{}, err
	}
	defer os.RemoveAll(tmpDir)

	srcGLB := strings.TrimSpace(inputPath)
	if srcGLB == "" {
		rawB64 := strings.TrimSpace(glbBase64)
		if idx := strings.Index(rawB64, ","); idx >= 0 && strings.Contains(rawB64[:idx], "base64") {
			rawB64 = rawB64[idx+1:]
		}
		if rawB64 == "" {
			return BlenderConvertResult{}, errors.New("either inputPath or glbBase64 is required")
		}
		decoded, err := base64.StdEncoding.DecodeString(rawB64)
		if err != nil {
			return BlenderConvertResult{}, fmt.Errorf("decode glbBase64: %w", err)
		}
		srcGLB = filepath.Join(tmpDir, "input.glb")
		if err := os.WriteFile(srcGLB, decoded, 0o644); err != nil {
			return BlenderConvertResult{}, err
		}
	}

	baseName := sanitizeStem(filename)
	if baseName == "" {
		baseName = fmt.Sprintf("studio3d_%d", time.Now().Unix())
	}
	outPath := filepath.Join(outDir, baseName+"."+fmtLower)
	// Write into tmpDir first so a stale file at outPath can never be reported as a fresh conversion.
	tmpOutPath := filepath.Join(tmpDir, baseName+"."+fmtLower)

	pyScript := filepath.Join(tmpDir, "convert.py")
	scriptBody := `import sys, bpy
argv = sys.argv[sys.argv.index("--") + 1:]
src, dst, fmt = argv[0], argv[1], argv[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
if fmt == "blend":
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=dst)
elif fmt == "fbx":
    bpy.ops.export_scene.fbx(filepath=dst, path_mode='COPY', embed_textures=True)
`
	if err := os.WriteFile(pyScript, []byte(scriptBody), 0o644); err != nil {
		return BlenderConvertResult{}, err
	}

	runCtx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	cmd := exec.CommandContext(runCtx, blenderExe, "--background", "--factory-startup", "--python", pyScript, "--", srcGLB, tmpOutPath, fmtLower)
	output, runErr := cmd.CombinedOutput()
	if runErr != nil {
		return BlenderConvertResult{}, fmt.Errorf("blender conversion failed: %v (%s)", runErr, truncateTail(string(output), 500))
	}

	tmpInfo, statErr := os.Stat(tmpOutPath)
	if statErr != nil || tmpInfo.Size() == 0 {
		return BlenderConvertResult{}, fmt.Errorf("blender finished without writing %s", outPath)
	}
	if err := os.Remove(outPath); err != nil && !errors.Is(err, os.ErrNotExist) {
		return BlenderConvertResult{}, fmt.Errorf("replace existing output %s: %w", outPath, err)
	}
	if err := os.Rename(tmpOutPath, outPath); err != nil {
		data, readErr := os.ReadFile(tmpOutPath)
		if readErr != nil {
			return BlenderConvertResult{}, err
		}
		if writeErr := os.WriteFile(outPath, data, 0o644); writeErr != nil {
			return BlenderConvertResult{}, writeErr
		}
	}
	info, statErr := os.Stat(outPath)
	if statErr != nil || info.Size() == 0 {
		return BlenderConvertResult{}, fmt.Errorf("blender finished without writing %s", outPath)
	}

	return BlenderConvertResult{
		OK:          true,
		BlenderPath: blenderExe,
		Format:      fmtLower,
		OutputPath:  outPath,
		SizeBytes:   info.Size(),
		Message:     fmt.Sprintf("Converted to %s (%d bytes)", outPath, info.Size()),
	}, nil
}

func truncateRunes(s string, maxRunes int) (string, bool) {
	if maxRunes <= 0 {
		return s, false
	}
	count := 0
	for idx := range s {
		if count == maxRunes {
			return s[:idx], true
		}
		count++
	}
	return s, false
}

func sanitizeStem(name string) string {
	trimmed := strings.TrimSpace(name)
	base := filepath.Base(trimmed)
	stem := strings.TrimSuffix(base, filepath.Ext(base))
	var b strings.Builder
	for _, r := range stem {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' {
			b.WriteRune(r)
		}
	}
	return strings.Trim(b.String(), "-_")
}

func truncateTail(s string, max int) string {
	s = strings.TrimSpace(s)
	runes := []rune(s)
	if len(runes) <= max {
		return s
	}
	return string(runes[len(runes)-max:])
}
