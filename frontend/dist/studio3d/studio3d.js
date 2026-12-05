// SPDX-License-Identifier: MIT
// CloudCode 3D Studio — Built-in Zero-Blender 3D Modeling, PBR Lighting, Procedural Textures & Export Studio
"use strict";

(function () {
  if (typeof THREE === "undefined") {
    console.error("[CloudCode 3D Studio] THREE is not loaded.");
    return;
  }

  // Enable accurate linear-working-space color management for Three.js r149 + sRGBEncoding
  // (ensures deep rich studio tones AND glTF 2.0 spec-compliant linear baseColorFactor exports)
  if (THREE.ColorManagement) {
    THREE.ColorManagement.legacyMode = false;
  }

  // ==================== CONSTANTS & THEME ====================
  const ROBLOX_STUD_METERS = 0.28;
  const DEG2RAD = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;
  const STORAGE_KEY_SCENE = "ccStudio3DScene";
  const STORAGE_KEY_THEME = "ccStudio3DTheme";
  const HOST_THEME_KEY = "cloudcode.theme";
  // "xmas" intentionally maps back to liquid-glass here (the studio keeps its
  // neutral pipeline; no dedicated studio xmas palette exists).
  const VALID_THEMES = new Set(["liquid-glass", "cloud-sky", "cloud-dark", "midnight-oled", "midnight-ink"]);

  const isEmbedded = (() => {
    try {
      return window.self !== window.top;
    } catch (_) {
      return true;
    }
  })();

  function normalizeStudioTheme(themeId) {
    const raw = String(themeId || "").trim().toLowerCase();
    if (VALID_THEMES.has(raw)) return raw;
    if (raw === "light") return "cloud-sky";
    if (raw === "dark") return "liquid-glass";
    return "liquid-glass";
  }

  function readInitialTheme() {
    try {
      const qs = new URLSearchParams(window.location.search);
      const fromQuery = qs.get("theme");
      if (fromQuery) return normalizeStudioTheme(fromQuery);
    } catch {}
    try {
      if (isEmbedded) {
        const hostTheme = localStorage.getItem(HOST_THEME_KEY);
        if (hostTheme) return normalizeStudioTheme(hostTheme);
      }
      const saved = localStorage.getItem(STORAGE_KEY_THEME);
      if (saved) return normalizeStudioTheme(saved);
    } catch {}
    return "liquid-glass";
  }

  let currentTheme = readInitialTheme();
  document.documentElement.classList.toggle("is-embedded", isEmbedded);
  document.documentElement.dataset.theme = currentTheme;

  // Mirror the host app's typography (font family + UI zoom) so the studio
  // matches the chosen typeface and scale. The host writes these keys into
  // localStorage; live updates arrive through the `storage` event.
  function applyHostTypography() {
    try {
      const stack = localStorage.getItem("cloudcode.fontStack");
      const zoom = parseFloat(localStorage.getItem("cloudcode.uiZoom"));
      if (stack) document.documentElement.style.setProperty("--font", stack);
      if (isFinite(zoom) && zoom > 0) {
        document.documentElement.style.setProperty("--ui-zoom", String(zoom));
      } else {
        document.documentElement.style.removeProperty("--ui-zoom");
      }
    } catch (_) { /* restricted contexts */ }
  }
  applyHostTypography();
  window.addEventListener("storage", (ev) => {
    if (ev.key === "cloudcode.fontStack" || ev.key === "cloudcode.uiZoom") applyHostTypography();
  });

  let currentShading = "rendered";
  let currentModelName = "HighPolyGTSupercar";
  let selectedObject = null;
  let collapsedUuids = new Set();
  let partCounter = 1;
  let saveTimer = null;
  let turntableEnabled = false;
  let lastBuildSpec = null;
  let lightingUserCustomized = false;
  let rigOverlayGroup = null;
  const rigState = {
    playing: false,
    clip: "none",
    time: 0,
    speed: 1.0,
    showSkeleton: false,
    selectedBone: null,
    manualPose: {}
  };

  // ==================== LIGHTING PRESETS ====================
  const LIGHTING_PRESETS = {
    studio: {
      label: "Studio 3-Point",
      exposure: 1.08,
      bgColor: "#0c0f15",
      floor: true,
      floorColor: "#1b202b",
      ambient: 0.42,
      hemiSky: "#dde4ef",
      hemiGround: "#0b0d12",
      keyColor: "#fff8f0",
      keyIntensity: 2.35,
      keyAngle: 40,
      keyElevation: 48,
      fillColor: "#9ebce6",
      fillIntensity: 0.54,
      rimColor: "#c8dcff",
      rimIntensity: 1.85,
      fog: false,
      fogColor: "#0c0f15",
      fogDensity: 0.022
    },
    daylight: {
      label: "Daylight",
      exposure: 1.12,
      bgColor: "#b7d3ee",
      floor: true,
      floorColor: "#cbd5e1",
      ambient: 1.08,
      hemiSky: "#e0f2fe",
      hemiGround: "#7b8794",
      keyColor: "#fff6e5",
      keyIntensity: 2.35,
      keyAngle: 36,
      keyElevation: 58,
      fillColor: "#cde4ff",
      fillIntensity: 0.7,
      rimColor: "#ffffff",
      rimIntensity: 0.7,
      fog: false,
      fogColor: "#c7dcf2",
      fogDensity: 0.015
    },
    sunset: {
      label: "Sunset",
      exposure: 1.2,
      bgColor: "#231526",
      floor: true,
      floorColor: "#261829",
      ambient: 0.64,
      hemiSky: "#ff9e68",
      hemiGround: "#291836",
      keyColor: "#ff8243",
      keyIntensity: 2.45,
      keyAngle: 68,
      keyElevation: 24,
      fillColor: "#7558ad",
      fillIntensity: 0.85,
      rimColor: "#ff4f79",
      rimIntensity: 1.7,
      fog: true,
      fogColor: "#28172c",
      fogDensity: 0.024
    },
    night: {
      label: "Night",
      exposure: 1.12,
      bgColor: "#080c16",
      floor: true,
      floorColor: "#0d1322",
      ambient: 0.42,
      hemiSky: "#3e5b99",
      hemiGround: "#060912",
      keyColor: "#8cb6ff",
      keyIntensity: 1.5,
      keyAngle: 128,
      keyElevation: 48,
      fillColor: "#2c4170",
      fillIntensity: 0.48,
      rimColor: "#38bdf8",
      rimIntensity: 1.85,
      fog: true,
      fogColor: "#090e1a",
      fogDensity: 0.032
    },
    cyberpunk: {
      label: "Cyberpunk Neon",
      exposure: 1.28,
      bgColor: "#0b0718",
      floor: true,
      floorColor: "#110a24",
      ambient: 0.56,
      hemiSky: "#ff3ea5",
      hemiGround: "#0a1c36",
      keyColor: "#ff2e97",
      keyIntensity: 2.35,
      keyAngle: 35,
      keyElevation: 44,
      fillColor: "#7c3aed",
      fillIntensity: 0.95,
      rimColor: "#00f0ff",
      rimIntensity: 2.65,
      fog: true,
      fogColor: "#110928",
      fogDensity: 0.028
    },
    dramatic: {
      label: "Dramatic Rim",
      exposure: 1.22,
      bgColor: "#08090d",
      floor: true,
      floorColor: "#0f1118",
      ambient: 0.24,
      hemiSky: "#94a3b8",
      hemiGround: "#050608",
      keyColor: "#fff1dc",
      keyIntensity: 2.65,
      keyAngle: 58,
      keyElevation: 36,
      fillColor: "#334155",
      fillIntensity: 0.22,
      rimColor: "#bae6fd",
      rimIntensity: 2.9,
      fog: false,
      fogColor: "#08090d",
      fogDensity: 0.02
    },
    clay: {
      label: "Clay",
      exposure: 1.05,
      bgColor: "#d6dce5",
      floor: true,
      floorColor: "#cad1dc",
      ambient: 1.25,
      hemiSky: "#ffffff",
      hemiGround: "#94a3b8",
      keyColor: "#ffffff",
      keyIntensity: 1.45,
      keyAngle: 45,
      keyElevation: 55,
      fillColor: "#e2e8f0",
      fillIntensity: 0.92,
      rimColor: "#f8fafc",
      rimIntensity: 0.78,
      fog: false,
      fogColor: "#d6dce5",
      fogDensity: 0.015
    }
  };

  const lightingState = {
    preset: "studio",
    ...LIGHTING_PRESETS.studio
  };

  // ==================== PROCEDURAL 512x512 TEXTURES ====================
  const TEXTURE_CATALOG = [
    { id: "none", label: "None" },
    { id: "studs", label: "Studs" },
    { id: "wood", label: "Wood" },
    { id: "brick", label: "Brick" },
    { id: "metal", label: "Metal" },
    { id: "carbon", label: "Carbon" },
    { id: "checker", label: "Checker" },
    { id: "concrete", label: "Concrete" },
    { id: "marble", label: "Marble" },
    { id: "grid", label: "Neon Grid" }
  ];

  const textureCanvasCache = new Map();
  const textureThumbCache = new Map();

  function makeSeededRng(seedStart) {
    let s = seedStart >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function generateProceduralCanvas(texId) {
    if (texId === "none") return null;
    if (textureCanvasCache.has(texId)) return textureCanvasCache.get(texId);

    const S = 512;
    const canvas = document.createElement("canvas");
    canvas.width = S;
    canvas.height = S;
    const ctx = canvas.getContext("2d");
    const rand = makeSeededRng(1337 + texId.split("").reduce((a, c) => a * 31 + c.charCodeAt(0), 7));

    if (texId === "studs") {
      // Classic Roblox 4x4 square beveled studs (clean-room SDF match to classic Roblox stud texture, neutral for tinting)
      const cells = 4;
      const cell = S / cells;
      const halfOut = 0.295;
      const rOut = 0.125;
      const bevelW = 0.125;
      const baseVal = 226;
      const plateauVal = 238;
      const invSqrt2 = 0.70710678;

      const sdRoundBox = (px, py, half, r) => {
        const b = half - r;
        const qx = Math.abs(px) - b;
        const qy = Math.abs(py) - b;
        const ox = Math.max(qx, 0);
        const oy = Math.max(qy, 0);
        return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
      };

      const img = ctx.createImageData(S, S);
      const data = img.data;
      const eps = 0.0025;

      for (let pyIdx = 0; pyIdx < S; pyIdx++) {
        const cyLocal = ((pyIdx % cell) + 0.5) / cell - 0.5;
        for (let pxIdx = 0; pxIdx < S; pxIdx++) {
          const cxLocal = ((pxIdx % cell) + 0.5) / cell - 0.5;
          const d = sdRoundBox(cxLocal, cyLocal, halfOut, rOut);
          let lum = baseVal;

          if (d >= 0) {
            // Soft outer plastic edge falloff so square studs stay readable even on bright white parts
            if (d < 0.018) {
              const gx = sdRoundBox(cxLocal + eps, cyLocal, halfOut, rOut) - sdRoundBox(cxLocal - eps, cyLocal, halfOut, rOut);
              const gy = sdRoundBox(cxLocal, cyLocal + eps, halfOut, rOut) - sdRoundBox(cxLocal, cyLocal - eps, halfOut, rOut);
              const glen = Math.hypot(gx, gy) || 1;
              const ndotl = (gx / glen) * invSqrt2 + (gy / glen) * (-invSqrt2);
              const aa = 1 - d / 0.018;
              lum = baseVal - aa * (ndotl >= 0 ? 7 : 12);
            }
          } else if (d <= -bevelW) {
            // Flat raised square plateau
            lum = plateauVal;
            const innerRim = (-d) - bevelW;
            if (innerRim < 0.012) {
              const gx = sdRoundBox(cxLocal + eps, cyLocal, halfOut, rOut) - sdRoundBox(cxLocal - eps, cyLocal, halfOut, rOut);
              const gy = sdRoundBox(cxLocal, cyLocal + eps, halfOut, rOut) - sdRoundBox(cxLocal, cyLocal - eps, halfOut, rOut);
              const glen = Math.hypot(gx, gy) || 1;
              const ndotl = (gx / glen) * invSqrt2 + (gy / glen) * (-invSqrt2);
              const edgeW = 1 - innerRim / 0.012;
              lum = plateauVal + edgeW * (ndotl >= 0 ? 12 : -22);
            }
          } else {
            // Sloped bevel band (d in [-bevelW, 0]): top-right lit highlight, left-bottom dark L-shadow
            const gx = sdRoundBox(cxLocal + eps, cyLocal, halfOut, rOut) - sdRoundBox(cxLocal - eps, cyLocal, halfOut, rOut);
            const gy = sdRoundBox(cxLocal, cyLocal + eps, halfOut, rOut) - sdRoundBox(cxLocal, cyLocal - eps, halfOut, rOut);
            const glen = Math.hypot(gx, gy) || 1;
            const ndotl = (gx / glen) * invSqrt2 + (gy / glen) * (-invSqrt2);
            const t = Math.min(1, Math.max(0, -d / bevelW)); // 0 at outer rim -> 1 at plateau
            const env = Math.sin(t * Math.PI);
            // Twin glossy bevel ridges matching classic molded Roblox plastic
            const twin = 0.80 + 0.20 * Math.cos((t - 0.5) * Math.PI * 3.0);
            const baseRamp = baseVal + (plateauVal - baseVal) * t;
            if (ndotl >= 0) {
              const strength = Math.pow(ndotl, 0.72) * env * twin;
              lum = baseRamp + strength * 30;
            } else {
              const shadowBias = 0.78 + 0.44 * t; // Slightly deeper shadow near inner slope
              const strength = Math.pow(-ndotl, 0.72) * env * shadowBias;
              lum = baseRamp - strength * 116;
            }
          }

          const v = Math.max(0, Math.min(255, Math.round(lum)));
          const idx = (pyIdx * S + pxIdx) * 4;
          data[idx] = v;
          data[idx + 1] = v;
          data[idx + 2] = v;
          data[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    } else if (texId === "wood") {
      // Planks + wavy organic wood grain
      ctx.fillStyle = "#d8c4a8";
      ctx.fillRect(0, 0, S, S);
      const planks = 6;
      const ph = S / planks;
      for (let p = 0; p < planks; p++) {
        const y0 = p * ph;
        const tone = 200 + Math.floor((rand() - 0.5) * 28);
        ctx.fillStyle = "rgb(" + tone + "," + Math.round(tone * 0.91) + "," + Math.round(tone * 0.8) + ")";
        ctx.fillRect(0, y0, S, ph);
        // Grain fibers
        for (let g = 0; g < 36; g++) {
          const gy = y0 + rand() * ph;
          const dark = 130 + Math.floor(rand() * 75);
          ctx.strokeStyle = "rgba(" + dark + "," + Math.round(dark * 0.82) + "," + Math.round(dark * 0.65) + ",0.35)";
          ctx.lineWidth = 0.8 + rand() * 1.9;
          ctx.beginPath();
          ctx.moveTo(0, gy);
          const wave = (rand() - 0.5) * 14;
          ctx.bezierCurveTo(S * 0.33, gy + wave, S * 0.66, gy - wave * 0.7, S, gy + (rand() - 0.5) * 4);
          ctx.stroke();
        }
        // Subtle knot on some planks
        if (p % 2 === 1) {
          const kx = 80 + rand() * (S - 160);
          const ky = y0 + ph * (0.35 + rand() * 0.3);
          for (let kr = 3; kr <= 18; kr += 3) {
            ctx.beginPath();
            ctx.ellipse(kx, ky, kr * 2.1, kr * 0.65, 0, 0, Math.PI * 2);
            ctx.strokeStyle = "rgba(95, 70, 50, 0.25)";
            ctx.lineWidth = 1.2;
            ctx.stroke();
          }
        }
        // Horizontal plank groove
        ctx.fillStyle = "rgba(55, 40, 28, 0.55)";
        ctx.fillRect(0, y0, S, 3);
        ctx.fillStyle = "rgba(255, 245, 232, 0.25)";
        ctx.fillRect(0, y0 + 3, S, 1.5);
        // Staggered vertical seam
        const vx = Math.floor(((p * 173 + 91) % S));
        ctx.fillStyle = "rgba(55, 40, 28, 0.5)";
        ctx.fillRect(vx, y0, 3, ph);
      }
    } else if (texId === "brick") {
      // Staggered running-bond masonry + mortar + grit
      ctx.fillStyle = "#b7bcc4";
      ctx.fillRect(0, 0, S, S);
      const rows = 8;
      const cols = 4;
      const bh = S / rows;
      const bw = S / cols;
      const mortar = 6;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) ? bw * 0.5 : 0;
        for (let c = -1; c <= cols; c++) {
          const x = c * bw + offset + mortar * 0.5;
          const y = r * bh + mortar * 0.5;
          const w = bw - mortar;
          const h = bh - mortar;
          const shade = 212 + Math.floor((rand() - 0.5) * 34);
          ctx.fillStyle = "rgb(" + shade + "," + Math.round(shade * 0.96) + "," + Math.round(shade * 0.94) + ")";
          ctx.fillRect(x, y, w, h);
          // Top-left bevel highlight
          ctx.fillStyle = "rgba(255,255,255,0.28)";
          ctx.fillRect(x, y, w, 3);
          ctx.fillRect(x, y, 3, h);
          // Bottom-right bevel shadow
          ctx.fillStyle = "rgba(40,35,35,0.25)";
          ctx.fillRect(x, y + h - 3, w, 3);
          ctx.fillRect(x + w - 3, y, 3, h);
        }
      }
      for (let i = 0; i < 4200; i++) {
        const v = 135 + Math.floor(rand() * 110);
        ctx.fillStyle = "rgba(" + v + "," + v + "," + v + ",0.22)";
        ctx.fillRect(rand() * S, rand() * S, 2, 2);
      }
    } else if (texId === "metal") {
      // Brushed anisotropic directional streaks
      const bgGrad = ctx.createLinearGradient(0, 0, 0, S);
      bgGrad.addColorStop(0, "#dfe4ec");
      bgGrad.addColorStop(0.5, "#f2f5fa");
      bgGrad.addColorStop(1, "#cfd6e0");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, S, S);
      for (let i = 0; i < 900; i++) {
        const y = rand() * S;
        const v = 165 + Math.floor(rand() * 90);
        ctx.strokeStyle = "rgba(" + v + "," + v + "," + Math.min(255, v + 5) + "," + (0.14 + rand() * 0.24) + ")";
        ctx.lineWidth = 0.7 + rand() * 1.4;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(S, y + (rand() - 0.5) * 3);
        ctx.stroke();
      }
    } else if (texId === "carbon") {
      // Crisp 2x2 diagonal twill carbon-fiber weave
      ctx.fillStyle = "#22262f";
      ctx.fillRect(0, 0, S, S);
      const cell = 16;
      const n = S / cell;
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const phase = (x + y) % 4;
          const px = x * cell;
          const py = y * cell;
          const horizontal = phase < 2;
          const grad = horizontal
            ? ctx.createLinearGradient(px, py, px + cell, py)
            : ctx.createLinearGradient(px, py, px, py + cell);
          if (phase === 0 || phase === 2) {
            grad.addColorStop(0, "#3b4252");
            grad.addColorStop(0.5, "#8792a6");
            grad.addColorStop(1, "#2f3542");
          } else {
            grad.addColorStop(0, "#242934");
            grad.addColorStop(0.5, "#596275");
            grad.addColorStop(1, "#1b1f29");
          }
          ctx.fillStyle = grad;
          ctx.fillRect(px + 1, py + 1, cell - 2, cell - 2);
        }
      }
    } else if (texId === "checker") {
      const cells = 8;
      const step = S / cells;
      for (let y = 0; y < cells; y++) {
        for (let x = 0; x < cells; x++) {
          ctx.fillStyle = (x + y) % 2 === 0 ? "#f3f5f9" : "#3a4152";
          ctx.fillRect(x * step, y * step, step, step);
        }
      }
    } else if (texId === "concrete") {
      // Architectural speckled concrete with subtle blotches & pores
      ctx.fillStyle = "#cfd4dc";
      ctx.fillRect(0, 0, S, S);
      for (let i = 0; i < 120; i++) {
        const v = 168 + Math.floor(rand() * 58);
        ctx.fillStyle = "rgba(" + v + "," + v + "," + v + ",0.16)";
        ctx.beginPath();
        ctx.arc(rand() * S, rand() * S, 12 + rand() * 38, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < 8500; i++) {
        const v = 110 + Math.floor(rand() * 140);
        ctx.fillStyle = "rgba(" + v + "," + v + "," + v + ",0.28)";
        const sz = 1 + Math.floor(rand() * 2.5);
        ctx.fillRect(rand() * S, rand() * S, sz, sz);
      }
      // Faint formwork seam
      ctx.strokeStyle = "rgba(80, 86, 98, 0.25)";
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, S - 2, S - 2);
    } else if (texId === "marble") {
      // Veined Carrara marble
      ctx.fillStyle = "#eff2f6";
      ctx.fillRect(0, 0, S, S);
      // Soft mineral clouds
      for (let i = 0; i < 60; i++) {
        const v = 185 + Math.floor(rand() * 55);
        ctx.fillStyle = "rgba(" + v + "," + v + "," + (v + 4) + ",0.15)";
        ctx.beginPath();
        ctx.ellipse(rand() * S, rand() * S, 35 + rand() * 75, 16 + rand() * 40, rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      // Layered organic veins
      for (let v = 0; v < 16; v++) {
        let px = rand() * S;
        let py = rand() * S;
        const primary = v < 6;
        ctx.strokeStyle = primary ? "rgba(96, 106, 122, 0.42)" : "rgba(140, 150, 166, 0.25)";
        ctx.lineWidth = primary ? 2.4 : 1.1;
        ctx.beginPath();
        ctx.moveTo(px, py);
        for (let step = 0; step < 12; step++) {
          const nx = px + (rand() - 0.35) * 78;
          const ny = py + (rand() - 0.45) * 68;
          ctx.quadraticCurveTo((px + nx) * 0.5 + (rand() - 0.5) * 26, (py + ny) * 0.5 + (rand() - 0.5) * 26, nx, ny);
          px = nx;
          py = ny;
        }
        ctx.stroke();
      }
    } else if (texId === "grid") {
      // Cyberpunk neon technical grid
      ctx.fillStyle = "#121828";
      ctx.fillRect(0, 0, S, S);
      // Sub-grid
      ctx.strokeStyle = "rgba(110, 210, 255, 0.16)";
      ctx.lineWidth = 1;
      for (let i = 0; i <= 16; i++) {
        const p = i * (S / 16);
        ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, S); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(S, p); ctx.stroke();
      }
      // Primary glowing neon lines
      ctx.shadowColor = "#38bdf8";
      ctx.shadowBlur = 10;
      ctx.strokeStyle = "#e0f7ff";
      ctx.lineWidth = 2.5;
      for (let i = 0; i <= 4; i++) {
        const p = i * (S / 4);
        ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, S); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(S, p); ctx.stroke();
      }
      ctx.shadowBlur = 0;
      // Intersection nodes
      ctx.fillStyle = "#ffffff";
      for (let y = 0; y <= 4; y++) {
        for (let x = 0; x <= 4; x++) {
          ctx.beginPath();
          ctx.arc(x * (S / 4), y * (S / 4), 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    textureCanvasCache.set(texId, canvas);
    return canvas;
  }

  function getTextureThumbDataUrl(texId) {
    if (texId === "none") return "";
    if (textureThumbCache.has(texId)) return textureThumbCache.get(texId);
    const src = generateProceduralCanvas(texId);
    if (!src) return "";
    const thumb = document.createElement("canvas");
    thumb.width = 48;
    thumb.height = 48;
    thumb.getContext("2d").drawImage(src, 0, 0, 48, 48);
    const url = thumb.toDataURL("image/png");
    textureThumbCache.set(texId, url);
    return url;
  }

  function makeTexture(texId, repeatX, repeatY) {
    const id = String(texId || "none").toLowerCase();
    if (id === "none") return null;
    const canvas = generateProceduralCanvas(id);
    if (!canvas) return null;
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    let rx = repeatX;
    let ry = repeatY;
    if (Array.isArray(repeatX)) {
      rx = Number(repeatX[0]);
      ry = Number(repeatX[1] !== undefined ? repeatX[1] : repeatX[0]);
    } else if (ry === undefined && Number.isFinite(rx)) {
      ry = rx;
    }
    tex.repeat.set(
      Number.isFinite(rx) && rx > 0 ? rx : 1,
      Number.isFinite(ry) && ry > 0 ? ry : 1
    );
    tex.encoding = THREE.sRGBEncoding;
    if (renderer && renderer.capabilities) {
      tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);
    }
    tex.needsUpdate = true;
    return tex;
  }

  // ==================== THREE.JS SCENE & RENDERER ====================
  const canvas = document.getElementById("viewport");
  const viewportWrap = document.getElementById("viewport-wrap");

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: true,
    alpha: false,
    powerPreference: "high-performance"
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = lightingState.exposure;
  renderer.outputEncoding = THREE.sRGBEncoding;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(lightingState.bgColor);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 400);

  // Build procedural PMREM Automotive Photo-Studio Cove Environment Map:
  // Crisp overhead softbox light strips + warm/cool side rim bounce panels over a deep dark charcoal cove
  // (keeps matte vulcanized black rubber deep black while automotive clearcoat, glass & alloy pop!)
  let envRenderTarget = null;
  function buildStudioEnvironment() {
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0x0a0c12);

      const disposables = [];
      const addLightPanel = (w, h, colorRGB, pos, lookAtTarget, rotX) => {
        const g = new THREE.PlaneGeometry(w, h);
        const c = Array.isArray(colorRGB)
          ? new THREE.Color().setRGB(colorRGB[0], colorRGB[1], colorRGB[2])
          : new THREE.Color(colorRGB);
        const m = new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide });
        const mesh = new THREE.Mesh(g, m);
        mesh.position.set(pos[0], pos[1], pos[2]);
        if (lookAtTarget) {
          mesh.lookAt(lookAtTarget[0], lookAtTarget[1], lookAtTarget[2]);
        } else if (typeof rotX === "number") {
          mesh.rotation.x = rotX;
        }
        envScene.add(mesh);
        disposables.push(g, m);
        return mesh;
      };

      // Primary center overhead automotive light-tunnel softbox strip (crisp specular ribbon on hood & roof)
      addLightPanel(2.8, 16.0, [2.15, 2.12, 2.05], [0, 7.6, 0], null, Math.PI / 2);

      // Twin flanking overhead softbox light bars (sculpts fender shoulders & cabin side curvature)
      addLightPanel(1.15, 14.5, [1.55, 1.58, 1.66], [4.6, 6.4, 0], [0, 0.7, 0]);
      addLightPanel(1.15, 14.5, [1.55, 1.58, 1.66], [-4.6, 6.4, 0], [0, 0.7, 0]);

      // Warm key-side rim bounce panel
      addLightPanel(8.2, 1.9, [1.32, 1.12, 0.88], [9.8, 2.5, 4.2], [0, 0.65, 0]);

      // Cool fill-side rim bounce panel
      addLightPanel(8.2, 1.85, [0.76, 0.98, 1.32], [-9.8, 2.35, 3.6], [0, 0.65, 0]);

      // Crisp rear horizon rim bar (highlights rear haunches, spoiler airfoil & diffuser edges)
      addLightPanel(11.5, 1.3, [1.18, 1.24, 1.38], [0, 3.4, -10.5], [0, 0.6, 0]);

      // Front subtle low catchlight strip (picks up front nose crease & LED lens reflections)
      addLightPanel(6.5, 1.1, [0.95, 0.98, 1.05], [0, 2.4, 10.5], [0, 0.55, 0]);

      // Subtle mid-charcoal studio horizon bands (gives glossy clearcoat authentic studio horizon falloff)
      addLightPanel(22, 1.4, 0x1d212b, [11.5, 0.9, 0], [0, 0.9, 0]);
      addLightPanel(22, 1.4, 0x1d212b, [-11.5, 0.9, 0], [0, 0.9, 0]);

      // Dark charcoal matte studio floor cove (prevents underside washout on tires & lower sills)
      addLightPanel(28, 28, 0x0b0d12, [0, -4.2, 0], null, -Math.PI / 2);

      if (envRenderTarget) envRenderTarget.dispose();
      envRenderTarget = pmrem.fromScene(envScene, 0.025);
      scene.environment = envRenderTarget.texture;
      for (const d of disposables) d.dispose();
      pmrem.dispose();
    } catch (err) {
      console.warn("[Studio3D] PMREM environment fallback:", err);
    }
  }
  buildStudioEnvironment();

  // Studio Rig Group (EXCLUDED from exports)
  const studioRigGroup = new THREE.Group();
  studioRigGroup.name = "__StudioRig__";
  scene.add(studioRigGroup);

  const hemiLight = new THREE.HemisphereLight(0xe6eef8, 0x0e1118, lightingState.ambient);
  hemiLight.position.set(0, 20, 0);
  studioRigGroup.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff8f0, lightingState.keyIntensity);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.width = 2048;
  keyLight.shadow.mapSize.height = 2048;
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 48;
  keyLight.shadow.camera.left = -6.5;
  keyLight.shadow.camera.right = 6.5;
  keyLight.shadow.camera.top = 6.5;
  keyLight.shadow.camera.bottom = -6.5;
  keyLight.shadow.bias = -0.00025;
  keyLight.shadow.normalBias = 0.018;
  keyLight.shadow.radius = 2.4;
  studioRigGroup.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xa8c7f0, lightingState.fillIntensity);
  fillLight.position.set(-8.5, 4.8, 4.2);
  studioRigGroup.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xc8dcff, lightingState.rimIntensity);
  rimLight.position.set(-2.2, 5.8, -9.5);
  studioRigGroup.add(rimLight);

  const customLightsGroup = new THREE.Group();
  customLightsGroup.name = "__CustomLights__";
  studioRigGroup.add(customLightsGroup);

  // Procedural smooth cyclorama studio floor spotlight + radial alpha fade (melts seamlessly into backdrop with zero horizon edge)
  function createCycloramaFloorTextures() {
    const S = 512;
    const cx = S * 0.5;

    const cCol = document.createElement("canvas");
    cCol.width = S;
    cCol.height = S;
    const ctxCol = cCol.getContext("2d");
    const gCol = ctxCol.createRadialGradient(cx, cx, S * 0.01, cx, cx, S * 0.49);
    gCol.addColorStop(0.0, "#dce3ee");
    gCol.addColorStop(0.22, "#9ca5b6");
    gCol.addColorStop(0.48, "#525a6a");
    gCol.addColorStop(0.78, "#282d38");
    gCol.addColorStop(1.0, "#141820");
    ctxCol.fillStyle = gCol;
    ctxCol.fillRect(0, 0, S, S);
    const mapTex = new THREE.CanvasTexture(cCol);
    mapTex.encoding = THREE.sRGBEncoding;
    mapTex.needsUpdate = true;

    const cAlpha = document.createElement("canvas");
    cAlpha.width = S;
    cAlpha.height = S;
    const ctxA = cAlpha.getContext("2d");
    const gA = ctxA.createRadialGradient(cx, cx, S * 0.05, cx, cx, S * 0.49);
    gA.addColorStop(0.0, "#ffffff");
    gA.addColorStop(0.45, "#e6e6e6");
    gA.addColorStop(0.72, "#787878");
    gA.addColorStop(0.92, "#181818");
    gA.addColorStop(1.0, "#000000");
    ctxA.fillStyle = gA;
    ctxA.fillRect(0, 0, S, S);
    const alphaTex = new THREE.CanvasTexture(cAlpha);
    alphaTex.needsUpdate = true;

    return { mapTex, alphaTex };
  }

  // Studio Cyclorama Floor Plane + Shadow Catcher
  const floorGroup = new THREE.Group();
  floorGroup.name = "__StudioFloor__";
  const floorCyclo = createCycloramaFloorTextures();
  const floorDiscMat = new THREE.MeshStandardMaterial({
    color: lightingState.floorColor,
    map: floorCyclo.mapTex,
    alphaMap: floorCyclo.alphaTex,
    transparent: true,
    depthWrite: false,
    roughness: 0.56,
    metalness: 0.14,
    envMapIntensity: 0.42
  });
  const floorDisc = new THREE.Mesh(new THREE.PlaneGeometry(46, 46), floorDiscMat);
  floorDisc.rotation.x = -Math.PI / 2;
  floorDisc.position.y = -0.002;
  floorDisc.receiveShadow = true;
  floorGroup.add(floorDisc);

  const shadowCatcher = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 46),
    new THREE.ShadowMaterial({ opacity: 0.62 })
  );
  shadowCatcher.rotation.x = -Math.PI / 2;
  shadowCatcher.position.y = 0.0005;
  shadowCatcher.receiveShadow = true;
  floorGroup.add(shadowCatcher);
  studioRigGroup.add(floorGroup);

  // Subtle Studio Grid
  let gridHelper = new THREE.GridHelper(20, 20, 0x303a4f, 0x191f2c);
  gridHelper.position.y = 0.002;
  gridHelper.material.transparent = true;
  gridHelper.material.opacity = 0.18;
  studioRigGroup.add(gridHelper);

  function fitShadowCameraToModel() {
    if (!modelRoot) return;
    modelRoot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(modelRoot);
    let extent = 5.5;
    if (!box.isEmpty()) {
      const sz = box.getSize(new THREE.Vector3());
      const c = box.getCenter(new THREE.Vector3());
      const maxSpan = Math.max(sz.x, sz.y, sz.z, 2.0);
      extent = clampNum(maxSpan * 1.18 + Math.max(Math.abs(c.x), Math.abs(c.z)) * 0.5, 4.5, 28);
    }
    keyLight.shadow.camera.left = -extent;
    keyLight.shadow.camera.right = extent;
    keyLight.shadow.camera.top = extent;
    keyLight.shadow.camera.bottom = -extent;
    keyLight.shadow.camera.far = Math.max(40, extent * 5);
    keyLight.shadow.camera.updateProjectionMatrix();
  }

  // Helper Group (Selection highlight — EXCLUDED from exports & hidden during renders)
  const helperGroup = new THREE.Group();
  helperGroup.name = "__SelectionHelpers__";
  scene.add(helperGroup);

  let selectionBoxHelper = null;

  // User Model Root (ONLY this group is exported, inspected, and raycasted!)
  const modelRoot = new THREE.Group();
  modelRoot.name = currentModelName;
  scene.add(modelRoot);

  // Clay material for Solid shading mode
  const solidClayMaterial = new THREE.MeshStandardMaterial({
    color: 0xcbd2de,
    roughness: 0.78,
    metalness: 0.04,
    flatShading: false
  });

  // ==================== SMOOTH SPHERICAL ORBIT / PAN / ZOOM CAMERA ====================
  const camCtrl = (() => {
    const target = new THREE.Vector3(0, 0.7, 0);
    const desiredTarget = target.clone();
    const state = {
      radius: 6.4,
      theta: 0.68,
      phi: 1.12,
      desiredRadius: 6.4,
      desiredTheta: 0.68,
      desiredPhi: 1.12
    };

    let mode = null; // "orbit" | "pan"
    let downX = 0;
    let downY = 0;
    let lastX = 0;
    let lastY = 0;
    let movedDist = 0;
    let pinchDist = 0;

    function clamp(v, lo, hi) {
      return Math.max(lo, Math.min(hi, v));
    }

    function applyImmediate() {
      target.copy(desiredTarget);
      state.radius = state.desiredRadius;
      state.theta = state.desiredTheta;
      state.phi = state.desiredPhi;
      syncCameraPosition();
    }

    function syncCameraPosition() {
      const sinPhi = Math.sin(state.phi);
      camera.position.set(
        target.x + state.radius * sinPhi * Math.sin(state.theta),
        target.y + state.radius * Math.cos(state.phi),
        target.z + state.radius * sinPhi * Math.cos(state.theta)
      );
      camera.lookAt(target);
      camera.updateMatrixWorld();
    }

    function update(dt) {
      if (turntableEnabled && !mode) {
        state.desiredTheta += dt * 0.42;
      }
      const k = 1 - Math.exp(-13 * Math.min(dt, 0.05));
      target.lerp(desiredTarget, k);
      state.radius += (state.desiredRadius - state.radius) * k;
      state.theta += (state.desiredTheta - state.theta) * k;
      state.phi += (state.desiredPhi - state.phi) * k;
      syncCameraPosition();
    }

    function panByPixels(dx, dy) {
      const right = new THREE.Vector3();
      const up = new THREE.Vector3();
      camera.matrixWorld.extractBasis(right, up, new THREE.Vector3());
      const scale = state.desiredRadius * 0.00145;
      desiredTarget.addScaledVector(right, -dx * scale);
      desiredTarget.addScaledVector(up, dy * scale);
    }

    function setView(angle, immediate) {
      const views = {
        three_quarter: { theta: 0.68, phi: 1.14 },
        front: { theta: 0, phi: Math.PI * 0.5 - 0.06 },
        side: { theta: Math.PI * 0.5, phi: Math.PI * 0.5 - 0.06 },
        back: { theta: Math.PI, phi: Math.PI * 0.5 - 0.06 },
        rear: { theta: Math.PI, phi: Math.PI * 0.5 - 0.06 },
        rear_three_quarter: { theta: Math.PI + 0.65, phi: 1.14 },
        top: { theta: 0.01, phi: 0.07 }
      };
      const v = views[angle];
      if (!v) return;
      state.desiredTheta = v.theta;
      state.desiredPhi = v.phi;
      if (immediate) applyImmediate();
    }

    function frameObject(obj, immediate, keepAngles) {
      const box = new THREE.Box3();
      if (obj) {
        obj.updateMatrixWorld(true);
        box.setFromObject(obj);
      }
      if (box.isEmpty()) {
        desiredTarget.set(0, 0.6, 0);
        state.desiredRadius = 5.5;
      } else {
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const radius = Math.max(size.length() * 0.5, 0.45);
        desiredTarget.copy(center);
        const fovRad = (camera.fov * Math.PI) / 180;
        const aspect = Math.max(camera.aspect || 1, 0.5);
        const horizFov = 2 * Math.atan(Math.tan(fovRad * 0.5) * aspect);
        const limitingFov = Math.min(fovRad, horizFov);
        state.desiredRadius = clamp((radius / Math.sin(limitingFov * 0.5)) * 1.16, 1.4, 120);
      }
      if (!keepAngles) {
        state.desiredTheta = 0.68;
        state.desiredPhi = 1.14;
      }
      if (immediate) applyImmediate();
    }

    function getSnapshot() {
      return {
        target: target.clone(),
        desiredTarget: desiredTarget.clone(),
        radius: state.radius,
        theta: state.theta,
        phi: state.phi,
        desiredRadius: state.desiredRadius,
        desiredTheta: state.desiredTheta,
        desiredPhi: state.desiredPhi
      };
    }

    function restoreSnapshot(snap) {
      target.copy(snap.target);
      desiredTarget.copy(snap.desiredTarget);
      state.radius = snap.radius;
      state.theta = snap.theta;
      state.phi = snap.phi;
      state.desiredRadius = snap.desiredRadius;
      state.desiredTheta = snap.desiredTheta;
      state.desiredPhi = snap.desiredPhi;
      syncCameraPosition();
    }

    canvas.addEventListener("contextmenu", (e) => e.preventDefault());

    canvas.addEventListener("pointerdown", (e) => {
      if (e.button === 0 && !e.shiftKey) mode = "orbit";
      else if (e.button === 2 || e.button === 1 || (e.button === 0 && e.shiftKey)) mode = "pan";
      else return;
      downX = lastX = e.clientX;
      downY = lastY = e.clientY;
      movedDist = 0;
      try { canvas.setPointerCapture(e.pointerId); } catch {}
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!mode) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      movedDist += Math.hypot(dx, dy);
      if (mode === "orbit") {
        state.desiredTheta -= dx * 0.0075;
        state.desiredPhi = clamp(state.desiredPhi - dy * 0.0075, 0.06, Math.PI - 0.06);
      } else if (mode === "pan") {
        panByPixels(dx, dy);
      }
    });

    canvas.addEventListener("pointerup", (e) => {
      const wasClick = mode === "orbit" && movedDist < 5 && Math.hypot(e.clientX - downX, e.clientY - downY) < 5;
      mode = null;
      try { canvas.releasePointerCapture(e.pointerId); } catch {}
      if (wasClick) {
        pickObjectAtClientPoint(e.clientX, e.clientY);
      }
    });

    canvas.addEventListener("pointercancel", () => { mode = null; });

    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      const factor = Math.exp(e.deltaY * 0.0011);
      state.desiredRadius = clamp(state.desiredRadius * factor, 0.35, 160);
    }, { passive: false });

    canvas.addEventListener("touchstart", (e) => {
      if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        pinchDist = Math.hypot(dx, dy);
      }
    }, { passive: true });

    canvas.addEventListener("touchmove", (e) => {
      if (e.touches.length === 2 && pinchDist > 0) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const d = Math.hypot(dx, dy);
        if (d > 0) {
          state.desiredRadius = clamp(state.desiredRadius * (pinchDist / d), 0.35, 160);
          pinchDist = d;
        }
      }
    }, { passive: true });

    syncCameraPosition();

    return { update, setView, frameObject, applyImmediate, getSnapshot, restoreSnapshot, target };
  })();

  // ==================== LIGHTING ENGINE ====================
  function updateKeyLightPosition() {
    const rad = (lightingState.keyAngle || 42) * DEG2RAD;
    const elev = (lightingState.keyElevation || 50) * DEG2RAD;
    const dist = 12;
    keyLight.position.set(
      dist * Math.cos(elev) * Math.sin(rad),
      Math.max(1.5, dist * Math.sin(elev)),
      dist * Math.cos(elev) * Math.cos(rad)
    );
  }

  function clearCustomLights() {
    while (customLightsGroup.children.length) {
      customLightsGroup.remove(customLightsGroup.children[0]);
    }
  }

  function applyCustomLightsArray(lightsArr) {
    if (!Array.isArray(lightsArr)) return;
    clearCustomLights();
    for (const def of lightsArr) {
      if (!def || typeof def !== "object") continue;
      const t = String(def.type || "point").toLowerCase();
      const col = parseColor(def.color, 0xffffff);
      const intensity = Number.isFinite(def.intensity) ? def.intensity : 1.5;
      let l = null;
      if (t === "directional") {
        l = new THREE.DirectionalLight(col, intensity);
      } else if (t === "spot") {
        l = new THREE.SpotLight(col, intensity, def.distance || 30, def.angle || Math.PI / 4, def.penumbra || 0.3);
      } else if (t === "ambient") {
        l = new THREE.AmbientLight(col, intensity);
      } else if (t === "hemisphere") {
        l = new THREE.HemisphereLight(col, parseColor(def.groundColor, 0x222233), intensity);
      } else {
        l = new THREE.PointLight(col, intensity, def.distance || 25, def.decay || 1.5);
      }
      if (def.pos || def.position) {
        const p = parseVec3(def.pos || def.position, [0, 4, 0]);
        l.position.set(p[0], p[1], p[2]);
      }
      customLightsGroup.add(l);
    }
  }

  function setLighting(opts) {
    const args = typeof opts === "string" ? { preset: opts } : (opts || {});
    if (args.preset && LIGHTING_PRESETS[args.preset]) {
      Object.assign(lightingState, { preset: args.preset }, LIGHTING_PRESETS[args.preset]);
    }

    if (typeof args.exposure === "number") lightingState.exposure = clampNum(args.exposure, 0.2, 3.0);
    if (args.bgColor || args.background) {
      lightingState.bgColor = toHexString(args.bgColor || args.background, lightingState.bgColor);
    }
    if (typeof args.floor === "boolean") lightingState.floor = args.floor;
    if (args.floorColor) lightingState.floorColor = toHexString(args.floorColor, lightingState.floorColor);
    if (typeof args.ambient === "number") lightingState.ambient = clampNum(args.ambient, 0, 4);

    if (typeof args.key === "number") {
      lightingState.keyIntensity = clampNum(args.key, 0, 8);
    } else if (args.key && typeof args.key === "object") {
      if (args.key.color) lightingState.keyColor = toHexString(args.key.color, lightingState.keyColor);
      if (typeof args.key.intensity === "number") lightingState.keyIntensity = clampNum(args.key.intensity, 0, 8);
      if (typeof args.key.angle === "number") lightingState.keyAngle = args.key.angle;
      if (typeof args.key.elevation === "number") lightingState.keyElevation = args.key.elevation;
    }
    if (args.keyColor) lightingState.keyColor = toHexString(args.keyColor, lightingState.keyColor);
    if (typeof args.keyIntensity === "number") lightingState.keyIntensity = clampNum(args.keyIntensity, 0, 8);
    if (typeof args.keyAngle === "number") lightingState.keyAngle = args.keyAngle;

    if (typeof args.fill === "number") {
      lightingState.fillIntensity = clampNum(args.fill, 0, 5);
    } else if (args.fill && typeof args.fill === "object") {
      if (args.fill.color) lightingState.fillColor = toHexString(args.fill.color, lightingState.fillColor);
      if (typeof args.fill.intensity === "number") lightingState.fillIntensity = clampNum(args.fill.intensity, 0, 5);
    }
    if (typeof args.fillIntensity === "number") lightingState.fillIntensity = clampNum(args.fillIntensity, 0, 5);

    if (typeof args.rim === "number") {
      lightingState.rimIntensity = clampNum(args.rim, 0, 8);
    } else if (args.rim && typeof args.rim === "object") {
      if (args.rim.color) lightingState.rimColor = toHexString(args.rim.color, lightingState.rimColor);
      if (typeof args.rim.intensity === "number") lightingState.rimIntensity = clampNum(args.rim.intensity, 0, 8);
    }
    if (args.rimColor) lightingState.rimColor = toHexString(args.rimColor, lightingState.rimColor);
    if (typeof args.rimIntensity === "number") lightingState.rimIntensity = clampNum(args.rimIntensity, 0, 8);

    if (typeof args.fog === "boolean") {
      lightingState.fog = args.fog;
    } else if (args.fog && typeof args.fog === "object") {
      if (typeof args.fog.enabled === "boolean") lightingState.fog = args.fog.enabled;
      else lightingState.fog = true;
      if (args.fog.color) lightingState.fogColor = toHexString(args.fog.color, lightingState.fogColor);
      if (typeof args.fog.density === "number") lightingState.fogDensity = clampNum(args.fog.density, 0, 0.2);
    }
    if (args.fogColor) lightingState.fogColor = toHexString(args.fogColor, lightingState.fogColor);
    if (typeof args.fogDensity === "number") lightingState.fogDensity = clampNum(args.fogDensity, 0, 0.2);

    if (Array.isArray(args.lights)) {
      applyCustomLightsArray(args.lights);
    } else if (args.preset) {
      clearCustomLights();
    }

    // Apply to Three.js scene
    renderer.toneMappingExposure = lightingState.exposure;
    scene.background = new THREE.Color(lightingState.bgColor);
    floorGroup.visible = !!lightingState.floor;
    floorDiscMat.color.set(lightingState.floorColor || lightingState.bgColor);
    const bgLum = new THREE.Color(lightingState.bgColor).getHSL({ h: 0, s: 0, l: 0 }).l;
    floorDiscMat.opacity = bgLum > 0.55 ? 0.20 : 1.0;
    shadowCatcher.material.opacity = bgLum > 0.55 ? 0.24 : 0.62;
    if (gridHelper && gridHelper.material) {
      gridHelper.material.opacity = bgLum > 0.55 ? 0.13 : 0.18;
    }

    hemiLight.color.set(lightingState.hemiSky || "#dbeafe");
    hemiLight.groundColor.set(lightingState.hemiGround || "#1e2433");
    hemiLight.intensity = lightingState.ambient;

    keyLight.color.set(lightingState.keyColor);
    keyLight.intensity = lightingState.keyIntensity;
    updateKeyLightPosition();

    fillLight.color.set(lightingState.fillColor || "#b5d0ff");
    fillLight.intensity = lightingState.fillIntensity;

    rimLight.color.set(lightingState.rimColor);
    rimLight.intensity = lightingState.rimIntensity;

    if (lightingState.fog && lightingState.fogDensity > 0) {
      scene.fog = new THREE.FogExp2(lightingState.fogColor || lightingState.bgColor, lightingState.fogDensity);
    } else {
      scene.fog = null;
    }

    syncLightingUI();
    if (!args._syncTheme) {
      scheduleSaveScene();
    }
    return getLightingState();
  }

  function getLightingState() {
    return {
      preset: lightingState.preset,
      exposure: lightingState.exposure,
      bgColor: lightingState.bgColor,
      floor: lightingState.floor,
      ambient: lightingState.ambient,
      key: { color: lightingState.keyColor, intensity: lightingState.keyIntensity, angle: lightingState.keyAngle },
      fill: { color: lightingState.fillColor, intensity: lightingState.fillIntensity },
      rim: { color: lightingState.rimColor, intensity: lightingState.rimIntensity },
      fog: { enabled: lightingState.fog, color: lightingState.fogColor, density: lightingState.fogDensity }
    };
  }

  // ==================== PARSING & MATERIAL HELPERS ====================
  function clampNum(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function parseVec3(val, fallback) {
    if (Array.isArray(val) && val.length >= 3) {
      return [Number(val[0]) || 0, Number(val[1]) || 0, Number(val[2]) || 0];
    }
    if (val && typeof val === "object" && ("x" in val || "y" in val || "z" in val)) {
      return [Number(val.x) || 0, Number(val.y) || 0, Number(val.z) || 0];
    }
    if (typeof val === "number" && Number.isFinite(val)) {
      return [val, val, val];
    }
    return fallback.slice();
  }

  function parseColor(val, fallback) {
    if (val instanceof THREE.Color) return val.clone();
    if (typeof val === "number") return new THREE.Color(val);
    if (typeof val === "string" && val.trim()) {
      try { return new THREE.Color(val.trim()); } catch {}
    }
    if (Array.isArray(val) && val.length >= 3) {
      const r = val[0] > 1 ? val[0] / 255 : val[0];
      const g = val[1] > 1 ? val[1] / 255 : val[1];
      const b = val[2] > 1 ? val[2] / 255 : val[2];
      return new THREE.Color(r, g, b);
    }
    return new THREE.Color(fallback !== undefined ? fallback : 0xcccccc);
  }

  function toHexString(val, fallback) {
    try {
      return "#" + parseColor(val, fallback || "#cccccc").getHexString();
    } catch {
      return fallback || "#cccccc";
    }
  }

  function computeDefaultEnvMapIntensity(metalness, roughness, clearcoat) {
    const m = typeof metalness === "number" ? metalness : 0.12;
    const r = typeof roughness === "number" ? roughness : 0.45;
    const cc = typeof clearcoat === "number" ? clearcoat : 0;
    if (m <= 0.08 && r >= 0.75 && cc <= 0.05) return 0.35;
    if (cc >= 0.35 || m >= 0.45) return 1.25;
    return 0.78;
  }

  function makeMat(spec) {
    const s = spec || {};
    const opacity = typeof s.opacity === "number" ? clampNum(s.opacity, 0.02, 1) : 1;
    const transparent = Boolean(s.transparent) || opacity < 0.999;
    const metalness = typeof s.metalness === "number" ? clampNum(s.metalness, 0, 1) : 0.12;
    const roughness = typeof s.roughness === "number" ? clampNum(s.roughness, 0.02, 1) : 0.45;
    const clearcoat = typeof s.clearcoat === "number" ? clampNum(s.clearcoat, 0, 1) : 0;
    const clearcoatRoughness = typeof s.clearcoatRoughness === "number" ? clampNum(s.clearcoatRoughness, 0, 1) : 0.12;
    const transmission = typeof s.transmission === "number" ? clampNum(s.transmission, 0, 1) : 0;
    const hasExplicitEnv = typeof s.envMapIntensity === "number";
    const envMapIntensity = hasExplicitEnv
      ? clampNum(s.envMapIntensity, 0, 5)
      : computeDefaultEnvMapIntensity(metalness, roughness, clearcoat);

    const matOpts = {
      color: parseColor(s.color, 0xcfd6e2),
      metalness,
      roughness,
      clearcoat,
      clearcoatRoughness,
      envMapIntensity,
      emissive: parseColor(s.emissive, 0x000000),
      emissiveIntensity: typeof s.emissiveIntensity === "number" ? clampNum(s.emissiveIntensity, 0, 10) : (s.emissive ? 1.0 : 0),
      opacity,
      transparent,
      flatShading: Boolean(s.flatShading),
      side: s.doubleSided ? THREE.DoubleSide : THREE.FrontSide
    };
    if (transmission > 0) matOpts.transmission = transmission;
    if (typeof s.ior === "number") matOpts.ior = clampNum(s.ior, 1.0, 2.333);
    if (typeof s.thickness === "number") matOpts.thickness = clampNum(s.thickness, 0, 5);
    if (typeof s.reflectivity === "number") matOpts.reflectivity = clampNum(s.reflectivity, 0, 1);
    if (typeof s.depthWrite === "boolean") matOpts.depthWrite = s.depthWrite;

    const mat = new THREE.MeshPhysicalMaterial(matOpts);

    const texName = s.texture ? String(s.texture).toLowerCase() : "none";
    const rep = Array.isArray(s.repeat)
      ? [Number(s.repeat[0]) || 1, Number(s.repeat[1]) || 1]
      : (typeof s.repeat === "number" ? [s.repeat, s.repeat] : [1, 1]);

    if (texName && texName !== "none") {
      const tex = makeTexture(texName, rep[0], rep[1]);
      if (tex) mat.map = tex;
    }

    mat.userData = {
      textureName: texName,
      repeatX: rep[0],
      repeatY: rep[1],
      explicitEnvMapIntensity: hasExplicitEnv
    };
    return mat;
  }

  function normalizeWheelAssemblyGroup(group) {
    if (!group) return group;
    group.traverse((child) => {
      if (!child.isMesh) return;
      child.castShadow = true;
      child.receiveShadow = true;
      const m = child.material;
      if (m) {
        m.userData = m.userData || {};
        if (!m.userData.explicitEnvMapIntensity) {
          m.envMapIntensity = computeDefaultEnvMapIntensity(m.metalness ?? 0.1, m.roughness ?? 0.5, m.clearcoat ?? 0);
        }
        child.userData.pbrMaterial = m;
      }
      if (!child.userData.partType) child.userData.partType = "mesh";
      applyShadingToMesh(child);
    });
    return group;
  }

  function registerParametricMesh(mesh, spec) {
    if (!mesh) return mesh;
    if (!mesh.isMesh) {
      return normalizeParametricGroup(mesh);
    }
    const s = spec || {};
    mesh.castShadow = s.castShadow !== false;
    mesh.receiveShadow = s.receiveShadow !== false;
    const m = mesh.material;
    if (m) {
      m.userData = m.userData || {};
      if (!m.userData.explicitEnvMapIntensity) {
        m.envMapIntensity = computeDefaultEnvMapIntensity(m.metalness ?? 0.12, m.roughness ?? 0.45, m.clearcoat ?? 0);
      }
      mesh.userData.pbrMaterial = m;
    }
    if (!mesh.userData.partType) {
      mesh.userData.partType = s.partType || "mesh";
    }
    mesh.userData.__ccRegistered = true;
    applyShadingToMesh(mesh);
    return mesh;
  }

  function normalizeParametricGroup(group) {
    if (!group) return group;
    group.traverse((child) => {
      if (!child.isMesh) return;
      if (!child.userData.__ccRegistered) {
        registerParametricMesh(child, {
          castShadow: child.castShadow !== false,
          receiveShadow: child.receiveShadow !== false,
          partType: child.userData.partType || "mesh"
        });
      } else {
        applyShadingToMesh(child);
      }
    });
    return group;
  }

  function createParametricHelpers(materialsMap) {
    return {
      makeMat: (matSpec) => {
        if (matSpec && matSpec.isMaterial) {
          matSpec.userData = matSpec.userData || {};
          if (!matSpec.userData.explicitEnvMapIntensity && matSpec.envMapIntensity === undefined) {
            matSpec.envMapIntensity = computeDefaultEnvMapIntensity(matSpec.metalness ?? 0.12, matSpec.roughness ?? 0.45, matSpec.clearcoat ?? 0);
          }
          return matSpec;
        }
        if (typeof matSpec === "string" && materialsMap && materialsMap[matSpec]) {
          return makeMat(materialsMap[matSpec]);
        }
        return makeMat(matSpec || {});
      },
      makeTexture: (texName, repeat, repeatY) => makeTexture(texName, repeat, repeatY),
      registerMesh: (mesh, spec) => registerParametricMesh(mesh, spec)
    };
  }

  function applyShadingToMesh(mesh) {
    if (!mesh || !mesh.isMesh) return;
    if (!mesh.userData.pbrMaterial) {
      mesh.userData.pbrMaterial = mesh.material;
    }
    const pbr = mesh.userData.pbrMaterial;
    if (currentShading === "solid") {
      mesh.material = solidClayMaterial;
      pbr.wireframe = false;
    } else if (currentShading === "wireframe") {
      mesh.material = pbr;
      pbr.wireframe = true;
    } else {
      mesh.material = pbr;
      pbr.wireframe = false;
    }
  }

  function setShadingMode(mode) {
    if (!["rendered", "solid", "wireframe"].includes(mode)) return;
    currentShading = mode;
    modelRoot.traverse((obj) => {
      if (obj.isMesh) applyShadingToMesh(obj);
    });
    document.querySelectorAll("#shading-pills .seg-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.shading === mode);
    });
    const badge = document.getElementById("hud-shading-badge");
    if (badge) {
      badge.textContent = mode.charAt(0).toUpperCase() + mode.slice(1);
    }
  }

  function withPbrMaterials(fn) {
    const prev = currentShading;
    if (prev !== "rendered") {
      modelRoot.traverse((obj) => {
        if (obj.isMesh && obj.userData.pbrMaterial) {
          obj.material = obj.userData.pbrMaterial;
          obj.material.wireframe = false;
        }
      });
    }
    const restore = () => {
      if (prev !== "rendered") setShadingMode(prev);
    };
    try {
      const out = fn();
      if (out && typeof out.then === "function") {
        return out.finally(restore);
      }
      restore();
      return out;
    } catch (err) {
      restore();
      throw err;
    }
  }

  // ==================== GEOMETRY & PART BUILDER ====================
  function mirrorGeometryAcrossX(geom) {
    if (!geom || !geom.attributes || !geom.attributes.position) return geom;
    const src = geom.clone();
    if (!src.attributes.normal) {
      src.computeVertexNormals();
    }

    const pos = src.attributes.position;
    const norm = src.attributes.normal;
    const uv = src.attributes.uv;
    const vCount = pos.count;
    const outPos = new Float32Array(vCount * 2 * 3);
    const outNorm = new Float32Array(vCount * 2 * 3);
    const outUv = uv ? new Float32Array(vCount * 2 * 2) : null;

    const readSafeNormal = (idx) => {
      let nx = norm ? norm.getX(idx) : 0;
      let ny = norm ? norm.getY(idx) : 1;
      let nz = norm ? norm.getZ(idx) : 0;
      const len = Math.hypot(nx, ny, nz);
      if (!Number.isFinite(len) || len < 1e-6) return [0, 1, 0];
      return [nx / len, ny / len, nz / len];
    };

    const out = new THREE.BufferGeometry();

    if (src.index) {
      // Preserve indexed topology (smooth shading + creases) while flipping winding & mirroring normals
      for (let i = 0; i < vCount; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const n = readSafeNormal(i);

        outPos[i * 3] = x;
        outPos[i * 3 + 1] = y;
        outPos[i * 3 + 2] = z;
        outNorm[i * 3] = n[0];
        outNorm[i * 3 + 1] = n[1];
        outNorm[i * 3 + 2] = n[2];

        const mi = vCount + i;
        outPos[mi * 3] = -x;
        outPos[mi * 3 + 1] = y;
        outPos[mi * 3 + 2] = z;
        outNorm[mi * 3] = -n[0];
        outNorm[mi * 3 + 1] = n[1];
        outNorm[mi * 3 + 2] = n[2];

        if (outUv) {
          const u = uv.getX(i);
          const v = uv.getY(i);
          outUv[i * 2] = u;
          outUv[i * 2 + 1] = v;
          outUv[mi * 2] = u;
          outUv[mi * 2 + 1] = v;
        }
      }

      const idx = src.index;
      const iCount = idx.count;
      const outIdx = (vCount * 2 > 65535) ? new Uint32Array(iCount * 2) : new Uint16Array(iCount * 2);
      for (let t = 0; t + 2 < iCount; t += 3) {
        const i0 = idx.getX(t);
        const i1 = idx.getX(t + 1);
        const i2 = idx.getX(t + 2);
        // Original triangle
        outIdx[t] = i0;
        outIdx[t + 1] = i1;
        outIdx[t + 2] = i2;
        // Mirrored triangle with flipped winding (i0, i2, i1) so face normal points outward
        outIdx[iCount + t] = vCount + i0;
        outIdx[iCount + t + 1] = vCount + i2;
        outIdx[iCount + t + 2] = vCount + i1;
      }
      out.setIndex(new THREE.BufferAttribute(outIdx, 1));
    } else {
      // Copy original non-indexed triangles
      for (let i = 0; i < vCount; i++) {
        const n = readSafeNormal(i);
        outPos[i * 3] = pos.getX(i);
        outPos[i * 3 + 1] = pos.getY(i);
        outPos[i * 3 + 2] = pos.getZ(i);
        outNorm[i * 3] = n[0];
        outNorm[i * 3 + 1] = n[1];
        outNorm[i * 3 + 2] = n[2];
        if (outUv) {
          outUv[i * 2] = uv.getX(i);
          outUv[i * 2 + 1] = uv.getY(i);
        }
      }

      // Copy mirrored triangles with flipped winding (i0, i2, i1) & mirrored outward normals (-nx, ny, nz)
      const base = vCount;
      for (let t = 0; t + 2 < vCount; t += 3) {
        const order = [t, t + 2, t + 1];
        for (let k = 0; k < 3; k++) {
          const si = order[k];
          const di = base + t + k;
          const n = readSafeNormal(si);
          outPos[di * 3] = -pos.getX(si);
          outPos[di * 3 + 1] = pos.getY(si);
          outPos[di * 3 + 2] = pos.getZ(si);
          outNorm[di * 3] = -n[0];
          outNorm[di * 3 + 1] = n[1];
          outNorm[di * 3 + 2] = n[2];
          if (outUv) {
            outUv[di * 2] = uv.getX(si);
            outUv[di * 2 + 1] = uv.getY(si);
          }
        }
      }
    }

    out.setAttribute("position", new THREE.BufferAttribute(outPos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(outNorm, 3));
    if (outUv) out.setAttribute("uv", new THREE.BufferAttribute(outUv, 2));
    else if (window.CCStudio3DGeo && typeof window.CCStudio3DGeo.autoBoxUVs === "function") {
      window.CCStudio3DGeo.autoBoxUVs(out);
    }
    out.computeBoundingBox();
    out.computeBoundingSphere();
    src.dispose();
    return out;
  }

  function createGeometryFromSpec(spec, resolveTarget) {
    let t = String(spec.type || "box").toLowerCase();
    if (t === "cube") t = "box";
    if (t === "ball") t = "sphere";
    if (t === "ring") t = "torus";

    const geo = window.CCStudio3DGeo || null;
    let geom = null;

    if ((t === "loft" || t === "smoothloft") && geo && typeof geo.smoothLoft === "function") {
      const rawStations = spec.stations || spec.rings || spec.sections;
      const normStations = Array.isArray(rawStations)
        ? rawStations.map((st) => {
            if (Array.isArray(st)) return st;
            if (st && typeof st === "object") {
              const pts = st.points || st.pts || st.profile || st.ring;
              if (Array.isArray(pts) && pts.length >= 2) return { z: Number(st.z) || 0, points: pts };
            }
            return null;
          }).filter(Boolean)
        : [];
      const stations = normStations.length >= 2 ? normStations : [
        { z: -1.1, points: [[0.0, 0.22], [0.22, 0.2], [0.36, 0.08], [0.32, -0.14], [0.0, -0.18]] },
        { z: -0.35, points: [[0.0, 0.42], [0.42, 0.36], [0.58, 0.1], [0.5, -0.2], [0.0, -0.24]] },
        { z: 0.45, points: [[0.0, 0.34], [0.38, 0.29], [0.5, 0.06], [0.44, -0.2], [0.0, -0.23]] },
        { z: 1.15, points: [[0.0, 0.14], [0.18, 0.11], [0.24, -0.02], [0.18, -0.14], [0.0, -0.16]] }
      ];
      const useMirrorX = normStations.length >= 2 ? Boolean(spec.mirrorX) : (spec.mirrorX !== false);
      geom = geo.smoothLoft(stations, {
        subdivU: spec.subdivU !== undefined ? Number(spec.subdivU) : 36,
        subdivV: spec.subdivV !== undefined ? Number(spec.subdivV) : 32,
        closedV: spec.closedV !== undefined ? Boolean(spec.closedV) : true,
        mirrorX: useMirrorX,
        capStart: spec.capStart !== undefined ? Boolean(spec.capStart) : true,
        capEnd: spec.capEnd !== undefined ? Boolean(spec.capEnd) : true,
        archCutouts: Array.isArray(spec.archCutouts) ? spec.archCutouts : [],
        creaseAngle: typeof spec.creaseAngle === "number" ? spec.creaseAngle : 0
      });
    } else if (t === "sweep" && geo && typeof geo.sweep === "function") {
      const profile = Array.isArray(spec.profile || spec.profile2D) && (spec.profile || spec.profile2D).length >= 3
        ? (spec.profile || spec.profile2D)
        : [[-0.08, 0.0], [-0.04, 0.05], [0.04, 0.05], [0.08, 0.0], [0.04, -0.04], [-0.04, -0.04]];
      const path = Array.isArray(spec.path || spec.path3D) && (spec.path || spec.path3D).length >= 2
        ? (spec.path || spec.path3D)
        : [[-0.85, 0.1, 0], [-0.35, 0.65, 0.1], [0.35, 0.65, 0.1], [0.85, 0.1, 0]];
      geom = geo.sweep(profile, path, {
        tubularSegments: spec.tubularSegments !== undefined ? Number(spec.tubularSegments) : (spec.segments !== undefined ? Number(spec.segments) : 36),
        closedProfile: spec.closedProfile !== undefined ? Boolean(spec.closedProfile) : true,
        closedPath: Boolean(spec.closedPath),
        scaleStart: spec.scaleStart !== undefined ? spec.scaleStart : 1,
        scaleEnd: spec.scaleEnd !== undefined ? spec.scaleEnd : 1,
        capStart: spec.capStart !== undefined ? Boolean(spec.capStart) : true,
        capEnd: spec.capEnd !== undefined ? Boolean(spec.capEnd) : true,
        twist: typeof spec.twist === "number" ? spec.twist : 0,
        upHint: spec.upHint
      });
    } else if (t === "hollowrevolve" && geo && typeof geo.hollowRevolve === "function") {
      const profile = Array.isArray(spec.profile || spec.points) && (spec.profile || spec.points).length >= 3
        ? (spec.profile || spec.points)
        : [[-0.12, 0.22], [-0.12, 0.34], [0.12, 0.34], [0.12, 0.22], [0.09, 0.22], [0.09, 0.3], [-0.09, 0.3], [-0.09, 0.22]];
      geom = geo.hollowRevolve(profile, {
        axis: spec.axis || "x",
        segments: Math.max(8, Number(spec.segments) || 48),
        flipX: Boolean(spec.flipX),
        closedProfile: spec.closedProfile !== undefined ? Boolean(spec.closedProfile) : true,
        creaseAngle: typeof spec.creaseAngle === "number" ? spec.creaseAngle : 0
      });
    } else if (t === "bevelbox" && geo && typeof geo.bevelBox === "function") {
      const sz = spec.size ? parseVec3(spec.size, [1, 1, 1]) : [
        Number(spec.width) || 1,
        Number(spec.height) || 1,
        Number(spec.depth) || 1
      ];
      const radius = typeof spec.radius === "number" ? spec.radius : 0.08;
      const smoothness = Math.max(1, Number(spec.smoothness || spec.segments) || 4);
      geom = geo.bevelBox(Math.max(0.01, sz[0]), Math.max(0.01, sz[1]), Math.max(0.01, sz[2]), radius, smoothness);
    } else if ((t === "mesh" || t === "custommesh") && geo && typeof geo.customMesh === "function") {
      const verts = Array.isArray(spec.vertices) ? spec.vertices : [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5], [0, 1, 0]];
      const faces = Array.isArray(spec.faces) ? spec.faces : [[0, 1, 2, 3], [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]];
      geom = geo.customMesh(verts, faces, {
        mirrorX: Boolean(spec.mirrorX),
        subdivide: Number(spec.subdivide) || 0,
        flatShading: Boolean(spec.flatShading)
      });
    } else if (t === "conformalpatch" && geo && typeof geo.conformalPatch === "function") {
      const targetObj = typeof resolveTarget === "function" ? resolveTarget(spec.target) : null;
      const grid = spec.grid || spec.gridXZ;
      if (targetObj && Array.isArray(grid) && grid.length >= 2) {
        geom = geo.conformalPatch(targetObj, grid, {
          offsetIn: typeof spec.offsetIn === "number" ? spec.offsetIn : -0.004,
          offsetOut: typeof spec.offsetOut === "number" ? spec.offsetOut : 0.012,
          rayStart: spec.rayStart !== undefined ? spec.rayStart : spec.yStart,
          rayDir: spec.rayDir
        });
      } else {
        geom = new THREE.BoxGeometry(0.25, 0.04, 0.25);
      }
    } else if (t === "box") {
      const sz = spec.size ? parseVec3(spec.size, [1, 1, 1]) : [
        Number(spec.width) || 1,
        Number(spec.height) || 1,
        Number(spec.depth) || 1
      ];
      geom = new THREE.BoxGeometry(Math.max(0.005, sz[0]), Math.max(0.005, sz[1]), Math.max(0.005, sz[2]));
    } else if (t === "sphere") {
      const r = Number(spec.radius) || (Array.isArray(spec.size) ? Number(spec.size[0]) * 0.5 : 0.5);
      const ws = Math.max(6, Number(spec.widthSegments || spec.segments) || 28);
      const hs = Math.max(6, Number(spec.heightSegments) || Math.round(ws * 0.75));
      geom = new THREE.SphereGeometry(Math.max(0.01, r), ws, hs);
    } else if (t === "cylinder") {
      const rTop = spec.radiusTop !== undefined ? Number(spec.radiusTop) : (spec.radius !== undefined ? Number(spec.radius) : 0.5);
      const rBot = spec.radiusBottom !== undefined ? Number(spec.radiusBottom) : (spec.radius !== undefined ? Number(spec.radius) : 0.5);
      const h = Number(spec.height) || (Array.isArray(spec.size) ? Number(spec.size[1]) : 1);
      const segs = Math.max(6, Number(spec.radialSegments || spec.segments) || 28);
      geom = new THREE.CylinderGeometry(Math.max(0, rTop), Math.max(0, rBot), Math.max(0.01, h), segs, 1, Boolean(spec.openEnded));
    } else if (t === "cone") {
      const r = Number(spec.radius) || 0.5;
      const h = Number(spec.height) || 1.2;
      const segs = Math.max(3, Number(spec.radialSegments || spec.segments) || 24);
      geom = new THREE.ConeGeometry(Math.max(0.01, r), Math.max(0.01, h), segs);
    } else if (t === "torus") {
      const r = Number(spec.radius) || 0.5;
      const tube = Number(spec.tube) || 0.16;
      const rSeg = Math.max(6, Number(spec.radialSegments) || 16);
      const tSeg = Math.max(8, Number(spec.tubularSegments || spec.segments) || 36);
      geom = new THREE.TorusGeometry(Math.max(0.02, r), Math.max(0.005, tube), rSeg, tSeg);
    } else if (t === "capsule") {
      const r = Number(spec.radius) || 0.28;
      const len = spec.length !== undefined ? Number(spec.length) : (spec.height !== undefined ? Math.max(0.05, Number(spec.height) - 2 * r) : 0.75);
      const capSegs = Math.max(4, Number(spec.capSegments) || 10);
      const radSegs = Math.max(8, Number(spec.radialSegments || spec.segments) || 20);
      geom = new THREE.CapsuleGeometry(Math.max(0.01, r), Math.max(0.01, len), capSegs, radSegs);
    } else if (t === "plane") {
      const w = Array.isArray(spec.size) ? Number(spec.size[0]) : (Number(spec.width) || 2);
      const h = Array.isArray(spec.size) ? Number(spec.size[1]) : (Number(spec.height) || 2);
      geom = new THREE.PlaneGeometry(Math.max(0.01, w), Math.max(0.01, h));
    } else if (t === "wedge") {
      const sz = spec.size ? parseVec3(spec.size, [1, 1, 1]) : [1, 1, 1];
      const sh = new THREE.Shape();
      sh.moveTo(-sz[0] * 0.5, -sz[1] * 0.5);
      sh.lineTo(sz[0] * 0.5, -sz[1] * 0.5);
      sh.lineTo(-sz[0] * 0.5, sz[1] * 0.5);
      sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: sz[2], bevelEnabled: false });
      g.translate(0, 0, -sz[2] * 0.5);
      g.computeVertexNormals();
      geom = g;
    } else if (t === "extrude") {
      let pts = Array.isArray(spec.points) && spec.points.length >= 3 ? spec.points : null;
      if (!pts) {
        // Default crisp 5-point star badge
        pts = [];
        for (let i = 0; i < 10; i++) {
          const ang = (i * Math.PI) / 5 - Math.PI / 2;
          const r = i % 2 === 0 ? 0.65 : 0.28;
          pts.push([Math.cos(ang) * r, Math.sin(ang) * r]);
        }
      }
      const shape = new THREE.Shape();
      shape.moveTo(Number(pts[0][0]) || 0, Number(pts[0][1]) || 0);
      for (let i = 1; i < pts.length; i++) {
        shape.lineTo(Number(pts[i][0]) || 0, Number(pts[i][1]) || 0);
      }
      shape.closePath();
      const depth = typeof spec.depth === "number" ? Math.max(0.01, spec.depth) : 0.28;
      let bevelEnabled = true;
      let bevelThickness = 0.04;
      let bevelSize = 0.035;
      let bevelSegments = 3;
      if (spec.bevel === false) {
        bevelEnabled = false;
      } else if (spec.bevel && typeof spec.bevel === "object") {
        bevelEnabled = spec.bevel.enabled !== false;
        if (typeof spec.bevel.thickness === "number") bevelThickness = spec.bevel.thickness;
        if (typeof spec.bevel.size === "number") bevelSize = spec.bevel.size;
        if (typeof spec.bevel.segments === "number") bevelSegments = spec.bevel.segments;
      }
      geom = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled,
        bevelThickness,
        bevelSize,
        bevelSegments,
        curveSegments: 16
      });
      if (spec.center !== false) {
        geom.translate(0, 0, -depth * 0.5);
      }
      geom.computeVertexNormals();
    } else if (t === "lathe") {
      let pts = Array.isArray(spec.points) && spec.points.length >= 2 ? spec.points : [
        [0.01, 0],
        [0.42, 0.02],
        [0.34, 0.14],
        [0.14, 0.34],
        [0.48, 0.72],
        [0.44, 1.05],
        [0.24, 1.25],
        [0.32, 1.38],
        [0.27, 1.4]
      ];
      const vec2s = pts.map((p) => new THREE.Vector2(Math.max(0, Number(p[0]) || 0), Number(p[1]) || 0));
      const segs = Math.max(6, Number(spec.segments) || 32);
      geom = new THREE.LatheGeometry(vec2s, segs);
      geom.computeVertexNormals();
    } else if (t === "tube") {
      let pts = Array.isArray(spec.points) && spec.points.length >= 2 ? spec.points : [
        [-0.8, 0.2, 0],
        [-0.25, 0.85, 0.2],
        [0.35, 0.45, -0.2],
        [0.85, 1.0, 0]
      ];
      const vec3s = pts.map((p) => {
        const v = parseVec3(p, [0, 0, 0]);
        return new THREE.Vector3(v[0], v[1], v[2]);
      });
      const curve = new THREE.CatmullRomCurve3(vec3s, Boolean(spec.closed));
      const tSeg = Math.max(6, Number(spec.tubularSegments || spec.segments) || 36);
      const r = Number(spec.radius) || 0.09;
      const rSeg = Math.max(4, Number(spec.radialSegments) || 12);
      geom = new THREE.TubeGeometry(curve, tSeg, Math.max(0.005, r), rSeg, Boolean(spec.closed));
    } else {
      geom = new THREE.BoxGeometry(1, 1, 1);
    }

    // Geometry-level mirrorX ONLY for world-space/origin-centered geometries (|pos.x| <= 1e-4);
    // off-center positioned parts (|pos.x| > 1e-4) are mirrored as true symmetric sibling twins in addPart().
    const posX = parseVec3(spec.pos || spec.position, [0, 0, 0])[0];
    if (
      spec.mirrorX &&
      Math.abs(posX) <= 1e-4 &&
      t !== "loft" && t !== "smoothloft" && t !== "mesh" && t !== "custommesh"
    ) {
      const mirrored = mirrorGeometryAcrossX(geom);
      geom.dispose();
      geom = mirrored;
    }

    // Optional Loop-style subdivision on any geometry (customMesh handles subdivide natively)
    const subdivLevels = Number(spec.subdivide) || 0;
    if (subdivLevels > 0 && t !== "mesh" && t !== "custommesh" && geo && typeof geo.subdivide === "function") {
      const sub = geo.subdivide(geom, clampNum(Math.round(subdivLevels), 1, 3));
      if (sub && sub !== geom) {
        geom.dispose();
        geom = sub;
      }
    }

    return geom;
  }

  function mirrorChildSpecAcrossX(childSpec) {
    if (!childSpec || typeof childSpec !== "object") return childSpec;
    const cPos = parseVec3(childSpec.pos || childSpec.position, [0, 0, 0]);
    const cRot = parseVec3(childSpec.rot || childSpec.rotation, [0, 0, 0]);
    const copy = {
      ...childSpec,
      mirrorX: false,
      pos: [-cPos[0], cPos[1], cPos[2]],
      rot: [cRot[0], -cRot[1], -cRot[2]]
    };
    delete copy.position;
    delete copy.rotation;
    if (copy.name) copy.name = copy.name + "_Mirror";
    const cType = String(childSpec.type || "").toLowerCase();
    if (cType === "wheel" || cType === "wheelassembly") {
      copy.side = -(typeof childSpec.side === "number" && childSpec.side !== 0 ? childSpec.side : 1);
    }
    if (Array.isArray(childSpec.children) && childSpec.children.length) {
      copy.children = childSpec.children.map(mirrorChildSpecAcrossX);
    }
    return copy;
  }

  function stripTransformKeysForParametric(spec, canonicalType) {
    const clean = { ...spec, type: canonicalType };
    delete clean.name;
    delete clean.pos;
    delete clean.position;
    delete clean.rot;
    delete clean.rotation;
    delete clean.scale;
    delete clean.visible;
    delete clean.children;
    return clean;
  }

  function addPart(spec, parentObj, materialsMap) {
    const s = spec || {};
    const targetParent = parentObj || modelRoot;
    const rawType = String(s.type || "box").toLowerCase();
    const geo = window.CCStudio3DGeo || null;
    const param = window.CCStudio3DParametric || null;
    const pos = parseVec3(s.pos || s.position, [0, 0, 0]);
    const rot = parseVec3(s.rot || s.rotation, [0, 0, 0]);

    const isParametricVehicle = rawType === "vehicle" || rawType === "racecar" || rawType === "car";
    const isParametricWing = rawType === "airfoilwing" || rawType === "wing";
    const isParametricWeapon = rawType === "weapon" || rawType === "blade";
    const isParametricArch = rawType === "architecture" || rawType === "structure";
    const isParametricTree = rawType === "tree" || rawType === "foliage" || rawType === "oak" || rawType === "pine" || rawType === "sakura" || rawType === "willow" || rawType === "palm";
    const isParametric = isParametricVehicle || isParametricWing || isParametricWeapon || isParametricArch || isParametricTree;

    const isMirrorTwinEligible = Boolean(s.mirrorX) &&
      Math.abs(pos[0]) > 1e-4 &&
      rawType !== "loft" && rawType !== "smoothloft" &&
      rawType !== "mesh" && rawType !== "custommesh" &&
      rawType !== "group" &&
      !isParametric;

    let obj;
    if (rawType === "group") {
      obj = new THREE.Group();
      obj.name = s.name || ("Group_" + (partCounter++));
      obj.userData.partType = "group";
    } else if (isParametricVehicle && param && typeof param.buildVehicle === "function") {
      obj = normalizeParametricGroup(param.buildVehicle(s, createParametricHelpers(materialsMap)));
      if (!obj) obj = new THREE.Group();
      obj.name = s.name || obj.name || ("Vehicle_" + (partCounter++));
      obj.userData.partType = "vehicle";
      obj.userData.parametricSpec = stripTransformKeysForParametric(s, "vehicle");
    } else if (isParametricWing && param && typeof param.buildAirfoilWing === "function") {
      obj = normalizeParametricGroup(param.buildAirfoilWing(s, createParametricHelpers(materialsMap)));
      if (!obj) obj = new THREE.Group();
      obj.name = s.name || obj.name || ("AirfoilWing_" + (partCounter++));
      obj.userData.partType = "airfoilwing";
      obj.userData.parametricSpec = stripTransformKeysForParametric(s, "airfoilwing");
    } else if (isParametricWeapon && param && typeof param.buildWeapon === "function") {
      obj = normalizeParametricGroup(param.buildWeapon(s, createParametricHelpers(materialsMap)));
      if (!obj) obj = new THREE.Group();
      obj.name = s.name || obj.name || ("Weapon_" + (partCounter++));
      obj.userData.partType = "weapon";
      obj.userData.parametricSpec = stripTransformKeysForParametric(s, "weapon");
    } else if (isParametricArch && param && typeof param.buildArchitecture === "function") {
      obj = normalizeParametricGroup(param.buildArchitecture(s, createParametricHelpers(materialsMap)));
      if (!obj) obj = new THREE.Group();
      obj.name = s.name || obj.name || ("Architecture_" + (partCounter++));
      obj.userData.partType = "architecture";
      obj.userData.parametricSpec = stripTransformKeysForParametric(s, "architecture");
    } else if (isParametricTree && param && typeof param.buildTree === "function") {
      const treeOpts = { ...s };
      if (!treeOpts.species && !treeOpts.style && rawType !== "tree" && rawType !== "foliage") {
        treeOpts.species = rawType;
      }
      obj = normalizeParametricGroup(param.buildTree(treeOpts, createParametricHelpers(materialsMap)));
      if (!obj) obj = new THREE.Group();
      obj.name = s.name || obj.name || ("Tree_" + (partCounter++));
      obj.userData.partType = "tree";
      obj.userData.parametricSpec = stripTransformKeysForParametric(treeOpts, "tree");
    } else if (isParametric) {
      console.warn("[CloudCode 3D Studio] CCStudio3DParametric is not loaded for type:", rawType);
      obj = new THREE.Group();
      obj.name = s.name || (rawType + "_" + (partCounter++));
      obj.userData.partType = rawType;
    } else if ((rawType === "wheel" || rawType === "wheelassembly") && geo && typeof geo.wheelAssembly === "function") {
      const wheelOpts = {
        name: s.name || ("Wheel_" + (partCounter++)),
        radius: typeof s.radius === "number" ? s.radius : 0.35,
        width: typeof s.width === "number" ? s.width : 0.27,
        side: typeof s.side === "number" ? s.side : 1,
        tireColor: s.tireColor || "#151618",
        rimColor: s.rimColor || "#d0d4dc",
        rimSpokes: typeof s.rimSpokes === "number" ? s.rimSpokes : 5,
        spokeStyle: s.spokeStyle || "y5",
        caliperColor: s.caliperColor || "#e11d48",
        brakeDisc: s.brakeDisc !== false,
        segments: typeof s.segments === "number" ? s.segments : 48
      };
      obj = normalizeWheelAssemblyGroup(geo.wheelAssembly(wheelOpts));
      obj.name = wheelOpts.name;
      obj.userData.partType = "wheel";
      obj.userData.wheelSpec = wheelOpts;
    } else {
      const resolveTarget = (targetRef) => {
        if (!targetRef) return null;
        if (typeof targetRef === "object" && targetRef.isObject3D) {
          targetRef.updateMatrixWorld(true);
          return targetRef;
        }
        modelRoot.updateMatrixWorld(true);
        const targetName = String(targetRef);
        return (targetParent && targetParent.getObjectByName(targetName)) || modelRoot.getObjectByName(targetName) || null;
      };

      const geom = createGeometryFromSpec(s, resolveTarget);
      if (rawType === "conformalpatch" && targetParent !== modelRoot) {
        modelRoot.updateMatrixWorld(true);
        const inv = targetParent.matrixWorld.clone().invert();
        geom.applyMatrix4(inv);
        geom.computeVertexNormals();
      }

      // Merge material palette reference + inline overrides
      let matSpec = {};
      if (typeof s.material === "string" && materialsMap && materialsMap[s.material]) {
        matSpec = { ...materialsMap[s.material] };
      } else if (s.material && typeof s.material === "object") {
        matSpec = { ...s.material };
      }
      const directMatKeys = [
        "color", "metalness", "roughness", "clearcoat", "clearcoatRoughness",
        "envMapIntensity", "transmission", "ior", "thickness", "reflectivity", "depthWrite",
        "emissive", "emissiveIntensity", "opacity", "transparent", "flatShading",
        "doubleSided", "texture", "repeat"
      ];
      for (const k of directMatKeys) {
        if (s[k] !== undefined) matSpec[k] = s[k];
      }
      if (rawType === "plane" && matSpec.doubleSided === undefined) {
        matSpec.doubleSided = true;
      }
      const mat = makeMat(matSpec);
      obj = new THREE.Mesh(geom, mat);
      obj.name = s.name || (rawType.charAt(0).toUpperCase() + rawType.slice(1) + "_" + (partCounter++));
      obj.castShadow = s.castShadow !== false;
      obj.receiveShadow = s.receiveShadow !== false;
      obj.userData.partType = rawType;
      obj.userData.pbrMaterial = mat;
      obj.userData.geomSpec = {
        type: rawType,
        size: s.size,
        radius: s.radius,
        radiusTop: s.radiusTop,
        radiusBottom: s.radiusBottom,
        height: s.height,
        length: s.length,
        tube: s.tube,
        depth: s.depth,
        bevel: s.bevel,
        points: s.points,
        segments: s.segments,
        smoothness: s.smoothness,
        stations: s.stations,
        subdivU: s.subdivU,
        subdivV: s.subdivV,
        closedV: s.closedV,
        mirrorX: isMirrorTwinEligible ? false : s.mirrorX,
        capStart: s.capStart,
        capEnd: s.capEnd,
        archCutouts: s.archCutouts,
        creaseAngle: s.creaseAngle,
        profile: s.profile,
        path: s.path,
        tubularSegments: s.tubularSegments,
        closedProfile: s.closedProfile,
        closedPath: s.closedPath,
        scaleStart: s.scaleStart,
        scaleEnd: s.scaleEnd,
        twist: s.twist,
        axis: s.axis,
        flipX: s.flipX,
        vertices: s.vertices,
        faces: s.faces,
        subdivide: s.subdivide,
        target: typeof s.target === "string" ? s.target : (s.target && s.target.name ? s.target.name : undefined),
        grid: s.grid || s.gridXZ,
        offsetIn: s.offsetIn,
        offsetOut: s.offsetOut,
        rayStart: s.rayStart,
        rayDir: s.rayDir
      };
      applyShadingToMesh(obj);
    }

    obj.position.set(pos[0], pos[1], pos[2]);
    obj.rotation.set(rot[0] * DEG2RAD, rot[1] * DEG2RAD, rot[2] * DEG2RAD);

    const sc = parseVec3(s.scale, [1, 1, 1]);
    obj.scale.set(
      Math.abs(sc[0]) < 0.001 ? 1 : sc[0],
      Math.abs(sc[1]) < 0.001 ? 1 : sc[1],
      Math.abs(sc[2]) < 0.001 ? 1 : sc[2]
    );

    if (typeof s.visible === "boolean") obj.visible = s.visible;

    targetParent.add(obj);

    if (Array.isArray(s.children) && s.children.length) {
      for (const childSpec of s.children) {
        addPart(childSpec, obj, materialsMap);
      }
    }

    // True symmetric mirror twin for positioned off-center parts (|pos.x| > 1e-4)
    if (isMirrorTwinEligible) {
      const mirrorSpec = {
        ...s,
        name: obj.name + "_Mirror",
        mirrorX: false,
        pos: [-pos[0], pos[1], pos[2]],
        rot: [rot[0], -rot[1], -rot[2]]
      };
      delete mirrorSpec.position;
      delete mirrorSpec.rotation;
      if (rawType === "wheel" || rawType === "wheelassembly") {
        mirrorSpec.side = -(typeof s.side === "number" && s.side !== 0 ? s.side : 1);
      }
      if (Array.isArray(s.children) && s.children.length) {
        mirrorSpec.children = s.children.map(mirrorChildSpecAcrossX);
      }
      addPart(mirrorSpec, targetParent, materialsMap);
    }

    return obj;
  }

  function disposeObjectTree(root) {
    root.traverse((obj) => {
      if (obj.isMesh) {
        if (obj.geometry) obj.geometry.dispose();
        const m = obj.userData && obj.userData.pbrMaterial ? obj.userData.pbrMaterial : obj.material;
        if (m && m !== solidClayMaterial) {
          if (m.map) m.map.dispose();
          if (m.dispose) m.dispose();
        }
      }
    });
  }

  function clearRigState() {
    if (rigOverlayGroup) {
      scene.remove(rigOverlayGroup);
      disposeObjectTree(rigOverlayGroup);
      rigOverlayGroup = null;
    }
    if (modelRoot && modelRoot.userData) {
      delete modelRoot.userData.rig;
    }
    if (window.CCStudio3DRig && typeof window.CCStudio3DRig.clearBindPose === "function") {
      window.CCStudio3DRig.clearBindPose(modelRoot);
    }
    rigState.playing = false;
    rigState.clip = "none";
    rigState.time = 0;
    rigState.selectedBone = null;
    rigState.manualPose = {};
  }

  function clearScene() {
    clearRigState();
    selectObject(null);
    while (modelRoot.children.length) {
      const child = modelRoot.children[0];
      modelRoot.remove(child);
      disposeObjectTree(child);
    }
    partCounter = 1;
    collapsedUuids.clear();
  }

  // ==================== 4 IMPRESSIVE PROCEDURAL STARTER MODELS ====================
  function buildHighPolyGTSupercarSpec() {
    // Helper to build a smooth 2D [x, z] projection grid for flush conformalPatch headlights / DRLs
    const makeHeadlightGrid = (side, rows, cols, zFront, zBack, xInnerFront, xOuterFront, xInnerBack, xOuterBack) => {
      const grid = [];
      for (let r = 0; r < rows; r++) {
        const v = r / (rows - 1); // 0 = front tip, 1 = rear swept edge
        const zBase = zFront + (zBack - zFront) * v;
        const xIn = xInnerFront + (xInnerBack - xInnerFront) * v;
        const xOut = xOuterFront + (xOuterBack - xOuterFront) * v;
        const row = [];
        for (let c = 0; c < cols; c++) {
          const u = c / (cols - 1);
          const x = (xIn + (xOut - xIn) * u) * side;
          // Sweep outer edge smoothly back along front fender without crossing the wheel arch
          const z = zBase - u * 0.11;
          row.push([x, z]);
        }
        grid.push(row);
      }
      return grid;
    };

    // Sculpted NACA-style cambered downforce airfoil cross-section for GT rear wing
    // With sweep along +X and upHint=[0,1,0], -u is +Z leading edge, +u is -Z trailing edge, +v is +Y up
    const wingAirfoilProfile = [
      [-0.17, 0.004],
      [-0.145, 0.020],
      [-0.08, 0.027],
      [0.02, 0.024],
      [0.11, 0.022],
      [0.18, 0.032], // upturned trailing Gurney lip
      [0.185, 0.020],
      [0.09, 0.002],
      [-0.04, -0.016],
      [-0.13, -0.015],
      [-0.165, -0.006]
    ];

    // Hollow titanium exhaust tip cross-section (revolved around Z)
    const exhaustProfile = [
      [-0.11, 0.046],
      [0.11, 0.049],
      [0.115, 0.053],
      [0.105, 0.055],
      [-0.11, 0.052]
    ];

    // Semi-cylindrical dark matte inner wheel-well arch liner + inner backing wall (strictly Y >= 0.15 and tucked INSIDE fender!)
    const makeWheelWellLiner = (name, xInnerWall, yCenter, zCenter, archR, linerDepth, side) => {
      const archPts = [];
      const steps = 12;
      const startAng = -Math.PI * 0.52; // ~-94 deg (front lower)
      const endAng = Math.PI * 0.52;    // ~+94 deg (rear lower)
      const archX = side * (xInnerWall + linerDepth * 0.52);
      for (let i = 0; i <= steps; i++) {
        const a = startAng + (endAng - startAng) * (i / steps);
        const py = Math.max(0.16, yCenter + Math.cos(a) * archR);
        const pz = zCenter + Math.sin(a) * archR;
        archPts.push([archX, py, pz]);
      }
      const hw = linerDepth * 0.52;
      return {
        type: "group",
        name,
        children: [
          {
            type: "sweep",
            name: name + "_Arch",
            profile: [
              [-hw, -0.012],
              [hw, -0.012],
              [hw, 0.012],
              [-hw, 0.012]
            ],
            path: archPts,
            tubularSegments: 18,
            upHint: [side, 0, 0],
            material: "matteLiner",
            castShadow: false,
            receiveShadow: true
          },
          {
            type: "bevelBox",
            name: name + "_BackWall",
            size: [0.05, archR * 1.15, archR * 1.72],
            radius: 0.015,
            smoothness: 2,
            pos: [side * xInnerWall, Math.max(0.39, yCenter + 0.05), zCenter],
            material: "matteLiner",
            castShadow: false,
            receiveShadow: true
          }
        ]
      };
    };

    // Crisp motorsport carbon-fiber wheel-arch lip trim hugging the fender arch rim
    const makeFenderLip = (name, xEdge, yCenter, zCenter, archR, side) => {
      const pts = [];
      const steps = 14;
      const startAng = -Math.PI * 0.48;
      const endAng = Math.PI * 0.48;
      for (let i = 0; i <= steps; i++) {
        const a = startAng + (endAng - startAng) * (i / steps);
        const py = Math.max(0.17, yCenter + Math.cos(a) * archR);
        const pz = zCenter + Math.sin(a) * archR;
        // Tuck subtly inward toward top of fender curvature
        const topTuck = Math.pow(Math.max(0, Math.cos(a)), 2) * 0.022;
        pts.push([side * (xEdge - topTuck), py, pz]);
      }
      return {
        type: "sweep",
        name,
        profile: [
          [-0.018, -0.012],
          [0.016, -0.010],
          [0.018, 0.010],
          [-0.016, 0.012]
        ],
        path: pts,
        tubularSegments: 22,
        upHint: [side, 0, 0],
        material: "carbonDark"
      };
    };

    const makeWingPylon = (side) => ({
      type: "sweep",
      name: side > 0 ? "GTWingPylon_L" : "GTWingPylon_R",
      profile: [
        [-0.013, -0.058],
        [0.013, -0.058],
        [0.016, 0.0],
        [0.013, 0.058],
        [-0.013, 0.058],
        [-0.016, 0.0]
      ],
      // Authentic GT3 swan-neck curving up from rear deck and sweeping flush onto top of wing airfoil
      path: [
        [side * 0.44, 0.84, -1.86],
        [side * 0.45, 1.03, -1.96],
        [side * 0.46, 1.195, -2.04],
        [side * 0.46, 1.198, -2.14],
        [side * 0.46, 1.168, -2.165]
      ],
      tubularSegments: 22,
      scaleStart: 1.02,
      scaleEnd: 0.62,
      upHint: [0, 0, 1],
      material: "carbonDark"
    });

    const makeAPillar = (side) => ({
      type: "sweep",
      name: side > 0 ? "APillar_L" : "APillar_R",
      profile: [
        [-0.022, -0.016],
        [0.022, -0.016],
        [0.024, 0.016],
        [-0.024, 0.016]
      ],
      path: [
        [side * 0.695, 0.745, 0.87],
        [side * 0.635, 0.905, 0.54],
        [side * 0.565, 1.075, 0.22],
        [side * 0.545, 1.145, -0.14],
        [side * 0.545, 1.095, -0.52],
        [side * 0.545, 0.965, -0.92],
        [side * 0.515, 0.865, -1.28]
      ],
      tubularSegments: 32,
      scaleStart: 1.0,
      scaleEnd: 0.85,
      upHint: [0, 1, 0],
      material: "carbonDark"
    });

    const makeMirror = (side) => ({
      type: "group",
      name: side > 0 ? "WingMirror_L" : "WingMirror_R",
      children: [
        {
          type: "sweep",
          name: side > 0 ? "MirrorStalk_L" : "MirrorStalk_R",
          profile: [
            [-0.012, -0.024],
            [0.012, -0.024],
            [0.014, 0.024],
            [-0.014, 0.024]
          ],
          path: [
            [side * 0.82, 0.79, 0.52],
            [side * 0.92, 0.84, 0.49],
            [side * 1.01, 0.885, 0.46]
          ],
          tubularSegments: 14,
          scaleStart: 1.0,
          scaleEnd: 0.72,
          upHint: [0, 0, 1],
          material: "carbonDark"
        },
        {
          type: "loft",
          name: side > 0 ? "MirrorCap_L" : "MirrorCap_R",
          subdivU: 16,
          subdivV: 16,
          closedV: true,
          capStart: true,
          capEnd: true,
          stations: [
            { z: 0.36, points: [[side * 0.96, 0.87], [side * 1.06, 0.875], [side * 1.09, 0.91], [side * 1.02, 0.935], [side * 0.95, 0.91]] },
            { z: 0.46, points: [[side * 0.95, 0.855], [side * 1.08, 0.865], [side * 1.12, 0.915], [side * 1.04, 0.955], [side * 0.94, 0.92]] },
            { z: 0.55, points: [[side * 0.99, 0.878], [side * 1.05, 0.882], [side * 1.06, 0.905], [side * 1.02, 0.92], [side * 0.98, 0.902]] }
          ],
          material: "bodyPaint"
        }
      ]
    });

    const makeCanard = (side) => ({
      type: "sweep",
      name: side > 0 ? "FrontCanard_L" : "FrontCanard_R",
      profile: [
        [-0.048, -0.008],
        [0.048, -0.004],
        [0.045, 0.009],
        [-0.048, 0.006]
      ],
      path: [
        [side * 0.80, 0.25, 2.04],
        [side * 0.91, 0.28, 1.92],
        [side * 0.97, 0.33, 1.76]
      ],
      tubularSegments: 14,
      scaleStart: 0.8,
      scaleEnd: 1.1,
      upHint: [0, 1, 0],
      material: "carbon"
    });

    const makeSideSkirt = (side) => ({
      type: "group",
      name: side > 0 ? "SideSkirtAero_L" : "SideSkirtAero_R",
      children: [
        {
          type: "bevelBox",
          name: side > 0 ? "SideSkirtBlade_L" : "SideSkirtBlade_R",
          size: [0.16, 0.042, 1.76],
          radius: 0.014,
          smoothness: 3,
          pos: [side * 0.935, 0.135, 0.0],
          material: "carbon"
        },
        {
          type: "bevelBox",
          name: side > 0 ? "SkirtWinglet_L" : "SkirtWinglet_R",
          size: [0.026, 0.15, 0.24],
          radius: 0.008,
          smoothness: 3,
          pos: [side * 1.005, 0.19, -0.78],
          rot: [-12, side * 6, 0],
          material: "carbon"
        },
        // Sculpted dark side air intake cavity & splitter blade ahead of rear haunches
        {
          type: "bevelBox",
          name: side > 0 ? "SideIntakePocket_L" : "SideIntakePocket_R",
          size: [0.09, 0.34, 0.44],
          radius: 0.025,
          smoothness: 3,
          pos: [side * 0.895, 0.50, -0.72],
          rot: [0, side * -12, side * 6],
          material: "matteLiner"
        },
        {
          type: "bevelBox",
          name: side > 0 ? "SideIntakeVane_L" : "SideIntakeVane_R",
          size: [0.12, 0.024, 0.38],
          radius: 0.007,
          smoothness: 3,
          pos: [side * 0.93, 0.51, -0.72],
          rot: [0, side * -10, side * 8],
          material: "carbon"
        }
      ]
    });

    // Build flush conformal headlight housing, sharp DRL blades & hood extraction vent grids
    const hlHousingGridL = makeHeadlightGrid(1, 5, 6, 2.02, 1.68, 0.48, 0.77, 0.61, 0.82);
    const hlHousingGridR = makeHeadlightGrid(-1, 5, 6, 2.02, 1.68, 0.48, 0.77, 0.61, 0.82);
    const hlDrlGridL = makeHeadlightGrid(1, 3, 6, 1.99, 1.92, 0.50, 0.76, 0.54, 0.78);
    const hlDrlGridR = makeHeadlightGrid(-1, 3, 6, 1.99, 1.92, 0.50, 0.76, 0.54, 0.78);
    const hlDrlOuterL = makeHeadlightGrid(1, 5, 3, 1.96, 1.71, 0.72, 0.77, 0.77, 0.82);
    const hlDrlOuterR = makeHeadlightGrid(-1, 5, 3, 1.96, 1.71, 0.72, 0.77, 0.77, 0.82);

    const hoodVentGrid = [];
    for (let r = 0; r < 5; r++) {
      const z = 1.08 + (1.42 - 1.08) * (r / 4);
      const halfW = 0.24 - 0.03 * (r / 4);
      const row = [];
      for (let c = 0; c < 6; c++) {
        row.push([-halfW + 2 * halfW * (c / 5), z]);
      }
      hoodVentGrid.push(row);
    }

    // Sculpted GT Wing Endplate 2D silhouette (extruded thin + beveled)
    const endplatePts = [
      [-0.24, -0.14],
      [0.24, -0.10],
      [0.26, 0.14],
      [-0.18, 0.11],
      [-0.26, 0.02]
    ];

    // Curved overhanging front chin splitter planform (extruded vertically then laid flat)
    const splitterPts = [
      [-0.95, 1.68],
      [-0.98, 1.94],
      [-0.86, 2.14],
      [-0.56, 2.27],
      [0.0, 2.33],
      [0.56, 2.27],
      [0.86, 2.14],
      [0.98, 1.94],
      [0.95, 1.68],
      [0.72, 1.58],
      [-0.72, 1.58]
    ];

    return {
      name: "HighPolyGTSupercar",
      lighting: "studio",
      materials: {
        bodyPaint: { color: "#c8102e", metalness: 0.35, roughness: 0.13, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 1.32 },
        carbon: { color: "#2d323e", metalness: 0.26, roughness: 0.30, clearcoat: 0.55, clearcoatRoughness: 0.16, texture: "carbon", repeat: [4, 4], envMapIntensity: 0.95 },
        carbonDark: { color: "#1a1e26", metalness: 0.24, roughness: 0.36, clearcoat: 0.35, clearcoatRoughness: 0.20, texture: "carbon", repeat: [3, 3], envMapIntensity: 0.78 },
        glass: { color: "#0a101b", metalness: 0.12, roughness: 0.04, clearcoat: 1.0, clearcoatRoughness: 0.03, opacity: 0.56, transparent: true, envMapIntensity: 1.45 },
        matteLiner: { color: "#0b0d11", metalness: 0.02, roughness: 0.90, envMapIntensity: 0.28 },
        cockpitMatte: { color: "#12151c", metalness: 0.03, roughness: 0.88, envMapIntensity: 0.32 },
        headlightHousing: { color: "#0f131b", metalness: 0.38, roughness: 0.16, clearcoat: 0.95, clearcoatRoughness: 0.05, envMapIntensity: 1.15 },
        headlightLED: { color: "#ffffff", emissive: "#dcf4ff", emissiveIntensity: 3.8, roughness: 0.08, metalness: 0.0 },
        taillightLED: { color: "#ff1a3a", emissive: "#ff1030", emissiveIntensity: 3.6, roughness: 0.10, metalness: 0.0 },
        titanium: { color: "#c4cbd6", metalness: 0.94, roughness: 0.18, envMapIntensity: 1.35 },
        grilleMesh: { color: "#151820", metalness: 0.62, roughness: 0.44, envMapIntensity: 0.65 }
      },
      parts: [
        {
          type: "group",
          name: "Monocoque_Body",
          children: [
            // Sculpted high-poly Catmull-Rom lofted supercar monocoque with curved wheel-arch cutouts
            {
              type: "loft",
              name: "Body_Monocoque_Loft",
              mirrorX: true,
              subdivU: 56,
              subdivV: 36,
              closedV: true,
              capStart: true,
              capEnd: true,
              archCutouts: [
                { z: 1.34, y: 0.345, r: 0.395, depth: 0.29, flare: 0.005 },
                { z: -1.34, y: 0.365, r: 0.415, depth: 0.31, flare: 0.006 }
              ],
              stations: [
                { z: -2.16, points: [[0.0, 0.885], [0.42, 0.895], [0.76, 0.875], [0.89, 0.77], [0.91, 0.56], [0.84, 0.34], [0.64, 0.28], [0.0, 0.27]] },
                { z: -1.96, points: [[0.0, 0.855], [0.44, 0.875], [0.82, 0.905], [0.98, 0.785], [0.99, 0.52], [0.92, 0.24], [0.70, 0.18], [0.0, 0.175]] },
                { z: -1.66, points: [[0.0, 0.835], [0.46, 0.865], [0.86, 0.93], [1.035, 0.78], [1.045, 0.48], [0.96, 0.19], [0.76, 0.16], [0.0, 0.155]] },
                { z: -1.34, points: [[0.0, 0.845], [0.48, 0.87], [0.87, 0.945], [1.055, 0.775], [1.055, 0.46], [0.97, 0.18], [0.78, 0.155], [0.0, 0.155]] },
                { z: -0.96, points: [[0.0, 0.85], [0.48, 0.865], [0.85, 0.91], [1.015, 0.75], [1.00, 0.45], [0.94, 0.175], [0.76, 0.155], [0.0, 0.155]] },
                { z: -0.60, points: [[0.0, 0.84], [0.48, 0.85], [0.79, 0.86], [0.895, 0.705], [0.865, 0.43], [0.91, 0.17], [0.76, 0.15], [0.0, 0.15]] },
                { z: -0.10, points: [[0.0, 0.81], [0.50, 0.82], [0.78, 0.84], [0.905, 0.695], [0.885, 0.42], [0.93, 0.165], [0.78, 0.15], [0.0, 0.15]] },
                { z: 0.46,  points: [[0.0, 0.76], [0.48, 0.78], [0.79, 0.825], [0.935, 0.685], [0.925, 0.42], [0.94, 0.165], [0.78, 0.15], [0.0, 0.15]] },
                { z: 0.92,  points: [[0.0, 0.705], [0.44, 0.725], [0.81, 0.835], [0.975, 0.675], [0.985, 0.42], [0.95, 0.165], [0.78, 0.15], [0.0, 0.15]] },
                { z: 1.34,  points: [[0.0, 0.635], [0.42, 0.66], [0.82, 0.825], [1.01, 0.635], [1.005, 0.40], [0.95, 0.165], [0.76, 0.15], [0.0, 0.15]] },
                { z: 1.72,  points: [[0.0, 0.525], [0.38, 0.545], [0.75, 0.67], [0.94, 0.50], [0.93, 0.31], [0.86, 0.165], [0.68, 0.15], [0.0, 0.15]] },
                { z: 2.02,  points: [[0.0, 0.41], [0.34, 0.43], [0.62, 0.485], [0.80, 0.36], [0.79, 0.24], [0.70, 0.17], [0.50, 0.165], [0.0, 0.165]] },
                { z: 2.18,  points: [[0.0, 0.33], [0.28, 0.34], [0.48, 0.345], [0.59, 0.275], [0.56, 0.22], [0.45, 0.195], [0.28, 0.19], [0.0, 0.19]] },
                { z: 2.24,  points: [[0.0, 0.295], [0.18, 0.295], [0.32, 0.285], [0.38, 0.25], [0.34, 0.225], [0.24, 0.215], [0.12, 0.212], [0.0, 0.212]] }
              ],
              material: "bodyPaint"
            },
            // Solid dark matte underbody chassis floor pan (zero light leaks underneath)
            {
              type: "bevelBox",
              name: "UnderbodyFloorPan",
              size: [1.52, 0.055, 3.82],
              radius: 0.018,
              smoothness: 2,
              pos: [0, 0.168, -0.02],
              material: "matteLiner"
            },
            // 4 Dark Matte Inner Wheel-Well Arch Liners (strictly Y >= 0.16 & tucked cleanly inside red fenders!)
            makeWheelWellLiner("WheelWellLiner_FL", 0.67, 0.345, 1.34, 0.378, 0.24, 1),
            makeWheelWellLiner("WheelWellLiner_FR", 0.67, 0.345, 1.34, 0.378, 0.24, -1),
            makeWheelWellLiner("WheelWellLiner_RL", 0.69, 0.365, -1.34, 0.398, 0.26, 1),
            makeWheelWellLiner("WheelWellLiner_RR", 0.69, 0.365, -1.34, 0.398, 0.26, -1),
            // Crisp GT3 carbon-fiber wheel-arch lip moldings
            makeFenderLip("FenderLip_FL", 0.995, 0.345, 1.34, 0.392, 1),
            makeFenderLip("FenderLip_FR", 0.995, 0.345, 1.34, 0.392, -1),
            makeFenderLip("FenderLip_RL", 1.038, 0.365, -1.34, 0.412, 1),
            makeFenderLip("FenderLip_RR", 1.038, 0.365, -1.34, 0.412, -1),
            // Flush conformal carbon hood extraction vent projected directly onto sculpted hood
            {
              type: "conformalPatch",
              name: "HoodAeroVentRecess",
              target: "Body_Monocoque_Loft",
              grid: hoodVentGrid,
              offsetIn: -0.005,
              offsetOut: 0.009,
              material: "carbonDark"
            }
          ]
        },
        {
          type: "group",
          name: "Cabin_Greenhouse",
          children: [
            // Inner dark cockpit interior tub + twin racing bucket seat headrests (visible through smoked glass!)
            {
              type: "loft",
              name: "CockpitInteriorTub",
              mirrorX: true,
              subdivU: 16,
              subdivV: 16,
              stations: [
                { z: -0.78, points: [[0.0, 0.94], [0.42, 0.92], [0.56, 0.78], [0.0, 0.72]] },
                { z: -0.15, points: [[0.0, 0.98], [0.48, 0.95], [0.62, 0.76], [0.0, 0.70]] },
                { z: 0.56,  points: [[0.0, 0.80], [0.46, 0.78], [0.58, 0.71], [0.0, 0.68]] }
              ],
              material: "cockpitMatte",
              castShadow: false
            },
            {
              type: "bevelBox",
              name: "RacingSeat_L",
              size: [0.34, 0.34, 0.14],
              radius: 0.05,
              smoothness: 3,
              pos: [0.31, 0.94, -0.34],
              rot: [-18, 0, 0],
              material: "cockpitMatte"
            },
            {
              type: "bevelBox",
              name: "RacingSeat_R",
              size: [0.34, 0.34, 0.14],
              radius: 0.05,
              smoothness: 3,
              pos: [-0.31, 0.94, -0.34],
              rot: [-18, 0, 0],
              material: "cockpitMatte"
            },
            // Sleek teardrop smoked glass greenhouse canopy
            {
              type: "loft",
              name: "Greenhouse_Glass_Loft",
              mirrorX: true,
              subdivU: 34,
              subdivV: 26,
              closedV: true,
              capStart: true,
              capEnd: true,
              stations: [
                { z: -1.30, points: [[0.0, 0.87], [0.28, 0.865], [0.44, 0.84], [0.48, 0.81], [0.0, 0.80]] },
                { z: -0.92, points: [[0.0, 1.015], [0.32, 1.005], [0.52, 0.94], [0.62, 0.83], [0.0, 0.81]] },
                { z: -0.52, points: [[0.0, 1.155], [0.34, 1.145], [0.56, 1.07], [0.71, 0.82], [0.0, 0.79]] },
                { z: -0.14, points: [[0.0, 1.19], [0.35, 1.18], [0.56, 1.10], [0.74, 0.80], [0.0, 0.76]] },
                { z: 0.24,  points: [[0.0, 1.135], [0.34, 1.12], [0.54, 1.04], [0.74, 0.78], [0.0, 0.74]] },
                { z: 0.58,  points: [[0.0, 0.94], [0.34, 0.925], [0.58, 0.865], [0.72, 0.75], [0.0, 0.72]] },
                { z: 0.90,  points: [[0.0, 0.73], [0.34, 0.725], [0.58, 0.72], [0.66, 0.695], [0.0, 0.685]] }
              ],
              material: "glass"
            },
            // Sculpted carbon roof panel hugging the upper canopy crown
            {
              type: "loft",
              name: "Roof_Carbon_Loft",
              mirrorX: true,
              subdivU: 20,
              subdivV: 18,
              stations: [
                { z: -0.72, points: [[0.0, 1.105], [0.32, 1.095], [0.48, 1.045], [0.46, 1.02], [0.0, 1.06]] },
                { z: -0.44, points: [[0.0, 1.185], [0.35, 1.175], [0.53, 1.115], [0.51, 1.085], [0.0, 1.14]] },
                { z: -0.14, points: [[0.0, 1.202], [0.36, 1.19], [0.54, 1.125], [0.52, 1.095], [0.0, 1.158]] },
                { z: 0.20,  points: [[0.0, 1.152], [0.35, 1.14], [0.52, 1.075], [0.50, 1.05], [0.0, 1.11]] }
              ],
              material: "carbon"
            },
            // GT3 Carbon Roof Air Scoop
            {
              type: "loft",
              name: "RoofScoop_Loft",
              mirrorX: true,
              subdivU: 16,
              subdivV: 16,
              stations: [
                { z: -0.82, points: [[0.0, 1.07], [0.07, 1.06], [0.09, 1.03], [0.0, 1.02]] },
                { z: -0.42, points: [[0.0, 1.235], [0.11, 1.225], [0.15, 1.17], [0.0, 1.155]] },
                { z: -0.10, points: [[0.0, 1.268], [0.135, 1.258], [0.165, 1.19], [0.0, 1.18]] },
                { z: 0.06,  points: [[0.0, 1.252], [0.125, 1.242], [0.145, 1.182], [0.0, 1.175]] }
              ],
              material: "carbon"
            },
            {
              type: "bevelBox",
              name: "RoofScoopMouth",
              size: [0.22, 0.052, 0.04],
              radius: 0.012,
              smoothness: 2,
              pos: [0, 1.218, 0.055],
              material: "matteLiner"
            },
            // Curved swept A-pillars & fastback roof rails
            makeAPillar(1),
            makeAPillar(-1),
            // Rear louvered carbon mid-engine deck cover
            {
              type: "bevelBox",
              name: "EngineDeckGlassFrame",
              size: [0.76, 0.032, 0.96],
              radius: 0.014,
              smoothness: 3,
              pos: [0, 0.865, -1.44],
              rot: [-2, 0, 0],
              material: "carbonDark"
            },
            {
              type: "bevelBox",
              name: "EngineLouver_1",
              size: [0.64, 0.016, 0.09],
              radius: 0.005,
              smoothness: 2,
              pos: [0, 0.888, -1.16],
              rot: [-14, 0, 0],
              material: "carbon"
            },
            {
              type: "bevelBox",
              name: "EngineLouver_2",
              size: [0.66, 0.016, 0.09],
              radius: 0.005,
              smoothness: 2,
              pos: [0, 0.884, -1.36],
              rot: [-14, 0, 0],
              material: "carbon"
            },
            {
              type: "bevelBox",
              name: "EngineLouver_3",
              size: [0.66, 0.016, 0.09],
              radius: 0.005,
              smoothness: 2,
              pos: [0, 0.880, -1.56],
              rot: [-14, 0, 0],
              material: "carbon"
            },
            {
              type: "bevelBox",
              name: "EngineLouver_4",
              size: [0.62, 0.016, 0.09],
              radius: 0.005,
              smoothness: 2,
              pos: [0, 0.876, -1.76],
              rot: [-14, 0, 0],
              material: "carbon"
            },
            // Aerodynamic stem wing mirrors
            makeMirror(1),
            makeMirror(-1)
          ]
        },
        {
          type: "group",
          name: "Aero_Package",
          children: [
            // Curved overhanging carbon front chin splitter
            {
              type: "extrude",
              name: "FrontChinSplitter",
              points: splitterPts,
              depth: 0.032,
              bevel: { enabled: true, thickness: 0.008, size: 0.008, segments: 3 },
              rot: [90, 0, 0],
              pos: [0, 0.118, 0],
              material: "carbon"
            },
            // Vertical front splitter end-fences
            {
              type: "bevelBox",
              name: "SplitterEndplate_L",
              size: [0.024, 0.115, 0.34],
              radius: 0.007,
              smoothness: 2,
              pos: [0.96, 0.155, 1.92],
              rot: [0, 14, 0],
              material: "carbon"
            },
            {
              type: "bevelBox",
              name: "SplitterEndplate_R",
              size: [0.024, 0.115, 0.34],
              radius: 0.007,
              smoothness: 2,
              pos: [-0.96, 0.155, 1.92],
              rot: [0, -14, 0],
              material: "carbon"
            },
            // Swept carbon front dive-plane canards
            makeCanard(1),
            makeCanard(-1),
            // Recessed front radiator grille cavity & carbon aero strakes
            {
              type: "bevelBox",
              name: "FrontRadiatorGrille",
              size: [1.26, 0.14, 0.16],
              radius: 0.025,
              smoothness: 3,
              pos: [0, 0.185, 2.13],
              material: "grilleMesh"
            },
            {
              type: "bevelBox",
              name: "FrontIntakeBarCenter",
              size: [1.14, 0.018, 0.09],
              radius: 0.005,
              smoothness: 2,
              pos: [0, 0.185, 2.21],
              material: "carbon"
            },
            {
              type: "bevelBox",
              name: "FrontSplitterStrut_L",
              size: [0.016, 0.10, 0.028],
              radius: 0.004,
              smoothness: 2,
              pos: [0.34, 0.168, 2.24],
              rot: [-16, 0, 0],
              material: "titanium"
            },
            {
              type: "bevelBox",
              name: "FrontSplitterStrut_R",
              size: [0.016, 0.10, 0.028],
              radius: 0.004,
              smoothness: 2,
              pos: [-0.34, 0.168, 2.24],
              rot: [-16, 0, 0],
              material: "titanium"
            },
            // Sculpted side skirt blades & side air-intake scoops
            makeSideSkirt(1),
            makeSideSkirt(-1),
            // Rear matte fascia recess + Twin-tunnel Venturi carbon diffuser
            {
              type: "bevelBox",
              name: "RearFasciaGrille",
              size: [1.56, 0.34, 0.12],
              radius: 0.03,
              smoothness: 3,
              pos: [0, 0.56, -2.12],
              material: "grilleMesh"
            },
            {
              type: "bevelBox",
              name: "RearDiffuserTray",
              size: [1.52, 0.16, 0.52],
              radius: 0.025,
              smoothness: 3,
              pos: [0, 0.21, -1.97],
              rot: [11, 0, 0],
              material: "carbonDark"
            },
            {
              type: "bevelBox",
              name: "DiffuserStrake_OuterL",
              size: [0.024, 0.16, 0.44],
              radius: 0.006,
              smoothness: 2,
              pos: [0.58, 0.20, -2.02],
              rot: [11, 0, 0],
              material: "carbon"
            },
            {
              type: "bevelBox",
              name: "DiffuserStrake_InnerL",
              size: [0.024, 0.16, 0.46],
              radius: 0.006,
              smoothness: 2,
              pos: [0.20, 0.195, -2.03],
              rot: [11, 0, 0],
              material: "carbon"
            },
            {
              type: "bevelBox",
              name: "DiffuserStrake_InnerR",
              size: [0.024, 0.16, 0.46],
              radius: 0.006,
              smoothness: 2,
              pos: [-0.20, 0.195, -2.03],
              rot: [11, 0, 0],
              material: "carbon"
            },
            {
              type: "bevelBox",
              name: "DiffuserStrake_OuterR",
              size: [0.024, 0.16, 0.44],
              radius: 0.006,
              smoothness: 2,
              pos: [-0.58, 0.20, -2.02],
              rot: [11, 0, 0],
              material: "carbon"
            },
            // Swan-neck curved airfoil GT Rear Wing
            {
              type: "group",
              name: "GT_RearWing",
              children: [
                {
                  type: "sweep",
                  name: "GTWing_Airfoil",
                  profile: wingAirfoilProfile,
                  path: [
                    [-0.98, 1.125, -2.14],
                    [-0.52, 1.158, -2.16],
                    [0.0, 1.170, -2.17],
                    [0.52, 1.158, -2.16],
                    [0.98, 1.125, -2.14]
                  ],
                  tubularSegments: 36,
                  scaleStart: 0.92,
                  scaleEnd: 0.92,
                  upHint: [0, 1, 0],
                  material: "carbon"
                },
                makeWingPylon(1),
                makeWingPylon(-1),
                {
                  type: "extrude",
                  name: "GTWingEndplate_L",
                  points: endplatePts,
                  depth: 0.022,
                  bevel: { enabled: true, thickness: 0.005, size: 0.005, segments: 2 },
                  rot: [0, -90, 0],
                  pos: [0.985, 1.115, -2.14],
                  material: "bodyPaint"
                },
                {
                  type: "extrude",
                  name: "GTWingEndplate_R",
                  points: endplatePts,
                  depth: 0.022,
                  bevel: { enabled: true, thickness: 0.005, size: 0.005, segments: 2 },
                  rot: [0, -90, 0],
                  pos: [-0.985, 1.115, -2.14],
                  material: "bodyPaint"
                }
              ]
            }
          ]
        },
        {
          type: "group",
          name: "Lights_And_Exhaust",
          children: [
            // Surface-conformal LED Headlight Housings projected onto Body_Monocoque_Loft
            {
              type: "conformalPatch",
              name: "HeadlightHousing_L",
              target: "Body_Monocoque_Loft",
              grid: hlHousingGridL,
              offsetIn: -0.005,
              offsetOut: 0.008,
              material: "headlightHousing"
            },
            {
              type: "conformalPatch",
              name: "HeadlightHousing_R",
              target: "Body_Monocoque_Loft",
              grid: hlHousingGridR,
              offsetIn: -0.005,
              offsetOut: 0.008,
              material: "headlightHousing"
            },
            // Crisp flush surface-conformal LED DRL strips
            {
              type: "conformalPatch",
              name: "HeadlightDRL_Front_L",
              target: "Body_Monocoque_Loft",
              grid: hlDrlGridL,
              offsetIn: 0.003,
              offsetOut: 0.015,
              material: "headlightLED"
            },
            {
              type: "conformalPatch",
              name: "HeadlightDRL_Front_R",
              target: "Body_Monocoque_Loft",
              grid: hlDrlGridR,
              offsetIn: 0.003,
              offsetOut: 0.015,
              material: "headlightLED"
            },
            {
              type: "conformalPatch",
              name: "HeadlightDRL_Sweep_L",
              target: "Body_Monocoque_Loft",
              grid: hlDrlOuterL,
              offsetIn: 0.003,
              offsetOut: 0.015,
              material: "headlightLED"
            },
            {
              type: "conformalPatch",
              name: "HeadlightDRL_Sweep_R",
              target: "Body_Monocoque_Loft",
              grid: hlDrlOuterR,
              offsetIn: 0.003,
              offsetOut: 0.015,
              material: "headlightLED"
            },
            // Rear full-width glowing LED taillight blade inside dark recessed bezel
            {
              type: "sweep",
              name: "TaillightBezel",
              profile: [
                [-0.028, -0.048],
                [0.028, -0.048],
                [0.028, 0.048],
                [-0.028, 0.048]
              ],
              path: [
                [-0.84, 0.775, -2.14],
                [-0.44, 0.79, -2.172],
                [0.0, 0.795, -2.182],
                [0.44, 0.79, -2.172],
                [0.84, 0.775, -2.14]
              ],
              tubularSegments: 28,
              upHint: [0, 1, 0],
              material: "headlightHousing"
            },
            {
              type: "sweep",
              name: "TaillightLED_Blade",
              profile: [
                [-0.018, -0.022],
                [0.022, -0.020],
                [0.022, 0.020],
                [-0.018, 0.022]
              ],
              path: [
                [-0.82, 0.775, -2.162],
                [-0.43, 0.79, -2.196],
                [0.0, 0.795, -2.206],
                [0.43, 0.79, -2.196],
                [0.82, 0.775, -2.162]
              ],
              tubularSegments: 28,
              upHint: [0, 1, 0],
              material: "taillightLED"
            },
            // FIA central vertical rear rain light
            {
              type: "bevelBox",
              name: "FIARainLight",
              size: [0.042, 0.082, 0.032],
              radius: 0.008,
              smoothness: 2,
              pos: [0, 0.255, -2.21],
              material: "taillightLED"
            },
            // Quad hollow-revolved brushed titanium exhaust tips
            {
              type: "hollowRevolve",
              name: "ExhaustTip_L1",
              axis: "z",
              segments: 32,
              profile: exhaustProfile,
              pos: [0.43, 0.34, -2.15],
              material: "titanium"
            },
            {
              type: "hollowRevolve",
              name: "ExhaustTip_L2",
              axis: "z",
              segments: 32,
              profile: exhaustProfile,
              pos: [0.30, 0.34, -2.15],
              material: "titanium"
            },
            {
              type: "hollowRevolve",
              name: "ExhaustTip_R1",
              axis: "z",
              segments: 32,
              profile: exhaustProfile,
              pos: [-0.43, 0.34, -2.15],
              material: "titanium"
            },
            {
              type: "hollowRevolve",
              name: "ExhaustTip_R2",
              axis: "z",
              segments: 32,
              profile: exhaustProfile,
              pos: [-0.30, 0.34, -2.15],
              material: "titanium"
            }
          ]
        },
        // 4 Staggered High-Poly Forged Y-Spoke Wheel & Brembo Brake Assemblies grounded cleanly at Y = 0
        {
          type: "wheel",
          name: "Wheel_FrontLeft",
          pos: [0.895, 0.345, 1.34],
          radius: 0.345,
          width: 0.26,
          side: 1,
          tireColor: "#141518",
          rimColor: "#c8d0dc",
          rimSpokes: 5,
          spokeStyle: "y5",
          caliperColor: "#dc143c",
          brakeDisc: true,
          segments: 28
        },
        {
          type: "wheel",
          name: "Wheel_FrontRight",
          pos: [-0.895, 0.345, 1.34],
          radius: 0.345,
          width: 0.26,
          side: -1,
          tireColor: "#141518",
          rimColor: "#c8d0dc",
          rimSpokes: 5,
          spokeStyle: "y5",
          caliperColor: "#dc143c",
          brakeDisc: true,
          segments: 28
        },
        {
          type: "wheel",
          name: "Wheel_RearLeft",
          pos: [0.925, 0.365, -1.34],
          radius: 0.365,
          width: 0.30,
          side: 1,
          tireColor: "#141518",
          rimColor: "#c8d0dc",
          rimSpokes: 5,
          spokeStyle: "y5",
          caliperColor: "#dc143c",
          brakeDisc: true,
          segments: 28
        },
        {
          type: "wheel",
          name: "Wheel_RearRight",
          pos: [-0.925, 0.365, -1.34],
          radius: 0.365,
          width: 0.30,
          side: -1,
          tireColor: "#141518",
          rimColor: "#c8d0dc",
          rimSpokes: 5,
          spokeStyle: "y5",
          caliperColor: "#dc143c",
          brakeDisc: true,
          segments: 28
        }
      ]
    };
  }

  const STARTER_MODELS = {
    sports_car: buildHighPolyGTSupercarSpec(),

    f1_racer: () => ({
      name: "F1OpenWheelRacer",
      lighting: "studio",
      parts: [
        {
          type: "vehicle",
          name: "F1_OpenWheel_Racer",
          archetype: "f1_openwheel",
          bodyColor: "#ff6b00",
          accentColor: "#0ea5e9",
          finish: "metallic",
          livery: "center_stripe",
          rearWing: "f1_multi",
          spokeStyle: "straight10",
          rimColor: "#1f242d",
          caliperColor: "#ff6b00"
        }
      ]
    }),

    le_mans_lmp: () => ({
      name: "LeMansHypercar",
      lighting: "dramatic",
      parts: [
        {
          type: "vehicle",
          name: "LeMans_LMP_Hypercar",
          archetype: "le_mans_lmp",
          bodyColor: "#0a4f3c",
          accentColor: "#e5c158",
          roofColor: "#11151d",
          finish: "gloss",
          livery: "twin_stripe",
          rearWing: "gt_swan",
          spokeStyle: "y5",
          rimColor: "#d4af37",
          caliperColor: "#f59e0b"
        }
      ]
    }),

    cyberpunk_car: () => ({
      name: "CyberpunkInterceptor",
      lighting: "cyberpunk",
      parts: [
        {
          type: "vehicle",
          name: "Cyberpunk_Interceptor",
          archetype: "cyberpunk",
          bodyColor: "#1a2234",
          accentColor: "#00f0ff",
          roofColor: "#0c111d",
          finish: "satin",
          livery: "two_tone",
          headlightColor: "#00f5ff",
          taillightColor: "#ff2a85",
          spokeStyle: "turbine",
          rimColor: "#303a4f",
          caliperColor: "#ff2a85"
        }
      ]
    }),

    crystal_sword: {
      name: "FantasyCrystalSword",
      lighting: "dramatic",
      materials: {
        crystalOuter: { color: "#38bdf8", metalness: 0.18, roughness: 0.08, clearcoat: 1.0, emissive: "#0284c7", emissiveIntensity: 0.85, opacity: 0.9 },
        crystalCore: { color: "#e0f2fe", emissive: "#7dd3fc", emissiveIntensity: 3.4, roughness: 0.1 },
        gold: { color: "#f5be3b", metalness: 0.92, roughness: 0.2, texture: "metal", repeat: [2, 2] },
        ruby: { color: "#f43f5e", metalness: 0.2, roughness: 0.08, clearcoat: 1.0, emissive: "#e11d48", emissiveIntensity: 1.8 },
        leather: { color: "#3b2316", metalness: 0.06, roughness: 0.82, texture: "wood", repeat: [2, 3] },
        marble: { color: "#cbd5e1", metalness: 0.08, roughness: 0.42, texture: "marble", repeat: [2, 2] },
        obsidian: { color: "#1e2436", metalness: 0.55, roughness: 0.32 }
      },
      parts: [
        {
          type: "group",
          name: "RunePedestal",
          children: [
            { type: "cylinder", name: "PlinthBase", radiusTop: 0.95, radiusBottom: 1.15, height: 0.28, segments: 8, pos: [0, 0.14, 0], material: "obsidian", flatShading: true },
            { type: "cylinder", name: "PlinthStone", radiusTop: 0.72, radiusBottom: 0.88, height: 0.34, segments: 8, pos: [0, 0.44, 0], material: "marble", flatShading: true },
            { type: "torus", name: "RuneRing", radius: 0.78, tube: 0.032, rot: [90, 0, 0], pos: [0, 0.3, 0], material: "crystalCore" }
          ]
        },
        {
          type: "group",
          name: "CrystalSword",
          pos: [0, 0.56, 0],
          rot: [0, 0, -6],
          children: [
            // Faceted bevel-extruded broad blade
            {
              type: "extrude",
              name: "CrystalBlade",
              points: [
                [0, 3.05],
                [0.24, 2.55],
                [0.19, 0.95],
                [0.14, 0.85],
                [-0.14, 0.85],
                [-0.19, 0.95],
                [-0.24, 2.55]
              ],
              depth: 0.075,
              bevel: { enabled: true, thickness: 0.035, size: 0.03, segments: 2 },
              material: "crystalOuter"
            },
            // Glowing inner energy spine
            {
              type: "extrude",
              name: "EnergyCore",
              points: [
                [0, 2.75],
                [0.065, 2.42],
                [0.055, 0.95],
                [-0.055, 0.95],
                [-0.065, 2.42]
              ],
              depth: 0.095,
              bevel: { enabled: true, thickness: 0.015, size: 0.012, segments: 1 },
              material: "crystalCore"
            },
            // Ornate Crossguard
            {
              type: "extrude",
              name: "GoldCrossguard",
              points: [
                [-0.68, 1.02],
                [-0.24, 0.96],
                [0, 1.06],
                [0.24, 0.96],
                [0.68, 1.02],
                [0.54, 0.78],
                [0.2, 0.82],
                [0, 0.74],
                [-0.2, 0.82],
                [-0.54, 0.78]
              ],
              depth: 0.16,
              bevel: { enabled: true, thickness: 0.035, size: 0.025, segments: 2 },
              material: "gold"
            },
            { type: "sphere", name: "CenterRuby", radius: 0.11, segments: 8, pos: [0, 0.9, 0.09], scale: [1, 1.25, 0.55], material: "ruby", flatShading: true },
            { type: "sphere", name: "BackRuby", radius: 0.11, segments: 8, pos: [0, 0.9, -0.09], scale: [1, 1.25, 0.55], material: "ruby", flatShading: true },
            // Hilt Grip
            {
              type: "lathe",
              name: "LeatherGrip",
              points: [
                [0.065, 0.18],
                [0.082, 0.3],
                [0.068, 0.42],
                [0.085, 0.54],
                [0.072, 0.66],
                [0.09, 0.8]
              ],
              segments: 20,
              material: "leather"
            },
            { type: "torus", name: "GripBand1", radius: 0.082, tube: 0.016, rot: [90, 0, 0], pos: [0, 0.34, 0], material: "gold" },
            { type: "torus", name: "GripBand2", radius: 0.084, tube: 0.016, rot: [90, 0, 0], pos: [0, 0.54, 0], material: "gold" },
            { type: "torus", name: "GripBand3", radius: 0.088, tube: 0.016, rot: [90, 0, 0], pos: [0, 0.74, 0], material: "gold" },
            // Pommel
            { type: "cylinder", name: "PommelCollar", radiusTop: 0.12, radiusBottom: 0.14, height: 0.12, segments: 8, pos: [0, 0.15, 0], material: "gold", flatShading: true },
            { type: "cone", name: "PommelCrystal", radius: 0.11, height: 0.24, segments: 6, pos: [0, 0.0, 0], rot: [180, 0, 0], material: "crystalOuter", flatShading: true }
          ]
        },
        // Orbiting floating crystal shards
        { type: "cone", name: "Shard_1", radius: 0.08, height: 0.32, segments: 5, pos: [0.68, 2.35, 0.28], rot: [18, 20, -24], material: "crystalOuter", flatShading: true },
        { type: "cone", name: "Shard_2", radius: 0.065, height: 0.26, segments: 5, pos: [-0.62, 1.85, -0.22], rot: [-14, 15, 22], material: "crystalCore", flatShading: true }
      ]
    },

    treasure_chest: {
      name: "StudTreasureChest",
      lighting: "studio",
      materials: {
        oakWood: { color: "#a46234", metalness: 0.05, roughness: 0.68, texture: "wood", repeat: [2, 2] },
        studTrim: { color: "#c27d42", metalness: 0.08, roughness: 0.52, texture: "studs", repeat: [3, 2] },
        forgedIron: { color: "#3b4354", metalness: 0.88, roughness: 0.34, texture: "metal", repeat: [2, 2] },
        gold: { color: "#fbbf24", metalness: 0.94, roughness: 0.18, clearcoat: 0.4 },
        emerald: { color: "#10b981", metalness: 0.15, roughness: 0.08, clearcoat: 1.0, emissive: "#059669", emissiveIntensity: 1.4 },
        sapphire: { color: "#3b82f6", metalness: 0.15, roughness: 0.08, clearcoat: 1.0, emissive: "#2563eb", emissiveIntensity: 1.5 },
        ruby: { color: "#f43f5e", metalness: 0.15, roughness: 0.08, clearcoat: 1.0, emissive: "#e11d48", emissiveIntensity: 1.5 },
        velvet: { color: "#7f1d1d", metalness: 0.02, roughness: 0.9 }
      },
      parts: [
        {
          type: "group",
          name: "ChestBase",
          children: [
            { type: "box", name: "BasePlinth", size: [2.24, 0.14, 1.48], pos: [0, 0.07, 0], material: "studTrim" },
            { type: "box", name: "FrontWall", size: [2.1, 0.86, 0.12], pos: [0, 0.56, 0.64], material: "oakWood" },
            { type: "box", name: "BackWall", size: [2.1, 0.86, 0.12], pos: [0, 0.56, -0.64], material: "oakWood" },
            { type: "box", name: "LeftWall", size: [0.12, 0.86, 1.38], pos: [1.0, 0.56, 0], material: "oakWood" },
            { type: "box", name: "RightWall", size: [0.12, 0.86, 1.38], pos: [-1.0, 0.56, 0], material: "oakWood" },
            { type: "box", name: "InnerVelvetFloor", size: [1.94, 0.52, 1.2], pos: [0, 0.42, 0], material: "velvet" },
            // Iron bands
            { type: "box", name: "IronBandLeft", size: [0.16, 0.92, 1.44], pos: [0.96, 0.56, 0], material: "forgedIron" },
            { type: "box", name: "IronBandRight", size: [0.16, 0.92, 1.44], pos: [-0.96, 0.56, 0], material: "forgedIron" },
            { type: "box", name: "IronBandCenter", size: [0.14, 0.9, 1.44], pos: [0, 0.56, 0], material: "forgedIron" },
            { type: "box", name: "GoldLockPlate", size: [0.34, 0.36, 0.08], pos: [0, 0.84, 0.72], material: "gold" },
            { type: "cylinder", name: "Keyhole", radius: 0.045, height: 0.09, rot: [90, 0, 0], pos: [0, 0.84, 0.74], material: "forgedIron" }
          ]
        },
        {
          type: "group",
          name: "ArchedLid_Open",
          pos: [0, 0.99, -0.66],
          rot: [-40, 0, 0],
          children: [
            { type: "box", name: "LidFrameBase", size: [2.16, 0.14, 1.42], pos: [0, 0.07, 0.66], material: "studTrim" },
            { type: "cylinder", name: "LidArchWood", radius: 0.68, height: 2.04, segments: 20, rot: [0, 0, 90], pos: [0, 0.14, 0.66], scale: [0.75, 1, 1], material: "oakWood" },
            { type: "cylinder", name: "LidIronRimL", radius: 0.7, height: 0.16, segments: 20, rot: [0, 0, 90], pos: [0.98, 0.14, 0.66], scale: [0.76, 1, 1], material: "forgedIron" },
            { type: "cylinder", name: "LidIronRimR", radius: 0.7, height: 0.16, segments: 20, rot: [0, 0, 90], pos: [-0.98, 0.14, 0.66], scale: [0.76, 1, 1], material: "forgedIron" },
            { type: "cylinder", name: "LidIronRimMid", radius: 0.7, height: 0.14, segments: 20, rot: [0, 0, 90], pos: [0, 0.14, 0.66], scale: [0.76, 1, 1], material: "forgedIron" },
            { type: "box", name: "GoldClasp", size: [0.22, 0.28, 0.09], pos: [0, 0.02, 1.38], material: "gold" }
          ]
        },
        {
          type: "group",
          name: "TreasureHoard",
          children: [
            { type: "sphere", name: "GoldMound", radius: 0.72, segments: 18, pos: [0, 0.7, 0], scale: [1.35, 0.45, 0.8], material: "gold", flatShading: true },
            { type: "box", name: "GoldBar1", size: [0.42, 0.14, 0.2], pos: [-0.46, 0.96, 0.18], rot: [8, 22, -6], material: "gold" },
            { type: "box", name: "GoldBar2", size: [0.42, 0.14, 0.2], pos: [0.42, 0.94, -0.06], rot: [-6, -18, 9], material: "gold" },
            { type: "cylinder", name: "CoinStack1", radius: 0.11, height: 0.22, pos: [0.18, 0.96, 0.28], material: "gold" },
            { type: "cylinder", name: "CoinStack2", radius: 0.11, height: 0.16, pos: [-0.14, 0.95, 0.34], material: "gold" },
            { type: "cylinder", name: "CoinStack3", radius: 0.11, height: 0.2, pos: [0.64, 0.92, 0.26], material: "gold" },
            { type: "sphere", name: "GiantEmerald", radius: 0.18, segments: 6, pos: [0.02, 1.08, 0.04], scale: [0.9, 1.3, 0.9], material: "emerald", flatShading: true },
            { type: "sphere", name: "SapphireGem", radius: 0.14, segments: 6, pos: [-0.38, 1.05, -0.14], scale: [1.1, 1.15, 0.85], material: "sapphire", flatShading: true },
            { type: "sphere", name: "RubyGem", radius: 0.14, segments: 6, pos: [0.48, 1.04, 0.16], scale: [1, 1.2, 0.9], material: "ruby", flatShading: true },
            { type: "cylinder", name: "SpilledCoin1", radius: 0.1, height: 0.03, pos: [0.35, 0.015, 0.98], material: "gold" },
            { type: "cylinder", name: "SpilledCoin2", radius: 0.1, height: 0.03, pos: [0.54, 0.015, 0.88], material: "gold" },
            { type: "cylinder", name: "SpilledCoin3", radius: 0.1, height: 0.03, pos: [-0.42, 0.015, 0.94], material: "gold" }
          ]
        }
      ]
    },

    pine_tree: {
      name: "StylizedPineTree",
      lighting: "daylight",
      materials: {
        moss: { color: "#4d9a4a", metalness: 0.02, roughness: 0.86, flatShading: true },
        stone: { color: "#7f8a99", metalness: 0.05, roughness: 0.82, texture: "concrete", repeat: [2, 2], flatShading: true },
        bark: { color: "#6e472b", metalness: 0.04, roughness: 0.85, texture: "wood", repeat: [2, 3], flatShading: true },
        foliageDeep: { color: "#155e42", metalness: 0.02, roughness: 0.72, flatShading: true },
        foliageMid: { color: "#1e7a52", metalness: 0.02, roughness: 0.7, flatShading: true },
        foliageBright: { color: "#2d9c66", metalness: 0.02, roughness: 0.68, flatShading: true },
        snow: { color: "#f1f5f9", metalness: 0.02, roughness: 0.55, flatShading: true },
        lanternMetal: { color: "#2c3342", metalness: 0.85, roughness: 0.3 },
        lanternGlow: { color: "#fef08a", emissive: "#fbbf24", emissiveIntensity: 3.4, roughness: 0.2 },
        mushroomCap: { color: "#e11d48", metalness: 0.05, roughness: 0.45, flatShading: true },
        mushroomStem: { color: "#f5efe6", metalness: 0.02, roughness: 0.8 }
      },
      parts: [
        {
          type: "group",
          name: "IslandPlinth",
          children: [
            { type: "cylinder", name: "StoneBase", radiusTop: 1.55, radiusBottom: 1.72, height: 0.28, segments: 9, pos: [0, 0.14, 0], material: "stone" },
            { type: "cylinder", name: "MossTurf", radiusTop: 1.46, radiusBottom: 1.56, height: 0.16, segments: 9, pos: [0, 0.34, 0], material: "moss" },
            { type: "sphere", name: "Boulder1", radius: 0.34, segments: 7, pos: [-0.88, 0.48, 0.54], scale: [1.2, 0.75, 0.95], material: "stone" },
            { type: "sphere", name: "Boulder2", radius: 0.22, segments: 7, pos: [-0.55, 0.44, 0.78], scale: [1.1, 0.7, 1.0], material: "stone" },
            { type: "sphere", name: "Boulder3", radius: 0.26, segments: 7, pos: [0.85, 0.46, -0.44], scale: [1.15, 0.72, 0.9], material: "stone" }
          ]
        },
        {
          type: "group",
          name: "TreeTrunk_And_Lantern",
          children: [
            { type: "cylinder", name: "MainTrunk", radiusTop: 0.18, radiusBottom: 0.34, height: 1.55, segments: 8, pos: [0, 1.12, 0], material: "bark" },
            { type: "cylinder", name: "Root1", radiusTop: 0.09, radiusBottom: 0.16, height: 0.55, segments: 6, pos: [0.24, 0.52, 0.18], rot: [22, 0, -34], material: "bark" },
            { type: "cylinder", name: "Root2", radiusTop: 0.09, radiusBottom: 0.15, height: 0.52, segments: 6, pos: [-0.26, 0.5, -0.14], rot: [-18, 0, 36], material: "bark" },
            { type: "cylinder", name: "LanternBranch", radiusTop: 0.04, radiusBottom: 0.07, height: 0.85, segments: 6, pos: [0.48, 1.44, 0.22], rot: [12, 0, -68], material: "bark" },
            { type: "cylinder", name: "LanternHook", radius: 0.015, height: 0.22, pos: [0.82, 1.42, 0.28], material: "lanternMetal" },
            { type: "cylinder", name: "LanternCap", radiusTop: 0.04, radiusBottom: 0.14, height: 0.09, segments: 6, pos: [0.82, 1.32, 0.28], material: "lanternMetal" },
            { type: "cylinder", name: "LanternGlass", radius: 0.095, height: 0.2, segments: 6, pos: [0.82, 1.18, 0.28], material: "lanternGlow" },
            { type: "cylinder", name: "LanternBottom", radius: 0.11, height: 0.05, segments: 6, pos: [0.82, 1.06, 0.28], material: "lanternMetal" }
          ]
        },
        {
          type: "group",
          name: "PineFoliageTiers",
          children: [
            { type: "cone", name: "BoughTier1", radius: 1.42, height: 1.38, segments: 8, pos: [0, 2.02, 0], rot: [0, 12, 0], material: "foliageDeep" },
            { type: "cone", name: "BoughTier2", radius: 1.16, height: 1.24, segments: 8, pos: [0, 2.74, 0], rot: [0, 35, 0], material: "foliageMid" },
            { type: "cone", name: "BoughTier3", radius: 0.88, height: 1.1, segments: 8, pos: [0, 3.38, 0], rot: [0, 15, 0], material: "foliageBright" },
            { type: "cone", name: "BoughTier4", radius: 0.58, height: 0.92, segments: 8, pos: [0, 3.96, 0], rot: [0, 42, 0], material: "foliageBright" },
            { type: "cone", name: "SnowCap", radius: 0.34, height: 0.52, segments: 8, pos: [0, 4.19, 0], rot: [0, 42, 0], material: "snow" }
          ]
        },
        {
          type: "group",
          name: "ForestMushrooms",
          children: [
            { type: "cylinder", name: "MushStem1", radiusTop: 0.05, radiusBottom: 0.07, height: 0.24, pos: [0.58, 0.52, 0.56], material: "mushroomStem" },
            { type: "cone", name: "MushCap1", radius: 0.18, height: 0.15, segments: 9, pos: [0.58, 0.68, 0.56], material: "mushroomCap" },
            { type: "cylinder", name: "MushStem2", radiusTop: 0.035, radiusBottom: 0.05, height: 0.17, pos: [0.76, 0.48, 0.42], material: "mushroomStem" },
            { type: "cone", name: "MushCap2", radius: 0.13, height: 0.11, segments: 9, pos: [0.76, 0.6, 0.42], material: "mushroomCap" }
          ]
        }
      ]
    },

    scifi_crate: {
      name: "SciFiSupplyCrate",
      lighting: "dramatic",
      materials: {
        hullDark: { color: "#27303f", metalness: 0.72, roughness: 0.34 },
        hullLight: { color: "#4b596e", metalness: 0.62, roughness: 0.38 },
        trimDark: { color: "#151a24", metalness: 0.85, roughness: 0.28 },
        cyanGlow: { color: "#38bdf8", emissive: "#0ea5e9", emissiveIntensity: 1.6, metalness: 0.1, roughness: 0.2 },
        amberGlow: { color: "#fbbf24", emissive: "#f59e0b", emissiveIntensity: 1.2, metalness: 0.1, roughness: 0.25 }
      },
      parts: [
        { type: "box", name: "CrateCore", size: [1.9, 1.15, 1.3], pos: [0, 0.62, 0], material: "hullDark" },
        { type: "box", name: "CrateLid", size: [1.98, 0.16, 1.38], pos: [0, 1.24, 0], material: "hullLight" },
        { type: "box", name: "CrateBaseSkid", size: [1.96, 0.1, 1.34], pos: [0, 0.05, 0], material: "trimDark" },
        { type: "box", name: "TopReinforceRib1", size: [0.18, 0.06, 1.36], pos: [-0.55, 1.34, 0], material: "trimDark" },
        { type: "box", name: "TopReinforceRib2", size: [0.18, 0.06, 1.36], pos: [0.55, 1.34, 0], material: "trimDark" },
        { type: "box", name: "FrontGlowStrip", size: [1.2, 0.07, 0.04], pos: [0, 0.92, 0.66], material: "cyanGlow" },
        { type: "box", name: "BackGlowStrip", size: [1.2, 0.07, 0.04], pos: [0, 0.92, -0.66], material: "cyanGlow" },
        { type: "box", name: "LatchLeft", size: [0.16, 0.32, 0.08], pos: [-0.52, 0.62, 0.67], material: "hullLight" },
        { type: "box", name: "LatchRight", size: [0.16, 0.32, 0.08], pos: [0.52, 0.62, 0.67], material: "hullLight" },
        { type: "box", name: "StatusIndicator", size: [0.22, 0.08, 0.05], pos: [0, 0.62, 0.67], material: "amberGlow" },
        { type: "box", name: "CornerGuardFL", size: [0.18, 1.24, 0.18], pos: [-0.94, 0.66, 0.64], material: "trimDark" },
        { type: "box", name: "CornerGuardFR", size: [0.18, 1.24, 0.18], pos: [0.94, 0.66, 0.64], material: "trimDark" },
        { type: "box", name: "CornerGuardBL", size: [0.18, 1.24, 0.18], pos: [-0.94, 0.66, -0.64], material: "trimDark" },
        { type: "box", name: "CornerGuardBR", size: [0.18, 1.24, 0.18], pos: [0.94, 0.66, -0.64], material: "trimDark" }
      ]
    },

    cozy_campfire: {
      name: "CozyCampfire",
      lighting: "dramatic",
      materials: {
        stone: { color: "#6b7280", roughness: 0.9, metalness: 0.04 },
        stoneDark: { color: "#4b5563", roughness: 0.92, metalness: 0.04 },
        charWood: { color: "#4a2c18", roughness: 0.88, metalness: 0.02 },
        ember: { color: "#ea580c", emissive: "#dc2626", emissiveIntensity: 1.5, roughness: 0.6 },
        flameOuter: { color: "#f97316", emissive: "#ea580c", emissiveIntensity: 1.8, roughness: 0.25 },
        flameCore: { color: "#fef08a", emissive: "#facc15", emissiveIntensity: 2.0, roughness: 0.15 }
      },
      parts: [
        { type: "cylinder", name: "AshBed", radiusTop: 0.92, radiusBottom: 1.02, height: 0.1, segments: 12, pos: [0, 0.05, 0], material: "ember" },
        { type: "sphere", name: "Stone1", radius: 0.24, pos: [0.95, 0.16, 0], scale: [1.1, 0.72, 0.95], material: "stone" },
        { type: "sphere", name: "Stone2", radius: 0.23, pos: [0.68, 0.15, 0.68], scale: [1.0, 0.68, 1.15], material: "stoneDark" },
        { type: "sphere", name: "Stone3", radius: 0.25, pos: [0, 0.17, 0.96], scale: [1.15, 0.74, 0.92], material: "stone" },
        { type: "sphere", name: "Stone4", radius: 0.22, pos: [-0.68, 0.15, 0.68], scale: [1.05, 0.7, 1.05], material: "stoneDark" },
        { type: "sphere", name: "Stone5", radius: 0.24, pos: [-0.95, 0.16, 0], scale: [1.12, 0.72, 0.96], material: "stone" },
        { type: "sphere", name: "Stone6", radius: 0.23, pos: [-0.68, 0.15, -0.68], scale: [0.98, 0.68, 1.1], material: "stoneDark" },
        { type: "sphere", name: "Stone7", radius: 0.25, pos: [0, 0.17, -0.96], scale: [1.15, 0.74, 0.9], material: "stone" },
        { type: "sphere", name: "Stone8", radius: 0.22, pos: [0.68, 0.15, -0.68], scale: [1.05, 0.7, 1.05], material: "stoneDark" },
        { type: "cylinder", name: "Log1", radiusTop: 0.09, radiusBottom: 0.11, height: 1.25, segments: 8, pos: [0, 0.24, 0], rot: [72, 18, 0], material: "charWood" },
        { type: "cylinder", name: "Log2", radiusTop: 0.09, radiusBottom: 0.11, height: 1.25, segments: 8, pos: [0, 0.26, 0], rot: [72, 138, 0], material: "charWood" },
        { type: "cylinder", name: "Log3", radiusTop: 0.09, radiusBottom: 0.11, height: 1.25, segments: 8, pos: [0, 0.25, 0], rot: [72, 258, 0], material: "charWood" },
        { type: "cone", name: "FlameOuter1", radius: 0.36, height: 0.95, segments: 7, pos: [0, 0.68, 0], material: "flameOuter" },
        { type: "cone", name: "FlameOuter2", radius: 0.24, height: 0.72, segments: 6, pos: [0.16, 0.56, 0.12], rot: [0, 0, -10], material: "flameOuter" },
        { type: "cone", name: "FlameCore", radius: 0.2, height: 0.66, segments: 6, pos: [-0.04, 0.56, -0.02], material: "flameCore" }
      ]
    },

    medieval_lantern: {
      name: "MedievalStreetLantern",
      lighting: "dramatic",
      materials: {
        iron: { color: "#27272a", metalness: 0.84, roughness: 0.36 },
        gold: { color: "#d97706", metalness: 0.82, roughness: 0.28 },
        warmGlow: { color: "#fef3c7", emissive: "#f59e0b", emissiveIntensity: 2.0, roughness: 0.12 }
      },
      parts: [
        { type: "cylinder", name: "BasePlinth", radiusTop: 0.24, radiusBottom: 0.34, height: 0.36, segments: 8, pos: [0, 0.18, 0], material: "iron" },
        { type: "cylinder", name: "MainPost", radiusTop: 0.075, radiusBottom: 0.11, height: 3.1, segments: 10, pos: [0, 1.88, 0], material: "iron" },
        { type: "cylinder", name: "MidCollar", radiusTop: 0.13, radiusBottom: 0.13, height: 0.12, segments: 8, pos: [0, 1.45, 0], material: "gold" },
        { type: "sphere", name: "PostFinial", radius: 0.11, pos: [0, 3.48, 0], material: "gold" },
        { type: "box", name: "ArmBeam", size: [0.88, 0.075, 0.075], pos: [0.42, 3.24, 0], material: "iron" },
        { type: "box", name: "ArmBrace", size: [0.58, 0.055, 0.055], pos: [0.24, 3.02, 0], rot: [0, 0, 38], material: "iron" },
        { type: "cylinder", name: "LanternRoof", radiusTop: 0.04, radiusBottom: 0.24, height: 0.22, segments: 6, pos: [0.82, 3.08, 0], material: "iron" },
        { type: "cylinder", name: "LanternGlass", radiusTop: 0.17, radiusBottom: 0.13, height: 0.34, segments: 6, pos: [0.82, 2.8, 0], material: "warmGlow" },
        { type: "cylinder", name: "LanternFloor", radiusTop: 0.15, radiusBottom: 0.08, height: 0.12, segments: 6, pos: [0.82, 2.58, 0], material: "gold" }
      ]
    },

    crystal_pedestal: {
      name: "ArcaneCrystalPedestal",
      lighting: "studio",
      materials: {
        marble: { color: "#e2e8f0", roughness: 0.35, metalness: 0.08 },
        gold: { color: "#eab308", metalness: 0.86, roughness: 0.24 },
        crystalMain: { color: "#38bdf8", emissive: "#0284c7", emissiveIntensity: 1.5, metalness: 0.2, roughness: 0.1 },
        crystalAccent: { color: "#a855f7", emissive: "#7e22ce", emissiveIntensity: 1.35, metalness: 0.2, roughness: 0.12 }
      },
      parts: [
        { type: "cylinder", name: "DaisStep1", radiusTop: 1.25, radiusBottom: 1.38, height: 0.22, segments: 8, pos: [0, 0.11, 0], material: "marble" },
        { type: "cylinder", name: "DaisStep2", radiusTop: 0.94, radiusBottom: 1.04, height: 0.22, segments: 8, pos: [0, 0.33, 0], material: "marble" },
        { type: "cylinder", name: "PedestalColumn", radiusTop: 0.42, radiusBottom: 0.52, height: 0.88, segments: 8, pos: [0, 0.86, 0], material: "marble" },
        { type: "cylinder", name: "GoldCrownRing", radiusTop: 0.54, radiusBottom: 0.48, height: 0.12, segments: 8, pos: [0, 1.34, 0], material: "gold" },
        { type: "cone", name: "MainCrystalTop", radius: 0.34, height: 1.15, segments: 6, pos: [0, 2.18, 0], material: "crystalMain" },
        { type: "cone", name: "MainCrystalBottom", radius: 0.34, height: 0.52, segments: 6, pos: [0, 1.35, 0], rot: [180, 0, 0], material: "crystalMain" },
        { type: "cone", name: "SideCrystal1", radius: 0.18, height: 0.74, segments: 6, pos: [0.34, 1.72, 0.16], rot: [14, 0, -22], material: "crystalAccent" },
        { type: "cone", name: "SideCrystal2", radius: 0.16, height: 0.64, segments: 6, pos: [-0.32, 1.68, -0.14], rot: [-12, 0, 24], material: "crystalAccent" }
      ]
    }
  };

  // ==================== GEOMETRY DIAGNOSTICS (FLOATING PART DETECTOR) ====================
  function boxSurfaceDistance(a, b) {
    const dx = Math.max(0, a.min.x - b.max.x, b.min.x - a.max.x);
    const dy = Math.max(0, a.min.y - b.max.y, b.min.y - a.max.y);
    const dz = Math.max(0, a.min.z - b.max.z, b.min.z - a.max.z);
    return Math.hypot(dx, dy, dz);
  }

  function detectFloatingParts(root) {
    if (!root) return [];
    root.updateMatrixWorld(true);

    const PARAMETRIC_TYPES = new Set(["vehicle", "airfoilwing", "weapon", "architecture", "tree"]);
    const targets = [];
    const colliders = [];

    function collectLeafColliders(node) {
      if (!node || !node.visible) return;
      const pType = (node.userData && node.userData.partType) || "";
      if (node.isMesh || pType === "wheel") {
        const box = new THREE.Box3().setFromObject(node);
        if (!box.isEmpty()) colliders.push({ obj: node, box });
        return;
      }
      for (const child of node.children || []) {
        collectLeafColliders(child);
      }
    }

    function walk(node, isRoot) {
      if (!node || !node.visible) return;
      const pType = (node.userData && node.userData.partType) || "";
      if (!isRoot) {
        if (node.isMesh || pType === "wheel") {
          const box = new THREE.Box3().setFromObject(node);
          if (!box.isEmpty()) {
            const entry = { obj: node, name: node.name || "Part", box };
            targets.push(entry);
            colliders.push(entry);
          }
          return;
        }
        if (PARAMETRIC_TYPES.has(pType)) {
          const box = new THREE.Box3().setFromObject(node);
          if (!box.isEmpty()) {
            targets.push({ obj: node, name: node.name || pType, box });
          }
          // Register sub-meshes/wheels as fine-grained colliders so nearby custom parts
          // are tested against real surface bounds rather than a coarse outer vehicle AABB.
          collectLeafColliders(node);
          return;
        }
        // Also inspect multi-child user groups as a unit to catch detached sub-assemblies
        if (node.children && node.children.length >= 2) {
          const box = new THREE.Box3().setFromObject(node);
          if (!box.isEmpty()) {
            targets.push({ obj: node, name: node.name || "Group", box, isGroup: true });
          }
        }
      }
      for (const child of node.children || []) {
        walk(child, false);
      }
    }

    walk(root, true);
    if (targets.length < 2 || colliders.length < 2) return [];

    const warnings = [];
    const centerTmp = new THREE.Vector3();
    const flaggedGroups = [];

    for (const a of targets) {
      if (warnings.length >= 10) break;
      // Ignore parts resting cleanly on or near the ground floor
      if (a.box.min.y <= 0.06) continue;
      // Avoid redundant child warnings when an entire detached parent group was already flagged
      if (flaggedGroups.some((g) => isDescendantOf(a.obj, g))) continue;

      let minGap = Infinity;
      let compared = 0;
      for (const b of colliders) {
        if (b.obj === a.obj) continue;
        if (isDescendantOf(b.obj, a.obj) || isDescendantOf(a.obj, b.obj)) continue;
        compared++;
        const gap = boxSurfaceDistance(a.box, b.box);
        if (gap < minGap) {
          minGap = gap;
          if (minGap <= 0.08) break;
        }
      }

      if (compared > 0 && minGap > 0.08) {
        a.box.getCenter(centerTmp);
        const cx = centerTmp.x.toFixed(2);
        const cy = centerTmp.y.toFixed(2);
        const cz = centerTmp.z.toFixed(2);
        warnings.push(
          "Floating/detached part '" + a.name + "' is " + minGap.toFixed(2) +
          "m away from nearest geometry (center [" + cx + ", " + cy + ", " + cz +
          "]) — adjust pos or attach it cleanly!"
        );
        if (a.isGroup) flaggedGroups.push(a.obj);
      }
    }

    return warnings;
  }

  function detectToyPrimitiveWarnings(root, spec, info) {
    if (!root) return [];
    const warnings = [];
    const orgPattern = /(tree|agac|ağaç|oak|pine|sakura|willow|palm|forest|bush|plant|foliage|canopy|bark|trunk|leaf|leaves)/i;

    let hasParametricTree = false;
    let hasAdvancedGeo = Boolean(spec && typeof spec.script === "string" && spec.script.trim());
    let sphereCount = 0;
    let cylinderCount = 0;
    let glossyFoliageSphereCount = 0;
    const namesJoined = [String((spec && spec.name) || ""), String((info && info.name) || "")];

    root.traverse((node) => {
      if (!node) return;
      if (node.name) namesJoined.push(node.name);
      const pType = String((node.userData && node.userData.partType) || "").toLowerCase();
      if (pType === "tree") hasParametricTree = true;
      if (pType === "loft" || pType === "smoothloft" || pType === "sweep" || pType === "hollowrevolve" || pType === "vehicle" || pType === "architecture" || pType === "weapon") {
        hasAdvancedGeo = true;
      }
      if (!node.isMesh) return;
      if (pType === "sphere") {
        sphereCount += 1;
        const m = node.material;
        const r = m && typeof m.roughness === "number" ? m.roughness : 0.45;
        if (r < 0.65) {
          glossyFoliageSphereCount += 1;
        }
      } else if (pType === "cylinder") {
        cylinderCount += 1;
      }
    });

    const looksOrganic = orgPattern.test(namesJoined.join(" "));
    if (looksOrganic && !hasParametricTree && !hasAdvancedGeo && sphereCount >= 3 && cylinderCount >= 1) {
      warnings.push(
        "QUALITY WARNING: Organic/tree model built from basic sphere+cylinder primitives (toy lollipop look). Rebuild using { type: 'tree', species: 'oak'|'pine'|'sakura'|'autumn'|'willow'|'palm'|'stylized'|'dead', height: 6.8, detail: 'high' } or custom sculpted geometry/script, then inspect with studio3d_render."
      );
    }
    if (looksOrganic && !hasParametricTree && glossyFoliageSphereCount >= 2) {
      warnings.push(
        "QUALITY WARNING: Foliage spheres look glossy/plastic (roughness < 0.65). Use parametric type 'tree' or matte foliage roughness >= 0.80 with sculpted leaf clusters."
      );
    }
    return warnings;
  }

  // ==================== BUILD & SERIALIZATION ENGINE ====================
  function buildFromSpec(args) {
    const spec = args || {};
    if (spec.clear !== false) {
      clearScene();
    }
    if (spec.name && typeof spec.name === "string") {
      setModelName(spec.name.trim() || "Model");
    }
    if (spec.lighting) {
      setLighting(spec.lighting);
    } else if (spec.environment) {
      setLighting(spec.environment);
    }
    if (Array.isArray(spec.lights)) {
      applyCustomLightsArray(spec.lights);
    }

    const materialsMap = spec.materials && typeof spec.materials === "object" ? spec.materials : {};
    if (Array.isArray(spec.parts)) {
      for (const p of spec.parts) {
        addPart(p, modelRoot, materialsMap);
      }
    }

    // Optional procedural JS snippet (guarded for MV3 CSP & runtime errors)
    if (typeof spec.script === "string" && spec.script.trim()) {
      const geo = window.CCStudio3DGeo || {};
      const param = window.CCStudio3DParametric || {};
      const paramHelpers = createParametricHelpers(materialsMap);
      const addMesh = (name, geometry, material, opts) => {
        const o = opts || {};
        const parent = o.parent || modelRoot;
        let mat;
        if (material && material.isMaterial) {
          mat = material;
          mat.userData = mat.userData || {};
          if (!mat.userData.explicitEnvMapIntensity && mat.envMapIntensity === undefined) {
            mat.envMapIntensity = computeDefaultEnvMapIntensity(mat.metalness ?? 0.12, mat.roughness ?? 0.45, mat.clearcoat ?? 0);
          }
        } else if (typeof material === "string" && materialsMap[material]) {
          mat = makeMat(materialsMap[material]);
        } else if (material && typeof material === "object") {
          mat = makeMat(material);
        } else {
          mat = makeMat({});
        }
        const mesh = new THREE.Mesh(geometry, mat);
        mesh.name = name || ("Mesh_" + (partCounter++));
        mesh.castShadow = o.castShadow !== false;
        mesh.receiveShadow = o.receiveShadow !== false;
        if (o.pos || o.position) {
          const p = parseVec3(o.pos || o.position, [0, 0, 0]);
          mesh.position.set(p[0], p[1], p[2]);
        }
        if (o.rot || o.rotation) {
          const r = parseVec3(o.rot || o.rotation, [0, 0, 0]);
          mesh.rotation.set(r[0] * DEG2RAD, r[1] * DEG2RAD, r[2] * DEG2RAD);
        }
        if (o.scale) {
          const sc = parseVec3(o.scale, [1, 1, 1]);
          mesh.scale.set(
            Math.abs(sc[0]) < 0.001 ? 1 : sc[0],
            Math.abs(sc[1]) < 0.001 ? 1 : sc[1],
            Math.abs(sc[2]) < 0.001 ? 1 : sc[2]
          );
        }
        if (typeof o.visible === "boolean") mesh.visible = o.visible;
        mesh.userData.partType = o.partType || "mesh";
        mesh.userData.pbrMaterial = mat;
        applyShadingToMesh(mesh);
        parent.add(mesh);
        return mesh;
      };

      const scriptHelpers = {
        addPart: (p, parent) => addPart(p, parent || modelRoot, materialsMap),
        addMesh,
        makeMat,
        makeTexture,
        setLighting,
        clearScene,
        frameCamera: () => camCtrl.frameObject(modelRoot, false),
        geo,
        parametric: param,
        loft: geo.smoothLoft ? (...a) => geo.smoothLoft(...a) : undefined,
        smoothLoft: geo.smoothLoft ? (...a) => geo.smoothLoft(...a) : undefined,
        sweep: geo.sweep ? (...a) => geo.sweep(...a) : undefined,
        subdivide: geo.subdivide ? (...a) => geo.subdivide(...a) : undefined,
        hollowRevolve: geo.hollowRevolve ? (...a) => geo.hollowRevolve(...a) : undefined,
        bevelBox: geo.bevelBox ? (...a) => geo.bevelBox(...a) : undefined,
        customMesh: geo.customMesh ? (...a) => geo.customMesh(...a) : undefined,
        conformalPatch: geo.conformalPatch ? (...a) => {
          modelRoot.updateMatrixWorld(true);
          return geo.conformalPatch(...a);
        } : undefined,
        projectSurface: geo.projectSurface ? (...a) => {
          modelRoot.updateMatrixWorld(true);
          return geo.projectSurface(...a);
        } : undefined,
        wheelAssembly: geo.wheelAssembly ? (wOpts) => normalizeWheelAssemblyGroup(geo.wheelAssembly(wOpts)) : undefined,
        buildVehicle: param.buildVehicle ? (vOpts) => normalizeParametricGroup(param.buildVehicle(vOpts, paramHelpers)) : undefined,
        buildAirfoilWing: param.buildAirfoilWing ? (wOpts) => normalizeParametricGroup(param.buildAirfoilWing(wOpts, paramHelpers)) : undefined,
        buildWeapon: param.buildWeapon ? (wOpts) => normalizeParametricGroup(param.buildWeapon(wOpts, paramHelpers)) : undefined,
        buildArchitecture: param.buildArchitecture ? (aOpts) => normalizeParametricGroup(param.buildArchitecture(aOpts, paramHelpers)) : undefined,
        buildTree: param.buildTree ? (tOpts) => normalizeParametricGroup(param.buildTree(tOpts, paramHelpers)) : undefined
      };
      try {
        const fn = new Function("THREE", "root", "helpers", spec.script);
        fn(THREE, modelRoot, scriptHelpers);
        // Ensure any directly added meshes get pbrMaterial + smart envMapIntensity + shading sync
        modelRoot.traverse((node) => {
          if (node.isMesh) {
            if (node.material && !node.userData.pbrMaterial) {
              node.material.userData = node.material.userData || {};
              if (!node.material.userData.explicitEnvMapIntensity) {
                node.material.envMapIntensity = computeDefaultEnvMapIntensity(
                  node.material.metalness ?? 0.12,
                  node.material.roughness ?? 0.45,
                  node.material.clearcoat ?? 0
                );
              }
              node.userData.pbrMaterial = node.material;
            }
            applyShadingToMesh(node);
          }
        });
      } catch (err) {
        refreshAllUI();
        return {
          ok: false,
          error: "Script execution failed: " + (err && err.message ? err.message : String(err)) +
            ". For declarative builds, use args.parts JSON instead of args.script."
        };
      }
    }

    lastBuildSpec = spec;
    fitShadowCameraToModel();
    camCtrl.frameObject(modelRoot, true);
    if (spec.rig) {
      const rigOpts = typeof spec.rig === "string" ? { action: spec.rig } : spec.rig;
      applyRigAction(rigOpts);
    }
    refreshAllUI();
    scheduleSaveScene();
    const info = getSceneInfo();
    const warnings = [
      ...detectFloatingParts(modelRoot),
      ...detectToyPrimitiveWarnings(modelRoot, spec, info)
    ];
    const result = { ok: true, ...info, warnings };
    if (warnings.length) {
      result.text = "Built \"" + info.name + "\" (" + info.partCount + " parts, " + info.totalTriangles + " tris).\nWARNINGS (fix before finishing):\n- " + warnings.join("\n- ");
    }
    return result;
  }

  function loadStarterModel(presetId) {
    const starter = STARTER_MODELS[presetId];
    if (!starter) return { ok: false, error: "Unknown starter preset: " + presetId };
    const spec = typeof starter === "function" ? starter() : starter;
    lightingUserCustomized = Boolean(spec.lighting && spec.lighting !== "studio");
    const res = buildFromSpec({ ...spec, clear: true });
    if (!lightingUserCustomized) {
      syncSceneLightingForTheme(currentTheme);
    }
    showToast("Loaded starter: " + spec.name, "success");
    return res;
  }
  const loadStarterPreset = loadStarterModel;

  function serializeObjectToSpec(obj) {
    const pos = [round3(obj.position.x), round3(obj.position.y), round3(obj.position.z)];
    const rot = [round2(obj.rotation.x * RAD2DEG), round2(obj.rotation.y * RAD2DEG), round2(obj.rotation.z * RAD2DEG)];
    const scale = [round3(obj.scale.x), round3(obj.scale.y), round3(obj.scale.z)];

    if (!obj.isMesh) {
      if (obj.userData && obj.userData.partType === "wheel" && obj.userData.wheelSpec) {
        return {
          type: "wheel",
          ...obj.userData.wheelSpec,
          name: obj.name,
          pos,
          rot,
          scale,
          visible: obj.visible
        };
      }
      if (
        obj.userData &&
        obj.userData.parametricSpec &&
        ["vehicle", "airfoilwing", "weapon", "architecture"].includes(obj.userData.partType)
      ) {
        return {
          ...obj.userData.parametricSpec,
          type: obj.userData.partType,
          name: obj.name,
          pos,
          rot,
          scale,
          visible: obj.visible
        };
      }
      return {
        type: "group",
        name: obj.name,
        pos,
        rot,
        scale,
        visible: obj.visible,
        children: obj.children.map(serializeObjectToSpec)
      };
    }

    const gSpec = obj.userData.geomSpec || { type: obj.userData.partType || "box" };
    const m = obj.userData.pbrMaterial || obj.material;
    const out = {
      ...gSpec,
      name: obj.name,
      pos,
      rot,
      scale,
      visible: obj.visible
    };
    if (m) {
      out.color = "#" + m.color.getHexString();
      out.metalness = round3(m.metalness ?? 0.12);
      out.roughness = round3(m.roughness ?? 0.45);
      out.clearcoat = round3(m.clearcoat ?? 0);
      if (typeof m.clearcoatRoughness === "number" && m.clearcoat > 0) {
        out.clearcoatRoughness = round3(m.clearcoatRoughness);
      }
      if (m.userData && m.userData.explicitEnvMapIntensity && typeof m.envMapIntensity === "number") {
        out.envMapIntensity = round3(m.envMapIntensity);
      }
      if (typeof m.transmission === "number" && m.transmission > 0) {
        out.transmission = round3(m.transmission);
      }
      if (m.emissive && m.emissive.getHex() !== 0) {
        out.emissive = "#" + m.emissive.getHexString();
        out.emissiveIntensity = round3(m.emissiveIntensity ?? 1);
      }
      if (m.opacity < 0.999) out.opacity = round3(m.opacity);
      if (m.flatShading) out.flatShading = true;
      if (m.side === THREE.DoubleSide) out.doubleSided = true;
      if (m.userData && m.userData.textureName && m.userData.textureName !== "none" && m.userData.textureName !== "custom") {
        out.texture = m.userData.textureName;
        out.repeat = [m.userData.repeatX || 1, m.userData.repeatY || 1];
      }
    }
    return out;
  }

  function serializeSceneSpec() {
    return {
      name: currentModelName,
      lighting: getLightingState(),
      parts: modelRoot.children.map(serializeObjectToSpec)
    };
  }

  function scheduleSaveScene() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        const spec = serializeSceneSpec();
        localStorage.setItem(STORAGE_KEY_SCENE, JSON.stringify(spec));
      } catch {}
    }, 500);
  }

  // ==================== SCENE METRICS & INFO ====================
  function round2(n) { return Math.round(n * 100) / 100; }
  function round3(n) { return Math.round(n * 1000) / 1000; }

  function getSceneInfo() {
    modelRoot.updateMatrixWorld(true);
    let partCount = 0;
    let totalTriangles = 0;
    let totalVertices = 0;
    const objects = [];

    function walk(node, depth) {
      for (const child of node.children) {
        if (child.isMesh) {
          partCount++;
          const geom = child.geometry;
          if (geom && geom.attributes && geom.attributes.position) {
            const verts = geom.attributes.position.count;
            totalVertices += verts;
            const tris = geom.index ? Math.floor(geom.index.count / 3) : Math.floor(verts / 3);
            totalTriangles += tris;
          }
        }
        objects.push({
          name: child.name,
          type: child.userData.partType || (child.isMesh ? "mesh" : "group"),
          visible: child.visible,
          depth,
          pos: [round3(child.position.x), round3(child.position.y), round3(child.position.z)],
          rot: [round2(child.rotation.x * RAD2DEG), round2(child.rotation.y * RAD2DEG), round2(child.rotation.z * RAD2DEG)],
          scale: [round3(child.scale.x), round3(child.scale.y), round3(child.scale.z)]
        });
        if (child.children && child.children.length) walk(child, depth + 1);
      }
    }
    walk(modelRoot, 0);

    const box = new THREE.Box3().setFromObject(modelRoot);
    const sz = box.isEmpty() ? new THREE.Vector3(0, 0, 0) : box.getSize(new THREE.Vector3());
    const boundsMeters = [round2(sz.x), round2(sz.y), round2(sz.z)];
    const boundsStuds = [
      round2(sz.x / ROBLOX_STUD_METERS),
      round2(sz.y / ROBLOX_STUD_METERS),
      round2(sz.z / ROBLOX_STUD_METERS)
    ];

    const activeRig = modelRoot.userData && modelRoot.userData.rig ? modelRoot.userData.rig : null;
    return {
      name: currentModelName,
      partCount,
      totalTriangles,
      totalVertices,
      boundsMeters,
      boundsStuds,
      objects,
      lighting: getLightingState(),
      rig: activeRig
        ? {
            rigged: true,
            preset: activeRig.preset,
            boneCount: activeRig.bones.length,
            boundMeshes: activeRig.boundMeshes,
            unboundCount: activeRig.unboundCount,
            animations: activeRig.animations,
            activeAnimation: rigState.clip,
            playing: rigState.playing,
            showSkeleton: rigState.showSkeleton
          }
        : { rigged: false, boneCount: 0, boundMeshes: 0 }
    };
  }

  // ==================== SELECTION & RAYCASTER ====================
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();

  function pickObjectAtClientPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);

    const visibleMeshes = [];
    modelRoot.traverse((o) => {
      if (o.isMesh && isEffectivelyVisible(o)) visibleMeshes.push(o);
    });
    const hits = raycaster.intersectObjects(visibleMeshes, false);
    if (hits.length > 0) {
      selectObject(hits[0].object);
    } else {
      selectObject(null);
    }
  }

  function isEffectivelyVisible(obj) {
    let cur = obj;
    while (cur) {
      if (!cur.visible) return false;
      cur = cur.parent;
    }
    return true;
  }

  function updateSelectionHelper() {
    if (selectionBoxHelper) {
      helperGroup.remove(selectionBoxHelper);
      if (selectionBoxHelper.geometry) selectionBoxHelper.geometry.dispose();
      if (selectionBoxHelper.material) selectionBoxHelper.material.dispose();
      selectionBoxHelper = null;
    }
    if (selectedObject && selectedObject.parent) {
      selectedObject.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(selectedObject);
      if (!box.isEmpty()) {
        selectionBoxHelper = new THREE.BoxHelper(selectedObject, 0x38bdf8);
        helperGroup.add(selectionBoxHelper);
      }
    }
  }

  function selectObject(obj) {
    selectedObject = obj || null;
    updateSelectionHelper();
    renderOutliner();
    syncTransformInspector();
    syncMaterialInspector();

    const badge = document.getElementById("hud-selection-badge");
    if (badge) {
      if (selectedObject) {
        badge.textContent = "Selected: " + selectedObject.name;
        badge.hidden = false;
      } else {
        badge.hidden = true;
      }
    }
  }

  function duplicateObject(obj) {
    if (!obj || !obj.parent) return null;
    const spec = serializeObjectToSpec(obj);
    spec.name = obj.name + "_Copy";
    spec.pos = [round3(obj.position.x + 0.45), round3(obj.position.y), round3(obj.position.z + 0.25)];
    const clone = addPart(spec, obj.parent, {});
    selectObject(clone);
    updateStatsUI();
    scheduleSaveScene();
    showToast("Duplicated " + obj.name, "success");
    return clone;
  }

  function deleteObject(obj) {
    if (!obj || !obj.parent) return;
    const name = obj.name;
    const wasSelected = selectedObject === obj || isDescendantOf(selectedObject, obj);
    obj.parent.remove(obj);
    disposeObjectTree(obj);
    if (wasSelected) selectObject(null);
    else renderOutliner();
    updateStatsUI();
    scheduleSaveScene();
    showToast("Deleted " + name);
  }

  function isDescendantOf(node, ancestor) {
    let cur = node;
    while (cur) {
      if (cur === ancestor) return true;
      cur = cur.parent;
    }
    return false;
  }

  // ==================== RENDERING & SCREENSHOTS ====================
  function renderAngle(args) {
    const opts = args || {};
    const angle = opts.angle || "three_quarter";
    const reqW = clampNum(Number(opts.width) || 768, 128, 2048);
    const reqH = clampNum(Number(opts.height) || 768, 128, 2048);

    const prevHelperVisible = helperGroup.visible;
    const prevCamSnap = camCtrl.getSnapshot();
    const prevAspect = camera.aspect;
    const prevPixelRatio = renderer.getPixelRatio();
    const prevSize = new THREE.Vector2();
    renderer.getSize(prevSize);

    try {
      helperGroup.visible = false;
      renderer.setPixelRatio(1);
      renderer.setSize(reqW, reqH, false);
      camera.aspect = reqW / reqH;
      camera.updateProjectionMatrix();

      if (angle !== "current") {
        camCtrl.frameObject(modelRoot, true, false);
        camCtrl.setView(angle, true);
      }

      renderer.render(scene, camera);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
      const b64 = dataUrl.replace(/^data:image\/jpeg;base64,/, "");
      const info = getSceneInfo();

      return {
        ok: true,
        angle,
        width: reqW,
        height: reqH,
        images: [{ data: b64, mimeType: "image/jpeg" }],
        text: "Rendered 3D Studio viewport (" + angle + ", " + info.totalTriangles + " tris)"
      };
    } finally {
      helperGroup.visible = prevHelperVisible;
      renderer.setPixelRatio(prevPixelRatio);
      renderer.setSize(Math.max(1, prevSize.x), Math.max(1, prevSize.y), false);
      camera.aspect = prevAspect;
      camera.updateProjectionMatrix();
      camCtrl.restoreSnapshot(prevCamSnap);
      renderer.render(scene, camera);
    }
  }

  async function downloadScreenshotPNG() {
    const prevHelperVisible = helperGroup.visible;
    helperGroup.visible = false;
    renderer.render(scene, camera);
    const dataUrl = canvas.toDataURL("image/png");
    helperGroup.visible = prevHelperVisible;
    renderer.render(scene, camera);

    const fname = sanitizeFilename(currentModelName) + "_render.png";
    const exp = window.CCStudio3DExport;
    if (exp && typeof exp.downloadBytes === "function") {
      const res = await exp.downloadBytes(dataUrl, fname, "image/png");
      if (res && res.canceled) {
        showToast("Screenshot save canceled");
      } else if (res && res.ok === false) {
        showToast(res.error || "Failed to save PNG screenshot", "error");
      } else if (!isEmbedded) {
        showToast("Saved PNG screenshot!", "success");
      }
      return res;
    }

    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast("Saved PNG screenshot!", "success");
    return { ok: true, filename: fname };
  }

  // ==================== MULTI-FORMAT EXPORT ENGINE ====================
  function sanitizeFilename(name) {
    return String(name || "model").trim().replace(/[^a-zA-Z0-9_\-.]+/g, "_") || "model";
  }

  function base64ToUint8(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function showBridgeFallbackNotice(message) {
    const box = document.getElementById("export-bridge-notice");
    const txt = document.getElementById("export-bridge-notice-text");
    if (box && txt) {
      txt.textContent = message;
      box.hidden = false;
    }
  }

  function hideBridgeFallbackNotice() {
    const box = document.getElementById("export-bridge-notice");
    if (box) box.hidden = true;
  }

  async function exportFormat(formatRaw, filenameOverride, opts) {
    const fmt = String(formatRaw || "glb").toLowerCase().replace(/^\./, "");
    const baseName = sanitizeFilename(filenameOverride || currentModelName);
    const skipDownload = Boolean(opts && opts.noDownload);
    const exp = window.CCStudio3DExport;

    if (!exp) {
      const err = "Export engine (studio3d-export.js) is not loaded.";
      showToast(err, "error");
      return { ok: false, error: err };
    }

    hideBridgeFallbackNotice();

    return withPbrMaterials(async () => {
      const activeRig = modelRoot.userData && modelRoot.userData.rig;
      const rigEngine = window.CCStudio3DRig;
      const prevOverlayVis = rigOverlayGroup ? rigOverlayGroup.visible : false;
      if (rigOverlayGroup) rigOverlayGroup.visible = false;
      if (activeRig && rigEngine && typeof rigEngine.resetToBindPose === "function") {
        rigEngine.resetToBindPose(modelRoot);
      }
      try {
        modelRoot.updateMatrixWorld(true);

      if (fmt === "glb") {
        const bytes = await Promise.resolve(exp.toGLB(modelRoot, { name: baseName }));
        const fname = baseName + ".glb";
        if (!skipDownload) {
          const saveRes = await Promise.resolve(exp.downloadBytes(bytes, fname, "model/gltf-binary"));
          if (saveRes && saveRes.canceled) {
            showToast("Export canceled");
            return { ok: true, canceled: true, format: "glb", filename: fname, message: "Export canceled" };
          }
          if (saveRes && saveRes.ok === false) {
            const err = saveRes.error || "Failed to save " + fname;
            showToast(err, "error");
            return { ok: false, format: "glb", filename: fname, error: err };
          }
        }
        if (!isEmbedded || skipDownload) {
          showToast("Exported " + fname + " (" + formatBytes(bytes.byteLength || bytes.length) + ")", "success");
        }
        const outRes = { ok: true, format: "glb", filename: fname, size: bytes.byteLength || bytes.length, message: "Exported " + fname };
        if (opts && opts.returnBase64) {
          outRes.data_b64 = exp.uint8ToBase64(bytes);
        }
        return outRes;
      }

      if (fmt === "gltf") {
        const jsonStr = await Promise.resolve(exp.toGLTF(modelRoot, { name: baseName }));
        const fname = baseName + ".gltf";
        if (!skipDownload) {
          const saveRes = await Promise.resolve(exp.downloadBytes(jsonStr, fname, "model/gltf+json"));
          if (saveRes && saveRes.canceled) {
            showToast("Export canceled");
            return { ok: true, canceled: true, format: "gltf", filename: fname, message: "Export canceled" };
          }
          if (saveRes && saveRes.ok === false) {
            const err = saveRes.error || "Failed to save " + fname;
            showToast(err, "error");
            return { ok: false, format: "gltf", filename: fname, error: err };
          }
        }
        if (!isEmbedded || skipDownload) {
          showToast("Exported " + fname, "success");
        }
        return { ok: true, format: "gltf", filename: fname, size: jsonStr.length, message: "Exported " + fname };
      }

      if (fmt === "obj") {
        const mtlName = baseName + ".mtl";
        const objName = baseName + ".obj";
        const res = exp.toOBJ(modelRoot, mtlName);
        if (!skipDownload) {
          const objRes = await Promise.resolve(exp.downloadBytes(res.obj, objName, "text/plain"));
          if (objRes && objRes.ok === false) {
            const err = objRes.error || "Failed to save " + objName;
            showToast(err, "error");
            return { ok: false, format: "obj", filename: objName, error: err };
          }
          const mtlRes = await Promise.resolve(exp.downloadBytes(res.mtl, mtlName, "text/plain"));
          if (mtlRes && mtlRes.ok === false) {
            const err = mtlRes.error || "Failed to save " + mtlName;
            showToast(err, "error");
            return { ok: false, format: "obj", filename: mtlName, error: err };
          }
          if (objRes && objRes.canceled && mtlRes && mtlRes.canceled) {
            showToast("Export canceled");
            return { ok: true, canceled: true, format: "obj", filename: objName, mtlFilename: mtlName, message: "Export canceled" };
          }
        }
        if (!isEmbedded || skipDownload) {
          showToast("Exported " + objName + " + " + mtlName, "success");
        }
        return { ok: true, format: "obj", filename: objName, mtlFilename: mtlName, message: "Exported " + objName + " and " + mtlName };
      }

      if (fmt === "stl") {
        const bytes = exp.toSTL(modelRoot);
        const fname = baseName + ".stl";
        if (!skipDownload) {
          const saveRes = await Promise.resolve(exp.downloadBytes(bytes, fname, "application/sla"));
          if (saveRes && saveRes.canceled) {
            showToast("Export canceled");
            return { ok: true, canceled: true, format: "stl", filename: fname, message: "Export canceled" };
          }
          if (saveRes && saveRes.ok === false) {
            const err = saveRes.error || "Failed to save " + fname;
            showToast(err, "error");
            return { ok: false, format: "stl", filename: fname, error: err };
          }
        }
        if (!isEmbedded || skipDownload) {
          showToast("Exported " + fname + " (" + formatBytes(bytes.byteLength || bytes.length) + ")", "success");
        }
        return { ok: true, format: "stl", filename: fname, size: bytes.byteLength || bytes.length, message: "Exported " + fname };
      }

      if (fmt === "py" || fmt === "blender_py") {
        const sceneSpec = {
          name: baseName,
          lighting: getLightingState(),
          camera: {
            position: [round3(camera.position.x), round3(camera.position.y), round3(camera.position.z)],
            target: [round3(camCtrl.target.x), round3(camCtrl.target.y), round3(camCtrl.target.z)],
            fov: camera.fov
          }
        };
        const pyCode = exp.toBlenderPy(sceneSpec, modelRoot);
        const fname = baseName + "_blender.py";
        if (!skipDownload) {
          const saveRes = await Promise.resolve(exp.downloadBytes(pyCode, fname, "text/x-python"));
          if (saveRes && saveRes.canceled) {
            showToast("Export canceled");
            return { ok: true, canceled: true, format: "blender_py", filename: fname, message: "Export canceled" };
          }
          if (saveRes && saveRes.ok === false) {
            const err = saveRes.error || "Failed to save " + fname;
            showToast(err, "error");
            return { ok: false, format: "blender_py", filename: fname, error: err };
          }
        }
        if (!isEmbedded || skipDownload) {
          showToast("Exported " + fname, "success");
        }
        return { ok: true, format: "blender_py", filename: fname, size: pyCode.length, message: "Exported " + fname };
      }

      if (fmt === "blend" || fmt === "fbx") {
        const glbBytes = await Promise.resolve(exp.toGLB(modelRoot, { name: baseName }));
        const glb_b64 = exp.uint8ToBase64(glbBytes);

        if (typeof chrome === "undefined" || !chrome.runtime || !chrome.runtime.sendMessage) {
          const msg = "Direct ." + fmt + " conversion requires an external Blender CLI installation (not bundled in standalone desktop mode). Save .GLB (imports natively into Blender & Roblox Studio) or .PY Blender script instead.";
          showBridgeFallbackNotice(msg);
          showToast(msg, "error");
          return { ok: false, format: fmt, blender_cli_required: true, error: msg };
        }

        showToast("Converting to ." + fmt + " via Blender CLI...", "info");
        const resp = await new Promise((resolve) => {
          try {
            chrome.runtime.sendMessage(
              { type: "studio3d_convert", format: fmt, filename: baseName, glb_b64 },
              (r) => {
                if (chrome.runtime.lastError) {
                  resolve({ ok: false, error: chrome.runtime.lastError.message || "Blender CLI bridge error" });
                } else {
                  resolve(r || { ok: false, error: "Blender CLI converter did not respond." });
                }
              }
            );
          } catch (e) {
            resolve({ ok: false, error: e && e.message ? e.message : String(e) });
          }
        });

        if (!resp || !resp.ok || !resp.data_b64) {
          const msg = (resp && resp.error) || ("Could not convert to ." + fmt + " — ensure Blender CLI is installed, or export .GLB / .PY right away.");
          showBridgeFallbackNotice(msg);
          showToast(msg, "error");
          return { ok: false, format: fmt, blender_missing: Boolean(resp && resp.blender_missing), error: msg };
        }

        const outBytes = base64ToUint8(resp.data_b64);
        const fname = resp.filename || (baseName + "." + fmt);
        if (!skipDownload) {
          await Promise.resolve(exp.downloadBytes(outBytes, fname, "application/octet-stream"));
        }
        if (!isEmbedded || skipDownload) {
          showToast("Converted & saved " + fname + " (" + formatBytes(outBytes.byteLength) + ")", "success");
        }
        return {
          ok: true,
          format: fmt,
          filename: fname,
          size: outBytes.byteLength,
          saved_path: resp.saved_path || "",
          message: "Exported " + fname
        };
      }

      const err = "Unsupported export format: " + fmt;
      showToast(err, "error");
      return { ok: false, error: err };
      } finally {
        if (activeRig && rigEngine) evaluateCurrentRigPose();
        if (rigOverlayGroup) rigOverlayGroup.visible = prevOverlayVis;
      }
    });
  }

  function formatBytes(n) {
    if (!Number.isFinite(n)) return "0 B";
    if (n < 1024) return n + " B";
    if (n < 1048576) return (n / 1024).toFixed(1) + " KB";
    return (n / 1048576).toFixed(2) + " MB";
  }

  // ==================== UI SYNC & INTERACTIONS ====================
  function showToast(text, kind) {
    const container = document.getElementById("toast-container");
    if (!container) return;
    const el = document.createElement("div");
    el.className = "toast" + (kind === "success" ? " toast-success" : kind === "error" ? " toast-error" : "");
    el.textContent = text;
    container.appendChild(el);
    setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 3600);
  }

  function setModelName(name) {
    currentModelName = name || "UntitledModel";
    modelRoot.name = currentModelName;
    const inp = document.getElementById("model-name-input");
    if (inp && inp.value !== currentModelName) inp.value = currentModelName;
  }

  function updateStatsUI() {
    const info = getSceneInfo();
    const elParts = document.getElementById("stat-parts");
    const elTris = document.getElementById("stat-tris");
    const elVerts = document.getElementById("stat-verts");
    const elMeters = document.getElementById("stat-bounds-m");
    const elStuds = document.getElementById("stat-bounds-studs");
    if (elParts) elParts.textContent = String(info.partCount);
    if (elTris) elTris.textContent = info.totalTriangles.toLocaleString();
    if (elVerts) elVerts.textContent = info.totalVertices.toLocaleString();
    if (elMeters) {
      elMeters.textContent = info.boundsMeters[0].toFixed(2) + " × " + info.boundsMeters[1].toFixed(2) + " × " + info.boundsMeters[2].toFixed(2) + " m";
    }
    if (elStuds) {
      elStuds.textContent = info.boundsStuds[0].toFixed(1) + " × " + info.boundsStuds[1].toFixed(1) + " × " + info.boundsStuds[2].toFixed(1) + " studs";
    }
  }

  function getTypeIcon(obj) {
    // Universal geometric glyphs (render on every platform — the old emoji
    // set showed tofu boxes on systems without an emoji font).
    if (!obj.isMesh) {
      const pt = obj.userData && obj.userData.partType;
      if (pt === "wheel") return "◎";
      if (pt === "vehicle") return "▤";
      if (pt === "airfoilwing") return "▴";
      if (pt === "weapon") return "†";
      if (pt === "architecture") return "⌂";
      return "◫";
    }
    const t = obj.userData.partType || "box";
    const map = {
      box: "■", bevelbox: "▣", sphere: "●", cylinder: "◯", cone: "▲", torus: "◎",
      capsule: "▬", plane: "▭", lathe: "◠", extrude: "★", tube: "≈",
      loft: "〜", smoothloft: "〜", sweep: "≈", hollowrevolve: "◎",
      mesh: "◆", custommesh: "◆", conformalpatch: "◪", wheel: "◎"
    };
    return map[t] || "◆";
  }

  function renderOutliner() {
    const container = document.getElementById("outliner-tree");
    if (!container) return;
    const filterVal = (document.getElementById("outliner-filter")?.value || "").trim().toLowerCase();
    container.textContent = "";

    if (!modelRoot.children.length) {
      const empty = document.createElement("div");
      empty.className = "outliner-empty";
      empty.textContent = "Scene is empty. Add a primitive or load a starter model.";
      container.appendChild(empty);
      return;
    }

    function matchesFilter(node) {
      if (!filterVal) return true;
      if ((node.name || "").toLowerCase().includes(filterVal)) return true;
      return node.children.some(matchesFilter);
    }

    function appendNodes(parent, depth) {
      for (const child of parent.children) {
        if (!matchesFilter(child)) continue;
        const hasKids = child.children && child.children.length > 0;
        const collapsed = collapsedUuids.has(child.uuid) && !filterVal;

        const row = document.createElement("div");
        row.className = "tree-row" + (selectedObject === child ? " selected" : "") + (!child.visible ? " hidden-node" : "");
        row.style.paddingLeft = (6 + depth * 14) + "px";
        row.setAttribute("role", "treeitem");
        row.setAttribute("aria-selected", String(selectedObject === child));

        const caretBtn = document.createElement("button");
        caretBtn.type = "button";
        caretBtn.className = "tree-caret" + (hasKids ? "" : " leaf");
        caretBtn.textContent = collapsed ? "▸" : "▾";
        caretBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          if (collapsedUuids.has(child.uuid)) collapsedUuids.delete(child.uuid);
          else collapsedUuids.add(child.uuid);
          renderOutliner();
        });

        const icon = document.createElement("span");
        icon.className = "tree-icon" + (!child.isMesh ? " is-group" : "");
        icon.textContent = getTypeIcon(child);

        const nameSpan = document.createElement("span");
        nameSpan.className = "tree-name";
        nameSpan.textContent = child.name || "Part";
        nameSpan.title = child.name || "Part";

        nameSpan.addEventListener("dblclick", (e) => {
          e.stopPropagation();
          startInlineRename(row, nameSpan, child);
        });

        const actions = document.createElement("div");
        actions.className = "tree-actions";

        const eyeBtn = document.createElement("button");
        eyeBtn.type = "button";
        eyeBtn.className = "tree-act-btn";
        eyeBtn.title = child.visible ? "Hide" : "Show";
        eyeBtn.textContent = child.visible ? "👁" : "⊘";
        eyeBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          child.visible = !child.visible;
          updateSelectionHelper();
          renderOutliner();
          scheduleSaveScene();
        });

        const dupBtn = document.createElement("button");
        dupBtn.type = "button";
        dupBtn.className = "tree-act-btn";
        dupBtn.title = "Duplicate";
        dupBtn.textContent = "⧉";
        dupBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          duplicateObject(child);
        });

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "tree-act-btn danger";
        delBtn.title = "Delete";
        delBtn.textContent = "✕";
        delBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          deleteObject(child);
        });

        actions.append(eyeBtn, dupBtn, delBtn);
        row.append(caretBtn, icon, nameSpan, actions);
        row.addEventListener("click", () => selectObject(child));
        container.appendChild(row);

        if (hasKids && !collapsed) {
          appendNodes(child, depth + 1);
        }
      }
    }

    appendNodes(modelRoot, 0);
  }

  function startInlineRename(row, nameSpan, obj) {
    const inp = document.createElement("input");
    inp.type = "text";
    inp.className = "tree-rename-input";
    inp.value = obj.name || "";
    row.replaceChild(inp, nameSpan);
    inp.focus();
    inp.select();

    let finished = false;
    const commit = () => {
      if (finished) return;
      finished = true;
      const v = inp.value.trim();
      if (v) obj.name = v;
      renderOutliner();
      if (selectedObject === obj) syncTransformInspector();
      scheduleSaveScene();
    };
    inp.addEventListener("blur", commit);
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") commit();
      if (e.key === "Escape") { finished = true; renderOutliner(); }
    });
  }

  // Transform Inspector Sync
  function syncTransformInspector() {
    const empty = document.getElementById("transform-empty");
    const controls = document.getElementById("transform-controls");
    if (!selectedObject) {
      if (empty) empty.hidden = false;
      if (controls) controls.hidden = true;
      return;
    }
    if (empty) empty.hidden = true;
    if (controls) controls.hidden = false;

    const nameInp = document.getElementById("prop-name");
    const typeBadge = document.getElementById("prop-type-badge");
    if (nameInp) nameInp.value = selectedObject.name || "";
    if (typeBadge) typeBadge.textContent = selectedObject.userData.partType || (selectedObject.isMesh ? "Mesh" : "Group");

    const setAxis = (prefix, axis, val) => {
      const r = document.getElementById(prefix + "-" + axis + "-range");
      const n = document.getElementById(prefix + "-" + axis + "-num");
      const rounded = prefix === "rot" ? Math.round(val) : round3(val);
      if (r) r.value = String(clampNum(rounded, Number(r.min), Number(r.max)));
      if (n) n.value = String(rounded);
    };

    setAxis("pos", "x", selectedObject.position.x);
    setAxis("pos", "y", selectedObject.position.y);
    setAxis("pos", "z", selectedObject.position.z);

    setAxis("rot", "x", selectedObject.rotation.x * RAD2DEG);
    setAxis("rot", "y", selectedObject.rotation.y * RAD2DEG);
    setAxis("rot", "z", selectedObject.rotation.z * RAD2DEG);

    setAxis("scale", "x", selectedObject.scale.x);
    setAxis("scale", "y", selectedObject.scale.y);
    setAxis("scale", "z", selectedObject.scale.z);
  }

  function getTargetMeshesForMaterial(obj) {
    if (!obj) return [];
    if (obj.isMesh) return [obj];
    const meshes = [];
    obj.traverse((o) => { if (o.isMesh) meshes.push(o); });
    return meshes;
  }

  function syncMaterialInspector() {
    const empty = document.getElementById("material-empty");
    const controls = document.getElementById("material-controls");
    const groupNote = document.getElementById("material-group-note");
    const meshes = getTargetMeshesForMaterial(selectedObject);

    if (!meshes.length) {
      if (empty) empty.hidden = false;
      if (controls) controls.hidden = true;
      return;
    }
    if (empty) empty.hidden = true;
    if (controls) controls.hidden = false;
    if (groupNote) groupNote.hidden = selectedObject.isMesh;

    const mat = meshes[0].userData.pbrMaterial || meshes[0].material;
    const setColor = (id, hexId, col) => {
      const hex = "#" + col.getHexString();
      const inp = document.getElementById(id);
      const out = document.getElementById(hexId);
      if (inp) inp.value = hex;
      if (out) out.textContent = hex;
    };
    const setSlider = (id, valId, val) => {
      const inp = document.getElementById(id);
      const out = document.getElementById(valId);
      if (inp) inp.value = String(val);
      if (out) out.textContent = Number(val).toFixed(2);
    };

    setColor("mat-color", "mat-color-hex", mat.color);
    setSlider("mat-metalness", "mat-metalness-val", mat.metalness ?? 0.12);
    setSlider("mat-roughness", "mat-roughness-val", mat.roughness ?? 0.45);
    setSlider("mat-clearcoat", "mat-clearcoat-val", mat.clearcoat ?? 0);
    setSlider("mat-opacity", "mat-opacity-val", mat.opacity ?? 1);
    setColor("mat-emissive", "mat-emissive-hex", mat.emissive || new THREE.Color(0x000000));
    setSlider("mat-emissive-int", "mat-emissive-int-val", mat.emissiveIntensity ?? 0);

    const flatEl = document.getElementById("mat-flat");
    const dblEl = document.getElementById("mat-double");
    if (flatEl) flatEl.checked = Boolean(mat.flatShading);
    if (dblEl) dblEl.checked = mat.side === THREE.DoubleSide;

    const texName = (mat.userData && mat.userData.textureName) || "none";
    document.querySelectorAll("#texture-grid .tex-swatch").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tex === texName);
    });

    const rx = document.getElementById("mat-repeat-x");
    const ry = document.getElementById("mat-repeat-y");
    if (rx) rx.value = String((mat.userData && mat.userData.repeatX) || 1);
    if (ry) ry.value = String((mat.userData && mat.userData.repeatY) || 1);
  }

  function mutateSelectedMaterials(fn) {
    const meshes = getTargetMeshesForMaterial(selectedObject);
    if (!meshes.length) return;
    for (const mObj of meshes) {
      const mat = mObj.userData.pbrMaterial || mObj.material;
      fn(mat, mObj);
      mat.needsUpdate = true;
    }
    scheduleSaveScene();
  }

  function syncLightingUI() {
    document.querySelectorAll("#lighting-presets-grid .preset-chip").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.preset === lightingState.preset);
    });
    const hudPreset = document.getElementById("hud-preset-badge");
    if (hudPreset) {
      const p = LIGHTING_PRESETS[lightingState.preset];
      hudPreset.textContent = p ? p.label : lightingState.preset;
    }

    const bindVal = (id, outId, val, suffix, digits) => {
      const el = document.getElementById(id);
      const out = document.getElementById(outId);
      if (el) el.value = String(val);
      if (out) out.textContent = (digits !== undefined ? Number(val).toFixed(digits) : String(Math.round(val))) + (suffix || "");
    };
    const bindCol = (id, hexId, hex) => {
      const el = document.getElementById(id);
      const out = document.getElementById(hexId);
      if (el) el.value = hex;
      if (out) out.textContent = hex;
    };

    bindVal("light-exposure", "light-exposure-val", lightingState.exposure, "", 2);
    bindCol("light-bg-color", "light-bg-hex", lightingState.bgColor);
    const fl = document.getElementById("light-floor-toggle");
    if (fl) fl.checked = Boolean(lightingState.floor);
    const flBtn = document.getElementById("btn-toggle-floor");
    if (flBtn) {
      flBtn.classList.toggle("active", Boolean(lightingState.floor));
      flBtn.setAttribute("aria-pressed", String(Boolean(lightingState.floor)));
    }

    bindVal("light-ambient", "light-ambient-val", lightingState.ambient, "", 2);
    bindCol("light-key-color", "light-key-hex", lightingState.keyColor);
    bindVal("light-key-int", "light-key-int-val", lightingState.keyIntensity, "", 2);
    bindVal("light-key-angle", "light-key-angle-val", lightingState.keyAngle, "°");
    bindVal("light-fill-int", "light-fill-int-val", lightingState.fillIntensity, "", 2);
    bindCol("light-rim-color", "light-rim-hex", lightingState.rimColor);
    bindVal("light-rim-int", "light-rim-int-val", lightingState.rimIntensity, "", 2);

    const fogChk = document.getElementById("light-fog-toggle");
    if (fogChk) fogChk.checked = Boolean(lightingState.fog);
    bindCol("light-fog-color", "light-fog-hex", lightingState.fogColor);
    bindVal("light-fog-density", "light-fog-density-val", lightingState.fogDensity, "", 3);
  }

  function syncRigOverlay() {
    const rigEngine = window.CCStudio3DRig;
    const activeRig = modelRoot.userData && modelRoot.userData.rig;
    if (!activeRig || !rigEngine || !rigState.showSkeleton) {
      if (rigOverlayGroup) {
        scene.remove(rigOverlayGroup);
        disposeObjectTree(rigOverlayGroup);
        rigOverlayGroup = null;
      }
      return;
    }
    if (!rigOverlayGroup) {
      rigOverlayGroup = rigEngine.createSkeletonOverlay(activeRig, rigState.selectedBone);
      scene.add(rigOverlayGroup);
    } else {
      rigEngine.updateSkeletonOverlay(rigOverlayGroup, activeRig, null, rigState.selectedBone);
    }
  }

  function evaluateCurrentRigPose() {
    const rigEngine = window.CCStudio3DRig;
    const activeRig = modelRoot.userData && modelRoot.userData.rig;
    if (!activeRig || !rigEngine) return;
    let poseMap = {};
    if (rigState.clip && rigState.clip !== "none") {
      poseMap = rigEngine.evaluateClipPose(activeRig, rigState.clip, rigState.time);
    }
    for (const [bName, val] of Object.entries(rigState.manualPose || {})) {
      if (!val || !Array.isArray(val.rotDeg)) continue;
      const base = poseMap[bName] || { rotDeg: [0, 0, 0], offset: [0, 0, 0] };
      poseMap[bName] = {
        rotDeg: [
          (base.rotDeg[0] || 0) + (Number(val.rotDeg[0]) || 0),
          (base.rotDeg[1] || 0) + (Number(val.rotDeg[1]) || 0),
          (base.rotDeg[2] || 0) + (Number(val.rotDeg[2]) || 0)
        ],
        offset: base.offset || [0, 0, 0]
      };
    }
    rigEngine.applyRigTransforms(modelRoot, activeRig, poseMap, rigOverlayGroup);
  }

  function syncRigUI() {
    const activeRig = modelRoot.userData && modelRoot.userData.rig;
    const badge = document.getElementById("rig-status-badge");
    const controls = document.getElementById("rig-controls");
    const skelChk = document.getElementById("rig-show-skeleton");
    const playBtn = document.getElementById("btn-rig-play");
    const speedEl = document.getElementById("rig-speed");
    const speedOut = document.getElementById("rig-speed-val");
    const boneListEl = document.getElementById("rig-bone-list");
    const poseBox = document.getElementById("rig-bone-pose-box");

    if (skelChk) skelChk.checked = Boolean(rigState.showSkeleton);
    if (speedEl) speedEl.value = String(rigState.speed);
    if (speedOut) speedOut.textContent = rigState.speed.toFixed(2) + "x";
    if (playBtn) playBtn.textContent = rigState.playing ? "Pause" : "Play";

    document.querySelectorAll("#rig-anim-grid .preset-chip").forEach((b) => {
      b.classList.toggle("active", b.dataset.rigAnim === rigState.clip);
    });

    if (!activeRig) {
      if (badge) badge.textContent = "Not Rigged";
      if (controls) controls.hidden = true;
      return;
    }

    if (badge) badge.textContent = activeRig.preset + " · " + activeRig.bones.length + " bones";
    if (controls) controls.hidden = false;

    if (!rigState.selectedBone || !activeRig.bones.some((b) => b.name === rigState.selectedBone)) {
      rigState.selectedBone = activeRig.bones[0] ? activeRig.bones[0].name : null;
    }

    if (boneListEl) {
      boneListEl.textContent = "";
      for (const b of activeRig.bones) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "rig-bone-item" + (rigState.selectedBone === b.name ? " active" : "");
        const left = document.createElement("span");
        left.textContent = (b.parent ? "└ " : "") + b.name;
        const right = document.createElement("span");
        right.className = "rig-bone-count";
        right.textContent = String(b.boundCount || 0) + " meshes";
        btn.appendChild(left);
        btn.appendChild(right);
        btn.addEventListener("click", () => {
          rigState.selectedBone = b.name;
          if (rigOverlayGroup && window.CCStudio3DRig) {
            window.CCStudio3DRig.updateSkeletonOverlay(rigOverlayGroup, activeRig, null, rigState.selectedBone);
          }
          syncRigUI();
        });
        boneListEl.appendChild(btn);
      }
    }

    if (poseBox && rigState.selectedBone) {
      poseBox.hidden = false;
      const lbl = document.getElementById("rig-sel-bone-label");
      if (lbl) lbl.textContent = "Bone: " + rigState.selectedBone;
      const cur = (rigState.manualPose[rigState.selectedBone] && rigState.manualPose[rigState.selectedBone].rotDeg) || [0, 0, 0];
      for (let i = 0; i < 3; i++) {
        const ax = ["x", "y", "z"][i];
        const sl = document.getElementById("rig-rot-" + ax);
        const out = document.getElementById("rig-rot-" + ax + "-val");
        const val = Math.round(cur[i] || 0);
        if (sl) sl.value = String(clampNum(val, -90, 90));
        if (out) out.textContent = val + "°";
      }
    } else if (poseBox) {
      poseBox.hidden = true;
    }
  }

  function applyRigAction(opts) {
    const rigEngine = window.CCStudio3DRig;
    if (!rigEngine) {
      return { ok: false, error: "Rigging engine (studio3d-rig.js) is not loaded." };
    }
    const o = opts || {};
    const act = String(o.action || (o.animation ? "animate" : "auto")).toLowerCase();

    if (act === "clear") {
      clearRigState();
      syncRigUI();
      return { ok: true, rigged: false, message: "Rig cleared" };
    }

    if (act === "info") {
      return { ok: true, ...getSceneInfo().rig };
    }

    if (act === "auto" || act === "quadruped" || act === "biped" || act === "custom") {
      clearRigState();
      const preset = act === "auto" ? rigEngine.autoDetectPreset(modelRoot) : act;
      let rig = null;
      if (preset === "custom") {
        rig = rigEngine.buildCustomRig(modelRoot, o.bones);
      } else if (preset === "biped") {
        rig = rigEngine.buildBipedRig(modelRoot);
      } else {
        rig = rigEngine.buildQuadrupedRig(modelRoot);
      }
      if (!rig) {
        syncRigUI();
        return { ok: false, error: "No visible meshes in scene to rig." };
      }
      modelRoot.userData.rig = rig;
      rigState.selectedBone = rig.bones[0] ? rig.bones[0].name : null;
      if (typeof o.showSkeleton === "boolean") rigState.showSkeleton = o.showSkeleton;
      else rigState.showSkeleton = true;
    } else if (!modelRoot.userData.rig) {
      const detected = rigEngine.autoDetectPreset(modelRoot);
      const rig = detected === "biped" ? rigEngine.buildBipedRig(modelRoot) : rigEngine.buildQuadrupedRig(modelRoot);
      if (!rig) return { ok: false, error: "No visible meshes in scene to rig." };
      modelRoot.userData.rig = rig;
      rigState.selectedBone = rig.bones[0] ? rig.bones[0].name : null;
    }

    if (typeof o.showSkeleton === "boolean") {
      rigState.showSkeleton = o.showSkeleton;
    }
    if (typeof o.speed === "number" && Number.isFinite(o.speed)) {
      rigState.speed = clampNum(o.speed, 0.1, 4.0);
    }

    if (o.animation !== undefined) {
      const animName = String(o.animation || "none").toLowerCase();
      rigState.clip = rigEngine.CLIP_DEFS[animName] ? animName : "none";
      if (typeof o.time === "number" && Number.isFinite(o.time)) {
        rigState.time = Math.max(0, o.time);
        rigState.playing = false;
      } else {
        rigState.time = 0;
        rigState.playing = rigState.clip !== "none" && o.playing !== false;
      }
    } else if (typeof o.playing === "boolean") {
      rigState.playing = o.playing && rigState.clip !== "none";
    }

    if (act === "pose" && o.bone) {
      const bName = String(o.bone);
      if (Array.isArray(o.rot)) {
        rigState.manualPose[bName] = {
          rotDeg: [Number(o.rot[0]) || 0, Number(o.rot[1]) || 0, Number(o.rot[2]) || 0]
        };
      }
      rigState.selectedBone = bName;
    }

    syncRigOverlay();
    evaluateCurrentRigPose();
    if (selectionBoxHelper && selectedObject && selectedObject.parent) {
      selectionBoxHelper.update();
    }
    syncRigUI();

    const activeRig = modelRoot.userData.rig;
    return {
      ok: true,
      rigged: true,
      preset: activeRig.preset,
      boneCount: activeRig.bones.length,
      boundMeshes: activeRig.boundMeshes,
      unboundCount: activeRig.unboundCount,
      bones: activeRig.bones.map((b) => ({ name: b.name, parent: b.parent, head: b.head, tail: b.tail, boundCount: b.boundCount })),
      animations: activeRig.animations,
      activeAnimation: rigState.clip,
      playing: rigState.playing,
      showSkeleton: rigState.showSkeleton
    };
  }

  function refreshAllUI() {
    renderOutliner();
    updateStatsUI();
    updateSelectionHelper();
    syncTransformInspector();
    syncMaterialInspector();
    syncRigUI();
    syncLightingUI();
  }

  // ==================== THEME SYNC ====================
  const THEME_LIGHTING_PROFILES = {
    "liquid-glass": {
      preset: "studio",
      exposure: 1.08,
      bgColor: "#0e1522",
      floorColor: "#1b2435",
      ambient: 0.46,
      hemiSky: "#dde8f7",
      hemiGround: "#0c111b",
      keyIntensity: 2.35,
      fillIntensity: 0.56,
      rimIntensity: 1.85
    },
    "cloud-sky": {
      preset: "studio",
      exposure: 1.06,
      bgColor: "#d9e5f3",
      floorColor: "#e8eff8",
      ambient: 0.90,
      hemiSky: "#f8fbff",
      hemiGround: "#9fb2c9",
      keyIntensity: 2.15,
      fillIntensity: 0.72,
      rimIntensity: 1.45
    },
    "cloud-dark": {
      preset: "studio",
      exposure: 1.08,
      bgColor: "#11151d",
      floorColor: "#1c222e",
      ambient: 0.44,
      hemiSky: "#dde4ef",
      hemiGround: "#0c0f15",
      keyIntensity: 2.35,
      fillIntensity: 0.54,
      rimIntensity: 1.80
    },
    "midnight-oled": {
      preset: "studio",
      exposure: 1.08,
      bgColor: "#050810",
      floorColor: "#101624",
      ambient: 0.42,
      hemiSky: "#d7e6fa",
      hemiGround: "#04060c",
      keyIntensity: 2.40,
      fillIntensity: 0.52,
      rimIntensity: 1.95
    }
  };

  function syncSceneLightingForTheme(themeId) {
    if (lightingUserCustomized || typeof setLighting !== "function") return;
    const profile = THEME_LIGHTING_PROFILES[themeId] || THEME_LIGHTING_PROFILES["liquid-glass"];
    setLighting({ ...profile, _syncTheme: true });
  }

  function applyTheme(theme, opts) {
    currentTheme = normalizeStudioTheme(theme);
    document.documentElement.dataset.theme = currentTheme;
    const isLight = currentTheme === "cloud-sky";
    const sun = document.getElementById("icon-theme-sun");
    const moon = document.getElementById("icon-theme-moon");
    if (sun) sun.hidden = isLight;
    if (moon) moon.hidden = !isLight;
    if (!opts || !opts.fromHost) {
      try { localStorage.setItem(STORAGE_KEY_THEME, currentTheme); } catch {}
    }
    if (!opts || opts.syncLighting !== false) {
      syncSceneLightingForTheme(currentTheme);
    }
  }

  // ==================== WIRE UP ALL UI CONTROLS ====================
  function buildTextureSwatchGrid() {
    const grid = document.getElementById("texture-grid");
    if (!grid) return;
    grid.textContent = "";
    for (const item of TEXTURE_CATALOG) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tex-swatch";
      btn.dataset.tex = item.id;

      const prev = document.createElement("span");
      prev.className = "tex-preview";
      if (item.id !== "none") {
        const url = getTextureThumbDataUrl(item.id);
        if (url) prev.style.backgroundImage = 'url("' + url + '")';
      } else {
        prev.style.background = "linear-gradient(135deg, #4b5563 45%, #1f2937 55%)";
      }

      const lbl = document.createElement("span");
      lbl.textContent = item.label;
      btn.append(prev, lbl);

      btn.addEventListener("click", () => {
        const rx = Math.max(0.1, Number(document.getElementById("mat-repeat-x")?.value) || 1);
        const ry = Math.max(0.1, Number(document.getElementById("mat-repeat-y")?.value) || 1);
        mutateSelectedMaterials((mat) => {
          if (mat.map) {
            mat.map.dispose();
            mat.map = null;
          }
          if (item.id !== "none") {
            mat.map = makeTexture(item.id, rx, ry);
          }
          mat.userData.textureName = item.id;
          mat.userData.repeatX = rx;
          mat.userData.repeatY = ry;
        });
        syncMaterialInspector();
      });

      grid.appendChild(btn);
    }
  }

  function closeAllPopovers() {
    document.querySelectorAll(".popover-menu").forEach((m) => { m.hidden = true; });
    document.querySelectorAll("[aria-expanded='true']").forEach((b) => { b.setAttribute("aria-expanded", "false"); });
  }

  function wireUI() {
    buildTextureSwatchGrid();

    // Model name input
    const modelNameInput = document.getElementById("model-name-input");
    if (modelNameInput) {
      modelNameInput.addEventListener("input", () => {
        currentModelName = modelNameInput.value.trim() || "Model";
        modelRoot.name = currentModelName;
        scheduleSaveScene();
      });
    }

    // Popover menu toggles
    const togglePopover = (btnId, menuId) => {
      const btn = document.getElementById(btnId);
      const menu = document.getElementById(menuId);
      if (!btn || !menu) return;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const willOpen = menu.hidden;
        closeAllPopovers();
        menu.hidden = !willOpen;
        btn.setAttribute("aria-expanded", String(willOpen));
      });
    };
    togglePopover("btn-add-menu", "add-menu");
    togglePopover("btn-starters-menu", "starters-menu");

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".menu-anchor")) closeAllPopovers();
    });

    // Add primitives
    const spawnPrimitive = (type) => {
      const offsetX = ((partCounter - 1) % 5 - 2) * 0.35;
      const defaults = {
        box: { type: "box", size: [1, 1, 1], pos: [offsetX, 0.5, 0], color: "#60a5fa" },
        bevelBox: { type: "bevelBox", size: [1.1, 0.72, 1.1], radius: 0.1, smoothness: 4, pos: [offsetX, 0.36, 0], color: "#38bdf8", metalness: 0.3, roughness: 0.22, clearcoat: 0.85 },
        wheel: { type: "wheel", radius: 0.36, width: 0.27, side: 1, spokeStyle: "y5", caliperColor: "#e11d48", rimColor: "#d0d4dc", pos: [offsetX, 0.36, 0] },
        loft: { type: "loft", pos: [offsetX, 0.26, 0], color: "#c8102e", metalness: 0.35, roughness: 0.14, clearcoat: 1.0, clearcoatRoughness: 0.05 },
        sphere: { type: "sphere", radius: 0.55, pos: [offsetX, 0.55, 0], color: "#f472b6" },
        cylinder: { type: "cylinder", radius: 0.45, height: 1.1, pos: [offsetX, 0.55, 0], color: "#34d399" },
        cone: { type: "cone", radius: 0.55, height: 1.2, pos: [offsetX, 0.6, 0], color: "#fbbf24" },
        torus: { type: "torus", radius: 0.52, tube: 0.16, pos: [offsetX, 0.68, 0], color: "#a78bfa" },
        capsule: { type: "capsule", radius: 0.28, length: 0.72, pos: [offsetX, 0.64, 0], color: "#38bdf8" },
        plane: { type: "plane", size: [2, 2], pos: [offsetX, 1.0, 0], color: "#e2e8f0" },
        lathe: { type: "lathe", pos: [offsetX, 0, 0], color: "#f59e0b", metalness: 0.35, roughness: 0.28 },
        extrude: { type: "extrude", pos: [offsetX, 0.75, 0], color: "#818cf8", clearcoat: 0.8 },
        group: { type: "group", pos: [0, 0, 0] }
      };
      const spec = defaults[type] || defaults.box;
      const added = addPart(spec, modelRoot, {});
      selectObject(added);
      updateStatsUI();
      scheduleSaveScene();
      showToast("Added " + added.name, "success");
    };

    document.querySelectorAll("[data-add-type], [data-add]").forEach((btn) => {
      btn.addEventListener("click", () => {
        closeAllPopovers();
        spawnPrimitive(btn.dataset.add || btn.dataset.addType);
      });
    });

    document.getElementById("btn-quick-add-box")?.addEventListener("click", () => spawnPrimitive("box"));
    document.getElementById("btn-quick-add-group")?.addEventListener("click", () => spawnPrimitive("group"));

    // Starter models
    document.querySelectorAll("[data-starter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        closeAllPopovers();
        loadStarterModel(btn.dataset.starter);
      });
    });

    document.getElementById("btn-clear-scene")?.addEventListener("click", () => {
      closeAllPopovers();
      clearScene();
      setModelName("NewModel");
      lightingUserCustomized = false;
      syncSceneLightingForTheme(currentTheme);
      refreshAllUI();
      scheduleSaveScene();
      showToast("Cleared scene");
    });

    // Shading pills
    document.querySelectorAll("#shading-pills .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => setShadingMode(btn.dataset.shading));
    });

    // Camera view pills
    document.querySelectorAll("#camera-pills .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const view = btn.dataset.cam;
        if (view === "frame") {
          camCtrl.frameObject(selectedObject || modelRoot, false, false);
        } else {
          camCtrl.frameObject(modelRoot, false, true);
          camCtrl.setView(view, false);
          document.querySelectorAll("#camera-pills .seg-btn").forEach((b) => {
            b.classList.toggle("active", b === btn);
          });
        }
      });
    });

    // Grid, Floor, Turntable, Theme, Screenshot
    const gridBtn = document.getElementById("btn-toggle-grid");
    gridBtn?.addEventListener("click", () => {
      gridHelper.visible = !gridHelper.visible;
      gridBtn.classList.toggle("active", gridHelper.visible);
      gridBtn.setAttribute("aria-pressed", String(gridHelper.visible));
    });

    const floorBtn = document.getElementById("btn-toggle-floor");
    floorBtn?.addEventListener("click", () => {
      setLighting({ floor: !lightingState.floor });
    });

    const turnBtn = document.getElementById("btn-toggle-turntable");
    turnBtn?.addEventListener("click", () => {
      turntableEnabled = !turntableEnabled;
      turnBtn.classList.toggle("active", turntableEnabled);
      turnBtn.setAttribute("aria-pressed", String(turntableEnabled));
    });

    document.getElementById("btn-toggle-theme")?.addEventListener("click", () => {
      applyTheme(currentTheme === "cloud-sky" ? "liquid-glass" : "cloud-sky");
    });

    document.getElementById("btn-screenshot")?.addEventListener("click", downloadScreenshotPNG);

    // Outliner search filter
    document.getElementById("outliner-filter")?.addEventListener("input", renderOutliner);

    // Inspector Tabs
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.tab;
        document.querySelectorAll(".tab-btn").forEach((b) => {
          const active = b === btn;
          b.classList.toggle("active", active);
          b.setAttribute("aria-selected", String(active));
        });
        document.querySelectorAll(".tab-pane").forEach((p) => {
          p.hidden = p.id !== "tab-" + target;
          p.classList.toggle("active", !p.hidden);
        });
      });
    });

    // Transform Controls
    document.getElementById("prop-name")?.addEventListener("input", (e) => {
      if (!selectedObject) return;
      selectedObject.name = e.target.value || "Part";
      renderOutliner();
      scheduleSaveScene();
    });

    document.getElementById("btn-sel-duplicate")?.addEventListener("click", () => {
      if (selectedObject) duplicateObject(selectedObject);
    });
    document.getElementById("btn-sel-delete")?.addEventListener("click", () => {
      if (selectedObject) deleteObject(selectedObject);
    });

    const wireVec3 = (prefix, getter, setter) => {
      for (const axis of ["x", "y", "z"]) {
        const r = document.getElementById(prefix + "-" + axis + "-range");
        const n = document.getElementById(prefix + "-" + axis + "-num");
        const apply = (val) => {
          if (!selectedObject || !Number.isFinite(val)) return;
          setter(axis, val);
          updateSelectionHelper();
          updateStatsUI();
          syncTransformInspector();
          scheduleSaveScene();
        };
        r?.addEventListener("input", () => apply(parseFloat(r.value)));
        n?.addEventListener("input", () => apply(parseFloat(n.value)));
      }
    };

    wireVec3("pos", (a) => selectedObject.position[a], (a, v) => { selectedObject.position[a] = v; });
    wireVec3("rot", (a) => selectedObject.rotation[a] * RAD2DEG, (a, v) => { selectedObject.rotation[a] = v * DEG2RAD; });
    wireVec3("scale", (a) => selectedObject.scale[a], (a, v) => {
      const safe = Math.max(0.01, v);
      const uniform = document.getElementById("scale-uniform-lock")?.checked;
      if (uniform) {
        selectedObject.scale.set(safe, safe, safe);
      } else {
        selectedObject.scale[a] = safe;
      }
    });

    document.getElementById("btn-reset-pos")?.addEventListener("click", () => {
      if (!selectedObject) return;
      selectedObject.position.set(0, 0, 0);
      updateSelectionHelper(); updateStatsUI(); syncTransformInspector(); scheduleSaveScene();
    });

    document.getElementById("btn-reset-rot")?.addEventListener("click", () => {
      if (!selectedObject) return;
      selectedObject.rotation.set(0, 0, 0);
      updateSelectionHelper(); updateStatsUI(); syncTransformInspector(); scheduleSaveScene();
    });

    document.getElementById("btn-snap-floor")?.addEventListener("click", () => {
      if (!selectedObject) return;
      selectedObject.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(selectedObject);
      if (!box.isEmpty()) {
        selectedObject.position.y -= box.min.y;
        updateSelectionHelper(); updateStatsUI(); syncTransformInspector(); scheduleSaveScene();
      }
    });

    document.getElementById("btn-center-xz")?.addEventListener("click", () => {
      if (!selectedObject) return;
      selectedObject.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(selectedObject);
      if (!box.isEmpty()) {
        const c = box.getCenter(new THREE.Vector3());
        selectedObject.position.x -= c.x;
        selectedObject.position.z -= c.z;
        updateSelectionHelper(); updateStatsUI(); syncTransformInspector(); scheduleSaveScene();
      }
    });

    // Material Controls
    document.getElementById("mat-color")?.addEventListener("input", (e) => {
      const hex = e.target.value;
      const out = document.getElementById("mat-color-hex");
      if (out) out.textContent = hex;
      mutateSelectedMaterials((mat) => { mat.color.set(hex); });
    });

    const wireMatRange = (id, outId, fn) => {
      const el = document.getElementById(id);
      el?.addEventListener("input", () => {
        const v = parseFloat(el.value);
        const out = document.getElementById(outId);
        if (out) out.textContent = v.toFixed(2);
        mutateSelectedMaterials((mat) => fn(mat, v));
      });
    };

    const syncAutoEnvIntensity = (m) => {
      if (!m || (m.userData && m.userData.explicitEnvMapIntensity)) return;
      m.envMapIntensity = computeDefaultEnvMapIntensity(m.metalness ?? 0.12, m.roughness ?? 0.45, m.clearcoat ?? 0);
    };

    wireMatRange("mat-metalness", "mat-metalness-val", (m, v) => { m.metalness = v; syncAutoEnvIntensity(m); });
    wireMatRange("mat-roughness", "mat-roughness-val", (m, v) => { m.roughness = v; syncAutoEnvIntensity(m); });
    wireMatRange("mat-clearcoat", "mat-clearcoat-val", (m, v) => { m.clearcoat = v; syncAutoEnvIntensity(m); });
    wireMatRange("mat-opacity", "mat-opacity-val", (m, v) => { m.opacity = v; m.transparent = v < 0.999; });
    wireMatRange("mat-emissive-int", "mat-emissive-int-val", (m, v) => { m.emissiveIntensity = v; });

    document.getElementById("mat-emissive")?.addEventListener("input", (e) => {
      const hex = e.target.value;
      const out = document.getElementById("mat-emissive-hex");
      if (out) out.textContent = hex;
      mutateSelectedMaterials((mat) => {
        mat.emissive.set(hex);
        if (hex !== "#000000" && mat.emissiveIntensity === 0) {
          mat.emissiveIntensity = 1.2;
          const sl = document.getElementById("mat-emissive-int");
          const vo = document.getElementById("mat-emissive-int-val");
          if (sl) sl.value = "1.2";
          if (vo) vo.textContent = "1.20";
        }
      });
    });

    document.getElementById("mat-flat")?.addEventListener("change", (e) => {
      mutateSelectedMaterials((mat) => { mat.flatShading = e.target.checked; });
    });

    document.getElementById("mat-double")?.addEventListener("change", (e) => {
      mutateSelectedMaterials((mat) => { mat.side = e.target.checked ? THREE.DoubleSide : THREE.FrontSide; });
    });

    const updateTileRepeat = () => {
      const rx = Math.max(0.1, parseFloat(document.getElementById("mat-repeat-x")?.value) || 1);
      const ry = Math.max(0.1, parseFloat(document.getElementById("mat-repeat-y")?.value) || 1);
      mutateSelectedMaterials((mat) => {
        mat.userData.repeatX = rx;
        mat.userData.repeatY = ry;
        if (mat.map) {
          mat.map.repeat.set(rx, ry);
          mat.map.needsUpdate = true;
        }
      });
    };
    document.getElementById("mat-repeat-x")?.addEventListener("input", updateTileRepeat);
    document.getElementById("mat-repeat-y")?.addEventListener("input", updateTileRepeat);

    // Custom Texture Upload (draws to CanvasTexture so .glb embeds it cleanly!)
    const texFileInput = document.getElementById("custom-texture-input");
    document.getElementById("btn-upload-texture")?.addEventListener("click", () => texFileInput?.click());
    texFileInput?.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 1024;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const c = document.createElement("canvas");
          c.width = Math.max(16, Math.round(img.width * scale));
          c.height = Math.max(16, Math.round(img.height * scale));
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);

          const rx = Math.max(0.1, parseFloat(document.getElementById("mat-repeat-x")?.value) || 1);
          const ry = Math.max(0.1, parseFloat(document.getElementById("mat-repeat-y")?.value) || 1);

          mutateSelectedMaterials((mat) => {
            if (mat.map) mat.map.dispose();
            const tex = new THREE.CanvasTexture(c);
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            tex.repeat.set(rx, ry);
            tex.encoding = THREE.sRGBEncoding;
            tex.needsUpdate = true;
            mat.map = tex;
            mat.userData.textureName = "custom";
            mat.userData.repeatX = rx;
            mat.userData.repeatY = ry;
          });
          syncMaterialInspector();
          showToast("Applied custom texture: " + file.name, "success");
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
      texFileInput.value = "";
    });

    // Lighting Controls
    document.querySelectorAll("#lighting-presets-grid .preset-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        lightingUserCustomized = true;
        setLighting({ preset: btn.dataset.preset });
        showToast("Lighting: " + (LIGHTING_PRESETS[btn.dataset.preset]?.label || btn.dataset.preset));
      });
    });

    const setCustomLighting = (patch) => {
      lightingUserCustomized = true;
      setLighting(patch);
    };

    document.getElementById("light-exposure")?.addEventListener("input", (e) => setCustomLighting({ exposure: parseFloat(e.target.value) }));
    document.getElementById("light-bg-color")?.addEventListener("input", (e) => setCustomLighting({ bgColor: e.target.value }));
    document.getElementById("light-floor-toggle")?.addEventListener("change", (e) => setLighting({ floor: e.target.checked }));
    document.getElementById("light-ambient")?.addEventListener("input", (e) => setCustomLighting({ ambient: parseFloat(e.target.value) }));
    document.getElementById("light-key-color")?.addEventListener("input", (e) => setCustomLighting({ keyColor: e.target.value }));
    document.getElementById("light-key-int")?.addEventListener("input", (e) => setCustomLighting({ keyIntensity: parseFloat(e.target.value) }));
    document.getElementById("light-key-angle")?.addEventListener("input", (e) => setCustomLighting({ keyAngle: parseFloat(e.target.value) }));
    document.getElementById("light-fill-int")?.addEventListener("input", (e) => setCustomLighting({ fillIntensity: parseFloat(e.target.value) }));
    document.getElementById("light-rim-color")?.addEventListener("input", (e) => setCustomLighting({ rimColor: e.target.value }));
    document.getElementById("light-rim-int")?.addEventListener("input", (e) => setCustomLighting({ rimIntensity: parseFloat(e.target.value) }));
    document.getElementById("light-fog-toggle")?.addEventListener("change", (e) => setCustomLighting({ fog: e.target.checked }));
    document.getElementById("light-fog-color")?.addEventListener("input", (e) => setCustomLighting({ fogColor: e.target.value }));
    document.getElementById("light-fog-density")?.addEventListener("input", (e) => setCustomLighting({ fogDensity: parseFloat(e.target.value) }));

    // Rig & Animation Controls
    document.getElementById("btn-rig-auto")?.addEventListener("click", () => applyRigAction({ action: "auto", showSkeleton: true }));
    document.getElementById("btn-rig-quadruped")?.addEventListener("click", () => applyRigAction({ action: "quadruped", showSkeleton: true }));
    document.getElementById("btn-rig-biped")?.addEventListener("click", () => applyRigAction({ action: "biped", showSkeleton: true }));
    document.getElementById("btn-rig-clear")?.addEventListener("click", () => applyRigAction({ action: "clear" }));
    document.getElementById("rig-show-skeleton")?.addEventListener("change", (e) => {
      rigState.showSkeleton = e.target.checked;
      syncRigOverlay();
      evaluateCurrentRigPose();
    });
    document.getElementById("btn-rig-play")?.addEventListener("click", () => {
      if (rigState.clip === "none") rigState.clip = "idle";
      rigState.playing = !rigState.playing;
      syncRigUI();
    });
    document.getElementById("rig-anim-grid")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-rig-anim]");
      if (!btn) return;
      applyRigAction({ action: "animate", animation: btn.dataset.rigAnim });
    });
    document.getElementById("rig-speed")?.addEventListener("input", (e) => {
      rigState.speed = parseFloat(e.target.value) || 1.0;
      const out = document.getElementById("rig-speed-val");
      if (out) out.textContent = rigState.speed.toFixed(2) + "x";
    });
    document.getElementById("btn-rig-reset-pose")?.addEventListener("click", () => {
      rigState.manualPose = {};
      rigState.clip = "none";
      rigState.playing = false;
      rigState.time = 0;
      evaluateCurrentRigPose();
      syncRigUI();
    });
    for (let i = 0; i < 3; i++) {
      const ax = ["x", "y", "z"][i];
      const sl = document.getElementById("rig-rot-" + ax);
      sl?.addEventListener("input", () => {
        if (!rigState.selectedBone) return;
        const cur = (rigState.manualPose[rigState.selectedBone] && rigState.manualPose[rigState.selectedBone].rotDeg) || [0, 0, 0];
        const next = [cur[0], cur[1], cur[2]];
        next[i] = parseFloat(sl.value) || 0;
        rigState.manualPose[rigState.selectedBone] = { rotDeg: next };
        const out = document.getElementById("rig-rot-" + ax + "-val");
        if (out) out.textContent = Math.round(next[i]) + "°";
        evaluateCurrentRigPose();
      });
    }

    // Export Modal
    const modal = document.getElementById("export-modal");
    const openExport = () => {
      hideBridgeFallbackNotice();
      if (modal) modal.hidden = false;
    };
    const closeExport = () => {
      if (modal) modal.hidden = true;
    };
    document.getElementById("btn-open-export")?.addEventListener("click", openExport);
    document.getElementById("btn-close-export")?.addEventListener("click", closeExport);
    modal?.addEventListener("click", (e) => {
      if (e.target === modal) closeExport();
    });

    document.querySelectorAll("[data-export-format]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const fmt = btn.dataset.exportFormat;
        const res = await exportFormat(fmt);
        if (res && res.ok && fmt !== "blend" && fmt !== "fbx") {
          closeExport();
        }
      });
    });


    // Keyboard shortcuts (ignored when typing inside inputs)
    document.addEventListener("keydown", (e) => {
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key === "Escape") {
        if (modal && !modal.hidden) closeExport();
        else selectObject(null);
      } else if (e.key === "f" || e.key === "F") {
        camCtrl.frameObject(selectedObject || modelRoot, false, false);
      } else if (e.key === "g" || e.key === "G") {
        gridBtn?.click();
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedObject) {
        e.preventDefault();
        deleteObject(selectedObject);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" && selectedObject) {
        e.preventDefault();
        duplicateObject(selectedObject);
      } else if (e.key === "h" || e.key === "H") {
        if (selectedObject) {
          selectedObject.visible = !selectedObject.visible;
          updateSelectionHelper();
          renderOutliner();
          scheduleSaveScene();
        }
      }
    });
  }

  // ==================== AI RPC CONTRACT & HEADLESS TEST API ====================
  async function handleExec(action, args) {
    const a = args || {};
    switch (action) {
      case "ping": {
        const info = getSceneInfo();
        return { ok: true, ready: true, name: info.name, parts: info.partCount };
      }
      case "build":
        return buildFromSpec(a);
      case "lighting": {
        const state = setLighting(a);
        return { ok: true, lighting: state };
      }
      case "scene_info":
        return { ok: true, ...getSceneInfo() };
      case "render":
        return renderAngle(a);
      case "export":
        return exportFormat(a.format || "glb", a.filename, { noDownload: Boolean(a.noDownload), returnBase64: Boolean(a.returnBase64) });
      case "rig":
        return applyRigAction(a);
      default:
        return { ok: false, error: "Unknown studio3d action: " + String(action) };
    }
  }

  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (!msg || msg.type !== "studio3d_exec") return false;
      handleExec(msg.action, msg.args || {})
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: err && err.message ? err.message : String(err) }));
      return true;
    });
  }

  // Host desktop window theme & live AI MCP bridge synchronization
  let studioInitialized = false;

  window.addEventListener("message", (ev) => {
    const msg = ev && ev.data;
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "cloudcode-theme" && msg.theme) {
      applyTheme(msg.theme, { fromHost: true });
      return;
    }
    if (msg.type === "cloudcode-studio3d-ping") {
      if (studioInitialized) {
        try {
          (ev.source || window.parent).postMessage({ type: "cloudcode-studio3d-ready" }, "*");
        } catch (_) {}
      }
      return;
    }
    if (msg.type === "cloudcode-studio3d-visibility") {
      setRenderLoopActive(Boolean(msg.visible) && !document.hidden);
      return;
    }
    if (msg.type === "cloudcode-potato-mode") {
      const potato = Boolean(msg.enabled);
      renderer.setPixelRatio(potato ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.shadowMap.enabled = !potato;
      renderer.render(scene, camera);
      return;
    }
    if (msg.type === "cloudcode-studio3d-get-scene") {
      const replyTarget = ev.source || window.parent;
      try {
        replyTarget.postMessage({
          type: "cloudcode-studio3d-scene-data",
          id: msg.id,
          name: currentModelName || "Studio3DModel",
          spec: typeof serializeSceneSpec === "function" ? serializeSceneSpec() : null,
          rig: (modelRoot && modelRoot.userData && modelRoot.userData.rig) ? modelRoot.userData.rig : null
        }, "*");
      } catch (_) {}
      return;
    }
    if (msg.type === "cloudcode-studio3d-exec") {
      const reqId = msg.id;
      const replyTarget = ev.source || window.parent;
      Promise.resolve()
        .then(() => handleExec(msg.action, msg.args || {}))
        .then((res) => {
          if (!renderLoopActive) {
            renderer.render(scene, camera);
          }
          try {
            replyTarget.postMessage({
              type: "cloudcode-studio3d-result",
              id: reqId,
              result: res || { ok: true }
            }, "*");
          } catch (_) {}
        })
        .catch((err) => {
          try {
            replyTarget.postMessage({
              type: "cloudcode-studio3d-result",
              id: reqId,
              result: { ok: false, error: err && err.message ? err.message : String(err) }
            }, "*");
          } catch (_) {}
        });
    }
  });

  // Headless / Automated Testing & Debug Handle
  window.__CC_STUDIO3D__ = {
    build: (args) => handleExec("build", args || {}),
    setLighting: (presetOrArgs) => handleExec("lighting", typeof presetOrArgs === "string" ? { preset: presetOrArgs } : (presetOrArgs || {})),
    getSceneInfo: () => getSceneInfo(),
    renderAngle: (angle, width, height) => handleExec("render", { angle: angle || "three_quarter", width: width || 768, height: height || 768 }),
    exportFormat: (format, filename, opts) => exportFormat(format, filename, opts),
    loadPreset: (presetId) => loadStarterModel(presetId),
    loadStarterPreset: (presetId) => loadStarterPreset(presetId),
    detectFloatingParts: () => detectFloatingParts(modelRoot),
    setShading: (mode) => setShadingMode(mode),
    applyTheme: (theme) => applyTheme(theme, { fromHost: isEmbedded }),
    selectByName: (name) => {
      const found = modelRoot.getObjectByName(name);
      if (found) selectObject(found);
      return Boolean(found);
    },
    getModelRoot: () => modelRoot,
    getRenderer: () => renderer,
    getScene: () => scene,
    getCamera: () => camera,
    exec: (action, args) => handleExec(action, args || {})
  };

  // ==================== VIEWPORT RESIZE & RENDER LOOP ====================
  function resizeViewport() {
    if (!viewportWrap) return;
    const w = Math.max(1, viewportWrap.clientWidth);
    const h = Math.max(1, viewportWrap.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  if (typeof ResizeObserver !== "undefined" && viewportWrap) {
    new ResizeObserver(resizeViewport).observe(viewportWrap);
  }
  window.addEventListener("resize", resizeViewport);

  let lastTime = performance.now();
  let renderLoopActive = true;
  let renderRafId = 0;

  function setRenderLoopActive(active) {
    const next = Boolean(active) && !document.hidden;
    if (next === renderLoopActive) return;
    renderLoopActive = next;
    if (renderLoopActive) {
      lastTime = performance.now();
      resizeViewport();
      if (!renderRafId) {
        renderRafId = requestAnimationFrame(animate);
      }
    } else if (renderRafId) {
      cancelAnimationFrame(renderRafId);
      renderRafId = 0;
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      setRenderLoopActive(false);
    }
  });

  function animate(now) {
    renderRafId = 0;
    if (!renderLoopActive || document.hidden) return;
    renderRafId = requestAnimationFrame(animate);
    const dt = Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    if (modelRoot.userData && modelRoot.userData.rig && rigState.playing && rigState.clip !== "none") {
      rigState.time += dt * rigState.speed;
      evaluateCurrentRigPose();
    }
    camCtrl.update(dt);
    if (selectionBoxHelper && selectedObject && selectedObject.parent) {
      selectionBoxHelper.update();
    }
    renderer.render(scene, camera);
  }

  // ==================== STARTUP ====================
  function initStudio() {
    applyTheme(readInitialTheme(), { fromHost: isEmbedded, syncLighting: false });
    wireUI();
    resizeViewport();
    setLighting({ preset: "studio", _syncTheme: true });
    syncSceneLightingForTheme(currentTheme);

    let loadedSaved = false;
    try {
      const raw = localStorage.getItem(STORAGE_KEY_SCENE);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved && Array.isArray(saved.parts) && saved.parts.length > 0) {
          buildFromSpec({ ...saved, clear: true });
          if (saved.lighting && saved.lighting.preset && saved.lighting.preset !== "studio") {
            lightingUserCustomized = true;
          } else {
            syncSceneLightingForTheme(currentTheme);
          }
          loadedSaved = true;
        }
      }
    } catch {}

    if (!loadedSaved) {
      buildFromSpec({ ...STARTER_MODELS.sports_car, clear: true });
      if (!lightingUserCustomized) {
        syncSceneLightingForTheme(currentTheme);
      }
    }

    renderer.render(scene, camera);
    if (!document.hidden) {
      renderLoopActive = true;
      renderRafId = requestAnimationFrame(animate);
    } else {
      renderLoopActive = false;
    }
    studioInitialized = true;

    if (isEmbedded && window.parent && window.parent !== window) {
      try {
        window.parent.postMessage({ type: "cloudcode-studio3d-ready" }, "*");
      } catch (_) {}
    }

    if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
      try {
        const p = chrome.runtime.sendMessage({ type: "studio3d_ready" });
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch {}
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initStudio);
  } else {
    initStudio();
  }
})();
