package skills

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

const maxPreviewRunes = 160

// SkillItem represents a markdown skill document stored in the skills directory.
type SkillItem struct {
	Name      string `json:"name"`
	Filename  string `json:"filename"`
	Path      string `json:"path"`
	SizeBytes int64  `json:"sizeBytes"`
	Preview   string `json:"preview"`
	Content   string `json:"content"`
}

// ListSkills reads all top-level .md files inside dir, sorted alphabetically by filename.
func ListSkills(dir string) ([]SkillItem, error) {
	absDir, err := resolveDir(dir)
	if err != nil {
		return nil, err
	}

	info, err := os.Stat(absDir)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return []SkillItem{}, nil
		}
		return nil, fmt.Errorf("stat skills dir %q: %w", absDir, err)
	}
	if !info.IsDir() {
		return nil, fmt.Errorf("skills path %q is not a directory", absDir)
	}

	entries, err := os.ReadDir(absDir)
	if err != nil {
		return nil, fmt.Errorf("read skills dir %q: %w", absDir, err)
	}

	items := make([]SkillItem, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		name := entry.Name()
		if !isMarkdownFilename(name) {
			continue
		}
		item, readErr := ReadSkill(absDir, name)
		if readErr != nil {
			continue
		}
		items = append(items, item)
	}

	sort.Slice(items, func(i, j int) bool {
		return strings.ToLower(items[i].Filename) < strings.ToLower(items[j].Filename)
	})
	return items, nil
}

// ReadSkill validates filename and reads a single .md skill file from dir.
func ReadSkill(dir, filename string) (SkillItem, error) {
	targetPath, err := resolveSkillPath(dir, filename)
	if err != nil {
		return SkillItem{}, err
	}

	info, err := os.Stat(targetPath)
	if err != nil {
		return SkillItem{}, fmt.Errorf("stat skill %q: %w", filename, err)
	}
	if info.IsDir() {
		return SkillItem{}, fmt.Errorf("skill path %q is a directory", filename)
	}

	data, err := os.ReadFile(targetPath)
	if err != nil {
		return SkillItem{}, fmt.Errorf("read skill %q: %w", filename, err)
	}

	content := string(data)
	return SkillItem{
		Name:      extractTitle(filename, content),
		Filename:  filename,
		Path:      targetPath,
		SizeBytes: int64(len(data)),
		Preview:   extractPreview(content),
		Content:   content,
	}, nil
}

// SaveSkill validates filename and writes content into dir, creating dir if needed.
func SaveSkill(dir, filename, content string) error {
	absDir, err := resolveDir(dir)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(absDir, 0o755); err != nil {
		return fmt.Errorf("create skills dir %q: %w", absDir, err)
	}

	targetPath, err := resolveSkillPath(absDir, filename)
	if err != nil {
		return err
	}

	tmpFile, err := os.CreateTemp(absDir, ".skill-*.tmp")
	if err != nil {
		return fmt.Errorf("create temp skill file: %w", err)
	}
	tmpPath := tmpFile.Name()
	cleanup := true
	defer func() {
		if cleanup {
			_ = os.Remove(tmpPath)
		}
	}()

	if _, err := tmpFile.WriteString(content); err != nil {
		_ = tmpFile.Close()
		return fmt.Errorf("write skill %q: %w", filename, err)
	}
	if err := tmpFile.Close(); err != nil {
		return fmt.Errorf("close temp skill %q: %w", filename, err)
	}
	if err := os.Rename(tmpPath, targetPath); err != nil {
		return fmt.Errorf("save skill %q: %w", filename, err)
	}
	cleanup = false
	return nil
}

// DeleteSkill validates filename and removes the .md file from dir.
func DeleteSkill(dir, filename string) error {
	targetPath, err := resolveSkillPath(dir, filename)
	if err != nil {
		return err
	}
	info, err := os.Stat(targetPath)
	if err != nil {
		return fmt.Errorf("delete skill %q: %w", filename, err)
	}
	if info.IsDir() {
		return fmt.Errorf("cannot delete directory %q", filename)
	}
	if err := os.Remove(targetPath); err != nil {
		return fmt.Errorf("delete skill %q: %w", filename, err)
	}
	return nil
}

