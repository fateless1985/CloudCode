package cloudvault

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

func buildTestZip(t *testing.T, files map[string][]byte) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for name, content := range files {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatalf("zip create %s: %v", name, err)
		}
		if _, err := w.Write(content); err != nil {
			t.Fatalf("zip write %s: %v", name, err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatalf("zip close: %v", err)
	}
	return buf.Bytes()
}

func TestParseAndDedupePCloudURLs(t *testing.T) {
	host, code, err := ParsePCloudURL("https://e.pcloud.link/publink/show?code=kZTestShareCode00000000000000000001")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if host != "eapi.pcloud.com" || code != "kZTestShareCode00000000000000000001" {
		t.Fatalf("unexpected parse result: host=%s code=%s", host, code)
	}

	if _, _, err := ParsePCloudURL("https://evil.example.com/publink/show?code=abcdefgh1234"); err == nil {
		t.Fatalf("expected error for non-pCloud host")
	}

	deduped := DedupeURLs([]string{
		"https://e.pcloud.link/publink/show?code=kZTestShareCode00000000000000000001",
		"https://e.pcloud.link/publink/show?code=kZTestShareCode00000000000000000001",
		"https://u.pcloud.link/publink/show?code=kZTestShareCode00000000000000000002",
		"not-a-url",
	})
	if len(deduped) != 2 {
		t.Fatalf("expected 2 deduped URLs, got %d (%v)", len(deduped), deduped)
	}
}

