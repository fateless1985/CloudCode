/* SPDX-License-Identifier: MIT */
/* CloudCode Animation Studio — Rig Templates, Auto-Rig, Keyframe Interpolation & Roblox Studio Exporter */
(function () {
  "use strict";

  const DEG2RAD = Math.PI / 180;

  const ROBLOX_PRIORITIES = {
    Core: 1000,
    Idle: 0,
    Movement: 1,
    Action: 2,
    Action2: 3,
    Action3: 4,
    Action4: 5
  };

  const ROBLOX_EASING_STYLES = {
    Linear: 0,
    Constant: 1,
    Elastic: 2,
    Cubic: 3,
    Bounce: 4,
    Sine: 3,
    Quad: 3,
    Quart: 3,
    Quint: 3,
    Back: 3,
    Circular: 3,
    Exponential: 3
  };

  const ROBLOX_EASING_DIRS = {
    In: 0,
    Out: 1,
    InOut: 2
  };

  function r4(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0;
    const out = Math.round(n * 10000) / 10000;
    return Object.is(out, -0) ? 0 : out;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function sanitizeRobloxName(raw, fallback) {
    const cleaned = String(raw || "")
      .replace(/[^A-Za-z0-9_ -]/g, "")
      .trim()
      .slice(0, 64);
    return cleaned || fallback || "CloudCodeAnimation";
  }

  function escapeXml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function escapeLuau(str) {
    return String(str || "")
      .replace(/\\/g, "\\\\")
      .replace(/"/g, '\\"')
      .replace(/\r/g, "")
      .replace(/\n/g, "\\n");
  }

  // =========================================================================
  // Built-in Stylized & Faceted Rig Templates (Roblox R15 Hero, R6 Classic,
  // Faceted Frost Wolf Quadruped, Faceted Crimson Boss Dragon)
  // Coordinates are in Roblox Studs (Y-up, character faces -Z like Roblox!)
  // Crafted using multi-part faceted solids, anatomical rooting, and glow-on-eyes/gems.
  // =========================================================================
  function createR15Template() {
    const bones = [
      { name: "HumanoidRootPart", parent: null,               head: [0, 3.0, 0],     tail: [0, 3.6, 0],     role: "root" },
      { name: "LowerTorso",       parent: "HumanoidRootPart", head: [0, 2.55, 0],    tail: [0, 3.1, 0],     role: "pelvis" },
      { name: "UpperTorso",       parent: "LowerTorso",       head: [0, 3.1, 0],     tail: [0, 4.35, 0],    role: "torso" },
      { name: "Head",             parent: "UpperTorso",       head: [0, 4.4, 0],     tail: [0, 5.55, 0],    role: "head" },
      { name: "LeftUpperArm",     parent: "UpperTorso",       head: [-1.45, 4.15, 0],tail: [-1.45, 3.25, 0],role: "arm_l" },
      { name: "LeftLowerArm",     parent: "LeftUpperArm",     head: [-1.45, 3.25, 0],tail: [-1.45, 2.45, 0],role: "forearm_l" },
      { name: "LeftHand",         parent: "LeftLowerArm",     head: [-1.45, 2.45, 0],tail: [-1.45, 2.05, 0],role: "hand_l" },
      { name: "RightUpperArm",    parent: "UpperTorso",       head: [1.45, 4.15, 0], tail: [1.45, 3.25, 0], role: "arm_r" },
      { name: "RightLowerArm",    parent: "RightUpperArm",    head: [1.45, 3.25, 0], tail: [1.45, 2.45, 0], role: "forearm_r" },
      { name: "RightHand",        parent: "RightLowerArm",    head: [1.45, 2.45, 0], tail: [1.45, 2.05, 0], role: "hand_r" },
      { name: "LeftUpperLeg",     parent: "LowerTorso",       head: [-0.52, 2.45, 0],tail: [-0.52, 1.35, 0],role: "leg_l" },
      { name: "LeftLowerLeg",     parent: "LeftUpperLeg",     head: [-0.52, 1.35, 0],tail: [-0.52, 0.35, 0],role: "shin_l" },
      { name: "LeftFoot",         parent: "LeftLowerLeg",     head: [-0.52, 0.35, 0],tail: [-0.52, 0.0, -0.35],role: "foot_l" },
      { name: "RightUpperLeg",    parent: "LowerTorso",       head: [0.52, 2.45, 0], tail: [0.52, 1.35, 0], role: "leg_r" },
      { name: "RightLowerLeg",    parent: "RightUpperLeg",    head: [0.52, 1.35, 0], tail: [0.52, 0.35, 0], role: "shin_r" },
      { name: "RightFoot",        parent: "RightLowerLeg",    head: [0.52, 0.35, 0], tail: [0.52, 0.0, -0.35],role: "foot_r" }
    ];

    const parts = [
      { id: "p_hrp", name: "HumanoidRootPart", bone: "HumanoidRootPart", shape: "box", pos: [0, 3.0, 0], size: [1.9, 1.9, 0.95], color: "#4f46e5", opacity: 0.06 },

      // Pelvis + Tactical Belt
      { id: "p_lt",      name: "LowerTorso",    bone: "LowerTorso", shape: "bevelBox", pos: [0, 2.78, 0],      size: [1.82, 0.62, 0.96], color: "#1e293b", roughness: 0.55 },
      { id: "p_belt",    name: "BeltStrap",     bone: "LowerTorso", shape: "bevelBox", pos: [0, 2.98, 0],      size: [1.92, 0.22, 1.04], color: "#0f172a", roughness: 0.45 },
      { id: "p_buckle",  name: "BeltBuckle",    bone: "LowerTorso", shape: "bevelBox", pos: [0, 2.98, -0.54],  size: [0.42, 0.24, 0.09], color: "#38bdf8", emissive: "#0ea5e9", roughness: 0.25, metalness: 0.4 },

      // Upper Torso + Armored Chestplate + Glowing Core + Collar + Jet/Pack
      { id: "p_ut",       name: "UpperTorso",    bone: "UpperTorso", shape: "bevelBox", pos: [0, 3.72, 0],      size: [1.96, 1.24, 1.04], color: "#2563eb", roughness: 0.42, metalness: 0.12 },
      { id: "p_chest",    name: "ChestPlate",    bone: "UpperTorso", shape: "bevelBox", pos: [0, 3.82, -0.52],  size: [1.46, 0.86, 0.18], color: "#1e293b", roughness: 0.35, metalness: 0.32 },
      { id: "p_core_frm", name: "CoreFrame",     bone: "UpperTorso", shape: "octa",     pos: [0, 3.88, -0.62],  size: [0.44, 0.44, 0.14], color: "#94a3b8", metalness: 0.55, roughness: 0.28 },
      { id: "p_core_gem", name: "CoreGem",       bone: "UpperTorso", shape: "octa",     pos: [0, 3.88, -0.66],  size: [0.28, 0.28, 0.14], color: "#38bdf8", emissive: "#38bdf8", roughness: 0.15 },
      { id: "p_collar",   name: "HoodCollar",    bone: "UpperTorso", shape: "bevelBox", pos: [0, 4.35, 0.08],   size: [1.38, 0.26, 0.92], color: "#0f172a", roughness: 0.6 },
      { id: "p_back",     name: "TechPack",      bone: "UpperTorso", shape: "bevelBox", pos: [0, 3.76, 0.66],   size: [1.18, 0.92, 0.36], color: "#334155", roughness: 0.4, metalness: 0.3 },
      { id: "p_back_led", name: "PackCore",      bone: "UpperTorso", shape: "bevelBox", pos: [0, 3.82, 0.85],   size: [0.56, 0.2, 0.08],  color: "#38bdf8", emissive: "#0284c7", roughness: 0.2 },

      // Sculpted Head + Expressive Eyes + Layered Hair Silhouette
      { id: "p_head",     name: "Head",          bone: "Head", shape: "roundedBox", pos: [0, 4.98, 0],     size: [1.18, 1.16, 1.18], color: "#f6c99e", roughness: 0.52 },
      { id: "p_eye_l",    name: "Eye_L",         bone: "Head", shape: "bevelBox",   pos: [-0.24, 5.04, -0.58], size: [0.16, 0.2, 0.08], color: "#0f172a", roughness: 0.15 },
      { id: "p_eye_r",    name: "Eye_R",         bone: "Head", shape: "bevelBox",   pos: [0.24, 5.04, -0.58],  size: [0.16, 0.2, 0.08], color: "#0f172a", roughness: 0.15 },
      { id: "p_eye_gl",   name: "EyeGlow_L",     bone: "Head", shape: "box",        pos: [-0.22, 5.08, -0.61], size: [0.06, 0.06, 0.04], color: "#ffffff", emissive: "#e0f2fe" },
      { id: "p_eye_gr",   name: "EyeGlow_R",     bone: "Head", shape: "box",        pos: [0.26, 5.08, -0.61],  size: [0.06, 0.06, 0.04], color: "#ffffff", emissive: "#e0f2fe" },
      { id: "p_brow_l",   name: "Brow_L",        bone: "Head", shape: "box",        pos: [-0.24, 5.2, -0.58],  rot: [0, 0, -8], size: [0.24, 0.06, 0.07], color: "#1e1b4b" },
      { id: "p_brow_r",   name: "Brow_R",        bone: "Head", shape: "box",        pos: [0.24, 5.2, -0.58],   rot: [0, 0, 8],  size: [0.24, 0.06, 0.07], color: "#1e1b4b" },
      { id: "p_hair_cap", name: "HairScalp",     bone: "Head", shape: "bevelBox",   pos: [0, 5.44, 0.06],      size: [1.3, 0.42, 1.32],  color: "#1e293b", flatShading: true },
      { id: "p_hair_bk",  name: "HairBack",      bone: "Head", shape: "bevelBox",   pos: [0, 5.06, 0.52],      size: [1.26, 0.86, 0.34], color: "#0f172a", flatShading: true },
      { id: "p_hair_sp1", name: "HairFringe_C",  bone: "Head", shape: "wedge",      pos: [-0.14, 5.56, -0.54], rot: [12, 180, 6],  size: [0.46, 0.34, 0.56], color: "#1e293b", flatShading: true },
      { id: "p_hair_sp2", name: "HairFringe_R",  bone: "Head", shape: "wedge",      pos: [0.34, 5.52, -0.44],  rot: [16, 165, -14],size: [0.42, 0.3, 0.52],  color: "#334155", flatShading: true },
      { id: "p_hair_sp3", name: "HairCrest",     bone: "Head", shape: "wedge",      pos: [0.05, 5.74, 0.14],   rot: [-18, 0, -8],  size: [0.58, 0.38, 0.72], color: "#334155", flatShading: true },

      // Left Arm + Pauldron + Gauntlet
      { id: "p_lua",      name: "LeftUpperArm",  bone: "LeftUpperArm", shape: "bevelBox", pos: [-1.46, 3.72, 0],   size: [0.82, 0.94, 0.82], color: "#334155", roughness: 0.48 },
      { id: "p_pld_l",    name: "Pauldron_L",    bone: "LeftUpperArm", shape: "wedge",    pos: [-1.54, 4.18, 0],   rot: [0, -90, 12], size: [0.96, 0.36, 0.96], color: "#1d4ed8", metalness: 0.25, roughness: 0.35, flatShading: true },
      { id: "p_lla",      name: "LeftLowerArm",  bone: "LeftLowerArm", shape: "bevelBox", pos: [-1.46, 2.86, 0],   size: [0.76, 0.84, 0.76], color: "#1e293b", roughness: 0.42 },
      { id: "p_cuff_l",   name: "Gauntlet_L",    bone: "LeftLowerArm", shape: "bevelBox", pos: [-1.46, 2.66, 0],   size: [0.84, 0.22, 0.84], color: "#38bdf8", emissive: "#0369a1", roughness: 0.25 },
      { id: "p_lh",       name: "LeftHand",      bone: "LeftHand",     shape: "bevelBox", pos: [-1.46, 2.26, 0],   size: [0.68, 0.38, 0.68], color: "#0f172a", roughness: 0.55 },

      // Right Arm + Pauldron + Gauntlet
      { id: "p_rua",      name: "RightUpperArm", bone: "RightUpperArm", shape: "bevelBox", pos: [1.46, 3.72, 0],   size: [0.82, 0.94, 0.82], color: "#334155", roughness: 0.48 },
      { id: "p_pld_r",    name: "Pauldron_R",    bone: "RightUpperArm", shape: "wedge",    pos: [1.54, 4.18, 0],   rot: [0, 90, -12], size: [0.96, 0.36, 0.96], color: "#1d4ed8", metalness: 0.25, roughness: 0.35, flatShading: true },
      { id: "p_rla",      name: "RightLowerArm", bone: "RightLowerArm", shape: "bevelBox", pos: [1.46, 2.86, 0],   size: [0.76, 0.84, 0.76], color: "#1e293b", roughness: 0.42 },
      { id: "p_cuff_r",   name: "Gauntlet_R",    bone: "RightLowerArm", shape: "bevelBox", pos: [1.46, 2.66, 0],   size: [0.84, 0.22, 0.84], color: "#38bdf8", emissive: "#0369a1", roughness: 0.25 },
      { id: "p_rh",       name: "RightHand",     bone: "RightHand",     shape: "bevelBox", pos: [1.46, 2.26, 0],   size: [0.68, 0.38, 0.68], color: "#0f172a", roughness: 0.55 },

      // Legs + Knee Guards + Armored Boots
      { id: "p_lul",      name: "LeftUpperLeg",  bone: "LeftUpperLeg", shape: "bevelBox", pos: [-0.52, 1.88, 0],      size: [0.88, 1.1, 0.88],  color: "#1e293b", roughness: 0.55 },
      { id: "p_lll",      name: "LeftLowerLeg",  bone: "LeftLowerLeg", shape: "bevelBox", pos: [-0.52, 0.86, 0],      size: [0.82, 1.0, 0.82],  color: "#334155", roughness: 0.46 },
      { id: "p_knee_l",   name: "KneeGuard_L",   bone: "LeftLowerLeg", shape: "bevelBox", pos: [-0.52, 1.24, -0.42],  size: [0.56, 0.36, 0.16], color: "#2563eb", metalness: 0.22 },
      { id: "p_lf",       name: "LeftFoot",      bone: "LeftFoot",     shape: "bevelBox", pos: [-0.52, 0.19, -0.1],   size: [0.86, 0.36, 1.12], color: "#0f172a", roughness: 0.48 },
      { id: "p_sole_l",   name: "BootTrim_L",    bone: "LeftFoot",     shape: "box",      pos: [-0.52, 0.05, -0.12],  size: [0.88, 0.09, 1.14], color: "#38bdf8", roughness: 0.35 },

      { id: "p_rul",      name: "RightUpperLeg", bone: "RightUpperLeg", shape: "bevelBox", pos: [0.52, 1.88, 0],      size: [0.88, 1.1, 0.88],  color: "#1e293b", roughness: 0.55 },
      { id: "p_rll",      name: "RightLowerLeg", bone: "RightLowerLeg", shape: "bevelBox", pos: [0.52, 0.86, 0],      size: [0.82, 1.0, 0.82],  color: "#334155", roughness: 0.46 },
      { id: "p_knee_r",   name: "KneeGuard_R",   bone: "RightLowerLeg", shape: "bevelBox", pos: [0.52, 1.24, -0.42],  size: [0.56, 0.36, 0.16], color: "#2563eb", metalness: 0.22 },
      { id: "p_rf",       name: "RightFoot",     bone: "RightFoot",     shape: "bevelBox", pos: [0.52, 0.19, -0.1],   size: [0.86, 0.36, 1.12], color: "#0f172a", roughness: 0.48 },
      { id: "p_sole_r",   name: "BootTrim_R",    bone: "RightFoot",     shape: "box",      pos: [0.52, 0.05, -0.12],  size: [0.88, 0.09, 1.14], color: "#38bdf8", roughness: 0.35 }
    ];
    return { rigType: "R15", name: "R15_Hero", bones, parts };
  }

  function createR6Template() {
    const bones = [
      { name: "HumanoidRootPart", parent: null,               head: [0, 3.0, 0],   tail: [0, 3.7, 0],   role: "root" },
      { name: "Torso",            parent: "HumanoidRootPart", head: [0, 3.0, 0],   tail: [0, 4.1, 0],   role: "torso" },
      { name: "Head",             parent: "Torso",            head: [0, 4.1, 0],   tail: [0, 5.2, 0],   role: "head" },
      { name: "Left Arm",         parent: "Torso",            head: [-1.5, 3.8, 0],tail: [-1.5, 2.0, 0],role: "arm_l" },
      { name: "Right Arm",        parent: "Torso",            head: [1.5, 3.8, 0], tail: [1.5, 2.0, 0], role: "arm_r" },
      { name: "Left Leg",         parent: "Torso",            head: [-0.5, 2.0, 0],tail: [-0.5, 0.0, 0],role: "leg_l" },
      { name: "Right Leg",        parent: "Torso",            head: [0.5, 2.0, 0], tail: [0.5, 0.0, 0], role: "leg_r" }
    ];
    const parts = [
      { id: "p_hrp",    name: "HumanoidRootPart", bone: "HumanoidRootPart", shape: "box", pos: [0, 3.0, 0], size: [1.95, 1.95, 0.95], color: "#4f46e5", opacity: 0.06 },
      { id: "p_torso",  name: "Torso",      bone: "Torso", shape: "bevelBox", pos: [0, 3.0, 0],     size: [2.0, 2.0, 1.0],   color: "#2563eb", roughness: 0.48 },
      { id: "p_stripe", name: "JacketTrim", bone: "Torso", shape: "box",      pos: [0, 3.0, -0.51], size: [0.34, 1.92, 0.04],color: "#f8fafc", roughness: 0.5 },
      { id: "p_scarf",  name: "Scarf",      bone: "Torso", shape: "bevelBox", pos: [0, 3.96, -0.02],size: [1.52, 0.28, 1.12],color: "#ef4444", roughness: 0.65 },
      { id: "p_pack",   name: "Backpack",   bone: "Torso", shape: "bevelBox", pos: [0, 3.05, 0.66], size: [1.34, 1.38, 0.42],color: "#334155", roughness: 0.55 },

      { id: "p_head",   name: "Head",       bone: "Head",  shape: "roundedBox", pos: [0, 4.6, 0],       size: [1.22, 1.2, 1.22], color: "#f6c99e", roughness: 0.5 },
      { id: "p_eye_l",  name: "Eye_L",      bone: "Head",  shape: "box",        pos: [-0.24, 4.68, -0.6],size: [0.15, 0.22, 0.06],color: "#0f172a" },
      { id: "p_eye_r",  name: "Eye_R",      bone: "Head",  shape: "box",        pos: [0.24, 4.68, -0.6], size: [0.15, 0.22, 0.06],color: "#0f172a" },
      { id: "p_smile",  name: "Smile",      bone: "Head",  shape: "box",        pos: [0, 4.38, -0.6],    size: [0.34, 0.06, 0.05],color: "#1e293b" },
      { id: "p_cap",    name: "CapCrown",   bone: "Head",  shape: "bevelBox",   pos: [0, 5.14, 0.02],    size: [1.32, 0.44, 1.34],color: "#dc2626", roughness: 0.52 },
      { id: "p_brim",   name: "CapBrim",    bone: "Head",  shape: "bevelBox",   pos: [0, 4.98, -0.82],   rot: [8, 0, 0], size: [1.24, 0.1, 0.58], color: "#b91c1c", roughness: 0.48 },

      { id: "p_la",     name: "Left Arm",   bone: "Left Arm",  shape: "bevelBox", pos: [-1.5, 3.0, 0], size: [0.98, 1.98, 0.98], color: "#f6c99e", roughness: 0.52 },
      { id: "p_la_slv", name: "Sleeve_L",   bone: "Left Arm",  shape: "bevelBox", pos: [-1.5, 3.45, 0],size: [1.04, 1.12, 1.04], color: "#1d4ed8", roughness: 0.48 },
      { id: "p_ra",     name: "Right Arm",  bone: "Right Arm", shape: "bevelBox", pos: [1.5, 3.0, 0],  size: [0.98, 1.98, 0.98], color: "#f6c99e", roughness: 0.52 },
      { id: "p_ra_slv", name: "Sleeve_R",   bone: "Right Arm", shape: "bevelBox", pos: [1.5, 3.45, 0], size: [1.04, 1.12, 1.04], color: "#1d4ed8", roughness: 0.48 },

      { id: "p_ll",     name: "Left Leg",   bone: "Left Leg",  shape: "bevelBox", pos: [-0.5, 1.0, 0], size: [0.98, 1.98, 0.98], color: "#1e293b", roughness: 0.56 },
      { id: "p_ll_sh",  name: "Shoe_L",     bone: "Left Leg",  shape: "bevelBox", pos: [-0.5, 0.18, -0.08], size: [1.02, 0.36, 1.16], color: "#f8fafc", roughness: 0.45 },
      { id: "p_rl",     name: "Right Leg",  bone: "Right Leg", shape: "bevelBox", pos: [0.5, 1.0, 0],  size: [0.98, 1.98, 0.98], color: "#1e293b", roughness: 0.56 },
      { id: "p_rl_sh",  name: "Shoe_R",     bone: "Right Leg", shape: "bevelBox", pos: [0.5, 0.18, -0.08],  size: [1.02, 0.36, 1.16], color: "#f8fafc", roughness: 0.45 }
    ];
    return { rigType: "R6", name: "R6_Bloxxer", bones, parts };
  }

  // Exact 3D joint-to-joint segment builder: guarantees zero inverted Euler signs or detached parts!
  function segPart(id, name, bone, a, b, radBot, radTop, sides, color, extra) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.max(0.05, Math.hypot(dx, dy, dz));
    const dir = [dx / len, dy / len, dz / len];
    const rot = mat3ToEulerXYZDeg(mat3FromTo([0, 1, 0], dir));
    const pos = [r4((a[0] + b[0]) * 0.5), r4((a[1] + b[1]) * 0.5), r4((a[2] + b[2]) * 0.5)];
    const rB = Math.max(0.02, radBot);
    const rT = Math.max(0.0, radTop);
    const isPyramid = rT <= 0.005;
    return Object.assign({
      id,
      name,
      bone,
      shape: isPyramid ? "pyramid" : "taper",
      pos,
      rot: [r4(rot[0]), r4(rot[1]), r4(rot[2])],
      size: [r4(rB * 2), r4(len), r4(rB * 2)],
      topScale: isPyramid ? 0 : r4(rT / rB),
      sides: sides || 6,
      color,
      flatShading: true
    }, extra || {});
  }

  function createQuadrupedTemplate() {
    const bones = [
      { name: "HumanoidRootPart", parent: null,               head: [0, 1.65, 0],       tail: [0, 2.25, 0],       role: "root" },
      { name: "Body",             parent: "HumanoidRootPart", head: [0, 1.72, 0.12],    tail: [0, 1.92, -1.18],   role: "torso" },
      { name: "Neck",             parent: "Body",             head: [0, 1.98, -1.04],   tail: [0, 2.66, -1.56],   role: "neck" },
      { name: "Head",             parent: "Neck",             head: [0, 2.66, -1.56],   tail: [0, 2.64, -2.85],   role: "head" },
      { name: "Jaw",              parent: "Head",             head: [0, 2.38, -1.86],   tail: [0, 2.34, -2.74],   role: "jaw" },
      { name: "Tail_1",           parent: "Body",             head: [0, 1.88, 1.18],    tail: [0, 2.28, 2.14],    role: "tail_1" },
      { name: "Tail_2",           parent: "Tail_1",           head: [0, 2.28, 2.14],    tail: [0, 2.68, 3.05],    role: "tail_2" },
      { name: "FrontLeg_L",       parent: "Body",             head: [-0.62, 1.52, -0.88], tail: [-0.62, 0.0, -0.92], role: "front_leg_l" },
      { name: "FrontLeg_R",       parent: "Body",             head: [0.62, 1.52, -0.88],  tail: [0.62, 0.0, -0.92],  role: "front_leg_r" },
      { name: "HindLeg_L",        parent: "Body",             head: [-0.64, 1.54, 0.88],  tail: [-0.64, 0.0, 0.88],  role: "hind_leg_l" },
      { name: "HindLeg_R",        parent: "Body",             head: [0.64, 1.54, 0.88],   tail: [0.64, 0.0, 0.88],   role: "hind_leg_r" }
    ];

    const parts = [
      { id: "q_hrp", name: "HumanoidRootPart", bone: "HumanoidRootPart", shape: "box", pos: [0, 1.65, 0], size: [1.5, 1.1, 2.2], color: "#4f46e5", opacity: 0.05 },

      // Sculpted 8-Sided Faceted Wolf Torso (deep chest -> tucked waist -> muscular haunches)
      {
        id: "q_torso_loft", name: "Body", bone: "Body", shape: "loft",
        pos: [0, 1.82, 0.02], size: [1.56, 1.44, 2.48], color: "#475569", flatShading: true, roughness: 0.62,
        loftSides: 8,
        loftStations: [
          { z: -1.22, y: 0.08, rx: 0.48, ry: 0.46 },
          { z: -0.78, y: 0.06, rx: 0.78, ry: 0.72 },
          { z: -0.22, y: 0.02, rx: 0.66, ry: 0.64 },
          { z:  0.34, y: 0.04, rx: 0.54, ry: 0.52 },
          { z:  0.88, y: 0.02, rx: 0.66, ry: 0.60 },
          { z:  1.24, y: -0.02, rx: 0.42, ry: 0.40 }
        ]
      },
      // Frost-white sculpted belly & chest undercoat
      {
        id: "q_belly_loft", name: "BellyFur", bone: "Body", shape: "loft",
        pos: [0, 1.36, -0.08], size: [0.96, 0.44, 1.98], color: "#e2e8f0", flatShading: true, roughness: 0.72,
        loftSides: 6,
        loftStations: [
          { z: -1.04, y: 0.24, rx: 0.42, ry: 0.26 },
          { z: -0.52, y: 0.04, rx: 0.52, ry: 0.26 },
          { z:  0.22, y: 0.06, rx: 0.36, ry: 0.20 },
          { z:  0.86, y: 0.14, rx: 0.28, ry: 0.16 }
        ]
      },
      // Swept-back dorsal shoulder fur tufts
      segPart("q_back1", "BackTuft_1", "Body", [0, 2.44, -0.82], [0, 2.74, -0.18], 0.36, 0.0, 4, "#64748b"),
      segPart("q_back2", "BackTuft_2", "Body", [0, 2.34, -0.14], [0, 2.54, 0.44], 0.28, 0.0, 4, "#334155"),

      // Sculpted Lupine Neck + Swept-Back Frost Mane Ruff
      segPart("q_neck", "Neck", "Neck", [0, 1.92, -0.96], [0, 2.68, -1.56], 0.56, 0.42, 8, "#334155"),
      segPart("q_mane_c", "ManeBib", "Neck", [0, 2.34, -1.46], [0, 1.54, -1.26], 0.54, 0.0, 5, "#f1f5f9"),
      segPart("q_mane_l", "ManeSweep_L", "Neck", [-0.34, 2.36, -1.34], [-0.88, 1.92, -0.82], 0.36, 0.0, 4, "#e2e8f0"),
      segPart("q_mane_r", "ManeSweep_R", "Neck", [0.34, 2.36, -1.34],  [0.88, 1.92, -0.82],  0.36, 0.0, 4, "#e2e8f0"),
      segPart("q_mane_t", "ManeCrest", "Neck", [0, 2.56, -1.32], [0, 2.86, -0.78], 0.36, 0.0, 4, "#cbd5e1"),

      // Sculpted Multi-Station Faceted Wolf Skull & Snout
      {
        id: "q_skull_loft", name: "Head", bone: "Head", shape: "loft",
        pos: [0, 2.72, -2.12], size: [1.06, 0.84, 1.52], color: "#64748b", flatShading: true, roughness: 0.56,
        loftSides: 8,
        loftStations: [
          { z:  0.66, y: 0.04, rx: 0.44, ry: 0.40 },
          { z:  0.22, y: 0.08, rx: 0.54, ry: 0.44 },
          { z: -0.18, y: 0.02, rx: 0.36, ry: 0.30 },
          { z: -0.58, y: -0.06, rx: 0.24, ry: 0.20 },
          { z: -0.84, y: -0.08, rx: 0.14, ry: 0.12 }
        ]
      },
      // Frost-white upper muzzle & cheek highlights
      segPart("q_muzzle_f", "MuzzleFur", "Head", [0, 2.56, -2.26], [0, 2.58, -2.92], 0.26, 0.14, 6, "#e2e8f0"),
      { id: "q_nose",   name: "Nose",        bone: "Head", shape: "octa", pos: [0, 2.66, -2.98], size: [0.22, 0.16, 0.18], color: "#0f172a", roughness: 0.22, flatShading: true },
      { id: "q_sock_l", name: "Socket_L",    bone: "Head", shape: "bevelBox", pos: [-0.36, 2.84, -2.24], rot: [0, 22, 0], size: [0.18, 0.20, 0.28], color: "#0f172a" },
      { id: "q_sock_r", name: "Socket_R",    bone: "Head", shape: "bevelBox", pos: [0.36, 2.84, -2.24],  rot: [0, -22, 0], size: [0.18, 0.20, 0.28], color: "#0f172a" },
      { id: "q_eye_l",  name: "Eye_L",       bone: "Head", shape: "octa", pos: [-0.40, 2.84, -2.30], rot: [0, 24, -8], size: [0.13, 0.13, 0.22], color: "#38bdf8", emissive: "#0ea5e9", roughness: 0.12 },
      { id: "q_eye_r",  name: "Eye_R",       bone: "Head", shape: "octa", pos: [0.40, 2.84, -2.30],  rot: [0, -24, 8], size: [0.13, 0.13, 0.22], color: "#38bdf8", emissive: "#0ea5e9", roughness: 0.12 },
      { id: "q_gem",    name: "ForeheadGem", bone: "Head", shape: "octa", pos: [0, 3.12, -2.14], size: [0.16, 0.22, 0.12], color: "#38bdf8", emissive: "#0ea5e9", roughness: 0.15 },

      // Upright Sculpted Wolf Ears + Swept-Back Cheek Fur Tufts (mathematically joint-anchored!)
      segPart("q_ear_l",  "EarOuter_L", "Head", [-0.34, 3.04, -1.78], [-0.52, 3.74, -1.86], 0.22, 0.0, 4, "#334155"),
      segPart("q_ear_li", "EarInner_L", "Head", [-0.34, 3.06, -1.86], [-0.48, 3.56, -1.92], 0.13, 0.0, 4, "#cbd5e1"),
      segPart("q_ear_r",  "EarOuter_R", "Head", [0.34, 3.04, -1.78],  [0.52, 3.74, -1.86],  0.22, 0.0, 4, "#334155"),
      segPart("q_ear_ri", "EarInner_R", "Head", [0.34, 3.06, -1.86],  [0.48, 3.56, -1.92],  0.13, 0.0, 4, "#cbd5e1"),
      segPart("q_chk_l",  "CheekTuft_L", "Head", [-0.44, 2.58, -1.98], [-0.84, 2.48, -1.52], 0.22, 0.0, 4, "#f1f5f9"),
      segPart("q_chk_r",  "CheekTuft_R", "Head", [0.44, 2.58, -1.98],  [0.84, 2.48, -1.52],  0.22, 0.0, 4, "#f1f5f9"),

      // Hinged Lower Jaw + Canine Fangs
      segPart("q_jaw",    "Jaw",    "Jaw",  [0, 2.42, -1.92], [0, 2.38, -2.84], 0.26, 0.14, 6, "#cbd5e1"),
      segPart("q_fang_l", "Fang_L", "Head", [-0.17, 2.50, -2.70], [-0.17, 2.30, -2.72], 0.05, 0.0, 4, "#f8fafc"),
      segPart("q_fang_r", "Fang_R", "Head", [0.17, 2.50, -2.70],  [0.17, 2.30, -2.72],  0.05, 0.0, 4, "#f8fafc"),

      // Lush Arched Faceted Bushy Wolf Tail (smooth seamless taper)
      segPart("q_t1", "Tail_1", "Tail_1", [0, 1.88, 1.12], [0, 2.30, 2.14], 0.25, 0.31, 6, "#475569"),
      segPart("q_t2", "Tail_2", "Tail_2", [0, 2.26, 2.06], [0, 2.74, 3.10], 0.31, 0.0, 6, "#f1f5f9"),

      // Athletic Canine Front Legs (shoulder -> elbow -> ankle -> paw -> claws)
      segPart("q_fll_u", "FrontLeg_L",  "FrontLeg_L", [-0.62, 1.62, -0.82], [-0.62, 0.88, -0.94], 0.29, 0.21, 6, "#475569"),
      segPart("q_fll_l", "FrontShin_L", "FrontLeg_L", [-0.62, 0.92, -0.94], [-0.62, 0.18, -0.98], 0.20, 0.15, 6, "#cbd5e1"),
      { id: "q_fll_p", name: "FrontPaw_L", bone: "FrontLeg_L", shape: "bevelBox", pos: [-0.62, 0.13, -1.08], size: [0.40, 0.24, 0.56], color: "#f1f5f9", flatShading: true },
      segPart("q_fll_c", "FrontClaw_L", "FrontLeg_L", [-0.62, 0.10, -1.32], [-0.62, 0.06, -1.52], 0.12, 0.0, 4, "#0f172a"),

      segPart("q_flr_u", "FrontLeg_R",  "FrontLeg_R", [0.62, 1.62, -0.82], [0.62, 0.88, -0.94], 0.29, 0.21, 6, "#475569"),
      segPart("q_flr_l", "FrontShin_R", "FrontLeg_R", [0.62, 0.92, -0.94], [0.62, 0.18, -0.98], 0.20, 0.15, 6, "#cbd5e1"),
      { id: "q_flr_p", name: "FrontPaw_R", bone: "FrontLeg_R", shape: "bevelBox", pos: [0.62, 0.13, -1.08], size: [0.40, 0.24, 0.56], color: "#f1f5f9", flatShading: true },
      segPart("q_flr_c", "FrontClaw_R", "FrontLeg_R", [0.62, 0.10, -1.32], [0.62, 0.06, -1.52], 0.12, 0.0, 4, "#0f172a"),

      // Digitigrade Zigzag Hind Legs (hip -> stifle/knee -> hock -> paw)
      segPart("q_hll_u", "HindLeg_L",  "HindLeg_L", [-0.64, 1.64, 0.82], [-0.64, 0.96, 0.58], 0.34, 0.23, 6, "#334155"),
      segPart("q_hll_m", "HindHock_L", "HindLeg_L", [-0.64, 1.00, 0.58], [-0.64, 0.52, 1.06], 0.22, 0.17, 6, "#64748b"),
      segPart("q_hll_l", "HindShin_L", "HindLeg_L", [-0.64, 0.54, 1.06], [-0.64, 0.16, 0.92], 0.17, 0.14, 6, "#cbd5e1"),
      { id: "q_hll_p", name: "HindPaw_L", bone: "HindLeg_L", shape: "bevelBox", pos: [-0.64, 0.13, 0.78], size: [0.42, 0.24, 0.58], color: "#f1f5f9", flatShading: true },

      segPart("q_hlr_u", "HindLeg_R",  "HindLeg_R", [0.64, 1.64, 0.82], [0.64, 0.96, 0.58], 0.34, 0.23, 6, "#334155"),
      segPart("q_hlr_m", "HindHock_R", "HindLeg_R", [0.64, 1.00, 0.58], [0.64, 0.52, 1.06], 0.22, 0.17, 6, "#64748b"),
      segPart("q_hlr_l", "HindShin_R", "HindLeg_R", [0.64, 0.54, 1.06], [0.64, 0.16, 0.92], 0.17, 0.14, 6, "#cbd5e1"),
      { id: "q_hlr_p", name: "HindPaw_R", bone: "HindLeg_R", shape: "bevelBox", pos: [0.64, 0.13, 0.78], size: [0.42, 0.24, 0.58], color: "#f1f5f9", flatShading: true }
    ];
    return { rigType: "Quadruped", name: "Frost_Wolf", bones, parts };
  }

  function createDragonTemplate() {
    // Shared exact 3D wing landmarks (mirrored cleanly across X so spars, fingers & bat membranes meet with 0mm gaps!)
    const wingPts = (s) => ({
      shoulder: [s * 0.82, 2.82, -0.58],
      elbow:    [s * 1.92, 2.94,  0.14],
      wrist:    [s * 3.12, 3.88, -0.44],
      flank:    [s * 0.68, 2.12,  1.06],
      midInner: [s * 2.28, 2.24,  1.52],
      tip1:     [s * 5.95, 4.42,  0.22],
      tip2:     [s * 5.18, 3.22,  1.42],
      tip3:     [s * 3.82, 2.38,  1.86],
      sc12:     [s * 4.88, 3.68,  0.76],
      sc23:     [s * 4.18, 2.74,  1.46],
      clawTip:  [s * 3.30, 4.44, -0.78]
    });
    const wL = wingPts(-1);
    const wR = wingPts(1);

    const bones = [
      { name: "HumanoidRootPart", parent: null,               head: [0, 2.25, 0],        tail: [0, 2.95, 0],          role: "root" },
      { name: "Torso",            parent: "HumanoidRootPart", head: [0, 2.25, 0.15],     tail: [0, 2.48, -1.42],      role: "torso" },
      { name: "Neck_1",           parent: "Torso",            head: [0, 2.52, -1.24],    tail: [0, 3.64, -2.04],      role: "neck" },
      { name: "Head",             parent: "Neck_1",           head: [0, 3.64, -2.04],    tail: [0, 3.66, -3.56],      role: "head" },
      { name: "Jaw",              parent: "Head",             head: [0, 3.34, -2.26],    tail: [0, 3.26, -3.44],      role: "jaw" },
      { name: "Wing_L_Inner",     parent: "Torso",            head: [...wL.shoulder],    tail: [...wL.wrist],         role: "wing_l" },
      { name: "Wing_L_Outer",     parent: "Wing_L_Inner",     head: [...wL.wrist],       tail: [...wL.tip1],          role: "wing_l_tip" },
      { name: "Wing_R_Inner",     parent: "Torso",            head: [...wR.shoulder],    tail: [...wR.wrist],         role: "wing_r" },
      { name: "Wing_R_Outer",     parent: "Wing_R_Inner",     head: [...wR.wrist],       tail: [...wR.tip1],          role: "wing_r_tip" },
      { name: "Tail_1",           parent: "Torso",            head: [0, 2.14, 1.38],     tail: [0, 1.98, 2.92],       role: "tail_1" },
      { name: "Tail_2",           parent: "Tail_1",           head: [0, 1.98, 2.92],     tail: [0, 1.96, 4.55],       role: "tail_2" },
      { name: "FrontLeg_L",       parent: "Torso",            head: [-0.88, 1.85, -0.96],tail: [-0.88, 0.0, -1.04],   role: "front_leg_l" },
      { name: "FrontLeg_R",       parent: "Torso",            head: [0.88, 1.85, -0.96], tail: [0.88, 0.0, -1.04],    role: "front_leg_r" },
      { name: "HindLeg_L",        parent: "Torso",            head: [-0.90, 1.86, 0.96], tail: [-0.90, 0.0, 0.96],    role: "hind_leg_l" },
      { name: "HindLeg_R",        parent: "Torso",            head: [0.90, 1.86, 0.96],  tail: [0.90, 0.0, 0.96],     role: "hind_leg_r" }
    ];

    function buildWingParts(sideTag, s, w) {
      const innerBone = `Wing_${sideTag}_Inner`;
      const outerBone = `Wing_${sideTag}_Outer`;
      // Convert world points into local coordinates centered at membrane centroid for clean polyFan geometry
      const makeMembrane = (id, name, bone, worldVerts, faces, color) => {
        let cx = 0, cy = 0, cz = 0;
        let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        for (const v of worldVerts) {
          cx += v[0]; cy += v[1]; cz += v[2];
          minX = Math.min(minX, v[0]); minY = Math.min(minY, v[1]); minZ = Math.min(minZ, v[2]);
          maxX = Math.max(maxX, v[0]); maxY = Math.max(maxY, v[1]); maxZ = Math.max(maxZ, v[2]);
        }
        cx /= worldVerts.length; cy /= worldVerts.length; cz /= worldVerts.length;
        const localVerts = worldVerts.map((v) => [r4(v[0] - cx), r4(v[1] - cy), r4(v[2] - cz)]);
        return {
          id, name, bone,
          shape: "polyFan",
          pos: [r4(cx), r4(cy), r4(cz)],
          size: [r4(Math.max(0.12, maxX - minX)), r4(Math.max(0.08, maxY - minY)), r4(Math.max(0.12, maxZ - minZ))],
          verts: localVerts,
          faces,
          color,
          emissive: "#5c1d08",
          opacity: 0.90,
          doubleSided: true,
          flatShading: true,
          roughness: 0.42
        };
      };

      // Slight upward camber midpoint for organic bat-wing curve
      const innerMidArch = [
        (w.shoulder[0] + w.wrist[0] + w.midInner[0] + w.flank[0]) * 0.25,
        (w.shoulder[1] + w.wrist[1] + w.midInner[1] + w.flank[1]) * 0.25 + 0.14,
        (w.shoulder[2] + w.wrist[2] + w.midInner[2] + w.flank[2]) * 0.25
      ];
      return [
        // Inner Wing Bone Spars (shoulder -> elbow -> wrist) + Wrist Thumb Claw
        segPart(`d_w${sideTag}_arm1`, `WingArm_${sideTag}`,   innerBone, w.shoulder, w.elbow,   0.20, 0.15, 6, "#6e1414"),
        segPart(`d_w${sideTag}_arm2`, `WingFore_${sideTag}`,  innerBone, w.elbow,    w.wrist,   0.16, 0.13, 6, "#7f1d1d"),
        segPart(`d_w${sideTag}_claw`, `WingClaw_${sideTag}`,  innerBone, w.wrist,    w.clawTip, 0.11, 0.0,  5, "#f5ebd6"),
        // Stretched Inner Wing Membrane (anchored directly on shoulder, elbow, wrist, midInner, flank)
        makeMembrane(
          `d_w${sideTag}_mem1`, `WingMemInner_${sideTag}`, innerBone,
          [w.shoulder, w.elbow, w.wrist, w.midInner, w.flank, innerMidArch],
          [[0, 1, 5], [1, 2, 5], [2, 3, 5], [3, 4, 5], [4, 0, 5]],
          "#ea580c"
        ),
        // Outer Wing 3 Radiating Bat-Finger Spars (ALL start at EXACT wrist coordinate!)
        segPart(`d_w${sideTag}_f1`, `WingFinger1_${sideTag}`, outerBone, w.wrist, w.tip1, 0.13, 0.04, 6, "#6e1414"),
        segPart(`d_w${sideTag}_f2`, `WingFinger2_${sideTag}`, outerBone, w.wrist, w.tip2, 0.09, 0.03, 5, "#450a0a"),
        segPart(`d_w${sideTag}_f3`, `WingFinger3_${sideTag}`, outerBone, w.wrist, w.tip3, 0.08, 0.03, 5, "#450a0a"),
        // Stretched Scalloped Outer Bat-Wing Membrane (anchored directly on wrist + all 3 fingers!)
        makeMembrane(
          `d_w${sideTag}_mem2`, `WingMemOuter_${sideTag}`, outerBone,
          [w.wrist, w.tip1, w.sc12, w.tip2, w.sc23, w.tip3, w.midInner],
          [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5], [0, 5, 6]],
          "#f97316"
        )
      ];
    }

    const parts = [
      { id: "d_hrp", name: "HumanoidRootPart", bone: "HumanoidRootPart", shape: "box", pos: [0, 2.25, 0], size: [1.8, 1.3, 2.6], color: "#4f46e5", opacity: 0.05 },

      // Sculpted 8-Sided Faceted Dragon Torso (broad chest -> sleek waist -> muscular hips)
      {
        id: "d_torso_loft", name: "Torso", bone: "Torso", shape: "loft",
        pos: [0, 2.34, 0.02], size: [2.04, 1.82, 2.86], color: "#9b1c1c", flatShading: true, roughness: 0.48,
        loftSides: 8,
        loftStations: [
          { z: -1.42, y: 0.10, rx: 0.66, ry: 0.62 },
          { z: -0.78, y: 0.08, rx: 1.04, ry: 0.90 },
          { z: -0.06, y: 0.00, rx: 0.86, ry: 0.76 },
          { z:  0.62, y: -0.06, rx: 0.68, ry: 0.62 },
          { z:  1.18, y: -0.08, rx: 0.78, ry: 0.68 },
          { z:  1.48, y: -0.14, rx: 0.52, ry: 0.48 }
        ]
      },
      // Armored Gold Underbelly Scales
      {
        id: "d_belly_loft", name: "BellyPlates", bone: "Torso", shape: "loft",
        pos: [0, 1.66, -0.04], size: [1.24, 0.48, 2.26], color: "#d97706", flatShading: true, roughness: 0.36, metalness: 0.18,
        loftSides: 6,
        loftStations: [
          { z: -1.16, y: 0.30, rx: 0.54, ry: 0.24 },
          { z: -0.58, y: 0.04, rx: 0.64, ry: 0.24 },
          { z:  0.22, y: 0.04, rx: 0.48, ry: 0.20 },
          { z:  0.98, y: 0.16, rx: 0.38, ry: 0.16 }
        ]
      },
      { id: "d_gem", name: "ChestGem", bone: "Torso", shape: "octa", pos: [0, 2.18, -1.42], size: [0.34, 0.44, 0.24], color: "#fbbf24", emissive: "#f59e0b", roughness: 0.12 },
      // Swept-back obsidian dorsal spines (mathematically pointing UP & BACK!)
      segPart("d_sp1", "BackSpine_1", "Torso", [0, 3.16, -0.84], [0, 3.84, -0.34], 0.22, 0.0, 4, "#1e1b24"),
      segPart("d_sp2", "BackSpine_2", "Torso", [0, 3.06, -0.06], [0, 3.68,  0.40], 0.20, 0.0, 4, "#1e1b24"),
      segPart("d_sp3", "BackSpine_3", "Torso", [0, 2.88,  0.74], [0, 3.44,  1.16], 0.18, 0.0, 4, "#1e1b24"),

      // Sculpted S-Curved Armored Neck + Gold Throat + Dorsal Neck Spines
      segPart("d_neck",   "Neck_1",      "Neck_1", [0, 2.48, -1.18], [0, 3.68, -2.06], 0.56, 0.44, 8, "#9b1c1c"),
      segPart("d_throat", "ThroatPlate", "Neck_1", [0, 2.28, -1.46], [0, 3.38, -2.26], 0.32, 0.24, 6, "#d97706"),
      segPart("d_nsp1",   "NeckSpine_1", "Neck_1", [0, 2.98, -1.32], [0, 3.46, -0.92], 0.16, 0.0,  4, "#1e1b24"),
      segPart("d_nsp2",   "NeckSpine_2", "Neck_1", [0, 3.46, -1.66], [0, 3.92, -1.26], 0.15, 0.0,  4, "#1e1b24"),

      // Sculpted Faceted Dragon Cranium & Angular Snout
      {
        id: "d_skull_loft", name: "Head", bone: "Head", shape: "loft",
        pos: [0, 3.68, -2.72], size: [1.18, 0.88, 1.84], color: "#b91c1c", flatShading: true, roughness: 0.44,
        loftSides: 8,
        loftStations: [
          { z:  0.84, y: 0.04, rx: 0.50, ry: 0.44 },
          { z:  0.34, y: 0.10, rx: 0.60, ry: 0.48 },
          { z: -0.18, y: 0.02, rx: 0.44, ry: 0.36 },
          { z: -0.68, y: -0.04, rx: 0.32, ry: 0.26 },
          { z: -0.96, y: -0.06, rx: 0.22, ry: 0.18 }
        ]
      },
      // Swept-back Nose Horn + Dark Recessed Eye Sockets + Glowing Amber Slit Eyes
      segPart("d_nhorn", "NoseHorn", "Head", [0, 3.82, -3.48], [0, 4.24, -3.22], 0.11, 0.0, 4, "#f5ebd6"),
      { id: "d_sock_l", name: "Socket_L", bone: "Head", shape: "bevelBox", pos: [-0.44, 3.78, -2.74], rot: [0, 20, 0],  size: [0.18, 0.22, 0.34], color: "#140606" },
      { id: "d_sock_r", name: "Socket_R", bone: "Head", shape: "bevelBox", pos: [0.44, 3.78, -2.74],  rot: [0, -20, 0], size: [0.18, 0.22, 0.34], color: "#140606" },
      { id: "d_eye_l",  name: "Eye_L",    bone: "Head", shape: "octa",     pos: [-0.48, 3.78, -2.80], rot: [0, 22, -8], size: [0.14, 0.14, 0.26], color: "#fbbf24", emissive: "#f59e0b", roughness: 0.1 },
      { id: "d_eye_r",  name: "Eye_R",    bone: "Head", shape: "octa",     pos: [0.48, 3.78, -2.80],  rot: [0, -22, 8], size: [0.14, 0.14, 0.26], color: "#fbbf24", emissive: "#f59e0b", roughness: 0.1 },
      // Curved Swept-Back 5-Sided Ivory Dragon Horns (TRUE curved sweep!)
      {
        id: "d_horn_l", name: "Horn_L", bone: "Head", shape: "sweep",
        pos: [-0.60, 4.38, -1.62], size: [0.76, 1.06, 1.56], color: "#f5ebd6", flatShading: true, roughness: 0.38,
        sweepSides: 5, sweepRStart: 0.17, sweepREnd: 0.02,
        sweepPath: [
          [ 0.26, -0.44, -0.58],
          [ 0.10, -0.06, -0.14],
          [-0.08,  0.22,  0.34],
          [-0.28,  0.46,  0.76]
        ]
      },
      {
        id: "d_horn_r", name: "Horn_R", bone: "Head", shape: "sweep",
        pos: [0.60, 4.38, -1.62], size: [0.76, 1.06, 1.56], color: "#f5ebd6", flatShading: true, roughness: 0.38,
        sweepSides: 5, sweepRStart: 0.17, sweepREnd: 0.02,
        sweepPath: [
          [-0.26, -0.44, -0.58],
          [-0.10, -0.06, -0.14],
          [ 0.08,  0.22,  0.34],
          [ 0.28,  0.46,  0.76]
        ]
      },
      // Swept-back lower cheek horns & downward upper fangs
      segPart("d_chk_l", "CheekHorn_L", "Head", [-0.52, 3.58, -2.26], [-0.94, 3.68, -1.66], 0.12, 0.0, 4, "#6e1414"),
      segPart("d_chk_r", "CheekHorn_R", "Head", [0.52, 3.58, -2.26],  [0.94, 3.68, -1.66],  0.12, 0.0, 4, "#6e1414"),
      segPart("d_fng_l", "UpperFang_L", "Head", [-0.24, 3.44, -3.44], [-0.24, 3.16, -3.46], 0.06, 0.0, 4, "#fefce8"),
      segPart("d_fng_r", "UpperFang_R", "Head", [0.24, 3.44, -3.44],  [0.24, 3.16, -3.46],  0.06, 0.0, 4, "#fefce8"),

      // Hinged Dragon Lower Jaw + Gold Chin Plate
      segPart("d_jaw",  "Jaw",       "Jaw", [0, 3.34, -2.28], [0, 3.24, -3.50], 0.34, 0.20, 6, "#9b1c1c"),
      segPart("d_chin", "ChinPlate", "Jaw", [0, 3.22, -2.38], [0, 3.14, -3.46], 0.24, 0.14, 6, "#d97706"),

      // Articulated Left & Right Bat Wings (mathematically connected!)
      ...buildWingParts("L", -1, wL),
      ...buildWingParts("R",  1, wR),

      // Sculpted Tapered Dragon Tail + Swept Spines + Obsidian Spade Tip
      segPart("d_t1",    "Tail_1",      "Tail_1", [0, 2.16, 1.32], [0, 1.98, 2.96], 0.44, 0.28, 6, "#9b1c1c"),
      segPart("d_t1_sp", "TailSpine_1", "Tail_1", [0, 2.42, 2.08], [0, 2.84, 2.44], 0.14, 0.0,  4, "#1e1b24"),
      segPart("d_t2",    "Tail_2",      "Tail_2", [0, 1.98, 2.88], [0, 1.96, 4.52], 0.28, 0.12, 6, "#b91c1c"),
      { id: "d_t_tip", name: "TailSpade", bone: "Tail_2", shape: "octa", pos: [0, 1.96, 4.72], size: [0.74, 0.20, 0.96], color: "#1e1b24", flatShading: true },

      // Thick 6-Sided Dragon Forelegs & Zigzagged Hind Legs with Ivory Talons
      segPart("d_fll_u", "FrontLeg_L",   "FrontLeg_L", [-0.88, 1.92, -0.92], [-0.88, 1.04, -1.04], 0.36, 0.26, 6, "#9b1c1c"),
      segPart("d_fll_l", "FrontShin_L",  "FrontLeg_L", [-0.88, 1.08, -1.04], [-0.88, 0.22, -1.10], 0.25, 0.20, 6, "#6e1414"),
      { id: "d_fll_p", name: "FrontFoot_L", bone: "FrontLeg_L", shape: "bevelBox", pos: [-0.88, 0.15, -1.22], size: [0.54, 0.28, 0.72], color: "#6e1414", flatShading: true },
      segPart("d_fll_c", "FrontTalon_L", "FrontLeg_L", [-0.88, 0.12, -1.52], [-0.88, 0.05, -1.84], 0.16, 0.0, 4, "#f5ebd6"),

      segPart("d_flr_u", "FrontLeg_R",   "FrontLeg_R", [0.88, 1.92, -0.92], [0.88, 1.04, -1.04], 0.36, 0.26, 6, "#9b1c1c"),
      segPart("d_flr_l", "FrontShin_R",  "FrontLeg_R", [0.88, 1.08, -1.04], [0.88, 0.22, -1.10], 0.25, 0.20, 6, "#6e1414"),
      { id: "d_flr_p", name: "FrontFoot_R", bone: "FrontLeg_R", shape: "bevelBox", pos: [0.88, 0.15, -1.22], size: [0.54, 0.28, 0.72], color: "#6e1414", flatShading: true },
      segPart("d_flr_c", "FrontTalon_R", "FrontLeg_R", [0.88, 0.12, -1.52], [0.88, 0.05, -1.84], 0.16, 0.0, 4, "#f5ebd6"),

      segPart("d_hll_u", "HindLeg_L",   "HindLeg_L", [-0.90, 1.94, 0.88], [-0.90, 1.14, 0.64], 0.42, 0.28, 6, "#9b1c1c"),
      segPart("d_hll_m", "HindHock_L",  "HindLeg_L", [-0.90, 1.18, 0.64], [-0.90, 0.62, 1.18], 0.27, 0.21, 6, "#7f1d1d"),
      segPart("d_hll_l", "HindShin_L",  "HindLeg_L", [-0.90, 0.66, 1.18], [-0.90, 0.20, 0.98], 0.21, 0.18, 6, "#6e1414"),
      { id: "d_hll_p", name: "HindFoot_L", bone: "HindLeg_L", shape: "bevelBox", pos: [-0.90, 0.15, 0.84], size: [0.58, 0.28, 0.74], color: "#6e1414", flatShading: true },
      segPart("d_hll_c", "HindTalon_L", "HindLeg_L", [-0.90, 0.12, 0.50], [-0.90, 0.05, 0.20], 0.16, 0.0, 4, "#f5ebd6"),

      segPart("d_hlr_u", "HindLeg_R",   "HindLeg_R", [0.90, 1.94, 0.88], [0.90, 1.14, 0.64], 0.42, 0.28, 6, "#9b1c1c"),
      segPart("d_hlr_m", "HindHock_R",  "HindLeg_R", [0.90, 1.18, 0.64], [0.90, 0.62, 1.18], 0.27, 0.21, 6, "#7f1d1d"),
      segPart("d_hlr_l", "HindShin_R",  "HindLeg_R", [0.90, 0.66, 1.18], [0.90, 0.20, 0.98], 0.21, 0.18, 6, "#6e1414"),
      { id: "d_hlr_p", name: "HindFoot_R", bone: "HindLeg_R", shape: "bevelBox", pos: [0.90, 0.15, 0.84], size: [0.58, 0.28, 0.74], color: "#6e1414", flatShading: true },
      segPart("d_hlr_c", "HindTalon_R", "HindLeg_R", [0.90, 0.12, 0.50], [0.90, 0.05, 0.20], 0.16, 0.0, 4, "#f5ebd6")
    ];
    return { rigType: "Dragon", name: "Crimson_Dragon", bones, parts };
  }

  function getRigTemplate(kind) {
    const k = String(kind || "R15").toLowerCase();
    if (k === "r6") return createR6Template();
    if (k === "quadruped") return createQuadrupedTemplate();
    if (k === "dragon" || k === "winged") return createDragonTemplate();
    return createR15Template();
  }

  // =========================================================================
  // Auto-Rig Engine: fits an R15 / R6 / Quadruped / Dragon skeleton to ANY
  // set of mesh parts (from 3D Studio import, OBJ import, or custom blocks)
  // and binds every mesh part to its best-matching bone segment.
  // =========================================================================
  function pointToSegDistSq(p, a, b) {
    const vx = b[0] - a[0], vy = b[1] - a[1], vz = b[2] - a[2];
    const wx = p[0] - a[0], wy = p[1] - a[1], wz = p[2] - a[2];
    const lenSq = vx * vx + vy * vy + vz * vz;
    let t = lenSq > 1e-8 ? (wx * vx + wy * vy + wz * vz) / lenSq : 0;
    t = clamp(t, 0, 1);
    const dx = wx - t * vx, dy = wy - t * vy, dz = wz - t * vz;
    return dx * dx + dy * dy + dz * dz;
  }

  function computePartsBounds(parts) {
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (const p of parts) {
      const pos = p.pos || [0, 0, 0];
      const sz = p.size || [1, 1, 1];
      minX = Math.min(minX, pos[0] - sz[0] * 0.5);
      minY = Math.min(minY, pos[1] - sz[1] * 0.5);
      minZ = Math.min(minZ, pos[2] - sz[2] * 0.5);
      maxX = Math.max(maxX, pos[0] + sz[0] * 0.5);
      maxY = Math.max(maxY, pos[1] + sz[1] * 0.5);
      maxZ = Math.max(maxZ, pos[2] + sz[2] * 0.5);
    }
    if (!Number.isFinite(minX)) {
      return { min: [-1, 0, -1], max: [1, 5, 1], size: [2, 5, 2], center: [0, 2.5, 0] };
    }
    const sx = Math.max(0.2, maxX - minX);
    const sy = Math.max(0.2, maxY - minY);
    const sz = Math.max(0.2, maxZ - minZ);
    return {
      min: [minX, minY, minZ],
      max: [maxX, maxY, maxZ],
      size: [sx, sy, sz],
      center: [(minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5]
    };
  }

  function detectAutoRigKind(parts) {
    if (!Array.isArray(parts) || !parts.length) return "R15";
    const names = parts.map((p) => String(p.name || "").toLowerCase()).join(" ");
    if (/wing|dragon|wyvern|bird|bat/.test(names)) return "Dragon";
    if (/tail|snout|muzzle|paw|hindleg|frontleg|dog|cat|wolf|fox|bear|horse/.test(names)) return "Quadruped";
    if (/leftupperarm|rightupperarm|lowertorso|uppertorso|leftfoot|rightfoot/.test(names)) return "R15";
    if (/left arm|right arm|left leg|right leg/.test(names)) return "R6";
    const b = computePartsBounds(parts);
    if (b.size[0] > b.size[1] * 1.45 && b.size[2] > b.size[1] * 0.9) return "Dragon";
    if (b.size[2] > b.size[1] * 0.95) return "Quadruped";
    return "R15";
  }

  function autoRigParts(parts, requestedKind) {
    const cleanParts = (Array.isArray(parts) ? parts : []).map((p, idx) => ({
      id: p.id || ("part_" + idx),
      name: String(p.name || ("Part_" + idx)),
      bone: p.bone || "",
      shape: p.shape || "box",
      pos: [Number(p.pos?.[0]) || 0, Number(p.pos?.[1]) || 0, Number(p.pos?.[2]) || 0],
      rot: Array.isArray(p.rot) ? [Number(p.rot[0]) || 0, Number(p.rot[1]) || 0, Number(p.rot[2]) || 0] : [0, 0, 0],
      size: [Math.max(0.05, Number(p.size?.[0]) || 1), Math.max(0.05, Number(p.size?.[1]) || 1), Math.max(0.05, Number(p.size?.[2]) || 1)],
      color: p.color || "#94a3b8",
      opacity: p.opacity !== undefined ? Number(p.opacity) : 1
    }));

    const kind = (!requestedKind || requestedKind === "auto") ? detectAutoRigKind(cleanParts) : requestedKind;
    const tpl = getRigTemplate(kind);
    const tplBounds = computePartsBounds(tpl.parts);
    const dstBounds = computePartsBounds(cleanParts);

    // Fit template skeleton proportionally onto the imported/current model bounds
    const scaleX = dstBounds.size[0] / tplBounds.size[0];
    const scaleY = dstBounds.size[1] / tplBounds.size[1];
    const scaleZ = dstBounds.size[2] / tplBounds.size[2];

    const mapPt = (pt) => [
      r4(dstBounds.center[0] + (pt[0] - tplBounds.center[0]) * scaleX),
      r4(dstBounds.min[1] + (pt[1] - tplBounds.min[1]) * scaleY),
      r4(dstBounds.center[2] + (pt[2] - tplBounds.center[2]) * scaleZ)
    ];

    const bones = tpl.bones.map((b) => ({
      name: b.name,
      parent: b.parent,
      head: mapPt(b.head),
      tail: mapPt(b.tail),
      role: b.role
    }));

    // Bind parts by exact/fuzzy name match first, then nearest bone segment
    const boneByLower = new Map(bones.map((b) => [b.name.toLowerCase(), b.name]));
    const nonRootBones = bones.filter((b) => b.role !== "root");
    const candidates = nonRootBones.length ? nonRootBones : bones;

    for (const p of cleanParts) {
      const lower = p.name.toLowerCase().trim();
      if (boneByLower.has(lower)) {
        p.bone = boneByLower.get(lower);
        continue;
      }
      // Semantic role hints
      let matched = null;
      if (/humanoidrootpart|^root$/.test(lower)) matched = bones[0].name;
      else if (/wing/.test(lower)) {
        const isL = /left|_l$|l_/.test(lower) || p.pos[0] < dstBounds.center[0];
        const isOuter = /outer|tip|dist/.test(lower);
        matched = bones.find((b) => b.role === (isL ? (isOuter ? "wing_l_tip" : "wing_l") : (isOuter ? "wing_r_tip" : "wing_r")))?.name || null;
      } else if (/tail/.test(lower)) {
        matched = bones.find((b) => /tail/.test(b.role))?.name || null;
      } else if (/jaw|mouth/.test(lower)) {
        matched = bones.find((b) => b.role === "jaw")?.name || null;
      } else if (/head|skull|helmet|face|hair|eye/.test(lower)) {
        matched = bones.find((b) => b.role === "head")?.name || null;
      }
      if (matched) {
        p.bone = matched;
        continue;
      }
      // Nearest bone segment fallback
      let bestBone = candidates[0].name;
      let bestDist = Infinity;
      for (const b of candidates) {
        const d = pointToSegDistSq(p.pos, b.head, b.tail);
        if (d < bestDist) {
          bestDist = d;
          bestBone = b.name;
        }
      }
      p.bone = bestBone;
    }

    return {
      rigType: tpl.rigType,
      bones,
      parts: cleanParts
    };
  }

  // =========================================================================
  // Keyframe Easing & Pose Interpolation
  // =========================================================================
  function evalEasing(t, style, direction) {
    const x = clamp(Number(t) || 0, 0, 1);
    const s = String(style || "Linear");
    const d = String(direction || "Out");
    if (s === "Constant") return x < 1 ? 0 : 1;
    if (s === "Linear") return x;

    const bounceOut = (u) => {
      const n1 = 7.5625, d1 = 2.75;
      if (u < 1 / d1) return n1 * u * u;
      if (u < 2 / d1) { const k = u - 1.5 / d1; return n1 * k * k + 0.75; }
      if (u < 2.5 / d1) { const k = u - 2.25 / d1; return n1 * k * k + 0.9375; }
      const k = u - 2.625 / d1;
      return n1 * k * k + 0.984375;
    };
    const easeIn = (u) => {
      if (s === "Sine") return 1 - Math.cos((u * Math.PI) * 0.5);
      if (s === "Quad") return u * u;
      if (s === "Cubic") return u * u * u;
      if (s === "Quart") return u * u * u * u;
      if (s === "Quint") return u * u * u * u * u;
      if (s === "Circular") return 1 - Math.sqrt(Math.max(0, 1 - u * u));
      if (s === "Exponential") return u <= 0 ? 0 : Math.pow(2, 10 * u - 10);
      if (s === "Back") {
        const c1 = 1.70158, c3 = c1 + 1;
        return c3 * u * u * u - c1 * u * u;
      }
      if (s === "Bounce") return 1 - bounceOut(1 - u);
      if (s === "Elastic") {
        if (u <= 0) return 0;
        if (u >= 1) return 1;
        return -Math.pow(2, 10 * u - 10) * Math.sin((u * 10 - 10.75) * (2 * Math.PI / 3));
      }
      return u;
    };
    const easeOut = (u) => 1 - easeIn(1 - u);

    if (d === "In") return easeIn(x);
    if (d === "Out") return easeOut(x);
    return x < 0.5 ? 0.5 * easeIn(x * 2) : 0.5 + 0.5 * easeOut((x - 0.5) * 2);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  // Quaternion SLERP helpers (eliminates Euler gimbal wobble between keyframes & powers Tween Machine!)
  function eulerXYZDegToQuat(rotDeg) {
    const hx = ((Number(rotDeg && rotDeg[0]) || 0) * DEG2RAD) * 0.5;
    const hy = ((Number(rotDeg && rotDeg[1]) || 0) * DEG2RAD) * 0.5;
    const hz = ((Number(rotDeg && rotDeg[2]) || 0) * DEG2RAD) * 0.5;
    const cx = Math.cos(hx), sx = Math.sin(hx);
    const cy = Math.cos(hy), sy = Math.sin(hy);
    const cz = Math.cos(hz), sz = Math.sin(hz);
    // Intrinsic XYZ = qx * qy * qz
    return [
      sx * cy * cz + cx * sy * sz,
      cx * sy * cz - sx * cy * sz,
      cx * cy * sz + sx * sy * cz,
      cx * cy * cz - sx * sy * sz
    ];
  }

  function quatToEulerXYZDeg(q) {
    const [x, y, z, w] = q;
    const m = [
      1 - 2 * (y * y + z * z), 2 * (x * y - z * w),     2 * (x * z + y * w),
      2 * (x * y + z * w),     1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
      2 * (x * z - y * w),     2 * (y * z + x * w),     1 - 2 * (x * x + y * y)
    ];
    return mat3ToEulerXYZDeg(m);
  }

  function quatSlerp(qa, qb, t) {
    let bx = qb[0], by = qb[1], bz = qb[2], bw = qb[3];
    let dot = qa[0] * bx + qa[1] * by + qa[2] * bz + qa[3] * bw;
    if (dot < 0) { dot = -dot; bx = -bx; by = -by; bz = -bz; bw = -bw; }
    let x, y, z, w;
    if (dot > 0.9995) {
      x = qa[0] + t * (bx - qa[0]);
      y = qa[1] + t * (by - qa[1]);
      z = qa[2] + t * (bz - qa[2]);
      w = qa[3] + t * (bw - qa[3]);
    } else {
      const theta0 = Math.acos(clamp(dot, -1, 1));
      const sinT0 = Math.sin(theta0);
      const theta = theta0 * t;
      const s0 = Math.sin(theta0 - theta) / sinT0;
      const s1 = Math.sin(theta) / sinT0;
      x = s0 * qa[0] + s1 * bx;
      y = s0 * qa[1] + s1 * by;
      z = s0 * qa[2] + s1 * bz;
      w = s0 * qa[3] + s1 * bw;
    }
    const len = Math.hypot(x, y, z, w) || 1;
    return [x / len, y / len, z / len, w / len];
  }

  function blendPoseSlerp(poseA, poseB, t) {
    const qa = eulerXYZDegToQuat(poseA && poseA.rot);
    const qb = eulerXYZDegToQuat(poseB && poseB.rot);
    const rot = quatToEulerXYZDeg(quatSlerp(qa, qb, t));
    const pa = (poseA && poseA.pos) || [0, 0, 0];
    const pb = (poseB && poseB.pos) || [0, 0, 0];
    return {
      rot: [r4(rot[0]), r4(rot[1]), r4(rot[2])],
      pos: [r4(lerp(pa[0], pb[0], t)), r4(lerp(pa[1], pb[1], t)), r4(lerp(pa[2], pb[2], t))]
    };
  }

  // Evaluate pose map { [boneName]: { rot: [rx, ry, rz], pos: [px, py, pz] } } at frame f using Quaternion SLERP
  function evaluateTracksAtFrame(bones, tracks, frame) {
    const out = {};
    for (const b of bones) {
      const list = (tracks && Array.isArray(tracks[b.name])) ? tracks[b.name] : [];
      if (!list.length) {
        out[b.name] = { rot: [0, 0, 0], pos: [0, 0, 0] };
        continue;
      }
      const sorted = list.slice().sort((a, c) => a.frame - c.frame);
      if (frame <= sorted[0].frame) {
        out[b.name] = {
          rot: [...(sorted[0].rot || [0, 0, 0])],
          pos: [...(sorted[0].pos || [0, 0, 0])]
        };
        continue;
      }
      const last = sorted[sorted.length - 1];
      if (frame >= last.frame) {
        out[b.name] = {
          rot: [...(last.rot || [0, 0, 0])],
          pos: [...(last.pos || [0, 0, 0])]
        };
        continue;
      }
      let prev = sorted[0], next = last;
      for (let i = 0; i < sorted.length - 1; i++) {
        if (frame >= sorted[i].frame && frame <= sorted[i + 1].frame) {
          prev = sorted[i];
          next = sorted[i + 1];
          break;
        }
      }
      const span = Math.max(1e-6, next.frame - prev.frame);
      const rawT = (frame - prev.frame) / span;
      const t = evalEasing(rawT, prev.easingStyle || "Cubic", prev.easingDir || "InOut");
      out[b.name] = blendPoseSlerp(prev, next, t);
    }
    return out;
  }

  // =========================================================================
  // Starter Keyframe Clip Generators (populate real editable Dope Sheet tracks!)
  // =========================================================================
  function generatePresetTracks(bones, presetName, totalFrames) {
    const frames = Math.max(12, Math.round(Number(totalFrames) || 30));
    const mid = Math.round(frames * 0.5);
    const q1 = Math.round(frames * 0.25);
    const q3 = Math.round(frames * 0.75);
    const tracks = {};

    const addKF = (boneName, frame, rot, pos, style, dir) => {
      if (!tracks[boneName]) tracks[boneName] = [];
      tracks[boneName].push({
        frame,
        rot: rot || [0, 0, 0],
        pos: pos || [0, 0, 0],
        easingStyle: style || "Cubic",
        easingDir: dir || "InOut"
      });
    };

    const byRole = (role) => bones.filter((b) => b.role === role);
    const setLoop = (role, pose0, poseMid, poseQ1, poseQ3) => {
      for (const b of byRole(role)) {
        addKF(b.name, 0, pose0.rot, pose0.pos);
        if (poseQ1) addKF(b.name, q1, poseQ1.rot, poseQ1.pos);
        addKF(b.name, mid, poseMid.rot, poseMid.pos);
        if (poseQ3) addKF(b.name, q3, poseQ3.rot, poseQ3.pos);
        addKF(b.name, frames, pose0.rot, pose0.pos);
      }
    };

    const p = String(presetName || "idle").toLowerCase();
    if (p === "idle") {
      setLoop("torso", { rot: [0, 0, 0], pos: [0, 0, 0] }, { rot: [2, 0, 0], pos: [0, 0.06, 0] });
      setLoop("head",  { rot: [0, -4, 0] }, { rot: [3, 4, 0] });
      setLoop("arm_l", { rot: [0, 0, 5] }, { rot: [4, 0, 9] });
      setLoop("arm_r", { rot: [0, 0, -5] }, { rot: [4, 0, -9] });
      setLoop("tail_1", { rot: [4, -14, 0] }, { rot: [8, 14, 0] });
      setLoop("tail_2", { rot: [6, -18, 0] }, { rot: [10, 18, 0] });
      setLoop("wing_l", { rot: [0, 0, 6] }, { rot: [0, 0, 16] });
      setLoop("wing_r", { rot: [0, 0, -6] }, { rot: [0, 0, -16] });
    } else if (p === "walk") {
      setLoop("pelvis", { rot: [0, 5, 0], pos: [0, 0, 0] }, { rot: [0, -5, 0], pos: [0, 0, 0] }, { rot: [0, 0, 2], pos: [0, 0.12, 0] }, { rot: [0, 0, -2], pos: [0, 0.12, 0] });
      setLoop("torso",  { rot: [4, -6, 0], pos: [0, 0, 0] }, { rot: [4, 6, 0], pos: [0, 0, 0] }, { rot: [6, 0, 0], pos: [0, 0.08, 0] }, { rot: [6, 0, 0], pos: [0, 0.08, 0] });
      setLoop("head",   { rot: [-3, 4, 0] }, { rot: [-3, -4, 0] });
      setLoop("leg_l",  { rot: [30, 0, 0] }, { rot: [-28, 0, 0] });
      setLoop("leg_r",  { rot: [-28, 0, 0] }, { rot: [30, 0, 0] });
      setLoop("shin_l", { rot: [-8, 0, 0] }, { rot: [-22, 0, 0] }, { rot: [-34, 0, 0] }, { rot: [-6, 0, 0] });
      setLoop("shin_r", { rot: [-22, 0, 0] }, { rot: [-8, 0, 0] }, { rot: [-6, 0, 0] }, { rot: [-34, 0, 0] });
      setLoop("arm_l",  { rot: [-24, 0, 5] }, { rot: [22, 0, 5] });
      setLoop("arm_r",  { rot: [22, 0, -5] }, { rot: [-24, 0, -5] });
      setLoop("forearm_l", { rot: [16, 0, 0] }, { rot: [28, 0, 0] });
      setLoop("forearm_r", { rot: [28, 0, 0] }, { rot: [16, 0, 0] });
      setLoop("front_leg_l", { rot: [28, 0, 0] }, { rot: [-26, 0, 0] });
      setLoop("front_leg_r", { rot: [-26, 0, 0] }, { rot: [28, 0, 0] });
      setLoop("hind_leg_l",  { rot: [-24, 0, 0] }, { rot: [24, 0, 0] });
      setLoop("hind_leg_r",  { rot: [24, 0, 0] }, { rot: [-24, 0, 0] });
      setLoop("tail_1", { rot: [6, -18, 0] }, { rot: [6, 18, 0] });
    } else if (p === "run") {
      setLoop("pelvis", { rot: [-10, 10, 0], pos: [0, -0.08, 0] }, { rot: [-10, -10, 0], pos: [0, -0.08, 0] }, { rot: [-8, 0, 0], pos: [0, 0.28, 0] }, { rot: [-8, 0, 0], pos: [0, 0.28, 0] });
      setLoop("torso",  { rot: [-14, -12, 0] }, { rot: [-14, 12, 0] });
      setLoop("head",   { rot: [12, 8, 0] }, { rot: [12, -8, 0] });
      setLoop("leg_l",  { rot: [52, 0, 0] }, { rot: [-45, 0, 0] });
      setLoop("leg_r",  { rot: [-45, 0, 0] }, { rot: [52, 0, 0] });
      setLoop("shin_l", { rot: [-16, 0, 0] }, { rot: [-62, 0, 0] }, { rot: [-45, 0, 0] }, { rot: [-14, 0, 0] });
      setLoop("shin_r", { rot: [-62, 0, 0] }, { rot: [-16, 0, 0] }, { rot: [-14, 0, 0] }, { rot: [-45, 0, 0] });
      setLoop("arm_l",  { rot: [-50, 0, 10] }, { rot: [46, 0, 10] });
      setLoop("arm_r",  { rot: [46, 0, -10] }, { rot: [-50, 0, -10] });
      setLoop("forearm_l", { rot: [55, 0, 0] }, { rot: [70, 0, 0] });
      setLoop("forearm_r", { rot: [70, 0, 0] }, { rot: [55, 0, 0] });
      setLoop("front_leg_l", { rot: [44, 0, 0] }, { rot: [-40, 0, 0] });
      setLoop("front_leg_r", { rot: [40, 0, 0] }, { rot: [-44, 0, 0] });
      setLoop("hind_leg_l",  { rot: [-42, 0, 0] }, { rot: [42, 0, 0] });
      setLoop("hind_leg_r",  { rot: [-40, 0, 0] }, { rot: [44, 0, 0] });
    } else if (p === "jump") {
      setLoop("pelvis", { rot: [0, 0, 0], pos: [0, 0, 0] }, { rot: [6, 0, 0], pos: [0, 1.35, 0] }, { rot: [-14, 0, 0], pos: [0, -0.45, 0] }, { rot: [-8, 0, 0], pos: [0, 0.35, 0] });
      setLoop("torso",  { rot: [0, 0, 0] }, { rot: [10, 0, 0] }, { rot: [-16, 0, 0] }, { rot: [-4, 0, 0] });
      setLoop("arm_l",  { rot: [0, 0, 6] }, { rot: [120, 0, 26] }, { rot: [-35, 0, 12] }, { rot: [45, 0, 18] });
      setLoop("arm_r",  { rot: [0, 0, -6] }, { rot: [120, 0, -26] }, { rot: [-35, 0, -12] }, { rot: [45, 0, -18] });
      setLoop("leg_l",  { rot: [0, 0, 0] }, { rot: [34, 0, 0] }, { rot: [36, 0, 0] }, { rot: [-14, 0, 0] });
      setLoop("leg_r",  { rot: [0, 0, 0] }, { rot: [-12, 0, 0] }, { rot: [36, 0, 0] }, { rot: [18, 0, 0] });
      setLoop("shin_l", { rot: [0, 0, 0] }, { rot: [-65, 0, 0] }, { rot: [-52, 0, 0] }, { rot: [-15, 0, 0] });
      setLoop("shin_r", { rot: [0, 0, 0] }, { rot: [-30, 0, 0] }, { rot: [-52, 0, 0] }, { rot: [-35, 0, 0] });
    } else if (p === "attack") {
      setLoop("torso",  { rot: [0, 0, 0] }, { rot: [-18, 38, 0] }, { rot: [12, -42, 0] }, { rot: [-10, 22, 0] });
      setLoop("head",   { rot: [0, 0, 0] }, { rot: [8, -28, 0] }, { rot: [-6, 28, 0] }, { rot: [4, -14, 0] });
      setLoop("arm_r",  { rot: [0, 0, -8] }, { rot: [-40, -35, -30] }, { rot: [135, 20, -22] }, { rot: [-28, -24, -18] });
      setLoop("forearm_r", { rot: [15, 0, 0] }, { rot: [22, 0, 0] }, { rot: [48, 0, 0] }, { rot: [18, 0, 0] });
      setLoop("arm_l",  { rot: [0, 0, 8] }, { rot: [-22, 18, 28] }, { rot: [24, -15, 16] }, { rot: [-12, 10, 14] });
      setLoop("jaw",    { rot: [0, 0, 0] }, { rot: [36, 0, 0] }, { rot: [14, 0, 0] }, { rot: [24, 0, 0] });
    } else if (p === "wave") {
      setLoop("torso",  { rot: [0, 0, 0] }, { rot: [0, 0, -6] });
      setLoop("head",   { rot: [0, 0, 5] }, { rot: [0, 0, -6] });
      setLoop("arm_r",  { rot: [135, 0, -24] }, { rot: [135, 0, -56] }, { rot: [135, 0, -18] }, { rot: [135, 0, -50] });
      setLoop("forearm_r", { rot: [12, 0, 16] }, { rot: [12, 0, -28] }, { rot: [12, 0, 24] }, { rot: [12, 0, -24] });
    } else if (p === "fly") {
      setLoop("torso",  { rot: [4, 0, 0], pos: [0, 0.35, 0] }, { rot: [-6, 0, 0], pos: [0, -0.3, 0] });
      setLoop("wing_l", { rot: [0, 0, 42] }, { rot: [0, 0, -38] });
      setLoop("wing_r", { rot: [0, 0, -42] }, { rot: [0, 0, 38] });
      setLoop("wing_l_tip", { rot: [0, 0, 26] }, { rot: [0, 0, -30] });
      setLoop("wing_r_tip", { rot: [0, 0, -26] }, { rot: [0, 0, 30] });
      setLoop("tail_1", { rot: [-10, 0, 0] }, { rot: [12, 0, 0] });
      setLoop("tail_2", { rot: [-14, 0, 0] }, { rot: [16, 0, 0] });
      setLoop("arm_l",  { rot: [0, 0, 48] }, { rot: [0, 0, -22] });
      setLoop("arm_r",  { rot: [0, 0, -48] }, { rot: [0, 0, 22] });
    }

    return tracks;
  }

  // =========================================================================
  // Math: XYZ Euler (degrees) -> 3x3 Rotation Matrix (row-major R00..R22)
  // =========================================================================
  function eulerXYZToMatrix3(rxDeg, ryDeg, rzDeg) {
    const x = (Number(rxDeg) || 0) * DEG2RAD;
    const y = (Number(ryDeg) || 0) * DEG2RAD;
    const z = (Number(rzDeg) || 0) * DEG2RAD;
    const cx = Math.cos(x), sx = Math.sin(x);
    const cy = Math.cos(y), sy = Math.sin(y);
    const cz = Math.cos(z), sz = Math.sin(z);

    // Intrinsic XYZ = Rx * Ry * Rz
    const r00 = cy * cz;
    const r01 = -cy * sz;
    const r02 = sy;
    const r10 = sx * sy * cz + cx * sz;
    const r11 = -sx * sy * sz + cx * cz;
    const r12 = -sx * cy;
    const r20 = -cx * sy * cz + sx * sz;
    const r21 = cx * sy * sz + sx * cz;
    const r22 = cx * cy;
    return [
      r4(r00), r4(r01), r4(r02),
      r4(r10), r4(r11), r4(r12),
      r4(r20), r4(r21), r4(r22)
    ];
  }

  function hexToRgb01(hex) {
    const clean = String(hex || "#94a3b8").replace(/^#/, "");
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [0.58, 0.64, 0.72];
    return [
      r4(parseInt(clean.slice(0, 2), 16) / 255),
      r4(parseInt(clean.slice(2, 4), 16) / 255),
      r4(parseInt(clean.slice(4, 6), 16) / 255)
    ];
  }

  function collectUniqueKeyframeFrames(tracks, totalFrames) {
    const set = new Set([0]);
    for (const k of Object.keys(tracks || {})) {
      const list = tracks[k];
      if (!Array.isArray(list)) continue;
      for (const kf of list) {
        const f = clamp(Math.round(Number(kf.frame) || 0), 0, Math.max(1, totalFrames));
        set.add(f);
      }
    }
    return Array.from(set).sort((a, b) => a - b);
  }

  // =========================================================================
  // Roblox XML (.rbxmx) KeyframeSequence Serializer
  // =========================================================================
  function buildPoseXmlTree(bone, childrenMap, poseMap, trackMap, frame, indent) {
    const p = poseMap[bone.name] || { rot: [0, 0, 0], pos: [0, 0, 0] };
    const m = eulerXYZToMatrix3(p.rot[0], p.rot[1], p.rot[2]);
    const list = (trackMap && Array.isArray(trackMap[bone.name])) ? trackMap[bone.name] : [];
    const exactKf = list.find((kf) => Math.round(kf.frame) === frame);
    const eStyle = ROBLOX_EASING_STYLES[exactKf?.easingStyle || "Cubic"] ?? 3;
    const eDir = ROBLOX_EASING_DIRS[exactKf?.easingDir || "InOut"] ?? 2;

    const lines = [];
    lines.push(`${indent}<Item class="Pose">`);
    lines.push(`${indent}  <Properties>`);
    lines.push(`${indent}    <string name="Name">${escapeXml(bone.name)}</string>`);
    lines.push(`${indent}    <CoordinateFrame name="CFrame">`);
    lines.push(`${indent}      <X>${r4(p.pos[0])}</X><Y>${r4(p.pos[1])}</Y><Z>${r4(p.pos[2])}</Z>`);
    lines.push(`${indent}      <R00>${m[0]}</R00><R01>${m[1]}</R01><R02>${m[2]}</R02>`);
    lines.push(`${indent}      <R10>${m[3]}</R10><R11>${m[4]}</R11><R12>${m[5]}</R12>`);
    lines.push(`${indent}      <R20>${m[6]}</R20><R21>${m[7]}</R21><R22>${m[8]}</R22>`);
    lines.push(`${indent}    </CoordinateFrame>`);
    lines.push(`${indent}    <token name="EasingDirection">${eDir}</token>`);
    lines.push(`${indent}    <token name="EasingStyle">${eStyle}</token>`);
    lines.push(`${indent}    <float name="Weight">1</float>`);
    lines.push(`${indent}  </Properties>`);
    const kids = childrenMap.get(bone.name) || [];
    for (const kid of kids) {
      lines.push(buildPoseXmlTree(kid, childrenMap, poseMap, trackMap, frame, indent + "  "));
    }
    lines.push(`${indent}</Item>`);
    return lines.join("\n");
  }

  function buildKeyframeSequenceXmlBody(project, indent) {
    const name = sanitizeRobloxName(project.name, "CloudCodeAnimation");
    const fps = Math.max(1, Number(project.fps) || 30);
    const totalFrames = Math.max(1, Number(project.totalFrames) || 30);
    const loop = project.loop !== false;
    const prio = ROBLOX_PRIORITIES[project.priority || "Action"] ?? 2;
    const bones = Array.isArray(project.bones) ? project.bones : [];
    const tracks = project.tracks || {};

    const childrenMap = new Map();
    const roots = [];
    for (const b of bones) {
      if (b.parent && bones.some((x) => x.name === b.parent)) {
        if (!childrenMap.has(b.parent)) childrenMap.set(b.parent, []);
        childrenMap.get(b.parent).push(b);
      } else {
        roots.push(b);
      }
    }

    const frames = collectUniqueKeyframeFrames(tracks, totalFrames);
    const lines = [];
    lines.push(`${indent}<Item class="KeyframeSequence">`);
    lines.push(`${indent}  <Properties>`);
    lines.push(`${indent}    <string name="Name">${escapeXml(name)}</string>`);
    lines.push(`${indent}    <bool name="Loop">${loop ? "true" : "false"}</bool>`);
    lines.push(`${indent}    <token name="Priority">${prio}</token>`);
    lines.push(`${indent}  </Properties>`);

    for (const f of frames) {
      const timeSec = r4(f / fps);
      const poseMap = evaluateTracksAtFrame(bones, tracks, f);
      lines.push(`${indent}  <Item class="Keyframe">`);
      lines.push(`${indent}    <Properties>`);
      lines.push(`${indent}      <string name="Name">KF_${f}</string>`);
      lines.push(`${indent}      <float name="Time">${timeSec}</float>`);
      lines.push(`${indent}    </Properties>`);
      for (const root of roots) {
        lines.push(buildPoseXmlTree(root, childrenMap, poseMap, tracks, f, indent + "    "));
      }
      lines.push(`${indent}  </Item>`);
    }

    lines.push(`${indent}</Item>`);
    return lines.join("\n");
  }

  function buildKeyframeSequenceRBXMX(project) {
    return [
      '<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">',
      "  <External>null</External>",
      "  <External>nil</External>",
      buildKeyframeSequenceXmlBody(project, "  "),
      "</roblox>"
    ].join("\n");
  }

  // =========================================================================
  // Roblox XML (.rbxmx) Full Rigged Model + Motor6Ds + AnimSaves Serializer
  // =========================================================================
  function buildRiggedModelRBXMX(project) {
    const modelName = sanitizeRobloxName(project.rigName || project.name, "CloudCodeRig");
    const bones = Array.isArray(project.bones) ? project.bones : [];
    const parts = Array.isArray(project.parts) ? project.parts : [];
    const boneByName = new Map(bones.map((b) => [b.name, b]));

    // Ensure every bone has a corresponding Part ref for Motor6D wiring
    const bonePartRef = new Map();
    const bonePartPos = new Map();
    const partItems = [];
    let refCounter = 1;

    // Map primary part per bone (or synthesize small pivot Part if none bound)
    for (const b of bones) {
      const bound = parts.filter((p) => p.bone === b.name);
      const primary = bound[0] || {
        name: b.name,
        bone: b.name,
        pos: [
          r4((b.head[0] + b.tail[0]) * 0.5),
          r4((b.head[1] + b.tail[1]) * 0.5),
          r4((b.head[2] + b.tail[2]) * 0.5)
        ],
        size: [0.4, 0.4, 0.4],
        color: "#94a3b8",
        opacity: b.role === "root" ? 0 : 1
      };
      const refId = `RBX_PART_${refCounter++}`;
      bonePartRef.set(b.name, refId);
      bonePartPos.set(b.name, primary.pos);
      partItems.push({
        refId,
        name: b.name,
        pos: primary.pos,
        size: primary.size,
        color: primary.color,
        transparency: primary.opacity !== undefined ? clamp(1 - primary.opacity, 0, 1) : (b.role === "root" ? 1 : 0),
        anchored: b.parent === null,
        bone: b,
        extraParts: bound.slice(1)
      });
    }

    const lines = [];
    lines.push('<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">');
    lines.push("  <External>null</External>");
    lines.push("  <External>nil</External>");
    lines.push('  <Item class="Model" referent="RBX_MODEL_ROOT">');
    lines.push("    <Properties>");
    lines.push(`      <string name="Name">${escapeXml(modelName)}</string>`);
    const rootBone = bones.find((b) => !b.parent) || bones[0];
    if (rootBone && bonePartRef.has(rootBone.name)) {
      lines.push(`      <Ref name="PrimaryPart">${bonePartRef.get(rootBone.name)}</Ref>`);
    }
    lines.push("    </Properties>");

    // Humanoid or AnimationController
    const isHumanoid = project.rigType === "R15" || project.rigType === "R6";
    if (isHumanoid) {
      lines.push('    <Item class="Humanoid">');
      lines.push("      <Properties>");
      lines.push('        <string name="Name">Humanoid</string>');
      lines.push(`        <token name="RigType">${project.rigType === "R15" ? 1 : 0}</token>`);
      lines.push("      </Properties>");
      lines.push('      <Item class="Animator"><Properties><string name="Name">Animator</string></Properties></Item>');
      lines.push("    </Item>");
    } else {
      lines.push('    <Item class="AnimationController">');
      lines.push("      <Properties><string name=\"Name\">AnimationController</string></Properties>");
      lines.push('      <Item class="Animator"><Properties><string name="Name">Animator</string></Properties></Item>');
      lines.push("    </Item>");
    }

    // Parts + Motor6Ds + WeldConstraints for extra parts bound to the same bone
    for (const item of partItems) {
      const rgb = hexToRgb01(item.color);
      lines.push(`    <Item class="Part" referent="${item.refId}">`);
      lines.push("      <Properties>");
      lines.push(`        <string name="Name">${escapeXml(item.name)}</string>`);
      lines.push(`        <bool name="Anchored">${item.anchored ? "true" : "false"}</bool>`);
      lines.push('        <bool name="CanCollide">false</bool>');
      lines.push(`        <float name="Transparency">${r4(item.transparency)}</float>`);
      lines.push('        <CoordinateFrame name="CFrame">');
      lines.push(`          <X>${r4(item.pos[0])}</X><Y>${r4(item.pos[1])}</Y><Z>${r4(item.pos[2])}</Z>`);
      lines.push("          <R00>1</R00><R01>0</R01><R02>0</R02><R10>0</R10><R11>1</R11><R12>0</R12><R20>0</R20><R21>0</R21><R22>1</R22>");
      lines.push("        </CoordinateFrame>");
      lines.push(`        <Vector3 name="size"><X>${r4(item.size[0])}</X><Y>${r4(item.size[1])}</Y><Z>${r4(item.size[2])}</Z></Vector3>`);
      lines.push(`        <Color3 name="Color3uint8"><R>${rgb[0]}</R><G>${rgb[1]}</G><B>${rgb[2]}</B></Color3>`);
      lines.push("      </Properties>");

      // Motor6D connecting parent bone -> this bone at this bone's head pivot
      const b = item.bone;
      if (b.parent && boneByName.has(b.parent) && bonePartRef.has(b.parent)) {
        const pPos = bonePartPos.get(b.parent) || [0, 0, 0];
        const cPos = item.pos;
        const c0 = [r4(b.head[0] - pPos[0]), r4(b.head[1] - pPos[1]), r4(b.head[2] - pPos[2])];
        const c1 = [r4(b.head[0] - cPos[0]), r4(b.head[1] - cPos[1]), r4(b.head[2] - cPos[2])];
        lines.push('      <Item class="Motor6D">');
        lines.push("        <Properties>");
        lines.push(`          <string name="Name">${escapeXml(b.name + "_Joint")}</string>`);
        lines.push(`          <Ref name="Part0">${bonePartRef.get(b.parent)}</Ref>`);
        lines.push(`          <Ref name="Part1">${item.refId}</Ref>`);
        lines.push(`          <CoordinateFrame name="C0"><X>${c0[0]}</X><Y>${c0[1]}</Y><Z>${c0[2]}</Z><R00>1</R00><R01>0</R01><R02>0</R02><R10>0</R10><R11>1</R11><R12>0</R12><R20>0</R20><R21>0</R21><R22>1</R22></CoordinateFrame>`);
        lines.push(`          <CoordinateFrame name="C1"><X>${c1[0]}</X><Y>${c1[1]}</Y><Z>${c1[2]}</Z><R00>1</R00><R01>0</R01><R02>0</R02><R10>0</R10><R11>1</R11><R12>0</R12><R20>0</R20><R21>0</R21><R22>1</R22></CoordinateFrame>`);
        lines.push("        </Properties>");
        lines.push("      </Item>");
      }
      lines.push("    </Item>");

      // Any additional mesh parts bound to the same bone get welded to the bone part
      for (const extra of item.extraParts) {
        const eRef = `RBX_EXTRA_${refCounter++}`;
        const eRgb = hexToRgb01(extra.color);
        lines.push(`    <Item class="Part" referent="${eRef}">`);
        lines.push("      <Properties>");
        lines.push(`        <string name="Name">${escapeXml(extra.name)}</string>`);
        lines.push('        <bool name="Anchored">false</bool>');
        lines.push('        <bool name="CanCollide">false</bool>');
        lines.push('        <CoordinateFrame name="CFrame">');
        lines.push(`          <X>${r4(extra.pos[0])}</X><Y>${r4(extra.pos[1])}</Y><Z>${r4(extra.pos[2])}</Z>`);
        lines.push("          <R00>1</R00><R01>0</R01><R02>0</R02><R10>0</R10><R11>1</R11><R12>0</R12><R20>0</R20><R21>0</R21><R22>1</R22>");
        lines.push("        </CoordinateFrame>");
        lines.push(`        <Vector3 name="size"><X>${r4(extra.size[0])}</X><Y>${r4(extra.size[1])}</Y><Z>${r4(extra.size[2])}</Z></Vector3>`);
        lines.push(`        <Color3 name="Color3uint8"><R>${eRgb[0]}</R><G>${eRgb[1]}</G><B>${eRgb[2]}</B></Color3>`);
        lines.push("      </Properties>");
        lines.push('      <Item class="WeldConstraint"><Properties>');
        lines.push(`        <string name="Name">WeldTo_${escapeXml(item.name)}</string>`);
        lines.push(`        <Ref name="Part0">${item.refId}</Ref>`);
        lines.push(`        <Ref name="Part1">${eRef}</Ref>`);
        lines.push("      </Properties></Item>");
        lines.push("    </Item>");
      }
    }

    // AnimSaves folder containing the KeyframeSequence (opens directly in Roblox Animation Editor!)
    lines.push('    <Item class="Model">');
    lines.push('      <Properties><string name="Name">AnimSaves</string></Properties>');
    lines.push(buildKeyframeSequenceXmlBody(project, "      "));
    lines.push("    </Item>");

    lines.push("  </Item>");
    lines.push("</roblox>");
    return lines.join("\n");
  }

  // =========================================================================
  // Live Roblox Studio Luau Script Generator (for MCP execute_luau OR Command Bar)
  // =========================================================================
  function buildRobloxSendLuau(project, opts) {
    const includeRig = Boolean(opts && opts.includeRig);
    const animName = sanitizeRobloxName(project.name, "CloudCodeAnimation");
    const rigName = sanitizeRobloxName(project.rigName || (animName + "_Rig"), "CloudCodeRig");
    const fps = Math.max(1, Number(project.fps) || 30);
    const totalFrames = Math.max(1, Number(project.totalFrames) || 30);
    const loop = project.loop !== false;
    const priority = ROBLOX_PRIORITIES[project.priority || "Action"] !== undefined ? (project.priority || "Action") : "Action";
    const bones = Array.isArray(project.bones) ? project.bones : [];
    const parts = Array.isArray(project.parts) ? project.parts : [];
    const tracks = project.tracks || {};
    const frames = collectUniqueKeyframeFrames(tracks, totalFrames);

    const childrenMap = new Map();
    const roots = [];
    for (const b of bones) {
      if (b.parent && bones.some((x) => x.name === b.parent)) {
        if (!childrenMap.has(b.parent)) childrenMap.set(b.parent, []);
        childrenMap.get(b.parent).push(b);
      } else {
        roots.push(b);
      }
    }

    const lines = [];
    lines.push("-- Generated by CloudCode Animation Studio");
    lines.push("local ReplicatedStorage = game:GetService(\"ReplicatedStorage\")");
    lines.push("local Selection = game:GetService(\"Selection\")");
    lines.push("");
    lines.push("local function buildKeyframeSequence()");
    lines.push("  local seq = Instance.new(\"KeyframeSequence\")");
    lines.push(`  seq.Name = "${escapeLuau(animName)}"`);
    lines.push(`  seq.Loop = ${loop ? "true" : "false"}`);
    lines.push(`  seq.Priority = Enum.AnimationPriority.${priority}`);
    lines.push("");

    const emitPoseLuau = (bone, parentVar, poseMap, frame, depth) => {
      const p = poseMap[bone.name] || { rot: [0, 0, 0], pos: [0, 0, 0] };
      const list = Array.isArray(tracks[bone.name]) ? tracks[bone.name] : [];
      const exactKf = list.find((kf) => Math.round(kf.frame) === frame);
      const eStyle = ROBLOX_EASING_STYLES[exactKf?.easingStyle || "Cubic"] !== undefined ? (exactKf?.easingStyle || "Cubic") : "Cubic";
      const eDir = ROBLOX_EASING_DIRS[exactKf?.easingDir || "InOut"] !== undefined ? (exactKf?.easingDir || "InOut") : "InOut";
      const varName = `p_${depth}_${bone.name.replace(/[^A-Za-z0-9_]/g, "_")}`;
      lines.push(`    local ${varName} = Instance.new("Pose")`);
      lines.push(`    ${varName}.Name = "${escapeLuau(bone.name)}"`);
      lines.push(`    ${varName}.Weight = 1`);
      lines.push(`    ${varName}.EasingStyle = Enum.PoseEasingStyle.${eStyle}`);
      lines.push(`    ${varName}.EasingDirection = Enum.PoseEasingDirection.${eDir}`);
      lines.push(`    ${varName}.CFrame = CFrame.new(${r4(p.pos[0])}, ${r4(p.pos[1])}, ${r4(p.pos[2])}) * CFrame.Angles(math.rad(${r4(p.rot[0])}), math.rad(${r4(p.rot[1])}), math.rad(${r4(p.rot[2])}))`);
      lines.push(`    ${varName}.Parent = ${parentVar}`);
      const kids = childrenMap.get(bone.name) || [];
      for (const kid of kids) {
        emitPoseLuau(kid, varName, poseMap, frame, depth + 1);
      }
    };

    for (const f of frames) {
      const timeSec = r4(f / fps);
      const poseMap = evaluateTracksAtFrame(bones, tracks, f);
      lines.push("  do");
      lines.push("    local kf = Instance.new(\"Keyframe\")");
      lines.push(`    kf.Name = "KF_${f}"`);
      lines.push(`    kf.Time = ${timeSec}`);
      for (const root of roots) {
        emitPoseLuau(root, "kf", poseMap, f, 0);
      }
      lines.push("    kf.Parent = seq");
      lines.push("  end");
    }

    lines.push("  return seq");
    lines.push("end");
    lines.push("");
    lines.push("local folder = ReplicatedStorage:FindFirstChild(\"CloudCodeAnimations\")");
    lines.push("if not folder then");
    lines.push("  folder = Instance.new(\"Folder\")");
    lines.push("  folder.Name = \"CloudCodeAnimations\"");
    lines.push("  folder.Parent = ReplicatedStorage");
    lines.push("end");
    lines.push(`local oldSeq = folder:FindFirstChild("${escapeLuau(animName)}")`);
    lines.push("if oldSeq then oldSeq:Destroy() end");
    lines.push("local savedSeq = buildKeyframeSequence()");
    lines.push("savedSeq.Parent = folder");
    lines.push("local attachedToSelected = nil");
    lines.push("for _, obj in ipairs(Selection:Get()) do");
    lines.push("  if obj:IsA(\"Model\") then");
    lines.push("    local saves = obj:FindFirstChild(\"AnimSaves\") or Instance.new(\"Model\")");
    lines.push("    saves.Name = \"AnimSaves\"");
    lines.push("    saves.Parent = obj");
    lines.push(`    local dup = saves:FindFirstChild("${escapeLuau(animName)}")`);
    lines.push("    if dup then dup:Destroy() end");
    lines.push("    local copy = savedSeq:Clone()");
    lines.push("    copy.Parent = saves");
    lines.push("    attachedToSelected = obj:GetFullName()");
    lines.push("    break");
    lines.push("  end");
    lines.push("end");

    if (includeRig) {
      lines.push("");
      lines.push("-- Spawn rigged Model with Motor6D joints + AnimSaves in Workspace");
      lines.push(`local oldRig = workspace:FindFirstChild("${escapeLuau(rigName)}")`);
      lines.push("if oldRig then oldRig:Destroy() end");
      lines.push("local rig = Instance.new(\"Model\")");
      lines.push(`rig.Name = "${escapeLuau(rigName)}"`);
      lines.push("local boneParts = {}");
      lines.push("local bonePos = {}");

      const isHumanoid = project.rigType === "R15" || project.rigType === "R6";
      if (isHumanoid) {
        lines.push("local hum = Instance.new(\"Humanoid\")");
        lines.push(`hum.RigType = Enum.HumanoidRigType.${project.rigType === "R15" ? "R15" : "R6"}`);
        lines.push("hum.Parent = rig");
        lines.push("local anim = Instance.new(\"Animator\")");
        lines.push("anim.Parent = hum");
      } else {
        lines.push("local ctrl = Instance.new(\"AnimationController\")");
        lines.push("ctrl.Parent = rig");
        lines.push("local anim = Instance.new(\"Animator\")");
        lines.push("anim.Parent = ctrl");
      }

      for (const b of bones) {
        const bound = parts.filter((pt) => pt.bone === b.name);
        const primary = bound[0] || {
          pos: [r4((b.head[0] + b.tail[0]) * 0.5), r4((b.head[1] + b.tail[1]) * 0.5), r4((b.head[2] + b.tail[2]) * 0.5)],
          size: [0.4, 0.4, 0.4],
          color: "#94a3b8",
          opacity: b.role === "root" ? 0 : 1
        };
        const rgb = hexToRgb01(primary.color);
        const transp = primary.opacity !== undefined ? clamp(1 - primary.opacity, 0, 1) : (b.role === "root" ? 1 : 0);
        const pRot = Array.isArray(primary.rot) ? primary.rot : [0, 0, 0];
        const pClass = primary.shape === "wedge" ? "WedgePart" : "Part";
        lines.push("do");
        lines.push(`  local part = Instance.new("${pClass}")`);
        lines.push(`  part.Name = "${escapeLuau(b.name)}"`);
        lines.push(`  part.Size = Vector3.new(${r4(primary.size[0])}, ${r4(primary.size[1])}, ${r4(primary.size[2])})`);
        lines.push(`  part.CFrame = CFrame.new(${r4(primary.pos[0])}, ${r4(primary.pos[1])}, ${r4(primary.pos[2])}) * CFrame.Angles(math.rad(${r4(pRot[0])}), math.rad(${r4(pRot[1])}), math.rad(${r4(pRot[2])}))`);
        lines.push(`  part.Color = Color3.new(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`);
        lines.push(`  part.Material = Enum.Material.${primary.emissive ? "Neon" : "SmoothPlastic"}`);
        lines.push(`  part.Transparency = ${r4(transp)}`);
        lines.push(`  part.Anchored = ${b.parent === null ? "true" : "false"}`);
        lines.push("  part.CanCollide = false");
        lines.push("  part.TopSurface = Enum.SurfaceType.Smooth");
        lines.push("  part.BottomSurface = Enum.SurfaceType.Smooth");
        lines.push("  part.Parent = rig");
        lines.push(`  boneParts["${escapeLuau(b.name)}"] = part`);
        lines.push(`  bonePos["${escapeLuau(b.name)}"] = Vector3.new(${r4(primary.pos[0])}, ${r4(primary.pos[1])}, ${r4(primary.pos[2])})`);
        if (b.parent === null) {
          lines.push("  rig.PrimaryPart = part");
        }
        for (const extra of bound.slice(1)) {
          const eRgb = hexToRgb01(extra.color);
          const eRot = Array.isArray(extra.rot) ? extra.rot : [0, 0, 0];
          const eClass = extra.shape === "wedge" ? "WedgePart" : "Part";
          const eTransp = extra.opacity !== undefined ? clamp(1 - extra.opacity, 0, 1) : 0;
          lines.push("  do");
          lines.push(`    local ep = Instance.new("${eClass}")`);
          lines.push(`    ep.Name = "${escapeLuau(extra.name)}"`);
          lines.push(`    ep.Size = Vector3.new(${r4(extra.size[0])}, ${r4(extra.size[1])}, ${r4(extra.size[2])})`);
          lines.push(`    ep.CFrame = CFrame.new(${r4(extra.pos[0])}, ${r4(extra.pos[1])}, ${r4(extra.pos[2])}) * CFrame.Angles(math.rad(${r4(eRot[0])}), math.rad(${r4(eRot[1])}), math.rad(${r4(eRot[2])}))`);
          lines.push(`    ep.Color = Color3.new(${eRgb[0]}, ${eRgb[1]}, ${eRgb[2]})`);
          lines.push(`    ep.Material = Enum.Material.${extra.emissive ? "Neon" : "SmoothPlastic"}`);
          if (eTransp > 0.01) lines.push(`    ep.Transparency = ${r4(eTransp)}`);
          lines.push("    ep.Anchored = false");
          lines.push("    ep.CanCollide = false");
          lines.push("    ep.Parent = rig");
          lines.push("    local w = Instance.new(\"WeldConstraint\")");
          lines.push("    w.Part0 = part");
          lines.push("    w.Part1 = ep");
          lines.push("    w.Parent = ep");
          lines.push("  end");
        }
        lines.push("end");
      }

      for (const b of bones) {
        if (!b.parent) continue;
        lines.push("do");
        lines.push(`  local p0 = boneParts["${escapeLuau(b.parent)}"]`);
        lines.push(`  local p1 = boneParts["${escapeLuau(b.name)}"]`);
        lines.push("  if p0 and p1 then");
        lines.push(`    local pivot = Vector3.new(${r4(b.head[0])}, ${r4(b.head[1])}, ${r4(b.head[2])})`);
        lines.push("    local m = Instance.new(\"Motor6D\")");
        lines.push(`    m.Name = "${escapeLuau(b.name + "_Joint")}"`);
        lines.push("    m.Part0 = p0");
        lines.push("    m.Part1 = p1");
        lines.push(`    m.C0 = CFrame.new(pivot - bonePos["${escapeLuau(b.parent)}"])`);
        lines.push(`    m.C1 = CFrame.new(pivot - bonePos["${escapeLuau(b.name)}"])`);
        lines.push("    m.Parent = p1");
        lines.push("  end");
        lines.push("end");
      }

      lines.push("local rigSaves = Instance.new(\"Model\")");
      lines.push("rigSaves.Name = \"AnimSaves\"");
      lines.push("rigSaves.Parent = rig");
      lines.push("savedSeq:Clone().Parent = rigSaves");
      lines.push("rig.Parent = workspace");
      lines.push("Selection:Set({ rig })");
      lines.push(`return "Exported rigged model workspace." .. rig.Name .. " + KeyframeSequence ReplicatedStorage.CloudCodeAnimations." .. savedSeq.Name .. " (${frames.length} keyframes)"`);
    } else {
      lines.push("Selection:Set({ savedSeq })");
      lines.push(`return "Exported KeyframeSequence ReplicatedStorage.CloudCodeAnimations." .. savedSeq.Name .. " (${frames.length} keyframes)" .. (attachedToSelected and (" + attached to " .. attachedToSelected .. ".AnimSaves") or "")`);
    }

    return lines.join("\n");
  }

  // =========================================================================
  // 3D Studio Scene Spec & OBJ Parser -> Animation Studio Parts
  // =========================================================================
  function extractPartsFromStudio3DSpec(spec) {
    const out = [];
    if (!spec || !Array.isArray(spec.parts)) return out;
    let idx = 0;

    function walk(list, parentPos) {
      for (const node of list) {
        if (!node || typeof node !== "object") continue;
        const p = Array.isArray(node.position) ? node.position : (Array.isArray(node.pos) ? node.pos : [0, 0, 0]);
        const worldPos = [
          (Number(parentPos[0]) || 0) + (Number(p[0]) || 0),
          (Number(parentPos[1]) || 0) + (Number(p[1]) || 0),
          (Number(parentPos[2]) || 0) + (Number(p[2]) || 0)
        ];
        if (Array.isArray(node.children) && node.children.length > 0) {
          walk(node.children, worldPos);
        } else {
          const sz = Array.isArray(node.size)
            ? node.size
            : (Array.isArray(node.scale) ? node.scale : [node.radius ? node.radius * 2 : 0.8, node.height || (node.radius ? node.radius * 2 : 0.8), node.radius ? node.radius * 2 : 0.8]);
          const col = typeof node.color === "string"
            ? node.color
            : (node.material && typeof node.material.color === "string" ? node.material.color : "#60a5fa");
          out.push({
            id: "s3d_" + (idx++),
            name: String(node.name || ("Part_" + idx)),
            bone: "",
            shape: String(node.type || "box").toLowerCase().includes("sphere") ? "sphere" : "box",
            pos: [r4(worldPos[0]), r4(worldPos[1]), r4(worldPos[2])],
            size: [Math.max(0.08, r4(sz[0])), Math.max(0.08, r4(sz[1])), Math.max(0.08, r4(sz[2]))],
            color: col,
            opacity: 1
          });
        }
      }
    }

    walk(spec.parts, [0, 0, 0]);
    return out;
  }

  // =========================================================================
  // Inverse Kinematics (Analytic 2-Bone & 1-Bone Limb IK + Foot Ground Pinning)
  // Pure math (zero Three.js dependency) so it works identically in UI & tests!
  // =========================================================================
  function vSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function vAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function vScale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function vDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function vCross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }
  function vLen(a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); }
  function vNorm(a) {
    const l = vLen(a);
    return l > 1e-8 ? [a[0] / l, a[1] / l, a[2] / l] : [0, -1, 0];
  }

  function mat3MulVec(m, v) {
    return [
      m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
      m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
      m[6] * v[0] + m[7] * v[1] + m[8] * v[2]
    ];
  }

  function mat3Mul(a, b) {
    return [
      a[0]*b[0]+a[1]*b[3]+a[2]*b[6], a[0]*b[1]+a[1]*b[4]+a[2]*b[7], a[0]*b[2]+a[1]*b[5]+a[2]*b[8],
      a[3]*b[0]+a[4]*b[3]+a[5]*b[6], a[3]*b[1]+a[4]*b[4]+a[5]*b[7], a[3]*b[2]+a[4]*b[5]+a[5]*b[8],
      a[6]*b[0]+a[7]*b[3]+a[8]*b[6], a[6]*b[1]+a[7]*b[4]+a[8]*b[7], a[6]*b[2]+a[7]*b[5]+a[8]*b[8]
    ];
  }

  function mat3Transpose(m) {
    return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
  }

  // Rotation matrix rotating unit vector `from` onto unit vector `to`
  function mat3FromTo(fromRaw, toRaw) {
    const f = vNorm(fromRaw);
    const t = vNorm(toRaw);
    const d = clamp(vDot(f, t), -1, 1);
    if (d > 0.999999) return [1,0,0, 0,1,0, 0,0,1];
    if (d < -0.999999) {
      let ortho = vCross([1, 0, 0], f);
      if (vLen(ortho) < 1e-4) ortho = vCross([0, 0, 1], f);
      const u = vNorm(ortho);
      // 180-deg Rodrigues rotation around u: 2*u*u^T - I
      return [
        2*u[0]*u[0]-1, 2*u[0]*u[1],   2*u[0]*u[2],
        2*u[1]*u[0],   2*u[1]*u[1]-1, 2*u[1]*u[2],
        2*u[2]*u[0],   2*u[2]*u[1],   2*u[2]*u[2]-1
      ];
    }
    const axis = vNorm(vCross(f, t));
    const angle = Math.acos(d);
    const c = Math.cos(angle), s = Math.sin(angle), omc = 1 - c;
    const x = axis[0], y = axis[1], z = axis[2];
    return [
      c + x*x*omc,     x*y*omc - z*s, x*z*omc + y*s,
      y*x*omc + z*s,   c + y*y*omc,   y*z*omc - x*s,
      z*x*omc - y*s,   z*y*omc + x*s, c + z*z*omc
    ];
  }

  // Extract intrinsic XYZ Euler angles (degrees) from 3x3 rotation matrix
  function mat3ToEulerXYZDeg(m) {
    const sy = clamp(m[2], -1, 1);
    const y = Math.asin(sy);
    let x, z;
    if (Math.abs(sy) < 0.99999) {
      x = Math.atan2(-m[5], m[8]);
      z = Math.atan2(-m[1], m[0]);
    } else {
      x = Math.atan2(m[7], m[4]);
      z = 0;
    }
    const RAD2DEG = 180 / Math.PI;
    return [r4(x * RAD2DEG), r4(y * RAD2DEG), r4(z * RAD2DEG)];
  }

  // Compute pure-JS world transform { pos, rotMat } for every bone given poseMap
  function computeBoneWorldTransforms(bones, poseMap) {
    const byName = new Map(bones.map((b) => [b.name, b]));
    const cache = new Map();

    function solve(b) {
      if (cache.has(b.name)) return cache.get(b.name);
      const p = (poseMap && poseMap[b.name]) || { rot: [0, 0, 0], pos: [0, 0, 0] };
      const rot = p.rot || [0, 0, 0];
      const off = p.pos || [0, 0, 0];
      const localR = eulerXYZToMatrix3(rot[0], rot[1], rot[2]);

      if (b.parent && byName.has(b.parent)) {
        const pb = byName.get(b.parent);
        const pw = solve(pb);
        const rel = [
          (b.head[0] - pb.head[0]) + (Number(off[0]) || 0),
          (b.head[1] - pb.head[1]) + (Number(off[1]) || 0),
          (b.head[2] - pb.head[2]) + (Number(off[2]) || 0)
        ];
        const pos = vAdd(pw.pos, mat3MulVec(pw.rotMat, rel));
        const rotMat = mat3Mul(pw.rotMat, localR);
        const res = { pos, rotMat };
        cache.set(b.name, res);
        return res;
      }
      const pos = [
        b.head[0] + (Number(off[0]) || 0),
        b.head[1] + (Number(off[1]) || 0),
        b.head[2] + (Number(off[2]) || 0)
      ];
      const res = { pos, rotMat: localR };
      cache.set(b.name, res);
      return res;
    }

    for (const b of bones) solve(b);
    return cache;
  }

  function getIKChainsForRig(bones) {
    const has = (n) => bones.some((b) => b.name === n);
    const byName = new Map(bones.map((b) => [b.name, b]));
    const chains = [];

    // R15 2-bone legs & arms
    if (has("LeftUpperLeg") && has("LeftLowerLeg")) {
      const foot = byName.get("LeftFoot");
      const low = byName.get("LeftLowerLeg");
      chains.push({
        id: "ik_left_foot",
        label: "Left Foot IK",
        upper: "LeftUpperLeg",
        lower: "LeftLowerLeg",
        effector: foot ? "LeftFoot" : null,
        poleDir: [0, 0, -1],
        isFoot: true,
        defaultTarget: foot ? [...foot.head] : [...low.tail]
      });
    }
    if (has("RightUpperLeg") && has("RightLowerLeg")) {
      const foot = byName.get("RightFoot");
      const low = byName.get("RightLowerLeg");
      chains.push({
        id: "ik_right_foot",
        label: "Right Foot IK",
        upper: "RightUpperLeg",
        lower: "RightLowerLeg",
        effector: foot ? "RightFoot" : null,
        poleDir: [0, 0, -1],
        isFoot: true,
        defaultTarget: foot ? [...foot.head] : [...low.tail]
      });
    }
    if (has("LeftUpperArm") && has("LeftLowerArm")) {
      const hand = byName.get("LeftHand");
      const low = byName.get("LeftLowerArm");
      chains.push({
        id: "ik_left_hand",
        label: "Left Hand IK",
        upper: "LeftUpperArm",
        lower: "LeftLowerArm",
        effector: hand ? "LeftHand" : null,
        poleDir: [0, 0, 1],
        isFoot: false,
        defaultTarget: hand ? [...hand.head] : [...low.tail]
      });
    }
    if (has("RightUpperArm") && has("RightLowerArm")) {
      const hand = byName.get("RightHand");
      const low = byName.get("RightLowerArm");
      chains.push({
        id: "ik_right_hand",
        label: "Right Hand IK",
        upper: "RightUpperArm",
        lower: "RightLowerArm",
        effector: hand ? "RightHand" : null,
        poleDir: [0, 0, 1],
        isFoot: false,
        defaultTarget: hand ? [...hand.head] : [...low.tail]
      });
    }

    // R6 1-bone limbs
    if (!chains.length && has("Left Leg") && has("Right Leg")) {
      for (const item of [
        { id: "ik_r6_lleg", label: "Left Foot IK", upper: "Left Leg", isFoot: true },
        { id: "ik_r6_rleg", label: "Right Foot IK", upper: "Right Leg", isFoot: true },
        { id: "ik_r6_larm", label: "Left Hand IK", upper: "Left Arm", isFoot: false },
        { id: "ik_r6_rarm", label: "Right Hand IK", upper: "Right Arm", isFoot: false }
      ]) {
        const b = byName.get(item.upper);
        if (b) chains.push({ ...item, lower: null, effector: null, poleDir: [0, 0, -1], defaultTarget: [...b.tail] });
      }
    }

    // Quadruped / Dragon limbs
    if (!chains.length) {
      for (const legName of ["FrontLeg_L", "FrontLeg_R", "HindLeg_L", "HindLeg_R"]) {
        const b = byName.get(legName);
        if (b) {
          chains.push({
            id: "ik_" + legName.toLowerCase(),
            label: legName.replace("_", " ") + " IK",
            upper: legName,
            lower: null,
            effector: null,
            poleDir: [0, 0, -1],
            isFoot: true,
            defaultTarget: [...b.tail]
          });
        }
      }
      if (has("Wing_L_Inner") && has("Wing_L_Outer")) {
        const tip = byName.get("Wing_L_Outer");
        chains.push({ id: "ik_wing_l", label: "Left Wing IK", upper: "Wing_L_Inner", lower: "Wing_L_Outer", effector: null, poleDir: [0, 1, 0], isFoot: false, defaultTarget: [...tip.tail] });
      }
      if (has("Wing_R_Inner") && has("Wing_R_Outer")) {
        const tip = byName.get("Wing_R_Outer");
        chains.push({ id: "ik_wing_r", label: "Right Wing IK", upper: "Wing_R_Inner", lower: "Wing_R_Outer", effector: null, poleDir: [0, 1, 0], isFoot: false, defaultTarget: [...tip.tail] });
      }
    }

    return chains;
  }

  // Solves 2-bone (or 1-bone) analytic IK and mutates poseMap with exact Euler rotations
  function solveLimbIK(bones, poseMap, chain, targetPos) {
    if (!chain || !targetPos) return false;
    const byName = new Map(bones.map((b) => [b.name, b]));
    const upperB = byName.get(chain.upper);
    if (!upperB) return false;

    const lowerB = chain.lower ? byName.get(chain.lower) : null;
    const effB = chain.effector ? byName.get(chain.effector) : null;

    // Solve parent world transform first
    const worldBefore = computeBoneWorldTransforms(bones, poseMap);
    const parentW = (upperB.parent && worldBefore.has(upperB.parent))
      ? worldBefore.get(upperB.parent)
      : { pos: [0, 0, 0], rotMat: [1,0,0, 0,1,0, 0,0,1] };
    const upperPos = worldBefore.get(upperB.name).pos;
    const parentRotInv = mat3Transpose(parentW.rotMat);

    // 1-bone aim IK fallback (R6 / quadruped legs)
    if (!lowerB) {
      const bindDir = vNorm(vSub(upperB.tail, upperB.head));
      const worldDir = vNorm(vSub(targetPos, upperPos));
      const localDir = mat3MulVec(parentRotInv, worldDir);
      const localRotMat = mat3FromTo(bindDir, localDir);
      if (!poseMap[upperB.name]) poseMap[upperB.name] = { rot: [0, 0, 0], pos: [0, 0, 0] };
      poseMap[upperB.name].rot = mat3ToEulerXYZDeg(localRotMat);
      return true;
    }

    // 2-bone analytic IK (Law of Cosines)
    const restU = vSub(lowerB.head, upperB.head);
    const restL = effB ? vSub(effB.head, lowerB.head) : vSub(lowerB.tail, lowerB.head);
    const len1 = Math.max(0.05, vLen(restU));
    const len2 = Math.max(0.05, vLen(restL));

    const toTarget = vSub(targetPos, upperPos);
    const rawDist = vLen(toTarget);
    const minDist = Math.abs(len1 - len2) + 0.02;
    const hardMax = (len1 + len2) - 0.005;
    // ozz-animation style anti-pop softening near full limb extension (prevents knee/elbow snapping!)
    const softThresh = hardMax * 0.94;
    let dist = rawDist;
    if (dist > softThresh) {
      const over = dist - softThresh;
      const room = Math.max(0.005, hardMax - softThresh);
      dist = softThresh + room * (1 - Math.exp(-over / room));
    }
    dist = clamp(dist, minDist, hardMax);
    const dirT = rawDist > 1e-6 ? vScale(toTarget, 1 / rawDist) : vNorm(restU);

    // Build orthonormal bend plane using poleDir (knee bends forward -Z, elbow backward +Z)
    const poleWorld = mat3MulVec(parentW.rotMat, chain.poleDir || [0, 0, -1]);
    let bendDir = vSub(poleWorld, vScale(dirT, vDot(poleWorld, dirT)));
    if (vLen(bendDir) < 1e-4) {
      bendDir = vCross(dirT, [1, 0, 0]);
      if (vLen(bendDir) < 1e-4) bendDir = vCross(dirT, [0, 0, 1]);
    }
    bendDir = vNorm(bendDir);

    const cosAlpha = clamp((len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist), -1, 1);
    const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));
    const midPos = vAdd(
      upperPos,
      vAdd(vScale(dirT, len1 * cosAlpha), vScale(bendDir, len1 * sinAlpha))
    );

    const desiredUpperDirWorld = vNorm(vSub(midPos, upperPos));
    const desiredUpperDirLocal = mat3MulVec(parentRotInv, desiredUpperDirWorld);
    const upperLocalR = mat3FromTo(vNorm(restU), desiredUpperDirLocal);

    if (!poseMap[upperB.name]) poseMap[upperB.name] = { rot: [0, 0, 0], pos: [0, 0, 0] };
    poseMap[upperB.name].rot = mat3ToEulerXYZDeg(upperLocalR);

    // Solve lower bone rotation relative to updated upper bone world matrix
    const upperWorldR = mat3Mul(parentW.rotMat, upperLocalR);
    const upperWorldRInv = mat3Transpose(upperWorldR);
    const clampedEnd = vAdd(upperPos, vScale(dirT, dist));
    const desiredLowerDirWorld = vNorm(vSub(clampedEnd, midPos));
    const desiredLowerDirLocal = mat3MulVec(upperWorldRInv, desiredLowerDirWorld);
    const lowerLocalR = mat3FromTo(vNorm(restL), desiredLowerDirLocal);

    if (!poseMap[lowerB.name]) poseMap[lowerB.name] = { rot: [0, 0, 0], pos: [0, 0, 0] };
    poseMap[lowerB.name].rot = mat3ToEulerXYZDeg(lowerLocalR);

    // Keep foot flat/level against ground when isFoot is true!
    if (effB && chain.isFoot) {
      const lowerWorldR = mat3Mul(upperWorldR, lowerLocalR);
      const footLocalR = mat3Transpose(lowerWorldR);
      if (!poseMap[effB.name]) poseMap[effB.name] = { rot: [0, 0, 0], pos: [0, 0, 0] };
      poseMap[effB.name].rot = mat3ToEulerXYZDeg(footLocalR);
    }

    return true;
  }

  // Sample smooth rotation curve values for Graph / Curve Editor
  function sampleBoneCurve(bones, tracks, boneName, totalFrames, sampleCount) {
    const count = Math.max(8, Math.round(Number(sampleCount) || 64));
    const maxF = Math.max(1, Number(totalFrames) || 30);
    const b = bones.find((x) => x.name === boneName);
    if (!b) return [];
    const singleBone = [b];
    const out = [];
    for (let i = 0; i <= count; i++) {
      const f = (i / count) * maxF;
      const p = evaluateTracksAtFrame(singleBone, tracks, f)[boneName] || { rot: [0, 0, 0], pos: [0, 0, 0] };
      out.push({ frame: r4(f), rot: p.rot, pos: p.pos });
    }
    return out;
  }

  const api = {
    ROBLOX_PRIORITIES,
    ROBLOX_EASING_STYLES,
    ROBLOX_EASING_DIRS,
    getRigTemplate,
    detectAutoRigKind,
    autoRigParts,
    evalEasing,
    blendPoseSlerp,
    evaluateTracksAtFrame,
    generatePresetTracks,
    eulerXYZToMatrix3,
    buildKeyframeSequenceRBXMX,
    buildRiggedModelRBXMX,
    buildRobloxSendLuau,
    extractPartsFromStudio3DSpec,
    computeBoneWorldTransforms,
    getIKChainsForRig,
    solveLimbIK,
    sampleBoneCurve
  };

  if (typeof window !== "undefined") window.CCAnimStudioRoblox = api;
  if (typeof globalThis !== "undefined") globalThis.CCAnimStudioRoblox = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
