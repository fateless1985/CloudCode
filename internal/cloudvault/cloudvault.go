package cloudvault

import (
	"bytes"
	"compress/flate"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"runtime"
	"runtime/debug"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	indexCacheVersion = 3
	defaultUserAgent  = "CloudCode-Desktop-OSS/1.0"
	maxTextBytes      = 512 * 1024       // 512 KB max inline read
	maxImageBytes     = 8 * 1024 * 1024  // 8 MB max inline image
	maxExtractBytes   = 64 * 1024 * 1024 // 64 MB max extracted asset
	downloadURLTTL    = 10 * time.Minute
)

var (
	codePattern  = regexp.MustCompile(`^[A-Za-z0-9_-]{8,96}$`)
	tokenPattern = regexp.MustCompile(`[a-z0-9çğıöşü]+`)
	allowedHosts = map[string]bool{
		"e.pcloud.link": true,
		"u.pcloud.link": true,
		"my.pcloud.com": true,
		"e.pc.cd":       true,
		"pc.cd":         true,
	}
	imageMIMEByExt = map[string]string{
		"png":  "image/png",
		"jpg":  "image/jpeg",
		"jpeg": "image/jpeg",
		"webp": "image/webp",
		"gif":  "image/gif",
		"svg":  "image/svg+xml",
	}
	textExts = map[string]bool{
		"md": true, "txt": true, "json": true, "luau": true, "lua": true,
		"py": true, "js": true, "ts": true, "css": true, "html": true,
		"xml": true, "yaml": true, "yml": true, "toml": true, "csv": true,
	}
	assetExts = map[string]bool{
		"glb": true, "gltf": true, "fbx": true, "obj": true, "blend": true,
		"rbxm": true, "rbxmx": true, "stl": true, "luau": true, "lua": true, "py": true,
	}
)

// SourceInfo summarizes one connected cloud vault source.
type SourceInfo struct {
	URL       string `json:"url,omitempty"`
	APIHost   string `json:"apiHost,omitempty"`
	Code      string `json:"code,omitempty"`
	Label     string `json:"label"`
	Kind      string `json:"kind"` // "folder", "zip", "mixed"
	FileCount int    `json:"fileCount"`
	TotalSize int64  `json:"totalSize"`
	Managed   bool   `json:"managed,omitempty"`
	Error     string `json:"error,omitempty"`
}

// Entry describes one indexed file inside a cloud vault folder or remote ZIP archive.
// Internal transport metadata is omitted from JSON so share codes and decryption keys never leak to UI/AI outputs.
type Entry struct {
	Path        string `json:"path"`
	Name        string `json:"name"`
	Ext         string `json:"ext"`
	Size        int64  `json:"size"`
	Kind        string `json:"kind"` // "pcloud_file", "zip_entry", "mega_file", or "mega_zip_entry"
	SourceLabel string `json:"sourceLabel"`
	SourceCode  string `json:"-"`
	APIHost     string `json:"-"`
	FileID      int64  `json:"-"`
	MegaKey     string `json:"-"`
	// ZIP-only range metadata
	CompSize    int64  `json:"-"`
	LocalOffset int64  `json:"-"`
	Method      uint16 `json:"-"`
}

// Status reports current Cloud Vault indexing state and sources.
type Status struct {
	ConfiguredURLs int          `json:"configuredUrls"`
	Indexed        bool         `json:"indexed"`
	Indexing       bool         `json:"indexing"`
	TotalFiles     int          `json:"totalFiles"`
	UpdatedAt      string       `json:"updatedAt,omitempty"`
	CachePath      string       `json:"cachePath"`
	ExtractDir     string       `json:"extractDir"`
	Sources        []SourceInfo `json:"sources"`
	LastError      string       `json:"lastError,omitempty"`
}

// ReadResult holds decoded text content fetched on demand from the cloud vault.
type ReadResult struct {
	Path      string `json:"path"`
	Name      string `json:"name"`
	Size      int64  `json:"size"`
	Truncated bool   `json:"truncated"`
	Content   string `json:"content"`
}

// ImageResult holds base64 image data fetched on demand from the cloud vault.
type ImageResult struct {
	Path     string `json:"path"`
	Name     string `json:"name"`
	MIME     string `json:"mimeType"`
	Size     int64  `json:"size"`
	Base64   string `json:"base64"`
}

// ExtractResult describes an on-demand file saved to the local extract cache.
type ExtractResult struct {
	Path      string `json:"path"`
	LocalPath string `json:"localPath"`
	Size      int64  `json:"size"`
	Cached    bool   `json:"cached"`
}

// RecommendResult groups top guides, reference images/icons, and 3D/script assets.
type RecommendResult struct {
	Query   string  `json:"query"`
	Topics  []string `json:"topics"`
	Guides  []Entry `json:"guides"`
	Images  []Entry `json:"images"`
	Assets  []Entry `json:"assets"`
}

type diskEntry struct {
	Path        string `json:"p"`
	Name        string `json:"n"`
	Ext         string `json:"e"`
	Size        int64  `json:"s"`
	Kind        string `json:"k"`
	SourceLabel string `json:"sl"`
	SourceCode  string `json:"sc"`
	APIHost     string `json:"ah"`
	FileID      int64  `json:"fi,omitempty"`
	MegaKey     string `json:"mk,omitempty"`
	CompSize    int64  `json:"cs,omitempty"`
	LocalOffset int64  `json:"lo,omitempty"`
	Method      uint16 `json:"m,omitempty"`
}

type cachedIndex struct {
	Version   int          `json:"v"`
	Signature string       `json:"sig"`
	UpdatedAt string       `json:"u"`
	Sources   []SourceInfo `json:"src"`
	Entries   []diskEntry  `json:"ent"`
}

func toDiskEntries(entries []Entry) []diskEntry {
	out := make([]diskEntry, len(entries))
	for i, e := range entries {
		out[i] = diskEntry{
			Path:        e.Path,
			Name:        e.Name,
			Ext:         e.Ext,
			Size:        e.Size,
			Kind:        e.Kind,
			SourceLabel: e.SourceLabel,
			SourceCode:  e.SourceCode,
			APIHost:     e.APIHost,
			FileID:      e.FileID,
			MegaKey:     e.MegaKey,
			CompSize:    e.CompSize,
			LocalOffset: e.LocalOffset,
			Method:      e.Method,
		}
	}
	return out
}

func fromDiskEntries(entries []diskEntry) []Entry {
	out := make([]Entry, len(entries))
	for i, e := range entries {
		out[i] = Entry{
			Path:        e.Path,
			Name:        e.Name,
			Ext:         e.Ext,
			Size:        e.Size,
			Kind:        e.Kind,
			SourceLabel: e.SourceLabel,
			SourceCode:  e.SourceCode,
			APIHost:     e.APIHost,
			FileID:      e.FileID,
			MegaKey:     e.MegaKey,
			CompSize:    e.CompSize,
			LocalOffset: e.LocalOffset,
			Method:      e.Method,
		}
	}
	return out
}

type cachedDownloadURL struct {
	url       string
	fileName  string
	size      int64
	expiresAt time.Time
}