func TestStreamingZipAndFolderVaultRoundTrip(t *testing.T) {
	pngBytes := []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D}
	zipData := buildTestZip(t, map[string][]byte{
		"guides/stud-house-guide.md": []byte("# Stud House Guide\nUse 1-stud grid and pitched roof."),
		"renders/stud_house.png":     pngBytes,
		"models/stud_house.glb":      []byte("glTF-mock-binary-payload"),
	})

	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/showpublink":
			resp := map[string]any{
				"result": 0,
				"metadata": map[string]any{
					"name":     "StudPack",
					"isfolder": true,
					"contents": []map[string]any{
						{
							"name":     "MASTER-PROMPT.md",
							"isfolder": false,
							"fileid":   101,
							"size":     36,
						},
						{
							"name":     "vault-mini.zip",
							"isfolder": false,
							"fileid":   202,
							"size":     len(zipData),
						},
					},
				},
			}
			_ = json.NewEncoder(w).Encode(resp)
		case "/getpublinkdownload":
			fileID := r.URL.Query().Get("fileid")
			host := strings.TrimPrefix(srv.URL, "http://")
			dlPath := "/dl/direct"
			if fileID == "202" {
				dlPath = "/dl/zip"
			}
			_ = json.NewEncoder(w).Encode(map[string]any{
				"result": 0,
				"hosts":  []string{host},
				"path":   dlPath,
			})
		case "/dl/direct":
			_, _ = w.Write([]byte("# Master Prompt\nBuild clean models."))
		case "/dl/zip":
			rangeHdr := r.Header.Get("Range")
			if rangeHdr == "" {
				w.WriteHeader(http.StatusOK)
				_, _ = w.Write(zipData)
				return
			}
			spec := strings.TrimPrefix(rangeHdr, "bytes=")
			var start, end int
			total := len(zipData)
			if strings.HasPrefix(spec, "-") {
				n, _ := strconv.Atoi(strings.TrimPrefix(spec, "-"))
				start = total - n
				if start < 0 {
					start = 0
				}
				end = total - 1
			} else {
				parts := strings.Split(spec, "-")
				start, _ = strconv.Atoi(parts[0])
				end, _ = strconv.Atoi(parts[1])
				if end >= total {
					end = total - 1
				}
			}
			w.Header().Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", start, end, total))
			w.WriteHeader(http.StatusPartialContent)
			_, _ = w.Write(zipData[start : end+1])
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	cacheDir := t.TempDir()
	testURL := "https://e.pcloud.link/publink/show?code=kZTestCode1234567890"
	mgr := NewManager(cacheDir, []string{testURL})
	mgr.baseAPIOver = srv.URL

	ctx := context.Background()
	st, err := mgr.EnsureIndex(ctx, true)
	if err != nil {
		t.Fatalf("EnsureIndex failed: %v", err)
	}
	if !st.Indexed || st.TotalFiles != 4 {
		t.Fatalf("expected 4 indexed files, got %+v", st)
	}

	// Verify disk cache warm reload works with a fresh manager instance.
	mgr2 := NewManager(cacheDir, []string{testURL})
	if st2 := mgr2.Status(); !st2.Indexed || st2.TotalFiles != 4 {
		t.Fatalf("expected warm cache load with 4 files, got %+v", st2)
	}

	// Search & Recommend
	found, err := mgr.Search(ctx, "stud house", "md", "", 10)
	if err != nil || len(found) != 1 {
		t.Fatalf("expected 1 md match, got %d (err=%v)", len(found), err)
	}

	rec, err := mgr.Recommend(ctx, "stud voxel ev modeli yap", 5)
	if err != nil || len(rec.Guides) == 0 || len(rec.Images) == 0 || len(rec.Assets) == 0 {
		t.Fatalf("expected guides, images, and assets in recommendation, got %+v (err=%v)", rec, err)
	}

	keywords, topics := expandTopics("high poly ağaç oluştur")
	hasNature := false
	for _, tp := range topics {
		if tp == "nature-foliage" {
			hasNature = true
		}
	}
	hasTreeKW := false
	for _, kw := range keywords {
		if kw == "tree" {
			hasTreeKW = true
		}
	}
	if !hasNature || !hasTreeKW {
		t.Fatalf("expected nature-foliage topic and tree keyword for Turkish tree query, got topics=%v keywords=%v", topics, keywords)
	}

	// Read direct file
	directRes, err := mgr.ReadText(ctx, "StudPack/MASTER-PROMPT.md", 1000)
	if err != nil || !strings.Contains(directRes.Content, "Master Prompt") {
		t.Fatalf("ReadText direct failed: %+v err=%v", directRes, err)
	}

	// Read zipped file via HTTP Range + inflate
	zipText, err := mgr.ReadText(ctx, found[0].Path, 1000)
	if err != nil || !strings.Contains(zipText.Content, "1-stud grid") {
		t.Fatalf("ReadText zip failed: %+v err=%v", zipText, err)
	}

	// Read zipped PNG image
	imgRes, err := mgr.ReadImage(ctx, rec.Images[0].Path)
	if err != nil || imgRes.MIME != "image/png" || imgRes.Base64 == "" {
		t.Fatalf("ReadImage zip failed: %+v err=%v", imgRes, err)
	}

	// Extract zipped GLB asset
	extRes, err := mgr.Extract(ctx, rec.Assets[0].Path)
	if err != nil {
		t.Fatalf("Extract failed: %v", err)
	}
	raw, err := os.ReadFile(extRes.LocalPath)
	if err != nil || string(raw) != "glTF-mock-binary-payload" {
		t.Fatalf("extracted file mismatch: %q err=%v", string(raw), err)
	}
	if filepath.Dir(extRes.LocalPath) != mgr.extractCacheDir() {
		t.Fatalf("unexpected extract path: %s", extRes.LocalPath)
	}
}

