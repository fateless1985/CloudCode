package sysbridge

import (
	"context"
	"strings"
	"testing"
)

func TestValidateRobloxDocURL(t *testing.T) {
	valid := []string{
		"https://devforum.roblox.com/t/example/12345",
		"https://create.roblox.com/docs/reference/engine/classes/Part",
	}
	for _, raw := range valid {
		if _, err := ValidateRobloxDocURL(raw); err != nil {
			t.Fatalf("expected valid URL %q, got error: %v", raw, err)
		}
	}

	invalid := []string{
		"http://devforum.roblox.com/t/example/12345",
		"https://example.com/secret",
		"https://127.0.0.1/admin",
		"file:///C:/Windows/System32/drivers/etc/hosts",
	}
	for _, raw := range invalid {
		if _, err := ValidateRobloxDocURL(raw); err == nil {
			t.Fatalf("expected invalid URL %q to be rejected", raw)
		}
	}
}

func TestStripHTMLAndMissingBlender(t *testing.T) {
	cleaned := stripHTML(`<html><head><style>body{color:red}</style></head><body><h1>Hello &amp; World</h1><script>evil()</script><p>Line 2</p></body></html>`)
	if !strings.Contains(cleaned, "Hello & World") || !strings.Contains(cleaned, "Line 2") || strings.Contains(cleaned, "evil") {
		t.Fatalf("unexpected stripHTML output: %q", cleaned)
	}

	res, err := ConvertGLBWithBlender(context.Background(), "Z:\\nonexistent\\blender.exe", "", "", "blend", "test", t.TempDir())
	if err != nil {
		// If system happens to have Blender installed in PATH/Downloads, it would try to validate input instead of blenderMissing; only check when missing
		if !strings.Contains(err.Error(), "inputPath or glbBase64") {
			t.Fatalf("unexpected error: %v", err)
		}
		return
	}
	if !res.BlenderMissing {
		t.Fatalf("expected BlenderMissing when override missing and no local blender found, got %+v", res)
	}
}

func TestBlenderSemverSortAndSanitizeStem(t *testing.T) {
	if compareBlenderPathVersion(`C:\Program Files\Blender Foundation\Blender 4.9\blender.exe`, `C:\Program Files\Blender Foundation\Blender 4.10\blender.exe`) >= 0 {
		t.Fatalf("expected Blender 4.10 to sort newer than 4.9")
	}
	if got := sanitizeStem("  my_model.glb  "); got != "my_model" {
		t.Fatalf("expected sanitizeStem to trim trailing spaces before extension, got %q", got)
	}
	out, trunc := truncateRunes("İğne ğüşöç", 4)
	if !trunc || out != "İğne" {
		t.Fatalf("expected valid UTF-8 rune truncation, got trunc=%v out=%q", trunc, out)
	}
}
