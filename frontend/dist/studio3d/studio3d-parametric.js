// SPDX-License-Identifier: MIT
/**
 * CloudCode 3D Studio — Parametric High-Poly 3D Sculptor Engine
 * Pure browser JavaScript (strict MV3 CSP safe: zero dynamic code execution, zero external URLs).
 *
 * Coordinate standard:
 *   +Z = forward (nose / front)
 *   -Z = rear (tail / exhausts)
 *   +Y = up (tires / base grounded at exact Y = 0.000)
 *   +X = left (side: +1), -X = right (side: -1)
 *
 * Exposes `window.CCStudio3DParametric`:
 *   - VEHICLE_ARCHETYPES
 *   - buildVehicle(opts, helpers)      -> THREE.Group
 *   - buildAirfoilWing(opts, helpers)  -> THREE.Group
 *   - buildWeapon(opts, helpers)       -> THREE.Group
 *   - buildArchitecture(opts, helpers) -> THREE.Group
 */
(function () {
  "use strict";

  const DEG2RAD = Math.PI / 180;

  function getTHREE() {
    if (typeof THREE !== "undefined" && THREE) return THREE;
    if (typeof window !== "undefined" && window.THREE) return window.THREE;
    if (typeof globalThis !== "undefined" && globalThis.THREE) return globalThis.THREE;
    throw new Error("[CCStudio3DParametric] THREE is not loaded.");
  }

  function getGeo() {
    if (typeof window !== "undefined" && window.CCStudio3DGeo) return window.CCStudio3DGeo;
    if (typeof globalThis !== "undefined" && globalThis.CCStudio3DGeo) return globalThis.CCStudio3DGeo;
    throw new Error("[CCStudio3DParametric] CCStudio3DGeo is not loaded.");
  }

  function safeNum(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function evenSegs(n, lo, hi) {
    const c = clamp(Math.round(safeNum(n, lo)), lo, hi);
    return c % 2 === 0 ? c : c + 1;
  }

  // ==================== VEHICLE ARCHETYPE METADATA ====================

  const VEHICLE_ARCHETYPES = Object.freeze({
    f1_openwheel: Object.freeze({
      id: "f1_openwheel",
      label: "Formula 1 Open-Wheel Racer",
      length: 5.42,
      width: 2.00,
      height: 1.04,
      wheelbase: 3.46,
      frontZ: 1.76,
      rearZ: -1.70,
      groundClearance: 0.055,
      frontWheelR: 0.34,
      rearWheelR: 0.36,
      wheelWidth: 0.35,
      defaultBodyColor: "#ff6b00",
      defaultAccentColor: "#0ea5e9",
      defaultRoofColor: "#171b23",
      defaultFinish: "gloss",
      defaultWing: "f1_multi",
      defaultExhaust: "center_triple",
      defaultSpokeStyle: "straight10",
      defaultRimColor: "#1f242d",
      defaultCaliperColor: "#ff6b00",
      defaultHeadlightColor: "#e0f6ff",
      defaultTaillightColor: "#ff1030"
    }),
    le_mans_lmp: Object.freeze({
      id: "le_mans_lmp",
      label: "Le Mans Hypercar / LMDh Prototype",
      length: 4.98,
      width: 2.02,
      height: 1.15,
      wheelbase: 2.98,
      frontZ: 1.48,
      rearZ: -1.50,
      groundClearance: 0.075,
      frontWheelR: 0.34,
      rearWheelR: 0.355,
      wheelWidth: 0.31,
      defaultBodyColor: "#1d4ed8",
      defaultAccentColor: "#38bdf8",
      defaultRoofColor: "#161b26",
      defaultFinish: "gloss",
      defaultWing: "gt_swan",
      defaultExhaust: "dual",
      defaultSpokeStyle: "turbine",
      defaultRimColor: "#cfd6e2",
      defaultCaliperColor: "#f59e0b",
      defaultHeadlightColor: "#eef9ff",
      defaultTaillightColor: "#ff1638"
    }),
    gt_coupe: Object.freeze({
      id: "gt_coupe",
      label: "GT3 Supercar Coupe",
      length: 4.68,
      width: 2.06,
      height: 1.24,
      wheelbase: 2.68,
      frontZ: 1.34,
      rearZ: -1.34,
      groundClearance: 0.115,
      frontWheelR: 0.345,
      rearWheelR: 0.365,
      wheelWidth: 0.28,
      defaultBodyColor: "#0f766e",
      defaultAccentColor: "#fbbf24",
      defaultRoofColor: "#1b2029",
      defaultFinish: "gloss",
      defaultWing: "gt_swan",
      defaultExhaust: "quad",
      defaultSpokeStyle: "y5",
      defaultRimColor: "#d0d7e2",
      defaultCaliperColor: "#eab308",
      defaultHeadlightColor: "#dcf4ff",
      defaultTaillightColor: "#ff1a3a"
    }),
    hypercar: Object.freeze({
      id: "hypercar",
      label: "Mid-Engine Exotic Hypercar",
      length: 4.76,
      width: 2.08,
      height: 1.14,
      wheelbase: 2.74,
      frontZ: 1.38,
      rearZ: -1.36,
      groundClearance: 0.095,
      frontWheelR: 0.345,
      rearWheelR: 0.375,
      wheelWidth: 0.31,
      defaultBodyColor: "#e8edf5",
      defaultAccentColor: "#f97316",
      defaultRoofColor: "#171b22",
      defaultFinish: "metallic",
      defaultWing: "ducktail",
      defaultExhaust: "center_triple",
      defaultSpokeStyle: "turbine",
      defaultRimColor: "#242a36",
      defaultCaliperColor: "#f97316",
      defaultHeadlightColor: "#f0f9ff",
      defaultTaillightColor: "#ff1e3c"
    }),
    muscle: Object.freeze({
      id: "muscle",
      label: "Widebody Muscle Track Coupe",
      length: 4.86,
      width: 2.04,
      height: 1.35,
      wheelbase: 2.80,
      frontZ: 1.42,
      rearZ: -1.38,
      groundClearance: 0.135,
      frontWheelR: 0.36,
      rearWheelR: 0.375,
      wheelWidth: 0.30,
      defaultBodyColor: "#4c1d95",
      defaultAccentColor: "#f8fafc",
      defaultRoofColor: "#4c1d95",
      defaultFinish: "metallic",
      defaultWing: "ducktail",
      defaultExhaust: "dual",
      defaultSpokeStyle: "y5",
      defaultRimColor: "#2c313d",
      defaultCaliperColor: "#ef4444",
      defaultHeadlightColor: "#fff8dc",
      defaultTaillightColor: "#ff1832"
    }),
    rally_hatch: Object.freeze({
      id: "rally_hatch",
      label: "WRC Widebody Rally Hatchback",
      length: 4.18,
      width: 1.96,
      height: 1.46,
      wheelbase: 2.54,
      frontZ: 1.28,
      rearZ: -1.26,
      groundClearance: 0.175,
      frontWheelR: 0.35,
      rearWheelR: 0.35,
      wheelWidth: 0.27,
      defaultBodyColor: "#1e40af",
      defaultAccentColor: "#facc15",
      defaultRoofColor: "#111827",
      defaultFinish: "gloss",
      defaultWing: "rally_double",
      defaultExhaust: "dual",
      defaultSpokeStyle: "straight10",
      defaultRimColor: "#f1f5f9",
      defaultCaliperColor: "#ef4444",
      defaultHeadlightColor: "#fffbe6",
      defaultTaillightColor: "#ff1e38"
    }),
    cyberpunk: Object.freeze({
      id: "cyberpunk",
      label: "Cyberpunk Low Wedge Interceptor",
      length: 4.82,
      width: 2.12,
      height: 1.12,
      wheelbase: 2.78,
      frontZ: 1.40,
      rearZ: -1.38,
      groundClearance: 0.095,
      frontWheelR: 0.35,
      rearWheelR: 0.38,
      wheelWidth: 0.32,
      defaultBodyColor: "#181d28",
      defaultAccentColor: "#00f0ff",
      defaultRoofColor: "#111520",
      defaultFinish: "satin",
      defaultWing: "ducktail",
      defaultExhaust: "dual",
      defaultSpokeStyle: "turbine",
      defaultRimColor: "#252b38",
      defaultCaliperColor: "#00f0ff",
      defaultHeadlightColor: "#00f0ff",
      defaultTaillightColor: "#ff1e7a"
    }),
    offroad_buggy: Object.freeze({
      id: "offroad_buggy",
      label: "Baja Trophy Truck / Off-Road Racer",
      length: 4.66,
      width: 2.18,
      height: 1.76,
      wheelbase: 2.94,
      frontZ: 1.46,
      rearZ: -1.48,
      groundClearance: 0.36,
      frontWheelR: 0.44,
      rearWheelR: 0.44,
      wheelWidth: 0.34,
      defaultBodyColor: "#c29b61",
      defaultAccentColor: "#d9480f",
      defaultRoofColor: "#1e242e",
      defaultFinish: "matte",
      defaultWing: "none",
      defaultExhaust: "dual",
      defaultSpokeStyle: "straight10",
      defaultRimColor: "#1f242c",
      defaultCaliperColor: "#f97316",
      defaultHeadlightColor: "#fff8e0",
      defaultTaillightColor: "#ff2432"
    })
  });

  // ==================== DEFENSIVE HELPERS & MATERIALS ====================

  function createRuntimeHelpers(helpers) {
    const T = getTHREE();
    const h = helpers || {};

    function defaultEnvMapIntensity(m, r, cc) {
      if (m <= 0.08 && r >= 0.75 && cc <= 0.05) return 0.35;
      if (cc >= 0.35 || m >= 0.45) return 1.25;
      return 0.78;
    }

    const makeTexture = typeof h.makeTexture === "function"
      ? h.makeTexture
      : function () { return null; };

    const makeMat = typeof h.makeMat === "function"
      ? h.makeMat
      : function fallbackMakeMat(spec) {
          const s = spec || {};
          const opacity = typeof s.opacity === "number" ? clamp(s.opacity, 0.02, 1) : 1;
          const transparent = Boolean(s.transparent) || opacity < 0.999;
          const metalness = typeof s.metalness === "number" ? clamp(s.metalness, 0, 1) : 0.12;
          const roughness = typeof s.roughness === "number" ? clamp(s.roughness, 0.02, 1) : 0.45;
          const clearcoat = typeof s.clearcoat === "number" ? clamp(s.clearcoat, 0, 1) : 0;
          const clearcoatRoughness = typeof s.clearcoatRoughness === "number" ? clamp(s.clearcoatRoughness, 0, 1) : 0.12;
          const hasExplicitEnv = typeof s.envMapIntensity === "number";
          const envMapIntensity = hasExplicitEnv
            ? clamp(s.envMapIntensity, 0, 5)
            : defaultEnvMapIntensity(metalness, roughness, clearcoat);

          const Ctor = typeof T.MeshPhysicalMaterial === "function"
            ? T.MeshPhysicalMaterial
            : T.MeshStandardMaterial;

          const matOpts = {
            color: new T.Color(s.color !== undefined ? s.color : 0xcfd6e2),
            metalness: metalness,
            roughness: roughness,
            envMapIntensity: envMapIntensity,
            emissive: new T.Color(s.emissive !== undefined ? s.emissive : 0x000000),
            emissiveIntensity: typeof s.emissiveIntensity === "number"
              ? clamp(s.emissiveIntensity, 0, 10)
              : (s.emissive ? 1.0 : 0),
            opacity: opacity,
            transparent: transparent,
            flatShading: Boolean(s.flatShading),
            side: s.doubleSided ? T.DoubleSide : T.FrontSide
          };
          if (Ctor === T.MeshPhysicalMaterial) {
            matOpts.clearcoat = clearcoat;
            matOpts.clearcoatRoughness = clearcoatRoughness;
          }
          const mat = new Ctor(matOpts);

          const texName = s.texture ? String(s.texture).toLowerCase() : "none";
          const rep = Array.isArray(s.repeat)
            ? [safeNum(s.repeat[0], 1), safeNum(s.repeat[1], 1)]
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
        };

    const registerMesh = typeof h.registerMesh === "function"
      ? h.registerMesh
      : function fallbackRegisterMesh(mesh, spec) {
          if (!mesh || !mesh.isMesh) return mesh;
          const s = spec || {};
          mesh.castShadow = s.castShadow !== false;
          mesh.receiveShadow = s.receiveShadow !== false;
          if (mesh.material && !mesh.userData.pbrMaterial) {
            mesh.userData.pbrMaterial = mesh.material;
          }
          if (!mesh.userData.partType) {
            mesh.userData.partType = s.partType || "mesh";
          }
          return mesh;
        };

    function addMesh(parent, name, geom, mat, opts) {
      const o = opts || {};
      const mesh = new T.Mesh(geom, mat);
      mesh.name = name;
      mesh.castShadow = o.castShadow !== false;
      mesh.receiveShadow = o.receiveShadow !== false;
      if (o.pos) mesh.position.set(o.pos[0], o.pos[1], o.pos[2]);
      if (o.rotDeg) {
        mesh.rotation.set(
          o.rotDeg[0] * DEG2RAD,
          o.rotDeg[1] * DEG2RAD,
          o.rotDeg[2] * DEG2RAD
        );
      }
      if (o.scale) mesh.scale.set(o.scale[0], o.scale[1], o.scale[2]);
      mesh.userData.partType = o.partType || "mesh";
      mesh.userData.pbrMaterial = mat;
      registerMesh(mesh, o);
      if (parent) parent.add(mesh);
      return mesh;
    }

    function registerWheelGroup(wheelGroup) {
      if (!wheelGroup) return wheelGroup;
      wheelGroup.traverse(function (node) {
        if (!node.isMesh) return;
        const m = node.material;
        if (m && node.name && node.name.indexOf("_Tire") !== -1) {
          // Enforce matte vulcanized rubber always (never shiny plastic/silver!)
          m.metalness = 0.02;
          m.roughness = 0.86;
          m.envMapIntensity = 0.35;
          if ("clearcoat" in m) m.clearcoat = 0;
          m.userData = Object.assign(m.userData || {}, { explicitEnvMapIntensity: true });
        }
        node.castShadow = true;
        node.receiveShadow = true;
        node.userData.pbrMaterial = m;
        registerMesh(node, { castShadow: true, receiveShadow: true, partType: "mesh" });
      });
      return wheelGroup;
    }

    return { T: T, geo: getGeo(), makeMat: makeMat, makeTexture: makeTexture, registerMesh: registerMesh, addMesh: addMesh, registerWheelGroup: registerWheelGroup };
  }

  function finishPreset(finishName) {
    const f = String(finishName || "gloss").toLowerCase();
    if (f === "metallic") {
      return { metalness: 0.66, roughness: 0.18, clearcoat: 0.92, clearcoatRoughness: 0.08, envMapIntensity: 1.45 };
    }
    if (f === "satin") {
      return { metalness: 0.36, roughness: 0.34, clearcoat: 0.24, clearcoatRoughness: 0.28, envMapIntensity: 0.92 };
    }
    if (f === "matte") {
      return { metalness: 0.08, roughness: 0.68, clearcoat: 0.0, clearcoatRoughness: 0.50, envMapIntensity: 0.50 };
    }
    if (f === "chrome") {
      return { metalness: 0.96, roughness: 0.07, clearcoat: 0.85, clearcoatRoughness: 0.04, envMapIntensity: 1.65 };
    }
    return { metalness: 0.34, roughness: 0.13, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 1.32 };
  }

  function buildVehiclePalette(opts, cfg, rt) {
    const fin = finishPreset(opts.finish || cfg.defaultFinish);
    const bodyTex = opts.bodyTexture && String(opts.bodyTexture).toLowerCase() !== "none"
      ? String(opts.bodyTexture).toLowerCase()
      : "none";
    const bodyColor = opts.bodyColor || cfg.defaultBodyColor;
    const accentColor = opts.accentColor || cfg.defaultAccentColor;
    const roofColor = opts.roofColor || (cfg.defaultRoofColor === cfg.defaultBodyColor ? bodyColor : cfg.defaultRoofColor);
    const hlColor = opts.headlightColor || cfg.defaultHeadlightColor;
    const tlColor = opts.taillightColor || cfg.defaultTaillightColor;
    const glassTint = opts.glassTint || "#0a111d";

    const bodySpec = Object.assign({ color: bodyColor }, fin);
    if (bodyTex !== "none") {
      bodySpec.texture = bodyTex;
      bodySpec.repeat = bodyTex === "carbon" ? [5, 5] : [3, 3];
    }

    const roofIsCarbon = !opts.roofColor && (
      cfg.id === "gt_coupe" || cfg.id === "le_mans_lmp" || cfg.id === "hypercar" || cfg.id === "f1_openwheel"
    );

    return {
      bodyPaint: rt.makeMat(bodySpec),
      accentPaint: rt.makeMat(Object.assign({ color: accentColor }, finishPreset(opts.finish === "matte" ? "satin" : "gloss"))),
      roofPaint: roofIsCarbon
        ? rt.makeMat({ color: "#282e3a", metalness: 0.26, roughness: 0.28, clearcoat: 0.62, clearcoatRoughness: 0.14, texture: "carbon", repeat: [4, 4], envMapIntensity: 0.98 })
        : rt.makeMat(Object.assign({ color: roofColor }, fin)),
      carbon: rt.makeMat({ color: "#2a303c", metalness: 0.26, roughness: 0.30, clearcoat: 0.55, clearcoatRoughness: 0.16, texture: "carbon", repeat: [4, 4], envMapIntensity: 0.95 }),
      carbonDark: rt.makeMat({ color: "#171b23", metalness: 0.22, roughness: 0.38, clearcoat: 0.32, clearcoatRoughness: 0.22, texture: "carbon", repeat: [3, 3], envMapIntensity: 0.74 }),
      matteLiner: rt.makeMat({ color: "#0b0d12", metalness: 0.02, roughness: 0.90, envMapIntensity: 0.28 }),
      cockpitMatte: rt.makeMat({ color: "#13171f", metalness: 0.04, roughness: 0.86, envMapIntensity: 0.32 }),
      glass: rt.makeMat({ color: glassTint, metalness: 0.14, roughness: 0.04, clearcoat: 1.0, clearcoatRoughness: 0.03, opacity: 0.56, transparent: true, envMapIntensity: 1.45 }),
      headlightHousing: rt.makeMat({ color: "#0e121a", metalness: 0.40, roughness: 0.16, clearcoat: 0.95, clearcoatRoughness: 0.05, envMapIntensity: 1.15 }),
      headlightLED: rt.makeMat({ color: hlColor, emissive: hlColor, emissiveIntensity: 3.6, roughness: 0.08, metalness: 0.0 }),
      taillightLED: rt.makeMat({ color: tlColor, emissive: tlColor, emissiveIntensity: 3.6, roughness: 0.10, metalness: 0.0 }),
      amberLED: rt.makeMat({ color: "#ffb020", emissive: "#ff9500", emissiveIntensity: 3.0, roughness: 0.10, metalness: 0.0 }),
      titanium: rt.makeMat({ color: "#c8d0dc", metalness: 0.94, roughness: 0.17, envMapIntensity: 1.38 }),
      steelDark: rt.makeMat({ color: "#323946", metalness: 0.84, roughness: 0.32, envMapIntensity: 1.05 }),
      aluminum: rt.makeMat({ color: "#bcc5d2", metalness: 0.86, roughness: 0.28, texture: "metal", repeat: [2, 2], envMapIntensity: 1.18 }),
      grilleMesh: rt.makeMat({ color: "#141820", metalness: 0.58, roughness: 0.46, envMapIntensity: 0.60 }),
      mudflapMat: rt.makeMat({ color: accentColor, metalness: 0.04, roughness: 0.78, envMapIntensity: 0.36 })
    };
  }

  // ==================== SHARED GEOMETRY BUILDERS ====================

  function makeExtrudeGeom(T, geo, points2D, depth, bevelOpts, centerZ) {
    const shape = new T.Shape();
    shape.moveTo(points2D[0][0], points2D[0][1]);
    for (let i = 1; i < points2D.length; i++) {
      shape.lineTo(points2D[i][0], points2D[i][1]);
    }
    shape.closePath();
    const b = bevelOpts === false ? null : (bevelOpts || { thickness: 0.008, size: 0.008, segments: 2 });
    const g = new T.ExtrudeGeometry(shape, {
      depth: Math.max(0.004, depth),
      bevelEnabled: Boolean(b),
      bevelThickness: b ? safeNum(b.thickness, 0.008) : 0,
      bevelSize: b ? safeNum(b.size, 0.008) : 0,
      bevelSegments: b ? Math.max(1, Math.round(safeNum(b.segments, 2))) : 1,
      curveSegments: 16
    });
    if (centerZ !== false) g.translate(0, 0, -depth * 0.5);
    g.computeVertexNormals();
    geo.autoBoxUVs(g);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }

  /**
   * Builds a true NACA-inspired cambered downforce airfoil 2D profile for `geo.sweep` along +X
   * with `upHint: [0, 1, 0]` (where -u is +Z leading edge, +u is -Z trailing edge, +v is +Y up).
   */
  function makeAirfoilProfile(chord, camber, thickness, gurney) {
    const c = Math.max(0.06, safeNum(chord, 0.36));
    const cam = safeNum(camber, 0.075) * c;
    const th = safeNum(thickness, 0.115) * c;
    const gLip = gurney !== false ? c * 0.028 : 0;
    return [
      [-0.48 * c, 0.01 * th],
      [-0.42 * c, 0.44 * th],
      [-0.26 * c, 0.62 * th],
      [-0.04 * c, 0.56 * th + 0.10 * cam],
      [0.20 * c, 0.48 * th + 0.35 * cam],
      [0.44 * c, 0.42 * th + 0.72 * cam],
      [0.52 * c, 0.50 * th + cam + gLip],
      [0.53 * c, 0.22 * th + cam * 0.72],
      [0.32 * c, -0.05 * th + cam * 0.32],
      [0.06 * c, -0.34 * th - 0.12 * cam],
      [-0.20 * c, -0.46 * th - 0.18 * cam],
      [-0.38 * c, -0.34 * th],
      [-0.46 * c, -0.14 * th]
    ];
  }

  function makeCircleProfile(r, segs) {
    const n = Math.max(6, Math.round(safeNum(segs, 12)));
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    return pts;
  }

  function makeOvalProfile(rx, ry, segs) {
    const n = Math.max(6, Math.round(safeNum(segs, 12)));
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      pts.push([Math.cos(a) * rx, Math.sin(a) * ry]);
    }
    return pts;
  }

  function scaleStations(stations, sx, sy, sz, yOffset) {
    const yOff = safeNum(yOffset, 0);
    return stations.map(function (st) {
      return {
        z: st.z * sz,
        points: st.points.map(function (p) {
          return [p[0] * sx, p[1] * sy + yOff];
        })
      };
    });
  }

  function makeHeadlightGrid(side, rows, cols, zFront, zBack, xInF, xOutF, xInB, xOutB, sweepBack) {
    const grid = [];
    const sw = safeNum(sweepBack, 0.10);
    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1);
      const zBase = lerp(zFront, zBack, v);
      const xIn = lerp(xInF, xInB, v);
      const xOut = lerp(xOutF, xOutB, v);
      const row = [];
      for (let c = 0; c < cols; c++) {
        const u = c / (cols - 1);
        const x = lerp(xIn, xOut, u) * side;
        const z = zBase - u * sw;
        row.push([x, z]);
      }
      grid.push(row);
    }
    return grid;
  }

  function addWheelWellLiner(parent, name, xInnerWall, yCenter, zCenter, archR, linerDepth, side, mat, rt) {
    const grp = new rt.T.Group();
    grp.name = name;
    const archPts = [];
    const steps = 12;
    const startAng = -Math.PI * 0.50;
    const endAng = Math.PI * 0.50;
    const archX = side * (xInnerWall + linerDepth * 0.50);
    for (let i = 0; i <= steps; i++) {
      const a = lerp(startAng, endAng, i / steps);
      const py = Math.max(0.14, yCenter + Math.cos(a) * archR);
      const pz = zCenter + Math.sin(a) * archR;
      archPts.push([archX, py, pz]);
    }
    const hw = linerDepth * 0.54;
    // With path in YZ plane and upHint=[side,0,0], N is radial (u) and B is axial ±X (v)
    const archGeom = rt.geo.sweep(
      [[-0.012, -hw], [0.012, -hw], [0.012, hw], [-0.012, hw]],
      archPts,
      { tubularSegments: 16, upHint: [side, 0, 0] }
    );
    rt.addMesh(grp, name + "_Arch", archGeom, mat, { castShadow: false, receiveShadow: true });
    const wallGeom = rt.geo.bevelBox(0.055, archR * 1.15, archR * 1.72, 0.015, 2);
    rt.addMesh(grp, name + "_BackWall", wallGeom, mat, {
      pos: [side * xInnerWall, Math.max(0.36, yCenter + 0.05), zCenter],
      castShadow: false,
      receiveShadow: true
    });
    parent.add(grp);
    return grp;
  }

  function addFenderLip(parent, name, xEdge, yCenter, zCenter, archR, side, mat, rt, arcLimitRad) {
    const pts = [];
    const steps = 14;
    const lim = arcLimitRad !== undefined ? arcLimitRad : (Math.PI * 0.48);
    const startAng = -lim;
    const endAng = lim;
    for (let i = 0; i <= steps; i++) {
      const a = lerp(startAng, endAng, i / steps);
      const py = Math.max(0.15, yCenter + Math.cos(a) * archR);
      const pz = zCenter + Math.sin(a) * archR;
      const topTuck = Math.pow(Math.max(0, Math.cos(a)), 2) * 0.022;
      pts.push([side * (xEdge - topTuck), py, pz]);
    }
    // u = radial thickness, v = axial flange width along ±X
    const lipGeom = rt.geo.sweep(
      [[-0.012, -0.020], [0.012, -0.018], [0.011, 0.018], [-0.011, 0.020]],
      pts,
      { tubularSegments: 20, upHint: [side, 0, 0] }
    );
    return rt.addMesh(parent, name, lipGeom, mat);
  }

  function addExhaustCluster(parent, style, y, zRear, halfSpan, mat, innerMat, rt) {
    const s = String(style || "quad").toLowerCase();
    const tipR = s === "dual" ? 0.062 : (s === "center_triple" ? 0.048 : 0.050);
    const tipLen = 0.22;
    const prof = [
      [-tipLen * 0.55, tipR * 0.84],
      [tipLen * 0.45, tipR * 0.90],
      [tipLen * 0.50, tipR * 0.98],
      [tipLen * 0.44, tipR * 1.02],
      [-tipLen * 0.55, tipR * 0.96]
    ];
    let xs;
    if (s === "dual") {
      xs = [halfSpan, -halfSpan];
    } else if (s === "center_triple") {
      xs = [-tipR * 2.35, 0, tipR * 2.35];
    } else {
      xs = [halfSpan, halfSpan - tipR * 2.5, -halfSpan + tipR * 2.5, -halfSpan];
    }
    for (let i = 0; i < xs.length; i++) {
      const g = rt.geo.hollowRevolve(prof, { axis: "z", segments: 28 });
      rt.addMesh(parent, "ExhaustTip_" + (i + 1), g, mat, { pos: [xs[i], y, zRear] });
      const coreG = new rt.T.CylinderGeometry(tipR * 0.78, tipR * 0.78, tipLen * 0.45, 18);
      coreG.rotateX(Math.PI * 0.5);
      rt.addMesh(parent, "ExhaustCore_" + (i + 1), coreG, innerMat, { pos: [xs[i], y, zRear + 0.03] });
    }
  }

  function addConformalLivery(parent, bodyMesh, livery, zMin, zMax, maxHalfW, accentMat, rt) {
    const liv = String(livery || "none").toLowerCase();
    if (liv === "none" || !bodyMesh) return;
    bodyMesh.updateMatrixWorld(true);

    if (liv === "center_stripe") {
      const rows = 14;
      const cols = 6;
      const hw = Math.min(0.18, maxHalfW * 0.24);
      const grid = [];
      for (let r = 0; r < rows; r++) {
        const z = lerp(zMin, zMax, r / (rows - 1));
        const row = [];
        for (let c = 0; c < cols; c++) {
          row.push([lerp(-hw, hw, c / (cols - 1)), z]);
        }
        grid.push(row);
      }
      const g = rt.geo.conformalPatch(bodyMesh, grid, { offsetIn: -0.004, offsetOut: 0.008, yStart: 5 });
      rt.addMesh(parent, "Livery_CenterStripe", g, accentMat, { castShadow: false });
    } else if (liv === "twin_stripe") {
      const rows = 14;
      const cols = 4;
      const inner = Math.min(0.045, maxHalfW * 0.06);
      const outer = Math.min(0.175, maxHalfW * 0.22);
      for (let side = -1; side <= 1; side += 2) {
        const grid = [];
        for (let r = 0; r < rows; r++) {
          const z = lerp(zMin, zMax, r / (rows - 1));
          const row = [];
          for (let c = 0; c < cols; c++) {
            const x = lerp(inner, outer, c / (cols - 1)) * side;
            row.push([x, z]);
          }
          grid.push(row);
        }
        const g = rt.geo.conformalPatch(bodyMesh, grid, { offsetIn: -0.004, offsetOut: 0.008, yStart: 5 });
        rt.addMesh(parent, side > 0 ? "Livery_TwinStripe_L" : "Livery_TwinStripe_R", g, accentMat, { castShadow: false });
      }
    } else if (liv === "two_tone") {
      const rows = 14;
      const cols = 8;
      const hw = maxHalfW * 0.56;
      const grid = [];
      for (let r = 0; r < rows; r++) {
        const z = lerp(zMin, zMax, r / (rows - 1));
        const row = [];
        for (let c = 0; c < cols; c++) {
          row.push([lerp(-hw, hw, c / (cols - 1)), z]);
        }
        grid.push(row);
      }
      const g = rt.geo.conformalPatch(bodyMesh, grid, { offsetIn: -0.004, offsetOut: 0.008, yStart: 5 });
      rt.addMesh(parent, "Livery_TwoToneCap", g, accentMat, { castShadow: false });
    }
  }

  function addStaggeredWheels(parent, cfg, dims, opts, rt) {
    const segs = evenSegs(opts.wheelSegments || 28, 24, 48);
    const tireColor = opts.tireColor || "#141518";
    const rimColor = opts.rimColor || cfg.defaultRimColor;
    const caliperColor = opts.caliperColor || cfg.defaultCaliperColor;
    const spokeStyle = opts.spokeStyle || cfg.defaultSpokeStyle;
    const rimSpokes = opts.rimSpokes !== undefined ? safeNum(opts.rimSpokes, 5) : 5;

    const specs = [
      { name: "Wheel_FrontLeft",  pos: [ dims.frontTrack, dims.frontWheelR, dims.frontZ], r: dims.frontWheelR, w: dims.frontWheelW, side:  1 },
      { name: "Wheel_FrontRight", pos: [-dims.frontTrack, dims.frontWheelR, dims.frontZ], r: dims.frontWheelR, w: dims.frontWheelW, side: -1 },
      { name: "Wheel_RearLeft",   pos: [ dims.rearTrack,  dims.rearWheelR,  dims.rearZ],  r: dims.rearWheelR,  w: dims.rearWheelW,  side:  1 },
      { name: "Wheel_RearRight",  pos: [-dims.rearTrack,  dims.rearWheelR,  dims.rearZ],  r: dims.rearWheelR,  w: dims.rearWheelW,  side: -1 }
    ];

    const out = [];
    for (let i = 0; i < specs.length; i++) {
      const sp = specs[i];
      const w = rt.geo.wheelAssembly({
        name: sp.name,
        radius: sp.r,
        width: sp.w,
        side: sp.side,
        tireColor: tireColor,
        rimColor: rimColor,
        rimSpokes: rimSpokes,
        spokeStyle: spokeStyle,
        caliperColor: caliperColor,
        brakeDisc: true,
        segments: segs
      });
      w.position.set(sp.pos[0], sp.pos[1], sp.pos[2]);
      rt.registerWheelGroup(w);
      parent.add(w);
      out.push(w);
    }
    return out;
  }

  // ==================== 2. PARAMETRIC AIRFOIL WING GENERATOR ====================

  function buildAirfoilWing(opts, helpers) {
    const rt = createRuntimeHelpers(helpers);
    const T = rt.T;
    const geo = rt.geo;
    const o = opts || {};

    const name = String(o.name || "AirfoilWing");
    const style = String(o.style || "gt_swan").toLowerCase();
    const span = clamp(safeNum(o.span, 1.92), 0.50, 3.60);
    const chord = clamp(safeNum(o.chord, 0.36), 0.14, 0.85);
    const height = clamp(safeNum(o.height, 0.32), 0.06, 1.10);
    const mountY = safeNum(o.mountY, 0.0);
    const mountZ = safeNum(o.mountZ, 0.0);
    const tex = o.texture !== undefined ? o.texture : "carbon";

    const wingMat = o._wingMat || rt.makeMat({
      color: o.color || "#2a303c",
      metalness: 0.26,
      roughness: 0.28,
      clearcoat: 0.58,
      clearcoatRoughness: 0.14,
      texture: tex,
      repeat: [3, 3],
      envMapIntensity: 0.96
    });
    const endplateMat = o._endplateMat || rt.makeMat({
      color: o.endplateColor || o.color || "#2a303c",
      metalness: 0.34,
      roughness: 0.16,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.24
    });
    const pylonMat = o._pylonMat || rt.makeMat({
      color: o.pylonColor || "#171b23",
      metalness: 0.24,
      roughness: 0.36,
      clearcoat: 0.35,
      texture: "carbon",
      repeat: [2, 2],
      envMapIntensity: 0.78
    });
    const flapMat = o._flapMat || endplateMat;

    const grp = new T.Group();
    grp.name = name;
    grp.userData.partType = "airfoilWing";

    const hs = span * 0.5;
    const wingY = mountY + height;

    if (style === "ducktail") {
      // Integrated smooth-lofted upturned rear ducktail lip (100% solid & flush on rear deck)
      const kickH = Math.max(0.09, height * 0.52);
      const stations = [
        { z: mountZ - chord * 0.44, points: [[0, mountY + kickH], [hs * 0.48, mountY + kickH * 0.96], [hs * 0.88, mountY + kickH * 0.78], [hs * 0.96, mountY + kickH * 0.42], [hs * 0.94, mountY - 0.02], [0, mountY - 0.025]] },
        { z: mountZ - chord * 0.12, points: [[0, mountY + kickH * 0.66], [hs * 0.50, mountY + kickH * 0.64], [hs * 0.92, mountY + kickH * 0.50], [hs * 0.99, mountY + kickH * 0.22], [hs * 0.96, mountY - 0.025], [0, mountY - 0.03]] },
        { z: mountZ + chord * 0.34, points: [[0, mountY + kickH * 0.20], [hs * 0.52, mountY + kickH * 0.19], [hs * 0.90, mountY + kickH * 0.14], [hs * 0.94, mountY + 0.01], [hs * 0.90, mountY - 0.025], [0, mountY - 0.03]] }
      ];
      const duckG = geo.smoothLoft(stations, { mirrorX: true, subdivU: 22, subdivV: 20, closedV: true, capStart: true, capEnd: true });
      rt.addMesh(grp, name + "_DucktailBody", duckG, wingMat);
      return grp;
    }

    if (style === "f1_multi") {
      // Modern Formula 1 Twin-Element DRS Rear Wing + Central Swan-Neck Pillar + Beam Wing + Sculpted Endplates
      const mainProf = makeAirfoilProfile(chord, 0.085, 0.11, false);
      const mainPath = [
        [-hs + 0.008, wingY - 0.010, mountZ],
        [-hs * 0.45, wingY + 0.004, mountZ - 0.008],
        [0, wingY + 0.010, mountZ - 0.012],
        [hs * 0.45, wingY + 0.004, mountZ - 0.008],
        [hs - 0.008, wingY - 0.010, mountZ]
      ];
      rt.addMesh(grp, name + "_MainPlane", geo.sweep(mainProf, mainPath, { tubularSegments: 32, upHint: [0, 1, 0] }), wingMat);

      // Upper DRS Flap (higher angle of attack, extends cleanly into both endplates & center DRS pod)
      const flapChord = chord * 0.56;
      const flapProf = makeAirfoilProfile(flapChord, 0.15, 0.095, true);
      const flapY = wingY + chord * 0.27;
      const flapZ = mountZ - chord * 0.29;
      const flapPath = [
        [-hs + 0.008, flapY - 0.008, flapZ],
        [0, flapY + 0.006, flapZ - 0.010],
        [hs - 0.008, flapY - 0.008, flapZ]
      ];
      rt.addMesh(grp, name + "_DRSFlap", geo.sweep(flapProf, flapPath, { tubularSegments: 28, upHint: [0, 1, 0] }), flapMat);

      // Central DRS Actuator Pod bridging MainPlane and DRSFlap (zero gap!)
      const drsPodG = geo.bevelBox(0.056, chord * 0.34, chord * 0.58, 0.014, 3);
      rt.addMesh(grp, name + "_DRSActuatorPod", drsPodG, pylonMat, { pos: [0, wingY + chord * 0.15, mountZ - chord * 0.12] });

      // Central Heavy-Duty F1 Swan-Neck Pillar anchored deep into mountY
      const pillarProf = [
        [-0.018, -0.058], [0.018, -0.058], [0.022, 0.0], [0.018, 0.058], [-0.018, 0.058], [-0.022, 0.0]
      ];
      const pillarPath = [
        [0, mountY - 0.05, mountZ + chord * 0.42],
        [0, mountY + height * 0.48, mountZ + chord * 0.36],
        [0, wingY + 0.055, mountZ + chord * 0.20],
        [0, wingY + 0.068, mountZ + 0.01],
        [0, wingY + 0.012, mountZ - 0.02]
      ];
      rt.addMesh(grp, name + "_CenterSwanPylon", geo.sweep(pillarProf, pillarPath, { tubularSegments: 22, scaleStart: 1.08, scaleEnd: 0.72, upHint: [0, 0, 1] }), pylonMat);

      // Lower Beam Wing linking central pillar cleanly into lower endplate skirts
      const beamProf = makeAirfoilProfile(chord * 0.58, 0.07, 0.10, false);
      const beamY = mountY + height * 0.34;
      const beamPath = [
        [-hs + 0.010, beamY, mountZ + chord * 0.08],
        [0, beamY + 0.015, mountZ + chord * 0.12],
        [hs - 0.010, beamY, mountZ + chord * 0.08]
      ];
      rt.addMesh(grp, name + "_BeamWing", geo.sweep(beamProf, beamPath, { tubularSegments: 24, upHint: [0, 1, 0] }), pylonMat);

      // Flush Sculpted Curved F1 Endplates spanning BeamWing -> MainPlane -> DRSFlap
      // With rotDeg: [0, -90, 0], +u maps to +Z (leading edge) and -u maps to -Z (trailing edge / DRS flap!)
      const epTop = flapY + chord * 0.18 - wingY;
      const epBot = -(height * 0.78);
      const epPts = [
        [-chord * 0.56, epBot + 0.04],
        [ chord * 0.50, epBot],
        [ chord * 0.56, 0.04],
        [ chord * 0.36, epTop * 0.88],
        [-chord * 0.62, epTop]
      ];
      const epGeom = makeExtrudeGeom(T, geo, epPts, 0.020, { thickness: 0.005, size: 0.005, segments: 2 }, true);
      for (let side = -1; side <= 1; side += 2) {
        rt.addMesh(grp, side > 0 ? name + "_Endplate_L" : name + "_Endplate_R", epGeom, endplateMat, {
          pos: [side * (hs - 0.008), wingY, mountZ - chord * 0.08],
          rotDeg: [0, -90, 0]
        });
      }
      return grp;
    }

    if (style === "rally_double") {
      // WRC Boxed Double-Deck Hatch Rear Wing
      const lowerY = mountY + height * 0.36;
      const upperY = mountY + height;
      const mainProf = makeAirfoilProfile(chord, 0.09, 0.11, true);
      const lowerProf = makeAirfoilProfile(chord * 0.78, 0.06, 0.10, false);

      rt.addMesh(grp, name + "_UpperDeck", geo.sweep(mainProf, [
        [-hs + 0.008, upperY - 0.012, mountZ - 0.02],
        [0, upperY + 0.008, mountZ - 0.035],
        [hs - 0.008, upperY - 0.012, mountZ - 0.02]
      ], { tubularSegments: 28, upHint: [0, 1, 0] }), wingMat);

      rt.addMesh(grp, name + "_LowerDeck", geo.sweep(lowerProf, [
        [-hs + 0.008, lowerY, mountZ + chord * 0.08],
        [0, lowerY + 0.008, mountZ + chord * 0.07],
        [hs - 0.008, lowerY, mountZ + chord * 0.08]
      ], { tubularSegments: 24, upHint: [0, 1, 0] }), pylonMat);

      // 3 Vertical Aero Dividers locking LowerDeck -> UpperDeck -> Mount surface cleanly
      const divXs = [-hs * 0.42, 0, hs * 0.42];
      for (let i = 0; i < divXs.length; i++) {
        const divH = height + 0.05;
        const divG = geo.bevelBox(0.020, divH, chord * 0.86, 0.006, 2);
        rt.addMesh(grp, name + "_FlowDivider_" + (i + 1), divG, pylonMat, {
          pos: [divXs[i], mountY + height * 0.50 - 0.01, mountZ + 0.01]
        });
      }

      // Tall Boxed Wraparound WRC Endplates rooted cleanly down onto hatch edge (+u = front, -u = rear)
      const epPts = [
        [-chord * 0.56, -height * 0.55],
        [ chord * 0.56, -height - 0.05],
        [ chord * 0.60, -height * 0.35],
        [ chord * 0.48,  chord * 0.22],
        [-chord * 0.60,  chord * 0.25]
      ];
      const epG = makeExtrudeGeom(T, geo, epPts, 0.024, { thickness: 0.006, size: 0.006, segments: 2 }, true);
      for (let side = -1; side <= 1; side += 2) {
        rt.addMesh(grp, side > 0 ? name + "_Endplate_L" : name + "_Endplate_R", epG, endplateMat, {
          pos: [side * (hs - 0.008), upperY, mountZ],
          rotDeg: [0, -90, 0]
        });
      }
      return grp;
    }

    // Default "gt_swan": Curved NACA Cambered GT3 Airfoil + Swan-Neck Pylons + Flush Beveled Endplates
    const mainProf = makeAirfoilProfile(chord, 0.085, 0.115, true);
    const archDrop = Math.min(0.045, span * 0.022);
    const mainPath = [
      [-hs + 0.008, wingY - archDrop, mountZ + 0.022],
      [-hs * 0.52, wingY - archDrop * 0.22, mountZ + 0.004],
      [0, wingY, mountZ - 0.006],
      [hs * 0.52, wingY - archDrop * 0.22, mountZ + 0.004],
      [hs - 0.008, wingY - archDrop, mountZ + 0.022]
    ];
    rt.addMesh(grp, name + "_Airfoil", geo.sweep(mainProf, mainPath, {
      tubularSegments: 36,
      scaleStart: 0.92,
      scaleEnd: 0.92,
      upHint: [0, 1, 0]
    }), wingMat);

    // Optional upper multi-element flap if requested
    const hasFlap = Boolean(o.multiElement);
    if (hasFlap) {
      const flapProf = makeAirfoilProfile(chord * 0.46, 0.14, 0.09, true);
      const flapY = wingY + chord * 0.22;
      const flapZ = mountZ - chord * 0.32;
      rt.addMesh(grp, name + "_UpperFlap", geo.sweep(flapProf, [
        [-hs + 0.008, flapY - archDrop * 0.85, flapZ + 0.018],
        [0, flapY, flapZ - 0.006],
        [hs - 0.008, flapY - archDrop * 0.85, flapZ + 0.018]
      ], { tubularSegments: 28, upHint: [0, 1, 0] }), flapMat);
    }

    // Twin Swan-Neck Pylons anchored into mountY and curving flush over/into main airfoil
    const pylonX = clamp(safeNum(o.pylonX, span * 0.23), 0.14, hs * 0.72);
    const pylonProf = [
      [-0.014, -0.056], [0.014, -0.056], [0.017, 0.0], [0.014, 0.056], [-0.014, 0.056], [-0.017, 0.0]
    ];
    for (let side = -1; side <= 1; side += 2) {
      const pyAtPylon = wingY - archDrop * Math.pow(pylonX / hs, 2);
      const pPath = [
        [side * pylonX, mountY - 0.04, mountZ + chord * 0.78],
        [side * pylonX, mountY + height * 0.56, mountZ + chord * 0.52],
        [side * pylonX, pyAtPylon + 0.048, mountZ + chord * 0.26],
        [side * pylonX, pyAtPylon + 0.052, mountZ + 0.01],
        [side * pylonX, pyAtPylon - 0.006, mountZ - 0.02]
      ];
      rt.addMesh(grp, side > 0 ? name + "_SwanPylon_L" : name + "_SwanPylon_R", geo.sweep(pylonProf, pPath, {
        tubularSegments: 22,
        scaleStart: 1.04,
        scaleEnd: 0.64,
        upHint: [0, 0, 1]
      }), pylonMat);
    }

    // Flush Sculpted Beveled Wing Endplates anchored directly at ±(hs - 0.008) (+u = front nose, -u = tall rear!)
    const epH = clamp(safeNum(o.endplateHeight, chord * 0.78), 0.16, 0.62);
    const epTop = hasFlap ? epH * 0.74 : epH * 0.52;
    const epBot = -epH * 0.52;
    const epPts = [
      [-chord * 0.68, epBot * 0.76],
      [ chord * 0.64, epBot],
      [ chord * 0.68, epTop * 0.14],
      [ chord * 0.48, epTop * 0.84],
      [-chord * 0.70, epTop]
    ];
    const epG = makeExtrudeGeom(T, geo, epPts, 0.022, { thickness: 0.005, size: 0.005, segments: 2 }, true);
    for (let side = -1; side <= 1; side += 2) {
      rt.addMesh(grp, side > 0 ? name + "_Endplate_L" : name + "_Endplate_R", epG, endplateMat, {
        pos: [side * (hs - 0.008), wingY - archDrop - 0.008, mountZ + 0.015],
        rotDeg: [0, -90, 0]
      });
    }

    return grp;
  }

  // ==================== VEHICLE ARCHETYPE 1: FORMULA 1 OPEN-WHEEL ====================

  function buildF1OpenWheel(groups, dims, opts, pal, rt) {
    const T = rt.T;
    const geo = rt.geo;
    const sx = dims.sx, sy = dims.sy, sz = dims.sz;
    const yOff = dims.gcDelta;

    // 1. Narrow Sculpted Tapered Carbon/Painted F1 Monocoque + Engine Cover + Airbox Peak
    const monoStations = scaleStations([
      { z: -2.20, points: [[0.0, 0.44], [0.11, 0.42], [0.14, 0.28], [0.12, 0.14], [0.0, 0.12]] },
      { z: -1.80, points: [[0.0, 0.64], [0.14, 0.60], [0.22, 0.42], [0.23, 0.20], [0.18, 0.09], [0.0, 0.085]] },
      { z: -1.25, points: [[0.0, 0.80], [0.14, 0.76], [0.26, 0.54], [0.30, 0.26], [0.26, 0.09], [0.0, 0.085]] },
      { z: -0.78, points: [[0.0, 0.94], [0.13, 0.90], [0.28, 0.64], [0.35, 0.34], [0.32, 0.09], [0.0, 0.085]] },
      { z: -0.46, points: [[0.0, 0.985], [0.13, 0.95], [0.24, 0.72], [0.35, 0.54], [0.36, 0.24], [0.31, 0.09], [0.0, 0.085]] },
      { z: -0.22, points: [[0.0, 0.70], [0.22, 0.68], [0.35, 0.58], [0.37, 0.30], [0.31, 0.09], [0.0, 0.085]] },
      { z:  0.34, points: [[0.0, 0.63], [0.22, 0.62], [0.33, 0.54], [0.34, 0.28], [0.27, 0.10], [0.0, 0.095]] },
      { z:  0.88, points: [[0.0, 0.59], [0.19, 0.57], [0.28, 0.46], [0.27, 0.25], [0.21, 0.13], [0.0, 0.125]] },
      { z:  1.42, points: [[0.0, 0.50], [0.15, 0.48], [0.22, 0.38], [0.21, 0.24], [0.16, 0.16], [0.0, 0.155]] },
      { z:  1.92, points: [[0.0, 0.39], [0.12, 0.37], [0.17, 0.30], [0.16, 0.22], [0.12, 0.17], [0.0, 0.165]] },
      { z:  2.36, points: [[0.0, 0.28], [0.10, 0.265], [0.13, 0.22], [0.12, 0.17], [0.08, 0.155], [0.0, 0.152]] },
      { z:  2.66, points: [[0.0, 0.215], [0.075, 0.205], [0.095, 0.18], [0.085, 0.155], [0.05, 0.148], [0.0, 0.146]] },
      { z:  2.78, points: [[0.0, 0.188], [0.045, 0.182], [0.055, 0.168], [0.045, 0.156], [0.0, 0.152]] }
    ], sx, sy, sz, yOff);

    const monoMesh = rt.addMesh(
      groups.Body,
      "F1_Monocoque_Nose",
      geo.smoothLoft(monoStations, { mirrorX: true, subdivU: 64, subdivV: 36, closedV: true, capStart: true, capEnd: true }),
      pal.bodyPaint
    );

    // 2. Sculpted Undercut Sidepods (deeply anchored inside monocoque flank, dramatic coke-bottle taper)
    function makeSidepodStations(side) {
      const raw = [
        { z: -1.56, pts: [[0.18, 0.36], [0.34, 0.35], [0.42, 0.24], [0.36, 0.11], [0.18, 0.10]] },
        { z: -1.12, pts: [[0.20, 0.50], [0.46, 0.47], [0.62, 0.32], [0.56, 0.12], [0.20, 0.10]] },
        { z: -0.58, pts: [[0.22, 0.59], [0.56, 0.56], [0.74, 0.38], [0.66, 0.16], [0.42, 0.12], [0.22, 0.11]] },
        { z:  0.04, pts: [[0.22, 0.62], [0.58, 0.60], [0.75, 0.44], [0.68, 0.24], [0.46, 0.19], [0.22, 0.14]] },
        { z:  0.46, pts: [[0.22, 0.58], [0.54, 0.57], [0.70, 0.44], [0.64, 0.28], [0.44, 0.26], [0.22, 0.22]] },
        { z:  0.58, pts: [[0.24, 0.55], [0.48, 0.54], [0.58, 0.45], [0.54, 0.34], [0.24, 0.30]] }
      ];
      return raw.map(function (st) {
        const pts = st.pts.map(function (p) { return [side * p[0] * sx, p[1] * sy + yOff]; });
        return { z: st.z * sz, points: side > 0 ? pts : pts.slice().reverse() };
      });
    }
    for (let side = -1; side <= 1; side += 2) {
      const spG = geo.smoothLoft(makeSidepodStations(side), { subdivU: 32, subdivV: 24, closedV: true, capStart: true, capEnd: true });
      rt.addMesh(groups.Body, side > 0 ? "F1_Sidepod_L" : "F1_Sidepod_R", spG, pal.bodyPaint);

      // Dark hollow radiator intake mouth recessed into sidepod leading face
      const mouthG = geo.bevelBox(0.36 * sx, 0.20 * sy, 0.12 * sz, 0.028, 3);
      rt.addMesh(groups.Aero_Kit, side > 0 ? "SidepodIntakeMouth_L" : "SidepodIntakeMouth_R", mouthG, pal.matteLiner, {
        pos: [side * 0.46 * sx, 0.41 * sy + yOff, 0.51 * sz],
        rotDeg: [0, side * -12, 0]
      });
      // Carbon aerodynamic sidepod brow lip + bargeboard turning vane
      const browG = geo.bevelBox(0.42 * sx, 0.032 * sy, 0.22 * sz, 0.008, 2);
      rt.addMesh(groups.Aero_Kit, side > 0 ? "SidepodInletBrow_L" : "SidepodInletBrow_R", browG, pal.accentPaint, {
        pos: [side * 0.48 * sx, 0.54 * sy + yOff, 0.52 * sz],
        rotDeg: [4, side * -10, 0]
      });
      const bargeG = geo.bevelBox(0.026 * sx, 0.24 * sy, 0.48 * sz, 0.008, 2);
      rt.addMesh(groups.Aero_Kit, side > 0 ? "BargeboardVane_L" : "BargeboardVane_R", bargeG, pal.carbon, {
        pos: [side * 0.64 * sx, 0.21 * sy + yOff, 0.62 * sz],
        rotDeg: [0, side * 14, 0]
      });
    }

    // 3. Full-Length Carbon Venturi Underfloor & Floor-Edge Winglets
    const floorPts = [
      [-0.50 * sx, -2.14 * sz],
      [-0.54 * sx, -1.24 * sz],
      [-0.80 * sx, -1.04 * sz],
      [-0.82 * sx,  0.64 * sz],
      [-0.64 * sx,  0.84 * sz],
      [-0.28 * sx,  0.88 * sz],
      [ 0.28 * sx,  0.88 * sz],
      [ 0.64 * sx,  0.84 * sz],
      [ 0.82 * sx,  0.64 * sz],
      [ 0.80 * sx, -1.04 * sz],
      [ 0.54 * sx, -1.24 * sz],
      [ 0.50 * sx, -2.14 * sz]
    ];
    const floorG = makeExtrudeGeom(T, geo, floorPts, 0.036 * sy, { thickness: 0.008, size: 0.008, segments: 2 }, true);
    rt.addMesh(groups.Aero_Kit, "F1_VenturiFloor", floorG, pal.carbonDark, {
      pos: [0, 0.088 * sy + yOff, 0],
      rotDeg: [90, 0, 0]
    });

    for (let side = -1; side <= 1; side += 2) {
      const edgeG = geo.bevelBox(0.034 * sx, 0.075 * sy, 1.62 * sz, 0.009, 2);
      rt.addMesh(groups.Aero_Kit, side > 0 ? "FloorEdgeWing_L" : "FloorEdgeWing_R", edgeG, pal.accentPaint, {
        pos: [side * 0.81 * sx, 0.125 * sy + yOff, -0.18 * sz]
      });
    }

    // 4. Open Cockpit Rim, Driver Headrest, Butterfly Steering Wheel, Titanium HALO, Airbox & Shark Fin
    const cockTubG = geo.bevelBox(0.50 * sx, 0.22 * sy, 0.86 * sz, 0.055, 3);
    rt.addMesh(groups.Greenhouse_Cabin, "F1_CockpitTub", cockTubG, pal.cockpitMatte, {
      pos: [0, 0.54 * sy + yOff, -0.02 * sz]
    });
    const headrestG = geo.bevelBox(0.32 * sx, 0.16 * sy, 0.26 * sz, 0.045, 3);
    rt.addMesh(groups.Greenhouse_Cabin, "F1_DriverHeadrest", headrestG, pal.accentPaint, {
      pos: [0, 0.68 * sy + yOff, -0.34 * sz],
      rotDeg: [-14, 0, 0]
    });
    const wheelSteerG = geo.bevelBox(0.24 * sx, 0.13 * sy, 0.045 * sz, 0.015, 2);
    rt.addMesh(groups.Greenhouse_Cabin, "F1_SteeringWheel", wheelSteerG, pal.carbon, {
      pos: [0, 0.62 * sy + yOff, 0.26 * sz],
      rotDeg: [-22, 0, 0]
    });
    const steerColG = new T.CylinderGeometry(0.022, 0.022, 0.24 * sz, 12);
    steerColG.rotateX(Math.PI * 0.5);
    rt.addMesh(groups.Greenhouse_Cabin, "F1_SteeringColumn", steerColG, pal.steelDark, {
      pos: [0, 0.60 * sy + yOff, 0.36 * sz]
    });

    // Authentic Sculpted Curved HALO Hoop + Central Front Pylon
    const haloProf = makeOvalProfile(0.028 * sx, 0.021 * sy, 12);
    const haloPath = [
      [-0.27 * sx, 0.60 * sy + yOff, -0.36 * sz],
      [-0.28 * sx, 0.72 * sy + yOff, -0.14 * sz],
      [-0.24 * sx, 0.785 * sy + yOff,  0.10 * sz],
      [-0.12 * sx, 0.798 * sy + yOff,  0.29 * sz],
      [ 0.0,       0.792 * sy + yOff,  0.36 * sz],
      [ 0.12 * sx, 0.798 * sy + yOff,  0.29 * sz],
      [ 0.24 * sx, 0.785 * sy + yOff,  0.10 * sz],
      [ 0.28 * sx, 0.72 * sy + yOff, -0.14 * sz],
      [ 0.27 * sx, 0.60 * sy + yOff, -0.36 * sz]
    ];
    rt.addMesh(groups.Greenhouse_Cabin, "F1_HaloRing", geo.sweep(haloProf, haloPath, { tubularSegments: 42, upHint: [0, 1, 0] }), pal.carbonDark);

    const haloPylonProf = [[-0.016 * sx, -0.036 * sz], [0.016 * sx, -0.036 * sz], [0.020 * sx, 0], [0.016 * sx, 0.036 * sz], [-0.016 * sx, 0.036 * sz], [-0.020 * sx, 0]];
    rt.addMesh(groups.Greenhouse_Cabin, "F1_HaloFrontPylon", geo.sweep(haloPylonProf, [
      [0, 0.54 * sy + yOff, 0.48 * sz],
      [0, 0.68 * sy + yOff, 0.42 * sz],
      [0, 0.792 * sy + yOff, 0.35 * sz]
    ], { tubularSegments: 14, upHint: [0, 0, 1] }), pal.carbonDark);

    // Overhead Roll-Hoop Airbox Intake Mouth + T-Cam Broadcast Pod
    const airboxMouthG = geo.bevelBox(0.18 * sx, 0.13 * sy, 0.09 * sz, 0.032, 3);
    rt.addMesh(groups.Greenhouse_Cabin, "F1_AirboxIntake", airboxMouthG, pal.matteLiner, {
      pos: [0, 0.89 * sy + yOff, -0.44 * sz]
    });
    const tcamStemG = geo.bevelBox(0.032 * sx, 0.10 * sy, 0.07 * sz, 0.008, 2);
    rt.addMesh(groups.Greenhouse_Cabin, "F1_TCamStem", tcamStemG, pal.carbonDark, {
      pos: [0, 0.995 * sy + yOff, -0.50 * sz]
    });
    const tcamBarG = geo.bevelBox(0.24 * sx, 0.026 * sy, 0.055 * sz, 0.007, 2);
    rt.addMesh(groups.Greenhouse_Cabin, "F1_TCamBar", tcamBarG, pal.accentPaint, {
      pos: [0, 1.035 * sy + yOff, -0.50 * sz]
    });

    // Dorsal Shark Fin running seamlessly along engine cover spine
    const finPts = [
      [-1.88 * sz, 0.50 * sy + yOff],
      [-0.50 * sz, 0.78 * sy + yOff],
      [-0.52 * sz, 0.96 * sy + yOff],
      [-1.82 * sz, 0.74 * sy + yOff]
    ];
    const finG = makeExtrudeGeom(T, geo, finPts, 0.022 * sx, { thickness: 0.005, size: 0.005, segments: 2 }, true);
    rt.addMesh(groups.Body, "F1_DorsalSharkFin", finG, pal.roofPaint, { rotDeg: [0, -90, 0] });

    // Wing Mirrors anchored into chassis flanks
    for (let side = -1; side <= 1; side += 2) {
      const stalkG = geo.sweep(
        [[-0.010, -0.020], [0.010, -0.020], [0.010, 0.020], [-0.010, 0.020]],
        [
          [side * 0.30 * sx, 0.58 * sy + yOff, 0.24 * sz],
          [side * 0.44 * sx, 0.63 * sy + yOff, 0.22 * sz],
          [side * 0.56 * sx, 0.66 * sy + yOff, 0.20 * sz]
        ],
        { tubularSegments: 12, upHint: [0, 0, 1] }
      );
      rt.addMesh(groups.Greenhouse_Cabin, side > 0 ? "F1_MirrorStalk_L" : "F1_MirrorStalk_R", stalkG, pal.carbonDark);
      const podG = geo.bevelBox(0.14 * sx, 0.058 * sy, 0.10 * sz, 0.018, 3);
      rt.addMesh(groups.Greenhouse_Cabin, side > 0 ? "F1_MirrorPod_L" : "F1_MirrorPod_R", podG, pal.bodyPaint, {
        pos: [side * 0.59 * sx, 0.665 * sy + yOff, 0.20 * sz]
      });
    }

    // 5. Suspended Multi-Element F1 Front Wing + Nose Pylons + Flush Endplates
    const fwSpan = 1.94 * sx;
    const fwHS = fwSpan * 0.5;
    const fwY = 0.115 * sy + yOff;
    const fwZ = 2.71 * sz;
    const fwMainProf = makeAirfoilProfile(0.26 * sz, 0.065, 0.105, false);
    rt.addMesh(groups.Aero_Kit, "F1_FrontWing_MainPlane", geo.sweep(fwMainProf, [
      [-fwHS + 0.008, fwY + 0.008, fwZ - 0.16 * sz],
      [-fwHS * 0.48,  fwY + 0.002, fwZ - 0.04 * sz],
      [ 0,            fwY - 0.004, fwZ + 0.04 * sz],
      [ fwHS * 0.48,  fwY + 0.002, fwZ - 0.04 * sz],
      [ fwHS - 0.008, fwY + 0.008, fwZ - 0.16 * sz]
    ], { tubularSegments: 36, upHint: [0, 1, 0] }), pal.carbon);

    // 2 Cascaded Upper Front Wing Flaps (anchored into nose pylons AND both endplates!)
    const fwFlap1Prof = makeAirfoilProfile(0.18 * sz, 0.11, 0.09, false);
    rt.addMesh(groups.Aero_Kit, "F1_FrontWing_Flap1", geo.sweep(fwFlap1Prof, [
      [-fwHS + 0.008, fwY + 0.056 * sy, fwZ - 0.27 * sz],
      [-fwHS * 0.45,  fwY + 0.052 * sy, fwZ - 0.18 * sz],
      [ 0,            fwY + 0.044 * sy, fwZ - 0.13 * sz],
      [ fwHS * 0.45,  fwY + 0.052 * sy, fwZ - 0.18 * sz],
      [ fwHS - 0.008, fwY + 0.056 * sy, fwZ - 0.27 * sz]
    ], { tubularSegments: 32, upHint: [0, 1, 0] }), pal.bodyPaint);

    const fwFlap2Prof = makeAirfoilProfile(0.15 * sz, 0.14, 0.085, true);
    rt.addMesh(groups.Aero_Kit, "F1_FrontWing_Flap2", geo.sweep(fwFlap2Prof, [
      [-fwHS + 0.008, fwY + 0.105 * sy, fwZ - 0.37 * sz],
      [-fwHS * 0.45,  fwY + 0.102 * sy, fwZ - 0.30 * sz],
      [ 0,            fwY + 0.085 * sy, fwZ - 0.25 * sz],
      [ fwHS * 0.45,  fwY + 0.102 * sy, fwZ - 0.30 * sz],
      [ fwHS - 0.008, fwY + 0.105 * sy, fwZ - 0.37 * sz]
    ], { tubularSegments: 32, upHint: [0, 1, 0] }), pal.accentPaint);

    // Twin Nose-to-Front-Wing Pylons + Flap Separator Brackets
    for (let side = -1; side <= 1; side += 2) {
      const nPylonG = geo.bevelBox(0.022 * sx, 0.14 * sy, 0.28 * sz, 0.006, 2);
      rt.addMesh(groups.Aero_Kit, side > 0 ? "F1_FrontWingPylon_L" : "F1_FrontWingPylon_R", nPylonG, pal.carbonDark, {
        pos: [side * 0.072 * sx, fwY + 0.068 * sy, fwZ - 0.14 * sz]
      });
      const sepG = geo.bevelBox(0.016 * sx, 0.115 * sy, 0.24 * sz, 0.004, 2);
      rt.addMesh(groups.Aero_Kit, side > 0 ? "F1_FrontFlapBracket_L" : "F1_FrontFlapBracket_R", sepG, pal.carbonDark, {
        pos: [side * 0.46 * sx, fwY + 0.058 * sy, fwZ - 0.20 * sz]
      });
    }

    // Flush Curved F1 Front Wing Endplates wrapping all 3 elements cleanly (with crisp daylight ahead of front tires!)
    const fepPts = [
      [-0.27 * sz, -0.028 * sy],
      [ 0.25 * sz, -0.028 * sy],
      [ 0.27 * sz,  0.12 * sy],
      [-0.14 * sz,  0.22 * sy],
      [-0.29 * sz,  0.19 * sy]
    ];
    const fepG = makeExtrudeGeom(T, geo, fepPts, 0.022 * sx, { thickness: 0.005, size: 0.005, segments: 2 }, true);
    for (let side = -1; side <= 1; side += 2) {
      rt.addMesh(groups.Aero_Kit, side > 0 ? "F1_FrontEndplate_L" : "F1_FrontEndplate_R", fepG, pal.bodyPaint, {
        pos: [side * (fwHS - 0.008), fwY + 0.015 * sy, fwZ - 0.23 * sz],
        rotDeg: [0, -90, 0]
      });
      // Outer diveplane mini-winglet attached flush onto front endplate
      const dvG = geo.bevelBox(0.065 * sx, 0.016 * sy, 0.24 * sz, 0.005, 2);
      rt.addMesh(groups.Aero_Kit, side > 0 ? "F1_FrontEndplateDiveplane_L" : "F1_FrontEndplateDiveplane_R", dvG, pal.accentPaint, {
        pos: [side * (fwHS + 0.020), fwY + 0.08 * sy, fwZ - 0.24 * sz],
        rotDeg: [-10, 0, side * 12]
      });
    }

    // 6. Rear Crash Structure, Twin-Tunnel Diffuser, FIA Rain Light, Central Exhaust & F1 Rear Wing
    const diffG = geo.bevelBox(0.98 * sx, 0.16 * sy, 0.44 * sz, 0.02, 3);
    rt.addMesh(groups.Aero_Kit, "F1_RearDiffuser", diffG, pal.carbonDark, {
      pos: [0, 0.16 * sy + yOff, -2.06 * sz],
      rotDeg: [13, 0, 0]
    });
    const strakeXs = [-0.42, -0.18, 0.18, 0.42];
    for (let i = 0; i < strakeXs.length; i++) {
      rt.addMesh(groups.Aero_Kit, "F1_DiffuserStrake_" + (i + 1), geo.bevelBox(0.020 * sx, 0.16 * sy, 0.38 * sz, 0.005, 2), pal.carbon, {
        pos: [strakeXs[i] * sx, 0.15 * sy + yOff, -2.10 * sz],
        rotDeg: [13, 0, 0]
      });
    }

    const crashG = geo.bevelBox(0.16 * sx, 0.15 * sy, 0.28 * sz, 0.025, 3);
    rt.addMesh(groups.Body, "F1_RearCrashStructure", crashG, pal.carbonDark, {
      pos: [0, 0.28 * sy + yOff, -2.20 * sz]
    });
    rt.addMesh(groups.Lights_Details, "F1_FIARainLight", geo.bevelBox(0.048 * sx, 0.095 * sy, 0.036 * sz, 0.008, 2), pal.taillightLED, {
      pos: [0, 0.28 * sy + yOff, -2.34 * sz]
    });

    // Central F1 Titanium Exhaust Pipe
    const exhProf = [[-0.14, 0.046], [0.12, 0.050], [0.125, 0.056], [0.115, 0.058], [-0.14, 0.053]];
    rt.addMesh(groups.Lights_Details, "F1_CenterExhaust", geo.hollowRevolve(exhProf, { axis: "z", segments: 28 }), pal.titanium, {
      pos: [0, 0.41 * sy + yOff, -2.20 * sz]
    });

    // Rear F1 DRS Wing (unless explicitly disabled)
    const wingStyle = opts.rearWing === "auto" || !opts.rearWing ? "f1_multi" : String(opts.rearWing).toLowerCase();
    if (wingStyle !== "none") {
      const rw = buildAirfoilWing({
        name: "F1_RearWing",
        style: wingStyle,
        span: 1.06 * sx,
        chord: 0.34 * sz,
        height: 0.45 * sy,
        mountY: 0.36 * sy + yOff,
        mountZ: -2.24 * sz,
        _wingMat: pal.carbon,
        _endplateMat: pal.bodyPaint,
        _pylonMat: pal.carbonDark,
        _flapMat: pal.accentPaint
      }, rt);
      groups.Aero_Kit.add(rw);
    }

    // 7. Exposed Open-Wheel Double-Wishbone Suspension + Pushrods + Uprights + Front Aero Deflectors
    const wishProf = makeOvalProfile(0.011, 0.024, 10);
    const rodProf = makeCircleProfile(0.011, 10);

    function addAxleSuspension(prefix, axleZ, trackX, wheelR, innerX, lowerY, upperY, isFront) {
      const hubX = trackX - (isFront ? 0.11 : 0.14) * sx;
      for (let side = -1; side <= 1; side += 2) {
        const sTag = side > 0 ? "_L" : "_R";
        // Upright knuckle & brake duct drum nested inside wheel barrel
        const uprightG = geo.bevelBox(0.11 * sx, wheelR * 0.88, wheelR * 0.72, 0.024, 2);
        rt.addMesh(groups.Wheels_Brakes, prefix + "_Upright" + sTag, uprightG, pal.carbonDark, {
          pos: [side * (trackX - 0.12 * sx), wheelR, axleZ]
        });
        // Upper A-arm (front & rear wishbone legs)
        rt.addMesh(groups.Wheels_Brakes, prefix + "_UpperWishboneF" + sTag, geo.sweep(wishProf, [
          [side * innerX, upperY, axleZ + 0.24 * sz],
          [side * hubX, wheelR + 0.10 * sy, axleZ]
        ], { tubularSegments: 10, upHint: [0, 1, 0] }), pal.carbonDark);
        rt.addMesh(groups.Wheels_Brakes, prefix + "_UpperWishboneR" + sTag, geo.sweep(wishProf, [
          [side * innerX, upperY, axleZ - 0.24 * sz],
          [side * hubX, wheelR + 0.10 * sy, axleZ]
        ], { tubularSegments: 10, upHint: [0, 1, 0] }), pal.carbonDark);
        // Lower A-arm (front & rear wishbone legs)
        rt.addMesh(groups.Wheels_Brakes, prefix + "_LowerWishboneF" + sTag, geo.sweep(wishProf, [
          [side * (innerX - 0.02), lowerY, axleZ + 0.26 * sz],
          [side * hubX, wheelR - 0.09 * sy, axleZ]
        ], { tubularSegments: 10, upHint: [0, 1, 0] }), pal.carbonDark);
        rt.addMesh(groups.Wheels_Brakes, prefix + "_LowerWishboneR" + sTag, geo.sweep(wishProf, [
          [side * (innerX - 0.02), lowerY, axleZ - 0.26 * sz],
          [side * hubX, wheelR - 0.09 * sy, axleZ]
        ], { tubularSegments: 10, upHint: [0, 1, 0] }), pal.carbonDark);
        // Pushrod / Steering trackrod diagonal
        rt.addMesh(groups.Wheels_Brakes, prefix + "_Pushrod" + sTag, geo.sweep(rodProf, [
          [side * innerX, upperY + 0.04 * sy, axleZ - (isFront ? 0.14 : -0.14) * sz],
          [side * hubX, wheelR - 0.06 * sy, axleZ]
        ], { tubularSegments: 10, upHint: [0, 1, 0] }), pal.steelDark);

        // Front over-wheel aero deflectors (modern ground-effect F1 signature!)
        if (isFront) {
          const defPts = [];
          const defX = trackX - dims.frontWheelW * 0.42;
          for (let k = 0; k <= 8; k++) {
            const ang = lerp(-0.52, 0.62, k / 8);
            const rDef = wheelR + 0.036;
            defPts.push([
              side * defX,
              wheelR + Math.cos(ang) * rDef,
              axleZ + Math.sin(ang) * rDef
            ]);
          }
          // u = radial thickness (thin), v = axial fenderlet width along ±X
          const defG = geo.sweep(
            [[-0.008, -0.056 * sx], [0.008, -0.056 * sx], [0.008, 0.056 * sx], [-0.008, 0.056 * sx]],
            defPts,
            { tubularSegments: 16, upHint: [side, 0, 0] }
          );
          rt.addMesh(groups.Wheels_Brakes, "F1_FrontWheelDeflector" + sTag, defG, pal.carbonDark);
          // Inboard mounting stay cleanly inside the tire sidewall linking Upright up to Deflector
          const stayX = trackX - dims.frontWheelW * 0.56;
          rt.addMesh(groups.Wheels_Brakes, "F1_DeflectorStay" + sTag, geo.bevelBox(0.028 * sx, wheelR * 0.72, 0.075 * sz, 0.006, 2), pal.carbonDark, {
            pos: [side * stayX, wheelR + wheelR * 0.56, axleZ]
          });
          rt.addMesh(groups.Wheels_Brakes, "F1_DeflectorArm" + sTag, geo.bevelBox(0.075 * sx, 0.020 * sy, 0.075 * sz, 0.005, 2), pal.carbonDark, {
            pos: [side * (stayX + 0.025 * sx), wheelR + wheelR + 0.032, axleZ]
          });
        }
      }
    }

    addAxleSuspension("FrontSusp", dims.frontZ, dims.frontTrack, dims.frontWheelR, 0.14 * sx, 0.21 * sy + yOff, 0.39 * sy + yOff, true);
    addAxleSuspension("RearSusp",  dims.rearZ,  dims.rearTrack,  dims.rearWheelR,  0.17 * sx, 0.18 * sy + yOff, 0.44 * sy + yOff, false);

    // 8. 4 Wide Open-Wheel F1 Slicks + Pirelli-style Colored Sidewall Racing Rings
    const wheels = addStaggeredWheels(groups.Wheels_Brakes, VEHICLE_ARCHETYPES.f1_openwheel, dims, opts, rt);
    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i];
      const isFront = i < 2;
      const side = (i % 2 === 0) ? 1 : -1;
      const r = isFront ? dims.frontWheelR : dims.rearWheelR;
      const ww = isFront ? dims.frontWheelW : dims.rearWheelW;
      const stripeG = new T.TorusGeometry(r * 0.81, r * 0.015, 10, 36);
      stripeG.rotateY(Math.PI * 0.5);
      rt.addMesh(w, w.name + "_SidewallStripe", stripeG, pal.accentPaint, {
        pos: [side * (ww * 0.495), 0, 0],
        castShadow: false
      });
    }

    // Optional Livery
    addConformalLivery(groups.Body, monoMesh, opts.livery, -1.65 * sz, 2.55 * sz, 0.26 * sx, pal.accentPaint, rt);
  }

  // ==================== VEHICLE ARCHETYPE 2: LE MANS HYPERCAR / LMDH ====================

  function buildLeMansLMP(groups, dims, opts, pal, rt) {
    const T = rt.T;
    const geo = rt.geo;
    const sx = dims.sx, sy = dims.sy, sz = dims.sz;
    const yOff = dims.gcDelta;

    // 1. Sculpted Dual-Pontoon LMP Monocoque (High arched fenders + deep central nose valley!)
    const bodyStations = scaleStations([
      { z: -2.32, points: [[0.0, 0.68], [0.40, 0.72], [0.76, 0.78], [0.92, 0.68], [0.95, 0.44], [0.88, 0.22], [0.66, 0.18], [0.0, 0.16]] },
      { z: -2.02, points: [[0.0, 0.72], [0.42, 0.75], [0.82, 0.86], [0.98, 0.72], [1.00, 0.44], [0.93, 0.14], [0.72, 0.10], [0.0, 0.10]] },
      { z: -1.50, points: [[0.0, 0.76], [0.42, 0.77], [0.83, 0.90], [1.01, 0.73], [1.02, 0.44], [0.95, 0.13], [0.74, 0.095], [0.0, 0.095]] },
      { z: -1.04, points: [[0.0, 0.77], [0.42, 0.77], [0.80, 0.85], [0.97, 0.68], [0.96, 0.42], [0.90, 0.12], [0.72, 0.09], [0.0, 0.09]] },
      { z: -0.52, points: [[0.0, 0.74], [0.42, 0.73], [0.74, 0.72], [0.86, 0.56], [0.84, 0.34], [0.88, 0.11], [0.74, 0.09], [0.0, 0.09]] },
      { z:  0.14, points: [[0.0, 0.68], [0.42, 0.67], [0.76, 0.70], [0.90, 0.55], [0.88, 0.33], [0.90, 0.11], [0.74, 0.09], [0.0, 0.09]] },
      { z:  0.76, points: [[0.0, 0.56], [0.36, 0.57], [0.78, 0.80], [0.96, 0.64], [0.96, 0.36], [0.92, 0.11], [0.72, 0.09], [0.0, 0.09]] },
      { z:  1.18, points: [[0.0, 0.46], [0.34, 0.48], [0.79, 0.85], [0.99, 0.65], [0.99, 0.38], [0.93, 0.11], [0.72, 0.09], [0.0, 0.09]] },
      { z:  1.48, points: [[0.0, 0.43], [0.34, 0.46], [0.80, 0.86], [1.00, 0.64], [1.00, 0.36], [0.94, 0.11], [0.70, 0.09], [0.0, 0.09]] },
      { z:  1.88, points: [[0.0, 0.40], [0.34, 0.43], [0.76, 0.73], [0.95, 0.52], [0.94, 0.28], [0.86, 0.11], [0.64, 0.095], [0.0, 0.095]] },
      { z:  2.24, points: [[0.0, 0.34], [0.32, 0.36], [0.66, 0.50], [0.84, 0.36], [0.82, 0.20], [0.74, 0.11], [0.50, 0.105], [0.0, 0.105]] },
      { z:  2.44, points: [[0.0, 0.27], [0.24, 0.28], [0.46, 0.31], [0.60, 0.24], [0.56, 0.16], [0.42, 0.13], [0.22, 0.125], [0.0, 0.125]] },
      { z:  2.52, points: [[0.0, 0.22], [0.16, 0.225], [0.28, 0.225], [0.34, 0.19], [0.28, 0.16], [0.14, 0.15], [0.0, 0.15]] }
    ], sx, sy, sz, yOff);

    const bodyMesh = rt.addMesh(
      groups.Body,
      "LMP_Monocoque_Body",
      geo.smoothLoft(bodyStations, {
        mirrorX: true,
        subdivU: 60,
        subdivV: 38,
        closedV: true,
        capStart: true,
        capEnd: true,
        archCutouts: [
          { z: dims.frontZ, y: dims.frontWheelR, r: dims.frontWheelR + 0.048, depth: 0.30 * sx, flare: 0.005 },
          { z: dims.rearZ,  y: dims.rearWheelR,  r: dims.rearWheelR + 0.050,  depth: 0.32 * sx, flare: 0.006 }
        ]
      }),
      pal.bodyPaint
    );

    // Solid dark matte underbody Venturi floor pan
    rt.addMesh(groups.Body, "LMP_UnderbodyFloor", geo.bevelBox(1.56 * sx, 0.05 * sy, 4.30 * sz, 0.016, 2), pal.matteLiner, {
      pos: [0, 0.10 * sy + yOff, 0.04 * sz]
    });

    // 4 Wheel-Well Liners + Carbon Arch Lips
    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "L" : "R";
      addWheelWellLiner(groups.Body, "WheelWellLiner_F" + sTag, 0.65 * sx, dims.frontWheelR, dims.frontZ, dims.frontWheelR + 0.032, 0.25 * sx, side, pal.matteLiner, rt);
      addWheelWellLiner(groups.Body, "WheelWellLiner_R" + sTag, 0.67 * sx, dims.rearWheelR,  dims.rearZ,  dims.rearWheelR + 0.034,  0.27 * sx, side, pal.matteLiner, rt);
      addFenderLip(groups.Body, "FenderLip_F" + sTag, 0.98 * sx, dims.frontWheelR, dims.frontZ, dims.frontWheelR + 0.045, side, pal.carbonDark, rt);
      addFenderLip(groups.Body, "FenderLip_R" + sTag, 1.00 * sx, dims.rearWheelR,  dims.rearZ,  dims.rearWheelR + 0.047,  side, pal.carbonDark, rt);
    }

    // Conformal Top-of-Fender LMP Pressure-Relief Louver Panels (left & right front pontoons)
    bodyMesh.updateMatrixWorld(true);
    for (let side = -1; side <= 1; side += 2) {
      const lGrid = [];
      for (let r = 0; r < 5; r++) {
        const z = lerp(1.24 * sz, 1.66 * sz, r / 4);
        const row = [];
        for (let c = 0; c < 4; c++) {
          row.push([side * lerp(0.68 * sx, 0.88 * sx, c / 3), z]);
        }
        lGrid.push(row);
      }
      rt.addMesh(groups.Body, side > 0 ? "LMP_FenderLouver_L" : "LMP_FenderLouver_R",
        geo.conformalPatch(bodyMesh, lGrid, { offsetIn: -0.005, offsetOut: 0.009, yStart: 5 }), pal.carbonDark);
    }

    // 2. Narrow Teardrop LMP Fighter-Jet Bubble Canopy + Roof Spine + Iconic Dorsal Shark Fin
    rt.addMesh(groups.Greenhouse_Cabin, "LMP_CockpitTub", geo.smoothLoft(scaleStations([
      { z: -0.78, points: [[0, 0.88], [0.32, 0.86], [0.44, 0.72], [0, 0.68]] },
      { z:  0.04, points: [[0, 0.94], [0.38, 0.90], [0.50, 0.68], [0, 0.64]] },
      { z:  0.74, points: [[0, 0.72], [0.34, 0.70], [0.44, 0.58], [0, 0.56]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 16, subdivV: 16 }), pal.cockpitMatte, { castShadow: false });

    const canopyStations = scaleStations([
      { z: -1.38, points: [[0.0, 0.80], [0.16, 0.79], [0.26, 0.76], [0.28, 0.73], [0.0, 0.72]] },
      { z: -0.92, points: [[0.0, 0.96], [0.24, 0.94], [0.38, 0.86], [0.46, 0.74], [0.0, 0.72]] },
      { z: -0.38, points: [[0.0, 1.115], [0.27, 1.10], [0.44, 1.00], [0.55, 0.72], [0.0, 0.68]] },
      { z:  0.12, points: [[0.0, 1.125], [0.28, 1.11], [0.45, 1.00], [0.57, 0.68], [0.0, 0.64]] },
      { z:  0.62, points: [[0.0, 0.96], [0.26, 0.94], [0.44, 0.84], [0.54, 0.60], [0.0, 0.57]] },
      { z:  1.06, points: [[0.0, 0.66], [0.24, 0.65], [0.40, 0.61], [0.46, 0.52], [0.0, 0.50]] },
      { z:  1.26, points: [[0.0, 0.50], [0.18, 0.495], [0.28, 0.48], [0.30, 0.44], [0.0, 0.44]] }
    ], sx, sy, sz, yOff);
    rt.addMesh(groups.Greenhouse_Cabin, "LMP_BubbleCanopy_Glass", geo.smoothLoft(canopyStations, { mirrorX: true, subdivU: 38, subdivV: 26, closedV: true, capStart: true, capEnd: true }), pal.glass);

    // Sculpted Roof Cap & LMP Overhead Intake Scoop
    rt.addMesh(groups.Greenhouse_Cabin, "LMP_RoofSpineCap", geo.smoothLoft(scaleStations([
      { z: -0.86, points: [[0, 0.99], [0.21, 0.97], [0.30, 0.92], [0.28, 0.89], [0, 0.93]] },
      { z: -0.34, points: [[0, 1.135], [0.26, 1.12], [0.38, 1.05], [0.36, 1.02], [0, 1.08]] },
      { z:  0.14, points: [[0, 1.142], [0.26, 1.128], [0.38, 1.055], [0.36, 1.025], [0, 1.09]] },
      { z:  0.42, points: [[0, 1.06], [0.23, 1.045], [0.34, 0.98], [0.32, 0.955], [0, 1.015]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 20, subdivV: 18 }), pal.roofPaint);

    rt.addMesh(groups.Greenhouse_Cabin, "LMP_RoofScoop", geo.smoothLoft(scaleStations([
      { z: -0.78, points: [[0, 1.06], [0.07, 1.05], [0.09, 1.01], [0, 0.99]] },
      { z: -0.26, points: [[0, 1.185], [0.11, 1.175], [0.14, 1.12], [0, 1.11]] },
      { z:  0.12, points: [[0, 1.195], [0.12, 1.185], [0.15, 1.13], [0, 1.12]] },
      { z:  0.24, points: [[0, 1.17], [0.10, 1.16], [0.12, 1.12], [0, 1.11]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 16, subdivV: 16 }), pal.carbon);
    rt.addMesh(groups.Greenhouse_Cabin, "LMP_RoofScoopMouth", geo.bevelBox(0.18 * sx, 0.048 * sy, 0.04 * sz, 0.01, 2), pal.matteLiner, {
      pos: [0, 1.152 * sy + yOff, 0.24 * sz]
    });

    // Swept Carbon A-Pillars + LMP Side Mirrors
    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "_L" : "_R";
      rt.addMesh(groups.Greenhouse_Cabin, "LMP_APillar" + sTag, geo.sweep(
        [[-0.020, -0.015], [0.020, -0.015], [0.022, 0.015], [-0.022, 0.015]],
        [
          [side * 0.44 * sx, 0.56 * sy + yOff,  1.08 * sz],
          [side * 0.47 * sx, 0.86 * sy + yOff,  0.60 * sz],
          [side * 0.43 * sx, 1.06 * sy + yOff,  0.12 * sz],
          [side * 0.42 * sx, 1.05 * sy + yOff, -0.38 * sz],
          [side * 0.34 * sx, 0.88 * sy + yOff, -0.92 * sz],
          [side * 0.24 * sx, 0.76 * sy + yOff, -1.34 * sz]
        ],
        { tubularSegments: 28, upHint: [0, 1, 0] }
      ), pal.carbonDark);

      // Sleek LMP mirrors mounted directly onto front fender pontoon crests
      rt.addMesh(groups.Greenhouse_Cabin, "LMP_MirrorStalk" + sTag, geo.sweep(
        [[-0.011, -0.022], [0.011, -0.022], [0.011, 0.022], [-0.011, 0.022]],
        [
          [side * 0.78 * sx, 0.74 * sy + yOff, 0.64 * sz],
          [side * 0.89 * sx, 0.80 * sy + yOff, 0.61 * sz],
          [side * 0.98 * sx, 0.84 * sy + yOff, 0.58 * sz]
        ],
        { tubularSegments: 12, upHint: [0, 0, 1] }
      ), pal.carbonDark);
      rt.addMesh(groups.Greenhouse_Cabin, "LMP_MirrorPod" + sTag, geo.bevelBox(0.15 * sx, 0.068 * sy, 0.14 * sz, 0.024, 3), pal.bodyPaint, {
        pos: [side * 0.99 * sx, 0.845 * sy + yOff, 0.57 * sz]
      });
    }

    // ICONIC Full-Length Le Mans Dorsal Shark Fin
    const sharkPts = [
      [-2.24 * sz, 0.66 * sy + yOff],
      [-0.36 * sz, 0.76 * sy + yOff],
      [-0.38 * sz, 1.15 * sy + yOff],
      [-1.08 * sz, 1.06 * sy + yOff],
      [-2.22 * sz, 0.95 * sy + yOff]
    ];
    rt.addMesh(groups.Body, "LMP_DorsalSharkFin", makeExtrudeGeom(T, geo, sharkPts, 0.026 * sx, { thickness: 0.006, size: 0.006, segments: 2 }, true), pal.accentPaint, {
      rotDeg: [0, -90, 0]
    });

    // 3. LMP Front Splitter, Dive-Planes, Side Intake Pods, 6-Strake Venturi Diffuser & Wide Low LMP Wing
    const splitPts = [
      [-1.00 * sx, 1.72 * sz], [-1.02 * sx, 2.18 * sz], [-0.88 * sx, 2.44 * sz],
      [-0.56 * sx, 2.57 * sz], [0, 2.62 * sz], [0.56 * sx, 2.57 * sz],
      [0.88 * sx, 2.44 * sz], [1.02 * sx, 2.18 * sz], [1.00 * sx, 1.72 * sz],
      [0.72 * sx, 1.62 * sz], [-0.72 * sx, 1.62 * sz]
    ];
    rt.addMesh(groups.Aero_Kit, "LMP_FrontSplitter", makeExtrudeGeom(T, geo, splitPts, 0.032 * sy, { thickness: 0.007, size: 0.007, segments: 2 }, true), pal.carbon, {
      pos: [0, 0.085 * sy + yOff, 0],
      rotDeg: [90, 0, 0]
    });
    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "_L" : "_R";
      rt.addMesh(groups.Aero_Kit, "LMP_SplitterEndfence" + sTag, geo.bevelBox(0.024 * sx, 0.14 * sy, 0.42 * sz, 0.007, 2), pal.carbon, {
        pos: [side * 0.99 * sx, 0.145 * sy + yOff, 2.08 * sz],
        rotDeg: [0, side * 12, 0]
      });
      rt.addMesh(groups.Aero_Kit, "LMP_DiveCanard" + sTag, geo.sweep(
        [[-0.052, -0.008], [0.052, -0.005], [0.048, 0.009], [-0.052, 0.006]],
        [
          [side * 0.82 * sx, 0.26 * sy + yOff, 2.34 * sz],
          [side * 0.96 * sx, 0.30 * sy + yOff, 2.18 * sz],
          [side * 1.02 * sx, 0.36 * sy + yOff, 1.98 * sz]
        ],
        { tubularSegments: 14, upHint: [0, 1, 0] }
      ), pal.carbon);
      // Side skirts + recessed LMP sidepod radiator ducts
      rt.addMesh(groups.Aero_Kit, "LMP_SideSkirt" + sTag, geo.bevelBox(0.18 * sx, 0.040 * sy, 2.04 * sz, 0.012, 2), pal.carbon, {
        pos: [side * 0.92 * sx, 0.095 * sy + yOff, 0.0]
      });
      rt.addMesh(groups.Aero_Kit, "LMP_SideIntakeDuct" + sTag, geo.bevelBox(0.12 * sx, 0.30 * sy, 0.54 * sz, 0.025, 3), pal.matteLiner, {
        pos: [side * 0.86 * sx, 0.44 * sy + yOff, -0.58 * sz],
        rotDeg: [0, side * -10, 0]
      });
    }

    // Front Nose Center Tunnel Grille
    rt.addMesh(groups.Aero_Kit, "LMP_FrontTunnelGrille", geo.bevelBox(1.18 * sx, 0.16 * sy, 0.18 * sz, 0.022, 2), pal.grilleMesh, {
      pos: [0, 0.175 * sy + yOff, 2.36 * sz]
    });

    // Deep 6-Strake LMP Rear Venturi Diffuser
    rt.addMesh(groups.Aero_Kit, "LMP_RearDiffuserTray", geo.bevelBox(1.66 * sx, 0.19 * sy, 0.56 * sz, 0.025, 3), pal.carbonDark, {
      pos: [0, 0.185 * sy + yOff, -2.14 * sz],
      rotDeg: [12, 0, 0]
    });
    const lmpStrakes = [-0.72, -0.44, -0.16, 0.16, 0.44, 0.72];
    for (let i = 0; i < lmpStrakes.length; i++) {
      rt.addMesh(groups.Aero_Kit, "LMP_DiffuserStrake_" + (i + 1), geo.bevelBox(0.024 * sx, 0.19 * sy, 0.50 * sz, 0.006, 2), pal.carbon, {
        pos: [lmpStrakes[i] * sx, 0.175 * sy + yOff, -2.18 * sz],
        rotDeg: [12, 0, 0]
      });
    }
    rt.addMesh(groups.Aero_Kit, "LMP_RearFasciaMesh", geo.bevelBox(1.64 * sx, 0.34 * sy, 0.14 * sz, 0.025, 2), pal.grilleMesh, {
      pos: [0, 0.49 * sy + yOff, -2.28 * sz]
    });

    // Wide Low-Mounted LMP Rear Wing
    const wingStyle = opts.rearWing === "auto" || !opts.rearWing ? "gt_swan" : String(opts.rearWing).toLowerCase();
    if (wingStyle !== "none") {
      const rw = buildAirfoilWing({
        name: "LMP_RearWing",
        style: wingStyle,
        span: 1.96 * sx,
        chord: 0.38 * sz,
        height: 0.30 * sy,
        mountY: 0.72 * sy + yOff,
        mountZ: -2.30 * sz,
        pylonX: 0.38 * sx,
        endplateHeight: 0.34 * sy,
        _wingMat: pal.carbon,
        _endplateMat: pal.bodyPaint,
        _pylonMat: pal.carbonDark,
        _flapMat: pal.accentPaint
      }, rt);
      groups.Aero_Kit.add(rw);
    }

    // 4. Prototype Conformal Front LED Light Blades + Full-Width Rear LMP LED Lightbar + Exhausts
    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "_L" : "_R";
      const hGrid = makeHeadlightGrid(side, 5, 6, 2.28 * sz, 1.88 * sz, 0.46 * sx, 0.82 * sx, 0.56 * sx, 0.88 * sx, 0.09 * sz);
      rt.addMesh(groups.Lights_Details, "LMP_HeadlightHousing" + sTag, geo.conformalPatch(bodyMesh, hGrid, { offsetIn: -0.005, offsetOut: 0.008, yStart: 5 }), pal.headlightHousing);
      const drl1 = makeHeadlightGrid(side, 3, 6, 2.24 * sz, 2.15 * sz, 0.48 * sx, 0.82 * sx, 0.52 * sx, 0.84 * sx, 0.08 * sz);
      rt.addMesh(groups.Lights_Details, "LMP_HeadlightBlade1" + sTag, geo.conformalPatch(bodyMesh, drl1, { offsetIn: 0.002, offsetOut: 0.015, yStart: 5 }), pal.headlightLED);
      const drl2 = makeHeadlightGrid(side, 3, 6, 2.10 * sz, 2.02 * sz, 0.52 * sx, 0.84 * sx, 0.55 * sx, 0.86 * sx, 0.08 * sz);
      rt.addMesh(groups.Lights_Details, "LMP_HeadlightBlade2" + sTag, geo.conformalPatch(bodyMesh, drl2, { offsetIn: 0.002, offsetOut: 0.015, yStart: 5 }), pal.headlightLED);
    }

    // Iconic Full-Width Razor-Thin LMP Rear LED Lightbar
    rt.addMesh(groups.Lights_Details, "LMP_TaillightBezel", geo.sweep(
      [[-0.026, -0.036], [0.026, -0.036], [0.026, 0.036], [-0.026, 0.036]],
      [[-0.90 * sx, 0.72 * sy + yOff, -2.30 * sz], [-0.46 * sx, 0.71 * sy + yOff, -2.33 * sz], [0, 0.70 * sy + yOff, -2.34 * sz], [0.46 * sx, 0.71 * sy + yOff, -2.33 * sz], [0.90 * sx, 0.72 * sy + yOff, -2.30 * sz]],
      { tubularSegments: 28, upHint: [0, 1, 0] }
    ), pal.headlightHousing);
    rt.addMesh(groups.Lights_Details, "LMP_TaillightBar_LED", geo.sweep(
      [[-0.016, -0.016], [0.022, -0.014], [0.022, 0.014], [-0.016, 0.016]],
      [[-0.88 * sx, 0.72 * sy + yOff, -2.322 * sz], [-0.45 * sx, 0.71 * sy + yOff, -2.352 * sz], [0, 0.70 * sy + yOff, -2.362 * sz], [0.45 * sx, 0.71 * sy + yOff, -2.352 * sz], [0.88 * sx, 0.72 * sy + yOff, -2.322 * sz]],
      { tubularSegments: 28, upHint: [0, 1, 0] }
    ), pal.taillightLED);
    rt.addMesh(groups.Lights_Details, "LMP_FIARainLight", geo.bevelBox(0.044 * sx, 0.088 * sy, 0.036 * sz, 0.008, 2), pal.taillightLED, {
      pos: [0, 0.24 * sy + yOff, -2.38 * sz]
    });

    const exhStyle = opts.exhaustStyle === "auto" || !opts.exhaustStyle ? "dual" : opts.exhaustStyle;
    addExhaustCluster(groups.Lights_Details, exhStyle, 0.42 * sy + yOff, -2.31 * sz, 0.36 * sx, pal.titanium, pal.matteLiner, rt);

    // 5. Staggered Forged Wheels
    addStaggeredWheels(groups.Wheels_Brakes, VEHICLE_ARCHETYPES.le_mans_lmp, dims, opts, rt);

    // Optional Livery (clean twin stripes or center stripe along nose valley + fender crests!)
    addConformalLivery(groups.Body, bodyMesh, opts.livery, -2.18 * sz, 2.34 * sz, 0.76 * sx, pal.accentPaint, rt);
  }

  // ==================== VEHICLE ARCHETYPE 3: GT3 SUPERCAR COUPE ====================

  function buildGTCoupe(groups, dims, opts, pal, rt) {
    const T = rt.T;
    const geo = rt.geo;
    const sx = dims.sx, sy = dims.sy, sz = dims.sz;
    const yOff = dims.gcDelta;

    const bodyStations = scaleStations([
      { z: -2.16, points: [[0.0, 0.885], [0.42, 0.895], [0.76, 0.875], [0.89, 0.77], [0.91, 0.56], [0.84, 0.34], [0.64, 0.28], [0.0, 0.27]] },
      { z: -1.96, points: [[0.0, 0.855], [0.44, 0.875], [0.82, 0.905], [0.98, 0.785], [0.99, 0.52], [0.92, 0.24], [0.70, 0.18], [0.0, 0.175]] },
      { z: -1.66, points: [[0.0, 0.835], [0.46, 0.865], [0.86, 0.93], [1.035, 0.78], [1.045, 0.48], [0.96, 0.19], [0.76, 0.16], [0.0, 0.155]] },
      { z: -1.34, points: [[0.0, 0.845], [0.48, 0.87], [0.87, 0.945], [1.055, 0.775], [1.055, 0.46], [0.97, 0.18], [0.78, 0.155], [0.0, 0.155]] },
      { z: -0.96, points: [[0.0, 0.85], [0.48, 0.865], [0.85, 0.91], [1.015, 0.75], [1.00, 0.45], [0.94, 0.175], [0.76, 0.155], [0.0, 0.155]] },
      { z: -0.60, points: [[0.0, 0.84], [0.48, 0.85], [0.79, 0.86], [0.895, 0.705], [0.865, 0.43], [0.91, 0.17], [0.76, 0.15], [0.0, 0.15]] },
      { z: -0.10, points: [[0.0, 0.81], [0.50, 0.82], [0.78, 0.84], [0.905, 0.695], [0.885, 0.42], [0.93, 0.165], [0.78, 0.15], [0.0, 0.15]] },
      { z:  0.46, points: [[0.0, 0.76], [0.48, 0.78], [0.79, 0.825], [0.935, 0.685], [0.925, 0.42], [0.94, 0.165], [0.78, 0.15], [0.0, 0.15]] },
      { z:  0.92, points: [[0.0, 0.705], [0.44, 0.725], [0.81, 0.835], [0.975, 0.675], [0.985, 0.42], [0.95, 0.165], [0.78, 0.15], [0.0, 0.15]] },
      { z:  1.34, points: [[0.0, 0.635], [0.42, 0.66], [0.82, 0.825], [1.01, 0.635], [1.005, 0.40], [0.95, 0.165], [0.76, 0.15], [0.0, 0.15]] },
      { z:  1.72, points: [[0.0, 0.525], [0.38, 0.545], [0.75, 0.67], [0.94, 0.50], [0.93, 0.31], [0.86, 0.165], [0.68, 0.15], [0.0, 0.15]] },
      { z:  2.02, points: [[0.0, 0.41], [0.34, 0.43], [0.62, 0.485], [0.80, 0.36], [0.79, 0.24], [0.70, 0.17], [0.50, 0.165], [0.0, 0.165]] },
      { z:  2.18, points: [[0.0, 0.33], [0.28, 0.34], [0.48, 0.345], [0.59, 0.275], [0.56, 0.22], [0.45, 0.195], [0.28, 0.19], [0.0, 0.19]] },
      { z:  2.24, points: [[0.0, 0.295], [0.18, 0.295], [0.32, 0.285], [0.38, 0.25], [0.34, 0.225], [0.24, 0.215], [0.12, 0.212], [0.0, 0.212]] }
    ], sx, sy, sz, yOff);

    const bodyMesh = rt.addMesh(
      groups.Body,
      "GT_Monocoque_Body",
      geo.smoothLoft(bodyStations, {
        mirrorX: true,
        subdivU: 58,
        subdivV: 36,
        closedV: true,
        capStart: true,
        capEnd: true,
        archCutouts: [
          { z: dims.frontZ, y: dims.frontWheelR, r: dims.frontWheelR + 0.050, depth: 0.29 * sx, flare: 0.005 },
          { z: dims.rearZ,  y: dims.rearWheelR,  r: dims.rearWheelR + 0.050,  depth: 0.31 * sx, flare: 0.006 }
        ]
      }),
      pal.bodyPaint
    );

    rt.addMesh(groups.Body, "GT_UnderbodyFloor", geo.bevelBox(1.52 * sx, 0.055 * sy, 3.82 * sz, 0.018, 2), pal.matteLiner, {
      pos: [0, 0.168 * sy + yOff, -0.02 * sz]
    });

    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "L" : "R";
      addWheelWellLiner(groups.Body, "WheelWellLiner_F" + sTag, 0.67 * sx, dims.frontWheelR, dims.frontZ, dims.frontWheelR + 0.033, 0.24 * sx, side, pal.matteLiner, rt);
      addWheelWellLiner(groups.Body, "WheelWellLiner_R" + sTag, 0.69 * sx, dims.rearWheelR,  dims.rearZ,  dims.rearWheelR + 0.033,  0.26 * sx, side, pal.matteLiner, rt);
      addFenderLip(groups.Body, "FenderLip_F" + sTag, 0.995 * sx, dims.frontWheelR, dims.frontZ, dims.frontWheelR + 0.047, side, pal.carbonDark, rt);
      addFenderLip(groups.Body, "FenderLip_R" + sTag, 1.038 * sx, dims.rearWheelR,  dims.rearZ,  dims.rearWheelR + 0.047,  side, pal.carbonDark, rt);
    }

    // Flush conformal carbon hood aero vent
    bodyMesh.updateMatrixWorld(true);
    const hoodVentGrid = [];
    for (let r = 0; r < 5; r++) {
      const z = lerp(1.08 * sz, 1.44 * sz, r / 4);
      const hw = lerp(0.24 * sx, 0.20 * sx, r / 4);
      const row = [];
      for (let c = 0; c < 6; c++) row.push([lerp(-hw, hw, c / 5), z]);
      hoodVentGrid.push(row);
    }
    rt.addMesh(groups.Body, "GT_HoodAeroVent", geo.conformalPatch(bodyMesh, hoodVentGrid, { offsetIn: -0.005, offsetOut: 0.009, yStart: 5 }), pal.carbonDark);

    // Greenhouse, Cockpit, Seats, Roof Panel, Roof Scoop, A-Pillars, Engine Louvers, Mirrors
    rt.addMesh(groups.Greenhouse_Cabin, "GT_CockpitTub", geo.smoothLoft(scaleStations([
      { z: -0.78, points: [[0, 0.94], [0.42, 0.92], [0.56, 0.78], [0, 0.72]] },
      { z: -0.15, points: [[0, 0.98], [0.48, 0.95], [0.62, 0.76], [0, 0.70]] },
      { z:  0.56, points: [[0, 0.80], [0.46, 0.78], [0.58, 0.71], [0, 0.68]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 16, subdivV: 16 }), pal.cockpitMatte, { castShadow: false });

    for (let side = -1; side <= 1; side += 2) {
      rt.addMesh(groups.Greenhouse_Cabin, side > 0 ? "GT_RacingSeat_L" : "GT_RacingSeat_R",
        geo.bevelBox(0.32 * sx, 0.34 * sy, 0.14 * sz, 0.048, 3), pal.cockpitMatte, {
          pos: [side * 0.30 * sx, 0.92 * sy + yOff, -0.34 * sz],
          rotDeg: [-18, 0, 0]
        });
    }

    rt.addMesh(groups.Greenhouse_Cabin, "GT_Greenhouse_Glass", geo.smoothLoft(scaleStations([
      { z: -1.30, points: [[0, 0.87], [0.28, 0.865], [0.44, 0.84], [0.48, 0.81], [0, 0.80]] },
      { z: -0.92, points: [[0, 1.015], [0.32, 1.005], [0.52, 0.94], [0.62, 0.83], [0, 0.81]] },
      { z: -0.52, points: [[0, 1.155], [0.34, 1.145], [0.56, 1.07], [0.71, 0.82], [0, 0.79]] },
      { z: -0.14, points: [[0, 1.19], [0.35, 1.18], [0.56, 1.10], [0.74, 0.80], [0, 0.76]] },
      { z:  0.24, points: [[0, 1.135], [0.34, 1.12], [0.54, 1.04], [0.74, 0.78], [0, 0.74]] },
      { z:  0.58, points: [[0, 0.94], [0.34, 0.925], [0.58, 0.865], [0.72, 0.75], [0, 0.72]] },
      { z:  0.90, points: [[0, 0.73], [0.34, 0.725], [0.58, 0.72], [0.66, 0.695], [0, 0.685]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 34, subdivV: 26 }), pal.glass);

    rt.addMesh(groups.Greenhouse_Cabin, "GT_RoofPanel", geo.smoothLoft(scaleStations([
      { z: -0.72, points: [[0, 1.105], [0.32, 1.095], [0.48, 1.045], [0.46, 1.02], [0, 1.06]] },
      { z: -0.44, points: [[0, 1.185], [0.35, 1.175], [0.53, 1.115], [0.51, 1.085], [0, 1.14]] },
      { z: -0.14, points: [[0, 1.202], [0.36, 1.19], [0.54, 1.125], [0.52, 1.095], [0, 1.158]] },
      { z:  0.20, points: [[0, 1.152], [0.35, 1.14], [0.52, 1.075], [0.50, 1.05], [0, 1.11]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 20, subdivV: 18 }), pal.roofPaint);

    rt.addMesh(groups.Greenhouse_Cabin, "GT_RoofScoop", geo.smoothLoft(scaleStations([
      { z: -0.82, points: [[0, 1.07], [0.07, 1.06], [0.09, 1.03], [0, 1.02]] },
      { z: -0.42, points: [[0, 1.235], [0.11, 1.225], [0.15, 1.17], [0, 1.155]] },
      { z: -0.10, points: [[0, 1.268], [0.135, 1.258], [0.165, 1.19], [0, 1.18]] },
      { z:  0.06, points: [[0, 1.252], [0.125, 1.242], [0.145, 1.182], [0, 1.175]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 16, subdivV: 16 }), pal.carbon);
    rt.addMesh(groups.Greenhouse_Cabin, "GT_RoofScoopMouth", geo.bevelBox(0.22 * sx, 0.052 * sy, 0.04 * sz, 0.012, 2), pal.matteLiner, {
      pos: [0, 1.218 * sy + yOff, 0.055 * sz]
    });

    // Swept A-pillars + Wing Mirrors
    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "_L" : "_R";
      rt.addMesh(groups.Greenhouse_Cabin, "GT_APillar" + sTag, geo.sweep(
        [[-0.022, -0.016], [0.022, -0.016], [0.024, 0.016], [-0.024, 0.016]],
        [
          [side * 0.695 * sx, 0.745 * sy + yOff,  0.87 * sz],
          [side * 0.635 * sx, 0.905 * sy + yOff,  0.54 * sz],
          [side * 0.565 * sx, 1.075 * sy + yOff,  0.22 * sz],
          [side * 0.545 * sx, 1.145 * sy + yOff, -0.14 * sz],
          [side * 0.545 * sx, 1.095 * sy + yOff, -0.52 * sz],
          [side * 0.545 * sx, 0.965 * sy + yOff, -0.92 * sz],
          [side * 0.515 * sx, 0.865 * sy + yOff, -1.28 * sz]
        ],
        { tubularSegments: 30, scaleStart: 1.0, scaleEnd: 0.85, upHint: [0, 1, 0] }
      ), pal.carbonDark);

      rt.addMesh(groups.Greenhouse_Cabin, "GT_MirrorStalk" + sTag, geo.sweep(
        [[-0.012, -0.024], [0.012, -0.024], [0.014, 0.024], [-0.014, 0.024]],
        [
          [side * 0.80 * sx, 0.785 * sy + yOff, 0.52 * sz],
          [side * 0.92 * sx, 0.840 * sy + yOff, 0.49 * sz],
          [side * 1.02 * sx, 0.885 * sy + yOff, 0.46 * sz]
        ],
        { tubularSegments: 14, scaleStart: 1.0, scaleEnd: 0.72, upHint: [0, 0, 1] }
      ), pal.carbonDark);
      rt.addMesh(groups.Greenhouse_Cabin, "GT_MirrorCap" + sTag, geo.bevelBox(0.16 * sx, 0.082 * sy, 0.17 * sz, 0.030, 3), pal.bodyPaint, {
        pos: [side * 1.04 * sx, 0.895 * sy + yOff, 0.45 * sz]
      });
    }

    // Rear louvered engine bay cover (louvers seated flush into EngineDeckFrame!)
    rt.addMesh(groups.Greenhouse_Cabin, "GT_EngineDeckFrame", geo.bevelBox(0.76 * sx, 0.042 * sy, 0.96 * sz, 0.014, 3), pal.carbonDark, {
      pos: [0, 0.860 * sy + yOff, -1.44 * sz],
      rotDeg: [-2, 0, 0]
    });
    for (let i = 0; i < 4; i++) {
      rt.addMesh(groups.Greenhouse_Cabin, "GT_EngineLouver_" + (i + 1), geo.bevelBox(0.66 * sx, 0.020 * sy, 0.10 * sz, 0.005, 2), pal.carbon, {
        pos: [0, (0.878 - i * 0.005) * sy + yOff, (-1.16 - i * 0.20) * sz],
        rotDeg: [-14, 0, 0]
      });
    }

    // Aero Kit: Chin Splitter, Endplates, Canards, Grille, Side Skirts, Rear Diffuser, Rear Wing
    const splitterPts = [
      [-0.95 * sx, 1.68 * sz], [-0.98 * sx, 1.94 * sz], [-0.86 * sx, 2.14 * sz],
      [-0.56 * sx, 2.27 * sz], [0, 2.33 * sz], [0.56 * sx, 2.27 * sz],
      [0.86 * sx, 2.14 * sz], [0.98 * sx, 1.94 * sz], [0.95 * sx, 1.68 * sz],
      [0.72 * sx, 1.58 * sz], [-0.72 * sx, 1.58 * sz]
    ];
    rt.addMesh(groups.Aero_Kit, "GT_FrontSplitter", makeExtrudeGeom(T, geo, splitterPts, 0.032 * sy, { thickness: 0.008, size: 0.008, segments: 2 }, true), pal.carbon, {
      pos: [0, 0.118 * sy + yOff, 0],
      rotDeg: [90, 0, 0]
    });
    rt.addMesh(groups.Aero_Kit, "GT_FrontGrille", geo.bevelBox(1.26 * sx, 0.14 * sy, 0.16 * sz, 0.024, 3), pal.grilleMesh, {
      pos: [0, 0.185 * sy + yOff, 2.13 * sz]
    });
    rt.addMesh(groups.Aero_Kit, "GT_FrontIntakeBar", geo.bevelBox(1.14 * sx, 0.020 * sy, 0.10 * sz, 0.005, 2), pal.accentPaint, {
      pos: [0, 0.185 * sy + yOff, 2.20 * sz]
    });

    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "_L" : "_R";
      rt.addMesh(groups.Aero_Kit, "GT_SplitterEndplate" + sTag, geo.bevelBox(0.024 * sx, 0.115 * sy, 0.34 * sz, 0.007, 2), pal.carbon, {
        pos: [side * 0.96 * sx, 0.155 * sy + yOff, 1.92 * sz],
        rotDeg: [0, side * 14, 0]
      });
      rt.addMesh(groups.Aero_Kit, "GT_SplitterStrut" + sTag, geo.bevelBox(0.018 * sx, 0.11 * sy, 0.032 * sz, 0.004, 2), pal.titanium, {
        pos: [side * 0.34 * sx, 0.168 * sy + yOff, 2.23 * sz],
        rotDeg: [-16, 0, 0]
      });
      rt.addMesh(groups.Aero_Kit, "GT_Canard" + sTag, geo.sweep(
        [[-0.048, -0.008], [0.048, -0.004], [0.045, 0.009], [-0.048, 0.006]],
        [
          [side * 0.78 * sx, 0.25 * sy + yOff, 2.04 * sz],
          [side * 0.91 * sx, 0.28 * sy + yOff, 1.92 * sz],
          [side * 0.97 * sx, 0.33 * sy + yOff, 1.76 * sz]
        ],
        { tubularSegments: 14, scaleStart: 0.8, scaleEnd: 1.1, upHint: [0, 1, 0] }
      ), pal.carbon);
      rt.addMesh(groups.Aero_Kit, "GT_SideSkirt" + sTag, geo.bevelBox(0.16 * sx, 0.042 * sy, 1.76 * sz, 0.014, 3), pal.carbon, {
        pos: [side * 0.935 * sx, 0.135 * sy + yOff, 0.0]
      });
      rt.addMesh(groups.Aero_Kit, "GT_SkirtWinglet" + sTag, geo.bevelBox(0.026 * sx, 0.15 * sy, 0.24 * sz, 0.008, 2), pal.carbon, {
        pos: [side * 1.005 * sx, 0.19 * sy + yOff, -0.78 * sz],
        rotDeg: [-12, side * 6, 0]
      });
      rt.addMesh(groups.Aero_Kit, "GT_SideIntakePocket" + sTag, geo.bevelBox(0.09 * sx, 0.34 * sy, 0.44 * sz, 0.024, 3), pal.matteLiner, {
        pos: [side * 0.895 * sx, 0.50 * sy + yOff, -0.72 * sz],
        rotDeg: [0, side * -12, side * 6]
      });
      rt.addMesh(groups.Aero_Kit, "GT_SideIntakeVane" + sTag, geo.bevelBox(0.12 * sx, 0.024 * sy, 0.38 * sz, 0.007, 2), pal.carbon, {
        pos: [side * 0.93 * sx, 0.51 * sy + yOff, -0.72 * sz],
        rotDeg: [0, side * -10, side * 8]
      });
    }

    // Rear Fascia & Diffuser
    rt.addMesh(groups.Aero_Kit, "GT_RearFasciaGrille", geo.bevelBox(1.56 * sx, 0.34 * sy, 0.12 * sz, 0.028, 3), pal.grilleMesh, {
      pos: [0, 0.56 * sy + yOff, -2.12 * sz]
    });
    rt.addMesh(groups.Aero_Kit, "GT_RearDiffuser", geo.bevelBox(1.52 * sx, 0.16 * sy, 0.52 * sz, 0.024, 3), pal.carbonDark, {
      pos: [0, 0.21 * sy + yOff, -1.97 * sz],
      rotDeg: [11, 0, 0]
    });
    const gtStrakes = [-0.58, -0.20, 0.20, 0.58];
    for (let i = 0; i < gtStrakes.length; i++) {
      rt.addMesh(groups.Aero_Kit, "GT_DiffuserStrake_" + (i + 1), geo.bevelBox(0.024 * sx, 0.16 * sy, 0.45 * sz, 0.006, 2), pal.carbon, {
        pos: [gtStrakes[i] * sx, 0.198 * sy + yOff, -2.02 * sz],
        rotDeg: [11, 0, 0]
      });
    }

    // Rear Wing
    const wingStyle = opts.rearWing === "auto" || !opts.rearWing ? "gt_swan" : String(opts.rearWing).toLowerCase();
    if (wingStyle !== "none") {
      const rw = buildAirfoilWing({
        name: "GT_RearWing",
        style: wingStyle,
        span: 1.98 * sx,
        chord: 0.36 * sz,
        height: 0.33 * sy,
        mountY: 0.84 * sy + yOff,
        mountZ: -2.16 * sz,
        pylonX: 0.45 * sx,
        _wingMat: pal.carbon,
        _endplateMat: pal.bodyPaint,
        _pylonMat: pal.carbonDark,
        _flapMat: pal.accentPaint
      }, rt);
      groups.Aero_Kit.add(rw);
    }

    // Lights & Exhaust
    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "_L" : "_R";
      const hGrid = makeHeadlightGrid(side, 5, 6, 2.02 * sz, 1.68 * sz, 0.48 * sx, 0.77 * sx, 0.61 * sx, 0.82 * sx, 0.11 * sz);
      rt.addMesh(groups.Lights_Details, "GT_HeadlightHousing" + sTag, geo.conformalPatch(bodyMesh, hGrid, { offsetIn: -0.005, offsetOut: 0.008, yStart: 5 }), pal.headlightHousing);
      const d1 = makeHeadlightGrid(side, 3, 6, 1.99 * sz, 1.92 * sz, 0.50 * sx, 0.76 * sx, 0.54 * sx, 0.78 * sx, 0.10 * sz);
      rt.addMesh(groups.Lights_Details, "GT_HeadlightDRL_F" + sTag, geo.conformalPatch(bodyMesh, d1, { offsetIn: 0.002, offsetOut: 0.015, yStart: 5 }), pal.headlightLED);
      const d2 = makeHeadlightGrid(side, 5, 3, 1.96 * sz, 1.71 * sz, 0.72 * sx, 0.77 * sx, 0.77 * sx, 0.82 * sx, 0.10 * sz);
      rt.addMesh(groups.Lights_Details, "GT_HeadlightDRL_S" + sTag, geo.conformalPatch(bodyMesh, d2, { offsetIn: 0.002, offsetOut: 0.015, yStart: 5 }), pal.headlightLED);
    }

    rt.addMesh(groups.Lights_Details, "GT_TaillightBezel", geo.sweep(
      [[-0.028, -0.048], [0.028, -0.048], [0.028, 0.048], [-0.028, 0.048]],
      [[-0.84 * sx, 0.775 * sy + yOff, -2.14 * sz], [-0.44 * sx, 0.79 * sy + yOff, -2.172 * sz], [0, 0.795 * sy + yOff, -2.182 * sz], [0.44 * sx, 0.79 * sy + yOff, -2.172 * sz], [0.84 * sx, 0.775 * sy + yOff, -2.14 * sz]],
      { tubularSegments: 28, upHint: [0, 1, 0] }
    ), pal.headlightHousing);
    rt.addMesh(groups.Lights_Details, "GT_TaillightLED", geo.sweep(
      [[-0.018, -0.022], [0.022, -0.020], [0.022, 0.020], [-0.018, 0.022]],
      [[-0.82 * sx, 0.775 * sy + yOff, -2.162 * sz], [-0.43 * sx, 0.79 * sy + yOff, -2.196 * sz], [0, 0.795 * sy + yOff, -2.206 * sz], [0.43 * sx, 0.79 * sy + yOff, -2.196 * sz], [0.82 * sx, 0.775 * sy + yOff, -2.162 * sz]],
      { tubularSegments: 28, upHint: [0, 1, 0] }
    ), pal.taillightLED);
    rt.addMesh(groups.Lights_Details, "GT_FIARainLight", geo.bevelBox(0.042 * sx, 0.082 * sy, 0.032 * sz, 0.008, 2), pal.taillightLED, {
      pos: [0, 0.255 * sy + yOff, -2.20 * sz]
    });

    const exhStyle = opts.exhaustStyle === "auto" || !opts.exhaustStyle ? "quad" : opts.exhaustStyle;
    addExhaustCluster(groups.Lights_Details, exhStyle, 0.34 * sy + yOff, -2.14 * sz, 0.43 * sx, pal.titanium, pal.matteLiner, rt);

    addStaggeredWheels(groups.Wheels_Brakes, VEHICLE_ARCHETYPES.gt_coupe, dims, opts, rt);
    addConformalLivery(groups.Body, bodyMesh, opts.livery, -2.02 * sz, 2.12 * sz, 0.65 * sx, pal.accentPaint, rt);
  }

  // ==================== VEHICLE ARCHETYPE 4: EXOTIC MID-ENGINE HYPERCAR ====================

  function buildHypercar(groups, dims, opts, pal, rt) {
    const T = rt.T;
    const geo = rt.geo;
    const sx = dims.sx, sy = dims.sy, sz = dims.sz;
    const yOff = dims.gcDelta;

    // 1. Ultra-Low Sweeping Teardrop Hypercar Body with Pinched Waist & Muscular Rear Haunches
    const bodyStations = scaleStations([
      { z: -2.24, points: [[0.0, 0.76], [0.44, 0.79], [0.80, 0.80], [0.94, 0.68], [0.96, 0.44], [0.88, 0.22], [0.64, 0.16], [0.0, 0.15]] },
      { z: -1.92, points: [[0.0, 0.78], [0.46, 0.80], [0.86, 0.86], [1.02, 0.72], [1.04, 0.44], [0.96, 0.16], [0.74, 0.12], [0.0, 0.115]] },
      { z: -1.36, points: [[0.0, 0.80], [0.48, 0.81], [0.88, 0.89], [1.06, 0.72], [1.06, 0.42], [0.98, 0.14], [0.76, 0.115], [0.0, 0.115]] },
      { z: -0.82, points: [[0.0, 0.79], [0.46, 0.80], [0.82, 0.83], [0.96, 0.64], [0.92, 0.36], [0.90, 0.13], [0.74, 0.11], [0.0, 0.11]] },
      { z: -0.26, points: [[0.0, 0.76], [0.46, 0.77], [0.74, 0.76], [0.82, 0.56], [0.78, 0.32], [0.88, 0.12], [0.74, 0.11], [0.0, 0.11]] },
      { z:  0.34, points: [[0.0, 0.70], [0.44, 0.72], [0.75, 0.75], [0.86, 0.58], [0.84, 0.34], [0.91, 0.12], [0.74, 0.11], [0.0, 0.11]] },
      { z:  0.94, points: [[0.0, 0.62], [0.42, 0.65], [0.79, 0.79], [0.96, 0.62], [0.96, 0.35], [0.94, 0.12], [0.74, 0.11], [0.0, 0.11]] },
      { z:  1.38, points: [[0.0, 0.55], [0.40, 0.58], [0.80, 0.78], [1.01, 0.59], [1.01, 0.34], [0.94, 0.12], [0.72, 0.11], [0.0, 0.11]] },
      { z:  1.82, points: [[0.0, 0.44], [0.36, 0.47], [0.72, 0.58], [0.92, 0.43], [0.91, 0.25], [0.84, 0.125], [0.64, 0.115], [0.0, 0.115]] },
      { z:  2.16, points: [[0.0, 0.33], [0.30, 0.35], [0.58, 0.40], [0.74, 0.29], [0.72, 0.19], [0.62, 0.135], [0.44, 0.13], [0.0, 0.13]] },
      { z:  2.36, points: [[0.0, 0.24], [0.20, 0.245], [0.38, 0.25], [0.46, 0.20], [0.42, 0.16], [0.28, 0.145], [0.0, 0.145]] }
    ], sx, sy, sz, yOff);

    const bodyMesh = rt.addMesh(
      groups.Body,
      "Hypercar_Monocoque_Body",
      geo.smoothLoft(bodyStations, {
        mirrorX: true,
        subdivU: 60,
        subdivV: 38,
        closedV: true,
        capStart: true,
        capEnd: true,
        archCutouts: [
          { z: dims.frontZ, y: dims.frontWheelR, r: dims.frontWheelR + 0.048, depth: 0.30 * sx, flare: 0.006 },
          { z: dims.rearZ,  y: dims.rearWheelR,  r: dims.rearWheelR + 0.052,  depth: 0.33 * sx, flare: 0.008 }
        ]
      }),
      pal.bodyPaint
    );

    rt.addMesh(groups.Body, "Hypercar_UnderbodyFloor", geo.bevelBox(1.56 * sx, 0.05 * sy, 4.00 * sz, 0.016, 2), pal.matteLiner, {
      pos: [0, 0.12 * sy + yOff, 0.0]
    });

    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "L" : "R";
      addWheelWellLiner(groups.Body, "WheelWellLiner_F" + sTag, 0.66 * sx, dims.frontWheelR, dims.frontZ, dims.frontWheelR + 0.032, 0.25 * sx, side, pal.matteLiner, rt);
      addWheelWellLiner(groups.Body, "WheelWellLiner_R" + sTag, 0.68 * sx, dims.rearWheelR,  dims.rearZ,  dims.rearWheelR + 0.034,  0.28 * sx, side, pal.matteLiner, rt);
      addFenderLip(groups.Body, "FenderLip_F" + sTag, 0.99 * sx, dims.frontWheelR, dims.frontZ, dims.frontWheelR + 0.045, side, pal.carbonDark, rt);
      addFenderLip(groups.Body, "FenderLip_R" + sTag, 1.04 * sx, dims.rearWheelR,  dims.rearZ,  dims.rearWheelR + 0.048,  side, pal.carbonDark, rt);
    }

    // 2. Signature Scalloped Bugatti/McLaren Side C-Intakes & Flying Buttresses
    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "_L" : "_R";
      // Accent-colored sweeping C-blade framing deep side air cavity
      const cPath = [
        [side * 0.90 * sx, 0.16 * sy + yOff,  0.46 * sz],
        [side * 0.96 * sx, 0.36 * sy + yOff, -0.08 * sz],
        [side * 0.98 * sx, 0.66 * sy + yOff, -0.62 * sz],
        [side * 0.88 * sx, 0.82 * sy + yOff, -0.96 * sz],
        [side * 0.66 * sx, 0.96 * sy + yOff, -0.66 * sz]
      ];
      rt.addMesh(groups.Aero_Kit, "Hypercar_SideCBlade" + sTag, geo.sweep(
        [[-0.022, -0.026], [0.022, -0.026], [0.026, 0.026], [-0.026, 0.026]],
        cPath,
        { tubularSegments: 28, upHint: [0, 1, 0] }
      ), pal.accentPaint);
      // Dark scalloped side intake backing pocket
      rt.addMesh(groups.Aero_Kit, "Hypercar_SideCavity" + sTag, geo.bevelBox(0.14 * sx, 0.44 * sy, 0.72 * sz, 0.035, 3), pal.matteLiner, {
        pos: [side * 0.86 * sx, 0.46 * sy + yOff, -0.58 * sz],
        rotDeg: [0, side * -12, side * 5]
      });
      // Aerodynamic Flying Buttresses bridging roof canopy back onto rear haunches
      rt.addMesh(groups.Greenhouse_Cabin, "Hypercar_FlyingButtress" + sTag, geo.sweep(
        [[-0.028, -0.040], [0.028, -0.040], [0.032, 0.036], [-0.032, 0.036]],
        [
          [side * 0.48 * sx, 1.07 * sy + yOff, -0.32 * sz],
          [side * 0.62 * sx, 0.99 * sy + yOff, -0.84 * sz],
          [side * 0.74 * sx, 0.90 * sy + yOff, -1.42 * sz],
          [side * 0.80 * sx, 0.84 * sy + yOff, -1.86 * sz]
        ],
        { tubularSegments: 22, upHint: [0, 1, 0] }
      ), pal.bodyPaint);
    }

    // 3. Fighter-Jet Wraparound Bubble Canopy + Carbon Center Spine
    rt.addMesh(groups.Greenhouse_Cabin, "Hypercar_CockpitTub", geo.smoothLoft(scaleStations([
      { z: -0.76, points: [[0, 0.90], [0.38, 0.88], [0.50, 0.74], [0, 0.68]] },
      { z:  0.00, points: [[0, 0.94], [0.44, 0.92], [0.56, 0.70], [0, 0.66]] },
      { z:  0.70, points: [[0, 0.74], [0.40, 0.72], [0.50, 0.62], [0, 0.58]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 16, subdivV: 16 }), pal.cockpitMatte, { castShadow: false });

    rt.addMesh(groups.Greenhouse_Cabin, "Hypercar_BubbleCanopy", geo.smoothLoft(scaleStations([
      { z: -1.24, points: [[0, 0.83], [0.22, 0.82], [0.36, 0.79], [0.40, 0.75], [0, 0.74]] },
      { z: -0.74, points: [[0, 1.02], [0.30, 1.00], [0.48, 0.92], [0.60, 0.76], [0, 0.74]] },
      { z: -0.18, points: [[0, 1.125], [0.34, 1.11], [0.54, 1.02], [0.68, 0.74], [0, 0.70]] },
      { z:  0.34, points: [[0, 1.08], [0.33, 1.065], [0.53, 0.96], [0.68, 0.70], [0, 0.66]] },
      { z:  0.80, points: [[0, 0.85], [0.32, 0.84], [0.52, 0.76], [0.64, 0.64], [0, 0.60]] },
      { z:  1.12, points: [[0, 0.62], [0.28, 0.61], [0.46, 0.58], [0.52, 0.54], [0, 0.52]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 38, subdivV: 28 }), pal.glass);

    rt.addMesh(groups.Greenhouse_Cabin, "Hypercar_CenterRoofSpine", geo.smoothLoft(scaleStations([
      { z: -1.42, points: [[0, 0.84], [0.16, 0.83], [0.20, 0.79], [0, 0.78]] },
      { z: -0.64, points: [[0, 1.06], [0.22, 1.05], [0.28, 1.00], [0, 0.99]] },
      { z: -0.14, points: [[0, 1.142], [0.24, 1.132], [0.32, 1.08], [0, 1.07]] },
      { z:  0.36, points: [[0, 1.095], [0.22, 1.085], [0.28, 1.04], [0, 1.03]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 22, subdivV: 18 }), pal.roofPaint);

    // Hypercar Door-Shoulder Aero Mirrors
    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "_L" : "_R";
      rt.addMesh(groups.Greenhouse_Cabin, "Hypercar_MirrorStalk" + sTag, geo.sweep(
        [[-0.011, -0.020], [0.011, -0.020], [0.011, 0.020], [-0.011, 0.020]],
        [
          [side * 0.78 * sx, 0.72 * sy + yOff, 0.54 * sz],
          [side * 0.91 * sx, 0.78 * sy + yOff, 0.51 * sz],
          [side * 1.02 * sx, 0.82 * sy + yOff, 0.48 * sz]
        ],
        { tubularSegments: 12, upHint: [0, 0, 1] }
      ), pal.carbonDark);
      rt.addMesh(groups.Greenhouse_Cabin, "Hypercar_MirrorCap" + sTag, geo.bevelBox(0.15 * sx, 0.068 * sy, 0.14 * sz, 0.026, 3), pal.carbon, {
        pos: [side * 1.04 * sx, 0.828 * sy + yOff, 0.48 * sz]
      });
    }

    // 4. Front Splitter, Nose Intakes, Diffuser, Active Split Wing / Ducktail
    const splitPts = [
      [-0.96 * sx, 1.74 * sz], [-1.00 * sx, 2.04 * sz], [-0.82 * sx, 2.28 * sz],
      [-0.48 * sx, 2.40 * sz], [0, 2.45 * sz], [0.48 * sx, 2.40 * sz],
      [0.82 * sx, 2.28 * sz], [1.00 * sx, 2.04 * sz], [0.96 * sx, 1.74 * sz],
      [0.72 * sx, 1.62 * sz], [-0.72 * sx, 1.62 * sz]
    ];
    rt.addMesh(groups.Aero_Kit, "Hypercar_FrontSplitter", makeExtrudeGeom(T, geo, splitPts, 0.030 * sy, { thickness: 0.007, size: 0.007, segments: 2 }, true), pal.carbon, {
      pos: [0, 0.105 * sy + yOff, 0],
      rotDeg: [90, 0, 0]
    });
    rt.addMesh(groups.Aero_Kit, "Hypercar_FrontGrille", geo.bevelBox(1.30 * sx, 0.13 * sy, 0.16 * sz, 0.022, 2), pal.grilleMesh, {
      pos: [0, 0.17 * sy + yOff, 2.25 * sz]
    });
    for (let side = -1; side <= 1; side += 2) {
      rt.addMesh(groups.Aero_Kit, side > 0 ? "Hypercar_SideSkirt_L" : "Hypercar_SideSkirt_R", geo.bevelBox(0.18 * sx, 0.038 * sy, 1.84 * sz, 0.012, 2), pal.carbon, {
        pos: [side * 0.93 * sx, 0.115 * sy + yOff, 0.0]
      });
    }

    rt.addMesh(groups.Aero_Kit, "Hypercar_RearFasciaMesh", geo.bevelBox(1.68 * sx, 0.36 * sy, 0.14 * sz, 0.028, 3), pal.grilleMesh, {
      pos: [0, 0.50 * sy + yOff, -2.20 * sz]
    });
    rt.addMesh(groups.Aero_Kit, "Hypercar_RearDiffuser", geo.bevelBox(1.62 * sx, 0.18 * sy, 0.56 * sz, 0.025, 3), pal.carbonDark, {
      pos: [0, 0.175 * sy + yOff, -2.06 * sz],
      rotDeg: [13, 0, 0]
    });
    const hypStrakes = [-0.66, -0.34, 0.0, 0.34, 0.66];
    for (let i = 0; i < hypStrakes.length; i++) {
      rt.addMesh(groups.Aero_Kit, "Hypercar_DiffuserStrake_" + (i + 1), geo.bevelBox(0.024 * sx, 0.18 * sy, 0.48 * sz, 0.006, 2), pal.carbon, {
        pos: [hypStrakes[i] * sx, 0.168 * sy + yOff, -2.10 * sz],
        rotDeg: [13, 0, 0]
      });
    }

    // Active Split Hypercar Rear Wing (default "ducktail" builds sleek active elevated spoiler + hydraulic rams!)
    const wingStyle = opts.rearWing === "auto" || !opts.rearWing ? "ducktail" : String(opts.rearWing).toLowerCase();
    if (wingStyle === "ducktail") {
      // Elevated Active Hypercar Aero Wing on twin hydraulic actuators (sculpted curved wing + split center channel)
      const actProf = makeAirfoilProfile(0.32 * sz, 0.10, 0.11, true);
      rt.addMesh(groups.Aero_Kit, "Hypercar_ActiveWing_Blade", geo.sweep(actProf, [
        [-0.86 * sx, 0.94 * sy + yOff, -2.18 * sz],
        [-0.42 * sx, 0.98 * sy + yOff, -2.23 * sz],
        [ 0.0,       0.99 * sy + yOff, -2.24 * sz],
        [ 0.42 * sx, 0.98 * sy + yOff, -2.23 * sz],
        [ 0.86 * sx, 0.94 * sy + yOff, -2.18 * sz]
      ], { tubularSegments: 32, upHint: [0, 1, 0] }), pal.carbon);
      for (let side = -1; side <= 1; side += 2) {
        const sTag = side > 0 ? "_L" : "_R";
        const ramG = new T.CylinderGeometry(0.022 * sx, 0.028 * sx, 0.24 * sy, 14);
        rt.addMesh(groups.Aero_Kit, "Hypercar_WingActuator" + sTag, ramG, pal.titanium, {
          pos: [side * 0.44 * sx, 0.86 * sy + yOff, -2.12 * sz],
          rotDeg: [-18, 0, 0]
        });
        rt.addMesh(groups.Aero_Kit, "Hypercar_WingTipFin" + sTag, geo.bevelBox(0.024 * sx, 0.12 * sy, 0.34 * sz, 0.008, 2), pal.accentPaint, {
          pos: [side * 0.855 * sx, 0.94 * sy + yOff, -2.18 * sz]
        });
      }
    } else if (wingStyle !== "none") {
      const rw = buildAirfoilWing({
        name: "Hypercar_RearWing",
        style: wingStyle,
        span: 1.96 * sx,
        chord: 0.36 * sz,
        height: 0.32 * sy,
        mountY: 0.78 * sy + yOff,
        mountZ: -2.22 * sz,
        _wingMat: pal.carbon,
        _endplateMat: pal.accentPaint,
        _pylonMat: pal.carbonDark
      }, rt);
      groups.Aero_Kit.add(rw);
    }

    // 5. Sleek Crescent DRL Headlights + Wraparound Rear Infinity Light + Central Triple Exhaust
    bodyMesh.updateMatrixWorld(true);
    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "_L" : "_R";
      const hGrid = makeHeadlightGrid(side, 5, 6, 2.18 * sz, 1.78 * sz, 0.44 * sx, 0.78 * sx, 0.62 * sx, 0.85 * sx, 0.14 * sz);
      rt.addMesh(groups.Lights_Details, "Hypercar_HeadlightRecess" + sTag, geo.conformalPatch(bodyMesh, hGrid, { offsetIn: -0.005, offsetOut: 0.007, yStart: 5 }), pal.headlightHousing);
      const bladeGrid = makeHeadlightGrid(side, 3, 6, 2.14 * sz, 2.04 * sz, 0.47 * sx, 0.78 * sx, 0.54 * sx, 0.82 * sx, 0.14 * sz);
      rt.addMesh(groups.Lights_Details, "Hypercar_DRLBlade" + sTag, geo.conformalPatch(bodyMesh, bladeGrid, { offsetIn: 0.002, offsetOut: 0.015, yStart: 5 }), pal.headlightLED);
    }

    rt.addMesh(groups.Lights_Details, "Hypercar_TaillightRibbon", geo.sweep(
      [[-0.016, -0.018], [0.022, -0.015], [0.022, 0.015], [-0.016, 0.018]],
      [
        [-0.86 * sx, 0.66 * sy + yOff, -2.22 * sz],
        [-0.50 * sx, 0.70 * sy + yOff, -2.27 * sz],
        [ 0.0,       0.71 * sy + yOff, -2.28 * sz],
        [ 0.50 * sx, 0.70 * sy + yOff, -2.27 * sz],
        [ 0.86 * sx, 0.66 * sy + yOff, -2.22 * sz]
      ],
      { tubularSegments: 30, upHint: [0, 1, 0] }
    ), pal.taillightLED);

    const exhStyle = opts.exhaustStyle === "auto" || !opts.exhaustStyle ? "center_triple" : opts.exhaustStyle;
    addExhaustCluster(groups.Lights_Details, exhStyle, 0.46 * sy + yOff, -2.23 * sz, 0.42 * sx, pal.titanium, pal.matteLiner, rt);

    addStaggeredWheels(groups.Wheels_Brakes, VEHICLE_ARCHETYPES.hypercar, dims, opts, rt);
    addConformalLivery(groups.Body, bodyMesh, opts.livery, -2.06 * sz, 2.20 * sz, 0.62 * sx, pal.accentPaint, rt);
  }

  // ==================== VEHICLE ARCHETYPE 5: WIDEBODY MUSCLE COUPE ====================

  function buildMuscle(groups, dims, opts, pal, rt) {
    const T = rt.T;
    const geo = rt.geo;
    const sx = dims.sx, sy = dims.sy, sz = dims.sz;
    const yOff = dims.gcDelta;

    // 1. Long Aggressive Blunt-Nose Muscle Monocoque with High Beltline & Flared Haunches
    const bodyStations = scaleStations([
      { z: -2.32, points: [[0.0, 0.96], [0.48, 0.955], [0.84, 0.94], [0.94, 0.80], [0.95, 0.50], [0.88, 0.25], [0.68, 0.20], [0.0, 0.19]] },
      { z: -2.02, points: [[0.0, 0.96], [0.50, 0.96], [0.88, 0.965], [1.00, 0.82], [1.01, 0.50], [0.94, 0.21], [0.74, 0.17], [0.0, 0.165]] },
      { z: -1.38, points: [[0.0, 0.95], [0.52, 0.955], [0.90, 0.99], [1.04, 0.82], [1.04, 0.48], [0.96, 0.19], [0.78, 0.165], [0.0, 0.165]] },
      { z: -0.78, points: [[0.0, 0.94], [0.54, 0.94], [0.86, 0.95], [0.96, 0.78], [0.95, 0.46], [0.92, 0.18], [0.76, 0.16], [0.0, 0.16]] },
      { z:  0.00, points: [[0.0, 0.92], [0.54, 0.92], [0.84, 0.925], [0.94, 0.76], [0.93, 0.45], [0.92, 0.175], [0.76, 0.16], [0.0, 0.16]] },
      { z:  0.76, points: [[0.0, 0.91], [0.50, 0.905], [0.85, 0.91], [0.97, 0.75], [0.96, 0.45], [0.93, 0.175], [0.76, 0.16], [0.0, 0.16]] },
      { z:  1.42, points: [[0.0, 0.88], [0.48, 0.875], [0.87, 0.89], [1.02, 0.72], [1.02, 0.44], [0.95, 0.175], [0.76, 0.16], [0.0, 0.16]] },
      { z:  1.96, points: [[0.0, 0.82], [0.46, 0.815], [0.84, 0.81], [0.96, 0.66], [0.95, 0.40], [0.88, 0.18], [0.70, 0.165], [0.0, 0.165]] },
      { z:  2.34, points: [[0.0, 0.75], [0.44, 0.745], [0.78, 0.72], [0.88, 0.58], [0.87, 0.34], [0.80, 0.185], [0.60, 0.175], [0.0, 0.175]] },
      { z:  2.46, points: [[0.0, 0.69], [0.42, 0.685], [0.70, 0.65], [0.78, 0.52], [0.76, 0.30], [0.68, 0.19], [0.46, 0.185], [0.0, 0.185]] }
    ], sx, sy, sz, yOff);

    const bodyMesh = rt.addMesh(
      groups.Body,
      "Muscle_Monocoque_Body",
      geo.smoothLoft(bodyStations, {
        mirrorX: true,
        subdivU: 58,
        subdivV: 36,
        closedV: true,
        capStart: true,
        capEnd: true,
        creaseAngle: 44,
        archCutouts: [
          { z: dims.frontZ, y: dims.frontWheelR, r: dims.frontWheelR + 0.052, depth: 0.30 * sx, flare: 0.016 },
          { z: dims.rearZ,  y: dims.rearWheelR,  r: dims.rearWheelR + 0.054,  depth: 0.32 * sx, flare: 0.020 }
        ]
      }),
      pal.bodyPaint
    );

    // Bold Sculpted Power-Dome Hood Bulge + Heat Extractor Vents
    rt.addMesh(groups.Body, "Muscle_PowerDomeBulge", geo.smoothLoft(scaleStations([
      { z: 0.76, points: [[0, 0.96], [0.24, 0.955], [0.34, 0.90], [0, 0.87]] },
      { z: 1.38, points: [[0, 0.985], [0.26, 0.98], [0.38, 0.88], [0, 0.85]] },
      { z: 1.94, points: [[0, 0.925], [0.24, 0.92], [0.34, 0.82], [0, 0.79]] },
      { z: 2.18, points: [[0, 0.82], [0.18, 0.815], [0.26, 0.76], [0, 0.74]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 20, subdivV: 18 }), pal.bodyPaint);
    rt.addMesh(groups.Body, "Muscle_HoodScoopInlet", geo.bevelBox(0.38 * sx, 0.052 * sy, 0.06 * sz, 0.012, 2), pal.matteLiner, {
      pos: [0, 0.915 * sy + yOff, 2.02 * sz]
    });

    rt.addMesh(groups.Body, "Muscle_UnderbodyFloor", geo.bevelBox(1.56 * sx, 0.055 * sy, 4.18 * sz, 0.018, 2), pal.matteLiner, {
      pos: [0, 0.175 * sy + yOff, 0.04 * sz]
    });

    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "L" : "R";
      addWheelWellLiner(groups.Body, "WheelWellLiner_F" + sTag, 0.66 * sx, dims.frontWheelR, dims.frontZ, dims.frontWheelR + 0.036, 0.25 * sx, side, pal.matteLiner, rt);
      addWheelWellLiner(groups.Body, "WheelWellLiner_R" + sTag, 0.68 * sx, dims.rearWheelR,  dims.rearZ,  dims.rearWheelR + 0.038,  0.27 * sx, side, pal.matteLiner, rt);
      // Bolted Widebody Overfender Arch Flares
      addFenderLip(groups.Body, "WidebodyFlare_F" + sTag, 1.02 * sx, dims.frontWheelR, dims.frontZ, dims.frontWheelR + 0.052, side, pal.carbonDark, rt);
      addFenderLip(groups.Body, "WidebodyFlare_R" + sTag, 1.05 * sx, dims.rearWheelR,  dims.rearZ,  dims.rearWheelR + 0.054,  side, pal.carbonDark, rt);
    }

    // 2. Classic Fastback Muscle Cabin + Sloped Rear Window Louvers + Mirrors
    rt.addMesh(groups.Greenhouse_Cabin, "Muscle_CockpitTub", geo.smoothLoft(scaleStations([
      { z: -1.04, points: [[0, 1.04], [0.46, 1.02], [0.62, 0.88], [0, 0.84]] },
      { z: -0.18, points: [[0, 1.12], [0.54, 1.10], [0.68, 0.86], [0, 0.82]] },
      { z:  0.54, points: [[0, 0.96], [0.52, 0.94], [0.64, 0.84], [0, 0.82]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 16, subdivV: 16 }), pal.cockpitMatte, { castShadow: false });

    rt.addMesh(groups.Greenhouse_Cabin, "Muscle_FastbackGlass", geo.smoothLoft(scaleStations([
      { z: -1.86, points: [[0, 0.98], [0.44, 0.975], [0.62, 0.95], [0.64, 0.92], [0, 0.91]] },
      { z: -1.26, points: [[0, 1.16], [0.46, 1.15], [0.66, 1.06], [0.74, 0.92], [0, 0.90]] },
      { z: -0.66, points: [[0, 1.325], [0.48, 1.315], [0.68, 1.21], [0.78, 0.91], [0, 0.88]] },
      { z:  0.04, points: [[0, 1.335], [0.48, 1.325], [0.68, 1.22], [0.79, 0.90], [0, 0.86]] },
      { z:  0.48, points: [[0, 1.18], [0.48, 1.17], [0.68, 1.08], [0.79, 0.89], [0, 0.85]] },
      { z:  0.84, points: [[0, 0.93], [0.48, 0.925], [0.72, 0.91], [0.76, 0.88], [0, 0.86]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 34, subdivV: 26 }), pal.glass);

    // Painted Muscle Roof Panel + Muscular C-Pillar Fastback Haunch Rails
    rt.addMesh(groups.Greenhouse_Cabin, "Muscle_RoofPanel", geo.smoothLoft(scaleStations([
      { z: -0.86, points: [[0, 1.29], [0.46, 1.28], [0.62, 1.22], [0.60, 1.18], [0, 1.24]] },
      { z: -0.34, points: [[0, 1.352], [0.48, 1.342], [0.65, 1.27], [0.63, 1.23], [0, 1.30]] },
      { z:  0.14, points: [[0, 1.345], [0.48, 1.335], [0.64, 1.26], [0.62, 1.22], [0, 1.29]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 20, subdivV: 18 }), pal.roofPaint);

    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "_L" : "_R";
      // Swept A-pillar & thick fastback C-pillar sail panel
      rt.addMesh(groups.Greenhouse_Cabin, "Muscle_RoofPillar" + sTag, geo.sweep(
        [[-0.032, -0.020], [0.032, -0.020], [0.034, 0.020], [-0.034, 0.020]],
        [
          [side * 0.75 * sx, 0.90 * sy + yOff,  0.80 * sz],
          [side * 0.68 * sx, 1.12 * sy + yOff,  0.44 * sz],
          [side * 0.62 * sx, 1.30 * sy + yOff,  0.08 * sz],
          [side * 0.62 * sx, 1.28 * sy + yOff, -0.68 * sz],
          [side * 0.66 * sx, 1.10 * sy + yOff, -1.28 * sz],
          [side * 0.68 * sx, 0.94 * sy + yOff, -1.86 * sz]
        ],
        { tubularSegments: 28, scaleStart: 0.9, scaleEnd: 1.45, upHint: [0, 1, 0] }
      ), pal.bodyPaint);

      // Door mirrors
      rt.addMesh(groups.Greenhouse_Cabin, "Muscle_MirrorStalk" + sTag, geo.sweep(
        [[-0.012, -0.024], [0.012, -0.024], [0.012, 0.024], [-0.012, 0.024]],
        [
          [side * 0.84 * sx, 0.90 * sy + yOff, 0.56 * sz],
          [side * 0.97 * sx, 0.95 * sy + yOff, 0.52 * sz],
          [side * 1.07 * sx, 0.98 * sy + yOff, 0.49 * sz]
        ],
        { tubularSegments: 12, upHint: [0, 0, 1] }
      ), pal.carbonDark);
      rt.addMesh(groups.Greenhouse_Cabin, "Muscle_MirrorCap" + sTag, geo.bevelBox(0.16 * sx, 0.095 * sy, 0.14 * sz, 0.028, 3), pal.bodyPaint, {
        pos: [side * 1.09 * sx, 0.985 * sy + yOff, 0.49 * sz]
      });

      // Vertical louver support rails anchored into fastback glass so all 5 louvers lock seamlessly
      rt.addMesh(groups.Greenhouse_Cabin, "Muscle_LouverRail" + sTag, geo.sweep(
        [[-0.018, -0.014], [0.018, -0.014], [0.018, 0.014], [-0.018, 0.014]],
        [
          [side * 0.42 * sx, 1.28 * sy + yOff, -0.82 * sz],
          [side * 0.44 * sx, 1.13 * sy + yOff, -1.32 * sz],
          [side * 0.44 * sx, 0.97 * sy + yOff, -1.82 * sz]
        ],
        { tubularSegments: 16, upHint: [0, 1, 0] }
      ), pal.carbonDark);
    }

    // 5 Classic Fastback Rear Window Louver Slats
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const lz = lerp(-0.92 * sz, -1.72 * sz, t);
      const ly = lerp(1.26 * sy, 1.01 * sy, t) + yOff;
      rt.addMesh(groups.Greenhouse_Cabin, "Muscle_RearLouver_" + (i + 1),
        geo.bevelBox(0.92 * sx, 0.024 * sy, 0.13 * sz, 0.006, 2), pal.carbonDark, {
          pos: [0, ly, lz],
          rotDeg: [-6, 0, 0]
        });
    }

    // 3. Aggressive Blunt Front Mesh Grille, Chin Splitter, Side Skirts, Rear Diffuser & Ducktail
    rt.addMesh(groups.Aero_Kit, "Muscle_FrontUpperGrille", geo.bevelBox(1.52 * sx, 0.24 * sy, 0.14 * sz, 0.024, 3), pal.grilleMesh, {
      pos: [0, 0.52 * sy + yOff, 2.41 * sz]
    });
    rt.addMesh(groups.Aero_Kit, "Muscle_FrontGrilleSurround", geo.bevelBox(1.58 * sx, 0.036 * sy, 0.09 * sz, 0.01, 2), pal.carbonDark, {
      pos: [0, 0.64 * sy + yOff, 2.45 * sz]
    });
    rt.addMesh(groups.Aero_Kit, "Muscle_FrontLowerGrille", geo.bevelBox(1.38 * sx, 0.14 * sy, 0.14 * sz, 0.02, 2), pal.grilleMesh, {
      pos: [0, 0.27 * sy + yOff, 2.41 * sz]
    });
    rt.addMesh(groups.Aero_Kit, "Muscle_FrontChinSplitter", geo.bevelBox(1.88 * sx, 0.044 * sy, 0.42 * sz, 0.014, 3), pal.carbon, {
      pos: [0, 0.155 * sy + yOff, 2.34 * sz]
    });

    for (let side = -1; side <= 1; side += 2) {
      rt.addMesh(groups.Aero_Kit, side > 0 ? "Muscle_SideSkirt_L" : "Muscle_SideSkirt_R", geo.bevelBox(0.16 * sx, 0.050 * sy, 1.88 * sz, 0.014, 2), pal.carbonDark, {
        pos: [side * 0.94 * sx, 0.165 * sy + yOff, 0.02 * sz]
      });
    }

    rt.addMesh(groups.Aero_Kit, "Muscle_RearBlackoutPanel", geo.bevelBox(1.74 * sx, 0.28 * sy, 0.10 * sz, 0.02, 2), pal.carbonDark, {
      pos: [0, 0.74 * sy + yOff, -2.31 * sz]
    });
    rt.addMesh(groups.Aero_Kit, "Muscle_RearDiffuser", geo.bevelBox(1.66 * sx, 0.18 * sy, 0.42 * sz, 0.022, 3), pal.carbonDark, {
      pos: [0, 0.23 * sy + yOff, -2.18 * sz],
      rotDeg: [10, 0, 0]
    });
    const mStrakes = [-0.54, -0.18, 0.18, 0.54];
    for (let i = 0; i < mStrakes.length; i++) {
      rt.addMesh(groups.Aero_Kit, "Muscle_DiffuserFin_" + (i + 1), geo.bevelBox(0.024 * sx, 0.17 * sy, 0.36 * sz, 0.006, 2), pal.carbon, {
        pos: [mStrakes[i] * sx, 0.22 * sy + yOff, -2.22 * sz],
        rotDeg: [10, 0, 0]
      });
    }

    // Integrated Ducktail Trunk Spoiler (or custom rearWing)
    const wingStyle = opts.rearWing === "auto" || !opts.rearWing ? "ducktail" : String(opts.rearWing).toLowerCase();
    if (wingStyle !== "none") {
      const rw = buildAirfoilWing({
        name: "Muscle_RearWing",
        style: wingStyle,
        span: 1.84 * sx,
        chord: 0.34 * sz,
        height: wingStyle === "ducktail" ? 0.24 * sy : 0.32 * sy,
        mountY: 0.94 * sy + yOff,
        mountZ: -2.28 * sz,
        _wingMat: wingStyle === "ducktail" ? pal.bodyPaint : pal.carbon,
        _endplateMat: pal.accentPaint,
        _pylonMat: pal.carbonDark
      }, rt);
      groups.Aero_Kit.add(rw);
    }

    // 4. Recessed Quad Round Muscle Projector Headlights + Triple-Bar Sequential Taillights + Dual Exhausts
    const ringProf = [[-0.04, 0.056], [0.04, 0.060], [0.045, 0.068], [0.038, 0.072], [-0.04, 0.068]];
    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "_L" : "_R";
      const lampXs = [0.64 * sx, 0.48 * sx];
      for (let k = 0; k < lampXs.length; k++) {
        const lx = side * lampXs[k];
        rt.addMesh(groups.Lights_Details, "Muscle_HeadlightBezel" + sTag + "_" + (k + 1),
          geo.hollowRevolve(ringProf, { axis: "z", segments: 24 }), pal.titanium, {
            pos: [lx, 0.53 * sy + yOff, 2.45 * sz]
          });
        const lensG = new T.CylinderGeometry(0.054 * sx, 0.054 * sx, 0.04 * sz, 20);
        lensG.rotateX(Math.PI * 0.5);
        rt.addMesh(groups.Lights_Details, "Muscle_HeadlightLens" + sTag + "_" + (k + 1), lensG, pal.headlightLED, {
          pos: [lx, 0.53 * sy + yOff, 2.455 * sz]
        });
      }
      // Iconic Triple Vertical Sequential LED Taillight Bars per side
      for (let b = 0; b < 3; b++) {
        const bx = side * (0.44 + b * 0.14) * sx;
        rt.addMesh(groups.Lights_Details, "Muscle_TaillightBar" + sTag + "_" + (b + 1),
          geo.bevelBox(0.068 * sx, 0.19 * sy, 0.045 * sz, 0.012, 2), pal.taillightLED, {
            pos: [bx, 0.74 * sy + yOff, -2.355 * sz],
            rotDeg: [0, side * -6, 0]
          });
      }
    }

    const exhStyle = opts.exhaustStyle === "auto" || !opts.exhaustStyle ? "dual" : opts.exhaustStyle;
    addExhaustCluster(groups.Lights_Details, exhStyle, 0.28 * sy + yOff, -2.30 * sz, 0.56 * sx, pal.titanium, pal.matteLiner, rt);

    addStaggeredWheels(groups.Wheels_Brakes, VEHICLE_ARCHETYPES.muscle, dims, opts, rt);
    addConformalLivery(groups.Body, bodyMesh, opts.livery, -2.20 * sz, 2.30 * sz, 0.68 * sx, pal.accentPaint, rt);
  }

  // ==================== VEHICLE ARCHETYPE 6: WRC WIDEBODY RALLY HATCHBACK ====================

  function buildRallyHatch(groups, dims, opts, pal, rt) {
    const T = rt.T;
    const geo = rt.geo;
    const sx = dims.sx, sy = dims.sy, sz = dims.sz;
    const yOff = dims.gcDelta;

    // 1. Compact Punchy Hatchback Lower Body + Boxed WRC Widebody Blister Fenders
    const bodyStations = scaleStations([
      { z: -1.96, points: [[0.0, 0.88], [0.48, 0.875], [0.80, 0.84], [0.88, 0.66], [0.88, 0.36], [0.82, 0.24], [0.62, 0.21], [0.0, 0.20]] },
      { z: -1.66, points: [[0.0, 0.90], [0.50, 0.895], [0.86, 0.88], [0.97, 0.72], [0.97, 0.38], [0.90, 0.22], [0.72, 0.20], [0.0, 0.20]] },
      { z: -1.26, points: [[0.0, 0.91], [0.52, 0.905], [0.88, 0.90], [0.99, 0.72], [0.99, 0.38], [0.92, 0.22], [0.74, 0.20], [0.0, 0.20]] },
      { z: -0.78, points: [[0.0, 0.90], [0.52, 0.90], [0.82, 0.89], [0.90, 0.70], [0.89, 0.38], [0.88, 0.21], [0.72, 0.195], [0.0, 0.195]] },
      { z:  0.04, points: [[0.0, 0.89], [0.52, 0.89], [0.82, 0.88], [0.89, 0.69], [0.88, 0.38], [0.88, 0.21], [0.72, 0.195], [0.0, 0.195]] },
      { z:  0.76, points: [[0.0, 0.88], [0.50, 0.875], [0.84, 0.87], [0.94, 0.68], [0.93, 0.38], [0.89, 0.21], [0.72, 0.195], [0.0, 0.195]] },
      { z:  1.28, points: [[0.0, 0.85], [0.46, 0.845], [0.86, 0.86], [0.98, 0.68], [0.98, 0.38], [0.90, 0.21], [0.72, 0.195], [0.0, 0.195]] },
      { z:  1.76, points: [[0.0, 0.78], [0.44, 0.775], [0.78, 0.76], [0.88, 0.60], [0.87, 0.36], [0.82, 0.21], [0.64, 0.20], [0.0, 0.20]] },
      { z:  2.06, points: [[0.0, 0.66], [0.40, 0.655], [0.68, 0.63], [0.76, 0.50], [0.74, 0.30], [0.66, 0.22], [0.48, 0.21], [0.0, 0.21]] },
      { z:  2.14, points: [[0.0, 0.56], [0.34, 0.555], [0.56, 0.52], [0.62, 0.42], [0.58, 0.28], [0.44, 0.23], [0.0, 0.23]] }
    ], sx, sy, sz, yOff);

    const bodyMesh = rt.addMesh(
      groups.Body,
      "Rally_Hatch_Body",
      geo.smoothLoft(bodyStations, {
        mirrorX: true,
        subdivU: 56,
        subdivV: 36,
        closedV: true,
        capStart: true,
        capEnd: true,
        creaseAngle: 48,
        archCutouts: [
          { z: dims.frontZ, y: dims.frontWheelR, r: dims.frontWheelR + 0.062, depth: 0.28 * sx, flare: 0.018 },
          { z: dims.rearZ,  y: dims.rearWheelR,  r: dims.rearWheelR + 0.062,  depth: 0.28 * sx, flare: 0.018 }
        ]
      }),
      pal.bodyPaint
    );

    rt.addMesh(groups.Body, "Rally_UnderbodySkidFloor", geo.bevelBox(1.50 * sx, 0.06 * sy, 3.65 * sz, 0.018, 2), pal.matteLiner, {
      pos: [0, 0.20 * sy + yOff, 0.04 * sz]
    });

    // Boxed WRC Widebody Blister Fender Shoulders + Wheel Liners + Colored Rally Mudflaps
    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "L" : "R";
      addWheelWellLiner(groups.Body, "WheelWellLiner_F" + sTag, 0.64 * sx, dims.frontWheelR, dims.frontZ, dims.frontWheelR + 0.042, 0.24 * sx, side, pal.matteLiner, rt);
      addWheelWellLiner(groups.Body, "WheelWellLiner_R" + sTag, 0.64 * sx, dims.rearWheelR,  dims.rearZ,  dims.rearWheelR + 0.042,  0.24 * sx, side, pal.matteLiner, rt);
      addFenderLip(groups.Body, "RallyArchFlare_F" + sTag, 0.985 * sx, dims.frontWheelR, dims.frontZ, dims.frontWheelR + 0.060, side, pal.carbonDark, rt);
      addFenderLip(groups.Body, "RallyArchFlare_R" + sTag, 0.995 * sx, dims.rearWheelR,  dims.rearZ,  dims.rearWheelR + 0.060,  side, pal.carbonDark, rt);

      // Bold Boxed WRC Widebody Fender Air-Out Blister Shoulders (cleanly between wheels!)
      rt.addMesh(groups.Body, "Rally_BoxBlister_F" + sTag, geo.bevelBox(0.14 * sx, 0.26 * sy, 0.26 * sz, 0.025, 3), pal.bodyPaint, {
        pos: [side * 0.91 * sx, 0.54 * sy + yOff, 0.72 * sz]
      });
      rt.addMesh(groups.Body, "Rally_BoxBlister_R" + sTag, geo.bevelBox(0.15 * sx, 0.30 * sy, 0.26 * sz, 0.025, 3), pal.bodyPaint, {
        pos: [side * 0.92 * sx, 0.56 * sy + yOff, -0.70 * sz]
      });

      // Colored Rally Mudflaps tucked cleanly behind every wheel (anchored into lower rear fender!)
      rt.addMesh(groups.Lights_Details, "Rally_Mudflap_F" + sTag, geo.bevelBox(0.26 * sx, 0.28 * sy, 0.020 * sz, 0.006, 2), pal.mudflapMat, {
        pos: [side * 0.86 * sx, 0.21 * sy + yOff, dims.frontZ - dims.frontWheelR - 0.08 * sz],
        rotDeg: [-8, 0, 0]
      });
      rt.addMesh(groups.Lights_Details, "Rally_Mudflap_R" + sTag, geo.bevelBox(0.26 * sx, 0.28 * sy, 0.020 * sz, 0.006, 2), pal.mudflapMat, {
        pos: [side * 0.87 * sx, 0.21 * sy + yOff, dims.rearZ - dims.rearWheelR - 0.08 * sz],
        rotDeg: [-8, 0, 0]
      });
    }

    // 2. Tall Upright 2-Box Hatchback Cabin + WRC Roof Scoop + Dual Roof Whip Antennas
    rt.addMesh(groups.Greenhouse_Cabin, "Rally_CockpitTub", geo.smoothLoft(scaleStations([
      { z: -1.48, points: [[0, 1.24], [0.50, 1.22], [0.64, 0.88], [0, 0.82]] },
      { z: -0.18, points: [[0, 1.28], [0.56, 1.26], [0.68, 0.86], [0, 0.82]] },
      { z:  0.66, points: [[0, 1.00], [0.52, 0.98], [0.64, 0.84], [0, 0.80]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 16, subdivV: 16 }), pal.cockpitMatte, { castShadow: false });

    rt.addMesh(groups.Greenhouse_Cabin, "Rally_HatchCabin_Glass", geo.smoothLoft(scaleStations([
      { z: -1.86, points: [[0, 0.96], [0.56, 0.95], [0.70, 0.90], [0.72, 0.86], [0, 0.85]] },
      { z: -1.56, points: [[0, 1.40], [0.54, 1.39], [0.68, 1.30], [0.76, 0.88], [0, 0.85]] },
      { z: -0.84, points: [[0, 1.435], [0.56, 1.425], [0.70, 1.34], [0.78, 0.88], [0, 0.85]] },
      { z:  0.14, points: [[0, 1.425], [0.56, 1.415], [0.70, 1.33], [0.78, 0.87], [0, 0.84]] },
      { z:  0.62, points: [[0, 1.20], [0.54, 1.19], [0.69, 1.11], [0.77, 0.86], [0, 0.83]] },
      { z:  0.96, points: [[0, 0.88], [0.52, 0.875], [0.72, 0.86], [0.74, 0.83], [0, 0.82]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 32, subdivV: 26 }), pal.glass);

    rt.addMesh(groups.Greenhouse_Cabin, "Rally_RoofPanel", geo.smoothLoft(scaleStations([
      { z: -1.66, points: [[0, 1.41], [0.54, 1.40], [0.66, 1.34], [0.64, 1.30], [0, 1.36]] },
      { z: -0.78, points: [[0, 1.452], [0.56, 1.442], [0.68, 1.37], [0.66, 1.33], [0, 1.40]] },
      { z:  0.22, points: [[0, 1.440], [0.56, 1.430], [0.68, 1.36], [0.66, 1.32], [0, 1.39]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 20, subdivV: 18 }), pal.roofPaint);

    // Roof-mounted WRC Cabin Air Scoop + Antennas
    rt.addMesh(groups.Greenhouse_Cabin, "Rally_RoofScoop", geo.smoothLoft(scaleStations([
      { z: -0.36, points: [[0, 1.47], [0.10, 1.465], [0.13, 1.425], [0, 1.42]] },
      { z:  0.02, points: [[0, 1.54], [0.15, 1.535], [0.18, 1.44], [0, 1.435]] },
      { z:  0.24, points: [[0, 1.525], [0.14, 1.52], [0.16, 1.435], [0, 1.43]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 16, subdivV: 14 }), pal.accentPaint);
    rt.addMesh(groups.Greenhouse_Cabin, "Rally_RoofScoopMouth", geo.bevelBox(0.24 * sx, 0.056 * sy, 0.04 * sz, 0.01, 2), pal.matteLiner, {
      pos: [0, 1.48 * sy + yOff, 0.24 * sz]
    });

    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "_L" : "_R";
      // Thick WRC Pillars (A, B, and upright Hatch D-pillar)
      rt.addMesh(groups.Greenhouse_Cabin, "Rally_CabinFrame" + sTag, geo.sweep(
        [[-0.028, -0.020], [0.028, -0.020], [0.028, 0.020], [-0.028, 0.020]],
        [
          [side * 0.72 * sx, 0.87 * sy + yOff,  0.94 * sz],
          [side * 0.68 * sx, 1.16 * sy + yOff,  0.56 * sz],
          [side * 0.65 * sx, 1.40 * sy + yOff,  0.16 * sz],
          [side * 0.65 * sx, 1.41 * sy + yOff, -1.52 * sz],
          [side * 0.72 * sx, 0.90 * sy + yOff, -1.84 * sz]
        ],
        { tubularSegments: 26, upHint: [0, 1, 0] }
      ), pal.bodyPaint);
      // B-pillar upright
      rt.addMesh(groups.Greenhouse_Cabin, "Rally_BPillar" + sTag, geo.bevelBox(0.04 * sx, 0.54 * sy, 0.09 * sz, 0.01, 2), pal.carbonDark, {
        pos: [side * 0.72 * sx, 1.14 * sy + yOff, -0.44 * sz]
      });
      // Compact WRC Wing Mirrors
      rt.addMesh(groups.Greenhouse_Cabin, "Rally_MirrorStalk" + sTag, geo.bevelBox(0.18 * sx, 0.028 * sy, 0.05 * sz, 0.008, 2), pal.carbonDark, {
        pos: [side * 0.88 * sx, 0.94 * sy + yOff, 0.64 * sz]
      });
      rt.addMesh(groups.Greenhouse_Cabin, "Rally_MirrorCap" + sTag, geo.bevelBox(0.14 * sx, 0.08 * sy, 0.12 * sz, 0.024, 3), pal.accentPaint, {
        pos: [side * 1.00 * sx, 0.96 * sy + yOff, 0.62 * sz]
      });
      // Dual flexible rally roof antennas rooted into roof
      const antG = new T.CylinderGeometry(0.005, 0.010, 0.30 * sy, 8);
      rt.addMesh(groups.Greenhouse_Cabin, "Rally_RoofAntenna" + sTag, antG, pal.carbonDark, {
        pos: [side * 0.24 * sx, 1.56 * sy + yOff, -0.96 * sz],
        rotDeg: [-16, 0, 0]
      });
    }

    // 3. Oversized Double-Deck Rally Rear Wing on Hatch Roof Edge + Front Skid Lip + Intercooler Grille
    rt.addMesh(groups.Aero_Kit, "Rally_FrontIntercoolerGrille", geo.bevelBox(1.26 * sx, 0.26 * sy, 0.14 * sz, 0.024, 3), pal.grilleMesh, {
      pos: [0, 0.37 * sy + yOff, 2.08 * sz]
    });
    rt.addMesh(groups.Aero_Kit, "Rally_FrontSkidLip", geo.bevelBox(1.74 * sx, 0.048 * sy, 0.34 * sz, 0.014, 2), pal.carbon, {
      pos: [0, 0.205 * sy + yOff, 2.00 * sz]
    });
    rt.addMesh(groups.Aero_Kit, "Rally_RearDiffuser", geo.bevelBox(1.48 * sx, 0.16 * sy, 0.38 * sz, 0.02, 2), pal.carbonDark, {
      pos: [0, 0.25 * sy + yOff, -1.86 * sz],
      rotDeg: [10, 0, 0]
    });

    const wingStyle = opts.rearWing === "auto" || !opts.rearWing ? "rally_double" : String(opts.rearWing).toLowerCase();
    if (wingStyle !== "none") {
      const rw = buildAirfoilWing({
        name: "Rally_HatchWing",
        style: wingStyle,
        span: 1.66 * sx,
        chord: 0.34 * sz,
        height: 0.25 * sy,
        mountY: 1.39 * sy + yOff,
        mountZ: -1.80 * sz,
        _wingMat: pal.carbon,
        _endplateMat: pal.bodyPaint,
        _pylonMat: pal.carbonDark,
        _flapMat: pal.accentPaint
      }, rt);
      groups.Aero_Kit.add(rw);
    }

    // 4. 4 Glowing Front Rally Light-Pod Fog Lamps + Headlights + Hatch Taillights + Exhausts
    // Sculpted carbon light pod bar bolted cleanly onto front hood nose
    rt.addMesh(groups.Lights_Details, "Rally_FogPodHousing", geo.bevelBox(0.96 * sx, 0.15 * sy, 0.22 * sz, 0.036, 3), pal.carbonDark, {
      pos: [0, 0.67 * sy + yOff, 2.02 * sz]
    });
    const podXs = [-0.34, -0.115, 0.115, 0.34];
    const podProf = [[-0.04, 0.068], [0.045, 0.072], [0.052, 0.080], [0.045, 0.084], [-0.04, 0.078]];
    for (let i = 0; i < podXs.length; i++) {
      rt.addMesh(groups.Lights_Details, "Rally_FogLampBezel_" + (i + 1), geo.hollowRevolve(podProf, { axis: "z", segments: 24 }), pal.titanium, {
        pos: [podXs[i] * sx, 0.675 * sy + yOff, 2.12 * sz]
      });
      const lensG = new T.CylinderGeometry(0.066 * sx, 0.066 * sx, 0.04 * sz, 20);
      lensG.rotateX(Math.PI * 0.5);
      rt.addMesh(groups.Lights_Details, "Rally_FogLampLED_" + (i + 1), lensG, pal.headlightLED, {
        pos: [podXs[i] * sx, 0.675 * sy + yOff, 2.13 * sz]
      });
    }

    // Standard upper corner headlights + rear hatch corner taillights
    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "_L" : "_R";
      rt.addMesh(groups.Lights_Details, "Rally_Headlight" + sTag, geo.bevelBox(0.26 * sx, 0.10 * sy, 0.14 * sz, 0.025, 2), pal.headlightLED, {
        pos: [side * 0.64 * sx, 0.62 * sy + yOff, 2.01 * sz],
        rotDeg: [0, side * 18, 0]
      });
      rt.addMesh(groups.Lights_Details, "Rally_Taillight" + sTag, geo.bevelBox(0.32 * sx, 0.14 * sy, 0.09 * sz, 0.024, 2), pal.taillightLED, {
        pos: [side * 0.66 * sx, 0.78 * sy + yOff, -1.94 * sz],
        rotDeg: [0, side * -12, 0]
      });
    }

    const exhStyle = opts.exhaustStyle === "auto" || !opts.exhaustStyle ? "dual" : opts.exhaustStyle;
    addExhaustCluster(groups.Lights_Details, exhStyle, 0.27 * sy + yOff, -1.97 * sz, 0.44 * sx, pal.titanium, pal.matteLiner, rt);

    addStaggeredWheels(groups.Wheels_Brakes, VEHICLE_ARCHETYPES.rally_hatch, dims, opts, rt);
    addConformalLivery(groups.Body, bodyMesh, opts.livery, -1.84 * sz, 1.98 * sz, 0.62 * sx, pal.accentPaint, rt);
  }

  // ==================== VEHICLE ARCHETYPE 7: CYBERPUNK LOW WEDGE INTERCEPTOR ====================

  function buildCyberpunk(groups, dims, opts, pal, rt) {
    const T = rt.T;
    const geo = rt.geo;
    const sx = dims.sx, sy = dims.sy, sz = dims.sz;
    const yOff = dims.gcDelta;

    // 1. Razor-Crisp Low-Slung Wide Wedge Monocoque (`creaseAngle: 32` for sharp cyber-chines + sculpted front fender crests over low nose valley!)
    const bodyStations = scaleStations([
      { z: -2.34, points: [[0.0, 0.87], [0.56, 0.87], [0.96, 0.84], [1.02, 0.70], [1.00, 0.44], [0.92, 0.22], [0.68, 0.16], [0.0, 0.15]] },
      { z: -1.92, points: [[0.0, 0.84], [0.58, 0.84], [0.98, 0.86], [1.07, 0.72], [1.06, 0.44], [0.98, 0.16], [0.76, 0.12], [0.0, 0.115]] },
      { z: -1.38, points: [[0.0, 0.82], [0.58, 0.82], [0.98, 0.87], [1.08, 0.72], [1.08, 0.42], [1.00, 0.14], [0.78, 0.115], [0.0, 0.115]] },
      { z: -0.76, points: [[0.0, 0.78], [0.56, 0.78], [0.94, 0.81], [1.02, 0.66], [0.98, 0.38], [0.94, 0.13], [0.76, 0.11], [0.0, 0.11]] },
      { z:  0.04, points: [[0.0, 0.73], [0.54, 0.73], [0.92, 0.78], [1.00, 0.64], [0.96, 0.36], [0.94, 0.125], [0.76, 0.11], [0.0, 0.11]] },
      { z:  0.86, points: [[0.0, 0.64], [0.46, 0.65], [0.68, 0.77], [0.90, 0.80], [1.02, 0.66], [1.01, 0.35], [0.95, 0.125], [0.76, 0.11], [0.0, 0.11]] },
      { z:  1.14, points: [[0.0, 0.60], [0.44, 0.61], [0.68, 0.78], [0.90, 0.82], [1.03, 0.68], [1.02, 0.36], [0.95, 0.125], [0.75, 0.11], [0.0, 0.11]] },
      { z:  1.40, points: [[0.0, 0.56], [0.43, 0.57], [0.68, 0.79], [0.90, 0.82], [1.03, 0.68], [1.02, 0.36], [0.95, 0.125], [0.74, 0.11], [0.0, 0.11]] },
      { z:  1.68, points: [[0.0, 0.50], [0.42, 0.51], [0.66, 0.74], [0.88, 0.77], [1.01, 0.63], [0.99, 0.33], [0.93, 0.125], [0.72, 0.11], [0.0, 0.11]] },
      { z:  1.96, points: [[0.0, 0.43], [0.42, 0.44], [0.64, 0.52], [0.84, 0.56], [0.96, 0.44], [0.94, 0.25], [0.86, 0.13], [0.66, 0.115], [0.0, 0.115]] },
      { z:  2.32, points: [[0.0, 0.30], [0.42, 0.30], [0.78, 0.31], [0.86, 0.25], [0.82, 0.18], [0.70, 0.135], [0.48, 0.13], [0.0, 0.13]] },
      { z:  2.42, points: [[0.0, 0.24], [0.36, 0.24], [0.64, 0.24], [0.70, 0.20], [0.64, 0.16], [0.46, 0.145], [0.0, 0.145]] }
    ], sx, sy, sz, yOff);

    const bodyMesh = rt.addMesh(
      groups.Body,
      "Cyberpunk_Wedge_Monocoque",
      geo.smoothLoft(bodyStations, {
        mirrorX: true,
        subdivU: 60,
        subdivV: 36,
        closedV: true,
        capStart: true,
        capEnd: true,
        creaseAngle: 32,
        archCutouts: [
          { z: dims.frontZ, y: dims.frontWheelR, r: dims.frontWheelR + 0.044, depth: 0.31 * sx, flare: 0.008 },
          { z: dims.rearZ,  y: dims.rearWheelR,  r: dims.rearWheelR + 0.050,  depth: 0.34 * sx, flare: 0.010 }
        ]
      }),
      pal.bodyPaint
    );

    rt.addMesh(groups.Body, "Cyberpunk_UnderbodyFloor", geo.bevelBox(1.62 * sx, 0.05 * sy, 4.24 * sz, 0.015, 2), pal.matteLiner, {
      pos: [0, 0.115 * sy + yOff, 0.02 * sz]
    });

    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "L" : "R";
      addWheelWellLiner(groups.Body, "WheelWellLiner_F" + sTag, 0.71 * sx, dims.frontWheelR, dims.frontZ, dims.frontWheelR + 0.024, 0.22 * sx, side, pal.matteLiner, rt);
      addWheelWellLiner(groups.Body, "WheelWellLiner_R" + sTag, 0.70 * sx, dims.rearWheelR,  dims.rearZ,  dims.rearWheelR + 0.030,  0.28 * sx, side, pal.matteLiner, rt);
      addFenderLip(groups.Body, "CyberArchTrim_F" + sTag, 1.00 * sx, dims.frontWheelR, dims.frontZ, dims.frontWheelR + 0.042, side, pal.carbonDark, rt, Math.PI * 0.45);
      addFenderLip(groups.Body, "CyberArchTrim_R" + sTag, 1.05 * sx, dims.rearWheelR,  dims.rearZ,  dims.rearWheelR + 0.046,  side, pal.carbonDark, rt, Math.PI * 0.46);
    }

    // 2. Faceted Stealth-Fighter Armored Canopy + Louvered Rear Engine Deck + Digital Side Cameras
    rt.addMesh(groups.Greenhouse_Cabin, "Cyberpunk_CockpitTub", geo.smoothLoft(scaleStations([
      { z: -0.82, points: [[0, 0.90], [0.42, 0.89], [0.56, 0.74], [0, 0.70]] },
      { z:  0.04, points: [[0, 0.95], [0.46, 0.94], [0.62, 0.70], [0, 0.66]] },
      { z:  0.82, points: [[0, 0.72], [0.44, 0.71], [0.56, 0.60], [0, 0.58]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 16, subdivV: 16 }), pal.cockpitMatte, { castShadow: false });

    rt.addMesh(groups.Greenhouse_Cabin, "Cyberpunk_StealthCanopy", geo.smoothLoft(scaleStations([
      { z: -1.16, points: [[0, 0.86], [0.36, 0.855], [0.54, 0.82], [0.58, 0.78], [0, 0.77]] },
      { z: -0.58, points: [[0, 1.085], [0.42, 1.075], [0.64, 0.98], [0.74, 0.76], [0, 0.74]] },
      { z:  0.08, points: [[0, 1.110], [0.42, 1.100], [0.64, 0.99], [0.76, 0.72], [0, 0.69]] },
      { z:  0.66, points: [[0, 0.91], [0.40, 0.90], [0.62, 0.82], [0.74, 0.66], [0, 0.63]] },
      { z:  1.16, points: [[0, 0.64], [0.38, 0.635], [0.60, 0.62], [0.68, 0.58], [0, 0.57]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 34, subdivV: 26, creaseAngle: 28 }), pal.glass);

    rt.addMesh(groups.Greenhouse_Cabin, "Cyberpunk_ArmoredRoof", geo.smoothLoft(scaleStations([
      { z: -0.78, points: [[0, 1.05], [0.38, 1.04], [0.54, 0.98], [0.52, 0.95], [0, 1.00]] },
      { z: -0.32, points: [[0, 1.124], [0.42, 1.114], [0.58, 1.04], [0.56, 1.01], [0, 1.07]] },
      { z:  0.18, points: [[0, 1.116], [0.40, 1.106], [0.56, 1.03], [0.54, 1.00], [0, 1.06]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 20, subdivV: 18, creaseAngle: 28 }), pal.roofPaint);

    // Armored Louvered Rear Engine Bay Deck (6 stepped matte-carbon louvers seated into recessed deck frame)
    rt.addMesh(groups.Greenhouse_Cabin, "Cyberpunk_RearDeckFrame", geo.bevelBox(1.06 * sx, 0.05 * sy, 1.48 * sz, 0.015, 2), pal.carbonDark, {
      pos: [0, 0.855 * sy + yOff, -1.52 * sz],
      rotDeg: [-6, 0, 0]
    });
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      rt.addMesh(groups.Greenhouse_Cabin, "Cyberpunk_EngineLouver_" + (i + 1),
        geo.bevelBox(lerp(0.86, 1.00, t) * sx, 0.024 * sy, 0.14 * sz, 0.005, 2), pal.bodyPaint, {
          pos: [0, lerp(0.96, 0.87, t) * sy + yOff, lerp(-0.98, -2.06, t) * sz],
          rotDeg: [-16, 0, 0]
        });
    }

    // Angular Digital Cyber-Camera Side Pods + Sill Neon Accent Blades
    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "_L" : "_R";
      rt.addMesh(groups.Greenhouse_Cabin, "Cyberpunk_CamArm" + sTag, geo.bevelBox(0.20 * sx, 0.024 * sy, 0.055 * sz, 0.006, 2), pal.carbonDark, {
        pos: [side * 0.94 * sx, 0.72 * sy + yOff, 0.64 * sz]
      });
      rt.addMesh(groups.Greenhouse_Cabin, "Cyberpunk_CamPod" + sTag, geo.bevelBox(0.11 * sx, 0.044 * sy, 0.10 * sz, 0.010, 2), pal.accentPaint, {
        pos: [side * 1.05 * sx, 0.725 * sy + yOff, 0.63 * sz]
      });
      // Angular side skirts with glowing neon edge trim
      rt.addMesh(groups.Aero_Kit, "Cyberpunk_SideSkirt" + sTag, geo.bevelBox(0.20 * sx, 0.046 * sy, 1.92 * sz, 0.010, 2), pal.carbonDark, {
        pos: [side * 0.96 * sx, 0.115 * sy + yOff, 0.0]
      });
      rt.addMesh(groups.Lights_Details, "Cyberpunk_SillNeonStrip" + sTag, geo.bevelBox(0.024 * sx, 0.018 * sy, 1.72 * sz, 0.005, 2), pal.headlightLED, {
        pos: [side * 1.055 * sx, 0.125 * sy + yOff, 0.0]
      });
      // Side armored air intake scoop
      rt.addMesh(groups.Aero_Kit, "Cyberpunk_SideIntake" + sTag, geo.bevelBox(0.12 * sx, 0.28 * sy, 0.56 * sz, 0.018, 2), pal.matteLiner, {
        pos: [side * 0.96 * sx, 0.48 * sy + yOff, -0.68 * sz],
        rotDeg: [0, side * -8, 0]
      });
    }

    // 3. Knife-Edge Front Splitter, Heavy Angular Rear Diffuser & Optional Rear Wing
    rt.addMesh(groups.Aero_Kit, "Cyberpunk_FrontSplitter", geo.bevelBox(1.88 * sx, 0.036 * sy, 0.54 * sz, 0.010, 2), pal.carbonDark, {
      pos: [0, 0.11 * sy + yOff, 2.24 * sz]
    });
    rt.addMesh(groups.Aero_Kit, "Cyberpunk_RearDiffuser", geo.bevelBox(1.76 * sx, 0.20 * sy, 0.56 * sz, 0.018, 2), pal.carbonDark, {
      pos: [0, 0.19 * sy + yOff, -2.14 * sz],
      rotDeg: [11, 0, 0]
    });
    const cpStrakes = [-0.74, -0.36, 0.36, 0.74];
    for (let i = 0; i < cpStrakes.length; i++) {
      rt.addMesh(groups.Aero_Kit, "Cyberpunk_DiffuserBlade_" + (i + 1), geo.bevelBox(0.026 * sx, 0.20 * sy, 0.48 * sz, 0.005, 2), pal.accentPaint, {
        pos: [cpStrakes[i] * sx, 0.18 * sy + yOff, -2.18 * sz],
        rotDeg: [11, 0, 0]
      });
    }

    const wingStyle = opts.rearWing === "auto" || !opts.rearWing ? "ducktail" : String(opts.rearWing).toLowerCase();
    if (wingStyle !== "none") {
      const rw = buildAirfoilWing({
        name: "Cyberpunk_RearWing",
        style: wingStyle,
        span: 1.98 * sx,
        chord: 0.34 * sz,
        height: wingStyle === "ducktail" ? 0.20 * sy : 0.32 * sy,
        mountY: 0.85 * sy + yOff,
        mountZ: -2.30 * sz,
        _wingMat: pal.carbonDark,
        _endplateMat: pal.accentPaint,
        _pylonMat: pal.carbonDark
      }, rt);
      groups.Aero_Kit.add(rw);
    }

    // 4. Full-Width Neon Glowing Front & Rear Lightbars + Twin Glowing Rear Jet-Thruster Housings
    // Front razor visor + glowing full-width neon blade
    rt.addMesh(groups.Lights_Details, "Cyberpunk_FrontVisorRecess", geo.bevelBox(1.56 * sx, 0.068 * sy, 0.14 * sz, 0.014, 2), pal.headlightHousing, {
      pos: [0, 0.275 * sy + yOff, 2.34 * sz]
    });
    rt.addMesh(groups.Lights_Details, "Cyberpunk_FrontNeonLightbar", geo.bevelBox(1.50 * sx, 0.026 * sy, 0.06 * sz, 0.007, 2), pal.headlightLED, {
      pos: [0, 0.275 * sy + yOff, 2.40 * sz]
    });
    for (let side = -1; side <= 1; side += 2) {
      rt.addMesh(groups.Lights_Details, side > 0 ? "Cyberpunk_FrontFangLED_L" : "Cyberpunk_FrontFangLED_R",
        geo.bevelBox(0.028 * sx, 0.11 * sy, 0.08 * sz, 0.006, 2), pal.headlightLED, {
          pos: [side * 0.72 * sx, 0.23 * sy + yOff, 2.38 * sz],
          rotDeg: [0, 0, side * 14]
        });
    }

    // Full-Width Rear Segmented Neon Matrix Bar
    rt.addMesh(groups.Lights_Details, "Cyberpunk_RearLightHousing", geo.bevelBox(1.94 * sx, 0.14 * sy, 0.12 * sz, 0.018, 2), pal.headlightHousing, {
      pos: [0, 0.71 * sy + yOff, -2.31 * sz]
    });
    rt.addMesh(groups.Lights_Details, "Cyberpunk_RearNeonLightbar", geo.bevelBox(1.88 * sx, 0.056 * sy, 0.06 * sz, 0.010, 2), pal.taillightLED, {
      pos: [0, 0.71 * sy + yOff, -2.36 * sz]
    });

    // Twin Heavy-Duty Glowing Rear Jet-Thruster Housings (`hollowRevolve` + plasma afterburner core!)
    const thrustProf = [
      [-0.18, 0.095],
      [ 0.14, 0.112],
      [ 0.16, 0.128],
      [ 0.12, 0.136],
      [-0.18, 0.126]
    ];
    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "_L" : "_R";
      rt.addMesh(groups.Lights_Details, "Cyberpunk_JetThrusterNozzle" + sTag,
        geo.hollowRevolve(thrustProf, { axis: "z", segments: 32 }), pal.steelDark, {
          pos: [side * 0.34 * sx, 0.42 * sy + yOff, -2.28 * sz]
        });
      const coreG = new T.CylinderGeometry(0.088 * sx, 0.088 * sx, 0.10 * sz, 24);
      coreG.rotateX(Math.PI * 0.5);
      rt.addMesh(groups.Lights_Details, "Cyberpunk_ThrusterPlasmaCore" + sTag, coreG, pal.headlightLED, {
        pos: [side * 0.34 * sx, 0.42 * sy + yOff, -2.25 * sz]
      });
    }

    addStaggeredWheels(groups.Wheels_Brakes, VEHICLE_ARCHETYPES.cyberpunk, dims, opts, rt);
    addConformalLivery(groups.Body, bodyMesh, opts.livery, -2.18 * sz, 2.26 * sz, 0.72 * sx, pal.accentPaint, rt);
  }

  // ==================== VEHICLE ARCHETYPE 8: BAJA TROPHY TRUCK / OFF-ROAD BUGGY ====================

  function buildOffroadBuggy(groups, dims, opts, pal, rt) {
    const T = rt.T;
    const geo = rt.geo;
    const sx = dims.sx, sy = dims.sy, sz = dims.sz;
    const yOff = dims.gcDelta;

    // 1. Cut-High Lifted Trophy Truck Body (Generous Ground Clearance ~0.36m + Full-Width Flared Desert Fenders!)
    const bodyStations = scaleStations([
      { z: -2.22, points: [[0.0, 0.88], [0.56, 0.88], [0.94, 0.96], [1.02, 0.88], [0.98, 0.62], [0.76, 0.46], [0.0, 0.44]] },
      { z: -1.96, points: [[0.0, 0.86], [0.56, 0.86], [0.96, 1.04], [1.06, 0.94], [1.03, 0.64], [0.78, 0.45], [0.0, 0.43]] },
      { z: -1.48, points: [[0.0, 0.84], [0.56, 0.84], [0.96, 1.09], [1.07, 0.97], [1.04, 0.68], [0.78, 0.45], [0.0, 0.42]] },
      { z: -0.94, points: [[0.0, 0.92], [0.58, 0.92], [0.95, 1.04], [1.04, 0.88], [1.00, 0.56], [0.78, 0.42], [0.0, 0.40]] },
      { z:  0.08, points: [[0.0, 0.98], [0.58, 0.98], [0.92, 0.98], [0.98, 0.78], [0.94, 0.50], [0.78, 0.40], [0.0, 0.39]] },
      { z:  0.94, points: [[0.0, 1.04], [0.56, 1.04], [0.95, 1.06], [1.04, 0.90], [1.01, 0.58], [0.76, 0.42], [0.0, 0.40]] },
      { z:  1.46, points: [[0.0, 1.04], [0.54, 1.03], [0.96, 1.11], [1.07, 0.98], [1.04, 0.68], [0.74, 0.46], [0.0, 0.44]] },
      { z:  1.96, points: [[0.0, 0.98], [0.52, 0.97], [0.94, 1.03], [1.03, 0.88], [0.98, 0.62], [0.68, 0.49], [0.0, 0.47]] },
      { z:  2.22, points: [[0.0, 0.88], [0.46, 0.87], [0.76, 0.83], [0.82, 0.70], [0.74, 0.56], [0.52, 0.52], [0.0, 0.51]] }
    ], sx, sy, sz, yOff);

    const bodyMesh = rt.addMesh(
      groups.Body,
      "Baja_Trophy_Body",
      geo.smoothLoft(bodyStations, {
        mirrorX: true,
        subdivU: 58,
        subdivV: 36,
        closedV: true,
        capStart: true,
        capEnd: true,
        creaseAngle: 42,
        archCutouts: [
          { z: dims.frontZ, y: dims.frontWheelR + 0.02 * sy, r: dims.frontWheelR + 0.085, depth: 0.38 * sx, flare: 0.022 },
          { z: dims.rearZ,  y: dims.rearWheelR + 0.02 * sy,  r: dims.rearWheelR + 0.085,  depth: 0.38 * sx, flare: 0.022 }
        ]
      }),
      pal.bodyPaint
    );

    // Heavy-Duty Steel Ladder Chassis Frame Rails + Belly Pan
    rt.addMesh(groups.Body, "Baja_ChassisBellyPan", geo.bevelBox(1.16 * sx, 0.12 * sy, 3.88 * sz, 0.025, 2), pal.steelDark, {
      pos: [0, 0.42 * sy + yOff, -0.04 * sz]
    });

    // Helper: surface-projected Baja fender arch trim so every point sits 100% flush on the fiberglass fender (zero air loop!)
    bodyMesh.updateMatrixWorld(true);
    function addProjectedBajaArch(name, yCenter, zCenter, archR, side) {
      const pts = [];
      const steps = 18;
      const lim = Math.PI * 0.37;
      for (let i = 0; i <= steps; i++) {
        const a = lerp(-lim, lim, i / steps);
        const py = yCenter + Math.cos(a) * archR;
        const pz = zCenter + Math.sin(a) * archR;
        const hit = geo.projectSurface(bodyMesh, side * 2.5, pz, py, [-side, 0, 0]);
        if (hit.hit && Math.abs(hit.point.x) >= 0.88 * sx) {
          pts.push([hit.point.x + side * 0.004, py, pz]);
        }
      }
      if (pts.length >= 4) {
        // Gentle 2-pass smoothing along X so the projected arch trim forms a crisp, wobble-free fender flare
        for (let pass = 0; pass < 2; pass++) {
          const prevX = pts.map(function (p) { return p[0]; });
          for (let k = 1; k < pts.length - 1; k++) {
            pts[k][0] = 0.25 * prevX[k - 1] + 0.50 * prevX[k] + 0.25 * prevX[k + 1];
          }
        }
        const lipGeom = geo.sweep(
          [[-0.014, -0.022], [0.014, -0.018], [0.012, 0.018], [-0.012, 0.022]],
          pts,
          { tubularSegments: 22, upHint: [side, 0, 0] }
        );
        rt.addMesh(groups.Body, name, lipGeom, pal.carbonDark);
      }
    }

    for (let side = -1; side <= 1; side += 2) {
      rt.addMesh(groups.Body, side > 0 ? "Baja_FrameRail_L" : "Baja_FrameRail_R", geo.bevelBox(0.10 * sx, 0.14 * sy, 4.10 * sz, 0.02, 2), pal.steelDark, {
        pos: [side * 0.46 * sx, 0.44 * sy + yOff, -0.02 * sz]
      });
      addProjectedBajaArch("BajaArchTrim_F" + (side > 0 ? "L" : "R"), dims.frontWheelR + 0.02 * sy, dims.frontZ, dims.frontWheelR + 0.132, side);
      addProjectedBajaArch("BajaArchTrim_R" + (side > 0 ? "L" : "R"), dims.rearWheelR + 0.02 * sy,  dims.rearZ,  dims.rearWheelR + 0.132,  side);
    }

    // 2. Upright Armored Trophy Cab + Full Exposed Tubular Steel Exo Roll Cage (`sweep`!)
    rt.addMesh(groups.Greenhouse_Cabin, "Baja_CockpitTub", geo.bevelBox(1.36 * sx, 0.46 * sy, 1.38 * sz, 0.06, 3), pal.cockpitMatte, {
      pos: [0, 1.14 * sy + yOff, 0.04 * sz]
    });
    for (let side = -1; side <= 1; side += 2) {
      rt.addMesh(groups.Greenhouse_Cabin, side > 0 ? "Baja_BucketSeat_L" : "Baja_BucketSeat_R",
        geo.bevelBox(0.36 * sx, 0.46 * sy, 0.16 * sz, 0.045, 3), pal.accentPaint, {
          pos: [side * 0.34 * sx, 1.24 * sy + yOff, -0.26 * sz],
          rotDeg: [-14, 0, 0]
        });
    }

    // Steep Windshield + Armored Roof Cap
    rt.addMesh(groups.Greenhouse_Cabin, "Baja_Windshield_Glass", geo.smoothLoft(scaleStations([
      { z: -0.58, points: [[0, 1.60], [0.56, 1.59], [0.68, 1.50], [0.74, 1.02], [0, 0.98]] },
      { z:  0.44, points: [[0, 1.60], [0.56, 1.59], [0.68, 1.50], [0.76, 1.02], [0, 0.98]] },
      { z:  0.88, points: [[0, 1.06], [0.56, 1.05], [0.72, 1.03], [0.74, 0.98], [0, 0.97]] }
    ], sx, sy, sz, yOff), { mirrorX: true, subdivU: 20, subdivV: 20 }), pal.glass);

    rt.addMesh(groups.Greenhouse_Cabin, "Baja_RoofPanel", geo.bevelBox(1.32 * sx, 0.075 * sy, 1.16 * sz, 0.028, 3), pal.roofPaint, {
      pos: [0, 1.60 * sy + yOff, -0.06 * sz]
    });

    // FULL EXPOSED TUBULAR STEEL EXO ROLL CAGE (100% continuous & anchored to chassis + roof!)
    const cageProf = makeCircleProfile(0.032 * ((sx + sy) * 0.5), 12);
    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "_L" : "_R";
      // Main outer longitudinal exo rail: front cowl -> A-pillar -> roof edge -> fastback bed rail -> rear corner!
      rt.addMesh(groups.Greenhouse_Cabin, "Baja_RollCage_MainRail" + sTag, geo.sweep(cageProf, [
        [side * 0.74 * sx, 0.96 * sy + yOff,  0.90 * sz],
        [side * 0.68 * sx, 1.62 * sy + yOff,  0.46 * sz],
        [side * 0.68 * sx, 1.62 * sy + yOff, -0.62 * sz],
        [side * 0.74 * sx, 1.24 * sy + yOff, -1.36 * sz],
        [side * 0.78 * sx, 0.84 * sy + yOff, -2.14 * sz],
        [side * 0.72 * sx, 0.52 * sy + yOff, -2.18 * sz]
      ], { tubularSegments: 36, upHint: [0, 1, 0] }), pal.steelDark);

      // Vertical B-pillar roll hoop legs rooted into lower chassis
      rt.addMesh(groups.Greenhouse_Cabin, "Baja_RollCage_BPost" + sTag, geo.sweep(cageProf, [
        [side * 0.72 * sx, 0.52 * sy + yOff, -0.62 * sz],
        [side * 0.74 * sx, 1.04 * sy + yOff, -0.62 * sz],
        [side * 0.68 * sx, 1.62 * sy + yOff, -0.62 * sz]
      ], { tubularSegments: 14, upHint: [0, 0, 1] }), pal.steelDark);

      // Rear shock-tower vertical brace linking fastback rail down into chassis over rear axle
      rt.addMesh(groups.Greenhouse_Cabin, "Baja_RollCage_ShockBrace" + sTag, geo.sweep(cageProf, [
        [side * 0.62 * sx, 0.52 * sy + yOff, -1.48 * sz],
        [side * 0.72 * sx, 1.24 * sy + yOff, -1.36 * sz]
      ], { tubularSegments: 10, upHint: [0, 0, 1] }), pal.steelDark);
    }

    // Transverse roll cage cross-bars (front header, rear roof hoop, bed X-brace, rear bumper tube)
    const crossBars = [
      { name: "Baja_CageBar_FrontHeader", p0: [-0.68 * sx, 1.62 * sy + yOff,  0.46 * sz], p1: [0.68 * sx, 1.62 * sy + yOff,  0.46 * sz] },
      { name: "Baja_CageBar_RearRoof",    p0: [-0.68 * sx, 1.62 * sy + yOff, -0.62 * sz], p1: [0.68 * sx, 1.62 * sy + yOff, -0.62 * sz] },
      { name: "Baja_CageBar_MidBed",      p0: [-0.74 * sx, 1.24 * sy + yOff, -1.36 * sz], p1: [0.74 * sx, 1.24 * sy + yOff, -1.36 * sz] },
      { name: "Baja_CageBar_RearUpper",   p0: [-0.78 * sx, 0.84 * sy + yOff, -2.14 * sz], p1: [0.78 * sx, 0.84 * sy + yOff, -2.14 * sz] },
      { name: "Baja_RearBumperTube",      p0: [-0.88 * sx, 0.52 * sy + yOff, -2.20 * sz], p1: [0.88 * sx, 0.52 * sy + yOff, -2.20 * sz] }
    ];
    for (let i = 0; i < crossBars.length; i++) {
      const cb = crossBars[i];
      rt.addMesh(groups.Greenhouse_Cabin, cb.name, geo.sweep(cageProf, [cb.p0, cb.p1], { tubularSegments: 12, upHint: [0, 1, 0] }), pal.steelDark);
    }

    // 3. Front Steel Skid Plate + Tubular Stinger Bull Bar + Roof LED Lightbar
    rt.addMesh(groups.Aero_Kit, "Baja_FrontSkidPlate", geo.bevelBox(1.06 * sx, 0.052 * sy, 0.68 * sz, 0.016, 2), pal.aluminum, {
      pos: [0, 0.49 * sy + yOff, 2.04 * sz],
      rotDeg: [-32, 0, 0]
    });
    // Tubular Baja Bull Bar / Stinger Bumper anchored cleanly into front frame rails
    rt.addMesh(groups.Aero_Kit, "Baja_FrontBullBar", geo.sweep(cageProf, [
      [-0.74 * sx, 0.52 * sy + yOff, 2.18 * sz],
      [-0.78 * sx, 0.64 * sy + yOff, 2.32 * sz],
      [-0.36 * sx, 0.72 * sy + yOff, 2.38 * sz],
      [ 0.36 * sx, 0.72 * sy + yOff, 2.38 * sz],
      [ 0.78 * sx, 0.64 * sy + yOff, 2.32 * sz],
      [ 0.74 * sx, 0.52 * sy + yOff, 2.18 * sz]
    ], { tubularSegments: 24, upHint: [0, 1, 0] }), pal.steelDark);
    rt.addMesh(groups.Aero_Kit, "Baja_BullBarStinger", geo.sweep(cageProf, [
      [-0.34 * sx, 0.72 * sy + yOff, 2.38 * sz],
      [-0.22 * sx, 0.94 * sy + yOff, 2.30 * sz],
      [ 0.22 * sx, 0.94 * sy + yOff, 2.30 * sz],
      [ 0.34 * sx, 0.72 * sy + yOff, 2.38 * sz]
    ], { tubularSegments: 16, upHint: [0, 1, 0] }), pal.steelDark);
    // Front grille mesh
    rt.addMesh(groups.Aero_Kit, "Baja_FrontGrille", geo.bevelBox(1.18 * sx, 0.24 * sy, 0.14 * sz, 0.022, 2), pal.grilleMesh, {
      pos: [0, 0.74 * sy + yOff, 2.20 * sz]
    });

    // Roof-Mounted Wide LED Lightbar (bolted cleanly onto front roof header bar!)
    rt.addMesh(groups.Lights_Details, "Baja_RoofLightbarHousing", geo.bevelBox(1.18 * sx, 0.095 * sy, 0.10 * sz, 0.022, 2), pal.carbonDark, {
      pos: [0, 1.69 * sy + yOff, 0.46 * sz]
    });
    rt.addMesh(groups.Lights_Details, "Baja_RoofLightbarLED", geo.bevelBox(1.10 * sx, 0.056 * sy, 0.05 * sz, 0.012, 2), pal.headlightLED, {
      pos: [0, 1.69 * sy + yOff, 0.505 * sz]
    });

    // Front Bumper Auxiliary Spotlights + Headlights + Rear Taillights
    for (let side = -1; side <= 1; side += 2) {
      const sTag = side > 0 ? "_L" : "_R";
      const spotG = new T.CylinderGeometry(0.08 * sx, 0.08 * sx, 0.08 * sz, 20);
      spotG.rotateX(Math.PI * 0.5);
      rt.addMesh(groups.Lights_Details, "Baja_BullBarSpotHousing" + sTag, spotG, pal.carbonDark, {
        pos: [side * 0.22 * sx, 0.79 * sy + yOff, 2.36 * sz]
      });
      const spotLens = new T.CylinderGeometry(0.068 * sx, 0.068 * sx, 0.03 * sz, 18);
      spotLens.rotateX(Math.PI * 0.5);
      rt.addMesh(groups.Lights_Details, "Baja_BullBarSpotLED" + sTag, spotLens, pal.headlightLED, {
        pos: [side * 0.22 * sx, 0.79 * sy + yOff, 2.395 * sz]
      });
      rt.addMesh(groups.Lights_Details, "Baja_Headlight" + sTag, geo.bevelBox(0.24 * sx, 0.10 * sy, 0.12 * sz, 0.02, 2), pal.headlightLED, {
        pos: [side * 0.62 * sx, 0.76 * sy + yOff, 2.18 * sz]
      });
      rt.addMesh(groups.Lights_Details, "Baja_RearTaillight" + sTag, geo.bevelBox(0.28 * sx, 0.08 * sy, 0.07 * sz, 0.016, 2), pal.taillightLED, {
        pos: [side * 0.56 * sx, 0.84 * sy + yOff, -2.18 * sz]
      });
    }

    // 4. Visible Long-Travel Desert Suspension + Anodized Coilover Shocks
    const armProf = makeCircleProfile(0.026, 10);
    const shockProf = makeCircleProfile(0.042, 12);
    function addBajaAxle(prefix, axleZ, trackX, wheelR) {
      for (let side = -1; side <= 1; side += 2) {
        const sTag = side > 0 ? "_L" : "_R";
        const hubX = trackX - 0.12 * sx;
        // Heavy tubular A-arms connecting chassis rails directly to wheel hubs
        rt.addMesh(groups.Wheels_Brakes, prefix + "_LowerArm" + sTag, geo.sweep(armProf, [
          [side * 0.44 * sx, 0.42 * sy + yOff, axleZ],
          [side * hubX, wheelR - 0.04, axleZ]
        ], { tubularSegments: 8, upHint: [0, 1, 0] }), pal.steelDark);
        rt.addMesh(groups.Wheels_Brakes, prefix + "_UpperArm" + sTag, geo.sweep(armProf, [
          [side * 0.48 * sx, 0.64 * sy + yOff, axleZ],
          [side * hubX, wheelR + 0.12, axleZ]
        ], { tubularSegments: 8, upHint: [0, 1, 0] }), pal.steelDark);
        // Bright anodized desert coilover shock bridging lower arm up into body shock tower
        rt.addMesh(groups.Wheels_Brakes, prefix + "_CoiloverShock" + sTag, geo.sweep(shockProf, [
          [side * (hubX * 0.82), wheelR + 0.01, axleZ],
          [side * 0.62 * sx, 0.94 * sy + yOff, axleZ]
        ], { tubularSegments: 10, upHint: [0, 0, 1] }), pal.accentPaint);
        // Inner hub upright
        rt.addMesh(groups.Wheels_Brakes, prefix + "_HubKnuckle" + sTag, geo.bevelBox(0.12 * sx, 0.28, 0.24, 0.025, 2), pal.steelDark, {
          pos: [side * hubX, wheelR, axleZ]
        });
      }
    }
    addBajaAxle("BajaFrontSusp", dims.frontZ, dims.frontTrack, dims.frontWheelR);
    addBajaAxle("BajaRearSusp",  dims.rearZ,  dims.rearTrack,  dims.rearWheelR);

    // 5. Angled Full-Size Spare Tire Mounted Cleanly in the Rear Bed!
    const spareCradleG = geo.bevelBox(0.68 * sx, 0.16 * sy, 0.72 * sz, 0.025, 2);
    rt.addMesh(groups.Lights_Details, "Baja_SpareTireCradle", spareCradleG, pal.steelDark, {
      pos: [0, 0.84 * sy + yOff, -1.62 * sz],
      rotDeg: [28, 0, 0]
    });
    const spareWheel = geo.wheelAssembly({
      name: "Baja_SpareTire",
      radius: Math.min(dims.rearWheelR * 0.93, 0.42),
      width: Math.min(dims.rearWheelW * 0.88, 0.30),
      side: 1,
      tireColor: opts.tireColor || "#141518",
      rimColor: opts.rimColor || VEHICLE_ARCHETYPES.offroad_buggy.defaultRimColor,
      spokeStyle: opts.spokeStyle || VEHICLE_ARCHETYPES.offroad_buggy.defaultSpokeStyle,
      caliperColor: opts.caliperColor || VEHICLE_ARCHETYPES.offroad_buggy.defaultCaliperColor,
      brakeDisc: false,
      segments: 28
    });
    // Orient spare tire lying angled in the bed (axle tilted up-and-back cleanly on cradle)
    spareWheel.rotation.set(0, 0, Math.PI * 0.5);
    const spareHolder = new T.Group();
    spareHolder.name = "Baja_SpareTireMount";
    spareHolder.position.set(0, 0.98 * sy + yOff, -1.62 * sz);
    spareHolder.rotation.set(-30 * DEG2RAD, 0, 0);
    spareHolder.add(spareWheel);
    rt.registerWheelGroup(spareWheel);
    groups.Lights_Details.add(spareHolder);

    // Optional Rear Wing if explicitly requested (defaults to "none" for Baja)
    if (opts.rearWing && opts.rearWing !== "auto" && opts.rearWing !== "none") {
      const rw = buildAirfoilWing({
        name: "Baja_RearWing",
        style: String(opts.rearWing).toLowerCase(),
        span: 1.56 * sx,
        chord: 0.30 * sz,
        height: 0.24 * sy,
        mountY: 1.60 * sy + yOff,
        mountZ: -0.58 * sz,
        _wingMat: pal.carbonDark,
        _endplateMat: pal.accentPaint,
        _pylonMat: pal.steelDark
      }, rt);
      groups.Aero_Kit.add(rw);
    }

    const exhStyle = opts.exhaustStyle === "auto" || !opts.exhaustStyle ? "dual" : opts.exhaustStyle;
    addExhaustCluster(groups.Lights_Details, exhStyle, 0.48 * sy + yOff, -2.14 * sz, 0.48 * sx, pal.titanium, pal.matteLiner, rt);

    // 6. Oversized Chunky Off-Road Tires grounded cleanly at Y = 0.000
    addStaggeredWheels(groups.Wheels_Brakes, VEHICLE_ARCHETYPES.offroad_buggy, dims, opts, rt);
    addConformalLivery(groups.Body, bodyMesh, opts.livery, 0.90 * sz, 2.08 * sz, 0.62 * sx, pal.accentPaint, rt);
  }

  // ==================== 1. MAIN VEHICLE PARAMETRIC BUILDER ====================

  function buildVehicle(opts, helpers) {
    const rt = createRuntimeHelpers(helpers);
    const T = rt.T;
    const o = opts || {};

    const rawArch = String(o.archetype || "gt_coupe").toLowerCase().trim();
    const cfg = VEHICLE_ARCHETYPES[rawArch] || VEHICLE_ARCHETYPES.gt_coupe;

    const targetL = o.length !== undefined ? clamp(safeNum(o.length, cfg.length), cfg.length * 0.72, cfg.length * 1.38) : cfg.length;
    const targetW = o.width !== undefined ? clamp(safeNum(o.width, cfg.width), cfg.width * 0.72, cfg.width * 1.38) : cfg.width;
    const targetH = o.height !== undefined ? clamp(safeNum(o.height, cfg.height), cfg.height * 0.72, cfg.height * 1.38) : cfg.height;

    const sx = targetW / cfg.width;
    const sy = targetH / cfg.height;
    const sz = targetL / cfg.length;

    const wbRatio = o.wheelbase !== undefined
      ? clamp(safeNum(o.wheelbase, cfg.wheelbase * sz) / cfg.wheelbase, sz * 0.86, sz * 1.16)
      : sz;
    const gcDelta = o.groundClearance !== undefined
      ? clamp(safeNum(o.groundClearance, cfg.groundClearance) - cfg.groundClearance, -0.05, 0.14)
      : 0;

    const wheelScale = (sy + sz) * 0.5;
    const frontWheelR = o.frontWheelR !== undefined
      ? clamp(safeNum(o.frontWheelR, cfg.frontWheelR), 0.22, 0.56)
      : cfg.frontWheelR * wheelScale;
    const rearWheelR = o.rearWheelR !== undefined
      ? clamp(safeNum(o.rearWheelR, cfg.rearWheelR), 0.22, 0.58)
      : cfg.rearWheelR * wheelScale;

    const baseWW = o.wheelWidth !== undefined
      ? clamp(safeNum(o.wheelWidth, cfg.wheelWidth), 0.16, 0.48)
      : cfg.wheelWidth * sx;

    const frontWheelW = cfg.id === "f1_openwheel" ? baseWW * 0.94 : (cfg.id === "gt_coupe" || cfg.id === "hypercar" || cfg.id === "cyberpunk" ? baseWW * 0.92 : baseWW);
    const rearWheelW = cfg.id === "f1_openwheel" ? baseWW * 1.12 : (cfg.id === "gt_coupe" || cfg.id === "hypercar" || cfg.id === "cyberpunk" ? baseWW * 1.08 : baseWW);

    // Exact track half-widths per archetype so tires sit flush inside arches (or exposed for F1)
    let frontTrackBase = 0.895;
    let rearTrackBase = 0.925;
    if (cfg.id === "f1_openwheel")       { frontTrackBase = 0.815; rearTrackBase = 0.795; }
    else if (cfg.id === "le_mans_lmp")   { frontTrackBase = 0.865; rearTrackBase = 0.880; }
    else if (cfg.id === "gt_coupe")      { frontTrackBase = 0.895; rearTrackBase = 0.925; }
    else if (cfg.id === "hypercar")      { frontTrackBase = 0.885; rearTrackBase = 0.925; }
    else if (cfg.id === "muscle")        { frontTrackBase = 0.895; rearTrackBase = 0.915; }
    else if (cfg.id === "rally_hatch")   { frontTrackBase = 0.865; rearTrackBase = 0.875; }
    else if (cfg.id === "cyberpunk")     { frontTrackBase = 0.905; rearTrackBase = 0.935; }
    else if (cfg.id === "offroad_buggy") { frontTrackBase = 0.920; rearTrackBase = 0.920; }

    const dims = {
      sx: sx,
      sy: sy,
      sz: sz,
      gcDelta: gcDelta,
      frontZ: cfg.frontZ * wbRatio,
      rearZ: cfg.rearZ * wbRatio,
      frontWheelR: frontWheelR,
      rearWheelR: rearWheelR,
      frontWheelW: frontWheelW,
      rearWheelW: rearWheelW,
      frontTrack: frontTrackBase * sx,
      rearTrack: rearTrackBase * sx
    };

    const pal = buildVehiclePalette(o, cfg, rt);

    const root = new T.Group();
    root.name = String(o.name || ("Vehicle_" + cfg.id));
    root.userData.partType = "vehicle";
    root.userData.archetype = cfg.id;

    const groups = {
      Body: new T.Group(),
      Greenhouse_Cabin: new T.Group(),
      Aero_Kit: new T.Group(),
      Lights_Details: new T.Group(),
      Wheels_Brakes: new T.Group()
    };
    groups.Body.name = "Body";
    groups.Greenhouse_Cabin.name = "Greenhouse_Cabin";
    groups.Aero_Kit.name = "Aero_Kit";
    groups.Lights_Details.name = "Lights_Details";
    groups.Wheels_Brakes.name = "Wheels_Brakes";

    root.add(groups.Body);
    root.add(groups.Greenhouse_Cabin);
    root.add(groups.Aero_Kit);
    root.add(groups.Lights_Details);
    root.add(groups.Wheels_Brakes);

    if (cfg.id === "f1_openwheel") {
      buildF1OpenWheel(groups, dims, o, pal, rt);
    } else if (cfg.id === "le_mans_lmp") {
      buildLeMansLMP(groups, dims, o, pal, rt);
    } else if (cfg.id === "hypercar") {
      buildHypercar(groups, dims, o, pal, rt);
    } else if (cfg.id === "muscle") {
      buildMuscle(groups, dims, o, pal, rt);
    } else if (cfg.id === "rally_hatch") {
      buildRallyHatch(groups, dims, o, pal, rt);
    } else if (cfg.id === "cyberpunk") {
      buildCyberpunk(groups, dims, o, pal, rt);
    } else if (cfg.id === "offroad_buggy") {
      buildOffroadBuggy(groups, dims, o, pal, rt);
    } else {
      buildGTCoupe(groups, dims, o, pal, rt);
    }

    // Exact Grounding Guarantee: shift all direct child groups so lowest point rests at exact Y = 0.000
    root.updateMatrixWorld(true);
    const bbox = new T.Box3().setFromObject(root);
    if (!bbox.isEmpty() && Number.isFinite(bbox.min.y) && Math.abs(bbox.min.y) > 1e-4) {
      const shiftY = -bbox.min.y;
      for (let i = 0; i < root.children.length; i++) {
        root.children[i].position.y += shiftY;
      }
      root.updateMatrixWorld(true);
    }

    return root;
  }

  // ==================== 3. PARAMETRIC HIGH-POLY WEAPON BUILDER ====================

  function buildWeapon(opts, helpers) {
    const rt = createRuntimeHelpers(helpers);
    const T = rt.T;
    const geo = rt.geo;
    const o = opts || {};

    const kind = String(o.kind || "sword").toLowerCase().trim();
    const defaultLens = {
      sword: 1.48,
      katana: 1.38,
      greatsword: 1.98,
      axe: 1.34,
      spear: 2.18,
      dagger: 0.64
    };
    const baseL = defaultLens[kind] || 1.48;
    const length = clamp(safeNum(o.length, baseL), 0.30, 4.50);
    const s = length / baseL;

    const bladeColor = o.bladeColor || (kind === "katana" ? "#d9e1ec" : "#c7d1de");
    const guardColor = o.guardColor || (kind === "katana" ? "#262b36" : "#d4a437");
    const gripColor = o.gripColor || "#3c2418";
    const accentColor = o.accentColor || "#38bdf8";
    const emissiveEdge = Boolean(o.emissiveEdge);
    const emissiveColor = o.emissiveColor || accentColor;

    const bladeMat = rt.makeMat({
      color: bladeColor,
      metalness: 0.92,
      roughness: 0.16,
      clearcoat: 0.45,
      texture: "metal",
      repeat: [2, 4],
      envMapIntensity: 1.42
    });
    const guardMat = rt.makeMat({
      color: guardColor,
      metalness: 0.88,
      roughness: 0.24,
      clearcoat: 0.30,
      envMapIntensity: 1.28
    });
    const gripMat = rt.makeMat({
      color: gripColor,
      metalness: 0.06,
      roughness: 0.82,
      texture: "wood",
      repeat: [2, 4],
      envMapIntensity: 0.40
    });
    const accentMat = rt.makeMat({
      color: accentColor,
      metalness: 0.22,
      roughness: 0.12,
      clearcoat: 1.0,
      emissive: emissiveColor,
      emissiveIntensity: emissiveEdge ? 2.6 : 0.75
    });
    const edgeGlowMat = rt.makeMat({
      color: emissiveColor,
      emissive: emissiveColor,
      emissiveIntensity: 3.4,
      roughness: 0.10,
      metalness: 0.0
    });

    const root = new T.Group();
    root.name = String(o.name || ("Weapon_" + kind));
    root.userData.partType = "weapon";
    root.userData.weaponKind = kind;

    const bladeGrp = new T.Group(); bladeGrp.name = "Blade";
    const guardGrp = new T.Group(); guardGrp.name = "Guard_Fittings";
    const hiltGrp  = new T.Group(); hiltGrp.name  = "Hilt_Pommel";
    root.add(bladeGrp, guardGrp, hiltGrp);

    // Helper: loft vertical Y-axis blade cleanly by passing 3D station rings directly to smoothLoft
    function loftVerticalRings(rings, subdivU, subdivV, creaseAngle) {
      return geo.smoothLoft(rings, {
        subdivU: subdivU || 32,
        subdivV: subdivV || 24,
        closedV: true,
        capStart: true,
        capEnd: true,
        creaseAngle: creaseAngle !== undefined ? creaseAngle : 34
      });
    }

    function diamondBladeRing(y, halfW, halfT, fullerDepth, zShift) {
      const f = Math.max(0.001, halfT - fullerDepth);
      const zs = safeNum(zShift, 0);
      return [
        [0, y, zs + f],
        [halfW * 0.24, y, zs + halfT],
        [halfW, y, zs],
        [halfW * 0.24, y, zs - halfT],
        [0, y, zs - f],
        [-halfW * 0.24, y, zs - halfT],
        [-halfW, y, zs],
        [-halfW * 0.24, y, zs + halfT]
      ];
    }

    if (kind === "katana") {
      // Curved Single-Edged Shinogi-Zukuri Katana (standing vertical, curved gracefully along +Z!)
      const kashiraH = 0.04 * s;
      const gripEndY = 0.34 * s;
      const bladeEndY = 1.38 * s;

      // Curved Tsuka grip (`sweep` oval profile + braided wrap bands)
      const gripPath = [
        [0, kashiraH * 0.5, 0.008 * s],
        [0, gripEndY * 0.5, 0.002 * s],
        [0, gripEndY + 0.02 * s, 0.0]
      ];
      rt.addMesh(hiltGrp, "Katana_TsukaGrip", geo.sweep(makeOvalProfile(0.015 * s, 0.023 * s, 14), gripPath, {
        tubularSegments: 18, upHint: [0, 0, 1]
      }), gripMat);

      // Kashira pommel cap at base (Y = 0)
      rt.addMesh(hiltGrp, "Katana_KashiraPommel", geo.bevelBox(0.034 * s, 0.042 * s, 0.052 * s, 0.009 * s, 3), guardMat, {
        pos: [0, 0.021 * s, 0.009 * s]
      });
      // Ribbed Tsuka-ito wrap collars
      for (let i = 0; i < 6; i++) {
        const wy = lerp(0.065 * s, gripEndY - 0.03 * s, i / 5);
        const wz = lerp(0.007 * s, 0.001 * s, i / 5);
        rt.addMesh(hiltGrp, "Katana_TsukaWrap_" + (i + 1), geo.bevelBox(0.034 * s, 0.014 * s, 0.050 * s, 0.005 * s, 2), accentMat, {
          pos: [0, wy, wz]
        });
      }

      // Ornate Circular Tsuba Handguard + Habaki Blade Collar
      const tsubaProf = [
        [-0.008 * s, 0.012 * s], [-0.008 * s, 0.052 * s], [-0.004 * s, 0.058 * s],
        [ 0.004 * s, 0.058 * s], [ 0.008 * s, 0.052 * s], [ 0.008 * s, 0.012 * s]
      ];
      rt.addMesh(guardGrp, "Katana_TsubaGuard", geo.hollowRevolve(tsubaProf, { axis: "y", segments: 36 }), guardMat, {
        pos: [0, gripEndY + 0.008 * s, 0]
      });
      rt.addMesh(guardGrp, "Katana_HabakiCollar", geo.bevelBox(0.020 * s, 0.044 * s, 0.046 * s, 0.004 * s, 2), guardMat, {
        pos: [0, gripEndY + 0.032 * s, 0]
      });

      // Curved Shinogi-Zukuri Single-Edged Blade (`smoothLoft` with sori curve!)
      const kRings = [];
      const steps = 10;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const y = lerp(gripEndY + 0.02 * s, bladeEndY, t);
        const sori = -0.058 * s * t * t; // graceful curve back toward -Z spine
        const chordZ = lerp(0.036 * s, 0.024 * s, t) * (t > 0.90 ? lerp(1.0, 0.08, (t - 0.90) / 0.10) : 1.0);
        const thickX = lerp(0.0085 * s, 0.0042 * s, t) * (t > 0.92 ? 0.35 : 1.0);
        // Single-edged cross-section: flat spine at -Z, ridge (shinogi), razor edge at +Z
        kRings.push([
          [0, y, sori + chordZ * 0.62],                // Razor cutting edge (+Z)
          [thickX * 0.92, y, sori + chordZ * 0.02],    // Shinogi ridge (+X)
          [thickX * 0.72, y, sori - chordZ * 0.38],    // Spine bevel (+X)
          [0, y, sori - chordZ * 0.44],                // Spine mune (-Z)
          [-thickX * 0.72, y, sori - chordZ * 0.38],   // Spine bevel (-X)
          [-thickX * 0.92, y, sori + chordZ * 0.02]    // Shinogi ridge (-X)
        ]);
      }
      rt.addMesh(bladeGrp, "Katana_CurvedBlade", loftVerticalRings(kRings, 36, 20, 30), bladeMat);

      if (emissiveEdge) {
        const edgePts = [];
        for (let i = 0; i <= 14; i++) {
          const t = i / 14;
          const y = lerp(gripEndY + 0.05 * s, bladeEndY - 0.015 * s, t);
          const sori = -0.058 * s * t * t;
          const chordZ = lerp(0.036 * s, 0.024 * s, t) * (t > 0.90 ? lerp(1.0, 0.12, (t - 0.90) / 0.10) : 1.0);
          edgePts.push([0, y, sori + chordZ * 0.61]);
        }
        rt.addMesh(bladeGrp, "Katana_EmissiveEdge", geo.sweep(makeCircleProfile(0.0045 * s, 8), edgePts, {
          tubularSegments: 28, upHint: [1, 0, 0]
        }), edgeGlowMat);
      }
    } else if (kind === "axe") {
      // High-Poly Sculpted Battle Axe: Curved Haft + Riveted Socket + Dual Swept Crescent Blade + War Spike
      const haftPath = [
        [0, 0.04 * s, 0],
        [0, 0.38 * s, -0.024 * s],
        [0, 0.78 * s,  0.022 * s],
        [0, 1.18 * s,  0.0]
      ];
      rt.addMesh(hiltGrp, "Axe_HaftShaft", geo.sweep(makeOvalProfile(0.022 * s, 0.032 * s, 14), haftPath, {
        tubularSegments: 28, scaleStart: 1.08, scaleEnd: 0.95, upHint: [0, 0, 1]
      }), gripMat);

      // Steel Butt Cap grounded at Y = 0
      const buttProf = [
        [0.0, 0.004 * s], [0.02 * s, 0.032 * s], [0.06 * s, 0.036 * s], [0.09 * s, 0.030 * s], [0.09 * s, 0.014 * s], [0.0, 0.004 * s]
      ];
      rt.addMesh(hiltGrp, "Axe_PommelButtCap", geo.hollowRevolve(buttProf, { axis: "y", segments: 24 }), guardMat);

      // Steel reinforcement grip collars
      for (let i = 0; i < 3; i++) {
        const y = lerp(0.20 * s, 0.52 * s, i / 2);
        const z = lerp(-0.018 * s, -0.008 * s, i / 2);
        rt.addMesh(hiltGrp, "Axe_GripRing_" + (i + 1), geo.bevelBox(0.052 * s, 0.022 * s, 0.072 * s, 0.006 * s, 2), guardMat, {
          pos: [0, y, z]
        });
      }

      // Heavy Riveted Steel Head Socket + Top Finial Spear Spike
      rt.addMesh(guardGrp, "Axe_HeadSocket", geo.bevelBox(0.074 * s, 0.24 * s, 0.11 * s, 0.016 * s, 3), guardMat, {
        pos: [0, 1.08 * s, 0]
      });
      rt.addMesh(bladeGrp, "Axe_TopSpike", loftVerticalRings([
        diamondBladeRing(1.16 * s, 0.036 * s, 0.024 * s, 0.003 * s, 0),
        diamondBladeRing(1.26 * s, 0.022 * s, 0.015 * s, 0.002 * s, 0),
        diamondBladeRing(1.34 * s, 0.003 * s, 0.003 * s, 0.0, 0)
      ], 16, 16, 28), bladeMat);

      // Sculpted Swept Crescent Battle-Axe Blade (front +Z cheek tapering to razor curved edge)
      const axePts = [
        [0.02 * s, -0.09 * s],
        [0.14 * s, -0.14 * s],
        [0.29 * s, -0.24 * s],
        [0.34 * s, -0.10 * s],
        [0.35 * s,  0.04 * s],
        [0.31 * s,  0.19 * s],
        [0.18 * s,  0.14 * s],
        [0.02 * s,  0.09 * s]
      ];
      const axeG = makeExtrudeGeom(T, geo, axePts, 0.030 * s, { thickness: 0.012 * s, size: 0.018 * s, segments: 3 }, true);
      rt.addMesh(bladeGrp, "Axe_CrescentBlade", axeG, bladeMat, {
        pos: [0, 1.07 * s, 0.03 * s],
        rotDeg: [0, -90, 0]
      });
      // Rear Armor-Piercing War Spike (-Z cheek)
      const backPts = [
        [0.02 * s, -0.055 * s],
        [0.24 * s, -0.030 * s],
        [0.26 * s,  0.015 * s],
        [0.16 * s,  0.068 * s],
        [0.02 * s,  0.065 * s]
      ];
      const backG = makeExtrudeGeom(T, geo, backPts, 0.026 * s, { thickness: 0.010 * s, size: 0.012 * s, segments: 2 }, true);
      rt.addMesh(bladeGrp, "Axe_RearWarSpike", backG, bladeMat, {
        pos: [0, 1.08 * s, -0.03 * s],
        rotDeg: [0, 90, 0]
      });

      if (emissiveEdge) {
        const edgePts = [
          [0, 0.84 * s, 0.32 * s],
          [0, 0.98 * s, 0.375 * s],
          [0, 1.12 * s, 0.382 * s],
          [0, 1.26 * s, 0.34 * s]
        ];
        rt.addMesh(bladeGrp, "Axe_EmissiveEdge", geo.sweep(makeCircleProfile(0.008 * s, 10), edgePts, {
          tubularSegments: 22, upHint: [1, 0, 0]
        }), edgeGlowMat);
      }
    } else if (kind === "spear") {
      // High-Poly Winged Polearm / Spear
      const shaftProf = [
        [0.0, 0.003 * s],
        [0.06 * s, 0.022 * s],
        [0.16 * s, 0.024 * s],
        [0.18 * s, 0.019 * s],
        [1.56 * s, 0.022 * s],
        [1.64 * s, 0.029 * s],
        [1.64 * s, 0.005 * s]
      ];
      rt.addMesh(hiltGrp, "Spear_Shaft", geo.hollowRevolve(shaftProf, { axis: "y", segments: 24 }), gripMat);
      // Pointed metal sauroter butt cap grounded at Y = 0
      rt.addMesh(hiltGrp, "Spear_ButtCap", geo.hollowRevolve([
        [0.0, 0.003 * s], [0.07 * s, 0.025 * s], [0.16 * s, 0.027 * s], [0.16 * s, 0.018 * s]
      ], { axis: "y", segments: 24 }), guardMat);

      // Reinforcement rings + collared winged socket
      const ringYs = [0.46, 0.96, 1.44, 1.62];
      for (let i = 0; i < ringYs.length; i++) {
        const rg = new T.TorusGeometry(0.024 * s, 0.007 * s, 10, 24);
        rg.rotateX(Math.PI * 0.5);
        rt.addMesh(guardGrp, "Spear_CollarRing_" + (i + 1), rg, guardMat, { pos: [0, ringYs[i] * s, 0] });
      }
      // Twin swept boar-spear parry wings
      rt.addMesh(guardGrp, "Spear_ParryWings", geo.sweep(makeOvalProfile(0.012 * s, 0.018 * s, 10), [
        [-0.14 * s, 1.68 * s, 0],
        [-0.06 * s, 1.63 * s, 0],
        [ 0.0,      1.62 * s, 0],
        [ 0.06 * s, 1.63 * s, 0],
        [ 0.14 * s, 1.68 * s, 0]
      ], { tubularSegments: 24, scaleStart: 0.45, scaleEnd: 0.45, upHint: [0, 0, 1] }), guardMat);

      // Leaf-shaped diamond smoothLoft Spearhead
      const spRings = [
        diamondBladeRing(1.62 * s, 0.030 * s, 0.022 * s, 0.002 * s, 0),
        diamondBladeRing(1.74 * s, 0.068 * s, 0.022 * s, 0.005 * s, 0),
        diamondBladeRing(1.88 * s, 0.056 * s, 0.018 * s, 0.005 * s, 0),
        diamondBladeRing(2.04 * s, 0.032 * s, 0.012 * s, 0.003 * s, 0),
        diamondBladeRing(2.18 * s, 0.002 * s, 0.002 * s, 0.0, 0)
      ];
      rt.addMesh(bladeGrp, "Spear_LeafBlade", loftVerticalRings(spRings, 32, 24, 30), bladeMat);

      if (emissiveEdge) {
        rt.addMesh(bladeGrp, "Spear_RuneCore", loftVerticalRings([
          diamondBladeRing(1.68 * s, 0.012 * s, 0.024 * s, 0.0, 0),
          diamondBladeRing(1.86 * s, 0.014 * s, 0.021 * s, 0.0, 0),
          diamondBladeRing(2.08 * s, 0.004 * s, 0.010 * s, 0.0, 0)
        ], 18, 12, 20), edgeGlowMat);
      }
    } else {
      // Sword, Greatsword, and Dagger (shared sculpted architecture with distinct heroic proportions!)
      const isGreat = kind === "greatsword";
      const isDagger = kind === "dagger";

      const pommelH = (isGreat ? 0.11 : (isDagger ? 0.055 : 0.085)) * s;
      const gripLen = (isGreat ? 0.38 : (isDagger ? 0.14 : 0.24)) * s;
      const guardY = pommelH + gripLen;
      const bladeW = (isGreat ? 0.088 : (isDagger ? 0.036 : 0.054)) * s;
      const bladeT = (isGreat ? 0.019 : (isDagger ? 0.010 : 0.014)) * s;
      const guardSpan = (isGreat ? 0.44 : (isDagger ? 0.14 : 0.28)) * s;
      const bladeTopY = length;

      // 1. Sculpted Beveled Pommel grounded at Y = 0
      const pomProf = [
        [0.0, 0.004 * s],
        [pommelH * 0.28, pommelH * 0.48],
        [pommelH * 0.56, pommelH * 0.56],
        [pommelH * 0.85, pommelH * 0.36],
        [pommelH * 1.05, pommelH * 0.28],
        [pommelH * 1.05, 0.004 * s]
      ];
      rt.addMesh(hiltGrp, "Weapon_Pommel", geo.hollowRevolve(pomProf, { axis: "y", segments: isGreat ? 8 : 28 }), guardMat);

      // 2. Contoured Ribbed Leather-Wrapped Grip + Metallic Grip Rings
      const gripR = (isGreat ? 0.024 : (isDagger ? 0.014 : 0.019)) * s;
      const gripProf = [];
      const ribs = isDagger ? 5 : (isGreat ? 10 : 7);
      for (let i = 0; i <= ribs * 2; i++) {
        const t = i / (ribs * 2);
        const gy = lerp(pommelH * 0.92, guardY + 0.02 * s, t);
        const swell = 1.0 + 0.14 * Math.sin(t * Math.PI) + (i % 2 === 0 ? 0.07 : -0.05);
        gripProf.push([gy, gripR * swell]);
      }
      gripProf.push([guardY + 0.02 * s, 0.004 * s]);
      gripProf.push([pommelH * 0.92, 0.004 * s]);
      rt.addMesh(hiltGrp, "Weapon_RibbedGrip", geo.hollowRevolve(gripProf, { axis: "y", segments: 24 }), gripMat);

      // Metallic Collar & Mid-Grip Accent Ring
      const midRingG = new T.TorusGeometry(gripR * 1.15, gripR * 0.26, 10, 24);
      midRingG.rotateX(Math.PI * 0.5);
      rt.addMesh(hiltGrp, "Weapon_GripBand", midRingG, guardMat, { pos: [0, pommelH + gripLen * 0.5, 0] });

      // 3. Curved Swept Ornate Crossguard + Central Beveled Medallion / Gem
      const guardProf = makeOvalProfile(bladeT * 1.45, bladeT * 1.15, 12);
      const guardPath = [
        [-guardSpan * 0.5, guardY + (isGreat ? 0.055 : 0.030) * s, 0],
        [-guardSpan * 0.25, guardY + 0.008 * s, 0],
        [0, guardY, 0],
        [guardSpan * 0.25, guardY + 0.008 * s, 0],
        [guardSpan * 0.5, guardY + (isGreat ? 0.055 : 0.030) * s, 0]
      ];
      rt.addMesh(guardGrp, "Weapon_Crossguard", geo.sweep(guardProf, guardPath, {
        tubularSegments: 30, scaleStart: 0.65, scaleEnd: 0.65, upHint: [0, 0, 1]
      }), guardMat);

      rt.addMesh(guardGrp, "Weapon_GuardCollar", geo.bevelBox(bladeW * 1.45, bladeW * 0.85, bladeT * 3.1, bladeT * 0.45, 3), guardMat, {
        pos: [0, guardY + 0.01 * s, 0]
      });
      const gemG = new T.SphereGeometry(bladeW * 0.36, 12, 10);
      gemG.scale(1.0, 1.35, 0.55);
      rt.addMesh(guardGrp, "Weapon_GuardGem_F", gemG, accentMat, { pos: [0, guardY + 0.01 * s, bladeT * 1.45] });
      rt.addMesh(guardGrp, "Weapon_GuardGem_B", gemG, accentMat, { pos: [0, guardY + 0.01 * s, -bladeT * 1.45] });

      // 4. Tapered Diamond / Fullered `smoothLoft` Blade
      const bRings = [
        diamondBladeRing(guardY, bladeW * 1.02, bladeT * 1.08, bladeT * 0.28, 0),
        diamondBladeRing(lerp(guardY, bladeTopY, 0.16), bladeW * 0.96, bladeT * 1.00, bladeT * 0.32, 0),
        diamondBladeRing(lerp(guardY, bladeTopY, 0.48), bladeW * 0.84, bladeT * 0.88, bladeT * 0.28, 0),
        diamondBladeRing(lerp(guardY, bladeTopY, 0.78), bladeW * 0.64, bladeT * 0.66, bladeT * 0.18, 0),
        diamondBladeRing(lerp(guardY, bladeTopY, 0.92), bladeW * 0.32, bladeT * 0.36, bladeT * 0.06, 0),
        diamondBladeRing(bladeTopY, 0.002 * s, 0.002 * s, 0.0, 0)
      ];
      rt.addMesh(bladeGrp, "Weapon_FulleredBlade", loftVerticalRings(bRings, 36, 24, 30), bladeMat);

      // Greatsword Parry Hooks (Parrierhaken) midway up lower ricasso
      if (isGreat) {
        const phY = lerp(guardY, bladeTopY, 0.18);
        rt.addMesh(guardGrp, "Greatsword_ParryHooks", geo.sweep(makeOvalProfile(0.012 * s, 0.014 * s, 10), [
          [-0.14 * s, phY + 0.045 * s, 0],
          [-0.06 * s, phY, 0],
          [ 0.06 * s, phY, 0],
          [ 0.14 * s, phY + 0.045 * s, 0]
        ], { tubularSegments: 20, scaleStart: 0.55, scaleEnd: 0.55, upHint: [0, 0, 1] }), guardMat);
      }

      if (emissiveEdge) {
        // Glowing central fuller rune core + dual edge glow strips
        rt.addMesh(bladeGrp, "Weapon_EmissiveCore", loftVerticalRings([
          diamondBladeRing(lerp(guardY, bladeTopY, 0.06), bladeW * 0.22, bladeT * 1.12, 0, 0),
          diamondBladeRing(lerp(guardY, bladeTopY, 0.50), bladeW * 0.18, bladeT * 0.96, 0, 0),
          diamondBladeRing(lerp(guardY, bladeTopY, 0.84), bladeW * 0.08, bladeT * 0.56, 0, 0)
        ], 20, 12, 22), edgeGlowMat);
      }
    }

    // Ground cleanly at exact Y = 0.000
    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(root);
    if (!box.isEmpty() && Number.isFinite(box.min.y) && Math.abs(box.min.y) > 1e-4) {
      for (let i = 0; i < root.children.length; i++) root.children[i].position.y -= box.min.y;
      root.updateMatrixWorld(true);
    }

    return root;
  }

  // ==================== 4. PARAMETRIC ARCHITECTURE BUILDER ====================

  function buildArchitecture(opts, helpers) {
    const rt = createRuntimeHelpers(helpers);
    const T = rt.T;
    const geo = rt.geo;
    const o = opts || {};

    const kind = String(o.kind || "tower").toLowerCase().trim();
    const defaults = {
      tower:      { w: 3.4, h: 8.6, d: 3.4, primary: "#cbd5e1", trim: "#64748b", accent: "#38bdf8", tex: "concrete", stories: 4 },
      temple:     { w: 6.2, h: 4.8, d: 7.4, primary: "#e8e4dc", trim: "#c7bba6", accent: "#d4a437", tex: "marble",   stories: 1 },
      archway:    { w: 5.2, h: 5.4, d: 1.8, primary: "#ddd6c9", trim: "#948b7e", accent: "#eab308", tex: "marble",   stories: 1 },
      sci_fi_pod: { w: 4.6, h: 3.6, d: 5.2, primary: "#d7e0ec", trim: "#2d3646", accent: "#00e5ff", tex: "metal",    stories: 1 }
    };
    const cfg = defaults[kind] || defaults.tower;

    const W = clamp(safeNum(o.width, cfg.w), 1.2, 24.0);
    const H = clamp(safeNum(o.height, cfg.h), 1.4, 36.0);
    const D = clamp(safeNum(o.depth, cfg.d), 1.0, 24.0);
    const stories = clamp(Math.round(safeNum(o.stories, cfg.stories)), 1, 10);
    const texName = o.texture !== undefined ? String(o.texture).toLowerCase() : cfg.tex;

    const primaryMat = rt.makeMat({
      color: o.primaryColor || cfg.primary,
      metalness: kind === "sci_fi_pod" ? 0.42 : 0.08,
      roughness: kind === "sci_fi_pod" ? 0.28 : 0.62,
      clearcoat: kind === "sci_fi_pod" ? 0.55 : 0.05,
      texture: texName,
      repeat: [3, 3]
    });
    const trimMat = rt.makeMat({
      color: o.trimColor || cfg.trim,
      metalness: kind === "sci_fi_pod" ? 0.78 : 0.22,
      roughness: kind === "sci_fi_pod" ? 0.30 : 0.48,
      texture: texName === "marble" ? "concrete" : texName,
      repeat: [2, 2]
    });
    const accentMat = rt.makeMat({
      color: o.accentColor || cfg.accent,
      metalness: 0.72,
      roughness: 0.22,
      clearcoat: 0.5
    });
    const windowGlassMat = rt.makeMat({
      color: o.accentColor || cfg.accent,
      emissive: o.accentColor || cfg.accent,
      emissiveIntensity: kind === "sci_fi_pod" ? 2.2 : 1.35,
      roughness: 0.12,
      metalness: 0.15,
      clearcoat: 1.0
    });
    const frameDarkMat = rt.makeMat({
      color: "#1c222d",
      metalness: 0.65,
      roughness: 0.36
    });

    const root = new T.Group();
    root.name = String(o.name || ("Arch_" + kind));
    root.userData.partType = "architecture";
    root.userData.archKind = kind;

    function addClassicalColumn(parent, name, x, yBase, z, r, h, mat, trimM) {
      // Fluted/molded classical column with Attic torus base + entasis shaft + flared echinus/abacus capital
      const prof = [
        [0.0, 0.005],
        [0.0, r * 1.48],
        [h * 0.04, r * 1.48],
        [h * 0.06, r * 1.32],
        [h * 0.09, r * 1.36],
        [h * 0.12, r * 1.06],
        [h * 0.45, r * 1.00],
        [h * 0.88, r * 0.86],
        [h * 0.91, r * 1.06],
        [h * 0.95, r * 1.38],
        [h * 1.00, r * 1.45],
        [h * 1.00, 0.005]
      ];
      rt.addMesh(parent, name, geo.hollowRevolve(prof, { axis: "y", segments: 24, creaseAngle: 35 }), mat, {
        pos: [x, yBase, z]
      });
      // Square beveled plinth pad + abacus cap for architectural crispness
      rt.addMesh(parent, name + "_Plinth", geo.bevelBox(r * 3.0, h * 0.045, r * 3.0, r * 0.12, 2), trimM, {
        pos: [x, yBase + h * 0.022, z]
      });
      rt.addMesh(parent, name + "_Abacus", geo.bevelBox(r * 3.0, h * 0.045, r * 3.0, r * 0.12, 2), trimM, {
        pos: [x, yBase + h - h * 0.022, z]
      });
    }

    if (kind === "tower") {
      const baseH = H * 0.11;
      const shaftH = H * 0.62;
      const crownH = H * 0.27;
      const plinthGrp = new T.Group(); plinthGrp.name = "Foundation_Plinth";
      const bodyGrp   = new T.Group(); bodyGrp.name   = "Tower_Stories";
      const roofGrp   = new T.Group(); roofGrp.name   = "Cupola_Spire";
      root.add(plinthGrp, bodyGrp, roofGrp);

      // Stepped Beveled Stone Plinth Base (Y = 0)
      rt.addMesh(plinthGrp, "Tower_BaseStep1", geo.bevelBox(W * 1.24, baseH * 0.48, D * 1.24, 0.06, 3), trimMat, {
        pos: [0, baseH * 0.24, 0]
      });
      rt.addMesh(plinthGrp, "Tower_BaseStep2", geo.bevelBox(W * 1.12, baseH * 0.62, D * 1.12, 0.05, 3), primaryMat, {
        pos: [0, baseH * 0.74, 0]
      });

      // Multi-Story Tower Shaft with Beveled Floor-Belt Cornices, Corner Pilasters & Recessed Windows
      const storyH = shaftH / stories;
      for (let st = 0; st < stories; st++) {
        const taper = 1.0 - (st / Math.max(1, stories)) * 0.14;
        const sw = W * taper;
        const sd = D * taper;
        const sy0 = baseH + st * storyH;
        const syMid = sy0 + storyH * 0.5;

        rt.addMesh(bodyGrp, "Tower_Story_" + (st + 1), geo.bevelBox(sw, storyH + 0.04, sd, 0.06, 3), primaryMat, {
          pos: [0, syMid, 0]
        });
        // Protruding beveled floor-belt cornice
        rt.addMesh(bodyGrp, "Tower_Cornice_" + (st + 1), geo.bevelBox(sw * 1.09, Math.min(0.22, storyH * 0.14), sd * 1.09, 0.04, 3), trimMat, {
          pos: [0, sy0 + storyH, 0]
        });

        // 4 Corner Fluted/Beveled Pilaster Buttresses
        for (let sxSign = -1; sxSign <= 1; sxSign += 2) {
          for (let szSign = -1; szSign <= 1; szSign += 2) {
            rt.addMesh(bodyGrp, "Tower_Pilaster_" + (st + 1) + "_" + (sxSign > 0 ? "L" : "R") + (szSign > 0 ? "F" : "B"),
              geo.bevelBox(sw * 0.13, storyH + 0.02, sd * 0.13, 0.03, 2), trimMat, {
                pos: [sxSign * sw * 0.46, syMid, szSign * sd * 0.46]
              });
          }
        }

        // Recessed Framed Windows on all 4 facades (or Grand Entrance Portal on Story 1 +Z)
        const winW = sw * 0.24;
        const winH = storyH * 0.52;
        for (let f = 0; f < 4; f++) {
          const isFrontDoor = (st === 0 && f === 0);
          const ang = f * Math.PI * 0.5;
          const dist = (f % 2 === 0 ? sd : sw) * 0.5;
          const fx = Math.sin(ang) * dist;
          const fz = Math.cos(ang) * dist;
          const rotY = f * 90;
          const fw = isFrontDoor ? sw * 0.36 : winW;
          const fh = isFrontDoor ? storyH * 0.78 : winH;
          const fy = isFrontDoor ? sy0 + fh * 0.5 : syMid;

          rt.addMesh(bodyGrp, "Tower_Frame_S" + (st + 1) + "_F" + (f + 1),
            geo.bevelBox(fw + 0.12, fh + 0.12, 0.14, 0.025, 2), frameDarkMat, {
              pos: [fx, fy, fz],
              rotDeg: [0, rotY, 0]
            });
          rt.addMesh(bodyGrp, "Tower_Pane_S" + (st + 1) + "_F" + (f + 1),
            geo.bevelBox(fw, fh, 0.16, 0.015, 2), isFrontDoor ? accentMat : windowGlassMat, {
              pos: [fx, fy, fz],
              rotDeg: [0, rotY, 0]
            });
        }
      }

      // Upper Observation Gallery with Colonnade + Smooth Ribbed Cupola Dome & Tapered Spire!
      const deckY = baseH + shaftH;
      const topW = W * 0.86;
      const topD = D * 0.86;
      rt.addMesh(roofGrp, "Tower_GalleryDeck", geo.bevelBox(topW * 1.18, 0.24, topD * 1.18, 0.05, 3), trimMat, {
        pos: [0, deckY + 0.10, 0]
      });
      // Observation lantern core + 8 perimeter columns
      const lanternH = crownH * 0.34;
      const lanternR = Math.min(topW, topD) * 0.36;
      rt.addMesh(roofGrp, "Tower_LanternCore", new T.CylinderGeometry(lanternR * 0.72, lanternR * 0.78, lanternH, 24), windowGlassMat, {
        pos: [0, deckY + 0.20 + lanternH * 0.5, 0]
      });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        addClassicalColumn(roofGrp, "Tower_CrownCol_" + (i + 1),
          Math.cos(a) * lanternR, deckY + 0.18, Math.sin(a) * lanternR,
          lanternR * 0.10, lanternH, primaryMat, trimMat);
      }

      // Smooth Ribbed Dome + Spire Finial (`hollowRevolve`)
      const domeY = deckY + 0.18 + lanternH;
      const domeH = crownH * 0.66;
      const domeR = lanternR * 1.16;
      const domeProf = [
        [0.0, domeR * 1.06],
        [domeH * 0.08, domeR * 1.08],
        [domeH * 0.18, domeR * 0.98],
        [domeH * 0.34, domeR * 0.78],
        [domeH * 0.50, domeR * 0.42],
        [domeH * 0.62, domeR * 0.16],
        [domeH * 0.72, domeR * 0.20],
        [domeH * 0.80, domeR * 0.08],
        [domeH * 1.00, 0.008],
        [0.0, 0.008]
      ];
      rt.addMesh(roofGrp, "Tower_CupolaDomeSpire", geo.hollowRevolve(domeProf, { axis: "y", segments: 36 }), accentMat, {
        pos: [0, domeY - 0.03, 0]
      });

    } else if (kind === "temple") {
      // Classical Grecoroman Marble Temple: 3-Tier Stepped Stylobate + Fluted Peristyle Colonnade + Cella + Gabled Pediment
      const podH = H * 0.16;
      const colH = H * 0.56;
      const roofH = H * 0.28;

      const podGrp  = new T.Group(); podGrp.name  = "Stylobate_Podium";
      const colGrp  = new T.Group(); colGrp.name  = "Peristyle_Colonnade";
      const roofGrp = new T.Group(); roofGrp.name = "Entablature_Pediment";
      root.add(podGrp, colGrp, roofGrp);

      // 3-Tier Stepped Podium (Y = 0)
      for (let t = 0; t < 3; t++) {
        const shrink = 1.0 - t * 0.06;
        const th = podH / 3;
        rt.addMesh(podGrp, "Temple_Step_" + (t + 1), geo.bevelBox(W * shrink, th + 0.01, D * shrink, 0.035, 2), t === 1 ? trimMat : primaryMat, {
          pos: [0, t * th + th * 0.5, 0]
        });
      }

      // Inner Sanctuary Cella + Grand Bronze Double Doors
      const cellaW = W * 0.54;
      const cellaD = D * 0.58;
      rt.addMesh(colGrp, "Temple_InnerCella", geo.bevelBox(cellaW, colH + 0.04, cellaD, 0.06, 3), primaryMat, {
        pos: [0, podH + colH * 0.5, -D * 0.04]
      });
      rt.addMesh(colGrp, "Temple_PortalFrame", geo.bevelBox(cellaW * 0.46, colH * 0.72, 0.24, 0.03, 2), trimMat, {
        pos: [0, podH + colH * 0.36, -D * 0.04 + cellaD * 0.5]
      });
      rt.addMesh(colGrp, "Temple_BronzeDoors", geo.bevelBox(cellaW * 0.36, colH * 0.64, 0.28, 0.02, 2), accentMat, {
        pos: [0, podH + colH * 0.32, -D * 0.04 + cellaD * 0.5]
      });

      // Perimeter Fluted Classical Columns (4 across front/rear, 5 along sides!)
      const colR = Math.min(W, D) * 0.044;
      const cxMax = W * 0.40;
      const czMax = D * 0.40;
      const frontCols = 4;
      const sideCols = 5;
      let cIdx = 1;
      for (let i = 0; i < frontCols; i++) {
        const cx = lerp(-cxMax, cxMax, i / (frontCols - 1));
        addClassicalColumn(colGrp, "Temple_Column_" + (cIdx++), cx, podH - 0.01,  czMax, colR, colH, primaryMat, trimMat);
        addClassicalColumn(colGrp, "Temple_Column_" + (cIdx++), cx, podH - 0.01, -czMax, colR, colH, primaryMat, trimMat);
      }
      for (let j = 1; j < sideCols - 1; j++) {
        const cz = lerp(-czMax, czMax, j / (sideCols - 1));
        addClassicalColumn(colGrp, "Temple_Column_" + (cIdx++),  cxMax, podH - 0.01, cz, colR, colH, primaryMat, trimMat);
        addClassicalColumn(colGrp, "Temple_Column_" + (cIdx++), -cxMax, podH - 0.01, cz, colR, colH, primaryMat, trimMat);
      }

      // Layered Architrave, Frieze & Beveled Cornice
      const entY = podH + colH;
      const entH = roofH * 0.36;
      rt.addMesh(roofGrp, "Temple_Architrave", geo.bevelBox(W * 0.90, entH * 0.52, D * 0.90, 0.04, 2), primaryMat, {
        pos: [0, entY + entH * 0.24, 0]
      });
      rt.addMesh(roofGrp, "Temple_FriezeBand", geo.bevelBox(W * 0.88, entH * 0.34, D * 0.88, 0.03, 2), accentMat, {
        pos: [0, entY + entH * 0.64, 0]
      });
      rt.addMesh(roofGrp, "Temple_TopCornice", geo.bevelBox(W * 0.98, entH * 0.26, D * 0.98, 0.04, 3), trimMat, {
        pos: [0, entY + entH * 0.90, 0]
      });

      // Triangular Gabled Classical Pediment & Pitched Roof
      const pedH = roofH * 0.64;
      const pedPts = [
        [-W * 0.49, 0],
        [ W * 0.49, 0],
        [ 0, pedH]
      ];
      rt.addMesh(roofGrp, "Temple_GabledRoof", makeExtrudeGeom(T, geo, pedPts, D * 0.96, { thickness: 0.04, size: 0.04, segments: 2 }, true), trimMat, {
        pos: [0, entY + entH - 0.02, 0]
      });
      // Recessed gilded pediment emblem on front +Z gable
      rt.addMesh(roofGrp, "Temple_PedimentCrest", new T.CylinderGeometry(pedH * 0.26, pedH * 0.26, 0.14, 20), accentMat, {
        pos: [0, entY + entH + pedH * 0.36, D * 0.49],
        rotDeg: [90, 0, 0]
      });

    } else if (kind === "archway") {
      // Grand Sculpted Triumphal Archway: Twin Stepped Piers + Engaged Columns + Swept Coffered Arch + Keystone + Attic Crown
      const pierW = W * 0.27;
      const openW = W - pierW * 2;
      const archR = openW * 0.5;
      const springY = H * 0.46;
      const crownY = springY + archR;

      const piersGrp = new T.Group(); piersGrp.name = "Triumphal_Piers";
      const archGrp  = new T.Group(); archGrp.name  = "Arch_Vault";
      const crownGrp = new T.Group(); crownGrp.name = "Entablature_Attic";
      root.add(piersGrp, archGrp, crownGrp);

      // Twin Stepped Piers + Paired Engaged Columns + Decorative Niches
      for (let side = -1; side <= 1; side += 2) {
        const sTag = side > 0 ? "_L" : "_R";
        const px = side * (archR + pierW * 0.5);
        // Stepped plinth base (Y = 0)
        rt.addMesh(piersGrp, "Arch_Plinth" + sTag, geo.bevelBox(pierW * 1.18, H * 0.10, D * 1.18, 0.05, 3), trimMat, {
          pos: [px, H * 0.05, 0]
        });
        // Main pier block up to entablature
        rt.addMesh(piersGrp, "Arch_Pier" + sTag, geo.bevelBox(pierW, crownY + 0.20, D, 0.06, 3), primaryMat, {
          pos: [px, H * 0.08 + (crownY + 0.20) * 0.5, 0]
        });
        // Impost molding cap where arch springs
        rt.addMesh(piersGrp, "Arch_ImpostCap" + sTag, geo.bevelBox(pierW * 1.14, 0.18, D * 1.14, 0.04, 2), trimMat, {
          pos: [px, springY, 0]
        });
        // Paired engaged classical columns on front (+Z) & rear (-Z) faces
        const colR = Math.min(pierW, D) * 0.11;
        for (let zSign = -1; zSign <= 1; zSign += 2) {
          const zTag = zSign > 0 ? "F" : "B";
          addClassicalColumn(piersGrp, "Arch_ColOuter" + sTag + "_" + zTag,
            px + side * pierW * 0.34, H * 0.09, zSign * (D * 0.5 + colR * 0.55), colR, crownY - H * 0.09, primaryMat, trimMat);
          addClassicalColumn(piersGrp, "Arch_ColInner" + sTag + "_" + zTag,
            px - side * pierW * 0.34, H * 0.09, zSign * (D * 0.5 + colR * 0.55), colR, crownY - H * 0.09, primaryMat, trimMat);
          // Accent wall relief plaque between paired columns
          rt.addMesh(piersGrp, "Arch_ReliefPlaque" + sTag + "_" + zTag,
            geo.bevelBox(pierW * 0.34, H * 0.20, 0.12, 0.025, 2), accentMat, {
              pos: [px, springY * 0.62, zSign * (D * 0.50)]
            });
        }
      }

      // True Semicircular Molded Coffered Arch Vault (`sweep`) + Spandrel Wall + Protruding Keystone!
      const archPts = [];
      const steps = 18;
      for (let i = 0; i <= steps; i++) {
        const ang = lerp(Math.PI, 0, i / steps);
        archPts.push([Math.cos(ang) * (archR + 0.14), springY + Math.sin(ang) * (archR + 0.14), 0]);
      }
      const vaultProf = [
        [-D * 0.52, -0.18], [ D * 0.52, -0.18], [ D * 0.56, 0.0],
        [ D * 0.52,  0.22], [-D * 0.52,  0.22], [-D * 0.56, 0.0]
      ];
      rt.addMesh(archGrp, "Arch_VaultRing", geo.sweep(vaultProf, archPts, { tubularSegments: 32, upHint: [0, 0, 1] }), trimMat);

      // Spandrel wall infill bridging arch shoulders flush up to entablature
      const spPts = [[-archR - 0.10, 0], [archR + 0.10, 0], [archR + 0.10, archR + 0.34], [-archR - 0.10, archR + 0.34]];
      // Build left & right triangular spandrel blocks cleanly outside the arch opening!
      for (let side = -1; side <= 1; side += 2) {
        const sPts = [
          [side * (archR + 0.08), springY + archR * 0.56],
          [side * (archR + 0.08), crownY + 0.30],
          [0, crownY + 0.30],
          [side * (archR * 0.42), springY + archR * 0.94]
        ];
        rt.addMesh(archGrp, side > 0 ? "Arch_Spandrel_L" : "Arch_Spandrel_R",
          makeExtrudeGeom(T, geo, side > 0 ? sPts : sPts.slice().reverse(), D * 0.96, { thickness: 0.03, size: 0.03, segments: 2 }, true), primaryMat);
      }

      // Prominent Tapered Beveled Keystone at Arch Crown
      const keyPts = [[-0.18, -0.24], [0.18, -0.24], [0.27, 0.28], [-0.27, 0.28]];
      rt.addMesh(archGrp, "Arch_Keystone", makeExtrudeGeom(T, geo, keyPts, D * 1.18, { thickness: 0.04, size: 0.04, segments: 2 }, true), accentMat, {
        pos: [0, crownY + 0.14, 0]
      });

      // Overhanging Beveled Entablature Cornice + Attic Parapet Crown
      const entY = crownY + 0.28;
      const remH = Math.max(0.75, H - entY);
      rt.addMesh(crownGrp, "Arch_Entablature", geo.bevelBox(W * 1.08, remH * 0.34, D * 1.24, 0.05, 3), trimMat, {
        pos: [0, entY + remH * 0.17, 0]
      });
      rt.addMesh(crownGrp, "Arch_AtticStory", geo.bevelBox(W * 0.94, remH * 0.52, D * 0.96, 0.06, 3), primaryMat, {
        pos: [0, entY + remH * 0.56, 0]
      });
      rt.addMesh(crownGrp, "Arch_AtticCrown", geo.bevelBox(W * 1.02, remH * 0.18, D * 1.08, 0.04, 2), trimMat, {
        pos: [0, entY + remH * 0.91, 0]
      });
      rt.addMesh(crownGrp, "Arch_InscriptionPlaque", geo.bevelBox(openW * 0.88, remH * 0.30, D * 1.04, 0.03, 2), accentMat, {
        pos: [0, entY + remH * 0.56, 0]
      });

    } else {
      // "sci_fi_pod": High-Poly Aerospace Outpost / Sci-Fi Habitat Pod on 4 Armored Landing Legs + Viewport + Airlock Ramp + Comms Dish
      const legH = H * 0.24;
      const bodyH = H * 0.58;
      const hullGrp = new T.Group(); hullGrp.name = "Habitat_Hull";
      const legsGrp = new T.Group(); legsGrp.name = "Landing_Gear_Ramp";
      const techGrp = new T.Group(); techGrp.name = "Comms_Viewport";
      root.add(hullGrp, legsGrp, techGrp);

      // Sculpted Multi-Station `smoothLoft` Aerospace Monocoque Pod Shell
      const podStations = [
        { z: -D * 0.48, points: [[0, legH + bodyH * 0.72], [W * 0.24, legH + bodyH * 0.68], [W * 0.30, legH + bodyH * 0.42], [W * 0.22, legH + bodyH * 0.18], [0, legH + bodyH * 0.16]] },
        { z: -D * 0.28, points: [[0, legH + bodyH * 0.96], [W * 0.36, legH + bodyH * 0.90], [W * 0.48, legH + bodyH * 0.46], [W * 0.38, legH + bodyH * 0.06], [0, legH + bodyH * 0.02]] },
        { z:  0.0,      points: [[0, legH + bodyH * 1.00], [W * 0.40, legH + bodyH * 0.94], [W * 0.50, legH + bodyH * 0.48], [W * 0.40, legH + bodyH * 0.04], [0, legH]] },
        { z:  D * 0.28, points: [[0, legH + bodyH * 0.94], [W * 0.36, legH + bodyH * 0.88], [W * 0.47, legH + bodyH * 0.44], [W * 0.36, legH + bodyH * 0.06], [0, legH + bodyH * 0.02]] },
        { z:  D * 0.48, points: [[0, legH + bodyH * 0.66], [W * 0.22, legH + bodyH * 0.62], [W * 0.28, legH + bodyH * 0.38], [W * 0.20, legH + bodyH * 0.18], [0, legH + bodyH * 0.16]] }
      ];
      rt.addMesh(hullGrp, "SciFiPod_MainHull", geo.smoothLoft(podStations, {
        mirrorX: true, subdivU: 40, subdivV: 30, closedV: true, capStart: true, capEnd: true, creaseAngle: 40
      }), primaryMat);

      // 3 Armored Exterior Structural Rib Arches hugging the pod
      const ribZs = [-D * 0.24, 0, D * 0.24];
      for (let i = 0; i < ribZs.length; i++) {
        const ribPts = [];
        for (let k = 0; k <= 12; k++) {
          const a = lerp(-Math.PI * 0.55, Math.PI * 0.55, k / 12);
          ribPts.push([Math.sin(a) * W * 0.495, legH + bodyH * 0.48 + Math.cos(a) * bodyH * 0.52, ribZs[i]]);
        }
        rt.addMesh(hullGrp, "SciFiPod_HullRib_" + (i + 1), geo.sweep(
          [[-0.08, -0.05], [0.08, -0.05], [0.09, 0.05], [-0.09, 0.05]],
          ribPts,
          { tubularSegments: 22, upHint: [0, 0, 1] }
        ), trimMat);
      }

      // 4 Heavy-Duty Angled Hydraulic Landing Legs + Grounded Footpads (Y = 0)
      const legProf = makeOvalProfile(W * 0.036, W * 0.036, 12);
      for (let sxSign = -1; sxSign <= 1; sxSign += 2) {
        for (let szSign = -1; szSign <= 1; szSign += 2) {
          const tag = (sxSign > 0 ? "L" : "R") + (szSign > 0 ? "F" : "B");
          const fx = sxSign * W * 0.56;
          const fz = szSign * D * 0.34;
          rt.addMesh(legsGrp, "SciFiPod_LegStrut_" + tag, geo.sweep(legProf, [
            [sxSign * W * 0.32, legH + bodyH * 0.22, szSign * D * 0.24],
            [sxSign * W * 0.50, legH * 0.68, szSign * D * 0.31],
            [fx, 0.07, fz]
          ], { tubularSegments: 14, upHint: [0, 1, 0] }), trimMat);
          rt.addMesh(legsGrp, "SciFiPod_Footpad_" + tag, geo.bevelBox(W * 0.16, 0.12, W * 0.16, 0.03, 2), frameDarkMat, {
            pos: [fx, 0.06, fz]
          });
        }
      }

      // Front Airlock Hatch Bulkhead + Boarding Ramp touching ground (Y = 0)
      rt.addMesh(legsGrp, "SciFiPod_AirlockBulkhead", geo.bevelBox(W * 0.42, bodyH * 0.52, D * 0.16, 0.05, 3), trimMat, {
        pos: [0, legH + bodyH * 0.36, D * 0.44]
      });
      rt.addMesh(legsGrp, "SciFiPod_AirlockDoor", geo.bevelBox(W * 0.28, bodyH * 0.40, D * 0.06, 0.03, 2), frameDarkMat, {
        pos: [0, legH + bodyH * 0.34, D * 0.51]
      });
      rt.addMesh(techGrp, "SciFiPod_AirlockStatusBar", geo.bevelBox(W * 0.32, 0.05, 0.06, 0.012, 2), windowGlassMat, {
        pos: [0, legH + bodyH * 0.57, D * 0.515]
      });
      // Angled Boarding Ramp from airlock sill cleanly down to Y = 0
      const rampLen = Math.hypot(D * 0.24, legH + bodyH * 0.14);
      const rampPitch = Math.atan2(legH + bodyH * 0.12, D * 0.26) * (180 / Math.PI);
      rt.addMesh(legsGrp, "SciFiPod_BoardingRamp", geo.bevelBox(W * 0.30, 0.07, rampLen, 0.015, 2), trimMat, {
        pos: [0, (legH + bodyH * 0.14) * 0.5, D * 0.56],
        rotDeg: [rampPitch, 0, 0]
      });

      // Panoramic Side Observation Viewports + Glowing Accent Strips
      for (let side = -1; side <= 1; side += 2) {
        const sTag = side > 0 ? "_L" : "_R";
        rt.addMesh(techGrp, "SciFiPod_ViewportFrame" + sTag, geo.bevelBox(0.14, bodyH * 0.34, D * 0.46, 0.04, 3), frameDarkMat, {
          pos: [side * W * 0.46, legH + bodyH * 0.52, 0]
        });
        rt.addMesh(techGrp, "SciFiPod_ViewportGlass" + sTag, geo.bevelBox(0.16, bodyH * 0.24, D * 0.38, 0.03, 2), windowGlassMat, {
          pos: [side * W * 0.465, legH + bodyH * 0.52, 0]
        });
      }

      // Roof Comms Array Mast + Parabolic Dish (`hollowRevolve`)
      const roofY = legH + bodyH;
      rt.addMesh(techGrp, "SciFiPod_RoofDeckPod", geo.bevelBox(W * 0.46, H * 0.09, D * 0.44, 0.04, 3), trimMat, {
        pos: [0, roofY + H * 0.02, -D * 0.06]
      });
      const mastH = H * 0.18;
      rt.addMesh(techGrp, "SciFiPod_CommsMast", new T.CylinderGeometry(0.055, 0.085, mastH, 16), frameDarkMat, {
        pos: [W * 0.10, roofY + H * 0.05 + mastH * 0.5, -D * 0.12]
      });
      const dishR = W * 0.15;
      const dishProf = [
        [0.0, 0.02],
        [0.02, dishR * 0.35],
        [0.08, dishR * 0.72],
        [0.18, dishR],
        [0.18, dishR * 0.94],
        [0.06, dishR * 0.62],
        [0.0, 0.02]
      ];
      rt.addMesh(techGrp, "SciFiPod_RadarDish", geo.hollowRevolve(dishProf, { axis: "y", segments: 28 }), primaryMat, {
        pos: [W * 0.10, roofY + H * 0.05 + mastH * 0.92, -D * 0.12],
        rotDeg: [38, 22, 0]
      });
      rt.addMesh(techGrp, "SciFiPod_BeaconTip", new T.SphereGeometry(0.065, 14, 12), windowGlassMat, {
        pos: [W * 0.10, roofY + H * 0.05 + mastH * 1.12, -D * 0.05]
      });
    }

    // Ground cleanly at exact Y = 0.000
    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(root);
    if (!box.isEmpty() && Number.isFinite(box.min.y) && Math.abs(box.min.y) > 1e-4) {
      for (let i = 0; i < root.children.length; i++) root.children[i].position.y -= box.min.y;
      root.updateMatrixWorld(true);
    }

    return root;
  }

  // ==================== HIGH-POLY ORGANIC TREE SCULPTOR ====================

  const TREE_SPECIES = {
    oak: {
      height: 7.0, trunkRadius: 0.31, canopySpread: 3.35, trunkLean: 0.14,
      barkColor: "#75675a", barkDark: "#574c42",
      leafColors: ["#192b1a", "#243b23", "#304c2c", "#426036"],
      rootCount: 5, primaryBranches: 6, subBranches: 3, twigsPerSub: 2,
      tuftsPerTip: 4, leafSprigs: 10, canopyStart: 0.37, crownShape: "vase"
    },
    pine: {
      height: 8.4, trunkRadius: 0.28, canopySpread: 2.45, trunkLean: 0.06,
      barkColor: "#664d3b", barkDark: "#4a3628",
      leafColors: ["#132a1c", "#1b3a26", "#254d32", "#33633f"],
      rootCount: 5, primaryBranches: 22, subBranches: 2, twigsPerSub: 0,
      tuftsPerTip: 3, leafSprigs: 8, canopyStart: 0.22, crownShape: "conifer"
    },
    sakura: {
      height: 5.8, trunkRadius: 0.30, canopySpread: 3.35, trunkLean: 0.44,
      barkColor: "#5c4743", barkDark: "#40312e",
      leafColors: ["#c86a8b", "#df8ca9", "#f0b4c9", "#fae0ea"],
      rootCount: 5, primaryBranches: 6, subBranches: 3, twigsPerSub: 2,
      tuftsPerTip: 4, leafSprigs: 12, canopyStart: 0.35, crownShape: "spreading"
    },
    autumn: {
      height: 6.8, trunkRadius: 0.31, canopySpread: 3.25, trunkLean: 0.18,
      barkColor: "#6d5e52", barkDark: "#51453c",
      leafColors: ["#7d2118", "#aa3a18", "#cc641c", "#dca028"],
      rootCount: 6, primaryBranches: 6, subBranches: 3, twigsPerSub: 2,
      tuftsPerTip: 4, leafSprigs: 10, canopyStart: 0.37, crownShape: "vase"
    },
    willow: {
      height: 6.6, trunkRadius: 0.38, canopySpread: 3.6, trunkLean: 0.24,
      barkColor: "#685a4a", barkDark: "#4b4034",
      leafColors: ["#243f1e", "#335728", "#487133", "#648e44"],
      rootCount: 7, primaryBranches: 6, subBranches: 3, twigsPerSub: 2,
      tuftsPerTip: 3, leafSprigs: 14, canopyStart: 0.38, crownShape: "weeping"
    },
    palm: {
      height: 7.4, trunkRadius: 0.24, canopySpread: 2.9, trunkLean: 0.95,
      barkColor: "#6d5239", barkDark: "#4e3926",
      leafColors: ["#235324", "#316e2d", "#448a37", "#61a545"],
      rootCount: 5, primaryBranches: 11, subBranches: 0, twigsPerSub: 0,
      tuftsPerTip: 0, leafSprigs: 0, canopyStart: 0.96, crownShape: "palm"
    },
    dead: {
      height: 6.2, trunkRadius: 0.38, canopySpread: 2.7, trunkLean: 0.45,
      barkColor: "#483c34", barkDark: "#2d241f",
      leafColors: [],
      rootCount: 6, primaryBranches: 6, subBranches: 3, twigsPerSub: 3,
      tuftsPerTip: 0, leafSprigs: 0, canopyStart: 0.42, crownShape: "bare"
    },
    stylized: {
      height: 6.2, trunkRadius: 0.40, canopySpread: 3.0, trunkLean: 0.30,
      barkColor: "#5e3e28", barkDark: "#3e2718",
      leafColors: ["#245b2c", "#357c36", "#4fa041", "#78c04e"],
      rootCount: 5, primaryBranches: 5, subBranches: 3, twigsPerSub: 2,
      tuftsPerTip: 5, leafSprigs: 9, canopyStart: 0.44, crownShape: "stylized"
    }
  };

  function mulberry32(seed) {
    let a = (seed >>> 0) || 1337;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashStringSeed(str) {
    let h = 2166136261 >>> 0;
    const s = String(str || "oak");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h || 1337;
  }

  function organicFbm3(x, y, z) {
    const n1 = Math.sin(x * 2.13 + y * 1.47 - z * 1.81) * Math.cos(y * 2.31 + z * 1.57);
    const n2 = Math.sin(x * 4.71 - y * 3.89 + z * 4.13) * Math.cos(z * 4.37 - x * 3.19) * 0.5;
    const n3 = Math.sin(x * 9.17 + y * 8.43 + z * 7.61) * 0.25;
    return (n1 + n2 + n3) / 1.75;
  }

  function buildTaperedBarkTube(T, pts, rStart, rEnd, opts) {
    const o = opts || {};
    const radialSegs = o.radialSegs || 14;
    const tubularSegs = o.tubularSegs || 18;
    const rootFlare = o.rootFlare || 0;
    const rootLobes = o.rootLobes || 5;
    const barkBump = o.barkBump || 0.06;
    const ringRidges = o.ringRidges || 0;
    const phase = o.phase || 0;

    const curve = new T.CatmullRomCurve3(pts);
    const frames = curve.computeFrenetFrames(tubularSegs, false);

    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    const tmpPos = new T.Vector3();
    const tmpN = new T.Vector3();
    const tmpB = new T.Vector3();

    for (let i = 0; i <= tubularSegs; i++) {
      const u = i / tubularSegs;
      curve.getPointAt(u, tmpPos);
      const N = frames.normals[i];
      const B = frames.binormals[i];

      let baseR = rStart * (1 - u) + rEnd * u;
      if (rootFlare > 0) {
        baseR *= 1 + rootFlare * Math.pow(1 - u, 4.2);
      }
      if (ringRidges > 0) {
        baseR *= 1 + 0.09 * Math.sin(u * ringRidges * Math.PI * 2);
      }

      for (let j = 0; j <= radialSegs; j++) {
        const v = j / radialSegs;
        const theta = v * Math.PI * 2;
        const c = Math.cos(theta);
        const s = Math.sin(theta);

        let r = baseR;
        if (rootFlare > 0 && u < 0.38) {
          const buttress = Math.pow(1 - u / 0.38, 2.2) * (0.5 + 0.5 * Math.cos(theta * rootLobes + phase));
          r *= 1 + buttress * 0.42;
        }
        const flute = Math.sin(theta * 7 + u * 5 + phase) * barkBump +
          organicFbm3(tmpPos.x * 2.2 + c, tmpPos.y * 1.9, tmpPos.z * 2.2 + s) * barkBump * 0.85;
        r = Math.max(0.008, r * (1 + flute));

        tmpN.copy(N).multiplyScalar(c);
        tmpB.copy(B).multiplyScalar(s);
        const dx = tmpN.x + tmpB.x;
        const dy = tmpN.y + tmpB.y;
        const dz = tmpN.z + tmpB.z;

        positions.push(tmpPos.x + dx * r, tmpPos.y + dy * r, tmpPos.z + dz * r);
        const nLen = Math.hypot(dx, dy, dz) || 1;
        normals.push(dx / nLen, dy / nLen, dz / nLen);
        uvs.push(v * 2, u * 4);
      }
    }

    const stride = radialSegs + 1;
    for (let i = 0; i < tubularSegs; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = i * stride + j;
        const b = (i + 1) * stride + j;
        const c = (i + 1) * stride + (j + 1);
        const d = i * stride + (j + 1);
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }

    // Cap tip cleanly so no open pipe ends
    const tipCenterIdx = positions.length / 3;
    const tipPt = pts[pts.length - 1];
    positions.push(tipPt.x, tipPt.y, tipPt.z);
    normals.push(0, 1, 0);
    uvs.push(0.5, 1);
    const lastRingStart = tubularSegs * stride;
    for (let j = 0; j < radialSegs; j++) {
      indices.push(lastRingStart + j, tipCenterIdx, lastRingStart + j + 1);
    }

    const geom = new T.BufferGeometry();
    geom.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    geom.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
    geom.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
    geom.setIndex(indices);
    geom.computeVertexNormals();
    return geom;
  }

  function buildSculptedLeafClusterGeometry(T, radiusX, radiusY, radiusZ, detailLevel, seedVal) {
    const segW = detailLevel <= 1 ? 10 : 16;
    const segH = detailLevel <= 1 ? 8 : 12;
    const g = new T.SphereGeometry(1, segW, segH);
    const pos = g.attributes.position;
    const sx = (seedVal * 1.37) % 19.3;
    const sy = (seedVal * 2.11) % 23.7;
    const sz = (seedVal * 3.07) % 17.9;

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const n = organicFbm3(vx * 1.55 + sx, vy * 1.55 + sy, vz * 1.55 + sz);
      const lobe = 1 + n * 0.28 + 0.09 * Math.sin(vx * 5.0 + sz) * Math.cos(vz * 4.6 + sx);
      const underFlatten = vy < 0 ? 0.76 : 1.08;
      pos.setXYZ(i, vx * radiusX * lobe, vy * radiusY * lobe * underFlatten, vz * radiusZ * lobe);
    }
    g.computeVertexNormals();
    return g;
  }

  function buildLeafSprigGeometry(T, leafLen, leafWid, bend) {
    // Curved 8-triangle midrib-folded organic leaf blade with explicit UVs
    const L = leafLen;
    const W = leafWid;
    const B = bend || leafLen * 0.22;
    const v = [
      0, 0, 0,
      -W * 0.55, L * 0.28, -B * 0.22,
      0, L * 0.32, B * 0.14,
      W * 0.55, L * 0.28, -B * 0.22,
      -W * 0.42, L * 0.68, -B * 0.42,
      0, L * 0.72, -B * 0.08,
      W * 0.42, L * 0.68, -B * 0.42,
      0, L, -B * 0.95
    ];
    const uvs = [
      0.5, 0.0,
      0.0, 0.3,
      0.5, 0.3,
      1.0, 0.3,
      0.1, 0.7,
      0.5, 0.7,
      0.9, 0.7,
      0.5, 1.0
    ];
    const idx = [
      0, 2, 1, 0, 3, 2,
      1, 2, 5, 1, 5, 4,
      2, 3, 6, 2, 6, 5,
      4, 5, 7, 5, 6, 7
    ];
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(v, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  function createLeafClusterTemplate(style) {
    const isNeedle = style === "needle";
    const isWillow = style === "willow";
    const bladeCount = 3;
    const vertsPerBlade = 6;
    const verts = [];
    const uvs = [];
    const indices = [];

    const specs = isNeedle
      ? [
          { yaw: -0.78, pitch: 0.42, roll: -0.28, len: 1.05, wid: 0.36, arch: 0.14, lift: 0.04 },
          { yaw: 0.0, pitch: 0.68, roll: 0.06, len: 1.12, wid: 0.34, arch: 0.16, lift: 0.08 },
          { yaw: 0.78, pitch: 0.40, roll: 0.30, len: 1.02, wid: 0.36, arch: 0.14, lift: 0.04 }
        ]
      : isWillow
        ? [
            { yaw: -0.72, pitch: -0.35, roll: -0.24, len: 1.28, wid: 0.32, arch: 0.32, lift: 0.02 },
            { yaw: 0.05, pitch: -0.58, roll: 0.10, len: 1.38, wid: 0.30, arch: 0.36, lift: 0.05 },
            { yaw: 0.76, pitch: -0.32, roll: 0.26, len: 1.24, wid: 0.32, arch: 0.30, lift: 0.02 }
          ]
        : [
            { yaw: -0.785, pitch: 0.54, roll: -0.32, len: 1.02, wid: 0.60, arch: 0.22, lift: 0.05 },
            { yaw: 0.04, pitch: 0.84, roll: 0.10, len: 1.10, wid: 0.62, arch: 0.25, lift: 0.08 },
            { yaw: 0.785, pitch: 0.50, roll: 0.34, len: 0.98, wid: 0.58, arch: 0.21, lift: 0.04 }
          ];

    for (let b = 0; b < bladeCount; b++) {
      const sp = specs[b];
      const L = sp.len;
      const W = sp.wid;
      const arch = sp.arch;
      const fold = W * 0.16;

      // 6-vertex curved ovate/lobed leaf blade with subtle longitudinal arch & midrib V-fold
      const localV = [
        0, 0, 0,
        -W * 0.54, L * 0.38, -fold,
        0, L * 0.42, fold * 0.65 - arch * 0.12,
        W * 0.54, L * 0.38, -fold,
        0, L * 0.74, -arch * 0.40 + fold * 0.35,
        0, L, -arch
      ];
      const localUV = [
        0.5, 0.0,
        0.0, 0.4,
        0.5, 0.42,
        1.0, 0.4,
        0.5, 0.75,
        0.5, 1.0
      ];

      // Rotate blade by Euler (pitch around X, roll around Y, yaw around Z/Y spread)
      const cp = Math.cos(sp.pitch);
      const spSin = Math.sin(sp.pitch);
      const cr = Math.cos(sp.roll);
      const sr = Math.sin(sp.roll);
      const cy = Math.cos(sp.yaw);
      const sy = Math.sin(sp.yaw);
      const ox = Math.sin(sp.yaw) * 0.05;
      const oy = sp.lift;
      const oz = Math.cos(sp.yaw) * 0.04;

      const baseIdx = b * vertsPerBlade;
      for (let v = 0; v < vertsPerBlade; v++) {
        let x = localV[v * 3];
        let y = localV[v * 3 + 1];
        let z = localV[v * 3 + 2];

        // 1. Roll around leaf Y axis
        const x1 = x * cr - z * sr;
        const z1 = x * sr + z * cr;
        // 2. Pitch around X axis
        const y2 = y * cp - z1 * spSin;
        const z2 = y * spSin + z1 * cp;
        // 3. Yaw around Y axis to fan blades in 3D
        const x3 = x1 * cy + z2 * sy;
        const z3 = -x1 * sy + z2 * cy;

        verts.push(x3 + ox, y2 + oy, z3 + oz);
        uvs.push(localUV[v * 2], localUV[v * 2 + 1]);
      }

      indices.push(
        baseIdx + 0, baseIdx + 2, baseIdx + 1,
        baseIdx + 0, baseIdx + 3, baseIdx + 2,
        baseIdx + 1, baseIdx + 2, baseIdx + 4,
        baseIdx + 2, baseIdx + 3, baseIdx + 4,
        baseIdx + 1, baseIdx + 4, baseIdx + 5,
        baseIdx + 4, baseIdx + 3, baseIdx + 5
      );
    }

    return {
      verts: new Float32Array(verts),
      uvs: new Float32Array(uvs),
      indices: new Uint16Array(indices),
      vertCount: bladeCount * vertsPerBlade,
      idxCount: indices.length
    };
  }

  function buildBotanicalFoliageLayerGeometry(T, placements, crownCenter, crownH, template, normalBlend) {
    const count = placements.length;
    if (count === 0) return null;

    const vCount = template.vertCount;
    const iCount = template.idxCount;
    const totalVerts = count * vCount;
    const totalIndices = count * iCount;

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);
    const indices = totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);

    const tVerts = template.verts;
    const tUVs = template.uvs;
    const tIdx = template.indices;
    const nb = typeof normalBlend === "number" ? normalBlend : 0.72;
    const faceWeight = 1.0 - nb;
    const crownBiasY = Math.max(0.4, crownH * 0.30);

    const euler = new T.Euler(0, 0, 0, "YXZ");
    const quat = new T.Quaternion();
    const faceAcc = new Float32Array(vCount * 3);

    for (let p = 0; p < count; p++) {
      const tr = placements[p];
      euler.set(tr.rx || 0, tr.ry || 0, tr.rz || 0, "YXZ");
      quat.setFromEuler(euler);
      const qx = quat.x;
      const qy = quat.y;
      const qz = quat.z;
      const qw = quat.w;

      const sx = tr.sx || 1;
      const sy = tr.sy || 1;
      const sz = tr.sz || 1;
      const tx = tr.x;
      const ty = tr.y;
      const tz = tr.z;
      const ax = typeof tr.ax === "number" ? tr.ax : crownCenter.x;
      const ay = typeof tr.ay === "number" ? tr.ay : crownCenter.y;
      const az = typeof tr.az === "number" ? tr.az : crownCenter.z;

      const vBase = p * vCount;
      const iBase = p * iCount;

      for (let v = 0; v < vCount; v++) {
        const vx = tVerts[v * 3] * sx;
        const vy = tVerts[v * 3 + 1] * sy;
        const vz = tVerts[v * 3 + 2] * sz;

        // Fast quaternion vector rotation: v + 2*q.xyz x (q.xyz x v + q.w * v)
        const ix = qw * vx + qy * vz - qz * vy;
        const iy = qw * vy + qz * vx - qx * vz;
        const iz = qw * vz + qx * vy - qy * vx;
        const iw = -qx * vx - qy * vy - qz * vz;

        const rx = ix * qw + iw * -qx + iy * -qz - iz * -qy;
        const ry = iy * qw + iw * -qy + iz * -qx - ix * -qz;
        const rz = iz * qw + iw * -qz + ix * -qy - iy * -qx;

        const posIdx = (vBase + v) * 3;
        positions[posIdx] = rx + tx;
        positions[posIdx + 1] = ry + ty;
        positions[posIdx + 2] = rz + tz;

        const uvIdx = (vBase + v) * 2;
        uvs[uvIdx] = tUVs[v * 2];
        uvs[uvIdx + 1] = tUVs[v * 2 + 1];

        faceAcc[v * 3] = 0;
        faceAcc[v * 3 + 1] = 0;
        faceAcc[v * 3 + 2] = 0;
      }

      for (let t = 0; t < iCount; t += 3) {
        const a = tIdx[t];
        const b = tIdx[t + 1];
        const c = tIdx[t + 2];
        indices[iBase + t] = vBase + a;
        indices[iBase + t + 1] = vBase + b;
        indices[iBase + t + 2] = vBase + c;

        const pa = (vBase + a) * 3;
        const pb = (vBase + b) * 3;
        const pc = (vBase + c) * 3;

        const abx = positions[pb] - positions[pa];
        const aby = positions[pb + 1] - positions[pa + 1];
        const abz = positions[pb + 2] - positions[pa + 2];
        const acx = positions[pc] - positions[pa];
        const acy = positions[pc + 1] - positions[pa + 1];
        const acz = positions[pc + 2] - positions[pa + 2];

        const fnx = aby * acz - abz * acy;
        const fny = abz * acx - abx * acz;
        const fnz = abx * acy - aby * acx;

        faceAcc[a * 3] += fnx;
        faceAcc[a * 3 + 1] += fny;
        faceAcc[a * 3 + 2] += fnz;
        faceAcc[b * 3] += fnx;
        faceAcc[b * 3 + 1] += fny;
        faceAcc[b * 3 + 2] += fnz;
        faceAcc[c * 3] += fnx;
        faceAcc[c * 3 + 1] += fny;
        faceAcc[c * 3 + 2] += fnz;
      }

      for (let v = 0; v < vCount; v++) {
        const pIdx = (vBase + v) * 3;
        const px = positions[pIdx];
        const py = positions[pIdx + 1];
        const pz = positions[pIdx + 2];

        let fx = faceAcc[v * 3];
        let fy = faceAcc[v * 3 + 1];
        let fz = faceAcc[v * 3 + 2];
        const fLen = Math.hypot(fx, fy, fz) || 1;
        fx /= fLen;
        fy /= fLen;
        fz /= fLen;

        let lx = px - ax;
        let ly = py - ay + 0.18;
        let lz = pz - az;
        const lLen = Math.hypot(lx, ly, lz) || 1;
        lx /= lLen;
        ly /= lLen;
        lz /= lLen;

        let cx = px - crownCenter.x;
        let cy = py - crownCenter.y + crownBiasY;
        let cz = pz - crownCenter.z;
        const cLen = Math.hypot(cx, cy, cz) || 1;
        cx /= cLen;
        cy /= cLen;
        cz /= cLen;

        const radX = lx * 0.45 + cx * 0.55;
        const radY = ly * 0.45 + cy * 0.55;
        const radZ = lz * 0.45 + cz * 0.55;

        let nx = fx * faceWeight + radX * nb;
        let ny = fy * faceWeight + radY * nb;
        let nz = fz * faceWeight + radZ * nb;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        normals[pIdx] = nx / nLen;
        normals[pIdx + 1] = ny / nLen;
        normals[pIdx + 2] = nz / nLen;
      }
    }

    const geom = new T.BufferGeometry();
    geom.setAttribute("position", new T.BufferAttribute(positions, 3));
    geom.setAttribute("normal", new T.BufferAttribute(normals, 3));
    geom.setAttribute("uv", new T.BufferAttribute(uvs, 2));
    geom.setIndex(new T.BufferAttribute(indices, 1));
    return geom;
  }

  function buildMergedFoliageFromTransforms(T, geo, transforms, baseGeomBuilder) {
    const geoms = [];
    for (let i = 0; i < transforms.length; i++) {
      const tr = transforms[i];
      const g = baseGeomBuilder(tr, i);
      const m = new T.Matrix4();
      const q = new T.Quaternion().setFromEuler(new T.Euler(tr.rx || 0, tr.ry || 0, tr.rz || 0));
      const sc = new T.Vector3(tr.sx || 1, tr.sy || 1, tr.sz || 1);
      m.compose(new T.Vector3(tr.x, tr.y, tr.z), q, sc);
      g.applyMatrix4(m);
      g.computeVertexNormals();
      geoms.push(g);
    }
    if (geoms.length === 0) return null;
    if (geo && typeof geo.mergeGeometries === "function") {
      return geo.mergeGeometries(geoms);
    }
    return geoms[0];
  }

  function buildTree(opts, helpers) {
    const rt = createRuntimeHelpers(helpers);
    const T = rt.T;
    const geo = rt.geo;
    const o = opts || {};

    const rawSpecies = String(o.species || o.style || o.archetype || "oak").toLowerCase().trim();
    let speciesKey = "oak";
    if (rawSpecies.includes("pine") || rawSpecies.includes("conifer") || rawSpecies.includes("spruce") || rawSpecies.includes("fir") || rawSpecies.includes("cam") || rawSpecies.includes("çam")) {
      speciesKey = "pine";
    } else if (rawSpecies.includes("sakura") || rawSpecies.includes("cherry") || rawSpecies.includes("blossom") || rawSpecies.includes("kiraz")) {
      speciesKey = "sakura";
    } else if (rawSpecies.includes("autumn") || rawSpecies.includes("maple") || rawSpecies.includes("fall") || rawSpecies.includes("sonbahar")) {
      speciesKey = "autumn";
    } else if (rawSpecies.includes("willow") || rawSpecies.includes("weeping") || rawSpecies.includes("sogut") || rawSpecies.includes("söğüt")) {
      speciesKey = "willow";
    } else if (rawSpecies.includes("palm") || rawSpecies.includes("coconut") || rawSpecies.includes("palmiye")) {
      speciesKey = "palm";
    } else if (rawSpecies.includes("dead") || rawSpecies.includes("bare") || rawSpecies.includes("gnarled") || rawSpecies.includes("spooky") || rawSpecies.includes("kuru")) {
      speciesKey = "dead";
    } else if (rawSpecies.includes("stylized") || rawSpecies.includes("ghibli") || rawSpecies.includes("anime")) {
      speciesKey = "stylized";
    }

    const preset = TREE_SPECIES[speciesKey] || TREE_SPECIES.oak;
    const height = clamp(safeNum(o.height, preset.height), 2.2, 24.0);
    const scaleRatio = height / preset.height;
    const trunkR = clamp(safeNum(o.trunkRadius, preset.trunkRadius * scaleRatio), 0.10, 2.2);
    const rawSpread = clamp(safeNum(o.canopySpread, preset.canopySpread * scaleRatio), 0.9, 12.0);
    const minSpread = height * (speciesKey === "pine" ? 0.28 : (speciesKey === "palm" ? 0.35 : 0.43));
    const spread = Math.max(rawSpread, minSpread);
    const seedVal = typeof o.seed === "number" ? o.seed : hashStringSeed((o.name || "") + ":" + speciesKey + ":" + height);
    const rand = mulberry32(seedVal);

    const detailMode = String(o.detail || "high").toLowerCase();
    const isUltra = detailMode === "ultra";
    const isLow = detailMode === "low";
    const clusterSubdiv = isLow ? 1 : 2;
    const densityMult = isLow ? 0.55 : (isUltra ? 1.35 : 1.0);

    const root = new T.Group();
    root.name = o.name || ("Tree_" + speciesKey.charAt(0).toUpperCase() + speciesKey.slice(1));

    const barkMat = rt.makeMat({
      color: o.barkColor || preset.barkColor,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.24,
      texture: "wood"
    });
    const barkDarkMat = rt.makeMat({
      color: o.barkDark || preset.barkDark,
      roughness: 0.94,
      metalness: 0.01,
      envMapIntensity: 0.20,
      texture: "wood"
    });
    const stoneMat = rt.makeMat({
      color: "#6b6e72",
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.32,
      texture: "concrete"
    });

    const leafPalette = Array.isArray(o.leafColors) && o.leafColors.length > 0
      ? o.leafColors
      : (o.leafColor ? [o.leafColor, o.leafColor, o.leafColor] : preset.leafColors);
    const leafMats = leafPalette.map((col, idx) => rt.makeMat({
      color: col,
      roughness: 0.89 - idx * 0.02,
      metalness: 0.0,
      envMapIntensity: 0.16,
      doubleSided: true
    }));

    const trunkGrp = new T.Group();
    trunkGrp.name = "Trunk_And_Roots";
    const branchGrp = new T.Group();
    branchGrp.name = "Branches_And_Twigs";
    const canopyGrp = new T.Group();
    canopyGrp.name = "Sculpted_Foliage";
    const groundGrp = new T.Group();
    groundGrp.name = "Ground_Details";
    root.add(trunkGrp, branchGrp, canopyGrp, groundGrp);

    // 1. Main Organic Curved Trunk with Subtle Flared Root Buttresses
    const trunkTopH = speciesKey === "palm"
      ? height * 0.92
      : (speciesKey === "pine" ? height * 0.93 : height * (speciesKey === "sakura" ? 0.35 : 0.38));
    const leanAngle = rand() * Math.PI * 2;
    const leanX = Math.cos(leanAngle) * preset.trunkLean * scaleRatio;
    const leanZ = Math.sin(leanAngle) * preset.trunkLean * scaleRatio;
    const trunkPts = [];
    const trunkSegPts = 6;
    for (let i = 0; i <= trunkSegPts; i++) {
      const t = i / trunkSegPts;
      const sway = Math.sin(t * Math.PI * 1.15) * 0.14 * scaleRatio;
      const curveBend = Math.pow(t, 1.45);
      trunkPts.push(new T.Vector3(
        leanX * curveBend + Math.cos(leanAngle + 1.4) * sway * (1 - t * 0.3),
        t * trunkTopH,
        leanZ * curveBend + Math.sin(leanAngle + 1.4) * sway * (1 - t * 0.3)
      ));
    }
    const trunkCurve = new T.CatmullRomCurve3(trunkPts);
    const trunkGeom = buildTaperedBarkTube(T, trunkPts, trunkR, trunkR * (speciesKey === "pine" ? 0.14 : (speciesKey === "palm" ? 0.56 : 0.48)), {
      radialSegs: isLow ? 12 : 20,
      tubularSegs: isLow ? 16 : 26,
      rootFlare: speciesKey === "palm" ? 0.28 : 0.54,
      rootLobes: preset.rootCount,
      barkBump: speciesKey === "palm" ? 0.04 : 0.075,
      ringRidges: speciesKey === "palm" ? 26 : 0,
      phase: rand() * 6.28
    });
    rt.addMesh(trunkGrp, "Main_Trunk", trunkGeom, barkMat);

    // 2. Sculpted Flared Root Buttresses tucked cleanly into base (no spider legs)
    for (let rIdx = 0; rIdx < preset.rootCount; rIdx++) {
      const ang = (rIdx / preset.rootCount) * Math.PI * 2 + (rand() - 0.5) * 0.30;
      const rootLen = trunkR * (0.98 + rand() * 0.34);
      const startY = trunkR * (0.88 + rand() * 0.36);
      const dirX = Math.cos(ang);
      const dirZ = Math.sin(ang);
      const perpX = -dirZ;
      const perpZ = dirX;
      const wiggle = (rand() - 0.5) * 0.14 * rootLen;
      const rPts = [
        new T.Vector3(dirX * trunkR * 0.36, startY, dirZ * trunkR * 0.36),
        new T.Vector3(dirX * rootLen * 0.48 + perpX * wiggle * 0.4, startY * 0.48, dirZ * rootLen * 0.48 + perpZ * wiggle * 0.4),
        new T.Vector3(dirX * rootLen * 0.82 + perpX * wiggle, trunkR * 0.16, dirZ * rootLen * 0.82 + perpZ * wiggle),
        new T.Vector3(dirX * rootLen, 0.02, dirZ * rootLen)
      ];
      const rGeom = buildTaperedBarkTube(T, rPts, trunkR * 0.42, trunkR * 0.14, {
        radialSegs: 9,
        tubularSegs: 9,
        barkBump: 0.06,
        phase: rIdx * 1.7
      });
      rt.addMesh(trunkGrp, "Root_" + (rIdx + 1), rGeom, rIdx % 2 === 0 ? barkMat : barkDarkMat);
    }

    const trunkTop = trunkCurve.getPointAt(1.0);
    const crownH = Math.max(1.2, height - trunkTopH);
    const crownCenter = new T.Vector3(trunkTop.x, trunkTopH + crownH * 0.50, trunkTop.z);
    const foliageAnchors = [];
    const branchGeoms = [];
    const willowCurtainVines = [];

    if (speciesKey === "pine") {
      const whorls = isLow ? 7 : 10;
      for (let w = 0; w < whorls; w++) {
        const u = preset.canopyStart + (w / Math.max(1, whorls - 1)) * (0.94 - preset.canopyStart);
        const origin = trunkCurve.getPointAt(u);
        const coneProfile = Math.pow(1 - (u - preset.canopyStart) / (1 - preset.canopyStart), 0.82);
        const boughsInWhorl = Math.max(4, Math.round(5 + coneProfile * 4));
        const boughLen = Math.max(0.45, spread * coneProfile * (0.85 + rand() * 0.25));
        for (let b = 0; b < boughsInWhorl; b++) {
          const ang = (b / boughsInWhorl) * Math.PI * 2 + w * 0.85 + (rand() - 0.5) * 0.25;
          const dx = Math.cos(ang);
          const dz = Math.sin(ang);
          const droop = -0.22 * boughLen * (0.6 + coneProfile * 0.6);
          const lift = 0.14 * boughLen;
          const p0 = origin.clone();
          const p1 = origin.clone().add(new T.Vector3(dx * boughLen * 0.45, droop * 0.65, dz * boughLen * 0.45));
          const p2 = origin.clone().add(new T.Vector3(dx * boughLen, droop + lift, dz * boughLen));
          branchGeoms.push(buildTaperedBarkTube(T, [p0, p1, p2], trunkR * 0.18 * (0.4 + coneProfile * 0.6), 0.025, {
            radialSegs: 7, tubularSegs: 7, barkBump: 0.05
          }));
          foliageAnchors.push({ pos: p1.clone().add(new T.Vector3(0, 0.10 * scaleRatio, 0)), dir: new T.Vector3(dx, 0.12, dz), radius: Math.max(0.28, boughLen * 0.42), tier: u });
          foliageAnchors.push({ pos: p2.clone(), dir: new T.Vector3(dx, 0.16, dz), radius: Math.max(0.25, boughLen * 0.36), tier: u });
        }
      }
      const apex = trunkCurve.getPointAt(0.99);
      foliageAnchors.push({ pos: apex.clone().add(new T.Vector3(0, 0.22 * scaleRatio, 0)), dir: new T.Vector3(0, 1, 0), radius: 0.42 * scaleRatio, tier: 1.0 });
    } else if (speciesKey === "palm") {
      const crown = trunkCurve.getPointAt(0.99);
      const frondCount = 11;
      const frondBladeGeoms = [];
      const spineGeoms = [];
      for (let f = 0; f < frondCount; f++) {
        const ang = (f / frondCount) * Math.PI * 2 + (rand() - 0.5) * 0.2;
        const dx = Math.cos(ang);
        const dz = Math.sin(ang);
        const frondLen = spread * (0.85 + rand() * 0.28);
        const tierLift = (f % 3 === 0 ? 0.55 : (f % 3 === 1 ? 0.32 : 0.12)) * frondLen;
        const fPts = [
          crown.clone(),
          crown.clone().add(new T.Vector3(dx * frondLen * 0.32, tierLift * 0.95, dz * frondLen * 0.32)),
          crown.clone().add(new T.Vector3(dx * frondLen * 0.72, tierLift * 0.45, dz * frondLen * 0.72)),
          crown.clone().add(new T.Vector3(dx * frondLen, -frondLen * 0.34, dz * frondLen))
        ];
        const fCurve = new T.CatmullRomCurve3(fPts);
        spineGeoms.push(buildTaperedBarkTube(T, fPts, 0.055 * scaleRatio, 0.012 * scaleRatio, { radialSegs: 6, tubularSegs: 12, barkBump: 0.02 }));
        const pairs = isLow ? 10 : 16;
        for (let p = 1; p <= pairs; p++) {
          const u = p / (pairs + 1);
          const pt = fCurve.getPointAt(u);
          const tan = fCurve.getTangentAt(u);
          const right = new T.Vector3().crossVectors(tan, new T.Vector3(0, 1, 0)).normalize();
          const lenFactor = Math.sin(u * Math.PI) * 0.85 + 0.15;
          const lfLen = frondLen * 0.30 * lenFactor;
          const lfWid = 0.095 * scaleRatio * lenFactor;
          for (const side of [-1, 1]) {
            const lf = buildLeafSprigGeometry(T, lfLen, lfWid, lfLen * 0.34);
            const dir = right.clone().multiplyScalar(side * 0.82).add(tan.clone().multiplyScalar(0.38)).add(new T.Vector3(0, -0.35, 0)).normalize();
            const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir);
            const m = new T.Matrix4().compose(pt, q, new T.Vector3(1, 1, 1));
            lf.applyMatrix4(m);
            lf.computeVertexNormals();
            frondBladeGeoms.push(lf);
          }
        }
      }
      if (spineGeoms.length > 0 && geo && geo.mergeGeometries) {
        rt.addMesh(branchGrp, "Palm_Frond_Spines", geo.mergeGeometries(spineGeoms), leafMats[0]);
      }
      if (frondBladeGeoms.length > 0 && geo && geo.mergeGeometries) {
        rt.addMesh(canopyGrp, "Palm_Frond_Leaflets", geo.mergeGeometries(frondBladeGeoms), leafMats[Math.min(2, leafMats.length - 1)]);
      }
      const cocoMat = rt.makeMat({ color: "#5c3d22", roughness: 0.86, metalness: 0.02 });
      for (let c = 0; c < 4; c++) {
        const ca = (c / 4) * Math.PI * 2 + 0.4;
        rt.addMesh(trunkGrp, "Coconut_" + (c + 1), new T.SphereGeometry(0.14 * scaleRatio, 12, 10), cocoMat, {
          pos: [crown.x + Math.cos(ca) * 0.22 * scaleRatio, crown.y - 0.18 * scaleRatio, crown.z + Math.sin(ca) * 0.22 * scaleRatio]
        });
      }
    } else {
      // Crown-Envelope Broadleaf Y-Forking Branch Skeleton (zero flagpole leader)
      const numPrim = preset.primaryBranches;
      const golden = 2.39996323;
      const minAnchorY = trunkTopH + crownH * 0.16;
      const subReachBase = Math.hypot(spread, crownH);
      const upperTips = [];

      const pushFoliageAnchor = (pt, dirVec, radiusFrac) => {
        if (leafMats.length === 0) return;
        const clampedPos = pt.clone();
        if (clampedPos.y < minAnchorY) clampedPos.y = minAnchorY + rand() * 0.12 * crownH;
        foliageAnchors.push({
          pos: clampedPos,
          dir: dirVec.clone().normalize(),
          radius: spread * radiusFrac,
          tier: clamp((clampedPos.y - trunkTopH) / crownH, 0.15, 1.0)
        });
      };

      for (let i = 0; i < numPrim; i++) {
        let uTrunk, rHoriz, yEnd;
        const isLowerBough = i === numPrim - 1 && numPrim >= 5;
        const isUpperInner = i < 2;

        if (isUpperInner) {
          uTrunk = 0.90 + rand() * 0.09;
          rHoriz = spread * (0.34 + rand() * 0.18);
          yEnd = trunkTopH + crownH * (0.76 + rand() * 0.14);
        } else if (isLowerBough) {
          uTrunk = 0.72 + rand() * 0.10;
          rHoriz = spread * (0.76 + rand() * 0.20);
          yEnd = trunkTopH + crownH * (0.36 + rand() * 0.16);
        } else {
          uTrunk = 0.80 + rand() * 0.15;
          rHoriz = spread * (0.68 + rand() * 0.20);
          yEnd = trunkTopH + crownH * (0.58 + rand() * 0.20);
        }

        const start = trunkCurve.getPointAt(clamp(uTrunk, 0.70, 0.99));
        const az = isUpperInner
          ? (i * Math.PI + rand() * 1.1)
          : (i * golden + rand() * 0.52);

        const endPt = new T.Vector3(
          trunkTop.x + Math.cos(az) * rHoriz,
          yEnd,
          trunkTop.z + Math.sin(az) * rHoriz
        );
        const chord = endPt.clone().sub(start);
        const bLen = Math.max(0.6, chord.length());
        const dir = chord.clone().normalize();
        const perp = new T.Vector3(-Math.sin(az), 0, Math.cos(az));

        const p0 = start.clone().add(new T.Vector3(0, -trunkR * 0.14, 0));
        const p1 = start.clone().lerp(endPt, 0.34).add(new T.Vector3(0, crownH * (isLowerBough ? 0.05 : 0.11), 0));
        const p2 = start.clone().lerp(endPt, 0.70)
          .addScaledVector(perp, (rand() - 0.5) * 0.22 * spread)
          .add(new T.Vector3(0, crownH * (speciesKey === "willow" ? 0.04 : 0.08), 0));
        const p3 = endPt.clone();

        const pCurve = new T.CatmullRomCurve3([p0, p1, p2, p3]);
        const rBase = trunkR * (isUpperInner ? (0.44 + rand() * 0.08) : (0.38 + rand() * 0.10));
        branchGeoms.push(buildTaperedBarkTube(T, [p0, p1, p2, p3], rBase, rBase * 0.22, {
          radialSegs: isLow ? 8 : 12, tubularSegs: 12, barkBump: 0.06, phase: i * 1.3
        }));

        pushFoliageAnchor(p3, dir, isUpperInner ? 0.34 : 0.31);
        if (yEnd >= trunkTopH + crownH * 0.62) upperTips.push(p3.clone());

        for (let s = 0; s < preset.subBranches; s++) {
          const uSub = (s === 0 ? 0.36 : (s === 1 ? 0.64 : 0.90)) + (rand() - 0.5) * 0.05;
          const sStart = pCurve.getPointAt(clamp(uSub, 0.30, 0.95));
          const sAz = az + (s % 2 === 0 ? 1 : -1) * (0.66 + rand() * 0.46) + (s * 0.24);
          const sElev = speciesKey === "willow"
            ? (0.14 + rand() * 0.30)
            : (isUpperInner ? (0.45 + rand() * 0.42) : (0.28 + rand() * 0.48));
          const sLen = subReachBase * (0.25 + rand() * 0.12);
          const sdx = Math.cos(sAz) * Math.cos(sElev);
          const sdy = Math.sin(sElev);
          const sdz = Math.sin(sAz) * Math.cos(sElev);

          const sp1 = sStart.clone().add(new T.Vector3(sdx * sLen * 0.48, sdy * sLen * 0.56, sdz * sLen * 0.48));
          const sp2 = sStart.clone().add(new T.Vector3(
            sdx * sLen,
            sdy * sLen * (speciesKey === "willow" ? 0.46 : 0.95),
            sdz * sLen
          ));
          // Keep sub-boughs within crown dome ceiling & horizon
          sp2.y = Math.min(height * 0.94, Math.max(minAnchorY, sp2.y));

          const sRadius = rBase * (0.50 - uSub * 0.18);
          branchGeoms.push(buildTaperedBarkTube(T, [sStart, sp1, sp2], Math.max(0.028, sRadius), Math.max(0.014, sRadius * 0.28), {
            radialSegs: 7, tubularSegs: 8, barkBump: 0.05, phase: s * 2.1
          }));

          const sDir = sp2.clone().sub(sStart);
          pushFoliageAnchor(sp1, sDir, 0.27);
          pushFoliageAnchor(sp2, sDir, 0.28);
          if (sp2.y >= trunkTopH + crownH * 0.65) upperTips.push(sp2.clone());

          if (speciesKey === "willow") {
            willowCurtainVines.push(sp1.clone(), sp2.clone());
          }

          for (let tw = 0; tw < preset.twigsPerSub; tw++) {
            const twOrigin = tw === 0 ? sp1 : sp2;
            const twAz = sAz + (tw === 0 ? 0.68 : -0.74) + (rand() - 0.5) * 0.40;
            const twElev = 0.22 + rand() * 0.60;
            const twLen = sLen * (0.38 + rand() * 0.24);
            const twEnd = twOrigin.clone().add(new T.Vector3(
              Math.cos(twAz) * Math.cos(twElev) * twLen,
              Math.sin(twElev) * twLen,
              Math.sin(twAz) * Math.cos(twElev) * twLen
            ));
            twEnd.y = Math.min(height * 0.97, Math.max(minAnchorY, twEnd.y));
            branchGeoms.push(buildTaperedBarkTube(T, [twOrigin, twOrigin.clone().lerp(twEnd, 0.5).add(new T.Vector3(0, 0.05, 0)), twEnd], Math.max(0.016, sRadius * 0.44), 0.008 * scaleRatio, {
              radialSegs: 5, tubularSegs: 5, barkBump: 0.03
            }));
            pushFoliageAnchor(twEnd, twEnd.clone().sub(twOrigin), 0.24);
            if (speciesKey === "willow") {
              willowCurtainVines.push(twEnd.clone());
            }
          }
        }
      }

      // Upper-dome crown fill anchors attached near highest limbs for cohesive organic oak crown
      if (leafMats.length > 0) {
        const domeCount = 5;
        for (let d = 0; d < domeCount; d++) {
          const dAng = (d / domeCount) * Math.PI * 2 + rand() * 0.65;
          const dRad = spread * (0.14 + rand() * 0.26);
          const peakPos = new T.Vector3(
            trunkTop.x + Math.cos(dAng) * dRad,
            trunkTopH + crownH * (0.76 + rand() * 0.18),
            trunkTop.z + Math.sin(dAng) * dRad
          );
          pushFoliageAnchor(peakPos, new T.Vector3(Math.cos(dAng) * 0.35, 1, Math.sin(dAng) * 0.35), 0.28);
        }
      }
    }

    if (branchGeoms.length > 0 && geo && geo.mergeGeometries) {
      rt.addMesh(branchGrp, "Branch_Skeleton", geo.mergeGeometries(branchGeoms), barkMat);
    }

    // 3. Multi-Tone Organic Foliage Canopy
    if (leafMats.length > 0 && foliageAnchors.length > 0 && speciesKey !== "palm") {
      if (speciesKey === "stylized") {
        // Stylized keeps sculpted Ghibli/anime cloud tufts + outer accent leaves
        const tuftBuckets = leafMats.map(() => []);
        const sprigBuckets = leafMats.map(() => []);

        for (let aIdx = 0; aIdx < foliageAnchors.length; aIdx++) {
          const anchor = foliageAnchors[aIdx];
          const count = Math.max(2, isUltra ? preset.tuftsPerTip + 1 : preset.tuftsPerTip);
          for (let k = 0; k < count; k++) {
            const ang = (k / count) * Math.PI * 2 + rand() * 1.4;
            const dist = (k === 0 ? 0.08 : (0.35 + rand() * 0.65)) * anchor.radius;
            const ox = Math.cos(ang) * dist;
            const oz = Math.sin(ang) * dist;
            const oy = (rand() - 0.32) * anchor.radius * 0.48;

            const rx = anchor.radius * (0.48 + rand() * 0.34);
            const ry = rx * 0.68;
            const rz = rx * (0.85 + rand() * 0.30);

            const worldY = anchor.pos.y + oy;
            const heightNorm = clamp((worldY - height * 0.35) / (height * 0.68), 0, 1);
            let colorIdx = Math.floor(heightNorm * (leafMats.length - 0.01));
            if (rand() < 0.25) colorIdx = clamp(colorIdx + (rand() < 0.5 ? -1 : 1), 0, leafMats.length - 1);

            tuftBuckets[colorIdx].push({
              x: anchor.pos.x + ox,
              y: worldY,
              z: anchor.pos.z + oz,
              rx: (rand() - 0.5) * 0.6,
              ry: rand() * Math.PI * 2,
              rz: (rand() - 0.5) * 0.6,
              sx: rx, sy: ry, sz: rz,
              seed: seedVal + aIdx * 31 + k * 13
            });

            const sprigs = Math.max(3, Math.round((preset.leafSprigs || 8) / Math.max(1, count * 0.6)));
            for (let lf = 0; lf < sprigs; lf++) {
              const theta = rand() * Math.PI * 2;
              const phi = (rand() - 0.2) * Math.PI * 0.7;
              const rShell = 0.82 + rand() * 0.26;
              const lx = anchor.pos.x + ox + Math.cos(theta) * Math.cos(phi) * rx * rShell;
              const ly = worldY + Math.sin(phi) * ry * rShell;
              const lz = anchor.pos.z + oz + Math.sin(theta) * Math.cos(phi) * rz * rShell;
              const spColIdx = clamp(colorIdx + (rand() < 0.4 ? 1 : 0), 0, leafMats.length - 1);
              sprigBuckets[spColIdx].push({
                x: lx, y: ly, z: lz,
                rx: phi + (rand() - 0.5) * 0.8,
                ry: theta + (rand() - 0.5) * 0.7,
                rz: (rand() - 0.5) * 0.9,
                sx: (0.28 + rand() * 0.22) * scaleRatio,
                sy: (0.34 + rand() * 0.26) * scaleRatio,
                sz: (0.28 + rand() * 0.22) * scaleRatio
              });
            }
          }
        }

        for (let cIdx = 0; cIdx < leafMats.length; cIdx++) {
          const tuftGeo = buildMergedFoliageFromTransforms(T, geo, tuftBuckets[cIdx], (tr) =>
            buildSculptedLeafClusterGeometry(T, 1, 1, 1, clusterSubdiv, tr.seed)
          );
          if (tuftGeo) {
            rt.addMesh(canopyGrp, "Canopy_Clusters_Layer_" + (cIdx + 1), tuftGeo, leafMats[cIdx]);
          }
          const sprigGeo = buildMergedFoliageFromTransforms(T, geo, sprigBuckets[cIdx], () =>
            buildLeafSprigGeometry(T, 1.0, 0.42, 0.24)
          );
          if (sprigGeo) {
            rt.addMesh(canopyGrp, "Canopy_Leaves_Layer_" + (cIdx + 1), sprigGeo, leafMats[cIdx]);
          }
        }
      } else {
        // Realistic Botanical Multi-Leaf Twig Spray Canopy (zero solid blobs, radial blended normals)
        const isPine = speciesKey === "pine";
        const isWillow = speciesKey === "willow";
        const templateStyle = isPine ? "needle" : (isWillow ? "willow" : "broadleaf");
        const leafTemplate = createLeafClusterTemplate(templateStyle);
        const sprayBuckets = leafMats.map(() => []);
        const baseLeafScale = (isPine ? 0.24 : 0.22) * Math.pow(scaleRatio, 0.58);
        const willowCurtainGeoms = [];

        const microTuftBase = isPine ? 2 : (isSakuraLike(speciesKey) ? 4 : 3);
        const spraysPerTuftBase = isPine ? 9 : 12;

        function isSakuraLike(k) {
          return k === "oak" || k === "autumn" || k === "sakura";
        }

        for (let aIdx = 0; aIdx < foliageAnchors.length; aIdx++) {
          const anchor = foliageAnchors[aIdx];
          const tuftCount = Math.max(2, Math.round((microTuftBase + (aIdx % 2)) * (isLow ? 0.78 : 1.0)));

          for (let tIdx = 0; tIdx < tuftCount; tIdx++) {
            const tAng = (tIdx / tuftCount) * Math.PI * 2 + rand() * 1.3;
            const tRad = anchor.radius * (tIdx === 0 ? 0.14 : (0.26 + rand() * 0.44));
            const tx = anchor.pos.x + Math.cos(tAng) * tRad;
            const ty = anchor.pos.y + (rand() - 0.36) * anchor.radius * (isPine ? 0.20 : (speciesKey === "sakura" ? 0.34 : 0.46));
            const tz = anchor.pos.z + Math.sin(tAng) * tRad;

            const tuftSpread = anchor.radius * (isPine ? 0.42 : 0.48);
            const spraysInTuft = Math.max(4, Math.round((spraysPerTuftBase + Math.floor(rand() * 4)) * densityMult));

            for (let sIdx = 0; sIdx < spraysInTuft; sIdx++) {
              const sTheta = rand() * Math.PI * 2;
              const sPhi = isPine ? ((rand() - 0.42) * 0.55) : ((rand() - 0.38) * Math.PI * 0.78);
              const rOff = tuftSpread * (0.12 + Math.pow(rand(), 0.85) * 0.72);
              const px = tx + Math.cos(sTheta) * Math.cos(sPhi) * rOff;
              const py = ty + Math.sin(sPhi) * rOff * (isPine ? 0.36 : 0.72);
              const pz = tz + Math.sin(sTheta) * Math.cos(sPhi) * rOff;

              const dx = px - tx;
              const dy = py - ty + (isWillow ? -0.18 : 0.14);
              const dz = pz - tz;
              const outYaw = Math.atan2(dx, dz) + (rand() - 0.5) * 1.15;
              const outPitch = (isWillow ? -0.35 : 0.12) + (rand() - 0.5) * 0.95;
              const outRoll = (rand() - 0.5) * 1.35;
              const sScale = baseLeafScale * (0.82 + rand() * 0.44);

              const yNorm = clamp((py - (trunkTopH + crownH * 0.10)) / Math.max(0.5, crownH * 0.90), 0, 1);
              const rNorm = clamp(Math.hypot(px - crownCenter.x, pz - crownCenter.z) / Math.max(0.5, spread), 0, 1);
              const sunBias = ((px - crownCenter.x) / Math.max(0.5, spread)) * 0.14;
              const toneScore = clamp(yNorm * 0.56 + rNorm * 0.34 + sunBias + (rand() - 0.5) * 0.24, 0, 0.999);
              const colorIdx = Math.floor(toneScore * leafMats.length);

              sprayBuckets[colorIdx].push({
                x: px, y: py, z: pz,
                ax: tx, ay: ty, az: tz,
                rx: outPitch, ry: outYaw, rz: outRoll,
                sx: sScale, sy: sScale * (0.94 + rand() * 0.18), sz: sScale
              });
            }
          }
        }

        if (isWillow && willowCurtainVines.length > 0) {
          const vineStep = Math.max(1, Math.floor(willowCurtainVines.length / 26));
          for (let vIdx = 0; vIdx < willowCurtainVines.length; vIdx += vineStep) {
            const origin = willowCurtainVines[vIdx];
            const strands = isLow ? 1 : 2;
            for (let w = 0; w < strands; w++) {
              const wa = rand() * Math.PI * 2;
              const offR = (0.12 + rand() * 0.35) * scaleRatio;
              const sx = origin.x + Math.cos(wa) * offR;
              const sz = origin.z + Math.sin(wa) * offR;
              const drapeLen = (1.35 + rand() * 1.55) * scaleRatio;
              const dPts = [
                new T.Vector3(sx, origin.y, sz),
                new T.Vector3(sx + Math.cos(wa) * 0.14 * scaleRatio, origin.y - drapeLen * 0.48, sz + Math.sin(wa) * 0.14 * scaleRatio),
                new T.Vector3(sx + Math.cos(wa) * 0.08 * scaleRatio, Math.max(0.45, origin.y - drapeLen), sz + Math.sin(wa) * 0.08 * scaleRatio)
              ];
              willowCurtainGeoms.push(buildTaperedBarkTube(T, dPts, 0.022 * scaleRatio, 0.008 * scaleRatio, {
                radialSegs: 4, tubularSegs: 6, barkBump: 0.06
              }));

              const leafCountOnVine = Math.max(5, Math.round((drapeLen / (0.20 * scaleRatio)) * (isLow ? 0.65 : 1.0)));
              const vineCurve = new T.CatmullRomCurve3(dPts);
              for (let lv = 1; lv <= leafCountOnVine; lv++) {
                const u = lv / (leafCountOnVine + 1);
                const pt = vineCurve.getPointAt(u);
                const vCol = clamp(Math.floor((1 - u) * 1.4 + rand() * 1.6), 0, leafMats.length - 1);
                const ls = baseLeafScale * (0.95 + rand() * 0.25);
                sprayBuckets[vCol].push({
                  x: pt.x + (rand() - 0.5) * 0.08 * scaleRatio,
                  y: pt.y,
                  z: pt.z + (rand() - 0.5) * 0.08 * scaleRatio,
                  ax: origin.x, ay: origin.y, az: origin.z,
                  rx: (rand() - 0.5) * 0.35,
                  ry: rand() * Math.PI * 2,
                  rz: (rand() - 0.5) * 0.35,
                  sx: ls, sy: ls * 1.15, sz: ls
                });
              }
            }
          }
        }

        if (willowCurtainGeoms.length > 0 && geo && geo.mergeGeometries) {
          rt.addMesh(branchGrp, "Willow_Draping_Vines", geo.mergeGeometries(willowCurtainGeoms), barkDarkMat);
        }

        for (let cIdx = 0; cIdx < leafMats.length; cIdx++) {
          const layerGeom = buildBotanicalFoliageLayerGeometry(
            T,
            sprayBuckets[cIdx],
            crownCenter,
            crownH,
            leafTemplate,
            isPine ? 0.62 : 0.72
          );
          if (layerGeom) {
            rt.addMesh(canopyGrp, "Canopy_Leaves_Layer_" + (cIdx + 1), layerGeom, leafMats[cIdx]);
          }
        }
      }
    }

    // 4. Optional Grounding Root Mound & Accent Stones (opt-in via groundDetail: true)
    if (o.groundDetail === true) {
      const moundGeo = buildSculptedLeafClusterGeometry(T, trunkR * 2.4, trunkR * 0.34, trunkR * 2.4, 2, seedVal + 77);
      const moundMat = rt.makeMat({ color: speciesKey === "palm" ? "#a68e68" : "#3a4c28", roughness: 0.94, metalness: 0.01, envMapIntensity: 0.22 });
      rt.addMesh(groundGrp, "Root_Moss_Mound", moundGeo, moundMat, { pos: [0, trunkR * 0.08, 0] });

      for (let st = 0; st < 4; st++) {
        const sa = (st / 4) * Math.PI * 2 + rand() * 0.9;
        const sd = trunkR * (1.7 + rand() * 1.1);
        const sr = trunkR * (0.28 + rand() * 0.24);
        const rockGeo = buildSculptedLeafClusterGeometry(T, sr * 1.2, sr * 0.65, sr, 1, seedVal + 200 + st * 17);
        rt.addMesh(groundGrp, "Base_Stone_" + (st + 1), rockGeo, stoneMat, {
          pos: [Math.cos(sa) * sd, sr * 0.32, Math.sin(sa) * sd],
          rotDeg: [rand() * 25, rand() * 360, rand() * 25]
        });
      }
    }

    // Ground cleanly at exact Y = 0.000
    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(root);
    if (!box.isEmpty() && Number.isFinite(box.min.y) && Math.abs(box.min.y) > 1e-4) {
      for (let i = 0; i < root.children.length; i++) root.children[i].position.y -= box.min.y;
      root.updateMatrixWorld(true);
    }
    return root;
  }

  // ==================== PUBLIC API EXPORT ====================

  const api = {
    VEHICLE_ARCHETYPES: VEHICLE_ARCHETYPES,
    TREE_SPECIES: TREE_SPECIES,
    buildVehicle: buildVehicle,
    buildAirfoilWing: buildAirfoilWing,
    buildWeapon: buildWeapon,
    buildArchitecture: buildArchitecture,
    buildTree: buildTree
  };

  if (typeof window !== "undefined") window.CCStudio3DParametric = api;
  if (typeof globalThis !== "undefined") globalThis.CCStudio3DParametric = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