// Manager coordinates zero-download indexing and on-demand streaming from multiple pCloud and MEGA.nz links.
type Manager struct {
	mu          sync.RWMutex
	indexMu     sync.Mutex
	httpClient  *http.Client
	baseAPIOver string // optional test override (e.g. httptest server URL for pCloud)
	megaAPIOver string // optional test override (e.g. httptest server URL for MEGA)
	cacheDir    string
	urls        []string
	managedKeys map[string]bool
	indexGen    uint64
	sources     []SourceInfo
	entries     []Entry
	byPathLower map[string]int
	indexed     bool
	indexing    bool
	updatedAt   string
	lastError   string
	dlCacheMu   sync.Mutex
	dlCache     map[string]cachedDownloadURL
}

// NewManager creates a Cloud Vault manager backed by cacheDir for index and file extraction caches.
func NewManager(cacheDir string, initialURLs []string) *Manager {
	if strings.TrimSpace(cacheDir) == "" {
		if cfgDir, err := os.UserConfigDir(); err == nil && cfgDir != "" {
			cacheDir = filepath.Join(cfgDir, "CloudCodeDesktopOSS", "cache")
		} else {
			cacheDir = filepath.Join(".", "cache")
		}
	}
	m := &Manager{
		httpClient: &http.Client{
			Timeout: 35 * time.Second,
		},
		cacheDir:    filepath.Clean(cacheDir),
		urls:        DedupeURLs(initialURLs),
		managedKeys: make(map[string]bool),
		sources:     []SourceInfo{},
		entries:     []Entry{},
		byPathLower: make(map[string]int),
		dlCache:     make(map[string]cachedDownloadURL),
	}
	// Best-effort instant warm load from encrypted disk cache if matching signature exists.
	_ = m.loadDiskIndex()
	return m
}

// ParsePCloudURL validates and extracts (apiHost, code) from a pCloud public link URL.
func ParsePCloudURL(raw string) (string, string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", "", errors.New("empty pCloud URL")
	}
	u, err := url.Parse(trimmed)
	if err != nil {
		return "", "", fmt.Errorf("invalid URL: %w", err)
	}
	if u.Scheme != "https" && u.Scheme != "http" {
		return "", "", fmt.Errorf("unsupported scheme %q", u.Scheme)
	}
	host := strings.ToLower(u.Hostname())
	if !allowedHosts[host] {
		return "", "", fmt.Errorf("unsupported pCloud host %q", host)
	}
	code := strings.TrimSpace(u.Query().Get("code"))
	if code == "" {
		// Support short links like https://e.pc.cd/<code>
		seg := strings.Trim(u.Path, "/")
		if seg != "" && !strings.Contains(seg, "/") {
			code = seg
		}
	}
	if !codePattern.MatchString(code) {
		return "", "", fmt.Errorf("invalid or missing pCloud share code in %q", raw)
	}
	apiHost := "api.pcloud.com"
	if strings.HasPrefix(host, "e.") {
		apiHost = "eapi.pcloud.com"
	}
	return apiHost, code, nil
}

// ParseVaultURL validates either a pCloud or MEGA.nz public link and returns
// (provider, apiHost, codeOrHandle, optionalKey, error).
func ParseVaultURL(raw string) (string, string, string, string, error) {
	if host, code, err := ParsePCloudURL(raw); err == nil {
		return "pcloud", host, code, "", nil
	}
	if handle, key, err := ParseMegaURL(raw); err == nil {
		return "mega", megaAPIHostLabel, handle, key, nil
	}
	return "", "", "", "", fmt.Errorf("unsupported Cloud Vault link (expected public pCloud or MEGA.nz URL): %q", raw)
}

// DedupeURLs validates and deduplicates pCloud and MEGA.nz public link URLs.
func DedupeURLs(urls []string) []string {
	seen := make(map[string]bool, len(urls))
	out := make([]string, 0, len(urls))
	for _, raw := range urls {
		trimmed := strings.TrimSpace(raw)
		provider, _, code, _, err := ParseVaultURL(trimmed)
		id := provider + ":" + code
		if err != nil || seen[id] {
			continue
		}
		seen[id] = true
		out = append(out, trimmed)
	}
	return out
}

func canonicalURLKey(raw string) string {
	provider, _, code, _, err := ParseVaultURL(strings.TrimSpace(raw))
	if err != nil {
		return ""
	}
	return provider + ":" + code
}

// SetURLs updates the configured public link URLs and tries to load a matching disk cache.
func (m *Manager) SetURLs(urls []string) {
	m.SetSources(nil, urls)
}

// SetSources configures built-in (managed/redacted) sources together with optional user-provided URLs.
func (m *Manager) SetSources(managedURLs, userURLs []string) {
	managedClean := DedupeURLs(managedURLs)
	managedMap := make(map[string]bool, len(managedClean))
	for _, u := range managedClean {
		if k := canonicalURLKey(u); k != "" {
			managedMap[k] = true
		}
	}
	combined := make([]string, 0, len(managedClean)+len(userURLs))
	combined = append(combined, managedClean...)
	combined = append(combined, userURLs...)
	clean := DedupeURLs(combined)

	m.mu.Lock()
	changed := !equalStringSlices(m.urls, clean)
	m.urls = clean
	m.managedKeys = managedMap
	if changed {
		m.indexGen++
		m.indexed = false
		m.sources = []SourceInfo{}
		m.entries = []Entry{}
		m.byPathLower = make(map[string]int)
		m.updatedAt = ""
		m.lastError = ""
	}
	m.mu.Unlock()
	if changed {
		_ = m.loadDiskIndex()
	}
}

// IsManagedURL reports whether raw points to one of the built-in managed packs.
func (m *Manager) IsManagedURL(raw string) bool {
	k := canonicalURLKey(raw)
	if k == "" {
		return false
	}
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.managedKeys[k]
}

// URLs returns a copy of the non-managed user-configured public link URLs.
func (m *Manager) URLs() []string {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]string, 0, len(m.urls))
	for _, u := range m.urls {
		if !m.managedKeys[canonicalURLKey(u)] {
			out = append(out, u)
		}
	}
	return out
}

func (m *Manager) indexCachePath() string {
	return filepath.Join(m.cacheDir, "cloud_vault_index.dat")
}

func (m *Manager) legacyIndexCachePath() string {
	return filepath.Join(m.cacheDir, "cloud_vault_index.json")
}

func (m *Manager) extractCacheDir() string {
	return filepath.Join(m.cacheDir, "cloud_vault_files")
}

func (m *Manager) signatureFor(urls []string) string {
	sorted := make([]string, len(urls))
	copy(sorted, urls)
	sort.Strings(sorted)
	h := sha256.Sum256([]byte(strings.Join(sorted, "\n")))
	return hex.EncodeToString(h[:])
}

const builtInVaultLabel = "CloudCode Built-in Vault"

func sanitizeSourceInfo(src SourceInfo, isManaged bool) SourceInfo {
	out := src
	if isManaged || out.Managed {
		out.Managed = true
		out.URL = ""
		out.APIHost = ""
		out.Code = ""
		out.Label = builtInVaultLabel
	}
	if out.Error != "" {
		out.Error = sanitizeErrorText(out.Error)
	}
	return out
}

