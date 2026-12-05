# CloudCode Desktop OSS

**v1.0.0** — an open-source, clean-room Wails v2 desktop bridge and MCP studio for **Roblox Studio** (**CloudCode**). It detects local Roblox Studio installations, manages stdio JSON-RPC 2.0 MCP child processes, serves a loopback-only HTTP/WebSocket bridge (`ws://127.0.0.1:17615`, configurable to `17613`), runs the **CloudConnect** companion server for phone / tablet / laptop remote control (QR or USB), and provides an English-only desktop UI with a **Liquid Glass** default theme (plus **Cloud Sky Light**, **Cloud Slate**, **Midnight OLED**, **Midnight Ink**, and a festive **Xmas** theme) for live tool testing, Markdown skill editing, AI chat with the optional full-computer **Cloud Agent**, a built-in **3D Studio**, API key management, and log inspection.

Licensed under the [MIT License](LICENSE).

---

## Clean-Room Architecture

```text
+-------------------------------------------------------------------+
|               CloudCode Desktop OSS (Wails v2 / WebView2)         |
|                                                                   |
|  +-----------------------------+    Wails Bindings & Events       |
|  | frontend/dist/              |  <---------------------------->  |
|  | Zero-build Vanilla HTML/CSS |    "bridge:log", "bridge:status" |
|  | /JS (Liquid Glass, 6 themes,|                                  |
|  |  English-only, 11 views)    |                                  |
|  +-----------------------------+                                  |
|                                               |                   |
|                                    +----------v----------+        |
|                                    | main.go / app.go    |        |
|                                    | App Lifecycle & API |        |
|                                    +----------+----------+        |
|                                               |                   |
|        +-----------------+--------------------+---------------+   |
|        |                 |                    |               |   |
|  +-----v------+   +------v-------+    +-------v------+  +-----v-+ |
|  | internal/  |   | internal/mcp |    | internal/    |  | int/  | |
|  | bridge     |   | Stdio MCP    |    | config       |  | logs  | |
|  | 127.0.0.1  |   | Manager      |    | & skills     |  | Ring  | |
|  | WS + /health   | + Win JobObj |    | (.md CRUD)   |  | Buf   | |
|  +-----+------+   +------+-------+    +--------------+  +-------+ |
+--------|-----------------|----------------------------------------+
         |                 |
         | ws://127.0.0.1  | stdio JSON-RPC 2.0 (Job Object guarded)
         v                 v
  Browser Extensions   StudioMCP.exe / Custom MCP Servers
  & Local Clients      (Roblox Studio)
```

### Package Layout

