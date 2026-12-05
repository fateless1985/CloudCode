package logs

import (
	"fmt"
	"sync"
	"testing"
)

func TestLoggerRingBufferAndLimits(t *testing.T) {
	l := New(3)
	l.Info("src1", "one")
	l.Warn("src2", "two")
	l.Error("src3", "three")
	l.Info("src4", "four")

	if l.Len() != 3 {
		t.Fatalf("expected buffer len 3, got %d", l.Len())
	}

	all := l.GetLogs(0)
	if len(all) != 3 {
		t.Fatalf("expected 3 entries, got %d", len(all))
	}
	if all[0].Message != "two" || all[1].Message != "three" || all[2].Message != "four" {
		t.Fatalf("unexpected ring buffer order/eviction: %+v", all)
	}
	if all[0].Level != "WARN" || all[1].Level != "ERROR" || all[2].Level != "INFO" {
		t.Fatalf("unexpected levels: %+v", all)
	}
	if all[0].Ts == "" {
		t.Fatalf("expected timestamp to be populated")
	}

	lastTwo := l.GetLogs(2)
	if len(lastTwo) != 2 || lastTwo[0].Message != "three" || lastTwo[1].Message != "four" {
		t.Fatalf("GetLogs(2) mismatch: %+v", lastTwo)
	}

	l.Clear()
	if l.Len() != 0 {
		t.Fatalf("expected Len 0 after Clear, got %d", l.Len())
	}
	if got := l.GetLogs(10); len(got) != 0 {
		t.Fatalf("expected empty logs after Clear, got %+v", got)
	}
}

func TestLoggerSubscriberAndConcurrency(t *testing.T) {
	l := New(50)

	var mu sync.Mutex
	var received []LogEntry
	unsub := l.Subscribe(func(e LogEntry) {
		mu.Lock()
		received = append(received, e)
		mu.Unlock()
	})

	l.Info("bridge", "started")
	l.Error("mcp", "failed")
	unsub()
	l.Warn("bridge", "after-unsub")

	mu.Lock()
	if len(received) != 2 {
		t.Fatalf("expected 2 subscriber deliveries before unsub, got %d", len(received))
	}
	if received[0].Message != "started" || received[1].Message != "failed" {
		t.Fatalf("unexpected subscriber entries: %+v", received)
	}
	mu.Unlock()

	var wg sync.WaitGroup
	for g := 0; g < 8; g++ {
		wg.Add(1)
		go func(id int) {
			defer wg.Done()
			for i := 0; i < 40; i++ {
				l.Infof("worker", "g=%d i=%d", id, i)
				_ = l.GetLogs(10)
			}
		}(g)
	}
	wg.Wait()

	if l.Len() != 50 {
		t.Fatalf("expected full ring buffer (50), got %d", l.Len())
	}
	entries := l.GetLogs(5)
	if len(entries) != 5 {
		t.Fatalf("expected 5 entries, got %d", len(entries))
	}
	for _, e := range entries {
		if e.Message == "" || fmt.Sprintf("%s", e.Level) == "" {
			t.Fatalf("invalid concurrent entry: %+v", e)
		}
	}
}
