package cloudvault

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"path"
	"regexp"
	"strings"
	"time"
)

const (
	defaultMegaAPIEndpoint = "https://g.api.mega.co.nz/cs?id=1"
	megaAPIHostLabel       = "g.api.mega.co.nz"
)

var (
	megaHandlePattern = regexp.MustCompile(`^[A-Za-z0-9_-]{6,16}$`)
	megaAllowedHosts  = map[string]bool{
		"mega.nz":         true,
		"www.mega.nz":     true,
		"mega.co.nz":      true,
		"www.mega.co.nz":  true,
	}
)

// ParseMegaURL validates and extracts (handle, fileKey) from a public MEGA.nz file link.
// Supports both modern `https://mega.nz/file/<handle>#<key>` and legacy `https://mega.nz/#!<handle>!<key>`.
func ParseMegaURL(raw string) (string, string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", "", errors.New("empty MEGA URL")
	}
	u, err := url.Parse(trimmed)
	if err != nil {
		return "", "", fmt.Errorf("invalid URL: %w", err)
	}
	if u.Scheme != "https" && u.Scheme != "http" {
		return "", "", fmt.Errorf("unsupported scheme %q", u.Scheme)
	}
	host := strings.ToLower(u.Hostname())
	if !megaAllowedHosts[host] {
		return "", "", fmt.Errorf("unsupported MEGA host %q", host)
	}

	var handle, keyStr string
	p := strings.Trim(u.Path, "/")
	if strings.HasPrefix(p, "file/") {
		seg := strings.TrimPrefix(p, "file/")
		if idx := strings.IndexByte(seg, '/'); idx >= 0 {
			seg = seg[:idx]
		}
		handle = strings.TrimSpace(seg)
		keyStr = strings.TrimSpace(u.Fragment)
	} else if strings.HasPrefix(u.Fragment, "!") {
		parts := strings.SplitN(strings.TrimPrefix(u.Fragment, "!"), "!", 3)
		if len(parts) >= 2 {
			handle = strings.TrimSpace(parts[0])
			keyStr = strings.TrimSpace(parts[1])
		}
	}

	if !megaHandlePattern.MatchString(handle) {
		return "", "", fmt.Errorf("invalid or missing MEGA file handle in %q", raw)
	}
	if _, _, err := decodeMegaFileKey(keyStr); err != nil {
		return "", "", fmt.Errorf("invalid or missing MEGA file key in %q: %w", raw, err)
	}
	return handle, keyStr, nil
}

func decodeMegaFileKey(keyStr string) ([16]byte, [8]byte, error) {
	var aesKey [16]byte
	var nonce [8]byte
	clean := strings.TrimRight(strings.TrimSpace(keyStr), "=")
	if clean == "" {
		return aesKey, nonce, errors.New("empty key")
	}
	raw, err := base64.RawURLEncoding.DecodeString(clean)
	if err != nil {
		return aesKey, nonce, fmt.Errorf("decode key: %w", err)
	}
	if len(raw) != 32 {
		return aesKey, nonce, fmt.Errorf("expected 32-byte MEGA file key, got %d bytes", len(raw))
	}
	var words [8]uint32
	for i := 0; i < 8; i++ {
		words[i] = binary.BigEndian.Uint32(raw[i*4 : (i+1)*4])
	}
	for i := 0; i < 4; i++ {
		binary.BigEndian.PutUint32(aesKey[i*4:(i+1)*4], words[i]^words[i+4])
	}
	binary.BigEndian.PutUint32(nonce[0:4], words[4])
	binary.BigEndian.PutUint32(nonce[4:8], words[5])
	return aesKey, nonce, nil
}