- **`main.go`, `app.go`, `app_types.go`, `cloudconnect_app.go`, `resources.go`** — Wails v2 entrypoint (`//go:embed all:frontend/dist`, window title `CloudCode`, default `1240x800`), lifecycle wiring (`OnStartup` / `OnShutdown`), and 35+ bound desktop methods.
- **`frontend/dist/`** — Zero-build English-only Liquid Glass UI (`index.html`, `app.css`, `app.js`, `assets/`) with 6 selectable themes, 4 liquid-glass materials, a 3-slot accent customizer, the **Spotlight** command palette (**Ctrl+K**) with **Quick Look** (**Space**), and 11 views (including **CloudConnect**, **AI Chat**, **3D Studio** and **API**).
- **`internal/bridge/`** — Loopback-only (`127.0.0.1`) HTTP `/health` and WebSocket (`/`, `/ws`) server with origin checks, the sanitized `config/appearance` op, `cloudconnect/*` op routing, and unsolicited broadcast push support.
- **`internal/cloudconnect/`** — CloudConnect companion server (default port `17616`): rotating one-time QR pairing tokens + 6-digit session PINs, 24h session tokens, an embedded responsive remote UI (`/`), live status/log/pending-approval push events, remote prompt/approve/undo/theme/tool_call ops, paired-device persistence, and the ADB USB reverse tunnel (`adb reverse tcp:port tcp:port`).
- **`internal/mcp/`** — Stdio JSON-RPC 2.0 MCP process manager (`initialize`, `tools/list`, `tools/call`) using Windows Job Objects (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`) for orphan-free shutdown.
- **`internal/config/`** — Atomic JSON config persistence (`%APPDATA%\CloudCodeDesktopOSS\config.json`), normalization (`language: "en"`, `theme: "liquid-glass"` default across all 6 themes, default bridge port `17615`, CloudConnect port `17616`), and `%LOCALAPPDATA%\Roblox\Versions` auto-detection.
- **`extension/`** — The MIT-licensed CloudCode browser extension (MV3): confirmed-send delivery with background-driven watchdog ticks (tab switches never drop messages), CloudCode system messages and code snippets collapsed into tiny Liquid Glass pills, 4 HUD glass materials synced from the desktop theme, and CloudConnect remote prompt/approval routing.
- **`internal/skills/`** — Path-traversal-safe `.md` skill file reader/writer/deleter.
- **`internal/logs/`** — Thread-safe ring-buffer logger with real-time subscriber dispatch.

---

## OSS vs. Future Closed Extension Boundary

CloudCode Desktop OSS is intentionally scoped to **local developer tooling and protocol bridging**:

- **Included in OSS (MIT):** Desktop shell, local WebSocket + `/health` bridge, stdio MCP process lifecycle, Roblox Studio detection, local Tool Playground, local Markdown skill files, and live log streaming.
- **Outside OSS (External / Closed Extensions):** Proprietary browser extensions, cloud AI orchestration, subscription/auth flows, remote telemetry, or closed prompt pipelines live entirely outside this repository and communicate strictly over the documented localhost WebSocket envelope (`ping`, `status`, `tools/list`, `tools/call`, `skills/list`, `skills/read`).

---

## Prerequisites

- **Go**: `1.27.4` or newer (`CGO_ENABLED=0` supported — no C compiler required)
- **WebView2 Runtime**: Microsoft Edge WebView2 Runtime (pre-installed on Windows 11)
- **Wails CLI**: `v2.17.1` (`go install github.com/wailsapp/wails/v2/cmd/wails@v2.17.1`)

---

## Build & Test Commands

Run from the repository root with `CGO_ENABLED=0`:

```powershell
# Static analysis
$env:CGO_ENABLED = "0"
go vet ./...

# Run all unit tests without caching
go test -count=1 -v ./...

# Build desktop executable (outputs build\bin\CloudCodeDesktopOSS.exe)
wails build

# Root-exe layout: copy the executable into the project root so
# skills\, data\, frontend\, extension\, and build\bin\ resolve next to it
pwsh scripts/copy-exe-to-root.ps1   # (bash: ./scripts/copy-exe-to-root.sh)
```

For quick headless UI preview without Wails, open `frontend/dist/index.html` directly in a browser; it runs with built-in preview sample data when `window.go.main.App` is absent.

### Root-Executable Layout

`CloudCodeDesktopOSS(.exe)` ships in the **project root**. Launched from there, the app resolves every bundled folder directly next to the executable:

```text
CloudCode-Desktop-OSS/
├─ CloudCodeDesktopOSS.exe   <- launch here
├─ skills/                   <- resolved via exeDir (wd / exeDir / exeDir/.. / exeDir/../..)
├─ data/                     <- local vault, checkpoints, cache, exports (root layout wins;
│                               production builds fall back to the OS config dir)
├─ frontend/                 <- zero-build UI source (dist is embedded in the binary)
├─ extension/                <- the CloudCode browser extension
└─ build/bin/                <- helper binaries (cloudcode-vault CLI companions)
```

The `GetResourcePaths()` desktop binding reports every resolved path (Settings → Paths); `go test ./...` covers both the root-exe and legacy `build/bin` layouts.

---

## Release Notes — v1.0.0

### Liquid Glass UI
- **Four real optical materials** — Clear Liquid, Frosted, Pearl Sheen, Reflective — each unmistakable at a glance in both the desktop app and the extension HUD. Displacement scales are physically tuned to 4–20px bands with thin Snell lens edges, crystal-clear interiors, and gentle chromatic dispersion at the rims.
- **No text duplication by construction:** the warp lives on a dedicated background layer (`::before` / `.cc-glass-bg` with `z-index:-1`), never on text containers, and a 2.5 px outer-edge feather on the normal map kills rim text echo.
- **Concentric radii** — inner pills use `outer radius − padding` so curves stay parallel; **adaptive contrast** adds a dark text halo in Clear Liquid mode so copy stays razor-sharp over bright backdrops.
- **Any 3 colors re-theme the entire app and extension HUD** — 3 pickers plus curated presets (Aurora, Sunset, Candy, Ember, Lagoon, Vapor, Mono) wire `--accent-1/2/3` through buttons, nav pills, gradients, focus rings, status indicators and charts. Persisted as `accentColors` (legacy `accentColor` migrates to slot 1).
- **Six themes** including the true-black **Midnight Ink** (pure `#000000` OLED, monochrome type, zero tints) and a festive **Xmas** theme (pine/crimson/gold palette, canvas snowfall, Santa fly-by) with a Settings toggle. **Readability over photo wallpapers:** panels deepen and labels gain contrast so text stays legible over bright photo regions.

### Views, Motion & Navigation
- **11 views** (Overview, MCP Servers, AI List, AI Chat, 3D Studio, Playground, CloudConnect, Vault, Skills, Live Logs, Settings) with **instant switching** — plus an optional **Motion Blur** tab transition (Settings → Motion & Effects): Off / Subtle / Full segmented control, default Subtle. The incoming tab streaks in from its travel direction with a short directional blur (Subtle 9px/220ms, Full 18px/270ms). It is a single GPU-composited `transform + filter` animation on one layer — no `backdrop-filter`, no `clip-path`, no per-frame JS — so it cannot regress frame times; the OS `prefers-reduced-motion` preference always overrides it to Off. Persisted in `localStorage` (`cloudcode.motionBlur`).
- **Dynamic Island** — a quiet `CloudCode · Ready` pill that morphs wider with a live waveform, narrates what the AI is writing, and expands into Pause / Undo / Stop / Logs quick actions. It detaches to a fixed top-center float when the page header scrolls away, and the extension HUD mirrors the same morph.
- **Spotlight (Ctrl+K) + Quick Look (Space)** — one bar searches everything: views, commands, themes, glass modes, wallpapers, skills, vault items, checkpoints, 3D Studio assets and MCP tools, with kind badges and a live preview pane. **Space** opens a floating Liquid Glass preview (skills, scripts, checkpoints).
- **Settings jump-bar** — sticky chips (Appearance · Accents · Glass · Motion · Fonts · Wallpapers · Network · Studio) with scrollspy and flash-on-jump.
- Liquid Glass toast notifications, a quick Theme + Glass pill in the header, 1-click Copy on code/log blocks, and auto-scroll + level filtering in the Live Log Inspector.

### AI Chat & Cloud Agent
- A dedicated **API view** for local + cloud LLM providers — **Ollama** (local, no key), **NVIDIA NIM**, **Anthropic**, **OpenAI**, **OpenRouter**, **Google Gemini**, **Groq**, **DeepSeek**, **Custom OpenAI-compatible** — with per-provider enable toggles, masked API keys, base URLs, default models, live **Test Connection** (latency + model auto-discovery from the Go backend). Keys are stored locally in `config.json` and never leave the machine except when calling the provider you configured.
- The chat itself is multi-conversation with streaming, retry, stop, latency stats, real provider brand marks, and the **Cloud Agent** — optional full-computer mode with a real agentic tool loop. See the complete guide below.

### CloudConnect — Remote Control (QR / USB)
- **QR Pairing (LAN / Wi-Fi):** the companion server (port `17616`) renders a scannable QR directly in the app, carrying a rotating one-time token (10-minute expiry, auto-invalidated on regeneration). Any phone / tablet / laptop opens the responsive remote UI gated by the 6-digit PIN shown on the desktop. Remotes can watch live Studio status and streaming logs, send/steer prompts into the connected chat tab (with confirmed-delivery receipts), approve or skip pending tool approvals, run tools, undo (clear approvals + restore latest checkpoint), and switch the whole app's theme / glass / accents. Paired devices persist and can be revoked individually.
- **USB Connect (zero Wi-Fi):** one-click **ADB USB tunnel** (`adb reverse tcp:<port> tcp:<port>`) with device auto-detection, a second loopback QR for the phone, and automatic LAN/USB-tethering IP reporting.
- **Instant Session Handoff** — paired devices see a "Continue Active CloudCode Session" card that lands on the live log stream + prompt box; **Universal Clipboard** pastes text on a phone or second laptop and 1-tap sends it to CloudCode or Studio (`clipboard/push` Go handler + remote UI card + extension broadcast). New bindings: `ListCheckpoints`, `ReadSkill`.

### Browser Extension
- **Confirmed Send delivery** — switching browser tabs mid-send never drops a message: send watchdogs, retry backoff and heartbeat verification run in the background service worker (600 ms tick loop + `chrome.alarms`), verified by a message-echo ACK. The HUD always shows **"Confirmed sent"** or **"Queued (tab backgrounded)"** and auto-submits on return without duplicates.
- **Tiny Liquid Glass pills** for CloudCode system messages (assistant code stays fully visible in the site's own rendering); 4 HUD glass materials synced from the desktop theme; 1-click Copy + Expand/Collapse.
- **Auto-run tools** — tool calls execute immediately in every mode (the approval drawer remains a live view of running tools); the status label reads `N tools · Auto-run`. The only remaining stop is the max-turns runaway guard (Resume button).
- The chatbar **Agent** button (next to AUTO) toggles the desktop Cloud Agent server directly through the `agent/state` + `agent/set` bridge ops.

### 3D Studio
- The built-in **3D Studio** view ships with the classic blue-tile CloudCode logo, universal geometric type icons (no emoji tofu on systems without emoji fonts), and an outliner bottom-padding fix.

### Performance
- **Why it matters:** early pre-release builds lagged even on high-end hardware (i9 + RTX 5080). Root cause: per-pixel SVG displacement "refraction" re-rasterized on every repaint of every panel, an animated full-screen `backdrop-filter` ran during view switches, and four giant blurred orbs drifted forever — none of it scales with GPU power; it forces CPU-side rasterization per frame.
- **What shipped instead:** instant view switching (no pour transition); all SVG displacement `backdrop-filter: url()` filters removed from the app and the extension HUD, leaving cheap composited `blur() saturate() contrast() brightness()` chains; the four `orbDrift` animations removed (orbs are static; the sky layer is fully `display: none` under photo wallpapers); statusbar blur trimmed 32px → 18px.
- **Measured** (headless software rendering — the worst case for blur, no GPU): idle average frame 171 ms → 79 ms (**2.2×**), view-switching average 177 ms → 75 ms (**2.4×**), worst frame 267 ms → 150 ms. On real GPUs the remaining blurs are effectively free.

### Windows Executable Identity
- The exe embeds the real blue-tile logo (all 6 ICO sizes) plus a clean DPI-aware manifest via `rsrc_windows_amd64.syso` — the taskbar shows the CloudCode logo and the window renders crisp on scaled displays.

### Config additions (`internal/config/config.go`)
```json
{
  "theme": "liquid-glass",
  "accentColor": "#0a84ff",
  "accentColors": ["#0a84ff", "", ""],
  "glassMode": "frosted",
  "xmasSnow": true,
  "cloudConnectEnabled": false,
  "cloudConnectPort": 17616,
  "apiProviders": [
    { "id": "ollama", "enabled": true, "apiKey": "", "baseURL": "http://127.0.0.1:11434", "model": "llama3.1" }
  ]
}
```

### Tests
- `go test ./...` — all 11 packages green, including the Cloud Agent suite (server gating, tool refusal while off, command + file I/O round-trip, call-block parser, system prompt) and both root-exe layouts.
- `node --test extension/tests/protocol.test.mjs` — **51 passing**, covering the Dynamic Island, Spotlight, Quick Look, Universal Clipboard, remote UI wiring, confirmed-send delivery, and performance-lock assertions (no displacement filters, no orb drift, instant switching, motion blur guards).

---

## Cloud Agent — the complete guide

The **Cloud Agent** is the app's full-computer mode for the AI Chat: a toggle that turns the assistant from a Roblox-Studio-scoped helper into an agent that can act on your PC. Everything it does runs locally through the app's Go backend; nothing leaves your machine except the normal AI provider API calls you configured in AI List.

### Turning it on / off
- In **AI Chat**, the main pill above the input switches **Cloud Chat ↔ Cloud Agent** (sliding thumb + accent bar). The pill, accent bar and input placeholder change when agent mode is active ("Full computer access").
- The state persists per install (`localStorage` key `cc-cloud-agent`) and is also mirrored live across app windows via the `agent:state` event, so a toggle anywhere applies everywhere.
- **It is off by default.** While off, every agent tool call is refused server-side with "Cloud Agent is off — enable the Cloud Agent pill first", even if a model tries to call one.
- The Go backend logs every enable/disable and every tool execution (visible in Live Logs, source `agent`), and each executed tool reports its duration.

### How the agent loop works
1. When enabled, the chat backend appends the **Cloud Agent contract** to your system prompt: the list of `agent_*` tools plus the exact call format — a `<<CLOUD_AGENT_CALL>>{"tool": …, "arguments": {…}}<<END_CLOUD_AGENT_CALL>>` block.
2. The model's streamed reply is scanned for those blocks. Each one is executed **on your machine** through the builtin `cloudcode-agent` MCP server.
3. Every result is fed back to the model as a user message starting with `[CloudCode Agent Output]` (JSON payload, capped at 6 KB per tool), and the model streams the next round.
4. The loop repeats until the assistant answers **without any tool block** — or up to **8 rounds** per message (hard cap, `agentMaxRounds`). Flipping the pill off mid-loop ends it after the current round.
5. In the chat UI, each call renders as a **Cloud Agent card** ("running on your PC", tool name + argument preview) and each result as a dark output card; the Dynamic Island narrates `agent_tool` / `agent_result` events live. Old call blocks are stripped from wire history so conversations stay clean.

### The seven tools (what "full access" actually means)
| Tool | What it does | Limits |
| --- | --- | --- |
| `agent_run_command` | Runs a shell command (`cmd /c` on Windows, `sh -c` on macOS/Linux) with optional working directory; returns stdout, stderr and the exit code. This is the big one — it can do anything you can do in a terminal: check installed software, run scripts, install tools, drive ffmpeg/git, control apps. | Timeout 120 s default, 600 s max, per call |
| `agent_screenshot` | Captures the **full primary screen** to a PNG and returns the path (saved under the OS temp dir, `cloudcode-agent`). | PNG only |
| `agent_screen_record_start` | Starts recording the primary screen to an `.mp4` via ffmpeg. | One recording at a time |
| `agent_screen_record_stop` | Stops the recording and finalizes the mp4 (graceful ffmpeg stop, 5 s kill fallback). | — |
| `agent_list_dir` | Lists a directory: names, sizes, types, modified times. | 500 entries per call (shows "… and N more") |
| `agent_read_file` | Reads a text file's contents. | 256 KB per call (truncation flagged) |
| `agent_write_file` | Writes a text file, creating parent folders automatically. | 2 MB per call |

### What it does NOT do
- No remote access: tools execute locally via the app; there is no listening server for the agent on your network.
- No tool runs while the pill is off — the gate is enforced in the backend, not the UI.
- The agent cannot exceed the caps above; each round-trip is capped and logged.
- Regular MCP servers (Roblox Studio etc.) are a separate surface — they are callable from the MCP view regardless of agent mode, but agent tools only ever run through the Cloud Agent toggle.

### Sensible uses
"Check if ffmpeg is installed and convert this clip", "take a screenshot of my game and tell me what's wrong with the lighting", "list my Plugins folder and write a README for it", "record 20 seconds of Studio while I tweak the rig" — step-by-step tasks where the model runs a tool, reads the real output, and decides the next move. The contract instructs the model to announce each step, prefer the least invasive command, never invent tool output, and explain failures.