// Status returns a sanitized snapshot of the Cloud Vault status.
// All built-in managed packs are aggregated into a single summary entry so
// individual pack names and counts stay hidden while custom user links remain separate.
func (m *Manager) Status() Status {
	m.mu.RLock()
	defer m.mu.RUnlock()

	var (
		hasManaged    bool
		managedFiles  int
		managedSize   int64
		managedErrs   int
		managedFirstE string
		customSources []SourceInfo
	)
	for _, s := range m.sources {
		managed := s.Managed || (s.URL != "" && m.managedKeys[canonicalURLKey(s.URL)])
		clean := sanitizeSourceInfo(s, managed)
		if managed {
			hasManaged = true
			managedFiles += clean.FileCount
			managedSize += clean.TotalSize
			if clean.Error != "" {
				managedErrs++
				if managedFirstE == "" {
					managedFirstE = clean.Error
				}
			}
			continue
		}
		customSources = append(customSources, clean)
	}

	srcs := make([]SourceInfo, 0, len(customSources)+1)
	if hasManaged {
		agg := SourceInfo{
			Label:     builtInVaultLabel,
			Kind:      "mixed",
			FileCount: managedFiles,
			TotalSize: managedSize,
			Managed:   true,
		}
		if managedErrs > 0 && managedFiles == 0 {
			agg.Error = managedFirstE
		}
		srcs = append(srcs, agg)
	}
	srcs = append(srcs, customSources...)

	return Status{
		ConfiguredURLs: len(m.urls),
		Indexed:        m.indexed,
		Indexing:       m.indexing,
		TotalFiles:     len(m.entries),
		UpdatedAt:      m.updatedAt,
		CachePath:      m.indexCachePath(),
		ExtractDir:     m.extractCacheDir(),
		Sources:        srcs,
		LastError:      sanitizeErrorText(m.lastError),
	}
}

// EnsureIndex guarantees the index is loaded (from fast disk cache or live pCloud streaming).
func (m *Manager) EnsureIndex(ctx context.Context, forceRefresh bool) (Status, error) {
	m.mu.RLock()
	already := m.indexed && !forceRefresh
	urlCount := len(m.urls)
	m.mu.RUnlock()
	if urlCount == 0 {
		return m.Status(), nil
	}
	if already {
		return m.Status(), nil
	}

	m.indexMu.Lock()
	defer m.indexMu.Unlock()

	if !forceRefresh {
		m.mu.RLock()
		if m.indexed {
			m.mu.RUnlock()
			return m.Status(), nil
		}
		m.mu.RUnlock()
		if m.loadDiskIndex() {
			return m.Status(), nil
		}
	}

	m.mu.Lock()
	urls := make([]string, len(m.urls))
	copy(urls, m.urls)
	gen := m.indexGen
	m.indexing = true
	m.lastError = ""
	m.mu.Unlock()

	defer func() {
		m.mu.Lock()
		m.indexing = false
		m.mu.Unlock()
	}()

	type sourceResult struct {
		idx     int
		info    SourceInfo
		entries []Entry
	}

	results := make([]sourceResult, len(urls))
	var wg sync.WaitGroup
	for i, rawURL := range urls {
		wg.Add(1)
		go func(idx int, u string) {
			defer wg.Done()
			info, entries := m.indexOneURL(ctx, u)
			results[idx] = sourceResult{idx: idx, info: info, entries: entries}
		}(i, rawURL)
	}
	wg.Wait()

	allSources := make([]SourceInfo, 0, len(results))
	allEntries := make([]Entry, 0, 1024)
	var errMsgs []string
	for _, r := range results {
		info := r.info
		if m.IsManagedURL(info.URL) {
			info = sanitizeSourceInfo(info, true)
		} else {
			info.Error = sanitizeErrorText(info.Error)
		}
		allSources = append(allSources, info)
		if info.Error != "" {
			errMsgs = append(errMsgs, fmt.Sprintf("%s: %s", info.Label, info.Error))
		}
		allEntries = append(allEntries, r.entries...)
	}

	lookup := make(map[string]int, len(allEntries))
	for i, e := range allEntries {
		lookup[strings.ToLower(e.Path)] = i
	}

	now := time.Now().UTC().Format(time.RFC3339)
	lastErr := strings.Join(errMsgs, "; ")

	m.mu.Lock()
	if m.indexGen != gen {
		// Sources changed while indexing was in flight; discard stale result.
		m.mu.Unlock()
		return m.Status(), nil
	}
	m.sources = allSources
	m.entries = allEntries
	m.byPathLower = lookup
	m.indexed = len(allEntries) > 0 || len(errMsgs) == 0
	m.updatedAt = now
	m.lastError = lastErr
	sig := m.signatureFor(urls)
	m.mu.Unlock()

	if len(allEntries) > 0 {
		_ = m.saveDiskIndex(cachedIndex{
			Version:   indexCacheVersion,
			Signature: sig,
			UpdatedAt: now,
			Sources:   allSources,
			Entries:   toDiskEntries(allEntries),
		})
	}

	if len(allEntries) == 0 && lastErr != "" {
		return m.Status(), errors.New(lastErr)
	}
	return m.Status(), nil
}

func (m *Manager) loadDiskIndex() bool {
	m.mu.RLock()
	urls := make([]string, len(m.urls))
	copy(urls, m.urls)
	cachePath := m.indexCachePath()
	m.mu.RUnlock()

	if len(urls) == 0 {
		return false
	}

	blob, err := os.ReadFile(cachePath)
	if err != nil {
		return false
	}
	data, err := openCacheBytes(blob)
	if err != nil {
		return false
	}
	var cached cachedIndex
	if err := json.Unmarshal(data, &cached); err != nil {
		return false
	}
	if cached.Version != indexCacheVersion || cached.Signature != m.signatureFor(urls) {
		return false
	}

	entries := fromDiskEntries(cached.Entries)
	lookup := make(map[string]int, len(entries))
	for i, e := range entries {
		lookup[strings.ToLower(e.Path)] = i
	}

	m.mu.Lock()
	m.sources = cached.Sources
	m.entries = entries
	m.byPathLower = lookup
	m.updatedAt = cached.UpdatedAt
	m.indexed = true
	m.lastError = ""
	m.mu.Unlock()

	// Release temporary JSON decode buffers back to the OS right after warm load.
	blob = nil
	data = nil
	cached = cachedIndex{}
	runtime.GC()
	debug.FreeOSMemory()
	return true
}

func (m *Manager) saveDiskIndex(idx cachedIndex) error {
	if err := os.MkdirAll(m.cacheDir, 0o755); err != nil {
		return err
	}
	raw, err := json.Marshal(idx)
	if err != nil {
		return err
	}
	sealed, err := sealCacheBytes(raw)
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(m.cacheDir, "vault-index-*.tmp")
	if err != nil {
		return err
	}
	tmpPath := tmp.Name()
	if _, err := tmp.Write(sealed); err != nil {
		_ = tmp.Close()
		_ = os.Remove(tmpPath)
		return err
	}
	if err := tmp.Close(); err != nil {
		_ = os.Remove(tmpPath)
		return err
	}
	if err := os.Rename(tmpPath, m.indexCachePath()); err != nil {
		_ = os.Remove(tmpPath)
		return err
	}
	// Clean up any legacy plaintext JSON cache from older versions.
	_ = os.Remove(m.legacyIndexCachePath())
	return nil
}

func (m *Manager) apiBaseURL(apiHost string) string {
	if m.baseAPIOver != "" {
		return strings.TrimRight(m.baseAPIOver, "/")
	}
	return "https://" + apiHost
}

func (m *Manager) httpGetJSON(ctx context.Context, rawURL string) (map[string]any, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", defaultUserAgent)
	resp, err := m.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("HTTP %d from %s", resp.StatusCode, rawURL)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 16*1024*1024))
	if err != nil {
		return nil, err
	}
	var parsed map[string]any
	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil, fmt.Errorf("decode JSON: %w", err)
	}
	if resCode, ok := toInt64(parsed["result"]); ok && resCode != 0 {
		errText, _ := parsed["error"].(string)
		if errText == "" {
			errText = fmt.Sprintf("pCloud API error %d", resCode)
		}
		return nil, errors.New(errText)
	}
	return parsed, nil
}