func decryptMegaAttrs(aesKey [16]byte, atB64 string) (string, error) {
	clean := strings.TrimRight(strings.TrimSpace(atB64), "=")
	if clean == "" {
		return "", errors.New("empty MEGA attribute payload")
	}
	enc, err := base64.RawURLEncoding.DecodeString(clean)
	if err != nil {
		return "", fmt.Errorf("decode MEGA attributes: %w", err)
	}
	if len(enc) == 0 || len(enc)%aes.BlockSize != 0 {
		return "", fmt.Errorf("invalid MEGA attribute block length %d", len(enc))
	}
	blk, err := aes.NewCipher(aesKey[:])
	if err != nil {
		return "", err
	}
	plain := make([]byte, len(enc))
	var zeroIV [aes.BlockSize]byte
	cipher.NewCBCDecrypter(blk, zeroIV[:]).CryptBlocks(plain, enc)
	plain = bytes.TrimRight(plain, "\x00")
	if !bytes.HasPrefix(plain, []byte("MEGA")) {
		return "", errors.New("invalid MEGA attribute header (wrong file key?)")
	}
	var attrs struct {
		Name string `json:"n"`
	}
	if err := json.Unmarshal(plain[4:], &attrs); err != nil {
		return "", fmt.Errorf("parse MEGA attribute JSON: %w", err)
	}
	name := strings.TrimSpace(attrs.Name)
	if name == "" {
		return "", errors.New("MEGA attributes missing filename")
	}
	return name, nil
}

func (m *Manager) megaAPIEndpoint() string {
	if strings.TrimSpace(m.megaAPIOver) != "" {
		return strings.TrimSpace(m.megaAPIOver)
	}
	return defaultMegaAPIEndpoint
}

func (m *Manager) getMegaFileInfo(ctx context.Context, handle, keyStr string, force bool) (string, string, int64, error) {
	cacheKey := "mega:" + handle
	if !force {
		m.dlCacheMu.Lock()
		cached, ok := m.dlCache[cacheKey]
		m.dlCacheMu.Unlock()
		if ok && time.Now().Before(cached.expiresAt) && cached.url != "" && cached.fileName != "" {
			return cached.url, cached.fileName, cached.size, nil
		}
	}

	aesKey, _, err := decodeMegaFileKey(keyStr)
	if err != nil {
		return "", "", 0, err
	}

	payload, _ := json.Marshal([]map[string]any{
		{"a": "g", "g": 1, "p": handle},
	})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, m.megaAPIEndpoint(), bytes.NewReader(payload))
	if err != nil {
		return "", "", 0, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", defaultUserAgent)

	resp, err := m.httpClient.Do(req)
	if err != nil {
		return "", "", 0, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", "", 0, fmt.Errorf("MEGA API HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 4*1024*1024))
	if err != nil {
		return "", "", 0, err
	}

	var items []any
	if err := json.Unmarshal(body, &items); err != nil || len(items) == 0 {
		return "", "", 0, fmt.Errorf("decode MEGA API response: %w", err)
	}
	if codeNum, isErr := toInt64(items[0]); isErr {
		return "", "", 0, fmt.Errorf("MEGA API error code %d", codeNum)
	}
	obj, ok := items[0].(map[string]any)
	if !ok {
		return "", "", 0, errors.New("unexpected MEGA API response item")
	}

	dlURL, _ := obj["g"].(string)
	dlURL = strings.TrimSpace(dlURL)
	if dlURL == "" {
		return "", "", 0, errors.New("MEGA API response missing download URL")
	}
	size, ok := toInt64(obj["s"])
	if !ok || size < 0 {
		return "", "", 0, errors.New("MEGA API response missing file size")
	}
	atStr, _ := obj["at"].(string)
	fileName, err := decryptMegaAttrs(aesKey, atStr)
	if err != nil {
		return "", "", 0, err
	}

	m.dlCacheMu.Lock()
	m.dlCache[cacheKey] = cachedDownloadURL{
		url:       dlURL,
		fileName:  fileName,
		size:      size,
		expiresAt: time.Now().Add(downloadURLTTL),
	}
	m.dlCacheMu.Unlock()
	return dlURL, fileName, size, nil
}

