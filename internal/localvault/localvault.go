package localvault

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// Item represents a saved local 3D model spec, Luau snippet, or project note.
type Item struct {
	ID        string   `json:"id"`
	Title     string   `json:"title"`
	Kind      string   `json:"kind"` // "model3d", "note", "script", "plan"
	Tags      []string `json:"tags"`
	Summary   string   `json:"summary"`
	Content   string   `json:"content"`
	CreatedAt string   `json:"createdAt"`
	UpdatedAt string   `json:"updatedAt"`
}

// ItemMeta omits the full content body for compact list/search responses.
type ItemMeta struct {
	ID        string   `json:"id"`
	Title     string   `json:"title"`
	Kind      string   `json:"kind"`
	Tags      []string `json:"tags"`
	Summary   string   `json:"summary"`
	SizeBytes int      `json:"sizeBytes"`
	CreatedAt string   `json:"createdAt"`
	UpdatedAt string   `json:"updatedAt"`
}

// Checkpoint represents a durable named snapshot of a scene or project state.
type Checkpoint struct {
	ID        string         `json:"id"`
	Name      string         `json:"name"`
	Note      string         `json:"note"`
	Data      map[string]any `json:"data"`
	CreatedAt string         `json:"createdAt"`
}

// CheckpointMeta is a compact summary of a saved checkpoint.
type CheckpointMeta struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Note      string `json:"note"`
	CreatedAt string `json:"createdAt"`
}

// Store manages local vault items and durable checkpoints on disk.
type Store struct {
	mu             sync.RWMutex
	vaultDir       string
	checkpointsDir string
}

// NewStore creates a Local Vault & Checkpoint store rooted at baseDir.
func NewStore(baseDir string) *Store {
	if strings.TrimSpace(baseDir) == "" {
		if cfgDir, err := os.UserConfigDir(); err == nil && cfgDir != "" {
			baseDir = filepath.Join(cfgDir, "CloudCodeDesktopOSS")
		} else {
			baseDir = "."
		}
	}
	return &Store{
		vaultDir:       filepath.Join(filepath.Clean(baseDir), "vault"),
		checkpointsDir: filepath.Join(filepath.Clean(baseDir), "checkpoints"),
	}
}

