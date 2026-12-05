// SPDX-License-Identifier: MIT
// CloudCode Desktop OSS - MV3 Background WebSocket Bridge Service Worker

"use strict";

const STORAGE_KEY = "cloudcode_oss_settings";
const DESKTOP_APPEARANCE_KEY = "desktopAppearance";
const HUD_ACCENTS_KEY = "hudAccents";
const KEEPALIVE_ALARM = "cloudcode-keepalive";
const BACKOFF_SCHEDULE_MS = [1000, 2000, 4000, 8000, 15000];
const DEFAULT_RPC_TIMEOUT_MS = 12000;
const TOOL_CALL_TIMEOUT_MS = 35000;
const HEARTBEAT_INTERVAL_MS = 25000;
const BG_TICK_INTERVAL_MS = 1200;
const SEND_TICK_INTERVAL_MS = 600;
const SEND_WATCHDOG_MAX_MS = 60000;
const ANNOUNCE_DEBOUNCE_MS = 400;
const REMOTE_RECEIPT_TIMEOUT_MS = 30000;
const APPEARANCE_PULL_INTERVAL_MS = 10000;
const BG_PORT_NAME = "cloudcode-tab-keepalive";

const AI_URL_PATTERNS = [
  "https://gemini.google.com/*",
  "https://aistudio.google.com/*",
  "https://chatgpt.com/*",
  "https://chat.openai.com/*",
  "https://claude.ai/*",
  "https://arena.ai/*",
  "https://*.arena.ai/*",
  "https://lmarena.ai/*",
  "https://*.lmarena.ai/*",
  "https://chat.deepseek.com/*",
  "https://www.kimi.ai/*",
  "https://kimi.ai/*",
  "https://*.kimi.ai/*",
  "https://www.kimi.com/*",
  "https://kimi.com/*",
  "https://*.kimi.com/*",
  "https://kimi.moonshot.cn/*",
  "https://chat.qwen.ai/*",
  "https://chat.qwenlm.ai/*",
  "https://qwen.ai/*",
  "https://www.qwen.ai/*",
  "https://*.qwen.ai/*",
  "https://grok.com/*",
  "https://*.grok.com/*",
  "https://x.com/i/grok*",
  "https://chat.mistral.ai/*",
  "https://www.perplexity.ai/*",
  "https://perplexity.ai/*",
  "https://chat.z.ai/*",
  "https://www.z.ai/*",
  "https://z.ai/*",
  "https://chatglm.cn/*",
  "https://www.chatglm.cn/*",
  "https://openrouter.ai/*",
  "https://poe.com/*",
  "https://copilot.microsoft.com/*",
  "https://huggingface.co/chat*",
  "https://meta.ai/*",
  "https://www.meta.ai/*",
  "https://manus.im/*",
  "https://*.manus.im/*",
  "https://chat.minimax.io/*",
  "https://agent.minimax.io/*",
  "https://www.minimax.io/*"
];

const SETTINGS_VERSION = 4;
const CONTENT_SCRIPT_FILES = [
  "core/protocol.js",
  "core/adapters.js",
  "core/snippets.js",
  "content/content.js"
];
const GLASS_MODES = ["clear", "frosted", "pearl", "reflective"];
const DESKTOP_THEMES = ["liquid-glass", "cloud-sky", "cloud-dark", "midnight-oled", "midnight-ink", "xmas"];

const DEFAULT_SETTINGS = Object.freeze({
  port: 17615,
  theme: "liquid-glass",
  glassMode: "frosted",
  mode: "auto",
  maxTurns: 30,
  autoFold: true,
  followDesktopTheme: true,
  enabled: true,
  settingsVersion: SETTINGS_VERSION
});

const bridgeState = {
  connected: false,
  connecting: false,
  port: DEFAULT_SETTINGS.port,
  wsUrl: `ws://127.0.0.1:${DEFAULT_SETTINGS.port}/ws`,
  status: null,
  servers: [],
  tools: [],
  skills: [],
  settings: { ...DEFAULT_SETTINGS },
  appearance: null,
  hudAccents: null,
  lastError: ""
};

let ws = null;
let socketEpoch = 0;
let backoffIndex = 0;
let reconnectTimer = null;
let heartbeatTimer = null;
let settingsLoaded = false;
let initPromise = null;
let lastRefreshAt = 0;
let lastAppearancePullAt = 0;
let bgTickTimer = null;
let bgTickIntervalMs = BG_TICK_INTERVAL_MS;
let lastActiveChatTabId = null;
let announceTimer = null;

/** @type {Map<string, { resolve: Function, reject: Function, timer: any }>} */
const pendingRequests = new Map();

/** @type {Map<number, { port: any, hidden: boolean, autoMode: boolean, hasConnectedChat: boolean, isExecuting: boolean }>} */
const activeTabPorts = new Map();

/** @type {Map<number, { active: boolean, deadline: number, phase: string }>} */
const tabSendStates = new Map();

/** @type {Map<string, { timer: any, device: string }>} */
const pendingRemoteReceipts = new Map();

function hasActiveSendStates() {
  const now = Date.now();
  for (const [tabId, state] of tabSendStates.entries()) {
    if (!state || !state.active || state.deadline <= now) {
      tabSendStates.delete(tabId);
      continue;
    }
    return true;
  }
  return false;
}

function registerSendWatchdog(tabId, deadlineMs, phase) {
  if (typeof tabId !== "number" || !Number.isFinite(tabId) || tabId < 0) {
    return;
  }
  const timeout = Math.max(0, Math.min(SEND_WATCHDOG_MAX_MS, Number(deadlineMs) || 0));
  tabSendStates.set(tabId, {
    active: true,
    deadline: Date.now() + timeout,
    phase: String(phase || "send")
  });
  syncBackgroundTickLoop();
}

function clearSendWatchdog(tabId) {
  if (typeof tabId !== "number" || !Number.isFinite(tabId)) {
    return;
  }
  if (tabSendStates.delete(tabId)) {
    syncBackgroundTickLoop();
  }
}

function postTabTick(tabId, entry, message) {
  if (!entry || !entry.port) {
    return false;
  }
  try {
    entry.port.postMessage(message);
    return true;
  } catch (_) {
    activeTabPorts.delete(tabId);
    return false;
  }
}

function postTabRuntimeTick(tabId, message) {
  if (typeof chrome === "undefined" || !chrome.tabs || typeof chrome.tabs.sendMessage !== "function") {
    return;
  }
  try {
    const maybePromise = chrome.tabs.sendMessage(tabId, message);
    if (maybePromise && typeof maybePromise.catch === "function") {
      maybePromise.catch(() => {});
    }
  } catch (_) {
    // Content script not mounted; watchdog heartbeat will re-register when it returns.
  }
}

