/* SPDX-License-Identifier: MIT */
/* CloudCode Animation Studio — Clean-Room OBJ & GLB (glTF 2.0 Binary) Importer + Auto-Skinning */
(function () {
  "use strict";

  function r4(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return 0;
    const out = Math.round(v * 10000) / 10000;
    return Object.is(out, -0) ? 0 : out;
  }

  function rgbToHex(r, g, b) {
    const toByte = (v) => {
      const c = Math.max(0, Math.min(255, Math.round((Number(v) || 0) * 255)));
      return c.toString(16).padStart(2, "0");
    };
    return "#" + toByte(r) + toByte(g) + toByte(b);
  }

  // =========================================================================
  // Wavefront .OBJ Parser (supports multi-object `o`/`g`, quads/n-gons,
  // `vt` UVs, negative indices, and smooth flat normals generation)
  // =========================================================================
  function parseOBJ(text, fallbackName) {
    const lines = String(text || "").split(/\r?\n/);
    const verts = [];
    const texCoords = [];
    const groups = new Map();
    let curGroup = fallbackName || "Mesh_0";

    const ensureGroup = (name) => {
      const key = String(name || "Mesh").trim() || "Mesh";
      if (!groups.has(key)) {
        groups.set(key, { name: key, positions: [], uvs: [], hasUVs: false, color: "#cbd5e1" });
      }
      return groups.get(key);
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.charCodeAt(0) === 35) continue; // # comment
      const parts = line.split(/\s+/);
      const tag = parts[0];

      if (tag === "v" && parts.length >= 4) {
        verts.push(
          parseFloat(parts[1]) || 0,
          parseFloat(parts[2]) || 0,
          parseFloat(parts[3]) || 0
        );
      } else if (tag === "vt" && parts.length >= 3) {
        texCoords.push(parseFloat(parts[1]) || 0, parseFloat(parts[2]) || 0);
      } else if ((tag === "o" || tag === "g") && parts.length >= 2) {
        curGroup = parts.slice(1).join("_");
      } else if (tag === "f" && parts.length >= 4) {
        const g = ensureGroup(curGroup);
        const vCount = verts.length / 3;
        const vtCount = texCoords.length / 2;
        const faceIdx = [];
        const faceUvIdx = [];
        for (let k = 1; k < parts.length; k++) {
          const segs = parts[k].split("/");
          let idx = parseInt(segs[0], 10);
          if (!Number.isFinite(idx) || idx === 0) continue;
          idx = idx > 0 ? idx - 1 : vCount + idx;
          if (idx >= 0 && idx < vCount) {
            faceIdx.push(idx);
            let uvIdx = segs.length > 1 && segs[1] !== "" ? parseInt(segs[1], 10) : NaN;
            if (Number.isFinite(uvIdx) && uvIdx !== 0) {
              uvIdx = uvIdx > 0 ? uvIdx - 1 : vtCount + uvIdx;
              if (uvIdx >= 0 && uvIdx < vtCount) {
                faceUvIdx.push(uvIdx);
                g.hasUVs = true;
              } else {
                faceUvIdx.push(-1);
              }
            } else {
              faceUvIdx.push(-1);
            }
          }
        }
        // Fan triangulation for triangles, quads, and convex n-gons
        for (let t = 1; t < faceIdx.length - 1; t++) {
          const a = faceIdx[0] * 3;
          const b = faceIdx[t] * 3;
          const c = faceIdx[t + 1] * 3;
          g.positions.push(
            verts[a], verts[a + 1], verts[a + 2],
            verts[b], verts[b + 1], verts[b + 2],
            verts[c], verts[c + 1], verts[c + 2]
          );
          const ua = faceUvIdx[0], ub = faceUvIdx[t], uc = faceUvIdx[t + 1];
          g.uvs.push(
            ua >= 0 ? texCoords[ua * 2] : 0, ua >= 0 ? texCoords[ua * 2 + 1] : 0,
            ub >= 0 ? texCoords[ub * 2] : 0, ub >= 0 ? texCoords[ub * 2 + 1] : 0,
            uc >= 0 ? texCoords[uc * 2] : 0, uc >= 0 ? texCoords[uc * 2 + 1] : 0
          );
        }
      }
    }

    const meshes = [];
    for (const g of groups.values()) {
      if (g.positions.length >= 9) {
        meshes.push({
          name: g.name,
          positions: new Float32Array(g.positions),
          uvs: g.hasUVs ? new Float32Array(g.uvs) : null,
          color: g.color
        });
      }
    }
    return meshes;
  }

  // =========================================================================
  // glTF 2.0 Binary (.GLB) Clean-Room Parser
  // Reads JSON + BIN chunks, node hierarchy transforms, primitives,
  // POSITION accessors, INDICES, and baseColorFactor materials!
  // =========================================================================
  function mat4Identity() {
    return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
  }

  function mat4Multiply(a, b) {
    const out = new Array(16).fill(0);
    for (let col = 0; col < 4; col++) {
      for (let row = 0; row < 4; row++) {
        out[col * 4 + row] =
          a[0 * 4 + row] * b[col * 4 + 0] +
          a[1 * 4 + row] * b[col * 4 + 1] +
          a[2 * 4 + row] * b[col * 4 + 2] +
          a[3 * 4 + row] * b[col * 4 + 3];
      }
    }
    return out;
  }

  function mat4FromTRS(t, q, s) {
    const tx = t ? (t[0] || 0) : 0, ty = t ? (t[1] || 0) : 0, tz = t ? (t[2] || 0) : 0;
    const x = q ? (q[0] || 0) : 0, y = q ? (q[1] || 0) : 0, z = q ? (q[2] || 0) : 0, w = q ? (q[3] !== undefined ? q[3] : 1) : 1;
    const sx = s ? (s[0] !== undefined ? s[0] : 1) : 1;
    const sy = s ? (s[1] !== undefined ? s[1] : 1) : 1;
    const sz = s ? (s[2] !== undefined ? s[2] : 1) : 1;

    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;

    return [
      (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
      (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
      (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
      tx, ty, tz, 1
    ];
  }

  function transformPoint(m, x, y, z) {
    return [
      m[0] * x + m[4] * y + m[8] * z + m[12],
      m[1] * x + m[5] * y + m[9] * z + m[13],
      m[2] * x + m[6] * y + m[10] * z + m[14]
    ];
  }

  function readAccessor(gltf, binView, accessorIdx) {
    const acc = gltf.accessors && gltf.accessors[accessorIdx];
    if (!acc || acc.bufferView === undefined) return null;
    const bv = gltf.bufferViews && gltf.bufferViews[acc.bufferView];
    if (!bv) return null;

    const compSizes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
    const typeCounts = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
    const compSize = compSizes[acc.componentType] || 4;
    const elemCount = typeCounts[acc.type] || 1;
    const count = acc.count || 0;
    const baseOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const stride = bv.byteStride || (compSize * elemCount);

    const out = new Float32Array(count * elemCount);
    for (let i = 0; i < count; i++) {
      const off = baseOffset + i * stride;
      for (let c = 0; c < elemCount; c++) {
        const p = off + c * compSize;
        if (p + compSize > binView.byteLength) continue;
        let val = 0;
        switch (acc.componentType) {
          case 5120: val = binView.getInt8(p); break;
          case 5121: val = binView.getUint8(p); break;
          case 5122: val = binView.getInt16(p, true); break;
          case 5123: val = binView.getUint16(p, true); break;
          case 5125: val = binView.getUint32(p, true); break;
          case 5126: val = binView.getFloat32(p, true); break;
        }
        out[i * elemCount + c] = val;
      }
    }
    return { data: out, count, elemCount };
  }

  function detectImageMime(bytes, declared) {
    if (declared && typeof declared === "string" && declared.startsWith("image/")) return declared;
    if (bytes && bytes.length >= 4) {
      if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) return "image/png";
      if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) return "image/jpeg";
      if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) return "image/webp";
    }
    return "image/png";
  }

  function extractGLBTexture(gltf, binView, texInfo, imageCache) {
    if (!texInfo || texInfo.index === undefined) return null;
    const textures = Array.isArray(gltf.textures) ? gltf.textures : [];
    const images = Array.isArray(gltf.images) ? gltf.images : [];
    const tex = textures[texInfo.index];
    if (!tex || tex.source === undefined) return null;
    const imgIdx = tex.source;
    if (imageCache.has(imgIdx)) return imageCache.get(imgIdx);

    const img = images[imgIdx];
    if (!img) { imageCache.set(imgIdx, null); return null; }

    let out = null;
    if (img.bufferView !== undefined && gltf.bufferViews && gltf.bufferViews[img.bufferView]) {
      const bv = gltf.bufferViews[img.bufferView];
      const off = bv.byteOffset || 0;
      const len = bv.byteLength || 0;
      if (len > 0 && off + len <= binView.byteLength) {
        const bytes = new Uint8Array(len);
        bytes.set(new Uint8Array(binView.buffer, binView.byteOffset + off, len));
        const mimeType = detectImageMime(bytes, img.mimeType);
        out = { id: "glb_img_" + imgIdx, mimeType, bytes, flipY: false };
      }
    } else if (typeof img.uri === "string" && img.uri.startsWith("data:image/")) {
      const m = img.uri.match(/^data:(image\/[a-zA-Z0-9.+-]+);/);
      out = { id: "glb_img_" + imgIdx, mimeType: m ? m[1] : "image/png", dataUrl: img.uri, flipY: false };
    }
    imageCache.set(imgIdx, out);
    return out;
  }

  function parseGLB(arrayBuffer, fallbackName) {
    if (!arrayBuffer || arrayBuffer.byteLength < 20) {
      throw new Error("File is too small to be a valid .GLB");
    }
    const dv = new DataView(arrayBuffer);
    const magic = dv.getUint32(0, true);
    if (magic !== 0x46546C67) { // "glTF"
      throw new Error("Invalid .GLB header (expected glTF binary)");
    }
    const totalLen = Math.min(arrayBuffer.byteLength, dv.getUint32(8, true));

    let offset = 12;
    let gltf = null;
    let binView = null;

    while (offset + 8 <= totalLen) {
      const chunkLen = dv.getUint32(offset, true);
      const chunkType = dv.getUint32(offset + 4, true);
      offset += 8;
      if (offset + chunkLen > totalLen) break;

      if (chunkType === 0x4E4F534A) { // JSON
        const jsonBytes = new Uint8Array(arrayBuffer, offset, chunkLen);
        const text = new TextDecoder("utf-8").decode(jsonBytes);
        gltf = JSON.parse(text);
      } else if (chunkType === 0x004E4942) { // BIN
        binView = new DataView(arrayBuffer, offset, chunkLen);
      }
      offset += chunkLen;
    }

    if (!gltf || !binView) {
      throw new Error("GLB is missing JSON or BIN chunk");
    }

    const nodes = Array.isArray(gltf.nodes) ? gltf.nodes : [];
    const meshesDef = Array.isArray(gltf.meshes) ? gltf.meshes : [];
    const materials = Array.isArray(gltf.materials) ? gltf.materials : [];
    const imageCache = new Map();

    // Identify root nodes from active scene or parentless nodes
    let roots = [];
    if (Array.isArray(gltf.scenes) && gltf.scenes.length) {
      const sc = gltf.scenes[gltf.scene || 0] || gltf.scenes[0];
      if (sc && Array.isArray(sc.nodes)) roots = sc.nodes.slice();
    }
    if (!roots.length) {
      const childSet = new Set();
      for (const n of nodes) {
        if (Array.isArray(n.children)) n.children.forEach((c) => childSet.add(c));
      }
      for (let i = 0; i < nodes.length; i++) {
        if (!childSet.has(i)) roots.push(i);
      }
    }

    const outMeshes = [];

    function visitNode(nodeIdx, parentMat) {
      const node = nodes[nodeIdx];
      if (!node) return;
      const localMat = Array.isArray(node.matrix) && node.matrix.length === 16
        ? node.matrix
        : mat4FromTRS(node.translation, node.rotation, node.scale);
      const worldMat = mat4Multiply(parentMat, localMat);

      if (node.mesh !== undefined && meshesDef[node.mesh]) {
        const mDef = meshesDef[node.mesh];
        const prims = Array.isArray(mDef.primitives) ? mDef.primitives : [];
        for (let pi = 0; pi < prims.length; pi++) {
          const prim = prims[pi];
          if (prim.mode !== undefined && prim.mode !== 4) continue; // TRIANGLES only
          const posAccIdx = prim.attributes && prim.attributes.POSITION;
          if (posAccIdx === undefined) continue;
          const posAcc = readAccessor(gltf, binView, posAccIdx);
          if (!posAcc || !posAcc.count) continue;

          let color = "#cbd5e1";
          let textureData = null;
          let roughness = 0.55;
          let metalness = 0.08;
          let doubleSided = true;
          let emissive = null;
          let texCoordSet = 0;

          if (prim.material !== undefined && materials[prim.material]) {
            const matDef = materials[prim.material];
            const pbr = matDef.pbrMetallicRoughness;
            if (pbr && pbr.baseColorTexture) {
              textureData = extractGLBTexture(gltf, binView, pbr.baseColorTexture, imageCache);
              texCoordSet = Number(pbr.baseColorTexture.texCoord) || 0;
              if (textureData) color = "#ffffff";
            }
            if (pbr && Array.isArray(pbr.baseColorFactor) && pbr.baseColorFactor.length >= 3) {
              color = rgbToHex(pbr.baseColorFactor[0], pbr.baseColorFactor[1], pbr.baseColorFactor[2]);
            }
            if (pbr && pbr.roughnessFactor !== undefined) roughness = Math.max(0.05, Math.min(1, Number(pbr.roughnessFactor)));
            if (pbr && pbr.metallicFactor !== undefined) metalness = Math.max(0, Math.min(1, Number(pbr.metallicFactor)));
            if (matDef.doubleSided !== undefined) doubleSided = Boolean(matDef.doubleSided);
            if (Array.isArray(matDef.emissiveFactor) && (matDef.emissiveFactor[0] > 0.02 || matDef.emissiveFactor[1] > 0.02 || matDef.emissiveFactor[2] > 0.02)) {
              emissive = rgbToHex(matDef.emissiveFactor[0], matDef.emissiveFactor[1], matDef.emissiveFactor[2]);
            }
          }

          const uvAttrKey = "TEXCOORD_" + texCoordSet;
          const uvAccIdx = prim.attributes && (prim.attributes[uvAttrKey] !== undefined ? prim.attributes[uvAttrKey] : prim.attributes.TEXCOORD_0);
          const uvAcc = uvAccIdx !== undefined ? readAccessor(gltf, binView, uvAccIdx) : null;

          let triPositions;
          let triUVs = null;
          if (prim.indices !== undefined) {
            const idxAcc = readAccessor(gltf, binView, prim.indices);
            if (!idxAcc) continue;
            triPositions = new Float32Array(idxAcc.count * 3);
            if (uvAcc && uvAcc.elemCount >= 2) triUVs = new Float32Array(idxAcc.count * 2);
            for (let i = 0; i < idxAcc.count; i++) {
              const vIdx = idxAcc.data[i];
              const vi = vIdx * 3;
              const p = transformPoint(worldMat, posAcc.data[vi] || 0, posAcc.data[vi + 1] || 0, posAcc.data[vi + 2] || 0);
              triPositions[i * 3] = p[0];
              triPositions[i * 3 + 1] = p[1];
              triPositions[i * 3 + 2] = p[2];
              if (triUVs) {
                const ui = vIdx * uvAcc.elemCount;
                triUVs[i * 2] = uvAcc.data[ui] || 0;
                triUVs[i * 2 + 1] = uvAcc.data[ui + 1] || 0;
              }
            }
          } else {
            triPositions = new Float32Array(posAcc.count * 3);
            if (uvAcc && uvAcc.elemCount >= 2) triUVs = new Float32Array(posAcc.count * 2);
            for (let i = 0; i < posAcc.count; i++) {
              const p = transformPoint(worldMat, posAcc.data[i * 3] || 0, posAcc.data[i * 3 + 1] || 0, posAcc.data[i * 3 + 2] || 0);
              triPositions[i * 3] = p[0];
              triPositions[i * 3 + 1] = p[1];
              triPositions[i * 3 + 2] = p[2];
              if (triUVs) {
                const ui = i * uvAcc.elemCount;
                triUVs[i * 2] = uvAcc.data[ui] || 0;
                triUVs[i * 2 + 1] = uvAcc.data[ui + 1] || 0;
              }
            }
          }

          if (triPositions.length >= 9) {
            const baseName = node.name || mDef.name || fallbackName || ("Mesh_" + outMeshes.length);
            outMeshes.push({
              name: prims.length > 1 ? `${baseName}_${pi}` : baseName,
              positions: triPositions,
              uvs: triUVs,
              textureData,
              color,
              roughness,
              metalness,
              doubleSided,
              emissive
            });
          }
        }
      }

      if (Array.isArray(node.children)) {
        for (const c of node.children) visitNode(c, worldMat);
      }
    }

    for (const r of roots) visitNode(r, mat4Identity());
    return outMeshes;
  }

  // =========================================================================
  // Normalize Imported Meshes -> Roblox Stud Scale (~5.5 studs tall, grounded
  // at Y=0, centered X/Z=0) and convert into Animation Studio parts!
  // =========================================================================
  function normalizeAndBuildParts(rawMeshes, targetHeight) {
    if (!Array.isArray(rawMeshes) || !rawMeshes.length) return [];
    const wantH = Math.max(1.0, Number(targetHeight) || 5.4);

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (const m of rawMeshes) {
      const pos = m.positions;
      for (let i = 0; i < pos.length; i += 3) {
        const x = pos[i], y = pos[i + 1], z = pos[i + 2];
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }
    }
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const h = Math.max(1e-4, maxY - minY);
    const maxSpan = Math.max(h, maxX - minX, maxZ - minZ);
    const scale = wantH / maxSpan;

    const parts = [];
    for (let mi = 0; mi < rawMeshes.length; mi++) {
      const m = rawMeshes[mi];
      const src = m.positions;
      const worldVerts = new Float32Array(src.length);

      let pMinX = Infinity, pMinY = Infinity, pMinZ = Infinity;
      let pMaxX = -Infinity, pMaxY = -Infinity, pMaxZ = -Infinity;
      for (let i = 0; i < src.length; i += 3) {
        const x = (src[i] - cx) * scale;
        const y = (src[i + 1] - minY) * scale;
        const z = (src[i + 2] - cz) * scale;
        worldVerts[i] = x;
        worldVerts[i + 1] = y;
        worldVerts[i + 2] = z;
        if (x < pMinX) pMinX = x; if (x > pMaxX) pMaxX = x;
        if (y < pMinY) pMinY = y; if (y > pMaxY) pMaxY = y;
        if (z < pMinZ) pMinZ = z; if (z > pMaxZ) pMaxZ = z;
      }

      const pcx = (pMinX + pMaxX) * 0.5;
      const pcy = (pMinY + pMaxY) * 0.5;
      const pcz = (pMinZ + pMaxZ) * 0.5;

      // Store local vertices relative to part center for rigid binding AND
      // bindWorldVerts for smooth per-vertex skinning on unified single-mesh imports!
      const localVerts = new Float32Array(worldVerts.length);
      for (let i = 0; i < worldVerts.length; i += 3) {
        localVerts[i] = worldVerts[i] - pcx;
        localVerts[i + 1] = worldVerts[i + 1] - pcy;
        localVerts[i + 2] = worldVerts[i + 2] - pcz;
      }

      parts.push({
        id: "imp_" + mi,
        name: String(m.name || ("Mesh_" + mi)),
        bone: "",
        shape: "customMesh",
        pos: [r4(pcx), r4(pcy), r4(pcz)],
        rot: [0, 0, 0],
        size: [
          Math.max(0.1, r4(pMaxX - pMinX)),
          Math.max(0.1, r4(pMaxY - pMinY)),
          Math.max(0.1, r4(pMaxZ - pMinZ))
        ],
        color: m.color || "#cbd5e1",
        roughness: m.roughness !== undefined ? m.roughness : 0.55,
        metalness: m.metalness !== undefined ? m.metalness : 0.08,
        doubleSided: m.doubleSided !== undefined ? m.doubleSided : true,
        emissive: m.emissive || null,
        opacity: 1,
        localVerts,
        bindWorldVerts: worldVerts,
        uvs: m.uvs || null,
        textureData: m.textureData || null,
        // Single-mesh imports benefit hugely from automatic per-vertex skinning
        perVertexSkin: rawMeshes.length <= 2
      });
    }
    return parts;
  }

  // =========================================================================
  // Automatic Per-Vertex Bone Weight Assignment (top-2 inverse-distance blend)
  // Lets a single-piece Blender .OBJ or .GLB character bend smoothly across bones!
  // =========================================================================
  function pointToSegDistSq(px, py, pz, a, b) {
    const vx = b[0] - a[0], vy = b[1] - a[1], vz = b[2] - a[2];
    const wx = px - a[0], wy = py - a[1], wz = pz - a[2];
    const lenSq = vx * vx + vy * vy + vz * vz;
    let t = lenSq > 1e-8 ? (wx * vx + wy * vy + wz * vz) / lenSq : 0;
    if (t < 0) t = 0; else if (t > 1) t = 1;
    const dx = wx - t * vx, dy = wy - t * vy, dz = wz - t * vz;
    return dx * dx + dy * dy + dz * dz;
  }

  function computeVertexSkinWeights(worldVerts, bones) {
    const nonRoot = [];
    for (let bi = 0; bi < bones.length; bi++) {
      if (bones[bi].role !== "root") nonRoot.push(bi);
    }
    const pool = nonRoot.length ? nonRoot : bones.map((_, i) => i);
    const vCount = Math.floor(worldVerts.length / 3);
    const bIdx0 = new Uint16Array(vCount);
    const bIdx1 = new Uint16Array(vCount);
    const w0 = new Float32Array(vCount);
    const w1 = new Float32Array(vCount);

    for (let v = 0; v < vCount; v++) {
      const px = worldVerts[v * 3];
      const py = worldVerts[v * 3 + 1];
      const pz = worldVerts[v * 3 + 2];

      let bestI = pool[0], bestD = Infinity;
      let secI = pool[0], secD = Infinity;
      for (let k = 0; k < pool.length; k++) {
        const bi = pool[k];
        const b = bones[bi];
        const d = pointToSegDistSq(px, py, pz, b.head, b.tail);
        if (d < bestD) {
          secD = bestD; secI = bestI;
          bestD = d; bestI = bi;
        } else if (d < secD) {
          secD = d; secI = bi;
        }
      }

      const eps = 0.002;
      const inv0 = 1 / Math.pow(bestD + eps, 1.5);
      const inv1 = secI !== bestI ? (1 / Math.pow(secD + eps, 1.5)) : 0;
      const sum = inv0 + inv1;
      bIdx0[v] = bestI;
      bIdx1[v] = secI;
      w0[v] = sum > 0 ? inv0 / sum : 1;
      w1[v] = sum > 0 ? inv1 / sum : 0;
    }

    return { boneNames: bones.map((b) => b.name), bIdx0, bIdx1, w0, w1 };
  }

  const api = {
    parseOBJ,
    parseGLB,
    normalizeAndBuildParts,
    computeVertexSkinWeights
  };

  if (typeof window !== "undefined") window.CCAnimStudioImport = api;
  if (typeof globalThis !== "undefined") globalThis.CCAnimStudioImport = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