func (m *Manager) getDownloadURL(ctx context.Context, apiHost, code string, fileID int64, force bool) (string, error) {
	key := fmt.Sprintf("%s:%s:%d", apiHost, code, fileID)
	if !force {
		m.dlCacheMu.Lock()
		cached, ok := m.dlCache[key]
		m.dlCacheMu.Unlock()
		if ok && time.Now().Before(cached.expiresAt) && cached.url != "" {
			return cached.url, nil
		}
	}

	endpoint := fmt.Sprintf("%s/getpublinkdownload?code=%s", m.apiBaseURL(apiHost), url.QueryEscape(code))
	if fileID > 0 {
		endpoint += fmt.Sprintf("&fileid=%d", fileID)
	}
	parsed, err := m.httpGetJSON(ctx, endpoint)
	if err != nil {
		return "", err
	}
	hostsRaw, _ := parsed["hosts"].([]any)
	pathStr, _ := parsed["path"].(string)
	if len(hostsRaw) == 0 || pathStr == "" {
		return "", errors.New("pCloud getpublinkdownload returned empty hosts/path")
	}
	hostStr, _ := hostsRaw[0].(string)
	if hostStr == "" {
		return "", errors.New("pCloud getpublinkdownload returned invalid host")
	}

	var dlURL string
	if m.baseAPIOver != "" && (strings.HasPrefix(hostStr, "127.0.0.1") || strings.HasPrefix(hostStr, "localhost")) {
		dlURL = "http://" + hostStr + pathStr
	} else {
		dlURL = "https://" + hostStr + pathStr
	}

	m.dlCacheMu.Lock()
	m.dlCache[key] = cachedDownloadURL{
		url:       dlURL,
		expiresAt: time.Now().Add(downloadURLTTL),
	}
	m.dlCacheMu.Unlock()
	return dlURL, nil
}

func (m *Manager) httpRangeFetch(ctx context.Context, apiHost, code string, fileID int64, rangeHeader string) ([]byte, int64, error) {
	for attempt := 0; attempt < 2; attempt++ {
		dlURL, err := m.getDownloadURL(ctx, apiHost, code, fileID, attempt > 0)
		if err != nil {
			return nil, 0, err
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, dlURL, nil)
		if err != nil {
			return nil, 0, err
		}
		req.Header.Set("User-Agent", defaultUserAgent)
		if rangeHeader != "" {
			req.Header.Set("Range", rangeHeader)
		}
		resp, err := m.httpClient.Do(req)
		if err != nil {
			return nil, 0, err
		}
		if (resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden || resp.StatusCode == http.StatusGone) && attempt == 0 {
			_ = resp.Body.Close()
			continue
		}
		if resp.StatusCode != http.StatusPartialContent && resp.StatusCode != http.StatusOK {
			_ = resp.Body.Close()
			return nil, 0, fmt.Errorf("HTTP %d during range fetch (%s)", resp.StatusCode, rangeHeader)
		}
		data, readErr := io.ReadAll(io.LimitReader(resp.Body, maxExtractBytes+1))
		_ = resp.Body.Close()
		if readErr != nil {
			return nil, 0, readErr
		}
		totalSize := parseContentRangeTotal(resp.Header.Get("Content-Range"))
		if totalSize <= 0 && resp.ContentLength > 0 && resp.StatusCode == http.StatusOK {
			totalSize = resp.ContentLength
		}
		return data, totalSize, nil
	}
	return nil, 0, errors.New("range fetch failed after retry")
}

func parseContentRangeTotal(header string) int64 {
	// Format: "bytes 100-200/5000"
	slash := strings.LastIndex(header, "/")
	if slash < 0 || slash+1 >= len(header) {
		return 0
	}
	total, err := strconv.ParseInt(strings.TrimSpace(header[slash+1:]), 10, 64)
	if err != nil {
		return 0
	}
	return total
}

func (m *Manager) indexOneURL(ctx context.Context, rawURL string) (SourceInfo, []Entry) {
	provider, apiHost, code, megaKey, err := ParseVaultURL(rawURL)
	if err == nil && provider == "mega" {
		return m.indexMegaURL(ctx, rawURL, code, megaKey)
	}
	info := SourceInfo{
		URL:     rawURL,
		APIHost: apiHost,
		Code:    code,
		Label:   code,
	}
	if err != nil {
		info.Error = err.Error()
		return info, nil
	}

	endpoint := fmt.Sprintf("%s/showpublink?code=%s", m.apiBaseURL(apiHost), url.QueryEscape(code))
	parsed, err := m.httpGetJSON(ctx, endpoint)
	if err != nil {
		info.Error = err.Error()
		return info, nil
	}

	meta, ok := parsed["metadata"].(map[string]any)
	if !ok {
		info.Error = "showpublink response missing metadata"
		return info, nil
	}

	rootName, _ := meta["name"].(string)
	rootName = strings.TrimSpace(rootName)
	if rootName == "" {
		rootName = code
	}
	info.Label = rootName
	isFolder, _ := meta["isfolder"].(bool)

	var entries []Entry
	hasFolderFiles := false
	hasZipFiles := false

	if !isFolder {
		size, _ := toInt64(meta["size"])
		info.TotalSize = size
		if strings.HasSuffix(strings.ToLower(rootName), ".zip") {
			hasZipFiles = true
			zipPrefix := strings.TrimSuffix(rootName, path.Ext(rootName))
			zEntries, zErr := m.indexRemoteZip(ctx, apiHost, code, 0, rootName, zipPrefix)
			if zErr != nil {
				info.Error = zErr.Error()
			} else {
				entries = append(entries, zEntries...)
			}
		} else {
			fileID, _ := toInt64(meta["fileid"])
			entries = append(entries, Entry{
				Path:        rootName,
				Name:        rootName,
				Ext:         cleanExt(rootName),
				Size:        size,
				Kind:        "pcloud_file",
				SourceLabel: rootName,
				SourceCode:  code,
				APIHost:     apiHost,
				FileID:      fileID,
			})
			hasFolderFiles = true
		}
	} else {
		var walk func(node map[string]any, prefix string)
		walk = func(node map[string]any, prefix string) {
			contents, _ := node["contents"].([]any)
			for _, rawItem := range contents {
				item, ok := rawItem.(map[string]any)
				if !ok {
					continue
				}
				name, _ := item["name"].(string)
				name = strings.TrimSpace(name)
				if name == "" || strings.HasPrefix(name, ".") || name == "__MACOSX" {
					continue
				}
				rel := name
				if prefix != "" {
					rel = prefix + "/" + name
				}
				itemIsFolder, _ := item["isfolder"].(bool)
				if itemIsFolder {
					walk(item, rel)
					continue
				}

				size, _ := toInt64(item["size"])
				fileID, _ := toInt64(item["fileid"])
				info.TotalSize += size

				if strings.HasSuffix(strings.ToLower(name), ".zip") && size >= 22 {
					hasZipFiles = true
					zipStem := strings.TrimSuffix(name, path.Ext(name))
					zipPrefix := rootName + "/" + zipStem
					if prefix != "" {
						zipPrefix = rootName + "/" + prefix + "/" + zipStem
					}
					zEntries, zErr := m.indexRemoteZip(ctx, apiHost, code, fileID, rootName, zipPrefix)
					if zErr == nil && len(zEntries) > 0 {
						entries = append(entries, zEntries...)
						continue
					}
				}

				hasFolderFiles = true
				entries = append(entries, Entry{
					Path:        rootName + "/" + rel,
					Name:        name,
					Ext:         cleanExt(name),
					Size:        size,
					Kind:        "pcloud_file",
					SourceLabel: rootName,
					SourceCode:  code,
					APIHost:     apiHost,
					FileID:      fileID,
				})
			}
		}
		walk(meta, "")
	}

	switch {
	case hasFolderFiles && hasZipFiles:
		info.Kind = "mixed"
	case hasZipFiles:
		info.Kind = "zip"
	default:
		info.Kind = "folder"
	}
	info.FileCount = len(entries)
	return info, entries
}