function driveBackgroundTicks() {
  const now = Date.now();
  for (const [tabId, entry] of activeTabPorts.entries()) {
    if (!entry || !entry.port) {
      continue;
    }
    if (entry.autoMode && (entry.hidden || entry.hasConnectedChat)) {
      postTabTick(tabId, entry, { type: "bridge:bg_tick", ts: now });
    }
    const sendState = tabSendStates.get(tabId);
    if (sendState && sendState.active && sendState.deadline > now) {
      // Dedicated send tick drives send verification even for ASK-mode tabs.
      if (!postTabTick(tabId, entry, { type: "hud:send_tick", ts: now, phase: sendState.phase })) {
        postTabRuntimeTick(tabId, { type: "hud:send_tick", ts: now, phase: sendState.phase });
      }
    } else if (sendState) {
      tabSendStates.delete(tabId);
    }
  }
  // Tabs with an in-flight send but no live keepalive port still get runtime ticks.
  for (const [tabId, sendState] of tabSendStates.entries()) {
    if (sendState && sendState.active && sendState.deadline > now && !activeTabPorts.has(tabId)) {
      postTabRuntimeTick(tabId, { type: "hud:send_tick", ts: now, phase: sendState.phase });
    }
  }
  if (activeTabPorts.size === 0 && tabSendStates.size === 0 && bgTickTimer !== null) {
    clearInterval(bgTickTimer);
    bgTickTimer = null;
    bgTickIntervalMs = BG_TICK_INTERVAL_MS;
  }
}

function syncBackgroundTickLoop() {
  let needsBgTicks = false;
  for (const entry of activeTabPorts.values()) {
    if (entry && entry.autoMode && (entry.hidden || entry.hasConnectedChat)) {
      needsBgTicks = true;
      break;
    }
  }
  const sendsInFlight = hasActiveSendStates();
  const desiredInterval = sendsInFlight ? SEND_TICK_INTERVAL_MS : BG_TICK_INTERVAL_MS;
  const needsTimer = needsBgTicks || sendsInFlight;

  if (needsTimer && (bgTickTimer === null || bgTickIntervalMs !== desiredInterval)) {
    if (bgTickTimer !== null) {
      clearInterval(bgTickTimer);
      bgTickTimer = null;
    }
    bgTickIntervalMs = desiredInterval;
    bgTickTimer = setInterval(driveBackgroundTicks, desiredInterval);
  } else if (!needsTimer && bgTickTimer !== null) {
    clearInterval(bgTickTimer);
    bgTickTimer = null;
    bgTickIntervalMs = BG_TICK_INTERVAL_MS;
  }
}

function preventTabDiscardIfActive(tabId, entry) {
  if (typeof chrome === "undefined" || !chrome.tabs || typeof chrome.tabs.update !== "function") {
    return;
  }
  if (!Number.isFinite(tabId) || tabId < 0 || !entry || !entry.autoMode || (!entry.hasConnectedChat && !entry.hidden)) {
    return;
  }
  try {
    const maybePromise = chrome.tabs.update(tabId, { autoDiscardable: false });
    if (maybePromise && typeof maybePromise.catch === "function") {
      maybePromise.catch(() => {});
    }
  } catch (_) {
    // Ignore if browser restricts autoDiscardable updates.
  }
}

function generateId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `cc-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function normalizeSettings(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const parsedPort = Number.parseInt(src.port, 10);
  const port = Number.isFinite(parsedPort) && parsedPort >= 1 && parsedPort <= 65535
    ? parsedPort
    : DEFAULT_SETTINGS.port;

  const themeRaw = typeof src.theme === "string" ? src.theme.trim() : "";
  const theme = themeRaw === "cloud-sky" ? "cloud-sky" : "liquid-glass";

  const glassRaw = typeof src.glassMode === "string" ? src.glassMode.trim().toLowerCase() : "";
  const glassMode = GLASS_MODES.indexOf(glassRaw) >= 0 ? glassRaw : DEFAULT_SETTINGS.glassMode;

  const modeRaw = typeof src.mode === "string" ? src.mode.trim().toLowerCase() : "";
  const mode = modeRaw === "ask" ? "ask" : "auto";

  const parsedMaxTurns = Number.parseInt(src.maxTurns, 10);
  const maxTurns = Number.isFinite(parsedMaxTurns)
    ? Math.max(1, Math.min(100, parsedMaxTurns))
    : DEFAULT_SETTINGS.maxTurns;

  const autoFold = typeof src.autoFold === "boolean" ? src.autoFold : DEFAULT_SETTINGS.autoFold;
  const followDesktopTheme = typeof src.followDesktopTheme === "boolean" ? src.followDesktopTheme : DEFAULT_SETTINGS.followDesktopTheme;
  const enabled = typeof src.enabled === "boolean" ? src.enabled : DEFAULT_SETTINGS.enabled;
  const parsedVer = Number.parseInt(src.settingsVersion, 10);
  const settingsVersion = Number.isFinite(parsedVer) ? parsedVer : SETTINGS_VERSION;

  return { port, theme, glassMode, mode, maxTurns, autoFold, followDesktopTheme, enabled, settingsVersion };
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

function normalizeAccents(arr) {
  const src = Array.isArray(arr) ? arr : [];
  const out = ["", "", ""];
  for (let i = 0; i < 3; i += 1) {
    out[i] = normalizeHexColor(src[i]);
  }
  return out;
}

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

function getWsUrl(port) {
  return `ws://127.0.0.1:${port}/ws`;
}

function getPublicState() {
  return {
    ok: true,
    connected: bridgeState.connected,
    wsUrl: bridgeState.wsUrl,
    port: bridgeState.port,
    status: bridgeState.status,
    servers: Array.isArray(bridgeState.servers) ? bridgeState.servers : [],
    tools: Array.isArray(bridgeState.tools) ? bridgeState.tools : [],
    skills: Array.isArray(bridgeState.skills) ? bridgeState.skills : [],
    settings: { ...bridgeState.settings },
    appearance: bridgeState.appearance ? { ...bridgeState.appearance } : null,
    hudAccents: bridgeState.hudAccents ? [...bridgeState.hudAccents] : null,
    lastError: bridgeState.lastError || ""
  };
}

function updateBadge(connected) {
  if (typeof chrome === "undefined" || !chrome.action) {
    return;
  }
  try {
    chrome.action.setBadgeText({ text: connected ? "ON" : "OFF" });
    chrome.action.setBadgeBackgroundColor({
      color: connected ? "#10b981" : "#64748b"
    });
    if (typeof chrome.action.setBadgeTextColor === "function") {
      chrome.action.setBadgeTextColor({ color: "#ffffff" });
    }
  } catch (_) {
    // Ignore badge updates if action API is temporarily unavailable.
  }
}

