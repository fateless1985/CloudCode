package skills

import (
	"os"
	"path/filepath"
	"testing"
)

func TestSkillsListSaveReadDelete(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "skills")

	// Non-existent dir returns empty slice, no error.
	empty, err := ListSkills(dir)
	if err != nil {
		t.Fatalf("ListSkills missing dir error: %v", err)
	}
	if len(empty) != 0 {
		t.Fatalf("expected empty list, got %d", len(empty))
	}

	contentA := "# Alpha Skill\n\nWrite clean Luau code with `--!strict`."
	contentB := "# Beta Skill\n\nUse stud-aligned parts."
	if err := SaveSkill(dir, "beta.md", contentB); err != nil {
		t.Fatalf("SaveSkill beta failed: %v", err)
	}
	if err := SaveSkill(dir, "alpha.md", contentA); err != nil {
		t.Fatalf("SaveSkill alpha failed: %v", err)
	}
	// Non-.md files and subdirectories must be ignored by ListSkills.
	if err := os.WriteFile(filepath.Join(dir, "ignored.txt"), []byte("ignore"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(dir, "subdir.md"), 0o755); err != nil {
		t.Fatal(err)
	}

	items, err := ListSkills(dir)
	if err != nil {
		t.Fatalf("ListSkills failed: %v", err)
	}
	if len(items) != 2 {
		t.Fatalf("expected 2 skills, got %d (%+v)", len(items), items)
	}
	if items[0].Filename != "alpha.md" || items[0].Name != "Alpha Skill" || items[0].SizeBytes != int64(len(contentA)) {
		t.Fatalf("unexpected alpha item: %+v", items[0])
	}
	if items[1].Filename != "beta.md" || items[1].Name != "Beta Skill" {
		t.Fatalf("unexpected beta item: %+v", items[1])
	}

	readItem, err := ReadSkill(dir, "alpha.md")
	if err != nil {
		t.Fatalf("ReadSkill failed: %v", err)
	}
	if readItem.Content != contentA || readItem.Preview == "" {
		t.Fatalf("unexpected ReadSkill result: %+v", readItem)
	}

	if err := DeleteSkill(dir, "alpha.md"); err != nil {
		t.Fatalf("DeleteSkill failed: %v", err)
	}
	afterDelete, err := ListSkills(dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(afterDelete) != 1 || afterDelete[0].Filename != "beta.md" {
		t.Fatalf("expected only beta.md after delete, got %+v", afterDelete)
	}
}

func TestSkillsPathTraversalGuard(t *testing.T) {
	dir := t.TempDir()
	outsideFile := filepath.Join(filepath.Dir(dir), "outside.md")
	_ = os.WriteFile(outsideFile, []byte("# Outside"), 0o600)

	invalidNames := []string{
		"",
		"   ",
		"../outside.md",
		`..\outside.md`,
		"a/../b.md",
		"sub/a.md",
		`sub\a.md`,
		"/etc/passwd.md",
		`C:\temp\evil.md`,
		"C:evil.md",
		"notmarkdown.txt",
		".md",
		"..",
		".",
		" leading.md",
		"trailing.md ",
		"bad\x00.md",
	}

	for _, name := range invalidNames {
		if err := SaveSkill(dir, name, "# bad"); err == nil {
			t.Fatalf("SaveSkill unexpectedly accepted %q", name)
		}
		if _, err := ReadSkill(dir, name); err == nil {
			t.Fatalf("ReadSkill unexpectedly accepted %q", name)
		}
		if err := DeleteSkill(dir, name); err == nil {
			t.Fatalf("DeleteSkill unexpectedly accepted %q", name)
		}
	}
}