func resolveDir(dir string) (string, error) {
	trimmed := strings.TrimSpace(dir)
	if trimmed == "" {
		return "", errors.New("skills directory path must not be empty")
	}
	absDir, err := filepath.Abs(filepath.Clean(trimmed))
	if err != nil {
		return "", fmt.Errorf("resolve skills directory %q: %w", dir, err)
	}
	return absDir, nil
}

func validateSkillFilename(filename string) error {
	if filename == "" || strings.TrimSpace(filename) == "" {
		return errors.New("invalid skill filename: must not be empty")
	}
	if filename != strings.TrimSpace(filename) {
		return errors.New("invalid skill filename: leading or trailing whitespace is not allowed")
	}
	if strings.ContainsRune(filename, '\x00') {
		return errors.New("invalid skill filename: null byte is not allowed")
	}
	if strings.Contains(filename, "..") {
		return errors.New("invalid skill filename: path traversal '..' is not allowed")
	}
	if strings.ContainsAny(filename, `/\`) {
		return errors.New("invalid skill filename: path separators are not allowed")
	}
	if strings.Contains(filename, ":") || filepath.VolumeName(filename) != "" || filepath.IsAbs(filename) {
		return errors.New("invalid skill filename: absolute or volume paths are not allowed")
	}
	if filename == "." || filepath.Base(filename) != filename {
		return errors.New("invalid skill filename: must be a plain filename")
	}
	if !isMarkdownFilename(filename) {
		return errors.New("invalid skill filename: must end with .md")
	}
	return nil
}

func isMarkdownFilename(filename string) bool {
	if len(filename) <= 3 {
		return false
	}
	return strings.EqualFold(filepath.Ext(filename), ".md")
}

func resolveSkillPath(dir, filename string) (string, error) {
	absDir, err := resolveDir(dir)
	if err != nil {
		return "", err
	}
	if err := validateSkillFilename(filename); err != nil {
		return "", err
	}

	target := filepath.Join(absDir, filename)
	absTarget, err := filepath.Abs(target)
	if err != nil {
		return "", fmt.Errorf("resolve target path: %w", err)
	}

	rel, err := filepath.Rel(absDir, absTarget)
	if err != nil || rel != filename || strings.HasPrefix(rel, "..") || filepath.IsAbs(rel) {
		return "", errors.New("invalid skill path: resolved path escapes skills directory")
	}

	if realDir, err := filepath.EvalSymlinks(absDir); err == nil {
		if realTarget, targetErr := filepath.EvalSymlinks(absTarget); targetErr == nil {
			realRel, relErr := filepath.Rel(realDir, realTarget)
			if relErr != nil || strings.HasPrefix(realRel, "..") || filepath.IsAbs(realRel) || realRel == "." {
				return "", errors.New("invalid skill path: symlink escapes skills directory")
			}
		}
	}

	return absTarget, nil
}

func extractTitle(filename, content string) string {
	lines := strings.Split(strings.ReplaceAll(content, "\r\n", "\n"), "\n")
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(trimmed, "#") {
			title := strings.TrimSpace(strings.TrimLeft(trimmed, "#"))
			if title != "" {
				return title
			}
		}
	}
	ext := filepath.Ext(filename)
	return strings.TrimSuffix(filename, ext)
}

func extractPreview(content string) string {
	normalized := strings.ReplaceAll(content, "\r\n", "\n")
	lines := strings.Split(normalized, "\n")

	var parts []string
	inCodeBlock := false
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(trimmed, "```") {
			inCodeBlock = !inCodeBlock
			continue
		}
		if inCodeBlock || trimmed == "" || strings.HasPrefix(trimmed, "#") {
			continue
		}
		cleaned := strings.TrimLeft(trimmed, "-*0123456789. ")
		if cleaned == "" {
			cleaned = trimmed
		}
		parts = append(parts, cleaned)
		if len(strings.Join(parts, " ")) >= maxPreviewRunes {
			break
		}
	}

	joined := strings.Join(strings.Fields(strings.Join(parts, " ")), " ")
	if joined == "" {
		joined = strings.Join(strings.Fields(normalized), " ")
	}

	runes := []rune(joined)
	if len(runes) > maxPreviewRunes {
		return strings.TrimSpace(string(runes[:maxPreviewRunes-3])) + "..."
	}
	return joined
}