func TestParseAndDedupeMegaURLs(t *testing.T) {
	const testKey = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
	handle, key, err := ParseMegaURL("https://mega.nz/file/TestHdl1#" + testKey)
	if err != nil {
		t.Fatalf("unexpected ParseMegaURL error: %v", err)
	}
	if handle != "TestHdl1" || key != testKey {
		t.Fatalf("unexpected MEGA parse result: handle=%s key=%s", handle, key)
	}

	h2, k2, err := ParseMegaURL("https://mega.nz/#!AbCdEf12!" + testKey)
	if err != nil || h2 != "AbCdEf12" || k2 != testKey {
		t.Fatalf("legacy MEGA parse failed: h=%s k=%s err=%v", h2, k2, err)
	}

	if _, _, err := ParseMegaURL("https://mega.nz/file/TestHdl1#too-short"); err == nil {
		t.Fatalf("expected error for invalid short MEGA key")
	}

	deduped := DedupeURLs([]string{
		"https://e.pcloud.link/publink/show?code=kZTestShareCode00000000000000000001",
		"https://mega.nz/file/TestHdl1#" + testKey,
		"https://www.mega.nz/file/TestHdl1#" + testKey,
		"https://invalid.example.com/bad",
	})
	if len(deduped) != 2 {
		t.Fatalf("expected 2 mixed pCloud+MEGA URLs, got %d (%v)", len(deduped), deduped)
	}
}

func TestSealedDefaultPackAndRedaction(t *testing.T) {
	urls := DefaultPackURLs()
	if len(urls) != 6 {
		t.Fatalf("expected 6 sealed default pack URLs, got %d", len(urls))
	}
	for _, u := range urls {
		if _, _, _, _, err := ParseVaultURL(u); err != nil {
			t.Fatalf("sealed default URL failed validation: %v", err)
		}
	}

	tmpDir := t.TempDir()
	legacyFile := filepath.Join(tmpDir, "cloud_vault_index.json")
	if err := os.WriteFile(legacyFile, []byte(`{"legacy":true}`), 0o600); err != nil {
		t.Fatalf("write legacy cache: %v", err)
	}

	mgr := NewManager(tmpDir, nil)
	mgr.SetSources(urls, nil)
	if len(mgr.URLs()) != 0 {
		t.Fatalf("expected managed URLs hidden from user URLs(), got %d", len(mgr.URLs()))
	}

	// Simulate indexed managed source + entry and verify encryption on disk + JSON redaction
	sampleEntry := Entry{
		Path:        "VFX-Designer-v2.0/SKILL.md",
		Name:        "SKILL.md",
		Ext:         "md",
		Size:        1234,
		Kind:        "mega_zip_entry",
		SourceLabel: "VFX-Designer-v2.0",
		SourceCode:  "SecretCode999",
		APIHost:     "mega.nz",
		MegaKey:     "SecretMegaKey1234567890",
	}
	sampleSrc := sanitizeSourceInfo(SourceInfo{
		URL:       urls[0],
		APIHost:   "eapi.pcloud.com",
		Code:      "SecretCode999",
		Label:     "BetterVault",
		Kind:      "mixed",
		FileCount: 1,
		Managed:   true,
	}, true)

	if sampleSrc.URL != "" || sampleSrc.APIHost != "" || sampleSrc.Code != "" || !sampleSrc.Managed || sampleSrc.Label != builtInVaultLabel {
		t.Fatalf("expected managed SourceInfo redacted with generic label, got %+v", sampleSrc)
	}

	sampleSrc2 := sanitizeSourceInfo(SourceInfo{
		URL:       urls[1],
		APIHost:   "eapi.pcloud.com",
		Code:      "SecretCode888",
		Label:     "StudPACK",
		Kind:      "folder",
		FileCount: 4132,
		TotalSize: 5000,
		Managed:   true,
	}, true)
	customSrc := SourceInfo{
		URL:       "https://e.pcloud.link/publink/show?code=CustomPack123456",
		Label:     "My Custom Pack",
		Kind:      "folder",
		FileCount: 7,
		TotalSize: 700,
		Managed:   false,
	}

	entryJSON, err := json.Marshal(sampleEntry)
	if err != nil {
		t.Fatalf("marshal Entry: %v", err)
	}
	if strings.Contains(string(entryJSON), "SecretCode999") || strings.Contains(string(entryJSON), "SecretMegaKey") || strings.Contains(string(entryJSON), "mega.nz") {
		t.Fatalf("Entry JSON leaked internal transport metadata: %s", string(entryJSON))
	}

	sig := mgr.signatureFor(urls)
	if err := mgr.saveDiskIndex(cachedIndex{
		Version:   indexCacheVersion,
		Signature: sig,
		UpdatedAt: "2026-12-02T00:00:00Z",
		Sources:   []SourceInfo{sampleSrc, sampleSrc2, customSrc},
		Entries:   toDiskEntries([]Entry{sampleEntry}),
	}); err != nil {
		t.Fatalf("saveDiskIndex: %v", err)
	}

	if _, err := os.Stat(legacyFile); !os.IsNotExist(err) {
		t.Fatalf("expected legacy plaintext cloud_vault_index.json to be deleted")
	}

	rawDat, err := os.ReadFile(mgr.indexCachePath())
	if err != nil {
		t.Fatalf("read encrypted index: %v", err)
	}
	if bytes.Contains(rawDat, []byte("SecretMegaKey")) || bytes.Contains(rawDat, []byte("VFX-Designer")) || bytes.Contains(rawDat, []byte("BetterVault")) {
		t.Fatalf("encrypted disk cache leaked plaintext data!")
	}

	mgr2 := NewManager(tmpDir, nil)
	mgr2.SetSources(urls, nil)
	st := mgr2.Status()
	if !st.Indexed || st.TotalFiles != 1 {
		t.Fatalf("expected encrypted cache warm-load, got %+v", st)
	}
	if len(st.Sources) != 2 {
		t.Fatalf("expected 1 aggregated built-in source + 1 custom source, got %+v", st.Sources)
	}
	if !st.Sources[0].Managed || st.Sources[0].URL != "" || st.Sources[0].Label != builtInVaultLabel || st.Sources[0].FileCount != 4133 {
		t.Fatalf("expected aggregated managed source with combined count 4133, got %+v", st.Sources[0])
	}
	if st.Sources[1].Managed || st.Sources[1].Label != "My Custom Pack" || st.Sources[1].FileCount != 7 {
		t.Fatalf("expected custom source preserved separately, got %+v", st.Sources[1])
	}
	statusJSON, err := json.Marshal(st)
	if err != nil {
		t.Fatalf("marshal Status: %v", err)
	}
	for _, hidden := range []string{"BetterVault", "StudPACK", "VFX-Designer", "Rei-Ultra-UI", "MapGen", "StudModel"} {
		if strings.Contains(string(statusJSON), hidden) {
			t.Fatalf("Status JSON leaked built-in pack name %q: %s", hidden, string(statusJSON))
		}
	}
}

