// SPDX-License-Identifier: MIT
// CloudCode Desktop OSS — Shadow-DOM Floating HUD & Agentic Loop

"use strict";

(() => {
  if (window.__cloudcodeOSSMounted) {
    return;
  }
  window.__cloudcodeOSSMounted = true;

  const HOST_ID = "cloudcode-oss-host";
  const GLASS_SVG_ID = "cloudcode-ext-glass-svg";
  const POS_STORAGE_KEY = "cloudcode.oss.hud.pos";
  const STABILIZE_DEBOUNCE_MS = 650;
  const STREAM_RECHECK_MS = 450;
  const MAX_FEED_ITEMS = 40;
  const SNIPPET_SCAN_INTERVAL_MS = 1200;

  const DEFAULT_SETTINGS = {
    port: 17615,
    theme: "liquid-glass",
    glassMode: "frosted",
    mode: "auto",
    maxTurns: 30,
    autoFold: true,
    followDesktopTheme: true,
    enabled: true
  };

  // Embedded fallback stylesheet so Shadow-DOM HUD renders cleanly in both
  // Chrome extensions and standalone HTTP/CDP test harnesses.
  const BASE_STYLES = `
:host {
  all: initial;
  position: fixed;
  top: 0;
  left: 0;
  width: 0;
  height: 0;
  z-index: 2147483647;
  pointer-events: none;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI Variable", "Segoe UI", Roboto, Arial, sans-serif;
}
.cc-hud-root, .cc-hud-root[data-theme="liquid-glass"] {
  --cc-accent-1: #2096ff;
  --cc-accent-2: #0a84ff;
  --cc-accent-3: rgba(148, 197, 255, 0.60);
  --cc-pill-bg: linear-gradient(155deg, rgba(22, 29, 44, 0.82) 0%, rgba(14, 19, 30, 0.88) 100%);
  --cc-drawer-bg: linear-gradient(155deg, rgba(20, 26, 40, 0.84) 0%, rgba(12, 16, 26, 0.90) 100%);
  --cc-card-bg: rgba(255, 255, 255, 0.08);
  --cc-well-bg: rgba(6, 10, 18, 0.45);
  --cc-code-bg: rgba(5, 8, 15, 0.68);
  --cc-popover-bg: linear-gradient(160deg, rgba(24, 31, 46, 0.96) 0%, rgba(14, 19, 30, 0.98) 100%);
  --cc-border: rgba(255, 255, 255, 0.22);
  --cc-border-strong: rgba(255, 255, 255, 0.36);
  --cc-rim: inset 0 1px 0 rgba(255, 255, 255, 0.54), inset 1px 0 0 rgba(255, 255, 255, 0.16), inset 0 -1px 0 rgba(180, 220, 255, 0.10);
  --cc-shadow: 0 14px 36px rgba(2, 5, 12, 0.46), 0 2px 10px rgba(2, 5, 12, 0.26);
  --cc-drawer-shadow: 0 24px 60px rgba(2, 5, 14, 0.56), 0 4px 16px rgba(2, 5, 14, 0.30);
  --cc-seg-bg: rgba(0, 0, 0, 0.28);
  --cc-seg-border: rgba(255, 255, 255, 0.14);
  --cc-seg-thumb: linear-gradient(180deg, rgba(255, 255, 255, 0.28) 0%, rgba(255, 255, 255, 0.14) 100%);
  --cc-seg-thumb-border: rgba(255, 255, 255, 0.40);
  --cc-seg-thumb-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.68), 0 3px 10px rgba(0, 0, 0, 0.25);
  --cc-text-primary: #f8fafc;
  --cc-text-secondary: #b6c5da;
  --cc-text-muted: #8295b0;
  --cc-code-text: #e2e8f0;
  --cc-btn-bg: rgba(255, 255, 255, 0.11);
  --cc-btn-hover: rgba(255, 255, 255, 0.19);
  --cc-btn-border: rgba(255, 255, 255, 0.22);
  --cc-accent-bg: linear-gradient(180deg, rgba(32, 150, 255, 0.96) 0%, rgba(10, 132, 255, 0.96) 100%);
  --cc-accent-hover: linear-gradient(180deg, rgba(58, 164, 255, 0.99) 0%, rgba(24, 144, 255, 0.99) 100%);
  --cc-accent-shadow: 0 6px 16px rgba(10, 132, 255, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.45);
  --cc-accent-soft: rgba(96, 165, 250, 0.16);
  --cc-accent-border: rgba(148, 197, 255, 0.34);
  --cc-emerald: #34d399;
  --cc-emerald-soft: rgba(52, 211, 153, 0.17);
  --cc-emerald-text: #6ee7b7;
  --cc-emerald-border: rgba(52, 211, 153, 0.36);
  --cc-amber: #fbbf24;
  --cc-amber-soft: rgba(251, 191, 36, 0.16);
  --cc-amber-text: #fde68a;
  --cc-amber-border: rgba(251, 191, 36, 0.34);
  --cc-rose: #fb7185;
  --cc-rose-soft: rgba(251, 113, 133, 0.18);
  --cc-rose-text: #fda4af;
  --cc-rose-border: rgba(251, 113, 133, 0.38);
  --cc-sky-bg: rgba(130, 185, 255, 0.15);
  --cc-sky-text: #dbeafe;
  --cc-sky-border: rgba(180, 220, 255, 0.28);
  --cc-scroll-thumb: rgba(255, 255, 255, 0.20);
  --cc-font-sans: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI Variable", "Segoe UI", Roboto, Arial, sans-serif;
  --cc-font-mono: "SF Mono", "Cascadia Code", "JetBrains Mono", Consolas, ui-monospace, monospace;
}
.cc-hud-root[data-theme="cloud-sky"] {
  --cc-accent-1: #2593ff;
  --cc-accent-2: #0a84ff;
  --cc-accent-3: rgba(10, 132, 255, 0.55);
  --cc-pill-bg: linear-gradient(155deg, rgba(255, 255, 255, 0.88) 0%, rgba(240, 247, 255, 0.84) 100%);
  --cc-drawer-bg: linear-gradient(155deg, rgba(255, 255, 255, 0.88) 0%, rgba(242, 248, 255, 0.84) 100%);
  --cc-card-bg: rgba(255, 255, 255, 0.72);
  --cc-well-bg: rgba(241, 246, 253, 0.78);
  --cc-code-bg: rgba(236, 243, 252, 0.94);
  --cc-popover-bg: linear-gradient(160deg, rgba(255, 255, 255, 0.97) 0%, rgba(244, 249, 255, 0.96) 100%);
  --cc-border: rgba(15, 23, 42, 0.13);
  --cc-border-strong: rgba(15, 23, 42, 0.24);
  --cc-rim: inset 0 1px 0 rgba(255, 255, 255, 0.98), inset 1px 0 0 rgba(255, 255, 255, 0.75), inset 0 -1px 0 rgba(15, 23, 42, 0.06);
  --cc-shadow: 0 12px 30px rgba(15, 23, 42, 0.14), 0 2px 8px rgba(15, 23, 42, 0.08);
  --cc-drawer-shadow: 0 20px 52px rgba(15, 23, 42, 0.18), 0 4px 14px rgba(15, 23, 42, 0.08);
  --cc-seg-bg: rgba(15, 23, 42, 0.07);
  --cc-seg-border: rgba(15, 23, 42, 0.08);
  --cc-seg-thumb: linear-gradient(180deg, rgba(255, 255, 255, 0.98) 0%, rgba(248, 251, 255, 0.92) 100%);
  --cc-seg-thumb-border: rgba(255, 255, 255, 0.98);
  --cc-seg-thumb-shadow: 0 2px 8px rgba(15, 23, 42, 0.10), inset 0 1px 0 #ffffff;
  --cc-text-primary: #0f172a;
  --cc-text-secondary: #334155;
  --cc-text-muted: #64748b;
  --cc-code-text: #1e293b;
  --cc-btn-bg: rgba(255, 255, 255, 0.76);
  --cc-btn-hover: rgba(255, 255, 255, 0.96);
  --cc-btn-border: rgba(15, 23, 42, 0.14);
  --cc-accent-bg: linear-gradient(180deg, #2593ff 0%, #0a84ff 100%);
  --cc-accent-hover: linear-gradient(180deg, #3ba0ff 0%, #0070e0 100%);
  --cc-accent-shadow: 0 6px 16px rgba(10, 132, 255, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.45);
  --cc-accent-soft: rgba(10, 132, 255, 0.12);
  --cc-accent-border: rgba(10, 132, 255, 0.30);
  --cc-emerald: #059669;
  --cc-emerald-soft: rgba(16, 185, 129, 0.14);
  --cc-emerald-text: #047857;
  --cc-emerald-border: rgba(5, 150, 105, 0.30);
  --cc-amber: #d97706;
  --cc-amber-soft: rgba(245, 158, 11, 0.15);
  --cc-amber-text: #92400e;
  --cc-amber-border: rgba(217, 119, 6, 0.28);
  --cc-rose: #e11d48;
  --cc-rose-soft: rgba(244, 63, 94, 0.12);
  --cc-rose-text: #be123c;
  --cc-rose-border: rgba(225, 29, 72, 0.28);
  --cc-sky-bg: rgba(10, 132, 255, 0.11);
  --cc-sky-text: #0369a1;
  --cc-sky-border: rgba(10, 132, 255, 0.26);
  --cc-scroll-thumb: rgba(15, 23, 42, 0.18);
}
.cc-hud-root *, .cc-hud-root *::before, .cc-hud-root *::after { box-sizing: border-box; }
.cc-hud-root { font-family: var(--cc-font-sans); font-size: 12.5px; line-height: 1.4; color: var(--cc-text-primary); }
.cc-hidden { display: none !important; }
.cc-mono { font-family: var(--cc-font-mono); }
.cc-pill {
  position: fixed; right: 20px; bottom: 20px; pointer-events: auto; display: inline-flex; align-items: center; gap: 8px;
  padding: 6px 8px 6px 7px; border-radius: 999px; background: transparent; isolation: isolate;
  border: 1px solid transparent; color: var(--cc-text-primary);
  cursor: grab; user-select: none; touch-action: none;
}
.cc-pill.is-dragging { cursor: grabbing; }
.cc-brand-squircle {
  width: 24px; height: 24px; border-radius: 7px; overflow: hidden; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
  border: 1px solid rgba(255,255,255,0.44); background: linear-gradient(135deg, #0ea5e9 0%, #1464b8 100%); color: #fff;
}
.cc-brand-img { width: 100%; height: 100%; object-fit: cover; display: block; pointer-events: none; }
.cc-brand-svg { width: 14px; height: 14px; }
.cc-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
.cc-dot.is-connected { background: var(--cc-emerald); box-shadow: 0 0 0 3px rgba(52,211,153,0.24); }
.cc-dot.is-disconnected { background: var(--cc-rose); box-shadow: 0 0 0 2px rgba(251,113,133,0.22); }
.cc-pill-tools { font-size: 11.5px; font-weight: 640; white-space: nowrap; }
.cc-mode-tag { font-family: var(--cc-font-mono); font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 999px; background: var(--cc-sky-bg); color: var(--cc-sky-text); border: 1px solid var(--cc-sky-border); }
.cc-mode-tag.is-auto { background: var(--cc-emerald-soft); color: var(--cc-emerald-text); border-color: var(--cc-emerald-border); }
.cc-pending-pill { font-size: 10.5px; font-weight: 700; padding: 2px 7px; border-radius: 999px; background: var(--cc-amber-soft); color: var(--cc-amber-text); border: 1px solid var(--cc-amber-border); }
.cc-stop-btn { border: 1px solid rgba(255,255,255,0.34); background: linear-gradient(180deg, #fb7185 0%, #e11d48 100%); color: #fff; font-size: 10.5px; font-weight: 750; padding: 3px 9px; border-radius: 999px; cursor: pointer; }
.cc-icon-btn { width: 24px; height: 24px; border-radius: 999px; border: 1px solid var(--cc-btn-border); background: var(--cc-btn-bg); color: var(--cc-text-primary); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; padding: 0; }
.cc-icon-btn svg { width: 13px; height: 13px; }
.cc-drawer {
  position: fixed; right: 20px; bottom: 20px; width: 380px; max-width: calc(100vw - 20px); max-height: min(620px, calc(100vh - 24px));
  pointer-events: auto; display: flex; flex-direction: column; border-radius: 22px; background: transparent; isolation: isolate;
  border: 1px solid transparent; overflow: hidden;
}
.cc-drawer-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px; border-bottom: 1px solid var(--cc-border); cursor: grab; user-select: none; touch-action: none; flex-shrink: 0; }
.cc-header-left { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1; }
.cc-header-meta { display: flex; flex-direction: column; min-width: 0; }
.cc-site-badge { font-size: 12.5px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cc-bridge-line { display: inline-flex; align-items: center; gap: 5px; font-size: 10.5px; color: var(--cc-text-secondary); }
.cc-header-controls { display: inline-flex; align-items: center; gap: 5px; flex-shrink: 0; }
.cc-seg { display: inline-flex; align-items: center; padding: 2px; border-radius: 999px; background: var(--cc-seg-bg); border: 1px solid var(--cc-seg-border); }
.cc-seg-btn { border: 1px solid transparent; background: transparent; color: var(--cc-text-secondary); font-family: var(--cc-font-mono); font-size: 10px; font-weight: 700; padding: 3px 8px; border-radius: 999px; cursor: pointer; }
.cc-seg-btn.active { background: var(--cc-seg-thumb); border-color: var(--cc-seg-thumb-border); box-shadow: var(--cc-seg-thumb-shadow); color: var(--cc-text-primary); }
.cc-theme-swatch { width: 11px; height: 11px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.6); background: linear-gradient(135deg, #1a2438 0%, #7d96be 55%, #f8fafc 100%); }
.cc-hud-root[data-theme="cloud-sky"] .cc-theme-swatch { background: linear-gradient(135deg, #ffffff 0%, #bfdbfe 55%, #0a84ff 100%); border-color: rgba(15,23,42,0.25); }
.cc-subbar { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 7px 12px; background: var(--cc-well-bg); border-bottom: 1px solid var(--cc-border); font-size: 11px; color: var(--cc-text-secondary); flex-shrink: 0; }
.cc-subbar-left, .cc-subbar-right { display: inline-flex; align-items: center; gap: 6px; }
.cc-autosend-label { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: var(--cc-text-secondary); cursor: pointer; }
.cc-mini-pill-btn { border: 1px solid var(--cc-accent-border); background: var(--cc-accent-soft); color: var(--cc-sky-text); font-size: 10.5px; font-weight: 650; padding: 2px 8px; border-radius: 999px; cursor: pointer; }
.cc-actions-bar { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; padding: 9px 12px; border-bottom: 1px solid var(--cc-border); flex-shrink: 0; }
.cc-act-btn { display: inline-flex; align-items: center; justify-content: center; gap: 4px; height: 30px; padding: 0 7px; border-radius: 10px; border: 1px solid var(--cc-btn-border); background: var(--cc-btn-bg); color: var(--cc-text-primary); font-family: var(--cc-font-sans); font-size: 11px; font-weight: 620; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cc-act-btn.is-primary { background: var(--cc-accent-bg); color: #ffffff; border-color: rgba(255,255,255,0.30); box-shadow: var(--cc-accent-shadow); }
.cc-act-btn.is-open { background: var(--cc-accent-soft); border-color: var(--cc-accent-border); color: var(--cc-sky-text); }
.cc-skills-popover { margin: 8px 12px 0; padding: 9px; border-radius: 14px; background: var(--cc-popover-bg); border: 1px solid var(--cc-border); box-shadow: var(--cc-rim), var(--cc-shadow); display: flex; flex-direction: column; gap: 7px; max-height: 175px; flex-shrink: 0; }
.cc-popover-head { display: flex; align-items: center; justify-content: space-between; font-size: 11px; font-weight: 700; color: var(--cc-text-secondary); }
.cc-skills-list { display: flex; flex-direction: column; gap: 5px; overflow-y: auto; max-height: 128px; }
.cc-skill-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px; border-radius: 10px; border: 1px solid var(--cc-border); background: var(--cc-card-bg); color: var(--cc-text-primary); font-size: 11.5px; cursor: pointer; }
.cc-skill-item.is-selected { background: var(--cc-accent-soft); border-color: var(--cc-accent-border); }
.cc-skill-name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cc-skill-state { font-size: 10px; font-weight: 650; color: var(--cc-text-muted); flex-shrink: 0; }
.cc-skill-item.is-selected .cc-skill-state { color: var(--cc-sky-text); }
.cc-drawer-body { flex: 1; min-height: 140px; overflow-y: auto; padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 10px; }
.cc-drawer-body::-webkit-scrollbar, .cc-skills-list::-webkit-scrollbar, .cc-code-preview::-webkit-scrollbar, .cc-output-pre::-webkit-scrollbar { width: 6px; height: 6px; }
.cc-drawer-body::-webkit-scrollbar-thumb, .cc-skills-list::-webkit-scrollbar-thumb, .cc-code-preview::-webkit-scrollbar-thumb, .cc-output-pre::-webkit-scrollbar-thumb { background: var(--cc-scroll-thumb); border-radius: 999px; }
.cc-drawer-body, .cc-skills-list, .cc-code-preview, .cc-output-pre { scrollbar-width: thin; scrollbar-color: var(--cc-scroll-thumb) transparent; }
.cc-section-head { display: flex; align-items: center; justify-content: space-between; font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--cc-text-muted); margin-bottom: 5px; }
.cc-approval-card { padding: 10px; border-radius: 14px; background: var(--cc-card-bg); border: 1px solid var(--cc-amber-border); display: flex; flex-direction: column; gap: 8px; margin-bottom: 7px; }
.cc-feed-card { padding: 9px 10px; border-radius: 14px; background: var(--cc-card-bg); border: 1px solid var(--cc-border); display: flex; flex-direction: column; gap: 7px; margin-bottom: 7px; }
.cc-card-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.cc-tool-title { font-family: var(--cc-font-mono); font-size: 12px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cc-badges { display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; }
.cc-badge { font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 999px; border: 1px solid var(--cc-border); background: var(--cc-btn-bg); color: var(--cc-text-secondary); }
.cc-badge.is-ok { background: var(--cc-emerald-soft); border-color: var(--cc-emerald-border); color: var(--cc-emerald-text); }
.cc-badge.is-err { background: var(--cc-rose-soft); border-color: var(--cc-rose-border); color: var(--cc-rose-text); }
.cc-badge.is-warn { background: var(--cc-amber-soft); border-color: var(--cc-amber-border); color: var(--cc-amber-text); }
.cc-badge.is-info { background: var(--cc-sky-bg); border-color: var(--cc-sky-border); color: var(--cc-sky-text); }
.cc-code-preview, .cc-output-pre { margin: 0; padding: 8px; border-radius: 10px; background: var(--cc-code-bg); border: 1px solid var(--cc-border); font-family: var(--cc-font-mono); font-size: 11px; line-height: 1.42; color: var(--cc-code-text); white-space: pre-wrap; word-break: break-word; max-height: 120px; overflow-y: auto; user-select: text; }
.cc-card-actions { display: flex; align-items: center; justify-content: flex-end; gap: 6px; }
.cc-btn-sm { height: 27px; padding: 0 11px; border-radius: 9px; border: 1px solid var(--cc-btn-border); background: var(--cc-btn-bg); color: var(--cc-text-primary); font-size: 11.5px; font-weight: 620; cursor: pointer; }
.cc-btn-sm.is-primary { background: var(--cc-accent-bg); color: #ffffff; border-color: rgba(255,255,255,0.30); }
.cc-duration { font-family: var(--cc-font-mono); font-size: 10px; color: var(--cc-text-muted); }
.cc-thumb-wrap { display: flex; flex-direction: column; gap: 6px; }
.cc-shot-thumb { width: 100%; max-height: 180px; object-fit: contain; border-radius: 10px; border: 1px solid var(--cc-border); background: rgba(0,0,0,0.25); display: block; }
.cc-empty-state { padding: 18px 12px; border-radius: 14px; background: var(--cc-well-bg); border: 1px dashed var(--cc-border); text-align: center; font-size: 11.5px; color: var(--cc-text-muted); }
.cc-chatbar-dock { position: fixed; z-index: 2147483645; pointer-events: auto; display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 7px 0 8px; border-radius: 999px; border: 1px solid transparent; background: transparent; isolation: isolate; color: var(--cc-text-primary); font-family: var(--cc-font-sans); user-select: none; max-width: calc(100vw - 24px); }
.cc-chatbar-status { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 620; color: var(--cc-text-secondary); white-space: nowrap; padding-right: 2px; }
.cc-chatbar-connect { display: inline-flex; align-items: center; justify-content: center; gap: 5px; height: 24px; padding: 0 11px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.34); background: var(--cc-accent-bg); box-shadow: var(--cc-accent-shadow); color: #ffffff; font-family: var(--cc-font-sans); font-size: 11.5px; font-weight: 680; cursor: pointer; white-space: nowrap; }
.cc-chatbar-connect.is-connected-chat { background: var(--cc-emerald-soft); border-color: var(--cc-emerald-border); color: var(--cc-emerald-text); box-shadow: inset 0 1px 0 rgba(255,255,255,0.25); }
.cc-chatbar-btn { display: inline-flex; align-items: center; justify-content: center; height: 24px; padding: 0 8px; border-radius: 999px; border: 1px solid var(--cc-btn-border); background: var(--cc-btn-bg); color: var(--cc-text-primary); font-family: var(--cc-font-sans); font-size: 11px; font-weight: 620; cursor: pointer; white-space: nowrap; }
.cc-chatbar-btn.is-auto { background: var(--cc-emerald-soft); border-color: var(--cc-emerald-border); color: var(--cc-emerald-text); }
.cc-chatbar-btn.is-ask { background: var(--cc-sky-bg); border-color: var(--cc-sky-border); color: var(--cc-sky-text); }
.cc-chatbar-toast { font-size: 10.5px; font-weight: 600; color: var(--cc-accent-1); max-width: 170px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 0 4px; }
/* ---- Liquid Glass material layers (W4): every surface paints via .cc-glass-bg ---- */
.cc-hud-root { --cc-glass-filter: blur(36px) saturate(195%); --cc-glass-rim: var(--cc-rim); }
.cc-glass-bg {
  position: absolute; inset: 0; border-radius: inherit; z-index: -1; pointer-events: none;
  background: var(--cc-glass-image, var(--cc-pill-bg)); border: 1px solid var(--cc-border);
  box-shadow: var(--cc-glass-rim, var(--cc-rim)), var(--cc-glass-shadow, var(--cc-shadow));
  backdrop-filter: var(--cc-glass-filter); -webkit-backdrop-filter: var(--cc-glass-filter);
}
.cc-pill { --cc-glass-image: var(--cc-pill-bg); --cc-glass-shadow: var(--cc-shadow); }
.cc-drawer { --cc-glass-image: var(--cc-drawer-bg); --cc-glass-shadow: var(--cc-drawer-shadow); }
.cc-chatbar-dock { --cc-glass-image: var(--cc-pill-bg); --cc-glass-shadow: var(--cc-shadow); }
.cc-pill:hover > .cc-glass-bg, .cc-chatbar-dock:hover > .cc-glass-bg { border-color: var(--cc-border-strong); }
.cc-hud-root[data-glass="clear"] { --cc-glass-filter: blur(16px) saturate(150%) contrast(105%); --cc-glass-rim: inset 0 1px 0 rgba(255,255,255,0.32); }
.cc-hud-root[data-glass="clear"] .cc-glass-bg { background: rgba(255, 255, 255, 0.07); }
.cc-hud-root[data-glass="clear"] .cc-glass-bg::after { content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; background: linear-gradient(180deg, rgba(255,255,255,0.26) 0%, rgba(255,255,255,0.06) 44%, rgba(255,255,255,0) 70%); }
.cc-hud-root[data-glass="pearl"] { --cc-glass-filter: blur(10px) saturate(165%) brightness(1.05); --cc-glass-rim: inset 0 1px 0 rgba(255,255,255,0.34), inset 0 0 12px rgba(255,244,224,0.18); }
.cc-hud-root[data-glass="pearl"] .cc-glass-bg::after { content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; background: radial-gradient(circle at 26% 16%, rgba(255,255,255,0.16), rgba(255,244,224,0.05) 42%, transparent 64%); }
.cc-hud-root[data-glass="reflective"] { --cc-glass-filter: blur(16px) contrast(118%) brightness(1.08) saturate(128%); --cc-glass-rim: inset 0 1px 0 rgba(255,255,255,0.48), inset 0 -1px 0 rgba(255,255,255,0.30), inset 1px 0 0 rgba(255,255,255,0.26), inset -1px 0 0 rgba(255,255,255,0.26); }
.cc-hud-root[data-glass="reflective"] .cc-glass-bg { background: linear-gradient(155deg, rgba(255,255,255,0.15) 0%, rgba(10,10,12,0.16) 48%, rgba(255,255,255,0.09) 100%); }
.cc-hud-root.no-ext-glass[data-glass="clear"] { --cc-glass-filter: blur(6px) saturate(150%) contrast(105%); }
.cc-hud-root.no-ext-glass[data-glass="pearl"] { --cc-glass-filter: blur(10px) saturate(165%) brightness(1.05); }
.cc-hud-root.no-ext-glass[data-glass="reflective"] { --cc-glass-filter: blur(14px) contrast(118%) brightness(1.08) saturate(128%); }
/* ---- Desktop-synced themes (W5) ---- */
.cc-hud-root[data-theme="midnight-ink"] {
  --cc-accent-1: #3d3d45; --cc-accent-2: #232329; --cc-accent-3: rgba(255, 255, 255, 0.30);
  --cc-pill-bg: linear-gradient(155deg, rgba(20, 20, 24, 0.82) 0%, rgba(10, 10, 12, 0.90) 100%);
  --cc-drawer-bg: linear-gradient(155deg, rgba(18, 18, 22, 0.84) 0%, rgba(10, 10, 12, 0.92) 100%);
  --cc-card-bg: rgba(255, 255, 255, 0.06);
  --cc-well-bg: rgba(4, 4, 6, 0.55);
  --cc-code-bg: rgba(5, 5, 8, 0.74);
  --cc-popover-bg: linear-gradient(160deg, rgba(22, 22, 26, 0.96) 0%, rgba(10, 10, 12, 0.98) 100%);
  --cc-border: rgba(255, 255, 255, 0.14);
  --cc-border-strong: rgba(255, 255, 255, 0.26);
  --cc-rim: inset 0 1px 0 rgba(255, 255, 255, 0.28), inset 1px 0 0 rgba(255, 255, 255, 0.08);
  --cc-shadow: 0 14px 36px rgba(0, 0, 0, 0.64), 0 2px 10px rgba(0, 0, 0, 0.42);
  --cc-drawer-shadow: 0 24px 60px rgba(0, 0, 0, 0.70), 0 4px 16px rgba(0, 0, 0, 0.44);
  --cc-seg-bg: rgba(0, 0, 0, 0.46);
  --cc-seg-border: rgba(255, 255, 255, 0.10);
  --cc-seg-thumb: linear-gradient(180deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.08) 100%);
  --cc-seg-thumb-border: rgba(255, 255, 255, 0.24);
  --cc-seg-thumb-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.34);
  --cc-text-primary: #f2f2f5;
  --cc-text-secondary: #a1a1a6;
  --cc-text-muted: #7c7c82;
  --cc-code-text: #d8d8de;
  --cc-btn-bg: rgba(255, 255, 255, 0.07);
  --cc-btn-hover: rgba(255, 255, 255, 0.13);
  --cc-btn-border: rgba(255, 255, 255, 0.14);
  --cc-accent-bg: linear-gradient(180deg, #3d3d45 0%, #232329 100%);
  --cc-accent-hover: linear-gradient(180deg, #4d4d56 0%, #2c2c34 100%);
  --cc-accent-shadow: 0 6px 16px rgba(0, 0, 0, 0.50), inset 0 1px 0 rgba(255,255,255,0.18);
  --cc-accent-soft: rgba(255, 255, 255, 0.07);
  --cc-accent-border: rgba(255, 255, 255, 0.22);
  --cc-emerald: #30d158; --cc-emerald-soft: rgba(48, 209, 88, 0.14); --cc-emerald-text: #6fdc8c; --cc-emerald-border: rgba(48, 209, 88, 0.32);
  --cc-amber: #d4b46a; --cc-amber-soft: rgba(212, 180, 106, 0.14); --cc-amber-text: #e8d5a3; --cc-amber-border: rgba(212, 180, 106, 0.30);
  --cc-rose: #ff6961; --cc-rose-soft: rgba(255, 105, 97, 0.14); --cc-rose-text: #ff9d97; --cc-rose-border: rgba(255, 105, 97, 0.32);
  --cc-sky-bg: rgba(255, 255, 255, 0.08); --cc-sky-text: #c7c7cc; --cc-sky-border: rgba(255, 255, 255, 0.16);
  --cc-scroll-thumb: rgba(255, 255, 255, 0.14);
}
.cc-hud-root[data-theme="cloud-dark"] {
  --cc-accent-1: #38bdf8; --cc-accent-2: #0369a1; --cc-accent-3: rgba(56, 189, 248, 0.50);
  --cc-pill-bg: linear-gradient(155deg, rgba(17, 24, 34, 0.86) 0%, rgba(9, 13, 20, 0.92) 100%);
  --cc-drawer-bg: linear-gradient(155deg, rgba(15, 21, 30, 0.88) 0%, rgba(8, 12, 18, 0.94) 100%);
  --cc-card-bg: rgba(148, 180, 220, 0.09);
  --cc-well-bg: rgba(5, 8, 13, 0.55);
  --cc-code-bg: rgba(4, 7, 12, 0.76);
  --cc-popover-bg: linear-gradient(160deg, rgba(19, 26, 37, 0.97) 0%, rgba(9, 13, 20, 0.98) 100%);
  --cc-border: rgba(148, 180, 220, 0.18);
  --cc-border-strong: rgba(148, 180, 220, 0.32);
  --cc-rim: inset 0 1px 0 rgba(190, 214, 240, 0.24), inset 1px 0 0 rgba(148, 180, 220, 0.10);
  --cc-shadow: 0 14px 36px rgba(2, 6, 14, 0.60), 0 2px 10px rgba(2, 6, 14, 0.38);
  --cc-drawer-shadow: 0 24px 60px rgba(2, 6, 14, 0.66), 0 4px 16px rgba(2, 6, 14, 0.40);
  --cc-seg-bg: rgba(0, 0, 0, 0.42);
  --cc-seg-border: rgba(148, 180, 220, 0.12);
  --cc-seg-thumb: linear-gradient(180deg, rgba(56, 189, 248, 0.20) 0%, rgba(56, 189, 248, 0.10) 100%);
  --cc-seg-thumb-border: rgba(56, 189, 248, 0.30);
  --cc-seg-thumb-shadow: inset 0 1px 0 rgba(190, 214, 240, 0.28);
  --cc-text-primary: #e7eef7;
  --cc-text-secondary: #a8bccf;
  --cc-text-muted: #7b8fa3;
  --cc-code-text: #d5e2ef;
  --cc-btn-bg: rgba(148, 180, 220, 0.10);
  --cc-btn-hover: rgba(148, 180, 220, 0.18);
  --cc-btn-border: rgba(148, 180, 220, 0.16);
  --cc-accent-bg: linear-gradient(180deg, #38bdf8 0%, #0369a1 100%);
  --cc-accent-hover: linear-gradient(180deg, #4cc4f9 0%, #0778b8 100%);
  --cc-accent-shadow: 0 6px 16px rgba(3, 105, 161, 0.34), inset 0 1px 0 rgba(255,255,255,0.28);
  --cc-accent-soft: rgba(56, 189, 248, 0.14);
  --cc-accent-border: rgba(56, 189, 248, 0.32);
  --cc-emerald: #2dd4a7; --cc-emerald-soft: rgba(45, 212, 167, 0.14); --cc-emerald-text: #6ce4c2; --cc-emerald-border: rgba(45, 212, 167, 0.30);
  --cc-amber: #e2b53f; --cc-amber-soft: rgba(226, 181, 63, 0.14); --cc-amber-text: #f0d38a; --cc-amber-border: rgba(226, 181, 63, 0.30);
  --cc-rose: #f8717f; --cc-rose-soft: rgba(248, 113, 127, 0.14); --cc-rose-text: #fba3ac; --cc-rose-border: rgba(248, 113, 127, 0.30);
  --cc-sky-bg: rgba(56, 189, 248, 0.12); --cc-sky-text: #93cdf4; --cc-sky-border: rgba(56, 189, 248, 0.26);
  --cc-scroll-thumb: rgba(148, 180, 220, 0.22);
}
.cc-hud-root[data-theme="xmas"] {
  --cc-accent-1: #b91c1c; --cc-accent-2: #7f1010; --cc-accent-3: rgba(220, 184, 106, 0.55);
  --cc-pill-bg: linear-gradient(155deg, rgba(13, 34, 25, 0.84) 0%, rgba(7, 21, 15, 0.90) 100%);
  --cc-drawer-bg: linear-gradient(155deg, rgba(12, 31, 23, 0.86) 0%, rgba(6, 18, 13, 0.92) 100%);
  --cc-card-bg: rgba(212, 228, 205, 0.08);
  --cc-well-bg: rgba(4, 12, 8, 0.55);
  --cc-code-bg: rgba(4, 10, 7, 0.76);
  --cc-popover-bg: linear-gradient(160deg, rgba(15, 36, 27, 0.96) 0%, rgba(7, 19, 13, 0.98) 100%);
  --cc-border: rgba(220, 184, 106, 0.22);
  --cc-border-strong: rgba(220, 184, 106, 0.40);
  --cc-rim: inset 0 1px 0 rgba(220, 184, 106, 0.26), inset 1px 0 0 rgba(220, 184, 106, 0.10);
  --cc-shadow: 0 14px 36px rgba(1, 6, 3, 0.58), 0 2px 10px rgba(1, 6, 3, 0.36);
  --cc-drawer-shadow: 0 24px 60px rgba(1, 6, 3, 0.64), 0 4px 16px rgba(1, 6, 3, 0.38);
  --cc-seg-bg: rgba(0, 0, 0, 0.40);
  --cc-seg-border: rgba(220, 184, 106, 0.14);
  --cc-seg-thumb: linear-gradient(180deg, rgba(220, 184, 106, 0.22) 0%, rgba(185, 28, 28, 0.18) 100%);
  --cc-seg-thumb-border: rgba(220, 184, 106, 0.30);
  --cc-seg-thumb-shadow: inset 0 1px 0 rgba(220, 184, 106, 0.28);
  --cc-text-primary: #eef5ee;
  --cc-text-secondary: #b3c8b3;
  --cc-text-muted: #84997f;
  --cc-code-text: #d9e6d9;
  --cc-btn-bg: rgba(212, 228, 205, 0.10);
  --cc-btn-hover: rgba(212, 228, 205, 0.18);
  --cc-btn-border: rgba(220, 184, 106, 0.20);
  --cc-accent-bg: linear-gradient(180deg, #b91c1c 0%, #7f1010 100%);
  --cc-accent-hover: linear-gradient(180deg, #d32a2a 0%, #931616 100%);
  --cc-accent-shadow: 0 6px 16px rgba(185, 28, 28, 0.34), inset 0 1px 0 rgba(255, 220, 220, 0.28);
  --cc-accent-soft: rgba(185, 28, 28, 0.14);
  --cc-accent-border: rgba(185, 28, 28, 0.34);
  --cc-emerald: #2f9e6a; --cc-emerald-soft: rgba(47, 158, 106, 0.16); --cc-emerald-text: #7fd0a8; --cc-emerald-border: rgba(47, 158, 106, 0.32);
  --cc-amber: #d8b46a; --cc-amber-soft: rgba(216, 180, 106, 0.15); --cc-amber-text: #ecd9a6; --cc-amber-border: rgba(216, 180, 106, 0.30);
  --cc-rose: #e0475a; --cc-rose-soft: rgba(224, 71, 90, 0.14); --cc-rose-text: #f194a0; --cc-rose-border: rgba(224, 71, 90, 0.30);
  --cc-sky-bg: rgba(216, 180, 106, 0.13); --cc-sky-text: #ecd9a6; --cc-sky-border: rgba(216, 180, 106, 0.26);
  --cc-scroll-thumb: rgba(212, 228, 205, 0.20);
}
/* ---- Accent slots (W5): seg thumb ring, mode tag, buttons, toast, badges ---- */
.cc-seg-btn.active { box-shadow: var(--cc-seg-thumb-shadow), 0 0 0 1px var(--cc-accent-3); }
.cc-mode-tag.is-auto { color: var(--cc-accent-1); border-color: var(--cc-accent-3); }
.cc-btn-sm.is-primary { background: linear-gradient(180deg, var(--cc-accent-1) 0%, var(--cc-accent-2) 100%); color: #ffffff; box-shadow: var(--cc-accent-shadow); }
.cc-act-btn.is-primary { background: linear-gradient(180deg, var(--cc-accent-1) 0%, var(--cc-accent-2) 100%); color: #ffffff; }
.cc-chatbar-connect { background: linear-gradient(180deg, var(--cc-accent-1) 0%, var(--cc-accent-2) 100%); }
.cc-mini-pill-btn { color: var(--cc-accent-1); border-color: var(--cc-accent-3); }
.cc-badge.is-info { color: var(--cc-accent-1); border-color: var(--cc-accent-3); }
.cc-icon-btn:hover { border-color: var(--cc-accent-3); }
.cc-brand-squircle { background: linear-gradient(135deg, var(--cc-accent-1) 0%, var(--cc-accent-2) 100%); }
.cc-skill-item.is-selected .cc-skill-state { color: var(--cc-accent-1); }
/* ---- Send state chip (W1) ---- */
.cc-send-state { display: inline-flex; align-items: center; gap: 5px; font-size: 10.5px; font-weight: 650; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--cc-border); background: var(--cc-btn-bg); color: var(--cc-text-secondary); white-space: nowrap; max-width: 220px; overflow: hidden; text-overflow: ellipsis; }
.cc-send-state .cc-send-dot { width: 6px; height: 6px; border-radius: 999px; background: var(--cc-text-muted); flex-shrink: 0; }
.cc-send-state.is-sending .cc-send-dot { background: var(--cc-accent-1); animation: ccPulse 1.1s ease-in-out infinite; }
.cc-send-state.is-confirmed { border-color: var(--cc-emerald-border); background: var(--cc-emerald-soft); color: var(--cc-emerald-text); }
.cc-send-state.is-confirmed .cc-send-dot { background: var(--cc-emerald); box-shadow: 0 0 0 2px rgba(52, 211, 153, 0.24); }
.cc-send-state.is-queued { border-color: var(--cc-amber-border); background: var(--cc-amber-soft); color: var(--cc-amber-text); }
.cc-send-state.is-queued .cc-send-dot { background: var(--cc-amber); box-shadow: 0 0 0 2px rgba(251, 191, 36, 0.22); }
/* ---- Snippet pill material mirror (W3): functional pill styles live in core/snippets.js SNIPPET_STYLES ---- */
.cc-snippet-pill { display: inline-flex; align-items: center; gap: 7px; height: 28px; padding: 0 8px 0 9px; border-radius: 999px; border: 1px solid var(--cc-border); background: var(--cc-btn-bg); color: var(--cc-text-primary); font-size: 11px; font-weight: 640; cursor: pointer; user-select: none; white-space: nowrap; transition: transform 0.12s ease, border-color 0.14s ease; }
.cc-snippet-pill:hover { transform: translateY(-1px); border-color: var(--cc-border-strong); }
.cc-snippet-pill:focus-visible, .cc-snip-btn:focus-visible { outline: 2px solid var(--cc-accent-3); outline-offset: 2px; }
.cc-snip-lang { font-family: var(--cc-font-mono); font-size: 9.5px; font-weight: 700; padding: 1px 6px; border-radius: 999px; border: 1px solid var(--cc-border); color: var(--cc-text-muted); background: var(--cc-card-bg); flex-shrink: 0; text-transform: uppercase; letter-spacing: 0.03em; }
.cc-snip-expanded { margin: 6px 0 0; padding: 9px; border-radius: 12px; background: var(--cc-code-bg); border: 1px solid var(--cc-border); font-family: var(--cc-font-mono); font-size: 11px; line-height: 1.45; color: var(--cc-code-text); white-space: pre-wrap; word-break: break-word; max-height: 340px; overflow: auto; user-select: text; }
`;

  // =========================================================================
  // Shared Protocol & Adapter Accessors
  // =========================================================================
  function getProtocol() {
    return window.CloudCodeProtocol || null;
  }

  function getAdapters() {
    return window.CloudCodeAdapters || null;
  }

  function getSnippets() {
    return window.CloudCodeSnippets || null;
  }

  function getFeedbackMarker() {
    return getProtocol()?.FEEDBACK_MARKER || "[CloudCode Tool Output]";
  }

  // =========================================================================
  // State
  // =========================================================================
  let bridgeState = {
    connected: false,
    wsUrl: "ws://127.0.0.1:17615/ws",
    port: 17615,
    servers: [],
    tools: [],
    skills: [],
    settings: { ...DEFAULT_SETTINGS },
    appearance: null,
    hudAccents: null,
    lastError: ""
  };

  let drawerOpen = false;
  let skillsOpen = false;
  let autoSendOnApprove = true;
  let autoHalted = false;
  let abortRequested = false;
  let isExecuting = false;
  let turnCount = 0;
  let extGlassAvailable = false;
  let sendWatchdogActive = false;
  let sendWatchdogHeartbeatTimer = null;
  let sendStateTimer = null;
  let queuedResubmitInFlight = false;
  let lastAnnouncedCount = 0;
  let lastSnippetScanAt = 0;

  /** @type {{ sentText: string, phase: string, context: string } | null} */
  let pendingQueuedSend = null;
  /** @type {object | null} */
  let sendVerification = null;

  /** @type {Array<object>} */
  const pendingApprovals = [];
  /** @type {Array<object>} */
  const feedItems = [];
  /** @type {Set<string>} */
  const processedHashes = new Set();
  /** @type {Map<string, { filename: string, name: string, content: string }>} */
  const attachedSkills = new Map();
  /** @type {Map<string, string>} */
  const skillContentCache = new Map();
  const SELECTED_SKILLS_KEY = "cloudcode_oss_selected_skills_v1";
  const DEFAULT_AUTO_SKILLS = [];
  let chatbarDockVisible = false;
  let lastHumanUserTurnSig = "";
  let dockTickCount = 0;
  let skillsHydrated = false;
  let userCustomizedSkills = false;
  let vaultConsultedInSession = false;
  /** @type {WeakMap<Element, string>} */
  const elementIdMap = new WeakMap();
  let nextElementSeq = 1;

  let siteInfo = { id: "generic", name: "Web Page", supported: false, features: {} };
  let draggedPos = readSavedPosition();
  let stabilityTimer = null;
  let dockTimer = null;
  let lastObservedSignature = "";
  let lastDomMutationAt = 0;
  let lastSigObservedAt = 0;
  let bgKeepalivePort = null;
  let bgPortReconnectTimer = null;
  let bodyObserver = null;
  let deadInstance = false;

  function isInvalidatedError(errOrText) {
    const text = typeof errOrText === "string"
      ? errOrText
      : (errOrText && errOrText.message ? errOrText.message : String(errOrText || ""));
    return /extension context invalidated/i.test(text);
  }

  function teardownDeadInstance() {
    deadInstance = true;
    abortRequested = true;
    isExecuting = false;
    if (stabilityTimer) {
      clearTimeout(stabilityTimer);
      stabilityTimer = null;
    }
    if (dockTimer) {
      clearInterval(dockTimer);
      dockTimer = null;
    }
    if (bgPortReconnectTimer) {
      clearTimeout(bgPortReconnectTimer);
      bgPortReconnectTimer = null;
    }
    if (sendWatchdogHeartbeatTimer) {
      clearInterval(sendWatchdogHeartbeatTimer);
      sendWatchdogHeartbeatTimer = null;
    }
    if (sendStateTimer) {
      clearTimeout(sendStateTimer);
      sendStateTimer = null;
    }
    if (bgKeepalivePort) {
      try { bgKeepalivePort.disconnect(); } catch (_) {}
      bgKeepalivePort = null;
    }
    if (bodyObserver) {
      try { bodyObserver.disconnect(); } catch (_) {}
      bodyObserver = null;
    }
  }

  function isContextAlive() {
    if (deadInstance) return false;
    if (typeof hostEl !== "undefined" && hostEl && !hostEl.isConnected) {
      teardownDeadInstance();
      return false;
    }
    if (getMockRuntime()) return true;
    try {
      if (typeof chrome !== "undefined" && chrome.runtime && !chrome.runtime.id) {
        teardownDeadInstance();
        return false;
      }
    } catch (_) {
      teardownDeadInstance();
      return false;
    }
    return true;
  }

  // =========================================================================
  // Runtime Communication (Extension / Mock / Standalone)
  // =========================================================================
  function getMockRuntime() {
    return window.__CLOUDCODE_MOCK_RUNTIME__ || null;
  }

  function normalizeSettings(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const snippets = getSnippets();
    const portNum = Number.parseInt(String(src.port ?? ""), 10);
    const port = Number.isFinite(portNum) && portNum >= 1 && portNum <= 65535 ? portNum : DEFAULT_SETTINGS.port;
    const theme = String(src.theme || "").toLowerCase() === "cloud-sky" ? "cloud-sky" : "liquid-glass";
    const glassMode = snippets ? snippets.normalizeGlassMode(src.glassMode) : "frosted";
    const mode = String(src.mode || "").toLowerCase() === "ask" ? "ask" : "auto";
    const maxTurnsNum = Number.parseInt(String(src.maxTurns ?? ""), 10);
    const maxTurns = Number.isFinite(maxTurnsNum) && maxTurnsNum >= 1 && maxTurnsNum <= 100 ? maxTurnsNum : DEFAULT_SETTINGS.maxTurns;
    return {
      ...DEFAULT_SETTINGS,
      ...src,
      port,
      theme,
      glassMode,
      mode,
      maxTurns,
      autoFold: src.autoFold !== false,
      followDesktopTheme: src.followDesktopTheme !== false,
      enabled: src.enabled !== false
    };
  }

  function normalizeBridgeState(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const snippets = getSnippets();
    const settings = normalizeSettings({
      ...(src.settings && typeof src.settings === "object" ? src.settings : {}),
      port: src.settings?.port ?? src.port ?? DEFAULT_SETTINGS.port
    });
    const appearanceRaw = src.appearance && typeof src.appearance === "object" ? src.appearance : null;
    const appearance = appearanceRaw
      ? (snippets ? snippets.normalizeDesktopAppearance(appearanceRaw) : appearanceRaw)
      : null;
    const hudAccents = Array.isArray(src.hudAccents)
      ? (snippets ? snippets.normalizeAccents(src.hudAccents) : src.hudAccents)
      : null;
    return {
      connected: Boolean(src.connected),
      wsUrl: typeof src.wsUrl === "string" && src.wsUrl ? src.wsUrl : `ws://127.0.0.1:${settings.port}/ws`,
      port: settings.port,
      servers: Array.isArray(src.servers) ? src.servers : [],
      tools: Array.isArray(src.tools) ? src.tools : [],
      skills: Array.isArray(src.skills) ? src.skills : [],
      settings,
      appearance: appearance && (appearance.theme || appearance.glassMode) ? appearance : null,
      hudAccents: hudAccents && hudAccents.some((c) => Boolean(c)) ? hudAccents : null,
      lastError: typeof src.lastError === "string" ? src.lastError : ""
    };
  }

  async function sendRuntimeMessage(message) {
    const mock = getMockRuntime();
    if (mock) {
      if (typeof mock.sendMessage === "function") {
        return await mock.sendMessage(message);
      }
      const mockState = normalizeBridgeState(mock.state || mock);
      if (message.type === "bridge:get_state") {
        return { ok: true, ...mockState };
      }
      if (message.type === "bridge:save_settings") {
        const merged = normalizeSettings({ ...mockState.settings, ...(message.settings || {}) });
        if (mock.state) {
          mock.state.settings = merged;
        } else {
          mock.settings = merged;
        }
        return { ok: true, settings: merged };
      }
      if (message.type === "bridge:call_tool") {
        return {
          ok: true,
          server: message.server || "mock",
          tool: message.tool,
          durationMs: 12,
          text: `Mock execution for ${message.tool}`,
          images: [],
          raw: null,
          error: ""
        };
      }
      if (
        message.type === "bridge:send_watchdog" ||
        message.type === "bridge:send_watchdog_clear" ||
        message.type === "bridge:cloudconnect_receipt" ||
        message.type === "bridge:cloudconnect_announce" ||
        message.type === "bridge:save_hud_accents"
      ) {
        return { ok: true };
      }
      return { ok: false, error: "Mock runtime did not handle message" };
    }

    if (!isContextAlive()) {
      return { ok: false, invalidated: true, error: "" };
    }

    if (typeof chrome !== "undefined" && chrome.runtime && typeof chrome.runtime.sendMessage === "function") {
      return await new Promise((resolve) => {
        try {
          chrome.runtime.sendMessage(message, (res) => {
            if (chrome.runtime.lastError) {
              const msg = chrome.runtime.lastError.message || "Extension bridge unavailable";
              if (isInvalidatedError(msg)) {
                teardownDeadInstance();
                resolve({ ok: false, invalidated: true, error: "" });
                return;
              }
              resolve({ ok: false, error: msg });
              return;
            }
            resolve(res || { ok: false, error: "Empty response from background bridge" });
          });
        } catch (err) {
          const msg = err?.message || "Failed to send runtime message";
          if (isInvalidatedError(msg)) {
            teardownDeadInstance();
            resolve({ ok: false, invalidated: true, error: "" });
            return;
          }
          resolve({ ok: false, error: msg });
        }
      });
    }

    return { ok: false, error: "Chrome extension runtime not present" };
  }

  // =========================================================================
  // Smart Sleep (SW-offloaded) — hardened fallback + tick-driven wake (W1)
  // =========================================================================
  const pendingSleepResolvers = new Set();

  function wakeDueSleepers() {
    const now = Date.now();
    for (const entry of Array.from(pendingSleepResolvers)) {
      if (now >= entry.deadline) {
        entry.finish();
      }
    }
  }

  function smartSleep(ms) {
    const delay = Math.max(0, Number(ms) || 0);
    if (
      typeof document !== "undefined" &&
      document.hidden &&
      !getMockRuntime() &&
      isContextAlive() &&
      typeof chrome !== "undefined" &&
      chrome.runtime &&
      typeof chrome.runtime.sendMessage === "function"
    ) {
      return new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          pendingSleepResolvers.delete(entry);
          clearTimeout(fallbackTimer);
          resolve();
        };
        const entry = { deadline: Date.now() + delay, finish };
        // Local fallback fires no later than delay + 1500ms.
        const fallbackTimer = setTimeout(finish, delay + 1500);
        pendingSleepResolvers.add(entry);
        sendRuntimeMessage({ type: "bridge:sleep", ms: delay })
          .then(finish)
          .catch(finish);
      });
    }
    return new Promise((resolve) => setTimeout(resolve, delay));
  }

  // =========================================================================
  // Confirmed Send Delivery (W1) — watchdog, echo ACK, queued resubmit
  // =========================================================================
  const CONFIRM_SEND_TIMEOUT_MS = getSnippets()?.CONFIRM_SEND_TIMEOUT_MS || 12000;

  function registerSendWatchdog(phase, timeoutMs) {
    if (getMockRuntime() || !isContextAlive()) {
      return;
    }
    const deadlineMs = Math.max(1000, Number(timeoutMs) || CONFIRM_SEND_TIMEOUT_MS);
    sendWatchdogActive = true;
    void sendRuntimeMessage({ type: "bridge:send_watchdog", deadlineMs, phase })
      .catch(() => {});
    if (bgKeepalivePort) {
      try {
        bgKeepalivePort.postMessage({ type: "bridge:send_watchdog", deadlineMs, phase });
      } catch (_) {}
    }
    if (!sendWatchdogHeartbeatTimer) {
      // Heartbeat re-registers the watchdog after a service-worker restart.
      sendWatchdogHeartbeatTimer = setInterval(() => {
        if (!sendWatchdogActive) {
          clearInterval(sendWatchdogHeartbeatTimer);
          sendWatchdogHeartbeatTimer = null;
          return;
        }
        if (bgKeepalivePort) {
          try {
            bgKeepalivePort.postMessage({
              type: "bridge:send_watchdog",
              deadlineMs: 15000,
              phase: (sendVerification && sendVerification.phase) || "send"
            });
          } catch (_) {}
        }
      }, 8000);
    }
  }

  function clearSendWatchdogNow() {
    sendWatchdogActive = false;
    if (sendWatchdogHeartbeatTimer) {
      clearInterval(sendWatchdogHeartbeatTimer);
      sendWatchdogHeartbeatTimer = null;
    }
    if (getMockRuntime() || !isContextAlive()) {
      return;
    }
    void sendRuntimeMessage({ type: "bridge:send_watchdog_clear" }).catch(() => {});
    if (bgKeepalivePort) {
      try {
        bgKeepalivePort.postMessage({ type: "bridge:send_watchdog_clear" });
      } catch (_) {}
    }
  }

  function snapshotComposerText() {
    const adapters = getAdapters();
    if (!adapters || typeof adapters.findComposer !== "function" || typeof adapters.getComposerText !== "function") {
      return "";
    }
    try {
      const composer = adapters.findComposer();
      return composer ? String(adapters.getComposerText(composer) || "").trim() : "";
    } catch (_) {
      return "";
    }
  }

  function composerStillHoldsText(sentText) {
    const snippets = getSnippets();
    const composerText = snapshotComposerText();
    return snippets
      ? snippets.composerHoldsSentText(composerText, sentText)
      : composerText.length > 0;
  }

  function detailForEcho(reason) {
    if (reason === "streaming") {
      return "assistant started streaming";
    }
    if (reason === "cleared") {
      return "composer cleared and message landed";
    }
    return "message echoed in chat log";
  }

  /** Message-echo ACK: verifies the sent text actually reached the chat log. */
  function confirmSendDelivery(opts = {}) {
    const snippets = getSnippets();
    const adapters = getAdapters();
    const sentText = String(opts.sentText || "");
    const timeoutMs = Math.max(1000, Number(opts.timeoutMs) || CONFIRM_SEND_TIMEOUT_MS);
    const phase = String(opts.phase || "send");
    const prefix = snippets ? snippets.echoPrefixOf(sentText) : sentText.slice(0, 40).toLowerCase();
    const before = opts.before || { count: 0, text: "" };

    return new Promise((resolve) => {
      if (!adapters || typeof adapters.getUserTurnInfo !== "function") {
        resolve({ status: "unknown", reason: "", detail: "adapters unavailable" });
        return;
      }
      const state = {
        prefix,
        before,
        sentText,
        phase,
        deadline: Date.now() + timeoutMs,
        resolved: false,
        observer: null,
        pollTimer: null,
        finish: null
      };
      const finish = (result) => {
        if (state.resolved) return;
        state.resolved = true;
        if (state.observer) {
          try { state.observer.disconnect(); } catch (_) {}
          state.observer = null;
        }
        if (state.pollTimer) {
          clearInterval(state.pollTimer);
          state.pollTimer = null;
        }
        if (sendVerification === state) {
          sendVerification = null;
        }
        resolve(result);
      };
      state.finish = finish;
      sendVerification = state;

      const check = () => runSendVerificationCheck(state);
      try {
        if (typeof MutationObserver !== "undefined" && document.body) {
          state.observer = new MutationObserver(() => {
            if (state.resolved) return;
            setTimeout(check, 60);
          });
          state.observer.observe(document.body, { childList: true, subtree: true, characterData: true });
        }
      } catch (_) {
        // Observer optional; polling + bg ticks still drive verification.
      }
      // Poll timer keeps verification alive when hidden; hud:send_tick adds extra wake-ups.
      state.pollTimer = setInterval(() => {
        if (state.resolved) {
          clearInterval(state.pollTimer);
          return;
        }
        check();
      }, typeof document !== "undefined" && document.hidden ? 1500 : 450);
      check();
    });
  }

  function runSendVerificationCheck(state) {
    if (!state || state.resolved || !isContextAlive()) {
      return;
    }
    const snippets = getSnippets();
    const adapters = getAdapters();
    if (!snippets || !adapters || typeof adapters.getUserTurnInfo !== "function") {
      return;
    }
    let after = { count: 0, text: "" };
    try {
      after = adapters.getUserTurnInfo() || after;
    } catch (_) {}
    let streaming = false;
    try {
      streaming = Boolean(adapters.isStreaming && adapters.isStreaming());
    } catch (_) {}
    const composerCleared = state.sentText.length > 0 && !composerStillHoldsText(state.sentText);
    const echo = snippets.detectSendEcho({
      prefix: state.prefix,
      beforeCount: state.before.count,
      afterCount: after.count,
      afterText: after.text,
      composerCleared,
      streaming
    });
    if (echo.confirmed) {
      state.finish({
        status: "confirmed",
        reason: echo.reason,
        detail: detailForEcho(echo.reason)
      });
      return;
    }
    if (Date.now() >= state.deadline) {
      state.finish({
        status: "queued",
        reason: "timeout",
        detail: "message not observed in chat log yet"
      });
    }
  }

  function setSendUiState(state) {
    if (!sendStateChip) {
      return;
    }
    if (sendStateTimer) {
      clearTimeout(sendStateTimer);
      sendStateTimer = null;
    }
    if (!state) {
      sendStateChip.className = "cc-send-state cc-hidden";
      return;
    }
    sendStateChip.className = `cc-send-state is-${state}`;
    if (!sendStateChip.querySelector(".cc-send-dot")) {
      const dot = document.createElement("span");
      dot.className = "cc-send-dot";
      sendStateChip.appendChild(dot);
    }
    let textSpan = sendStateChip.querySelector(".cc-send-state-text");
    if (!textSpan) {
      textSpan = document.createElement("span");
      textSpan.className = "cc-send-state-text";
      sendStateChip.appendChild(textSpan);
    }
    if (state === "sending") {
      textSpan.textContent = "Sending…";
      setIslandActivity("Sending message…", {});
    } else if (state === "confirmed") {
      textSpan.textContent = "Confirmed sent";
      showChatbarToast("Confirmed sent");
      setIslandActivity("Confirmed sent · AI is on it", {});
      sendStateTimer = setTimeout(() => setSendUiState(null), 6000);
    } else if (state === "queued") {
      textSpan.textContent = "Queued (tab backgrounded)";
      showChatbarToast("Queued (tab backgrounded)");
      setIslandActivity("Queued (tab backgrounded)", {});
      sendStateTimer = setTimeout(() => setSendUiState(null), 8000);
    }
  }

  function registerPendingQueuedSend(sentText, phase, contextLabel, reattempts) {
    if (!sentText) {
      return;
    }
    pendingQueuedSend = {
      sentText,
      phase: String(phase || "send"),
      context: String(contextLabel || "Message"),
      reattempts: Number(reattempts) || 0
    };
  }

  function clearPendingQueuedSend() {
    pendingQueuedSend = null;
  }

  async function attemptQueuedResubmit() {
    if (!pendingQueuedSend || queuedResubmitInFlight || !isContextAlive()) {
      return;
    }
    const snippets = getSnippets();
    const entry = pendingQueuedSend;
    if (snippets && !snippets.composerHoldsSentText(snapshotComposerText(), entry.sentText)) {
      // Echo landed or the composer was cleared manually: nothing to re-send.
      pendingQueuedSend = null;
      return;
    }
    queuedResubmitInFlight = true;
    try {
      const result = await sendWithConfirmation({
        phase: entry.phase,
        context: entry.context,
        sentText: entry.sentText
      });
      if (result.status === "confirmed") {
        pendingQueuedSend = null;
      }
    } finally {
      queuedResubmitInFlight = false;
    }
  }

  function handleSendWakeTick() {
    wakeDueSleepers();
    if (sendVerification && !sendVerification.resolved) {
      runSendVerificationCheck(sendVerification);
    }
    if (
      pendingQueuedSend &&
      !queuedResubmitInFlight &&
      typeof document !== "undefined" &&
      !document.hidden &&
      isContextAlive()
    ) {
      void attemptQueuedResubmit();
    }
  }

  /**
   * Sends with confirmed delivery: clickSend (optionally with the retry
   * ladder), message-echo verification, exactly ONE guarded re-attempt,
   * and a queued state that auto-resubmits when the tab becomes visible.
   */
  async function sendWithConfirmation(options = {}) {
    const adapters = getAdapters();
    const snippets = getSnippets();
    const phase = String(options.phase || "send");
    const contextLabel = String(options.context || "Message");
    const retryDelays = Array.isArray(options.retryDelays) ? options.retryDelays : [];
    if (!adapters || typeof adapters.clickSend !== "function") {
      return { ok: false, status: "unknown", detail: "adapters unavailable" };
    }

    const sentText = typeof options.sentText === "string"
      ? options.sentText
      : snapshotComposerText();
    const before = typeof adapters.getUserTurnInfo === "function"
      ? adapters.getUserTurnInfo()
      : { count: 0, text: "" };

    setSendUiState("sending");
    registerSendWatchdog(phase, CONFIRM_SEND_TIMEOUT_MS * 2 + 8000);

    let reattempts = 0;
    let confirmRes = null;
    let sent = false;

    sent = await adapters.clickSend();
    for (let rIdx = 0; !sent && !abortRequested && rIdx < retryDelays.length; rIdx += 1) {
      if (adapters.isStreaming && adapters.isStreaming()) {
        sent = true;
        break;
      }
      await smartSleep(retryDelays[rIdx]);
      if (abortRequested) break;
      sent = await adapters.clickSend();
    }

    if (sent && sentText) {
      confirmRes = await confirmSendDelivery({ sentText, phase, before });
    }

    const reattemptAllowed = snippets
      ? snippets.sendReattemptAllowed({
          reattempts,
          composerHoldsText: composerStillHoldsText(sentText),
          echoConfirmed: Boolean(confirmRes && confirmRes.status === "confirmed")
        })
      : (reattempts === 0 && composerStillHoldsText(sentText));

    if ((!sent || (confirmRes && confirmRes.status === "queued")) && reattemptAllowed && !abortRequested) {
      // No duplicate risk: the composer still holds the text and no echo landed.
      reattempts += 1;
      sent = await adapters.clickSend();
      if (sent && sentText) {
        confirmRes = await confirmSendDelivery({ sentText, phase, before });
      }
    }

    if (confirmRes && confirmRes.status === "confirmed") {
      setSendUiState("confirmed");
      addFeedItem({
        tool: contextLabel,
        status: "ok",
        badgeText: "Confirmed",
        text: `Confirmed sent — ${confirmRes.detail}.`
      });
      clearPendingQueuedSend();
      clearSendWatchdogNow();
      return { ok: true, status: "confirmed", detail: confirmRes.detail };
    }

    if (sent) {
      // clickSend believed it sent, but no echo landed: hold as queued and
      // auto-resubmit the moment the tab becomes visible.
      registerPendingQueuedSend(sentText, phase, contextLabel, reattempts);
      setSendUiState("queued");
      return {
        ok: false,
        status: "queued",
        detail: "sent but delivery not confirmed; queued for visible-tab resubmit"
      };
    }

    registerPendingQueuedSend(sentText, phase, contextLabel, reattempts);
    setSendUiState("queued");
    return {
      ok: false,
      status: "queued",
      detail: "send not confirmed; output waiting in composer"
    };
  }

  function reportTabStatusToBackground() {
    if (!bgKeepalivePort || !isContextAlive()) return;
    try {
      bgKeepalivePort.postMessage({
        type: "tab:status",
        hidden: typeof document !== "undefined" ? Boolean(document.hidden) : false,
        autoMode: bridgeState.settings.mode === "auto",
        hasConnectedChat: Boolean(chatConnectedUrl),
        isExecuting: Boolean(isExecuting)
      });
    } catch (_) {
      bgKeepalivePort = null;
    }
  }

  function handleBackgroundWakeTick() {
    wakeDueSleepers();
    if (!isContextAlive() || isExecuting || autoHalted || bridgeState.settings.mode !== "auto") {
      return;
    }
    const adapters = getAdapters();
    if (!adapters || typeof adapters.getAssistantMessages !== "function") {
      return;
    }
    if (adapters.isStreaming?.()) {
      lastDomMutationAt = Date.now();
      return;
    }
    const now = Date.now();
    const curSig = computeAssistantSignature();
    if (curSig !== lastObservedSignature) {
      lastObservedSignature = curSig;
      lastSigObservedAt = now;
      return;
    }
    const lastChangeAt = Math.max(lastDomMutationAt, lastSigObservedAt);
    if (lastChangeAt === 0 || (now - lastChangeAt) >= STABILIZE_DEBOUNCE_MS) {
      if (stabilityTimer) {
        clearTimeout(stabilityTimer);
        stabilityTimer = null;
      }
      scanAssistantMessages();
    }
  }

  function connectBackgroundKeepalivePort() {
    if (!isContextAlive() || getMockRuntime()) return;
    if (typeof chrome === "undefined" || !chrome.runtime || typeof chrome.runtime.connect !== "function") {
      return;
    }
    if (bgKeepalivePort) return;
    try {
      const port = chrome.runtime.connect({ name: "cloudcode-tab-keepalive" });
      bgKeepalivePort = port;
      reportTabStatusToBackground();
      port.onMessage.addListener((msg) => {
        if (!msg || typeof msg !== "object") return;
        if (msg.type === "bridge:bg_tick") {
          handleBackgroundWakeTick();
        }
        if (msg.type === "hud:send_tick") {
          handleSendWakeTick();
        }
      });
      port.onDisconnect.addListener(() => {
        if (bgKeepalivePort === port) {
          bgKeepalivePort = null;
        }
        if (isContextAlive() && !bgPortReconnectTimer) {
          bgPortReconnectTimer = setTimeout(() => {
            bgPortReconnectTimer = null;
            connectBackgroundKeepalivePort();
          }, 2000);
        }
      });
    } catch (err) {
      if (isInvalidatedError(err)) {
        teardownDeadInstance();
      }
    }
  }

  // =========================================================================
  // Utilities & Formatting
  // =========================================================================
  function simpleHash(str) {
    let h = 2166136261;
    const s = String(str || "");
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16);
  }

  function getMessageKey(msg, idx) {
    if (msg.id) {
      return String(msg.id);
    }
    if (msg.element) {
      let existing = elementIdMap.get(msg.element);
      if (!existing) {
        existing = `el-${nextElementSeq++}`;
        elementIdMap.set(msg.element, existing);
      }
      return existing;
    }
    return `idx-${idx}-${simpleHash((msg.text || "").slice(0, 140))}`;
  }

  function formatCallPreview(call) {
    if (call.kind === "luau") {
      if (call.arguments && typeof call.arguments.code === "string") {
        return call.arguments.code.trim();
      }
      if (call.arguments && typeof call.arguments.command === "string") {
        return call.arguments.command.trim();
      }
      if (typeof call.raw === "string" && call.raw.trim()) {
        return call.raw.trim();
      }
    }
    try {
      return JSON.stringify(call.arguments || {}, null, 2);
    } catch (_) {
      return String(call.raw || "");
    }
  }

  function toDataUri(img) {
    if (!img || !img.data) return "";
    const raw = String(img.data).trim();
    if (raw.startsWith("data:")) {
      return raw;
    }
    const mime = img.mimeType || "image/png";
    return `data:${mime};base64,${raw}`;
  }

  function resolveServerForTool(call) {
    if (call.server && String(call.server).trim()) {
      return String(call.server).trim();
    }
    const tools = Array.isArray(bridgeState.tools) ? bridgeState.tools : [];
    const match = tools.find((t) => t && t.name === call.tool && t.server);
    return match ? match.server : undefined;
  }

  function formatToolFeedbackSafe(call, result) {
    const protocol = getProtocol();
    if (protocol && typeof protocol.formatToolFeedback === "function") {
      const formatted = protocol.formatToolFeedback(call, result);
      if (typeof formatted === "string") {
        return {
          text: formatted,
          images: Array.isArray(result?.images) ? result.images : []
        };
      }
      if (formatted && typeof formatted === "object") {
        const imgs = Array.isArray(result?.images) && result.images.length > 0
          ? result.images
          : (Array.isArray(formatted.images) ? formatted.images : []);
        return {
          text: typeof formatted.text === "string" ? formatted.text : "",
          images: imgs
        };
      }
    }

    const marker = getFeedbackMarker();
    const statusLabel = result?.ok ? "OK" : "ERROR";
    const body = result?.ok
      ? (result.text || (result.images?.length ? "(image captured)" : "(completed)"))
      : (result?.error || result?.text || "Tool execution failed");
    return {
      text: `${marker}\nTool: ${call.tool} (${statusLabel})\n${body}`,
      images: Array.isArray(result?.images) ? result.images : []
    };
  }

  function buildFallbackSystemPrompt(tools, skills) {
    const toolLines = (tools || []).map((t) => `- ${t.name}: ${t.description || "MCP tool"}`).join("\n");
    const skillLines = (skills || []).map((s) => `## Skill: ${s.name || s.filename}\n${s.content || ""}`).join("\n\n");
    return [
      "You are connected to CloudCode Desktop MCP tools.",
      "To invoke a tool, output a fenced code block:",
      "```cloudcode",
      '{"tool": "<tool_name>", "arguments": {}}',
      "```",
      toolLines ? `Available tools:\n${toolLines}` : "No tools currently loaded.",
      skillLines
    ].filter(Boolean).join("\n\n");
  }

  function readSavedPosition() {
    try {
      const raw = window.localStorage.getItem(POS_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
        return { x: parsed.x, y: parsed.y };
      }
    } catch (_) {
      // Ignore storage failures
    }
    return null;
  }

  function writeSavedPosition(pos) {
    try {
      window.localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(pos));
    } catch (_) {
      // Ignore storage failures
    }
  }

  // =========================================================================
  // Shadow-DOM Mounting
  // =========================================================================
  const existingHost = document.getElementById(HOST_ID);
  if (existingHost) {
    existingHost.remove();
  }
  const hostEl = document.createElement("div");
  hostEl.id = HOST_ID;
  (document.documentElement || document.body).appendChild(hostEl);

  const shadow = hostEl.attachShadow({ mode: "open" });

  // Always embed BASE_STYLES first so UI has instant Liquid Glass styling
  const baseStyleEl = document.createElement("style");
  baseStyleEl.setAttribute("data-cloudcode", "base");
  baseStyleEl.textContent = BASE_STYLES;
  shadow.appendChild(baseStyleEl);

  // Also load hud.css via chrome.runtime.getURL / __CLOUDCODE_HUD_CSS_TEXT__ / fetch fallback
  if (typeof window.__CLOUDCODE_HUD_CSS_TEXT__ === "string" && window.__CLOUDCODE_HUD_CSS_TEXT__.trim()) {
    const injectedStyle = document.createElement("style");
    injectedStyle.setAttribute("data-cloudcode", "hud-injected");
    injectedStyle.textContent = window.__CLOUDCODE_HUD_CSS_TEXT__;
    shadow.appendChild(injectedStyle);
  } else if (typeof chrome !== "undefined" && chrome.runtime && typeof chrome.runtime.getURL === "function") {
    try {
      const cssUrl = chrome.runtime.getURL("content/hud.css");
      if (cssUrl && (cssUrl.startsWith("chrome-extension://") || cssUrl.startsWith("moz-extension://"))) {
        const linkEl = document.createElement("link");
        linkEl.rel = "stylesheet";
        linkEl.href = cssUrl;
        shadow.appendChild(linkEl);
      } else if (cssUrl && typeof fetch === "function") {
        fetch(cssUrl)
          .then((r) => (r.ok ? r.text() : ""))
          .then((cssText) => {
            if (cssText && cssText.trim()) {
              const fetchedStyle = document.createElement("style");
              fetchedStyle.setAttribute("data-cloudcode", "hud-fetched");
              fetchedStyle.textContent = cssText;
              shadow.appendChild(fetchedStyle);
            }
          })
          .catch(() => {});
      }
    } catch (_) {
      // BASE_STYLES already active
    }
  }

  function resolveLogoUrl() {
    if (typeof window.__CLOUDCODE_LOGO_URL__ === "string" && window.__CLOUDCODE_LOGO_URL__) {
      return window.__CLOUDCODE_LOGO_URL__;
    }
    if (typeof chrome !== "undefined" && chrome.runtime && typeof chrome.runtime.getURL === "function") {
      try {
        const url = chrome.runtime.getURL("assets/cloudcode-logo.png");
        if (url && (url.startsWith("chrome-extension://") || url.startsWith("moz-extension://"))) {
          return url;
        }
      } catch (_) {
        // Fallback to SVG cloud mark
      }
    }
    return "";
  }

  function createBrandIcon() {
    const wrap = document.createElement("span");
    wrap.className = "cc-brand-squircle";

    const svgFallback = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svgFallback.setAttribute("viewBox", "0 0 24 24");
    svgFallback.setAttribute("fill", "none");
    svgFallback.setAttribute("stroke", "currentColor");
    svgFallback.setAttribute("stroke-width", "2");
    svgFallback.setAttribute("stroke-linecap", "round");
    svgFallback.setAttribute("stroke-linejoin", "round");
    svgFallback.classList.add("cc-brand-svg");
    const cloudPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
    cloudPath.setAttribute("d", "M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z");
    svgFallback.appendChild(cloudPath);

    const logoUrl = resolveLogoUrl();
    if (logoUrl) {
      const img = document.createElement("img");
      img.className = "cc-brand-img";
      img.alt = "CloudCode";
      img.src = logoUrl;
      svgFallback.classList.add("cc-hidden");
      img.addEventListener("error", () => {
        img.classList.add("cc-hidden");
        svgFallback.classList.remove("cc-hidden");
      });
      wrap.appendChild(img);
    }

    wrap.appendChild(svgFallback);
    return wrap;
  }

  function createSvgIcon(paths) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    for (const def of paths) {
      const node = document.createElementNS("http://www.w3.org/2000/svg", def.tag);
      for (const [k, v] of Object.entries(def.attrs)) {
        node.setAttribute(k, v);
      }
      svg.appendChild(node);
    }
    return svg;
  }

  // =========================================================================
  // DOM Construction Inside ShadowRoot
  // =========================================================================
  const rootEl = document.createElement("div");
  rootEl.className = "cc-hud-root";
  rootEl.setAttribute("data-theme", "liquid-glass");
  rootEl.setAttribute("data-glass", "frosted");
  shadow.appendChild(rootEl);

  function makeGlassLayer() {
    const layer = document.createElement("div");
    layer.className = "cc-glass-bg";
    layer.setAttribute("aria-hidden", "true");
    return layer;
  }

  // --- Collapsed Pill ---
  const pillEl = document.createElement("div");
  pillEl.className = "cc-pill";
  pillEl.setAttribute("role", "region");
  pillEl.setAttribute("aria-label", "CloudCode Floating HUD");
  const pillGlassBg = makeGlassLayer();

  const pillDot = document.createElement("span");
  pillDot.className = "cc-dot is-disconnected";

  const pillTools = document.createElement("span");
  pillTools.className = "cc-pill-tools";
  pillTools.textContent = "0 tools";

  const pillMode = document.createElement("span");
  pillMode.className = "cc-mode-tag is-auto";
  pillMode.textContent = "AUTO";

  const pillPending = document.createElement("span");
  pillPending.className = "cc-pending-pill cc-hidden";
  pillPending.textContent = "0";

  const pillStopBtn = document.createElement("button");
  pillStopBtn.type = "button";
  pillStopBtn.className = "cc-stop-btn cc-hidden";
  pillStopBtn.textContent = "STOP";
  pillStopBtn.title = "Stop active agentic loop";

  const pillExpandBtn = document.createElement("button");
  pillExpandBtn.type = "button";
  pillExpandBtn.className = "cc-icon-btn";
  pillExpandBtn.title = "Open CloudCode HUD drawer";
  pillExpandBtn.appendChild(createSvgIcon([{ tag: "polyline", attrs: { points: "18 15 12 9 6 15" } }]));

  // Dynamic Island: live activity label + waveform that morphs the pill
  const pillLabel = document.createElement("span");
  pillLabel.className = "cc-pill-label";
  pillLabel.textContent = "CloudCode · Ready";

  const pillWave = document.createElement("span");
  pillWave.className = "cc-pill-wave";
  pillWave.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 4; i++) {
    const bar = document.createElement("span");
    bar.className = "cc-pill-wave-bar";
    pillWave.appendChild(bar);
  }

  // Dynamic Island quick actions — appear only while active
  const pillPauseBtn = document.createElement("button");
  pillPauseBtn.type = "button";
  pillPauseBtn.className = "cc-pill-qa cc-hidden";
  pillPauseBtn.title = "Pause — switch to ask-first mode";
  pillPauseBtn.appendChild(createSvgIcon([{ tag: "rect", attrs: { x: "6", y: "4", width: "4", height: "16", rx: "1" } }, { tag: "rect", attrs: { x: "14", y: "4", width: "4", height: "16", rx: "1" } }]));

  const pillUndoBtn = document.createElement("button");
  pillUndoBtn.type = "button";
  pillUndoBtn.className = "cc-pill-qa cc-hidden";
  pillUndoBtn.title = "Undo — clear approvals & restore checkpoint";
  pillUndoBtn.appendChild(createSvgIcon([{ tag: "path", attrs: { d: "M3 7v6h6" } }, { tag: "path", attrs: { d: "M21 17a9 9 0 0 0-15-6.7L3 13" } }]));

  pillEl.append(pillGlassBg, createBrandIcon(), pillDot, pillTools, pillMode, pillLabel, pillWave, pillPending, pillPauseBtn, pillUndoBtn, pillStopBtn, pillExpandBtn);
  rootEl.appendChild(pillEl);

  // --- Dynamic Island state (Apple-style morph) ---
  let islandActivity = null;
  let islandTimer = 0;
  function setIslandActivity(label, opts) {
    islandActivity = String(label || "").slice(0, 44);
    const sticky = Boolean(opts && opts.sticky);
    if (islandTimer) { clearTimeout(islandTimer); islandTimer = 0; }
    if (!sticky) {
      islandTimer = setTimeout(() => { islandActivity = null; render(); }, 9000);
    }
    render();
  }
  function clearIslandActivity() {
    islandActivity = null;
    if (islandTimer) { clearTimeout(islandTimer); islandTimer = 0; }
    render();
  }

  pillPauseBtn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    autoHalted = true;
    if (bridgeState.settings.mode !== "ask") {
      void saveSettingsPatch({ mode: "ask" });
      setIslandActivity("Paused — ask-first mode", { sticky: true });
    } else {
      setIslandActivity("Already ask-first mode", {});
    }
  });

  async function requestUndo() {
    const cleared = pendingApprovals.splice(0, pendingApprovals.length);
    abortRequested = true;
    setIslandActivity("Undo — restoring last checkpoint…", { sticky: true });
    try {
      await sendRuntimeMessage({ type: "bridge:cloudconnect_announce", action: "undo", reason: "HUD Dynamic Island undo" });
    } catch (_) { /* background will fan out if bridge is live */ }
    showChatbarToast(`Undo: cleared ${cleared.length} pending approval(s) — checkpoint restore requested`);
    setTimeout(() => { abortRequested = false; clearIslandActivity(); }, 2600);
  }

  pillUndoBtn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    void requestUndo();
  });

  // --- Expanded Drawer ---
  const drawerEl = document.createElement("section");
  drawerEl.className = "cc-drawer cc-hidden";
  drawerEl.setAttribute("aria-label", "CloudCode HUD Drawer");
  const drawerGlassBg = makeGlassLayer();

  // Drawer Header
  const drawerHeader = document.createElement("header");
  drawerHeader.className = "cc-drawer-header";

  const headerLeft = document.createElement("div");
  headerLeft.className = "cc-header-left";
  const headerMeta = document.createElement("div");
  headerMeta.className = "cc-header-meta";
  const siteBadgeEl = document.createElement("span");
  siteBadgeEl.className = "cc-site-badge";
  siteBadgeEl.textContent = "Web Page";
  const bridgeLineEl = document.createElement("span");
  bridgeLineEl.className = "cc-bridge-line";
  const drawerDot = document.createElement("span");
  drawerDot.className = "cc-dot is-disconnected";
  const drawerPortText = document.createElement("span");
  drawerPortText.className = "cc-mono";
  drawerPortText.textContent = "Offline";
  bridgeLineEl.append(drawerDot, drawerPortText);
  headerMeta.append(siteBadgeEl, bridgeLineEl);
  headerLeft.append(createBrandIcon(), headerMeta);

  const headerControls = document.createElement("div");
  headerControls.className = "cc-header-controls";

  const modeSeg = document.createElement("div");
  modeSeg.className = "cc-seg";
  const segAskBtn = document.createElement("button");
  segAskBtn.type = "button";
  segAskBtn.className = "cc-seg-btn";
  segAskBtn.textContent = "ASK";
  const segAutoBtn = document.createElement("button");
  segAutoBtn.type = "button";
  segAutoBtn.className = "cc-seg-btn active";
  segAutoBtn.textContent = "AUTO";
  modeSeg.append(segAskBtn, segAutoBtn);

  const themeBtn = document.createElement("button");
  themeBtn.type = "button";
  themeBtn.className = "cc-icon-btn";
  themeBtn.title = "Toggle Liquid Glass / Cloud Sky";
  const themeSwatch = document.createElement("span");
  themeSwatch.className = "cc-theme-swatch";
  themeBtn.appendChild(themeSwatch);

  const glassBtn = document.createElement("button");
  glassBtn.type = "button";
  glassBtn.className = "cc-icon-btn";
  glassBtn.title = "Cycle glass material (Clear / Frosted / Pearl / Reflective)";
  glassBtn.appendChild(createSvgIcon([{ tag: "path", attrs: { d: "M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" } }]));

  const minimizeBtn = document.createElement("button");
  minimizeBtn.type = "button";
  minimizeBtn.className = "cc-icon-btn";
  minimizeBtn.title = "Minimize HUD drawer";
  minimizeBtn.appendChild(createSvgIcon([{ tag: "line", attrs: { x1: "5", y1: "12", x2: "19", y2: "12" } }]));

  headerControls.append(modeSeg, glassBtn, themeBtn, minimizeBtn);
  drawerHeader.append(headerLeft, headerControls);
  drawerEl.appendChild(drawerGlassBg);
  drawerEl.appendChild(drawerHeader);

  // Subbar (Loop status, Auto-send, STOP / Resume)
  const subbarEl = document.createElement("div");
  subbarEl.className = "cc-subbar";
  const subbarLeft = document.createElement("div");
  subbarLeft.className = "cc-subbar-left";
  const subbarStatusEl = document.createElement("span");
  subbarStatusEl.textContent = "0 tools ready";
  subbarLeft.appendChild(subbarStatusEl);

  const sendStateChip = document.createElement("span");
  sendStateChip.className = "cc-send-state cc-hidden";
  sendStateChip.setAttribute("role", "status");
  subbarLeft.appendChild(sendStateChip);

  const subbarRight = document.createElement("div");
  subbarRight.className = "cc-subbar-right";
  const autoSendLabel = document.createElement("label");
  autoSendLabel.className = "cc-autosend-label";
  const autoSendCheck = document.createElement("input");
  autoSendCheck.type = "checkbox";
  autoSendCheck.checked = true;
  const autoSendText = document.createElement("span");
  autoSendText.textContent = "Auto-send";
  autoSendLabel.append(autoSendCheck, autoSendText);

  const resumeAutoBtn = document.createElement("button");
  resumeAutoBtn.type = "button";
  resumeAutoBtn.className = "cc-mini-pill-btn cc-hidden";
  resumeAutoBtn.textContent = "Resume";

  const drawerStopBtn = document.createElement("button");
  drawerStopBtn.type = "button";
  drawerStopBtn.className = "cc-stop-btn cc-hidden";
  drawerStopBtn.textContent = "STOP";

  subbarRight.append(autoSendLabel, resumeAutoBtn, drawerStopBtn);
  subbarEl.append(subbarLeft, subbarRight);
  drawerEl.appendChild(subbarEl);

  // Quick Action Bar
  const actionsBar = document.createElement("div");
  actionsBar.className = "cc-actions-bar";

  const injectBtn = document.createElement("button");
  injectBtn.type = "button";
  injectBtn.className = "cc-act-btn is-primary";
  injectBtn.textContent = "Inject Prompt";

  const skillsBtn = document.createElement("button");
  skillsBtn.type = "button";
  skillsBtn.className = "cc-act-btn";
  skillsBtn.textContent = "Skills";

  const shotBtn = document.createElement("button");
  shotBtn.type = "button";
  shotBtn.className = "cc-act-btn";
  shotBtn.textContent = "Studio Shot";

  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "cc-act-btn";
  clearBtn.textContent = "Clear";

  actionsBar.append(injectBtn, skillsBtn, shotBtn, clearBtn);
  drawerEl.appendChild(actionsBar);

  // Skills Popover
  const skillsPopover = document.createElement("div");
  skillsPopover.className = "cc-skills-popover cc-hidden";
  const skillsHead = document.createElement("div");
  skillsHead.className = "cc-popover-head";
  const skillsTitle = document.createElement("span");
  skillsTitle.textContent = "Attach Local Skills (.md)";
  const skillsCloseBtn = document.createElement("button");
  skillsCloseBtn.type = "button";
  skillsCloseBtn.className = "cc-icon-btn";
  skillsCloseBtn.title = "Close skills list";
  skillsCloseBtn.appendChild(createSvgIcon([
    { tag: "line", attrs: { x1: "18", y1: "6", x2: "6", y2: "18" } },
    { tag: "line", attrs: { x1: "6", y1: "6", x2: "18", y2: "18" } }
  ]));
  skillsHead.append(skillsTitle, skillsCloseBtn);
  const skillsListEl = document.createElement("div");
  skillsListEl.className = "cc-skills-list";
  skillsPopover.append(skillsHead, skillsListEl);
  drawerEl.appendChild(skillsPopover);

  // Scrollable Body (Pending Queue + Live Execution Feed)
  const drawerBody = document.createElement("div");
  drawerBody.className = "cc-drawer-body";

  const queueSection = document.createElement("div");
  queueSection.className = "cc-queue-section cc-hidden";
  const queueHead = document.createElement("div");
  queueHead.className = "cc-section-head";
  const queueLabel = document.createElement("span");
  queueLabel.textContent = "Pending Approval";
  const queueCountBadge = document.createElement("span");
  queueCountBadge.className = "cc-badge is-warn";
  queueCountBadge.textContent = "0";
  queueHead.append(queueLabel, queueCountBadge);
  const queueListEl = document.createElement("div");
  queueSection.append(queueHead, queueListEl);

  const feedSection = document.createElement("div");
  feedSection.className = "cc-feed-section";
  const feedHead = document.createElement("div");
  feedHead.className = "cc-section-head";
  const feedLabel = document.createElement("span");
  feedLabel.textContent = "Live Execution Feed";
  const feedCountBadge = document.createElement("span");
  feedCountBadge.className = "cc-badge";
  feedCountBadge.textContent = "0";
  feedHead.append(feedLabel, feedCountBadge);
  const feedListEl = document.createElement("div");
  feedSection.append(feedHead, feedListEl);

  drawerBody.append(queueSection, feedSection);
  drawerEl.appendChild(drawerBody);
  rootEl.appendChild(drawerEl);

  // =========================================================================
  // Chat-Bar Floating Connect Dock (directly above the AI composer)
  // =========================================================================
  let chatConnectedUrl = "";
  let isConnecting = false;
  let chatbarToastTimer = null;

  const chatbarDockEl = document.createElement("div");
  chatbarDockEl.id = "cc-chatbar-dock";
  chatbarDockEl.className = "cc-chatbar-dock cc-hidden";
  const chatbarGlassBg = makeGlassLayer();

  const chatbarStatusWrap = document.createElement("span");
  chatbarStatusWrap.className = "cc-chatbar-status";
  const chatbarDot = document.createElement("span");
  chatbarDot.className = "cc-dot is-disconnected";
  const chatbarToolsText = document.createElement("span");
  chatbarToolsText.textContent = "0 tools";
  chatbarStatusWrap.append(chatbarDot, chatbarToolsText);

  const chatbarConnectBtn = document.createElement("button");
  chatbarConnectBtn.id = "cc-chatbar-connect-btn";
  chatbarConnectBtn.type = "button";
  chatbarConnectBtn.className = "cc-chatbar-connect";
  chatbarConnectBtn.textContent = "Connect";
  chatbarConnectBtn.title = "Inject CloudCode MCP tools into this chat and send";

  const chatbarModeBtn = document.createElement("button");
  chatbarModeBtn.id = "cc-chatbar-mode-btn";
  chatbarModeBtn.type = "button";
  chatbarModeBtn.className = "cc-chatbar-btn is-auto";
  chatbarModeBtn.textContent = "AUTO";
  chatbarModeBtn.title = "Switch between AUTO and ASK execution modes";

  // Cloud Agent — give the AI full computer access (commands, screen
  // record, file ops) by toggling the desktop cloudcode-agent server.
  const chatbarAgentBtn = document.createElement("button");
  chatbarAgentBtn.id = "cc-chatbar-agent-btn";
  chatbarAgentBtn.type = "button";
  chatbarAgentBtn.className = "cc-chatbar-btn cc-chatbar-agent";
  chatbarAgentBtn.textContent = "Agent";
  chatbarAgentBtn.title = "Cloud Agent — full computer access: run commands, screen record, file ops";

  const chatbarShotBtn = document.createElement("button");
  chatbarShotBtn.id = "cc-chatbar-shot-btn";
  chatbarShotBtn.type = "button";
  chatbarShotBtn.className = "cc-chatbar-btn";
  chatbarShotBtn.textContent = "Shot";
  chatbarShotBtn.title = "Capture Roblox Studio viewport";

  const chatbarHudBtn = document.createElement("button");
  chatbarHudBtn.id = "cc-chatbar-hud-btn";
  chatbarHudBtn.type = "button";
  chatbarHudBtn.className = "cc-chatbar-btn";
  chatbarHudBtn.textContent = "HUD";
  chatbarHudBtn.title = "Toggle CloudCode HUD drawer";

  const chatbarStopBtn = document.createElement("button");
  chatbarStopBtn.id = "cc-chatbar-stop-btn";
  chatbarStopBtn.type = "button";
  chatbarStopBtn.className = "cc-stop-btn cc-hidden";
  chatbarStopBtn.textContent = "Stop";
  chatbarStopBtn.title = "Immediately stop running tools and pause AUTO loop";

  const chatbarResumeBtn = document.createElement("button");
  chatbarResumeBtn.id = "cc-chatbar-resume-btn";
  chatbarResumeBtn.type = "button";
  chatbarResumeBtn.className = "cc-chatbar-btn is-ask cc-hidden";
  chatbarResumeBtn.textContent = "Resume";
  chatbarResumeBtn.title = "AUTO loop paused — click to reset turn counter and resume";

  const chatbarToastEl = document.createElement("span");
  chatbarToastEl.className = "cc-chatbar-toast cc-hidden";

  chatbarDockEl.append(
    chatbarGlassBg,
    createBrandIcon(),
    chatbarStatusWrap,
    chatbarConnectBtn,
    chatbarModeBtn,
    chatbarAgentBtn,
    chatbarResumeBtn,
    chatbarStopBtn,
    chatbarShotBtn,
    chatbarHudBtn,
    chatbarToastEl
  );
  rootEl.appendChild(chatbarDockEl);

  function showChatbarToast(msg) {
    if (!msg) return;
    chatbarToastEl.textContent = msg;
    chatbarToastEl.classList.remove("cc-hidden");
    if (chatbarToastTimer) clearTimeout(chatbarToastTimer);
    chatbarToastTimer = setTimeout(() => {
      chatbarToastEl.classList.add("cc-hidden");
    }, 3200);
  }

  let dockRepositionTimer = null;

  function scheduleDockReposition() {
    if (dockRepositionTimer) return;
    dockRepositionTimer = setTimeout(() => {
      dockRepositionTimer = null;
      if (isContextAlive()) {
        positionChatbarDock();
      }
    }, 250);
  }

  function syncPillVisibility() {
    pillEl.classList.toggle("cc-hidden", drawerOpen || chatbarDockVisible);
  }

  function positionChatbarDock() {
    if (!bridgeState.settings.enabled) {
      chatbarDockVisible = false;
      chatbarDockEl.classList.add("cc-hidden");
      syncPillVisibility();
      return;
    }
    const adapters = getAdapters();
    const rect = adapters && typeof adapters.getComposerAnchorRect === "function"
      ? adapters.getComposerAnchorRect()
      : null;

    const dockW = chatbarDockEl.offsetWidth || 320;
    const dockH = chatbarDockEl.offsetHeight || 36;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;

    if (rect) {
      chatbarDockVisible = true;
      chatbarDockEl.classList.remove("cc-hidden");
      const left = Math.min(Math.max(rect.left + 4, 12), Math.max(12, vw - dockW - 12));
      const top = Math.min(Math.max(rect.top - dockH - 12, 12), Math.max(12, vh - dockH - 12));
      chatbarDockEl.style.left = `${Math.round(left)}px`;
      chatbarDockEl.style.top = `${Math.round(top)}px`;
      syncPillVisibility();
      return;
    }

    if (siteInfo && siteInfo.supported) {
      chatbarDockVisible = true;
      chatbarDockEl.classList.remove("cc-hidden");
      const left = Math.max(12, Math.round((vw - dockW) / 2));
      const top = Math.max(12, vh - dockH - 22);
      chatbarDockEl.style.left = `${left}px`;
      chatbarDockEl.style.top = `${top}px`;
      syncPillVisibility();
      return;
    }

    chatbarDockVisible = false;
    chatbarDockEl.classList.add("cc-hidden");
    syncPillVisibility();
  }

  chatbarConnectBtn.addEventListener("click", (ev) => {
    void handleConnectAndSend({ forceResend: Boolean(ev && ev.shiftKey) });
  });
  chatbarModeBtn.addEventListener("click", () => {
    const next = bridgeState.settings.mode === "auto" ? "ask" : "auto";
    if (next === "ask" && isStoppableActive()) {
      handleStopLoop();
    } else {
      autoHalted = false;
    }
    void saveSettingsPatch({ mode: next });
  });

  function isCloudAgentOn() {
    return (Array.isArray(bridgeState.tools) ? bridgeState.tools : [])
      .some((t) => t && typeof t.name === "string" && t.name === "agent_run_command");
  }

  function syncAgentPill() {
    const on = isCloudAgentOn();
    chatbarAgentBtn.classList.toggle("is-agent", on);
    chatbarAgentBtn.textContent = on ? "AGENT ON" : "Agent";
  }

  chatbarAgentBtn.addEventListener("click", async () => {
    const want = !isCloudAgentOn();
    const res = await sendRuntimeMessage({
      type: "bridge:rpc",
      method: "agent/set",
      params: { enabled: want }
    });
    if (!res || !res.ok) {
      showChatbarToast("Cloud Agent toggle failed — is the desktop app running?");
      return;
    }
    const toolsRes = await sendRuntimeMessage({
      type: "bridge:rpc",
      method: "tools/list",
      params: {}
    });
    if (toolsRes && toolsRes.ok && Array.isArray(toolsRes.data)) {
      bridgeState.tools = toolsRes.data;
    }
    syncAgentPill();
    render();
    showChatbarToast(want ? "Cloud Agent ON — full computer access" : "Cloud Agent off");
  });
  chatbarStopBtn.addEventListener("click", () => {
    handleStopLoop();
    showChatbarToast("Stopped");
  });
  chatbarResumeBtn.addEventListener("click", () => {
    turnCount = 0;
    autoHalted = false;
    abortRequested = false;
    render();
    showChatbarToast("AUTO resumed");
    scanAssistantMessages();
  });
  chatbarShotBtn.addEventListener("click", () => {
    setDrawerOpen(true);
    void handleStudioShot();
  });
  chatbarHudBtn.addEventListener("click", () => {
    setDrawerOpen(!drawerOpen);
  });

  // =========================================================================
  // Dragging & Viewport Clamping
  // =========================================================================
  function getActiveSurfaceEl() {
    return drawerOpen ? drawerEl : pillEl;
  }

  function applySurfacePosition() {
    const surface = getActiveSurfaceEl();
    if (!draggedPos) {
      surface.style.left = "";
      surface.style.top = "";
      surface.style.right = "20px";
      surface.style.bottom = "20px";
      return;
    }

    const rect = surface.getBoundingClientRect();
    const width = rect.width || (drawerOpen ? 380 : 210);
    const height = rect.height || (drawerOpen ? 460 : 40);
    const maxX = Math.max(8, window.innerWidth - width - 8);
    const maxY = Math.max(8, window.innerHeight - height - 8);
    const x = Math.min(Math.max(8, draggedPos.x), maxX);
    const y = Math.min(Math.max(8, draggedPos.y), maxY);

    surface.style.right = "auto";
    surface.style.bottom = "auto";
    surface.style.left = `${Math.round(x)}px`;
    surface.style.top = `${Math.round(y)}px`;
  }

  function attachDraggable(handleEl, surfaceEl, onClickWithoutDrag) {
    let dragState = null;

    handleEl.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return;
      if (ev.target && ev.target.closest("button, input, label, a")) {
        return;
      }
      const rect = surfaceEl.getBoundingClientRect();
      dragState = {
        pointerId: ev.pointerId,
        startX: ev.clientX,
        startY: ev.clientY,
        origLeft: rect.left,
        origTop: rect.top,
        moved: false
      };
      try {
        handleEl.setPointerCapture(ev.pointerId);
      } catch (_) {
        // Ignore capture issues in synthetic tests
      }
      handleEl.classList.add("is-dragging");
    });

    handleEl.addEventListener("pointermove", (ev) => {
      if (!dragState || ev.pointerId !== dragState.pointerId) return;
      const dx = ev.clientX - dragState.startX;
      const dy = ev.clientY - dragState.startY;
      if (!dragState.moved && Math.hypot(dx, dy) > 4) {
        dragState.moved = true;
      }
      if (!dragState.moved) return;

      const rect = surfaceEl.getBoundingClientRect();
      const maxX = Math.max(8, window.innerWidth - rect.width - 8);
      const maxY = Math.max(8, window.innerHeight - rect.height - 8);
      draggedPos = {
        x: Math.min(Math.max(8, dragState.origLeft + dx), maxX),
        y: Math.min(Math.max(8, dragState.origTop + dy), maxY)
      };
      applySurfacePosition();
    });

    function finishDrag(ev) {
      if (!dragState || ev.pointerId !== dragState.pointerId) return;
      const wasMoved = dragState.moved;
      dragState = null;
      handleEl.classList.remove("is-dragging");
      try {
        handleEl.releasePointerCapture(ev.pointerId);
      } catch (_) {
        // Ignore
      }
      if (wasMoved && draggedPos) {
        writeSavedPosition(draggedPos);
      } else if (!wasMoved && typeof onClickWithoutDrag === "function") {
        onClickWithoutDrag();
      }
    }

    handleEl.addEventListener("pointerup", finishDrag);
    handleEl.addEventListener("pointercancel", finishDrag);
  }

  attachDraggable(pillEl, pillEl, () => {
    setDrawerOpen(true);
  });
  attachDraggable(drawerHeader, drawerEl, null);

  window.addEventListener("resize", () => {
    if (draggedPos) {
      applySurfacePosition();
    }
    positionChatbarDock();
  });

  window.addEventListener("scroll", () => {
    positionChatbarDock();
  }, true);

  // =========================================================================
  // Rendering
  // =========================================================================
  function isStoppableActive() {
    return isExecuting;
  }

  function addFeedItem(item) {
    feedItems.unshift({
      id: `feed-${Date.now()}-${Math.random().toString(16).slice(2, 7)}`,
      timestamp: Date.now(),
      ...item
    });
    if (feedItems.length > MAX_FEED_ITEMS) {
      feedItems.length = MAX_FEED_ITEMS;
    }
    renderFeed();
  }

  function renderSkillsPopover() {
    skillsBtn.classList.toggle("is-open", skillsOpen);
    skillsBtn.textContent = attachedSkills.size > 0 ? `Skills (${attachedSkills.size})` : "Skills";
    skillsPopover.classList.toggle("cc-hidden", !skillsOpen);
    if (!skillsOpen) return;

    skillsListEl.textContent = "";
    const skills = Array.isArray(bridgeState.skills) ? bridgeState.skills : [];
    if (skills.length === 0) {
      const empty = document.createElement("div");
      empty.className = "cc-empty-state";
      empty.textContent = bridgeState.connected
        ? "No local .md skills found in skills directory."
        : "Connect Desktop Bridge to browse local .md skills.";
      skillsListEl.appendChild(empty);
      return;
    }

    for (const rawSkill of skills) {
      const filename = typeof rawSkill === "string"
        ? rawSkill
        : (rawSkill?.filename || rawSkill?.name || "");
      if (!filename) continue;
      const displayName = (typeof rawSkill === "object" && rawSkill?.name) ? rawSkill.name : filename;
      const selected = attachedSkills.has(filename);

      const itemBtn = document.createElement("button");
      itemBtn.type = "button";
      itemBtn.className = `cc-skill-item ${selected ? "is-selected" : ""}`.trim();

      const nameSpan = document.createElement("span");
      nameSpan.className = "cc-skill-name";
      nameSpan.textContent = displayName;

      const stateSpan = document.createElement("span");
      stateSpan.className = "cc-skill-state";
      stateSpan.textContent = selected ? "Attached" : "Attach";

      itemBtn.append(nameSpan, stateSpan);
      itemBtn.addEventListener("click", () => {
        void toggleSkillAttachment(filename, displayName);
      });
      skillsListEl.appendChild(itemBtn);
    }
  }

  function renderQueue() {
    const showQueue = pendingApprovals.length > 0;
    queueSection.classList.toggle("cc-hidden", !showQueue);
    queueCountBadge.textContent = String(pendingApprovals.length);
    queueListEl.textContent = "";

    for (const entry of pendingApprovals) {
      if (!entry.id) {
        entry.id = String(entry.callKey);
      }
      const card = document.createElement("div");
      card.className = "cc-approval-card";

      const top = document.createElement("div");
      top.className = "cc-card-top";
      const title = document.createElement("span");
      title.className = "cc-tool-title";
      title.textContent = entry.call.tool;

      const badges = document.createElement("span");
      badges.className = "cc-badges";
      const kindBadge = document.createElement("span");
      kindBadge.className = "cc-badge is-info";
      kindBadge.textContent = entry.call.kind === "luau" ? "LUAU" : "JSON";
      badges.appendChild(kindBadge);
      if (entry.call.server) {
        const srvBadge = document.createElement("span");
        srvBadge.className = "cc-badge";
        srvBadge.textContent = entry.call.server;
        badges.appendChild(srvBadge);
      }
      top.append(title, badges);

      const pre = document.createElement("pre");
      pre.className = "cc-code-preview";
      pre.textContent = formatCallPreview(entry.call);

      const actions = document.createElement("div");
      actions.className = "cc-card-actions";
      const skipBtn = document.createElement("button");
      skipBtn.type = "button";
      skipBtn.className = "cc-btn-sm";
      skipBtn.textContent = "Skip";
      skipBtn.addEventListener("click", () => {
        skipPendingApproval(entry.callKey);
      });

      const runBtn = document.createElement("button");
      runBtn.type = "button";
      runBtn.className = "cc-btn-sm is-primary";
      runBtn.textContent = entry.running ? "Running..." : "Run Tool";
      runBtn.disabled = Boolean(entry.running);
      runBtn.addEventListener("click", () => {
        void runPendingApproval(entry.callKey);
      });

      actions.append(skipBtn, runBtn);
      card.append(top, pre, actions);
      queueListEl.appendChild(card);
    }

    scheduleCloudConnectAnnounce();
  }

  // =========================================================================
  // CloudConnect (W2/W6) — announcements, remote prompts, approvals, undo
  // =========================================================================
  function scheduleCloudConnectAnnounce() {
    const S = getSnippets();
    if (!S || !isContextAlive()) {
      return;
    }
    const count = pendingApprovals.length;
    // Only announce when the queue is non-empty OR it just became empty.
    if (count === 0 && lastAnnouncedCount === 0) {
      return;
    }
    if (count === lastAnnouncedCount) {
      return;
    }
    lastAnnouncedCount = count;
    const payload = S.buildCloudConnectAnnouncement(
      pendingApprovals.map((p) => ({
        id: String(p.id ?? p.callKey),
        tool: p.call?.tool,
        title: p.call?.tool,
        preview: formatCallPreview(p.call)
      }))
    );
    void sendRuntimeMessage({ type: "bridge:cloudconnect_announce", pending: payload })
      .catch(() => {});
  }

  async function handleRemotePrompt(msg) {
    const adapters = getAdapters();
    const S = getSnippets();
    const text = typeof msg.text === "string" ? msg.text : "";
    const device = typeof msg.device === "string" ? msg.device : "";
    const receiptKey = typeof msg.receiptKey === "string" ? msg.receiptKey : "";

    const sendReceipt = (ok, detail) => {
      const params = S
        ? S.buildPromptReceipt({ ok, detail, device })
        : { ok: Boolean(ok), detail: String(detail || ""), device };
      void sendRuntimeMessage({
        type: "bridge:cloudconnect_receipt",
        ...params,
        receiptKey
      }).catch(() => {});
    };

    if (!text.trim() || !adapters || typeof adapters.injectText !== "function") {
      sendReceipt(false, "Chat composer unavailable");
      // Receipt ownership transferred to this tab: the ack just tells the
      // background that the HUD received and handled the remote prompt.
      return { ok: true, accepted: true, delivered: false };
    }
    try {
      showChatbarToast(`Remote prompt${device ? ` from ${device}` : ""}`);
      const injected = await adapters.injectText(text, { clearFirst: false, append: false });
      if (!injected) {
        sendReceipt(false, "Could not find chat input box");
        return { ok: true, accepted: true, delivered: false };
      }
      await smartSleep(180);
      const result = await sendWithConfirmation({ phase: "remote-prompt", context: "Remote Prompt" });
      if (result.status === "confirmed") {
        showChatbarToast(`Remote prompt delivered${device ? ` (${device})` : ""}`);
        sendReceipt(true, result.detail || "Confirmed sent");
        return { ok: true, accepted: true, delivered: true };
      }
      sendReceipt(false, (result && result.detail) || "Delivery not confirmed");
      return { ok: true, accepted: true, delivered: false };
    } catch (err) {
      const detail = err?.message || "Remote prompt injection failed";
      sendReceipt(false, detail);
      return { ok: true, accepted: true, delivered: false };
    }
  }

  function handleRemoteApproval(msg) {
    const id = String(msg.id || "");
    const action = String(msg.action || "");
    const entry = pendingApprovals.find((p) => String(p.id ?? p.callKey) === id);
    if (!entry) {
      return { ok: false, error: "Approval not found" };
    }
    if (action === "run") {
      showChatbarToast("Approved from remote");
      void runPendingApproval(entry.callKey);
      return { ok: true };
    }
    if (action === "skip") {
      skipPendingApproval(entry.callKey);
      showChatbarToast("Skipped from remote");
      return { ok: true };
    }
    return { ok: false, error: "Unknown approval action" };
  }

  function handleRemoteUndo(msg) {
    const reason = typeof msg.reason === "string" ? msg.reason : "";
    let cleared = 0;
    for (const entry of pendingApprovals.slice()) {
      processedHashes.add(entry.callKey);
      cleared += 1;
    }
    pendingApprovals.length = 0;
    pendingQueuedSend = null;
    addFeedItem({
      tool: "CloudConnect",
      status: "info",
      badgeText: "Undo",
      text: reason
        ? `Remote undo: cleared ${cleared} pending approval(s). ${reason}`
        : `Remote undo: cleared ${cleared} pending approval(s).`
    });
    showChatbarToast("Remote undo: cleared pending approvals");
    render();
    return { ok: true, cleared };
  }

  function renderFeed() {
    feedCountBadge.textContent = String(feedItems.length);
    feedListEl.textContent = "";

    if (feedItems.length === 0) {
      const empty = document.createElement("div");
      empty.className = "cc-empty-state";
      empty.textContent = "Waiting for AI tool calls, or click Inject Prompt / Studio Shot.";
      feedListEl.appendChild(empty);
      return;
    }

    for (const item of feedItems) {
      const card = document.createElement("div");
      card.className = "cc-feed-card";

      const top = document.createElement("div");
      top.className = "cc-card-top";
      const title = document.createElement("span");
      title.className = "cc-tool-title";
      title.textContent = item.tool || "CloudCode";

      const badges = document.createElement("span");
      badges.className = "cc-badges";
      if (Number.isFinite(item.durationMs)) {
        const dur = document.createElement("span");
        dur.className = "cc-duration";
        dur.textContent = `${item.durationMs}ms`;
        badges.appendChild(dur);
      }
      const statusBadge = document.createElement("span");
      statusBadge.className = `cc-badge ${item.status === "ok" ? "is-ok" : item.status === "error" ? "is-err" : "is-info"}`;
      statusBadge.textContent = item.status === "ok" ? "OK" : item.status === "error" ? "Error" : (item.badgeText || "Info");
      badges.appendChild(statusBadge);
      top.append(title, badges);
      card.appendChild(top);

      if (item.text) {
        const details = document.createElement("details");
        details.className = "cc-output-details";
        details.open = Boolean(item.expanded || item.status === "error" || item.text.length < 220);
        const summary = document.createElement("summary");
        summary.textContent = "Output";
        const pre = document.createElement("pre");
        pre.className = "cc-output-pre";
        pre.textContent = item.text;
        details.append(summary, pre);
        card.appendChild(details);
      }

      if (Array.isArray(item.images) && item.images.length > 0) {
        const thumbWrap = document.createElement("div");
        thumbWrap.className = "cc-thumb-wrap";
        for (const imgData of item.images) {
          const uri = toDataUri(imgData);
          if (!uri) continue;
          const img = document.createElement("img");
          img.className = "cc-shot-thumb";
          img.src = uri;
          img.alt = `${item.tool || "Screenshot"} preview`;
          thumbWrap.appendChild(img);
        }

        const attachRow = document.createElement("div");
        attachRow.className = "cc-card-actions";
        const attachBtn = document.createElement("button");
        attachBtn.type = "button";
        attachBtn.className = "cc-btn-sm";
        attachBtn.textContent = "Attach to Chat";
        attachBtn.addEventListener("click", async () => {
          const adapters = getAdapters();
          const ok = await adapters?.attachImages?.(item.images);
          attachBtn.textContent = ok ? "Attached" : "Attach failed";
          setTimeout(() => {
            attachBtn.textContent = "Attach to Chat";
          }, 1800);
        });
        attachRow.appendChild(attachBtn);
        thumbWrap.appendChild(attachRow);
        card.appendChild(thumbWrap);
      }

      feedListEl.appendChild(card);
    }
  }

  // =========================================================================
  // Glass Material (W4) — SVG displacement filter + lens map, CSP-safe
  // =========================================================================
  function buildLensMapDataUrl() {
    const S = getSnippets();
    if (!S || typeof document === "undefined" || typeof document.createElement !== "function") {
      return "";
    }
    try {
      const canvas = document.createElement("canvas");
      canvas.width = S.LENS_MAP_WIDTH;
      canvas.height = S.LENS_MAP_HEIGHT;
      const ctx = canvas.getContext && canvas.getContext("2d");
      if (!ctx || typeof ctx.createImageData !== "function") {
        return "";
      }
      const image = ctx.createImageData(S.LENS_MAP_WIDTH, S.LENS_MAP_HEIGHT);
      const data = image.data;
      let i = 0;
      for (let y = 0; y < S.LENS_MAP_HEIGHT; y += 1) {
        for (let x = 0; x < S.LENS_MAP_WIDTH; x += 1) {
          const px = S.computeLensMapPixel(x + 0.5, y + 0.5, S.LENS_MAP_WIDTH, S.LENS_MAP_HEIGHT, S.LENS_MAP_RADIUS, S.LENS_MAP_RIM);
          data[i++] = px[0];
          data[i++] = px[1];
          data[i++] = px[2];
          data[i++] = 255;
        }
      }
      ctx.putImageData(image, 0, 0);
      return canvas.toDataURL("image/png");
    } catch (_) {
      return "";
    }
  }

  function injectGlassSvg() {
    try {
      if (!document.body || typeof document.createElementNS !== "function") {
        throw new Error("document.body unavailable");
      }
      let svg = document.getElementById(GLASS_SVG_ID);
      if (!svg) {
        svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("id", GLASS_SVG_ID);
        svg.setAttribute("width", "0");
        svg.setAttribute("height", "0");
        svg.setAttribute("aria-hidden", "true");
        svg.style.position = "fixed";
        svg.style.top = "0px";
        svg.style.left = "0px";
        svg.style.width = "0px";
        svg.style.height = "0px";
        svg.style.overflow = "hidden";
        svg.style.pointerEvents = "none";
        // Chromatic dispersion filter graph per material mode + pill variant:
        // feImage(normal map) -> optional pre-blur -> R/G/B channel split ->
        // per-channel feDisplacementMap at dispersion-scaled strengths ->
        // screen recombine. Red bends least, blue most, painting thin
        // prismatic fringes along the rim like real crown glass.
        svg.innerHTML = buildDispersionFilterMarkup("liquid-refract-ext", 30, { R: 1.1, G: 1, B: 0.9 }, 0) +
          buildDispersionFilterMarkup("liquid-refract-ext-pill", 20, { R: 1.12, G: 1, B: 0.88 }, 0) +
          buildDispersionFilterMarkup("liquid-refract-ext-frosted", 24, { R: 1.05, G: 1, B: 0.95 }, 5) +
          buildDispersionFilterMarkup("liquid-refract-ext-frosted-pill", 14, { R: 1.06, G: 1, B: 0.94 }, 4) +
          buildDispersionFilterMarkup("liquid-refract-ext-pearl", 26, { R: 1.08, G: 1, B: 0.92 }, 2) +
          buildDispersionFilterMarkup("liquid-refract-ext-pearl-pill", 17, { R: 1.09, G: 1, B: 0.91 }, 1.5) +
          buildDispersionFilterMarkup("liquid-refract-ext-reflective", 32, { R: 1.16, G: 1, B: 0.84 }, 0) +
          buildDispersionFilterMarkup("liquid-refract-ext-reflective-pill", 22, { R: 1.18, G: 1, B: 0.82 }, 0);
        document.body.appendChild(svg);
      }
      const existingHref = svg.querySelector("feImage")?.getAttribute("href");
      let mapUrl = existingHref || "";
      if (!mapUrl) {
        mapUrl = buildLensMapDataUrl();
      }
      if (!mapUrl) {
        throw new Error("lens map data URL unavailable");
      }
      let hrefsApplied = 0;
      for (const feImage of svg.querySelectorAll("feImage")) {
        feImage.setAttribute("href", mapUrl);
        try {
          feImage.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", mapUrl);
        } catch (_) {
          // Older namespaces may reject xlink; href is enough in Chrome.
        }
        hrefsApplied += 1;
      }
      // Feature-detect: SVG attached to the DOM and feImage got an href.
      if (hrefsApplied === 0 || !svg.isConnected) {
        throw new Error("glass filter not fully initialized");
      }
      extGlassAvailable = true;
    } catch (_) {
      // CSP or engine constraint: fall back to blur-only equivalents.
      extGlassAvailable = false;
    }
    rootEl.classList.toggle("no-ext-glass", !extGlassAvailable);
    refreshSnippetPills();
  }

  // Builds one dispersion filter graph as markup. `feImage` hrefs are filled
  // in afterwards by injectGlassSvg() with the shared canvas normal map.
  function buildDispersionFilterMarkup(id, scale, dispersion, blurStd) {
    const chanMats = {
      R: "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0",
      G: "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0",
      B: "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
    };
    let markup = `<filter id="${id}" x="0%" y="0%" width="100%" height="100%" color-interpolation-filters="sRGB">`;
    markup += `<feImage id="cc-lens-${id}" result="map" x="0%" y="0%" width="100%" height="100%" preserveAspectRatio="none"/>`;
    let source = "SourceGraphic";
    if (blurStd > 0) {
      markup += `<feGaussianBlur in="SourceGraphic" stdDeviation="${blurStd}" edgeMode="duplicate" result="blurred"/>`;
      source = "blurred";
    }
    for (const ch of ["R", "G", "B"]) {
      markup += `<feColorMatrix in="${source}" type="matrix" values="${chanMats[ch]}" result="src${ch}"/>`;
      markup += `<feDisplacementMap in="src${ch}" in2="map" scale="${Math.round(scale * dispersion[ch])}" xChannelSelector="R" yChannelSelector="G" result="disp${ch}"/>`;
    }
    markup += `<feBlend in="dispR" in2="dispG" mode="screen" result="rg"/>`;
    markup += `<feBlend in="rg" in2="dispB" mode="screen" result="dispersed"/>`;
    markup += `</filter>`;
    return markup;
  }

  // =========================================================================
  // HUD Theming (W5) — effective theme, glass mode, accent slots
  // =========================================================================
  function resolveHudTheme() {
    const S = getSnippets();
    const settings = bridgeState.settings;
    const appearance = bridgeState.appearance;
    let theme = settings.theme;
    let glassMode = settings.glassMode;
    let accents = Array.isArray(bridgeState.hudAccents) && bridgeState.hudAccents.some(Boolean)
      ? bridgeState.hudAccents
      : (appearance ? appearance.accentColors : null);
    if (settings.followDesktopTheme && appearance) {
      const mapped = S ? S.mapDesktopThemeToHud(appearance.theme) : "";
      if (mapped) {
        theme = mapped;
      }
      if (appearance.glassMode) {
        glassMode = appearance.glassMode;
      }
    }
    if (S) {
      glassMode = S.normalizeGlassMode(glassMode);
    }
    return { theme, glassMode, accents: Array.isArray(accents) ? accents : null };
  }

  function applyHudTheme() {
    const S = getSnippets();
    const { theme, glassMode, accents } = resolveHudTheme();
    rootEl.setAttribute("data-theme", theme);
    rootEl.setAttribute("data-glass", glassMode);
    rootEl.classList.toggle("no-ext-glass", !extGlassAvailable);
    if (accents && S) {
      const [a1, a2, a3] = S.normalizeAccents(accents);
      if (a1) {
        rootEl.style.setProperty("--cc-accent-1", a1);
      } else {
        rootEl.style.removeProperty("--cc-accent-1");
      }
      if (a2) {
        rootEl.style.setProperty("--cc-accent-2", a2);
      } else {
        rootEl.style.removeProperty("--cc-accent-2");
      }
      if (a3) {
        rootEl.style.setProperty("--cc-accent-3", a3);
      } else {
        rootEl.style.removeProperty("--cc-accent-3");
      }
    } else {
      rootEl.style.removeProperty("--cc-accent-1");
      rootEl.style.removeProperty("--cc-accent-2");
      rootEl.style.removeProperty("--cc-accent-3");
    }
    refreshSnippetPills(theme, glassMode);
  }

  function render() {
    const { connected, port, tools, settings } = bridgeState;
    const isAuto = settings.mode === "auto";
    const toolCount = Array.isArray(tools) ? tools.length : 0;
    const activeStop = isStoppableActive();

    applyHudTheme();

    // Visibility toggle (avoid showing duplicate bottom-right pill when chatbar dock is visible)
    syncPillVisibility();
    drawerEl.classList.toggle("cc-hidden", !drawerOpen);

    // Pill indicators
    pillDot.className = `cc-dot ${connected ? "is-connected" : "is-disconnected"}`;
    pillTools.textContent = `${toolCount} ${toolCount === 1 ? "tool" : "tools"}`;
    pillMode.textContent = isAuto ? "AUTO" : "ASK";
    pillMode.className = `cc-mode-tag ${isAuto ? "is-auto" : ""}`.trim();
    pillPending.textContent = String(pendingApprovals.length);
    pillPending.classList.toggle("cc-hidden", pendingApprovals.length === 0);
    pillStopBtn.classList.toggle("cc-hidden", !activeStop);

    // Dynamic Island morph: idle pill stays quiet; activity widens it with
    // a live label + waveform; quick actions appear while active/stoppable.
    const islandActive = Boolean(islandActivity) || activeStop || isExecuting;
    rootEl.classList.toggle("is-island-active", islandActive);
    if (islandActivity) {
      pillLabel.textContent = islandActivity;
    } else if (activeStop || isExecuting) {
      pillLabel.textContent = isExecuting ? `Running tool (${turnCount}/${settings.maxTurns})` : "Working…";
    } else {
      pillLabel.textContent = connected ? "CloudCode · Ready" : "CloudCode · Offline";
    }
    pillPauseBtn.classList.toggle("cc-hidden", !islandActive);
    pillUndoBtn.classList.toggle("cc-hidden", !islandActive);

    // Drawer header
    siteBadgeEl.textContent = siteInfo.name || "Web Page";
    drawerDot.className = `cc-dot ${connected ? "is-connected" : "is-disconnected"}`;
    drawerPortText.textContent = connected ? `:${port}` : `Offline :${port}`;

    segAskBtn.classList.toggle("active", !isAuto);
    segAutoBtn.classList.toggle("active", isAuto);

    // Subbar
    if (isExecuting) {
      subbarStatusEl.textContent = isAuto
        ? `Running tool (${turnCount}/${settings.maxTurns})`
        : "Running tool...";
    } else if (isAuto && autoHalted) {
      subbarStatusEl.textContent = `Auto paused (${turnCount}/${settings.maxTurns})`;
    } else if (isAuto) {
      subbarStatusEl.textContent = `Auto-Run ready (${turnCount}/${settings.maxTurns})`;
    } else {
      subbarStatusEl.textContent = `${toolCount} tools · Auto-run`;
    }

    autoSendLabel.classList.toggle("cc-hidden", isAuto);
    resumeAutoBtn.classList.toggle("cc-hidden", !(isAuto && autoHalted && !isExecuting));
    drawerStopBtn.classList.toggle("cc-hidden", !activeStop);

    // Chat-Bar Connect Dock indicators
    chatbarDot.className = `cc-dot ${connected ? "is-connected" : "is-disconnected"}`;
    chatbarToolsText.textContent = connected
      ? `${toolCount} ${toolCount === 1 ? "tool" : "tools"}`
      : "Offline";
    const isChatConnected = chatConnectedUrl !== "" && chatConnectedUrl === window.location.href;
    chatbarConnectBtn.textContent = isChatConnected ? "Connected ✓" : "Connect";
    chatbarConnectBtn.classList.toggle("is-connected-chat", isChatConnected);
    chatbarModeBtn.textContent = isAuto ? (autoHalted ? "PAUSED" : "AUTO") : "ASK";
    chatbarModeBtn.className = `cc-chatbar-btn ${isAuto && !autoHalted ? "is-auto" : "is-ask"}`;
    syncAgentPill();
    chatbarResumeBtn.classList.toggle("cc-hidden", !(isAuto && autoHalted && !isExecuting));
    chatbarStopBtn.classList.toggle("cc-hidden", !activeStop);

    renderSkillsPopover();
    renderQueue();
    renderFeed();
    requestAnimationFrame(() => {
      applySurfacePosition();
      positionChatbarDock();
    });
  }

  function setDrawerOpen(open) {
    drawerOpen = Boolean(open);
    render();
  }

  // =========================================================================
  // Actions: Settings, Skills, Prompt Injection, Studio Shot, STOP
  // =========================================================================
  async function saveSettingsPatch(patch) {
    const nextSettings = normalizeSettings({ ...bridgeState.settings, ...patch });
    bridgeState.settings = nextSettings;
    bridgeState.port = nextSettings.port;
    render();

    const res = await sendRuntimeMessage({
      type: "bridge:save_settings",
      settings: nextSettings
    });
    if (res && res.settings) {
      bridgeState.settings = normalizeSettings(res.settings);
      render();
    }
  }

  function persistSelectedSkills() {
    try {
      const filenames = Array.from(attachedSkills.keys());
      if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ [SELECTED_SKILLS_KEY]: { customized: true, filenames } });
      }
    } catch (_) {}
  }

  async function loadSkillContent(filename) {
    let content = skillContentCache.get(filename);
    if (content !== undefined) return content;
    const res = await sendRuntimeMessage({
      type: "bridge:rpc",
      method: "skills/read",
      params: { filename }
    });
    if (!res || !res.ok) {
      return null;
    }
    if (typeof res.data === "string") {
      content = res.data;
    } else if (res.data && typeof res.data.content === "string") {
      content = res.data.content;
    } else if (res.data && typeof res.data.text === "string") {
      content = res.data.text;
    } else {
      content = "";
    }
    skillContentCache.set(filename, content);
    return content;
  }

  async function hydrateSelectedSkills() {
    const available = Array.isArray(bridgeState.skills) ? bridgeState.skills : [];
    if (available.length === 0) return;

    if (!skillsHydrated) {
      skillsHydrated = true;
      let saved = null;
      try {
        if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
          const bag = await new Promise((resolve) => {
            try {
              chrome.storage.local.get(SELECTED_SKILLS_KEY, (v) => resolve(v || {}));
            } catch (_) {
              resolve({});
            }
          });
          saved = bag[SELECTED_SKILLS_KEY] || null;
        }
      } catch (_) {}

      const byFile = new Map();
      for (const rawSkill of available) {
        const fn = typeof rawSkill === "string" ? rawSkill : (rawSkill?.filename || rawSkill?.name || "");
        if (!fn) continue;
        const dn = (typeof rawSkill === "object" && rawSkill?.name) ? rawSkill.name : fn;
        byFile.set(fn.toLowerCase(), { filename: fn, name: dn });
      }

      let targetList = [];
      if (saved && saved.customized && Array.isArray(saved.filenames)) {
        userCustomizedSkills = true;
        targetList = saved.filenames;
      } else {
        targetList = DEFAULT_AUTO_SKILLS;
      }

      for (const want of targetList) {
        const match = byFile.get(String(want || "").toLowerCase());
        if (!match || attachedSkills.has(match.filename)) continue;
        const content = await loadSkillContent(match.filename);
        if (content !== null) {
          attachedSkills.set(match.filename, { filename: match.filename, name: match.name, content });
        }
      }
      renderSkillsPopover();
    }
  }

  async function toggleSkillAttachment(filename, displayName) {
    userCustomizedSkills = true;
    skillsHydrated = true;
    if (attachedSkills.has(filename)) {
      attachedSkills.delete(filename);
      persistSelectedSkills();
      renderSkillsPopover();
      return;
    }

    const content = await loadSkillContent(filename);
    if (content === null) {
      addFeedItem({
        tool: `skills/read (${filename})`,
        status: "error",
        text: "Failed to load skill markdown"
      });
      return;
    }

    attachedSkills.set(filename, { filename, name: displayName, content });
    persistSelectedSkills();
    renderSkillsPopover();
  }

  async function handleInjectPrompt() {
    const protocol = getProtocol();
    const adapters = getAdapters();
    if (!adapters || typeof adapters.injectText !== "function") {
      const error = "Page adapter unavailable on this site";
      addFeedItem({ tool: "Inject Prompt", status: "error", text: error });
      return { ok: false, error };
    }

    if (!bridgeState.connected || bridgeState.tools.length === 0 || bridgeState.skills.length === 0) {
      const freshState = await sendRuntimeMessage({ type: "bridge:get_state" });
      if (freshState && typeof freshState === "object" && (freshState.ok !== false || freshState.settings || freshState.port)) {
        bridgeState = normalizeBridgeState(freshState);
        render();
      }
    }

    await hydrateSelectedSkills();

    let vaultSummary = null;
    if (bridgeState.connected && bridgeState.tools.some((t) => t && t.name === "cloud_vault_status")) {
      try {
        const srv = resolveServerForTool({ tool: "cloud_vault_status" });
        const statusRes = await sendRuntimeMessage({
          type: "bridge:call_tool",
          ...(srv ? { server: srv } : {}),
          tool: "cloud_vault_status",
          arguments: {}
        });
        const norm = protocol && typeof protocol.normalizeToolResult === "function"
          ? protocol.normalizeToolResult(statusRes)
          : { ok: Boolean(statusRes?.ok), text: statusRes?.text || "" };
        if (norm.ok && norm.text) {
          vaultSummary = JSON.parse(norm.text);
        }
      } catch (_) {}
    }

    const skillsArr = Array.from(attachedSkills.values());
    const prompt = protocol && typeof protocol.buildSystemPrompt === "function"
      ? protocol.buildSystemPrompt(bridgeState.tools, skillsArr, vaultSummary)
      : buildFallbackSystemPrompt(bridgeState.tools, skillsArr);

    try {
      const injected = await adapters.injectText(prompt, {
        clearFirst: false,
        append: false,
        attachmentTriggerText: "CloudCode MCP connected. Read the attached instructions and reply briefly confirming you are ready (do NOT run any tools yet)."
      });
      if (!injected) {
        const error = "Could not find chat input box on this page";
        addFeedItem({ tool: "Inject Prompt", status: "error", text: error });
        return { ok: false, error };
      }
      addFeedItem({
        tool: "Inject Prompt",
        status: "ok",
        text: `Injected prompt with ${bridgeState.tools.length} tools and ${skillsArr.length} skill(s).`
      });
      return { ok: true };
    } catch (err) {
      const error = err?.message || "Prompt injection failed";
      addFeedItem({ tool: "Inject Prompt", status: "error", text: error });
      return { ok: false, error };
    }
  }

  async function handleConnectAndSend(options = {}) {
    if (isConnecting) {
      return { ok: false, error: "Already connecting" };
    }
    const forceResend = Boolean(options && options.forceResend);
    const alreadyConnectedHere = Boolean(chatConnectedUrl && chatConnectedUrl === window.location.href);
    if (alreadyConnectedHere && !forceResend) {
      showChatbarToast("Already connected (Shift+Click to resend)");
      return { ok: true, alreadyConnected: true, sent: false };
    }

    isConnecting = true;
    chatbarConnectBtn.disabled = true;
    chatbarConnectBtn.textContent = "Connecting...";
    try {
      const injected = await handleInjectPrompt();
      if (!injected || !injected.ok) {
        showChatbarToast(injected?.error || "Chat input not found");
        return injected || { ok: false, error: "Prompt injection failed" };
      }
      await smartSleep(180);
      const sendResult = await sendWithConfirmation({ phase: "connect-send", context: "Connect" });
      const sent = sendResult.status === "confirmed";
      if (sendResult.status === "confirmed") {
        chatConnectedUrl = window.location.href;
        reportTabStatusToBackground();
        showChatbarToast("Connected to CloudCode");
      } else if (sendResult.status === "queued") {
        chatConnectedUrl = window.location.href;
        reportTabStatusToBackground();
        showChatbarToast("Queued (tab backgrounded) — auto-sends when visible");
      } else {
        showChatbarToast("Prompt ready — click Send (↑)");
      }
      return { ok: true, sent };
    } finally {
      isConnecting = false;
      chatbarConnectBtn.disabled = false;
      render();
    }
  }

  async function handleStudioShot() {
    shotBtn.disabled = true;
    try {
      const server = resolveServerForTool({ tool: "screen_capture" });
      const res = await sendRuntimeMessage({
        type: "bridge:call_tool",
        ...(server ? { server } : {}),
        tool: "screen_capture",
        arguments: {}
      });
      addFeedItem({
        tool: "screen_capture",
        status: res?.ok ? "ok" : "error",
        durationMs: res?.durationMs,
        text: res?.ok ? (res.text || "Captured Studio viewport") : (res?.error || "Studio capture failed"),
        images: Array.isArray(res?.images) ? res.images : []
      });
    } finally {
      shotBtn.disabled = false;
    }
  }

  function handleStopLoop() {
    abortRequested = true;
    autoHalted = true;
    isExecuting = false;
    if (stabilityTimer) {
      clearTimeout(stabilityTimer);
      stabilityTimer = null;
    }
    addFeedItem({
      tool: "Agent Loop",
      status: "info",
      badgeText: "Stopped",
      text: "Execution halted by user."
    });
    render();
  }

  // =========================================================================
  // Tool Execution & Agentic Loop
  // =========================================================================
  async function executeToolCall(call) {
    const server = resolveServerForTool(call);
    const res = await sendRuntimeMessage({
      type: "bridge:call_tool",
      ...(server ? { server } : {}),
      tool: call.tool,
      arguments: call.arguments || {}
    });

    addFeedItem({
      tool: call.tool,
      status: res?.ok ? "ok" : "error",
      durationMs: res?.durationMs,
      text: res?.ok ? (res.text || "") : (res?.error || res?.text || "Tool execution failed"),
      images: Array.isArray(res?.images) ? res.images : []
    });

    return res || { ok: false, tool: call.tool, text: "", images: [], error: "No response from bridge" };
  }

  function skipPendingApproval(callKey) {
    processedHashes.add(callKey);
    const idx = pendingApprovals.findIndex((p) => p.callKey === callKey);
    if (idx !== -1) {
      pendingApprovals.splice(idx, 1);
    }
    render();
  }

  async function runPendingApproval(callKey) {
    const entry = pendingApprovals.find((p) => p.callKey === callKey);
    if (!entry || entry.running) return;

    entry.running = true;
    isExecuting = true;
    abortRequested = false;
    setIslandActivity(`Running ${entry.call && entry.call.name ? entry.call.name : "tool"}…`, { sticky: true });
    render();

    try {
      const res = await executeToolCall(entry.call);
      if (res?.invalidated || isInvalidatedError(res?.error)) {
        teardownDeadInstance();
        return;
      }
      processedHashes.add(callKey);
      const idx = pendingApprovals.findIndex((p) => p.callKey === callKey);
      if (idx !== -1) {
        pendingApprovals.splice(idx, 1);
      }

      if (!abortRequested) {
        const adapters = getAdapters();
        const formatted = formatToolFeedbackSafe(entry.call, res);
        if (formatted.images.length > 0 && adapters?.attachImages) {
          await adapters.attachImages(formatted.images);
        }
        if (formatted.text && adapters?.injectText) {
          await adapters.injectText(formatted.text, { clearFirst: false, append: true });
        }
        if (autoSendOnApprove && pendingApprovals.length === 0 && adapters?.clickSend) {
          await smartSleep(120);
          if (!abortRequested) {
            await sendWithConfirmation({ phase: "approval-send", context: "Approval Send" });
          }
        }
      }
    } finally {
      isExecuting = false;
      clearIslandActivity();
      reportTabStatusToBackground();
      render();
    }
  }

  async function runAutoCallsBatch(unseenCalls) {
    if (isExecuting || autoHalted || unseenCalls.length === 0) return;

    const maxTurns = bridgeState.settings.maxTurns || DEFAULT_SETTINGS.maxTurns;
    if (turnCount >= maxTurns) {
      autoHalted = true;
      addFeedItem({
        tool: "Agent Loop",
        status: "info",
        badgeText: "Limit",
        text: `Auto-Run paused after reaching max turns (${turnCount}/${maxTurns}).`
      });
      render();
      return;
    }

    isExecuting = true;
    abortRequested = false;
    turnCount += 1;
    render();

    const feedbackParts = [];
    const collectedImages = [];
    let builtStudio3D = false;
    let builtStudio3DOk = false;
    let builtStudio3DHasWarnings = false;
    let builtStudio3DQuery = "";
    let batchRendered3D = false;

    try {
      for (const item of unseenCalls) {
        if (abortRequested || !isContextAlive()) break;
        processedHashes.add(item.callKey);
        const toolName = String(item.call?.tool || "");
        if (toolName.startsWith("cloud_vault_")) {
          vaultConsultedInSession = true;
        }
        if (toolName === "studio3d_render") {
          batchRendered3D = true;
        }
        const res = await executeToolCall(item.call);
        if (res?.invalidated || isInvalidatedError(res?.error)) {
          teardownDeadInstance();
          return;
        }
        if (abortRequested) break;
        const formatted = formatToolFeedbackSafe(item.call, res);
        if (toolName === "studio3d_build") {
          builtStudio3D = true;
          builtStudio3DOk = Boolean(res?.ok);
          if (typeof formatted.text === "string" && formatted.text.includes("WARNING")) {
            builtStudio3DHasWarnings = true;
          }
          const argName = item.call?.arguments?.name;
          if (typeof argName === "string" && argName.trim()) {
            builtStudio3DQuery = argName.trim();
          }
        }
        if (formatted.text) feedbackParts.push(formatted.text);
        if (formatted.images.length > 0) collectedImages.push(...formatted.images);
      }

      if (!abortRequested && isContextAlive() && builtStudio3D && builtStudio3DOk && !batchRendered3D) {
        const hasRenderTool = bridgeState.tools.some((t) => t && t.name === "studio3d_render");
        if (hasRenderTool) {
          const renderCall = {
            tool: "studio3d_render",
            arguments: { angle: "three_quarter", width: 768, height: 768 }
          };
          const renderRes = await executeToolCall(renderCall);
          if (renderRes && !renderRes.invalidated && !isInvalidatedError(renderRes.error)) {
            const formattedRender = formatToolFeedbackSafe({ tool: "studio3d_render (Auto Visual Check)" }, renderRes);
            if (formattedRender.text) feedbackParts.push(formattedRender.text);
            if (formattedRender.images.length > 0) collectedImages.push(...formattedRender.images);
          }
        }
      }

      if (!abortRequested && isContextAlive() && builtStudio3D && (builtStudio3DHasWarnings || !vaultConsultedInSession)) {
        const hasRecTool = bridgeState.tools.some((t) => t && t.name === "cloud_vault_recommend");
        if (hasRecTool) {
          const query = builtStudio3DQuery || "3d model architecture tree vehicle";
          const recCall = { tool: "cloud_vault_recommend", arguments: { query, limit: 3 } };
          const recRes = await executeToolCall(recCall);
          if (recRes?.ok) {
            vaultConsultedInSession = true;
            const protocol = getProtocol();
            const normRec = protocol && typeof protocol.normalizeToolResult === "function"
              ? protocol.normalizeToolResult(recRes)
              : { ok: Boolean(recRes?.ok), text: recRes?.text || "" };
            try {
              const parsed = JSON.parse(normRec.text || "{}");
              const guidePaths = (parsed.guides || []).slice(0, 3).map((g) => g.path);
              const imgPaths = (parsed.images || []).slice(0, 3).map((g) => g.path);
              const assetPaths = (parsed.assets || []).slice(0, 3).map((g) => g.path);
              if (guidePaths.length || imgPaths.length || assetPaths.length) {
                const lines = ["[Auto Cloud Vault References] Relevant library matches for your build:"];
                if (guidePaths.length) lines.push(`- Guides (cloud_vault_read): ${guidePaths.join(" | ")}`);
                if (imgPaths.length) lines.push(`- Reference Images (cloud_vault_image): ${imgPaths.join(" | ")}`);
                if (assetPaths.length) lines.push(`- 3D/Script Assets (cloud_vault_extract): ${assetPaths.join(" | ")}`);
                feedbackParts.push(lines.join("\n"));
              }
            } catch (_) {}
          }
        }
      }

      if (!abortRequested && (feedbackParts.length > 0 || collectedImages.length > 0)) {
        const adapters = getAdapters();
        const MAX_BATCH_FEEDBACK_CHARS = 24000;
        let combinedFeedback = feedbackParts.join("\n\n");
        if (feedbackParts.length > 1 && combinedFeedback.length > MAX_BATCH_FEEDBACK_CHARS) {
          const perPartBudget = Math.max(1200, Math.floor((MAX_BATCH_FEEDBACK_CHARS - 600) / feedbackParts.length));
          combinedFeedback = feedbackParts
            .map((part) => {
              if (part.length <= perPartBudget) return part;
              return `${part.slice(0, perPartBudget)}\n... [batch truncated ${part.length - perPartBudget} chars]`;
            })
            .join("\n\n");
        }

        if (collectedImages.length > 0 && adapters?.attachImages) {
          await adapters.attachImages(collectedImages);
          await smartSleep(250);
        }
        if (combinedFeedback && adapters?.injectText) {
          await adapters.injectText(combinedFeedback, { clearFirst: false, append: true });
        }

        const initialDelay = (collectedImages.length > 0 || combinedFeedback.length > 3000 || feedbackParts.length > 1)
          ? 420
          : 160;
        await smartSleep(initialDelay);

        if (!abortRequested && adapters?.clickSend) {
          const sendResult = await sendWithConfirmation({
            phase: "auto-batch",
            context: "Auto-Send",
            retryDelays: [650, 1100, 1500]
          });
          if (sendResult.status !== "confirmed" && !abortRequested) {
            showChatbarToast("Queued (tab backgrounded)");
            addFeedItem({
              tool: "Auto-Send",
              status: "info",
              badgeText: "Queued",
              text: "Multi-tool output pasted into chat input; queued — auto-sends when the tab becomes visible."
            });
          }
        }
      }
    } finally {
      isExecuting = false;
      clearIslandActivity();
      reportTabStatusToBackground();
      render();
    }
  }

  function scanAssistantMessages() {
    if (!isContextAlive()) return;
    const protocol = getProtocol();
    const adapters = getAdapters();
    if (!protocol || !adapters || typeof adapters.getAssistantMessages !== "function" || typeof protocol.extractToolCalls !== "function") {
      return;
    }
    if (adapters.isStreaming?.()) {
      return;
    }

    const marker = getFeedbackMarker();
    const allMessages = adapters.getAssistantMessages() || [];
    const valid = allMessages.filter((m) => (
      m &&
      !m.isThinkingOnly &&
      typeof m.text === "string" &&
      m.text.trim().length > 0 &&
      !m.text.includes(marker)
    ));
    if (valid.length === 0) return;

    const latestIdx = valid.length - 1;
    const latestMsg = valid[latestIdx];
    const msgKey = getMessageKey(latestMsg, latestIdx);
    const extracted = protocol.extractToolCalls(latestMsg.text) || [];
    if (extracted.length === 0) return;

    const availableToolNames = new Set(
      (Array.isArray(bridgeState.tools) ? bridgeState.tools : [])
        .map((t) => (t && typeof t.name === "string" ? t.name.trim() : ""))
        .filter(Boolean)
    );

    const unseen = [];
    for (let i = 0; i < extracted.length; i += 1) {
      const call = extracted[i];
      const toolName = String(call && call.tool ? call.tool : "").trim();
      if (!toolName) continue;
      // Ignore unknown / placeholder tool names when tool inventory is loaded
      if (availableToolNames.size > 0 && !availableToolNames.has(toolName) && toolName !== "execute_luau" && toolName !== "run_code") {
        continue;
      }
      const callKey = `${msgKey}::${call.hash || simpleHash(call.raw || toolName)}::${i}`;
      if (processedHashes.has(callKey)) continue;
      if (pendingApprovals.some((p) => p.callKey === callKey)) continue;
      unseen.push({ callKey, call });
    }
    if (unseen.length === 0) return;

    // Detect a brand-new human user prompt (e.g. "devam et" / new request) and reset turn budget + autoHalted!
    const userTurnInfo = typeof adapters.getUserTurnInfo === "function"
      ? adapters.getUserTurnInfo()
      : {
          count: 0,
          text: typeof adapters.getLastUserMessage === "function"
            ? String(adapters.getLastUserMessage() || "").trim()
            : ""
        };
    const lastUserText = String(userTurnInfo.text || "").trim();
    const isToolOutputUserMsg = lastUserText.includes(marker);
    const isInitialHandshakeTurn =
      lastUserText.startsWith("# CloudCode MCP Execution Bridge") ||
      /^CloudCode MCP connected\./i.test(lastUserText);
    if (lastUserText && !isToolOutputUserMsg && !isInitialHandshakeTurn) {
      const humanSig = `${userTurnInfo.count}:${simpleHash(lastUserText)}`;
      if (lastHumanUserTurnSig && humanSig !== lastHumanUserTurnSig) {
        // User explicitly sent a new prompt -> give a fresh turn budget and un-pause AUTO
        turnCount = 0;
        if (autoHalted) {
          autoHalted = false;
          abortRequested = false;
        }
      }
      lastHumanUserTurnSig = humanSig;
    }

    // full auto-approve — tool calls NEVER wait for manual approval
    // anymore (the user owns this bridge and all local tools). If a batch
    // is mid-flight or the auto loop is halted, leave the calls unseen;
    // the next stability scan picks them up once the batch finishes.
    if (isExecuting || autoHalted) {
      return;
    }
    void runAutoCallsBatch(unseen);
    maybeScanCollapsibles();
  }

  function computeAssistantSignature() {
    const adapters = getAdapters();
    if (!adapters || typeof adapters.getAssistantMessages !== "function") return "";
    const msgs = adapters.getAssistantMessages() || [];
    const last = msgs[msgs.length - 1];
    return `${msgs.length}:${last?.id || ""}:${last?.text || ""}`;
  }

  // =========================================================================
  // W3 - Snippet & system-message collapsing (host-page Liquid Glass pills)
  // =========================================================================
  const snippetHostsByOriginal = new WeakMap();
  const hostToOriginal = new WeakMap();
  const liveSnippetHosts = new Set();
  const scannedMessageLens = new WeakMap();

  function selectionIntersectsNode(node) {
    try {
      if (typeof document === "undefined" || typeof document.getSelection !== "function") return false;
      const sel = document.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return false;
      for (let i = 0; i < sel.rangeCount; i += 1) {
        const range = sel.getRangeAt(i);
        if (typeof range.intersectsNode === "function" && range.intersectsNode(node)) {
          return true;
        }
      }
    } catch (_) {}
    return false;
  }

  function isInsideManagedHost(node) {
    try {
      if (!node || typeof node.closest !== "function") return false;
      return Boolean(node.closest("#cloudcode-oss-host, .cc-snippet-host"));
    } catch (_) {
      return false;
    }
  }

  function createSnippetSvgIcon(kind) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    if (kind === "code") {
      path.setAttribute("d", "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z");
      const poly = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
      poly.setAttribute("points", "14 2 14 8 20 8");
      svg.append(path, poly);
    } else if (kind === "copy") {
      path.setAttribute("d", "M20 9h-9a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2z");
      const path2 = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path2.setAttribute("d", "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1");
      svg.append(path, path2);
    } else if (kind === "chevron") {
      const poly = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
      poly.setAttribute("points", "6 9 12 15 18 9");
      svg.appendChild(poly);
    } else {
      path.setAttribute("d", "M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9z");
      svg.appendChild(path);
    }
    return svg;
  }

  function copySnippetCode(codeText, copyBtn) {
    const done = (ok) => {
      copyBtn.classList.toggle("is-copied", ok);
      setTimeout(() => copyBtn.classList.remove("is-copied"), 1400);
    };
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(codeText).then(() => done(true)).catch(() => done(false));
        return;
      }
    } catch (_) {}
    try {
      const ta = document.createElement("textarea");
      ta.value = codeText;
      ta.style.position = "fixed";
      ta.style.left = "-99999px";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      done(ok);
    } catch (_) {
      done(false);
    }
  }

  /**
   * Builds the shadow-DOM pill that visually replaces an original node.
   * The original is hidden with display:none (DOM text stays extractable).
   */
  function buildSnippetHost(original, mode, meta, codeText) {
    const S = getSnippets();
    if (!S || !original.parentElement) {
      return null;
    }
    const host = document.createElement("div");
    host.className = "cc-snippet-host";
    host.setAttribute("data-cloudcode", "snippet");
    const hostShadow = host.attachShadow({ mode: "open" });
    const styleEl = document.createElement("style");
    styleEl.textContent = S.SNIPPET_STYLES;
    hostShadow.appendChild(styleEl);

    const root = document.createElement("div");
    root.className = "cc-snip-root";

    const glassBg = document.createElement("div");
    glassBg.className = "cc-glass-bg";

    const pill = document.createElement("div");
    pill.className = "cc-snippet-pill";
    pill.setAttribute("role", "button");
    pill.setAttribute("tabindex", "0");

    const iconWrap = document.createElement("span");
    iconWrap.className = "cc-snip-icon";
    iconWrap.appendChild(createSnippetSvgIcon(mode === "code" ? "code" : "cloud"));

    const titleSpan = document.createElement("span");
    titleSpan.className = "cc-snip-title";
    titleSpan.textContent = mode === "code"
      ? (meta ? meta.title : "Code")
      : (mode === "system" ? "CloudCode Session Active" : "CloudCode Tool Output");

    const langBadge = document.createElement("span");
    langBadge.className = "cc-snip-lang";
    langBadge.textContent = mode === "code"
      ? (meta && meta.lang ? meta.lang : "CODE")
      : (mode === "system" ? "MCP" : "OUTPUT");

    const dot = document.createElement("span");
    dot.className = "cc-snip-dot";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "cc-snip-btn";
    copyBtn.title = "Copy code";
    copyBtn.setAttribute("aria-label", "Copy code");
    copyBtn.appendChild(createSnippetSvgIcon("copy"));

    const expandBtn = document.createElement("button");
    expandBtn.type = "button";
    expandBtn.className = "cc-snip-btn";
    expandBtn.title = "Expand / collapse";
    expandBtn.setAttribute("aria-label", "Expand or collapse snippet");
    expandBtn.appendChild(createSnippetSvgIcon("chevron"));

    pill.append(iconWrap, titleSpan, langBadge, dot, copyBtn, expandBtn);

    const expandedPre = document.createElement("pre");
    expandedPre.className = "cc-snip-expanded cc-hidden";
    expandedPre.textContent = codeText;

    root.append(glassBg, pill, expandedPre);
    hostShadow.appendChild(root);

    const toggleExpand = () => {
      expandedPre.classList.toggle("cc-hidden");
    };
    expandBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      toggleExpand();
    });
    pill.addEventListener("click", toggleExpand);
    pill.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        toggleExpand();
      }
    });
    if (mode === "code") {
      copyBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        copySnippetCode(codeText, copyBtn);
      });
    } else {
      copyBtn.classList.add("cc-hidden");
    }

    original.parentElement.insertBefore(host, original);
    original.style.display = "none";
    snippetHostsByOriginal.set(original, host);
    hostToOriginal.set(host, original);
    liveSnippetHosts.add(host);
    return host;
  }

  function removeSnippetHost(host) {
    const original = hostToOriginal.get(host);
    if (original) {
      try {
        original.style.display = "";
      } catch (_) {}
    }
    hostToOriginal.delete(host);
    liveSnippetHosts.delete(host);
    try {
      host.remove();
    } catch (_) {}
  }

  function pruneOrphanSnippetHosts() {
    for (const host of Array.from(liveSnippetHosts)) {
      const original = hostToOriginal.get(host);
      if (!host.isConnected || (original && !original.isConnected)) {
        removeSnippetHost(host);
      }
    }
  }

  function refreshSnippetPills(themeOverride, glassOverride) {
    const { theme, glassMode } = themeOverride || glassOverride
      ? { theme: themeOverride || resolveHudTheme().theme, glassMode: glassOverride || resolveHudTheme().glassMode }
      : resolveHudTheme();
    for (const host of liveSnippetHosts) {
      const root = host.shadowRoot && host.shadowRoot.querySelector(".cc-snip-root");
      if (!root) {
        continue;
      }
      root.setAttribute("data-glass", glassMode);
      root.setAttribute("data-snippet-theme", theme);
      root.classList.toggle("no-ext-glass", !extGlassAvailable);
    }
  }

  function maybeScanCollapsibles(force = false) {
    if (!isContextAlive()) {
      return;
    }
    const now = Date.now();
    if (!force && now - lastSnippetScanAt < SNIPPET_SCAN_INTERVAL_MS) {
      return;
    }
    lastSnippetScanAt = now;
    scanCollapsibleSnippets();
  }

  function scanCollapsibleSnippets() {
    const S = getSnippets();
    const adapters = getAdapters();
    if (!S || !adapters || !document.body) {
      return;
    }

    pruneOrphanSnippetHosts();

    // Only NEW/changed messages: skip elements whose text length is unchanged.
    const isNewOrChanged = (el) => {
      const len = (el.textContent || "").length;
      const prev = scannedMessageLens.get(el);
      scannedMessageLens.set(el, len);
      return prev === undefined || prev !== len;
    };

    let assistantEls = [];
    try {
      assistantEls = (adapters.getAssistantMessages() || [])
        .map((m) => m.element)
        .filter(Boolean);
    } catch (_) {}
    for (const el of assistantEls) {
      if (isInsideManagedHost(el) || !isNewOrChanged(el)) {
        continue;
      }
      const text = (el.textContent || "").trim();
      if (S.isCollapsibleSystemMessage(text)) {
        if (!snippetHostsByOriginal.has(el)) {
          buildSnippetHost(el, "system", null, text);
        }
        continue;
      }
      // code blocks are NEVER boxed/collapsed anymore — the host
      // page's own code rendering stays fully visible, exactly as the
      // chat site styled it. Only system / tool-output noise gets folded.
    }

    const userEls = typeof adapters.getUserMessageElements === "function"
      ? adapters.getUserMessageElements()
      : [];
    for (const el of userEls) {
      if (isInsideManagedHost(el) || !isNewOrChanged(el)) {
        continue;
      }
      const text = (el.textContent || "").trim();
      if (!text) {
        continue;
      }
      if (S.isCollapsibleSystemMessage(text)) {
        if (!snippetHostsByOriginal.has(el)) {
          buildSnippetHost(el, "system", null, text);
        }
        continue;
      }
      if (S.isToolOutputMessage(text)) {
        if (!snippetHostsByOriginal.has(el)) {
          buildSnippetHost(el, "toolout", null, text);
        }
      }
    }
  }

  function scheduleStabilityScan(delayMs = STABILIZE_DEBOUNCE_MS) {
    if (!isContextAlive()) return;
    if (stabilityTimer) {
      clearTimeout(stabilityTimer);
    }
    const now = Date.now();
    lastDomMutationAt = now;
    lastObservedSignature = computeAssistantSignature();
    lastSigObservedAt = now;
    stabilityTimer = setTimeout(() => {
      stabilityTimer = null;
      if (!isContextAlive()) return;
      const adapters = getAdapters();
      if (adapters?.isStreaming?.()) {
        scheduleStabilityScan(STREAM_RECHECK_MS);
        return;
      }
      const nextSig = computeAssistantSignature();
      if (nextSig !== lastObservedSignature) {
        scheduleStabilityScan(STABILIZE_DEBOUNCE_MS);
        return;
      }
      scanAssistantMessages();
    }, delayMs);
  }

  function startObserver() {
    if (bodyObserver || !document.body || !isContextAlive()) return;
    bodyObserver = new MutationObserver((mutations) => {
      if (!isContextAlive()) return;
      const relevant = mutations.some((m) => {
        if (hostEl.contains(m.target) || m.target === hostEl) {
          return false;
        }
        if (m.target.id === GLASS_SVG_ID || (m.target.parentElement && m.target.parentElement.id === GLASS_SVG_ID)) {
          return false;
        }
        if (Array.isArray(m.addedNodes)) {
          for (const n of m.addedNodes) {
            if (n && n.nodeType === 1 && (n.id === HOST_ID || n.id === GLASS_SVG_ID || (n.classList && typeof n.classList.contains === "function" && n.classList.contains("cc-snippet-host")))) {
              return false;
            }
          }
        }
        return true;
      });
      if (!relevant) return;
      scheduleStabilityScan(STABILIZE_DEBOUNCE_MS);
      if (!document.hidden) {
        scheduleDockReposition();
      }
    });
    bodyObserver.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  // =========================================================================
  // Control & Message Wiring
  // =========================================================================
  pillExpandBtn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    setDrawerOpen(true);
  });

  minimizeBtn.addEventListener("click", () => {
    skillsOpen = false;
    setDrawerOpen(false);
  });

  pillStopBtn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    handleStopLoop();
  });

  drawerStopBtn.addEventListener("click", () => {
    handleStopLoop();
  });

  resumeAutoBtn.addEventListener("click", () => {
    turnCount = 0;
    autoHalted = false;
    abortRequested = false;
    render();
    scanAssistantMessages();
  });

  segAskBtn.addEventListener("click", () => {
    autoHalted = false;
    void saveSettingsPatch({ mode: "ask" });
  });

  segAutoBtn.addEventListener("click", () => {
    autoHalted = false;
    abortRequested = false;
    void saveSettingsPatch({ mode: "auto" }).then(() => {
      if (pendingApprovals.length > 0 && !isExecuting) {
        const queued = pendingApprovals.splice(0, pendingApprovals.length);
        void runAutoCallsBatch(queued);
      } else {
        scanAssistantMessages();
      }
    });
  });

  themeBtn.addEventListener("click", () => {
    const nextTheme = bridgeState.settings.theme === "cloud-sky" ? "liquid-glass" : "cloud-sky";
    void saveSettingsPatch({ theme: nextTheme });
  });

  glassBtn.addEventListener("click", () => {
    const S = getSnippets();
    const next = S ? S.nextGlassMode(bridgeState.settings.glassMode) : "frosted";
    const labels = { clear: "Clear", frosted: "Frosted", pearl: "Pearl", reflective: "Reflective" };
    showChatbarToast(`Glass: ${labels[next] || next}`);
    void saveSettingsPatch({ glassMode: next });
  });

  autoSendCheck.addEventListener("change", () => {
    autoSendOnApprove = autoSendCheck.checked;
  });

  injectBtn.addEventListener("click", () => {
    void handleInjectPrompt();
  });

  skillsBtn.addEventListener("click", () => {
    skillsOpen = !skillsOpen;
    if (skillsOpen && bridgeState.connected && bridgeState.skills.length === 0) {
      void sendRuntimeMessage({ type: "bridge:rpc", method: "skills/list", params: {} }).then((res) => {
        if (res?.ok && Array.isArray(res.data)) {
          bridgeState.skills = res.data;
          renderSkillsPopover();
        }
      });
    }
    renderSkillsPopover();
  });

  skillsCloseBtn.addEventListener("click", () => {
    skillsOpen = false;
    renderSkillsPopover();
  });

  shotBtn.addEventListener("click", () => {
    void handleStudioShot();
  });

  clearBtn.addEventListener("click", () => {
    feedItems.length = 0;
    pendingApprovals.length = 0;
    turnCount = 0;
    render();
  });

  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage && typeof chrome.runtime.onMessage.addListener === "function") {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (!msg || typeof msg.type !== "string") return false;

      if (msg.type === "bridge:state_update") {
        const payload = msg.state && typeof msg.state === "object" ? msg.state : msg;
        bridgeState = normalizeBridgeState(payload);
        reportTabStatusToBackground();
        render();
        if (bridgeState.skills.length > 0 && !skillsHydrated) {
          void hydrateSelectedSkills();
        }
        return false;
      }

      if (msg.type === "hud:ping") {
        sendResponse({
          ok: true,
          siteName: siteInfo.name || "Web Page",
          supported: Boolean(siteInfo.supported)
        });
        return false;
      }

      if (msg.type === "hud:toggle_drawer") {
        setDrawerOpen(!drawerOpen);
        sendResponse({ ok: true, open: drawerOpen });
        return false;
      }

      if (msg.type === "hud:inject_prompt") {
        handleConnectAndSend()
          .then((res) => sendResponse(res))
          .catch((err) => sendResponse({ ok: false, error: err?.message || "Prompt injection failed" }));
        return true;
      }

      if (msg.type === "hud:send_tick") {
        handleSendWakeTick();
        return false;
      }

      if (msg.type === "hud:remote_prompt") {
        handleRemotePrompt(msg)
          .then((res) => sendResponse(res))
          .catch((err) => sendResponse({ ok: false, error: err?.message || "Remote prompt failed" }));
        return true;
      }

      if (msg.type === "hud:remote_approval") {
        sendResponse(handleRemoteApproval(msg));
        return false;
      }

      if (msg.type === "hud:remote_undo") {
        sendResponse(handleRemoteUndo(msg));
        return false;
      }

      return false;
    });
  }

  // =========================================================================
  // Initialization
  // =========================================================================
  async function init() {
    const adapters = getAdapters();
    if (adapters && typeof adapters.setSleepImpl === "function") {
      adapters.setSleepImpl(smartSleep);
    }
    if (adapters && typeof adapters.detectSite === "function") {
      try {
        siteInfo = adapters.detectSite(window.location.href) || siteInfo;
      } catch (_) {
        // Keep generic fallback
      }
    }

    const stateRes = await sendRuntimeMessage({ type: "bridge:get_state" });
    if (stateRes && typeof stateRes === "object" && (stateRes.ok !== false || stateRes.settings || stateRes.port)) {
      bridgeState = normalizeBridgeState(stateRes);
    }

    render();
    if (bridgeState.skills.length > 0 && !skillsHydrated) {
      void hydrateSelectedSkills();
    }
    connectBackgroundKeepalivePort();
    injectGlassSvg();
    applyHudTheme();
    document.addEventListener("visibilitychange", () => {
      if (!isContextAlive()) return;
      reportTabStatusToBackground();
      if (!document.hidden) {
        scheduleDockReposition();
        maybeScanCollapsibles(true);
        void attemptQueuedResubmit();
        if (!isExecuting && bridgeState.settings.mode === "auto") {
          scheduleStabilityScan(180);
        }
      }
    });
    startObserver();
    scheduleStabilityScan(450);
    maybeScanCollapsibles(true);
    dockTimer = setInterval(() => {
      if (!isContextAlive()) {
        return;
      }
      if (!document.hidden) {
        positionChatbarDock();
      }
      dockTickCount += 1;
      // Periodic safety-net scan in case streaming ended via attribute/class toggle without DOM text mutation
      if (dockTickCount % 2 === 0) {
        maybeScanCollapsibles();
        if (!isExecuting && !stabilityTimer && bridgeState.settings.mode === "auto") {
          scanAssistantMessages();
        }
      }
    }, 900);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      void init();
    }, { once: true });
  } else {
    void init();
  }
})();