async function broadcastStateUpdate() {
  if (typeof chrome === "undefined") {
    return;
  }
  const payload = {
    type: "bridge:state_update",
    state: getPublicState()
  };

  if (chrome.runtime && typeof chrome.runtime.sendMessage === "function") {
    try {
      const maybePromise = chrome.runtime.sendMessage(payload);
      if (maybePromise && typeof maybePromise.catch === "function") {
        maybePromise.catch(() => {});
      }
    } catch (_) {
      // No popup listening.
    }
  }

  if (chrome.tabs && typeof chrome.tabs.query === "function") {
    try {
      const tabs = await chrome.tabs.query({ url: AI_URL_PATTERNS });
      for (const tab of tabs) {
        if (tab && typeof tab.id === "number") {
          try {
            const p = chrome.tabs.sendMessage(tab.id, payload);
            if (p && typeof p.catch === "function") {
              p.catch(() => {});
            }
          } catch (_) {
            // Content script not mounted in tab.
          }
        }
      }
    } catch (_) {
      // Ignore tab query errors.
    }
  }
}

async function loadSettings() {
  if (settingsLoaded) {
    return bridgeState.settings;
  }
  if (typeof chrome === "undefined" || !chrome.storage || !chrome.storage.local) {
    settingsLoaded = true;
    return bridgeState.settings;
  }
  try {
    const stored = await chrome.storage.local.get([STORAGE_KEY, DESKTOP_APPEARANCE_KEY, HUD_ACCENTS_KEY]);
    const raw = stored ? stored[STORAGE_KEY] : null;
    let merged = normalizeSettings(raw);
    const storedVer = raw && typeof raw === "object" ? Number.parseInt(raw.settingsVersion, 10) : 0;
    if (!Number.isFinite(storedVer) || storedVer < SETTINGS_VERSION) {
      const upgradedMaxTurns = merged.maxTurns <= 12 ? DEFAULT_SETTINGS.maxTurns : merged.maxTurns;
      merged = { ...merged, mode: "auto", maxTurns: upgradedMaxTurns, settingsVersion: SETTINGS_VERSION };
      await chrome.storage.local.set({ [STORAGE_KEY]: merged }).catch(() => {});
    }
    bridgeState.settings = merged;
    bridgeState.port = merged.port;
    bridgeState.wsUrl = getWsUrl(merged.port);
    if (stored && stored[DESKTOP_APPEARANCE_KEY]) {
      const appearance = normalizeDesktopAppearance(stored[DESKTOP_APPEARANCE_KEY]);
      if (appearance.theme || appearance.glassMode) {
        bridgeState.appearance = appearance;
      }
    }
    if (stored && Array.isArray(stored[HUD_ACCENTS_KEY])) {
      bridgeState.hudAccents = normalizeAccents(stored[HUD_ACCENTS_KEY]);
    }
  } catch (err) {
    bridgeState.lastError = err && err.message ? err.message : String(err);
  }
  settingsLoaded = true;
  return bridgeState.settings;
}

async function persistSettings(nextSettings) {
  const normalized = normalizeSettings(nextSettings);
  bridgeState.settings = normalized;
  bridgeState.port = normalized.port;
  bridgeState.wsUrl = getWsUrl(normalized.port);
  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
    await chrome.storage.local.set({ [STORAGE_KEY]: normalized });
  }
  return normalized;
}

async function persistHudAccents(accents) {
  const normalized = normalizeAccents(accents);
  bridgeState.hudAccents = normalized;
  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
    await chrome.storage.local.set({ [HUD_ACCENTS_KEY]: normalized }).catch(() => {});
  }
  return normalized;
}

async function applyDesktopAppearance(raw, options = {}) {
  const appearance = normalizeDesktopAppearance(raw);
  if (!appearance.theme && !appearance.glassMode && !options.force) {
    return bridgeState.appearance;
  }
  bridgeState.appearance = appearance;
  if (bridgeState.settings.followDesktopTheme && typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
    await chrome.storage.local.set({ [DESKTOP_APPEARANCE_KEY]: appearance }).catch(() => {});
  }
  if (options.broadcast) {
    await broadcastStateUpdate();
  }
  return appearance;
}

function clearReconnectTimer() {
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function stopHeartbeat() {
  if (heartbeatTimer !== null) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

function startHeartbeat() {
  stopHeartbeat();
  heartbeatTimer = setInterval(() => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      sendRpc("ping", {}, 5000).catch(() => {});
    }
  }, HEARTBEAT_INTERVAL_MS);
}

function rejectAllPending(reason) {
  for (const [id, entry] of pendingRequests.entries()) {
    clearTimeout(entry.timer);
    pendingRequests.delete(id);
    entry.reject(new Error(reason));
  }
}

function scheduleReconnect() {
  clearReconnectTimer();
  if (!bridgeState.settings.enabled) {
    return;
  }
  const delay = BACKOFF_SCHEDULE_MS[Math.min(backoffIndex, BACKOFF_SCHEDULE_MS.length - 1)];
  backoffIndex = Math.min(backoffIndex + 1, BACKOFF_SCHEDULE_MS.length - 1);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectWebSocket().catch(() => {});
  }, delay);
}

function closeCurrentSocket(reason = "Reconnecting bridge socket") {
  clearReconnectTimer();
  stopHeartbeat();
  socketEpoch += 1;
  const active = ws;
  ws = null;
  bridgeState.connected = false;
  bridgeState.connecting = false;
  rejectAllPending(reason);
  if (active) {
    try {
      active.onopen = null;
      active.onmessage = null;
      active.onerror = null;
      active.onclose = null;
      if (active.readyState === WebSocket.OPEN || active.readyState === WebSocket.CONNECTING) {
        active.close(1000, "client reset");
      }
    } catch (_) {
      // Ignore close failures.
    }
  }
  updateBadge(false);
}

async function refreshBridgeData() {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    return;
  }
  lastRefreshAt = Date.now();
  const tasks = [
    sendRpc("status", {}).then((res) => {
      if (res.ok && res.data && typeof res.data === "object") {
        bridgeState.status = res.data;
      }
    }).catch(() => {}),
    sendRpc("servers/list", {}).then((res) => {
      if (res.ok && Array.isArray(res.data)) {
        bridgeState.servers = res.data;
      }
    }).catch(() => {}),
    sendRpc("tools/list", {}).then((res) => {
      if (res.ok && Array.isArray(res.data)) {
        bridgeState.tools = res.data;
      }
    }).catch(() => {}),
    sendRpc("skills/list", {}).then((res) => {
      if (res.ok && Array.isArray(res.data)) {
        bridgeState.skills = res.data;
      }
    }).catch(() => {})
  ];
  await Promise.allSettled(tasks);
  await broadcastStateUpdate();
}

async function pullDesktopAppearance() {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    return;
  }
  if (Date.now() - lastAppearancePullAt < APPEARANCE_PULL_INTERVAL_MS) {
    return;
  }
  lastAppearancePullAt = Date.now();
  try {
    const res = await sendRpc("config/appearance", {});
    if (res.ok && res.data && typeof res.data === "object") {
      await applyDesktopAppearance(res.data, { broadcast: true });
    }
  } catch (_) {
    // Desktop build may not expose config/appearance yet; ignore silently.
  }
}

