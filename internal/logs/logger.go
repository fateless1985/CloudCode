package logs

import (
	"fmt"
	"strings"
	"sync"
	"time"
)

const DefaultCapacity = 500

// LogEntry represents a single structured log record emitted to the UI and callers.
type LogEntry struct {
	Ts      string `json:"ts"`
	Level   string `json:"level"`
	Source  string `json:"source"`
	Message string `json:"message"`
}

// Subscriber receives newly recorded log entries in real time.
type Subscriber func(LogEntry)

// Logger is a thread-safe fixed-capacity ring-buffer logger with live subscribers.
type Logger struct {
	mu      sync.RWMutex
	ring    []LogEntry
	cap     int
	head    int
	count   int
	nextSub uint64
	subs    map[uint64]Subscriber
}

// New creates a Logger with the specified ring capacity (DefaultCapacity when <= 0).
func New(capacity int) *Logger {
	if capacity <= 0 {
		capacity = DefaultCapacity
	}
	return &Logger{
		ring: make([]LogEntry, capacity),
		cap:  capacity,
		subs: make(map[uint64]Subscriber),
	}
}

// Subscribe registers a callback for every subsequent log entry and returns an unsubscribe func.
func (l *Logger) Subscribe(fn Subscriber) func() {
	if l == nil || fn == nil {
		return func() {}
	}
	l.mu.Lock()
	id := l.nextSub
	l.nextSub++
	l.subs[id] = fn
	l.mu.Unlock()

	return func() {
		l.mu.Lock()
		delete(l.subs, id)
		l.mu.Unlock()
	}
}

// Log records a log entry and notifies active subscribers outside the internal lock.
func (l *Logger) Log(level, source, message string) {
	if l == nil {
		return
	}
	lvl := strings.ToUpper(strings.TrimSpace(level))
	if lvl == "" {
		lvl = "INFO"
	}
	src := strings.TrimSpace(source)
	if src == "" {
		src = "app"
	}
	entry := LogEntry{
		Ts:      time.Now().UTC().Format("2006-01-02T15:04:05.000Z"),
		Level:   lvl,
		Source:  src,
		Message: message,
	}

	l.mu.Lock()
	idx := (l.head + l.count) % l.cap
	if l.count < l.cap {
		l.ring[idx] = entry
		l.count++
	} else {
		l.ring[l.head] = entry
		l.head = (l.head + 1) % l.cap
	}
	subs := make([]Subscriber, 0, len(l.subs))
	for _, sub := range l.subs {
		subs = append(subs, sub)
	}
	l.mu.Unlock()

	for _, sub := range subs {
		sub(entry)
	}
}

// Info logs an INFO entry.
func (l *Logger) Info(source, message string) {
	l.Log("INFO", source, message)
}

// Warn logs a WARN entry.
func (l *Logger) Warn(source, message string) {
	l.Log("WARN", source, message)
}

// Error logs an ERROR entry.
func (l *Logger) Error(source, message string) {
	l.Log("ERROR", source, message)
}

// Infof logs a formatted INFO entry.
func (l *Logger) Infof(source, format string, args ...any) {
	l.Log("INFO", source, fmt.Sprintf(format, args...))
}

// Warnf logs a formatted WARN entry.
func (l *Logger) Warnf(source, format string, args ...any) {
	l.Log("WARN", source, fmt.Sprintf(format, args...))
}

// Errorf logs a formatted ERROR entry.
func (l *Logger) Errorf(source, format string, args ...any) {
	l.Log("ERROR", source, fmt.Sprintf(format, args...))
}

// GetLogs returns up to limit most recent entries in chronological order (oldest to newest).
// When limit <= 0, all buffered entries are returned.
func (l *Logger) GetLogs(limit int) []LogEntry {
	if l == nil {
		return []LogEntry{}
	}
	l.mu.RLock()
	defer l.mu.RUnlock()

	if l.count == 0 {
		return []LogEntry{}
	}

	n := l.count
	startOffset := 0
	if limit > 0 && limit < l.count {
		n = limit
		startOffset = l.count - limit
	}

	out := make([]LogEntry, n)
	for i := 0; i < n; i++ {
		pos := (l.head + startOffset + i) % l.cap
		out[i] = l.ring[pos]
	}
	return out
}

// Clear removes all buffered log entries.
func (l *Logger) Clear() {
	if l == nil {
		return
	}
	l.mu.Lock()
	for i := 0; i < l.cap; i++ {
		l.ring[i] = LogEntry{}
	}
	l.head = 0
	l.count = 0
	l.mu.Unlock()
}

// Len returns the current number of buffered log entries.
func (l *Logger) Len() int {
	if l == nil {
		return 0
	}
	l.mu.RLock()
	defer l.mu.RUnlock()
	return l.count
}
