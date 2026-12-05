"use strict";

(() => {
  // =========================================================================
  // Theme Registry & Flash-Free Pre-Paint Application
  // =========================================================================
  const THEMES = {
    "liquid-glass": {
      id: "liquid-glass",
      name: "Liquid Glass",
      scheme: "dark"
    },
    "cloud-sky": {
      id: "cloud-sky",
      name: "Cloud Sky Light",
      scheme: "light"
    },
    "cloud-dark": {
      id: "cloud-dark",
      name: "Obsidian Slate",
      scheme: "dark"
    },
    "midnight-oled": {
      id: "midnight-oled",
      name: "Midnight OLED",
      scheme: "dark"
    },
    "midnight-ink": {
      id: "midnight-ink",
      name: "Midnight Ink",
      scheme: "dark"
    },
    "xmas": {
      id: "xmas",
      name: "Xmas",
      scheme: "dark"
    },
    "sakura": {
      id: "sakura",
      name: "Sakura Bloom",
      scheme: "dark"
    },
    "cyber-neon": {
      id: "cyber-neon",
      name: "Cyber Neon",
      scheme: "dark"
    },
    "emerald-forest": {
      id: "emerald-forest",
      name: "Emerald Forest",
      scheme: "dark"
    },
    "sunset-amber": {
      id: "sunset-amber",
      name: "Sunset Amber",
      scheme: "dark"
    }
  };

  const DEFAULT_THEME = "liquid-glass";
  const THEME_STORAGE_KEY = "cloudcode.theme";

  // =========================================================================
  // Liquid Glass Material Modes (4 finishes)
  // =========================================================================
  const GLASS_MODES = {
    clear: { id: "clear", name: "Clear Liquid" },
    frosted: { id: "frosted", name: "Frosted" },
    pearl: { id: "pearl", name: "Pearl Sheen" },
    reflective: { id: "reflective", name: "Reflective" }
  };

  const DEFAULT_GLASS_MODE = "clear";
  const GLASS_STORAGE_KEY = "cloudcode.glassMode";

  function normalizeGlassMode(modeId) {
    const key = String(modeId || "").trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(GLASS_MODES, key) ? key : DEFAULT_GLASS_MODE;
  }

  function readSavedGlassMode() {
    try {
      return normalizeGlassMode(window.localStorage.getItem(GLASS_STORAGE_KEY));
    } catch (_) {
      return DEFAULT_GLASS_MODE;
    }
  }

  function writeSavedGlassMode(modeId) {
    try {
      window.localStorage.setItem(GLASS_STORAGE_KEY, normalizeGlassMode(modeId));
    } catch (_) {
      // Ignore storage failures in restricted WebViews
    }
  }

  function applyGlassModeToDocument(modeId) {
    const valid = normalizeGlassMode(modeId);
    document.documentElement.setAttribute("data-glass", valid);
    return valid;
  }

  // =========================================================================
  // Potato Mode (Low-RAM / Performance Mode) + Startup Low-Spec Prompt
  // =========================================================================
  const POTATO_STORAGE_KEY = "cloudcode.potatoMode";
  const POTATO_PROMPT_DISMISSED_KEY = "cloudcode.potatoPromptDismissed";

  function readSavedPotatoMode() {
    try {
      return window.localStorage.getItem(POTATO_STORAGE_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function writeSavedPotatoMode(enabled) {
    try {
      window.localStorage.setItem(POTATO_STORAGE_KEY, enabled ? "1" : "0");
    } catch (_) {}
  }

  function readSavedPotatoPromptDismissed() {
    try {
      return window.localStorage.getItem(POTATO_PROMPT_DISMISSED_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function writeSavedPotatoPromptDismissed(dismissed) {
    try {
      window.localStorage.setItem(POTATO_PROMPT_DISMISSED_KEY, dismissed ? "1" : "0");
    } catch (_) {}
  }

  function applyPotatoModeToDocument(enabled) {
    const on = Boolean(enabled);
    if (on) {
      document.documentElement.setAttribute("data-potato", "true");
    } else {
      document.documentElement.removeAttribute("data-potato");
    }
    return on;
  }

  const initialPotatoMode = applyPotatoModeToDocument(readSavedPotatoMode());
  const initialPotatoPromptDismissed = readSavedPotatoPromptDismissed();

  // =========================================================================
  // Background Wallpapers & Clear Glass Tint
  // Wallpapers swap the atmospheric gradient canvas for a full-screen image
  // backdrop (with a per-theme readability scrim). The clear glass tint makes
  // every liquid glass surface colourless crystal while keeping each
  // material's optical character (blur / refraction / specular).
  // =========================================================================
  const WALLPAPERS = {
    theme: { id: "theme", name: "Theme Default", desc: "Current theme gradient canvas" },
    twilight: { id: "twilight", name: "Twilight Clouds", file: "assets/backgrounds/bg-twilight.jpg" },
    aurora: { id: "aurora", name: "Aurora Flow", file: "assets/backgrounds/bg-aurora.jpg" },
    mist: { id: "mist", name: "Mountain Mist", file: "assets/backgrounds/bg-mist.jpg" },
    nebula: { id: "nebula", name: "Nebula Drift", file: "assets/backgrounds/bg-nebula.jpg" },
    dune: { id: "dune", name: "Golden Dune", file: "assets/backgrounds/bg-dune.jpg" },
    tidal: { id: "tidal", name: "Tidal Deep", file: "assets/backgrounds/bg-tidal.jpg" },
    frost: { id: "frost", name: "Frost Bloom", file: "assets/backgrounds/bg-frost.jpg" },
    silk: { id: "silk", name: "Silk Dusk", file: "assets/backgrounds/bg-silk.jpg" }
  };

  const DEFAULT_WALLPAPER = "theme";
  const WALLPAPER_STORAGE_KEY = "cloudcode.wallpaper";

  function normalizeWallpaper(wallpaperId) {
    const key = String(wallpaperId || "").trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(WALLPAPERS, key) ? key : DEFAULT_WALLPAPER;
  }

  function readSavedWallpaper() {
    try {
      return normalizeWallpaper(window.localStorage.getItem(WALLPAPER_STORAGE_KEY));
    } catch (_) {
      return DEFAULT_WALLPAPER;
    }
  }

  function writeSavedWallpaper(wallpaperId) {
    try {
      window.localStorage.setItem(WALLPAPER_STORAGE_KEY, normalizeWallpaper(wallpaperId));
    } catch (_) {
      // Ignore storage failures in restricted WebViews
    }
  }

  function applyWallpaperToDocument(wallpaperId) {
    const valid = normalizeWallpaper(wallpaperId);
    const meta = WALLPAPERS[valid];
    const layer = document.getElementById("bg-wallpaper");
    if (layer) {
      if (meta.file) {
        layer.style.backgroundImage = `url("${meta.file}")`;
        layer.classList.add("active");
      } else {
        layer.style.backgroundImage = "";
        layer.classList.remove("active");
      }
    }
    document.documentElement.setAttribute("data-wallpaper", valid);
    return valid;
  }

  const DEFAULT_GLASS_TINT = "theme";
  const GLASS_TINT_STORAGE_KEY = "cloudcode.glassTint";

  function normalizeGlassTint(tintId) {
    const key = String(tintId || "").trim().toLowerCase();
    return key === "clear" ? "clear" : DEFAULT_GLASS_TINT;
  }

  function readSavedGlassTint() {
    try {
      return normalizeGlassTint(window.localStorage.getItem(GLASS_TINT_STORAGE_KEY));
    } catch (_) {
      return DEFAULT_GLASS_TINT;
    }
  }

  function writeSavedGlassTint(tintId) {
    try {
      window.localStorage.setItem(GLASS_TINT_STORAGE_KEY, normalizeGlassTint(tintId));
    } catch (_) {
      // Ignore storage failures in restricted WebViews
    }
  }

  function applyGlassTintToDocument(tintId) {
    const valid = normalizeGlassTint(tintId);
    if (valid === "clear") {
      document.documentElement.setAttribute("data-glass-tint", "clear");
    } else {
      document.documentElement.removeAttribute("data-glass-tint");
    }
    return valid;
  }

  // =========================================================================
  // Accent Colors — 3 global slots (primary / secondary / tertiary)
  // Slot 1 maps into the azure semantic vars, slot 2 into sky, slot 3 into
  // the emerald/status vars, so the whole app re-themes live. Legacy
  // single-value storage migrates into slot 1 on first read.
  // =========================================================================
  const ACCENT_STORAGE_KEY = "cloudcode.accentColor";
  const ACCENT_COLORS_STORAGE_KEY = "cloudcode.accentColors";

  const ACCENT_PRESETS = {
    aurora: ["#34d399", "#2dd4bf", "#f2c14e"],
    sunset: ["#f43f5e", "#fb923c", "#f2c14e"],
    candy: ["#f472b6", "#a78bfa", "#2dd4bf"],
    ember: ["#e0443e", "#f2c14e", "#f43f5e"],
    lagoon: ["#2dd4bf", "#34d399", "#a3e635"],
    vapor: ["#a78bfa", "#f472b6", "#60a5fa"],
    mono: ["#ffffff", "#a1a1a6", "#71717a"]
  };

  function normalizeAccentColor(raw) {
    const value = String(raw || "").trim().toLowerCase();
    if (value === "" || value === "default" || value === "theme") return "";
    if (/^#[0-9a-f]{6}$/.test(value)) return value;
    if (/^#[0-9a-f]{3}$/.test(value)) {
      return `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`;
    }
    return "";
  }

  function normalizeAccentColors(raw) {
    const list = Array.isArray(raw) ? raw.slice(0, 3) : [];
    const out = ["", "", ""];
    for (let i = 0; i < 3; i++) {
      out[i] = normalizeAccentColor(list[i]);
    }
    return out;
  }

  function readSavedAccentColors() {
    try {
      const multi = window.localStorage.getItem(ACCENT_COLORS_STORAGE_KEY);
      if (multi) {
        return normalizeAccentColors(JSON.parse(multi));
      }
      // Legacy single-accent migration -> slot 1
      const legacy = normalizeAccentColor(window.localStorage.getItem(ACCENT_STORAGE_KEY));
      return legacy ? [legacy, "", ""] : ["", "", ""];
    } catch (_) {
      return ["", "", ""];
    }
  }

  function writeSavedAccentColors(colors) {
    try {
      window.localStorage.setItem(ACCENT_COLORS_STORAGE_KEY, JSON.stringify(normalizeAccentColors(colors)));
      // Keep the legacy key in sync (slot 1) for older builds
      window.localStorage.setItem(ACCENT_STORAGE_KEY, normalizeAccentColor(colors && colors[0]));
    } catch (_) {
      // Ignore storage failures in restricted WebViews
    }
  }

  function hexToRgb(hex) {
    return {
      r: parseInt(hex.slice(1, 3), 16),
      g: parseInt(hex.slice(3, 5), 16),
      b: parseInt(hex.slice(5, 7), 16)
    };
  }

  function rgbToHex(r, g, b) {
    const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
    const part = (n) => clamp(n).toString(16).padStart(2, "0");
    return `#${part(r)}${part(g)}${part(b)}`;
  }

  function shiftColor(hex, amount) {
    // amount > 0 lightens, < 0 darkens (percentage of remaining range)
    const { r, g, b } = hexToRgb(hex);
    const mix = (channel) => channel + (255 - channel) * amount;
    return rgbToHex(mix(r), mix(g), mix(b));
  }

  function relativeLuminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    const lin = (c) => {
      const v = c / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }

  // Raw slot var list (removed when the slot is empty / theme default)
  const ACCENT_SLOT_VARS = [
    "--accent-1", "--accent-1-rgb", "--accent-1-soft", "--accent-1-border",
    "--accent-1-btn-bg", "--accent-1-btn-hover", "--accent-1-shadow",
    "--accent-2", "--accent-2-rgb", "--accent-2-soft", "--accent-2-border",
    "--accent-2-btn-bg", "--accent-2-btn-hover", "--accent-2-shadow",
    "--accent-3", "--accent-3-rgb", "--accent-3-soft", "--accent-3-border",
    "--accent-3-btn-bg", "--accent-3-btn-hover", "--accent-3-shadow"
  ];
  // Semantic vars derived from the slots (azure <- 1, sky <- 2, emerald <- 3)
  const ACCENT_SEMANTIC_VARS = [
    "--accent-azure", "--accent-soft", "--accent-border", "--accent-btn-bg",
    "--accent-btn-hover", "--accent-btn-shadow", "--text-on-accent",
    "--glass-border-focus",
    "--accent-sky", "--accent-ice", "--sky-badge-bg", "--sky-badge-text", "--sky-badge-border",
    "--emerald", "--emerald-soft", "--emerald-text", "--emerald-border"
  ];

  function applyAccentColorsToDocument(colors) {
    const valid = normalizeAccentColors(colors);
    const root = document.documentElement;
    const all = [...ACCENT_SLOT_VARS, ...ACCENT_SEMANTIC_VARS];
    all.forEach((name) => root.style.removeProperty(name));

    const setSlotVars = (n, hex) => {
      const { r, g, b } = hexToRgb(hex);
      const rgba = (alpha) => `rgba(${r}, ${g}, ${b}, ${alpha})`;
      const light = shiftColor(hex, 0.24);
      const lighter = shiftColor(hex, 0.42);
      const dark = shiftColor(hex, -0.10);
      root.style.setProperty(`--accent-${n}`, hex);
      root.style.setProperty(`--accent-${n}-rgb`, `${r}, ${g}, ${b}`);
      root.style.setProperty(`--accent-${n}-soft`, rgba(0.14));
      root.style.setProperty(`--accent-${n}-border`, rgba(0.34));
      root.style.setProperty(`--accent-${n}-btn-bg`, `linear-gradient(180deg, ${light} 0%, ${dark} 100%)`);
      root.style.setProperty(`--accent-${n}-btn-hover`, `linear-gradient(180deg, ${lighter} 0%, ${light} 100%)`);
      root.style.setProperty(`--accent-${n}-shadow`, `0 6px 18px ${rgba(0.32)}, inset 0 1px 0 rgba(255, 255, 255, 0.40)`);
    };

    // Slot 1 -> primary (azure semantics, primary buttons, focus rings)
    if (valid[0]) {
      setSlotVars(1, valid[0]);
      const { r, g, b } = hexToRgb(valid[0]);
      const rgba = (alpha) => `rgba(${r}, ${g}, ${b}, ${alpha})`;
      const light = shiftColor(valid[0], 0.24);
      const lighter = shiftColor(valid[0], 0.42);
      const dark = shiftColor(valid[0], -0.10);
      const onAccent = relativeLuminance(valid[0]) > 0.45 ? "#10131a" : "#ffffff";
      root.style.setProperty("--accent-azure", valid[0]);
      root.style.setProperty("--accent-soft", rgba(0.14));
      root.style.setProperty("--accent-border", rgba(0.34));
      root.style.setProperty("--accent-btn-bg", `linear-gradient(180deg, ${light} 0%, ${dark} 100%)`);
      root.style.setProperty("--accent-btn-hover", `linear-gradient(180deg, ${lighter} 0%, ${light} 100%)`);
      root.style.setProperty("--accent-btn-shadow", `0 6px 18px ${rgba(0.32)}, inset 0 1px 0 rgba(255, 255, 255, 0.40)`);
      root.style.setProperty("--text-on-accent", onAccent);
      root.style.setProperty("--glass-border-focus", rgba(0.72));
    }

    // Slot 2 -> secondary (sky / ice semantics)
    if (valid[1]) {
      setSlotVars(2, valid[1]);
      const { r, g, b } = hexToRgb(valid[1]);
      const rgba = (alpha) => `rgba(${r}, ${g}, ${b}, ${alpha})`;
      const lighter = shiftColor(valid[1], 0.42);
      root.style.setProperty("--accent-sky", valid[1]);
      root.style.setProperty("--accent-ice", lighter);
      root.style.setProperty("--sky-badge-bg", rgba(0.14));
      root.style.setProperty("--sky-badge-text", lighter);
      root.style.setProperty("--sky-badge-border", rgba(0.30));
    }

    // Slot 3 -> tertiary (emerald / status-ok semantics)
    if (valid[2]) {
      setSlotVars(3, valid[2]);
      const { r, g, b } = hexToRgb(valid[2]);
      const rgba = (alpha) => `rgba(${r}, ${g}, ${b}, ${alpha})`;
      const text = shiftColor(valid[2], 0.30);
      root.style.setProperty("--emerald", valid[2]);
      root.style.setProperty("--emerald-soft", rgba(0.15));
      root.style.setProperty("--emerald-text", text);
      root.style.setProperty("--emerald-border", rgba(0.32));
    }

    return valid;
  }

  function normalizeTheme(themeId) {
    const key = String(themeId || "").trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(THEMES, key) ? key : DEFAULT_THEME;
  }

  function readSavedTheme() {
    try {
      return normalizeTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
    } catch (_) {
      return DEFAULT_THEME;
    }
  }

  function writeSavedTheme(themeId) {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, normalizeTheme(themeId));
    } catch (_) {
      // Ignore storage failures in restricted WebViews
    }
  }

  function applyThemeToDocument(themeId) {
    const valid = normalizeTheme(themeId);
    const meta = THEMES[valid];
    document.documentElement.setAttribute("data-theme", valid);
    const schemeMeta = document.querySelector('meta[name="color-scheme"]');
    if (schemeMeta) {
      schemeMeta.setAttribute("content", meta.scheme);
    }
    return valid;
  }

  // Paint persisted theme, glass material, wallpaper, glass tint, and accents
  // synchronously before body parses to prevent flicker
  const initialTheme = applyThemeToDocument(readSavedTheme());
  const initialGlassMode = applyGlassModeToDocument(readSavedGlassMode());
  const initialWallpaper = applyWallpaperToDocument(readSavedWallpaper());
  const initialGlassTint = applyGlassTintToDocument(readSavedGlassTint());
  const initialAccentColors = applyAccentColorsToDocument(readSavedAccentColors());

  // =========================================================================
  // Typography — interface font family + auto UI scaling.
  // Every font ships a size factor (x-height / width compensation): wider or
  // smaller-x-height typefaces get the UI zoomed so controls keep their
  // intended density (e.g. Verdana shrinks to 0.93, Times grows to 1.04).
  // The user's manual UI Size slider (0.90–1.15) multiplies on top. Applied
  // via --font-sans on <html> and zoom on .app-shell; the studio3d iframe
  // mirrors both through localStorage.
  // =========================================================================
  const FONT_STORAGE_KEY = "cloudcode.fontFamily";
  const UI_SCALE_STORAGE_KEY = "cloudcode.uiScale";

  const FONT_FAMILIES = {
    system: {
      id: "system", name: "System UI", scale: 1.0,
      stack: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable", "Segoe UI", Roboto, system-ui, sans-serif'
    },
    segoe: {
      id: "segoe", name: "Segoe UI", scale: 1.0,
      stack: '"Segoe UI Variable", "Segoe UI", Tahoma, Geneva, sans-serif'
    },
    helvetica: {
      id: "helvetica", name: "Helvetica / Arial", scale: 0.99,
      stack: '"Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif'
    },
    roboto: {
      id: "roboto", name: "Roboto", scale: 1.0,
      stack: 'Roboto, "Segoe UI", "Helvetica Neue", Arial, sans-serif'
    },
    verdana: {
      id: "verdana", name: "Verdana", scale: 0.93,
      stack: 'Verdana, Geneva, "DejaVu Sans", sans-serif'
    },
    tahoma: {
      id: "tahoma", name: "Tahoma", scale: 0.95,
      stack: 'Tahoma, Verdana, Geneva, sans-serif'
    },
    trebuchet: {
      id: "trebuchet", name: "Trebuchet MS", scale: 0.98,
      stack: '"Trebuchet MS", "Lucida Grande", "Lucida Sans Unicode", sans-serif'
    },
    georgia: {
      id: "georgia", name: "Georgia (Serif)", scale: 0.97,
      stack: 'Georgia, "Times New Roman", "Liberation Serif", serif'
    },
    times: {
      id: "times", name: "Times New Roman", scale: 1.04,
      stack: '"Times New Roman", Times, "Liberation Serif", serif'
    },
    palatino: {
      id: "palatino", name: "Palatino (Serif)", scale: 1.02,
      stack: '"Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif'
    },
    consolas: {
      id: "consolas", name: "Consolas (Mono)", scale: 1.0,
      stack: 'Consolas, "Cascadia Mono", "SF Mono", Menlo, "Liberation Mono", monospace'
    },
    courier: {
      id: "courier", name: "Courier New (Mono)", scale: 1.06,
      stack: '"Courier New", Courier, "Liberation Mono", monospace'
    },
    comic: {
      id: "comic", name: "Comic Sans MS", scale: 0.96,
      stack: '"Comic Sans MS", "Comic Neue", "Chalkboard SE", cursive'
    },
    impact: {
      id: "impact", name: "Impact (Display)", scale: 0.88,
      stack: 'Impact, "Arial Black", "Haettenschweiler", sans-serif'
    }
  };

  const DEFAULT_FONT = "system";
  const DEFAULT_UI_SCALE = 1.0;

  function normalizeFontId(fontId) {
    const key = String(fontId || "").trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(FONT_FAMILIES, key) ? key : DEFAULT_FONT;
  }

  function readSavedFont() {
    try {
      return normalizeFontId(window.localStorage.getItem(FONT_STORAGE_KEY));
    } catch (_) {
      return DEFAULT_FONT;
    }
  }

  function writeSavedFont(fontId) {
    try {
      window.localStorage.setItem(FONT_STORAGE_KEY, normalizeFontId(fontId));
    } catch (_) {
      // Ignore storage failures in restricted WebViews
    }
  }

  function readSavedUiScale() {
    try {
      const raw = parseFloat(window.localStorage.getItem(UI_SCALE_STORAGE_KEY));
      if (!isFinite(raw)) return DEFAULT_UI_SCALE;
      return Math.max(0.9, Math.min(1.15, raw));
    } catch (_) {
      return DEFAULT_UI_SCALE;
    }
  }

  function writeSavedUiScale(scale) {
    try {
      window.localStorage.setItem(UI_SCALE_STORAGE_KEY, String(Math.max(0.9, Math.min(1.15, scale))));
    } catch (_) {
      // Ignore storage failures in restricted WebViews
    }
  }

  function applyFontToDocument(fontId, uiScale) {
    const valid = normalizeFontId(fontId);
    const meta = FONT_FAMILIES[valid];
    const scale = isFinite(uiScale) ? Math.max(0.9, Math.min(1.15, uiScale)) : 1;
    const zoom = (meta.scale * scale).toFixed(4);
    const root = document.documentElement;
    root.style.setProperty("--font-sans", meta.stack);
    root.style.setProperty("--ui-zoom", zoom);
    try {
      // Mirror into localStorage for the studio3d iframe (same origin)
      window.localStorage.setItem("cloudcode.fontStack", meta.stack);
      window.localStorage.setItem("cloudcode.uiZoom", zoom);
    } catch (_) { /* restricted WebViews */ }
    return { font: valid, scale, zoom: parseFloat(zoom) };
  }

  function buildFontFamilyGrid() {
    const grid = document.getElementById("font-family-grid");
    if (!grid) return;
    grid.textContent = "";
    Object.keys(FONT_FAMILIES).forEach((id) => {
      const meta = FONT_FAMILIES[id];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "font-card";
      btn.dataset.fontPick = id;
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", "false");
      const name = document.createElement("span");
      name.className = "font-card-name";
      const nameText = document.createElement("span");
      nameText.className = "font-card-name-text";
      nameText.textContent = meta.name;
      nameText.style.fontFamily = meta.stack;
      nameText.title = meta.name;
      name.appendChild(nameText);
      const sample = document.createElement("span");
      sample.className = "font-card-sample";
      sample.textContent = "Aa";
      sample.style.fontFamily = meta.stack;
      const scaleTag = document.createElement("span");
      scaleTag.className = "font-card-scale mono";
      scaleTag.textContent = "auto " + Math.round(meta.scale * 100) + "%";
      name.appendChild(scaleTag);
      const check = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      check.setAttribute("class", "icon icon-xs font-card-check");
      check.setAttribute("viewBox", "0 0 24 24");
      check.setAttribute("fill", "none");
      check.setAttribute("stroke", "currentColor");
      check.setAttribute("stroke-width", "2.6");
      check.setAttribute("stroke-linecap", "round");
      check.setAttribute("stroke-linejoin", "round");
      check.setAttribute("aria-hidden", "true");
      const poly = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
      poly.setAttribute("points", "20 6 9 17 4 12");
      check.appendChild(poly);
      btn.appendChild(sample);
      btn.appendChild(name);
      btn.appendChild(scaleTag);
      btn.appendChild(check);
      grid.appendChild(btn);
    });
  }

  function syncFontUI() {
    const meta = FONT_FAMILIES[state.font] || FONT_FAMILIES[DEFAULT_FONT];
    const badge = $("#font-active-badge");
    if (badge) badge.textContent = meta.name;

    $$(".font-card[data-font-pick]").forEach((el) => {
      const active = el.dataset.fontPick === meta.id;
      el.classList.toggle("active", active);
      el.setAttribute("aria-checked", active ? "true" : "false");
    });

    const slider = $("#set-ui-size");
    if (slider && document.activeElement !== slider) slider.value = String(state.uiScale);
    const valueLabel = $("#ui-size-value");
    if (valueLabel) valueLabel.textContent = Math.round(state.uiScale * 100) + "%";
  }

  async function setFontFamily(fontId, persist = true, notify = false) {
    const valid = normalizeFontId(fontId);
    const result = applyFontToDocument(valid, state.uiScale);
    state.font = valid;
    state.uiScale = result.scale;
    state.config.fontFamily = valid;
    state.config.uiScale = result.scale;
    writeSavedFont(valid);
    syncFontUI();

    if (notify) {
      showToast(`Font: ${FONT_FAMILIES[valid].name}`, "info", "font-family");
    }

    if (persist) {
      try {
        await callBackend("SaveConfig", {
          ...state.config,
          language: "en",
          theme: state.theme,
          accentColors: [...state.accentColors],
          accentColor: state.accentColors[0] || "",
          glassMode: state.glassMode,
          wallpaper: state.wallpaper,
          glassTint: state.glassTint,
          xmasSnow: state.xmasSnow,
          fontFamily: valid,
          uiScale: result.scale
        });
      } catch (_) {
        // Non-fatal if backend persistence is unavailable
      }
    }
  }

  async function setUiScale(scale, persist = true, notify = false) {
    const result = applyFontToDocument(state.font, scale);
    state.uiScale = result.scale;
    state.config.uiScale = result.scale;
    writeSavedUiScale(result.scale);
    syncFontUI();

    if (notify) {
      showToast(`UI size: ${Math.round(result.scale * 100)}%`, "info", "ui-scale");
    }

    if (persist) {
      try {
        await callBackend("SaveConfig", {
          ...state.config,
          language: "en",
          theme: state.theme,
          accentColors: [...state.accentColors],
          accentColor: state.accentColors[0] || "",
          glassMode: state.glassMode,
          wallpaper: state.wallpaper,
          glassTint: state.glassTint,
          xmasSnow: state.xmasSnow,
          fontFamily: state.font,
          uiScale: result.scale
        });
      } catch (_) {
        // Non-fatal if backend persistence is unavailable
      }
    }
  }

  const initialFont = readSavedFont();
  const initialUiScale = readSavedUiScale();
  applyFontToDocument(initialFont, initialUiScale);
  applySiderailCollapsed(readSavedSiderailCollapsed());

  // =========================================================================
  // Collapsible Side Rail — icon-only collapsed mode (persisted).
  // Applies `siderail-collapsed` on <html> so the pre-body paint can restore
  // the saved state without a flash. Ctrl/Cmd+B toggles from anywhere.
  // =========================================================================
  const SIDERAIL_COLLAPSED_KEY = "cloudcode.siderailCollapsed";

  function readSavedSiderailCollapsed() {
    try {
      return window.localStorage.getItem(SIDERAIL_COLLAPSED_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function writeSavedSiderailCollapsed(collapsed) {
    try {
      window.localStorage.setItem(SIDERAIL_COLLAPSED_KEY, collapsed ? "1" : "0");
    } catch (_) {
      // Ignore storage failures in restricted WebViews
    }
  }

  function applySiderailCollapsed(collapsed) {
    document.documentElement.classList.toggle("siderail-collapsed", Boolean(collapsed));
    return Boolean(collapsed);
  }

  function setSiderailCollapsed(collapsed, persist = true) {
    const next = applySiderailCollapsed(collapsed);
    state.siderailCollapsed = next;
    const btn = $("#siderail-collapse-btn");
    if (btn) {
      btn.setAttribute("aria-expanded", next ? "false" : "true");
      btn.setAttribute("aria-label", next ? "Expand side rail" : "Collapse side rail");
      btn.title = next ? "Expand side rail (Ctrl+B)" : "Collapse side rail (Ctrl+B)";
    }
    if (persist) writeSavedSiderailCollapsed(next);
    return next;
  }

  function bindSiderailCollapse() {
    const btn = $("#siderail-collapse-btn");
    if (btn) {
      btn.addEventListener("click", () => {
        setSiderailCollapsed(!state.siderailCollapsed, true);
      });
    }
    document.addEventListener("keydown", (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && String(ev.key).toLowerCase() === "b") {
        const t = ev.target;
        if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
        ev.preventDefault();
        setSiderailCollapsed(!state.siderailCollapsed, true);
      }
    });
    setSiderailCollapsed(readSavedSiderailCollapsed(), false);
  }

  // =========================================================================
  // View Metadata & Supported AI Platforms (16)
  // =========================================================================
  const VIEW_META = {
    dashboard: {
      title: "Overview",
      subtitle: "Bridge status, Roblox Studio detection, and MCP workspace"
    },
    mcp: {
      title: "MCP Servers",
      subtitle: "Manage local MCP servers, restart instances, or launch supported AI web platforms"
    },
    "ai-list": {
      title: "Supported AI Platforms",
      subtitle: "Launch working AI web assistants directly in your browser"
    },
    studio3d: {
      title: "3D Studio",
      subtitle: "Built-in parametric 3D modeling, PBR lighting, textures, and native export"
    },
    animstudio: {
      title: "Animation Studio",
      subtitle: "Blender-style rigging, Auto-Rig, keyframe timeline, and direct Roblox Studio export"
    },
    playground: {
      title: "Tool Playground",
      subtitle: "Inspect JSON schemas and run discovered MCP tools live"
    },
    cloudconnect: {
      title: "CloudConnect",
      subtitle: "Pair your phone via QR code or the ADB USB tunnel for remote sessions"
    },
    vault: {
      title: "Cloud & Local Vault",
      subtitle: "Zero-download pCloud asset streaming (guides, renders, icons, 3D models) and local saved models"
    },
    skills: {
      title: "Skills",
      subtitle: "Browse, edit, and save local Markdown (.md) skill files"
    },
    logs: {
      title: "Live Logs",
      subtitle: "Real-time log stream from the bridge and MCP servers"
    },
    settings: {
      title: "Settings",
      subtitle: "Appearance themes, accent colors, liquid glass material, bridge, Roblox Studio, and skills directory"
    },
    api: {
      title: "AI Chat",
      subtitle: "A full streaming AI chat — pick a provider in the sidebar (Ollama, NVIDIA NIM, Anthropic, OpenAI, OpenRouter, Gemini, Groq, DeepSeek, custom) or try the offline demo assistant"
    }
  };

  // =========================================================================
  // API Provider Registry (Ollama + NVIDIA NIM + Anthropic + OpenAI-compatible)
  // kind: "ollama" | "openai" | "anthropic" | "gemini"
  // =========================================================================
  const API_PROVIDERS = [
    {
      id: "demo",
      name: "Demo Assistant",
      kind: "demo",
      tag: "Demo",
      requiresKey: false,
      baseURL: "",
      model: "demo-assistant",
      keyURL: "",
      gradient: "linear-gradient(135deg, #f2c14e 0%, #e0443e 100%)",
      description: "Offline demo assistant — try the full chat experience instantly, no key and no network required."
    },
    {
      id: "ollama",
      name: "Ollama",
      kind: "ollama",
      tag: "Local",
      requiresKey: false,
      baseURL: "http://127.0.0.1:11434",
      model: "llama3.1",
      keyURL: "https://ollama.com",
      gradient: "linear-gradient(135deg, #34d399 0%, #0ea5e9 100%)",
      description: "Run open models fully offline on your own machine — no API key needed."
    },
    {
      id: "nvidia-nim",
      name: "NVIDIA NIM",
      kind: "openai",
      tag: "Cloud",
      requiresKey: true,
      baseURL: "https://integrate.api.nvidia.com/v1",
      model: "meta/llama-3.3-70b-instruct",
      keyURL: "https://build.nvidia.com",
      gradient: "linear-gradient(135deg, #76b900 0%, #4d7c0f 100%)",
      description: "NVIDIA-hosted inference microservices for Llama, Nemotron, and more."
    },
    {
      id: "anthropic",
      name: "Anthropic",
      kind: "anthropic",
      tag: "Cloud",
      requiresKey: true,
      baseURL: "https://api.anthropic.com",
      model: "claude-sonnet-4-5",
      keyURL: "https://console.anthropic.com/settings/keys",
      gradient: "linear-gradient(135deg, #d97706 0%, #fbbf24 100%)",
      description: "Claude models — high-precision coding and long-context reasoning."
    },
    {
      id: "openai",
      name: "OpenAI",
      kind: "openai",
      tag: "Cloud",
      requiresKey: true,
      baseURL: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      keyURL: "https://platform.openai.com/api-keys",
      gradient: "linear-gradient(135deg, #10b981 0%, #059669 100%)",
      description: "GPT family via the official OpenAI API."
    },
    {
      id: "openrouter",
      name: "OpenRouter",
      kind: "openai",
      tag: "Cloud",
      requiresKey: true,
      baseURL: "https://openrouter.ai/api/v1",
      model: "openai/gpt-4o-mini",
      keyURL: "https://openrouter.ai/keys",
      gradient: "linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)",
      description: "One key, hundreds of models from every major lab."
    },
    {
      id: "gemini",
      name: "Google Gemini",
      kind: "gemini",
      tag: "Cloud",
      requiresKey: true,
      baseURL: "https://generativelanguage.googleapis.com/v1beta",
      model: "gemini-2.0-flash",
      keyURL: "https://aistudio.google.com/apikey",
      gradient: "linear-gradient(135deg, #4285f4 0%, #38bdf8 100%)",
      description: "Gemini Pro & Flash with the generous free tier."
    },
    {
      id: "groq",
      name: "Groq",
      kind: "openai",
      tag: "Cloud",
      requiresKey: true,
      baseURL: "https://api.groq.com/openai/v1",
      model: "llama-3.3-70b-versatile",
      keyURL: "https://console.groq.com/keys",
      gradient: "linear-gradient(135deg, #f43f5e 0%, #fb7185 100%)",
      description: "Ultra-fast LPU inference for Llama and Mixtral models."
    },
    {
      id: "deepseek",
      name: "DeepSeek",
      kind: "openai",
      tag: "Cloud",
      requiresKey: true,
      baseURL: "https://api.deepseek.com/v1",
      model: "deepseek-chat",
      keyURL: "https://platform.deepseek.com/api_keys",
      gradient: "linear-gradient(135deg, #2563eb 0%, #60a5fa 100%)",
      description: "DeepSeek V3 & R1 reasoning at very low cost."
    },
    {
      id: "custom",
      name: "Custom Endpoint",
      kind: "openai",
      tag: "Custom",
      requiresKey: false,
      baseURL: "",
      model: "",
      keyURL: "",
      gradient: "linear-gradient(135deg, #64748b 0%, #94a3b8 100%)",
      description: "Any OpenAI-compatible server: LM Studio, vLLM, LiteLLM, Azure, and more."
    }
  ];

  const AI_PLATFORMS = [
    {
      id: "gemini",
      name: "Google Gemini",
      url: "https://gemini.google.com/",
      domain: "gemini.google.com",
      categories: ["Recommended"],
      badge: "Recommended",
      gradient: "linear-gradient(135deg, #4285f4 0%, #60a5fa 100%)",
      iconSvg: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z"/></svg>',
      tagline: "Google's multimodal assistant for planning, reasoning, and Roblox Studio workflows."
    },
    {
      id: "aistudio",
      name: "Google AI Studio",
      url: "https://aistudio.google.com/",
      domain: "aistudio.google.com",
      categories: ["Recommended", "Coding"],
      badge: "Coding",
      gradient: "linear-gradient(135deg, #2563eb 0%, #38bdf8 100%)",
      iconSvg: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
      tagline: "Developer workbench for Gemini Pro & Flash with system instructions and long context."
    },
    {
      id: "chatgpt",
      name: "ChatGPT",
      url: "https://chatgpt.com/",
      domain: "chatgpt.com",
      categories: ["Recommended"],
      badge: "Recommended",
      gradient: "linear-gradient(135deg, #059669 0%, #34d399 100%)",
      iconSvg: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M12 4v16M4 12h16"/></svg>',
      tagline: "OpenAI conversational workspace for architecture, debugging, and iteration."
    },
    {
      id: "claude",
      name: "Claude",
      url: "https://claude.ai/",
      domain: "claude.ai",
      categories: ["Recommended", "Coding"],
      badge: "Coding",
      gradient: "linear-gradient(135deg, #d97706 0%, #fbbf24 100%)",
      iconSvg: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4"/></svg>',
      tagline: "Anthropic's high-precision coding and Luau systems collaborator."
    },
    {
      id: "arena",
      name: "Arena (LMArena)",
      url: "https://arena.ai/",
      domain: "arena.ai",
      categories: ["Multi-Model", "Recommended"],
      badge: "Multi-Model",
      gradient: "linear-gradient(135deg, #7c3aed 0%, #a78bfa 100%)",
      iconSvg: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>',
      tagline: "Benchmark and chat with frontier models side by side in real time."
    },
    {
      id: "deepseek",
      name: "DeepSeek",
      url: "https://chat.deepseek.com/",
      domain: "chat.deepseek.com",
      categories: ["Coding"],
      badge: "Coding",
      gradient: "linear-gradient(135deg, #2563eb 0%, #60a5fa 100%)",
      iconSvg: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>',
      tagline: "Deep reasoning and code generation engine for scripts and algorithms."
    },
    {
      id: "kimi",
      name: "Kimi",
      url: "https://www.kimi.com/",
      domain: "www.kimi.com",
      categories: ["Coding", "Recommended"],
      badge: "Recommended",
      gradient: "linear-gradient(135deg, #0d9488 0%, #2dd4bf 100%)",
      iconSvg: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
      tagline: "Long-context coding and technical analysis workspace from Moonshot AI."
    },
    {
      id: "qwen",
      name: "Qwen Chat",
      url: "https://chat.qwen.ai/",
      domain: "chat.qwen.ai",
      categories: ["Coding", "Multi-Model"],
      badge: "Multi-Model",
      gradient: "linear-gradient(135deg, #4f46e5 0%, #818cf8 100%)",
      iconSvg: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 9h6v6H9z"/></svg>',
      tagline: "Alibaba's Qwen family chat with coding, vision, and reasoning modes."
    },
    {
      id: "grok",
      name: "Grok",
      url: "https://grok.com/",
      domain: "grok.com",
      categories: ["General"],
      badge: "General",
      gradient: "linear-gradient(135deg, #334155 0%, #64748b 100%)",
      iconSvg: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><line x1="8" y1="16" x2="16" y2="8"/></svg>',
      tagline: "Fast conversational assistant with real-time web context and reasoning."
    },
    {
      id: "mistral",
      name: "Mistral Le Chat",
      url: "https://chat.mistral.ai/",
      domain: "chat.mistral.ai",
      categories: ["Coding"],
      badge: "Coding",
      gradient: "linear-gradient(135deg, #ea580c 0%, #fb923c 100%)",
      iconSvg: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h4l4 6 4-6h4v12h-4v-6l-4 5-4-5v6H4z"/></svg>',
      tagline: "Mistral AI's fast assistant with code canvas and web search."
    },
    {
      id: "perplexity",
      name: "Perplexity",
      url: "https://www.perplexity.ai/",
      domain: "www.perplexity.ai",
      categories: ["Research"],
      badge: "Research",
      gradient: "linear-gradient(135deg, #0891b2 0%, #22d3ee 100%)",
      iconSvg: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
      tagline: "Citation-backed answer engine for Roblox API docs and research."
    },
    {
      id: "zai",
      name: "Z.ai (GLM)",
      url: "https://chat.z.ai/",
      domain: "chat.z.ai",
      categories: ["Coding"],
      badge: "Coding",
      gradient: "linear-gradient(135deg, #0284c7 0%, #38bdf8 100%)",
      iconSvg: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 6h14L5 18h14"/></svg>',
      tagline: "GLM model web workspace tuned for software development and reasoning."
    },
    {
      id: "openrouter",
      name: "OpenRouter",
      url: "https://openrouter.ai/",
      domain: "openrouter.ai",
      categories: ["Multi-Model"],
      badge: "Multi-Model",
      gradient: "linear-gradient(135deg, #9333ea 0%, #c084fc 100%)",
      iconSvg: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 11l7-4M8.5 13l7 4"/></svg>',
      tagline: "Unified chat and model router across commercial and open weights."
    },
    {
      id: "poe",
      name: "Poe",
      url: "https://poe.com/",
      domain: "poe.com",
      categories: ["Multi-Model"],
      badge: "Multi-Model",
      gradient: "linear-gradient(135deg, #db2777 0%, #f472b6 100%)",
      iconSvg: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
      tagline: "Multi-bot workspace hosting Claude, GPT, Gemini, and custom bots."
    },
    {
      id: "copilot",
      name: "Microsoft Copilot",
      url: "https://copilot.microsoft.com/",
      domain: "copilot.microsoft.com",
      categories: ["General"],
      badge: "General",
      gradient: "linear-gradient(135deg, #0ea5e9 0%, #3b82f6 100%)",
      iconSvg: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/></svg>',
      tagline: "Microsoft's daily productivity and coding companion for Windows workflows."
    },
    {
      id: "huggingchat",
      name: "HuggingChat",
      url: "https://huggingface.co/chat/",
      domain: "huggingface.co/chat",
      categories: ["Open Source"],
      badge: "Open Source",
      gradient: "linear-gradient(135deg, #d97706 0%, #f59e0b 100%)",
      iconSvg: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>',
      tagline: "Open-source model chat portal powered by Hugging Face Inference."
    }
  ];

  const LUAU_SNIPPETS = [
    {
      label: "Workspace List",
      code: "local names = {}\nfor _, child in ipairs(workspace:GetChildren()) do\n  table.insert(names, child.Name .. ' (' .. child.ClassName .. ')')\nend\nreturn table.concat(names, ', ')"
    },
    {
      label: "Create Neon Part",
      code: "local p = Instance.new('Part')\np.Name = 'CloudCodeBeacon'\np.Size = Vector3.new(4, 1, 4)\np.Position = Vector3.new(0, 5, 0)\np.Anchored = true\np.Material = Enum.Material.Neon\np.Color = Color3.fromRGB(56, 189, 248)\np.Parent = workspace\nreturn 'Created ' .. p:GetFullName()"
    },
    {
      label: "Place Info",
      code: "return {\n  PlaceId = game.PlaceId,\n  GameId = game.GameId,\n  Name = game.Name,\n  ChildCount = #workspace:GetChildren()\n}"
    },
    {
      label: "Lighting Check",
      code: "local L = game:GetService('Lighting')\nreturn string.format('ClockTime=%.2f Brightness=%.2f Tech=%s', L.ClockTime, L.Brightness, tostring(L.Technology))"
    }
  ];

  // =========================================================================
  // Preview Mode Fallback Backend (used only outside Wails runtime)
  // =========================================================================
  function createPreviewBackend() {
    let running = true;
    let uptimeSec = 247;
    let config = {
      host: "127.0.0.1",
      port: 17615,
      autoStartBridge: true,
      language: "en",
      theme: initialTheme,
      accentColor: initialAccentColors[0] || "",
      accentColors: [...initialAccentColors],
      glassMode: initialGlassMode,
      wallpaper: initialWallpaper,
      glassTint: initialGlassTint,
      xmasSnow: true,
      cloudConnectEnabled: false,
      cloudConnectPort: 17616,
      robloxStudioPath: "",
      skillsDir: "./skills",
      apiProviders: [
        { id: "ollama", enabled: true, apiKey: "", baseURL: "http://127.0.0.1:11434", model: "llama3.1" },
        { id: "nvidia-nim", enabled: false, apiKey: "", baseURL: "https://integrate.api.nvidia.com/v1", model: "meta/llama-3.3-70b-instruct" }
      ],
      mcpServers: [
        {
          name: "roblox-studio",
          command: "RobloxStudioBeta.exe",
          args: ["--mcp"],
          enabled: true,
          description: "Official Roblox Studio local MCP server"
        },
        {
          name: "filesystem-local",
          command: "npx",
          args: ["-y", "@modelcontextprotocol/server-filesystem", "."],
          enabled: false,
          description: "Optional local workspace file tools"
        }
      ]
    };

    const studioInfo = {
      found: true,
      exePath: "C:\\Users\\Developer\\AppData\\Local\\Roblox\\Versions\\version-preview\\RobloxStudioBeta.exe",
      versionDir: "C:\\Users\\Developer\\AppData\\Local\\Roblox\\Versions\\version-preview",
      mcpSupported: true,
      message: "Roblox Studio installation detected (Preview Mock)"
    };

    let skills = [
      {
        name: "roblox-luau-basics",
        filename: "roblox-luau-basics.md",
        path: "./skills/roblox-luau-basics.md",
        sizeBytes: 312,
        preview: "# Roblox Luau Basics\nBest practices for clean Luau scripts in Roblox Studio...",
        content: "# Roblox Luau Basics\n\nBest practices for clean Luau scripts in Roblox Studio.\n\n## Core Guidelines\n- Use `task.wait()` instead of legacy `wait()`.\n- Always anchor structural `Part` instances.\n- Organize shared modules inside `ReplicatedStorage`.\n\n```lua\nlocal ReplicatedStorage = game:GetService(\"ReplicatedStorage\")\nprint(\"CloudCode Desktop OSS Ready!\")\n```\n"
      },
      {
        name: "stud-modeling-basics",
        filename: "stud-modeling-basics.md",
        path: "./skills/stud-modeling-basics.md",
        sizeBytes: 248,
        preview: "# Stud Modeling Basics\nConsistent stud dimensions and CFrame alignment tips...",
        content: "# Stud Modeling Basics\n\nConsistent stud dimensions and `CFrame` alignment tips for Roblox builds.\n\n- Standard avatar height is ~5.5 studs.\n- Doorways should be at least `6 x 8` studs.\n- Group related parts inside a `Model` with a `PrimaryPart`.\n"
      }
    ];

    let logs = [
      { ts: nowTimeStr(-30), level: "INFO", source: "bridge", message: "CloudCode preview backend initialized." },
      { ts: nowTimeStr(-20), level: "INFO", source: "studio", message: "Detected Roblox Studio MCP support at version-preview." },
      { ts: nowTimeStr(-10), level: "INFO", source: "mcp", message: "Connected to roblox-studio (3 tools discovered)." },
      { ts: nowTimeStr(-3), level: "WARN", source: "mcp", message: "filesystem-local is disabled in config." }
    ];

    const sampleTools = [
      {
        server: "roblox-studio",
        name: "execute_luau",
        description: "Execute a Luau script inside the active Roblox Studio edit session and return output.",
        inputSchema: {
          type: "object",
          properties: {
            code: { type: "string", description: "Luau source code to execute" }
          },
          required: ["code"]
        }
      },
      {
        server: "roblox-studio",
        name: "get_workspace_tree",
        description: "Inspect the hierarchy of instances inside Workspace up to a given depth.",
        inputSchema: {
          type: "object",
          properties: {
            maxDepth: { type: "number", description: "Maximum traversal depth", default: 2 }
          }
        }
      },
      {
        server: "roblox-studio",
        name: "insert_part",
        description: "Insert a configured BasePart into Workspace.",
        inputSchema: {
          type: "object",
          properties: {
            name: { type: "string", default: "NewPart" },
            size: { type: "array", items: { type: "number" }, default: [4, 1, 4] }
          },
          required: ["name"]
        }
      }
    ];

    function nowTimeStr(offsetSec = 0) {
      const d = new Date(Date.now() + offsetSec * 1000);
      return d.toTimeString().slice(0, 8);
    }

    function pushLog(level, source, message) {
      const entry = { ts: nowTimeStr(), level, source, message };
      logs.push(entry);
      if (logs.length > 500) logs.shift();
      return entry;
    }

    // CloudConnect preview state (QR pairing + ADB USB tunnel)
    const ccQRDataUrl = "assets/preview-cloudconnect-qr.png";
    let ccRunning = true;
    let ccVersion = "1.0.0";
    let ccPairing = {
      token: "c9f31b8e24a7",
      pin: "482913",
      url: "http://192.168.1.42:17616/#token=c9f31b8e24a7",
      qrCodePng: ccQRDataUrl,
      expiresAt: Date.now() + 15 * 60 * 1000,
      usbUrl: "http://127.0.0.1:17616/#token=c9f31b8e24a7"
    };
    let ccTunnelActive = false;
    let ccDevices = [
      { id: "dev-001", name: "Pixel 9 Pro", ip: "192.168.1.55", lastSeenAt: Date.now() - 120000, connected: true },
      { id: "dev-002", name: "Galaxy S24", ip: "192.168.1.61", lastSeenAt: Date.now() - 3600000, connected: false }
    ];

    function ccStatusPayload() {
      return {
        running: ccRunning,
        host: "192.168.1.42",
        port: config.cloudConnectPort || 17616,
        url: ccRunning ? `http://192.168.1.42:${config.cloudConnectPort || 17616}` : "",
        clients: ccRunning ? ccDevices.filter((d) => d.connected).length : 0,
        devices: ccDevices.map((d) => ({ ...d })),
        version: ccVersion
      };
    }

    function makePairingToken() {
      const chars = "0123456789abcdef";
      let out = "";
      for (let i = 0; i < 12; i++) out += chars[Math.floor(Math.random() * 16)];
      return out;
    }

    function makePin() {
      let out = "";
      for (let i = 0; i < 6; i++) out += String(Math.floor(Math.random() * 10));
      return out;
    }

    function ccUsbPayload() {
      const port = config.cloudConnectPort || 17616;
      return {
        adbPath: "C:\\platform-tools\\adb.exe",
        adbFound: true,
        devices: ["29a3ffb1"],
        tunnelActive: ccTunnelActive,
        tunnelPort: ccTunnelActive ? port : 0,
        lanIPs: ["192.168.1.42", "172.20.10.2"],
        tetherIPs: ["172.20.10.2"],
        message: ccTunnelActive
          ? `ADB tunnel active on 127.0.0.1:${port} (device 29a3ffb1)`
          : "ADB ready — 1 USB device attached. Enable the tunnel to pair offline."
      };
    }

    return {
      async GetStatus() {
        return {
          running,
          host: config.host,
          port: config.port,
          wsUrl: `ws://${config.host}:${config.port}`,
          clients: running ? 1 : 0,
          studioFound: studioInfo.found,
          studioPath: config.robloxStudioPath || studioInfo.exePath,
          mcpCount: config.mcpServers.length,
          toolCount: sampleTools.length,
          version: "0.1.0",
          uptimeSec: running ? uptimeSec : 0
        };
      },
      async StartBridge() {
        running = true;
        uptimeSec = 1;
        pushLog("INFO", "bridge", `Bridge listening on ws://${config.host}:${config.port}`);
        return { ok: true, message: "Bridge started", error: "" };
      },
      async StopBridge() {
        running = false;
        uptimeSec = 0;
        pushLog("WARN", "bridge", "Bridge stopped by user.");
        return { ok: true, message: "Bridge stopped", error: "" };
      },
      async GetCloudConnectStatus() {
        return ccStatusPayload();
      },
      async StartCloudConnect() {
        ccRunning = true;
        pushLog("INFO", "cloudconnect", `CloudConnect listening on http://192.168.1.42:${config.cloudConnectPort || 17616}`);
        return { ok: true, message: "CloudConnect started", error: "" };
      },
      async StopCloudConnect() {
        ccRunning = false;
        pushLog("WARN", "cloudconnect", "CloudConnect stopped by user.");
        return { ok: true, message: "CloudConnect stopped", error: "" };
      },
      async GenerateCloudConnectPairing() {
        const port = config.cloudConnectPort || 17616;
        const token = makePairingToken();
        const pin = makePin();
        ccPairing = {
          token,
          pin,
          url: `http://192.168.1.42:${port}/#token=${token}`,
          qrCodePng: ccQRDataUrl,
          expiresAt: Date.now() + 15 * 60 * 1000,
          usbUrl: `http://127.0.0.1:${port}/#token=${token}`
        };
        pushLog("INFO", "cloudconnect", `Generated pairing token ${token} (PIN ${pin}, expires in 15 min)`);
        return { ...ccPairing };
      },
      async ListCloudConnectDevices() {
        return ccDevices.map((d) => ({ ...d }));
      },
      async RevokeCloudConnectDevice(id) {
        const before = ccDevices.length;
        ccDevices = ccDevices.filter((d) => d.id !== id);
        if (ccDevices.length !== before) {
          pushLog("WARN", "cloudconnect", `Revoked paired device ${id}`);
        }
        return { ok: ccDevices.length !== before, message: "Device revoked", error: "" };
      },
      async GetCloudConnectUSB() {
        return ccUsbPayload();
      },
      async SetCloudConnectADBTunnel(enabled) {
        ccTunnelActive = Boolean(enabled);
        pushLog(ccTunnelActive ? "INFO" : "WARN", "cloudconnect", `ADB USB tunnel ${ccTunnelActive ? "enabled" : "disabled"}.`);
        return {
          ok: true,
          message: ccTunnelActive ? "ADB USB tunnel enabled" : "ADB USB tunnel disabled",
          error: ""
        };
      },
      async GetConfig() {
        return JSON.parse(JSON.stringify(config));
      },
      async SaveConfig(cfg) {
        config = {
          ...JSON.parse(JSON.stringify(cfg)),
          language: "en",
          theme: normalizeTheme(cfg && cfg.theme)
        };
        pushLog("INFO", "config", `Configuration saved (port=${config.port}, theme=${config.theme}).`);
        return { ok: true, message: "Saved", error: "" };
      },
      // Cloud & Local Vault preview mocks so the Vault view is fully
      // interactive in Preview Mode (shapes match the Wails contract).
      async GetCloudVaultStatus() {
        return {
          indexing: false,
          indexed: true,
          totalFiles: 41230,
          sources: [
            { label: "BetterVault", url: "", fileCount: 21318, kind: "mixed", managed: true },
            { label: "StudModel", url: "", fileCount: 9820, kind: "zip", managed: true },
            { label: "For Icon", url: "", fileCount: 6412, kind: "folder", managed: true },
            { label: "MapGen", url: "", fileCount: 3680, kind: "folder", managed: true }
          ]
        };
      },
      async SearchCloudVault(query, ext, limit) {
        const q = String(query || "").trim().toLowerCase();
        const all = [
          { name: "stud-modeling-basics.md", path: "guides/stud-modeling-basics.md", size: 41230 },
          { name: "stud-voxel-house.glb", path: "models/stud-voxel-house.glb", size: 1834921 },
          { name: "stud-terrain-paint.png", path: "textures/stud-terrain-paint.png", size: 943218 },
          { name: "icon-rank-gold.svg", path: "icons/icon-rank-gold.svg", size: 12842 },
          { name: "icon-currency-gem.png", path: "icons/icon-currency-gem.png", size: 52931 },
          { name: "map-builder-template.md", path: "guides/map-builder-template.md", size: 22910 },
          { name: "house-kit-tutorial.md", path: "guides/house-kit-tutorial.md", size: 18773 }
        ];
        const max = Number(limit) || 40;
        return all
          .filter((f) => (!q || f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q)))
          .filter((f) => (!ext || f.name.toLowerCase().endsWith("." + String(ext).toLowerCase())))
          .slice(0, max);
      },
      async ListLocalVault() {
        return [
          { id: "lv-001", title: "Cabin House Spec", kind: "model", summary: "Stud-voxel cabin with porch and chimney", tags: ["house", "voxel"] },
          { id: "lv-002", title: "Gold Rank UI Notes", kind: "note", summary: "Icon sizing and rarity color tokens", tags: ["ui"] }
        ];
      },
      async ListCheckpoints() {
        return [
          { id: "cp-001", name: "After combat-server scaffold", note: "Combat loop + damage numbers wired", createdAt: "2026-12-03 14:52" },
          { id: "cp-002", name: "Map layout v3 blocked", note: "Spawn zones + cover placed", createdAt: "2026-12-03 13:10" }
        ];
      },
      async ReadSkill(filename) {
        const skill = skills.find((s) => s.filename === filename);
        if (!skill) throw new Error(`Missing backend method: ReadSkill`);
        return { ...skill };
      },
      async AddCloudVaultURL(url) {
        const value = String(url || "").trim();
        if (!/^(https:\/\/|http:\/\/)/.test(value)) {
          return { ok: false, message: "", error: "Invalid share link" };
        }
        pushLog("INFO", "vault", `Added cloud vault source ${value.slice(0, 42)}...`);
        return { ok: true, message: "Added", error: "" };
      },
      async RefreshCloudVault() {
        pushLog("INFO", "vault", "Cloud vault index refreshed (Preview Mode).");
        return { ok: true, message: "Refreshed", error: "" };
      },
      async RemoveCloudVaultURL(url) {
        pushLog("WARN", "vault", "Removed cloud vault source.");
        return { ok: true, message: "Removed", error: "" };
      },
      async DeleteLocalVaultItem(id) {
        pushLog("WARN", "vault", `Deleted local vault item ${id}`);
        return { ok: true, message: "Deleted", error: "" };
      },
      async DetectRobloxStudio() {
        pushLog("INFO", "studio", "Re-scanned local Roblox Studio installation.");
        return { ...studioInfo };
      },
      async GetSystemHardwareInfo() {
        const cores = Number(navigator.hardwareConcurrency) || 4;
        const ramGB = Number(navigator.deviceMemory) || 8;
        const totalRamMB = Math.round(ramGB * 1024);
        const lowSpec = totalRamMB <= 8192 || cores <= 4;
        return {
          totalRamMB,
          availRamMB: Math.round(totalRamMB * 0.45),
          cpuCores: cores,
          lowSpec,
          reason: lowSpec ? `${ramGB} GB RAM, ${cores} CPU threads` : ""
        };
      },
      async ListMCPServers() {
        return config.mcpServers.map((s) => ({
          name: s.name,
          enabled: Boolean(s.enabled),
          running: Boolean(s.enabled && running),
          toolCount: s.name === "roblox-studio" && s.enabled ? sampleTools.length : 0,
          lastError: "",
          command: [s.command, ...(Array.isArray(s.args) ? s.args : [])].join(" ").trim()
        }));
      },
      async RestartMCPServer(name) {
        pushLog("INFO", "mcp", `Restarted MCP server "${name}".`);
        return { ok: true, message: `Restarted ${name}`, error: "" };
      },
      async ListTools() {
        const enabledNames = new Set(config.mcpServers.filter((s) => s.enabled).map((s) => s.name));
        return sampleTools.filter((t) => enabledNames.has(t.server));
      },
      async CallTool(server, tool, argsJSON) {
        const start = performance.now();
        await new Promise((r) => setTimeout(r, 140));
        let parsed = {};
        try {
          parsed = argsJSON ? JSON.parse(argsJSON) : {};
        } catch (err) {
          return { ok: false, server, tool, durationMs: Math.round(performance.now() - start), output: "", error: err.message };
        }
        pushLog("INFO", "playground", `Executed ${server}/${tool}`);
        const output = JSON.stringify(
          {
            preview: true,
            server,
            tool,
            receivedArgs: parsed,
            result: tool === "execute_luau" ? "Luau script evaluated (preview mock)" : "OK"
          },
          null,
          2
        );
        return {
          ok: true,
          server,
          tool,
          durationMs: Math.max(12, Math.round(performance.now() - start)),
          output,
          error: ""
        };
      },
      async ListSkills() {
        return skills.map((s) => ({ ...s }));
      },
      async SaveSkill(filename, content) {
        const clean = filename.endsWith(".md") ? filename : `${filename}.md`;
        const name = clean.replace(/\.md$/i, "");
        const sizeBytes = new Blob([content]).size;
        const preview = content.split("\n").slice(0, 2).join("\n");
        const existing = skills.find((s) => s.filename === clean);
        if (existing) {
          existing.content = content;
          existing.sizeBytes = sizeBytes;
          existing.preview = preview;
        } else {
          skills.push({
            name,
            filename: clean,
            path: `${config.skillsDir}/${clean}`,
            sizeBytes,
            preview,
            content
          });
        }
        pushLog("INFO", "skills", `Saved skill ${clean}`);
        return { ok: true, message: "Skill saved", error: "" };
      },
      async DeleteSkill(filename) {
        skills = skills.filter((s) => s.filename !== filename);
        pushLog("WARN", "skills", `Deleted skill ${filename}`);
        return { ok: true, message: "Skill deleted", error: "" };
      },
      async GetLogs(limit) {
        const n = Number(limit) || 200;
        return logs.slice(-n);
      },
      async ClearLogs() {
        logs = [];
        return { ok: true, message: "Cleared", error: "" };
      },
      async OpenExternalURL(rawURL) {
        let parsed;
        try {
          parsed = new URL(String(rawURL || "").trim());
        } catch (_) {
          return { ok: false, message: "", error: "Invalid URL" };
        }
        if (parsed.protocol !== "https:") {
          return { ok: false, message: "", error: "Only https:// URLs are allowed" };
        }
        window.open(parsed.toString(), "_blank", "noopener,noreferrer");
        pushLog("INFO", "ai-list", `Opening external AI URL: ${parsed.host}`);
        return { ok: true, message: `Opened ${parsed.host}`, error: "" };
      },
      async TestAPIProvider(provider) {
        // Preview-mode simulation: Ollama (local) succeeds; cloud providers
        // require a non-empty key, then simulate a successful handshake.
        const providerId = String((provider && provider.id) || "");
        const meta = API_PROVIDERS.find((p) => p.id === providerId);
        const kind = meta ? meta.kind : "openai";
        const needsKey = Boolean(meta && meta.requiresKey);
        const key = provider ? String(provider.apiKey || "").trim() : "";
        const base = provider ? String(provider.baseURL || "").trim() : "";

        await new Promise((resolve) => setTimeout(resolve, 650));

        if (kind === "demo") {
          return { ok: true, latencyMs: 0, models: ["demo-assistant"], message: "Demo assistant ready (offline)" };
        }
        if (!base && kind !== "ollama") {
          return { ok: false, latencyMs: 0, models: [], message: "Base URL is required" };
        }
        if (needsKey && !key) {
          return { ok: false, latencyMs: 0, models: [], message: "API key is required for this provider" };
        }

        const sampleModels = {
          demo: ["demo-assistant"],
          ollama: ["llama3.1:8b", "qwen2.5-coder:14b", "mistral-nemo:12b", "gemma2:9b"],
          "nvidia-nim": ["meta/llama-3.3-70b-instruct", "nvidia/llama-3.1-nemotron-70b-instruct", "deepseek-ai/deepseek-r1"],
          anthropic: ["claude-sonnet-4-5", "claude-opus-4-1", "claude-haiku-4-5", "claude-3-5-haiku-latest"],
          openai: ["gpt-4o-mini", "gpt-4o", "o4-mini"],
          gemini: ["gemini-2.0-flash", "gemini-2.0-flash-lite", "gemini-1.5-pro"],
          groq: ["llama-3.3-70b-versatile", "mixtral-8x7b-32768"],
          deepseek: ["deepseek-chat", "deepseek-reasoner"],
          openrouter: ["openai/gpt-4o-mini", "anthropic/claude-sonnet-4-5", "meta-llama/llama-3.3-70b-instruct"],
          custom: ["custom-model-1", "custom-model-2"]
        };
        const models = sampleModels[providerId] || sampleModels.custom;
        pushLog("INFO", "api", `Tested provider ${providerId} (Preview Mode simulation)`);
        return {
          ok: true,
          latencyMs: 90 + Math.floor(Math.random() * 140),
          models,
          message: `Connected — ${models.length} models available (simulated)`
        };
      },
      async SaveBinaryFile(suggestedName, base64Data) {
        const cleanName = String(suggestedName || "model.glb").trim().split(/[\\/]/).pop().replace(/^\.+/, "") || "model.glb";
        const b64 = String(base64Data || "").replace(/^data:[^;]+;base64,/, "").replace(/\s+/g, "");
        if (!b64) {
          return { ok: false, message: "", error: "Empty file payload" };
        }
        try {
          const bin = atob(b64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          const blob = new Blob([bytes], { type: "application/octet-stream" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = cleanName;
          a.style.display = "none";
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => {
            try { URL.revokeObjectURL(url); } catch (_) {}
          }, 15000);
          pushLog("INFO", "studio3d", `Exported ${cleanName} (${bytes.byteLength} bytes, Preview Mode)`);
          return { ok: true, message: `Saved ${cleanName}`, error: "" };
        } catch (err) {
          return { ok: false, message: "", error: err && err.message ? err.message : "Invalid base64 payload" };
        }
      },
      async CompleteStudio3DExec(reqId, resultJSON) {
        // Preview Mode acknowledges AI MCP studio3d executions immediately
        pushLog("INFO", "studio3d", `Completed studio3d exec ${reqId} (Preview Mode).`);
        return { ok: true, message: "Completed", error: "" };
      }
    };
  }

  // =========================================================================
  // Backend Bridge Wrapper
  // =========================================================================
  const isWails = Boolean(window.go && window.go.main && window.go.main.App);
  const api = isWails ? window.go.main.App : createPreviewBackend();

  async function callBackend(methodName, ...args) {
    if (typeof api[methodName] !== "function") {
      throw new Error(`Missing backend method: ${methodName}`);
    }
    return api[methodName](...args);
  }

  // =========================================================================
  // Application State
  // =========================================================================
  const state = {
    theme: initialTheme,
    themeMenuOpen: false,
    glassMode: initialGlassMode,
    wallpaper: initialWallpaper,
    glassTint: initialGlassTint,
    accentColors: [...initialAccentColors],
    font: initialFont,
    uiScale: initialUiScale,
    siderailCollapsed: false,
    activeView: "dashboard",
    cmdPaletteOpen: false,
    cmdPaletteQuery: "",
    cmdPaletteIndex: 0,
    xmasSnow: true,
    potatoMode: initialPotatoMode,
    potatoPromptDismissed: initialPotatoPromptDismissed,
    hardwareInfo: null,
    status: {
      running: false,
      host: "127.0.0.1",
      port: 17615,
      wsUrl: "ws://127.0.0.1:17615",
      clients: 0,
      studioFound: false,
      studioPath: "",
      mcpCount: 0,
      toolCount: 0,
      version: "0.1.0",
      uptimeSec: 0
    },
    studio: null,
    config: {
      host: "127.0.0.1",
      port: 17615,
      autoStartBridge: true,
      language: "en",
      theme: initialTheme,
      accentColor: initialAccentColors[0] || "",
      accentColors: [...initialAccentColors],
      glassMode: initialGlassMode,
      wallpaper: initialWallpaper,
      glassTint: initialGlassTint,
      xmasSnow: true,
      potatoMode: initialPotatoMode,
      potatoPromptDismissed: initialPotatoPromptDismissed,
      cloudConnectEnabled: false,
      cloudConnectPort: 17616,
      robloxStudioPath: "",
      skillsDir: "./skills",
      apiProviders: [],
      mcpServers: []
    },
    cloudConnect: {
      activeTab: "qr",
      running: false,
      host: "",
      port: 17616,
      url: "",
      clients: 0,
      version: "",
      pairing: null,
      usb: null
    },
    logsUnseen: 0,
    apiProviders: [],
    apiTestStatus: {},
    mcpServers: [],
    mcpSearch: "",
    aiSearch: "",
    aiCategory: "All",
    tools: [],
    pgSearch: "",
    pgServerFilter: "ALL",
    selectedToolKey: null,
    pgSchemaVisible: true,
    pgLastResultText: "",
    skills: [],
    skillsSearch: "",
    selectedSkillFilename: null,
    skillIsNew: false,
    skillDirty: false,
    skillMode: "edit",
    logs: [],
    logLevelFilter: "ALL",
    logSearch: "",
    confirmResolver: null
  };

  const MAX_LOGS = 2000;

  // =========================================================================
  // DOM Helpers & Theme Synchronization
  // =========================================================================
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function escapeHtml(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function formatUptime(totalSec) {
    const sec = Math.max(0, Math.floor(Number(totalSec) || 0));
    const days = Math.floor(sec / 86400);
    const hrs = Math.floor((sec % 86400) / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    const rem = sec % 60;
    const pad = (n) => String(n).padStart(2, "0");
    if (days > 0) return `${days}d ${pad(hrs)}:${pad(mins)}:${pad(rem)}`;
    return `${pad(hrs)}:${pad(mins)}:${pad(rem)}`;
  }

  function formatBytes(bytes) {
    const b = Number(bytes) || 0;
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  }

  function syncThemeUI() {
    const meta = THEMES[state.theme] || THEMES[DEFAULT_THEME];
    const dot = $("#topbar-theme-dot");
    if (dot) dot.setAttribute("data-swatch", meta.id);

    const label = $("#topbar-theme-label");
    if (label) label.textContent = meta.name;

    const badge = $("#settings-active-theme-badge");
    if (badge) badge.textContent = meta.name;

    $$(".theme-pop-item[data-theme-pick]").forEach((el) => {
      const active = el.dataset.themePick === meta.id;
      el.classList.toggle("active", active);
      el.setAttribute("aria-checked", active ? "true" : "false");
    });

    $$(".theme-card[data-theme-pick]").forEach((el) => {
      const active = el.dataset.themePick === meta.id;
      el.classList.toggle("active", active);
      el.setAttribute("aria-checked", active ? "true" : "false");
    });
  }

  function postThemeToStudio3D(themeId) {
    const normalized = normalizeTheme(themeId || state.theme);
    for (const sel of ["#studio3d-frame", "#animstudio-frame"]) {
      const frame = $(sel);
      if (!frame || !frame.getAttribute("src") || !frame.contentWindow) continue;
      try {
        frame.contentWindow.postMessage({
          type: "cloudcode-theme",
          theme: normalized
        }, "*");
      } catch (_) {}
    }
  }

  function postVisibilityToStudio3D(visible) {
    const frame = $("#studio3d-frame");
    if (!frame || !frame.getAttribute("src") || !frame.contentWindow) return;
    try {
      frame.contentWindow.postMessage({
        type: "cloudcode-studio3d-visibility",
        visible: Boolean(visible)
      }, "*");
    } catch (_) {
      // Ignore cross-frame timing errors before frame readiness
    }
  }

  function postVisibilityToAnimStudio(visible) {
    const frame = $("#animstudio-frame");
    if (!frame || !frame.getAttribute("src") || !frame.contentWindow) return;
    try {
      frame.contentWindow.postMessage({
        type: "cloudcode-animstudio-visibility",
        visible: Boolean(visible)
      }, "*");
    } catch (_) {}
  }

  function postPotatoModeToStudios(enabled) {
    for (const sel of ["#studio3d-frame", "#animstudio-frame"]) {
      const frame = $(sel);
      if (!frame || !frame.getAttribute("src") || !frame.contentWindow) continue;
      try {
        frame.contentWindow.postMessage({
          type: "cloudcode-potato-mode",
          enabled: Boolean(enabled)
        }, "*");
      } catch (_) {}
    }
  }

  function unloadIdleStudioFrames(activeViewName) {
    if (!state.potatoMode) return;
    const targets = [
      { view: "studio3d", sel: "#studio3d-frame" },
      { view: "animstudio", sel: "#animstudio-frame" }
    ];
    for (const t of targets) {
      if (t.view === activeViewName) continue;
      const frame = $(t.sel);
      if (frame && frame.getAttribute("src")) {
        frame.removeAttribute("src");
        if (t.view === "studio3d") {
          window.__cloudcodeResetStudio3DReady?.();
        }
      }
    }
  }

  function syncPotatoModeUI() {
    const toggle = $("#set-potato-mode");
    if (toggle) toggle.checked = Boolean(state.potatoMode);
    const badge = $("#potato-mode-badge");
    if (badge) {
      badge.textContent = state.potatoMode ? "Potato Mode" : "Standard";
    }
    const hwEl = $("#potato-hw-summary");
    if (hwEl && state.hardwareInfo) {
      const hw = state.hardwareInfo;
      const ramText = hw.totalRamMB ? `${(hw.totalRamMB / 1024).toFixed(1)} GB RAM` : "Unknown RAM";
      const availText = hw.availRamMB ? ` (${(hw.availRamMB / 1024).toFixed(1)} GB free)` : "";
      const cpuText = hw.cpuCores ? `${hw.cpuCores} threads` : "";
      hwEl.textContent = `Hardware: ${ramText}${availText}${cpuText ? " · " + cpuText : ""}${hw.lowSpec ? " · Low-spec detected" : ""}`;
    }
  }

  async function setPotatoMode(enabled, persist = true, notify = false) {
    const on = applyPotatoModeToDocument(Boolean(enabled));
    state.potatoMode = on;
    state.config.potatoMode = on;
    writeSavedPotatoMode(on);
    syncPotatoModeUI();
    postPotatoModeToStudios(on);
    if (on) {
      updateXmasSnowEngine();
      unloadIdleStudioFrames(state.activeView);
    } else {
      updateXmasSnowEngine();
    }
    if (persist) {
      try {
        await callBackend("SaveConfig", {
          ...state.config,
          potatoMode: on,
          potatoPromptDismissed: Boolean(state.potatoPromptDismissed)
        });
      } catch (_) {}
    }
    if (notify) {
      showToast(
        on ? "Potato Mode enabled — visual effects disabled to save RAM" : "Potato Mode disabled — full visuals restored",
        "info",
        "potato-mode"
      );
    }
  }

  async function dismissPotatoPrompt(persist = true) {
    state.potatoPromptDismissed = true;
    state.config.potatoPromptDismissed = true;
    writeSavedPotatoPromptDismissed(true);
    const modal = $("#potato-mode-modal");
    if (modal) modal.classList.add("hidden");
    if (persist) {
      try {
        await callBackend("SaveConfig", {
          ...state.config,
          potatoMode: Boolean(state.potatoMode),
          potatoPromptDismissed: true
        });
      } catch (_) {}
    }
  }

  async function checkSystemHardwareAndPrompt() {
    try {
      const hw = await callBackend("GetSystemHardwareInfo");
      if (hw && typeof hw === "object") {
        state.hardwareInfo = hw;
        syncPotatoModeUI();
        if (hw.lowSpec && !state.potatoMode && !state.potatoPromptDismissed) {
          const specsBadge = $("#potato-modal-specs");
          if (specsBadge) {
            specsBadge.textContent = hw.reason ? `Detected: ${hw.reason}` : "Low-Spec PC Detected";
          }
          const modal = $("#potato-mode-modal");
          if (modal) modal.classList.remove("hidden");
        }
      }
    } catch (_) {
      // Non-fatal hardware check failure
    }
  }

  // =========================================================================
  // Glass Material & Accent Setters
  // =========================================================================
  function syncGlassUI() {
    const meta = GLASS_MODES[state.glassMode] || GLASS_MODES[DEFAULT_GLASS_MODE];
    const badge = $("#glass-mode-badge");
    if (badge) badge.textContent = meta.name;

    $$(".glass-mode-card[data-glass-pick]").forEach((el) => {
      const active = el.dataset.glassPick === meta.id;
      el.classList.toggle("active", active);
      el.setAttribute("aria-checked", active ? "true" : "false");
    });

    // Quick pill popover chips (Theme & Glass Material popover)
    $$(".glass-pop-chip[data-glass-pick]").forEach((el) => {
      const active = el.dataset.glassPick === meta.id;
      el.classList.toggle("active", active);
      el.setAttribute("aria-checked", active ? "true" : "false");
    });
    const popCurrent = $("#glass-pop-current");
    if (popCurrent) popCurrent.textContent = meta.name;
  }

  async function setGlassMode(modeId, persist = true, notify = false) {
    const valid = applyGlassModeToDocument(modeId);
    state.glassMode = valid;
    state.config.glassMode = valid;
    writeSavedGlassMode(valid);
    syncGlassUI();

    if (notify) {
      showToast(`Glass material: ${GLASS_MODES[valid].name}`, "info", "glass-mode");
    }

    if (persist) {
      try {
        await callBackend("SaveConfig", {
          ...state.config,
          language: "en",
          theme: state.theme,
          accentColors: [...state.accentColors],
          accentColor: state.accentColors[0] || "",
          glassMode: valid,
          wallpaper: state.wallpaper,
          glassTint: state.glassTint,
          xmasSnow: state.xmasSnow
        });
      } catch (_) {
        // Non-fatal if backend persistence is unavailable
      }
    }
  }

  function syncWallpaperUI() {
    const meta = WALLPAPERS[state.wallpaper] || WALLPAPERS[DEFAULT_WALLPAPER];
    const badge = $("#wallpaper-active-badge");
    if (badge) badge.textContent = meta.name;

    $$(".wallpaper-card[data-wallpaper-pick]").forEach((el) => {
      const active = el.dataset.wallpaperPick === meta.id;
      el.classList.toggle("active", active);
      el.setAttribute("aria-checked", active ? "true" : "false");
    });
  }

  async function setWallpaper(wallpaperId, persist = true, notify = false) {
    const valid = applyWallpaperToDocument(wallpaperId);
    state.wallpaper = valid;
    state.config.wallpaper = valid;
    writeSavedWallpaper(valid);
    syncWallpaperUI();

    if (notify) {
      showToast(`Background: ${WALLPAPERS[valid].name}`, "info", "wallpaper");
    }

    if (persist) {
      try {
        await callBackend("SaveConfig", {
          ...state.config,
          language: "en",
          theme: state.theme,
          accentColors: [...state.accentColors],
          accentColor: state.accentColors[0] || "",
          glassMode: state.glassMode,
          wallpaper: valid,
          glassTint: state.glassTint,
          xmasSnow: state.xmasSnow
        });
      } catch (_) {
        // Non-fatal if backend persistence is unavailable
      }
    }
  }

  function syncGlassTintUI() {
    const toggle = $("#set-glass-tint");
    if (toggle) {
      toggle.checked = state.glassTint === "clear";
    }
    const badge = $("#glass-mode-badge");
    if (badge && state.glassTint === "clear") {
      badge.textContent = `${(GLASS_MODES[state.glassMode] || GLASS_MODES[DEFAULT_GLASS_MODE]).name} · Clear`;
    } else if (badge) {
      badge.textContent = (GLASS_MODES[state.glassMode] || GLASS_MODES[DEFAULT_GLASS_MODE]).name;
    }
  }

  async function setGlassTint(tintId, persist = true, notify = false) {
    const valid = applyGlassTintToDocument(tintId);
    state.glassTint = valid;
    state.config.glassTint = valid;
    writeSavedGlassTint(valid);
    syncGlassTintUI();

    if (notify) {
      showToast(valid === "clear" ? "Glass tint: Clear — all glass colourless" : "Glass tint: theme default", "info", "glass-tint");
    }

    if (persist) {
      try {
        await callBackend("SaveConfig", {
          ...state.config,
          language: "en",
          theme: state.theme,
          accentColors: [...state.accentColors],
          accentColor: state.accentColors[0] || "",
          glassMode: state.glassMode,
          wallpaper: state.wallpaper,
          glassTint: valid,
          xmasSnow: state.xmasSnow
        });
      } catch (_) {
        // Non-fatal if backend persistence is unavailable
      }
    }
  }

  function syncAccentUI() {
    const slots = normalizeAccentColors(state.accentColors);
    const filled = slots.filter(Boolean);
    const badge = $("#accent-active-badge");
    if (badge) {
      badge.textContent = filled.length === 0 ? "Theme Default" : filled.map((c) => c.toUpperCase()).join(" + ");
    }

    // Preset chips: active only when the exact preset trio (or default) is set
    $$(".accent-preset-chip[data-accent-preset]").forEach((el) => {
      const key = el.dataset.accentPreset || "";
      let active = false;
      if (!key) {
        active = filled.length === 0;
      } else {
        const preset = ACCENT_PRESETS[key];
        active = Boolean(preset) && preset.every((c, i) => c.toLowerCase() === slots[i]);
      }
      el.classList.toggle("active", active);
    });

    for (let i = 0; i < 3; i++) {
      const value = slots[i] || "#0a84ff";
      const picker = $(`#accent-slot-${i + 1}`);
      if (picker) picker.value = value;
      const hexInput = $(`#accent-slot-${i + 1}-hex`);
      if (hexInput) hexInput.value = slots[i] || "";
    }
  }

  async function setAccentColors(colors, persist = true, notify = false) {
    const valid = applyAccentColorsToDocument(colors);
    state.accentColors = [...valid];
    state.config.accentColors = [...valid];
    state.config.accentColor = valid[0] || "";
    writeSavedAccentColors(valid);
    syncAccentUI();

    if (notify) {
      const filled = valid.filter(Boolean);
      showToast(filled.length ? `Accents: ${filled.join(" + ").toUpperCase()}` : "Accents: Theme Default", "info", "accent");
    }

    if (persist) {
      try {
        await callBackend("SaveConfig", {
          ...state.config,
          language: "en",
          theme: state.theme,
          accentColors: [...valid],
          accentColor: valid[0] || ""
        });
      } catch (_) {
        // Non-fatal if backend persistence is unavailable
      }
    }
  }

  function syncXmasSnowUI() {
    const row = $("#xmas-snow-toggle-row");
    if (row) {
      const isXmas = state.theme === "xmas";
      row.classList.toggle("hidden", !isXmas);
      const checkbox = $("#set-xmas-snow");
      if (checkbox && document.activeElement !== checkbox) {
        checkbox.checked = Boolean(state.xmasSnow);
      }
    }
  }

  function setXmasSnow(enabled, persist = true) {
    state.xmasSnow = Boolean(enabled);
    state.config.xmasSnow = state.xmasSnow;
    try {
      window.localStorage.setItem("cloudcode.xmasSnow", state.xmasSnow ? "1" : "0");
    } catch (_) {
      // Ignore storage failures in restricted WebViews
    }
    syncXmasSnowUI();
    updateXmasSnowEngine();
    if (persist) {
      callBackend("SaveConfig", {
        ...state.config,
        language: "en",
        theme: state.theme,
        xmasSnow: state.xmasSnow
      }).catch(() => {
        // Non-fatal if backend persistence is unavailable
      });
    }
  }

  async function setTheme(themeId, persist = true, notify = false) {
    const valid = applyThemeToDocument(themeId);
    state.theme = valid;
    state.config.theme = valid;
    state.config.language = "en";
    writeSavedTheme(valid);
    syncThemeUI();
    syncXmasSnowUI();
    updateXmasSnowEngine();
    updateSleighEngine();
    postThemeToStudio3D(valid);

    if (notify) {
      showToast(`Theme: ${THEMES[valid].name}`, "info", "theme");
    }

    if (persist) {
      try {
        await callBackend("SaveConfig", {
          ...state.config,
          language: "en",
          theme: valid,
          accentColors: [...state.accentColors],
          accentColor: state.accentColors[0] || "",
          xmasSnow: state.xmasSnow
        });
      } catch (_) {
        // Non-fatal if backend persistence is unavailable
      }
    }
  }

  function setThemePopoverOpen(open) {
    state.themeMenuOpen = Boolean(open);
    const pop = $("#theme-popover");
    const btn = $("#theme-switcher-btn");
    if (pop) pop.classList.toggle("hidden", !state.themeMenuOpen);
    if (btn) btn.setAttribute("aria-expanded", state.themeMenuOpen ? "true" : "false");
  }

  async function copyToClipboard(text) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(text);
        showToast("Copied to clipboard", "success", "copy");
        return true;
      }
    } catch (_) {
      // Fallback below
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      showToast("Copied to clipboard", "success", "copy");
      return true;
    } catch (err) {
      showToast(`Error: ${err.message}`, "error");
      return false;
    }
  }

  function showToast(message, type = "info", dedupeKey = "") {
    const container = $("#toast-container");
    if (!container) return;
    if (dedupeKey) {
      container.querySelectorAll(`[data-toast-key="${dedupeKey}"]`).forEach((el) => el.remove());
    }
    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    if (dedupeKey) toast.dataset.toastKey = dedupeKey;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transition = "opacity 0.2s ease";
      setTimeout(() => toast.remove(), 220);
    }, 3200);
  }

  function showConfirm(message) {
    return new Promise((resolve) => {
      state.confirmResolver = resolve;
      $("#confirm-modal-message").textContent = message;
      $("#confirm-modal").classList.remove("hidden");
    });
  }

  function closeConfirm(result) {
    $("#confirm-modal").classList.add("hidden");
    if (state.confirmResolver) {
      const fn = state.confirmResolver;
      state.confirmResolver = null;
      fn(result);
    }
  }

  // =========================================================================
  // Navigation
  // =========================================================================
  function updatePageHeader() {
    const meta = VIEW_META[state.activeView] || VIEW_META.dashboard;
    const titleEl = $("#page-title");
    const subEl = $("#page-subtitle");
    if (titleEl) titleEl.textContent = meta.title;
    if (subEl) subEl.textContent = meta.subtitle;
  }



  // =========================================================================
  // v1.4: Motion Blur Tab Transition (Settings > Motion & Effects)
  // Optional blur streak on the INCOMING view only — one GPU-composited
  // transform + filter CSS animation on a single layer (~0.22s). No
  // backdrop-filter, no clip-path, no per-frame JS, so it cannot regress
  // the v1.3 performance fix. Reduced-motion preference forces it off.
  // =========================================================================
  const MOTION_BLUR_KEY = "cloudcode.motionBlur";
  const MOTION_BLUR_MODES = {
    off: { name: "Off" },
    subtle: { name: "Subtle" },
    full: { name: "Full" }
  };
  const DEFAULT_MOTION_BLUR = "subtle";

  function readSavedMotionBlur() {
    try {
      const v = window.localStorage.getItem(MOTION_BLUR_KEY);
      return Object.prototype.hasOwnProperty.call(MOTION_BLUR_MODES, v) ? v : DEFAULT_MOTION_BLUR;
    } catch (_) {
      return DEFAULT_MOTION_BLUR;
    }
  }

  function writeSavedMotionBlur(mode) {
    try {
      window.localStorage.setItem(MOTION_BLUR_KEY, mode);
    } catch (_) {
      // Ignore storage failures in restricted WebViews
    }
  }

  function applyMotionBlurToDocument(mode) {
    const valid = Object.prototype.hasOwnProperty.call(MOTION_BLUR_MODES, mode) ? mode : DEFAULT_MOTION_BLUR;
    const root = document.documentElement;
    if (valid === "off") delete root.dataset.motionblur;
    else root.dataset.motionblur = valid;
    state.motionBlur = valid;
    return valid;
  }

  function syncMotionBlurUI() {
    const valid = state.motionBlur || DEFAULT_MOTION_BLUR;
    const badge = $("#motion-blur-badge");
    if (badge) badge.textContent = MOTION_BLUR_MODES[valid].name;
    $$("#motion-blur-control [data-mb-pick]").forEach((el) => {
      const active = el.dataset.mbPick === valid;
      el.classList.toggle("active", active);
      el.setAttribute("aria-checked", active ? "true" : "false");
    });
  }

  function setMotionBlur(mode, persist = true, notify = false) {
    const valid = applyMotionBlurToDocument(mode);
    syncMotionBlurUI();
    if (notify) {
      showToast(`Motion blur: ${MOTION_BLUR_MODES[valid].name}`, "info", "motion-blur");
    }
    if (persist) writeSavedMotionBlur(valid);
    return valid;
  }

  function bindMotionBlurSetting() {
    const control = $("#motion-blur-control");
    if (!control) return;
    control.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-mb-pick]");
      if (btn) setMotionBlur(btn.dataset.mbPick, true, true);
    });
  }

  // Boot: restore the saved mode pre-paint (documentElement is available even
  // though this script loads in <head>), then wire the Settings control once
  // the body has parsed.
  applyMotionBlurToDocument(readSavedMotionBlur());
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      syncMotionBlurUI();
      bindMotionBlurSetting();
    });
  } else {
    syncMotionBlurUI();
    bindMotionBlurSetting();
  }

  function switchView(viewName) {
    const valid = ["dashboard", "mcp", "ai-list", "api", "studio3d", "animstudio", "playground", "cloudconnect", "vault", "skills", "logs", "settings"];
    if (!valid.includes(viewName)) return;
    if (state.activeView === viewName) return;
    const prevView = state.activeView;
    state.activeView = viewName;

    $$("#main-nav .nav-pill").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === viewName);
    });
    const settingsBtn = $("#topbar-settings-btn");
    if (settingsBtn) {
      settingsBtn.classList.toggle("active", viewName === "settings");
    }

    const contentScroll = $(".content-scroll");
    if (contentScroll) {
      contentScroll.classList.toggle("studio3d-mode", viewName === "studio3d" || viewName === "animstudio");
    }

    // Smooth GPU-composited view cross-glide with optional motion-blur streak.
    const navOrder = ["dashboard", "mcp", "ai-list", "api", "studio3d", "animstudio", "playground", "cloudconnect", "vault", "skills", "logs", "settings"];
    const prevIdx = navOrder.indexOf(prevView);
    const nextIdx = navOrder.indexOf(viewName);
    const dir = prevIdx >= 0 && nextIdx >= 0 && nextIdx < prevIdx ? -1 : 1;
    const prevEl = prevView ? $(`#view-${prevView}`) : null;
    const prevScroll = contentScroll ? contentScroll.scrollTop : 0;
    const reduceMotion = prefersReducedMotion() || Boolean(state.potatoMode);

    const incoming = $(`#view-${viewName}`);
    $$(".view").forEach((sec) => {
      sec.classList.toggle("active", sec.id === `view-${viewName}`);
      sec.classList.remove("mb-anim", "view-anim-in", "view-leaving");
    });

    if (!reduceMotion && prevEl && prevEl !== incoming && prevEl.id !== "view-studio3d" && prevEl.id !== "view-animstudio") {
      prevEl.style.setProperty("--leave-top", `${18 - prevScroll}px`);
      prevEl.style.setProperty("--mb-dir", String(dir));
      prevEl.classList.add("view-leaving");
      const leaveCleanup = () => {
        prevEl.classList.remove("view-leaving");
        prevEl.style.removeProperty("--leave-top");
      };
      prevEl.addEventListener("animationend", leaveCleanup, { once: true });
      setTimeout(leaveCleanup, 220);
    }

    const mbMode = state.motionBlur || "off";
    if (incoming && !reduceMotion) {
      incoming.style.setProperty("--mb-dir", String(dir));
      const animClass = mbMode !== "off" ? "mb-anim" : "view-anim-in";
      incoming.classList.add(animClass);
      const cleanup = () => incoming.classList.remove(animClass);
      incoming.addEventListener("animationend", cleanup, { once: true });
      setTimeout(cleanup, 450); /* safety net if animations are interrupted */
    }
    if (contentScroll) contentScroll.scrollTop = 0;

    // mirror the active view into the window title (the Wails
    // window / browser tab shows "CloudCode — 3D Studio" and so on)
    const viewTitles = {
      dashboard: "Overview",
      mcp: "MCP Servers",
      "ai-list": "AI List",
      api: "AI Chat",
      studio3d: "3D Studio",
      animstudio: "Animation Studio",
      playground: "Playground",
      cloudconnect: "CloudConnect",
      vault: "Vault",
      skills: "Skills",
      logs: "Live Logs",
      settings: "Settings"
    };
    document.title = viewTitles[viewName]
      ? `CloudCode — ${viewTitles[viewName]}`
      : "CloudCode";

    updatePageHeader();
    setThemePopoverOpen(false);

    const hydrateView = () => {
      if (state.activeView !== viewName) return;
      if (viewName === "studio3d") {
        const frame = $("#studio3d-frame");
        if (frame) {
          if (!frame.getAttribute("src") && frame.dataset.src) {
            frame.src = `${frame.dataset.src}?theme=${encodeURIComponent(state.theme)}`;
          } else {
            postThemeToStudio3D(state.theme);
            postVisibilityToStudio3D(!document.hidden);
            postPotatoModeToStudios(state.potatoMode);
          }
        }
      } else {
        postVisibilityToStudio3D(false);
      }
      if (viewName === "animstudio") {
        const aFrame = $("#animstudio-frame");
        if (aFrame) {
          if (!aFrame.getAttribute("src") && aFrame.dataset.src) {
            aFrame.src = `${aFrame.dataset.src}?theme=${encodeURIComponent(state.theme)}&potato=${state.potatoMode ? "1" : "0"}`;
          } else {
            postThemeToStudio3D(state.theme);
            postVisibilityToAnimStudio(!document.hidden);
            postPotatoModeToStudios(state.potatoMode);
          }
        }
      } else {
        postVisibilityToAnimStudio(false);
      }
      if (state.potatoMode) {
        unloadIdleStudioFrames(viewName);
      }
      if (viewName === "logs") {
        state.logsUnseen = 0;
        renderLogs();
      } else if (viewName === "playground") {
        renderPlaygroundTools();
      } else if (viewName === "cloudconnect") {
        void loadCloudConnectView();
      } else if (viewName === "vault") {
        void loadVaultView();
      } else if (viewName === "skills") {
        renderSkillsList();
      } else if (viewName === "mcp") {
        renderMCPServers();
      } else if (viewName === "ai-list") {
        renderAIPlatforms();
      } else if (viewName === "api") {
        renderChatView();
      } else if (viewName === "settings") {
        populateSettingsForm();
        syncThemeUI();
        syncWallpaperUI();
        syncGlassTintUI();
      }
    };
    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(hydrateView);
    } else {
      hydrateView();
    }
  }

  // =========================================================================
  // Data Loading
  // =========================================================================
  async function loadConfig() {
    try {
      const cfg = await callBackend("GetConfig");
      if (cfg && typeof cfg === "object") {
        const cfgTheme = cfg.theme ? normalizeTheme(cfg.theme) : null;
        const cfgGlass = cfg.glassMode ? normalizeGlassMode(cfg.glassMode) : null;
        const cfgWallpaper = cfg.wallpaper ? normalizeWallpaper(cfg.wallpaper) : null;
        const cfgGlassTint = cfg.glassTint ? normalizeGlassTint(cfg.glassTint) : null;
        const cfgAccents = Array.isArray(cfg.accentColors) && cfg.accentColors.some(Boolean)
          ? normalizeAccentColors(cfg.accentColors)
          : normalizeAccentColors([cfg.accentColor, "", ""]);
        state.config = {
          host: cfg.host || "127.0.0.1",
          port: Number(cfg.port) || 17615,
          autoStartBridge: Boolean(cfg.autoStartBridge),
          language: "en",
          theme: cfgTheme || state.theme,
          accentColor: cfgAccents[0] || "",
          accentColors: [...cfgAccents],
          glassMode: cfgGlass || state.glassMode,
          wallpaper: cfgWallpaper || state.wallpaper,
          glassTint: cfgGlassTint || state.glassTint,
          xmasSnow: cfg.xmasSnow === undefined ? true : Boolean(cfg.xmasSnow),
          potatoMode: Boolean(cfg.potatoMode),
          potatoPromptDismissed: Boolean(cfg.potatoPromptDismissed),
          cloudConnectEnabled: Boolean(cfg.cloudConnectEnabled),
          cloudConnectPort: Number(cfg.cloudConnectPort) || 17616,
          robloxStudioPath: cfg.robloxStudioPath || "",
          blenderPath: cfg.blenderPath || "",
          skillsDir: cfg.skillsDir || "./skills",
          cloudVaultUrls: Array.isArray(cfg.cloudVaultUrls) ? cfg.cloudVaultUrls : [],
          apiProviders: Array.isArray(cfg.apiProviders) ? cfg.apiProviders : [],
          mcpServers: Array.isArray(cfg.mcpServers) ? cfg.mcpServers : []
        };
        if (cfgTheme) {
          state.theme = cfgTheme;
          applyThemeToDocument(cfgTheme);
          writeSavedTheme(cfgTheme);
          syncThemeUI();
          postThemeToStudio3D(cfgTheme);
        }
        if (cfgGlass) {
          state.glassMode = cfgGlass;
          applyGlassModeToDocument(cfgGlass);
          writeSavedGlassMode(cfgGlass);
          syncGlassUI();
        }
        if (cfgWallpaper) {
          state.wallpaper = cfgWallpaper;
          applyWallpaperToDocument(cfgWallpaper);
          writeSavedWallpaper(cfgWallpaper);
          syncWallpaperUI();
        }
        if (cfgGlassTint) {
          state.glassTint = cfgGlassTint;
          applyGlassTintToDocument(cfgGlassTint);
          writeSavedGlassTint(cfgGlassTint);
          syncGlassTintUI();
        }
        if (cfgAccents.some(Boolean)) {
          state.accentColors = [...cfgAccents];
          applyAccentColorsToDocument(cfgAccents);
          writeSavedAccentColors(cfgAccents);
          syncAccentUI();
        }
        state.xmasSnow = state.config.xmasSnow;
        state.potatoMode = Boolean(state.config.potatoMode || readSavedPotatoMode());
        state.potatoPromptDismissed = Boolean(state.config.potatoPromptDismissed || readSavedPotatoPromptDismissed());
        applyPotatoModeToDocument(state.potatoMode);
        writeSavedPotatoMode(state.potatoMode);
        writeSavedPotatoPromptDismissed(state.potatoPromptDismissed);
        syncPotatoModeUI();
        syncXmasSnowUI();
        updateXmasSnowEngine();
        state.apiProviders = mergeAPIProviders(cfg.apiProviders);
      }
    } catch (err) {
      showToast(`Error: ${err.message}`, "error");
    }
  }

  async function loadStatus() {
    try {
      const st = await callBackend("GetStatus");
      if (st && typeof st === "object") {
        state.status = {
          running: Boolean(st.running),
          host: st.host || state.config.host || "127.0.0.1",
          port: Number(st.port) || state.config.port || 17615,
          wsUrl: st.wsUrl || `ws://${st.host || "127.0.0.1"}:${st.port || 17615}`,
          clients: Number(st.clients) || 0,
          studioFound: Boolean(st.studioFound),
          studioPath: st.studioPath || "",
          mcpCount: Number(st.mcpCount) || 0,
          toolCount: Number(st.toolCount) || 0,
          version: st.version || "0.1.0",
          uptimeSec: Number(st.uptimeSec) || 0
        };
      }
    } catch (err) {
      showToast(`Error: ${err.message}`, "error");
    }
  }

  async function loadStudioDetection(notify = false) {
    try {
      const res = await callBackend("DetectRobloxStudio");
      if (res && typeof res === "object") {
        state.studio = res;
        state.status.studioFound = Boolean(res.found);
        if (res.exePath) state.status.studioPath = res.exePath;
      }
      renderDashboard();
      if (notify) showToast("Roblox Studio scan completed", "info");
    } catch (err) {
      showToast(`Error: ${err.message}`, "error");
    }
  }

  async function loadMCPServers() {
    try {
      const list = await callBackend("ListMCPServers");
      state.mcpServers = Array.isArray(list) ? list : [];
    } catch (err) {
      state.mcpServers = [];
      showToast(`Error: ${err.message}`, "error");
    }
  }

  async function loadTools() {
    try {
      const list = await callBackend("ListTools");
      state.tools = Array.isArray(list) ? list : [];
    } catch (err) {
      state.tools = [];
      showToast(`Error: ${err.message}`, "error");
    }
  }

  async function loadSkills() {
    try {
      const list = await callBackend("ListSkills");
      state.skills = Array.isArray(list) ? list : [];
    } catch (err) {
      state.skills = [];
      showToast(`Error: ${err.message}`, "error");
    }
  }

  async function loadLogs() {
    try {
      const list = await callBackend("GetLogs", 300);
      state.logs = Array.isArray(list) ? list.slice(-MAX_LOGS) : [];
    } catch (_) {
      state.logs = [];
    }
  }

  async function refreshAllData() {
    await Promise.all([
      loadConfig(),
      loadStatus(),
      loadMCPServers(),
      loadTools(),
      loadSkills(),
      loadLogs()
    ]);
    renderAll();
  }

  // =========================================================================
  // Rendering: Top Toolbar Chrome, Status Bar & Overview
  // =========================================================================
  function renderBadgesAndChrome() {
    const running = Boolean(state.status.running);
    const port = Number(state.status.port) || 17615;
    const clients = Number(state.status.clients) || 0;
    const wsUrl = state.status.wsUrl || `ws://${state.status.host || "127.0.0.1"}:${port}`;
    const studioFound = state.studio ? Boolean(state.studio.found) : Boolean(state.status.studioFound);
    const toolsTotal = state.tools.length || state.status.toolCount || 0;

    // Topbar Bridge Capsule
    const topDot = $("#topbar-bridge-dot");
    if (topDot) {
      topDot.classList.toggle("running", running);
      topDot.classList.toggle("stopped", !running);
    }
    const topPort = $("#topbar-bridge-port");
    if (topPort) topPort.textContent = `:${port}`;
    const topCapsule = $("#topbar-bridge-capsule");
    if (topCapsule) {
      topCapsule.title = `${running ? "Running" : "Stopped"} · ${wsUrl} (${clients} ${clients === 1 ? "client" : "clients"}) · Click to copy`;
    }

    // Bottom Frosted Status Bar
    const sbDot = $("#statusbar-bridge-dot");
    if (sbDot) {
      sbDot.classList.toggle("running", running);
      sbDot.classList.toggle("stopped", !running);
    }
    const sbLabel = $("#statusbar-bridge-label");
    if (sbLabel) sbLabel.textContent = running ? "Bridge Running" : "Bridge Stopped";

    const sbWs = $("#statusbar-ws-btn");
    if (sbWs) sbWs.textContent = wsUrl;

    const sbStudioDot = $("#statusbar-studio-dot");
    if (sbStudioDot) {
      sbStudioDot.classList.remove("neutral", "running", "stopped");
      sbStudioDot.classList.add(studioFound ? "running" : "stopped");
    }
    const sbStudioLabel = $("#statusbar-studio-label");
    if (sbStudioLabel) {
      sbStudioLabel.textContent = studioFound ? "Roblox Studio: Detected" : "Roblox Studio: Not Found";
    }

    const sbTools = $("#statusbar-tools-count");
    if (sbTools) {
      sbTools.textContent = `${toolsTotal} ${toolsTotal === 1 ? "tool" : "tools"} discovered`;
    }
  }

  function renderDashboard() {
    renderBadgesAndChrome();

    const st = state.status;
    const running = Boolean(st.running);

    const badge = $("#dash-bridge-badge");
    badge.className = `badge ${running ? "badge-running" : "badge-stopped"}`;
    badge.innerHTML = `<span class="status-dot ${running ? "running" : "stopped"}"></span><span>${running ? "Running" : "Stopped"}</span>`;

    $("#dash-ws-url").textContent = st.wsUrl || `ws://${st.host}:${st.port}`;
    $("#dash-clients").textContent = String(st.clients || 0);
    $("#dash-uptime").textContent = running ? formatUptime(st.uptimeSec) : "00:00:00";
    $("#dash-port").textContent = String(st.port || 17615);

    const toggleBtn = $("#dash-bridge-toggle-btn");
    toggleBtn.className = `btn ${running ? "btn-danger" : "btn-primary"}`;
    $("#dash-bridge-toggle-label").textContent = running ? "Stop Bridge" : "Start Bridge";

    // Roblox Studio card
    const studioFound = state.studio ? Boolean(state.studio.found) : Boolean(st.studioFound);
    const studioPath = (state.studio && state.studio.exePath) || st.studioPath || "";
    const studioBadge = $("#dash-studio-badge");
    studioBadge.className = `badge ${studioFound ? "badge-success" : "badge-warn"}`;
    studioBadge.textContent = studioFound ? "Detected" : "Not Found";

    const pathEl = $("#dash-studio-path");
    pathEl.textContent = studioPath || "—";
    pathEl.title = studioPath || "";

    const mcpEl = $("#dash-studio-mcp");
    if (state.studio) {
      mcpEl.className = `badge ${state.studio.mcpSupported ? "badge-sky" : "badge-warn"}`;
      mcpEl.textContent = state.studio.mcpSupported ? "MCP Supported" : "Manual / Needs Check";
      $("#dash-studio-msg").textContent = state.studio.message || (studioFound ? "Detected" : "Not Found");
    } else {
      mcpEl.className = `badge ${studioFound ? "badge-sky" : "badge-neutral"}`;
      mcpEl.textContent = studioFound ? "MCP Supported" : "—";
      $("#dash-studio-msg").textContent = studioFound ? "Detected" : "Not Found";
    }

    // KPIs
    const mcpRunningCount = state.mcpServers.filter((s) => s.running).length;
    const mcpTotalCount = Math.max(state.mcpServers.length, state.config.mcpServers.length, st.mcpCount);
    $("#dash-kpi-mcp").textContent = String(mcpTotalCount);
    $("#dash-kpi-mcp-sub").textContent = `${mcpRunningCount} / ${mcpTotalCount} active`;
    $("#dash-kpi-tools").textContent = String(state.tools.length || st.toolCount || 0);
    $("#dash-kpi-skills").textContent = String(state.skills.length);
    $("#dash-kpi-logs").textContent = String(state.logs.length);

    // Recent logs preview
    const recentEl = $("#dash-recent-logs");
    const recent = state.logs.slice(-5).reverse();
    if (recent.length === 0) {
      recentEl.innerHTML = `<div class="muted text-xs">No log entries yet.</div>`;
    } else {
      recentEl.innerHTML = recent
        .map((entry) => {
          const lvl = normalizeLevel(entry.level);
          return `<div class="mini-log-row mono">
            <span class="log-ts">${escapeHtml(entry.ts || "")}</span>
            <span class="log-lvl log-lvl-${lvl}">${lvl}</span>
            <span class="truncate">${escapeHtml(entry.message || "")}</span>
          </div>`;
        })
        .join("");
    }
  }

  // =========================================================================
  // Rendering: MCP Servers
  // =========================================================================
  function getMergedMCPServers() {
    const byName = new Map();
    for (const cfg of state.config.mcpServers || []) {
      byName.set(cfg.name, {
        name: cfg.name,
        command: [cfg.command, ...(Array.isArray(cfg.args) ? cfg.args : [])].join(" ").trim(),
        rawCommand: cfg.command || "",
        args: Array.isArray(cfg.args) ? cfg.args : [],
        description: cfg.description || "",
        enabled: Boolean(cfg.enabled),
        running: false,
        toolCount: 0,
        lastError: ""
      });
    }
    for (const rt of state.mcpServers || []) {
      const existing = byName.get(rt.name) || {
        name: rt.name,
        rawCommand: rt.command || "",
        args: [],
        description: ""
      };
      byName.set(rt.name, {
        ...existing,
        enabled: rt.enabled !== undefined ? Boolean(rt.enabled) : Boolean(existing.enabled),
        running: Boolean(rt.running),
        toolCount: Number(rt.toolCount) || 0,
        lastError: rt.lastError || "",
        command: rt.command || existing.command || ""
      });
    }
    return Array.from(byName.values());
  }

  function renderMCPServers() {
    const merged = getMergedMCPServers();
    const activeCount = merged.filter((s) => s.running).length;
    const summaryEl = $("#mcp-header-summary");
    if (summaryEl) {
      summaryEl.textContent = `${activeCount} / ${merged.length} active`;
      summaryEl.className = `badge ${activeCount > 0 ? "badge-running" : "badge-neutral"}`;
    }

    const container = $("#mcp-servers-list");
    const q = state.mcpSearch.trim().toLowerCase();
    const list = merged.filter((s) => {
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.command.toLowerCase().includes(q) ||
        (s.description || "").toLowerCase().includes(q)
      );
    });

    if (list.length === 0) {
      container.innerHTML = `
        <div class="card glass-panel empty-panel" style="grid-column: 1 / -1;">
          <h3>No MCP servers configured</h3>
          <p class="muted">Add your first MCP server to connect Roblox Studio or custom tools.</p>
        </div>`;
      return;
    }

    container.innerHTML = list
      .map((s) => {
        let badgeClass = "badge-stopped";
        let badgeText = "Stopped";
        if (!s.enabled) {
          badgeClass = "badge-neutral";
          badgeText = "Disabled";
        } else if (s.lastError) {
          badgeClass = "badge-error";
          badgeText = "Error";
        } else if (s.running) {
          badgeClass = "badge-running";
          badgeText = "Running";
        }

        const errorHtml = s.lastError
          ? `<div class="mcp-error-box mono">${escapeHtml(s.lastError)}</div>`
          : "";

        return `
          <article class="card glass-panel mcp-card" data-server-name="${escapeHtml(s.name)}">
            <div class="card-header">
              <div class="min-w-0">
                <h3 class="card-title mono truncate">${escapeHtml(s.name)}</h3>
                <p class="card-desc">${escapeHtml(s.description || "—")}</p>
              </div>
              <span class="badge ${badgeClass}">${escapeHtml(badgeText)}</span>
            </div>

            <div class="mcp-command-box mono" title="${escapeHtml(s.command)}">${escapeHtml(s.command || "—")}</div>

            ${errorHtml}

            <div class="mcp-meta-row">
              <span class="badge badge-azure">${escapeHtml(`${s.toolCount} tools`)}</span>
              <label class="switch" title="Enabled">
                <input type="checkbox" class="mcp-toggle-enabled" data-server="${escapeHtml(s.name)}" ${s.enabled ? "checked" : ""} />
                <span class="slider"></span>
              </label>
            </div>

            <div class="card-actions between">
              <button type="button" class="btn btn-glass btn-xs mcp-restart-btn" data-server="${escapeHtml(s.name)}">
                <svg class="icon icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
                <span>Restart</span>
              </button>
              <div class="action-group">
                <button type="button" class="btn btn-ghost btn-xs mcp-edit-btn" data-server="${escapeHtml(s.name)}">Edit</button>
                <button type="button" class="btn btn-danger-ghost btn-xs mcp-remove-btn" data-server="${escapeHtml(s.name)}">Remove</button>
              </div>
            </div>
          </article>`;
      })
      .join("");
  }

  // =========================================================================
  // Rendering: Supported AI Platforms (Launchpad Grid)
  // =========================================================================
  function getFilteredAIPlatforms() {
    const q = state.aiSearch.trim().toLowerCase();
    const cat = state.aiCategory;
    return AI_PLATFORMS.filter((ai) => {
      if (cat !== "All" && !ai.categories.includes(cat)) return false;
      if (!q) return true;
      return (
        ai.name.toLowerCase().includes(q) ||
        ai.domain.toLowerCase().includes(q) ||
        ai.tagline.toLowerCase().includes(q) ||
        ai.categories.some((c) => c.toLowerCase().includes(q))
      );
    });
  }

  function renderAIPlatforms() {
    const grid = $("#ai-platforms-grid");
    if (!grid) return;

    const list = getFilteredAIPlatforms();
    const countBadge = $("#ai-count-badge");
    if (countBadge) {
      countBadge.textContent = `${list.length} ${list.length === 1 ? "platform" : "platforms"}`;
    }

    $$("#ai-category-filters .filter-pill").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.aiCategory === state.aiCategory);
    });

    if (list.length === 0) {
      grid.innerHTML = `
        <div class="card glass-panel empty-panel" style="grid-column: 1 / -1;">
          <h3>No matching AI platforms</h3>
          <p class="muted">Clear your search filter or switch back to All categories.</p>
        </div>`;
      return;
    }

    grid.innerHTML = list
      .map((ai) => {
        const badgeVariant =
          ai.badge === "Recommended"
            ? "badge-success"
            : ai.badge === "Coding"
              ? "badge-sky"
              : ai.badge === "Multi-Model"
                ? "badge-azure"
                : "badge-neutral";

        return `
          <article class="card glass-panel ai-card" data-ai-id="${escapeHtml(ai.id)}" tabindex="0" role="button" aria-label="Open ${escapeHtml(ai.name)} website">
            <div class="ai-card-top">
              <span class="ai-icon-tile" style="background: ${escapeHtml(ai.gradient)};" aria-hidden="true">
                ${ai.iconSvg}
              </span>
              <div class="ai-title-meta">
                <h3 class="ai-name truncate">${escapeHtml(ai.name)}</h3>
                <div class="ai-domain mono truncate">${escapeHtml(ai.domain)}</div>
              </div>
            </div>
            <p class="ai-tagline">${escapeHtml(ai.tagline)}</p>
            <div class="ai-card-footer">
              <span class="badge ${badgeVariant}">${escapeHtml(ai.badge)}</span>
              <button type="button" class="btn btn-glass btn-xs ai-open-btn" tabindex="-1">
                <span>Open Website ↗</span>
              </button>
            </div>
          </article>`;
      })
      .join("");
  }

  async function openExternalAI(ai) {
    if (!ai || !ai.url) return;
    try {
      if (isWails && typeof api.OpenExternalURL === "function") {
        const res = await callBackend("OpenExternalURL", ai.url);
        if (res && res.ok === false) {
          showToast(`Error: ${res.error || res.message || "Could not open website"}`, "error");
          return;
        }
      } else if (typeof api.OpenExternalURL === "function") {
        const res = await callBackend("OpenExternalURL", ai.url);
        if (res && res.ok === false) {
          showToast(`Error: ${res.error || res.message || "Could not open website"}`, "error");
          return;
        }
        renderDashboard();
      } else {
        window.open(ai.url, "_blank", "noopener,noreferrer");
      }
      showToast(`Opened ${ai.name} in your browser`, "success", "ai-open");
    } catch (err) {
      showToast(`Error: ${err.message}`, "error");
    }
  }

  // =========================================================================
  // Rendering: Tool Playground
  // =========================================================================
  function toolKey(tool) {
    return `${tool.server}::${tool.name}`;
  }

  function getSelectedTool() {
    return state.tools.find((item) => toolKey(item) === state.selectedToolKey) || null;
  }

  function parseSchemaObj(raw) {
    if (!raw) return {};
    if (typeof raw === "string") {
      try {
        return JSON.parse(raw);
      } catch (_) {
        return { raw };
      }
    }
    return raw;
  }

  function buildTemplateFromSchema(rawSchema) {
    const schema = parseSchemaObj(rawSchema);
    const props = schema && typeof schema.properties === "object" ? schema.properties : null;
    if (!props) return {};
    const out = {};
    for (const [key, def] of Object.entries(props)) {
      if (def && def.default !== undefined) {
        out[key] = def.default;
      } else if (def && def.type === "string") {
        out[key] = key === "code" ? "return 'Hello from CloudCode'" : "";
      } else if (def && (def.type === "number" || def.type === "integer")) {
        out[key] = 0;
      } else if (def && def.type === "boolean") {
        out[key] = false;
      } else if (def && def.type === "array") {
        out[key] = [];
      } else if (def && def.type === "object") {
        out[key] = {};
      } else {
        out[key] = null;
      }
    }
    return out;
  }

  function renderPlaygroundTools() {
    const select = $("#pg-server-filter");
    const servers = Array.from(new Set(state.tools.map((tool) => tool.server))).sort();
    const prev = state.pgServerFilter;
    select.innerHTML = `<option value="ALL">All Servers</option>` +
      servers.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
    select.value = servers.includes(prev) ? prev : "ALL";
    state.pgServerFilter = select.value;

    const q = state.pgSearch.trim().toLowerCase();
    const filtered = state.tools.filter((tool) => {
      if (state.pgServerFilter !== "ALL" && tool.server !== state.pgServerFilter) return false;
      if (!q) return true;
      return (
        tool.name.toLowerCase().includes(q) ||
        tool.server.toLowerCase().includes(q) ||
        (tool.description || "").toLowerCase().includes(q)
      );
    });

    const listEl = $("#pg-tools-list");
    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="muted text-xs" style="padding:12px;text-align:center;">No discovered tools available.</div>`;
    } else {
      listEl.innerHTML = filtered
        .map((tool) => {
          const key = toolKey(tool);
          const active = key === state.selectedToolKey ? "active" : "";
          return `
            <button type="button" class="list-item-btn ${active}" data-tool-key="${escapeHtml(key)}">
              <div class="list-item-top">
                <span class="list-item-title mono">${escapeHtml(tool.name)}</span>
                <span class="badge badge-azure">${escapeHtml(tool.server)}</span>
              </div>
              <div class="list-item-sub">${escapeHtml(tool.description || "—")}</div>
            </button>`;
        })
        .join("");
    }

    renderPlaygroundWorkbench();
  }

  function renderPlaygroundWorkbench() {
    const tool = getSelectedTool();
    const empty = $("#pg-empty-state");
    const wb = $("#pg-workbench");

    if (!tool) {
      empty.classList.remove("hidden");
      wb.classList.add("hidden");
      return;
    }

    empty.classList.add("hidden");
    wb.classList.remove("hidden");

    $("#pg-selected-server").textContent = tool.server;
    $("#pg-selected-name").textContent = tool.name;
    $("#pg-selected-desc").textContent = tool.description || "—";

    const schemaObj = parseSchemaObj(tool.inputSchema);
    $("#pg-schema-code").textContent = JSON.stringify(schemaObj, null, 2);
    $("#pg-schema-container").classList.toggle("hidden", !state.pgSchemaVisible);

    const isLuau = tool.name.toLowerCase().includes("luau");
    const helperEl = $("#pg-luau-helper");
    helperEl.classList.toggle("hidden", !isLuau);
    if (isLuau) {
      const chipsEl = $("#pg-luau-chips");
      chipsEl.innerHTML = LUAU_SNIPPETS.map(
        (snip, idx) => `<button type="button" class="chip-btn" data-luau-idx="${idx}">${escapeHtml(snip.label)}</button>`
      ).join("");
    }

    validatePlaygroundJson();
  }

  function selectPlaygroundTool(key) {
    state.selectedToolKey = key;
    const tool = getSelectedTool();
    if (tool) {
      const tpl = buildTemplateFromSchema(tool.inputSchema);
      $("#pg-args-editor").value = JSON.stringify(tpl, null, 2);
    }
    renderPlaygroundTools();
  }

  function validatePlaygroundJson() {
    const raw = $("#pg-args-editor").value.trim();
    const badge = $("#pg-json-status");
    if (!raw) {
      badge.className = "json-status valid";
      badge.textContent = "Valid JSON";
      return true;
    }
    try {
      JSON.parse(raw);
      badge.className = "json-status valid";
      badge.textContent = "Valid JSON";
      return true;
    } catch (_) {
      badge.className = "json-status invalid";
      badge.textContent = "Invalid JSON";
      return false;
    }
  }

  // =========================================================================
  // Rendering: Skills
  // =========================================================================
  function renderSkillsList() {
    const q = state.skillsSearch.trim().toLowerCase();
    const filtered = state.skills.filter((s) => {
      if (!q) return true;
      return (
        (s.name || "").toLowerCase().includes(q) ||
        (s.filename || "").toLowerCase().includes(q) ||
        (s.preview || "").toLowerCase().includes(q)
      );
    });

    const listEl = $("#skills-list");
    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="muted text-xs" style="padding:12px;text-align:center;">No skill files found.</div>`;
    } else {
      listEl.innerHTML = filtered
        .map((s) => {
          const active = !state.skillIsNew && s.filename === state.selectedSkillFilename ? "active" : "";
          return `
            <button type="button" class="list-item-btn ${active}" data-skill-file="${escapeHtml(s.filename)}">
              <div class="list-item-top">
                <span class="list-item-title mono">${escapeHtml(s.filename)}</span>
                <span class="text-xs muted mono">${escapeHtml(formatBytes(s.sizeBytes))}</span>
              </div>
              <div class="list-item-sub">${escapeHtml(s.preview || s.name || "")}</div>
            </button>`;
        })
        .join("");
    }

    renderSkillEditorChrome();
  }

  function renderSkillEditorChrome() {
    const hasActive = state.skillIsNew || Boolean(state.selectedSkillFilename);
    $("#skills-empty-state").classList.toggle("hidden", hasActive);
    $("#skills-editor-card").classList.toggle("hidden", !hasActive);
    if (!hasActive) return;

    $("#skill-dirty-dot").classList.toggle("hidden", !state.skillDirty);
    $("#skill-delete-btn").classList.toggle("hidden", state.skillIsNew);

    const content = $("#skill-content-editor").value;
    const lines = content ? content.split("\n").length : 0;
    const bytes = new Blob([content]).size;
    $("#skill-stats").textContent = `${lines} lines · ${formatBytes(bytes)}`;

    const isPreview = state.skillMode === "preview";
    $("#skill-edit-pane").classList.toggle("hidden", isPreview);
    $("#skill-preview-pane").classList.toggle("hidden", !isPreview);
    $("#skill-tab-edit").classList.toggle("active", !isPreview);
    $("#skill-tab-preview").classList.toggle("active", isPreview);
    if (isPreview) {
      $("#skill-preview-pane").innerHTML = renderSafeMarkdown(content);
    }
  }

  function openSkillInEditor(filename) {
    const skill = state.skills.find((s) => s.filename === filename);
    if (!skill) return;
    state.selectedSkillFilename = skill.filename;
    state.skillIsNew = false;
    state.skillDirty = false;
    $("#skill-filename-input").value = skill.filename;
    $("#skill-filename-input").readOnly = true;
    $("#skill-filepath").textContent = skill.path || "";
    $("#skill-content-editor").value = skill.content || "";
    renderSkillsList();
  }

  function startNewSkill() {
    state.selectedSkillFilename = null;
    state.skillIsNew = true;
    state.skillDirty = true;
    state.skillMode = "edit";
    $("#skill-filename-input").value = "new-skill.md";
    $("#skill-filename-input").readOnly = false;
    $("#skill-filepath").textContent = state.config.skillsDir || "./skills";
    $("#skill-content-editor").value = "# New Skill\n\nDescribe instructions, patterns, and best practices here.\n";
    renderSkillsList();
    $("#skill-filename-input").focus();
    $("#skill-filename-input").select();
  }

  // Safe, zero-dependency Markdown preview renderer (escapes all HTML first)
  function renderSafeMarkdown(md) {
    const lines = String(md || "").replace(/\r\n/g, "\n").split("\n");
    const html = [];
    let inCode = false;
    let inList = false;
    let codeBuf = [];
    let codeLang = "";

    function codeBlockHtml(source, lang) {
      const lineCount = source.split("\n").length;
      const langLabel = (lang || "code").toLowerCase();
      return `<div class="md-code-block"><div class="md-code-head"><span class="md-code-lang">${escapeHtml(langLabel)}</span><span class="md-code-lines">${lineCount} line${lineCount === 1 ? "" : "s"}</span><button type="button" class="btn btn-glass btn-xs md-copy-btn" data-md-copy title="Copy code">Copy</button></div><pre><code>${escapeHtml(source)}</code></pre></div>`;
    }

    function inlineFormat(raw) {
      let s = escapeHtml(raw);
      s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
      s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      s = s.replace(/\*([^*]+)\*/g, "<em>$1</em>");
      return s;
    }

    for (const line of lines) {
      if (line.trim().startsWith("```")) {
        if (inList) {
          html.push("</ul>");
          inList = false;
        }
        if (inCode) {
          html.push(codeBlockHtml(codeBuf.join("\n"), codeLang));
          codeBuf = [];
          codeLang = "";
          inCode = false;
        } else {
          codeLang = line.trim().replace(/^```/, "").trim();
          inCode = true;
        }
        continue;
      }
      if (inCode) {
        codeBuf.push(line);
        continue;
      }
      const trimmed = line.trim();
      if (!trimmed) {
        if (inList) {
          html.push("</ul>");
          inList = false;
        }
        continue;
      }
      if (/^[-*]\s+/.test(trimmed)) {
        if (!inList) {
          html.push("<ul>");
          inList = true;
        }
        html.push(`<li>${inlineFormat(trimmed.replace(/^[-*]\s+/, ""))}</li>`);
        continue;
      }
      if (inList) {
        html.push("</ul>");
        inList = false;
      }
      if (trimmed.startsWith("### ")) {
        html.push(`<h3>${inlineFormat(trimmed.slice(4))}</h3>`);
      } else if (trimmed.startsWith("## ")) {
        html.push(`<h2>${inlineFormat(trimmed.slice(3))}</h2>`);
      } else if (trimmed.startsWith("# ")) {
        html.push(`<h1>${inlineFormat(trimmed.slice(2))}</h1>`);
      } else {
        html.push(`<p>${inlineFormat(trimmed)}</p>`);
      }
    }
    if (inCode) {
      html.push(codeBlockHtml(codeBuf.join("\n"), codeLang));
    }
    if (inList) {
      html.push("</ul>");
    }
    return html.join("");
  }

  // =========================================================================
  // Rendering: Live Logs
  // =========================================================================
  function normalizeLevel(lvl) {
    const u = String(lvl || "INFO").toUpperCase();
    if (u === "WARN" || u === "WARNING") return "WARN";
    if (u === "ERROR" || u === "ERR" || u === "FATAL") return "ERROR";
    if (u === "DEBUG") return "DEBUG";
    return "INFO";
  }

  function getFilteredLogs() {
    const lvlFilter = state.logLevelFilter;
    const q = state.logSearch.trim().toLowerCase();
    return state.logs.filter((entry) => {
      const lvl = normalizeLevel(entry.level);
      if (lvlFilter !== "ALL" && lvl !== lvlFilter) return false;
      if (!q) return true;
      return (
        (entry.message || "").toLowerCase().includes(q) ||
        (entry.source || "").toLowerCase().includes(q) ||
        (entry.ts || "").toLowerCase().includes(q)
      );
    });
  }

  function updateLogsNewChip() {
    const chip = $("#logs-new-chip");
    if (!chip) return;
    const autoscroll = $("#logs-autoscroll");
    const pinned = autoscroll ? autoscroll.checked : true;
    const unseen = Number(state.logsUnseen) || 0;
    if (!pinned && unseen > 0) {
      chip.classList.remove("hidden");
      const label = $("#logs-new-count");
      if (label) label.textContent = `${unseen} new`;
    } else {
      chip.classList.add("hidden");
    }
  }

  function buildLogEntryHtml(entry) {
    const lvl = normalizeLevel(entry.level);
    return `<div class="log-entry">
      <span class="log-ts">${escapeHtml(entry.ts || "")}</span>
      <span class="log-lvl log-lvl-${lvl}">${lvl}</span>
      <span class="log-src" title="${escapeHtml(entry.source || "")}">${escapeHtml(entry.source || "app")}</span>
      <span class="log-msg">${escapeHtml(entry.message || "")}</span>
    </div>`;
  }

  function renderLogs() {
    const stream = $("#logs-stream");
    const items = getFilteredLogs();
    if (items.length === 0) {
      stream.innerHTML = `<div class="muted" style="padding:16px;text-align:center;">No log entries to display.</div>`;
      updateLogsNewChip();
      return;
    }

    stream.innerHTML = items.map(buildLogEntryHtml).join("");

    if ($("#logs-autoscroll").checked) {
      stream.scrollTop = stream.scrollHeight;
    }
    updateLogsNewChip();
  }

  function appendLiveLog(entry) {
    if (!entry || typeof entry !== "object") return;
    state.logs.push({
      ts: entry.ts || new Date().toTimeString().slice(0, 8),
      level: entry.level || "INFO",
      source: entry.source || "bridge",
      message: entry.message || ""
    });
    if (state.logs.length > MAX_LOGS) {
      state.logs.splice(0, state.logs.length - MAX_LOGS);
    }
    if (state.activeView === "logs") {
      const stream = $("#logs-stream");
      const autoscroll = $("#logs-autoscroll");
      const pinned = autoscroll ? autoscroll.checked : true;
      if (stream) {
        // Fast path: append the single new row instead of a full re-render
        if (getFilteredLogs().length > 0 && stream.querySelector(".log-entry")) {
          stream.insertAdjacentHTML("beforeend", buildLogEntryHtml(state.logs[state.logs.length - 1]));
        } else {
          renderLogs();
        }
        if (pinned) {
          stream.scrollTop = stream.scrollHeight;
        } else {
          state.logsUnseen = (Number(state.logsUnseen) || 0) + 1;
          updateLogsNewChip();
        }
      } else {
        renderLogs();
      }
    } else {
      state.logsUnseen = (Number(state.logsUnseen) || 0) + 1;
      updateLogsNewChip();
      if (state.activeView === "dashboard") {
        renderDashboard();
      }
    }
  }

  // =========================================================================
  // Rendering — API Keys & Providers
  // =========================================================================
  function mergeAPIProviders(saved) {
    // Merge persisted entries onto the full registry so new providers appear
    // automatically while user-entered keys, URLs, and models survive.
    const list = Array.isArray(saved) ? saved : [];
    const byId = new Map(list.map((p) => [String(p.id || ""), p]));
    return API_PROVIDERS.map((meta) => {
      const existing = byId.get(meta.id);
      if (!existing) {
        return {
          id: meta.id,
          enabled: false,
          apiKey: "",
          baseURL: meta.baseURL,
          model: meta.model
        };
      }
      return {
        id: meta.id,
        enabled: Boolean(existing.enabled),
        apiKey: String(existing.apiKey || ""),
        baseURL: String(existing.baseURL || meta.baseURL),
        model: String(existing.model || "")
      };
    });
  }

  // =========================================================================
  // v1.1: AI Chat — a normal AI chat with a provider sidebar
  // (replaces the old API-keys card grid; providers + keys now live in the
  //  chat sidebar, and the main column is a full streaming chat experience)
  // =========================================================================
  const CHAT_STORE_KEY = "cloudcode.chatStore.v1";
  const CHAT_MAX_CONVERSATIONS = 60;
  const CHAT_MAX_MESSAGES = 200;
  const CHAT_HISTORY_WINDOW = 30;

  const CHAT_SVG_USER =
    '<svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>';
  const CHAT_SVG_SPARK =
    '<svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3z"></path></svg>';
  const CHAT_SVG_EYE =
    '<svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
  const CHAT_SVG_REFRESH =
    '<svg class="icon icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>';
  const CHAT_SVG_EXT =
    '<svg class="icon icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>';
  const CHAT_SVG_TRASH =
    '<svg class="icon icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>';

  const chat = {
    loaded: false,
    conversations: [],
    activeId: null,
    activeProviderId: "demo",
    systemPrompt: "",
    streaming: false,
    streamAbort: null,
    demoCancel: false,
    autoScroll: true,
    seq: 1
  };

  function chatUid(prefix) {
    const n = chat.seq++;
    return `${prefix}-${Date.now().toString(36)}-${n.toString(36)}`;
  }

  function chatProviderMeta(id) {
    return API_PROVIDERS.find((p) => p.id === id) || API_PROVIDERS[0];
  }

  function chatActiveProvider() {
    const meta = chatProviderMeta(chat.activeProviderId);
    const entry = state.apiProviders.find((p) => p.id === meta.id);
    return {
      meta,
      entry: entry || { id: meta.id, enabled: false, apiKey: "", baseURL: meta.baseURL, model: meta.model }
    };
  }

  function chatConv() {
    return chat.conversations.find((c) => c.id === chat.activeId) || null;
  }

  function chatFmtTime(ts) {
    const d = new Date(Number(ts) || Date.now());
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  function chatProviderPayload() {
    const { meta, entry } = chatActiveProvider();
    return {
      id: meta.id,
      kind: meta.kind,
      apiKey: String(entry.apiKey || ""),
      baseURL: String(entry.baseURL || meta.baseURL || ""),
      model: String(entry.model || meta.model || "")
    };
  }

  // ---------------------------------------------------------------------
  // Chat store persistence (localStorage in preview; data/chat-store.json
  // via the Go backend when running inside the desktop app)
  // ---------------------------------------------------------------------
  function buildChatStore() {
    const store = {
      version: 1,
      activeProviderId: chat.activeProviderId,
      systemPrompt: chat.systemPrompt,
      conversations: chat.conversations.slice(0, CHAT_MAX_CONVERSATIONS).map((c) => ({
        id: c.id,
        title: c.title,
        providerName: c.providerName || "",
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
        messages: c.messages.slice(-CHAT_MAX_MESSAGES).map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          ts: m.ts,
          stopped: Boolean(m.stopped),
          meta: m.meta || {}
        }))
      }))
    };
    // Preview mode has no config.json — persist provider settings locally too.
    if (!isWails) {
      store.apiProviders = state.apiProviders.map((p) => ({
        id: p.id,
        enabled: Boolean(p.enabled),
        apiKey: String(p.apiKey || ""),
        baseURL: String(p.baseURL || ""),
        model: String(p.model || "")
      }));
    }
    return store;
  }

  function writeLocalChatStore(store) {
    try {
      window.localStorage.setItem(CHAT_STORE_KEY, JSON.stringify(store));
    } catch (_) {
      // Storage full or unavailable — non-fatal
    }
  }

  async function saveChatStore() {
    const store = buildChatStore();
    writeLocalChatStore(store);
    if (isWails && typeof api.SaveAPIChatStore === "function") {
      try {
        await callBackend("SaveAPIChatStore", JSON.stringify(store));
      } catch (_) {
        // Non-fatal: localStorage fallback still holds the conversation
      }
    }
  }

  let chatStoreSaveTimer = null;
  function scheduleChatStoreSave() {
    clearTimeout(chatStoreSaveTimer);
    chatStoreSaveTimer = setTimeout(() => {
      void saveChatStore();
    }, 450);
  }

  async function loadChatStore() {
    if (chat.loaded) return;
    chat.loaded = true;
    let store = null;
    if (isWails && typeof api.LoadAPIChatStore === "function") {
      try {
        const res = await callBackend("LoadAPIChatStore");
        if (res && res.ok && res.json) {
          store = JSON.parse(res.json);
        }
      } catch (_) {
        store = null;
      }
    }
    if (!store) {
      try {
        store = JSON.parse(window.localStorage.getItem(CHAT_STORE_KEY) || "null");
      } catch (_) {
        store = null;
      }
    }
    if (!store || typeof store !== "object") return;

    if (Array.isArray(store.conversations)) {
      chat.conversations = store.conversations
        .filter((c) => c && typeof c === "object" && Array.isArray(c.messages))
        .slice(0, CHAT_MAX_CONVERSATIONS)
        .map((c) => ({
          id: String(c.id || chatUid("c")),
          title: String(c.title || "New chat"),
          providerName: String(c.providerName || ""),
          createdAt: Number(c.createdAt) || Date.now(),
          updatedAt: Number(c.updatedAt) || Number(c.createdAt) || Date.now(),
          messages: c.messages
            .filter((m) => m && (m.role === "user" || m.role === "assistant" || m.role === "error") && typeof m.content === "string")
            .slice(-CHAT_MAX_MESSAGES)
            .map((m) => ({
              id: String(m.id || chatUid("m")),
              role: m.role,
              content: m.content,
              ts: Number(m.ts) || Date.now(),
              stopped: Boolean(m.stopped),
              meta: m.meta && typeof m.meta === "object" ? m.meta : {}
            }))
        }));
    }

    if (store.activeProviderId && API_PROVIDERS.some((p) => p.id === store.activeProviderId)) {
      chat.activeProviderId = String(store.activeProviderId);
    }

    if (typeof store.systemPrompt === "string") {
      chat.systemPrompt = store.systemPrompt;
      const ta = $("#chat-system-prompt");
      if (ta) ta.value = chat.systemPrompt;
      if (chat.systemPrompt) {
        const wrap = $("#chat-sys-wrap");
        const toggle = $("#chat-sys-toggle");
        if (wrap) wrap.classList.remove("hidden");
        if (toggle) toggle.setAttribute("aria-expanded", "true");
      }
    }

    if (!isWails && Array.isArray(store.apiProviders)) {
      // Preview mode: restore locally persisted keys, URLs and models
      const byId = new Map(store.apiProviders.map((p) => [String((p && p.id) || ""), p]));
      state.apiProviders = state.apiProviders.map((p) => {
        const saved = byId.get(p.id);
        if (!saved) return p;
        return {
          ...p,
          apiKey: String(saved.apiKey || ""),
          baseURL: String(saved.baseURL || p.baseURL),
          model: String(saved.model || p.model),
          enabled: Boolean(saved.enabled)
        };
      });
    }
  }

  // ---------------------------------------------------------------------
  // Provider settings persistence (auto-save, debounced)
  // ---------------------------------------------------------------------
  let chatProviderPersistTimer = null;
  function scheduleProviderPersist() {
    clearTimeout(chatProviderPersistTimer);
    chatProviderPersistTimer = setTimeout(async () => {
      try {
        if (isWails) {
          const nextCfg = { ...state.config, apiProviders: state.apiProviders };
          const res = await callBackend("SaveConfig", nextCfg);
          if (res && res.ok === false) {
            showToast(`Error: ${res.error || res.message || "Save failed"}`, "error");
            return;
          }
          state.config = nextCfg;
        } else {
          writeLocalChatStore(buildChatStore());
        }
        showToast("Provider settings saved locally", "success", "chat-provider-save");
      } catch (err) {
        showToast(`Error: ${err.message}`, "error");
      }
    }, 700);
  }

  function syncProviderEntry(providerId) {
    let entry = state.apiProviders.find((p) => p.id === providerId);
    if (!entry) {
      const meta = chatProviderMeta(providerId);
      entry = { id: meta.id, enabled: false, apiKey: "", baseURL: meta.baseURL, model: meta.model };
      state.apiProviders.push(entry);
    }
    return entry;
  }

  // ---------------------------------------------------------------------
  // Rendering — provider list, config panel, history, messages, header
  // ---------------------------------------------------------------------
  function renderChatView() {
    renderChatProviderList();
    renderChatProviderConfig();
    renderChatHistory();
    renderChatConversation();
    renderChatMeta();
  }

  // ---------------------------------------------------------------------
  // Provider brand marks — clean single-color SVGs (no more gradient dots)
  // ---------------------------------------------------------------------
  const PROVIDER_LOGOS = {
    demo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path><path d="M8 9h8"></path><path d="M8 13h5"></path></svg>',
    ollama: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.2 6.2a2.1 2.1 0 0 0-1.45.58 2 2 0 0 0-.6 1.44c0 .35.09.68.25.98a2.4 2.4 0 0 0-.9 1.87c0 .9.5 1.68 1.24 2.1-.1.2-.15.42-.15.65a1.9 1.9 0 0 0 3.8 0c0-.23-.05-.45-.15-.65a2.4 2.4 0 0 0 1.24-2.1c0-.35-.07-.68-.2-.98.32-.36.52-.83.52-1.35a2.05 2.05 0 0 0-2.06-2.05c-.55 0-1.05.21-1.42.56a2.06 2.06 0 0 0-1.22-.4zm9.6 0a2.06 2.06 0 0 0-1.22.4 2.05 2.05 0 0 0-3.48 1.5c0 .52.2.99.52 1.34-.13.3-.2.63-.2.99a2.4 2.4 0 0 0 1.24 2.1c-.1.2-.15.42-.15.65a1.9 1.9 0 0 0 3.8 0c0-.23-.05-.45-.15-.65a2.4 2.4 0 0 0 1.24-2.1c0-.75-.34-1.42-.9-1.87.16-.3.25-.63.25-.98a2 2 0 0 0-.6-1.44 2.1 2.1 0 0 0-1.35-.58zM8.4 15.4c-.5.62-1.28 1-2.15 1h-.02c.02.36.06.72.12 1.07.3 1.85 1.62 3.1 3.6 3.5 1.32.27 2.7.27 4.02 0 1.98-.4 3.3-1.65 3.6-3.5.06-.35.1-.71.12-1.07h-.02c-.87 0-1.65-.38-2.15-1-.1-.13-.3-.13-.4 0-.47.6-1.2.96-2.04.96-.84 0-1.57-.36-2.04-.96-.1-.13-.3-.13-.4 0z"/></svg>',
    "nvidia-nim": '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8.9 7.4v9.2l1.6.01V7.4zm-3.4 0v9.2h1.6V7.4zm6.9 0v9.2h1.6V7.4zm-1.7 0v9.2h1.1V7.4zm-5.2 0v9.2h1.1V7.4zm10.4 0v9.2h1.6V7.4zm-1.7 0v9.2h1.1V7.4zm3.4 0v9.2h1.6V7.4zM2.2 8.9c.4-.5 1.2-.9 2.2-.9v-.6H1.5v4.7h.7c0-1.4.4-2.6 1-3.2zm4.7 4.7v.6h2.9v-.6z" opacity="0"/><path d="M12 3.5c-2.4 0-4 1-5.2 2.1L8.5 7c.9-.8 2-1.3 3.5-1.3s2.6.5 3.5 1.3l1.7-1.4C16 4.5 14.4 3.5 12 3.5zM5.4 7.2C4.5 8.3 4 9.9 4 11.5v1.3c0 .6.1 1.2.2 1.7l2.1-1.2v-1.8c0-1.1.3-2.2.9-3zM18.6 7.2l-1.6 1.3c.5.8.9 1.9.9 3v1.8l2.1 1.2c.1-.5.2-1.1.2-1.7v-1.3c0-1.6-.5-3.2-1.6-4.3zM7.5 15.9l-1.9 1.1c1.1 1.7 2.8 2.9 4.9 3.2v-2.2c-1.2-.2-2.2-1-3-2.1zm9 0c-.8 1.1-1.8 1.9-3 2.1v2.2c2.1-.3 3.8-1.5 4.9-3.2z"/></svg>',
    anthropic: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.8 3 8 15.2h4.3L17.6 3zm-.9 0-1.9 4.9-4.1 8.5L6 15l-2.2 6H2l8.3-18z"/><path d="M14.7 3l1.9 4.9L22 21h1.6l-.3-.8-3.8-9.1L16.6 6l1.9-3z" opacity="0"/><path d="M15.3 3l-1.5 4 1.6 3.9L17.6 6l2.6 6.1 2.5 6.9h-2.9l-2.4-5.7-1.1 2.9-2.5-6 .2-.4-1.9 4.6 2.4 5.7h-2.7l2.4-5.7 1-2.5-1.6-3.8 1.6-4z"/></svg>',
    openai: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22.28 9.82a5.98 5.98 0 0 0-.52-4.91 6.05 6.05 0 0 0-6.51-2.9A6.07 6.07 0 0 0 4.98 4.18a5.98 5.98 0 0 0-4 2.9 6.05 6.05 0 0 0 .75 7.1 5.98 5.98 0 0 0 .51 4.91 6.05 6.05 0 0 0 6.51 2.9A5.98 5.98 0 0 0 13.26 24a6.06 6.06 0 0 0 5.77-4.21 5.99 5.99 0 0 0 4-2.9 6.06 6.06 0 0 0-.75-7.07zm-9.02 12.61a4.48 4.48 0 0 1-2.88-1.04l.14-.08 4.78-2.76a.79.79 0 0 0 .39-.68v-6.74l2.02 1.17a.07.07 0 0 1 .04.05v5.58a4.5 4.5 0 0 1-4.49 4.5zm-9.66-4.13a4.47 4.47 0 0 1-.53-3.01l.14.08 4.78 2.76c.24.14.54.14.78 0l5.84-3.37v2.33a.08.08 0 0 1-.03.06l-4.8 2.77a4.5 4.5 0 0 1-6.14-1.64zM2.34 7.9a4.48 4.48 0 0 1 2.37-1.97v5.68c0 .28.15.54.39.68l5.83 3.37-2.02 1.16a.07.07 0 0 1-.07 0L4 14.02a4.5 4.5 0 0 1-1.66-6.12zm16.6 3.86-5.84-3.37L15.1 7.2a.07.07 0 0 1 .07 0l4.8 2.77a4.49 4.49 0 0 1-.68 8.1v-5.68a.79.79 0 0 0-.39-.68zm2.01-3.02-.14-.09-4.77-2.79a.79.79 0 0 0-.79 0L9.43 9.24V6.91a.07.07 0 0 1 .03-.06l4.8-2.76a4.49 4.49 0 0 1 6.67 4.65zm-12.64 4.13-2.02-1.16a.08.08 0 0 1-.04-.06V6.07a4.49 4.49 0 0 1 7.36-3.45l-.14.08-4.78 2.76a.79.79 0 0 0-.39.68l-.01 5.84zm1.1-2.36 2.6-1.5 2.61 1.5v3l-2.6 1.5-2.61-1.5z"/></svg>',
    openrouter: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 5 21 12l-8 7"></path><path d="m3 5 8 7-8 7"></path></svg>',
    gemini: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 1.5c.3 2.9 1.2 5.2 2.7 6.7S19.6 10.7 23 12c-3.4 1.3-5.8 2.1-7.3 3.8-1.5 1.5-2.4 3.8-2.7 6.7-.3-2.9-1.2-5.2-2.7-6.7C7.8 14.1 5.4 13.3 2 12c3.4-1.3 5.8-2.1 7.3-3.8C10.8 6.7 11.7 4.4 12 1.5z"/></svg>',
    groq: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 5.5h18l-9 13zm9 4.1-4.6 6.7h9.2z"/></svg>',
    deepseek: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2c1.4 0 2.6.9 3 2.2l.3 1a4.5 4.5 0 0 1 2.9 3.1l.4 1.5c1.2.7 2 2 2 3.5 0 1.7-1 3.2-2.6 3.9l-1.6 3.3a1.5 1.5 0 0 1-2.7-.1l-.6-1.4H9.5l-.6 1.4a1.5 1.5 0 0 1-2.7.1l-1.7-3.5A4.5 4.5 0 0 1 4 14.2c0-1.6.9-3 2.2-3.8l.5-1.9a4.5 4.5 0 0 1 2.8-3.2l.4-1.2A3.2 3.2 0 0 1 12 2zm-1.3 4.9-1.8 1.8c-.4.4-.6.9-.7 1.4l-.2 1.2-1.4.6a2.9 2.9 0 0 0 1 5.5l1.1.2.9 1.9.4-1h4.3l.4 1 .9-1.9 1.1-.2a2.9 2.9 0 0 0 1-5.5l-1.4-.6-.2-1.2a2.8 2.8 0 0 0-.7-1.4l-1.8-1.8-.9 1.5h-1.1z"/></svg>',
    custom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M12 1v4m0 14v4M4.22 4.22l2.83 2.83m9.9 9.9 2.83 2.83M1 12h4m14 0h4M4.22 19.78l2.83-2.83m9.9-9.9 2.83-2.83"></path></svg>'
  };

  function renderChatProviderList() {
    const list = $("#chat-provider-list");
    if (!list) return;
    list.innerHTML = "";
    for (const meta of API_PROVIDERS) {
      const test = state.apiTestStatus[meta.id];
      const dotState = test ? (test.state === "ok" ? "status-ok" : test.state === "fail" ? "status-fail" : "") : "";
      const row = document.createElement("button");
      row.type = "button";
      row.className = `chat-provider-row${meta.id === chat.activeProviderId ? " active" : ""}`;
      row.dataset.chatProvider = meta.id;
      row.setAttribute("role", "radio");
      row.setAttribute("aria-checked", meta.id === chat.activeProviderId ? "true" : "false");
      row.title = `${meta.name} — ${meta.description}`;
      const logo = PROVIDER_LOGOS[meta.id] || PROVIDER_LOGOS.custom;
      row.innerHTML = `
        <span class="chat-provider-logo${meta.id === chat.activeProviderId ? " has-accent" : ""}" aria-hidden="true">${logo}</span>
        <span class="chat-provider-row-dot ${dotState}" aria-hidden="true"></span>
        <span class="chat-provider-row-name">${escapeHtml(meta.name)}</span>
        <span class="chat-provider-row-tag ${meta.tag === "Cloud" ? "cloud" : meta.tag === "Demo" ? "demo" : ""}">${escapeHtml(meta.tag)}</span>`;
      list.appendChild(row);
    }
  }

  function chatTestStatusHtml(test) {
    if (!test) {
      return `<span class="api-test-status"><span class="status-dot neutral"></span><span>Not tested yet</span></span>`;
    }
    const dot = test.state === "ok" ? "running" : test.state === "fail" ? "stopped" : "neutral";
    return `<span class="api-test-status ${test.state}"><span class="status-dot ${dot}"></span><span class="truncate">${escapeHtml(test.message)}</span></span>`;
  }

  function renderChatProviderConfig() {
    const container = $("#chat-provider-config");
    if (!container) return;
    const { meta, entry } = chatActiveProvider();
    const test = state.apiTestStatus[meta.id] || null;

    if (meta.kind === "demo") {
      container.innerHTML = `
        <div class="chat-provider-config-desc">${escapeHtml(meta.description)}</div>
        <div class="chat-provider-config-ready">
          <span class="status-dot running"></span>
          <span>Ready — offline, no key needed</span>
        </div>`;
      return;
    }

    const showKey = meta.requiresKey || meta.id === "custom";
    const keyFieldHtml = showKey
      ? `
        <div class="form-field">
          <label class="field-label" for="chat-api-key">API Key</label>
          <div class="api-key-row">
            <input type="password" id="chat-api-key" class="input mono" data-chat-field="apiKey"
              placeholder="${meta.requiresKey ? "Paste your API key…" : "Optional — if your endpoint requires auth"}"
              value="${escapeHtml(entry.apiKey || "")}" autocomplete="off" spellcheck="false" />
            <button type="button" class="api-eye-btn" data-chat-eye="chat-api-key" aria-label="Show or hide API key">${CHAT_SVG_EYE}</button>
          </div>
        </div>`
      : `
        <div class="form-field">
          <label class="field-label">API Key</label>
          <input type="text" class="input mono" value="Not required — runs locally" disabled />
        </div>`;

    const models = test && test.state === "ok" && Array.isArray(test.models) ? test.models : [];
    const modelsHtml = models.length
      ? `<div class="api-model-list">Models: ${models.map((m) => escapeHtml(m)).join(" · ")}</div>`
      : "";

    container.innerHTML = `
      <div class="chat-provider-config-desc">${escapeHtml(meta.description)}</div>
      ${keyFieldHtml}
      <div class="form-field">
        <label class="field-label" for="chat-base">Base URL</label>
        <input type="text" id="chat-base" class="input mono" data-chat-field="baseURL"
          placeholder="${escapeHtml(meta.baseURL || "http://localhost:1234/v1")}"
          value="${escapeHtml(entry.baseURL || "")}" spellcheck="false" />
      </div>
      <div class="form-field">
        <label class="field-label" for="chat-model">Model</label>
        <input type="text" id="chat-model" class="input mono" data-chat-field="model"
          list="chat-model-list"
          placeholder="${escapeHtml(meta.model || "model-name")}"
          value="${escapeHtml(entry.model || "")}" spellcheck="false" />
        <datalist id="chat-model-list">
          ${models.map((m) => `<option value="${escapeHtml(m)}"></option>`).join("")}
        </datalist>
        <span class="field-hint">Run Test Connection to discover available models.</span>
      </div>
      <div class="chat-provider-config-actions">
        ${chatTestStatusHtml(test)}
        <button type="button" class="btn btn-glass btn-xs" data-chat-test="${meta.id}">
          ${CHAT_SVG_REFRESH}
          <span>Test Connection</span>
        </button>
        ${meta.keyURL
          ? `<button type="button" class="btn btn-ghost btn-xs" data-chat-keylink="${escapeHtml(meta.keyURL)}">${CHAT_SVG_EXT}<span>Get Key</span></button>`
          : ""}
      </div>
      ${modelsHtml}`;
  }

  function renderChatHistory() {
    const list = $("#chat-history");
    if (!list) return;
    list.innerHTML = "";
    if (!chat.conversations.length) {
      list.innerHTML = '<div class="chat-history-empty">No chats yet — your conversations will appear here.</div>';
      return;
    }
    for (const conv of chat.conversations.slice(0, CHAT_MAX_CONVERSATIONS)) {
      const item = document.createElement("div");
      item.className = `chat-history-item${conv.id === chat.activeId ? " active" : ""}`;
      item.dataset.chatConv = conv.id;
      item.setAttribute("role", "button");
      item.setAttribute("tabindex", "0");
      item.setAttribute("aria-label", `Open chat: ${conv.title || "New chat"}`);
      item.innerHTML = `
        <div class="chat-history-item-main">
          <span class="chat-history-title">${escapeHtml(conv.title || "New chat")}</span>
          <span class="chat-history-sub">${escapeHtml(conv.providerName || "AI chat")} · ${chatFmtTime(conv.updatedAt || conv.createdAt)} · ${conv.messages.length} msg</span>
        </div>
        <span class="chat-history-del" data-chat-del="${conv.id}" role="button" aria-label="Delete chat" title="Delete chat">${CHAT_SVG_TRASH}</span>`;
      list.appendChild(item);
    }
  }

  function chatMsgMetaHtml(msg, providerMeta) {
    const bits = [];
    if (msg.role === "assistant") {
      if (msg.meta && msg.meta.model) bits.push(`<span class="truncate">${escapeHtml(msg.meta.model)}</span>`);
      if (msg.stopped) bits.push('<span>stopped</span>');
      if (msg.meta && msg.meta.latencyMs) {
        bits.push(`<span>${(msg.meta.latencyMs / 1000).toFixed(1)}s · ${String(msg.content || "").length} chars</span>`);
      }
    }
    bits.push(`<span>${chatFmtTime(msg.ts)}</span>`);
    if (msg.role === "error") {
      bits.push('<button type="button" class="chat-retry-btn" data-chat-retry title="Send the last message again">Retry</button>');
    }
    return bits.join('<span aria-hidden="true">·</span>');
  }

  /* ================================================================
     Cloud Agent — full-computer mode for the AI Chat.
     The main pill above the chat input switches between Cloud Chat
     (Roblox-Studio-only AI) and Cloud Agent (full computer access:
     run commands, screen record, file ops — via the cloudcode-agent
     builtin server).
     ================================================================ */
  const AGENT_CALL_OPEN = "<<CLOUD_AGENT_CALL>>";
  const AGENT_CALL_CLOSE = "<<END_CLOUD_AGENT_CALL>>";
  const AGENT_OUTPUT_MARKER = "[CloudCode Agent Output]";

  function extractAgentCallBlocks(content) {
    const text = String(content || "");
    const calls = [];
    let rest = text;
    for (;;) {
      const i = rest.indexOf(AGENT_CALL_OPEN);
      if (i < 0) break;
      const after = rest.slice(i + AGENT_CALL_OPEN.length);
      const j = after.indexOf(AGENT_CALL_CLOSE);
      if (j < 0) break;
      let block = "";
      try {
        block = JSON.parse(after.slice(0, j).trim());
      } catch (_) {
        block = null;
      }
      if (block && block.tool) {
        calls.push({ tool: String(block.tool), arguments: block.arguments || {} });
      }
      rest = after.slice(j + AGENT_CALL_CLOSE.length);
    }
    const cleaned = text
      .split(AGENT_CALL_OPEN)[0]
      .replace(new RegExp(`${AGENT_CALL_OPEN}[\\s\\S]*?${AGENT_CALL_CLOSE}\\s*`, "g"), "")
      .trim();
    return { text: cleaned, calls };
  }

  function agentArgsPreview(args) {
    try {
      const s = JSON.stringify(args || {});
      return s.length > 220 ? s.slice(0, 220) + "…" : s;
    } catch (_) {
      return "{}";
    }
  }

  function agentCallCardsHtml(calls) {
    return calls.map((c) => `
      <div class="agent-call-card">
        <div class="agent-call-head">
          <span class="agent-call-icon" aria-hidden="true"><svg class="icon icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 3 14h7l-1 8 10-12h-7z"></path></svg></span>
          <span class="agent-call-name">Cloud Agent</span>
          <span class="agent-call-tool">${escapeHtml(c.tool)}</span>
          <span class="agent-call-badge">running on your PC</span>
        </div>
        ${c.arguments && Object.keys(c.arguments).length ? `<div class="agent-call-args">${escapeHtml(agentArgsPreview(c.arguments))}</div>` : ""}
      </div>`).join("");
  }

  /* ================================================================
     Cloud Agent mode pill (above the chat input).
     Cloud Chat = Roblox-Studio-only AI · Cloud Agent = full computer.
     The toggle drives the Go-side agent flag (SetCloudAgentEnabled),
     which gates the cloudcode-agent builtin server + the chat agent
     loop. State persists in localStorage and re-syncs on boot.
     ================================================================ */
  const chatAgent = { enabled: false, ready: false };

  function syncChatAgentUI() {
    const cloudBtn = $("#chat-mode-cloud");
    const agentBtn = $("#chat-mode-agent");
    const note = $("#chat-mode-note");
    const input = $("#chat-input");
    if (!cloudBtn || !agentBtn) return;
    const active = chatAgent.enabled ? agentBtn : cloudBtn;
    const inactive = chatAgent.enabled ? cloudBtn : agentBtn;
    active.classList.add("active");
    active.setAttribute("aria-selected", "true");
    inactive.classList.remove("active");
    inactive.setAttribute("aria-selected", "false");
    const pill = $("#chat-mode-pill");
    if (pill) pill.classList.toggle("is-agent", chatAgent.enabled);
    const thumb = $("#chat-mode-thumb");
    if (thumb && active) {
      thumb.style.left = `${active.offsetLeft}px`;
      thumb.style.width = `${active.offsetWidth}px`;
    }
    if (note) note.textContent = chatAgent.enabled ? "Full computer access" : "Roblox Studio tools";
    if (input) {
      input.placeholder = chatAgent.enabled
        ? "Message Cloud Agent…   it can run commands, record the screen & touch files (Enter to send)"
        : "Message the assistant…   (Enter to send · Shift+Enter for a new line)";
    }
    renderChatMeta();
  }

  async function setChatAgentEnabled(enabled, { silent = false } = {}) {
    chatAgent.enabled = Boolean(enabled);
    try {
      localStorage.setItem("cc-cloud-agent", chatAgent.enabled ? "1" : "0");
    } catch (_) {}
    syncChatAgentUI();
    if (isWails && api && typeof api.SetCloudAgentEnabled === "function") {
      try {
        await api.SetCloudAgentEnabled(chatAgent.enabled);
      } catch (err) {
        if (!silent) showToast(`Cloud Agent toggle failed: ${err}`, "error", "agent-toggle");
      }
    }
    if (!silent) {
      showToast(
        chatAgent.enabled
          ? "Cloud Agent ON — the AI now has full computer access"
          : "Cloud Agent off — back to Roblox Studio tools",
        chatAgent.enabled ? "success" : "info",
        "agent-toggle"
      );
    }
  }

  function bindChatModePill() {
    $$("#chat-mode-pill .chat-mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const want = btn.dataset.chatMode === "agent";
        if (want !== chatAgent.enabled) {
          void setChatAgentEnabled(want);
        }
      });
    });
    // boot: restore the saved preference, then confirm with the backend
    let saved = false;
    try {
      saved = localStorage.getItem("cc-cloud-agent") === "1";
    } catch (_) {}
    chatAgent.enabled = saved;
    syncChatAgentUI();
    if (isWails && api && typeof api.CloudAgentEnabled === "function") {
      api.CloudAgentEnabled()
        .then((live) => {
          if (live !== saved) void setChatAgentEnabled(live, { silent: true });
          else syncChatAgentUI();
        })
        .catch(() => {});
    } else if (saved) {
      void setChatAgentEnabled(saved, { silent: true });
    }
    if (window.runtime && typeof window.runtime.EventsOn === "function") {
      try {
        window.runtime.EventsOn("agent:state", (ev) => {
          const on = Boolean(ev && ev.enabled);
          if (on !== chatAgent.enabled) {
            chatAgent.enabled = on;
            try {
              localStorage.setItem("cc-cloud-agent", on ? "1" : "0");
            } catch (_) {}
            syncChatAgentUI();
          }
        });
      } catch (_) {}
    }
  }
  function renderAgentAwareContent(content) {
    const { text, calls } = extractAgentCallBlocks(content);
    return renderSafeMarkdown(text) + (calls.length ? agentCallCardsHtml(calls) : "");
  }

  function agentOutputCardHtml(text) {
    const body = String(text || "").replace(/^\[CloudCode Agent Output\]\s*/, "");
    return `<div class="agent-output-card"><div class="agent-output-head"><span class="agent-output-dot" aria-hidden="true"></span><span>Cloud Agent result</span></div><div class="agent-output-body">${escapeHtml(body.slice(0, 1200))}${body.length > 1200 ? "\n…" : ""}</div></div>`;
  }

  function chatMessageNode(msg) {
    const wrap = document.createElement("div");
    const role = msg.role === "error" ? "error" : msg.role;
    wrap.className = `chat-msg ${role}`;
    wrap.dataset.msgId = msg.id;

    let avatarBg = "";
    let avatarIcon = CHAT_SVG_USER;
    if (role !== "user") {
      const provMeta = role === "assistant" && msg.meta && msg.meta.provider ? chatProviderMeta(msg.meta.provider) : null;
      const { meta } = chatActiveProvider();
      avatarBg = ` style="background:${(provMeta || meta).gradient}"`;
      avatarIcon = CHAT_SVG_SPARK;
    }

    wrap.innerHTML = `
      <div class="chat-avatar"${avatarBg} aria-hidden="true">${avatarIcon}</div>
      <div class="chat-bubble">
        <div class="chat-bubble-content"></div>
        <div class="chat-msg-meta"></div>
      </div>`;

    const contentEl = wrap.querySelector(".chat-bubble-content");
    const metaEl = wrap.querySelector(".chat-msg-meta");

    if (role === "user" && String(msg.content || "").startsWith(AGENT_OUTPUT_MARKER)) {
      wrap.classList.add("agent-out");
      contentEl.innerHTML = agentOutputCardHtml(msg.content);
    } else if (role === "user" || role === "error") {
      contentEl.textContent = msg.content;
    } else {
      contentEl.innerHTML = renderAgentAwareContent(msg.content || "");
    }
    metaEl.innerHTML = chatMsgMetaHtml(msg);
    return wrap;
  }

  function renderChatConversation() {
    renderChatHead();
    renderChatMeta();
    updateChatEmptyDesc();
    const container = $("#chat-messages");
    if (!container) return;
    container.innerHTML = "";
    const conv = chatConv();
    if (!conv || !conv.messages.length) {
      $("#chat-empty").classList.remove("hidden");
      return;
    }
    $("#chat-empty").classList.add("hidden");
    for (const msg of conv.messages) {
      container.appendChild(chatMessageNode(msg));
    }
    chatScrollToBottom(true);
  }

  function renderChatHead() {
    const dot = $("#chat-provider-dot");
    const title = $("#chat-title");
    const badge = $("#chat-model-badge");
    const { meta, entry } = chatActiveProvider();
    const conv = chatConv();
    if (dot) dot.style.background = meta.gradient;
    if (title) title.textContent = conv ? conv.title || "New chat" : `${meta.name} chat`;
    if (badge) badge.textContent = entry.model || meta.model || "no model set";
  }

  function renderChatMeta() {
    const el = $("#chat-meta");
    if (!el) return;
    const { meta, entry } = chatActiveProvider();
    el.classList.remove("warn");
    if (chat.streaming) {
      el.textContent = "Generating…";
      return;
    }
    if (chatAgent.enabled) {
      el.textContent = "Cloud Agent · full computer access (commands, screen, files)";
      return;
    }
    if (meta.kind === "demo") {
      el.textContent = "Offline demo assistant · no key required";
      return;
    }
    if (meta.requiresKey && !(entry.apiKey || "").trim()) {
      el.textContent = `${meta.name} · API key required — add it in the Provider panel`;
      el.classList.add("warn");
      return;
    }
    const model = entry.model || meta.model || "no model set";
    el.textContent = `${meta.name} · ${model}`;
  }

  function updateChatEmptyDesc() {
    const el = $("#chat-empty-desc");
    if (!el) return;
    const { meta, entry } = chatActiveProvider();
    if (meta.kind === "demo") {
      el.textContent = "You're chatting with the offline Demo Assistant — no key, no network. Pick a real provider in the sidebar whenever you're ready.";
    } else if (meta.requiresKey && !(entry.apiKey || "").trim()) {
      el.textContent = `${meta.name} needs an API key. Open the Provider panel in the sidebar, paste your key, then come back and say hi.`;
    } else {
      el.textContent = `You're ready to chat with ${meta.name}${entry.model ? ` · ${entry.model}` : ""}. Ask anything — code, Roblox Studio, maps, or your next build idea.`;
    }
  }

  // ---------------------------------------------------------------------
  // Scrolling & streaming DOM updates
  // ---------------------------------------------------------------------
  function chatScrollToBottom(force) {
    const el = $("#chat-messages");
    if (!el) return;
    if (!force && !chat.autoScroll) return;
    if (chat.streaming) {
      el.style.scrollBehavior = "auto";
      el.scrollTop = el.scrollHeight;
      el.style.scrollBehavior = "";
    } else {
      el.scrollTop = el.scrollHeight;
    }
  }

  function chatAppendMessageNode(msg, opts = {}) {
    const container = $("#chat-messages");
    if (!container) return null;
    const node = chatMessageNode(msg);
    if (opts.typing && msg.role === "assistant" && !msg.content) {
      const contentEl = node.querySelector(".chat-bubble-content");
      if (contentEl) {
        contentEl.innerHTML =
          '<span class="chat-typing" aria-label="Assistant is typing"><span></span><span></span><span></span></span>';
      }
    }
    container.appendChild(node);
    return node;
  }

  function chatUpdateStreamingNode(node, msg) {
    if (!node) return;
    if (node._rafPending) return;
    node._rafPending = true;
    requestAnimationFrame(() => {
      node._rafPending = false;
      const contentEl = node.querySelector(".chat-bubble-content");
      if (!contentEl) return;
      const typing = contentEl.querySelector(".chat-typing");
      if (typing) typing.remove();
      contentEl.innerHTML =
        renderAgentAwareContent(msg.content || "") + '<span class="chat-cursor" aria-hidden="true"></span>';
      if (chat.autoScroll) chatScrollToBottom();
    });
  }

  function finalizeChatNode(node, msg) {
    if (!node) return;
    if (node._rafPending) {
      node._rafPending = false;
    }
    const contentEl = node.querySelector(".chat-bubble-content");
    if (contentEl) contentEl.innerHTML = renderAgentAwareContent(msg.content || "");
    const metaEl = node.querySelector(".chat-msg-meta");
    if (metaEl) metaEl.innerHTML = chatMsgMetaHtml(msg);
  }

  function setChatStreamingUI(streaming) {
    const sendBtn = $("#chat-send-btn");
    const stopBtn = $("#chat-stop-btn");
    if (sendBtn) sendBtn.classList.toggle("hidden", streaming);
    if (stopBtn) stopBtn.classList.toggle("hidden", !streaming);
    if (sendBtn) sendBtn.disabled = streaming;
    renderChatMeta();
  }

  // Dynamic Island hooks — Pause & Stop act on the live chat generation.
  window.__cloudcodePauseGeneration = () => Boolean(chat.streaming);
  window.__cloudcodeStopGeneration = () => {
    chat.demoCancel = true;
    if (chat.streamAbort) chat.streamAbort.abort();
  };

  // ---------------------------------------------------------------------
  // Offline demo assistant (client-side, zero network)
  // ---------------------------------------------------------------------
  function demoAssistantReply(messages) {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    const q = (lastUser ? lastUser.content : "").toLowerCase();

    if (/luau|script|spin|color|part|code/.test(q)) {
      return [
        "Here's a clean Luau pattern for a part that cycles color and spins — drop it into a `Script` inside the part:",
        "",
        "```lua",
        "local RunService = game:GetService(\"RunService\")",
        "local part = script.Parent",
        "",
        "local HUE_SPEED = 0.15   -- full rainbow cycle every ~6.6s",
        "local SPIN_SPEED = 90    -- degrees per second",
        "",
        "part.Anchored = true",
        "",
        "RunService.Heartbeat:Connect(function(dt)",
        "\tpart.Color = Color3.fromHSV((os.clock() * HUE_SPEED) % 1, 0.85, 1)",
        "\tpart.CFrame = part.CFrame * CFrame.Angles(0, math.rad(SPIN_SPEED * dt), 0)",
        "end)",
        "```",
        "",
        "- `Anchored = true` keeps physics from fighting the CFrame updates",
        "- Reuse a single `Heartbeat` connection — never one per part",
        "- Tune `HUE_SPEED` and `SPIN_SPEED` to taste"
      ].join("\n");
    }

    if (/bridge|studio|mcp|cloudcode|connect|how/.test(q)) {
      return [
        "CloudCode connects your AI chat to Roblox Studio through a local bridge:",
        "",
        "1. **Bridge server** — a WebSocket + HTTP server (default `127.0.0.1:17615`) runs inside the desktop app",
        "2. **MCP servers** — Roblox Studio's official MCP server (`RobloxStudioBeta.exe --mcp`) exposes real Studio tools",
        "3. **Extension HUD** — the browser extension steers prompts into AI platforms with confirmed sends",
        "4. **CloudConnect** — QR pairing lets your phone remote-control sessions over LAN or the ADB USB tunnel",
        "",
        "The AI never fakes it by clicking the Studio UI — it calls real tools like `execute_luau`, `insert_asset` and studio3d ops through MCP and gets structured results back. That's what makes it deterministic and scriptable.",
        "",
        "Want to see the live bridge status? Check the Overview view."
      ].join("\n");
    }

    if (/optimi|performance|fps|lag|map/.test(q)) {
      return [
        "# Roblox map performance checklist",
        "",
        "- **Batch geometry** — union static parts, keep `Part` count under ~15k per region",
        "- **Anchor everything static** — unanchored parts cost physics even if they never move",
        "- **Streaming enabled** — set `Workspace.StreamingEnabled = true` and tune `StreamingTargetRadius`",
        "- **Texture budget** — one 1024 atlas beats eight 256 textures",
        "- **Disable shadows** on decorative lights; keep them only where gameplay needs them",
        "- **Lua side** — cache service refs, avoid per-frame `Instance.new`, drive updates from one Heartbeat loop",
        "",
        "If FPS drops in only one area, the culprit is almost always density: parts + lights + decals in that region. Profile it with the MicroProfiler (Ctrl+F6)."
      ].join("\n");
    }

    if (/^(hi|hello|hey|yo|sup|hola)\b/.test(q)) {
      return [
        "Hey! I'm the **Demo Assistant** — a fully offline stand-in so you can try the CloudCode chat UI without any API key.",
        "",
        "A few things I can pretend to be good at:",
        "",
        "- Luau script sketches",
        "- Roblox map checklists",
        "- Explaining the CloudCode bridge",
        "",
        "To talk to a *real* model, open the **Provider** panel in the sidebar, pick Ollama, NVIDIA NIM, Anthropic, OpenAI and friends, paste your key, and hit **Test Connection**. Your keys stay on this machine."
      ].join("\n");
    }

    return [
      "This is the offline **Demo Assistant** — I stream markdown, lists and code blocks exactly like a real provider would, so you can feel out the UI.",
      "",
      "```lua",
      "-- every reply renders fenced code with 1-click Copy",
      "print(\"CloudCode demo chat online\")",
      "```",
      "",
      "For real answers, pick a provider in the sidebar (Ollama, NVIDIA NIM, Anthropic, OpenAI, Gemini, Groq, DeepSeek, OpenRouter, or a custom OpenAI-compatible endpoint), paste your key, and send this again.",
      "",
      "- Streaming works the same with every provider",
      "- Stop mid-generation with the Stop button",
      "- Retry any failed message with one click"
    ].join("\n");
  }

  async function runDemoAssistant(messages, onChunk, isCancelled) {
    const reply = demoAssistantReply(messages);
    const tokens = reply.match(/\S+\s*|\s+/g) || [reply];
    for (const tok of tokens) {
      if (isCancelled()) return false;
      onChunk(tok);
      await new Promise((resolve) => setTimeout(resolve, 12 + Math.random() * 26));
    }
    return true;
  }

  // ---------------------------------------------------------------------
  // Real provider streaming — web preview (SSE over /api/chat) and
  // desktop (Wails method + ai:chat events)
  // ---------------------------------------------------------------------
  async function testProviderHTTP(provider) {
    let res;
    try {
      res = await fetch("/api/chat/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider })
      });
    } catch (_) {
      throw new Error("Chat service unreachable — open this UI inside the CloudCode app or the web preview server.");
    }
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || typeof data !== "object") {
      throw new Error((data && data.error) || `HTTP ${res.status}`);
    }
    return data;
  }

  async function streamChatHTTP(provider, messages, systemPrompt, signal, onChunk) {
    let res;
    try {
      res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, messages, systemPrompt }),
        signal
      });
    } catch (err) {
      if (err && err.name === "AbortError") throw err;
      throw new Error("Chat service unreachable — open this UI inside the CloudCode app or the web preview server.");
    }

    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw new Error((data && data.error) || `HTTP ${res.status}`);
    }
    const contentType = res.headers.get("content-type") || "";
    if (!res.body || !contentType.includes("text/event-stream")) {
      const data = await res.json().catch(() => null);
      throw new Error((data && data.error) || "Unexpected response from chat service");
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";

    const processEventBlock = (block) => {
      const lines = block.split("\n");
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const raw = line.slice(5).trim();
        if (!raw) continue;
        let ev;
        try {
          ev = JSON.parse(raw);
        } catch (_) {
          continue;
        }
        if (ev.type === "chunk" && typeof ev.text === "string" && ev.text) {
          onChunk(ev.text);
        } else if (ev.type === "error") {
          throw new Error(ev.message || "Provider error");
        }
      }
    };

    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf("\n\n")) >= 0) {
          const block = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          processEventBlock(block);
        }
      }
      if (buf.trim()) {
        processEventBlock(buf);
      }
    } finally {
      try {
        reader.releaseLock();
      } catch (_) {
        // Reader already released
      }
    }
  }

  async function streamChatWails(provider, messages, systemPrompt, streamID, onChunk, onAgentEvent) {
    let unsub = null;
    const runtimeApi = window.runtime;
    if (runtimeApi && typeof runtimeApi.EventsOn === "function") {
      const handler = (ev) => {
        if (!ev || ev.streamID !== streamID) return;
        if (ev.type === "chunk" && typeof ev.text === "string" && ev.text) {
          onChunk(ev.text);
        } else if (ev.type === "agent_tool" && ev.message) {
          onAgentEvent(`Cloud Agent · running ${ev.message}`);
        } else if (ev.type === "agent_result" && ev.message) {
          onAgentEvent(`Cloud Agent · ${ev.message}`);
        }
      };
      unsub = runtimeApi.EventsOn("ai:chat", handler);
    }
    try {
      return await callBackend("ChatWithProvider", provider, messages, systemPrompt, streamID);
    } finally {
      if (typeof unsub === "function") {
        try {
          unsub();
        } catch (_) {
          // Ignore double-unsubscribe
        }
      } else if (runtimeApi && typeof runtimeApi.EventsOff === "function") {
        try {
          runtimeApi.EventsOff("ai:chat");
        } catch (_) {
          // Ignore
        }
      }
    }
  }

  // ---------------------------------------------------------------------
  // Send / stop / retry flows
  // ---------------------------------------------------------------------
  async function handleChatSend(textOverride) {
    if (chat.streaming) return;
    const input = $("#chat-input");
    const text = String(textOverride != null ? textOverride : input ? input.value : "").trim();
    if (!text) return;

    const { meta } = chatActiveProvider();
    const payload = chatProviderPayload();

    if (meta.kind !== "demo") {
      if (meta.requiresKey && !payload.apiKey && meta.id !== "custom") {
        showToast(`${meta.name} needs an API key — add it in the sidebar`, "warn");
        renderChatMeta();
        updateChatEmptyDesc();
        return;
      }
      if (!payload.model) {
        showToast("Set a model in the sidebar first (or run Test Connection to pick one).", "warn");
        const modelInput = $("#chat-model");
        if (modelInput) modelInput.focus();
        return;
      }
    }

    let conv = chatConv();
    if (!conv) {
      conv = {
        id: chatUid("c"),
        title: text.slice(0, 48),
        providerName: meta.name,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        messages: []
      };
      chat.conversations.unshift(conv);
      chat.activeId = conv.id;
    }
    conv.providerName = conv.providerName || meta.name;

    const userMsg = { id: chatUid("m"), role: "user", content: text, ts: Date.now() };
    conv.messages.push(userMsg);
    if (conv.messages.filter((m) => m.role === "user").length === 1) {
      conv.title = text.slice(0, 48);
    }
    conv.updatedAt = Date.now();

    if (input) {
      input.value = "";
      autoGrowChatInput();
    }
    $("#chat-empty").classList.add("hidden");
    chatAppendMessageNode(userMsg);
    chatScrollToBottom(true);
    renderChatHistory();
    renderChatHead();
    scheduleChatStoreSave();

    await runAssistantReply(conv);
  }

  async function runAssistantReply(conv) {
    if (chat.streaming) return;
    const { meta } = chatActiveProvider();
    const payload = chatProviderPayload();

    chat.streaming = true;
    chat.demoCancel = false;
    chat.streamAbort = new AbortController();
    setChatStreamingUI(true);
    setIslandBusy(`Writing reply · ${meta.name}`);

    const assistantMsg = {
      id: chatUid("m"),
      role: "assistant",
      content: "",
      ts: Date.now(),
      meta: { provider: meta.id, model: payload.model || meta.model || "" }
    };
    const node = chatAppendMessageNode(assistantMsg, { typing: true });
    chatScrollToBottom(true);

    const history = conv.messages
      .filter((m) => (m.role === "user" || m.role === "assistant") && m.content)
      .map((m) => ({
        role: m.role,
        // strip old Cloud Agent call blocks from the wire history (their
        // results already live in the follow-up agent output messages)
        content: m.role === "assistant" ? (extractAgentCallBlocks(m.content).text || m.content) : m.content
      }));
    const trimmed = history.slice(-CHAT_HISTORY_WINDOW);

    const onChunk = (text) => {
      assistantMsg.content += text;
      chatUpdateStreamingNode(node, assistantMsg);
      // Dynamic Island live label — narrate what the assistant is writing
      const content = assistantMsg.content;
      const codeFence = content.lastIndexOf("```");
      const inCode = codeFence >= 0 && (content.length - codeFence) > 6 && (content.slice(codeFence).match(/```/g) || []).length % 2 === 1;
      const lastLine = content.split("\n").filter((l) => l.trim() && !l.trim().startsWith("```")).pop() || "";
      const brief = lastLine.replace(/^[#>*`\-\s]+/, "").slice(0, 34);
      setIslandBusy(inCode ? "Writing code…" : brief ? `Writing “${brief}…”` : `Writing reply · ${meta.name}`);
    };

    const onAgentEvent = (label) => {
      setIslandBusy(label);
      const metaEl = $("#chat-meta");
      if (metaEl) metaEl.textContent = label;
    };

    let failure = null;
    let stopped = false;
    const startedAt = performance.now();

    try {
      if (meta.kind === "demo" && !(isWails && typeof api.ChatWithProvider === "function")) {
        const completed = await runDemoAssistant(trimmed, onChunk, () => chat.demoCancel);
        stopped = !completed;
      } else if (isWails && typeof api.ChatWithProvider === "function") {
        const res = await streamChatWails(payload, trimmed, chat.systemPrompt, assistantMsg.id, onChunk, onAgentEvent);
        if (res && res.ok === false) {
          throw new Error(res.error || res.message || "Chat request failed");
        }
        if (res && res.content && !assistantMsg.content) {
          assistantMsg.content = String(res.content);
          chatUpdateStreamingNode(node, assistantMsg);
        }
      } else {
        await streamChatHTTP(payload, trimmed, chat.systemPrompt, chat.streamAbort.signal, onChunk);
      }
    } catch (err) {
      if ((chat.streamAbort && chat.streamAbort.signal.aborted) || chat.demoCancel) {
        stopped = true;
      } else {
        failure = err instanceof Error ? err : new Error(String(err));
      }
    }

    const elapsedMs = Math.round(performance.now() - startedAt);
    chat.streaming = false;
    chat.streamAbort = null;
    setChatStreamingUI(false);

    if (failure) {
      // the island announces the failed task (red dot)
      setIslandError("AI reply failed");
      if (node) node.remove();
      const errMsg = {
        id: chatUid("m"),
        role: "error",
        content: `${meta.name}: ${failure.message}`,
        ts: Date.now()
      };
      conv.messages.push(errMsg);
      chatAppendMessageNode(errMsg);
      chatScrollToBottom(true);
      showToast(`Chat error: ${failure.message}`, "error", "chat-stream");
    } else if (stopped && !assistantMsg.content) {
      setIslandIdle();
      if (node) node.remove();
    } else if (!assistantMsg.content && !stopped) {
      setIslandError("AI reply failed");
      if (node) node.remove();
      const errMsg = {
        id: chatUid("m"),
        role: "error",
        content: `${meta.name} returned an empty response.`,
        ts: Date.now()
      };
      conv.messages.push(errMsg);
      chatAppendMessageNode(errMsg);
      chatScrollToBottom(true);
    } else {
      // the island announces the finished AI task — "done" state
      // with the model name and how long the reply took
      const secs = (elapsedMs / 1000).toFixed(1);
      setIslandDone(`AI reply complete · ${secs}s`);
      assistantMsg.stopped = Boolean(stopped);
      assistantMsg.meta = assistantMsg.meta || {};
      assistantMsg.meta.latencyMs = elapsedMs;
      assistantMsg.meta.chars = assistantMsg.content.length;
      conv.messages.push(assistantMsg);
      finalizeChatNode(node, assistantMsg);
      chatScrollToBottom();
    }

    conv.updatedAt = Date.now();
    renderChatHistory();
    renderChatMeta();
    scheduleChatStoreSave();
  }

  async function handleChatStop() {
    if (!chat.streaming) return;
    chat.demoCancel = true;
    if (chat.streamAbort) {
      try {
        chat.streamAbort.abort();
      } catch (_) {
        // Ignore double abort
      }
    }
    if (isWails && typeof api.StopChatStream === "function") {
      try {
        await callBackend("StopChatStream");
      } catch (_) {
        // Stream already finished
      }
    }
  }

  function handleChatNew() {
    if (chat.streaming) return;
    chat.activeId = null;
    renderChatHistory();
    renderChatConversation();
    const input = $("#chat-input");
    if (input) {
      input.focus();
      autoGrowChatInput();
    }
  }

  function handleChatDelete(convId) {
    if (chat.streaming) return;
    const idx = chat.conversations.findIndex((c) => c.id === convId);
    if (idx < 0) return;
    chat.conversations.splice(idx, 1);
    if (chat.activeId === convId) {
      chat.activeId = null;
    }
    scheduleChatStoreSave();
    renderChatHistory();
    renderChatConversation();
    showToast("Chat deleted", "info", "chat-del");
  }

  function selectChatConversation(convId) {
    if (chat.streaming) return;
    chat.activeId = convId;
    renderChatHistory();
    renderChatConversation();
  }

  function selectChatProvider(providerId) {
    if (!API_PROVIDERS.some((p) => p.id === providerId)) return;
    if (providerId === chat.activeProviderId) return;
    chat.activeProviderId = providerId;
    scheduleChatStoreSave();
    renderChatProviderList();
    renderChatProviderConfig();
    renderChatHead();
    renderChatMeta();
    updateChatEmptyDesc();
  }

  function handleChatProviderFieldInput(field) {
    const fieldName = field.dataset.chatField;
    if (!fieldName) return;
    const { meta } = chatActiveProvider();
    const entry = syncProviderEntry(meta.id);
    const value = field.value.trim();
    if (fieldName === "apiKey") {
      entry.apiKey = value;
    } else if (fieldName === "baseURL") {
      entry.baseURL = value;
    } else if (fieldName === "model") {
      entry.model = value;
    }
    if (entry.apiKey) {
      entry.enabled = true;
    }
    renderChatProviderList();
    renderChatMeta();
    updateChatEmptyDesc();
    const badge = $("#chat-model-badge");
    if (badge && fieldName === "model") {
      badge.textContent = entry.model || meta.model || "no model set";
    }
    scheduleProviderPersist();
  }

  async function handleTestProvider(providerId, btnEl) {
    const meta = API_PROVIDERS.find((p) => p.id === providerId);
    if (!meta) return;
    if (btnEl) btnEl.disabled = true;

    syncProviderEntry(providerId);
    const entry = state.apiProviders.find((p) => p.id === providerId);

    const setStatus = (stateName, message) => {
      const prev = state.apiTestStatus[providerId] || {};
      state.apiTestStatus[providerId] = { state: stateName, message, models: prev.models || [] };
      renderChatProviderList();
      const pill = $("#chat-provider-config .api-test-status");
      if (pill) {
        const dot = stateName === "ok" ? "running" : stateName === "fail" ? "stopped" : "neutral";
        pill.className = `api-test-status ${stateName}`;
        pill.innerHTML = `<span class="status-dot ${dot}"></span><span class="truncate">${escapeHtml(message)}</span>`;
      }
    };

    setStatus("testing", "Testing connection…");

    try {
      let res;
      if (meta.kind === "demo") {
        await new Promise((resolve) => setTimeout(resolve, 260));
        res = { ok: true, latencyMs: 0, models: ["demo-assistant"], message: "Demo assistant ready (offline)" };
      } else if (isWails) {
        res = await callBackend("TestAPIProvider", entry);
      } else {
        res = await testProviderHTTP({
          id: meta.id,
          kind: meta.kind,
          apiKey: entry.apiKey || "",
          baseURL: entry.baseURL || meta.baseURL || "",
          model: entry.model || meta.model || ""
        });
      }

      const ok = Boolean(res && res.ok);
      const latency = Number(res && res.latencyMs) || 0;
      const models = Array.isArray(res && res.models) ? res.models : [];
      const message = (res && (res.message || res.error)) || (ok ? "Connected" : "Failed");

      state.apiTestStatus[providerId] = {
        state: ok ? "ok" : "fail",
        message: ok && latency ? `${message} · ${latency} ms` : message,
        models
      };

      if (ok) {
        const liveEntry = syncProviderEntry(providerId);
        liveEntry.enabled = true;
        if (!liveEntry.model && models.length) {
          liveEntry.model = models[0];
        }
        scheduleProviderPersist();
      }

      renderChatProviderConfig();
      renderChatProviderList();
      renderChatMeta();
      showToast(
        ok ? `${meta.name}: connected${latency ? ` (${latency} ms)` : ""}` : `${meta.name}: ${message}`,
        ok ? "success" : "error",
        `chat-test-${providerId}`
      );
    } catch (err) {
      state.apiTestStatus[providerId] = { state: "fail", message: err.message, models: [] };
      renderChatProviderConfig();
      renderChatProviderList();
      showToast(`Error: ${err.message}`, "error", `chat-test-${providerId}`);
    } finally {
      if (btnEl) btnEl.disabled = false;
    }
  }

  async function handleCopyChat() {
    const conv = chatConv();
    if (!conv || !conv.messages.length) {
      showToast("Nothing to copy yet — say something first.", "info");
      return;
    }
    const { meta } = chatActiveProvider();
    const lines = conv.messages.map((m) => {
      let who;
      if (m.role === "user") {
        who = "You";
      } else if (m.role === "error") {
        who = "Error";
      } else {
        who = `${meta.name}${m.meta && m.meta.model ? ` (${m.meta.model})` : ""}`;
      }
      return `${who}: ${m.content}`;
    });
    copyToClipboard(lines.join("\n\n"));
  }

  async function handleClearChat() {
    const conv = chatConv();
    if (!conv || !conv.messages.length) {
      showToast("This chat is already empty.", "info");
      return;
    }
    const ok = await showConfirm("Clear all messages in this chat?");
    if (!ok) return;
    conv.messages = [];
    conv.title = "New chat";
    conv.updatedAt = Date.now();
    scheduleChatStoreSave();
    renderChatConversation();
    renderChatHistory();
    showToast("Chat cleared", "success", "chat-clear");
  }

  function autoGrowChatInput() {
    const el = $("#chat-input");
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }

  function bindChatEvents() {
    $("#chat-new-btn").addEventListener("click", handleChatNew);

    $("#chat-sidebar-toggle").addEventListener("click", () => {
      const sidebar = $(".chat-sidebar");
      if (sidebar) sidebar.classList.toggle("expanded");
    });

    $("#chat-sys-toggle").addEventListener("click", () => {
      const wrap = $("#chat-sys-wrap");
      const toggle = $("#chat-sys-toggle");
      if (!wrap || !toggle) return;
      const expanded = wrap.classList.toggle("hidden") === false;
      toggle.setAttribute("aria-expanded", expanded ? "true" : "false");
    });

    let sysPromptTimer = null;
    $("#chat-system-prompt").addEventListener("input", (ev) => {
      chat.systemPrompt = ev.target.value;
      clearTimeout(sysPromptTimer);
      sysPromptTimer = setTimeout(() => scheduleChatStoreSave(), 500);
    });

    $("#chat-history").addEventListener("click", (ev) => {
      const del = ev.target.closest("[data-chat-del]");
      if (del) {
        ev.stopPropagation();
        handleChatDelete(del.dataset.chatDel);
        return;
      }
      const item = ev.target.closest(".chat-history-item");
      if (item) {
        selectChatConversation(item.dataset.chatConv);
      }
    });

    $("#chat-history").addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter" && ev.key !== " ") return;
      const item = ev.target.closest(".chat-history-item");
      if (!item) return;
      if (ev.target.closest("[data-chat-del]")) return;
      ev.preventDefault();
      selectChatConversation(item.dataset.chatConv);
    });

    $("#chat-provider-list").addEventListener("click", (ev) => {
      const row = ev.target.closest(".chat-provider-row");
      if (!row) return;
      selectChatProvider(row.dataset.chatProvider);
    });

    $("#chat-provider-config").addEventListener("input", (ev) => {
      const field = ev.target.closest("[data-chat-field]");
      if (!field) return;
      handleChatProviderFieldInput(field);
    });

    $("#chat-provider-config").addEventListener("click", (ev) => {
      const testBtn = ev.target.closest("[data-chat-test]");
      if (testBtn) {
        handleTestProvider(testBtn.dataset.chatTest, testBtn);
        return;
      }
      const eyeBtn = ev.target.closest("[data-chat-eye]");
      if (eyeBtn) {
        const keyInput = $(`#${eyeBtn.dataset.chatEye}`);
        if (keyInput) {
          keyInput.type = keyInput.type === "password" ? "text" : "password";
        }
        return;
      }
      const keyLink = ev.target.closest("[data-chat-keylink]");
      if (keyLink) {
        callBackend("OpenExternalURL", keyLink.dataset.chatKeylink).catch((err) => {
          showToast(`Error: ${err.message}`, "error");
        });
      }
    });

    $("#chat-empty").addEventListener("click", (ev) => {
      const chip = ev.target.closest("[data-chat-suggest]");
      if (chip) {
        void handleChatSend(chip.dataset.chatSuggest);
      }
    });

    const messagesEl = $("#chat-messages");
    messagesEl.addEventListener("scroll", () => {
      chat.autoScroll = messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 90;
    });

    messagesEl.addEventListener("click", (ev) => {
      const copyBtn = ev.target.closest("[data-md-copy]");
      if (copyBtn) {
        const block = copyBtn.closest(".md-code-block");
        const code = block ? block.querySelector("code") : null;
        if (code) copyToClipboard(code.textContent);
        return;
      }
      const retryBtn = ev.target.closest("[data-chat-retry]");
      if (retryBtn) {
        if (chat.streaming) return;
        const node = retryBtn.closest(".chat-msg");
        const conv = chatConv();
        if (!node || !conv) return;
        const msgId = node.dataset.msgId;
        const idx = conv.messages.findIndex((m) => m.id === msgId);
        if (idx >= 0) {
          conv.messages.splice(idx, 1);
          node.remove();
          scheduleChatStoreSave();
          renderChatHistory();
          void runAssistantReply(conv);
        }
      }
    });

    const chatInput = $("#chat-input");
    chatInput.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) {
        ev.preventDefault();
        void handleChatSend();
      }
    });
    chatInput.addEventListener("input", autoGrowChatInput);

    $("#chat-send-btn").addEventListener("click", () => {
      void handleChatSend();
    });
    $("#chat-stop-btn").addEventListener("click", () => {
      void handleChatStop();
    });
    $("#chat-copy-btn").addEventListener("click", () => {
      void handleCopyChat();
    });
    $("#chat-clear-btn").addEventListener("click", () => {
      void handleClearChat();
    });
  }

  // =========================================================================
  // Rendering: Settings
  // =========================================================================
  function populateSettingsForm() {
    $("#set-host").value = state.config.host || "127.0.0.1";
    $("#set-port").value = String(state.config.port || 17615);
    $("#set-autostart").checked = Boolean(state.config.autoStartBridge);
    $("#set-cloudconnect").checked = Boolean(state.config.cloudConnectEnabled);
    $("#set-cloudconnect-port").value = String(state.config.cloudConnectPort || 17616);
    $("#set-studio-path").value = state.config.robloxStudioPath || "";
    $("#set-skills-dir").value = state.config.skillsDir || "./skills";
    syncThemeUI();
    syncGlassUI();
    syncAccentUI();
    syncXmasSnowUI();
    syncPotatoModeUI();
  }

  function renderAll() {
    syncThemeUI();
    syncGlassUI();
    syncAccentUI();
    syncXmasSnowUI();
    renderDashboard();
    renderMCPServers();
    renderAIPlatforms();
    renderChatView();
    renderPlaygroundTools();
    renderSkillsList();
    renderLogs();
    populateSettingsForm();
  }

  // =========================================================================
  // Actions: Bridge, MCP, Playground, Skills, Logs, Settings
  // =========================================================================
  async function handleToggleBridge() {
    const btn = $("#dash-bridge-toggle-btn");
    btn.disabled = true;
    try {
      const wasRunning = Boolean(state.status.running);
      const res = await callBackend(wasRunning ? "StopBridge" : "StartBridge");
      if (res && res.ok === false) {
        showToast(`Error: ${res.error || res.message || "Failed"}`, "error");
      } else {
        showToast(wasRunning ? "WebSocket bridge stopped" : "WebSocket bridge started", "success");
      }
      await Promise.all([loadStatus(), loadMCPServers(), loadTools(), loadLogs()]);
      renderAll();
    } catch (err) {
      showToast(`Error: ${err.message}`, "error");
    } finally {
      btn.disabled = false;
    }
  }

  function openMCPModal(editServerName = null) {
    const modal = $("#mcp-modal");
    const titleEl = $("#mcp-modal-title");
    const idxInput = $("#mcp-edit-index");

    if (editServerName) {
      const idx = (state.config.mcpServers || []).findIndex((s) => s.name === editServerName);
      const item = idx >= 0 ? state.config.mcpServers[idx] : null;
      idxInput.value = String(idx);
      titleEl.textContent = "Edit MCP Server";
      $("#mcp-field-name").value = item ? item.name : editServerName;
      $("#mcp-field-command").value = item ? item.command || "" : "";
      $("#mcp-field-args").value = item && Array.isArray(item.args) ? item.args.join(" ") : "";
      $("#mcp-field-desc").value = item ? item.description || "" : "";
      $("#mcp-field-enabled").checked = item ? Boolean(item.enabled) : true;
    } else {
      idxInput.value = "-1";
      titleEl.textContent = "Add MCP Server";
      $("#mcp-field-name").value = "";
      $("#mcp-field-command").value = "";
      $("#mcp-field-args").value = "";
      $("#mcp-field-desc").value = "";
      $("#mcp-field-enabled").checked = true;
    }

    modal.classList.remove("hidden");
    $("#mcp-field-name").focus();
  }

  function closeMCPModal() {
    $("#mcp-modal").classList.add("hidden");
  }

  function parseArgsInput(raw) {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        const arr = JSON.parse(trimmed);
        if (Array.isArray(arr)) return arr.map(String);
      } catch (_) {
        // Fall through to tokenizer
      }
    }
    const tokens = [];
    const regex = /"([^"]*)"|'([^']*)'|(\S+)/g;
    let m;
    while ((m = regex.exec(trimmed)) !== null) {
      tokens.push(m[1] ?? m[2] ?? m[3]);
    }
    return tokens;
  }

  async function saveMCPConfigAndReload(nextServers, toastMsg) {
    const nextCfg = {
      ...state.config,
      language: "en",
      theme: state.theme,
      accentColor: state.accentColors[0] || "",
      accentColors: [...state.accentColors],
      xmasSnow: state.xmasSnow,
      mcpServers: nextServers
    };
    const res = await callBackend("SaveConfig", nextCfg);
    if (res && res.ok === false) {
      showToast(`Error: ${res.error || res.message || "Save failed"}`, "error");
      return false;
    }
    state.config = nextCfg;
    await Promise.all([loadStatus(), loadMCPServers(), loadTools()]);
    renderAll();
    if (toastMsg) showToast(toastMsg, "success");
    return true;
  }

  async function handleSaveMCPModal(ev) {
    ev.preventDefault();
    const name = $("#mcp-field-name").value.trim();
    const command = $("#mcp-field-command").value.trim();
    const args = parseArgsInput($("#mcp-field-args").value);
    const description = $("#mcp-field-desc").value.trim();
    const enabled = $("#mcp-field-enabled").checked;
    const editIdx = Number($("#mcp-edit-index").value);

    if (!name || !command) {
      showToast("Server name and command are required.", "warn");
      return;
    }

    const list = [...(state.config.mcpServers || [])];
    const dupIdx = list.findIndex((s) => s.name === name);
    if (dupIdx !== -1 && dupIdx !== editIdx) {
      showToast("An MCP server with this name already exists.", "warn");
      return;
    }

    const entry = { name, command, args, enabled, description };
    if (editIdx >= 0 && editIdx < list.length) {
      list[editIdx] = entry;
    } else {
      list.push(entry);
    }

    try {
      const ok = await saveMCPConfigAndReload(list, "MCP server saved");
      if (ok) closeMCPModal();
    } catch (err) {
      showToast(`Error: ${err.message}`, "error");
    }
  }

  async function handleRestartMCPServer(name, btnEl) {
    if (btnEl) btnEl.disabled = true;
    try {
      const res = await callBackend("RestartMCPServer", name);
      if (res && res.ok === false) {
        showToast(`Error: ${res.error || res.message || "Restart failed"}`, "error");
      } else {
        showToast(`Server restarted: ${name}`, "success");
      }
      await Promise.all([loadStatus(), loadMCPServers(), loadTools(), loadLogs()]);
      renderAll();
    } catch (err) {
      showToast(`Error: ${err.message}`, "error");
    } finally {
      if (btnEl) btnEl.disabled = false;
    }
  }

  async function handleToggleMCPEnabled(name, enabled) {
    const list = (state.config.mcpServers || []).map((s) =>
      s.name === name ? { ...s, enabled } : s
    );
    try {
      await saveMCPConfigAndReload(list, "MCP server saved");
    } catch (err) {
      showToast(`Error: ${err.message}`, "error");
    }
  }

  async function handleRemoveMCPServer(name) {
    const confirmed = await showConfirm(`Remove MCP server "${name}" from configuration?`);
    if (!confirmed) return;
    const list = (state.config.mcpServers || []).filter((s) => s.name !== name);
    try {
      await saveMCPConfigAndReload(list, "MCP server removed");
    } catch (err) {
      showToast(`Error: ${err.message}`, "error");
    }
  }

  async function handleRunPlaygroundTool() {
    const tool = getSelectedTool();
    if (!tool) return;
    const argsRaw = $("#pg-args-editor").value.trim() || "{}";
    try {
      JSON.parse(argsRaw);
    } catch (_) {
      showToast("Invalid JSON syntax", "warn");
      return;
    }

    const runBtn = $("#pg-run-btn");
    const labelSpan = runBtn.querySelector("span");
    runBtn.disabled = true;
    if (labelSpan) labelSpan.textContent = "Running...";

    // the Dynamic Island narrates the tool run (busy → done/error)
    setIslandBusy(`Running ${tool.name}…`);

    try {
      const res = await callBackend("CallTool", tool.server, tool.name, argsRaw);
      const statusBadge = $("#pg-result-status");
      const latencyBadge = $("#pg-result-latency");
      const outputEl = $("#pg-result-output");

      const ok = Boolean(res && res.ok);
      statusBadge.classList.remove("hidden");
      statusBadge.className = `badge ${ok ? "badge-success" : "badge-error"}`;
      statusBadge.textContent = ok ? "Success" : "Failed";

      latencyBadge.classList.remove("hidden");
      latencyBadge.textContent = `${Number(res && res.durationMs) || 0} ms`;
      if (ok) {
        setIslandDone(`${tool.name} finished · ${Number(res && res.durationMs) || 0} ms`);
      } else {
        setIslandError(`${tool.name} failed`);
      }

      let formatted = "";
      if (res && !res.ok && res.error) {
        formatted = res.error + (res.output ? `\n\n${res.output}` : "");
      } else {
        const out = res ? res.output : "";
        if (typeof out === "string") {
          try {
            formatted = JSON.stringify(JSON.parse(out), null, 2);
          } catch (_) {
            formatted = out || "(empty)";
          }
        } else {
          formatted = JSON.stringify(out, null, 2);
        }
      }
      state.pgLastResultText = formatted;
      outputEl.textContent = formatted;
    } catch (err) {
      const statusBadge = $("#pg-result-status");
      statusBadge.classList.remove("hidden");
      statusBadge.className = "badge badge-error";
      statusBadge.textContent = "Failed";
      state.pgLastResultText = err.message;
      $("#pg-result-output").textContent = err.message;
      setIslandError(`${tool.name} failed`);
    } finally {
      runBtn.disabled = false;
      if (labelSpan) labelSpan.textContent = "Run";
    }
  }

  async function handleSaveSkill() {
    let filename = $("#skill-filename-input").value.trim();
    if (!filename) {
      showToast("Please enter a valid .md filename.", "warn");
      return;
    }
    if (!filename.toLowerCase().endsWith(".md")) {
      filename += ".md";
      $("#skill-filename-input").value = filename;
    }
    const content = $("#skill-content-editor").value;

    try {
      const res = await callBackend("SaveSkill", filename, content);
      if (res && res.ok === false) {
        showToast(`Error: ${res.error || res.message || "Failed"}`, "error");
        return;
      }
      state.skillIsNew = false;
      state.skillDirty = false;
      state.selectedSkillFilename = filename;
      $("#skill-filename-input").readOnly = true;
      await loadSkills();
      renderDashboard();
      renderSkillsList();
      const saved = state.skills.find((s) => s.filename === filename);
      if (saved) $("#skill-filepath").textContent = saved.path || "";
      showToast(`Skill saved: ${filename}`, "success");
      showToast("Checkpoint saved", "success", "skill-checkpoint");
    } catch (err) {
      showToast(`Error: ${err.message}`, "error");
    }
  }

  async function handleDeleteSkill() {
    const filename = state.selectedSkillFilename;
    if (!filename) return;
    const confirmed = await showConfirm(`Permanently delete skill file "${filename}"?`);
    if (!confirmed) return;

    try {
      const res = await callBackend("DeleteSkill", filename);
      if (res && res.ok === false) {
        showToast(`Error: ${res.error || res.message || "Failed"}`, "error");
        return;
      }
      state.selectedSkillFilename = null;
      state.skillIsNew = false;
      state.skillDirty = false;
      await loadSkills();
      renderDashboard();
      renderSkillsList();
      showToast(`Skill deleted: ${filename}`, "success");
    } catch (err) {
      showToast(`Error: ${err.message}`, "error");
    }
  }

  async function handleClearLogs() {
    try {
      const res = await callBackend("ClearLogs");
      if (res && res.ok === false) {
        showToast(`Error: ${res.error || res.message || "Failed"}`, "error");
        return;
      }
      state.logs = [];
      renderDashboard();
      renderLogs();
      showToast("Logs cleared", "info");
    } catch (err) {
      showToast(`Error: ${err.message}`, "error");
    }
  }

  async function handleSaveSettings(ev) {
    ev.preventDefault();
    const host = $("#set-host").value.trim() || "127.0.0.1";
    const port = Number($("#set-port").value);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      showToast("Port must be between 1024 and 65535.", "warn");
      return;
    }
    const ccPort = Number($("#set-cloudconnect-port").value) || 17616;
    if (!Number.isInteger(ccPort) || ccPort < 1024 || ccPort > 65535) {
      showToast("CloudConnect port must be between 1024 and 65535.", "warn");
      return;
    }

    const nextCfg = {
      ...state.config,
      host,
      port,
      autoStartBridge: $("#set-autostart").checked,
      language: "en",
      theme: state.theme,
      accentColor: state.accentColors[0] || "",
      accentColors: [...state.accentColors],
      glassMode: state.glassMode,
      wallpaper: state.wallpaper,
      glassTint: state.glassTint,
      xmasSnow: state.xmasSnow,
      potatoMode: Boolean(state.potatoMode),
      potatoPromptDismissed: Boolean(state.potatoPromptDismissed),
      cloudConnectEnabled: $("#set-cloudconnect").checked,
      cloudConnectPort: ccPort,
      robloxStudioPath: $("#set-studio-path").value.trim(),
      skillsDir: $("#set-skills-dir").value.trim() || "./skills",
      apiProviders: Array.isArray(state.apiProviders) ? state.apiProviders : [],
      mcpServers: Array.isArray(state.config.mcpServers) ? state.config.mcpServers : []
    };

    try {
      const res = await callBackend("SaveConfig", nextCfg);
      if (res && res.ok === false) {
        showToast(`Error: ${res.error || res.message || "Failed"}`, "error");
        return;
      }
      state.config = nextCfg;
      writeSavedTheme(state.theme);
      writeSavedGlassMode(state.glassMode);
      writeSavedWallpaper(state.wallpaper);
      writeSavedGlassTint(state.glassTint);
      writeSavedAccentColors(state.accentColors);
      await Promise.all([loadStatus(), loadSkills()]);
      renderAll();
      showToast("Settings saved", "success");
    } catch (err) {
      showToast(`Error: ${err.message}`, "error");
    }
  }

  // =========================================================================
  // Event Binding (Zero inline handlers)
  // =========================================================================
  function bindEvents() {
    // the web preview banner was removed — running the UI in a
    // plain browser no longer shows the "Preview Mode" strip.

    // Top Floating Glass Toolbar Navigation
    $("#topbar-brand-btn").addEventListener("click", () => {
      switchView("dashboard");
    });

    $("#main-nav").addEventListener("click", (ev) => {
      const btn = ev.target.closest(".nav-pill");
      if (!btn || !btn.dataset.view) return;
      switchView(btn.dataset.view);
    });

    $("#topbar-settings-btn").addEventListener("click", () => {
      switchView("settings");
    });

    // Global data-goto buttons
    document.addEventListener("click", (ev) => {
      const gotoBtn = ev.target.closest("[data-goto]");
      if (gotoBtn) {
        switchView(gotoBtn.dataset.goto);
      }

      // Close quick theme popover on outside click
      if (state.themeMenuOpen && !ev.target.closest("#theme-switcher-wrap")) {
        setThemePopoverOpen(false);
      }
    });

    // Bridge WS copy (Topbar capsule & Bottom status bar)
    function copyCurrentWsUrl() {
      const url = state.status.wsUrl || `ws://${state.status.host || "127.0.0.1"}:${state.status.port || 17615}`;
      copyToClipboard(url);
    }

    $("#topbar-bridge-capsule").addEventListener("click", copyCurrentWsUrl);
    $("#statusbar-ws-btn").addEventListener("click", copyCurrentWsUrl);

    // Bottom status bar Refresh
    $("#statusbar-refresh-btn").addEventListener("click", async () => {
      await refreshAllData();
      showToast("Refreshed", "info", "refresh");
    });

    // Quick Theme Switcher popover & Settings Appearance gallery
    $("#theme-switcher-btn").addEventListener("click", (ev) => {
      ev.stopPropagation();
      setThemePopoverOpen(!state.themeMenuOpen);
    });

    document.addEventListener("click", (ev) => {
      const picker = ev.target.closest("[data-theme-pick]");
      if (!picker) return;
      const chosen = picker.dataset.themePick;
      const fromPopover = Boolean(picker.closest("#theme-popover"));
      if (fromPopover) {
        setThemePopoverOpen(false);
      }
      if (chosen) {
        setTheme(chosen, true, true);
      }
    });

    // Accent Colors — presets, 3 slots, and legacy single-pick support
    document.addEventListener("click", (ev) => {
      const swatch = ev.target.closest("[data-accent-pick]");
      if (!swatch) return;
      // Legacy single-accent contract: maps onto slot 1
      const chosen = normalizeAccentColor(swatch.dataset.accentPick);
      const next = [...state.accentColors];
      next[0] = chosen;
      setAccentColors(next, true, true);
    });

    document.addEventListener("click", (ev) => {
      const presetBtn = ev.target.closest("[data-accent-preset]");
      if (!presetBtn) return;
      const key = presetBtn.dataset.accentPreset || "";
      if (!key) {
        setAccentColors(["", "", ""], true, true);
        return;
      }
      const preset = ACCENT_PRESETS[key];
      if (preset) {
        setAccentColors([...preset], true, true);
      }
    });

    function collectAccentSlotsFromDOM() {
      const next = ["", "", ""];
      for (let i = 0; i < 3; i++) {
        const hexInput = $(`#accent-slot-${i + 1}-hex`);
        const picker = $(`#accent-slot-${i + 1}`);
        let value = "";
        if (hexInput && hexInput.value.trim()) {
          value = normalizeAccentColor(hexInput.value);
        } else if (picker) {
          value = normalizeAccentColor(picker.value);
        }
        next[i] = value;
      }
      return normalizeAccentColors(next);
    }

    $("#accent-apply-btn").addEventListener("click", () => {
      const next = collectAccentSlotsFromDOM();
      setAccentColors(next, true, true);
    });

    for (let i = 1; i <= 3; i++) {
      const picker = $(`#accent-slot-${i}`);
      const hexInput = $(`#accent-slot-${i}-hex`);
      if (picker && hexInput) {
        picker.addEventListener("input", () => {
          hexInput.value = picker.value;
        });
        hexInput.addEventListener("change", () => {
          const value = normalizeAccentColor(hexInput.value);
          if (value) picker.value = value;
          else hexInput.value = "";
        });
        hexInput.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter") {
            ev.preventDefault();
            const next = collectAccentSlotsFromDOM();
            setAccentColors(next, true, true);
          }
        });
      }
    }

    // Snowfall toggle (Xmas theme only)
    const snowToggle = $("#set-xmas-snow");
    if (snowToggle) {
      snowToggle.addEventListener("change", () => {
        setXmasSnow(snowToggle.checked, true);
      });
    }

    // Potato Mode toggle (Settings -> Performance)
    const potatoToggle = $("#set-potato-mode");
    if (potatoToggle) {
      potatoToggle.addEventListener("change", () => {
        void setPotatoMode(potatoToggle.checked, true, true);
      });
    }

    // Startup Potato Mode modal buttons (remember choice permanently)
    const potatoEnableBtn = $("#potato-modal-enable-btn");
    if (potatoEnableBtn) {
      potatoEnableBtn.addEventListener("click", async () => {
        state.potatoPromptDismissed = true;
        state.config.potatoPromptDismissed = true;
        writeSavedPotatoPromptDismissed(true);
        const modal = $("#potato-mode-modal");
        if (modal) modal.classList.add("hidden");
        await setPotatoMode(true, true, true);
      });
    }
    const potatoCloseBtn = $("#potato-modal-close-btn");
    const potatoCloseX = $("#potato-modal-x");
    if (potatoCloseBtn) potatoCloseBtn.addEventListener("click", () => { void dismissPotatoPrompt(true); });
    if (potatoCloseX) potatoCloseX.addEventListener("click", () => { void dismissPotatoPrompt(true); });

    // Liquid Glass Material selector
    document.addEventListener("click", (ev) => {
      const glassCard = ev.target.closest("[data-glass-pick]");
      if (!glassCard) return;
      setGlassMode(glassCard.dataset.glassPick, true, true);
    });

    // Background Wallpapers selector
    document.addEventListener("click", (ev) => {
      const wpCard = ev.target.closest("[data-wallpaper-pick]");
      if (!wpCard) return;
      setWallpaper(wpCard.dataset.wallpaperPick, true, true);
    });

    // Clear Glass Tint toggle (all liquid glass colourless)
    const glassTintToggle = $("#set-glass-tint");
    if (glassTintToggle) {
      glassTintToggle.addEventListener("change", () => {
        setGlassTint(glassTintToggle.checked ? "clear" : "theme", true, true);
      });
    }

    // Typography — font family cards + manual UI size slider
    buildFontFamilyGrid();
    document.addEventListener("click", (ev) => {
      const fontCard = ev.target.closest("[data-font-pick]");
      if (!fontCard) return;
      setFontFamily(fontCard.dataset.fontPick, true, true);
    });
    const uiSizeSlider = $("#set-ui-size");
    if (uiSizeSlider) {
      uiSizeSlider.addEventListener("input", () => {
        const val = parseFloat(uiSizeSlider.value);
        if (isFinite(val)) setUiScale(val, false, false);
      });
      uiSizeSlider.addEventListener("change", () => {
        const val = parseFloat(uiSizeSlider.value);
        if (isFinite(val)) setUiScale(val, true, true);
      });
    }
    syncFontUI();

    // Collapsible side rail (icon-only mode)
    bindSiderailCollapse();

    // v1.1: AI Chat view (provider sidebar + streaming chat)
    bindChatEvents();

    // Cloud Agent main pill (Cloud Chat | Cloud Agent)
    bindChatModePill();

    // Dashboard controls
    $("#dash-bridge-toggle-btn").addEventListener("click", handleToggleBridge);
    $("#dash-copy-ws-btn").addEventListener("click", () => {
      copyToClipboard($("#dash-ws-url").textContent.trim());
    });
    $("#dash-rescan-studio-btn").addEventListener("click", () => loadStudioDetection(true));
    $("#qa-add-mcp").addEventListener("click", () => {
      switchView("mcp");
      openMCPModal(null);
    });
    $("#qa-new-skill").addEventListener("click", () => {
      switchView("skills");
      startNewSkill();
    });

    // MCP Servers view
    $("#mcp-search-input").addEventListener("input", (ev) => {
      state.mcpSearch = ev.target.value;
      renderMCPServers();
    });
    $("#mcp-refresh-btn").addEventListener("click", async () => {
      await Promise.all([loadConfig(), loadMCPServers(), loadTools(), loadStatus()]);
      renderAll();
      showToast("MCP servers refreshed", "info", "mcp-refresh");
    });
    $("#mcp-add-btn").addEventListener("click", () => openMCPModal(null));

    $("#mcp-servers-list").addEventListener("click", (ev) => {
      const restartBtn = ev.target.closest(".mcp-restart-btn");
      if (restartBtn) {
        handleRestartMCPServer(restartBtn.dataset.server, restartBtn);
        return;
      }
      const editBtn = ev.target.closest(".mcp-edit-btn");
      if (editBtn) {
        openMCPModal(editBtn.dataset.server);
        return;
      }
      const removeBtn = ev.target.closest(".mcp-remove-btn");
      if (removeBtn) {
        handleRemoveMCPServer(removeBtn.dataset.server);
      }
    });

    $("#mcp-servers-list").addEventListener("change", (ev) => {
      const toggle = ev.target.closest(".mcp-toggle-enabled");
      if (!toggle) return;
      handleToggleMCPEnabled(toggle.dataset.server, toggle.checked);
    });

    // Supported AI List view
    $("#ai-search-input").addEventListener("input", (ev) => {
      state.aiSearch = ev.target.value;
      renderAIPlatforms();
    });

    $("#ai-category-filters").addEventListener("click", (ev) => {
      const pill = ev.target.closest(".filter-pill[data-ai-category]");
      if (!pill) return;
      state.aiCategory = pill.dataset.aiCategory;
      renderAIPlatforms();
    });

    $("#ai-platforms-grid").addEventListener("click", (ev) => {
      const card = ev.target.closest(".ai-card[data-ai-id]");
      if (!card) return;
      const ai = AI_PLATFORMS.find((item) => item.id === card.dataset.aiId);
      if (ai) openExternalAI(ai);
    });

    $("#ai-platforms-grid").addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter" && ev.key !== " ") return;
      const card = ev.target.closest(".ai-card[data-ai-id]");
      if (!card) return;
      ev.preventDefault();
      const ai = AI_PLATFORMS.find((item) => item.id === card.dataset.aiId);
      if (ai) openExternalAI(ai);
    });

    // MCP Modal
    $("#mcp-modal-close").addEventListener("click", closeMCPModal);
    $("#mcp-modal-cancel").addEventListener("click", closeMCPModal);
    $("#mcp-modal").addEventListener("click", (ev) => {
      if (ev.target === $("#mcp-modal")) closeMCPModal();
    });
    $("#mcp-modal-form").addEventListener("submit", handleSaveMCPModal);

    $$("[data-mcp-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const kind = btn.dataset.mcpPreset;
        if (kind === "roblox") {
          $("#mcp-field-name").value = "roblox-studio";
          $("#mcp-field-command").value = state.status.studioPath || "RobloxStudioBeta.exe";
          $("#mcp-field-args").value = "--mcp";
          $("#mcp-field-desc").value = "Roblox Studio built-in MCP server";
        } else if (kind === "node") {
          $("#mcp-field-name").value = "node-mcp";
          $("#mcp-field-command").value = "npx";
          $("#mcp-field-args").value = "-y @modelcontextprotocol/server-filesystem .";
          $("#mcp-field-desc").value = "Node.js stdio MCP server";
        } else if (kind === "python") {
          $("#mcp-field-name").value = "python-mcp";
          $("#mcp-field-command").value = "python";
          $("#mcp-field-args").value = "-m my_mcp_server";
          $("#mcp-field-desc").value = "Python stdio MCP server";
        }
      });
    });

    // Confirmation Modal
    $("#confirm-modal-close").addEventListener("click", () => closeConfirm(false));
    $("#confirm-modal-cancel").addEventListener("click", () => closeConfirm(false));
    $("#confirm-modal-ok").addEventListener("click", () => closeConfirm(true));
    $("#confirm-modal").addEventListener("click", (ev) => {
      if (ev.target === $("#confirm-modal")) closeConfirm(false);
    });

    // Tool Playground
    $("#pg-tool-search").addEventListener("input", (ev) => {
      state.pgSearch = ev.target.value;
      renderPlaygroundTools();
    });
    $("#pg-server-filter").addEventListener("change", (ev) => {
      state.pgServerFilter = ev.target.value;
      renderPlaygroundTools();
    });
    $("#pg-refresh-tools-btn").addEventListener("click", async () => {
      await Promise.all([loadTools(), loadStatus()]);
      renderAll();
    });
    $("#pg-tools-list").addEventListener("click", (ev) => {
      const item = ev.target.closest(".list-item-btn");
      if (!item || !item.dataset.toolKey) return;
      selectPlaygroundTool(item.dataset.toolKey);
    });
    $("#pg-toggle-schema-btn").addEventListener("click", () => {
      state.pgSchemaVisible = !state.pgSchemaVisible;
      $("#pg-schema-container").classList.toggle("hidden", !state.pgSchemaVisible);
    });
    $("#pg-gen-template-btn").addEventListener("click", () => {
      const tool = getSelectedTool();
      if (!tool) return;
      $("#pg-args-editor").value = JSON.stringify(buildTemplateFromSchema(tool.inputSchema), null, 2);
      validatePlaygroundJson();
    });
    $("#pg-luau-chips").addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-luau-idx]");
      if (!btn) return;
      const snip = LUAU_SNIPPETS[Number(btn.dataset.luauIdx)];
      if (!snip) return;
      const tool = getSelectedTool();
      const schema = tool ? parseSchemaObj(tool.inputSchema) : {};
      const props = schema && schema.properties ? Object.keys(schema.properties) : [];
      const key = props.includes("code") ? "code" : (props.includes("script") ? "script" : "code");
      $("#pg-args-editor").value = JSON.stringify({ [key]: snip.code }, null, 2);
      validatePlaygroundJson();
    });
    $("#pg-args-editor").addEventListener("input", validatePlaygroundJson);
    $("#pg-args-editor").addEventListener("keydown", (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key === "Enter") {
        ev.preventDefault();
        handleRunPlaygroundTool();
      }
    });
    $("#pg-format-json-btn").addEventListener("click", () => {
      const raw = $("#pg-args-editor").value.trim();
      if (!raw) return;
      try {
        $("#pg-args-editor").value = JSON.stringify(JSON.parse(raw), null, 2);
        validatePlaygroundJson();
      } catch (_) {
        showToast("Invalid JSON syntax", "warn");
      }
    });
    $("#pg-run-btn").addEventListener("click", handleRunPlaygroundTool);
    $("#pg-copy-result-btn").addEventListener("click", () => {
      const text = state.pgLastResultText || $("#pg-result-output").textContent;
      if (text) copyToClipboard(text);
    });

    // Skills
    $("#skills-search-input").addEventListener("input", (ev) => {
      state.skillsSearch = ev.target.value;
      renderSkillsList();
    });
    $("#skills-new-btn").addEventListener("click", startNewSkill);
    $("#skills-list").addEventListener("click", (ev) => {
      const item = ev.target.closest(".list-item-btn");
      if (!item || !item.dataset.skillFile) return;
      openSkillInEditor(item.dataset.skillFile);
    });
    $("#skill-content-editor").addEventListener("input", () => {
      state.skillDirty = true;
      renderSkillEditorChrome();
    });
    $("#skill-content-editor").addEventListener("keydown", (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "s") {
        ev.preventDefault();
        handleSaveSkill();
      }
    });
    $("#skill-filename-input").addEventListener("input", () => {
      state.skillDirty = true;
      renderSkillEditorChrome();
    });
    $$("[data-skill-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.skillMode = btn.dataset.skillMode;
        renderSkillEditorChrome();
      });
    });
    $("#skill-save-btn").addEventListener("click", handleSaveSkill);
    $("#skill-delete-btn").addEventListener("click", handleDeleteSkill);

    // Live Logs
    $("#log-level-filter").addEventListener("click", (ev) => {
      const btn = ev.target.closest(".seg-btn");
      if (!btn || !btn.dataset.level) return;
      state.logLevelFilter = btn.dataset.level;
      $$("#log-level-filter .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
      renderLogs();
    });
    $("#logs-search-input").addEventListener("input", (ev) => {
      state.logSearch = ev.target.value;
      renderLogs();
    });
    $("#logs-copy-btn").addEventListener("click", () => {
      const items = getFilteredLogs();
      if (items.length === 0) {
        showToast("No logs to copy.", "info");
        return;
      }
      const text = items
        .map((e) => `[${e.ts || ""}] [${normalizeLevel(e.level)}] [${e.source || "app"}] ${e.message || ""}`)
        .join("\n");
      copyToClipboard(text);
    });
    $("#logs-clear-btn").addEventListener("click", handleClearLogs);

    // Settings
    $("#settings-form").addEventListener("submit", handleSaveSettings);
    $("#settings-reload-btn").addEventListener("click", () => {
      populateSettingsForm();
      showToast("Reverted unsaved changes", "info");
    });
    $$("[data-port-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        $("#set-port").value = btn.dataset.portPreset;
      });
    });
    $("#set-use-detected-studio").addEventListener("click", () => {
      const detected = (state.studio && state.studio.exePath) || state.status.studioPath;
      if (!detected) {
        showToast("No detected Roblox Studio path available.", "warn");
        return;
      }
      $("#set-studio-path").value = detected;
    });

    // 3D Studio iframe theme sync, live AI MCP execution & native Save File bridge
    let studio3dFrameReady = false;
    const studio3dReadyWaiters = [];
    const studio3dExecPending = new Map();

    function notifyStudio3DReady() {
      studio3dFrameReady = true;
      while (studio3dReadyWaiters.length > 0) {
        const fn = studio3dReadyWaiters.shift();
        try { fn(); } catch (_) {}
      }
    }

    function ensureStudio3DFrameReady(autoFocus) {
      const frame = $("#studio3d-frame");
      if (!frame) {
        return Promise.reject(new Error("3D Studio viewport frame not found"));
      }
      if (autoFocus && state.activeView !== "studio3d") {
        switchView("studio3d");
      } else if (!frame.getAttribute("src") && frame.dataset.src) {
        frame.src = `${frame.dataset.src}?theme=${encodeURIComponent(state.theme)}`;
      }
      if (studio3dFrameReady && frame.contentWindow) {
        return Promise.resolve(frame);
      }
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          const idx = studio3dReadyWaiters.indexOf(onReady);
          if (idx !== -1) studio3dReadyWaiters.splice(idx, 1);
          if (frame.contentWindow && frame.getAttribute("src")) {
            resolve(frame);
          } else {
            reject(new Error("3D Studio viewport timed out while loading"));
          }
        }, 12000);
        function onReady() {
          clearTimeout(timer);
          resolve(frame);
        }
        studio3dReadyWaiters.push(onReady);
        if (frame.contentWindow && frame.getAttribute("src")) {
          try {
            frame.contentWindow.postMessage({ type: "cloudcode-studio3d-ping" }, "*");
          } catch (_) {}
        }
      });
    }

    async function handleStudio3DExecEvent(req) {
      if (!req || typeof req !== "object" || !req.id) return;
      const reqId = String(req.id);
      const action = String(req.action || "");
      const args = req.args && typeof req.args === "object" ? req.args : {};
      try {
        const frame = await ensureStudio3DFrameReady(Boolean(req.autoFocus));
        const result = await new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            studio3dExecPending.delete(reqId);
            reject(new Error("3D Studio viewport did not respond in time"));
          }, 24000);
          studio3dExecPending.set(reqId, {
            resolve: (val) => {
              clearTimeout(timer);
              resolve(val);
            },
            reject: (err) => {
              clearTimeout(timer);
              reject(err);
            }
          });
          frame.contentWindow.postMessage({
            type: "cloudcode-studio3d-exec",
            id: reqId,
            action,
            args
          }, "*");
        });

        if (action === "build" && result && result.ok !== false) {
          const modelLabel = args.name || result.name || "3D Model";
          showToast(`3D Studio updated: ${modelLabel}`, "success", "studio3d-ai");
        }
        await callBackend("CompleteStudio3DExec", reqId, JSON.stringify(result || { ok: true }));
      } catch (err) {
        const errMsg = err && err.message ? err.message : String(err);
        try {
          await callBackend("CompleteStudio3DExec", reqId, JSON.stringify({ ok: false, error: errMsg }));
        } catch (_) {}
      }
    }

    window.__cloudcodeHandleStudio3DExec = handleStudio3DExecEvent;
    window.__cloudcodeResetStudio3DReady = () => { studio3dFrameReady = false; };

    const studioFrame = $("#studio3d-frame");
    if (studioFrame) {
      studioFrame.addEventListener("load", () => {
        postThemeToStudio3D(state.theme);
        postVisibilityToStudio3D(state.activeView === "studio3d" && !document.hidden);
        postPotatoModeToStudios(state.potatoMode);
        try {
          studioFrame.contentWindow.postMessage({ type: "cloudcode-studio3d-ping" }, "*");
        } catch (_) {}
      });
    }

    const animFrame = $("#animstudio-frame");
    if (animFrame) {
      animFrame.addEventListener("load", () => {
        postThemeToStudio3D(state.theme);
        postVisibilityToAnimStudio(state.activeView === "animstudio" && !document.hidden);
        postPotatoModeToStudios(state.potatoMode);
      });
    }

    const animImport3DPending = new Map();

    window.addEventListener("message", async (ev) => {
      const msg = ev && ev.data;
      if (!msg || typeof msg !== "object") return;

      const studio3dEl = $("#studio3d-frame");
      const animStudioEl = $("#animstudio-frame");
      const fromStudio3D = Boolean(studio3dEl && studio3dEl.contentWindow && ev.source === studio3dEl.contentWindow);
      const fromAnimStudio = Boolean(animStudioEl && animStudioEl.contentWindow && ev.source === animStudioEl.contentWindow);
      if (!fromStudio3D && !fromAnimStudio) return;

      // --- 3D Studio iframe messages ------------------------------------
      if (fromStudio3D) {
        if (msg.type === "cloudcode-studio3d-ready") {
          notifyStudio3DReady();
          return;
        }

        if (msg.type === "cloudcode-studio3d-result" && msg.id) {
          const entry = studio3dExecPending.get(String(msg.id));
          if (entry) {
            studio3dExecPending.delete(String(msg.id));
            entry.resolve(msg.result || { ok: true });
          }
          return;
        }

        if (msg.type === "cloudcode-studio3d-scene-data" && msg.id) {
          const waiter = animImport3DPending.get(String(msg.id));
          if (waiter) {
            animImport3DPending.delete(String(msg.id));
            waiter(msg);
          }
          return;
        }

        if (msg.type === "cloudcode-save-file") {
          await handleIframeSaveFile(msg, ev.source);
        }
        return;
      }

      // --- Animation Studio iframe messages -----------------------------
      if (fromAnimStudio) {
        if (msg.type === "cloudcode-save-file") {
          await handleIframeSaveFile(msg, ev.source);
          return;
        }

        if (msg.type === "cloudcode-animstudio-import-from-3d") {
          const reqId = String(msg.id || "");
          if (!studio3dEl || !studio3dEl.getAttribute("src") || !studio3dEl.contentWindow) {
            try {
              ev.source.postMessage({
                type: "cloudcode-animstudio-import-result",
                id: reqId,
                ok: false,
                error: "3D Studio is not loaded yet. Open 3D Studio and load or build a model first."
              }, "*");
            } catch (_) {}
            return;
          }
          const timer = setTimeout(() => {
            animImport3DPending.delete(reqId);
            try {
              ev.source.postMessage({
                type: "cloudcode-animstudio-import-result",
                id: reqId,
                ok: false,
                error: "Timed out reading model from 3D Studio."
              }, "*");
            } catch (_) {}
          }, 3500);
          animImport3DPending.set(reqId, (sceneMsg) => {
            clearTimeout(timer);
            try {
              ev.source.postMessage({
                type: "cloudcode-animstudio-import-result",
                id: reqId,
                ok: Boolean(sceneMsg && sceneMsg.spec),
                name: sceneMsg.name || "Studio3DModel",
                spec: sceneMsg.spec || null,
                rig: sceneMsg.rig || null
              }, "*");
            } catch (_) {}
          });
          try {
            studio3dEl.contentWindow.postMessage({ type: "cloudcode-studio3d-get-scene", id: reqId }, "*");
          } catch (_) {}
          return;
        }

        if (msg.type === "cloudcode-animstudio-export-roblox") {
          const reqId = String(msg.id || "");
          const luauCode = String(msg.luau || "");
          try {
            // Find whichever connected MCP server provides execute_luau (usually roblox-studio)
            const tools = Array.isArray(state.tools) && state.tools.length ? state.tools : await callBackend("ListTools");
            const luauTool = (Array.isArray(tools) ? tools : []).find((t) => t && t.name === "execute_luau");
            const serverName = (luauTool && luauTool.server) || "roblox-studio";
            const res = await callBackend("CallTool", serverName, "execute_luau", JSON.stringify({ code: luauCode }));
            const ok = Boolean(res && res.ok !== false && !res.error);
            const outText = res && res.output
              ? (typeof res.output === "string" ? res.output : JSON.stringify(res.output))
              : "";
            try {
              ev.source.postMessage({
                type: "cloudcode-animstudio-export-result",
                id: reqId,
                ok,
                message: ok ? (outText || `Sent "${msg.animName || "Animation"}" to Roblox Studio!`) : "",
                error: ok ? "" : ((res && res.error) || "Roblox Studio MCP returned an error. Ensure Roblox Studio is open and MCP server is running.")
              }, "*");
            } catch (_) {}
            if (ok) {
              showToast(`Exported animation "${msg.animName || "Animation"}" to Roblox Studio`, "success", "animstudio-rbx");
            }
          } catch (err) {
            try {
              ev.source.postMessage({
                type: "cloudcode-animstudio-export-result",
                id: reqId,
                ok: false,
                error: (err && err.message) ? err.message : String(err)
              }, "*");
            } catch (_) {}
          }
        }
      }
    });

    /* Native save-file bridge for the 3D Studio iframe (native OS save
       dialog via the Go backend). */
    async function handleIframeSaveFile(msg, sourceWin) {
      const replyTarget = sourceWin;
      const id = msg.id;
      const filename = String(msg.filename || "model.glb");
      const base64 = String(msg.base64 || "");
      if (!replyTarget) return;

      try {
        replyTarget.postMessage({ type: "cloudcode-save-file-ack", id }, "*");
      } catch (_) {}

      try {
        const res = await callBackend("SaveBinaryFile", filename, base64);
        const ok = Boolean(res && res.ok !== false);
        const messageText = (res && res.message) || "";
        const canceled = ok && /cancel/i.test(messageText);

        try {
          replyTarget.postMessage({
            type: "cloudcode-save-file-result",
            id,
            ok,
            canceled,
            message: messageText,
            error: (res && res.error) || ""
          }, "*");
        } catch (_) {}

        if (canceled) {
          showToast("Export canceled", "info", "studio3d-save");
        } else if (ok) {
          showToast(messageText || `Saved ${filename}`, "success", "studio3d-save");
        } else {
          showToast(`Export error: ${(res && res.error) || messageText || "Save failed"}`, "error", "studio3d-save");
        }
      } catch (err) {
        const errMsg = err && err.message ? err.message : String(err);
        try {
          replyTarget.postMessage({
            type: "cloudcode-save-file-result",
            id,
            ok: false,
            canceled: false,
            message: "",
            error: errMsg
          }, "*");
        } catch (_) {}
        showToast(`Export error: ${errMsg}`, "error", "studio3d-save");
      }
    }

    // Vault View controls
    const vaultAddBtn = $("#vault-add-url-btn");
    const vaultAddInput = $("#vault-add-url-input");
    const vaultRefreshBtn = $("#vault-refresh-btn");
    const vaultSearchBtn = $("#vault-search-btn");
    const vaultSearchInput = $("#vault-search-input");
    const vaultExtSelect = $("#vault-ext-select");
    const localVaultRefreshBtn = $("#local-vault-refresh-btn");

    if (vaultAddBtn && vaultAddInput) {
      vaultAddBtn.addEventListener("click", async () => {
        const url = vaultAddInput.value.trim();
        if (!url) return;
        vaultAddBtn.disabled = true;
        try {
          const res = await callBackend("AddCloudVaultURL", url);
          if (res && res.ok === false) {
            showToast(res.error || "Invalid pCloud link", "error");
          } else {
            vaultAddInput.value = "";
            showToast("Cloud Vault link added — refreshing index...", "success");
            await callBackend("RefreshCloudVault");
            await loadVaultView();
          }
        } catch (err) {
          showToast(`Error: ${err.message}`, "error");
        } finally {
          vaultAddBtn.disabled = false;
        }
      });
    }

    if (vaultRefreshBtn) {
      vaultRefreshBtn.addEventListener("click", async () => {
        vaultRefreshBtn.disabled = true;
        vaultRefreshBtn.textContent = "Indexing...";
        try {
          await callBackend("RefreshCloudVault");
          await loadVaultView();
          showToast("Cloud Vault index refreshed", "success");
        } catch (err) {
          showToast(`Refresh failed: ${err.message}`, "error");
        } finally {
          vaultRefreshBtn.disabled = false;
          vaultRefreshBtn.textContent = "Refresh Index";
        }
      });
    }

    const runVaultSearch = async () => {
      const q = vaultSearchInput ? vaultSearchInput.value.trim() : "";
      const ext = vaultExtSelect ? vaultExtSelect.value : "";
      const listEl = $("#vault-search-results");
      if (!listEl) return;
      listEl.innerHTML = '<div class="muted text-xs" style="padding:10px;">Searching...</div>';
      try {
        const entries = await callBackend("SearchCloudVault", q, ext, 40);
        renderVaultSearchResults(Array.isArray(entries) ? entries : []);
      } catch (err) {
        listEl.innerHTML = `<div class="muted text-xs" style="padding:10px;">Search failed: ${escapeHtml(err.message)}</div>`;
      }
    };

    if (vaultSearchBtn) vaultSearchBtn.addEventListener("click", () => { void runVaultSearch(); });
    if (vaultSearchInput) {
      vaultSearchInput.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          void runVaultSearch();
        }
      });
    }
    if (vaultExtSelect) vaultExtSelect.addEventListener("change", () => { void runVaultSearch(); });
    if (localVaultRefreshBtn) localVaultRefreshBtn.addEventListener("click", () => { void loadVaultView(); });

    // CloudConnect view controls
    $("#cc-tab-control").addEventListener("click", (ev) => {
      const btn = ev.target.closest(".seg-btn[data-cc-tab]");
      if (!btn) return;
      setCloudConnectTab(btn.dataset.ccTab);
    });

    $("#cc-refresh-btn").addEventListener("click", async () => {
      await loadCloudConnectView();
      showToast("CloudConnect refreshed", "info", "cc-refresh");
    });

    $("#cc-toggle-btn").addEventListener("click", handleToggleCloudConnect);
    $("#cc-regen-btn").addEventListener("click", handleRegeneratePairing);
    $("#cc-usb-toggle-btn").addEventListener("click", handleToggleADBTunnel);

    $("#cc-copy-url-btn").addEventListener("click", () => {
      const url = $("#cc-pair-url").textContent.trim();
      if (url && url !== "—") copyToClipboard(url);
    });
    $("#cc-copy-pin-btn").addEventListener("click", () => {
      const pin = $("#cc-pin").textContent.trim();
      if (pin && !/^[—-]+$/.test(pin)) copyToClipboard(pin);
    });
    $("#cc-copy-usb-url-btn").addEventListener("click", () => {
      const url = $("#cc-usb-url").textContent.trim();
      if (url && url !== "—") copyToClipboard(url);
    });

    $("#cc-devices-list").addEventListener("click", (ev) => {
      const revokeBtn = ev.target.closest("[data-cc-revoke]");
      if (!revokeBtn) return;
      handleRevokeDevice(revokeBtn.dataset.ccRevoke);
    });

    // Command palette trigger & keyboard handling
    bindCommandPaletteEvents();

    // 1-click copy for code blocks inside the skills Markdown preview
    $("#skill-preview-pane").addEventListener("click", (ev) => {
      const copyBtn = ev.target.closest("[data-md-copy]");
      if (!copyBtn) return;
      const pre = copyBtn.closest(".md-code-block");
      const code = pre ? pre.querySelector("code") : null;
      if (code) copyToClipboard(code.textContent);
    });

    // "N new" chip on the logs toolbar (visible when auto-scroll is off)
    $("#logs-new-chip").addEventListener("click", () => {
      state.logsUnseen = 0;
      updateLogsNewChip();
      const stream = $("#logs-stream");
      if (stream) {
        stream.scrollTop = stream.scrollHeight;
      }
    });

    $("#logs-autoscroll").addEventListener("change", (ev) => {
      if (ev.target.checked) {
        state.logsUnseen = 0;
        updateLogsNewChip();
        const stream = $("#logs-stream");
        if (stream) stream.scrollTop = stream.scrollHeight;
      }
    });

    // Escape closes command palette, theme popover, or open modals
    document.addEventListener("keydown", (ev) => {
      if (ev.key !== "Escape") return;
      if (state.cmdPaletteOpen) {
        closeCommandPalette();
        return;
      }
      if (state.themeMenuOpen) {
        setThemePopoverOpen(false);
        return;
      }
      if (island.expanded) {
        island.expanded = false;
        const wrapEl = $("#dynamic-island");
        if (wrapEl) wrapEl.dataset.island = island.mode;
        const p = $("#island-pill");
        if (p) p.setAttribute("aria-expanded", "false");
        const ex = $("#island-expanded");
        if (ex) ex.setAttribute("aria-hidden", "true");
      }
      if (!$("#confirm-modal").classList.contains("hidden")) {
        closeConfirm(false);
      } else if (!$("#mcp-modal").classList.contains("hidden")) {
        closeMCPModal();
      }
    });
  }

  // =========================================================================
  // Ctrl/Cmd + 1…9 / 0 quick view switching + live window title
  // (e.g. Ctrl+5 jumps to 3D Studio, Ctrl+0 to Logs)
  // =========================================================================
  const QUICK_VIEWS = ["dashboard", "mcp", "ai-list", "api", "studio3d", "playground", "cloudconnect", "vault", "skills", "logs"];

  function bindQuickViewShortcuts() {
    document.addEventListener("keydown", (ev) => {
      if (!(ev.ctrlKey || ev.metaKey) || ev.altKey || ev.shiftKey) return;
      const n = Number(ev.key);
      if (!Number.isInteger(n)) return;
      const view = QUICK_VIEWS[n === 0 ? 9 : n - 1];
      if (!view) return;
      ev.preventDefault();
      switchView(view);
      const btn = document.querySelector(`.nav-pill[data-view="${view}"]`);
      if (btn) {
        btn.classList.add("flash-focus");
        setTimeout(() => btn.classList.remove("flash-focus"), 450);
      }
    });
  }

  // =========================================================================
  // Cloud & Local Vault View
  // =========================================================================
  async function loadVaultView() {
    try {
      const [status, localItems] = await Promise.all([
        callBackend("GetCloudVaultStatus"),
        callBackend("ListLocalVault", "")
      ]);
      renderVaultStatus(status || {});
      renderLocalVaultList(Array.isArray(localItems) ? localItems : []);
      if (status && status.indexed && status.totalFiles > 0) {
        const q = $("#vault-search-input") ? $("#vault-search-input").value.trim() : "";
        const ext = $("#vault-ext-select") ? $("#vault-ext-select").value : "";
        const entries = await callBackend("SearchCloudVault", q, ext, 30);
        renderVaultSearchResults(Array.isArray(entries) ? entries : []);
      }
    } catch (err) {
      showToast(`Vault load error: ${err.message}`, "error");
    }
  }

  function formatVaultSourceMeta(src) {
    if (src && (src.managed || !src.url)) {
      return {
        title: "CloudCode Built-in Vault",
        subtitle: "Guides, 3D renders, UI kits, VFX & scripts (streamed on demand)"
      };
    }
    const rawLabel = String((src && src.label) || "").trim();
    const cleanTitle = rawLabel
      ? rawLabel.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
      : "Custom Cloud Vault";
    const kindDesc = src && src.kind === "zip"
      ? "Streamed cloud archive"
      : src && src.kind === "mixed"
        ? "Streamed cloud library"
        : "Streamed cloud folder";
    return {
      title: cleanTitle,
      subtitle: kindDesc
    };
  }

  function formatDisplayVaultPath(rawPath) {
    const clean = String(rawPath || "").replace(/^\/+/, "");
    const slash = clean.indexOf("/");
    return slash > 0 && slash < clean.length - 1 ? clean.slice(slash + 1) : clean;
  }

  function renderVaultStatus(st) {
    const badge = $("#vault-status-badge");
    if (badge) {
      const count = Number(st.totalFiles) || 0;
      badge.textContent = st.indexing ? "Indexing..." : `${count.toLocaleString()} files`;
      badge.className = `badge ${count > 0 ? "badge-running" : "badge-neutral"}`;
    }
    const sourcesEl = $("#vault-sources-list");
    if (!sourcesEl) return;
    const rawSources = Array.isArray(st.sources) ? st.sources : [];
    const cfgUrls = Array.isArray(state.config.cloudVaultUrls) ? state.config.cloudVaultUrls : [];

    // Collapse all built-in managed sources into a single summary row so individual pack names stay hidden.
    let hasManaged = false;
    let managedFiles = 0;
    let managedErr = "";
    const customRows = [];
    for (const src of rawSources) {
      if (src && (src.managed || !src.url)) {
        hasManaged = true;
        managedFiles += Number(src.fileCount || 0);
        if (src.error && !managedErr) managedErr = src.error;
      } else if (src) {
        customRows.push(src);
      }
    }
    const rows = [];
    if (hasManaged) {
      rows.push({
        label: "CloudCode Built-in Vault",
        kind: "mixed",
        fileCount: managedFiles,
        managed: true,
        error: managedFiles === 0 ? managedErr : ""
      });
    } else if (rawSources.length === 0 && Number(st.configuredUrls || 0) > cfgUrls.length) {
      rows.push({
        label: "CloudCode Built-in Vault",
        kind: "mixed",
        fileCount: Number(st.totalFiles || 0),
        managed: true
      });
    }
    if (customRows.length > 0) {
      rows.push(...customRows);
    } else if (rawSources.length === 0 && cfgUrls.length > 0) {
      rows.push(...cfgUrls.map((u, idx) => ({ label: `Custom Cloud Vault ${idx + 1}`, url: u, fileCount: 0, kind: "pending" })));
    }

    if (rows.length === 0) {
      sourcesEl.innerHTML = '<div class="info-row"><span class="muted">No Cloud Vault packs connected yet. Paste a public pCloud or MEGA.nz share link above.</span></div>';
      return;
    }
    sourcesEl.innerHTML = "";
    for (const src of rows) {
      const meta = formatVaultSourceMeta(src);
      const row = document.createElement("div");
      row.className = "info-row";
      row.style.gap = "8px";
      const left = document.createElement("div");
      left.className = "min-w-0";
      left.innerHTML = `<div style="font-weight:600;">${escapeHtml(meta.title)}</div>` +
        `<div class="text-xs muted truncate">${escapeHtml(meta.subtitle)}</div>`;
      const right = document.createElement("div");
      right.style.display = "flex";
      right.style.alignItems = "center";
      right.style.gap = "8px";
      const countSpan = document.createElement("span");
      countSpan.className = "badge badge-neutral";
      countSpan.textContent = src.error ? "Error" : (st.indexing && !src.fileCount ? "Indexing..." : `${Number(src.fileCount || 0).toLocaleString()} files`);
      if (src.managed || !src.url) {
        const builtInBadge = document.createElement("span");
        builtInBadge.className = "badge badge-running";
        builtInBadge.textContent = "Built-in";
        right.append(countSpan, builtInBadge);
      } else {
        const rmBtn = document.createElement("button");
        rmBtn.type = "button";
        rmBtn.className = "btn btn-danger-ghost btn-xs";
        rmBtn.textContent = "Remove";
        rmBtn.addEventListener("click", async () => {
          const res = await callBackend("RemoveCloudVaultURL", src.url);
          if (res && res.ok === false) {
            showToast(res.error || "Remove failed", "error");
          } else {
            await loadConfig();
            await loadVaultView();
            showToast("Cloud Vault pack removed", "info");
          }
        });
        right.append(countSpan, rmBtn);
      }
      row.append(left, right);
      sourcesEl.appendChild(row);
    }
  }

  function renderVaultSearchResults(entries) {
    const listEl = $("#vault-search-results");
    if (!listEl) return;
    listEl.innerHTML = "";
    if (!entries || entries.length === 0) {
      listEl.innerHTML = '<div class="muted text-xs" style="padding:10px;">No matching files found.</div>';
      return;
    }
    for (const e of entries) {
      const item = document.createElement("div");
      item.className = "list-item list-item-copyable";
      const info = document.createElement("div");
      info.className = "min-w-0";
      const displayPath = formatDisplayVaultPath(e.path || e.name || "");
      info.innerHTML = `<div class="list-item-title truncate">${escapeHtml(e.name || displayPath)}</div>` +
        `<div class="list-item-sub mono truncate">${escapeHtml(displayPath)} · ${formatBytes(e.size || 0)}</div>`;
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "btn btn-glass btn-xs list-copy-btn";
      copyBtn.title = "Copy path";
      copyBtn.innerHTML = `<svg class="icon icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg><span>Copy</span>`;
      const pathText = String(e.path || e.name || "");
      copyBtn.addEventListener("click", () => {
        if (pathText) copyToClipboard(pathText);
      });
      item.append(info, copyBtn);
      listEl.appendChild(item);
    }
  }

  function renderLocalVaultList(items) {
    const listEl = $("#local-vault-list");
    if (!listEl) return;
    listEl.innerHTML = "";
    if (!items || items.length === 0) {
      listEl.innerHTML = '<div class="muted text-xs" style="padding:12px;">No saved local models or notes yet. Ask AI to save a model with local_vault_save.</div>';
      return;
    }
    for (const it of items) {
      const row = document.createElement("div");
      row.className = "list-item";
      row.style.display = "flex";
      row.style.justifyContent = "space-between";
      row.style.alignItems = "center";
      row.style.gap = "8px";
      const info = document.createElement("div");
      info.className = "min-w-0";
      const tags = Array.isArray(it.tags) && it.tags.length > 0 ? ` [${it.tags.join(", ")}]` : "";
      info.innerHTML = `<div class="list-item-title truncate">${escapeHtml(it.title || it.id)} <span class="badge badge-neutral">${escapeHtml(it.kind || "note")}</span></div>` +
        `<div class="list-item-sub truncate">${escapeHtml((it.summary || "") + tags)}</div>`;
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-danger-ghost btn-xs";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", async () => {
        await callBackend("DeleteLocalVaultItem", it.id);
        await loadVaultView();
      });
      row.append(info, delBtn);
      listEl.appendChild(row);
    }
  }

  // =========================================================================
  // Xmas Canvas Snowfall Engine (60fps sprite-cached)
  // ~110 soft radial flakes in 3 depth bands using pre-rendered offscreen
  // sprite bitmaps (zero per-flake arc/fill/globalAlpha churn). Layered at
  // z-index 55 (above glass panels, below sleigh/popovers/modals) so falling
  // snow never invalidates GPU backdrop-filter caches.
  // =========================================================================
  const xmasSnow = {
    canvas: null,
    ctx: null,
    flakes: [],
    sprites: null,
    raf: 0,
    running: false,
    lastFrame: 0,
    resizeTimer: 0,
    dpr: 1,
    width: 0,
    height: 0
  };

  function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function xmasSnowBuildSprites() {
    if (xmasSnow.sprites) return xmasSnow.sprites;
    // 3 pre-rendered soft glow flake bitmaps: far, mid, near
    const specs = [
      { size: 8,  alpha: 0.24 },
      { size: 12, alpha: 0.38 },
      { size: 16, alpha: 0.54 }
    ];
    xmasSnow.sprites = specs.map(({ size, alpha }) => {
      const c = document.createElement("canvas");
      c.width = size;
      c.height = size;
      const g = c.getContext("2d");
      const half = size * 0.5;
      const grad = g.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
      grad.addColorStop(0.55, `rgba(255, 255, 255, ${(alpha * 0.65).toFixed(3)})`);
      grad.addColorStop(1, "rgba(255, 255, 255, 0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      return c;
    });
    return xmasSnow.sprites;
  }

  function xmasSnowResize() {
    const canvas = xmasSnow.canvas;
    if (!canvas) return;
    xmasSnow.dpr = Math.min(1.5, window.devicePixelRatio || 1);
    xmasSnow.width = window.innerWidth;
    xmasSnow.height = window.innerHeight;
    canvas.width = Math.floor(xmasSnow.width * xmasSnow.dpr);
    canvas.height = Math.floor(xmasSnow.height * xmasSnow.dpr);
    canvas.style.width = `${xmasSnow.width}px`;
    canvas.style.height = `${xmasSnow.height}px`;
    if (xmasSnow.ctx) {
      xmasSnow.ctx.setTransform(xmasSnow.dpr, 0, 0, xmasSnow.dpr, 0, 0);
    }
  }

  function xmasSnowSeed() {
    const w = xmasSnow.width || window.innerWidth;
    const h = xmasSnow.height || window.innerHeight;
    const flakes = [];
    const count = Math.min(120, Math.max(60, Math.floor((w * h) / 16000)));
    for (let i = 0; i < count; i++) {
      const band = i % 3; // 0 = far, 2 = near
      const drawSize = 3.2 + band * 2.2 + Math.random() * 1.6;
      flakes.push({
        band,
        size: drawSize,
        half: drawSize * 0.5,
        x: Math.random() * w,
        y: Math.random() * h,
        speed: 14 + band * 16 + Math.random() * 10,   // px/sec
        swayAmp: 8 + band * 9,
        swaySpeed: 0.30 + Math.random() * 0.40,
        swayPhase: Math.random() * Math.PI * 2
      });
    }
    xmasSnow.flakes = flakes;
  }

  function xmasSnowTick(now) {
    if (!xmasSnow.running) return;
    const ctx = xmasSnow.ctx;
    const sprites = xmasSnow.sprites;
    if (!ctx || !sprites) return;

    const dt = xmasSnow.lastFrame ? Math.min(0.05, (now - xmasSnow.lastFrame) / 1000) : 0.016;
    xmasSnow.lastFrame = now;

    const w = xmasSnow.width;
    const h = xmasSnow.height;
    ctx.clearRect(0, 0, w, h);

    const flakes = xmasSnow.flakes;
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.y += f.speed * dt;
      f.swayPhase += f.swaySpeed * dt;
      const x = f.x + Math.sin(f.swayPhase) * f.swayAmp;
      if (f.y - f.half > h) {
        f.y = -f.size;
        f.x = Math.random() * w;
      }
      ctx.drawImage(sprites[f.band], x - f.half, f.y - f.half, f.size, f.size);
    }
    xmasSnow.raf = requestAnimationFrame(xmasSnowTick);
  }

  function updateXmasSnowEngine() {
    const canvas = xmasSnow.canvas || (xmasSnow.canvas = document.getElementById("xmas-snow-canvas"));
    const shouldRun = state.theme === "xmas" && state.xmasSnow && !state.potatoMode && !prefersReducedMotion() && !document.hidden;
    if (!canvas) return;
    canvas.style.display = shouldRun ? "block" : "none";
    if (shouldRun && !xmasSnow.running) {
      xmasSnow.ctx = canvas.getContext("2d", { alpha: true });
      xmasSnowBuildSprites();
      xmasSnow.running = true;
      xmasSnow.lastFrame = 0;
      xmasSnowResize();
      xmasSnowSeed();
      xmasSnow.raf = requestAnimationFrame(xmasSnowTick);
    } else if (!shouldRun && xmasSnow.running) {
      xmasSnow.running = false;
      cancelAnimationFrame(xmasSnow.raf);
      if (xmasSnow.ctx) xmasSnow.ctx.clearRect(0, 0, xmasSnow.width, xmasSnow.height);
      // Free full-screen 2D GPU canvas backing buffer when not in Xmas theme.
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  function initXmasSnow() {
    try {
      const stored = window.localStorage.getItem("cloudcode.xmasSnow");
      if (stored !== null) state.xmasSnow = stored === "1";
    } catch (_) {
      // Ignore storage failures in restricted WebViews
    }
    window.addEventListener("resize", () => {
      if (!xmasSnow.running) return;
      clearTimeout(xmasSnow.resizeTimer);
      xmasSnow.resizeTimer = setTimeout(() => {
        if (xmasSnow.running) {
          xmasSnowResize();
          xmasSnowSeed();
        }
      }, 120);
    }, { passive: true });
    document.addEventListener("visibilitychange", () => {
      updateXmasSnowEngine();
      updateSleighEngine();
      postVisibilityToStudio3D(state.activeView === "studio3d" && !document.hidden);
      postVisibilityToAnimStudio(state.activeView === "animstudio" && !document.hidden);
    });
    updateXmasSnowEngine();
    updateSleighEngine();
  }

  // =========================================================================
  // Santa's Sleigh — random fly-by scheduler (Xmas theme only).
  // Every 14–40 seconds while the Xmas theme is active, the sleigh crosses
  // the sky in a random direction (reindeer always lead). Respects
  // prefers-reduced-motion by skipping entirely.
  // =========================================================================
  const sleighEngine = {
    timer: null,
    flying: false,
    clearTimer: null
  };

  function sleighPrefersReducedMotion() {
    try {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (_) {
      return false;
    }
  }

  function sleighFly() {
    const el = document.getElementById("xmas-sleigh");
    if (!el || sleighEngine.flying) return;
    sleighEngine.flying = true;

    const rtl = Math.random() < 0.38;
    el.classList.remove("fly-ltr", "fly-rtl");
    // Force reflow so the animation restarts cleanly
    void el.offsetWidth;
    el.classList.add(rtl ? "fly-rtl" : "fly-ltr");

    const finish = () => {
      el.classList.remove("fly-ltr", "fly-rtl");
      sleighEngine.flying = false;
      scheduleNextSleigh(12000 + Math.random() * 28000);
    };
    el.addEventListener("animationend", function onEnd(ev) {
      if (ev.target !== el || ev.animationName !== (rtl ? "xmasSleighFlyRTL" : "xmasSleighFlyLTR")) return;
      el.removeEventListener("animationend", onEnd);
      finish();
    });
    // Safety net if animationend never fires (hidden tab throttling)
    clearTimeout(sleighEngine.clearTimer);
    sleighEngine.clearTimer = setTimeout(() => {
      if (sleighEngine.flying) finish();
    }, 13000);
  }

  function scheduleNextSleigh(delayMs) {
    clearTimeout(sleighEngine.timer);
    if (state.theme !== "xmas" || sleighPrefersReducedMotion() || document.hidden) return;
    sleighEngine.timer = setTimeout(sleighFly, Math.max(2500, delayMs));
  }

  function updateSleighEngine() {
    clearTimeout(sleighEngine.timer);
    const el = document.getElementById("xmas-sleigh");
    if (state.theme !== "xmas") {
      if (el) el.classList.remove("fly-ltr", "fly-rtl");
      sleighEngine.flying = false;
      return;
    }
    if (sleighPrefersReducedMotion()) return;
    // A first fly-by shortly after the theme activates for discoverability
    scheduleNextSleigh(5000 + Math.random() * 5000);
  }

  // =========================================================================
  // CloudConnect View (QR Pairing + ADB USB Tunnel)
  // =========================================================================
  function formatRelativeTime(ms) {
    const delta = Date.now() - Number(ms || 0);
    if (delta < 0) return "just now";
    const mins = Math.floor(delta / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins} min ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours} h ago`;
    return `${Math.floor(hours / 24)} d ago`;
  }

  function formatCountdown(msLeft) {
    const total = Math.max(0, Math.floor(msLeft / 1000));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function renderCloudConnectView() {
    const cc = state.cloudConnect;
    const running = Boolean(cc.running);
    const endpoint = cc.port ? `${cc.host || "—"}:${cc.port}` : "—";

    const statusDot = $("#cc-status-dot");
    if (statusDot) {
      statusDot.classList.toggle("running", running);
      statusDot.classList.toggle("stopped", !running);
    }
    const statusText = $("#cc-status-text");
    if (statusText) statusText.textContent = running ? "Running" : "Stopped";
    const statusBadge = $("#cc-status-badge");
    if (statusBadge) statusBadge.className = `badge ${running ? "badge-running" : "badge-stopped"}`;

    const versionBadge = $("#cc-version-badge");
    if (versionBadge && cc.version) versionBadge.textContent = `CloudConnect v${cc.version}`;

    const endpointEl = $("#cc-endpoint");
    if (endpointEl) endpointEl.textContent = endpoint;

    const toggleBtn = $("#cc-toggle-btn");
    if (toggleBtn) toggleBtn.className = `btn ${running ? "btn-danger" : "btn-primary"} btn-sm`;
    const toggleLabel = $("#cc-toggle-label");
    if (toggleLabel) toggleLabel.textContent = running ? "Stop" : "Start";

    renderCloudConnectPairing();
    renderCloudConnectUSB();
    renderCloudConnectDevices();
  }

  function renderCloudConnectPairing() {
    const cc = state.cloudConnect;
    const pairing = cc.pairing;
    const qrImg = $("#cc-qr-img");
    const fallback = $("#cc-qr-fallback");
    const urlEl = $("#cc-pair-url");
    const pinEl = $("#cc-pin");

    if (!pairing || !cc.running) {
      if (qrImg) qrImg.classList.add("hidden");
      if (fallback) fallback.classList.remove("hidden");
      if (urlEl) urlEl.textContent = "—";
      if (pinEl) pinEl.textContent = "——————";
      hidePinCountdown();
      return;
    }

    if (qrImg && pairing.qrCodePng) {
      qrImg.src = pairing.qrCodePng;
      qrImg.classList.remove("hidden");
      if (fallback) fallback.classList.add("hidden");
    } else {
      if (qrImg) qrImg.classList.add("hidden");
      if (fallback) fallback.classList.remove("hidden");
    }
    if (urlEl) {
      urlEl.textContent = pairing.url || "—";
      urlEl.title = pairing.url || "";
    }
    if (pinEl) pinEl.textContent = pairing.pin || "——————";
    renderCloudConnectCountdown();
  }

  function hidePinCountdown() {
    const badge = $("#cc-pin-countdown");
    if (badge) badge.classList.add("hidden");
  }

  function renderCloudConnectCountdown() {
    const cc = state.cloudConnect;
    const badge = $("#cc-pin-countdown");
    if (!badge) return;
    if (!cc.pairing || !cc.running) {
      badge.classList.add("hidden");
      return;
    }
    const left = Number(cc.pairing.expiresAt) - Date.now();
    if (left <= 0) {
      badge.classList.remove("hidden");
      badge.className = "badge badge-error";
      badge.textContent = "Expired";
      return;
    }
    badge.classList.remove("hidden");
    badge.className = "badge badge-mono";
    badge.textContent = `expires ${formatCountdown(left)}`;
  }

  function renderCloudConnectUSB() {
    const usb = state.cloudConnect.usb;
    if (!usb) return;

    const adbStatus = $("#cc-adb-status");
    if (adbStatus) {
      adbStatus.className = `badge ${usb.adbFound ? "badge-success" : "badge-warn"}`;
      adbStatus.textContent = usb.adbFound ? "Found" : "Not found";
    }
    const adbPath = $("#cc-adb-path");
    if (adbPath) {
      adbPath.textContent = usb.adbPath || "—";
      adbPath.title = usb.adbPath || "";
    }
    const devicesEl = $("#cc-adb-devices");
    if (devicesEl) {
      const list = Array.isArray(usb.devices) ? usb.devices : [];
      devicesEl.textContent = list.length ? `${list.length} (${list.join(", ")})` : "none";
    }
    const msgEl = $("#cc-adb-message");
    if (msgEl) msgEl.textContent = usb.message || "—";

    const tunnelBadge = $("#cc-usb-tunnel-badge");
    if (tunnelBadge) {
      tunnelBadge.className = `badge ${usb.tunnelActive ? "badge-running" : "badge-neutral"}`;
      tunnelBadge.textContent = usb.tunnelActive ? "Tunnel Active" : "Tunnel Off";
    }

    const toggleBtn = $("#cc-usb-toggle-btn");
    if (toggleBtn) toggleBtn.className = `btn ${usb.tunnelActive ? "btn-danger" : "btn-primary"} btn-sm`;
    const toggleLabel = $("#cc-usb-toggle-label");
    if (toggleLabel) {
      toggleLabel.textContent = usb.tunnelActive ? "Disable ADB USB Tunnel" : "Enable ADB USB Tunnel";
    }

    const lanEl = $("#cc-lan-ips");
    if (lanEl) {
      const ips = Array.isArray(usb.lanIPs) ? Array.from(new Set(usb.lanIPs)) : [];
      const tether = Array.isArray(usb.tetherIPs) ? usb.tetherIPs : [];
      const all = [...ips, ...tether];
      lanEl.innerHTML = all.length
        ? all.map((ip) => `<span class="cc-ip-chip mono">${escapeHtml(ip)}</span>`).join("")
        : `<span class="muted text-xs">No network interfaces detected.</span>`;
    }

    const usbQrWrap = $("#cc-usb-qr-wrap");
    if (usbQrWrap) {
      const active = Boolean(usb.tunnelActive);
      usbQrWrap.classList.toggle("hidden", !active);
      if (active) {
        const usbUrl = $("#cc-usb-url");
        if (usbUrl) {
          usbUrl.textContent = (state.cloudConnect.pairing && state.cloudConnect.pairing.usbUrl) || "—";
          usbUrl.title = usbUrl.textContent;
        }
        const img = $("#cc-usb-qr-img");
        if (img && state.cloudConnect.pairing && state.cloudConnect.pairing.qrCodePng) {
          img.src = state.cloudConnect.pairing.qrCodePng;
        }
      }
    }
  }

  function renderCloudConnectDevices() {
    const listEl = $("#cc-devices-list");
    if (!listEl) return;
    const devices = Array.isArray(state.cloudConnect.devices) ? state.cloudConnect.devices : [];
    const countBadge = $("#cc-devices-count");
    if (countBadge) {
      countBadge.textContent = `${devices.length} ${devices.length === 1 ? "device" : "devices"}`;
      countBadge.className = `badge ${devices.length ? "badge-sky" : "badge-neutral"}`;
    }

    listEl.innerHTML = "";
    if (devices.length === 0) {
      listEl.innerHTML = `<div class="cc-empty muted">No paired devices yet. Start the server and scan the QR code with your phone.</div>`;
      return;
    }
    for (const d of devices) {
      const row = document.createElement("div");
      row.className = "cc-device-row";
      const connected = Boolean(d.connected);
      row.innerHTML = `
        <span class="status-dot ${connected ? "running" : "neutral"}"></span>
        <div class="cc-device-info min-w-0">
          <div class="cc-device-name truncate">${escapeHtml(d.name || d.id || "Device")}</div>
          <div class="cc-device-meta mono truncate">${escapeHtml(d.ip || "—")} · last seen ${escapeHtml(formatRelativeTime(d.lastSeenAt))}</div>
        </div>
        <button type="button" class="btn btn-danger-ghost btn-xs" data-cc-revoke="${escapeHtml(d.id)}">Revoke</button>`;
      listEl.appendChild(row);
    }
  }

  async function loadCloudConnectView() {
    try {
      const [status, usb] = await Promise.all([
        callBackend("GetCloudConnectStatus"),
        callBackend("GetCloudConnectUSB")
      ]);
      state.cloudConnect = {
        ...state.cloudConnect,
        running: Boolean(status && status.running),
        host: (status && status.host) || "",
        port: Number(status && status.port) || 0,
        url: (status && status.url) || "",
        clients: Number(status && status.clients) || 0,
        version: (status && status.version) || "",
        devices: Array.isArray(status && status.devices) ? status.devices : [],
        usb: usb || null
      };
      if (state.cloudConnect.running && !state.cloudConnect.pairing) {
        try {
          state.cloudConnect.pairing = await callBackend("GenerateCloudConnectPairing");
        } catch (_) {
          state.cloudConnect.pairing = null;
        }
      }
      renderCloudConnectView();
    } catch (err) {
      showToast(`CloudConnect unavailable: ${err.message}`, "error", "cc-load");
    }
  }

  async function handleToggleCloudConnect() {
    const btn = $("#cc-toggle-btn");
    if (btn) btn.disabled = true;
    try {
      const wasRunning = Boolean(state.cloudConnect.running);
      const res = await callBackend(wasRunning ? "StopCloudConnect" : "StartCloudConnect");
      if (res && res.ok === false) {
        showToast(`Error: ${res.error || res.message || "Failed"}`, "error");
      } else {
        showToast(wasRunning ? "CloudConnect stopped" : "CloudConnect started", "success");
        if (wasRunning) {
          state.cloudConnect.pairing = null;
        }
      }
      await loadCloudConnectView();
    } catch (err) {
      showToast(`Error: ${err.message}`, "error");
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function handleRegeneratePairing() {
    const btn = $("#cc-regen-btn");
    if (btn) btn.disabled = true;
    try {
      if (!state.cloudConnect.running) {
        const res = await callBackend("StartCloudConnect");
        if (res && res.ok === false) {
          showToast(`Error: ${res.error || res.message || "Failed"}`, "error");
          return;
        }
        state.cloudConnect.running = true;
      }
      const pairing = await callBackend("GenerateCloudConnectPairing");
      state.cloudConnect.pairing = pairing || null;
      renderCloudConnectView();
      showToast("New pairing generated", "success", "cc-pairing");
    } catch (err) {
      showToast(`Error: ${err.message}`, "error");
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function handleToggleADBTunnel() {
    const btn = $("#cc-usb-toggle-btn");
    if (btn) btn.disabled = true;
    try {
      const target = !(state.cloudConnect.usb && state.cloudConnect.usb.tunnelActive);
      const res = await callBackend("SetCloudConnectADBTunnel", target);
      if (res && res.ok === false) {
        showToast(`Error: ${res.error || res.message || "Failed"}`, "error");
      } else {
        showToast(target ? "ADB USB tunnel enabled" : "ADB USB tunnel disabled", "success", "cc-usb");
        if (target && !state.cloudConnect.pairing) {
          try {
            state.cloudConnect.pairing = await callBackend("GenerateCloudConnectPairing");
          } catch (_) {
            // Pairing stays unavailable; USB QR falls back to URL text
          }
        }
      }
      await loadCloudConnectView();
    } catch (err) {
      showToast(`Error: ${err.message}`, "error");
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function handleRevokeDevice(id) {
    try {
      const res = await callBackend("RevokeCloudConnectDevice", id);
      if (res && res.ok === false) {
        showToast(`Error: ${res.error || res.message || "Failed"}`, "error");
        return;
      }
      showToast("Device access revoked", "info", "cc-revoke");
      await loadCloudConnectView();
    } catch (err) {
      showToast(`Error: ${err.message}`, "error");
    }
  }

  function setCloudConnectTab(tab) {
    state.cloudConnect.activeTab = tab === "usb" ? "usb" : "qr";
    const qrPanel = $("#cc-panel-qr");
    const usbPanel = $("#cc-panel-usb");
    if (qrPanel) qrPanel.classList.toggle("hidden", state.cloudConnect.activeTab !== "qr");
    if (usbPanel) usbPanel.classList.toggle("hidden", state.cloudConnect.activeTab !== "usb");
    $$("#cc-tab-control .seg-btn").forEach((btn) => {
      const active = btn.dataset.ccTab === state.cloudConnect.activeTab;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
  }

  // =========================================================================
  // v1.1 — Spotlight (Ctrl+K): search EVERYTHING with a live preview
  // Views, commands, themes, glass modes, wallpapers, skills (.md), local
  // vault scripts/models, checkpoints, Studio3D assets and MCP tools — one
  // bar, kind badges, and a live preview pane on the right. Space opens the
  // floating Quick Look glass for any text-bearing result.
  // =========================================================================
  const SPOTLIGHT_KIND_LABEL = {
    view: "View",
    cmd: "Command",
    skill: "Skill",
    vault: "Vault",
    checkpoint: "Checkpoint",
    asset: "3D Asset",
    tool: "MCP Tool"
  };

  function buildCommandRegistry() {
    const commands = [];
    const VIEWS = [
      { id: "dashboard", label: "Overview", keywords: "home dashboard status overview bridge studio" },
      { id: "mcp", label: "MCP Servers", keywords: "mcp servers instances tools" },
      { id: "ai-list", label: "Supported AI Platforms", keywords: "ai platforms providers list models" },
      { id: "api", label: "AI Chat & Providers", keywords: "chat api key provider message assistant" },
      { id: "studio3d", label: "3D Studio", keywords: "studio 3d model mesh glb export sculpt" },
      { id: "animstudio", label: "Animation Studio", keywords: "animation rig auto-rig keyframe blender timeline roblox r15 r6 motor6d" },
      { id: "playground", label: "Tool Playground", keywords: "playground test tool run execute schema" },
      { id: "cloudconnect", label: "CloudConnect", keywords: "cloudconnect remote phone qr usb pairing" },
      { id: "vault", label: "Cloud & Local Vault", keywords: "vault cloud local models scripts saved" },
      { id: "skills", label: "Skills", keywords: "skills markdown guides editor luau" },
      { id: "logs", label: "Live Logs", keywords: "logs stream inspector filter" },
      { id: "settings", label: "Settings", keywords: "settings preferences config fonts wallpapers glass" }
    ];
    for (const v of VIEWS) {
      commands.push({
        kind: "view",
        id: `view:${v.id}`,
        label: `Go to ${v.label}`,
        keywords: `goto open switch view ${v.keywords}`,
        run: () => switchView(v.id)
      });
    }
    commands.push({
      kind: "cmd",
      id: "cmd:potato-mode",
      label: "Toggle Potato Mode (Low RAM / Performance)",
      keywords: "potato mode performance low ram lag fast blur disable",
      run: () => void setPotatoMode(!state.potatoMode, true, true)
    });
    for (const meta of Object.values(THEMES)) {
      commands.push({
        kind: "cmd",
        id: `theme:${meta.id}`,
        label: `Theme: ${meta.name}`,
        keywords: "theme appearance",
        run: () => setTheme(meta.id, true, true)
      });
    }
    for (const meta of Object.values(GLASS_MODES)) {
      commands.push({
        kind: "cmd",
        id: `glass:${meta.id}`,
        label: `Glass: ${meta.name}`,
        keywords: "glass material mode",
        run: () => setGlassMode(meta.id, true, true)
      });
    }
    for (const meta of Object.values(WALLPAPERS)) {
      commands.push({
        kind: "cmd",
        id: `wallpaper:${meta.id}`,
        label: `Background: ${meta.name}`,
        keywords: "background wallpaper backdrop image scene",
        run: () => setWallpaper(meta.id, true, true)
      });
    }
    commands.push({
      kind: "cmd",
      id: "glass-tint:toggle",
      label: state.glassTint === "clear" ? "Glass Tint: Restore Theme Tint" : "Glass Tint: Clear (all glass colourless)",
      keywords: "glass tint clear color colour crystal colorless transparent",
      run: () => setGlassTint(state.glassTint === "clear" ? "theme" : "clear", true, true)
    });
    commands.push({
      kind: "cmd",
      id: "bridge:start",
      label: state.status.running ? "Stop Bridge" : "Start Bridge",
      keywords: "websocket bridge server",
      run: () => handleToggleBridge()
    });
    commands.push({
      kind: "cmd",
      id: "cc:toggle",
      label: state.cloudConnect.running ? "Stop CloudConnect" : "Start CloudConnect",
      keywords: "cloudconnect phone pairing remote",
      run: () => handleToggleCloudConnect()
    });
    commands.push({
      kind: "cmd",
      id: "cc:pairing",
      label: "New CloudConnect Pairing",
      keywords: "cloudconnect qr pin pair regenerate",
      run: () => {
        switchView("cloudconnect");
        void handleRegeneratePairing();
      }
    });
    commands.push({
      kind: "cmd",
      id: "logs:clear",
      label: "Clear Logs",
      keywords: "logs clear reset",
      run: () => handleClearLogs()
    });
    commands.push({
      kind: "cmd",
      id: "data:refresh",
      label: "Refresh Data",
      keywords: "reload refresh data status",
      run: async () => {
        await refreshAllData();
        showToast("Refreshed", "info", "refresh");
      }
    });
    commands.push({
      kind: "cmd",
      id: "settings:open",
      label: "Open Settings",
      keywords: "settings preferences config",
      run: () => switchView("settings")
    });
    commands.push({
      kind: "cmd",
      id: "settings:fonts",
      label: "Open Settings → Fonts",
      keywords: "font typography family typeface size settings text",
      run: () => jumpToSettingsSection("s-sec-typography")
    });
    commands.push({
      kind: "cmd",
      id: "settings:wallpapers",
      label: "Open Settings → Wallpapers",
      keywords: "background wallpaper image settings",
      run: () => jumpToSettingsSection("s-sec-wallpapers")
    });
    return commands;
  }

  function buildSpotlightIndex() {
    const items = buildCommandRegistry();

    // Skills (.md files with live previews)
    for (const skill of state.skills || []) {
      items.push({
        kind: "skill",
        id: `skill:${skill.filename}`,
        label: skill.filename,
        keywords: `skill markdown guide luau roblox ${skill.name || ""} ${skill.preview || ""}`,
        open: () => {
          switchView("skills");
          openSkillInEditor(skill.filename);
        },
        quickLook: () => openSkillQuickLook(skill.filename)
      });
    }

    // MCP tools
    for (const tool of state.tools || []) {
      items.push({
        kind: "tool",
        id: `tool:${tool.server}:${tool.name}`,
        label: `${tool.name}`,
        keywords: `mcp tool ${tool.server} ${tool.name} ${tool.description || ""}`,
        open: () => {
          switchView("playground");
          selectPlaygroundTool(toolKey(tool));
        },
        preview: {
          title: tool.name,
          kind: `MCP tool · ${tool.server}`,
          desc: tool.description || "MCP tool — run it from the Tool Playground.",
          meta: [tool.server, tool.inputSchema ? "schema" : "no schema"]
        }
      });
    }

    // Local vault items (loaded lazily once per palette open)
    for (const item of state.spotlightVault || []) {
      items.push({
        kind: "vault",
        id: `vault:${item.id}`,
        label: item.title || item.id,
        keywords: `vault local saved ${item.kind} ${item.title || ""} ${item.summary || ""} ${(item.tags || []).join(" ")}`,
        open: () => {
          switchView("vault");
        },
        preview: {
          title: item.title || item.id,
          kind: `Vault · ${item.kind || "item"}`,
          desc: item.summary || "Saved local vault item.",
          meta: [item.kind, formatBytes(item.sizeBytes || 0), item.updatedAt || ""]
        }
      });
    }

    // Checkpoints
    for (const cp of state.spotlightCheckpoints || []) {
      items.push({
        kind: "checkpoint",
        id: `cp:${cp.id}`,
        label: `Checkpoint: ${cp.name || cp.id}`,
        keywords: `checkpoint restore snapshot undo ${cp.name || ""} ${cp.note || ""}`,
        open: () => {
          switchView("vault");
          showToast(`Checkpoint ${cp.name || cp.id} — restore from the Vault view`, "info", "cp-hint");
        },
        preview: {
          title: cp.name || cp.id,
          kind: "Checkpoint",
          desc: cp.note || "Durable snapshot of scene/project state — restore it from the Vault view.",
          meta: [cp.createdAt || ""]
        }
      });
    }

    // Studio3D assets (sample library shipped with the 3D Studio)
    for (const asset of STUDIO3D_ASSET_LIBRARY) {
      items.push({
        kind: "asset",
        id: `asset:${asset.id}`,
        label: `3D Asset: ${asset.name}`,
        keywords: `studio3d 3d asset model ${asset.kind} ${asset.name}`,
        open: () => {
          switchView("studio3d");
          showToast(`3D Studio → Add → ${asset.name}`, "info", "asset-hint");
        },
        preview: {
          title: asset.name,
          kind: `Studio3D · ${asset.kind}`,
          desc: asset.description,
          meta: [asset.kind, asset.format, `${asset.triangles.toLocaleString()} tris`]
        }
      });
    }

    return items;
  }

  const STUDIO3D_ASSET_LIBRARY = [
    { id: "supercar-kit", name: "High-Poly GT Supercar", kind: "Vehicle Kit", format: ".glb", triangles: 49354, description: "110-part supercar body kit — monocoque, fenders, wheel wells, aero vanes. Ready for Studio3D export at Roblox scale." },
    { id: "modular-house", name: "Modular House Set", kind: "Environment Kit", format: ".glb", triangles: 21840, description: "Snap-together walls, roofs, doors and windows for fast map blocking. Includes LOD variants." },
    { id: "pine-tree-pack", name: "Pine Tree Pack", kind: "Vegetation", format: ".glb", triangles: 3120, description: "Three stylized pines with per-instance color variation — perfect for Xmas scenes." },
    { id: "lowpoly-character", name: "Low-Poly Character Rig", kind: "Rig", format: ".glb", triangles: 9210, description: "Game-ready rigged character with idle/walk/run clips, Studio3D rig-checked." },
    { id: "weapon-props", name: "Fantasy Weapon Props", kind: "Props", format: ".glb", triangles: 6480, description: "Swords, axes, staffs and shields — pivoted for grip attach points." },
    { id: "terrain-chunk", name: "Terrain Chunk Studs", kind: "Terrain", format: ".glb", triangles: 15730, description: "Stud-voxel terrain chunk with baked vertex AO, exports cleanly to Roblox parts." },
    { id: "ui-icon-sheet", name: "UI Icon Sheet", kind: "UI Pack", format: ".png", triangles: 0, description: "64 hand-drawn game icons — ranks, currency, items. Pairs with the Icon Vault pack." },
    { id: "particle-textures", name: "Particle & VFX Textures", kind: "VFX", format: ".png", triangles: 0, description: "Soft smoke, sparks, glows and snowflakes with alpha-presets for ParticleEmitters." }
  ];

  function getFilteredSpotlight(query) {
    const items = buildSpotlightIndex();
    const q = String(query || "").trim().toLowerCase();
    if (!q) return items.slice(0, 40);
    const terms = q.split(/\s+/).filter(Boolean);
    const subsequence = (text) => {
      let idx = 0;
      for (const ch of text) {
        if (ch === q[idx]) idx++;
        if (idx === q.length) return true;
      }
      return idx === q.length;
    };
    const scored = [];
    for (const item of items) {
      const haystack = `${item.label} ${item.keywords}`.toLowerCase();
      if (!haystack.includes(q) && !terms.every((t) => haystack.includes(t)) && !subsequence(haystack.replace(/[^a-z0-9 ]/g, ""))) continue;
      let score = 0;
      if (item.label.toLowerCase().startsWith(q)) score += 60;
      else if (item.label.toLowerCase().includes(q)) score += 30;
      for (const t of terms) {
        if (item.label.toLowerCase().includes(t)) score += 12;
        if ((item.keywords || "").toLowerCase().includes(t)) score += 4;
      }
      if (item.kind === "view" || item.kind === "cmd") score += 6;
      scored.push({ item, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.map((s2) => s2.item).slice(0, 40);
  }

  function spotlightPreviewFor(item) {
    if (item.preview) return item.preview;
    if (item.kind === "skill") {
      const skill = (state.skills || []).find((s) => `skill:${s.filename}` === item.id);
      if (skill) {
        return {
          title: skill.filename,
          kind: "Skill · markdown",
          desc: skill.preview || skill.name || "CloudCode skill file.",
          meta: [formatBytes(skill.sizeBytes || 0), "Press Space to Quick Look"]
        };
      }
    }
    if (item.kind === "view" || item.kind === "cmd") {
      return {
        title: item.label,
        kind: SPOTLIGHT_KIND_LABEL[item.kind] || "Command",
        desc: "Run this with Enter.",
        meta: []
      };
    }
    return {
      title: item.label,
      kind: SPOTLIGHT_KIND_LABEL[item.kind] || "Result",
      desc: "",
      meta: []
    };
  }

  function renderSpotlightPreview(item) {
    const pane = $("#cmdk-preview-inner");
    if (!pane) return;
    if (!item) {
      pane.innerHTML = `<div class="cmdk-preview-empty">
        <svg class="icon" style="width:22px;height:22px;opacity:.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
        <span>Select a result to preview it here</span>
        <span class="muted text-xs">Skills, scripts, checkpoints & 3D assets show live previews</span>
      </div>`;
      return;
    }
    const pv = spotlightPreviewFor(item);
    const chips = (pv.meta || []).filter(Boolean).map((m) => `<span class="cmdk-preview-chip">${escapeHtml(m)}</span>`).join("");
    let code = "";
    if (item.kind === "skill") {
      const skill = (state.skills || []).find((s) => `skill:${s.filename}` === item.id);
      code = skill && skill.preview ? escapeHtml(skill.preview.slice(0, 600)) : "";
    }
    pane.innerHTML = `
      <div class="cmdk-preview-title">${escapeHtml(pv.title || "")}</div>
      <div class="cmdk-preview-desc">${escapeHtml(pv.desc || "")}</div>
      ${chips ? `<div class="cmdk-preview-meta">${chips}</div>` : ""}
      ${code ? `<pre class="cmdk-preview-code">${code}</pre>` : ""}
    `;
  }

  function renderCommandPaletteList() {
    const listEl = $("#cmdk-list");
    if (!listEl) return;
    const items = getFilteredSpotlight(state.cmdPaletteQuery);
    if (state.cmdPaletteIndex >= items.length) state.cmdPaletteIndex = Math.max(0, items.length - 1);
    const countEl = $("#cmdk-count");
    if (countEl) countEl.textContent = String(items.length);

    listEl.innerHTML = "";
    if (items.length === 0) {
      listEl.innerHTML = `<div class="cmdk-empty muted">No matches — try "skill", "vault", "checkpoint", "3D" or a tool name.</div>`;
      renderSpotlightPreview(null);
      return;
    }
    items.forEach((item, idx) => {
      const row = document.createElement("button");
      row.type = "button";
      row.className = `cmdk-item ${idx === state.cmdPaletteIndex ? "active" : ""}`;
      row.dataset.cmdkIndex = String(idx);
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", idx === state.cmdPaletteIndex ? "true" : "false");
      row.innerHTML = `
        <span class="cmdk-item-kind k-${item.kind}">${escapeHtml(SPOTLIGHT_KIND_LABEL[item.kind] || "Item")}</span>
        <span class="cmdk-item-label truncate">${escapeHtml(item.label)}</span>
        <span class="cmdk-item-hint mono">${idx === state.cmdPaletteIndex ? "Enter" : ""}</span>`;
      row.addEventListener("mouseenter", () => {
        if (state.cmdPaletteIndex !== idx) {
          state.cmdPaletteIndex = idx;
          renderCommandPaletteList();
        }
      });
      row.addEventListener("click", () => {
        runCommandPaletteItem(idx);
      });
      listEl.appendChild(row);
    });
    renderSpotlightPreview(items[state.cmdPaletteIndex] || null);
  }

  function runCommandPaletteItem(idx) {
    const items = getFilteredSpotlight(state.cmdPaletteQuery);
    const item = items[idx];
    if (!item) return;
    closeCommandPalette();
    try {
      if (typeof item.run === "function") {
        const result = item.run();
        if (result && typeof result.catch === "function") result.catch(() => {});
      } else if (typeof item.open === "function") {
        item.open();
      }
    } catch (err) {
      showToast(`Error: ${err.message}`, "error");
    }
  }

  async function hydrateSpotlightData() {
    // Lazily pull vault items & checkpoints once per palette session.
    if (!state.spotlightVault) {
      try {
        const localItems = await callBackend("ListLocalVault", "");
        state.spotlightVault = Array.isArray(localItems) ? localItems.slice(0, 60) : [];
      } catch (_) {
        state.spotlightVault = [];
      }
    }
    if (!state.spotlightCheckpoints) {
      try {
        const cps = await callBackend("ListCheckpoints", 40);
        state.spotlightCheckpoints = Array.isArray(cps) ? cps : [];
      } catch (_) {
        state.spotlightCheckpoints = [];
      }
    }
  }

  function openCommandPalette() {
    const backdrop = $("#command-palette");
    if (!backdrop) return;
    state.cmdPaletteOpen = true;
    state.cmdPaletteQuery = "";
    state.cmdPaletteIndex = 0;
    backdrop.classList.remove("hidden");
    const input = $("#cmdk-input");
    if (input) {
      input.value = "";
      setTimeout(() => input.focus(), 10);
    }
    renderCommandPaletteList();
    void hydrateSpotlightData().then(() => renderCommandPaletteList());
  }

  function closeCommandPalette() {
    const backdrop = $("#command-palette");
    if (!backdrop) return;
    state.cmdPaletteOpen = false;
    backdrop.classList.add("hidden");
  }

  function bindCommandPaletteEvents() {
    const backdrop = $("#command-palette");
    if (!backdrop) return;

    $("#cmdk-trigger-btn").addEventListener("click", openCommandPalette);

    document.addEventListener("keydown", (ev) => {
      const isModK = (ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k";
      if (isModK) {
        ev.preventDefault();
        if (state.cmdPaletteOpen) closeCommandPalette();
        else openCommandPalette();
        return;
      }
      if (!state.cmdPaletteOpen) return;
      if (ev.key === "Escape") {
        ev.preventDefault();
        closeCommandPalette();
      } else if (ev.key === "ArrowDown") {
        ev.preventDefault();
        const items = getFilteredSpotlight(state.cmdPaletteQuery);
        if (items.length) {
          state.cmdPaletteIndex = (state.cmdPaletteIndex + 1) % items.length;
          renderCommandPaletteList();
        }
      } else if (ev.key === "ArrowUp") {
        ev.preventDefault();
        const items = getFilteredSpotlight(state.cmdPaletteQuery);
        if (items.length) {
          state.cmdPaletteIndex = (state.cmdPaletteIndex - 1 + items.length) % items.length;
          renderCommandPaletteList();
        }
      } else if (ev.key === " ") {
        // Space toggles Quick Look: open for the highlighted item, or close
        // the already-open preview. (The QL keydown listener defers to this
        // handler via defaultPrevented so one keypress = one action.)
        if (quickLook.open) {
          ev.preventDefault();
          closeQuickLook();
          return;
        }
        const items = getFilteredSpotlight(state.cmdPaletteQuery);
        const item = items[state.cmdPaletteIndex];
        if (item && (item.quickLook || item.kind === "skill")) {
          ev.preventDefault();
          if (item.quickLook) item.quickLook();
          else runCommandPaletteItem(state.cmdPaletteIndex);
        }
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        runCommandPaletteItem(state.cmdPaletteIndex);
      }
    });

    $("#cmdk-input").addEventListener("input", (ev) => {
      state.cmdPaletteQuery = ev.target.value;
      state.cmdPaletteIndex = 0;
      renderCommandPaletteList();
    });

    backdrop.addEventListener("click", (ev) => {
      if (ev.target === backdrop) closeCommandPalette();
    });
  }

  // =========================================================================
  // v1.1 — Quick Look (Spacebar): floating Liquid Glass preview.
  // Any skill / vault script / checkpoint note / 3D asset can be previewed
  // instantly without switching pages.
  // =========================================================================
  const quickLook = {
    open: false,
    payload: null
  };

  function openQuickLook(payload) {
    const backdrop = $("#quicklook");
    const panel = $("#quicklook-panel");
    if (!backdrop || !panel || !payload) return;
    quickLook.open = true;
    quickLook.payload = payload;
    $("#quicklook-kind").textContent = payload.kind || "Preview";
    $("#quicklook-title").textContent = payload.title || "item";
    $("#quicklook-content").textContent = payload.content || "";
    $("#quicklook-meta").textContent = payload.meta || "";
    $("#quicklook-open-btn").classList.toggle("hidden", !payload.open);
    backdrop.classList.remove("hidden");
  }

  function closeQuickLook() {
    const backdrop = $("#quicklook");
    if (!backdrop) return;
    quickLook.open = false;
    quickLook.payload = null;
    backdrop.classList.add("hidden");
  }

  async function openSkillQuickLook(filename) {
    const skill = (state.skills || []).find((s) => s.filename === filename);
    if (!skill) return;
    let content = skill.content || skill.preview || "";
    if (!content) {
      try {
        const full = await callBackend("ReadSkill", skill.filename);
        if (full && typeof full === "object" && typeof full.content === "string") content = full.content;
        else if (typeof full === "string") content = full;
      } catch (_) { /* preview fallback */ }
    }
    openQuickLook({
      kind: "Skill",
      title: skill.filename,
      content: String(content).slice(0, 20000),
      meta: `${formatBytes(skill.sizeBytes || 0)} · markdown · Space again to close`,
      open: () => {
        switchView("skills");
        openSkillInEditor(skill.filename);
      }
    });
  }

  function bindQuickLookEvents() {
    const backdrop = $("#quicklook");
    if (!backdrop) return;
    $("#quicklook-close-btn").addEventListener("click", closeQuickLook);
    backdrop.addEventListener("click", (ev) => {
      if (ev.target === backdrop) closeQuickLook();
    });
    $("#quicklook-copy-btn").addEventListener("click", async () => {
      if (!quickLook.payload) return;
      const ok = await copyText(quickLook.payload.content || "");
      showToast(ok ? "Copied to clipboard" : "Copy failed", ok ? "success" : "error", "quicklook-copy");
    });
    $("#quicklook-open-btn").addEventListener("click", () => {
      if (!quickLook.payload) return;
      const fn = quickLook.payload.open;
      closeQuickLook();
      if (typeof fn === "function") fn();
    });
    document.addEventListener("keydown", (ev) => {
      if (!quickLook.open) return;
      if (ev.defaultPrevented) return; // palette handled this keypress already
      if (ev.key === "Escape" || ev.key === " ") {
        ev.preventDefault();
        closeQuickLook();
      }
    });
    // Spacebar Quick Look inside the Skills list (a skill must be selected)
    document.addEventListener("keydown", (ev) => {
      if (ev.key !== " " || quickLook.open || state.cmdPaletteOpen) return;
      const inField = ev.target && (ev.target.tagName === "INPUT" || ev.target.tagName === "TEXTAREA" || ev.target.isContentEditable);
      if (inField) return;
      if (state.activeView === "skills" && state.selectedSkillFilename) {
        ev.preventDefault();
        void openSkillQuickLook(state.selectedSkillFilename);
      }
    });
  }

  // =========================================================================
  // v1.1 — Dynamic Island (Apple-style morphing status pill)
  // idle → tiny quiet pill · active/busy → morphs wider + live waveform ·
  // click → expands quick actions (Pause / Undo / Stop / Logs).
  // =========================================================================
  const island = {
    mode: "idle",
    label: "CloudCode · Ready",
    expanded: false,
    autoCollapseTimer: null
  };

  function setIslandMode(mode, label) {
    const wrap = $("#dynamic-island");
    if (!wrap) return;
    island.mode = mode;
    if (typeof label === "string" && label) island.label = label;
    wrap.dataset.island = island.expanded ? "expanded" : mode;
    const labelEl = $("#island-label");
    if (labelEl) labelEl.textContent = island.label;
    const subEl = $("#island-expanded-sub");
    if (subEl) {
      if (mode === "idle") subEl.textContent = "All systems idle";
      else if (mode === "done") subEl.textContent = island.label;
      else if (mode === "error") subEl.textContent = island.label;
      else subEl.textContent = island.label;
    }
    const titleEl = $("#island-expanded-title");
    if (titleEl) {
      titleEl.textContent =
        mode === "idle" ? "CloudCode" :
        mode === "done" ? "Task complete" :
        mode === "error" ? "Task failed" :
        "Working";
    }
  }

  function setIslandActivity(label) {
    setIslandMode("active", label);
    clearTimeout(island.autoCollapseTimer);
    island.autoCollapseTimer = setTimeout(() => {
      if (island.mode === "active") setIslandMode("idle", "CloudCode · Ready");
    }, 6000);
  }

  function setIslandBusy(label) {
    setIslandMode("busy", label);
  }

  /* "done" / "error" island states — the AI (or an MCP tool)
     finishing its task is announced right inside the Dynamic Island with a
     green (success) or red (failure) dot, then relaxes back to idle. */
  function setIslandDone(label) {
    setIslandMode("done", label || "Task complete");
    clearTimeout(island.autoCollapseTimer);
    island.autoCollapseTimer = setTimeout(() => {
      if (island.mode === "done") setIslandMode("idle", "CloudCode · Ready");
    }, 5000);
  }

  function setIslandError(label) {
    setIslandMode("error", label || "Task failed");
    clearTimeout(island.autoCollapseTimer);
    island.autoCollapseTimer = setTimeout(() => {
      if (island.mode === "error") setIslandMode("idle", "CloudCode · Ready");
    }, 6000);
  }

  function setIslandIdle() {
    setIslandMode("idle", "CloudCode · Ready");
  }

  function bindDynamicIslandEvents() {
    const wrap = $("#dynamic-island");
    if (!wrap) return;

    // the island is permanently fixed to the window top-center
    // (outside the page header), so the old "detach when the header scrolls
    // away" logic is no longer needed — it is always on screen, every view.

    const pill = $("#island-pill");
    if (pill) {
      pill.addEventListener("click", () => {
        island.expanded = !island.expanded;
        wrap.dataset.island = island.expanded ? "expanded" : island.mode;
        pill.setAttribute("aria-expanded", island.expanded ? "true" : "false");
        $("#island-expanded").setAttribute("aria-hidden", island.expanded ? "false" : "true");
      });
    }
    const pause = $("#island-action-pause");
    if (pause) pause.addEventListener("click", () => {
      island.expanded = false;
      wrap.dataset.island = island.mode;
      if (typeof window.__cloudcodePauseGeneration === "function" && window.__cloudcodePauseGeneration()) {
        setIslandMode("busy", "Generation paused");
      } else {
        showToast("Nothing is generating right now", "info", "island-pause");
        setIslandMode("idle", "CloudCode · Ready");
      }
    });
    const undo = $("#island-action-undo");
    if (undo) undo.addEventListener("click", () => {
      island.expanded = false;
      wrap.dataset.island = island.mode;
      void callBackend("CallTool", "cloudcode-system", "checkpoint_load", { id: "latest" })
        .then((res) => {
          showToast(res && res.ok ? "Rolled back to latest checkpoint" : "No checkpoint to restore", res && res.ok ? "success" : "info", "island-undo");
          setIslandIdle();
        })
        .catch(() => showToast("No checkpoint to restore", "info", "island-undo"));
    });
    const stop = $("#island-action-stop");
    if (stop) stop.addEventListener("click", () => {
      island.expanded = false;
      wrap.dataset.island = island.mode;
      if (typeof window.__cloudcodeStopGeneration === "function") window.__cloudcodeStopGeneration();
      setIslandIdle();
      showToast("Stopped", "info", "island-stop");
    });
    const logs = $("#island-action-logs");
    if (logs) logs.addEventListener("click", () => {
      island.expanded = false;
      wrap.dataset.island = island.mode;
      switchView("logs");
    });
    // Clicking outside collapses the expanded island
    document.addEventListener("click", (ev) => {
      if (!island.expanded) return;
      if (wrap.contains(ev.target)) return;
      island.expanded = false;
      wrap.dataset.island = island.mode;
      const p = $("#island-pill");
      if (p) p.setAttribute("aria-expanded", "false");
    });
  }

  // =========================================================================
  // v1.1 — Settings Section Jump-Bar (scroll-to + flash + scrollspy)
  // =========================================================================
  function jumpToSettingsSection(sectionId) {
    const target = document.getElementById(sectionId);
    if (!target) {
      switchView("settings");
      return;
    }
    if (state.activeView !== "settings") switchView("settings");
    requestAnimationFrame(() => {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      target.classList.remove("section-flash");
      void target.offsetWidth;
      target.classList.add("section-flash");
      syncSettingsSectionNav(sectionId);
    });
  }

  function syncSettingsSectionNav(activeId) {
    $$("#settings-section-nav .settings-section-chip").forEach((chip) => {
      chip.classList.toggle("active", chip.dataset.settingsSection === activeId);
    });
  }

  function bindSettingsSectionNav() {
    const nav = $("#settings-section-nav");
    if (!nav) return;
    nav.addEventListener("click", (ev) => {
      const chip = ev.target.closest(".settings-section-chip");
      if (!chip) return;
      jumpToSettingsSection(chip.dataset.settingsSection);
    });
    // Scrollspy: highlight the chip whose card is nearest the viewport top.
    const scroller = $(".content-scroll");
    if (!scroller) return;
    let ticking = false;
    scroller.addEventListener("scroll", () => {
      if (ticking || state.activeView !== "settings") return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const chips = $$("#settings-section-nav .settings-section-chip");
        let best = null;
        let bestDist = Infinity;
        for (const chip of chips) {
          const card = document.getElementById(chip.dataset.settingsSection);
          if (!card) continue;
          const dist = Math.abs(card.getBoundingClientRect().top - 120);
          if (dist < bestDist) {
            bestDist = dist;
            best = chip.dataset.settingsSection;
          }
        }
        if (best) syncSettingsSectionNav(best);
      });
    });
  }

  // First-run hints: make the hidden power features impossible to miss.
  function scheduleFirstRunHints() {
    try {
      const HINT_KEY = "cloudcode.hints.v1.1";
      if (window.localStorage.getItem(HINT_KEY)) return;
      window.localStorage.setItem(HINT_KEY, "1");
      setTimeout(() => {
        showToast("Tip: press Ctrl+K (or Cmd+K) to search EVERYTHING — skills, vault, checkpoints, 3D assets, tools", "info", "hint-cmdk");
      }, 1600);
      setTimeout(() => {
        showToast("Tip: collapse the side rail with the Collapse button at its bottom (or Ctrl+B)", "info", "hint-collapse");
      }, 6400);
      setTimeout(() => {
        showToast("Tip: change fonts & UI size in Settings → Fonts, and try the 4 glass materials in Settings → Glass", "info", "hint-fonts");
      }, 11600);
    } catch (_) { /* restricted WebViews */ }
  }

  // =========================================================================
  // Wails Live Events & Timers
  // =========================================================================
  function subscribeWailsEvents() {
    if (!window.runtime || typeof window.runtime.EventsOn !== "function") return;

    window.runtime.EventsOn("bridge:log", (entry) => {
      appendLiveLog(entry);
    });

    window.runtime.EventsOn("bridge:status", (st) => {
      if (st && typeof st === "object") {
        state.status = {
          ...state.status,
          ...st
        };
        renderDashboard();
      }
    });

    window.runtime.EventsOn("studio3d:exec", (req) => {
      if (typeof window.__cloudcodeHandleStudio3DExec === "function") {
        void window.__cloudcodeHandleStudio3DExec(req);
      }
    });

    // CloudConnect live events (device pairing, remote prompts)
    window.runtime.EventsOn("cloudconnect:status", () => {
      if (state.activeView === "cloudconnect") {
        void loadCloudConnectView();
      }
    });

    window.runtime.EventsOn("cloudconnect:device", (info) => {
      const name = (info && (info.name || info.id)) || "Unknown device";
      const connected = info ? info.connected !== false : true;
      if (connected) {
        showToast(`Device paired: ${name}`, "success", `cc-device-${name}`);
      } else {
        showToast(`Device disconnected: ${name}`, "info", `cc-device-${name}`);
      }
      if (state.activeView === "cloudconnect") {
        void loadCloudConnectView();
      } else {
        void refreshCloudConnectQuiet();
      }
    });

    window.runtime.EventsOn("cloudconnect:remote_prompt", (info) => {
      const name = (info && (info.name || info.device || info.id)) || "a paired device";
      showToast(`Remote prompt from ${name}`, "info", "cc-prompt");
    });

    window.runtime.EventsOn("cloudconnect:pending", (info) => {
      const count = Number(info && info.count) || 0;
      const badge = $("#cc-pending-badge");
      if (!badge) return;
      if (count > 0) {
        badge.textContent = String(count);
        badge.classList.remove("hidden");
      } else {
        badge.classList.add("hidden");
      }
    });
  }

  async function refreshCloudConnectQuiet() {
    try {
      const status = await callBackend("GetCloudConnectStatus");
      state.cloudConnect = {
        ...state.cloudConnect,
        running: Boolean(status && status.running),
        host: (status && status.host) || "",
        port: Number(status && status.port) || 0,
        url: (status && status.url) || "",
        clients: Number(status && status.clients) || 0,
        version: (status && status.version) || "",
        devices: Array.isArray(status && status.devices) ? status.devices : []
      };
    } catch (_) {
      // Silent background refresh
    }
  }

  function startTimers() {
    setInterval(() => {
      if (state.status.running) {
        state.status.uptimeSec = (Number(state.status.uptimeSec) || 0) + 1;
        if (!document.hidden && state.activeView === "dashboard") {
          $("#dash-uptime").textContent = formatUptime(state.status.uptimeSec);
        }
      }
    }, 1000);

    // CloudConnect pairing expiry countdown (client-side, 1s tick)
    setInterval(() => {
      if (!document.hidden && state.activeView === "cloudconnect" && state.cloudConnect.pairing && state.cloudConnect.running) {
        renderCloudConnectCountdown();
      }
    }, 1000);

    setInterval(async () => {
      if (document.hidden) return;
      try {
        await loadStatus();
        if (state.activeView === "dashboard") {
          renderDashboard();
        }
      } catch (_) {
        // Silent periodic sync
      }
    }, 12000);
  }

  // =========================================================================
  // Bootstrap
  // =========================================================================
  async function init() {
    // no web "Preview Mode" banner anymore — the browser build
    // boots straight into the UI (the offline preview backend still works).

    // install the optical lens maps for the SVG refraction filters

    // paint the persisted wallpaper layer (element exists post-DOM)
    applyWallpaperToDocument(state.wallpaper);

    // canvas snowfall engine (xmas theme) + snowfall toggle state
    initXmasSnow();

    syncThemeUI();
    syncWallpaperUI();
    syncGlassTintUI();
    updatePageHeader();
    bindEvents();
    subscribeWailsEvents();

    // v1.1: Dynamic Island, Quick Look, Spotlight & Settings jump-bar
    bindDynamicIslandEvents();
    bindQuickLookEvents();
    bindSettingsSectionNav();
    setIslandIdle();
    // Ctrl+1…0 quick view switching
    bindQuickViewShortcuts();
    scheduleFirstRunHints();

    await loadConfig();

    // v1.1: restore AI chat conversations + provider selection
    await loadChatStore();

    await Promise.all([
      loadStatus(),
      loadStudioDetection(false),
      loadMCPServers(),
      loadTools(),
      loadSkills(),
      loadLogs()
    ]);

    renderAll();

    // Auto-select first tool / skill if available
    if (state.tools.length > 0 && !state.selectedToolKey) {
      selectPlaygroundTool(toolKey(state.tools[0]));
    }
    if (state.skills.length > 0 && !state.selectedSkillFilename) {
      openSkillInEditor(state.skills[0].filename);
    }

    startTimers();
    void checkSystemHardwareAndPrompt();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
