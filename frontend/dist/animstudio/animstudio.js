/* SPDX-License-Identifier: MIT */
/* CloudCode Animation Studio — Interactive 3D Viewport, Direct Rigging, Auto-Rig, IK, Graph Editor & OBJ/GLB Import */
(function () {
  "use strict";

  const RBX = window.CCAnimStudioRoblox;
  const IMP = window.CCAnimStudioImport;
  const GEO = window.CCStudio3DGeo || null;
  if (!RBX || typeof THREE === "undefined") {
    console.error("CloudCode Animation Studio: missing Three.js or CCAnimStudioRoblox");
    return;
  }

  // CRITICAL: Enable modern linear color management so sRGB hex colors (#9b1c1c, #ea580c, etc.)
  // do NOT get double-gamma washed out into pale pink/beige under sRGBEncoding + ACESFilmic!
  if (THREE.ColorManagement) {
    THREE.ColorManagement.legacyMode = false;
  }

  const DEG2RAD = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  // =========================================================================
  // Application State
  // =========================================================================
  const state = {
    mode: "pose", // "pose" | "rig"
    gizmoMode: "rotate", // "rotate" | "move"
    gizmoSpace: "local", // "local" | "world" (toggle with Y)
    timelineView: "dopesheet", // "dopesheet" | "curves"
    showBones: true,
    showIK: true,
    showTrails: true,
    showCoM: false,
    showOnion: false,
    pinFeet: false,
    pinnedChains: new Set(), // per-limb Cascadeur Fixing/Pinning
    potatoMode: false,
    visible: true,

    rigType: "R15",
    rigName: "R15_Hero",
    clipName: "CloudCode_Anim",
    priority: "Action",
    fps: 30,
    totalFrames: 30,
    loop: true,
    currentFrame: 0,
    playing: false,
    autoKey: true,

    bones: [],
    parts: [],
    tracks: {}, // { [boneName]: [{ frame, rot: [x,y,z], pos: [x,y,z], easingStyle, easingDir }] }
    livePose: {}, // current pose overrides { [boneName]: { rot, pos } }

    ikChains: [],
    ikTargets: {}, // { [chainId]: [x, y, z] }
    selectedIKChainId: null,

    curveAxes: [true, true, true], // Rot X, Y, Z visibility in Graph Editor
    selectedCurveKey: null, // { bone, frame, axis }

    selectedBone: null,
    copiedPose: null,
    playLastTs: 0
  };

  // =========================================================================
  // Undo / Redo Snapshot Stack (Ctrl+Z / Ctrl+Y)
  // =========================================================================
  const MAX_UNDO = 60;
  const undoStack = [];
  const redoStack = [];

  function clonePoseMap(pm) {
    const out = {};
    for (const k of Object.keys(pm || {})) {
      const v = pm[k];
      out[k] = { rot: [...(v.rot || [0, 0, 0])], pos: [...(v.pos || [0, 0, 0])] };
    }
    return out;
  }

  function cloneTracksMap(tm) {
    const out = {};
    for (const k of Object.keys(tm || {})) {
      out[k] = (tm[k] || []).map((kf) => ({
        frame: kf.frame,
        rot: [...(kf.rot || [0, 0, 0])],
        pos: [...(kf.pos || [0, 0, 0])],
        easingStyle: kf.easingStyle || "Cubic",
        easingDir: kf.easingDir || "InOut"
      }));
    }
    return out;
  }

  function captureSnapshot(label) {
    const partBindings = {};
    for (const p of state.parts) {
      partBindings[p.id] = { bone: p.bone || "", perVertexSkin: Boolean(p.perVertexSkin) };
    }
    const ikTargets = {};
    for (const k of Object.keys(state.ikTargets || {})) {
      ikTargets[k] = [...state.ikTargets[k]];
    }
    return {
      label: label || "Edit",
      rigType: state.rigType,
      bones: state.bones.map((b) => ({ ...b, head: [...b.head], tail: [...b.tail] })),
      tracks: cloneTracksMap(state.tracks),
      livePose: clonePoseMap(state.livePose),
      ikTargets,
      partBindings,
      selectedBone: state.selectedBone,
      selectedIKChainId: state.selectedIKChainId,
      currentFrame: state.currentFrame
    };
  }

  function updateUndoButtonsUI() {
    const uBtn = $("#btn-undo");
    const rBtn = $("#btn-redo");
    if (uBtn) {
      uBtn.disabled = undoStack.length === 0;
      uBtn.title = undoStack.length ? `Undo: ${undoStack[undoStack.length - 1].label} (Ctrl+Z)` : "Undo (Ctrl+Z)";
    }
    if (rBtn) {
      rBtn.disabled = redoStack.length === 0;
      rBtn.title = redoStack.length ? `Redo: ${redoStack[redoStack.length - 1].label} (Ctrl+Y)` : "Redo (Ctrl+Y)";
    }
  }

  function pushUndoSnapshot(snap) {
    if (!snap) return;
    undoStack.push(snap);
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    redoStack.length = 0;
    updateUndoButtonsUI();
  }

  function pushUndo(label) {
    pushUndoSnapshot(captureSnapshot(label));
  }

  function clearUndoHistory() {
    undoStack.length = 0;
    redoStack.length = 0;
    updateUndoButtonsUI();
  }

  function restoreSnapshot(snap) {
    if (!snap) return;
    const bonesChanged = snap.bones.length !== state.bones.length ||
      snap.bones.some((b, i) => !state.bones[i] || b.name !== state.bones[i].name || b.parent !== state.bones[i].parent);
    state.rigType = snap.rigType;
    state.bones = snap.bones.map((b) => ({ ...b, head: [...b.head], tail: [...b.tail] }));
    state.tracks = cloneTracksMap(snap.tracks);
    state.livePose = clonePoseMap(snap.livePose);
    state.ikTargets = {};
    for (const k of Object.keys(snap.ikTargets || {})) state.ikTargets[k] = [...snap.ikTargets[k]];
    for (const p of state.parts) {
      const bind = snap.partBindings && snap.partBindings[p.id];
      if (bind) {
        p.bone = bind.bone;
        p.perVertexSkin = bind.perVertexSkin;
      }
    }
    state.selectedBone = snap.selectedBone;
    state.selectedIKChainId = snap.selectedIKChainId;
    state.currentFrame = snap.currentFrame;
    if (bonesChanged) {
      rebuildBoneOverlay();
      rebuildIKChains(false);
    }
    applyCurrentPoseToScene();
    refreshAllUI();
    updateUndoButtonsUI();
  }

  function performUndo() {
    if (!undoStack.length) return;
    const prev = undoStack.pop();
    redoStack.push(captureSnapshot(prev.label));
    if (redoStack.length > MAX_UNDO) redoStack.shift();
    restoreSnapshot(prev);
    toast(`Undo: ${prev.label}`);
  }

  function performRedo() {
    if (!redoStack.length) return;
    const next = redoStack.pop();
    undoStack.push(captureSnapshot(next.label));
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    restoreSnapshot(next);
    toast(`Redo: ${next.label}`);
  }

  let bridgeReqSeq = 1;
  const pendingBridge = new Map();

  function toast(msg, kind) {
    const stack = $("#anim-toast-stack");
    if (!stack) return;
    const el = document.createElement("div");
    el.className = "anim-toast" + (kind ? " " + kind : "");
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => { el.remove(); }, 3200);
  }

  function r2(n) {
    const v = Number(n);
    return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function escapeHtml(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function escapeAttr(s) {
    return escapeHtml(s).replace(/"/g, "&quot;");
  }

  // =========================================================================
  // Three.js Scene, Lighting, Orbit Camera, Interactive 3D Gizmo & IK Targets
  // =========================================================================
  const canvas = $("#anim-canvas");
  const vpWrap = $("#viewport-wrap");

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if (THREE.ACESFilmicToneMapping !== undefined) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
  }
  if (THREE.sRGBEncoding !== undefined) {
    renderer.outputEncoding = THREE.sRGBEncoding;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(44, 1, 0.05, 300);

  const cam = {
    target: new THREE.Vector3(0, 2.6, 0),
    theta: Math.PI + 0.56,
    phi: 1.24,
    radius: 10.2
  };

  // On-demand render scheduler (0% idle GPU/CPU when paused!)
  let renderQueued = false;
  let playRafId = 0;

  function requestRender() {
    if (!state.visible || document.hidden) return;
    if (state.playing || renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => {
      renderQueued = false;
      if (!state.visible || document.hidden) return;
      renderer.render(scene, camera);
    });
  }

  function updateCamera() {
    cam.phi = clamp(cam.phi, 0.08, Math.PI - 0.08);
    cam.radius = clamp(cam.radius, 1.5, 60);
    const sinPhi = Math.sin(cam.phi);
    camera.position.set(
      cam.target.x + cam.radius * sinPhi * Math.sin(cam.theta),
      cam.target.y + cam.radius * Math.cos(cam.phi),
      cam.target.z + cam.radius * sinPhi * Math.cos(cam.theta)
    );
    camera.lookAt(cam.target);
    updateGizmoScaleOnly();
    requestRender();
  }

  function frameModel() {
    if (!meshGroup.children.length) {
      cam.target.set(0, 2.5, 0);
      cam.radius = 10;
      updateCamera();
      return;
    }
    const box = new THREE.Box3().setFromObject(meshGroup);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    const s = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(s.x, s.y, s.z, 2);
    cam.target.copy(c);
    cam.radius = maxDim * 1.82;
    updateCamera();
  }

  // Calibrated Three-Point Studio Lighting + Ground Grid
  scene.add(new THREE.HemisphereLight(0xe6eef8, 0x111827, 0.72));
  const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.45);
  keyLight.position.set(8, 15, 10);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.78);
  rimLight.position.set(-10, 9, -10);
  scene.add(rimLight);

  const fillLight = new THREE.DirectionalLight(0xc7d2fe, 0.35);
  fillLight.position.set(-6, 4, 8);
  scene.add(fillLight);

  const gridHelper = new THREE.GridHelper(24, 24, 0x3b82f6, 0x262d3d);
  scene.add(gridHelper);

  const floorPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.ShadowMaterial({ opacity: 0.36 })
  );
  floorPlane.rotation.x = -Math.PI / 2;
  floorPlane.receiveShadow = true;
  scene.add(floorPlane);

  const meshGroup = new THREE.Group();
  const onionGroup = new THREE.Group();
  const trailGroup = new THREE.Group();
  const comGroup = new THREE.Group();
  const boneOverlayGroup = new THREE.Group();
  const ikTargetsGroup = new THREE.Group();
  const gizmoGroup = new THREE.Group();
  const axisGuideGroup = new THREE.Group();
  scene.add(meshGroup);
  scene.add(onionGroup);
  scene.add(trailGroup);
  scene.add(comGroup);
  scene.add(boneOverlayGroup);
  scene.add(ikTargetsGroup);
  scene.add(gizmoGroup);
  scene.add(axisGuideGroup);

  // 3D Infinite Axis Guide Line shown during Blender R/G + X/Y/Z axis locking (supports World & Local!)
  const axisGuideMat = new THREE.LineBasicMaterial({ color: 0xef4444, depthTest: false, transparent: true, opacity: 0.92 });
  const axisGuideGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-40, 0, 0), new THREE.Vector3(40, 0, 0)]);
  const axisGuideLine = new THREE.Line(axisGuideGeo, axisGuideMat);
  axisGuideLine.renderOrder = 1010;
  axisGuideLine.visible = false;
  axisGuideGroup.add(axisGuideLine);

  function showAxisGuide(origin, axisChar, customDirVec) {
    if (!axisChar || !/^[xyz]$/.test(axisChar)) {
      axisGuideLine.visible = false;
      return;
    }
    const colors = { x: 0xef4444, y: 0x22c55e, z: 0x3b82f6 };
    const unit = customDirVec
      ? customDirVec.clone().normalize().multiplyScalar(40)
      : new THREE.Vector3(axisChar === "x" ? 40 : 0, axisChar === "y" ? 40 : 0, axisChar === "z" ? 40 : 0);
    const posAttr = axisGuideLine.geometry.attributes.position;
    posAttr.setXYZ(0, origin.x - unit.x, origin.y - unit.y, origin.z - unit.z);
    posAttr.setXYZ(1, origin.x + unit.x, origin.y + unit.y, origin.z + unit.z);
    posAttr.needsUpdate = true;
    axisGuideMat.color.setHex(colors[axisChar]);
    axisGuideLine.visible = true;
  }

  // Build Eclipse / Roblox-Style 3-Axis Rotate Rings + Move Arrows with wide invisible hit zones & hover highlight
  const gizmoHandles = [];
  const gizmoVisualByKey = new Map(); // `${kind}:${axis}` -> [meshes]
  let hoveredGizmoKey = null;

  function setGizmoHover(key) {
    if (hoveredGizmoKey === key) return;
    hoveredGizmoKey = key;
    for (const [k, list] of gizmoVisualByKey.entries()) {
      const isHov = k === key;
      for (const m of list) {
        if (m.material) {
          m.material.color.setHex(isHov ? 0xfef08a : m.userData.baseColor);
          m.material.opacity = isHov ? 1.0 : m.userData.baseOpacity;
        }
      }
    }
    requestRender();
  }

  function buildGizmo() {
    while (gizmoGroup.children.length) gizmoGroup.remove(gizmoGroup.children[0]);
    gizmoHandles.length = 0;
    gizmoVisualByKey.clear();

    const axes = [
      { axis: "x", color: 0xef4444, rot: [0, Math.PI / 2, 0] },
      { axis: "y", color: 0x22c55e, rot: [Math.PI / 2, 0, 0] },
      { axis: "z", color: 0x3b82f6, rot: [0, 0, 0] }
    ];

    for (const a of axes) {
      const rotWrap = new THREE.Group();
      rotWrap.userData = { gizmoKind: "rotate", axis: a.axis };
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.96, 0.028, 12, 56),
        new THREE.MeshBasicMaterial({ color: a.color, depthTest: false, transparent: true, opacity: 0.9 })
      );
      ring.rotation.set(a.rot[0], a.rot[1], a.rot[2]);
      ring.renderOrder = 1005;
      ring.userData = { gizmoKind: "rotate", axis: a.axis, baseColor: a.color, baseOpacity: 0.9 };

      // Invisible thicker hit ring for effortless grabbing
      const hitRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.96, 0.095, 8, 28),
        new THREE.MeshBasicMaterial({ color: a.color, depthTest: false, transparent: true, opacity: 0.0, depthWrite: false })
      );
      hitRing.rotation.set(a.rot[0], a.rot[1], a.rot[2]);
      hitRing.renderOrder = 1004;
      hitRing.userData = { gizmoKind: "rotate", axis: a.axis };

      rotWrap.add(ring, hitRing);
      gizmoGroup.add(rotWrap);
      gizmoHandles.push(hitRing);
      gizmoVisualByKey.set(`rotate:${a.axis}`, [ring]);

      const arrowWrap = new THREE.Group();
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.024, 1.05, 8),
        new THREE.MeshBasicMaterial({ color: a.color, depthTest: false, transparent: true, opacity: 0.92 })
      );
      shaft.position.y = 0.525;
      shaft.renderOrder = 1005;
      shaft.userData = { gizmoKind: "move", axis: a.axis, baseColor: a.color, baseOpacity: 0.92 };

      const tip = new THREE.Mesh(
        new THREE.ConeGeometry(0.092, 0.26, 12),
        new THREE.MeshBasicMaterial({ color: a.color, depthTest: false, transparent: true, opacity: 0.96 })
      );
      tip.position.y = 1.15;
      tip.renderOrder = 1005;
      tip.userData = { gizmoKind: "move", axis: a.axis, baseColor: a.color, baseOpacity: 0.96 };

      const hitCyl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 1.32, 8),
        new THREE.MeshBasicMaterial({ color: a.color, depthTest: false, transparent: true, opacity: 0.0, depthWrite: false })
      );
      hitCyl.position.y = 0.66;
      hitCyl.renderOrder = 1004;
      hitCyl.userData = { gizmoKind: "move", axis: a.axis };

      arrowWrap.add(shaft, tip, hitCyl);
      if (a.axis === "x") arrowWrap.rotation.z = -Math.PI / 2;
      else if (a.axis === "z") arrowWrap.rotation.x = Math.PI / 2;
      arrowWrap.userData = { gizmoKind: "move", axis: a.axis };
      gizmoGroup.add(arrowWrap);
      gizmoHandles.push(hitCyl);
      gizmoVisualByKey.set(`move:${a.axis}`, [shaft, tip]);
    }
  }
  buildGizmo();

  function updateGizmoScaleOnly() {
    if (!gizmoGroup.visible) return;
    const dist = camera.position.distanceTo(gizmoGroup.position);
    gizmoGroup.scale.setScalar(clamp(dist * 0.115, 0.45, 2.2));
  }

  function updateGizmoVisibilityAndTransform(worldMats) {
    // If an IK target is selected in Pose Mode, attach Move Gizmo directly to the IK target!
    if (state.mode === "pose" && state.selectedIKChainId && state.ikTargets[state.selectedIKChainId]) {
      const t = state.ikTargets[state.selectedIKChainId];
      gizmoGroup.visible = true;
      for (const child of gizmoGroup.children) {
        child.visible = (child.userData && child.userData.gizmoKind === "move");
      }
      gizmoGroup.position.set(t[0], t[1], t[2]);
      gizmoGroup.quaternion.identity();
      updateGizmoScaleOnly();
      return;
    }

    if (!state.selectedBone) {
      gizmoGroup.visible = false;
      return;
    }
    const b = state.bones.find((x) => x.name === state.selectedBone);
    if (!b) {
      gizmoGroup.visible = false;
      return;
    }
    gizmoGroup.visible = true;
    const showKind = state.mode === "rig" ? "move" : state.gizmoMode;
    for (const child of gizmoGroup.children) {
      child.visible = (child.userData && child.userData.gizmoKind === showKind);
    }
    if (state.mode === "rig" || !worldMats || !worldMats.has(b.name)) {
      gizmoGroup.position.set(b.head[0], b.head[1], b.head[2]);
      gizmoGroup.quaternion.identity();
    } else {
      const m = worldMats.get(b.name);
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const scl = new THREE.Vector3();
      m.decompose(pos, quat, scl);
      gizmoGroup.position.copy(pos);
      if (state.gizmoSpace === "world") gizmoGroup.quaternion.identity();
      else gizmoGroup.quaternion.copy(quat);
    }
    updateGizmoScaleOnly();
  }

  // =========================================================================
  // Cascadeur-Style IK Targets, 1-Click Drag & Per-Limb Pinning Helpers
  // =========================================================================
  function isChainPinned(ch) {
    if (!ch) return false;
    return state.pinnedChains.has(ch.id) || (state.pinFeet && ch.isFoot);
  }

  function hasAnyPinnedChain() {
    return state.pinFeet || state.pinnedChains.size > 0;
  }

  function rebuildIKChains(resetTargets) {
    state.ikChains = RBX.getIKChainsForRig(state.bones);
    if (resetTargets) {
      state.ikTargets = {};
      state.selectedIKChainId = null;
      state.pinnedChains.clear();
    }
    syncIKTargetsFromCurrentPose(true);
    rebuildIKTargetMeshes();
    refreshIKPanelUI();
  }

  function syncIKTargetsFromCurrentPose(onlyMissing) {
    const world = RBX.computeBoneWorldTransforms(state.bones, state.livePose);
    const byName = new Map(state.bones.map((b) => [b.name, b]));
    for (const ch of state.ikChains) {
      if (onlyMissing === true && state.ikTargets[ch.id]) continue;
      if (onlyMissing === "unpinned" && isChainPinned(ch) && state.ikTargets[ch.id]) continue;
      if (ch.effector && world.has(ch.effector)) {
        state.ikTargets[ch.id] = [...world.get(ch.effector).pos];
      } else {
        const endBone = byName.get(ch.lower || ch.upper);
        const w = endBone ? world.get(endBone.name) : null;
        if (w && endBone) {
          const tipLocal = [endBone.tail[0] - endBone.head[0], endBone.tail[1] - endBone.head[1], endBone.tail[2] - endBone.head[2]];
          const m = w.rotMat;
          state.ikTargets[ch.id] = [
            r2(w.pos[0] + m[0]*tipLocal[0] + m[1]*tipLocal[1] + m[2]*tipLocal[2]),
            r2(w.pos[1] + m[3]*tipLocal[0] + m[4]*tipLocal[1] + m[5]*tipLocal[2]),
            r2(w.pos[2] + m[6]*tipLocal[0] + m[7]*tipLocal[1] + m[8]*tipLocal[2])
          ];
        } else {
          state.ikTargets[ch.id] = [...ch.defaultTarget];
        }
      }
    }
  }

  function rebuildIKTargetMeshes() {
    while (ikTargetsGroup.children.length) {
      const c = ikTargetsGroup.children[0];
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
      ikTargetsGroup.remove(c);
    }
    const sphereGeo = new THREE.OctahedronGeometry(0.24, 1);
    for (const ch of state.ikChains) {
      const isSel = ch.id === state.selectedIKChainId;
      const pinned = isChainPinned(ch);
      const col = pinned ? 0xef4444 : (isSel ? 0xfbbf24 : (ch.isFoot ? 0x38bdf8 : 0xf97316));
      const mat = new THREE.MeshBasicMaterial({
        color: col,
        wireframe: !isSel && !pinned,
        depthTest: false,
        transparent: true,
        opacity: (isSel || pinned) ? 0.96 : 0.78
      });
      const mesh = new THREE.Mesh(sphereGeo.clone(), mat);
      mesh.renderOrder = 1002;
      mesh.userData = { isIKTarget: true, chainId: ch.id, label: ch.label };
      const t = state.ikTargets[ch.id] || ch.defaultTarget;
      mesh.position.set(t[0], t[1], t[2]);
      ikTargetsGroup.add(mesh);
    }
    ikTargetsGroup.visible = (state.showIK || hasAnyPinnedChain()) && state.mode === "pose" && !state.playing;
  }

  function updateIKTargetMeshes() {
    ikTargetsGroup.visible = (state.showIK || hasAnyPinnedChain()) && state.mode === "pose" && !state.playing;
    for (const child of ikTargetsGroup.children) {
      const chId = child.userData.chainId;
      const ch = state.ikChains.find((c) => c.id === chId);
      if (!ch) continue;
      const t = state.ikTargets[chId] || ch.defaultTarget;
      child.position.set(t[0], t[1], t[2]);
      const isSel = chId === state.selectedIKChainId;
      const pinned = isChainPinned(ch);
      if (child.material) {
        child.material.color.setHex(pinned ? 0xef4444 : (isSel ? 0xfbbf24 : (ch.isFoot ? 0x38bdf8 : 0xf97316)));
        child.material.wireframe = !isSel && !pinned;
        child.material.opacity = (isSel || pinned) ? 0.96 : 0.78;
      }
      child.scale.setScalar(isSel ? 1.18 : (pinned ? 1.08 : 0.92));
    }
  }

  function solvePinnedFeetIK() {
    if (!hasAnyPinnedChain() || state.mode !== "pose") return;
    for (const ch of state.ikChains) {
      if (!isChainPinned(ch)) continue;
      const target = state.ikTargets[ch.id] || ch.defaultTarget;
      RBX.solveLimbIK(state.bones, state.livePose, ch, target);
    }
  }

  function bakeIKChainToKeyframes(chain) {
    if (!chain) return;
    if (chain.upper) insertKeyframe(chain.upper);
    if (chain.lower) insertKeyframe(chain.lower);
    if (chain.effector) insertKeyframe(chain.effector);
  }

  // =========================================================================
  // Skeletal Mesh, Faceted Procedural Shapes, GLB Texture Loader & Onion Skin
  // =========================================================================
  const partMeshMap = new Map(); // part.id -> Mesh
  let activeTextures = [];
  let activeBlobUrls = [];

  function disposeActiveTextures() {
    for (const tex of activeTextures) {
      try { tex.dispose(); } catch (_) {}
    }
    for (const url of activeBlobUrls) {
      try { URL.revokeObjectURL(url); } catch (_) {}
    }
    activeTextures = [];
    activeBlobUrls = [];
  }

  function createTextureFromData(texData, texCache) {
    if (!texData) return null;
    const cacheKey = texData.id || texData.dataUrl || "";
    if (cacheKey && texCache.has(cacheKey)) return texCache.get(cacheKey);

    let srcUrl = texData.dataUrl || null;
    if (!srcUrl && texData.bytes && texData.bytes.length) {
      const blob = new Blob([texData.bytes], { type: texData.mimeType || "image/png" });
      srcUrl = URL.createObjectURL(blob);
      activeBlobUrls.push(srcUrl);
    }
    if (!srcUrl) return null;

    const img = new Image();
    const tex = new THREE.Texture(img);
    tex.flipY = texData.flipY !== undefined ? Boolean(texData.flipY) : false;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.sRGBEncoding;
    img.onload = () => {
      tex.needsUpdate = true;
      requestRender();
    };
    img.src = srcUrl;
    activeTextures.push(tex);
    if (cacheKey) texCache.set(cacheKey, tex);
    return tex;
  }

  function buildBevelBoxGeometry(sx, sy, sz, bevelFrac) {
    const geo = new THREE.BoxGeometry(sx, sy, sz, 3, 3, 3);
    const pos = geo.attributes.position;
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const b = Math.min(hx, hy, hz) * (bevelFrac || 0.14);
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
      const onX = ax > hx - 1e-4, onY = ay > hy - 1e-4, onZ = az > hz - 1e-4;
      const edgeCount = (onX ? 1 : 0) + (onY ? 1 : 0) + (onZ ? 1 : 0);
      if (edgeCount >= 2) {
        const pull = edgeCount === 3 ? b * 0.92 : b * 0.65;
        if (onX) x = Math.sign(x) * Math.max(0.01, hx - pull);
        if (onY) y = Math.sign(y) * Math.max(0.01, hy - pull);
        if (onZ) z = Math.sign(z) * Math.max(0.01, hz - pull);
        pos.setXYZ(i, x, y, z);
      }
    }
    geo.computeVertexNormals();
    return geo;
  }

  function buildRoundedHeadGeometry(sx, sy, sz) {
    const geo = new THREE.BoxGeometry(sx, sy, sz, 4, 4, 4);
    const pos = geo.attributes.position;
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    for (let i = 0; i < pos.count; i++) {
      const nx = pos.getX(i) / Math.max(1e-4, hx);
      const ny = pos.getY(i) / Math.max(1e-4, hy);
      const nz = pos.getZ(i) / Math.max(1e-4, hz);
      // Superellipsoid blend for crisp authentic Roblox rounded head
      const r = Math.pow(Math.pow(Math.abs(nx), 4) + Math.pow(Math.abs(ny), 4) + Math.pow(Math.abs(nz), 4), 0.25);
      if (r > 1e-4) {
        const s = 1 / r;
        pos.setXYZ(i, nx * s * hx, ny * s * hy, nz * s * hz);
      }
    }
    geo.computeVertexNormals();
    return geo;
  }

  function buildWedgeGeometry(sx, sy, sz) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    // Roblox WedgePart: slopes from bottom-front (-hz, -hy) up to top-back (+hz, +hy)
    const verts = new Float32Array([
      // Bottom face
      -hx, -hy, -hz,   hx, -hy, -hz,   hx, -hy,  hz,
      -hx, -hy, -hz,   hx, -hy,  hz,  -hx, -hy,  hz,
      // Back face (+Z)
      -hx, -hy,  hz,   hx, -hy,  hz,   hx,  hy,  hz,
      -hx, -hy,  hz,   hx,  hy,  hz,  -hx,  hy,  hz,
      // Sloped front-top face
      -hx, -hy, -hz,  -hx,  hy,  hz,   hx,  hy,  hz,
      -hx, -hy, -hz,   hx,  hy,  hz,   hx, -hy, -hz,
      // Left triangle (-X)
      -hx, -hy, -hz,  -hx, -hy,  hz,  -hx,  hy,  hz,
      // Right triangle (+X)
       hx, -hy, -hz,   hx,  hy,  hz,   hx, -hy,  hz
    ]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
    geo.computeVertexNormals();
    return geo;
  }

  function buildLoftGeometry(p) {
    const stationsRaw = Array.isArray(p.loftStations) ? p.loftStations : [];
    const sides = Math.max(5, Math.round(Number(p.loftSides) || 8));
    if (stationsRaw.length >= 2 && GEO && typeof GEO.smoothLoft === "function") {
      try {
        const rings = stationsRaw.map((st) => {
          const pts = [];
          for (let i = 0; i < sides; i++) {
            const ang = (i / sides) * Math.PI * 2 + Math.PI / sides;
            pts.push([
              Math.cos(ang) * (st.rx || 0.5),
              (st.y || 0) + Math.sin(ang) * (st.ry || 0.5),
              st.z || 0
            ]);
          }
          return pts;
        });
        const g = GEO.smoothLoft(rings, {
          closedU: false,
          closedV: true,
          capStart: true,
          capEnd: true,
          radialSamples: sides,
          longitudinalSamples: Math.max(stationsRaw.length * 2, 10),
          creaseAngle: 12
        });
        if (g && g.attributes && g.attributes.position && g.attributes.position.count >= 9) {
          g.computeVertexNormals();
          return g;
        }
      } catch (err) {
        console.warn("AnimStudio smoothLoft fallback:", err);
      }
    }
    const sz = p.size || [1, 1, 1];
    return buildBevelBoxGeometry(sz[0], sz[1], sz[2], 0.16);
  }

  function buildSweepGeometry(p) {
    const path = Array.isArray(p.sweepPath) ? p.sweepPath : [];
    if (path.length >= 2 && GEO && typeof GEO.sweep === "function") {
      try {
        const sides = Math.max(4, Math.round(Number(p.sweepSides) || 5));
        const rStart = Math.max(0.02, Number(p.sweepRStart) || 0.16);
        const rEnd = Math.max(0.006, Number(p.sweepREnd) || 0.02);
        const prof = [];
        for (let i = 0; i < sides; i++) {
          const ang = (i / sides) * Math.PI * 2;
          prof.push([Math.cos(ang) * rStart, Math.sin(ang) * rStart]);
        }
        const g = GEO.sweep(prof, path, {
          tubularSegments: 10,
          scaleStart: 1.0,
          scaleEnd: Math.max(0.04, rEnd / rStart),
          capStart: true,
          capEnd: true
        });
        if (g && g.attributes && g.attributes.position && g.attributes.position.count >= 9) {
          g.computeVertexNormals();
          return g;
        }
      } catch (err) {
        console.warn("AnimStudio sweep fallback:", err);
      }
    }
    const sz = p.size || [0.3, 1, 0.3];
    return new THREE.ConeGeometry(sz[0] * 0.5, sz[1], 5);
  }

  function buildPolyFanGeometry(p) {
    const verts = Array.isArray(p.verts) ? p.verts : [];
    const faces = Array.isArray(p.faces) ? p.faces : [];
    const out = [];
    for (const f of faces) {
      const a = verts[f[0]], b = verts[f[1]], c = verts[f[2]];
      if (!a || !b || !c) continue;
      out.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(out), 3));
    geo.computeVertexNormals();
    return geo;
  }

  function buildPartGeometry(p) {
    const sz = p.size || [1, 1, 1];
    if (p.shape === "customMesh" && p.localVerts && p.localVerts.length >= 9) {
      const geo = new THREE.BufferGeometry();
      const verts = p.perVertexSkin && p.bindWorldVerts
        ? new Float32Array(p.bindWorldVerts)
        : new Float32Array(p.localVerts);
      geo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
      if (p.uvs && p.uvs.length === (verts.length / 3) * 2) {
        geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(p.uvs), 2));
      }
      geo.computeVertexNormals();
      return geo;
    }
    if (p.shape === "loft") return buildLoftGeometry(p);
    if (p.shape === "sweep") return buildSweepGeometry(p);
    if (p.shape === "polyFan") return buildPolyFanGeometry(p);
    if (p.shape === "bevelBox") return buildBevelBoxGeometry(sz[0], sz[1], sz[2], 0.16);
    if (p.shape === "roundedBox") return buildRoundedHeadGeometry(sz[0], sz[1], sz[2]);
    if (p.shape === "wedge") return buildWedgeGeometry(sz[0], sz[1], sz[2]);
    if (p.shape === "taper") {
      const sides = Math.max(4, Math.round(Number(p.sides) || 6));
      const topScale = p.topScale !== undefined ? Number(p.topScale) : 0.72;
      const geo = new THREE.CylinderGeometry(0.5 * topScale, 0.5, 1.0, sides);
      geo.scale(sz[0], sz[1], sz[2]);
      geo.computeVertexNormals();
      return geo;
    }
    if (p.shape === "pyramid") {
      const sides = Math.max(4, Math.round(Number(p.sides) || 4));
      const geo = new THREE.ConeGeometry(0.62, 1.0, sides);
      if (sides === 4) geo.rotateY(Math.PI / 4);
      geo.scale(sz[0], sz[1], sz[2]);
      geo.computeVertexNormals();
      return geo;
    }
    if (p.shape === "octa") {
      const geo = new THREE.OctahedronGeometry(0.5, 0);
      geo.scale(sz[0], sz[1], sz[2]);
      geo.computeVertexNormals();
      return geo;
    }
    if (p.shape === "cylinder") {
      const geo = new THREE.CylinderGeometry(0.5, 0.5, 1.0, 12);
      geo.scale(sz[0], sz[1], sz[2]);
      return geo;
    }
    if (p.shape === "sphere") {
      const geo = new THREE.SphereGeometry(0.5, 16, 12);
      geo.scale(sz[0], sz[1], sz[2]);
      return geo;
    }
    return new THREE.BoxGeometry(sz[0], sz[1], sz[2]);
  }

  function clearOnionGroup() {
    while (onionGroup.children.length) {
      const c = onionGroup.children[0];
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
      onionGroup.remove(c);
    }
  }

  function updateOnionSkins() {
    clearOnionGroup();
    if (!state.showOnion || state.mode !== "pose" || state.playing) return;
    const allFrames = new Set();
    for (const k of Object.keys(state.tracks)) {
      for (const kf of (state.tracks[k] || [])) allFrames.add(Math.round(kf.frame));
    }
    const sorted = Array.from(allFrames).sort((a, b) => a - b);
    const curF = Math.round(state.currentFrame);
    const prevF = sorted.filter((f) => f < curF).pop();
    const nextF = sorted.find((f) => f > curF);
    const ghosts = [];
    if (prevF !== undefined) ghosts.push({ frame: prevF, color: 0x38bdf8 });
    if (nextF !== undefined) ghosts.push({ frame: nextF, color: 0x34d399 });
    if (!ghosts.length) return;

    const euler = new THREE.Euler();
    const qBind = new THREE.Quaternion();
    const pBind = new THREE.Vector3();
    const s1 = new THREE.Vector3(1, 1, 1);
    const mat = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();

    for (const g of ghosts) {
      const poseMap = RBX.evaluateTracksAtFrame(state.bones, state.tracks, g.frame);
      const wMats = computeWorldMatrices(poseMap);
      const deltas = new Map();
      for (const b of state.bones) {
        const w = wMats.get(b.name);
        deltas.set(b.name, w.clone().multiply(new THREE.Matrix4().makeTranslation(-b.head[0], -b.head[1], -b.head[2])));
      }
      const gMat = new THREE.MeshBasicMaterial({
        color: g.color,
        transparent: true,
        opacity: 0.16,
        wireframe: false,
        depthWrite: false
      });
      for (const p of state.parts) {
        if ((p.opacity !== undefined && p.opacity < 0.25) || p.perVertexSkin) continue;
        const srcMesh = partMeshMap.get(p.id);
        if (!srcMesh || !srcMesh.geometry) continue;
        const ghost = new THREE.Mesh(srcMesh.geometry.clone(), gMat.clone());
        const rotDeg = Array.isArray(p.rot) ? p.rot : [0, 0, 0];
        euler.set(rotDeg[0] * DEG2RAD, rotDeg[1] * DEG2RAD, rotDeg[2] * DEG2RAD, "XYZ");
        qBind.setFromEuler(euler);
        pBind.set(p.pos[0], p.pos[1], p.pos[2]);
        const bindMat = new THREE.Matrix4().compose(pBind, qBind, s1);
        const delta = p.bone ? deltas.get(p.bone) : null;
        if (delta) {
          mat.copy(delta).multiply(bindMat);
          mat.decompose(pos, quat, scl);
          ghost.position.copy(pos);
          ghost.quaternion.copy(quat);
        } else {
          ghost.position.copy(pBind);
          ghost.quaternion.copy(qBind);
        }
        onionGroup.add(ghost);
      }
    }
  }

  function rebuildSceneMeshesAndBones() {
    while (meshGroup.children.length) {
      const c = meshGroup.children[0];
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
      meshGroup.remove(c);
    }
    partMeshMap.clear();
    disposeActiveTextures();
    clearOnionGroup();

    const texCache = new Map();

    for (const p of state.parts) {
      const geo = buildPartGeometry(p);
      const opacity = p.opacity !== undefined ? Number(p.opacity) : 1;
      const texMap = p.textureData ? createTextureFromData(p.textureData, texCache) : null;
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(p.color || (texMap ? "#ffffff" : "#94a3b8")),
        map: texMap || null,
        roughness: p.roughness !== undefined ? Number(p.roughness) : 0.48,
        metalness: p.metalness !== undefined ? Number(p.metalness) : 0.08,
        emissive: p.emissive ? new THREE.Color(p.emissive) : new THREE.Color(0x000000),
        emissiveIntensity: p.emissive ? 0.85 : 0.0,
        flatShading: Boolean(p.flatShading),
        transparent: opacity < 0.99,
        opacity,
        side: (p.shape === "customMesh" || p.doubleSided) ? THREE.DoubleSide : THREE.FrontSide
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = p.name;
      mesh.castShadow = opacity >= 0.5;
      mesh.receiveShadow = true;
      if (p.perVertexSkin && p.bindWorldVerts) {
        mesh.position.set(0, 0, 0);
        if (IMP && state.bones.length) {
          p._skinWeights = IMP.computeVertexSkinWeights(p.bindWorldVerts, state.bones);
        }
      } else {
        mesh.position.set(p.pos[0], p.pos[1], p.pos[2]);
      }
      mesh.userData = { partId: p.id, boneName: p.bone, baseEmissive: p.emissive || null };
      meshGroup.add(mesh);
      partMeshMap.set(p.id, mesh);
    }

    rebuildBoneOverlay();
    rebuildIKChains(true);
    applyCurrentPoseToScene();
  }

  function rebuildBoneOverlay() {
    while (boneOverlayGroup.children.length) {
      const c = boneOverlayGroup.children[0];
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
      boneOverlayGroup.remove(c);
    }

    const jointGeo = new THREE.SphereGeometry(0.075, 10, 8);
    const octaGeo = new THREE.OctahedronGeometry(0.078, 0);
    const posAttr = octaGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const y = posAttr.getY(i);
      if (y > 0.04) posAttr.setY(i, 1.0);
      else if (y < -0.04) posAttr.setY(i, 0.0);
      else posAttr.setY(i, 0.2);
    }
    octaGeo.computeVertexNormals();

    for (const b of state.bones) {
      const isSel = b.name === state.selectedBone;
      const col = isSel ? 0xfbbf24 : (b.parent === null ? 0xa78bfa : 0x38bdf8);

      const joint = new THREE.Mesh(
        jointGeo.clone(),
        new THREE.MeshBasicMaterial({ color: isSel ? 0xfef08a : col, depthTest: false, transparent: true, opacity: isSel ? 0.95 : 0.65 })
      );
      joint.renderOrder = 999;
      joint.userData = { isBoneHelper: true, partRole: "joint", boneName: b.name };

      const shaft = new THREE.Mesh(
        octaGeo.clone(),
        new THREE.MeshBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: isSel ? 0.78 : 0.28 })
      );
      shaft.renderOrder = 998;
      shaft.userData = { isBoneHelper: true, partRole: "shaft", boneName: b.name };

      boneOverlayGroup.add(joint, shaft);
    }
    boneOverlayGroup.visible = state.showBones;
  }

  function computeWorldMatrices(poseMap) {
    const boneByName = new Map(state.bones.map((b) => [b.name, b]));
    const worldMats = new Map();
    const euler = new THREE.Euler();
    const quat = new THREE.Quaternion();
    const vec = new THREE.Vector3();
    const scale1 = new THREE.Vector3(1, 1, 1);

    function solve(b) {
      if (worldMats.has(b.name)) return worldMats.get(b.name);
      const p = (poseMap && poseMap[b.name]) || { rot: [0, 0, 0], pos: [0, 0, 0] };
      const rot = p.rot || [0, 0, 0];
      const off = p.pos || [0, 0, 0];

      let parentMat = null;
      let px = 0, py = 0, pz = 0;
      if (b.parent && boneByName.has(b.parent)) {
        const pb = boneByName.get(b.parent);
        parentMat = solve(pb);
        px = pb.head[0]; py = pb.head[1]; pz = pb.head[2];
      }

      vec.set(
        (b.head[0] - px) + (Number(off[0]) || 0),
        (b.head[1] - py) + (Number(off[1]) || 0),
        (b.head[2] - pz) + (Number(off[2]) || 0)
      );
      euler.set((Number(rot[0]) || 0) * DEG2RAD, (Number(rot[1]) || 0) * DEG2RAD, (Number(rot[2]) || 0) * DEG2RAD, "XYZ");
      quat.setFromEuler(euler);

      const localMat = new THREE.Matrix4().compose(vec, quat, scale1);
      const out = parentMat ? parentMat.clone().multiply(localMat) : localMat;
      worldMats.set(b.name, out);
      return out;
    }

    for (const b of state.bones) solve(b);
    return worldMats;
  }

  function applyCurrentPoseToScene() {
    const poseMap = state.mode === "rig" ? {} : state.livePose;
    const worldMats = computeWorldMatrices(poseMap);

    const deltas = new Map();
    const deltaList = new Array(state.bones.length);
    for (let bi = 0; bi < state.bones.length; bi++) {
      const b = state.bones[bi];
      const wAnim = worldMats.get(b.name);
      const invBind = new THREE.Matrix4().makeTranslation(-b.head[0], -b.head[1], -b.head[2]);
      const d = wAnim.clone().multiply(invBind);
      deltas.set(b.name, d);
      deltaList[bi] = d.elements;
    }

    const mat = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    const bindEuler = new THREE.Euler();
    const bindQuat = new THREE.Quaternion();
    const bindPos = new THREE.Vector3();
    const bindScale = new THREE.Vector3(1, 1, 1);

    for (const p of state.parts) {
      const mesh = partMeshMap.get(p.id);
      if (!mesh) continue;
      mesh.userData.boneName = p.bone;

      // Per-vertex smooth skinning for single-piece imported .OBJ/.GLB meshes!
      if (p.perVertexSkin && p.bindWorldVerts && p._skinWeights && mesh.geometry) {
        const sw = p._skinWeights;
        const src = p.bindWorldVerts;
        const posAttr = mesh.geometry.attributes.position;
        const dst = posAttr.array;
        const vCount = sw.bIdx0.length;

        for (let v = 0; v < vCount; v++) {
          const vx = src[v * 3], vy = src[v * 3 + 1], vz = src[v * 3 + 2];
          const m0 = deltaList[sw.bIdx0[v]];
          const m1 = deltaList[sw.bIdx1[v]];
          const wt0 = sw.w0[v], wt1 = sw.w1[v];

          const x0 = m0[0]*vx + m0[4]*vy + m0[8]*vz + m0[12];
          const y0 = m0[1]*vx + m0[5]*vy + m0[9]*vz + m0[13];
          const z0 = m0[2]*vx + m0[6]*vy + m0[10]*vz + m0[14];

          if (wt1 > 1e-4 && m1) {
            const x1 = m1[0]*vx + m1[4]*vy + m1[8]*vz + m1[12];
            const y1 = m1[1]*vx + m1[5]*vy + m1[9]*vz + m1[13];
            const z1 = m1[2]*vx + m1[6]*vy + m1[10]*vz + m1[14];
            dst[v * 3]     = x0 * wt0 + x1 * wt1;
            dst[v * 3 + 1] = y0 * wt0 + y1 * wt1;
            dst[v * 3 + 2] = z0 * wt0 + z1 * wt1;
          } else {
            dst[v * 3] = x0; dst[v * 3 + 1] = y0; dst[v * 3 + 2] = z0;
          }
        }
        posAttr.needsUpdate = true;
        mesh.geometry.computeVertexNormals();
      } else {
        const rotDeg = Array.isArray(p.rot) ? p.rot : [0, 0, 0];
        bindPos.set(p.pos[0], p.pos[1], p.pos[2]);
        bindEuler.set((Number(rotDeg[0]) || 0) * DEG2RAD, (Number(rotDeg[1]) || 0) * DEG2RAD, (Number(rotDeg[2]) || 0) * DEG2RAD, "XYZ");
        bindQuat.setFromEuler(bindEuler);
        const bindMat = new THREE.Matrix4().compose(bindPos, bindQuat, bindScale);

        const delta = p.bone ? deltas.get(p.bone) : null;
        if (delta) {
          mat.copy(delta).multiply(bindMat);
          mat.decompose(pos, quat, scl);
          mesh.position.copy(pos);
          mesh.quaternion.copy(quat);
        } else {
          mesh.position.copy(bindPos);
          mesh.quaternion.copy(bindQuat);
        }
      }

      if (mesh.material && mesh.material.emissive) {
        const baseEm = mesh.userData.baseEmissive;
        const highlight = p.bone && p.bone === state.selectedBone && !state.selectedIKChainId && !state.playing;
        if (baseEm) {
          mesh.material.emissive.set(baseEm);
          mesh.material.emissiveIntensity = 0.85;
        } else if (highlight) {
          mesh.material.emissive.setHex(state.mode === "rig" ? 0x523b08 : 0x172554);
          mesh.material.emissiveIntensity = state.mode === "rig" ? 0.65 : 0.4;
        } else {
          mesh.material.emissive.setHex(0x000000);
          mesh.material.emissiveIntensity = 0;
        }
      }
    }

    // Update octahedral bone overlay
    const boneByName = new Map(state.bones.map((b) => [b.name, b]));
    const up = new THREE.Vector3(0, 1, 0);
    const hVec = new THREE.Vector3();
    const tVec = new THREE.Vector3();
    const dir = new THREE.Vector3();

    for (const child of boneOverlayGroup.children) {
      const bName = child.userData.boneName;
      const b = boneByName.get(bName);
      if (!b) continue;
      const isSel = b.name === state.selectedBone && !state.selectedIKChainId;
      const col = isSel ? 0xfbbf24 : (b.parent === null ? 0xa78bfa : 0x38bdf8);
      if (child.material) {
        child.material.color.setHex(child.userData.partRole === "joint" && isSel ? 0xfef08a : col);
        if (child.userData.partRole === "shaft") child.material.opacity = isSel ? 0.78 : 0.28;
        else child.material.opacity = isSel ? 0.96 : 0.65;
      }

      const wMat = worldMats.get(b.name);
      if (wMat) {
        hVec.set(0, 0, 0).applyMatrix4(wMat);
        tVec.set(b.tail[0] - b.head[0], b.tail[1] - b.head[1], b.tail[2] - b.head[2]).applyMatrix4(wMat);
      } else {
        hVec.set(b.head[0], b.head[1], b.head[2]);
        tVec.set(b.tail[0], b.tail[1], b.tail[2]);
      }

      if (child.userData.partRole === "joint") {
        child.position.copy(hVec);
      } else {
        dir.subVectors(tVec, hVec);
        const len = dir.length();
        child.position.copy(hVec);
        if (len > 1e-4) {
          child.visible = true;
          dir.normalize();
          child.quaternion.setFromUnitVectors(up, dir);
          const thick = clamp(len * 0.65, 0.4, 1.25);
          child.scale.set(thick, len, thick);
        } else {
          child.visible = false;
        }
      }
    }

    boneOverlayGroup.visible = state.showBones;
    updateIKTargetMeshes();
    updateGizmoVisibilityAndTransform(worldMats);
    updateOnionSkins();
    updateMotionTrails();
    updateCenterOfMass(worldMats);
    requestRender();
  }

  function clearGroupMeshes(grp) {
    while (grp.children.length) {
      const c = grp.children[0];
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
      grp.remove(c);
    }
  }

  // 3D Motion Path / Arc Trail (Blender + Cascadeur: Past=Coral Red, Future=Emerald Green, Keyframe Beads)
  function updateMotionTrails() {
    clearGroupMeshes(trailGroup);
    if (!state.showTrails || state.mode !== "pose" || state.playing) return;
    let boneName = state.selectedBone;
    if (state.selectedIKChainId) {
      const ch = state.ikChains.find((c) => c.id === state.selectedIKChainId);
      if (ch) boneName = ch.effector || ch.lower || ch.upper;
    }
    const bone = state.bones.find((b) => b.name === boneName);
    if (!bone) return;

    const totalF = Math.max(1, Math.round(state.totalFrames));
    const curF = state.currentFrame;
    const step = totalF > 60 ? 2 : 1;
    const tipLocal = new THREE.Vector3(bone.tail[0] - bone.head[0], bone.tail[1] - bone.head[1], bone.tail[2] - bone.head[2]);
    const useTip = tipLocal.lengthSq() > 0.01;

    const kfSet = new Set();
    for (const k of Object.keys(state.tracks)) {
      for (const kf of (state.tracks[k] || [])) kfSet.add(Math.round(kf.frame));
    }

    const pts = [];
    const cols = [];
    const kfPts = [];
    const colPast = new THREE.Color(0xf87171);
    const colFuture = new THREE.Color(0x34d399);
    const tmpP = new THREE.Vector3();

    for (let f = 0; f <= totalF; f += step) {
      const pm = RBX.evaluateTracksAtFrame(state.bones, state.tracks, f);
      const wm = computeWorldMatrices(pm);
      const m = wm.get(bone.name);
      if (!m) continue;
      if (useTip) tmpP.copy(tipLocal).applyMatrix4(m);
      else tmpP.set(0, 0, 0).applyMatrix4(m);
      pts.push(tmpP.x, tmpP.y, tmpP.z);
      const c = f <= curF ? colPast : colFuture;
      cols.push(c.r, c.g, c.b);
      if (kfSet.has(f)) kfPts.push(tmpP.clone());
    }

    if (pts.length >= 6) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
      const mat = new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.88 });
      const line = new THREE.Line(geo, mat);
      line.renderOrder = 995;
      trailGroup.add(line);
    }

    if (kfPts.length > 0) {
      const beadGeo = new THREE.OctahedronGeometry(0.085, 0);
      const beadMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, depthTest: false, transparent: true, opacity: 0.95 });
      for (const kp of kfPts) {
        const m = new THREE.Mesh(beadGeo.clone(), beadMat.clone());
        m.position.copy(kp);
        m.renderOrder = 996;
        trailGroup.add(m);
      }
      beadGeo.dispose();
      beadMat.dispose();
    }
  }

  // Cascadeur Center-of-Mass (CoM) Crosshair + Ground Plumb Line (instant balance feedback!)
  function updateCenterOfMass(worldMats) {
    clearGroupMeshes(comGroup);
    if (!state.showCoM || !state.bones.length) return;
    let sumX = 0, sumY = 0, sumZ = 0, totalW = 0;
    const p = new THREE.Vector3();
    for (const b of state.bones) {
      const m = worldMats.get(b.name);
      if (!m) continue;
      p.set(
        (b.tail[0] - b.head[0]) * 0.5,
        (b.tail[1] - b.head[1]) * 0.5,
        (b.tail[2] - b.head[2]) * 0.5
      ).applyMatrix4(m);
      const w = (b.role === "torso" || b.role === "pelvis" || b.role === "root") ? 3.5 : (b.role === "head" ? 1.6 : 1.0);
      sumX += p.x * w; sumY += p.y * w; sumZ += p.z * w;
      totalW += w;
    }
    if (totalW <= 0) return;
    const cx = sumX / totalW, cy = sumY / totalW, cz = sumZ / totalW;

    const comMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, depthTest: false, transparent: true, opacity: 0.95 });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 1), comMat);
    core.position.set(cx, cy, cz);
    core.renderOrder = 1003;
    comGroup.add(core);

    const dropGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(cx, cy, cz), new THREE.Vector3(cx, 0.02, cz)]);
    const dropLine = new THREE.Line(dropGeo, new THREE.LineBasicMaterial({ color: 0x38bdf8, depthTest: false, transparent: true, opacity: 0.72 }));
    dropLine.renderOrder = 1002;
    comGroup.add(dropLine);

    const groundRing = new THREE.Mesh(
      new THREE.RingGeometry(0.22, 0.30, 24),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: 0.85 })
    );
    groundRing.rotation.x = -Math.PI / 2;
    groundRing.position.set(cx, 0.03, cz);
    groundRing.renderOrder = 1002;
    comGroup.add(groundRing);
  }

  // =========================================================================
  // Rig, Pose, Import (.OBJ / Textured .GLB) & Keyframe Operations
  // =========================================================================
  function loadTemplate(kind, withDefaultPreset) {
    const tpl = RBX.getRigTemplate(kind);
    state.rigType = tpl.rigType;
    state.rigName = tpl.name;
    state.bones = tpl.bones.map((b) => ({ ...b, head: [...b.head], tail: [...b.tail] }));
    state.parts = tpl.parts.map((p) => ({
      ...p,
      pos: [...p.pos],
      rot: Array.isArray(p.rot) ? [...p.rot] : [0, 0, 0],
      size: [...p.size]
    }));
    state.tracks = withDefaultPreset ? RBX.generatePresetTracks(state.bones, withDefaultPreset, state.totalFrames) : {};
    state.currentFrame = 0;
    state.selectedIKChainId = null;
    state.selectedBone = state.bones[1]?.name || state.bones[0]?.name || null;
    clearUndoHistory();
    $("#clip-rigname").value = state.rigName;
    syncPoseFromTimeline();
    rebuildSceneMeshesAndBones();
    frameModel();
    refreshAllUI();
  }

  function runAutoRig(kind, skipUndo) {
    if (!state.parts.length) {
      toast("No mesh parts to auto-rig", "err");
      return;
    }
    if (!skipUndo) pushUndo("Auto-Rig");
    // Preserve custom geometry, UVs, embedded GLB textures, and stylized shape metadata across autoRigParts
    const metaById = new Map();
    for (const p of state.parts) {
      metaById.set(p.id, {
        shape: p.shape,
        rot: Array.isArray(p.rot) ? [...p.rot] : [0, 0, 0],
        topScale: p.topScale,
        sides: p.sides,
        roughness: p.roughness,
        metalness: p.metalness,
        doubleSided: p.doubleSided,
        emissive: p.emissive,
        flatShading: p.flatShading,
        localVerts: p.localVerts,
        bindWorldVerts: p.bindWorldVerts,
        uvs: p.uvs,
        textureData: p.textureData,
        perVertexSkin: p.perVertexSkin
      });
    }
    const res = RBX.autoRigParts(state.parts, kind || "auto");
    for (const p of res.parts) {
      const saved = metaById.get(p.id);
      if (saved) Object.assign(p, saved);
    }
    state.rigType = res.rigType;
    state.bones = res.bones;
    state.parts = res.parts;
    state.tracks = {};
    state.currentFrame = 0;
    state.selectedIKChainId = null;
    state.selectedBone = state.bones[1]?.name || state.bones[0]?.name || null;
    syncPoseFromTimeline();
    rebuildSceneMeshesAndBones();
    refreshAllUI();
    toast(`Auto-Rig applied (${res.rigType}: ${res.bones.length} bones, ${res.parts.length} meshes bound)`, "ok");
  }

  async function importModelFile(file) {
    if (!file || !IMP) return;
    const lower = file.name.toLowerCase();
    const baseName = file.name.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_-]/g, "_") || "ImportedModel";

    try {
      let rawMeshes = [];
      if (lower.endsWith(".obj")) {
        const text = await file.text();
        rawMeshes = IMP.parseOBJ(text, baseName);
      } else if (lower.endsWith(".glb")) {
        const buf = await file.arrayBuffer();
        rawMeshes = IMP.parseGLB(buf, baseName);
      } else {
        toast("Unsupported file type — please choose a .OBJ or .GLB model", "err");
        return;
      }

      if (!rawMeshes.length) {
        toast("No triangle meshes found inside " + file.name, "err");
        return;
      }

      const normParts = IMP.normalizeAndBuildParts(rawMeshes, 5.4);
      state.parts = normParts;
      state.rigName = baseName;
      clearUndoHistory();
      $("#clip-rigname").value = state.rigName;
      runAutoRig($("#autorig-kind").value || "auto", true);
      frameModel();
      const texCount = normParts.filter((p) => p.textureData).length;
      const texNote = texCount > 0 ? ` + ${texCount} embedded texture${texCount > 1 ? "s" : ""}` : "";
      const skinNote = normParts.some((p) => p.perVertexSkin) ? " + smooth skinning" : "";
      toast(`Imported ${file.name} (${normParts.length} mesh${normParts.length > 1 ? "es" : ""}${texNote}${skinNote})`, "ok");
    } catch (err) {
      toast("Import failed: " + (err && err.message ? err.message : String(err)), "err");
    }
  }

  function syncPoseFromTimeline() {
    state.livePose = RBX.evaluateTracksAtFrame(state.bones, state.tracks, state.currentFrame);
    if (state.pinFeet) {
      solvePinnedFeetIK();
    }
  }

  function getBonePose(boneName) {
    if (!state.livePose[boneName]) {
      state.livePose[boneName] = { rot: [0, 0, 0], pos: [0, 0, 0] };
    }
    return state.livePose[boneName];
  }

  function insertKeyframe(boneName, frameOverride) {
    const bName = boneName || state.selectedBone;
    if (!bName) return;
    const f = clamp(Math.round(frameOverride !== undefined ? frameOverride : state.currentFrame), 0, state.totalFrames);
    const p = getBonePose(bName);
    const style = $("#pose-easing-style")?.value || "Cubic";
    const dir = $("#pose-easing-dir")?.value || "InOut";

    if (!state.tracks[bName]) state.tracks[bName] = [];
    const list = state.tracks[bName];
    const existing = list.find((k) => Math.round(k.frame) === f);
    if (existing) {
      existing.rot = [r2(p.rot[0]), r2(p.rot[1]), r2(p.rot[2])];
      existing.pos = [r2(p.pos[0]), r2(p.pos[1]), r2(p.pos[2])];
      existing.easingStyle = style;
      existing.easingDir = dir;
    } else {
      list.push({
        frame: f,
        rot: [r2(p.rot[0]), r2(p.rot[1]), r2(p.rot[2])],
        pos: [r2(p.pos[0]), r2(p.pos[1]), r2(p.pos[2])],
        easingStyle: style,
        easingDir: dir
      });
      list.sort((a, b) => a.frame - b.frame);
    }
    refreshTimelineUI();
    refreshBoneTree();
  }

  function deleteKeyframe(boneName, frameOverride) {
    const bName = boneName || state.selectedBone;
    if (!bName || !Array.isArray(state.tracks[bName])) return;
    const f = Math.round(frameOverride !== undefined ? frameOverride : state.currentFrame);
    const before = state.tracks[bName].length;
    state.tracks[bName] = state.tracks[bName].filter((k) => Math.round(k.frame) !== f);
    if (state.tracks[bName].length !== before) {
      syncPoseFromTimeline();
      applyCurrentPoseToScene();
      refreshAllUI();
      toast(`Deleted keyframe on ${bName} at frame ${f}`);
    }
  }

  function setFrame(nextFrame) {
    state.currentFrame = clamp(Number(nextFrame) || 0, 0, state.totalFrames);
    syncPoseFromTimeline();
    if (!state.pinFeet && !state.selectedIKChainId) {
      syncIKTargetsFromCurrentPose(false);
    }
    applyCurrentPoseToScene();
    refreshInspectorPose();
    refreshPlayheadAndReadout();
    refreshBoneTree();
    if (state.timelineView === "curves") drawCurveEditor();
  }

  function selectBone(boneName) {
    state.selectedIKChainId = null;
    state.selectedBone = boneName;
    applyCurrentPoseToScene();
    refreshAllUI();
  }

  function selectIKChain(chainId) {
    state.selectedIKChainId = chainId;
    state.showIK = true;
    $("#btn-toggle-ik")?.classList.add("active");
    if ($("#chk-ik-handles")) $("#chk-ik-handles").checked = true;
    const ch = state.ikChains.find((c) => c.id === chainId);
    if (ch) {
      state.selectedBone = ch.upper;
    }
    applyCurrentPoseToScene();
    refreshAllUI();
  }

  function addChildBone() {
    const parent = state.bones.find((b) => b.name === state.selectedBone) || state.bones[0] || null;
    const baseName = parent ? `${parent.name}_Child` : "Bone";
    let name = baseName;
    let i = 1;
    while (state.bones.some((b) => b.name === name)) name = `${baseName}_${i++}`;
    const head = parent ? [...parent.tail] : [0, 2, 0];
    const tail = [r2(head[0]), r2(head[1] + 0.9), r2(head[2])];
    state.bones.push({ name, parent: parent ? parent.name : null, head, tail, role: "custom" });
    state.selectedBone = name;
    state.selectedIKChainId = null;
    syncPoseFromTimeline();
    rebuildBoneOverlay();
    applyCurrentPoseToScene();
    refreshAllUI();
    toast(`Added bone "${name}" under ${parent ? parent.name : "Root"}`, "ok");
  }

  function deleteSelectedBone() {
    if (!state.selectedBone) return;
    const target = state.bones.find((b) => b.name === state.selectedBone);
    if (!target || target.parent === null) {
      toast("Cannot delete the Root bone", "err");
      return;
    }
    const fallbackParent = target.parent;
    for (const b of state.bones) {
      if (b.parent === target.name) b.parent = fallbackParent;
    }
    for (const p of state.parts) {
      if (p.bone === target.name) p.bone = fallbackParent;
    }
    delete state.tracks[target.name];
    state.bones = state.bones.filter((b) => b.name !== target.name);
    state.selectedBone = fallbackParent;
    state.selectedIKChainId = null;
    syncPoseFromTimeline();
    rebuildBoneOverlay();
    rebuildIKChains(true);
    applyCurrentPoseToScene();
    refreshAllUI();
    toast(`Deleted bone "${target.name}"`);
  }

  function autoBindPartsToCurrentBones() {
    const candidates = state.bones.filter((b) => b.parent !== null);
    const pool = candidates.length ? candidates : state.bones;
    for (const p of state.parts) {
      if (p.name === "HumanoidRootPart" && state.bones[0]) {
        p.bone = state.bones[0].name;
        continue;
      }
      let best = pool[0]?.name || "";
      let bestD = Infinity;
      for (const b of pool) {
        const mx = (b.head[0] + b.tail[0]) * 0.5;
        const my = (b.head[1] + b.tail[1]) * 0.5;
        const mz = (b.head[2] + b.tail[2]) * 0.5;
        const dx = p.pos[0] - mx, dy = p.pos[1] - my, dz = p.pos[2] - mz;
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bestD) { bestD = d; best = b.name; }
      }
      p.bone = best;
    }
    applyCurrentPoseToScene();
    refreshAllUI();
    toast(`Auto-bound ${state.parts.length} parts to nearest bones`, "ok");
  }

  function mirrorSelectedBonePose() {
    if (!state.selectedBone) return;
    const srcName = state.selectedBone;
    let dstName = null;
    if (/Left/.test(srcName)) dstName = srcName.replace("Left", "Right");
    else if (/Right/.test(srcName)) dstName = srcName.replace("Right", "Left");
    else if (/_L\b/.test(srcName)) dstName = srcName.replace(/_L\b/, "_R");
    else if (/_R\b/.test(srcName)) dstName = srcName.replace(/_R\b/, "_L");

    if (!dstName || !state.bones.some((b) => b.name === dstName)) {
      toast("No opposite Left/Right bone found for " + srcName, "err");
      return;
    }
    pushUndo("Mirror Pose");
    const src = getBonePose(srcName);
    state.livePose[dstName] = {
      rot: [r2(src.rot[0]), r2(-src.rot[1]), r2(-src.rot[2])],
      pos: [r2(-src.pos[0]), r2(src.pos[1]), r2(src.pos[2])]
    };
    if (state.autoKey) insertKeyframe(dstName);
    applyCurrentPoseToScene();
    refreshAllUI();
    toast(`Mirrored ${srcName} → ${dstName}`, "ok");
  }

  // =========================================================================
  // Non-Inverted Quaternion Camera-Space Rotation + Cascadeur 1-Click IK Drag
  // =========================================================================
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const hoverTipEl = $("#vp-hover-tip");

  let dragMode = null; // "orbit" | "pan" | "gizmo" | "ik-direct"
  let dragStart = { x: 0, y: 0 };
  let lastPointerClient = { x: 0, y: 0 };
  let gizmoDrag = null;
  let modalTx = null; // { kind: "rotate"|"move", axis: "view"|"trackball"|"free"|"x"|"y"|"z", axisSpace: "world"|"local", ... }

  function getParentWorldQuat(boneName, worldMats) {
    const b = state.bones.find((x) => x.name === boneName);
    if (!b || !b.parent || !worldMats || !worldMats.has(b.parent)) return new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    worldMats.get(b.parent).decompose(pos, quat, scl);
    return quat;
  }

  function eulerDegToQuat(rotDeg) {
    const e = new THREE.Euler(
      (Number(rotDeg && rotDeg[0]) || 0) * DEG2RAD,
      (Number(rotDeg && rotDeg[1]) || 0) * DEG2RAD,
      (Number(rotDeg && rotDeg[2]) || 0) * DEG2RAD,
      "XYZ"
    );
    return new THREE.Quaternion().setFromEuler(e);
  }

  function quatToEulerDegClean(q) {
    const e = new THREE.Euler().setFromQuaternion(q, "XYZ");
    const norm = (a) => {
      let d = a * RAD2DEG;
      while (d > 180) d -= 360;
      while (d < -180) d += 360;
      return r2(d);
    };
    return [norm(e.x), norm(e.y), norm(e.z)];
  }

  // Exact Three.js TransformControls-verified quaternion rotation:
  // - World / Camera-Space (View R, Trackball R+R, Global X/Y/Z): convert worldAxis via parentWorldQuatInv and PRE-multiply!
  // - Local-Space (Local XX/YY/ZZ or Local gizmo ring): POST-multiply around bone's own local unit axis!
  function applyWorldAxisDeltaToBone(qLocalStart, qParentWorldInv, worldAxis, angleRad) {
    const localAxis = worldAxis.clone().applyQuaternion(qParentWorldInv).normalize();
    const qDelta = new THREE.Quaternion().setFromAxisAngle(localAxis, angleRad);
    return qDelta.multiply(qLocalStart.clone()).normalize();
  }

  function applyLocalAxisDeltaToBone(qLocalStart, axisChar, angleRad) {
    const unit = new THREE.Vector3(
      axisChar === "x" ? 1 : 0,
      axisChar === "y" ? 1 : 0,
      axisChar === "z" ? 1 : 0
    );
    const qDelta = new THREE.Quaternion().setFromAxisAngle(unit, angleRad);
    return qLocalStart.clone().multiply(qDelta).normalize();
  }

  function projectWorldToClient(worldVec) {
    const rect = canvas.getBoundingClientRect();
    const p = worldVec.clone().project(camera);
    return {
      x: rect.left + (p.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-p.y * 0.5 + 0.5) * rect.height
    };
  }

  function getWorldAxisDir(axisChar, useGizmoQuat) {
    const v = new THREE.Vector3(
      axisChar === "x" ? 1 : 0,
      axisChar === "y" ? 1 : 0,
      axisChar === "z" ? 1 : 0
    );
    if (useGizmoQuat && gizmoGroup.visible) v.applyQuaternion(gizmoGroup.quaternion).normalize();
    return v;
  }

  function computeAxisScreenVector(pivotWorld, axisWorldDir) {
    const p0 = projectWorldToClient(pivotWorld);
    const p1 = projectWorldToClient(pivotWorld.clone().add(axisWorldDir));
    const sx = p1.x - p0.x;
    const sy = p1.y - p0.y;
    const pxPerStud = Math.max(8, Math.hypot(sx, sy));
    const len = Math.hypot(sx, sy);
    return {
      dx: len > 1e-4 ? sx / len : 1,
      dy: len > 1e-4 ? sy / len : 0,
      pxPerStud
    };
  }

  function updateModalHud() {
    const hud = $("#vp-modal-hud");
    if (!hud) return;
    if (!modalTx) {
      hud.classList.add("hidden");
      axisGuideLine.visible = false;
      return;
    }
    hud.classList.remove("hidden");
    const modeEl = $("#vp-modal-mode");
    const axisEl = $("#vp-modal-axis");
    const valEl = $("#vp-modal-val");

    if (modeEl) modeEl.textContent = modalTx.kind === "rotate" ? "ROTATE" : "MOVE";
    if (axisEl) {
      const spaceTag = modalTx.axisSpace === "local" ? " Local" : " World";
      const label = modalTx.axis === "trackball" ? "Trackball (R+R)"
        : modalTx.axis === "view" ? "View Axis"
        : modalTx.axis === "free" ? "Camera Plane"
        : `${modalTx.axis.toUpperCase()}${spaceTag}`;
      axisEl.textContent = label;
      axisEl.className = "vp-modal-axis" + (modalTx.axis === "trackball" ? " axis-trackball" : (/^[xyz]$/.test(modalTx.axis) ? ` axis-${modalTx.axis}` : ""));
    }
    if (valEl) {
      if (modalTx.typedStr) {
        valEl.textContent = modalTx.typedStr + (modalTx.kind === "rotate" ? "°" : " st");
      } else {
        valEl.textContent = modalTx.displayVal || (modalTx.kind === "rotate" ? "0.0°" : "0.00 st");
      }
    }
    if (/^[xyz]$/.test(modalTx.axis)) {
      const dir = modalTx.axisSpace === "local" && modalTx.qBoneWorldStart
        ? new THREE.Vector3(modalTx.axis === "x" ? 1 : 0, modalTx.axis === "y" ? 1 : 0, modalTx.axis === "z" ? 1 : 0).applyQuaternion(modalTx.qBoneWorldStart)
        : null;
      showAxisGuide(modalTx.pivotWorld, modalTx.axis, dir);
    } else {
      showAxisGuide(modalTx.pivotWorld, null);
    }
  }

  function startModalTransform(kind) {
    if (state.playing) togglePlay();
    // Pressing R again while already in Rotate switches cleanly to Non-Inverted Virtual Trackball!
    if (modalTx && modalTx.kind === "rotate" && kind === "rotate") {
      modalTx.axis = modalTx.axis === "trackball" ? "view" : "trackball";
      modalTx.typedStr = "";
      modalTx.startX = lastPointerClient.x;
      modalTx.startY = lastPointerClient.y;
      modalTx.startAngle = Math.atan2(-(lastPointerClient.y - modalTx.pivotClient.y), lastPointerClient.x - modalTx.pivotClient.x);
      updateModalHud();
      applyModalTransformFromPointer(lastPointerClient.x, lastPointerClient.y);
      return;
    }
    if (modalTx) cancelModalTransform();

    const isIK = state.mode === "pose" && Boolean(state.selectedIKChainId && state.ikTargets[state.selectedIKChainId]);
    if (!isIK && !state.selectedBone) {
      toast("Select a bone, body part, or IK handle first, then press R or G", "err");
      return;
    }
    if (isIK && kind === "rotate") {
      state.selectedIKChainId = null;
      applyCurrentPoseToScene();
    }

    const activeIK = state.mode === "pose" && Boolean(state.selectedIKChainId && state.ikTargets[state.selectedIKChainId]);
    const bone = state.bones.find((b) => b.name === state.selectedBone);
    const pose = state.selectedBone ? getBonePose(state.selectedBone) : { rot: [0, 0, 0], pos: [0, 0, 0] };
    const worldMats = computeWorldMatrices(state.mode === "rig" ? {} : state.livePose);
    const qParentWorld = state.selectedBone ? getParentWorldQuat(state.selectedBone, worldMats) : new THREE.Quaternion();
    const qParentWorldInv = qParentWorld.clone().invert();
    const qLocalStart = eulerDegToQuat(pose.rot);
    const qBoneWorldStart = qParentWorld.clone().multiply(qLocalStart).normalize();

    const pivotWorld = gizmoGroup.visible
      ? gizmoGroup.position.clone()
      : (bone ? new THREE.Vector3(bone.head[0], bone.head[1], bone.head[2]) : new THREE.Vector3(0, 2, 0));
    const pivotClient = projectWorldToClient(pivotWorld);
    const rect = canvas.getBoundingClientRect();
    const startX = lastPointerClient.x || (rect.left + rect.width * 0.5);
    const startY = lastPointerClient.y || (rect.top + rect.height * 0.5);

    // Camera basis vectors (exact Three.js TransformControls convention: eye points FROM pivot TOWARD camera!)
    const eye = camera.position.clone().sub(pivotWorld).normalize();
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).normalize();

    state.gizmoMode = kind;
    $$("#gizmo-switch .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.gizmo === kind));

    modalTx = {
      kind,
      axis: kind === "rotate" ? "view" : "free",
      axisSpace: "world",
      isIK: activeIK,
      chainId: activeIK ? state.selectedIKChainId : null,
      boneName: state.selectedBone,
      pivotWorld,
      pivotClient,
      eye,
      camRight,
      camUp,
      qParentWorldInv,
      qLocalStart,
      qBoneWorldStart,
      startX,
      startY,
      // Y-up screen angle around pivot so +deltaAngle = CCW = right-hand rule around +eye!
      startAngle: Math.atan2(-(startY - pivotClient.y), startX - pivotClient.x),
      initRot: [...pose.rot],
      initPos: [...pose.pos],
      initHead: bone ? [...bone.head] : [0, 0, 0],
      initTail: bone ? [...bone.tail] : [0, 0, 0],
      initTarget: activeIK ? [...state.ikTargets[state.selectedIKChainId]] : null,
      undoSnap: captureSnapshot(kind === "rotate" ? `Rotate ${state.selectedBone}` : (activeIK ? "Move IK" : `Move ${state.selectedBone}`)),
      typedStr: "",
      displayVal: kind === "rotate" ? "0.0°" : "0.00 st"
    };

    if (hoverTipEl) hoverTipEl.classList.add("hidden");
    canvas.style.cursor = "crosshair";
    updateModalHud();
    applyCurrentPoseToScene();
  }

  function applyModalTransformFromPointer(clientX, clientY) {
    if (!modalTx) return;
    const dx = clientX - modalTx.startX;
    const dy = clientY - modalTx.startY;
    const hasNumeric = modalTx.typedStr !== "" && modalTx.typedStr !== "-" && modalTx.typedStr !== "." && Number.isFinite(Number(modalTx.typedStr));
    const numVal = hasNumeric ? Number(modalTx.typedStr) : null;

    if (modalTx.kind === "rotate" && state.mode === "pose" && modalTx.boneName) {
      const pose = getBonePose(modalTx.boneName);
      let qOut = modalTx.qLocalStart.clone();

      if (modalTx.axis === "trackball") {
        // TRUE Non-Inverted Virtual Trackball (exact TransformControls XYZE formula!):
        // worldOffset in Y-up camera plane: mouse Right (+dx) -> +camRight, mouse Up (-dy) -> +camUp
        // worldAxis = eye x worldOffset -> mouse Right rotates around +camUp (front moves right), mouse Up around -camRight (front moves up)!
        const worldOffset = modalTx.camRight.clone().multiplyScalar(dx).addScaledVector(modalTx.camUp, -dy);
        const worldAxis = modalTx.eye.clone().cross(worldOffset);
        const len = worldAxis.length();
        const vpH = Math.max(240, canvas.getBoundingClientRect().height || 600);
        if (len > 1e-4) {
          worldAxis.divideScalar(len);
          const angleRad = (len / vpH) * Math.PI * 2.4;
          qOut = applyWorldAxisDeltaToBone(modalTx.qLocalStart, modalTx.qParentWorldInv, worldAxis, angleRad);
          modalTx.displayVal = `${(angleRad * RAD2DEG).toFixed(1)}°`;
        } else {
          modalTx.displayVal = "0.0°";
        }
      } else {
        let angleRad = 0;
        if (hasNumeric) {
          angleRad = numVal * DEG2RAD;
        } else {
          // Y-up screen angle around pivot: +deltaAngle is CCW on screen = right-hand rule around +eye!
          const curAngle = Math.atan2(-(clientY - modalTx.pivotClient.y), clientX - modalTx.pivotClient.x);
          const diff = Math.atan2(Math.sin(curAngle - modalTx.startAngle), Math.cos(curAngle - modalTx.startAngle));
          const distFromPivot = Math.hypot(clientX - modalTx.pivotClient.x, clientY - modalTx.pivotClient.y);
          angleRad = distFromPivot < 14 ? (dx * 0.012) : diff;
        }

        if (modalTx.axis === "x" || modalTx.axis === "y" || modalTx.axis === "z") {
          const worldAxis = modalTx.axisSpace === "local"
            ? new THREE.Vector3(modalTx.axis === "x" ? 1 : 0, modalTx.axis === "y" ? 1 : 0, modalTx.axis === "z" ? 1 : 0).applyQuaternion(modalTx.qBoneWorldStart).normalize()
            : new THREE.Vector3(modalTx.axis === "x" ? 1 : 0, modalTx.axis === "y" ? 1 : 0, modalTx.axis === "z" ? 1 : 0);
          // Flip sign if the chosen axis points away from camera so screen CCW always matches visual ring rotation!
          const sign = hasNumeric ? 1 : (worldAxis.dot(modalTx.eye) >= 0 ? 1 : -1);
          const signedRad = angleRad * sign;
          qOut = modalTx.axisSpace === "local"
            ? applyLocalAxisDeltaToBone(modalTx.qLocalStart, modalTx.axis, signedRad)
            : applyWorldAxisDeltaToBone(modalTx.qLocalStart, modalTx.qParentWorldInv, worldAxis, signedRad);
          modalTx.displayVal = `${signedRad >= 0 ? "+" : ""}${(signedRad * RAD2DEG).toFixed(1)}°`;
        } else {
          // View-axis rotate (R): rotates around exact camera eye axis -> 1:1 visual lock with cursor!
          qOut = applyWorldAxisDeltaToBone(modalTx.qLocalStart, modalTx.qParentWorldInv, modalTx.eye, angleRad);
          modalTx.displayVal = `${angleRad >= 0 ? "+" : ""}${(angleRad * RAD2DEG).toFixed(1)}°`;
        }
      }

      pose.rot = quatToEulerDegClean(qOut);
      if (hasAnyPinnedChain()) solvePinnedFeetIK();
      applyCurrentPoseToScene();
      refreshInspectorPose();
      updateModalHud();
      return;
    }

    // Move / Grab (G): IK target, Bone Pos offset, or Rig Bone Head/Tail
    const worldUnitsPerPx = (cam.radius * 0.0018);
    let shiftVec = new THREE.Vector3();
    if (/^[xyz]$/.test(modalTx.axis)) {
      const axisDir = modalTx.axisSpace === "local" && modalTx.qBoneWorldStart
        ? new THREE.Vector3(modalTx.axis === "x" ? 1 : 0, modalTx.axis === "y" ? 1 : 0, modalTx.axis === "z" ? 1 : 0).applyQuaternion(modalTx.qBoneWorldStart).normalize()
        : new THREE.Vector3(modalTx.axis === "x" ? 1 : 0, modalTx.axis === "y" ? 1 : 0, modalTx.axis === "z" ? 1 : 0);
      let amount;
      if (hasNumeric) {
        amount = numVal;
      } else {
        const proj = computeAxisScreenVector(modalTx.pivotWorld, axisDir);
        amount = (dx * proj.dx + dy * proj.dy) / proj.pxPerStud;
      }
      shiftVec.copy(axisDir).multiplyScalar(amount);
      modalTx.displayVal = `${amount >= 0 ? "+" : ""}${r2(amount)} st`;
    } else {
      shiftVec.addScaledVector(modalTx.camRight, dx * worldUnitsPerPx).addScaledVector(modalTx.camUp, -dy * worldUnitsPerPx);
      modalTx.displayVal = `${r2(shiftVec.length())} st`;
    }

    if (modalTx.isIK && modalTx.chainId) {
      const ch = state.ikChains.find((c) => c.id === modalTx.chainId);
      if (ch) {
        const next = [
          r2(modalTx.initTarget[0] + shiftVec.x),
          r2(modalTx.initTarget[1] + shiftVec.y),
          r2(modalTx.initTarget[2] + shiftVec.z)
        ];
        if (ch.isFoot && next[1] < 0) next[1] = 0;
        state.ikTargets[ch.id] = next;
        RBX.solveLimbIK(state.bones, state.livePose, ch, next);
        applyCurrentPoseToScene();
        refreshInspectorPose();
      }
    } else if (state.mode === "rig" && modalTx.boneName) {
      const b = state.bones.find((x) => x.name === modalTx.boneName);
      if (b) {
        b.head = [r2(modalTx.initHead[0] + shiftVec.x), r2(modalTx.initHead[1] + shiftVec.y), r2(modalTx.initHead[2] + shiftVec.z)];
        b.tail = [r2(modalTx.initTail[0] + shiftVec.x), r2(modalTx.initTail[1] + shiftVec.y), r2(modalTx.initTail[2] + shiftVec.z)];
        applyCurrentPoseToScene();
        refreshInspectorRig();
      }
    } else if (modalTx.boneName) {
      // Transform world shift into parent local space so moving a bone moves visually along cursor!
      const localShift = shiftVec.clone().applyQuaternion(modalTx.qParentWorldInv);
      const pose = getBonePose(modalTx.boneName);
      pose.pos = [
        clamp(r2(modalTx.initPos[0] + localShift.x), -6, 6),
        clamp(r2(modalTx.initPos[1] + localShift.y), -6, 6),
        clamp(r2(modalTx.initPos[2] + localShift.z), -6, 6)
      ];
      if (hasAnyPinnedChain()) solvePinnedFeetIK();
      applyCurrentPoseToScene();
      refreshInspectorPose();
    }
    updateModalHud();
  }

  function confirmModalTransform() {
    if (!modalTx) return;
    const tx = modalTx;
    modalTx = null;
    canvas.style.cursor = "";
    updateModalHud();
    pushUndoSnapshot(tx.undoSnap);
    if (state.mode === "pose" && state.autoKey) {
      if (tx.isIK) {
        const ch = state.ikChains.find((c) => c.id === tx.chainId);
        bakeIKChainToKeyframes(ch);
      } else if (tx.boneName) {
        insertKeyframe(tx.boneName);
        if (hasAnyPinnedChain()) {
          for (const ch of state.ikChains) if (isChainPinned(ch)) bakeIKChainToKeyframes(ch);
        }
      }
    }
    syncIKTargetsFromCurrentPose("unpinned");
    applyCurrentPoseToScene();
    refreshAllUI();
  }

  function cancelModalTransform() {
    if (!modalTx) return;
    const snap = modalTx.undoSnap;
    modalTx = null;
    canvas.style.cursor = "";
    updateModalHud();
    restoreSnapshot(snap);
  }

  function updatePointer(ev) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    lastPointerClient = { x: ev.clientX, y: ev.clientY };
  }

  canvas.addEventListener("contextmenu", (ev) => ev.preventDefault());

  canvas.addEventListener("pointerdown", (ev) => {
    updatePointer(ev);
    if (modalTx) {
      ev.preventDefault();
      if (ev.button === 0) confirmModalTransform();
      else cancelModalTransform();
      return;
    }

    canvas.setPointerCapture(ev.pointerId);
    dragStart = { x: ev.clientX, y: ev.clientY };

    if (ev.button === 2 || ev.button === 1 || (ev.button === 0 && ev.altKey)) {
      dragMode = ev.shiftKey ? "pan" : "orbit";
      return;
    }
    if (ev.button !== 0) return;

    raycaster.setFromCamera(pointer, camera);

    // 1) Gizmo handle hit (Quaternion Rotate Rings / World-or-Local Move Arrows)
    if (gizmoGroup.visible) {
      const visibleHandles = gizmoHandles.filter((h) => h.visible && (!h.parent || h.parent.visible));
      const hits = raycaster.intersectObjects(visibleHandles, false);
      if (hits.length > 0) {
        const hit = hits[0].object;
        const axis = hit.userData.axis;
        const kind = hit.userData.gizmoKind;
        const pivotWorld = gizmoGroup.position.clone();
        const pivotClient = projectWorldToClient(pivotWorld);
        const isLocalGizmo = state.mode === "pose" && state.gizmoSpace === "local" && !state.selectedIKChainId;
        const axisDir = getWorldAxisDir(axis, isLocalGizmo);
        const screenAxis = computeAxisScreenVector(pivotWorld, axisDir);
        const eye = camera.position.clone().sub(pivotWorld).normalize();
        const rotSign = axisDir.dot(eye) >= 0 ? 1 : -1;

        if (state.mode === "pose" && state.selectedIKChainId && state.ikTargets[state.selectedIKChainId]) {
          dragMode = "gizmo";
          gizmoDrag = {
            isIK: true,
            chainId: state.selectedIKChainId,
            axis,
            kind: "move",
            pivotWorld,
            screenAxis,
            startX: ev.clientX,
            startY: ev.clientY,
            initTarget: [...state.ikTargets[state.selectedIKChainId]],
            undoSnap: captureSnapshot("Move IK Target"),
            moved: false
          };
          showAxisGuide(pivotWorld, axis, axisDir);
          return;
        }
        if (state.selectedBone) {
          const bone = state.bones.find((b) => b.name === state.selectedBone);
          const pose = getBonePose(state.selectedBone);
          const worldMats = computeWorldMatrices(state.mode === "rig" ? {} : state.livePose);
          const qParentWorld = getParentWorldQuat(state.selectedBone, worldMats);
          dragMode = "gizmo";
          gizmoDrag = {
            isIK: false,
            axis,
            kind,
            isLocal: isLocalGizmo,
            axisDir,
            pivotWorld,
            pivotClient,
            screenAxis,
            rotSign,
            qParentWorldInv: qParentWorld.clone().invert(),
            qLocalStart: eulerDegToQuat(pose.rot),
            startAngle: Math.atan2(-(ev.clientY - pivotClient.y), ev.clientX - pivotClient.x),
            startX: ev.clientX,
            startY: ev.clientY,
            initRot: [...pose.rot],
            initPos: [...pose.pos],
            initHead: bone ? [...bone.head] : [0, 0, 0],
            initTail: bone ? [...bone.tail] : [0, 0, 0],
            undoSnap: captureSnapshot(`${kind === "rotate" ? "Rotate" : "Move"} ${state.selectedBone}`),
            moved: false
          };
          showAxisGuide(pivotWorld, axis, axisDir);
          return;
        }
      }
    }

    // 2) Cascadeur 1-Click Direct IK Point Drag (click & drag ANY IK sphere immediately in camera plane!)
    if (ikTargetsGroup.visible) {
      const ikHits = raycaster.intersectObjects(ikTargetsGroup.children, false);
      if (ikHits.length > 0 && ikHits[0].object.userData.chainId) {
        const chainId = ikHits[0].object.userData.chainId;
        selectIKChain(chainId);
        const t = state.ikTargets[chainId];
        if (t) {
          dragMode = "ik-direct";
          gizmoDrag = {
            isIK: true,
            chainId,
            startX: ev.clientX,
            startY: ev.clientY,
            initTarget: [...t],
            camRight: new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).normalize(),
            camUp: new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).normalize(),
            undoSnap: captureSnapshot("Drag IK Handle"),
            moved: false
          };
        }
        return;
      }
    }

    // 3) Bone helper click
    if (state.showBones) {
      const bHits = raycaster.intersectObjects(boneOverlayGroup.children, false);
      if (bHits.length > 0 && bHits[0].object.userData.boneName) {
        selectBone(bHits[0].object.userData.boneName);
        return;
      }
    }

    // 4) Mesh part click (Eclipse / Roblox Studio style direct click-on-body-part)
    const mHits = raycaster.intersectObjects(meshGroup.children, false);
    if (mHits.length > 0 && mHits[0].object.userData.boneName) {
      selectBone(mHits[0].object.userData.boneName);
      return;
    }

    dragMode = ev.shiftKey ? "pan" : "orbit";
  });

  canvas.addEventListener("pointermove", (ev) => {
    updatePointer(ev);
    if (modalTx) {
      applyModalTransformFromPointer(ev.clientX, ev.clientY);
      return;
    }

    // Hover feedback when not dragging (gizmo highlight + IK handle hint + bone name tooltip)
    if (!dragMode) {
      raycaster.setFromCamera(pointer, camera);
      if (gizmoGroup.visible) {
        const visibleHandles = gizmoHandles.filter((h) => h.visible && (!h.parent || h.parent.visible));
        const gHits = raycaster.intersectObjects(visibleHandles, false);
        if (gHits.length > 0) {
          const ud = gHits[0].object.userData;
          setGizmoHover(`${ud.gizmoKind}:${ud.axis}`);
          canvas.style.cursor = "grab";
          if (hoverTipEl) hoverTipEl.classList.add("hidden");
          return;
        }
      }
      setGizmoHover(null);

      if (ikTargetsGroup.visible) {
        const ikHits = raycaster.intersectObjects(ikTargetsGroup.children, false);
        if (ikHits.length > 0 && ikHits[0].object.userData.label) {
          canvas.style.cursor = "grab";
          if (hoverTipEl) {
            const rect = vpWrap.getBoundingClientRect();
            const chId = ikHits[0].object.userData.chainId;
            const ch = state.ikChains.find((c) => c.id === chId);
            hoverTipEl.textContent = `${ikHits[0].object.userData.label} (Drag to Pose · P to ${isChainPinned(ch) ? "Unpin" : "Pin"})`;
            hoverTipEl.style.left = `${ev.clientX - rect.left}px`;
            hoverTipEl.style.top = `${ev.clientY - rect.top}px`;
            hoverTipEl.classList.remove("hidden");
          }
          return;
        }
      }

      const mHits = raycaster.intersectObjects(meshGroup.children, false);
      if (mHits.length > 0 && mHits[0].object.userData.boneName) {
        canvas.style.cursor = "pointer";
        if (hoverTipEl) {
          const rect = vpWrap.getBoundingClientRect();
          hoverTipEl.textContent = mHits[0].object.userData.boneName;
          hoverTipEl.style.left = `${ev.clientX - rect.left}px`;
          hoverTipEl.style.top = `${ev.clientY - rect.top}px`;
          hoverTipEl.classList.remove("hidden");
        }
      } else {
        canvas.style.cursor = "";
        if (hoverTipEl) hoverTipEl.classList.add("hidden");
      }
      return;
    }

    if (hoverTipEl) hoverTipEl.classList.add("hidden");
    const dx = ev.clientX - dragStart.x;
    const dy = ev.clientY - dragStart.y;

    if (dragMode === "orbit") {
      cam.theta -= dx * 0.0075;
      cam.phi -= dy * 0.0075;
      dragStart = { x: ev.clientX, y: ev.clientY };
      updateCamera();
      return;
    }

    if (dragMode === "pan") {
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
      const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
      const panSpeed = cam.radius * 0.0014;
      cam.target.addScaledVector(right, -dx * panSpeed);
      cam.target.addScaledVector(up, dy * panSpeed);
      dragStart = { x: ev.clientX, y: ev.clientY };
      updateCamera();
      return;
    }

    // Cascadeur 1-Click Direct IK Drag in Camera Plane
    if (dragMode === "ik-direct" && gizmoDrag) {
      const totalDx = ev.clientX - gizmoDrag.startX;
      const totalDy = ev.clientY - gizmoDrag.startY;
      if (Math.hypot(totalDx, totalDy) > 2) gizmoDrag.moved = true;
      const ch = state.ikChains.find((c) => c.id === gizmoDrag.chainId);
      if (ch) {
        const scale = cam.radius * 0.00175;
        const shift = new THREE.Vector3()
          .addScaledVector(gizmoDrag.camRight, totalDx * scale)
          .addScaledVector(gizmoDrag.camUp, -totalDy * scale);
        const next = [
          r2(gizmoDrag.initTarget[0] + shift.x),
          r2(gizmoDrag.initTarget[1] + shift.y),
          r2(gizmoDrag.initTarget[2] + shift.z)
        ];
        if (ch.isFoot && next[1] < 0) next[1] = 0;
        state.ikTargets[ch.id] = next;
        RBX.solveLimbIK(state.bones, state.livePose, ch, next);
        applyCurrentPoseToScene();
        refreshInspectorPose();
      }
      return;
    }

    if (dragMode === "gizmo" && gizmoDrag) {
      const totalDx = ev.clientX - gizmoDrag.startX;
      const totalDy = ev.clientY - gizmoDrag.startY;
      if (Math.hypot(totalDx, totalDy) > 2) gizmoDrag.moved = true;
      const axisIdx = gizmoDrag.axis === "x" ? 0 : (gizmoDrag.axis === "y" ? 1 : 2);
      const proj = gizmoDrag.screenAxis;
      const axisStudDelta = (totalDx * proj.dx + totalDy * proj.dy) / proj.pxPerStud;

      if (gizmoDrag.isIK) {
        const ch = state.ikChains.find((c) => c.id === gizmoDrag.chainId);
        if (ch) {
          const next = [...gizmoDrag.initTarget];
          next[axisIdx] = r2(next[axisIdx] + axisStudDelta);
          if (ch.isFoot && next[1] < 0) next[1] = 0;
          state.ikTargets[ch.id] = next;
          RBX.solveLimbIK(state.bones, state.livePose, ch, next);
          applyCurrentPoseToScene();
          refreshInspectorPose();
        }
        return;
      }

      if (!state.selectedBone) return;

      if (state.mode === "rig") {
        const b = state.bones.find((x) => x.name === state.selectedBone);
        if (b) {
          const shift = r2(axisStudDelta);
          b.head[axisIdx] = r2(gizmoDrag.initHead[axisIdx] + shift);
          b.tail[axisIdx] = r2(gizmoDrag.initTail[axisIdx] + shift);
          applyCurrentPoseToScene();
          refreshInspectorRig();
        }
      } else {
        const pose = getBonePose(state.selectedBone);
        if (gizmoDrag.kind === "rotate") {
          // Exact quaternion ring rotation (no gimbal distortion, 1:1 visual direction!)
          const curAngle = Math.atan2(-(ev.clientY - gizmoDrag.pivotClient.y), ev.clientX - gizmoDrag.pivotClient.x);
          const diff = Math.atan2(Math.sin(curAngle - gizmoDrag.startAngle), Math.cos(curAngle - gizmoDrag.startAngle));
          let angleRad = diff * (gizmoDrag.rotSign || 1);
          if (ev.shiftKey) {
            const snapDeg = Math.round((angleRad * RAD2DEG) / 5) * 5;
            angleRad = snapDeg * DEG2RAD;
          }
          const qOut = gizmoDrag.isLocal
            ? applyLocalAxisDeltaToBone(gizmoDrag.qLocalStart, gizmoDrag.axis, angleRad)
            : applyWorldAxisDeltaToBone(gizmoDrag.qLocalStart, gizmoDrag.qParentWorldInv, gizmoDrag.axisDir, angleRad);
          pose.rot = quatToEulerDegClean(qOut);
        } else {
          const worldShift = gizmoDrag.axisDir.clone().multiplyScalar(axisStudDelta);
          const localShift = worldShift.applyQuaternion(gizmoDrag.qParentWorldInv);
          pose.pos = [
            clamp(r2(gizmoDrag.initPos[0] + localShift.x), -6, 6),
            clamp(r2(gizmoDrag.initPos[1] + localShift.y), -6, 6),
            clamp(r2(gizmoDrag.initPos[2] + localShift.z), -6, 6)
          ];
        }
        if (hasAnyPinnedChain()) solvePinnedFeetIK();
        applyCurrentPoseToScene();
        refreshInspectorPose();
      }
    }
  });

  canvas.addEventListener("pointerleave", () => {
    if (hoverTipEl) hoverTipEl.classList.add("hidden");
    setGizmoHover(null);
  });

  canvas.addEventListener("pointerup", () => {
    axisGuideLine.visible = false;
    if ((dragMode === "gizmo" || dragMode === "ik-direct") && gizmoDrag && gizmoDrag.moved) {
      pushUndoSnapshot(gizmoDrag.undoSnap);
      if (state.mode === "pose" && state.autoKey) {
        if (gizmoDrag.isIK) {
          const ch = state.ikChains.find((c) => c.id === gizmoDrag.chainId);
          bakeIKChainToKeyframes(ch);
        } else if (state.selectedBone) {
          insertKeyframe(state.selectedBone);
          if (hasAnyPinnedChain()) {
            for (const ch of state.ikChains) {
              if (isChainPinned(ch)) bakeIKChainToKeyframes(ch);
            }
          }
        }
      }
      syncIKTargetsFromCurrentPose("unpinned");
      applyCurrentPoseToScene();
      requestRender();
    }
    dragMode = null;
    gizmoDrag = null;
  });

  canvas.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    cam.radius *= ev.deltaY > 0 ? 1.09 : 0.92;
    updateCamera();
  }, { passive: false });

  // Drag & Drop .OBJ / .GLB onto Viewport
  let dragEnterCount = 0;
  vpWrap.addEventListener("dragenter", (ev) => {
    ev.preventDefault();
    dragEnterCount++;
    $("#drop-overlay")?.classList.remove("hidden");
  });
  vpWrap.addEventListener("dragover", (ev) => {
    ev.preventDefault();
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = "copy";
  });
  vpWrap.addEventListener("dragleave", () => {
    dragEnterCount = Math.max(0, dragEnterCount - 1);
    if (dragEnterCount === 0) $("#drop-overlay")?.classList.add("hidden");
  });
  vpWrap.addEventListener("drop", (ev) => {
    ev.preventDefault();
    dragEnterCount = 0;
    $("#drop-overlay")?.classList.add("hidden");
    const file = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
    if (file) void importModelFile(file);
  });

  // =========================================================================
  // Blender-Style Graph / Curve Editor Canvas (Interactive!)
  // =========================================================================
  const CURVE_COLORS = ["#ef4444", "#22c55e", "#3b82f6"];
  const curveCanvas = $("#curve-canvas");
  let curveDotsCache = []; // [{ x, y, frame, axis, val, kf }]
  let curveDrag = null;

  function getCurveLayout() {
    const wrap = $("#curve-canvas-wrap");
    const w = Math.max(120, wrap ? wrap.clientWidth : 400);
    const h = Math.max(80, wrap ? wrap.clientHeight : 140);
    return { w, h, padL: 42, padR: 16, padT: 14, padB: 18 };
  }

  function frameToCurveX(f, lay) {
    return lay.padL + clamp(f / Math.max(1, state.totalFrames), 0, 1) * (lay.w - lay.padL - lay.padR);
  }
  function curveXToFrame(x, lay) {
    const frac = clamp((x - lay.padL) / Math.max(1, lay.w - lay.padL - lay.padR), 0, 1);
    return Math.round(frac * state.totalFrames);
  }
  function degToCurveY(deg, lay) {
    const frac = (180 - clamp(deg, -180, 180)) / 360;
    return lay.padT + frac * (lay.h - lay.padT - lay.padB);
  }
  function curveYToDeg(y, lay) {
    const frac = clamp((y - lay.padT) / Math.max(1, lay.h - lay.padT - lay.padB), 0, 1);
    return Math.round(180 - frac * 360);
  }

  function drawCurveEditor() {
    if (!curveCanvas || state.timelineView !== "curves") return;
    const lay = getCurveLayout();
    curveCanvas.width = lay.w;
    curveCanvas.height = lay.h;
    const ctx = curveCanvas.getContext("2d");
    ctx.clearRect(0, 0, lay.w, lay.h);

    const bName = state.selectedBone;
    $("#curve-bone-label").textContent = bName ? `Curves: ${bName}` : "Curves: Select a bone";

    // Grid horizontal angle guides (-180, -90, 0, 90, 180)
    ctx.font = "10px Consolas, monospace";
    for (const deg of [-180, -90, 0, 90, 180]) {
      const y = degToCurveY(deg, lay);
      ctx.strokeStyle = deg === 0 ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.07)";
      ctx.beginPath();
      ctx.moveTo(lay.padL, y);
      ctx.lineTo(lay.w - lay.padR, y);
      ctx.stroke();
      ctx.fillStyle = "#64748b";
      ctx.fillText(`${deg}°`, 4, y + 3);
    }

    // Vertical frame grid
    const total = Math.max(1, state.totalFrames);
    const step = total <= 40 ? 5 : 10;
    for (let f = 0; f <= total; f += step) {
      const x = frameToCurveX(f, lay);
      ctx.strokeStyle = "rgba(255,255,255,0.06)";
      ctx.beginPath();
      ctx.moveTo(x, lay.padT);
      ctx.lineTo(x, lay.h - lay.padB);
      ctx.stroke();
      ctx.fillStyle = "#64748b";
      ctx.fillText(String(f), x - 4, lay.h - 4);
    }

    // Playhead line
    const phX = frameToCurveX(state.currentFrame, lay);
    ctx.strokeStyle = "#3b82f6";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(phX, lay.padT);
    ctx.lineTo(phX, lay.h - lay.padB);
    ctx.stroke();

    curveDotsCache = [];
    if (!bName) return;

    const samples = RBX.sampleBoneCurve(state.bones, state.tracks, bName, state.totalFrames, 96);
    const list = (state.tracks[bName] || []).slice().sort((a, c) => a.frame - c.frame);

    // Draw smooth X/Y/Z curves
    for (let axis = 0; axis < 3; axis++) {
      if (!state.curveAxes[axis]) continue;
      ctx.strokeStyle = CURVE_COLORS[axis];
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < samples.length; i++) {
        const x = frameToCurveX(samples[i].frame, lay);
        const y = degToCurveY(samples[i].rot[axis], lay);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Draw draggable keyframe dots
      for (const kf of list) {
        const x = frameToCurveX(kf.frame, lay);
        const y = degToCurveY(kf.rot[axis], lay);
        const isSel = state.selectedCurveKey &&
          state.selectedCurveKey.bone === bName &&
          state.selectedCurveKey.frame === kf.frame &&
          state.selectedCurveKey.axis === axis;
        ctx.fillStyle = isSel ? "#ffffff" : CURVE_COLORS[axis];
        ctx.strokeStyle = isSel ? "#fbbf24" : "#0b0f17";
        ctx.lineWidth = isSel ? 2.2 : 1.5;
        ctx.beginPath();
        ctx.arc(x, y, isSel ? 5.5 : 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        curveDotsCache.push({ x, y, frame: kf.frame, axis, val: kf.rot[axis], kf });
      }
    }

    // Highlight active easing pill for selected curve keyframe
    const selStyle = state.selectedCurveKey
      ? ((state.tracks[bName] || []).find((k) => k.frame === state.selectedCurveKey.frame)?.easingStyle || "")
      : "";
    $$(".curve-ease-btn").forEach((btn) => {
      btn.classList.toggle("active", Boolean(selStyle && btn.dataset.ease === selStyle));
    });
  }

  if (curveCanvas) {
    curveCanvas.addEventListener("pointerdown", (ev) => {
      const rect = curveCanvas.getBoundingClientRect();
      const mx = ev.clientX - rect.left;
      const my = ev.clientY - rect.top;
      const lay = getCurveLayout();

      // Hit-test keyframe dots first
      let best = null, bestD = 12;
      for (const d of curveDotsCache) {
        const dist = Math.hypot(mx - d.x, my - d.y);
        if (dist < bestD) { bestD = dist; best = d; }
      }
      if (best && state.selectedBone) {
        curveCanvas.setPointerCapture(ev.pointerId);
        state.selectedCurveKey = { bone: state.selectedBone, frame: best.frame, axis: best.axis };
        curveDrag = { bone: state.selectedBone, kf: best.kf, axis: best.axis, undoSnap: captureSnapshot("Edit Curve Key"), moved: false };
        setFrame(best.frame);
        drawCurveEditor();
        return;
      }
      // Otherwise scrub playhead
      setFrame(curveXToFrame(mx, lay));
    });

    curveCanvas.addEventListener("pointermove", (ev) => {
      if (!curveDrag) return;
      curveDrag.moved = true;
      const rect = curveCanvas.getBoundingClientRect();
      const mx = ev.clientX - rect.left;
      const my = ev.clientY - rect.top;
      const lay = getCurveLayout();
      const nextDeg = clamp(curveYToDeg(my, lay), -180, 180);
      const nextFrame = clamp(curveXToFrame(mx, lay), 0, state.totalFrames);

      const list = state.tracks[curveDrag.bone] || [];
      curveDrag.kf.rot[curveDrag.axis] = nextDeg;
      if (nextFrame !== curveDrag.kf.frame && !list.some((k) => k !== curveDrag.kf && k.frame === nextFrame)) {
        curveDrag.kf.frame = nextFrame;
        list.sort((a, b) => a.frame - b.frame);
      }
      state.selectedCurveKey = { bone: curveDrag.bone, frame: curveDrag.kf.frame, axis: curveDrag.axis };
      setFrame(curveDrag.kf.frame);
      drawCurveEditor();
    });

    curveCanvas.addEventListener("pointerup", () => {
      if (curveDrag) {
        if (curveDrag.moved) pushUndoSnapshot(curveDrag.undoSnap);
        curveDrag = null;
        refreshTimelineUI();
      }
    });

    curveCanvas.addEventListener("dblclick", (ev) => {
      if (!state.selectedBone) return;
      const rect = curveCanvas.getBoundingClientRect();
      const lay = getCurveLayout();
      const f = curveXToFrame(ev.clientX - rect.left, lay);
      pushUndo("Add Curve Key");
      setFrame(f);
      insertKeyframe(state.selectedBone, f);
      drawCurveEditor();
    });
  }

  // =========================================================================
  // UI Rendering (Bone Tree, Pose/IK/Rig Inspector, Dope Sheet & Curve Editor)
  // =========================================================================
  function refreshIKPanelUI() {
    const list = $("#ik-chain-list");
    if (list) {
      list.innerHTML = state.ikChains.map((ch) => {
        const active = ch.id === state.selectedIKChainId ? " active" : "";
        const pinned = isChainPinned(ch);
        const pinCls = pinned ? " pinned" : "";
        const badge = pinned ? " [PIN]" : "";
        return `<button type="button" class="mini-btn ik-chain-btn${active}${pinCls}" data-ik-chain="${escapeAttr(ch.id)}" title="Click to select · Double-click or press P to Pin/Unpin">${escapeHtml(ch.label)}${badge}</button>`;
      }).join("") || '<span class="muted">No IK chains on this rig</span>';
    }
    if ($("#chk-ik-handles")) $("#chk-ik-handles").checked = state.showIK;
    if ($("#chk-pin-feet")) $("#chk-pin-feet").checked = state.pinFeet;
    $("#btn-toggle-ik")?.classList.toggle("active", state.showIK);
    $("#btn-pin-feet")?.classList.toggle("active", state.pinFeet);
  }

  function refreshBoneTree() {
    const tree = $("#bone-tree");
    if (!tree) return;
    $("#bone-count-badge").textContent = `${state.bones.length} bones`;

    const childrenMap = new Map();
    const roots = [];
    for (const b of state.bones) {
      if (b.parent && state.bones.some((x) => x.name === b.parent)) {
        if (!childrenMap.has(b.parent)) childrenMap.set(b.parent, []);
        childrenMap.get(b.parent).push(b);
      } else {
        roots.push(b);
      }
    }

    const curF = Math.round(state.currentFrame);
    const html = [];
    function renderNode(b, depth) {
      const isSel = b.name === state.selectedBone;
      const isRoot = b.parent === null;
      const boundCount = state.parts.filter((p) => p.bone === b.name).length;
      const hasKeyHere = (state.tracks[b.name] || []).some((k) => Math.round(k.frame) === curF);
      html.push(
        `<div class="bone-item${isSel ? " selected" : ""}${isRoot ? " is-root" : ""}" data-bone="${escapeAttr(b.name)}" style="padding-left:${8 + depth * 13}px">` +
          `<div class="bone-item-left"><span class="bone-dot"></span><span class="bone-name-text">${escapeHtml(b.name)}</span></div>` +
          `<div class="bone-meta">${hasKeyHere ? '<span class="kf-dot" title="Keyframed at current frame"></span>' : ""}<span>${boundCount}</span></div>` +
        `</div>`
      );
      for (const kid of (childrenMap.get(b.name) || [])) renderNode(kid, depth + 1);
    }
    for (const r of roots) renderNode(r, 0);
    tree.innerHTML = html.join("");
  }

  function refreshInspectorPose() {
    const b = state.bones.find((x) => x.name === state.selectedBone);
    $("#insp-bone-name").textContent = b ? b.name : "None";
    $("#insp-bone-parent").textContent = b ? (b.parent ? `Parent: ${b.parent}` : "Root") : "";

    const ikCh = state.selectedIKChainId ? state.ikChains.find((c) => c.id === state.selectedIKChainId) : null;
    $("#vp-sel-pill").textContent = ikCh ? `IK Target: ${ikCh.label}` : (b ? `Bone: ${b.name}` : "No bone selected");
    $("#vp-mode-pill").textContent = `${state.mode === "rig" ? "Rig Mode" : "Pose Mode"} · ${state.rigType}${state.pinFeet ? " · Feet Pinned" : ""}`;

    const pose = b ? getBonePose(b.name) : { rot: [0, 0, 0], pos: [0, 0, 0] };
    const setPair = (id, val) => {
      const s = $(`#${id}-slider`), n = $(`#${id}-num`);
      if (s) s.value = String(val);
      if (n) n.value = String(val);
    };
    setPair("pose-rx", r2(pose.rot[0]));
    setPair("pose-ry", r2(pose.rot[1]));
    setPair("pose-rz", r2(pose.rot[2]));
    setPair("pose-px", r2(pose.pos[0]));
    setPair("pose-py", r2(pose.pos[1]));
    setPair("pose-pz", r2(pose.pos[2]));

    if (b) {
      const kf = (state.tracks[b.name] || []).find((k) => Math.round(k.frame) === Math.round(state.currentFrame));
      if (kf) {
        if ($("#pose-easing-style")) $("#pose-easing-style").value = kf.easingStyle || "Cubic";
        if ($("#pose-easing-dir")) $("#pose-easing-dir").value = kf.easingDir || "InOut";
      }
    }
  }

  function refreshInspectorRig() {
    const b = state.bones.find((x) => x.name === state.selectedBone);
    $("#rig-bone-name").value = b ? b.name : "";
    const pSel = $("#rig-bone-parent");
    if (pSel) {
      const opts = ['<option value="">(Root — No Parent)</option>'];
      for (const other of state.bones) {
        if (b && other.name === b.name) continue;
        const sel = b && b.parent === other.name ? " selected" : "";
        opts.push(`<option value="${escapeAttr(other.name)}"${sel}>${escapeHtml(other.name)}</option>`);
      }
      pSel.innerHTML = opts.join("");
    }
    if (b) {
      $("#rig-hx").value = b.head[0];
      $("#rig-hy").value = b.head[1];
      $("#rig-hz").value = b.head[2];
      $("#rig-tx").value = b.tail[0];
      $("#rig-ty").value = b.tail[1];
      $("#rig-tz").value = b.tail[2];
    }

    const listEl = $("#rig-parts-list");
    if (listEl) {
      listEl.innerHTML = state.parts.map((p) => {
        const isBoundHere = b && p.bone === b.name;
        return `<div class="part-bind-row${isBoundHere ? " bound-selected" : ""}" data-part-id="${escapeAttr(p.id)}">` +
          `<span>${escapeHtml(p.name)}</span>` +
          `<span class="muted">${escapeHtml(p.perVertexSkin ? "Smooth Skinned" : (p.bone || "Unbound"))}</span>` +
        `</div>`;
      }).join("");
    }
  }

  function drawRuler() {
    const ruler = $("#tl-ruler");
    const rc = $("#tl-ruler-canvas");
    if (!ruler || !rc || state.timelineView !== "dopesheet") return;
    const w = Math.max(100, ruler.clientWidth);
    const h = Math.max(20, ruler.clientHeight);
    rc.width = w;
    rc.height = h;
    const ctx = rc.getContext("2d");
    ctx.clearRect(0, 0, w, h);

    const total = Math.max(1, state.totalFrames);
    const step = total <= 40 ? 5 : (total <= 120 ? 10 : 20);
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.fillStyle = "#8b95a8";
    ctx.font = "10px Consolas, monospace";

    for (let f = 0; f <= total; f++) {
      const x = (f / total) * (w - 16) + 8;
      const major = (f % step === 0) || f === total;
      ctx.beginPath();
      ctx.moveTo(x, major ? 12 : 19);
      ctx.lineTo(x, h);
      ctx.stroke();
      if (major) ctx.fillText(String(f), x - (f >= 10 ? 6 : 3), 10);
    }
  }

  function refreshPlayheadAndReadout() {
    const ruler = $("#tl-ruler");
    const ph = $("#tl-playhead");
    if (ruler && ph && state.timelineView === "dopesheet") {
      const w = Math.max(100, ruler.clientWidth);
      const frac = clamp(state.currentFrame / Math.max(1, state.totalFrames), 0, 1);
      ph.style.left = `${8 + frac * (w - 16)}px`;
    }
    const sec = (state.currentFrame / Math.max(1, state.fps)).toFixed(2);
    $("#tl-frame-readout").textContent = `Frame ${Math.round(state.currentFrame)} / ${state.totalFrames} · ${sec}s`;

    let totalKf = 0;
    for (const k of Object.keys(state.tracks)) totalKf += (state.tracks[k] || []).length;
    $("#tl-kf-count").textContent = `${totalKf} keyframes`;
  }

  function refreshTimelineUI() {
    drawRuler();
    refreshPlayheadAndReadout();
    if (state.timelineView === "curves") {
      drawCurveEditor();
      return;
    }
    const wrap = $("#tl-tracks");
    if (!wrap) return;
    const total = Math.max(1, state.totalFrames);
    const curF = Math.round(state.currentFrame);

    wrap.innerHTML = state.bones.map((b) => {
      const isSel = b.name === state.selectedBone;
      const list = state.tracks[b.name] || [];
      const diamonds = list.map((kf) => {
        const pct = clamp(kf.frame / total, 0, 1) * 100;
        const atCur = Math.round(kf.frame) === curF ? " at-current" : "";
        return `<span class="tl-diamond${atCur}" data-bone="${escapeAttr(b.name)}" data-frame="${kf.frame}" style="left:calc(8px + (100% - 16px) * ${pct / 100})" title="${escapeAttr(b.name)} @ frame ${kf.frame}"></span>`;
      }).join("");
      return `<div class="tl-track-row${isSel ? " selected" : ""}" data-bone="${escapeAttr(b.name)}">` +
        `<div class="tl-track-name">${escapeHtml(b.name)}</div>` +
        `<div class="tl-track-lane" data-bone="${escapeAttr(b.name)}">${diamonds}</div>` +
      `</div>`;
    }).join("");
  }

  function refreshAllUI() {
    refreshBoneTree();
    refreshInspectorPose();
    refreshInspectorRig();
    refreshIKPanelUI();
    refreshTimelineUI();
  }

  // =========================================================================
  // Export & Parent Window Bridge (Live Roblox Studio MCP + Native Save Dialog)
  // =========================================================================
  function getCurrentProjectObject() {
    return {
      version: 1,
      name: ($("#clip-name")?.value || state.clipName || "CloudCode_Anim").trim(),
      rigName: ($("#clip-rigname")?.value || state.rigName || "CloudCodeRig").trim(),
      rigType: state.rigType,
      priority: $("#clip-priority")?.value || state.priority,
      fps: Number($("#clip-fps")?.value) || state.fps,
      totalFrames: Number($("#clip-frames")?.value) || state.totalFrames,
      loop: Boolean($("#clip-loop")?.checked),
      bones: state.bones,
      parts: state.parts.map((p) => ({
        id: p.id, name: p.name, bone: p.bone, shape: p.shape === "customMesh" ? "box" : p.shape,
        pos: p.pos, rot: p.rot || [0, 0, 0], size: p.size, color: p.color, opacity: p.opacity,
        topScale: p.topScale, sides: p.sides, roughness: p.roughness, metalness: p.metalness,
        emissive: p.emissive || null, flatShading: Boolean(p.flatShading)
      })),
      tracks: state.tracks
    };
  }

  function stringToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function saveTextFileViaHost(filename, textContent) {
    if (window.parent && window.parent !== window) {
      const id = "save_" + (bridgeReqSeq++);
      window.parent.postMessage({
        type: "cloudcode-save-file",
        id,
        filename,
        base64: stringToBase64(textContent)
      }, "*");
      return;
    }
    const blob = new Blob([textContent], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function showExportStatus(text, kind) {
    const box = $("#export-status-box");
    if (!box) return;
    box.textContent = text;
    box.className = "export-status" + (kind ? " " + kind : "");
  }

  function sendLiveToRobloxStudio(includeRig) {
    const proj = getCurrentProjectObject();
    const luau = RBX.buildRobloxSendLuau(proj, { includeRig });
    if (!window.parent || window.parent === window) {
      showExportStatus("Not hosted inside CloudCode Desktop — use Copy Luau or Save .RBXMX instead.", "err");
      return;
    }
    const id = "rbx_" + (bridgeReqSeq++);
    showExportStatus("Sending to connected Roblox Studio via CloudCode MCP...", "");
    const timer = setTimeout(() => {
      pendingBridge.delete(id);
      showExportStatus("Timed out waiting for Roblox Studio MCP. Make sure Roblox Studio is open and connected.", "err");
    }, 25000);

    pendingBridge.set(id, (res) => {
      clearTimeout(timer);
      if (res && res.ok) {
        showExportStatus(res.message || "Exported to Roblox Studio successfully!", "ok");
        toast("Sent to Roblox Studio!", "ok");
      } else {
        showExportStatus((res && res.error) || "Failed to send to Roblox Studio. Check MCP connection in CloudCode.", "err");
      }
    });

    window.parent.postMessage({
      type: "cloudcode-animstudio-export-roblox",
      id,
      includeRig: Boolean(includeRig),
      animName: proj.name,
      luau
    }, "*");
  }

  function importFromStudio3D() {
    if (!window.parent || window.parent === window) {
      toast("Import from 3D Studio requires CloudCode Desktop host", "err");
      return;
    }
    const id = "imp3d_" + (bridgeReqSeq++);
    const timer = setTimeout(() => {
      pendingBridge.delete(id);
      toast("3D Studio has no active scene loaded yet. Open 3D Studio and load/build a model first.", "err");
    }, 4000);

    pendingBridge.set(id, (res) => {
      clearTimeout(timer);
      if (!res || !res.ok || !res.spec) {
        toast((res && res.error) || "Open a model in 3D Studio first, then click Import 3D Studio.", "err");
        return;
      }
      const extracted = RBX.extractPartsFromStudio3DSpec(res.spec);
      if (!extracted.length) {
        toast("3D Studio scene has no mesh parts to import.", "err");
        return;
      }
      state.parts = extracted;
      state.rigName = res.name || "Studio3D_Model";
      $("#clip-rigname").value = state.rigName;
      runAutoRig("auto");
      frameModel();
      toast(`Imported ${extracted.length} parts from 3D Studio and ran Auto-Rig!`, "ok");
    });

    window.parent.postMessage({ type: "cloudcode-animstudio-import-from-3d", id }, "*");
  }

  // =========================================================================
  // Event Wiring
  // =========================================================================
  $("#mode-switch").addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-mode]");
    if (!btn) return;
    state.mode = btn.dataset.mode;
    if (state.mode === "rig") state.selectedIKChainId = null;
    $$("#mode-switch .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    setInspectorTab(state.mode === "rig" ? "rig" : "pose");
    applyCurrentPoseToScene();
    refreshInspectorPose();
  });

  $("#gizmo-switch").addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-gizmo]");
    if (!btn) return;
    state.gizmoMode = btn.dataset.gizmo;
    $$("#gizmo-switch .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    applyCurrentPoseToScene();
  });

  $("#btn-load-template").addEventListener("click", () => {
    const kind = $("#rig-template-select").value;
    const defPreset = kind === "Dragon" ? "fly" : "walk";
    loadTemplate(kind, defPreset);
    // Select an animated extremity so 3D Motion Trail arc is visible immediately!
    const pick = state.bones.find((b) => /Wing_L_Outer|Head|RightHand|FrontLeg_L/.test(b.name));
    if (pick) selectBone(pick.name);
    toast(`Loaded ${kind} rig`, "ok");
  });
  $("#btn-import-3d").addEventListener("click", importFromStudio3D);
  $("#btn-import-model").addEventListener("click", () => $("#model-file-input").click());
  $("#model-file-input").addEventListener("change", (ev) => {
    const f = ev.target.files && ev.target.files[0];
    if (f) void importModelFile(f);
    ev.target.value = "";
  });
  $("#btn-autorig").addEventListener("click", () => runAutoRig($("#autorig-kind").value));

  // IK & Foot Pinning Toggles
  function setShowIK(on) {
    state.showIK = Boolean(on);
    if (!state.showIK) state.selectedIKChainId = null;
    else syncIKTargetsFromCurrentPose(false);
    refreshIKPanelUI();
    applyCurrentPoseToScene();
  }

  function setPinFeet(on) {
    state.pinFeet = Boolean(on);
    if (state.pinFeet) {
      syncIKTargetsFromCurrentPose(false);
      // Snap foot targets cleanly to floor level if close
      for (const ch of state.ikChains) {
        if (ch.isFoot && state.ikTargets[ch.id]) {
          state.ikTargets[ch.id][1] = Math.max(0, state.ikTargets[ch.id][1]);
        }
      }
      solvePinnedFeetIK();
      toast("Foot Pinning ON — move LowerTorso/Root and knees bend automatically", "ok");
    } else {
      toast("Foot Pinning OFF");
    }
    refreshIKPanelUI();
    applyCurrentPoseToScene();
    refreshInspectorPose();
  }

  $("#btn-toggle-ik").addEventListener("click", () => setShowIK(!state.showIK));
  $("#chk-ik-handles").addEventListener("change", (ev) => setShowIK(ev.target.checked));
  $("#btn-pin-feet").addEventListener("click", () => setPinFeet(!state.pinFeet));
  $("#chk-pin-feet").addEventListener("change", (ev) => setPinFeet(ev.target.checked));

  $("#ik-chain-list").addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-ik-chain]");
    if (!btn) return;
    selectIKChain(btn.dataset.ikChain);
  });

  $("#btn-ik-bake").addEventListener("click", () => {
    pushUndo("Bake IK Keys");
    let count = 0;
    for (const ch of state.ikChains) {
      if (state.selectedIKChainId && ch.id !== state.selectedIKChainId && !state.pinFeet) continue;
      bakeIKChainToKeyframes(ch);
      count++;
    }
    if (!count && state.ikChains.length) {
      for (const ch of state.ikChains) bakeIKChainToKeyframes(ch);
      count = state.ikChains.length;
    }
    toast(`Baked ${count} IK chain(s) to keyframes @ frame ${Math.round(state.currentFrame)}`, "ok");
  });

  $("#btn-ik-reset").addEventListener("click", () => {
    syncIKTargetsFromCurrentPose(false);
    applyCurrentPoseToScene();
    toast("Synced IK targets to current pose");
  });

  $("#btn-undo")?.addEventListener("click", performUndo);
  $("#btn-redo")?.addEventListener("click", performRedo);

  function toggleGizmoSpace() {
    state.gizmoSpace = state.gizmoSpace === "local" ? "world" : "local";
    const btn = $("#btn-space-toggle");
    if (btn) {
      btn.textContent = state.gizmoSpace === "local" ? "Local" : "World";
      btn.classList.toggle("active", state.gizmoSpace === "world");
    }
    applyCurrentPoseToScene();
    toast(`Gizmo Space: ${state.gizmoSpace === "local" ? "Local Bone Axes" : "World Axes"} (Y)`);
  }
  $("#btn-space-toggle")?.addEventListener("click", toggleGizmoSpace);

  function togglePinChain(chainId) {
    const id = chainId || state.selectedIKChainId;
    if (!id) {
      toast("Select an IK handle first, then press P to Pin/Unpin", "err");
      return;
    }
    const ch = state.ikChains.find((c) => c.id === id);
    if (!ch) return;
    if (state.pinnedChains.has(id)) {
      state.pinnedChains.delete(id);
      toast(`Unpinned ${ch.label}`);
    } else {
      syncIKTargetsFromCurrentPose("unpinned");
      state.pinnedChains.add(id);
      toast(`Pinned ${ch.label} in World Space (moves stay locked!)`, "ok");
    }
    refreshIKPanelUI();
    applyCurrentPoseToScene();
  }

  $("#ik-chain-list")?.addEventListener("dblclick", (ev) => {
    const btn = ev.target.closest("[data-ik-chain]");
    if (btn) togglePinChain(btn.dataset.ikChain);
  });

  $("#btn-toggle-trails")?.addEventListener("click", () => {
    state.showTrails = !state.showTrails;
    $("#btn-toggle-trails").classList.toggle("active", state.showTrails);
    applyCurrentPoseToScene();
    toast(state.showTrails ? "3D Motion Trails ON (Red=Past, Green=Future)" : "3D Motion Trails OFF");
  });

  $("#btn-toggle-com")?.addEventListener("click", () => {
    state.showCoM = !state.showCoM;
    $("#btn-toggle-com").classList.toggle("active", state.showCoM);
    applyCurrentPoseToScene();
    toast(state.showCoM ? "Center-of-Mass (CoM) Balance Plumb Line ON" : "Center-of-Mass OFF");
  });

  // Cascadeur Tween Machine / Breakdown Slider (SLERP blend between prev & next keyframes!)
  function applyTweenBreakdown(pct, pushHistory) {
    const t = Number(pct) / 100;
    const wholeRig = Boolean($("#chk-tween-whole")?.checked);
    const targetBones = wholeRig
      ? state.bones.map((b) => b.name)
      : (state.selectedBone ? [state.selectedBone] : []);
    if (!targetBones.length) return;

    const curF = Math.round(state.currentFrame);
    let updated = 0;
    if (pushHistory) pushUndo(`Tween ${pct}%`);

    for (const bName of targetBones) {
      const list = (state.tracks[bName] || []).slice().sort((a, b) => a.frame - b.frame);
      const prev = list.filter((k) => k.frame < curF).pop();
      const next = list.find((k) => k.frame > curF);
      if (!prev || !next) continue;
      const blended = RBX.blendPoseSlerp(prev, next, t);
      state.livePose[bName] = blended;
      if (state.autoKey) insertKeyframe(bName, curF);
      updated++;
    }
    if (updated > 0) {
      syncIKTargetsFromCurrentPose("unpinned");
      applyCurrentPoseToScene();
      refreshInspectorPose();
      if ($("#tween-val")) $("#tween-val").textContent = `${pct}%`;
    } else if (pushHistory) {
      toast("Place playhead between 2 keyframes to use Tween Machine", "err");
    }
  }

  let tweenUndoArmed = false;
  $("#tween-slider")?.addEventListener("pointerdown", () => { tweenUndoArmed = true; });
  $("#tween-slider")?.addEventListener("input", (ev) => {
    const pct = Number(ev.target.value);
    if ($("#tween-val")) $("#tween-val").textContent = `${pct}%`;
    applyTweenBreakdown(pct, tweenUndoArmed);
    tweenUndoArmed = false;
  });
  $$(".tween-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const pct = Number(btn.dataset.tween);
      if ($("#tween-slider")) $("#tween-slider").value = String(pct);
      applyTweenBreakdown(pct, true);
    });
  });

  $("#btn-toggle-onion")?.addEventListener("click", () => {
    state.showOnion = !state.showOnion;
    $("#btn-toggle-onion").classList.toggle("active", state.showOnion);
    applyCurrentPoseToScene();
    toast(state.showOnion ? "Ghost / Onion Skin ON (Blue=Prev, Green=Next)" : "Ghost / Onion Skin OFF");
  });

  $("#btn-toggle-xray").addEventListener("click", () => {
    state.showBones = !state.showBones;
    $("#btn-toggle-xray").classList.toggle("active", state.showBones);
    applyCurrentPoseToScene();
  });
  $("#btn-reset-pose").addEventListener("click", () => {
    pushUndo("Reset Pose");
    for (const b of state.bones) state.livePose[b.name] = { rot: [0, 0, 0], pos: [0, 0, 0] };
    state.selectedIKChainId = null;
    syncIKTargetsFromCurrentPose(false);
    applyCurrentPoseToScene();
    refreshInspectorPose();
    toast("Pose reset to bind pose");
  });

  $("#bone-tree").addEventListener("click", (ev) => {
    const row = ev.target.closest(".bone-item[data-bone]");
    if (!row) return;
    selectBone(row.dataset.bone);
  });
  $("#btn-add-bone").addEventListener("click", () => { pushUndo("Add Bone"); addChildBone(); });
  $("#btn-del-bone").addEventListener("click", () => { pushUndo("Delete Bone"); deleteSelectedBone(); });
  $("#btn-rebind-parts").addEventListener("click", () => { pushUndo("Auto-Bind Parts"); autoBindPartsToCurrentBones(); });

  $$(".vp-cam-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const view = btn.dataset.cam;
      if (view === "persp") { cam.theta = Math.PI + 0.56; cam.phi = 1.24; }
      else if (view === "front") { cam.theta = Math.PI; cam.phi = Math.PI / 2; }
      else if (view === "side") { cam.theta = Math.PI / 2; cam.phi = Math.PI / 2; }
      else if (view === "top") { cam.theta = Math.PI; cam.phi = 0.1; }
      else if (view === "frame") { frameModel(); return; }
      updateCamera();
    });
  });

  function setInspectorTab(tabId) {
    $$(".insp-tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === tabId));
    $$(".insp-pane").forEach((p) => p.classList.toggle("active", p.id === `tab-${tabId}`));
  }
  $$(".insp-tab").forEach((t) => t.addEventListener("click", () => setInspectorTab(t.dataset.tab)));

  function bindPoseControl(prefix, field, idx) {
    const slider = $(`#${prefix}-slider`);
    const num = $(`#${prefix}-num`);
    let sliderUndoSnap = null;
    const applyVal = (raw, commitKey) => {
      if (!state.selectedBone) return;
      const val = Number(raw);
      if (!Number.isFinite(val)) return;
      const pose = getBonePose(state.selectedBone);
      pose[field][idx] = r2(val);
      if (slider) slider.value = String(pose[field][idx]);
      if (num) num.value = String(pose[field][idx]);
      if (state.pinFeet) solvePinnedFeetIK();
      applyCurrentPoseToScene();
      if (commitKey) {
        if (sliderUndoSnap) {
          pushUndoSnapshot(sliderUndoSnap);
          sliderUndoSnap = null;
        }
        if (state.autoKey) {
          insertKeyframe(state.selectedBone);
          if (state.pinFeet) {
            for (const ch of state.ikChains) if (ch.isFoot) bakeIKChainToKeyframes(ch);
          }
        }
      }
    };
    if (slider) {
      slider.addEventListener("pointerdown", () => {
        sliderUndoSnap = captureSnapshot(`Adjust ${state.selectedBone || "Bone"}`);
      });
      slider.addEventListener("input", () => applyVal(slider.value, false));
      slider.addEventListener("change", () => applyVal(slider.value, true));
    }
    if (num) {
      num.addEventListener("change", () => {
        pushUndo(`Set ${state.selectedBone || "Bone"}`);
        applyVal(num.value, true);
      });
    }
  }
  bindPoseControl("pose-rx", "rot", 0);
  bindPoseControl("pose-ry", "rot", 1);
  bindPoseControl("pose-rz", "rot", 2);
  bindPoseControl("pose-px", "pos", 0);
  bindPoseControl("pose-py", "pos", 1);
  bindPoseControl("pose-pz", "pos", 2);

  $("#btn-pose-key").addEventListener("click", () => {
    pushUndo("Insert Keyframe");
    insertKeyframe(state.selectedBone);
    toast(`Keyframed ${state.selectedBone} @ frame ${Math.round(state.currentFrame)}`, "ok");
  });
  $("#btn-pose-delkey").addEventListener("click", () => { pushUndo("Delete Keyframe"); deleteKeyframe(state.selectedBone); });
  $("#btn-pose-copy").addEventListener("click", () => {
    if (!state.selectedBone) return;
    const p = getBonePose(state.selectedBone);
    state.copiedPose = { rot: [...p.rot], pos: [...p.pos] };
    toast(`Copied pose from ${state.selectedBone}`);
  });
  $("#btn-pose-paste").addEventListener("click", () => {
    if (!state.selectedBone || !state.copiedPose) return;
    pushUndo("Paste Pose");
    state.livePose[state.selectedBone] = { rot: [...state.copiedPose.rot], pos: [...state.copiedPose.pos] };
    if (state.autoKey) insertKeyframe(state.selectedBone);
    applyCurrentPoseToScene();
    refreshInspectorPose();
    toast(`Pasted pose to ${state.selectedBone}`, "ok");
  });
  $("#btn-pose-mirror").addEventListener("click", mirrorSelectedBonePose);
  $("#btn-pose-zero").addEventListener("click", () => {
    if (!state.selectedBone) return;
    pushUndo("Zero Bone");
    state.livePose[state.selectedBone] = { rot: [0, 0, 0], pos: [0, 0, 0] };
    if (state.autoKey) insertKeyframe(state.selectedBone);
    applyCurrentPoseToScene();
    refreshInspectorPose();
  });

  // Direct Rigging Inspector Apply + Part Binding
  $("#btn-apply-bone-edit").addEventListener("click", () => {
    const b = state.bones.find((x) => x.name === state.selectedBone);
    if (!b) return;
    const oldName = b.name;
    const newName = ($("#rig-bone-name").value || "").trim() || oldName;
    if (newName !== oldName && state.bones.some((x) => x.name === newName)) {
      toast("A bone with that name already exists", "err");
      return;
    }
    pushUndo("Edit Bone");
    if (newName !== oldName) {
      b.name = newName;
      for (const other of state.bones) if (other.parent === oldName) other.parent = newName;
      for (const p of state.parts) if (p.bone === oldName) p.bone = newName;
      if (state.tracks[oldName]) {
        state.tracks[newName] = state.tracks[oldName];
        delete state.tracks[oldName];
      }
      state.selectedBone = newName;
    }
    const nextParent = $("#rig-bone-parent").value || null;
    if (nextParent !== b.name) b.parent = nextParent;
    b.head = [r2($("#rig-hx").value), r2($("#rig-hy").value), r2($("#rig-hz").value)];
    b.tail = [r2($("#rig-tx").value), r2($("#rig-ty").value), r2($("#rig-tz").value)];
    rebuildBoneOverlay();
    rebuildIKChains(true);
    applyCurrentPoseToScene();
    refreshAllUI();
    toast(`Updated bone "${b.name}"`, "ok");
  });

  $("#rig-parts-list").addEventListener("click", (ev) => {
    const row = ev.target.closest(".part-bind-row[data-part-id]");
    if (!row || !state.selectedBone) return;
    const part = state.parts.find((p) => p.id === row.dataset.partId);
    if (!part) return;
    pushUndo("Bind Mesh Part");
    part.bone = state.selectedBone;
    part.perVertexSkin = false;
    applyCurrentPoseToScene();
    refreshAllUI();
    toast(`Bound "${part.name}" → ${state.selectedBone}`, "ok");
  });

  // Clip Metadata & Presets
  $("#clip-fps").addEventListener("change", () => {
    state.fps = Number($("#clip-fps").value) || 30;
    refreshPlayheadAndReadout();
  });
  $("#clip-frames").addEventListener("change", () => {
    state.totalFrames = clamp(Math.round(Number($("#clip-frames").value) || 30), 6, 600);
    $("#clip-frames").value = String(state.totalFrames);
    state.currentFrame = clamp(state.currentFrame, 0, state.totalFrames);
    refreshTimelineUI();
  });
  $("#clip-loop").addEventListener("change", () => { state.loop = $("#clip-loop").checked; });

  $("#preset-grid").addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-preset]");
    if (!btn) return;
    const preset = btn.dataset.preset;
    pushUndo(`Preset ${preset}`);
    state.tracks = RBX.generatePresetTracks(state.bones, preset, state.totalFrames);
    state.clipName = `${state.rigType}_${preset.charAt(0).toUpperCase() + preset.slice(1)}`;
    $("#clip-name").value = state.clipName;
    setFrame(0);
    refreshTimelineUI();
    toast(`Generated editable "${preset}" keyframes`, "ok");
  });

  $("#btn-clear-keys").addEventListener("click", () => {
    pushUndo("Clear All Keys");
    state.tracks = {};
    setFrame(0);
    refreshTimelineUI();
    toast("Cleared all keyframes");
  });

  // Save / Load Project JSON
  $("#btn-save-project").addEventListener("click", () => {
    const proj = getCurrentProjectObject();
    saveTextFileViaHost(`${proj.name}.json`, JSON.stringify(proj, null, 2));
    toast(`Saved ${proj.name}.json`, "ok");
  });
  $("#btn-load-project").addEventListener("click", () => $("#project-file-input").click());
  $("#project-file-input").addEventListener("change", (ev) => {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const proj = JSON.parse(String(reader.result || "{}"));
        if (!Array.isArray(proj.bones) || !proj.bones.length) throw new Error("Invalid project file");
        state.rigType = proj.rigType || "Custom";
        state.rigName = proj.rigName || "LoadedRig";
        state.clipName = proj.name || "LoadedAnim";
        state.priority = proj.priority || "Action";
        state.fps = Number(proj.fps) || 30;
        state.totalFrames = Number(proj.totalFrames) || 30;
        state.loop = proj.loop !== false;
        state.bones = proj.bones;
        state.parts = Array.isArray(proj.parts) ? proj.parts : [];
        state.tracks = proj.tracks || {};
        state.selectedBone = state.bones[0]?.name || null;
        clearUndoHistory();
        $("#clip-name").value = state.clipName;
        $("#clip-rigname").value = state.rigName;
        $("#clip-priority").value = state.priority;
        $("#clip-fps").value = String(state.fps);
        $("#clip-frames").value = String(state.totalFrames);
        $("#clip-loop").checked = state.loop;
        syncPoseFromTimeline();
        rebuildSceneMeshesAndBones();
        frameModel();
        refreshAllUI();
        toast(`Loaded project "${state.clipName}"`, "ok");
      } catch (err) {
        toast("Failed to load project JSON: " + err.message, "err");
      }
    };
    reader.readAsText(file);
    ev.target.value = "";
  });

  // Timeline View Switcher (Dope Sheet | Graph Editor)
  $("#tl-view-switch").addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-tl-view]");
    if (!btn) return;
    state.timelineView = btn.dataset.tlView;
    $$("#tl-view-switch .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    $("#tl-dopesheet-wrap").classList.toggle("hidden", state.timelineView !== "dopesheet");
    $("#tl-curves-wrap").classList.toggle("hidden", state.timelineView !== "curves");
    refreshTimelineUI();
  });

  // Graph Editor Axis Filter & Easing Quick Buttons
  $$(".curve-axis-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const axis = Number(btn.dataset.curveAxis);
      state.curveAxes[axis] = !state.curveAxes[axis];
      btn.classList.toggle("active", state.curveAxes[axis]);
      drawCurveEditor();
    });
  });

  $$(".curve-ease-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!state.selectedBone) return;
      const style = btn.dataset.ease;
      const list = state.tracks[state.selectedBone] || [];
      const targetFrame = state.selectedCurveKey && state.selectedCurveKey.bone === state.selectedBone
        ? state.selectedCurveKey.frame
        : Math.round(state.currentFrame);
      const kf = list.find((k) => Math.round(k.frame) === Math.round(targetFrame));
      if (kf) {
        pushUndo(`Easing ${style}`);
        kf.easingStyle = style;
        if ($("#pose-easing-style")) $("#pose-easing-style").value = style;
        drawCurveEditor();
        toast(`Set ${state.selectedBone} @ F${kf.frame} easing → ${style}`);
      } else {
        toast("Click a keyframe dot on the curve first to change its easing", "err");
      }
    });
  });

  // Timeline Playback (runs RAF ONLY while playing!)
  function stopPlaybackLoop() {
    if (playRafId) {
      cancelAnimationFrame(playRafId);
      playRafId = 0;
    }
  }

  function startPlaybackLoop() {
    if (playRafId || !state.playing || !state.visible || document.hidden) return;
    state.playLastTs = performance.now();
    playRafId = requestAnimationFrame(playTick);
  }

  function playTick(ts) {
    if (!state.playing || !state.visible || document.hidden) {
      playRafId = 0;
      return;
    }
    playRafId = requestAnimationFrame(playTick);

    const dt = Math.min(0.1, Math.max(0, (ts - state.playLastTs) / 1000));
    state.playLastTs = ts;
    let nextF = state.currentFrame + dt * state.fps;
    if (nextF > state.totalFrames) {
      if (state.loop) nextF = nextF % state.totalFrames;
      else {
        nextF = state.totalFrames;
        togglePlay();
      }
    }
    state.currentFrame = nextF;
    syncPoseFromTimeline();
    applyCurrentPoseToScene();
    refreshPlayheadAndReadout();
    if (state.timelineView === "curves") drawCurveEditor();
    renderer.render(scene, camera);
  }

  function togglePlay() {
    state.playing = !state.playing;
    const btn = $("#tl-play");
    btn.classList.toggle("playing", state.playing);
    btn.textContent = state.playing ? "Pause" : "Play";
    if (state.playing) startPlaybackLoop();
    else {
      stopPlaybackLoop();
      requestRender();
    }
  }

  $("#tl-play").addEventListener("click", togglePlay);
  $("#tl-start").addEventListener("click", () => setFrame(0));
  $("#tl-end").addEventListener("click", () => setFrame(state.totalFrames));
  $("#tl-prev-kf").addEventListener("click", () => {
    const all = new Set();
    for (const k of Object.keys(state.tracks)) (state.tracks[k] || []).forEach((x) => all.add(x.frame));
    const prev = Array.from(all).filter((f) => f < Math.round(state.currentFrame)).sort((a, b) => b - a);
    setFrame(prev.length ? prev[0] : 0);
  });
  $("#tl-next-kf").addEventListener("click", () => {
    const all = new Set();
    for (const k of Object.keys(state.tracks)) (state.tracks[k] || []).forEach((x) => all.add(x.frame));
    const next = Array.from(all).filter((f) => f > Math.round(state.currentFrame)).sort((a, b) => a - b);
    setFrame(next.length ? next[0] : state.totalFrames);
  });
  $("#tl-autokey").addEventListener("click", () => {
    state.autoKey = !state.autoKey;
    $("#tl-autokey").classList.toggle("active", state.autoKey);
    toast(state.autoKey ? "Auto-Key ON — edits auto-save keyframes" : "Auto-Key OFF");
  });
  $("#tl-insert-kf").addEventListener("click", () => {
    pushUndo("Insert Keyframe");
    insertKeyframe(state.selectedBone);
    toast(`Keyframed ${state.selectedBone} @ frame ${Math.round(state.currentFrame)}`, "ok");
  });
  $("#tl-key-all").addEventListener("click", () => {
    pushUndo("Key All Bones");
    for (const b of state.bones) insertKeyframe(b.name);
    toast(`Keyframed all ${state.bones.length} bones @ frame ${Math.round(state.currentFrame)}`, "ok");
  });
  $("#tl-delete-kf").addEventListener("click", () => { pushUndo("Delete Keyframe"); deleteKeyframe(state.selectedBone); });

  // Ruler scrubbing
  const rulerEl = $("#tl-ruler");
  let scrubbing = false;
  function scrubFromClientX(clientX) {
    const rect = rulerEl.getBoundingClientRect();
    const frac = clamp((clientX - rect.left - 8) / Math.max(1, rect.width - 16), 0, 1);
    setFrame(Math.round(frac * state.totalFrames));
  }
  rulerEl.addEventListener("pointerdown", (ev) => {
    scrubbing = true;
    rulerEl.setPointerCapture(ev.pointerId);
    scrubFromClientX(ev.clientX);
  });
  rulerEl.addEventListener("pointermove", (ev) => { if (scrubbing) scrubFromClientX(ev.clientX); });
  rulerEl.addEventListener("pointerup", () => { scrubbing = false; });

  // Dope Sheet diamond click/drag + double-click (with Undo)
  let draggingDiamond = null;
  $("#tl-tracks").addEventListener("pointerdown", (ev) => {
    const dia = ev.target.closest(".tl-diamond");
    if (dia) {
      const bone = dia.dataset.bone;
      const frame = Number(dia.dataset.frame);
      selectBone(bone);
      setFrame(frame);
      draggingDiamond = { bone, origFrame: frame, lane: dia.parentElement, undoSnap: captureSnapshot("Move Keyframe"), moved: false };
      return;
    }
    const row = ev.target.closest(".tl-track-row[data-bone]");
    if (row) selectBone(row.dataset.bone);
  });
  window.addEventListener("pointermove", (ev) => {
    if (!draggingDiamond) return;
    const rect = draggingDiamond.lane.getBoundingClientRect();
    const frac = clamp((ev.clientX - rect.left - 8) / Math.max(1, rect.width - 16), 0, 1);
    const nextF = Math.round(frac * state.totalFrames);
    const list = state.tracks[draggingDiamond.bone] || [];
    const kf = list.find((k) => k.frame === draggingDiamond.origFrame);
    if (kf && nextF !== kf.frame && !list.some((k) => k.frame === nextF)) {
      draggingDiamond.moved = true;
      kf.frame = nextF;
      draggingDiamond.origFrame = nextF;
      list.sort((a, b) => a.frame - b.frame);
      setFrame(nextF);
      refreshTimelineUI();
    }
  });
  window.addEventListener("pointerup", () => {
    if (draggingDiamond && draggingDiamond.moved) pushUndoSnapshot(draggingDiamond.undoSnap);
    draggingDiamond = null;
  });

  $("#tl-tracks").addEventListener("dblclick", (ev) => {
    const lane = ev.target.closest(".tl-track-lane[data-bone]");
    if (!lane) return;
    const rect = lane.getBoundingClientRect();
    const frac = clamp((ev.clientX - rect.left - 8) / Math.max(1, rect.width - 16), 0, 1);
    const f = Math.round(frac * state.totalFrames);
    pushUndo("Add Keyframe");
    selectBone(lane.dataset.bone);
    setFrame(f);
    insertKeyframe(lane.dataset.bone, f);
  });

  // Export Modal Events
  const expModal = $("#export-modal");
  $("#btn-open-export").addEventListener("click", () => {
    $("#export-status-box").className = "export-status hidden";
    expModal.classList.remove("hidden");
  });
  $("#btn-close-export").addEventListener("click", () => expModal.classList.add("hidden"));
  expModal.addEventListener("click", (ev) => { if (ev.target === expModal) expModal.classList.add("hidden"); });

  $("#exp-live-anim").addEventListener("click", () => sendLiveToRobloxStudio(false));
  $("#exp-live-rig-anim").addEventListener("click", () => sendLiveToRobloxStudio(true));

  $("#exp-rbxmx-anim").addEventListener("click", () => {
    const proj = getCurrentProjectObject();
    const xml = RBX.buildKeyframeSequenceRBXMX(proj);
    saveTextFileViaHost(`${proj.name}.rbxmx`, xml);
    showExportStatus(`Exported ${proj.name}.rbxmx — drag it into Roblox Studio Explorer!`, "ok");
  });
  $("#exp-rbxmx-rig").addEventListener("click", () => {
    const proj = getCurrentProjectObject();
    const xml = RBX.buildRiggedModelRBXMX(proj);
    saveTextFileViaHost(`${proj.rigName}_Rigged.rbxmx`, xml);
    showExportStatus(`Exported ${proj.rigName}_Rigged.rbxmx (Model + Motor6Ds + AnimSaves)!`, "ok");
  });
  $("#exp-copy-luau").addEventListener("click", async () => {
    const proj = getCurrentProjectObject();
    const luau = RBX.buildRobloxSendLuau(proj, { includeRig: true });
    try {
      await navigator.clipboard.writeText(luau);
      showExportStatus("Copied Roblox Studio Luau script to clipboard! Paste into Studio Command Bar.", "ok");
      toast("Luau script copied", "ok");
    } catch (_) {
      showExportStatus("Clipboard blocked — use Save .LUA Script instead.", "err");
    }
  });
  $("#exp-save-luau").addEventListener("click", () => {
    const proj = getCurrentProjectObject();
    const luau = RBX.buildRobloxSendLuau(proj, { includeRig: true });
    saveTextFileViaHost(`${proj.name}_Roblox.lua`, luau);
    showExportStatus(`Saved ${proj.name}_Roblox.lua`, "ok");
  });

  // Blender + Eclipse / Roblox Studio Keyboard Shortcuts
  window.addEventListener("keydown", (ev) => {
    if (ev.target && /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName)) return;

    // 1) Active Blender Modal Transform (R / R+R / G + X/Y/Z + numeric entry + Enter/Esc)
    if (modalTx) {
      const k = ev.key.toLowerCase();
      if (ev.key === "Escape") {
        ev.preventDefault();
        cancelModalTransform();
        return;
      }
      if (ev.key === "Enter") {
        ev.preventDefault();
        confirmModalTransform();
        return;
      }
      if (k === "x" || k === "y" || k === "z") {
        ev.preventDefault();
        // Blender standard: X = World X, XX = Local X, XXX = Free/View!
        if (modalTx.axis === k && modalTx.axisSpace === "world") {
          modalTx.axisSpace = "local";
        } else if (modalTx.axis === k && modalTx.axisSpace === "local") {
          modalTx.axis = modalTx.kind === "rotate" ? "view" : "free";
          modalTx.axisSpace = "world";
        } else {
          modalTx.axis = k;
          modalTx.axisSpace = "world";
        }
        updateModalHud();
        applyModalTransformFromPointer(lastPointerClient.x, lastPointerClient.y);
        return;
      }
      if (k === "r" && modalTx.kind === "rotate") {
        ev.preventDefault();
        startModalTransform("rotate"); // toggles R+R Trackball
        return;
      }
      if (/^[0-9.\-]$/.test(ev.key)) {
        ev.preventDefault();
        modalTx.typedStr += ev.key;
        applyModalTransformFromPointer(lastPointerClient.x, lastPointerClient.y);
        return;
      }
      if (ev.key === "Backspace") {
        ev.preventDefault();
        modalTx.typedStr = modalTx.typedStr.slice(0, -1);
        applyModalTransformFromPointer(lastPointerClient.x, lastPointerClient.y);
        return;
      }
      return;
    }

    // 2) Undo / Redo (Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z)
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey) {
      const k = ev.key.toLowerCase();
      if (k === "z" && !ev.shiftKey) { ev.preventDefault(); performUndo(); return; }
      if (k === "y" || (k === "z" && ev.shiftKey)) { ev.preventDefault(); performRedo(); return; }
      if (k === "c") { ev.preventDefault(); $("#btn-pose-copy")?.click(); return; }
      if (k === "v") { ev.preventDefault(); $("#btn-pose-paste")?.click(); return; }
    }

    // 3) Transport, Keyframing & Frame Stepping (Eclipse / Moon Animator)
    if (ev.code === "Space") {
      ev.preventDefault();
      togglePlay();
    } else if (ev.key === "ArrowLeft") {
      ev.preventDefault();
      if (ev.shiftKey) $("#tl-prev-kf")?.click();
      else setFrame(Math.round(state.currentFrame) - 1);
    } else if (ev.key === "ArrowRight") {
      ev.preventDefault();
      if (ev.shiftKey) $("#tl-next-kf")?.click();
      else setFrame(Math.round(state.currentFrame) + 1);
    } else if (ev.key === "i" || ev.key === "I" || ev.key === "k" || ev.key === "K") {
      ev.preventDefault();
      pushUndo("Insert Keyframe");
      insertKeyframe(state.selectedBone);
      toast(`Keyframed ${state.selectedBone} @ frame ${Math.round(state.currentFrame)}`, "ok");
    } else if (ev.key === "Delete") {
      pushUndo("Delete Keyframe");
      deleteKeyframe(state.selectedBone);
    } else if (ev.shiftKey && (ev.key === "m" || ev.key === "M")) {
      ev.preventDefault();
      mirrorSelectedBonePose();
    } else if (ev.key === "y" || ev.key === "Y") {
      ev.preventDefault();
      toggleGizmoSpace();
    } else if (ev.key === "p" || ev.key === "P") {
      ev.preventDefault();
      togglePinChain(state.selectedIKChainId);
    } else if (ev.key === "r" || ev.key === "R") {
      ev.preventDefault();
      if (ev.altKey) {
        if (ev.shiftKey) {
          $("#btn-reset-pose")?.click();
        } else if (state.selectedBone) {
          pushUndo("Reset Bone Rotation");
          getBonePose(state.selectedBone).rot = [0, 0, 0];
          if (state.autoKey) insertKeyframe(state.selectedBone);
          applyCurrentPoseToScene();
          refreshInspectorPose();
          toast(`Cleared rotation on ${state.selectedBone}`);
        }
      } else {
        startModalTransform("rotate");
      }
    } else if (ev.key === "g" || ev.key === "G") {
      ev.preventDefault();
      if (ev.altKey && state.selectedBone) {
        pushUndo("Reset Bone Position");
        getBonePose(state.selectedBone).pos = [0, 0, 0];
        if (state.autoKey) insertKeyframe(state.selectedBone);
        applyCurrentPoseToScene();
        refreshInspectorPose();
        toast(`Cleared position on ${state.selectedBone}`);
      } else {
        startModalTransform("move");
      }
    }
  });

  // Host Messages
  window.addEventListener("message", (ev) => {
    const msg = ev && ev.data;
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "cloudcode-theme" && msg.theme) {
      document.documentElement.setAttribute("data-theme", String(msg.theme));
      return;
    }
    if (msg.type === "cloudcode-animstudio-visibility") {
      state.visible = Boolean(msg.visible) && !document.hidden;
      if (state.visible) {
        if (state.playing) startPlaybackLoop();
        else requestRender();
      } else {
        stopPlaybackLoop();
      }
      return;
    }
    if (msg.type === "cloudcode-potato-mode") {
      state.potatoMode = Boolean(msg.enabled);
      renderer.setPixelRatio(state.potatoMode ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.shadowMap.enabled = !state.potatoMode;
      requestRender();
      return;
    }
    if ((msg.type === "cloudcode-animstudio-export-result" || msg.type === "cloudcode-animstudio-import-result") && msg.id) {
      const cb = pendingBridge.get(String(msg.id));
      if (cb) {
        pendingBridge.delete(String(msg.id));
        cb(msg);
      }
    }
  });

  // Resize & Visibility
  function handleResize() {
    const w = Math.max(100, vpWrap.clientWidth);
    const h = Math.max(100, vpWrap.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    drawRuler();
    refreshPlayheadAndReadout();
    if (state.timelineView === "curves") drawCurveEditor();
    requestRender();
  }
  window.addEventListener("resize", handleResize);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopPlaybackLoop();
    else if (state.visible) {
      if (state.playing) startPlaybackLoop();
      else requestRender();
    }
  });

  // Bootstrap
  const params = new URLSearchParams(window.location.search);
  if (params.get("theme")) document.documentElement.setAttribute("data-theme", params.get("theme"));
  if (params.get("potato") === "1") {
    state.potatoMode = true;
    renderer.setPixelRatio(1);
    renderer.shadowMap.enabled = false;
  }

  updateCamera();
  loadTemplate("R15", "walk");
  handleResize();
  requestRender();
})();
