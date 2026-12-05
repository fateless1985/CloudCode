"use strict";

(() => {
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

  const GLASS_MODES = ["clear", "frosted", "pearl", "reflective"];

  const MOCK_STORAGE_KEY = "cloudcode.oss.popup.mockState";
  const HUD_ACCENTS_KEY = "hudAccents";
  const DEFAULT_ACCENTS = ["#2096ff", "#0a84ff", "#94c5ff"];

  const AI_LAUNCH_URLS = {
    gemini: "https://gemini.google.com/",
    aistudio: "https://aistudio.google.com/",
    chatgpt: "https://chatgpt.com/",
    claude: "https://claude.ai/",
    arena: "https://arena.ai/",
    deepseek: "https://chat.deepseek.com/",
    kimi: "https://www.kimi.ai/",
    qwen: "https://chat.qwen.ai/",
    grok: "https://grok.com/",
    perplexity: "https://www.perplexity.ai/",
    mistral: "https://chat.mistral.ai/",
    zai: "https://chat.z.ai/"
  };

  const AI_HOST_MAP = [
    { match: "gemini.google.com", name: "Google Gemini" },
    { match: "aistudio.google.com", name: "Google AI Studio" },
    { match: "chatgpt.com", name: "ChatGPT" },
    { match: "chat.openai.com", name: "ChatGPT" },
    { match: "claude.ai", name: "Claude" },
    { match: "arena.ai", name: "Arena (LMArena)" },
    { match: "lmarena.ai", name: "Arena (LMArena)" },
    { match: "chat.deepseek.com", name: "DeepSeek" },
    { match: "kimi.ai", name: "Kimi" },
    { match: "kimi.com", name: "Kimi" },
    { match: "kimi.moonshot.cn", name: "Kimi" },
    { match: "qwen.ai", name: "Qwen Chat" },
    { match: "chat.qwen.ai", name: "Qwen Chat" },
    { match: "chat.qwenlm.ai", name: "Qwen Chat" },
    { match: "grok.com", name: "Grok" },
    { match: "x.com/i/grok", name: "Grok" },
    { match: "chat.mistral.ai", name: "Mistral Le Chat" },
    { match: "perplexity.ai", name: "Perplexity" },
    { match: "chat.z.ai", name: "Z.ai (GLM)" },
    { match: "z.ai", name: "Z.ai (GLM)" },
    { match: "chatglm.cn", name: "Z.ai (GLM)" },
    { match: "openrouter.ai", name: "OpenRouter" },
    { match: "poe.com", name: "Poe" },
    { match: "copilot.microsoft.com", name: "Microsoft Copilot" },
    { match: "huggingface.co/chat", name: "HuggingChat" },
    { match: "meta.ai", name: "Meta AI" },
    { match: "manus.im", name: "Manus" },
    { match: "minimax.io", name: "MiniMax" }
  ];

  let currentState = {
    ok: true,
    connected: false,
    wsUrl: "ws://127.0.0.1:17615/ws",
    port: 17615,
    status: null,
    servers: [],
    tools: [],
    skills: [],
    settings: { ...DEFAULT_SETTINGS },
    appearance: null,
    hudAccents: null,
    lastError: ""
  };

  let activeTabInfo = {
    tabId: null,
    siteName: "No AI Tab",
    supported: false
  };

  let feedbackTimer = null;

  // =========================================================================
  // DOM Elements
  // =========================================================================
  const el = {
    brandLogo: document.getElementById("brandLogo"),
    brandLogoFallback: document.getElementById("brandLogoFallback"),
    wsUrlLabel: document.getElementById("wsUrlLabel"),
    themeToggleBtn: document.getElementById("themeToggleBtn"),
    themeSwatch: document.getElementById("themeSwatch"),
    themeLabel: document.getElementById("themeLabel"),
    bridgePill: document.getElementById("bridgePill"),
    bridgeStatusText: document.getElementById("bridgeStatusText"),
    toolsCountText: document.getElementById("toolsCountText"),
    siteChip: document.getElementById("siteChip"),
    siteNameText: document.getElementById("siteNameText"),
    injectPromptBtn: document.getElementById("injectPromptBtn"),
    toggleDrawerBtn: document.getElementById("toggleDrawerBtn"),
    feedbackBanner: document.getElementById("feedbackBanner"),
    modeBadge: document.getElementById("modeBadge"),
    modeAskBtn: document.getElementById("modeAskBtn"),
    modeAutoBtn: document.getElementById("modeAutoBtn"),
    turnButtons: Array.from(document.querySelectorAll(".seg-turn")),
    glassButtons: Array.from(document.querySelectorAll(".seg-glass")),
    followDesktopThemeToggle: document.getElementById("followDesktopThemeToggle"),
    accentInputs: [
      document.getElementById("accent1Input"),
      document.getElementById("accent2Input"),
      document.getElementById("accent3Input")
    ],
    accentDots: [
      document.getElementById("accent1Dot"),
      document.getElementById("accent2Dot"),
      document.getElementById("accent3Dot")
    ],
    presetDesktopBtn: document.getElementById("presetDesktopBtn"),
    presetLegacyBtn: document.getElementById("presetLegacyBtn"),
    portInput: document.getElementById("portInput"),
    reconnectBtn: document.getElementById("reconnectBtn"),
    aiLaunchGrid: document.getElementById("aiLaunchGrid")
  };

  // =========================================================================
  // Runtime Abstraction (Extension API / Mock Runtime / Standalone Fallback)
  // =========================================================================
  function getMockRuntime() {
    return typeof window !== "undefined" && window.__CLOUDCODE_MOCK_RUNTIME__
      ? window.__CLOUDCODE_MOCK_RUNTIME__
      : null;
  }

  function hasChromeRuntime() {
    return (
      !getMockRuntime() &&
      typeof chrome !== "undefined" &&
      Boolean(chrome.runtime && typeof chrome.runtime.sendMessage === "function")
    );
  }

  function readLocalMockState() {
    try {
      const raw = window.localStorage.getItem(MOCK_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          return normalizeState(parsed);
        }
      }
    } catch (_) {
      // Ignore storage access issues
    }
    return normalizeState(currentState);
  }

  function writeLocalMockState(next) {
    try {
      window.localStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(next));
    } catch (_) {
      // Ignore storage access issues
    }
  }

  function normalizeTheme(theme) {
    return String(theme || "").toLowerCase() === "cloud-sky" ? "cloud-sky" : "liquid-glass";
  }

  function normalizeGlassMode(mode) {
    const m = String(mode || "").toLowerCase().trim();
    return GLASS_MODES.indexOf(m) >= 0 ? m : "frosted";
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

  function normalizeMode(mode) {
    return String(mode || "").toLowerCase() === "ask" ? "ask" : "auto";
  }

  function normalizePort(port) {
    const n = Number.parseInt(String(port || ""), 10);
    if (Number.isFinite(n) && n >= 1024 && n <= 65535) {
      return n;
    }
    return DEFAULT_SETTINGS.port;
  }

  function normalizeMaxTurns(turns) {
    const n = Number.parseInt(String(turns || ""), 10);
    if (Number.isFinite(n) && n >= 1 && n <= 100) {
      return n;
    }
    return DEFAULT_SETTINGS.maxTurns;
  }

  function normalizeState(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const rawSettings = src.settings && typeof src.settings === "object" ? src.settings : {};
    const port = normalizePort(rawSettings.port ?? src.port ?? DEFAULT_SETTINGS.port);
    const settings = {
      ...DEFAULT_SETTINGS,
      ...rawSettings,
      port,
      theme: normalizeTheme(rawSettings.theme),
      glassMode: normalizeGlassMode(rawSettings.glassMode),
      mode: normalizeMode(rawSettings.mode),
      maxTurns: normalizeMaxTurns(rawSettings.maxTurns),
      autoFold: rawSettings.autoFold !== false,
      followDesktopTheme: rawSettings.followDesktopTheme !== false,
      enabled: rawSettings.enabled !== false
    };
    const hudAccents = Array.isArray(src.hudAccents)
      ? normalizeAccents(src.hudAccents)
      : (Array.isArray(rawSettings.hudAccents) ? normalizeAccents(rawSettings.hudAccents) : null);

    return {
      ok: src.ok !== false,
      connected: Boolean(src.connected),
      wsUrl: typeof src.wsUrl === "string" && src.wsUrl ? src.wsUrl : `ws://127.0.0.1:${port}/ws`,
      port,
      status: src.status || null,
      servers: Array.isArray(src.servers) ? src.servers : [],
      tools: Array.isArray(src.tools) ? src.tools : [],
      skills: Array.isArray(src.skills) ? src.skills : [],
      settings,
      appearance: src.appearance && typeof src.appearance === "object" ? src.appearance : null,
      hudAccents: hudAccents && hudAccents.some(Boolean) ? hudAccents : null,
      lastError: typeof src.lastError === "string" ? src.lastError : ""
    };
  }

  async function sendRuntimeMessage(message) {
    const mock = getMockRuntime();
    if (mock) {
      if (typeof mock.sendMessage === "function") {
        return await mock.sendMessage(message);
      }
      // Static mock runtime object fallback
      const mockState = normalizeState(mock.state || mock);
      if (message.type === "bridge:get_state") {
        return mockState;
      }
      if (message.type === "bridge:save_settings") {
        const merged = normalizeState({
          ...mockState,
          port: message.settings?.port ?? mockState.port,
          settings: { ...mockState.settings, ...(message.settings || {}) }
        });
        if (mock.state) {
          mock.state = merged;
        } else {
          Object.assign(mock, merged);
        }
        return { ok: true, settings: merged.settings };
      }
      if (message.type === "bridge:reconnect") {
        return { ok: true, connected: Boolean(mockState.connected), lastError: mockState.lastError || "" };
      }
      return { ok: true };
    }

    if (hasChromeRuntime()) {
      return await new Promise((resolve) => {
        try {
          chrome.runtime.sendMessage(message, (response) => {
            if (chrome.runtime.lastError) {
              resolve({ ok: false, error: chrome.runtime.lastError.message || "Extension runtime unavailable" });
              return;
            }
            resolve(response || { ok: false, error: "Empty response from background bridge" });
          });
        } catch (err) {
          resolve({ ok: false, error: err?.message || "Failed to reach background bridge" });
        }
      });
    }

    // Pure standalone / CDP preview mode without Chrome extension APIs
    const localState = readLocalMockState();
    if (message.type === "bridge:get_state") {
      return localState;
    }
    if (message.type === "bridge:save_settings") {
      const next = normalizeState({
        ...localState,
        port: message.settings?.port ?? localState.port,
        wsUrl: `ws://127.0.0.1:${normalizePort(message.settings?.port ?? localState.port)}/ws`,
        settings: { ...localState.settings, ...(message.settings || {}) }
      });
      writeLocalMockState(next);
      return { ok: true, settings: next.settings };
    }
    if (message.type === "bridge:reconnect") {
      return { ok: false, connected: false, lastError: "Standalone preview mode (no Chrome extension bridge)" };
    }
    return { ok: false, error: "Standalone preview mode" };
  }

  async function queryActiveTab() {
    const mock = getMockRuntime();
    if (mock && typeof mock.queryActiveTab === "function") {
      return await mock.queryActiveTab();
    }
    if (typeof chrome !== "undefined" && chrome.tabs && typeof chrome.tabs.query === "function") {
      return await new Promise((resolve) => {
        try {
          chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (chrome.runtime?.lastError) {
              resolve(null);
              return;
            }
            resolve(Array.isArray(tabs) && tabs.length > 0 ? tabs[0] : null);
          });
        } catch (_) {
          resolve(null);
        }
      });
    }
    return null;
  }

  async function sendTabMessageRaw(tabId, message) {
    const mock = getMockRuntime();
    if (mock && typeof mock.tabsSendMessage === "function") {
      return await mock.tabsSendMessage(tabId, message);
    }
    if (typeof chrome !== "undefined" && chrome.tabs && typeof chrome.tabs.sendMessage === "function" && tabId != null) {
      return await new Promise((resolve) => {
        try {
          chrome.tabs.sendMessage(tabId, message, (response) => {
            if (chrome.runtime?.lastError) {
              resolve({ ok: false, error: chrome.runtime.lastError.message || "HUD not active on this tab" });
              return;
            }
            resolve(response || { ok: false, error: "No response from HUD content script" });
          });
        } catch (err) {
          resolve({ ok: false, error: err?.message || "Failed to message tab" });
        }
      });
    }
    if (mock) {
      if (message.type === "hud:ping") {
        return { ok: true, siteName: mock.siteName || "Standalone Preview", supported: Boolean(mock.siteSupported) };
      }
      if (message.type === "hud:toggle_drawer") {
        mock._drawerOpen = !mock._drawerOpen;
        return { ok: true, open: mock._drawerOpen };
      }
      if (message.type === "hud:inject_prompt") {
        return { ok: true };
      }
    }
    return { ok: false, error: "Open a supported AI tab to use HUD actions" };
  }

  async function sendTabMessage(tabId, message, opts = {}) {
    const first = await sendTabMessageRaw(tabId, message);
    if (first && first.ok) {
      return first;
    }
    const errText = String(first?.error || "");
    const shouldTryInject =
      opts.autoInject !== false &&
      tabId != null &&
      hasChromeRuntime() &&
      /receiving end does not exist|could not establish connection|not active/i.test(errText);

    if (!shouldTryInject) {
      return first;
    }

    const ensured = await sendRuntimeMessage({ type: "bridge:ensure_tab_hud", tabId });
    if (!ensured || !ensured.ok) {
      return first;
    }
    await new Promise((r) => setTimeout(r, 150));
    return await sendTabMessageRaw(tabId, message);
  }

  function openExternalTab(url) {
    const mock = getMockRuntime();
    if (mock && typeof mock.createTab === "function") {
      mock.createTab({ url });
      return;
    }
    if (typeof chrome !== "undefined" && chrome.tabs && typeof chrome.tabs.create === "function") {
      chrome.tabs.create({ url });
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function inferSiteFromUrl(url) {
    if (!url || typeof url !== "string") {
      return { siteName: "No AI Tab", supported: false };
    }
    const lower = url.toLowerCase();
    for (const entry of AI_HOST_MAP) {
      if (lower.includes(entry.match)) {
        return { siteName: entry.name, supported: true };
      }
    }
    if (lower.startsWith("chrome://") || lower.startsWith("edge://") || lower.startsWith("about:")) {
      return { siteName: "Browser Page", supported: false };
    }
    return { siteName: "Web Page", supported: false };
  }

  // =========================================================================
  // UI Rendering
  // =========================================================================
  function showFeedback(text, kind = "info") {
    if (!el.feedbackBanner) return;
    if (feedbackTimer) {
      clearTimeout(feedbackTimer);
      feedbackTimer = null;
    }
    if (!text) {
      el.feedbackBanner.classList.add("hidden");
      el.feedbackBanner.textContent = "";
      return;
    }
    el.feedbackBanner.textContent = text;
    el.feedbackBanner.className = `feedback-banner ${kind === "ok" ? "is-ok" : kind === "error" ? "is-error" : ""}`.trim();
    feedbackTimer = setTimeout(() => {
      el.feedbackBanner.classList.add("hidden");
    }, 3600);
  }

  function applyTheme(theme) {
    const valid = normalizeTheme(theme);
    document.documentElement.setAttribute("data-theme", valid);
    if (el.themeSwatch) {
      el.themeSwatch.setAttribute("data-swatch", valid);
    }
    if (el.themeLabel) {
      el.themeLabel.textContent = valid === "cloud-sky" ? "Sky" : "Liquid";
    }
  }

  function applyGlassMode(glassMode) {
    const valid = normalizeGlassMode(glassMode);
    document.documentElement.setAttribute("data-glass", valid);
  }

  function renderAccents() {
    const accents = currentState.hudAccents || DEFAULT_ACCENTS;
    for (let i = 0; i < 3; i += 1) {
      const input = el.accentInputs[i];
      const dot = el.accentDots[i];
      const color = accents[i] || DEFAULT_ACCENTS[i];
      if (input && document.activeElement !== input) {
        input.value = color;
      }
      if (dot) {
        dot.style.background = color;
      }
    }
  }

  function renderActiveTab() {
    if (!el.siteChip || !el.siteNameText) return;
    el.siteNameText.textContent = activeTabInfo.siteName || "No AI Tab";
    el.siteChip.classList.toggle("is-supported", Boolean(activeTabInfo.supported));
  }

  function renderState() {
    const { connected, port, wsUrl, tools, settings, lastError } = currentState;

    applyTheme(settings.theme);
    applyGlassMode(settings.glassMode);

    if (el.followDesktopThemeToggle && document.activeElement !== el.followDesktopThemeToggle) {
      el.followDesktopThemeToggle.checked = Boolean(settings.followDesktopTheme);
    }

    renderAccents();

    if (el.wsUrlLabel) {
      el.wsUrlLabel.textContent = wsUrl || `ws://127.0.0.1:${port}/ws`;
    }

    if (el.bridgePill && el.bridgeStatusText) {
      el.bridgePill.classList.toggle("is-connected", Boolean(connected));
      el.bridgePill.classList.toggle("is-disconnected", !connected);
      el.bridgeStatusText.textContent = connected ? `Connected :${port}` : "Disconnected";
      el.bridgePill.title = lastError ? `Bridge error: ${lastError}` : `WebSocket ${wsUrl}`;
    }

    if (el.toolsCountText) {
      const count = Array.isArray(tools) ? tools.length : 0;
      el.toolsCountText.textContent = `${count} ${count === 1 ? "tool" : "tools"}`;
    }

    // Mode segmented pill
    const isAuto = settings.mode === "auto";
    if (el.modeAskBtn) el.modeAskBtn.classList.toggle("active", !isAuto);
    if (el.modeAutoBtn) el.modeAutoBtn.classList.toggle("active", isAuto);
    if (el.modeBadge) {
      el.modeBadge.textContent = isAuto ? "AUTO" : "ASK";
      el.modeBadge.classList.toggle("is-auto", isAuto);
    }

    // Max turns pills
    for (const btn of el.turnButtons) {
      const val = Number.parseInt(btn.dataset.turns || "", 10);
      btn.classList.toggle("active", val === settings.maxTurns);
    }

    // Glass material chips
    for (const btn of el.glassButtons) {
      btn.classList.toggle("active", btn.dataset.glass === settings.glassMode);
    }

    // Port input & presets (avoid clobbering while focused unless preset clicked)
    if (el.portInput && document.activeElement !== el.portInput) {
      el.portInput.value = String(settings.port);
    }
    if (el.presetDesktopBtn) {
      el.presetDesktopBtn.classList.toggle("active", settings.port === 17615);
    }
    if (el.presetLegacyBtn) {
      el.presetLegacyBtn.classList.toggle("active", settings.port === 17613);
    }

    renderActiveTab();
  }

  // =========================================================================
  // Actions
  // =========================================================================
  async function refreshState() {
    const res = await sendRuntimeMessage({ type: "bridge:get_state" });
    if (res && typeof res === "object" && (res.ok !== false || res.settings || res.port)) {
      currentState = normalizeState(res);
    }
    renderState();
  }

  async function refreshActiveTab() {
    const tab = await queryActiveTab();
    if (!tab || tab.id == null) {
      const pingFallback = await sendTabMessage(null, { type: "hud:ping" });
      if (pingFallback && pingFallback.ok) {
        activeTabInfo = {
          tabId: null,
          siteName: pingFallback.siteName || "AI Studio",
          supported: Boolean(pingFallback.supported)
        };
      } else {
        activeTabInfo = { tabId: null, siteName: "No AI Tab", supported: false };
      }
      renderActiveTab();
      return;
    }

    const inferred = inferSiteFromUrl(tab.url || "");
    const ping = await sendTabMessage(tab.id, { type: "hud:ping" }, { autoInject: inferred.supported });
    if (ping && ping.ok) {
      activeTabInfo = {
        tabId: tab.id,
        siteName: ping.siteName || inferred.siteName || "AI Chat",
        supported: Boolean(ping.supported || inferred.supported)
      };
    } else {
      activeTabInfo = {
        tabId: tab.id,
        siteName: inferred.supported ? `${inferred.siteName} (Reload)` : inferred.siteName,
        supported: inferred.supported
      };
    }
    renderActiveTab();
  }

  async function saveSettingsPatch(patch) {
    const nextSettings = {
      ...currentState.settings,
      ...patch
    };
    currentState = normalizeState({
      ...currentState,
      port: nextSettings.port,
      wsUrl: `ws://127.0.0.1:${nextSettings.port}/ws`,
      settings: nextSettings
    });
    renderState();

    const res = await sendRuntimeMessage({
      type: "bridge:save_settings",
      settings: currentState.settings
    });
    if (res && res.settings) {
      currentState = normalizeState({
        ...currentState,
        port: res.settings.port ?? currentState.port,
        settings: res.settings
      });
      renderState();
    }
    return res;
  }

  async function saveHudAccents() {
    const accents = el.accentInputs.map((input) => (input ? input.value : ""));
    const normalized = normalizeAccents(accents);
    currentState.hudAccents = normalized;
    renderAccents();
    const res = await sendRuntimeMessage({
      type: "bridge:save_hud_accents",
      accents: normalized
    });
    if (res && res.ok) {
      showFeedback("Accent colors saved", "ok");
    }
    return res;
  }

  async function handleReconnect(explicitPort) {
    if (el.reconnectBtn) el.reconnectBtn.disabled = true;
    try {
      const desiredPort = normalizePort(explicitPort ?? el.portInput?.value ?? currentState.settings.port);
      if (el.portInput) el.portInput.value = String(desiredPort);
      if (desiredPort !== currentState.settings.port) {
        await saveSettingsPatch({ port: desiredPort });
      }
      const res = await sendRuntimeMessage({ type: "bridge:reconnect" });
      await refreshState();
      if (res && res.connected) {
        showFeedback(`Connected to Desktop Bridge :${currentState.port}`, "ok");
      } else {
        showFeedback(res?.lastError || `Unable to connect on :${currentState.port}`, "error");
      }
    } finally {
      if (el.reconnectBtn) el.reconnectBtn.disabled = false;
    }
  }

  async function handleTabCommand(type) {
    let tabId = activeTabInfo.tabId;
    if (tabId == null && !getMockRuntime()) {
      const tab = await queryActiveTab();
      tabId = tab?.id ?? null;
    }
    const res = await sendTabMessage(tabId, { type }, { autoInject: true });
    if (res && res.ok) {
      if (type === "hud:inject_prompt") {
        showFeedback(
          res.sent ? "Connected! Tools sent to AI chat" : "Tools prompt inserted — press Enter",
          "ok"
        );
      } else if (type === "hud:toggle_drawer") {
        showFeedback(res.open ? "HUD drawer opened" : "HUD drawer minimized", "ok");
      }
      await refreshActiveTab();
    } else {
      showFeedback(res?.error || "Open a supported AI platform tab first", "error");
    }
  }

  // =========================================================================
  // Event Wiring
  // =========================================================================
  function bindEvents() {
    if (el.brandLogo && el.brandLogoFallback) {
      el.brandLogo.addEventListener("error", () => {
        el.brandLogo.classList.add("hidden");
        el.brandLogoFallback.classList.remove("hidden");
      });
    }

    if (el.themeToggleBtn) {
      el.themeToggleBtn.addEventListener("click", () => {
        const nextTheme = currentState.settings.theme === "cloud-sky" ? "liquid-glass" : "cloud-sky";
        void saveSettingsPatch({ theme: nextTheme });
      });
    }

    if (el.modeAskBtn) {
      el.modeAskBtn.addEventListener("click", () => {
        void saveSettingsPatch({ mode: "ask" });
      });
    }

    if (el.modeAutoBtn) {
      el.modeAutoBtn.addEventListener("click", () => {
        void saveSettingsPatch({ mode: "auto" });
      });
    }

    for (const btn of el.turnButtons) {
      btn.addEventListener("click", () => {
        const turns = normalizeMaxTurns(btn.dataset.turns);
        void saveSettingsPatch({ maxTurns: turns });
      });
    }

    for (const btn of el.glassButtons) {
      btn.addEventListener("click", () => {
        const glassMode = normalizeGlassMode(btn.dataset.glass);
        showFeedback(`Glass material: ${glassMode}`, "ok");
        void saveSettingsPatch({ glassMode });
      });
    }

    if (el.followDesktopThemeToggle) {
      el.followDesktopThemeToggle.addEventListener("change", () => {
        const followDesktopTheme = Boolean(el.followDesktopThemeToggle.checked);
        void saveSettingsPatch({ followDesktopTheme });
      });
    }

    for (const input of el.accentInputs) {
      if (!input) {
        continue;
      }
      input.addEventListener("change", () => {
        void saveHudAccents();
      });
      input.addEventListener("input", () => {
        const dot = el.accentDots[el.accentInputs.indexOf(input)];
        if (dot) {
          dot.style.background = input.value;
        }
      });
    }

    if (el.presetDesktopBtn) {
      el.presetDesktopBtn.addEventListener("click", () => {
        void handleReconnect(17615);
      });
    }

    if (el.presetLegacyBtn) {
      el.presetLegacyBtn.addEventListener("click", () => {
        void handleReconnect(17613);
      });
    }

    if (el.portInput) {
      el.portInput.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          void handleReconnect(el.portInput.value);
        }
      });
      el.portInput.addEventListener("change", () => {
        const parsed = normalizePort(el.portInput.value);
        el.portInput.value = String(parsed);
        if (parsed !== currentState.settings.port) {
          void saveSettingsPatch({ port: parsed });
        }
      });
    }

    if (el.reconnectBtn) {
      el.reconnectBtn.addEventListener("click", () => {
        void handleReconnect();
      });
    }

    if (el.injectPromptBtn) {
      el.injectPromptBtn.addEventListener("click", () => {
        void handleTabCommand("hud:inject_prompt");
      });
    }

    if (el.toggleDrawerBtn) {
      el.toggleDrawerBtn.addEventListener("click", () => {
        void handleTabCommand("hud:toggle_drawer");
      });
    }

    if (el.aiLaunchGrid) {
      el.aiLaunchGrid.addEventListener("click", (ev) => {
        const chip = ev.target.closest(".ai-chip[data-ai]");
        if (!chip) return;
        const aiId = chip.dataset.ai;
        const url = AI_LAUNCH_URLS[aiId];
        if (url) {
          openExternalTab(url);
        }
      });
    }

    if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage && typeof chrome.runtime.onMessage.addListener === "function") {
      chrome.runtime.onMessage.addListener((msg) => {
        if (msg && msg.type === "bridge:state_update") {
          const payload = msg.state && typeof msg.state === "object" ? msg.state : msg;
          currentState = normalizeState(payload);
          renderState();
        }
      });
    }
  }

  // =========================================================================
  // Bootstrap
  // =========================================================================
  bindEvents();
  void refreshState();
  void refreshActiveTab();
})();