// SaveItem creates or updates a local vault item atomically.
func (s *Store) SaveItem(id, title, kind string, tags []string, summary, content string) (Item, error) {
	title = strings.TrimSpace(title)
	if title == "" && strings.TrimSpace(id) == "" {
		return Item{}, errors.New("title or id is required")
	}
	if title == "" {
		title = strings.TrimSpace(id)
	}
	cleanID := sanitizeID(id)
	if cleanID == "" {
		cleanID = sanitizeID(title)
	}
	if cleanID == "" {
		// Deterministic hash ID for non-ASCII titles (e.g. Chinese/Japanese/Arabic/Cyrillic) so updates overwrite cleanly.
		sum := sha256.Sum256([]byte(strings.ToLower(title)))
		cleanID = "item-" + hex.EncodeToString(sum[:6])
	}

	kind = normalizeKind(kind)
	cleanTags := normalizeTags(tags)
	if strings.TrimSpace(summary) == "" {
		summary = makePreview(content, 160)
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	if err := os.MkdirAll(s.vaultDir, 0o755); err != nil {
		return Item{}, err
	}
	target := filepath.Join(s.vaultDir, cleanID+".json")
	now := time.Now().UTC().Format(time.RFC3339)

	createdAt := now
	if existing, err := readItemFile(target); err == nil && existing.CreatedAt != "" {
		createdAt = existing.CreatedAt
	}

	item := Item{
		ID:        cleanID,
		Title:     title,
		Kind:      kind,
		Tags:      cleanTags,
		Summary:   strings.TrimSpace(summary),
		Content:   content,
		CreatedAt: createdAt,
		UpdatedAt: now,
	}

	if err := writeJSONAtomic(s.vaultDir, target, item); err != nil {
		return Item{}, err
	}
	return item, nil
}

// ReadItem loads a single local vault item by ID.
func (s *Store) ReadItem(id string) (Item, error) {
	cleanID := sanitizeID(id)
	if cleanID == "" {
		return Item{}, errors.New("valid item id is required")
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	return readItemFile(filepath.Join(s.vaultDir, cleanID+".json"))
}

// DeleteItem removes a local vault item by ID.
func (s *Store) DeleteItem(id string) error {
	cleanID := sanitizeID(id)
	if cleanID == "" {
		return errors.New("valid item id is required")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	err := os.Remove(filepath.Join(s.vaultDir, cleanID+".json"))
	if errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("vault item %q not found", cleanID)
	}
	return err
}

// SearchItems filters local vault items by query, optional kind, and limit.
func (s *Store) SearchItems(query, kind string, limit int) ([]ItemMeta, error) {
	if limit <= 0 {
		limit = 40
	}
	if limit > 200 {
		limit = 200
	}
	qTerms := strings.Fields(strings.ToLower(strings.TrimSpace(query)))
	kindLow := strings.ToLower(strings.TrimSpace(kind))

	s.mu.RLock()
	defer s.mu.RUnlock()

	entries, err := os.ReadDir(s.vaultDir)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return []ItemMeta{}, nil
		}
		return nil, err
	}

	items := make([]ItemMeta, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(strings.ToLower(entry.Name()), ".json") {
			continue
		}
		item, err := readItemFile(filepath.Join(s.vaultDir, entry.Name()))
		if err != nil {
			continue
		}
		if kindLow != "" && strings.ToLower(item.Kind) != kindLow {
			continue
		}
		if len(qTerms) > 0 {
			haystack := strings.ToLower(item.ID + " " + item.Title + " " + item.Kind + " " + strings.Join(item.Tags, " ") + " " + item.Summary)
			matched := true
			for _, term := range qTerms {
				if !strings.Contains(haystack, term) {
					matched = false
					break
				}
			}
			if !matched {
				continue
			}
		}
		items = append(items, ItemMeta{
			ID:        item.ID,
			Title:     item.Title,
			Kind:      item.Kind,
			Tags:      item.Tags,
			Summary:   item.Summary,
			SizeBytes: len(item.Content),
			CreatedAt: item.CreatedAt,
			UpdatedAt: item.UpdatedAt,
		})
	}

	sort.Slice(items, func(i, j int) bool {
		return items[i].UpdatedAt > items[j].UpdatedAt
	})
	if len(items) > limit {
		items = items[:limit]
	}
	return items, nil
}

// SaveCheckpoint writes a durable named JSON snapshot.
func (s *Store) SaveCheckpoint(name, note string, data map[string]any) (Checkpoint, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return Checkpoint{}, errors.New("checkpoint name is required")
	}
	if data == nil {
		data = map[string]any{}
	}
	slug := sanitizeID(name)
	if slug == "" {
		slug = "checkpoint"
	}
	now := time.Now().UTC()
	id := fmt.Sprintf("%s_%s", now.Format("20060102-150405"), slug)

	cp := Checkpoint{
		ID:        id,
		Name:      name,
		Note:      strings.TrimSpace(note),
		Data:      data,
		CreatedAt: now.Format(time.RFC3339),
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	if err := os.MkdirAll(s.checkpointsDir, 0o755); err != nil {
		return Checkpoint{}, err
	}
	target := filepath.Join(s.checkpointsDir, id+".json")
	if err := writeJSONAtomic(s.checkpointsDir, target, cp); err != nil {
		return Checkpoint{}, err
	}
	return cp, nil
}

// ListCheckpoints returns saved checkpoints newest first.
func (s *Store) ListCheckpoints(limit int) ([]CheckpointMeta, error) {
	if limit <= 0 {
		limit = 30
	}
	s.mu.RLock()
	defer s.mu.RUnlock()

	entries, err := os.ReadDir(s.checkpointsDir)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return []CheckpointMeta{}, nil
		}
		return nil, err
	}

	out := make([]CheckpointMeta, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(strings.ToLower(entry.Name()), ".json") {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(s.checkpointsDir, entry.Name()))
		if err != nil {
			continue
		}
		var cp Checkpoint
		if err := json.Unmarshal(raw, &cp); err != nil {
			continue
		}
		out = append(out, CheckpointMeta{
			ID:        cp.ID,
			Name:      cp.Name,
			Note:      cp.Note,
			CreatedAt: cp.CreatedAt,
		})
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt > out[j].CreatedAt
	})
	if len(out) > limit {
		out = out[:limit]
	}
	return out, nil
}