// indexRemoteZip reads ONLY the End-Of-Central-Directory and Central Directory of a remote ZIP via HTTP Range.
func (m *Manager) indexRemoteZip(ctx context.Context, apiHost, code string, fileID int64, sourceLabel, pathPrefix string) ([]Entry, error) {
	return m.indexRemoteZipWithRange(
		ctx,
		func(start, end int64) ([]byte, int64, error) {
			hdr := "bytes=-65557"
			if start >= 0 {
				hdr = fmt.Sprintf("bytes=%d-%d", start, end)
			}
			return m.httpRangeFetch(ctx, apiHost, code, fileID, hdr)
		},
		apiHost,
		code,
		"",
		fileID,
		"zip_entry",
		sourceLabel,
		pathPrefix,
	)
}

type zipRangeFetcher func(start, end int64) ([]byte, int64, error)

func (m *Manager) indexRemoteZipWithRange(
	ctx context.Context,
	fetchRange zipRangeFetcher,
	apiHost, code, megaKey string,
	fileID int64,
	entryKind, sourceLabel, pathPrefix string,
) ([]Entry, error) {
	_ = ctx
	tailBytes, totalSize, err := fetchRange(-65557, -1)
	if err != nil {
		return nil, fmt.Errorf("fetch ZIP tail: %w", err)
	}
	if len(tailBytes) < 22 {
		return nil, errors.New("ZIP tail too small")
	}

	eocdIdx := findEOCD(tailBytes)
	if eocdIdx < 0 {
		return nil, errors.New("ZIP EOCD signature not found")
	}

	cdSize := uint64(binary.LittleEndian.Uint32(tailBytes[eocdIdx+12 : eocdIdx+16]))
	cdOffset := uint64(binary.LittleEndian.Uint32(tailBytes[eocdIdx+16 : eocdIdx+20]))
	entryCount := uint64(binary.LittleEndian.Uint16(tailBytes[eocdIdx+10 : eocdIdx+12]))

	// Handle ZIP64 archives (>4 GB or >65535 entries)
	if cdSize == 0xFFFFFFFF || cdOffset == 0xFFFFFFFF || entryCount == 0xFFFF {
		locIdx := eocdIdx - 20
		if locIdx >= 0 && binary.LittleEndian.Uint32(tailBytes[locIdx:locIdx+4]) == 0x07064b50 {
			zip64Offset := binary.LittleEndian.Uint64(tailBytes[locIdx+8 : locIdx+16])
			z64Bytes, _, zErr := fetchRange(int64(zip64Offset), int64(zip64Offset+55))
			if zErr != nil || len(z64Bytes) < 56 || binary.LittleEndian.Uint32(z64Bytes[0:4]) != 0x06064b50 {
				return nil, fmt.Errorf("read ZIP64 EOCD failed: %v", zErr)
			}
			cdSize = binary.LittleEndian.Uint64(z64Bytes[40:48])
			cdOffset = binary.LittleEndian.Uint64(z64Bytes[48:56])
		}
	}

	if cdSize == 0 {
		return []Entry{}, nil
	}
	if totalSize > 0 {
		if cdOffset >= uint64(totalSize) {
			return nil, fmt.Errorf("invalid ZIP central directory offset %d (size %d)", cdOffset, totalSize)
		}
		if cdSize > uint64(totalSize)-cdOffset {
			cdSize = uint64(totalSize) - cdOffset
		}
	}

	cdBytes, _, err := fetchRange(int64(cdOffset), int64(cdOffset+cdSize-1))
	if err != nil {
		return nil, fmt.Errorf("fetch ZIP central directory: %w", err)
	}

	return parseCentralDirectory(cdBytes, apiHost, code, megaKey, fileID, entryKind, sourceLabel, pathPrefix), nil
}

func findEOCD(buf []byte) int {
	for i := len(buf) - 22; i >= 0; i-- {
		if buf[i] == 0x50 && buf[i+1] == 0x4b && buf[i+2] == 0x05 && buf[i+3] == 0x06 {
			commentLen := int(binary.LittleEndian.Uint16(buf[i+20 : i+22]))
			if i+22+commentLen == len(buf) {
				return i
			}
		}
	}
	// Fallback without strict comment length check
	for i := len(buf) - 22; i >= 0; i-- {
		if buf[i] == 0x50 && buf[i+1] == 0x4b && buf[i+2] == 0x05 && buf[i+3] == 0x06 {
			return i
		}
	}
	return -1
}

func parseCentralDirectory(cd []byte, apiHost, code, megaKey string, fileID int64, entryKind, sourceLabel, pathPrefix string) []Entry {
	entries := make([]Entry, 0, 256)
	pos := 0
	for pos+46 <= len(cd) {
		if binary.LittleEndian.Uint32(cd[pos:pos+4]) != 0x02014b50 {
			break
		}
		method := binary.LittleEndian.Uint16(cd[pos+10 : pos+12])
		compSize := uint64(binary.LittleEndian.Uint32(cd[pos+20 : pos+24]))
		uncompSize := uint64(binary.LittleEndian.Uint32(cd[pos+24 : pos+28]))
		nameLen := int(binary.LittleEndian.Uint16(cd[pos+28 : pos+30]))
		extraLen := int(binary.LittleEndian.Uint16(cd[pos+30 : pos+32]))
		commentLen := int(binary.LittleEndian.Uint16(cd[pos+32 : pos+34]))
		localOff := uint64(binary.LittleEndian.Uint32(cd[pos+42 : pos+46]))

		next := pos + 46 + nameLen + extraLen + commentLen
		if next > len(cd) {
			break
		}

		rawName := string(cd[pos+46 : pos+46+nameLen])
		extra := cd[pos+46+nameLen : pos+46+nameLen+extraLen]

		if uncompSize == 0xFFFFFFFF || compSize == 0xFFFFFFFF || localOff == 0xFFFFFFFF {
			uncompSize, compSize, localOff = parseZIP64Extra(extra, uncompSize, compSize, localOff)
		}

		pos = next
		cleanName := strings.TrimLeft(strings.ReplaceAll(rawName, "\\", "/"), "/")
		if cleanName == "" || strings.HasSuffix(cleanName, "/") {
			continue
		}
		if strings.HasPrefix(cleanName, "__MACOSX/") || strings.Contains(cleanName, "/__MACOSX/") || strings.HasSuffix(cleanName, "/.DS_Store") || cleanName == ".DS_Store" {
			continue
		}

		base := path.Base(cleanName)
		fullPath := cleanName
		if pathPrefix != "" && !strings.HasPrefix(strings.ToLower(cleanName), strings.ToLower(pathPrefix)+"/") {
			fullPath = pathPrefix + "/" + cleanName
		}

		kind := entryKind
		if kind == "" {
			kind = "zip_entry"
		}
		entries = append(entries, Entry{
			Path:        fullPath,
			Name:        base,
			Ext:         cleanExt(base),
			Size:        int64(uncompSize),
			Kind:        kind,
			SourceLabel: sourceLabel,
			SourceCode:  code,
			APIHost:     apiHost,
			FileID:      fileID,
			MegaKey:     megaKey,
			CompSize:    int64(compSize),
			LocalOffset: int64(localOff),
			Method:      method,
		})
	}
	return entries
}