function connectWebSocket() {
  if (!bridgeState.settings.enabled) {
    closeCurrentSocket("Bridge connection disabled in settings");
    bridgeState.lastError = "Bridge disabled in settings";
    broadcastStateUpdate();
    return Promise.resolve({ ok: false, connected: false, lastError: bridgeState.lastError });
  }

  if (ws && ws.readyState === WebSocket.OPEN) {
    return Promise.resolve({ ok: true, connected: true, lastError: "" });
  }

  if (ws && ws.readyState === WebSocket.CONNECTING && bridgeState.connecting) {
    return new Promise((resolve) => {
      const check = setTimeout(() => {
        resolve({
          ok: bridgeState.connected,
          connected: bridgeState.connected,
          lastError: bridgeState.lastError
        });
      }, 2500);
      if (ws) {
        const prevOpen = ws.onopen;
        const prevClose = ws.onclose;
        ws.addEventListener("open", () => {
          clearTimeout(check);
          resolve({ ok: true, connected: true, lastError: "" });
        }, { once: true });
        ws.addEventListener("close", () => {
          clearTimeout(check);
          resolve({ ok: false, connected: false, lastError: bridgeState.lastError });
        }, { once: true });
        void prevOpen;
        void prevClose;
      }
    });
  }

  clearReconnectTimer();
  const epoch = ++socketEpoch;
  const url = getWsUrl(bridgeState.settings.port);
  bridgeState.port = bridgeState.settings.port;
  bridgeState.wsUrl = url;
  bridgeState.connecting = true;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok, errMsg = "") => {
      if (!settled) {
        settled = true;
        resolve({ ok, connected: ok, lastError: errMsg });
      }
    };

    let socket;
    try {
      socket = new WebSocket(url);
    } catch (err) {
      const msg = err && err.message ? err.message : String(err);
      bridgeState.connecting = false;
      bridgeState.connected = false;
      bridgeState.lastError = msg;
      updateBadge(false);
      scheduleReconnect();
      broadcastStateUpdate();
      finish(false, msg);
      return;
    }

    ws = socket;

    const openTimeout = setTimeout(() => {
      if (!settled && socket.readyState === WebSocket.CONNECTING) {
        bridgeState.lastError = `Connection to ${url} timed out`;
        finish(false, bridgeState.lastError);
      }
    }, 3500);

    socket.onopen = () => {
      if (epoch !== socketEpoch) {
        return;
      }
      clearTimeout(openTimeout);
      backoffIndex = 0;
      bridgeState.connecting = false;
      bridgeState.connected = true;
      bridgeState.lastError = "";
      updateBadge(true);
      startHeartbeat();
      sendRpc("ping", {}, 5000).catch(() => {});
      refreshBridgeData()
        .then(() => pullDesktopAppearance())
        .catch(() => {});
      finish(true, "");
    };

    socket.onmessage = (event) => {
      if (epoch !== socketEpoch) {
        return;
      }
      handleSocketMessage(event.data);
    };

    socket.onerror = () => {
      if (epoch !== socketEpoch) {
        return;
      }
      if (!bridgeState.connected) {
        bridgeState.lastError = `Unable to reach CloudCode bridge at ${url}`;
      }
    };

    socket.onclose = (event) => {
      if (epoch !== socketEpoch) {
        return;
      }
      clearTimeout(openTimeout);
      stopHeartbeat();
      ws = null;
      const wasConnected = bridgeState.connected;
      bridgeState.connecting = false;
      bridgeState.connected = false;
      if (!bridgeState.lastError) {
        bridgeState.lastError = event && event.reason
          ? event.reason
          : wasConnected
            ? "Bridge connection closed"
            : `Bridge offline on port ${bridgeState.port}`;
      }
      updateBadge(false);
      rejectAllPending(bridgeState.lastError);
      scheduleReconnect();
      broadcastStateUpdate();
      finish(false, bridgeState.lastError);
    };
  });
}

function handleSocketMessage(rawData) {
  let msg;
  try {
    msg = JSON.parse(typeof rawData === "string" ? rawData : String(rawData));
  } catch (_) {
    return;
  }
  if (!msg || typeof msg !== "object") {
    return;
  }

  const reqId = msg.id !== undefined && msg.id !== null ? String(msg.id) : "";
  if (reqId && pendingRequests.has(reqId)) {
    const entry = pendingRequests.get(reqId);
    pendingRequests.delete(reqId);
    clearTimeout(entry.timer);
    entry.resolve({
      ok: Boolean(msg.ok),
      type: msg.type || "",
      data: msg.data !== undefined ? msg.data : null,
      error: msg.error || ""
    });
    return;
  }

  if (msg.type === "status" && msg.ok && msg.data) {
    bridgeState.status = msg.data;
    broadcastStateUpdate();
    return;
  }

  // Unsolicited CloudConnect pushes from the desktop app.
  if (msg.type === "cloudconnect:remote_prompt" && msg.data && typeof msg.data === "object") {
    handleRemotePromptPush(msg.data).catch(() => {});
    return;
  }
  if (msg.type === "cloudconnect:approval" && msg.data && typeof msg.data === "object") {
    forwardRemoteApproval(msg.data);
    return;
  }
  if (msg.type === "cloudconnect:theme" && msg.data && typeof msg.data === "object") {
    applyDesktopAppearance(msg.data, { broadcast: true, force: true }).catch(() => {});
    return;
  }
  if (msg.type === "cloudconnect:undo" && msg.data && typeof msg.data === "object") {
    forwardRemoteUndo(msg.data);
    return;
  }
}

function buildWireRequest(id, method, params) {
  const cleanMethod = String(method || "").trim();
  const payload = { id, type: cleanMethod };
  if (params && typeof params === "object") {
    payload.params = params;
    if (typeof params.server === "string" && params.server.trim()) {
      payload.server = params.server.trim();
    }
    if (typeof params.tool === "string" && params.tool.trim()) {
      payload.tool = params.tool.trim();
    }
    if (typeof params.name === "string" && params.name.trim()) {
      payload.name = params.name.trim();
    }
    if (params.arguments !== undefined) {
      payload.arguments = params.arguments;
    }
    if (typeof params.filename === "string" && params.filename.trim()) {
      payload.filename = params.filename.trim();
    }
  }
  return payload;
}

function sendRpc(method, params = {}, timeoutMs = DEFAULT_RPC_TIMEOUT_MS) {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    return Promise.resolve({
      ok: false,
      type: String(method || ""),
      data: null,
      error: bridgeState.lastError || `Not connected to ${bridgeState.wsUrl}`
    });
  }

  const id = generateId();
  const wire = buildWireRequest(id, method, params);

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingRequests.delete(id);
      resolve({
        ok: false,
        type: wire.type,
        data: null,
        error: `RPC '${wire.type}' timed out after ${timeoutMs}ms`
      });
    }, timeoutMs);

    pendingRequests.set(id, {
      timer,
      resolve,
      reject: (err) => {
        resolve({
          ok: false,
          type: wire.type,
          data: null,
          error: err && err.message ? err.message : String(err)
        });
      }
    });

    try {
      ws.send(JSON.stringify(wire));
    } catch (err) {
      clearTimeout(timer);
      pendingRequests.delete(id);
      resolve({
        ok: false,
        type: wire.type,
        data: null,
        error: err && err.message ? err.message : String(err)
      });
    }
  });
}

