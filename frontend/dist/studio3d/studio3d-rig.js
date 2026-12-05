/* SPDX-License-Identifier: MIT */
/* CloudCode 3D Studio — Clean-room Skeletal Auto-Rigging, Procedural Gait & Skeleton Overlay */
(function () {
  "use strict";

  const DEG2RAD = Math.PI / 180;
  const CLIP_DEFS = {
    idle:  { label: "Idle",  duration: 2.0 },
    walk:  { label: "Walk",  duration: 1.0 },
    happy: { label: "Happy", duration: 1.6 }
  };

  function round4(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return 0;
    const r = Math.round(v * 10000) / 10000;
    return Object.is(r, -0) ? 0 : r;
  }

  function isRigExcluded(node) {
    if (!node) return true;
    const ud = node.userData || {};
    return Boolean(ud.isHelper || ud.isSelectionHelper || ud.excludeFromExport || node.name === "__RigOverlay__");
  }

  function collectRigMeshes(modelRoot) {
    const meshes = [];
    if (!modelRoot) return meshes;
    modelRoot.traverse((node) => {
      if (isRigExcluded(node)) return;
      if (node.isMesh && node.visible !== false && node.geometry && node.geometry.attributes && node.geometry.attributes.position) {
        meshes.push(node);
      }
    });
    return meshes;
  }

  function captureBindPose(modelRoot) {
    if (!modelRoot) return;
    modelRoot.updateMatrixWorld(true);
    const meshes = collectRigMeshes(modelRoot);
    for (const m of meshes) {
      if (!m.userData._rigBindCaptured) {
        m.userData._rigBindPos = m.position.clone();
        m.userData._rigBindQuat = m.quaternion.clone();
        m.userData._rigBindScale = m.scale.clone();
        m.userData._rigBindWorld = m.matrixWorld.clone();
        const pWorld = m.parent ? m.parent.matrixWorld : new THREE.Matrix4();
        m.userData._rigBindParentWorldInv = pWorld.clone().invert();
        m.userData._rigBindCaptured = true;
      }
    }
  }

  function clearBindPose(modelRoot) {
    if (!modelRoot) return;
    modelRoot.traverse((m) => {
      if (!m.userData) return;
      delete m.userData._rigBindPos;
      delete m.userData._rigBindQuat;
      delete m.userData._rigBindScale;
      delete m.userData._rigBindWorld;
      delete m.userData._rigBindParentWorldInv;
      delete m.userData._rigBindCaptured;
    });
  }

  function resetToBindPose(modelRoot) {
    if (!modelRoot) return;
    modelRoot.traverse((m) => {
      if (!m.isMesh || !m.userData || !m.userData._rigBindCaptured) return;
      if (m.userData._rigBindPos) m.position.copy(m.userData._rigBindPos);
      if (m.userData._rigBindQuat) m.quaternion.copy(m.userData._rigBindQuat);
      if (m.userData._rigBindScale) m.scale.copy(m.userData._rigBindScale);
      m.updateMatrix();
    });
    modelRoot.updateMatrixWorld(true);
  }

  function computeMeshInfos(modelRoot) {
    modelRoot.updateMatrixWorld(true);
    const meshes = collectRigMeshes(modelRoot);
    const infos = [];
    for (const mesh of meshes) {
      const box = new THREE.Box3().setFromObject(mesh);
      if (box.isEmpty()) continue;
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const pathParts = [];
      let cur = mesh;
      while (cur && cur !== modelRoot) {
        if (cur.name) pathParts.unshift(cur.name);
        cur = cur.parent;
      }
      infos.push({
        mesh,
        uuid: mesh.uuid,
        name: mesh.name || "Part",
        fullPath: pathParts.join("/").toLowerCase(),
        box,
        center,
        size
      });
    }
    return infos;
  }

  function mergeBoxes(list) {
    const out = new THREE.Box3();
    for (const item of list) {
      out.union(item.box);
    }
    return out;
  }

  function pointToSegmentDistSq(p, a, b) {
    const vx = b[0] - a[0], vy = b[1] - a[1], vz = b[2] - a[2];
    const wx = p.x - a[0], wy = p.y - a[1], wz = p.z - a[2];
    const lenSq = vx * vx + vy * vy + vz * vz;
    let t = lenSq > 1e-8 ? (wx * vx + wy * vy + wz * vz) / lenSq : 0;
    t = Math.max(0, Math.min(1, t));
    const dx = wx - t * vx, dy = wy - t * vy, dz = wz - t * vz;
    return dx * dx + dy * dy + dz * dz;
  }

  function bindRemainingMeshes(infos, bones, existingBindings) {
    const bindings = { ...existingBindings };
    const candidates = bones.filter((b) => b.role !== "root");
    const fallbackBones = candidates.length ? candidates : bones;

    for (const info of infos) {
      if (bindings[info.uuid]) continue;
      let bestName = fallbackBones[0] ? fallbackBones[0].name : "Root";
      let bestDist = Infinity;
      for (const bone of fallbackBones) {
        const dSq = pointToSegmentDistSq(info.center, bone.head, bone.tail);
        if (dSq < bestDist) {
          bestDist = dSq;
          bestName = bone.name;
        }
      }
      bindings[info.uuid] = bestName;
    }
    return bindings;
  }

  function autoDetectPreset(modelRoot) {
    const infos = computeMeshInfos(modelRoot);
    if (!infos.length) return "quadruped";
    const fullBox = mergeBoxes(infos);
    const size = fullBox.getSize(new THREE.Vector3());
    const joined = infos.map((i) => i.fullPath).join(" ");
    if (/(frontleg|hindleg|frontpaw|hindpaw|haunch|snout|muzzle|tail|puppy|dog|fox|cat|wolf|bear)/i.test(joined)) {
      return "quadruped";
    }
    if (/(arm|pelvis|torso|shoulder|humanoid|character|r15|r6)/i.test(joined) && size.y >= size.z) {
      return "biped";
    }
    return size.z > size.y * 0.88 ? "quadruped" : "biped";
  }

  function matchSide(info, wantSideSign) {
    const n = info.name.toLowerCase();
    if (/(^|[_.\-])r$/.test(n) || /right/.test(info.fullPath)) return wantSideSign > 0;
    if (/(^|[_.\-])l$/.test(n) || /left/.test(info.fullPath)) return wantSideSign < 0;
    return wantSideSign > 0 ? info.center.x >= 0 : info.center.x < 0;
  }

  function buildQuadrupedRig(modelRoot) {
    clearBindPose(modelRoot);
    captureBindPose(modelRoot);
    const infos = computeMeshInfos(modelRoot);
    if (!infos.length) return null;

    const fullBox = mergeBoxes(infos);
    const min = fullBox.min;
    const max = fullBox.max;
    const sz = fullBox.getSize(new THREE.Vector3());
    const ctr = fullBox.getCenter(new THREE.Vector3());

    const torsoList = infos.filter((i) => /^(torso|body|belly|flank|back|chest|collar|tag|neckbridge)/i.test(i.name) || /haunch/i.test(i.name) || i.fullPath.startsWith("torso/") || i.fullPath.startsWith("collar/"));
    const headAll = infos.filter((i) => (i.fullPath.startsWith("head/") || /(head|skull|crown|cheek|muzzle|snout|jowl|jaw|tongue|nose|eye|eyebrow|blush|neck)/i.test(i.name)) && !/^neckbridge/i.test(i.name));
    const jawList = infos.filter((i) => /(lowerjaw|jaw|tongue)/i.test(i.name));
    const headList = headAll.filter((i) => !jawList.includes(i));
    const earR = infos.filter((i) => /ear/i.test(i.fullPath) && matchSide(i, +1));
    const earL = infos.filter((i) => /ear/i.test(i.fullPath) && matchSide(i, -1));
    const tailAll = infos.filter((i) => /tail/i.test(i.fullPath));
    const frontR = infos.filter((i) => /(frontleg|frontpaw|fronttoegroove|frontarm)/i.test(i.name) && matchSide(i, +1));
    const frontL = infos.filter((i) => /(frontleg|frontpaw|fronttoegroove|frontarm)/i.test(i.name) && matchSide(i, -1));
    const hindR = infos.filter((i) => /(hindleg|hindpaw|hindtoegroove|backleg|rearleg)/i.test(i.name) && matchSide(i, +1));
    const hindL = infos.filter((i) => /(hindleg|hindpaw|hindtoegroove|backleg|rearleg)/i.test(i.name) && matchSide(i, -1));

    const torsoBox = torsoList.length ? mergeBoxes(torsoList) : null;
    const headBox = headAll.length ? mergeBoxes(headAll) : null;
    const jawBox = jawList.length ? mergeBoxes(jawList) : null;

    const groundY = min.y;
    const bodyHead = torsoBox
      ? [round4(torsoBox.getCenter(new THREE.Vector3()).x), round4(torsoBox.min.y + torsoBox.getSize(new THREE.Vector3()).y * 0.45), round4(torsoBox.min.z + torsoBox.getSize(new THREE.Vector3()).z * 0.42)]
      : [round4(ctr.x), round4(groundY + sz.y * 0.38), round4(ctr.z)];
    const bodyTail = torsoBox
      ? [round4(bodyHead[0]), round4(torsoBox.min.y + torsoBox.getSize(new THREE.Vector3()).y * 0.62), round4(torsoBox.max.z - torsoBox.getSize(new THREE.Vector3()).z * 0.14)]
      : [round4(ctr.x), round4(groundY + sz.y * 0.48), round4(min.z + sz.z * 0.68)];

    const neckPivot = headBox
      ? [round4(headBox.getCenter(new THREE.Vector3()).x), round4(headBox.min.y + 0.02), round4(headBox.min.z + headBox.getSize(new THREE.Vector3()).z * 0.34)]
      : [round4(ctr.x), round4(groundY + sz.y * 0.56), round4(min.z + sz.z * 0.64)];
    const headTip = headBox
      ? [round4(neckPivot[0]), round4(headBox.max.y), round4(headBox.min.z + headBox.getSize(new THREE.Vector3()).z * 0.44)]
      : [round4(ctr.x), round4(max.y), round4(min.z + sz.z * 0.72)];

    const jawHead = jawBox
      ? [round4(jawBox.getCenter(new THREE.Vector3()).x), round4(jawBox.max.y), round4(jawBox.min.z + 0.02)]
      : [round4(neckPivot[0]), round4(neckPivot[1] + 0.06), round4(max.z - sz.z * 0.18)];
    const jawTail = jawBox
      ? [round4(jawBox.getCenter(new THREE.Vector3()).x), round4(jawBox.min.y + 0.01), round4(jawBox.max.z)]
      : [round4(neckPivot[0]), round4(neckPivot[1] + 0.03), round4(max.z)];

    const makeEarAnchors = (list, sign) => {
      if (list.length) {
        const eb = mergeBoxes(list);
        const es = eb.getSize(new THREE.Vector3());
        return {
          head: [round4(sign > 0 ? eb.min.x + 0.02 : eb.max.x - 0.02), round4(eb.max.y - 0.04), round4(eb.min.z + es.z * 0.5)],
          tail: [round4(sign > 0 ? eb.max.x - 0.02 : eb.min.x + 0.02), round4(eb.min.y), round4(eb.min.z + es.z * 0.5)]
        };
      }
      return {
        head: [round4(ctr.x + sign * sz.x * 0.34), round4(max.y - sz.y * 0.10), round4(min.z + sz.z * 0.66)],
        tail: [round4(ctr.x + sign * sz.x * 0.46), round4(max.y - sz.y * 0.36), round4(min.z + sz.z * 0.68)]
      };
    };
    const earLAnch = makeEarAnchors(earL, -1);
    const earRAnch = makeEarAnchors(earR, +1);

    const makeLegAnchors = (list, fallbackXSign, fallbackZFrac, hipRatio) => {
      if (list.length) {
        const lb = mergeBoxes(list);
        const ls = lb.getSize(new THREE.Vector3());
        const lx = lb.getCenter(new THREE.Vector3()).x;
        const lz = lb.min.z + ls.z * 0.48;
        return {
          head: [round4(lx), round4(lb.min.y + ls.y * hipRatio), round4(lz)],
          tail: [round4(lx), round4(lb.min.y), round4(lz)]
        };
      }
      const lx = ctr.x + fallbackXSign * sz.x * 0.22;
      const lz = min.z + sz.z * fallbackZFrac;
      return {
        head: [round4(lx), round4(groundY + sz.y * 0.34), round4(lz)],
        tail: [round4(lx), round4(groundY), round4(lz)]
      };
    };

    const flAnch = makeLegAnchors(frontL, -1, 0.64, 0.88);
    const frAnch = makeLegAnchors(frontR, +1, 0.64, 0.88);
    const hlAnch = makeLegAnchors(hindL, -1, 0.28, 0.72);
    const hrAnch = makeLegAnchors(hindR, +1, 0.28, 0.72);

    const tail1List = tailAll.filter((i) => /tail_1|tail_2|base|root/i.test(i.name));
    const tail2List = tailAll.filter((i) => !tail1List.includes(i));
    let tail1Head, tail1Tail, tail2Tail;
    if (tailAll.length) {
      const tb = mergeBoxes(tailAll);
      const t1b = tail1List.length ? mergeBoxes(tail1List) : tb;
      const t2b = tail2List.length ? mergeBoxes(tail2List) : tb;
      tail1Head = [round4(t1b.getCenter(new THREE.Vector3()).x), round4(t1b.min.y + 0.04), round4(t1b.max.z - 0.02)];
      tail1Tail = [round4(tb.getCenter(new THREE.Vector3()).x), round4((tb.min.y + tb.max.y) * 0.54), round4(tb.min.z + 0.04)];
      tail2Tail = [round4(t2b.getCenter(new THREE.Vector3()).x), round4(t2b.max.y), round4(t2b.max.z - 0.02)];
    } else {
      tail1Head = [round4(ctr.x), round4(groundY + sz.y * 0.44), round4(min.z + sz.z * 0.16)];
      tail1Tail = [round4(ctr.x), round4(groundY + sz.y * 0.64), round4(min.z + sz.z * 0.03)];
      tail2Tail = [round4(ctr.x), round4(groundY + sz.y * 0.82), round4(min.z + sz.z * 0.12)];
    }

    const bones = [
      { name: "Root",       parent: null,     head: [bodyHead[0], round4(groundY), bodyHead[2]], tail: [bodyHead[0], round4(groundY + Math.max(0.18, sz.y * 0.15)), bodyHead[2]], role: "root" },
      { name: "Body",       parent: "Root",   head: bodyHead,         tail: bodyTail,         role: "body" },
      { name: "Head",       parent: "Body",   head: neckPivot,        tail: headTip,          role: "head" },
      { name: "Jaw",        parent: "Head",   head: jawHead,          tail: jawTail,          role: "jaw" },
      { name: "Ear_L",      parent: "Head",   head: earLAnch.head,    tail: earLAnch.tail,    role: "ear_l" },
      { name: "Ear_R",      parent: "Head",   head: earRAnch.head,    tail: earRAnch.tail,    role: "ear_r" },
      { name: "Tail_1",     parent: "Body",   head: tail1Head,        tail: tail1Tail,        role: "tail_1" },
      { name: "Tail_2",     parent: "Tail_1", head: tail1Tail,        tail: tail2Tail,        role: "tail_2" },
      { name: "FrontLeg_L", parent: "Body",   head: flAnch.head,      tail: flAnch.tail,      role: "front_leg_l" },
      { name: "FrontLeg_R", parent: "Body",   head: frAnch.head,      tail: frAnch.tail,      role: "front_leg_r" },
      { name: "HindLeg_L",  parent: "Body",   head: hlAnch.head,      tail: hlAnch.tail,      role: "hind_leg_l" },
      { name: "HindLeg_R",  parent: "Body",   head: hrAnch.head,      tail: hrAnch.tail,      role: "hind_leg_r" }
    ];

    const explicitBindings = {};
    const bindList = (list, boneName) => {
      for (const item of list) explicitBindings[item.uuid] = boneName;
    };
    bindList(torsoList, "Body");
    bindList(headList, "Head");
    bindList(jawList, "Jaw");
    bindList(earL, "Ear_L");
    bindList(earR, "Ear_R");
    bindList(tail1List, "Tail_1");
    bindList(tail2List, "Tail_2");
    bindList(frontL, "FrontLeg_L");
    bindList(frontR, "FrontLeg_R");
    bindList(hindL, "HindLeg_L");
    bindList(hindR, "HindLeg_R");

    const bindings = bindRemainingMeshes(infos, bones, explicitBindings);
    return buildRigMetadata("quadruped", bones, bindings, infos);
  }

  function buildBipedRig(modelRoot) {
    clearBindPose(modelRoot);
    captureBindPose(modelRoot);
    const infos = computeMeshInfos(modelRoot);
    if (!infos.length) return null;

    const fullBox = mergeBoxes(infos);
    const min = fullBox.min;
    const max = fullBox.max;
    const sz = fullBox.getSize(new THREE.Vector3());
    const ctr = fullBox.getCenter(new THREE.Vector3());
    const gy = min.y;

    const headList = infos.filter((i) => /(head|skull|helmet|face|eye|hair|crown|hat|ear)/i.test(i.fullPath));
    const armR = infos.filter((i) => /(arm|hand|wing|shoulder)/i.test(i.fullPath) && matchSide(i, +1));
    const armL = infos.filter((i) => /(arm|hand|wing|shoulder)/i.test(i.fullPath) && matchSide(i, -1));
    const legR = infos.filter((i) => /(leg|foot|shoe|boot|thigh|calf|paw)/i.test(i.fullPath) && matchSide(i, +1));
    const legL = infos.filter((i) => /(leg|foot|shoe|boot|thigh|calf|paw)/i.test(i.fullPath) && matchSide(i, -1));
    const torsoList = infos.filter((i) => /(torso|chest|body|pelvis|waist|spine|cape|back)/i.test(i.fullPath));

    const pelvisY = gy + sz.y * 0.42;
    const shoulderY = gy + sz.y * 0.72;
    const neckY = gy + sz.y * 0.78;
    const headTopY = max.y;

    const bones = [
      { name: "Root",   parent: null,     head: [round4(ctr.x), round4(gy), round4(ctr.z)],                      tail: [round4(ctr.x), round4(gy + sz.y * 0.18), round4(ctr.z)], role: "root" },
      { name: "Pelvis", parent: "Root",   head: [round4(ctr.x), round4(pelvisY), round4(ctr.z)],                 tail: [round4(ctr.x), round4(gy + sz.y * 0.56), round4(ctr.z)], role: "pelvis" },
      { name: "Torso",  parent: "Pelvis", head: [round4(ctr.x), round4(gy + sz.y * 0.56), round4(ctr.z)],       tail: [round4(ctr.x), round4(neckY), round4(ctr.z)],            role: "body" },
      { name: "Head",   parent: "Torso",  head: [round4(ctr.x), round4(neckY), round4(ctr.z)],                 tail: [round4(ctr.x), round4(headTopY), round4(ctr.z)],         role: "head" },
      { name: "Arm_L",  parent: "Torso",  head: [round4(ctr.x - sz.x * 0.28), round4(shoulderY), round4(ctr.z)], tail: [round4(min.x + sz.x * 0.08), round4(pelvisY), round4(ctr.z)], role: "arm_l" },
      { name: "Arm_R",  parent: "Torso",  head: [round4(ctr.x + sz.x * 0.28), round4(shoulderY), round4(ctr.z)], tail: [round4(max.x - sz.x * 0.08), round4(pelvisY), round4(ctr.z)], role: "arm_r" },
      { name: "Leg_L",  parent: "Pelvis", head: [round4(ctr.x - sz.x * 0.16), round4(pelvisY), round4(ctr.z)],   tail: [round4(ctr.x - sz.x * 0.16), round4(gy), round4(ctr.z)],      role: "leg_l" },
      { name: "Leg_R",  parent: "Pelvis", head: [round4(ctr.x + sz.x * 0.16), round4(pelvisY), round4(ctr.z)],   tail: [round4(ctr.x + sz.x * 0.16), round4(gy), round4(ctr.z)],      role: "leg_r" }
    ];

    const explicitBindings = {};
    const bindList = (list, boneName) => {
      for (const item of list) explicitBindings[item.uuid] = boneName;
    };
    bindList(torsoList, "Torso");
    bindList(headList, "Head");
    bindList(armL, "Arm_L");
    bindList(armR, "Arm_R");
    bindList(legL, "Leg_L");
    bindList(legR, "Leg_R");

    const bindings = bindRemainingMeshes(infos, bones, explicitBindings);
    return buildRigMetadata("biped", bones, bindings, infos);
  }

  function buildCustomRig(modelRoot, bonesInput) {
    if (!Array.isArray(bonesInput) || !bonesInput.length) return null;
    clearBindPose(modelRoot);
    captureBindPose(modelRoot);
    const infos = computeMeshInfos(modelRoot);
    if (!infos.length) return null;

    const bones = [];
    const seen = new Set();
    for (let i = 0; i < bonesInput.length; i++) {
      const raw = bonesInput[i] || {};
      const name = String(raw.name || ("Bone_" + i)).trim();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      const h = Array.isArray(raw.head) ? raw.head : [0, 0, 0];
      const t = Array.isArray(raw.tail) ? raw.tail : [h[0], (Number(h[1]) || 0) + 0.25, h[2]];
      bones.push({
        name,
        parent: raw.parent ? String(raw.parent).trim() : null,
        head: [round4(h[0]), round4(h[1]), round4(h[2])],
        tail: [round4(t[0]), round4(t[1]), round4(t[2])],
        role: String(raw.role || name.toLowerCase()),
        targets: Array.isArray(raw.targets) ? raw.targets.map((s) => String(s).toLowerCase()) : null
      });
    }
    if (!bones.length) return null;

    // Ensure valid parent references
    for (const b of bones) {
      if (b.parent && !seen.has(b.parent)) b.parent = null;
    }

    const explicitBindings = {};
    for (const info of infos) {
      for (const b of bones) {
        if (!b.targets || !b.targets.length) continue;
        if (b.targets.some((pat) => info.name.toLowerCase().includes(pat) || info.fullPath.includes(pat))) {
          explicitBindings[info.uuid] = b.name;
          break;
        }
      }
    }
    const bindings = bindRemainingMeshes(infos, bones, explicitBindings);
    return buildRigMetadata("custom", bones, bindings, infos);
  }

  function buildRigMetadata(preset, bones, bindings, infos) {
    const boundByBone = {};
    const bindingsByName = {};
    for (const b of bones) boundByBone[b.name] = 0;
    let boundMeshes = 0;
    for (const info of infos) {
      const bName = bindings[info.uuid];
      if (bName && boundByBone[bName] !== undefined) {
        boundByBone[bName] += 1;
        boundMeshes += 1;
        bindingsByName[info.name] = bName;
      }
    }
    const cleanBones = bones.map((b) => ({
      name: b.name,
      parent: b.parent || null,
      head: [...b.head],
      tail: [...b.tail],
      role: b.role,
      boundCount: boundByBone[b.name] || 0
    }));
    return {
      preset,
      bones: cleanBones,
      bindings,
      bindingsByName,
      animations: Object.keys(CLIP_DEFS),
      boundMeshes,
      unboundCount: Math.max(0, infos.length - boundMeshes)
    };
  }

  function evaluateClipPose(rig, clipName, timeSec) {
    const pose = {};
    if (!rig || !Array.isArray(rig.bones)) return pose;
    const def = CLIP_DEFS[clipName];
    if (!def) return pose;

    const tau = Math.PI * 2;
    const phase = ((Number(timeSec) || 0) / def.duration) * tau;
    const s1 = Math.sin(phase);
    const c1 = Math.cos(phase);
    const s2 = Math.sin(phase * 2);
    const s3 = Math.sin(phase * 3);

    for (const bone of rig.bones) {
      const role = String(bone.role || bone.name || "").toLowerCase();
      let rx = 0, ry = 0, rz = 0, dx = 0, dy = 0, dz = 0;

      if (rig.preset === "biped" || role === "arm_l" || role === "arm_r" || role === "leg_l" || role === "leg_r" || role === "pelvis") {
        if (clipName === "idle") {
          if (role === "torso" || role === "body" || role === "pelvis") { dy = 0.014 * (0.5 + 0.5 * s1); }
          else if (role === "head") { rx = 2.5 * s1; ry = 5.0 * Math.sin(phase * 0.5); }
          else if (role === "arm_l") { rz = 4 + 2 * s1; rx = 3 * s1; }
          else if (role === "arm_r") { rz = -4 - 2 * s1; rx = -3 * s1; }
        } else if (clipName === "walk") {
          if (role === "pelvis" || role === "torso" || role === "body") { dy = 0.032 * Math.abs(s1); ry = 4 * s1; rz = 2.5 * c1; }
          else if (role === "head") { rx = -3 * Math.abs(s1); ry = -3 * s1; }
          else if (role === "leg_l") { rx = 28 * s1; }
          else if (role === "leg_r") { rx = -28 * s1; }
          else if (role === "arm_l") { rx = -22 * s1; rz = 5; }
          else if (role === "arm_r") { rx = 22 * s1; rz = -5; }
        } else if (clipName === "happy") {
          if (role === "pelvis" || role === "torso" || role === "body") { dy = Math.max(0, 0.07 * Math.sin(phase * 2)); }
          else if (role === "head") { rz = 9 * s1; rx = -5 * Math.abs(s2); }
          else if (role === "arm_l") { rz = 48 + 18 * s2; }
          else if (role === "arm_r") { rz = -48 - 18 * s2; }
          else if (role === "leg_l" || role === "leg_r") { rx = -6 * Math.max(0, Math.sin(phase * 2)); }
        }
      } else {
        // Quadruped procedural animation
        if (clipName === "idle") {
          if (role === "body") { dy = 0.014 * (0.5 + 0.5 * s1); rx = 1.2 * s1; }
          else if (role === "head") { rx = 3.2 * s1; ry = 6.0 * Math.sin(phase * 0.5); rz = 2.5 * Math.sin(phase * 0.5); }
          else if (role === "jaw") { rx = 4.5 * (0.5 + 0.5 * s2); }
          else if (role === "ear_l") { rz = 4.0 * s1; rx = 2.0 * c1; }
          else if (role === "ear_r") { rz = -4.0 * s1; rx = 2.0 * c1; }
          else if (role === "tail_1") { ry = 18 * s2; rx = 5 * c1; }
          else if (role === "tail_2") { ry = 22 * Math.sin(phase * 2 - 0.6); rx = 8 * c1; }
        } else if (clipName === "walk") {
          if (role === "body") { dy = 0.028 * (0.5 - 0.5 * c1 * c1 + 0.5 * Math.abs(s1)); rz = 3.0 * s1; rx = 2.5 * s2; }
          else if (role === "head") { rx = -3.5 * Math.abs(s1) + 2.0; rz = -3.0 * s1; }
          else if (role === "jaw") { rx = 5.0 * (0.5 + 0.5 * s2); }
          else if (role === "ear_l") { rz = 7.0 * Math.abs(s1) + 2; rx = -4.0 * s2; }
          else if (role === "ear_r") { rz = -7.0 * Math.abs(s1) - 2; rx = -4.0 * s2; }
          else if (role === "tail_1") { ry = 24 * s1; rx = 8 + 4 * s2; }
          else if (role === "tail_2") { ry = 26 * Math.sin(phase - 0.5); rx = 10 * s2; }
          else if (role === "front_leg_l") { rx = 26 * s1; }
          else if (role === "hind_leg_r")  { rx = 24 * s1; }
          else if (role === "front_leg_r") { rx = -26 * s1; }
          else if (role === "hind_leg_l")  { rx = -24 * s1; }
        } else if (clipName === "happy") {
          const hop = Math.max(0, Math.sin(phase * 2));
          if (role === "body") { dy = 0.065 * hop; rx = -4.0 * hop; }
          else if (role === "head") { rz = 12 * s1; rx = -6 * hop; ry = 6 * s1; }
          else if (role === "jaw") { rx = 8.0 * (0.4 + 0.6 * Math.abs(s3)); }
          else if (role === "ear_l") { rz = 14 * hop + 4 * s2; rx = -5 * hop; }
          else if (role === "ear_r") { rz = -14 * hop - 4 * s2; rx = -5 * hop; }
          else if (role === "tail_1") { ry = 34 * s3; rx = 10 + 6 * hop; }
          else if (role === "tail_2") { ry = 36 * Math.sin(phase * 3 - 0.6); rx = 10 * hop; }
          else if (role === "front_leg_l" || role === "front_leg_r") { rx = -14 * hop; }
          else if (role === "hind_leg_l" || role === "hind_leg_r") { rx = 10 * hop; }
        }
      }

      if (rx || ry || rz || dx || dy || dz) {
        pose[bone.name] = { rotDeg: [rx, ry, rz], offset: [dx, dy, dz] };
      }
    }
    return pose;
  }

  function computeAnimatedBoneWorldMatrices(rig, poseMap) {
    const boneByName = new Map();
    for (const b of rig.bones) boneByName.set(b.name, b);

    const worldMats = new Map();
    const Euler = new THREE.Euler();
    const Quat = new THREE.Quaternion();
    const Vec = new THREE.Vector3();
    const ScaleOne = new THREE.Vector3(1, 1, 1);

    function solve(bone) {
      if (worldMats.has(bone.name)) return worldMats.get(bone.name);
      const pPose = (poseMap && poseMap[bone.name]) || {};
      const rot = Array.isArray(pPose.rotDeg) ? pPose.rotDeg : [0, 0, 0];
      const off = Array.isArray(pPose.offset) ? pPose.offset : [0, 0, 0];

      let parentMat = null;
      let px = 0, py = 0, pz = 0;
      if (bone.parent && boneByName.has(bone.parent)) {
        const pb = boneByName.get(bone.parent);
        parentMat = solve(pb);
        px = pb.head[0];
        py = pb.head[1];
        pz = pb.head[2];
      }

      Vec.set(
        (bone.head[0] - px) + (Number(off[0]) || 0),
        (bone.head[1] - py) + (Number(off[1]) || 0),
        (bone.head[2] - pz) + (Number(off[2]) || 0)
      );
      Euler.set((Number(rot[0]) || 0) * DEG2RAD, (Number(rot[1]) || 0) * DEG2RAD, (Number(rot[2]) || 0) * DEG2RAD, "XYZ");
      Quat.setFromEuler(Euler);

      const localMat = new THREE.Matrix4().compose(Vec, Quat, ScaleOne);
      const out = parentMat ? parentMat.clone().multiply(localMat) : localMat;
      worldMats.set(bone.name, out);
      return out;
    }

    for (const b of rig.bones) solve(b);
    return worldMats;
  }

  function applyRigTransforms(modelRoot, rig, poseMap, overlayGroup) {
    if (!modelRoot || !rig || !Array.isArray(rig.bones)) return null;
    captureBindPose(modelRoot);

    const worldMats = computeAnimatedBoneWorldMatrices(rig, poseMap);
    const deltas = new Map();
    for (const b of rig.bones) {
      const wAnim = worldMats.get(b.name);
      const invBind = new THREE.Matrix4().makeTranslation(-b.head[0], -b.head[1], -b.head[2]);
      deltas.set(b.name, wAnim.clone().multiply(invBind));
    }

    const tmpWorld = new THREE.Matrix4();
    const tmpLocal = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();

    modelRoot.traverse((m) => {
      if (!m.isMesh || isRigExcluded(m) || !m.userData || !m.userData._rigBindCaptured) return;
      const bName = rig.bindings[m.uuid] || rig.bindingsByName[m.name] || null;
      const delta = bName ? deltas.get(bName) : null;
      if (!delta || !m.userData._rigBindWorld || !m.userData._rigBindParentWorldInv) return;

      tmpWorld.copy(delta).multiply(m.userData._rigBindWorld);
      tmpLocal.copy(m.userData._rigBindParentWorldInv).multiply(tmpWorld);
      tmpLocal.decompose(pos, quat, scl);
      m.position.copy(pos);
      m.quaternion.copy(quat);
      m.scale.copy(scl);
      m.updateMatrix();
    });
    modelRoot.updateMatrixWorld(true);

    if (overlayGroup) {
      updateSkeletonOverlay(overlayGroup, rig, worldMats);
    }
    return worldMats;
  }

  function createSkeletonOverlay(rig, selectedBoneName) {
    const group = new THREE.Group();
    group.name = "__RigOverlay__";
    group.userData.isHelper = true;
    group.userData.excludeFromExport = true;
    if (!rig || !Array.isArray(rig.bones)) return group;

    const jointGeo = new THREE.SphereGeometry(0.036, 14, 12);
    const shaftGeo = new THREE.ConeGeometry(0.03, 1.0, 4);
    // Point cone along +Y from origin (0..1)
    shaftGeo.translate(0, 0.5, 0);

    for (const b of rig.bones) {
      const isSelected = Boolean(selectedBoneName && selectedBoneName === b.name);
      const color = isSelected ? 0xfbbf24 : (b.role === "root" ? 0xa78bfa : 0x22d3ee);

      const jMat = new THREE.MeshBasicMaterial({
        color: isSelected ? 0xfde68a : color,
        transparent: true,
        opacity: 0.94,
        depthTest: false,
        depthWrite: false
      });
      const joint = new THREE.Mesh(jointGeo, jMat);
      joint.name = "RigJoint_" + b.name;
      joint.renderOrder = 999;
      joint.userData.isHelper = true;
      joint.userData.boneName = b.name;
      joint.userData.partRole = "joint";

      const sMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: isSelected ? 0.85 : 0.55,
        depthTest: false,
        depthWrite: false
      });
      const shaft = new THREE.Mesh(shaftGeo, sMat);
      shaft.name = "RigBone_" + b.name;
      shaft.renderOrder = 998;
      shaft.userData.isHelper = true;
      shaft.userData.boneName = b.name;
      shaft.userData.partRole = "shaft";

      group.add(joint);
      group.add(shaft);
    }

    updateSkeletonOverlay(group, rig, null, selectedBoneName);
    return group;
  }

  function updateSkeletonOverlay(overlayGroup, rig, worldMatsMap, selectedBoneName) {
    if (!overlayGroup || !rig || !Array.isArray(rig.bones)) return;
    const boneMap = new Map(rig.bones.map((b) => [b.name, b]));
    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3();
    const hVec = new THREE.Vector3();
    const tVec = new THREE.Vector3();

    for (const child of overlayGroup.children) {
      const bName = child.userData && child.userData.boneName;
      const b = bName ? boneMap.get(bName) : null;
      if (!b) continue;

      if (selectedBoneName !== undefined) {
        const isSel = selectedBoneName === b.name;
        const baseCol = isSel ? 0xfbbf24 : (b.role === "root" ? 0xa78bfa : 0x22d3ee);
        if (child.material) {
          child.material.color.setHex(child.userData.partRole === "joint" && isSel ? 0xfde68a : baseCol);
          if (child.userData.partRole === "shaft") child.material.opacity = isSel ? 0.85 : 0.55;
        }
      }

      const wMat = worldMatsMap ? worldMatsMap.get(b.name) : null;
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
          const thickness = Math.max(0.45, Math.min(1.5, len * 1.6));
          child.scale.set(thickness, len, thickness);
        } else {
          child.visible = false;
        }
      }
    }
  }

  function sampleClipKeyframes(rig, clipName, sampleCount) {
    if (!rig || !Array.isArray(rig.bones) || !CLIP_DEFS[clipName]) return null;
    const def = CLIP_DEFS[clipName];
    const count = Math.max(4, Number(sampleCount) || 25);
    const duration = def.duration;
    const times = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      times[i] = (i / (count - 1)) * duration;
    }

    const boneByName = new Map(rig.bones.map((b) => [b.name, b]));
    const eul = new THREE.Euler();
    const quat = new THREE.Quaternion();

    const channels = [];
    for (let bi = 0; bi < rig.bones.length; bi++) {
      const bone = rig.bones[bi];
      const pb = bone.parent ? boneByName.get(bone.parent) : null;
      const baseTx = bone.head[0] - (pb ? pb.head[0] : 0);
      const baseTy = bone.head[1] - (pb ? pb.head[1] : 0);
      const baseTz = bone.head[2] - (pb ? pb.head[2] : 0);

      const rots = new Float32Array(count * 4);
      const trans = new Float32Array(count * 3);
      let hasRot = false;
      let hasTrans = false;

      for (let i = 0; i < count; i++) {
        const poseMap = evaluateClipPose(rig, clipName, times[i]);
        const p = poseMap[bone.name] || {};
        const r = Array.isArray(p.rotDeg) ? p.rotDeg : [0, 0, 0];
        const o = Array.isArray(p.offset) ? p.offset : [0, 0, 0];

        if (Math.abs(r[0]) > 1e-4 || Math.abs(r[1]) > 1e-4 || Math.abs(r[2]) > 1e-4) hasRot = true;
        if (Math.abs(o[0]) > 1e-5 || Math.abs(o[1]) > 1e-5 || Math.abs(o[2]) > 1e-5) hasTrans = true;

        eul.set(r[0] * DEG2RAD, r[1] * DEG2RAD, r[2] * DEG2RAD, "XYZ");
        quat.setFromEuler(eul);
        rots[i * 4] = quat.x;
        rots[i * 4 + 1] = quat.y;
        rots[i * 4 + 2] = quat.z;
        rots[i * 4 + 3] = quat.w;

        trans[i * 3] = baseTx + o[0];
        trans[i * 3 + 1] = baseTy + o[1];
        trans[i * 3 + 2] = baseTz + o[2];
      }

      if (hasRot || hasTrans) {
        channels.push({
          boneIndex: bi,
          boneName: bone.name,
          rotations: hasRot ? rots : null,
          translations: hasTrans ? trans : null
        });
      }
    }

    return {
      name: clipName,
      label: def.label,
      duration,
      times,
      channels
    };
  }

  const api = {
    CLIP_DEFS,
    collectRigMeshes,
    captureBindPose,
    clearBindPose,
    resetToBindPose,
    autoDetectPreset,
    buildQuadrupedRig,
    buildBipedRig,
    buildCustomRig,
    evaluateClipPose,
    applyRigTransforms,
    createSkeletonOverlay,
    updateSkeletonOverlay,
    sampleClipKeyframes
  };

  if (typeof window !== "undefined") window.CCStudio3DRig = api;
  if (typeof globalThis !== "undefined") globalThis.CCStudio3DRig = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