func parseZIP64Extra(extra []byte, uncompSize, compSize, localOff uint64) (uint64, uint64, uint64) {
	i := 0
	for i+4 <= len(extra) {
		tag := binary.LittleEndian.Uint16(extra[i : i+2])
		sz := int(binary.LittleEndian.Uint16(extra[i+2 : i+4]))
		i += 4
		if i+sz > len(extra) {
			break
		}
		if tag == 0x0001 {
			off := i
			if uncompSize == 0xFFFFFFFF && off+8 <= i+sz {
				uncompSize = binary.LittleEndian.Uint64(extra[off : off+8])
				off += 8
			}
			if compSize == 0xFFFFFFFF && off+8 <= i+sz {
				compSize = binary.LittleEndian.Uint64(extra[off : off+8])
				off += 8
			}
			if localOff == 0xFFFFFFFF && off+8 <= i+sz {
				localOff = binary.LittleEndian.Uint64(extra[off : off+8])
			}
			break
		}
		i += sz
	}
	return uncompSize, compSize, localOff
}

// Search queries the in-memory index by keywords, optional extension, and optional source label.
func (m *Manager) Search(ctx context.Context, query, ext, source string, limit int) ([]Entry, error) {
	if _, err := m.EnsureIndex(ctx, false); err != nil {
		return nil, err
	}
	if limit <= 0 {
		limit = 30
	}
	if limit > 150 {
		limit = 150
	}

	qLower := strings.ToLower(strings.TrimSpace(query))
	terms := strings.Fields(qLower)
	extLower := strings.TrimPrefix(strings.ToLower(strings.TrimSpace(ext)), ".")
	srcLower := strings.ToLower(strings.TrimSpace(source))

	m.mu.RLock()
	entries := m.entries
	m.mu.RUnlock()

	type scored struct {
		entry Entry
		score int
	}
	matches := make([]scored, 0, limit*2)

	for _, e := range entries {
		if extLower != "" && e.Ext != extLower {
			continue
		}
		if srcLower != "" && !strings.Contains(strings.ToLower(e.SourceLabel), srcLower) && !strings.Contains(strings.ToLower(e.Path), srcLower) {
			continue
		}
		if len(terms) == 0 {
			matches = append(matches, scored{entry: e, score: 1})
			if len(matches) >= limit {
				break
			}
			continue
		}
		pathLow := strings.ToLower(e.Path)
		nameLow := strings.ToLower(e.Name)
		score := 0
		matchedAll := true
		for _, term := range terms {
			if strings.Contains(nameLow, term) {
				score += 5
			} else if strings.Contains(pathLow, term) {
				score += 2
			} else {
				matchedAll = false
				break
			}
		}
		if matchedAll {
			if strings.HasPrefix(nameLow, terms[0]) {
				score += 3
			}
			matches = append(matches, scored{entry: e, score: score})
		}
	}

	sort.SliceStable(matches, func(i, j int) bool {
		if matches[i].score != matches[j].score {
			return matches[i].score > matches[j].score
		}
		return len(matches[i].entry.Path) < len(matches[j].entry.Path)
	})

	if len(matches) > limit {
		matches = matches[:limit]
	}
	out := make([]Entry, len(matches))
	for i, item := range matches {
		out[i] = item.entry
	}
	return out, nil
}

// List returns indexed entries under a path prefix (or top-level directories/entries if prefix is empty).
func (m *Manager) List(ctx context.Context, prefix string, limit int) ([]Entry, []string, error) {
	if _, err := m.EnsureIndex(ctx, false); err != nil {
		return nil, nil, err
	}
	if limit <= 0 {
		limit = 50
	}
	if limit > 200 {
		limit = 200
	}
	cleanPrefix := strings.Trim(strings.ReplaceAll(strings.TrimSpace(prefix), "\\", "/"), "/")
	prefixLow := strings.ToLower(cleanPrefix)

	m.mu.RLock()
	entries := m.entries
	m.mu.RUnlock()

	folderSet := make(map[string]struct{})
	files := make([]Entry, 0, limit)
	for _, e := range entries {
		pLow := strings.ToLower(e.Path)
		if prefixLow != "" {
			if !strings.HasPrefix(pLow, prefixLow+"/") && pLow != prefixLow {
				continue
			}
		}
		rel := e.Path
		if cleanPrefix != "" && len(e.Path) > len(cleanPrefix)+1 {
			rel = e.Path[len(cleanPrefix)+1:]
		}
		if idx := strings.IndexByte(rel, '/'); idx >= 0 {
			dirName := rel[:idx]
			if cleanPrefix != "" {
				dirName = cleanPrefix + "/" + dirName
			}
			folderSet[dirName] = struct{}{}
		} else if len(files) < limit {
			files = append(files, e)
		}
	}

	folders := make([]string, 0, len(folderSet))
	for f := range folderSet {
		folders = append(folders, f)
	}
	sort.Strings(folders)
	if len(folders) > limit {
		folders = folders[:limit]
	}
	return files, folders, nil
}

func (m *Manager) resolveEntry(ctx context.Context, target string) (Entry, error) {
	if _, err := m.EnsureIndex(ctx, false); err != nil {
		return Entry{}, err
	}
	clean := strings.TrimLeft(strings.ReplaceAll(strings.TrimSpace(target), "\\", "/"), "/")
	if clean == "" {
		return Entry{}, errors.New("path is required")
	}
	low := strings.ToLower(clean)

	m.mu.RLock()
	defer m.mu.RUnlock()
	if idx, ok := m.byPathLower[low]; ok && idx >= 0 && idx < len(m.entries) {
		return m.entries[idx], nil
	}
	// Suffix match fallback when AI omits the top-level source prefix.
	suffix := "/" + low
	for _, e := range m.entries {
		pLow := strings.ToLower(e.Path)
		if strings.HasSuffix(pLow, suffix) || strings.ToLower(e.Name) == low {
			return e, nil
		}
	}
	return Entry{}, fmt.Errorf("cloud vault entry not found: %q", target)
}

// FetchBytes downloads ONLY the single requested entry from pCloud or MEGA (direct file or HTTP Range ZIP entry).
func (m *Manager) FetchBytes(ctx context.Context, entry Entry, maxBytes int64) ([]byte, error) {
	data, _, err := m.fetchBytesChecked(ctx, entry, maxBytes)
	return data, err
}