// =========================================================================
// CloudConnect (W2/W6) - remote prompt routing, approvals, undo, receipts
// =========================================================================
function sendPromptReceipt(params) {
  sendRpc("cloudconnect/prompt_receipt", params, 8000).catch(() => {});
}

function armRemoteReceiptTimeout(receiptKey, device) {
  if (!receiptKey) {
    return;
  }
  disarmRemoteReceiptTimeout(receiptKey);
  const timer = setTimeout(() => {
    pendingRemoteReceipts.delete(receiptKey);
    sendPromptReceipt({
      ok: false,
      detail: "Delivery confirmation timed out",
      device
    });
  }, REMOTE_RECEIPT_TIMEOUT_MS);
  pendingRemoteReceipts.set(receiptKey, { timer, device });
}

function disarmRemoteReceiptTimeout(receiptKey) {
  const entry = pendingRemoteReceipts.get(receiptKey);
  if (entry) {
    clearTimeout(entry.timer);
    pendingRemoteReceipts.delete(receiptKey);
  }
}

async function queryAiTabs() {
  if (typeof chrome === "undefined" || !chrome.tabs || typeof chrome.tabs.query !== "function") {
    return [];
  }
  try {
    const tabs = await chrome.tabs.query({ url: AI_URL_PATTERNS });
    return Array.isArray(tabs) ? tabs.filter((t) => t && Number.isFinite(t.id)) : [];
  } catch (_) {
    return [];
  }
}

function tabMatchesAiUrl(url) {
  if (typeof url !== "string" || !url.startsWith("http")) {
    return false;
  }
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return AI_URL_PATTERNS.some((pattern) => {
      const hostPat = pattern.split("/")[2] || "";
      if (!hostPat) {
        return false;
      }
      if (hostPat.startsWith("*.")) {
        const bare = hostPat.slice(2);
        return hostname === bare || hostname.endsWith(`.${bare}`);
      }
      return hostname === hostPat;
    });
  } catch (_) {
    return false;
  }
}

/**
 * Pure preference order shared with core/snippets.js pickBestRemotePromptTabId:
 * last active chat tab, then hasConnectedChat, then active, then first AI tab.
 */
function pickBestRemotePromptTabId(candidates, preferredTabId) {
  const list = Array.isArray(candidates) ? candidates : [];
  if (list.length === 0) {
    return null;
  }
  const prefId = Number.isFinite(Number(preferredTabId)) ? Number(preferredTabId) : null;
  const preferred = list.find((c) => c && Number(c.id) === prefId);
  if (preferred) {
    return Number(preferred.id);
  }
  const connected = list.find((c) => c && c.hasConnectedChat);
  if (connected) {
    return Number(connected.id);
  }
  const active = list.find((c) => c && c.active);
  if (active) {
    return Number(active.id);
  }
  return Number(list[0].id);
}

async function resolveRemotePromptTabId() {
  const tabs = await queryAiTabs();
  const portInfo = (tabId) => {
    const entry = activeTabPorts.get(tabId);
    return entry ? Boolean(entry.hasConnectedChat) : false;
  };
  const candidates = tabs.map((t) => ({
    id: t.id,
    url: t.url || "",
    active: Boolean(t.active),
    hasConnectedChat: portInfo(t.id)
  }));
  return pickBestRemotePromptTabId(candidates, lastActiveChatTabId);
}

async function sendTabMessageSafe(tabId, message) {
  if (typeof chrome === "undefined" || !chrome.tabs || typeof chrome.tabs.sendMessage !== "function") {
    return { ok: false, error: "tabs API unavailable" };
  }
  return await new Promise((resolve) => {
    try {
      chrome.tabs.sendMessage(tabId, message, (res) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message || "Receiving end does not exist" });
          return;
        }
        resolve(res || { ok: false, error: "No response from HUD" });
      });
    } catch (err) {
      resolve({ ok: false, error: err && err.message ? err.message : String(err) });
    }
  });
}