// LoadCheckpoint reads a saved checkpoint by exact ID or matching name suffix.
func (s *Store) LoadCheckpoint(idOrName string) (Checkpoint, error) {
	key := sanitizeID(idOrName)
	if key == "" {
		return Checkpoint{}, errors.New("checkpoint id or name is required")
	}
	s.mu.RLock()
	defer s.mu.RUnlock()

	exact := filepath.Join(s.checkpointsDir, key+".json")
	if raw, err := os.ReadFile(exact); err == nil {
		var cp Checkpoint
		if err := json.Unmarshal(raw, &cp); err == nil {
			return cp, nil
		}
	}

	entries, err := os.ReadDir(s.checkpointsDir)
	if err != nil {
		return Checkpoint{}, fmt.Errorf("checkpoint %q not found", idOrName)
	}
	var best Checkpoint
	found := false
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(strings.ToLower(entry.Name()), ".json") {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(s.checkpointsDir, entry.Name()))
		if err != nil {
			continue
		}
		var cp Checkpoint
		if err := json.Unmarshal(raw, &cp); err != nil {
			continue
		}
		if strings.EqualFold(cp.ID, idOrName) || strings.EqualFold(cp.Name, idOrName) || strings.HasSuffix(strings.ToLower(cp.ID), "_"+key) {
			if !found || cp.CreatedAt > best.CreatedAt {
				best = cp
				found = true
			}
		}
	}
	if !found {
		return Checkpoint{}, fmt.Errorf("checkpoint %q not found", idOrName)
	}
	return best, nil
}

func readItemFile(path string) (Item, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return Item{}, err
	}
	var item Item
	if err := json.Unmarshal(raw, &item); err != nil {
		return Item{}, err
	}
	if item.Tags == nil {
		item.Tags = []string{}
	}
	return item, nil
}

func writeJSONAtomic(dir, target string, v any) error {
	payload, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	payload = append(payload, '\n')
	tmp, err := os.CreateTemp(dir, ".tmp-*.json")
	if err != nil {
		return err
	}
	tmpPath := tmp.Name()
	if _, err := tmp.Write(payload); err != nil {
		_ = tmp.Close()
		_ = os.Remove(tmpPath)
		return err
	}
	if err := tmp.Close(); err != nil {
		_ = os.Remove(tmpPath)
		return err
	}
	return os.Rename(tmpPath, target)
}

func sanitizeID(raw string) string {
	low := strings.ToLower(strings.TrimSpace(raw))
	var b strings.Builder
	prevDash := false
	for _, r := range low {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '_' || r == '-' {
			b.WriteRune(r)
			prevDash = false
		} else if !prevDash && b.Len() > 0 {
			b.WriteByte('-')
			prevDash = true
		}
	}
	return strings.Trim(b.String(), "-_")
}

func normalizeKind(kind string) string {
	switch strings.ToLower(strings.TrimSpace(kind)) {
	case "model3d", "3d", "model":
		return "model3d"
	case "script", "luau", "code":
		return "script"
	case "plan":
		return "plan"
	default:
		return "note"
	}
}

func normalizeTags(tags []string) []string {
	seen := make(map[string]bool)
	out := make([]string, 0, len(tags))
	for _, t := range tags {
		c := strings.ToLower(strings.TrimSpace(t))
		if c == "" || seen[c] {
			continue
		}
		seen[c] = true
		out = append(out, c)
	}
	return out
}

func makePreview(content string, maxRunes int) string {
	flat := strings.Join(strings.Fields(content), " ")
	runes := []rune(flat)
	if len(runes) <= maxRunes {
		return flat
	}
	return string(runes[:maxRunes]) + "..."
}
