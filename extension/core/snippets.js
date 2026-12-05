// SPDX-License-Identifier: MIT
// CloudCode Desktop OSS - Snippet Collapsing, Glass Modes & CloudConnect Pure Helpers
// UMD module: loaded before content/content.js and require-able from node --test.

(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === "object") {
    root.CloudCodeSnippets = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : this, function (root) {
  "use strict";

  const FEEDBACK_MARKER = (root.CloudCodeProtocol && root.CloudCodeProtocol.FEEDBACK_MARKER) || "[CloudCode Tool Output]";
  const HANDSHAKE_HEADER = "# CloudCode MCP Execution Bridge";

  // =========================================================================
  // W3 - Snippet / system-message detection (pure)
  // =========================================================================
  const COLLAPSE_MIN_LINES = 3;
  const COLLAPSE_MIN_CHARS = 160;

  /** True for the CloudCode handshake / bridge system messages the extension injects. */
  function isCollapsibleSystemMessage(text) {
    const t = String(text || "").trim();
    if (!t) {
      return false;
    }
    if (t.startsWith(HANDSHAKE_HEADER)) {
      return true;
    }
    if (/^CloudCode MCP connected\./i.test(t)) {
      return true;
    }
    return false;
  }

  /** True for tool-feedback user messages ("[CloudCode Tool Output] ..."). */
  function isToolOutputMessage(text) {
    return String(text || "").includes(FEEDBACK_MARKER);
  }

  function countCodeLines(code) {
    const s = String(code || "");
    if (!s.trim()) {
      return 0;
    }
    return s.replace(/\r\n/g, "\n").split("\n").length;
  }

  /** Code is collapsible when it has >= 3 lines or >= 160 chars. */
  function shouldCollapseCode(code) {
    const s = String(code || "");
    if (!s.trim()) {
      return false;
    }
    return countCodeLines(s) >= COLLAPSE_MIN_LINES || s.length >= COLLAPSE_MIN_CHARS;
  }

  const LANGUAGE_LABELS = {
    luau: "Luau",
    "luau:run": "Luau",
    lua: "Lua",
    "lua:run": "Lua",
    js: "JavaScript",
    javascript: "JavaScript",
    mjs: "JavaScript",
    ts: "TypeScript",
    typescript: "TypeScript",
    py: "Python",
    python: "Python",
    rb: "Ruby",
    ruby: "Ruby",
    cs: "C#",
    "c#": "C#",
    csharp: "C#",
    cpp: "C++",
    "c++": "C++",
    cc: "C++",
    c: "C",
    go: "Go",
    golang: "Go",
    rs: "Rust",
    rust: "Rust",
    java: "Java",
    kt: "Kotlin",
    swift: "Swift",
    json: "JSON",
    jsonc: "JSON",
    yaml: "YAML",
    yml: "YAML",
    toml: "TOML",
    xml: "XML",
    html: "HTML",
    css: "CSS",
    scss: "SCSS",
    sql: "SQL",
    sh: "Shell",
    bash: "Bash",
    zsh: "Shell",
    ps1: "PowerShell",
    powershell: "PowerShell",
    md: "Markdown",
    markdown: "Markdown",
    dockerfile: "Dockerfile",
    cloudcode: "CloudCode",
    "cloudcode:call": "CloudCode",
    "cloudcode:json": "CloudCode"
  };

  /** Maps a raw language token (class/attr/header derived) to a friendly badge label. */
  function normalizeSnippetLanguage(lang) {
    let raw = String(lang || "").trim().toLowerCase();
    raw = raw.replace(/^(?:language|lang)-/, "").replace(/^\./, "");
    if (!raw || raw === "text" || raw === "plaintext" || raw === "txt") {
      return "";
    }
    return LANGUAGE_LABELS[raw] || raw.charAt(0).toUpperCase() + raw.slice(1);
  }

  function looksLikeRobloxLuau(text) {
    return /--!strict|Instance\.new\s*\(|game:GetService|game\.Workspace|\bworkspace\.\w|task\.wait\s*\(|\bRunService\b|script\.Parent/.test(String(text || ""));
  }

  function snippetKindLabel(code, langLabel) {
    const text = String(code || "");
    if (langLabel === "Luau" || langLabel === "Lua") {
      return "ServerScript";
    }
    if (!langLabel && looksLikeRobloxLuau(text)) {
      return "ServerScript";
    }
    return langLabel || "Code";
  }

  /**
   * Pure metadata builder for a collapsed snippet pill.
   * @returns {{ lines:number, lang:string, kind:string, title:string }}
   */
  function snippetMetaFromCode(code, lang) {
    const text = String(code || "");
    const lines = countCodeLines(text);
    const langLabel = normalizeSnippetLanguage(lang);
    const kind = snippetKindLabel(text, langLabel);
    return {
      lines,
      lang: langLabel,
      kind,
      title: lines > 0 ? `${kind} · ${lines} lines` : kind
    };
  }

  // =========================================================================
  // W4 - Glass mode normalization & desktop theme mapping (pure)
  // =========================================================================
  const GLASS_MODES = Object.freeze(["clear", "frosted", "pearl", "reflective"]);
  const DESKTOP_THEMES = Object.freeze([
    "liquid-glass",
    "cloud-sky",
    "cloud-dark",
    "midnight-oled",
    "midnight-ink",
    "xmas"
  ]);
  const HUD_THEME_BY_DESKTOP = Object.freeze({
    "liquid-glass": "liquid-glass",
    "cloud-sky": "cloud-sky",
    "cloud-dark": "cloud-dark",
    "midnight-oled": "midnight-ink",
    "midnight-ink": "midnight-ink",
    xmas: "xmas"
  });

  function normalizeGlassMode(mode) {
    const m = String(mode || "").trim().toLowerCase();
    return GLASS_MODES.indexOf(m) >= 0 ? m : "clear";
  }

  function nextGlassMode(mode) {
    const cur = normalizeGlassMode(mode);
    return GLASS_MODES[(GLASS_MODES.indexOf(cur) + 1) % GLASS_MODES.length];
  }

  /** Desktop theme id -> HUD data-theme value ("" = keep local extension theme). */
  function mapDesktopThemeToHud(theme) {
    const t = String(theme || "").trim().toLowerCase();
    return HUD_THEME_BY_DESKTOP[t] || "";
  }

  function normalizeHexColor(color) {
    const raw = String(color || "").trim().toLowerCase();
    if (/^#([0-9a-f]{6})$/.test(raw)) {
      return raw;
    }
    if (/^#([0-9a-f]{3})$/.test(raw)) {
      const [r, g, b] = [raw[1], raw[2], raw[3]];
      return `#${r}${r}${g}${g}${b}${b}`;
    }
    return "";
  }

  /** Normalizes 3 accent hex slots; empty strings mean "unset". */
  function normalizeAccents(arr) {
    const src = Array.isArray(arr) ? arr : [];
    const out = ["", "", ""];
    for (let i = 0; i < 3; i += 1) {
      out[i] = normalizeHexColor(src[i]);
    }
    return out;
  }

  /** Normalizes a `config/appearance` payload from the desktop bridge. */
  function normalizeDesktopAppearance(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const theme = String(src.theme || "").trim().toLowerCase();
    const glassMode = String(src.glassMode || "").trim().toLowerCase();
    return {
      theme: DESKTOP_THEMES.indexOf(theme) >= 0 ? theme : "",
      glassMode: GLASS_MODES.indexOf(glassMode) >= 0 ? glassMode : "",
      accentColors: normalizeAccents(src.accentColors),
      xmasSnow: Boolean(src.xmasSnow)
    };
  }

  // =========================================================================
  // W1 - Confirmed-send (message-echo ACK) pure decision helpers
  // =========================================================================
  const CONFIRM_SEND_TIMEOUT_MS = 12000;
  const ECHO_PREFIX_LEN = 40;

  function normalizeEchoText(text) {
    return String(text || "").replace(/\s+/g, " ").trim().toLowerCase();
  }

  /** Stable prefix (~40 normalized chars) of the sent text used for echo matching. */
  function echoPrefixOf(text) {
    return normalizeEchoText(text).slice(0, ECHO_PREFIX_LEN);
  }

  /**
   * Pure echo decision implementing the three confirmation signals:
   *  (a) a NEW user message containing the stable sent prefix,
   *  (b) streaming started,
   *  (c) composer cleared AND user message count increased.
   */
  function detectSendEcho(opts) {
    const o = opts && typeof opts === "object" ? opts : {};
    const prefix = String(o.prefix || "");
    const beforeCount = Number(o.beforeCount) || 0;
    const afterCount = Number(o.afterCount) || 0;
    const afterText = normalizeEchoText(o.afterText);
    if (o.streaming) {
      return { confirmed: true, reason: "streaming" };
    }
    if (afterCount > beforeCount && prefix && afterText.includes(prefix)) {
      return { confirmed: true, reason: "echo" };
    }
    if (Boolean(o.composerCleared) && afterCount > beforeCount) {
      return { confirmed: true, reason: "cleared" };
    }
    return { confirmed: false, reason: "" };
  }

  /** Guard against duplicate sends: only re-attempt when the composer still holds the text and no echo landed. */
  function composerHoldsSentText(composerText, sentText) {
    const c = normalizeEchoText(composerText);
    const s = normalizeEchoText(sentText);
    if (!s || !c) {
      return false;
    }
    const probe = s.slice(0, Math.min(24, s.length));
    return c.includes(probe);
  }

  /** Re-attempt policy for the confirmed-send flow: exactly ONE retry, only when safe. */
  function sendReattemptAllowed(opts) {
    const o = opts && typeof opts === "object" ? opts : {};
    if (o.echoConfirmed) {
      return false;
    }
    if (Number(o.reattempts) >= 1) {
      return false;
    }
    return Boolean(o.composerHoldsText);
  }

  /** Builds the `cloudconnect/prompt_receipt` RPC params. */
  function buildPromptReceipt(opts) {
    const o = opts && typeof opts === "object" ? opts : {};
    return {
      ok: Boolean(o.ok),
      detail: String(o.detail || "").slice(0, 300),
      device: String(o.device || "").slice(0, 80)
    };
  }

  // =========================================================================
  // W2/W6 - CloudConnect pure helpers
  // =========================================================================

  /**
   * Picks the best tab for a remote prompt.
   * Preference: preferredTabId (last active chat tab), then hasConnectedChat, then active, then first.
   * @param {Array<{id:number, url:string, hasConnectedChat?:boolean, active?:boolean}>} candidates
   * @param {number|null} preferredTabId
   * @returns {number|null}
   */
  function pickBestRemotePromptTabId(candidates, preferredTabId) {
    const list = Array.isArray(candidates)
      ? candidates.filter((c) => c && Number.isFinite(Number(c.id)))
      : [];
    const ai = list.filter((c) => typeof c.url === "string" && /^https?:\/\//i.test(c.url));
    if (ai.length === 0) {
      return null;
    }
    const prefId = Number.isFinite(Number(preferredTabId)) ? Number(preferredTabId) : null;
    const preferred = ai.find((c) => Number(c.id) === prefId);
    if (preferred) {
      return Number(preferred.id);
    }
    const connected = ai.find((c) => c.hasConnectedChat);
    if (connected) {
      return Number(connected.id);
    }
    const active = ai.find((c) => c.active);
    if (active) {
      return Number(active.id);
    }
    return Number(ai[0].id);
  }

  /** Normalizes the `cloudconnect/announce` payload (id/tool/title/preview<=80). */
  function buildCloudConnectAnnouncement(pending) {
    const list = Array.isArray(pending) ? pending : [];
    const out = [];
    for (const p of list) {
      if (!p || typeof p !== "object") {
        continue;
      }
      const id = String(p.id ?? p.callKey ?? "").trim();
      if (!id) {
        continue;
      }
      const tool = String(p.tool ?? "").trim();
      const title = String(p.title ?? tool ?? "Tool").trim() || "Tool";
      out.push({
        id,
        tool,
        title,
        preview: String(p.preview ?? "").slice(0, 80)
      });
    }
    return out;
  }

  // =========================================================================
  // W4 - Liquid refraction lens map math (pure; canvas lives in content.js)
  // =========================================================================
  const LENS_MAP_WIDTH = 480;
  const LENS_MAP_HEIGHT = 160;
  const LENS_MAP_RADIUS = 80;
  const LENS_MAP_RIM = 22;
  const LENS_EDGE_FEATHER = 2.5;
  const LENS_EPS = 1.25;

  function roundedRectSDF(x, y, width, height, radius) {
    const halfW = width / 2;
    const halfH = height / 2;
    const dx = Math.abs(x - halfW) - (halfW - radius);
    const dy = Math.abs(y - halfH) - (halfH - radius);
    const ax = Math.max(dx, 0);
    const ay = Math.max(dy, 0);
    return Math.hypot(ax, ay) + Math.min(Math.max(dx, dy), 0) - radius;
  }

  /**
   * Snell refraction magnitude for a pixel at `depth` inside a `rimLen`-wide
   * edge band. sin(thetaI) grows toward the silhouette and tan(thetaT -
   * thetaI) spikes at grazing incidence, so displacement concentrates in a
   * thin intense band hugging the edge — the WWDC liquid-glass signature.
   */
  function lensSnellFactor(depth, rimLen) {
    const x = 1 - depth / rimLen;
    if (x <= 0) return 0;
    const sinI = Math.pow(Math.min(x, 1), 1.55);
    if (sinI >= 0.9995) return 1.115;
    const thetaI = Math.asin(sinI);
    const thetaT = Math.asin(sinI / 1.45);
    const f = -Math.tan(thetaT - thetaI);
    return Math.max(0, Math.min(1.25, f));
  }

  /**
   * Bevel normal-map pixel for the displacement filter.
   * Returns [r, g, b] with r=128+nx*127, g=128+ny*127, b=255; neutral is [128,128,255].
   */
  function computeLensMapPixel(x, y, width, height, radius, rim) {
    const w = Number.isFinite(width) ? width : LENS_MAP_WIDTH;
    const h = Number.isFinite(height) ? height : LENS_MAP_HEIGHT;
    const r = Number.isFinite(radius) ? radius : LENS_MAP_RADIUS;
    const rimLen = Number.isFinite(rim) ? rim : LENS_MAP_RIM;
    const d = roundedRectSDF(x, y, w, h, r);
    const depth = -d;
    if (depth >= 0 && depth < rimLen) {
      const edge = depth < LENS_EDGE_FEATHER ? depth / LENS_EDGE_FEATHER : 1;
      const t = lensSnellFactor(depth, rimLen) * edge;
      const gx = (roundedRectSDF(x + LENS_EPS, y, w, h, r) - roundedRectSDF(x - LENS_EPS, y, w, h, r)) / (2 * LENS_EPS);
      const gy = (roundedRectSDF(x, y + LENS_EPS, w, h, r) - roundedRectSDF(x, y - LENS_EPS, w, h, r)) / (2 * LENS_EPS);
      const nx = Math.max(-1, Math.min(1, gx * t));
      const ny = Math.max(-1, Math.min(1, gy * t));
      return [
        Math.max(0, Math.min(255, Math.round(128 + nx * 127))),
        Math.max(0, Math.min(255, Math.round(128 + ny * 127))),
        255
      ];
    }
    return [128, 128, 255];
  }

  // =========================================================================
  // W3 - Snippet pill shadow styles (self-contained; lives in the PAGE light DOM)
  // Mirrored material tokens are also added to content/hud.css + BASE_STYLES.
  // =========================================================================
  const SNIPPET_STYLES = `
:host {
  all: initial;
  display: block;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI Variable", "Segoe UI", Roboto, Arial, sans-serif;
  --cc-snip-bg: linear-gradient(155deg, rgba(22, 29, 44, 0.86) 0%, rgba(14, 19, 30, 0.92) 100%);
  --cc-snip-border: rgba(255, 255, 255, 0.22);
  --cc-snip-border-strong: rgba(255, 255, 255, 0.38);
  --cc-snip-rim: inset 0 1px 0 rgba(255, 255, 255, 0.42), inset 1px 0 0 rgba(255, 255, 255, 0.14);
  --cc-snip-shadow: 0 8px 22px rgba(2, 5, 12, 0.42), 0 2px 6px rgba(2, 5, 12, 0.24);
  --cc-snip-filter: blur(18px) saturate(180%);
  --cc-snip-text: #eef4fb;
  --cc-snip-text-muted: #9db0c8;
  --cc-snip-accent: #6fb6ff;
  --cc-snip-code-bg: rgba(5, 8, 15, 0.72);
  --cc-snip-code-text: #dbe6f4;
  --cc-snip-font-mono: "SF Mono", "Cascadia Code", "JetBrains Mono", Consolas, ui-monospace, monospace;
}
:host([data-snippet-theme="cloud-sky"]) {
  --cc-snip-bg: linear-gradient(155deg, rgba(255, 255, 255, 0.92) 0%, rgba(240, 247, 255, 0.88) 100%);
  --cc-snip-border: rgba(15, 23, 42, 0.14);
  --cc-snip-border-strong: rgba(15, 23, 42, 0.26);
  --cc-snip-rim: inset 0 1px 0 rgba(255, 255, 255, 0.98);
  --cc-snip-shadow: 0 8px 20px rgba(15, 23, 42, 0.12);
  --cc-snip-text: #0f172a;
  --cc-snip-text-muted: #475569;
  --cc-snip-accent: #0a84ff;
}
:host([data-snippet-theme="midnight-ink"]),
:host([data-snippet-theme="cloud-dark"]),
:host([data-snippet-theme="midnight-oled"]) {
  --cc-snip-bg: linear-gradient(155deg, rgba(16, 16, 20, 0.90) 0%, rgba(9, 9, 12, 0.94) 100%);
  --cc-snip-border: rgba(255, 255, 255, 0.14);
  --cc-snip-border-strong: rgba(255, 255, 255, 0.26);
  --cc-snip-rim: inset 0 1px 0 rgba(255, 255, 255, 0.22);
  --cc-snip-text: #f2f2f5;
  --cc-snip-text-muted: #a1a1a6;
  --cc-snip-accent: #9aa4ff;
}
:host([data-snippet-theme="xmas"]) {
  --cc-snip-bg: linear-gradient(155deg, rgba(14, 32, 24, 0.90) 0%, rgba(10, 20, 16, 0.94) 100%);
  --cc-snip-border: rgba(220, 190, 120, 0.30);
  --cc-snip-accent: #dcb87a;
}
.cc-snip-root { position: relative; display: inline-flex; max-width: 100%; }
.cc-glass-bg {
  position: absolute; inset: 0; border-radius: inherit; z-index: -1; pointer-events: none;
  background: var(--cc-snip-bg); border: 1px solid var(--cc-snip-border);
  box-shadow: var(--cc-snip-rim), var(--cc-snip-shadow);
  backdrop-filter: var(--cc-snip-filter); -webkit-backdrop-filter: var(--cc-snip-filter);
  transition: border-color 0.14s ease, filter 0.14s ease;
}
.cc-snip-root:hover .cc-glass-bg { border-color: var(--cc-snip-border-strong); }
:host([data-glass="clear"]) .cc-glass-bg { --cc-snip-filter: blur(10px) saturate(150%) contrast(105%); background: rgba(255, 255, 255, 0.07); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.32); }
:host([data-glass="pearl"]) .cc-glass-bg { --cc-snip-filter: blur(10px) saturate(165%) brightness(1.05); }
:host([data-glass="reflective"]) .cc-glass-bg { --cc-snip-filter: blur(10px) contrast(118%) brightness(1.08) saturate(128%); background: linear-gradient(155deg, rgba(255, 255, 255, 0.15) 0%, rgba(10, 10, 12, 0.16) 48%, rgba(255, 255, 255, 0.09) 100%); }
:host([data-glass="clear"].no-ext-glass) .cc-glass-bg { --cc-snip-filter: blur(5px) saturate(150%) contrast(105%); }
:host([data-glass="reflective"].no-ext-glass) .cc-glass-bg { --cc-snip-filter: blur(12px) contrast(118%) brightness(1.08) saturate(128%); }
.cc-snippet-pill {
  display: inline-flex; align-items: center; gap: 7px; height: 28px; padding: 0 8px 0 9px;
  border-radius: 999px; color: var(--cc-snip-text); font-size: 11px; font-weight: 640;
  cursor: pointer; user-select: none; white-space: nowrap; max-width: 100%;
  transition: transform 0.12s ease;
}
.cc-snippet-pill:hover { transform: translateY(-1px); }
.cc-snippet-pill:focus-visible, .cc-snip-btn:focus-visible {
  outline: 2px solid var(--cc-snip-accent); outline-offset: 2px;
}
.cc-snip-icon { display: inline-flex; color: var(--cc-snip-accent); flex-shrink: 0; }
.cc-snip-icon svg { width: 13px; height: 13px; display: block; }
.cc-snip-title { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.cc-snip-lang {
  font-family: var(--cc-snip-font-mono); font-size: 9.5px; font-weight: 700; padding: 1px 6px;
  border-radius: 999px; border: 1px solid var(--cc-snip-border); color: var(--cc-snip-text-muted);
  background: rgba(127, 150, 180, 0.14); flex-shrink: 0; text-transform: uppercase; letter-spacing: 0.03em;
}
.cc-snip-dot { width: 6px; height: 6px; border-radius: 999px; background: var(--cc-snip-accent); box-shadow: 0 0 0 2px rgba(127, 182, 255, 0.22); flex-shrink: 0; }
.cc-snip-btn {
  display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px;
  border-radius: 999px; border: 1px solid var(--cc-snip-border); background: transparent;
  color: var(--cc-snip-text-muted); cursor: pointer; padding: 0; flex-shrink: 0;
}
.cc-snip-btn:hover { color: var(--cc-snip-text); border-color: var(--cc-snip-border-strong); }
.cc-snip-btn svg { width: 11px; height: 11px; display: block; }
.cc-snip-btn.is-copied { color: #34d399; border-color: rgba(52, 211, 153, 0.5); }
.cc-snip-expanded {
  margin: 6px 0 0; padding: 9px; border-radius: 12px; background: var(--cc-snip-code-bg);
  border: 1px solid var(--cc-snip-border); font-family: var(--cc-snip-font-mono); font-size: 11px;
  line-height: 1.45; color: var(--cc-snip-code-text); white-space: pre-wrap; word-break: break-word;
  max-height: 340px; overflow: auto; user-select: text;
}
.cc-snip-expanded::-webkit-scrollbar { width: 6px; height: 6px; }
.cc-snip-expanded::-webkit-scrollbar-thumb { background: rgba(160, 180, 205, 0.4); border-radius: 999px; }
.cc-snip-expanded { scrollbar-width: thin; scrollbar-color: rgba(160, 180, 205, 0.4) transparent; }
.cc-hidden { display: none !important; }
`;

  return {
    FEEDBACK_MARKER,
    HANDSHAKE_HEADER,
    COLLAPSE_MIN_LINES,
    COLLAPSE_MIN_CHARS,
    GLASS_MODES,
    DESKTOP_THEMES,
    CONFIRM_SEND_TIMEOUT_MS,
    ECHO_PREFIX_LEN,
    LENS_MAP_WIDTH,
    LENS_MAP_HEIGHT,
    LENS_MAP_RADIUS,
    LENS_MAP_RIM,
    SNIPPET_STYLES,
    isCollapsibleSystemMessage,
    isToolOutputMessage,
    countCodeLines,
    shouldCollapseCode,
    normalizeSnippetLanguage,
    looksLikeRobloxLuau,
    snippetKindLabel,
    snippetMetaFromCode,
    normalizeGlassMode,
    nextGlassMode,
    mapDesktopThemeToHud,
    normalizeHexColor,
    normalizeAccents,
    normalizeDesktopAppearance,
    normalizeEchoText,
    echoPrefixOf,
    detectSendEcho,
    composerHoldsSentText,
    sendReattemptAllowed,
    buildPromptReceipt,
    pickBestRemotePromptTabId,
    buildCloudConnectAnnouncement,
    roundedRectSDF,
    computeLensMapPixel
  };
});