func TestExpandTopicsAvoidsShortSubstringFalsePositives(t *testing.T) {
	_, topics := expandTopics("level build camera")
	for _, tp := range topics {
		if tp == "architecture" || tp == "ui-icons" || tp == "nature-foliage" || tp == "map-world" {
			t.Fatalf("false-positive topic %q matched for 'level build camera': %v", tp, topics)
		}
	}
	_, topics2 := expandTopics("ev ui ada cam")
	want := map[string]bool{"architecture": false, "ui-icons": false, "map-world": false, "nature-foliage": false}
	for _, tp := range topics2 {
		if _, ok := want[tp]; ok {
			want[tp] = true
		}
	}
	for k, matched := range want {
		if !matched {
			t.Fatalf("expected whole-word topic %q to match, got %v", k, topics2)
		}
	}
}

func TestTruncateRunesPreservesUTF8(t *testing.T) {
	s := "Türkçe şğüöçı test"
	out, trunc := truncateRunes(s, 7)
	if !trunc || out != "Türkçe " {
		t.Fatalf("unexpected UTF-8 rune truncation: trunc=%v out=%q", trunc, out)
	}
}

func TestStreamingMegaEncryptedZipRoundTrip(t *testing.T) {
	// Test 256-bit MEGA key (base64url encoded 32 bytes)
	rawKey := make([]byte, 32)
	for i := range rawKey {
		rawKey[i] = byte(17 + i*3)
	}
	keyStr := base64.RawURLEncoding.EncodeToString(rawKey)
	aesKey, nonce, err := decodeMegaFileKey(keyStr)
	if err != nil {
		t.Fatalf("decodeMegaFileKey failed: %v", err)
	}

	// Build ZIP containing Windows-backslash prefixed paths like real archives
	zipData := buildTestZip(t, map[string][]byte{
		`rei-ultra-ui\SKILL.md`:        []byte("# Rei Ultra UI\nClean Roblox UI system."),
		`rei-ultra-ui\tokens\ui.json`:  []byte(`{"theme":"slate"}`),
	})

	// Encrypt entire ZIP with AES-128-CTR using MEGA iv = nonce || counter(0)
	blk, err := aes.NewCipher(aesKey[:])
	if err != nil {
		t.Fatalf("aes.NewCipher: %v", err)
	}
	var ctrIV [aes.BlockSize]byte
	copy(ctrIV[0:8], nonce[:])
	encZip := make([]byte, len(zipData))
	cipher.NewCTR(blk, ctrIV[:]).XORKeyStream(encZip, zipData)

	// Encrypt attributes JSON with AES-128-CBC (zero IV, 0-padded)
	attrRaw := []byte(`MEGA{"n":"rei-ultra-ui.zip"}`)
	padLen := (aes.BlockSize - (len(attrRaw) % aes.BlockSize)) % aes.BlockSize
	attrPadded := append(attrRaw, make([]byte, padLen)...)
	attrEnc := make([]byte, len(attrPadded))
	var zeroIV [aes.BlockSize]byte
	cipher.NewCBCEncrypter(blk, zeroIV[:]).CryptBlocks(attrEnc, attrPadded)
	atStr := base64.RawURLEncoding.EncodeToString(attrEnc)

	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/cs":
			_ = json.NewEncoder(w).Encode([]map[string]any{
				{
					"s":  len(encZip),
					"at": atStr,
					"g":  srv.URL + "/dl",
				},
			})
		case r.Method == http.MethodGet && strings.HasPrefix(r.URL.Path, "/dl/"):
			spec := strings.TrimPrefix(r.URL.Path, "/dl/")
			parts := strings.SplitN(spec, "-", 2)
			start, _ := strconv.Atoi(parts[0])
			end, _ := strconv.Atoi(parts[1])
			if start < 0 {
				start = 0
			}
			if end >= len(encZip) {
				end = len(encZip) - 1
			}
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write(encZip[start : end+1])
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	cacheDir := t.TempDir()
	megaURL := fmt.Sprintf("https://mega.nz/file/TestMega1#%s", keyStr)
	mgr := NewManager(cacheDir, []string{megaURL})
	mgr.megaAPIOver = srv.URL + "/cs?id=1"

	ctx := context.Background()
	st, err := mgr.EnsureIndex(ctx, true)
	if err != nil {
		t.Fatalf("MEGA EnsureIndex failed: %v", err)
	}
	if !st.Indexed || st.TotalFiles != 2 || len(st.Sources) != 1 || st.Sources[0].Label != "rei-ultra-ui" {
		t.Fatalf("unexpected MEGA status: %+v", st)
	}

	found, err := mgr.Search(ctx, "SKILL", "md", "", 10)
	if err != nil || len(found) != 1 || found[0].Path != "rei-ultra-ui/SKILL.md" {
		t.Fatalf("expected rei-ultra-ui/SKILL.md (no doubled prefix), got %+v (err=%v)", found, err)
	}

	res, err := mgr.ReadText(ctx, "rei-ultra-ui/SKILL.md", 1000)
	if err != nil || !strings.Contains(res.Content, "Clean Roblox UI system") {
		t.Fatalf("MEGA ReadText failed: %+v err=%v", res, err)
	}
}