async function handleRemotePromptPush(data) {
  const text = typeof data.text === "string" ? data.text : "";
  const device = typeof data.device === "string" ? data.device : "";
  if (!text.trim()) {
    sendPromptReceipt({ ok: false, detail: "Empty remote prompt", device });
    return;
  }

  const tabId = await resolveRemotePromptTabId();
  if (tabId == null) {
    sendPromptReceipt({ ok: false, detail: "No connected chat tab", device });
    return;
  }

  const existing = activeTabPorts.get(tabId);
  if (!existing || !existing.hasConnectedChat) {
    // Try to revive a HUD in a matching tab that lost its content script.
    const ensured = await ensureContentScriptInTab(tabId);
    if (!ensured || !ensured.ok) {
      sendPromptReceipt({ ok: false, detail: "No connected chat tab", device });
      return;
    }
  }

  const receiptKey = `rpr-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  armRemoteReceiptTimeout(receiptKey, device);
  const res = await sendTabMessageSafe(tabId, {
    type: "hud:remote_prompt",
    text,
    device,
    receiptKey
  });
  if (!res || !res.ok) {
    disarmRemoteReceiptTimeout(receiptKey);
    sendPromptReceipt({
      ok: false,
      detail: (res && res.error) || "Remote prompt injection failed",
      device
    });
  }
}

async function forwardRemoteApproval(data) {
  const id = String(data.id || "");
  const action = String(data.action || "");
  if (!id || (action !== "run" && action !== "skip")) {
    return;
  }
  const tabs = await queryAiTabs();
  for (const tab of tabs) {
    const res = await sendTabMessageSafe(tab.id, { type: "hud:remote_approval", id, action });
    void res;
  }
}

async function forwardRemoteUndo(data) {
  const reason = typeof data.reason === "string" ? data.reason : "";
  const tabs = await queryAiTabs();
  for (const tab of tabs) {
    const res = await sendTabMessageSafe(tab.id, { type: "hud:remote_undo", reason });
    void res;
  }
}

function scheduleCloudConnectAnnounce(pending) {
  if (announceTimer !== null) {
    clearTimeout(announceTimer);
    announceTimer = null;
  }
  announceTimer = setTimeout(() => {
    announceTimer = null;
    sendRpc("cloudconnect/announce", { pending }, 8000).catch(() => {});
  }, ANNOUNCE_DEBOUNCE_MS);
}

function stripDataUrlPrefix(b64) {
  const s = String(b64 || "").trim();
  const match = /^data:([^;]+);base64,(.+)$/i.exec(s);
  return match ? { data: match[2].trim(), mimeType: match[1].trim() } : { data: s, mimeType: "" };
}

function normalizeMcpCallOutput(rawData, fallbackServer, fallbackTool, fallbackDurationMs) {
  const callRes = rawData && typeof rawData === "object" ? rawData : {};
  const server = typeof callRes.server === "string" && callRes.server ? callRes.server : fallbackServer;
  const tool = typeof callRes.tool === "string" && callRes.tool ? callRes.tool : fallbackTool;
  const durationMs = Number.isFinite(callRes.durationMs) ? callRes.durationMs : fallbackDurationMs;
  const output = callRes.output !== undefined ? callRes.output : rawData;

  const textParts = [];
  const images = [];
  let isError = Boolean(callRes.error) || callRes.ok === false;
  let errorMsg = typeof callRes.error === "string" ? callRes.error : "";

  if (output && typeof output === "object" && !Array.isArray(output)) {
    if (output.isError === true) {
      isError = true;
    }
    if (Array.isArray(output.content)) {
      for (const item of output.content) {
        if (!item || typeof item !== "object") {
          continue;
        }
        if (item.type === "text" && typeof item.text === "string") {
          textParts.push(item.text);
        } else if (item.type === "image" && typeof item.data === "string") {
          const stripped = stripDataUrlPrefix(item.data);
          if (stripped.data) {
            images.push({
              data: stripped.data,
              mimeType: item.mimeType || stripped.mimeType || "image/png"
            });
          }
        } else if (
          item.type === "resource" &&
          item.resource &&
          typeof item.resource.blob === "string" &&
          typeof item.resource.mimeType === "string" &&
          item.resource.mimeType.startsWith("image/")
        ) {
          const stripped = stripDataUrlPrefix(item.resource.blob);
          if (stripped.data) {
            images.push({
              data: stripped.data,
              mimeType: item.resource.mimeType
            });
          }
        } else if (item.type === "resource" && item.resource && typeof item.resource.text === "string") {
          textParts.push(item.resource.text);
        }
      }
    } else if (typeof output.text === "string") {
      textParts.push(output.text);
    } else if (Object.keys(output).length > 0 && callRes.output !== undefined) {
      try {
        textParts.push(JSON.stringify(output, null, 2));
      } catch (_) {
        textParts.push(String(output));
      }
    }
  } else if (typeof output === "string" && output.trim()) {
    textParts.push(output);
  }

  const text = textParts.join("\n").trim();
  if (isError && !errorMsg) {
    errorMsg = text || "Tool execution failed";
  }

  return {
    ok: !isError,
    server: server || "",
    tool: tool || "",
    durationMs,
    text,
    images,
    raw: rawData ?? null,
    error: isError ? errorMsg : ""
  };
}

let cachedRobloxStudioId = "";
let cachedRobloxStudioIdAt = 0;
const STUDIO_ID_CACHE_TTL_MS = 30000;

function extractFirstStudioId(normalizedResult) {
  if (!normalizedResult || !normalizedResult.text) {
    return "";
  }
  try {
    const parsed = JSON.parse(normalizedResult.text);
    const list = Array.isArray(parsed?.studios)
      ? parsed.studios
      : Array.isArray(parsed)
        ? parsed
        : [];
    for (const item of list) {
      if (item && typeof item.id === "string" && item.id.trim()) {
        return item.id.trim();
      }
    }
  } catch (_) {
    const m = /"id"\s*:\s*"([a-f0-9-]{8,})"/i.exec(normalizedResult.text);
    if (m && m[1]) {
      return m[1];
    }
  }
  return "";
}

async function resolveDefaultRobloxStudioId(serverName, forceRefresh = false) {
  if (!forceRefresh && cachedRobloxStudioId && Date.now() - cachedRobloxStudioIdAt < STUDIO_ID_CACHE_TTL_MS) {
    return cachedRobloxStudioId;
  }
  const tools = Array.isArray(bridgeState.tools) ? bridgeState.tools : [];
  const listTool = tools.find((t) => t && t.name === "list_roblox_studios" && (!serverName || t.server === serverName));
  if (!listTool) {
    return "";
  }
  const rpcRes = await sendRpc(
    "tools/call",
    {
      server: listTool.server || serverName || "",
      tool: "list_roblox_studios",
      arguments: {}
    },
    12000
  );
  if (!rpcRes || !rpcRes.ok) {
    return "";
  }
  const norm = normalizeMcpCallOutput(rpcRes.data, listTool.server || serverName || "", "list_roblox_studios", 0);
  const found = extractFirstStudioId(norm);
  if (found) {
    cachedRobloxStudioId = found;
    cachedRobloxStudioIdAt = Date.now();
  }
  return found;
}

function resolveToolTarget(requestedServer, requestedTool, requestedArgs) {
  let server = typeof requestedServer === "string" ? requestedServer.trim() : "";
  let tool = typeof requestedTool === "string" ? requestedTool.trim() : "";
  let args = requestedArgs && typeof requestedArgs === "object" && !Array.isArray(requestedArgs)
    ? { ...requestedArgs }
    : {};

  const tools = Array.isArray(bridgeState.tools) ? bridgeState.tools : [];
  let matched = tools.find((t) =>
    t && t.name === tool && (!server || t.server === server)
  );

  // Fallback alias between execute_luau and run_code when StudioMCP uses run_code.
  if (!matched && tool === "execute_luau") {
    const runCodeTool = tools.find((t) =>
      t && t.name === "run_code" && (!server || t.server === server)
    );
    if (runCodeTool) {
      matched = runCodeTool;
      tool = "run_code";
      const props = runCodeTool.inputSchema && runCodeTool.inputSchema.properties;
      if (props && props.command && !props.code && typeof args.code === "string" && args.command === undefined) {
        args.command = args.code;
        delete args.code;
      }
    }
  }

  // Normalize common code argument aliases for execute_luau / run_code
  const props = matched && matched.inputSchema && matched.inputSchema.properties;
  if (props && props.code && typeof args.code !== "string") {
    for (const alias of ["script", "luau", "lua", "source", "command"]) {
      if (typeof args[alias] === "string" && args[alias].trim()) {
        args.code = args[alias];
        delete args[alias];
        break;
      }
    }
  }

  // Auto-default datamodel_type="Edit" when required (e.g. StudioMCP execute_luau)
  const required = Array.isArray(matched && matched.inputSchema && matched.inputSchema.required)
    ? matched.inputSchema.required
    : [];
  if ((required.includes("datamodel_type") || (props && props.datamodel_type && tool === "execute_luau")) && !args.datamodel_type) {
    args.datamodel_type = "Edit";
  }

  if (!server && matched && matched.server) {
    server = matched.server;
  }

  const needsStudioId =
    tool !== "list_roblox_studios" &&
    (required.includes("studio_id") || Boolean(props && props.studio_id));

  return { server, tool, args, needsStudioId };
}

async function handleCallTool(msg) {
  const started = Date.now();
  const rawTool = typeof msg.tool === "string" ? msg.tool.trim() : "";
  const rawServer = typeof msg.server === "string" ? msg.server.trim() : "";

  if (!rawTool) {
    return {
      ok: false,
      server: rawServer,
      tool: "",
      durationMs: 0,
      text: "",
      images: [],
      raw: null,
      error: "Tool name is required"
    };
  }

  if (!ws || ws.readyState !== WebSocket.OPEN) {
    const conn = await connectWebSocket();
    if (!conn.ok) {
      return {
        ok: false,
        server: rawServer,
        tool: rawTool,
        durationMs: Date.now() - started,
        text: "",
        images: [],
        raw: null,
        error: conn.lastError || `Not connected to ${bridgeState.wsUrl}`
      };
    }
  }

  const target = resolveToolTarget(rawServer, rawTool, msg.arguments);
  let autoFilledStudioId = false;
  if (target.needsStudioId && (!target.args.studio_id || typeof target.args.studio_id !== "string" || !target.args.studio_id.trim())) {
    const studioId = await resolveDefaultRobloxStudioId(target.server, false);
    if (studioId) {
      target.args.studio_id = studioId;
      autoFilledStudioId = true;
    }
  }

  const invoke = () =>
    sendRpc(
      "tools/call",
      {
        server: target.server,
        tool: target.tool,
        arguments: target.args
      },
      TOOL_CALL_TIMEOUT_MS
    );

  let rpcRes = await invoke();
  let elapsed = Date.now() - started;

  // If a cached studio_id went stale (user closed/reopened Studio), refresh once and retry transparently
  if (autoFilledStudioId && rpcRes) {
    const tempNorm = normalizeMcpCallOutput(rpcRes.data, target.server, target.tool, elapsed);
    const errText = `${rpcRes.error || ""} ${tempNorm.error || ""} ${tempNorm.text || ""}`;
    if (!tempNorm.ok && /studio_id.*not connected|unknown studio/i.test(errText)) {
      cachedRobloxStudioId = "";
      const freshId = await resolveDefaultRobloxStudioId(target.server, true);
      if (freshId && freshId !== target.args.studio_id) {
        target.args.studio_id = freshId;
        rpcRes = await invoke();
        elapsed = Date.now() - started;
      }
    }
  }

  if (!rpcRes.ok && !rpcRes.data) {
    return {
      ok: false,
      server: target.server,
      tool: target.tool,
      durationMs: elapsed,
      text: "",
      images: [],
      raw: rpcRes.data ?? null,
      error: rpcRes.error || "Tool call failed"
    };
  }

  const normalized = normalizeMcpCallOutput(rpcRes.data, target.server, target.tool, elapsed);
  if (!rpcRes.ok && normalized.ok) {
    normalized.ok = false;
    normalized.error = rpcRes.error || "Tool call failed";
  }
  return normalized;
}

async function ensureContentScriptInTab(tabId) {
  if (typeof chrome === "undefined" || typeof tabId !== "number") {
    return { ok: false, error: "Invalid tab" };
  }
  if (!chrome.scripting || typeof chrome.scripting.executeScript !== "function") {
    return { ok: false, error: "Scripting API unavailable" };
  }
  try {
    const ping = await chrome.tabs.sendMessage(tabId, { type: "hud:ping" });
    if (ping && ping.ok) {
      return { ok: true, alreadyActive: true };
    }
  } catch (_) {
    // Content script not mounted yet or stale from a previous extension reload.
  }
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: CONTENT_SCRIPT_FILES
    });
    return { ok: true, injected: true };
  } catch (err) {
    return {
      ok: false,
      error: err && err.message ? err.message : "Failed to inject CloudCode HUD into tab"
    };
  }
}

async function reinjectAllOpenAiTabs() {
  if (
    typeof chrome === "undefined" ||
    !chrome.tabs ||
    typeof chrome.tabs.query !== "function" ||
    !chrome.scripting ||
    typeof chrome.scripting.executeScript !== "function"
  ) {
    return;
  }
  try {
    const tabs = await chrome.tabs.query({ url: AI_URL_PATTERNS });
    for (const tab of tabs) {
      if (tab && typeof tab.id === "number") {
        try {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: CONTENT_SCRIPT_FILES
          });
        } catch (_) {
          // Skip tabs Chrome forbids injecting into.
        }
      }
    }
  } catch (_) {
    // Ignore tab query errors.
  }
}

async function ensureInitialized() {
  if (!initPromise) {
    initPromise = (async () => {
      await loadSettings();
      updateBadge(bridgeState.connected);
      if (typeof chrome !== "undefined" && chrome.alarms) {
        try {
          chrome.alarms.create(KEEPALIVE_ALARM, { periodInMinutes: 0.5 });
        } catch (_) {
          try {
            chrome.alarms.create(KEEPALIVE_ALARM, { periodInMinutes: 1 });
          } catch (__) {
            // Ignore alarm registration failures in non-extension harnesses.
          }
        }
      }
      if (bridgeState.settings.enabled && (!ws || ws.readyState === WebSocket.CLOSED)) {
        connectWebSocket().catch(() => {});
      }
    })();
  }
  return initPromise;
}

async function handleRuntimeMessage(msg, sender) {
  await ensureInitialized();
  if (!msg || typeof msg !== "object") {
    return { ok: false, error: "Invalid message payload" };
  }

  const senderTabId = sender && sender.tab && typeof sender.tab.id === "number" ? sender.tab.id : null;

  switch (msg.type) {
    case "bridge:get_state": {
      if (bridgeState.settings.enabled && !bridgeState.connected && !bridgeState.connecting) {
        connectWebSocket().catch(() => {});
      } else if (bridgeState.connected && Date.now() - lastRefreshAt > 5000) {
        refreshBridgeData()
          .then(() => pullDesktopAppearance())
          .catch(() => {});
      }
      return getPublicState();
    }

    case "bridge:reconnect": {
      closeCurrentSocket("Manual reconnect requested");
      backoffIndex = 0;
      const result = await connectWebSocket();
      return {
        ok: result.ok,
        connected: result.connected,
        lastError: result.lastError || ""
      };
    }

    case "bridge:save_settings": {
      const prevPort = bridgeState.settings.port;
      const prevEnabled = bridgeState.settings.enabled;
      const merged = await persistSettings({
        ...bridgeState.settings,
        ...(msg.settings && typeof msg.settings === "object" ? msg.settings : {})
      });
      if (merged.port !== prevPort || merged.enabled !== prevEnabled) {
        closeCurrentSocket("Bridge settings updated");
        backoffIndex = 0;
        if (merged.enabled) {
          connectWebSocket().catch(() => {});
        } else {
          bridgeState.lastError = "Bridge disabled in settings";
        }
      }
      await broadcastStateUpdate();
      return { ok: true, settings: { ...merged } };
    }

    case "bridge:rpc": {
      const method = typeof msg.method === "string" ? msg.method.trim() : "";
      if (!method) {
        return { ok: false, type: "error", data: null, error: "RPC method is required" };
      }
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        await connectWebSocket();
      }
      const timeout = method === "tools/call" ? TOOL_CALL_TIMEOUT_MS : DEFAULT_RPC_TIMEOUT_MS;
      const res = await sendRpc(method, msg.params || {}, timeout);
      if (res.ok) {
        if (method === "status" && res.data) {
          bridgeState.status = res.data;
        } else if (method === "servers/list" && Array.isArray(res.data)) {
          bridgeState.servers = res.data;
        } else if (method === "tools/list" && Array.isArray(res.data)) {
          bridgeState.tools = res.data;
        } else if (method === "skills/list" && Array.isArray(res.data)) {
          bridgeState.skills = res.data;
        }
      }
      return res;
    }

    case "bridge:call_tool": {
      return handleCallTool(msg);
    }

    case "bridge:ensure_tab_hud": {
      return ensureContentScriptInTab(msg.tabId);
    }

    case "bridge:sleep": {
      const rawMs = Number(msg.ms);
      const delayMs = Number.isFinite(rawMs) ? Math.max(0, Math.min(60000, rawMs)) : 0;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      return { ok: true, waitedMs: delayMs };
    }

    case "bridge:send_watchdog": {
      registerSendWatchdog(senderTabId, Number(msg.deadlineMs), msg.phase);
      return { ok: true, active: Boolean(senderTabId) };
    }

    case "bridge:send_watchdog_clear": {
      clearSendWatchdog(senderTabId);
      return { ok: true };
    }

    case "bridge:cloudconnect_receipt": {
      const receiptKey = typeof msg.receiptKey === "string" ? msg.receiptKey : "";
      if (receiptKey) {
        disarmRemoteReceiptTimeout(receiptKey);
      }
      sendPromptReceipt({
        ok: Boolean(msg.ok),
        detail: typeof msg.detail === "string" ? msg.detail : "",
        device: typeof msg.device === "string" ? msg.device : ""
      });
      return { ok: true };
    }

    case "bridge:cloudconnect_announce": {
      scheduleCloudConnectAnnounce(msg.pending);
      return { ok: true };
    }

    case "bridge:save_hud_accents": {
      const accents = await persistHudAccents(msg.accents);
      await broadcastStateUpdate();
      return { ok: true, accents };
    }

    default:
      return { ok: false, error: `Unknown message type: ${String(msg.type || "")}` };
  }
}

if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onConnect) {
  chrome.runtime.onConnect.addListener((port) => {
    if (!port || port.name !== BG_PORT_NAME) {
      return;
    }
    const tabId = port.sender && port.sender.tab && typeof port.sender.tab.id === "number"
      ? port.sender.tab.id
      : -Math.floor(Math.random() * 1e9);
    const entry = {
      port,
      hidden: false,
      autoMode: bridgeState.settings.mode === "auto",
      hasConnectedChat: false,
      isExecuting: false
    };
    activeTabPorts.set(tabId, entry);
    syncBackgroundTickLoop();

    port.onMessage.addListener((msg) => {
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "tab:status") {
        entry.hidden = Boolean(msg.hidden);
        entry.autoMode = Boolean(msg.autoMode);
        entry.hasConnectedChat = Boolean(msg.hasConnectedChat);
        entry.isExecuting = Boolean(msg.isExecuting);
        if (entry.hasConnectedChat && tabId >= 0) {
          lastActiveChatTabId = tabId;
        }
        preventTabDiscardIfActive(tabId, entry);
        syncBackgroundTickLoop();
        return;
      }
      // Watchdog heartbeats also travel over the keepalive port so they
      // survive service-worker restarts without a runtime round-trip.
      if (msg.type === "bridge:send_watchdog") {
        registerSendWatchdog(tabId >= 0 ? tabId : null, Number(msg.deadlineMs), msg.phase);
        return;
      }
      if (msg.type === "bridge:send_watchdog_clear") {
        clearSendWatchdog(tabId);
      }
    });

    port.onDisconnect.addListener(() => {
      const cur = activeTabPorts.get(tabId);
      if (cur && cur.port === port) {
        activeTabPorts.delete(tabId);
      }
      if (tabId >= 0 && lastActiveChatTabId === tabId) {
        lastActiveChatTabId = null;
      }
      syncBackgroundTickLoop();
    });
  });
}

if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || typeof message.type !== "string" || !message.type.startsWith("bridge:")) {
      return false;
    }
    handleRuntimeMessage(message, sender)
      .then((res) => sendResponse(res))
      .catch((err) => {
        sendResponse({
          ok: false,
          error: err && err.message ? err.message : String(err)
        });
      });
    return true;
  });
}

if (typeof chrome !== "undefined" && chrome.alarms && chrome.alarms.onAlarm) {
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (!alarm || alarm.name !== KEEPALIVE_ALARM) {
      return;
    }
    ensureInitialized()
      .then(() => {
        if (!bridgeState.settings.enabled) {
          return;
        }
        if (!ws || ws.readyState === WebSocket.CLOSED) {
          connectWebSocket().catch(() => {});
        } else if (ws.readyState === WebSocket.OPEN) {
          sendRpc("ping", {}, 5000).catch(() => {});
          pullDesktopAppearance().catch(() => {});
        }
        const now = Date.now();
        for (const [tabId, entry] of activeTabPorts.entries()) {
          if (entry && entry.port && entry.autoMode) {
            postTabTick(tabId, entry, { type: "bridge:bg_tick", ts: now });
          }
          const sendState = tabSendStates.get(tabId);
          if (sendState && sendState.active && sendState.deadline > now) {
            // Re-post send ticks after a service-worker restart so in-flight
            // verification loops (re-registered by content heartbeats) resume.
            if (!postTabTick(tabId, entry, { type: "hud:send_tick", ts: now, phase: sendState.phase })) {
              postTabRuntimeTick(tabId, { type: "hud:send_tick", ts: now, phase: sendState.phase });
            }
          }
        }
        syncBackgroundTickLoop();
      })
      .catch(() => {});
  });
}

if (typeof chrome !== "undefined" && chrome.tabs && chrome.tabs.onActivated) {
  chrome.tabs.onActivated.addListener((activeInfo) => {
    const tabId = activeInfo && typeof activeInfo.tabId === "number" ? activeInfo.tabId : null;
    if (tabId == null) {
      return;
    }
    if (typeof chrome.tabs.get !== "function") {
      return;
    }
    try {
      chrome.tabs.get(tabId).then((tab) => {
        if (tab && tabMatchesAiUrl(tab.url)) {
          lastActiveChatTabId = tabId;
        }
      }).catch(() => {});
    } catch (_) {
      // Ignore tabs.get failures (tab may already be gone).
    }
  });
}

if (typeof chrome !== "undefined" && chrome.runtime) {
  if (chrome.runtime.onInstalled) {
    chrome.runtime.onInstalled.addListener(() => {
      ensureInitialized()
        .then(() => reinjectAllOpenAiTabs())
        .catch(() => {});
    });
  }
  if (chrome.runtime.onStartup) {
    chrome.runtime.onStartup.addListener(() => {
      ensureInitialized().catch(() => {});
    });
  }
}

ensureInitialized().catch(() => {});