func (m *Manager) fetchBytesChecked(ctx context.Context, entry Entry, maxBytes int64) ([]byte, bool, error) {
	if maxBytes <= 0 {
		maxBytes = maxTextBytes
	}
	if entry.Kind == "pcloud_file" {
		dlURL, err := m.getDownloadURL(ctx, entry.APIHost, entry.SourceCode, entry.FileID, false)
		if err != nil {
			return nil, false, err
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, dlURL, nil)
		if err != nil {
			return nil, false, err
		}
		req.Header.Set("User-Agent", defaultUserAgent)
		resp, err := m.httpClient.Do(req)
		if err != nil {
			return nil, false, err
		}
		defer resp.Body.Close()
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			return nil, false, fmt.Errorf("HTTP %d fetching %s", resp.StatusCode, entry.Path)
		}
		data, err := io.ReadAll(io.LimitReader(resp.Body, maxBytes+1))
		if err != nil {
			return nil, false, err
		}
		if int64(len(data)) > maxBytes {
			return data[:maxBytes], true, nil
		}
		return data, false, nil
	}

	if entry.Kind == "mega_file" {
		truncated := entry.Size > maxBytes
		end := maxBytes - 1
		if entry.Size > 0 && entry.Size-1 < end {
			end = entry.Size - 1
		}
		if end < 0 {
			return []byte{}, false, nil
		}
		data, total, err := m.megaRangeFetch(ctx, entry.SourceCode, entry.MegaKey, 0, end)
		if err != nil {
			return nil, false, err
		}
		if total > maxBytes {
			truncated = true
		}
		return data, truncated, nil
	}

	if entry.Kind == "zip_entry" || entry.Kind == "mega_zip_entry" {
		if entry.Method != 0 && entry.Method != 8 {
			return nil, false, fmt.Errorf("unsupported ZIP compression method %d for %s", entry.Method, entry.Path)
		}
		if entry.CompSize > maxExtractBytes {
			return nil, false, fmt.Errorf("entry %s exceeds max streaming size (%d bytes)", entry.Path, entry.CompSize)
		}

		fetchRange := func(start, end int64) ([]byte, int64, error) {
			if entry.Kind == "mega_zip_entry" {
				return m.megaRangeFetch(ctx, entry.SourceCode, entry.MegaKey, start, end)
			}
			return m.httpRangeFetch(ctx, entry.APIHost, entry.SourceCode, entry.FileID, fmt.Sprintf("bytes=%d-%d", start, end))
		}

		// Read local file header (30 bytes) + generous header margin + compressed payload in ONE HTTP Range call.
		headerMargin := int64(512 + len(entry.Path))
		endOff := entry.LocalOffset + 30 + headerMargin + entry.CompSize - 1
		if endOff < entry.LocalOffset+29 {
			endOff = entry.LocalOffset + 29
		}
		chunk, _, err := fetchRange(entry.LocalOffset, endOff)
		if err != nil {
			return nil, false, fmt.Errorf("range fetch ZIP entry: %w", err)
		}
		if len(chunk) < 30 || binary.LittleEndian.Uint32(chunk[0:4]) != 0x04034b50 {
			return nil, false, fmt.Errorf("invalid ZIP local file header at offset %d", entry.LocalOffset)
		}
		localNameLen := int64(binary.LittleEndian.Uint16(chunk[26:28]))
		localExtraLen := int64(binary.LittleEndian.Uint16(chunk[28:30]))
		dataStart := 30 + localNameLen + localExtraLen
		dataEnd := dataStart + entry.CompSize

		var compressed []byte
		if int64(len(chunk)) >= dataEnd {
			compressed = chunk[dataStart:dataEnd]
		} else {
			absStart := entry.LocalOffset + dataStart
			absEnd := absStart + entry.CompSize - 1
			compressed, _, err = fetchRange(absStart, absEnd)
			if err != nil {
				return nil, false, fmt.Errorf("range fetch ZIP payload: %w", err)
			}
		}

		if entry.Method == 0 {
			if int64(len(compressed)) > maxBytes {
				return compressed[:maxBytes], true, nil
			}
			return compressed, false, nil
		}

		reader := flate.NewReader(bytes.NewReader(compressed))
		defer reader.Close()
		data, err := io.ReadAll(io.LimitReader(reader, maxBytes+1))
		if err != nil {
			return nil, false, err
		}
		if int64(len(data)) > maxBytes {
			return data[:maxBytes], true, nil
		}
		return data, false, nil
	}

	return nil, false, fmt.Errorf("unknown entry kind %q", entry.Kind)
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

// ReadText streams a single text/markdown/code file from the Cloud Vault.
func (m *Manager) ReadText(ctx context.Context, target string, maxChars int) (ReadResult, error) {
	entry, err := m.resolveEntry(ctx, target)
	if err != nil {
		return ReadResult{}, err
	}
	if maxChars <= 0 {
		maxChars = 24000
	} else if maxChars > 120000 {
		maxChars = 120000
	}
	raw, byteTruncated, err := m.fetchBytesChecked(ctx, entry, maxTextBytes)
	if err != nil {
		return ReadResult{}, err
	}
	text, runeTruncated := truncateRunes(string(raw), maxChars)
	return ReadResult{
		Path:      entry.Path,
		Name:      entry.Name,
		Size:      entry.Size,
		Truncated: byteTruncated || runeTruncated,
		Content:   text,
	}, nil
}

// ReadImage streams a single reference image or icon and encodes it as base64 for AI vision.
func (m *Manager) ReadImage(ctx context.Context, target string) (ImageResult, error) {
	entry, err := m.resolveEntry(ctx, target)
	if err != nil {
		return ImageResult{}, err
	}
	mime, ok := imageMIMEByExt[entry.Ext]
	if !ok {
		return ImageResult{}, fmt.Errorf("entry %q is not a supported image type (.%s)", entry.Path, entry.Ext)
	}
	if entry.Size > maxImageBytes {
		return ImageResult{}, fmt.Errorf("image %q exceeds %d MB limit (%d bytes)", entry.Path, maxImageBytes/(1024*1024), entry.Size)
	}
	raw, truncated, err := m.fetchBytesChecked(ctx, entry, maxImageBytes)
	if err != nil {
		return ImageResult{}, err
	}
	if truncated {
		return ImageResult{}, fmt.Errorf("image %q exceeds %d MB limit", entry.Path, maxImageBytes/(1024*1024))
	}
	return ImageResult{
		Path:   entry.Path,
		Name:   entry.Name,
		MIME:   mime,
		Size:   int64(len(raw)),
		Base64: base64.StdEncoding.EncodeToString(raw),
	}, nil
}

// Extract saves a single file (e.g. .glb, .fbx, .png, .luau) to the local cache directory.
func (m *Manager) Extract(ctx context.Context, target string) (ExtractResult, error) {
	entry, err := m.resolveEntry(ctx, target)
	if err != nil {
		return ExtractResult{}, err
	}
	if entry.Size > maxExtractBytes {
		return ExtractResult{}, fmt.Errorf("entry %q exceeds %d MB extract limit (%d bytes)", entry.Path, maxExtractBytes/(1024*1024), entry.Size)
	}
	dir := m.extractCacheDir()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return ExtractResult{}, err
	}
	hash := sha256.Sum256([]byte(entry.Path))
	safeName := sanitizeFilename(entry.Name)
	localPath := filepath.Join(dir, hex.EncodeToString(hash[:6])+"_"+safeName)
	if info, statErr := os.Stat(localPath); statErr == nil && info.Size() > 0 && (entry.Size <= 0 || info.Size() == entry.Size) {
		return ExtractResult{
			Path:      entry.Path,
			LocalPath: localPath,
			Size:      info.Size(),
			Cached:    true,
		}, nil
	}
	raw, truncated, err := m.fetchBytesChecked(ctx, entry, maxExtractBytes)
	if err != nil {
		return ExtractResult{}, err
	}
	if truncated {
		return ExtractResult{}, fmt.Errorf("entry %q exceeds %d MB extract limit", entry.Path, maxExtractBytes/(1024*1024))
	}
	if err := os.WriteFile(localPath, raw, 0o644); err != nil {
		return ExtractResult{}, err
	}
	return ExtractResult{
		Path:      entry.Path,
		LocalPath: localPath,
		Size:      int64(len(raw)),
		Cached:    false,
	}, nil
}