// megaRangeFetch downloads [start, end] (inclusive; negative start behaves like HTTP suffix range bytes=-N)
// from a public MEGA file using block-aligned HTTP range requests decrypted with AES-128-CTR.
func (m *Manager) megaRangeFetch(ctx context.Context, handle, keyStr string, start, end int64) ([]byte, int64, error) {
	aesKey, nonce, err := decodeMegaFileKey(keyStr)
	if err != nil {
		return nil, 0, err
	}
	blk, err := aes.NewCipher(aesKey[:])
	if err != nil {
		return nil, 0, err
	}

	for attempt := 0; attempt < 2; attempt++ {
		dlURL, _, totalSize, err := m.getMegaFileInfo(ctx, handle, keyStr, attempt > 0)
		if err != nil {
			return nil, 0, err
		}
		if totalSize == 0 {
			return []byte{}, 0, nil
		}

		reqStart := start
		reqEnd := end
		if reqStart < 0 {
			reqStart = totalSize + reqStart
			if reqStart < 0 {
				reqStart = 0
			}
			reqEnd = totalSize - 1
		}
		if reqEnd < 0 || reqEnd >= totalSize {
			reqEnd = totalSize - 1
		}
		if reqStart >= totalSize || reqEnd < reqStart {
			return []byte{}, totalSize, nil
		}

		blockIdx := uint64(reqStart / aes.BlockSize)
		alignedStart := int64(blockIdx) * aes.BlockSize
		skip := int(reqStart - alignedStart)
		wantLen := int(reqEnd - reqStart + 1)

		rangeURL := fmt.Sprintf("%s/%d-%d", strings.TrimRight(dlURL, "/"), alignedStart, reqEnd)
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, rangeURL, nil)
		if err != nil {
			return nil, 0, err
		}
		req.Header.Set("User-Agent", defaultUserAgent)

		resp, err := m.httpClient.Do(req)
		if err != nil {
			return nil, 0, err
		}
		if (resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden || resp.StatusCode == http.StatusGone || resp.StatusCode == 509) && attempt == 0 {
			_ = resp.Body.Close()
			continue
		}
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			_ = resp.Body.Close()
			return nil, 0, fmt.Errorf("MEGA HTTP %d during range fetch (%d-%d)", resp.StatusCode, reqStart, reqEnd)
		}
		enc, readErr := io.ReadAll(io.LimitReader(resp.Body, 48*1024*1024))
		_ = resp.Body.Close()
		if readErr != nil {
			return nil, 0, readErr
		}
		if len(enc) <= skip {
			return []byte{}, totalSize, nil
		}

		var iv [aes.BlockSize]byte
		copy(iv[0:8], nonce[:])
		binary.BigEndian.PutUint64(iv[8:16], blockIdx)
		plain := make([]byte, len(enc))
		cipher.NewCTR(blk, iv[:]).XORKeyStream(plain, enc)

		sliced := plain[skip:]
		if len(sliced) > wantLen {
			sliced = sliced[:wantLen]
		}
		return sliced, totalSize, nil
	}
	return nil, 0, errors.New("MEGA range fetch failed after retry")
}

func (m *Manager) indexMegaURL(ctx context.Context, rawURL, handle, keyStr string) (SourceInfo, []Entry) {
	info := SourceInfo{
		URL:     rawURL,
		APIHost: megaAPIHostLabel,
		Code:    handle,
		Label:   handle,
	}

	_, fileName, fileSize, err := m.getMegaFileInfo(ctx, handle, keyStr, false)
	if err != nil {
		info.Error = err.Error()
		return info, nil
	}

	info.TotalSize = fileSize
	info.Label = fileName

	if strings.HasSuffix(strings.ToLower(fileName), ".zip") && fileSize >= 22 {
		zipPrefix := strings.TrimSuffix(fileName, path.Ext(fileName))
		info.Label = zipPrefix
		info.Kind = "zip"
		zEntries, zErr := m.indexRemoteZipWithRange(
			ctx,
			func(start, end int64) ([]byte, int64, error) {
				return m.megaRangeFetch(ctx, handle, keyStr, start, end)
			},
			megaAPIHostLabel,
			handle,
			keyStr,
			0,
			"mega_zip_entry",
			zipPrefix,
			zipPrefix,
		)
		if zErr != nil {
			info.Error = zErr.Error()
			return info, nil
		}
		info.FileCount = len(zEntries)
		return info, zEntries
	}

	info.Kind = "file"
	entries := []Entry{
		{
			Path:        fileName,
			Name:        fileName,
			Ext:         cleanExt(fileName),
			Size:        fileSize,
			Kind:        "mega_file",
			SourceLabel: fileName,
			SourceCode:  handle,
			APIHost:     megaAPIHostLabel,
			MegaKey:     keyStr,
		},
	}
	info.FileCount = 1
	return info, entries
}
