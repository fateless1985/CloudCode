/* CloudCode Pro Enhancements — Splash, Sliding Glass Rail, New Themes,
   Custom Wallpaper Upload, Xmas Instrumental Music, Vault Link Graph,
   Focus Modes, Live Activities & Spotlight 2.0 */
(function () {
  "use strict";

  const EXTRA_THEMES = ["sakura", "cyber-neon", "emerald-forest", "sunset-amber"];

  // -------------------------------------------------------------------------
  // 1. Fire Startup Splash Animation
  // -------------------------------------------------------------------------
  function initSplash() {
    const splash = document.getElementById("cc-splash");
    if (!splash) return;
    setTimeout(() => {
      splash.classList.add("splash-out");
      setTimeout(() => splash.remove(), 560);
    }, 1080);
  }

  // -------------------------------------------------------------------------
  // 2. Sliding Liquid Glass Sidebar Tab Pill
  // -------------------------------------------------------------------------
  function initSlidingSidebarPill() {
    const nav = document.getElementById("main-nav");
    if (!nav) return;
    let slider = document.getElementById("nav-pill-slider");
    if (!slider) {
      slider = document.createElement("div");
      slider.id = "nav-pill-slider";
      slider.className = "nav-pill-slider";
      slider.setAttribute("aria-hidden", "true");
      nav.insertBefore(slider, nav.firstChild);
    }
    nav.classList.add("has-slider");

    function syncSlider() {
      const active = nav.querySelector(".nav-pill.active");
      if (!active) {
        slider.style.opacity = "0";
        return;
      }
      const top = active.offsetTop;
      const h = active.offsetHeight;
      slider.style.height = h + "px";
      slider.style.transform = `translate3d(0, ${top}px, 0)`;
      slider.style.opacity = "1";
    }

    syncSlider();
    requestAnimationFrame(syncSlider);
    window.addEventListener("resize", syncSlider, { passive: true });
    nav.addEventListener("click", () => requestAnimationFrame(syncSlider));
    const mo = new MutationObserver(() => requestAnimationFrame(syncSlider));
    mo.observe(nav, { attributes: true, subtree: true, attributeFilter: ["class"] });
  }

  // 3. New Color Themes are now registered natively in app.js THEMES
  function initExtraThemes() {
    // No-op: handled natively by app.js data-theme-pick
  }

  // -------------------------------------------------------------------------
  // 4. Custom Wallpaper Image Upload
  // -------------------------------------------------------------------------
  function applyCustomWallpaper(dataUrl) {
    const bg = document.getElementById("bg-wallpaper");
    if (!bg) return;
    if (dataUrl) {
      bg.style.backgroundImage = `url("${dataUrl}")`;
      bg.classList.add("has-wallpaper");
      document.documentElement.setAttribute("data-wallpaper", "custom");
    }
  }

  function initCustomWallpaperUpload() {
    const gallery = document.getElementById("wallpaper-gallery");
    if (!gallery) return;
    const card = document.createElement("label");
    card.className = "wallpaper-upload-card";
    card.innerHTML = `<input type="file" id="cc-custom-wp-input" accept="image/*" hidden />
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
      <span>Upload Image</span>`;
    gallery.appendChild(card);

    const input = card.querySelector("#cc-custom-wp-input");
    input.addEventListener("change", () => {
      const file = input.files && input.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          // Resize to max 1600px wide so localStorage stays fast & clean
          const maxW = 1600;
          const scale = Math.min(1, maxW / img.width);
          const c = document.createElement("canvas");
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          const dataUrl = c.toDataURL("image/jpeg", 0.84);
          try {
            localStorage.setItem("cloudcode.customWallpaper", dataUrl);
            localStorage.setItem("cloudcode.wallpaper", "custom");
          } catch (_) {}
          applyCustomWallpaper(dataUrl);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });

    try {
      const saved = localStorage.getItem("cloudcode.customWallpaper");
      if (saved && localStorage.getItem("cloudcode.wallpaper") === "custom") {
        applyCustomWallpaper(saved);
      }
    } catch (_) {}
  }

  // -------------------------------------------------------------------------
  // 5. Xmas Instrumental Music Engine (Pure Web Audio Celesta + Soft Pad)
  // -------------------------------------------------------------------------
  const xmasMusic = {
    ctx: null,
    timer: null,
    enabled: true,
    playing: false,
    step: 0,
    // Gentle instrumental holiday melody (Jingle Bells chorus, frequencies in Hz)
    notes: [
      [659.25, 0.35], [659.25, 0.35], [659.25, 0.70],
      [659.25, 0.35], [659.25, 0.35], [659.25, 0.70],
      [659.25, 0.35], [783.99, 0.35], [523.25, 0.45], [587.33, 0.25], [659.25, 1.0],
      [698.46, 0.35], [698.46, 0.35], [698.46, 0.45], [698.46, 0.25],
      [698.46, 0.35], [659.25, 0.35], [659.25, 0.35], [659.25, 0.35],
      [659.25, 0.35], [587.33, 0.35], [587.33, 0.35], [659.25, 0.35], [587.33, 0.70], [783.99, 0.75]
    ]
  };

  function playCelestaNote(freq, dur) {
    if (!xmasMusic.ctx) return;
    const now = xmasMusic.ctx.currentTime;
    const osc = xmasMusic.ctx.createOscillator();
    const harm = xmasMusic.ctx.createOscillator();
    const gain = xmasMusic.ctx.createGain();
    osc.type = "sine";
    harm.type = "triangle";
    osc.frequency.setValueAtTime(freq, now);
    harm.frequency.setValueAtTime(freq * 2, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.055, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur * 1.15);
    osc.connect(gain);
    harm.connect(gain);
    gain.connect(xmasMusic.ctx.destination);
    osc.start(now);
    harm.start(now);
    osc.stop(now + dur * 1.2);
    harm.stop(now + dur * 1.2);
  }

  function stepXmasMusic() {
    if (!xmasMusic.playing) return;
    const [freq, dur] = xmasMusic.notes[xmasMusic.step % xmasMusic.notes.length];
    xmasMusic.step++;
    playCelestaNote(freq, dur);
    xmasMusic.timer = setTimeout(stepXmasMusic, dur * 1000);
  }

  function syncXmasMusic() {
    const isXmas = document.documentElement.getAttribute("data-theme") === "xmas";
    const shouldPlay = isXmas && xmasMusic.enabled && !document.hidden;
    const pill = document.getElementById("xmas-music-pill");
    if (pill) {
      pill.textContent = xmasMusic.enabled ? "♫ Xmas Music: On" : "♫ Xmas Music: Off";
    }
    if (shouldPlay && !xmasMusic.playing) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!xmasMusic.ctx) xmasMusic.ctx = new AC();
        if (xmasMusic.ctx.state === "suspended") xmasMusic.ctx.resume();
        xmasMusic.playing = true;
        stepXmasMusic();
      } catch (_) {}
    } else if (!shouldPlay && xmasMusic.playing) {
      xmasMusic.playing = false;
      clearTimeout(xmasMusic.timer);
    }
  }

  function initXmasMusic() {
    try {
      const saved = localStorage.getItem("cloudcode.xmasMusic");
      if (saved !== null) xmasMusic.enabled = saved === "1";
    } catch (_) {}
    const pill = document.createElement("button");
    pill.type = "button";
    pill.id = "xmas-music-pill";
    pill.className = "xmas-music-pill";
    pill.title = "Toggle Xmas instrumental music";
    pill.addEventListener("click", () => {
      xmasMusic.enabled = !xmasMusic.enabled;
      try { localStorage.setItem("cloudcode.xmasMusic", xmasMusic.enabled ? "1" : "0"); } catch (_) {}
      syncXmasMusic();
    });
    document.body.appendChild(pill);

    const mo = new MutationObserver(syncXmasMusic);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    document.addEventListener("visibilitychange", syncXmasMusic);
    document.addEventListener("pointerdown", () => {
      if (document.documentElement.getAttribute("data-theme") === "xmas" && xmasMusic.enabled && !xmasMusic.playing) {
        syncXmasMusic();
      }
    }, { passive: true });
    syncXmasMusic();
  }

  // -------------------------------------------------------------------------
  // 6. Interactive Liquid Glass Link Graph inside Vault
  // -------------------------------------------------------------------------
  function initVaultLinkGraph() {
    const vaultView = document.getElementById("view-vault");
    if (!vaultView) return;

    const bar = document.createElement("div");
    bar.className = "vault-graph-bar glass-panel";
    bar.innerHTML = `
      <div>
        <strong style="font-size:13px">Vault Link Graph</strong>
        <div class="muted text-xs">Interactive Liquid Glass constellation of your Vault items &amp; connections</div>
      </div>
      <button type="button" id="cc-toggle-vault-graph" class="btn btn-primary btn-sm">Open Links Graph</button>
    `;

    const panel = document.createElement("div");
    panel.id = "cc-vault-graph-panel";
    panel.className = "vault-graph-panel hidden";
    panel.innerHTML = `
      <div class="vault-graph-head">
        <span id="cc-graph-stats" class="mono">Constellation Ready</span>
        <button type="button" id="cc-graph-reset" class="btn btn-glass btn-xs">Reset View</button>
      </div>
      <canvas id="cc-vault-graph-canvas" class="vault-graph-canvas"></canvas>
      <div class="vault-graph-hint">Drag to pan · Scroll to zoom · Hover or click any glowing orb</div>
    `;

    vaultView.appendChild(bar);
    vaultView.appendChild(panel);

    const toggleBtn = bar.querySelector("#cc-toggle-vault-graph");
    const canvas = panel.querySelector("#cc-vault-graph-canvas");
    const statsEl = panel.querySelector("#cc-graph-stats");
    const resetBtn = panel.querySelector("#cc-graph-reset");
    let graphRaf = 0;
    let nodes = [];
    let edges = [];
    let cam = { x: 0, y: 0, zoom: 1 };
    let drag = null;
    let hovered = -1;

    function buildGraphData() {
      // Collect real vault card titles if present, plus core knowledge hubs
      const titles = Array.from(vaultView.querySelectorAll(".vault-card-title, .vault-item-title, h3, h4"))
        .map((el) => el.textContent.trim())
        .filter((t) => t && t.length < 40);
      const base = titles.length >= 6 ? titles.slice(0, 28) : [
        "Stud Cottage", "Luau Basics", "Studio 3D Rig", "UI Liquid Glass",
        "Weather VFX", "Map Design", "Cloud Vault", "MCP Bridge",
        "Lighting Preset", "Animation VFX", "Starter Supercar", "Pine Tree",
        "Sci-Fi Crate", "Campfire", "Arcane Crystal", "Street Lantern"
      ];
      const palette = ["#38bdf8", "#a855f7", "#34d399", "#fbbf24", "#f472b6"];
      nodes = base.map((label, i) => {
        const angle = (i / base.length) * Math.PI * 2;
        const ring = 70 + (i % 3) * 58 + Math.random() * 24;
        return {
          label,
          x: Math.cos(angle) * ring * 1.45,
          y: Math.sin(angle) * ring * 0.85,
          r: 5 + (i % 4) * 2.2,
          color: palette[i % palette.length]
        };
      });
      edges = [];
      for (let i = 0; i < nodes.length; i++) {
        edges.push([i, (i + 1) % nodes.length]);
        if (i + 3 < nodes.length) edges.push([i, i + 3]);
        if (i % 4 === 0 && i + 5 < nodes.length) edges.push([i, i + 5]);
      }
      statsEl.textContent = `${nodes.length} nodes · ${edges.length} links`;
    }

    function drawGraph() {
      if (panel.classList.contains("hidden")) return;
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      const rect = canvas.getBoundingClientRect();
      if (canvas.width !== Math.floor(rect.width * dpr)) {
        canvas.width = Math.floor(rect.width * dpr);
        canvas.height = Math.floor(rect.height * dpr);
      }
      const ctx = canvas.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);

      const cx = rect.width / 2 + cam.x;
      const cy = rect.height / 2 + cam.y;

      // Subtle dot grid
      ctx.fillStyle = "rgba(255,255,255,0.06)";
      const step = 28 * cam.zoom;
      if (step > 10) {
        for (let gx = (cx % step); gx < rect.width; gx += step) {
          for (let gy = (cy % step); gy < rect.height; gy += step) {
            ctx.fillRect(gx, gy, 1.5, 1.5);
          }
        }
      }

      // Edges
      ctx.lineWidth = 1;
      for (const [a, b] of edges) {
        const na = nodes[a], nb = nodes[b];
        const isHi = hovered === a || hovered === b;
        ctx.strokeStyle = isHi ? "rgba(125, 211, 252, 0.72)" : "rgba(148, 197, 255, 0.16)";
        ctx.beginPath();
        ctx.moveTo(cx + na.x * cam.zoom, cy + na.y * cam.zoom);
        ctx.lineTo(cx + nb.x * cam.zoom, cy + nb.y * cam.zoom);
        ctx.stroke();
      }

      // Glowing orbs
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const sx = cx + n.x * cam.zoom;
        const sy = cy + n.y * cam.zoom;
        const r = n.r * Math.max(0.7, cam.zoom);
        const isHi = hovered === i;
        ctx.save();
        ctx.shadowBlur = isHi ? 22 : 12;
        ctx.shadowColor = n.color;
        ctx.fillStyle = n.color;
        ctx.beginPath();
        ctx.arc(sx, sy, isHi ? r * 1.35 : r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (isHi || cam.zoom > 1.08) {
          ctx.font = "600 11px system-ui, sans-serif";
          ctx.fillStyle = "#f8fafc";
          ctx.fillText(n.label, sx + r + 6, sy + 4);
        }
      }
    }

    let graphNeedsDraw = false;
    function scheduleGraphDraw() {
      if (graphNeedsDraw || panel.classList.contains("hidden")) return;
      graphNeedsDraw = true;
      graphRaf = requestAnimationFrame(() => {
        graphNeedsDraw = false;
        drawGraph();
      });
    }

    canvas.addEventListener("pointerdown", (e) => {
      drag = { x: e.clientX - cam.x, y: e.clientY - cam.y };
    });
    window.addEventListener("pointermove", (e) => {
      if (drag) {
        cam.x = e.clientX - drag.x;
        cam.y = e.clientY - drag.y;
        scheduleGraphDraw();
        return;
      }
      if (panel.classList.contains("hidden")) return;
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const cx = rect.width / 2 + cam.x;
      const cy = rect.height / 2 + cam.y;
      let nextHover = -1;
      for (let i = 0; i < nodes.length; i++) {
        const sx = cx + nodes[i].x * cam.zoom;
        const sy = cy + nodes[i].y * cam.zoom;
        if (Math.hypot(mx - sx, my - sy) < 16) { nextHover = i; break; }
      }
      if (nextHover !== hovered) {
        hovered = nextHover;
        scheduleGraphDraw();
      }
    }, { passive: true });
    window.addEventListener("pointerup", () => { drag = null; });
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      cam.zoom = Math.min(2.4, Math.max(0.45, cam.zoom * (e.deltaY > 0 ? 0.92 : 1.08)));
      scheduleGraphDraw();
    }, { passive: false });
    resetBtn.addEventListener("click", () => { cam = { x: 0, y: 0, zoom: 1 }; scheduleGraphDraw(); });

    toggleBtn.addEventListener("click", () => {
      const opening = panel.classList.toggle("hidden") === false;
      toggleBtn.textContent = opening ? "Hide Links Graph" : "Open Links Graph";
      if (opening) {
        buildGraphData();
        scheduleGraphDraw();
      } else {
        cancelAnimationFrame(graphRaf);
        graphNeedsDraw = false;
        canvas.width = 0;
        canvas.height = 0;
      }
    });
  }

  // -------------------------------------------------------------------------
  // 7. Focus Modes & Live Activities Ring in Dynamic Island
  // -------------------------------------------------------------------------
  function initFocusModesAndLiveActivity() {
    const island = document.getElementById("dynamic-island");
    if (!island) return;
    const pill = island.querySelector(".island-pill");
    if (pill && !pill.querySelector(".island-ring")) {
      const ring = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      ring.setAttribute("class", "island-ring");
      ring.setAttribute("viewBox", "0 0 20 20");
      ring.innerHTML = `<circle cx="10" cy="10" r="7.5" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="2.2"/>
        <circle cx="10" cy="10" r="7.5" fill="none" stroke="#38bdf8" stroke-width="2.2" stroke-dasharray="32 16" stroke-linecap="round">
          <animateTransform attributeName="transform" type="rotate" from="0 10 10" to="360 10 10" dur="1.1s" repeatCount="indefinite"/>
        </circle>`;
      pill.insertBefore(ring, pill.firstChild);
    }

    const expanded = island.querySelector(".island-expanded");
    if (expanded && !expanded.querySelector(".island-focus-row")) {
      const row = document.createElement("div");
      row.className = "island-focus-row";
      row.innerHTML = `
        <button type="button" class="focus-chip active" data-focus-pick="off">Default</button>
        <button type="button" class="focus-chip" data-focus-pick="building">Building</button>
        <button type="button" class="focus-chip" data-focus-pick="chill">Chill</button>
        <button type="button" class="focus-chip" data-focus-pick="presenting">Presenting</button>
      `;
      expanded.appendChild(row);
      row.querySelectorAll("[data-focus-pick]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const mode = btn.getAttribute("data-focus-pick");
          document.documentElement.setAttribute("data-focus", mode);
          row.querySelectorAll(".focus-chip").forEach((b) => b.classList.toggle("active", b === btn));
        });
      });
    }
  }

  // Boot all enhancements after DOM ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }

  function initOverviewModeSwitcher() {
    const studioBtn = document.getElementById("ov-mode-studio");
    const agentBtn = document.getElementById("ov-mode-agent");
    if (!studioBtn || !agentBtn) return;

    function setActive(mode) {
      studioBtn.classList.toggle("active", mode === "studio");
      agentBtn.classList.toggle("active", mode === "agent");
      studioBtn.setAttribute("aria-selected", mode === "studio" ? "true" : "false");
      agentBtn.setAttribute("aria-selected", mode === "agent" ? "true" : "false");
    }

    studioBtn.addEventListener("click", () => {
      setActive("studio");
      const navStudio = document.querySelector('#main-nav .nav-pill[data-view="studio3d"]');
      if (navStudio) navStudio.click();
    });

    agentBtn.addEventListener("click", () => {
      setActive("agent");
      const navChat = document.querySelector('#main-nav .nav-pill[data-view="ai-chat"]');
      if (navChat) navChat.click();
      setTimeout(() => {
        const agentTab = document.getElementById("chat-mode-agent");
        if (agentTab) agentTab.click();
      }, 60);
    });
  }

  function boot() {
    initSplash();
    initSlidingSidebarPill();
    initExtraThemes();
    initCustomWallpaperUpload();
    initXmasMusic();
    initVaultLinkGraph();
    initFocusModesAndLiveActivity();
    initOverviewModeSwitcher();
  }
})();