// Recommend matches a Turkish or English task description to the most relevant Cloud Vault guides, images, and 3D/script assets.
func (m *Manager) Recommend(ctx context.Context, query string, maxPerCategory int) (RecommendResult, error) {
	if _, err := m.EnsureIndex(ctx, false); err != nil {
		return RecommendResult{}, err
	}
	if maxPerCategory <= 0 {
		maxPerCategory = 6
	}
	if maxPerCategory > 20 {
		maxPerCategory = 20
	}

	keywords, topics := expandTopics(query)

	m.mu.RLock()
	entries := m.entries
	m.mu.RUnlock()

	type scored struct {
		entry Entry
		score int
	}
	var guides, images, assets []scored

	for _, e := range entries {
		pLow := strings.ToLower(e.Path)
		nLow := strings.ToLower(e.Name)
		score := 0
		for _, kw := range keywords {
			if strings.Contains(nLow, kw) {
				score += 6
			} else if strings.Contains(pLow, kw) {
				score += 3
			}
		}
		if score == 0 {
			continue
		}
		if strings.Contains(nLow, "skill") || strings.Contains(nLow, "prompt") || strings.Contains(nLow, "guide") || strings.Contains(nLow, "readme") {
			score += 4
		}

		switch {
		case textExts[e.Ext]:
			guides = append(guides, scored{entry: e, score: score})
		case imageMIMEByExt[e.Ext] != "":
			images = append(images, scored{entry: e, score: score})
		case assetExts[e.Ext]:
			assets = append(assets, scored{entry: e, score: score})
		}
	}

	sortPick := func(list []scored) []Entry {
		sort.SliceStable(list, func(i, j int) bool {
			if list[i].score != list[j].score {
				return list[i].score > list[j].score
			}
			return len(list[i].entry.Path) < len(list[j].entry.Path)
		})
		if len(list) > maxPerCategory {
			list = list[:maxPerCategory]
		}
		out := make([]Entry, len(list))
		for i, item := range list {
			out[i] = item.entry
		}
		return out
	}

	return RecommendResult{
		Query:  query,
		Topics: topics,
		Guides: sortPick(guides),
		Images: sortPick(images),
		Assets: sortPick(assets),
	}, nil
}

func expandTopics(query string) ([]string, []string) {
	low := strings.ToLower(query)
	rawTokens := tokenPattern.FindAllString(low, -1)
	kwSet := make(map[string]bool)
	topicSet := make(map[string]bool)

	for _, tok := range rawTokens {
		if len(tok) >= 2 {
			kwSet[tok] = true
		}
	}

	topicRules := []struct {
		topic    string
		triggers []string
		boosts   []string
	}{
		{"stud-voxel", []string{"stud", "voxel", "lego", "blok", "küp", "kup", "brick"}, []string{"stud", "voxel", "studmodel", "brick"}},
		{"architecture", []string{"ev", "house", "bina", "building", "kale", "castle", "tower", "kule", "köy", "koy", "shop", "dükkan", "dukkan", "oda", "room"}, []string{"house", "building", "architecture", "wall", "roof", "interior"}},
		{"vehicle", []string{"araba", "car", "araç", "arac", "vehicle", "supercar", "f1", "tank", "uçak", "ucak", "gemi", "ship", "motor"}, []string{"car", "vehicle", "wheel", "chassis", "racing"}},
		{"ui-icons", []string{"ui", "gui", "ikon", "icon", "hud", "menü", "menu", "buton", "button", "envanter", "inventory", "shop"}, []string{"icon", "ui", "hud", "menu", "button", "rank", "currency"}},
		{"map-world", []string{"harita", "map", "terrain", "ada", "island", "lobby", "lobi", "obby", "orman", "forest", "şehir", "sehir", "city"}, []string{"map", "mapgen", "terrain", "biome", "environment", "tree"}},
		{"nature-foliage", []string{"ağaç", "agac", "tree", "orman", "forest", "bitki", "plant", "çalı", "cali", "bush", "yaprak", "leaf", "foliage", "çiçek", "cicek", "flower", "kaya", "rock", "doğa", "doga", "nature", "sakura", "çam", "cam", "pine", "oak", "meşe", "mese", "palmiye", "palm"}, []string{"tree", "foliage", "nature", "leaf", "forest", "plant", "rock", "bark"}},
		{"weapon", []string{"silah", "weapon", "kılıç", "kilic", "sword", "gun", "tüfek", "tufek", "balta", "axe"}, []string{"weapon", "sword", "gun", "blade"}},
		{"character-anim", []string{"karakter", "character", "npc", "rig", "animasyon", "animation", "pet", "hayvan", "animal", "ayı", "ayi", "bear"}, []string{"character", "rig", "animation", "pet", "avatar"}},
		{"lighting-vfx", []string{"ışık", "isik", "lighting", "vfx", "efekt", "effect", "particle", "gökyüzü", "gokyuzu", "sky", "shader"}, []string{"lighting", "vfx", "particle", "atmosphere", "material"}},
		{"luau-scripting", []string{"script", "luau", "lua", "kod", "code", "datastore", "remote", "sistem", "system"}, []string{"luau", "script", "module", "datastore", "remote"}},
	}

	tokenSet := make(map[string]bool, len(rawTokens))
	for _, tok := range rawTokens {
		tokenSet[tok] = true
	}

	for _, rule := range topicRules {
		matched := false
		for _, trig := range rule.triggers {
			if tokenSet[trig] {
				matched = true
				break
			}
			// Allow prefix match only for longer (>= 4 runes) triggers so short words like "ev", "ui", "ada", "cam"
			// never falsely match inside unrelated words like "level", "build", or "camera".
			if len([]rune(trig)) >= 4 {
				for _, tok := range rawTokens {
					if strings.HasPrefix(tok, trig) {
						matched = true
						break
					}
				}
				if matched {
					break
				}
			}
		}
		if matched {
			topicSet[rule.topic] = true
			for _, b := range rule.boosts {
				kwSet[b] = true
			}
		}
	}

	keywords := make([]string, 0, len(kwSet))
	for k := range kwSet {
		keywords = append(keywords, k)
	}
	sort.Strings(keywords)

	topics := make([]string, 0, len(topicSet))
	for t := range topicSet {
		topics = append(topics, t)
	}
	sort.Strings(topics)
	return keywords, topics
}

func cleanExt(name string) string {
	return strings.TrimPrefix(strings.ToLower(path.Ext(name)), ".")
}

func sanitizeFilename(name string) string {
	base := filepath.Base(strings.ReplaceAll(name, "\\", "/"))
	var b strings.Builder
	for _, r := range base {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '.' || r == '-' || r == '_' {
			b.WriteRune(r)
		} else {
			b.WriteByte('_')
		}
	}
	out := strings.TrimSpace(b.String())
	if out == "" || out == "." || out == ".." {
		return "vault_file.bin"
	}
	return out
}

func toInt64(v any) (int64, bool) {
	switch n := v.(type) {
	case float64:
		return int64(n), true
	case int64:
		return n, true
	case int:
		return int64(n), true
	case json.Number:
		i, err := n.Int64()
		return i, err == nil
	default:
		return 0, false
	}
}

func equalStringSlices(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}
