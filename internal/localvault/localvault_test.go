package localvault

import (
	"testing"
)

func TestLocalVaultAndCheckpointsCRUD(t *testing.T) {
	store := NewStore(t.TempDir())

	item, err := store.SaveItem("", "Stud Voxel House", "model3d", []string{"stud", "house", "voxel"}, "Cozy two-story voxel house", `{"parts":[]}`)
	if err != nil {
		t.Fatalf("SaveItem failed: %v", err)
	}
	if item.ID != "stud-voxel-house" || item.Kind != "model3d" {
		t.Fatalf("unexpected item: %+v", item)
	}

	found, err := store.SearchItems("voxel", "model3d", 10)
	if err != nil || len(found) != 1 || found[0].ID != item.ID {
		t.Fatalf("SearchItems mismatch: %+v err=%v", found, err)
	}

	loaded, err := store.ReadItem(item.ID)
	if err != nil || loaded.Content != `{"parts":[]}` {
		t.Fatalf("ReadItem mismatch: %+v err=%v", loaded, err)
	}

	if err := store.DeleteItem(item.ID); err != nil {
		t.Fatalf("DeleteItem failed: %v", err)
	}

	cp, err := store.SaveCheckpoint("Before Roof Tweaks", "Stable base", map[string]any{"parts": 24})
	if err != nil {
		t.Fatalf("SaveCheckpoint failed: %v", err)
	}

	list, err := store.ListCheckpoints(10)
	if err != nil || len(list) != 1 || list[0].ID != cp.ID {
		t.Fatalf("ListCheckpoints mismatch: %+v err=%v", list, err)
	}

	gotCP, err := store.LoadCheckpoint("Before Roof Tweaks")
	if err != nil || gotCP.ID != cp.ID {
		t.Fatalf("LoadCheckpoint mismatch: %+v err=%v", gotCP, err)
	}
}
