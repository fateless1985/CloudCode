// SPDX-License-Identifier: MIT
/**
 * CloudCode 3D Studio — High-Poly Pro Geometry & Sculpting Engine
 * Pure browser JavaScript (MV3 CSP safe, zero external runtime dependencies beyond global THREE).
 *
 * Exposes `window.CCStudio3DGeo`:
 *   - smoothLoft(stations, opts)         -> THREE.BufferGeometry
 *   - sweep(profile2D, path3D, opts)     -> THREE.BufferGeometry
 *   - hollowRevolve(profileXR, opts)     -> THREE.BufferGeometry
 *   - bevelBox(w, h, d, radius, smooth)  -> THREE.BufferGeometry
 *   - subdivide(geometry, levels)        -> THREE.BufferGeometry
 *   - customMesh(vertices, faces, opts)  -> THREE.BufferGeometry
 *   - projectSurface(target, x, z, y, d) -> { hit, point, normal }
 *   - conformalPatch(target, grid, opts) -> THREE.BufferGeometry
 *   - wheelAssembly(opts)                -> THREE.Group
 *   - autoBoxUVs(geometry)               -> THREE.BufferGeometry
 *   - ensureOutwardWinding(geometry)     -> THREE.BufferGeometry
 */
(function () {
  "use strict";

  const MAX_SUBDIV_TRIANGLES = 80000;
  const DEG2RAD = Math.PI / 180;

  function getTHREE() {
    if (typeof THREE !== "undefined" && THREE) return THREE;
    if (typeof window !== "undefined" && window.THREE) return window.THREE;
    if (typeof globalThis !== "undefined" && globalThis.THREE) return globalThis.THREE;
    throw new Error("[CCStudio3DGeo] THREE is not loaded.");
  }

  // ==================== NUMERIC & VECTOR UTILITIES ====================

  function safeNum(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : (fallback !== undefined ? fallback : 0);
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function smoothstep(edge0, edge1, x) {
    if (Math.abs(edge1 - edge0) < 1e-12) return x < edge0 ? 0 : 1;
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function toVec3(T, p, fallbackZ) {
    if (!p) return new T.Vector3(0, 0, safeNum(fallbackZ, 0));
    if (p.isVector3) return new T.Vector3(safeNum(p.x, 0), safeNum(p.y, 0), safeNum(p.z, 0));
    if (Array.isArray(p)) {
      return new T.Vector3(
        safeNum(p[0], 0),
        safeNum(p[1], 0),
        p.length >= 3 ? safeNum(p[2], 0) : safeNum(fallbackZ, 0)
      );
    }
    if (typeof p === "object") {
      return new T.Vector3(
        safeNum(p.x, 0),
        safeNum(p.y, 0),
        p.z !== undefined ? safeNum(p.z, 0) : safeNum(fallbackZ, 0)
      );
    }
    return new T.Vector3(0, 0, safeNum(fallbackZ, 0));
  }

  function toVec2(p) {
    if (!p) return [0, 0];
    if (Array.isArray(p)) return [safeNum(p[0], 0), safeNum(p[1], 0)];
    if (typeof p === "object") return [safeNum(p.x !== undefined ? p.x : p.u, 0), safeNum(p.y !== undefined ? p.y : p.v, 0)];
    return [0, 0];
  }

  function createIndexAttribute(T, indices, vertexCount) {
    if (vertexCount > 65535) {
      return new T.Uint32BufferAttribute(indices, 1);
    }
    return new T.Uint16BufferAttribute(indices, 1);
  }

  function sanitizePositions(geom) {
    const pos = geom.attributes.position;
    if (!pos) return;
    const arr = pos.array;
    for (let i = 0; i < arr.length; i++) {
      if (!Number.isFinite(arr[i])) arr[i] = 0;
    }
    pos.needsUpdate = true;
  }

  function sanitizeNormals(geom) {
    const norm = geom.attributes.normal;
    if (!norm) return;
    const arr = norm.array;
    for (let i = 0; i < arr.length; i += 3) {
      const nx = arr[i];
      const ny = arr[i + 1];
      const nz = arr[i + 2];
      const len = Math.hypot(nx, ny, nz);
      if (!Number.isFinite(len) || len < 1e-8) {
        arr[i] = 0;
        arr[i + 1] = 1;
        arr[i + 2] = 0;
      } else if (Math.abs(len - 1) > 1e-4) {
        arr[i] = nx / len;
        arr[i + 1] = ny / len;
        arr[i + 2] = nz / len;
      }
    }
    norm.needsUpdate = true;
  }

  function sanitizeUVs(geom) {
    const uv = geom.attributes.uv;
    if (!uv) return;
    const arr = uv.array;
    for (let i = 0; i < arr.length; i++) {
      if (!Number.isFinite(arr[i])) arr[i] = 0;
    }
    uv.needsUpdate = true;
  }

  // ==================== 10. AUTO BOX UVS & OUTWARD WINDING ====================

  function autoBoxUVs(geometry) {
    const T = getTHREE();
    if (!geometry || !geometry.attributes || !geometry.attributes.position) return geometry;
    sanitizePositions(geometry);

    const pos = geometry.attributes.position;
    const count = pos.count;
    if (count === 0) {
      geometry.setAttribute("uv", new T.Float32BufferAttribute(new Float32Array(0), 2));
      return geometry;
    }

    if (!geometry.attributes.normal) {
      geometry.computeVertexNormals();
    }
    sanitizeNormals(geometry);
    const norm = geometry.attributes.normal;

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }

    const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-4);
    const invSpan = 1 / span;
    const uvs = new Float32Array(count * 2);

    for (let i = 0; i < count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ax = Math.abs(norm.getX(i));
      const ay = Math.abs(norm.getY(i));
      const az = Math.abs(norm.getZ(i));

      let u, v;
      if (ax >= ay && ax >= az) {
        u = (z - minZ) * invSpan;
        v = (y - minY) * invSpan;
      } else if (ay >= ax && ay >= az) {
        u = (x - minX) * invSpan;
        v = (z - minZ) * invSpan;
      } else {
        u = (x - minX) * invSpan;
        v = (y - minY) * invSpan;
      }
      uvs[i * 2] = Number.isFinite(u) ? u : 0;
      uvs[i * 2 + 1] = Number.isFinite(v) ? v : 0;
    }

    geometry.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
    return geometry;
  }

  function ensureOutwardWinding(geometry) {
    if (!geometry || !geometry.attributes || !geometry.attributes.position) return geometry;
    sanitizePositions(geometry);

    const pos = geometry.attributes.position;
    const vertCount = pos.count;
    if (vertCount < 3) return geometry;

    const index = geometry.index;
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(vertCount / 3);
    if (triCount === 0) return geometry;

    // Centroid for numerical stability in signed-volume / outward-normal integral
    let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < vertCount; i++) {
      cx += pos.getX(i);
      cy += pos.getY(i);
      cz += pos.getZ(i);
    }
    cx /= vertCount;
    cy /= vertCount;
    cz /= vertCount;

    let signedVol6 = 0;
    for (let t = 0; t < triCount; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

      const ax = pos.getX(i0) - cx, ay = pos.getY(i0) - cy, az = pos.getZ(i0) - cz;
      const bx = pos.getX(i1) - cx, by = pos.getY(i1) - cy, bz = pos.getZ(i1) - cz;
      const dx = pos.getX(i2) - cx, dy = pos.getY(i2) - cy, dz = pos.getZ(i2) - cz;

      // (a) . ((b) x (d)) == (p_tri - c) . ((v1 - v0) x (v2 - v0))
      const crx = by * dz - bz * dy;
      const cry = bz * dx - bx * dz;
      const crz = bx * dy - by * dx;
      signedVol6 += ax * crx + ay * cry + az * crz;
    }

    if (signedVol6 < -1e-10) {
      if (index) {
        const arr = index.array;
        for (let t = 0; t < triCount; t++) {
          const bIdx = t * 3 + 1;
          const cIdx = t * 3 + 2;
          const tmp = arr[bIdx];
          arr[bIdx] = arr[cIdx];
          arr[cIdx] = tmp;
        }
        index.needsUpdate = true;
      } else {
        const attrNames = Object.keys(geometry.attributes);
        for (let a = 0; a < attrNames.length; a++) {
          const attr = geometry.attributes[attrNames[a]];
          const itemSize = attr.itemSize;
          const arr = attr.array;
          for (let t = 0; t < triCount; t++) {
            const o1 = (t * 3 + 1) * itemSize;
            const o2 = (t * 3 + 2) * itemSize;
            for (let k = 0; k < itemSize; k++) {
              const tmp = arr[o1 + k];
              arr[o1 + k] = arr[o2 + k];
              arr[o2 + k] = tmp;
            }
          }
          attr.needsUpdate = true;
        }
      }
      geometry.computeVertexNormals();
      sanitizeNormals(geometry);
    }

    return geometry;
  }

  /**
   * Averages normals across duplicated UV seam columns/rows on a regular grid section
   * stored at vertices [baseOffset .. baseOffset + rows * cols - 1].
   */
  function stitchGridSeamNormals(geometry, baseOffset, rows, cols, closedU, closedV) {
    const norm = geometry.attributes.normal;
    if (!norm) return;
    const arr = norm.array;

    if (closedV && cols >= 2) {
      for (let r = 0; r < rows; r++) {
        const i0 = (baseOffset + r * cols) * 3;
        const i1 = (baseOffset + r * cols + (cols - 1)) * 3;
        let nx = arr[i0] + arr[i1];
        let ny = arr[i0 + 1] + arr[i1 + 1];
        let nz = arr[i0 + 2] + arr[i1 + 2];
        const len = Math.hypot(nx, ny, nz);
        if (len > 1e-8) {
          nx /= len; ny /= len; nz /= len;
          arr[i0] = nx; arr[i0 + 1] = ny; arr[i0 + 2] = nz;
          arr[i1] = nx; arr[i1 + 1] = ny; arr[i1 + 2] = nz;
        }
      }
    }

    if (closedU && rows >= 2) {
      for (let c = 0; c < cols; c++) {
        const i0 = (baseOffset + c) * 3;
        const i1 = (baseOffset + (rows - 1) * cols + c) * 3;
        let nx = arr[i0] + arr[i1];
        let ny = arr[i0 + 1] + arr[i1 + 1];
        let nz = arr[i0 + 2] + arr[i1 + 2];
        const len = Math.hypot(nx, ny, nz);
        if (len > 1e-8) {
          nx /= len; ny /= len; nz /= len;
          arr[i0] = nx; arr[i0 + 1] = ny; arr[i0 + 2] = nz;
          arr[i1] = nx; arr[i1 + 1] = ny; arr[i1 + 2] = nz;
        }
      }
    }

    norm.needsUpdate = true;
  }

  /**
   * Applies Blender-style "Auto Smooth by Angle" crease splitting:
   * edges whose adjacent faces differ by more than `creaseAngleDeg` get sharp split normals,
   * while smoother regions stay silky smooth.
   */
  function applyCreaseAngleNormals(geometry, creaseAngleDeg) {
    const T = getTHREE();
    const angleDeg = safeNum(creaseAngleDeg, 0);
    if (angleDeg <= 0 || angleDeg >= 179.9) return geometry;

    const pos = geometry.attributes.position;
    if (!pos || pos.count < 3) return geometry;
    const uv = geometry.attributes.uv;
    const idxAttr = geometry.index;
    const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(pos.count / 3);
    if (triCount === 0) return geometry;

    const cosThresh = Math.cos(angleDeg * DEG2RAD);

    // Map coincident positions into weld groups so UV seams stay smooth unless exceeding creaseAngle
    const weldMap = new Map();
    const vertWeldId = new Int32Array(pos.count);
    let nextWeld = 0;
    const invEps = 1e4;
    for (let i = 0; i < pos.count; i++) {
      const kx = Math.round(pos.getX(i) * invEps);
      const ky = Math.round(pos.getY(i) * invEps);
      const kz = Math.round(pos.getZ(i) * invEps);
      const key = kx + "," + ky + "," + kz;
      let wid = weldMap.get(key);
      if (wid === undefined) {
        wid = nextWeld++;
        weldMap.set(key, wid);
      }
      vertWeldId[i] = wid;
    }

    const faceNormals = new Float32Array(triCount * 3);
    const faceAreas = new Float32Array(triCount);
    const weldToTris = new Array(nextWeld);
    for (let i = 0; i < nextWeld; i++) weldToTris[i] = [];

    for (let t = 0; t < triCount; t++) {
      const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
      const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;

      const ax = pos.getX(i0), ay = pos.getY(i0), az = pos.getZ(i0);
      const bx = pos.getX(i1), by = pos.getY(i1), bz = pos.getZ(i1);
      const cx = pos.getX(i2), cy = pos.getY(i2), cz = pos.getZ(i2);

      const abx = bx - ax, aby = by - ay, abz = bz - az;
      const acx = cx - ax, acy = cy - ay, acz = cz - az;
      const nx = aby * acz - abz * acy;
      const ny = abz * acx - abx * acz;
      const nz = abx * acy - aby * acx;
      const len = Math.hypot(nx, ny, nz);

      if (len > 1e-10) {
        faceNormals[t * 3] = nx / len;
        faceNormals[t * 3 + 1] = ny / len;
        faceNormals[t * 3 + 2] = nz / len;
        faceAreas[t] = len * 0.5;
      } else {
        faceNormals[t * 3] = 0;
        faceNormals[t * 3 + 1] = 1;
        faceNormals[t * 3 + 2] = 0;
        faceAreas[t] = 0;
      }

      weldToTris[vertWeldId[i0]].push(t);
      weldToTris[vertWeldId[i1]].push(t);
      weldToTris[vertWeldId[i2]].push(t);
    }

    const outPos = new Float32Array(triCount * 9);
    const outNorm = new Float32Array(triCount * 9);
    const outUv = uv ? new Float32Array(triCount * 6) : null;

    for (let t = 0; t < triCount; t++) {
      const fnx = faceNormals[t * 3];
      const fny = faceNormals[t * 3 + 1];
      const fnz = faceNormals[t * 3 + 2];

      for (let c = 0; c < 3; c++) {
        const vi = idxAttr ? idxAttr.getX(t * 3 + c) : t * 3 + c;
        const outBase = (t * 3 + c) * 3;
        outPos[outBase] = pos.getX(vi);
        outPos[outBase + 1] = pos.getY(vi);
        outPos[outBase + 2] = pos.getZ(vi);

        if (outUv) {
          const uvBase = (t * 3 + c) * 2;
          outUv[uvBase] = uv.getX(vi);
          outUv[uvBase + 1] = uv.getY(vi);
        }

        const adj = weldToTris[vertWeldId[vi]];
        let sx = 0, sy = 0, sz = 0;
        for (let k = 0; k < adj.length; k++) {
          const ot = adj[k];
          const onx = faceNormals[ot * 3];
          const ony = faceNormals[ot * 3 + 1];
          const onz = faceNormals[ot * 3 + 2];
          if (fnx * onx + fny * ony + fnz * onz >= cosThresh) {
            const w = Math.max(faceAreas[ot], 1e-6);
            sx += onx * w;
            sy += ony * w;
            sz += onz * w;
          }
        }
        const slen = Math.hypot(sx, sy, sz);
        if (slen > 1e-8) {
          outNorm[outBase] = sx / slen;
          outNorm[outBase + 1] = sy / slen;
          outNorm[outBase + 2] = sz / slen;
        } else {
          outNorm[outBase] = fnx;
          outNorm[outBase + 1] = fny;
          outNorm[outBase + 2] = fnz;
        }
      }
    }

    const outGeom = new T.BufferGeometry();
    outGeom.setAttribute("position", new T.Float32BufferAttribute(outPos, 3));
    outGeom.setAttribute("normal", new T.Float32BufferAttribute(outNorm, 3));
    if (outUv) outGeom.setAttribute("uv", new T.Float32BufferAttribute(outUv, 2));
    else autoBoxUVs(outGeom);
    outGeom.computeBoundingBox();
    outGeom.computeBoundingSphere();
    return outGeom;
  }

  function finalizeGeometry(geometry, opts) {
    const o = opts || {};
    sanitizePositions(geometry);
    if (o.checkWinding !== false) {
      ensureOutwardWinding(geometry);
    }
    if (!geometry.attributes.normal || o.recomputeNormals) {
      geometry.computeVertexNormals();
    }
    if (o.seamStitch) {
      const s = o.seamStitch;
      stitchGridSeamNormals(geometry, s.baseOffset || 0, s.rows, s.cols, !!s.closedU, !!s.closedV);
    }
    sanitizeNormals(geometry);
    if (!geometry.attributes.uv) {
      autoBoxUVs(geometry);
    } else {
      sanitizeUVs(geometry);
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }

  function mergeGeometries(geometries) {
    const T = getTHREE();
    const valid = [];
    let totalVerts = 0;
    let totalIndices = 0;

    for (let i = 0; i < geometries.length; i++) {
      const g = geometries[i];
      if (!g || !g.attributes || !g.attributes.position || g.attributes.position.count === 0) continue;
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) autoBoxUVs(g);
      const vc = g.attributes.position.count;
      const ic = g.index ? g.index.count : vc;
      valid.push({ g: g, vc: vc, ic: ic });
      totalVerts += vc;
      totalIndices += ic;
    }

    if (valid.length === 0) {
      return bevelBox(0.1, 0.1, 0.1, 0.01, 1);
    }

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);
    const indices = totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);

    let vOff = 0;
    let iOff = 0;
    for (let k = 0; k < valid.length; k++) {
      const item = valid[k];
      const g = item.g;
      const pos = g.attributes.position;
      const norm = g.attributes.normal;
      const uv = g.attributes.uv;

      for (let v = 0; v < item.vc; v++) {
        const b3 = (vOff + v) * 3;
        positions[b3] = safeNum(pos.getX(v), 0);
        positions[b3 + 1] = safeNum(pos.getY(v), 0);
        positions[b3 + 2] = safeNum(pos.getZ(v), 0);
        normals[b3] = safeNum(norm.getX(v), 0);
        normals[b3 + 1] = safeNum(norm.getY(v), 1);
        normals[b3 + 2] = safeNum(norm.getZ(v), 0);
        const b2 = (vOff + v) * 2;
        uvs[b2] = safeNum(uv.getX(v), 0);
        uvs[b2 + 1] = safeNum(uv.getY(v), 0);
      }

      if (g.index) {
        for (let j = 0; j < item.ic; j++) {
          indices[iOff + j] = g.index.getX(j) + vOff;
        }
      } else {
        for (let j = 0; j < item.vc; j++) {
          indices[iOff + j] = vOff + j;
        }
      }

      vOff += item.vc;
      iOff += item.ic;
    }

    const merged = new T.BufferGeometry();
    merged.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    merged.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
    merged.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
    merged.setIndex(createIndexAttribute(T, indices, totalVerts));
    sanitizeNormals(merged);
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    return merged;
  }

  // ==================== SPLINE & CURVE HELPERS ====================

  function dedupePoints3D(pts, closed, eps) {
    const tolSq = (eps || 1e-6) * (eps || 1e-6);
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (out.length === 0 || p.distanceToSquared(out[out.length - 1]) > tolSq) {
        out.push(p.clone());
      }
    }
    if (closed && out.length > 1 && out[0].distanceToSquared(out[out.length - 1]) <= tolSq) {
      out.pop();
    }
    return out;
  }

  function resamplePolylineLinear(pts, count, closed) {
    const T = getTHREE();
    const out = [];
    if (pts.length === 0) {
      for (let i = 0; i < count; i++) out.push(new T.Vector3());
      return out;
    }
    if (pts.length === 1) {
      for (let i = 0; i < count; i++) out.push(pts[0].clone());
      return out;
    }
    const chain = closed ? pts.concat([pts[0].clone()]) : pts.slice();
    const cumLen = [0];
    let total = 0;
    for (let i = 1; i < chain.length; i++) {
      total += chain[i].distanceTo(chain[i - 1]);
      cumLen.push(total);
    }
    if (total < 1e-9) {
      for (let i = 0; i < count; i++) out.push(pts[0].clone());
      return out;
    }
    const denom = closed ? count : Math.max(1, count - 1);
    let seg = 0;
    for (let i = 0; i < count; i++) {
      const target = (i / denom) * total;
      while (seg < cumLen.length - 2 && cumLen[seg + 1] < target) seg++;
      const segLen = Math.max(1e-12, cumLen[seg + 1] - cumLen[seg]);
      const alpha = clamp((target - cumLen[seg]) / segLen, 0, 1);
      out.push(new T.Vector3().lerpVectors(chain[seg], chain[seg + 1], alpha));
    }
    return out;
  }

  /**
   * Resamples a 3D cross-section ring cleanly to `targetCount` arc-length-spaced points
   * using centripetal Catmull-Rom (guaranteed loop/cusp-free, NaN-safe on collapsed stations).
   */
  function resampleRingCatmullRom(rawPts, targetCount, closed) {
    const T = getTHREE();
    const count = Math.max(3, Math.round(targetCount));
    const pts = dedupePoints3D(rawPts, closed, 1e-5);

    if (pts.length === 0) {
      const arr = [];
      for (let i = 0; i < count; i++) arr.push(new T.Vector3());
      return arr;
    }
    if (pts.length === 1) {
      const arr = [];
      for (let i = 0; i < count; i++) arr.push(pts[0].clone());
      return arr;
    }
    if (pts.length === 2) {
      return resamplePolylineLinear(pts, count, closed);
    }

    try {
      const curve = new T.CatmullRomCurve3(pts, !!closed, "centripetal");
      curve.arcLengthDivisions = Math.max(240, count * 8);
      const divisions = closed ? count : Math.max(1, count - 1);
      const sampled = curve.getSpacedPoints(divisions);
      const result = closed ? sampled.slice(0, count) : sampled;
      if (result.length === count) {
        let valid = true;
        for (let i = 0; i < result.length; i++) {
          const p = result[i];
          if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) {
            valid = false;
            break;
          }
        }
        if (valid) return result;
      }
    } catch (_) {
      // Fallback to linear arc-length resampling below
    }

    return resamplePolylineLinear(pts, count, closed);
  }

  /**
   * Computes smooth monotone-safe PCHIP/Catmull-Rom cubic Hermite tangents for a 1D series
   * defined at knot times `t[0..n-1]`, eliminating overshoot/dips on flat-to-steep transitions
   * (such as car hood -> windshield) while keeping domes & roofs silky curved.
   */
  function computePchipSlopes(t, y) {
    const n = y.length;
    const d = new Float64Array(n);
    if (n <= 1) return d;
    if (n === 2) {
      const s = (y[1] - y[0]) / Math.max(1e-9, t[1] - t[0]);
      d[0] = s;
      d[1] = s;
      return d;
    }

    const h = new Float64Array(n - 1);
    const delta = new Float64Array(n - 1);
    for (let i = 0; i < n - 1; i++) {
      h[i] = Math.max(1e-9, t[i + 1] - t[i]);
      delta[i] = (y[i + 1] - y[i]) / h[i];
    }

    // Interior knots: weighted harmonic mean (Fritsch-Carlson)
    for (let i = 1; i < n - 1; i++) {
      const mL = delta[i - 1];
      const mR = delta[i];
      if (mL * mR <= 0) {
        d[i] = 0;
      } else {
        const w1 = 2 * h[i] + h[i - 1];
        const w2 = h[i] + 2 * h[i - 1];
        d[i] = (w1 + w2) / (w1 / mL + w2 / mR);
      }
    }

    // Non-centered 3-point endpoint slopes clamped for monotonicity
    function endSlope(h0, h1, m0, m1) {
      let s = ((2 * h0 + h1) * m0 - h0 * m1) / Math.max(1e-9, h0 + h1);
      if (s * m0 <= 0) return 0;
      if (m0 * m1 <= 0 && Math.abs(s) > Math.abs(3 * m0)) {
        return 3 * m0;
      }
      return s;
    }

    d[0] = endSlope(h[0], h[1], delta[0], delta[1]);
    d[n - 1] = endSlope(h[n - 2], h[n - 3], delta[n - 2], delta[n - 3]);
    return d;
  }

  function evalHermite1D(tKnots, yVals, slopes, u) {
    const n = tKnots.length;
    if (u <= tKnots[0]) return yVals[0];
    if (u >= tKnots[n - 1]) return yVals[n - 1];

    let k = 0;
    let hi = n - 2;
    while (k < hi) {
      const mid = (k + hi + 1) >> 1;
      if (tKnots[mid] <= u) k = mid;
      else hi = mid - 1;
    }

    const h = Math.max(1e-9, tKnots[k + 1] - tKnots[k]);
    const s = clamp((u - tKnots[k]) / h, 0, 1);
    const s2 = s * s;
    const s3 = s2 * s;

    const h00 = 2 * s3 - 3 * s2 + 1;
    const h10 = s3 - 2 * s2 + s;
    const h01 = -2 * s3 + 3 * s2;
    const h11 = s3 - s2;

    return h00 * yVals[k] + h10 * h * slopes[k] + h01 * yVals[k + 1] + h11 * h * slopes[k + 1];
  }

  // ==================== 1. SMOOTH LOFT ====================

  function parseLoftStation(T, station) {
    if (!station) return [];
    if (Array.isArray(station)) {
      return station.map(function (p) { return toVec3(T, p, 0); });
    }
    const pts = station.points || station.pts || [];
    const stationZ = station.z !== undefined ? safeNum(station.z, 0) : 0;
    return pts.map(function (p) {
      if (Array.isArray(p) && p.length === 2) {
        return new T.Vector3(safeNum(p[0], 0), safeNum(p[1], 0), stationZ);
      }
      return toVec3(T, p, stationZ);
    });
  }

  function mirrorHalfRingAcrossX(T, halfPts, closedV) {
    const pts = halfPts.map(function (p) {
      const x = Math.abs(p.x) < 1e-4 ? 0 : p.x;
      return new T.Vector3(x, p.y, p.z);
    });
    if (pts.length === 0) return [];
    if (pts.length === 1) return [new T.Vector3(0, pts[0].y, pts[0].z)];

    if (!closedV) {
      // Open mirrored arch/canopy: determine which end touches X=0
      const startOnAxis = Math.abs(pts[0].x) < 1e-4;
      const endOnAxis = Math.abs(pts[pts.length - 1].x) < 1e-4;
      const out = [];
      if (startOnAxis && !endOnAxis) {
        for (let k = pts.length - 1; k >= 1; k--) {
          out.push(new T.Vector3(-pts[k].x, pts[k].y, pts[k].z));
        }
        for (let k = 0; k < pts.length; k++) out.push(pts[k]);
        return out;
      }
      for (let k = 0; k < pts.length; k++) out.push(pts[k]);
      const startMir = endOnAxis ? pts.length - 2 : pts.length - 1;
      for (let k = startMir; k >= 0; k--) {
        out.push(new T.Vector3(-pts[k].x, pts[k].y, pts[k].z));
      }
      return out;
    }

    // Closed symmetric cross-section ring
    const ring = [];
    for (let k = 0; k < pts.length; k++) ring.push(pts[k]);
    for (let k = pts.length - 1; k >= 0; k--) {
      if (k === pts.length - 1 && Math.abs(pts[k].x) < 1e-4) continue;
      if (k === 0 && Math.abs(pts[k].x) < 1e-4) continue;
      ring.push(new T.Vector3(-pts[k].x, pts[k].y, pts[k].z));
    }
    return ring;
  }

  function smoothLoft(stations, opts) {
    const T = getTHREE();
    const o = opts || {};
    const subdivU = clamp(Math.round(safeNum(o.subdivU, 36)), 2, 200);
    const subdivV = clamp(Math.round(safeNum(o.subdivV, 32)), 3, 200);
    const mirrorX = Boolean(o.mirrorX);
    const closedV = o.closedV !== undefined ? Boolean(o.closedV) : true;
    const capStart = o.capStart !== undefined ? Boolean(o.capStart) : true;
    const capEnd = o.capEnd !== undefined ? Boolean(o.capEnd) : true;
    const archCutouts = Array.isArray(o.archCutouts) ? o.archCutouts : [];
    const creaseAngle = safeNum(o.creaseAngle, 0);

    if (!Array.isArray(stations) || stations.length < 2) {
      return bevelBox(1, 0.5, 2, 0.08, 3);
    }

    // 1. Parse all stations and apply mirrorX consistently
    const rawRings = [];
    let refYDir = 0;
    for (let s = 0; s < stations.length; s++) {
      let pts = parseLoftStation(T, stations[s]);
      if (pts.length === 0) continue;

      if (mirrorX) {
        if (pts.length >= 2) {
          const dy = pts[0].y - pts[pts.length - 1].y;
          if (refYDir === 0 && Math.abs(dy) > 1e-4) {
            refYDir = dy > 0 ? 1 : -1;
          } else if (refYDir !== 0 && Math.abs(dy) > 1e-4 && (dy > 0 ? 1 : -1) !== refYDir) {
            pts = pts.slice().reverse();
          }
        }
        pts = mirrorHalfRingAcrossX(T, pts, closedV);
      }

      rawRings.push(pts);
    }

    if (rawRings.length < 2) {
      return bevelBox(1, 0.5, 2, 0.08, 3);
    }

    // 2. Resample every station ring cleanly to `subdivV` smooth points
    const stationRings = rawRings.map(function (ring) {
      return resampleRingCatmullRom(ring, subdivV, closedV);
    });

    // 3. Longitudinal smooth interpolation across all stations to `subdivU` rings
    const M = stationRings.length;
    const centroids = new Array(M);
    for (let k = 0; k < M; k++) {
      const c = new T.Vector3();
      const ring = stationRings[k];
      for (let j = 0; j < subdivV; j++) c.add(ring[j]);
      c.multiplyScalar(1 / subdivV);
      centroids[k] = c;
    }

    const tKnots = new Float64Array(M);
    tKnots[0] = 0;
    for (let k = 1; k < M; k++) {
      const d = centroids[k].distanceTo(centroids[k - 1]);
      tKnots[k] = tKnots[k - 1] + Math.max(1e-4, d);
    }
    const totalLen = Math.max(1e-6, tKnots[M - 1]);
    for (let k = 0; k < M; k++) tKnots[k] /= totalLen;

    const rings = new Array(subdivU);
    for (let i = 0; i < subdivU; i++) {
      rings[i] = new Array(subdivV);
    }

    const colX = new Float64Array(M);
    const colY = new Float64Array(M);
    const colZ = new Float64Array(M);

    for (let j = 0; j < subdivV; j++) {
      for (let k = 0; k < M; k++) {
        const p = stationRings[k][j];
        colX[k] = p.x;
        colY[k] = p.y;
        colZ[k] = p.z;
      }

      const sx = computePchipSlopes(tKnots, colX);
      const sy = computePchipSlopes(tKnots, colY);
      const sz = computePchipSlopes(tKnots, colZ);

      for (let i = 0; i < subdivU; i++) {
        const u = subdivU > 1 ? i / (subdivU - 1) : 0;
        rings[i][j] = new T.Vector3(
          evalHermite1D(tKnots, colX, sx, u),
          evalHermite1D(tKnots, colY, sy, u),
          evalHermite1D(tKnots, colZ, sz, u)
        );
      }
    }

    // 4. Sculpt smooth curved wheel-arch cutouts (recesses outer fender & lower sill cleanly)
    if (archCutouts.length > 0) {
      // Precompute ring max half-width and ring Z center
      const ringMaxAbsX = new Float64Array(subdivU);
      const ringCenterZ = new Float64Array(subdivU);
      let globalMaxAbsX = 0;

      for (let i = 0; i < subdivU; i++) {
        let mx = 0;
        let czSum = 0;
        for (let j = 0; j < subdivV; j++) {
          const ax = Math.abs(rings[i][j].x);
          if (ax > mx) mx = ax;
          czSum += rings[i][j].z;
        }
        ringMaxAbsX[i] = mx;
        ringCenterZ[i] = czSum / subdivV;
        if (mx > globalMaxAbsX) globalMaxAbsX = mx;
      }

      for (let c = 0; c < archCutouts.length; c++) {
        const cut = archCutouts[c];
        if (!cut) continue;
        const archZ = safeNum(cut.z, 0);
        const archY = safeNum(cut.y, 0.35);
        const archR = Math.max(0.02, safeNum(cut.r !== undefined ? cut.r : cut.radius, 0.38));
        const depth = Math.max(0.02, safeNum(cut.depth, archR * 0.92));
        const side = safeNum(cut.side, 0); // 0 = both sides, 1 = +X, -1 = -X
        const flareAmt = cut.flare !== undefined ? safeNum(cut.flare, 0) : archR * 0.018;

        // Measure body half-width across this arch zone so the inner wheel-well backing is clean & flat
        let archZoneMaxX = 0;
        for (let i = 0; i < subdivU; i++) {
          if (Math.abs(ringCenterZ[i] - archZ) <= archR * 1.25) {
            if (ringMaxAbsX[i] > archZoneMaxX) archZoneMaxX = ringMaxAbsX[i];
          }
        }
        if (archZoneMaxX < 1e-4) archZoneMaxX = globalMaxAbsX;
        const wellWallX = Math.max(0.06, archZoneMaxX - depth);

        const innerR = archR * 0.94;
        const outerR = archR * 1.08;
        const flareEndR = archR * 1.28;

        for (let i = 0; i < subdivU; i++) {
          for (let j = 0; j < subdivV; j++) {
            const p = rings[i][j];
            const absX = Math.abs(p.x);
            if (absX < 1e-4) continue;
            if (side > 0 && p.x < 0) continue;
            if (side < 0 && p.x > 0) continue;

            const dz = p.z - archZ;
            const dy = p.y - archY;
            const dist = Math.hypot(dz, dy);

            if (dist < outerR && absX > wellWallX) {
              const rec = 1 - smoothstep(innerR, outerR, dist);
              const newAbsX = absX - (absX - wellWallX) * rec;
              p.x = (p.x >= 0 ? 1 : -1) * newAbsX;
            } else if (
              flareAmt > 0 &&
              dist >= outerR * 0.96 &&
              dist < flareEndR &&
              dy > -archR * 0.15 &&
              absX > wellWallX + depth * 0.45
            ) {
              const ft = (dist - outerR * 0.96) / Math.max(1e-5, flareEndR - outerR * 0.96);
              const bell = Math.sin(clamp(ft, 0, 1) * Math.PI);
              const newAbsX = absX + flareAmt * bell * bell;
              p.x = (p.x >= 0 ? 1 : -1) * newAbsX;
            }
          }
        }
      }
    }

    // 5. Build main lofted surface mesh with clean UV seam duplication when closedV
    const cols = closedV ? subdivV + 1 : subdivV;
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i < subdivU; i++) {
      const u = subdivU > 1 ? i / (subdivU - 1) : 0;
      for (let c = 0; c < cols; c++) {
        const j = c % subdivV;
        const v = closedV ? c / subdivV : (subdivV > 1 ? c / (subdivV - 1) : 0);
        const p = rings[i][j];
        positions.push(p.x, p.y, p.z);
        uvs.push(u, v);
      }
    }

    // Determine consistent outward quad winding for the main tube relative to ring centroids
    let tubeOrientSum = 0;
    const e1 = new T.Vector3();
    const e2 = new T.Vector3();
    const fn = new T.Vector3();
    const radial = new T.Vector3();
    const midCenter = new T.Vector3();
    const ringCenters = new Array(subdivU);
    for (let i = 0; i < subdivU; i++) {
      const c = new T.Vector3();
      for (let j = 0; j < subdivV; j++) c.add(rings[i][j]);
      c.multiplyScalar(1 / subdivV);
      ringCenters[i] = c;
    }

    for (let i = 0; i < subdivU - 1; i++) {
      midCenter.addVectors(ringCenters[i], ringCenters[i + 1]).multiplyScalar(0.5);
      for (let c = 0; c < cols - 1; c++) {
        const j0 = c % subdivV;
        const j1 = (c + 1) % subdivV;
        const p00 = rings[i][j0];
        const p10 = rings[i + 1][j0];
        const p11 = rings[i + 1][j1];
        e1.subVectors(p10, p00);
        e2.subVectors(p11, p00);
        fn.crossVectors(e1, e2);
        radial.addVectors(p00, p11).multiplyScalar(0.5).sub(midCenter);
        tubeOrientSum += fn.dot(radial);
      }
    }

    const flipTube = tubeOrientSum < 0;

    for (let i = 0; i < subdivU - 1; i++) {
      const row0 = i * cols;
      const row1 = (i + 1) * cols;
      for (let c = 0; c < cols - 1; c++) {
        const a = row0 + c;
        const b = row1 + c;
        const d = row1 + c + 1;
        const e = row0 + c + 1;
        if (!flipTube) {
          indices.push(a, b, d, a, d, e);
        } else {
          indices.push(a, d, b, a, e, d);
        }
      }
    }

    // 6. Add crisp separate-normal start & end caps when closedV
    function addRingCap(ringIdx, isStart) {
      const ring = rings[ringIdx];
      const center = ringCenters[ringIdx];
      // Check if ring is collapsed to a pinpoint
      let maxR = 0;
      for (let j = 0; j < subdivV; j++) {
        const r = ring[j].distanceTo(center);
        if (r > maxR) maxR = r;
      }
      if (maxR < 1e-4) return;

      // Desired outward normal direction along spine
      const spineDir = new T.Vector3();
      if (isStart) {
        spineDir.subVectors(ringCenters[0], ringCenters[Math.min(1, subdivU - 1)]);
      } else {
        spineDir.subVectors(ringCenters[subdivU - 1], ringCenters[Math.max(0, subdivU - 2)]);
      }
      if (spineDir.lengthSq() < 1e-10) {
        spineDir.set(0, 0, isStart ? -1 : 1);
      } else {
        spineDir.normalize();
      }

      // Check fan orientation against desired outward spineDir
      let capDot = 0;
      for (let j = 0; j < subdivV; j++) {
        const p0 = ring[j];
        const p1 = ring[(j + 1) % subdivV];
        e1.subVectors(p0, center);
        e2.subVectors(p1, center);
        fn.crossVectors(e1, e2);
        capDot += fn.dot(spineDir);
      }
      const flipCap = capDot < 0;

      const centerIdx = positions.length / 3;
      positions.push(center.x, center.y, center.z);
      uvs.push(0.5, 0.5);

      const rimBase = positions.length / 3;
      for (let j = 0; j < subdivV; j++) {
        const p = ring[j];
        positions.push(p.x, p.y, p.z);
        const ang = (j / subdivV) * Math.PI * 2;
        uvs.push(0.5 + 0.5 * Math.cos(ang), 0.5 + 0.5 * Math.sin(ang));
      }

      for (let j = 0; j < subdivV; j++) {
        const a = rimBase + j;
        const b = rimBase + ((j + 1) % subdivV);
        if (!flipCap) {
          indices.push(centerIdx, a, b);
        } else {
          indices.push(centerIdx, b, a);
        }
      }
    }

    if (closedV && capStart) addRingCap(0, true);
    if (closedV && capEnd) addRingCap(subdivU - 1, false);

    let geom = new T.BufferGeometry();
    const vertCount = positions.length / 3;
    geom.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    geom.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
    geom.setIndex(createIndexAttribute(T, indices, vertCount));

    geom = finalizeGeometry(geom, {
      checkWinding: true,
      recomputeNormals: true,
      seamStitch: closedV ? { baseOffset: 0, rows: subdivU, cols: cols, closedU: false, closedV: true } : null
    });

    if (creaseAngle > 0) {
      geom = applyCreaseAngleNormals(geom, creaseAngle);
    }

    return geom;
  }

  // ==================== 2. PARALLEL-TRANSPORT SWEEP ====================

  function sweep(profile2D, path3D, opts) {
    const T = getTHREE();
    const o = opts || {};
    const tubularSegments = clamp(Math.round(safeNum(o.tubularSegments, 36)), 2, 240);
    const closedProfile = o.closedProfile !== undefined ? Boolean(o.closedProfile) : true;
    const closedPath = Boolean(o.closedPath);
    const capStart = o.capStart !== undefined ? Boolean(o.capStart) : true;
    const capEnd = o.capEnd !== undefined ? Boolean(o.capEnd) : true;
    const twist = safeNum(o.twist, 0);

    const scaleStartArr = Array.isArray(o.scaleStart)
      ? [safeNum(o.scaleStart[0], 1), safeNum(o.scaleStart[1], 1)]
      : [safeNum(o.scaleStart, 1), safeNum(o.scaleStart, 1)];
    const scaleEndArr = Array.isArray(o.scaleEnd)
      ? [safeNum(o.scaleEnd[0], 1), safeNum(o.scaleEnd[1], 1)]
      : [safeNum(o.scaleEnd, 1), safeNum(o.scaleEnd, 1)];

    // Parse & clean 2D profile
    const rawProf = Array.isArray(profile2D) ? profile2D.map(toVec2) : [];
    const prof = [];
    for (let i = 0; i < rawProf.length; i++) {
      const p = rawProf[i];
      if (prof.length === 0 || Math.hypot(p[0] - prof[prof.length - 1][0], p[1] - prof[prof.length - 1][1]) > 1e-6) {
        prof.push(p);
      }
    }
    if (closedProfile && prof.length > 1 && Math.hypot(prof[0][0] - prof[prof.length - 1][0], prof[0][1] - prof[prof.length - 1][1]) <= 1e-6) {
      prof.pop();
    }

    // Parse & clean 3D path
    const rawPath = Array.isArray(path3D) ? path3D.map(function (p) { return toVec3(T, p, 0); }) : [];
    const pathPtsClean = dedupePoints3D(rawPath, closedPath, 1e-6);

    if (prof.length < 2 || pathPtsClean.length < 2) {
      return bevelBox(0.2, 0.2, 1.0, 0.03, 2);
    }

    // Sample path positions & tangents cleanly
    const ringCount = tubularSegments + 1;
    const centers = new Array(ringCount);
    const tangents = new Array(ringCount);

    if (pathPtsClean.length === 2 && !closedPath) {
      const p0 = pathPtsClean[0];
      const p1 = pathPtsClean[1];
      const dir = new T.Vector3().subVectors(p1, p0).normalize();
      for (let i = 0; i < ringCount; i++) {
        const t = i / tubularSegments;
        centers[i] = new T.Vector3().lerpVectors(p0, p1, t);
        tangents[i] = dir.clone();
      }
    } else {
      const curve = new T.CatmullRomCurve3(pathPtsClean, closedPath, "centripetal");
      curve.arcLengthDivisions = Math.max(240, tubularSegments * 8);
      for (let i = 0; i < ringCount; i++) {
        const u = i / tubularSegments;
        centers[i] = curve.getPointAt(clamp(u, 0, 1));
        const tan = curve.getTangentAt(clamp(u, 0, 1));
        if (tan.lengthSq() < 1e-10) {
          tan.set(0, 0, 1);
        } else {
          tan.normalize();
        }
        tangents[i] = tan;
      }
      if (closedPath) {
        centers[tubularSegments].copy(centers[0]);
        tangents[tubularSegments].copy(tangents[0]);
      }
    }

    // Build parallel-transport (rotation-minimizing Bishop) frames:
    // N = horizontal right, B = local up, T = forward tangent; (N x B = T)
    const normals = new Array(ringCount);
    const binormals = new Array(ringCount);

    let refUp = null;
    if (o.upHint) {
      const hint = toVec3(T, o.upHint, 0);
      if (hint.lengthSq() > 1e-10) {
        hint.normalize();
        if (Math.abs(hint.dot(tangents[0])) < 0.98) {
          refUp = hint;
        }
      }
    }
    if (!refUp) {
      refUp = Math.abs(tangents[0].y) < 0.92 ? new T.Vector3(0, 1, 0) : new T.Vector3(1, 0, 0);
    }
    normals[0] = new T.Vector3().crossVectors(refUp, tangents[0]);
    if (normals[0].lengthSq() < 1e-10) {
      normals[0].set(1, 0, 0);
    } else {
      normals[0].normalize();
    }
    binormals[0] = new T.Vector3().crossVectors(tangents[0], normals[0]).normalize();

    const qStep = new T.Quaternion();
    for (let i = 1; i < ringCount; i++) {
      const prevT = tangents[i - 1];
      const currT = tangents[i];
      const dot = clamp(prevT.dot(currT), -1, 1);
      let nVec = normals[i - 1].clone();

      if (dot < -0.9999) {
        // Rare 180-degree reversal: rotate around binormal
        qStep.setFromAxisAngle(binormals[i - 1], Math.PI);
        nVec.applyQuaternion(qStep);
      } else if (dot < 0.999999) {
        qStep.setFromUnitVectors(prevT, currT);
        nVec.applyQuaternion(qStep);
      }

      // Gram-Schmidt re-orthogonalization
      nVec.addScaledVector(currT, -nVec.dot(currT));
      if (nVec.lengthSq() < 1e-10) {
        const alt = Math.abs(currT.y) < 0.92 ? new T.Vector3(0, 1, 0) : new T.Vector3(1, 0, 0);
        nVec.crossVectors(alt, currT);
      }
      nVec.normalize();
      normals[i] = nVec;
      binormals[i] = new T.Vector3().crossVectors(currT, nVec).normalize();
    }

    // Eliminate holonomy closure twist on closed paths
    if (closedPath) {
      const cosA = clamp(normals[tubularSegments].dot(normals[0]), -1, 1);
      const sinA = binormals[tubularSegments].dot(normals[0]);
      const errAngle = Math.atan2(sinA, cosA);
      if (Math.abs(errAngle) > 1e-6) {
        for (let i = 1; i < ringCount; i++) {
          const ang = -errAngle * (i / tubularSegments);
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          const nOld = normals[i];
          const bOld = binormals[i];
          const nNew = new T.Vector3().addScaledVector(nOld, ca).addScaledVector(bOld, sa).normalize();
          const bNew = new T.Vector3().crossVectors(tangents[i], nNew).normalize();
          normals[i] = nNew;
          binormals[i] = bNew;
        }
      }
    }

    // Apply user twist along path
    if (Math.abs(twist) > 1e-7) {
      for (let i = 0; i < ringCount; i++) {
        const ang = twist * (i / tubularSegments);
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const nOld = normals[i];
        const bOld = binormals[i];
        const nNew = new T.Vector3().addScaledVector(nOld, ca).addScaledVector(bOld, sa).normalize();
        const bNew = new T.Vector3().crossVectors(tangents[i], nNew).normalize();
        normals[i] = nNew;
        binormals[i] = bNew;
      }
    }

    // Determine 2D profile orientation (signed 2D area) so side wall & caps agree
    let profSignedArea2 = 0;
    for (let j = 0; j < prof.length; j++) {
      const p0 = prof[j];
      const p1 = prof[(j + 1) % prof.length];
      profSignedArea2 += p0[0] * p1[1] - p1[0] * p0[1];
    }
    const profIsCCW = profSignedArea2 >= 0;

    // Build swept tube geometry
    const P = prof.length;
    const cols = closedProfile ? P + 1 : P;
    const positions = [];
    const uvs = [];
    const indices = [];

    // Compute profile arc length for distortion-free V UVs
    const profV = new Float64Array(cols);
    profV[0] = 0;
    for (let c = 1; c < cols; c++) {
      const prev = prof[(c - 1) % P];
      const curr = prof[c % P];
      profV[c] = profV[c - 1] + Math.hypot(curr[0] - prev[0], curr[1] - prev[1]);
    }
    const totalProfLen = Math.max(1e-6, profV[cols - 1]);
    for (let c = 0; c < cols; c++) profV[c] /= totalProfLen;

    for (let i = 0; i < ringCount; i++) {
      const u = i / tubularSegments;
      const su = scaleStartArr[0] + (scaleEndArr[0] - scaleStartArr[0]) * u;
      const sv = scaleStartArr[1] + (scaleEndArr[1] - scaleStartArr[1]) * u;
      const ctr = centers[i];
      const nVec = normals[i];
      const bVec = binormals[i];

      for (let c = 0; c < cols; c++) {
        const pt = prof[c % P];
        const pu = pt[0] * su;
        const pv = pt[1] * sv;
        positions.push(
          ctr.x + nVec.x * pu + bVec.x * pv,
          ctr.y + nVec.y * pu + bVec.y * pv,
          ctr.z + nVec.z * pu + bVec.z * pv
        );
        uvs.push(u, profV[c]);
      }
    }

    // Since (N, B, T) is right-handed:
    // If profile is CCW in (N, B), moving along +T means outward normal is (profileTangent x T).
    // Triangle (a=r0[c], b=r0[c+1], d=r1[c+1]) has (b-a) x (d-a) = profileTangent x T -> OUTWARD!
    for (let i = 0; i < tubularSegments; i++) {
      const r0 = i * cols;
      const r1 = (i + 1) * cols;
      for (let c = 0; c < cols - 1; c++) {
        const a = r0 + c;
        const b = r0 + c + 1;
        const d = r1 + c + 1;
        const e = r1 + c;
        if (profIsCCW) {
          indices.push(a, b, d, a, d, e);
        } else {
          indices.push(a, d, b, a, e, d);
        }
      }
    }

    // Add earcut/triangulated crisp start & end caps for closed profiles on open paths
    function addSweepCap(ringIdx, isStart) {
      if (P < 3) return;
      const u = ringIdx / tubularSegments;
      const su = scaleStartArr[0] + (scaleEndArr[0] - scaleStartArr[0]) * u;
      const sv = scaleStartArr[1] + (scaleEndArr[1] - scaleStartArr[1]) * u;
      if (Math.abs(su) < 1e-6 || Math.abs(sv) < 1e-6) return;

      const ctr = centers[ringIdx];
      const nVec = normals[ringIdx];
      const bVec = binormals[ringIdx];

      const contour2D = prof.map(function (pt) {
        return new T.Vector2(pt[0] * su, pt[1] * sv);
      });
      let faces2D = [];
      if (T.ShapeUtils && typeof T.ShapeUtils.triangulateShape === "function") {
        faces2D = T.ShapeUtils.triangulateShape(contour2D, []);
      }

      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
      for (let j = 0; j < P; j++) {
        if (contour2D[j].x < minU) minU = contour2D[j].x;
        if (contour2D[j].x > maxU) maxU = contour2D[j].x;
        if (contour2D[j].y < minV) minV = contour2D[j].y;
        if (contour2D[j].y > maxV) maxV = contour2D[j].y;
      }
      const spanU = Math.max(1e-5, maxU - minU);
      const spanV = Math.max(1e-5, maxV - minV);

      const baseIdx = positions.length / 3;
      for (let j = 0; j < P; j++) {
        const pu = contour2D[j].x;
        const pv = contour2D[j].y;
        positions.push(
          ctr.x + nVec.x * pu + bVec.x * pv,
          ctr.y + nVec.y * pu + bVec.y * pv,
          ctr.z + nVec.z * pu + bVec.z * pv
        );
        uvs.push((pu - minU) / spanU, (pv - minV) / spanV);
      }

      // Desired cap outward normal: -T at start, +T at end.
      const wantDir = tangents[ringIdx].clone();
      if (isStart) wantDir.negate();

      if (faces2D.length > 0) {
        const eA = new T.Vector3();
        const eB = new T.Vector3();
        const cr = new T.Vector3();
        for (let f = 0; f < faces2D.length; f++) {
          const tri = faces2D[f];
          const ia = baseIdx + tri[0];
          const ib = baseIdx + tri[1];
          const ic = baseIdx + tri[2];
          eA.set(
            positions[ib * 3] - positions[ia * 3],
            positions[ib * 3 + 1] - positions[ia * 3 + 1],
            positions[ib * 3 + 2] - positions[ia * 3 + 2]
          );
          eB.set(
            positions[ic * 3] - positions[ia * 3],
            positions[ic * 3 + 1] - positions[ia * 3 + 1],
            positions[ic * 3 + 2] - positions[ia * 3 + 2]
          );
          cr.crossVectors(eA, eB);
          if (cr.dot(wantDir) >= 0) {
            indices.push(ia, ib, ic);
          } else {
            indices.push(ia, ic, ib);
          }
        }
      } else {
        // Fallback centroid fan
        let cx2 = 0, cy2 = 0;
        for (let j = 0; j < P; j++) { cx2 += contour2D[j].x; cy2 += contour2D[j].y; }
        cx2 /= P; cy2 /= P;
        const cIdx = positions.length / 3;
        positions.push(
          ctr.x + nVec.x * cx2 + bVec.x * cy2,
          ctr.y + nVec.y * cx2 + bVec.y * cy2,
          ctr.z + nVec.z * cx2 + bVec.z * cy2
        );
        uvs.push(0.5, 0.5);
        // For CCW profile in (N, B), (N x B = +T), so end cap uses (c, j, j+1), start uses (c, j+1, j)
        const forward = isStart ? !profIsCCW : profIsCCW;
        for (let j = 0; j < P; j++) {
          const a = baseIdx + j;
          const b = baseIdx + ((j + 1) % P);
          if (forward) indices.push(cIdx, a, b);
          else indices.push(cIdx, b, a);
        }
      }
    }

    if (!closedPath && closedProfile) {
      if (capStart) addSweepCap(0, true);
      if (capEnd) addSweepCap(tubularSegments, false);
    }

    const geom = new T.BufferGeometry();
    const vertCount = positions.length / 3;
    geom.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    geom.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
    geom.setIndex(createIndexAttribute(T, indices, vertCount));

    return finalizeGeometry(geom, {
      checkWinding: true,
      recomputeNormals: true,
      seamStitch: {
        baseOffset: 0,
        rows: ringCount,
        cols: cols,
        closedU: closedPath,
        closedV: closedProfile
      }
    });
  }

  // ==================== 3. HOLLOW REVOLVE ====================

  function hollowRevolve(profileXR, opts) {
    const T = getTHREE();
    const o = opts || {};
    const axis = String(o.axis || "x").toLowerCase();
    const segments = clamp(Math.round(safeNum(o.segments, 48)), 6, 256);
    const flipX = Boolean(o.flipX);
    const closedProfile = o.closedProfile !== undefined ? Boolean(o.closedProfile) : true;
    const creaseAngle = safeNum(o.creaseAngle, 0);

    const raw = Array.isArray(profileXR) ? profileXR.map(toVec2) : [];
    const prof = [];
    for (let i = 0; i < raw.length; i++) {
      const a = flipX ? -raw[i][0] : raw[i][0];
      const r = Math.max(0, raw[i][1]);
      if (prof.length === 0 || Math.hypot(a - prof[prof.length - 1][0], r - prof[prof.length - 1][1]) > 1e-6) {
        prof.push([a, r]);
      }
    }
    if (closedProfile && prof.length > 1 && Math.hypot(prof[0][0] - prof[prof.length - 1][0], prof[0][1] - prof[prof.length - 1][1]) <= 1e-6) {
      prof.pop();
    }

    if (prof.length < 2) {
      return bevelBox(0.3, 0.3, 0.3, 0.05, 3);
    }

    const P = prof.length;
    const cols = closedProfile ? P + 1 : P;
    const rows = segments + 1;

    // Arc-length normalized V along cross-section profile
    const profV = new Float64Array(cols);
    profV[0] = 0;
    for (let c = 1; c < cols; c++) {
      const prev = prof[(c - 1) % P];
      const curr = prof[c % P];
      profV[c] = profV[c - 1] + Math.hypot(curr[0] - prev[0], curr[1] - prev[1]);
    }
    const totalProfLen = Math.max(1e-6, profV[cols - 1]);
    for (let c = 0; c < cols; c++) profV[c] /= totalProfLen;

    const positions = new Float32Array(rows * cols * 3);
    const uvs = new Float32Array(rows * cols * 2);

    let pPtr = 0;
    let uPtr = 0;
    for (let s = 0; s < rows; s++) {
      const u = s / segments;
      const theta = u * Math.PI * 2;
      const ct = Math.cos(theta);
      const st = Math.sin(theta);

      for (let c = 0; c < cols; c++) {
        const pt = prof[c % P];
        const a = pt[0];
        const r = pt[1];
        let x, y, z;
        if (axis === "y") {
          x = r * ct;
          y = a;
          z = r * st;
        } else if (axis === "z") {
          x = r * ct;
          y = r * st;
          z = a;
        } else {
          // Default axis === "x": axle along X, wheel rolls along Z, Y is vertical
          x = a;
          y = r * ct;
          z = r * st;
        }
        positions[pPtr++] = x;
        positions[pPtr++] = y;
        positions[pPtr++] = z;
        uvs[uPtr++] = u;
        uvs[uPtr++] = profV[c];
      }
    }

    const indices = [];
    for (let s = 0; s < segments; s++) {
      const r0 = s * cols;
      const r1 = (s + 1) * cols;
      for (let c = 0; c < cols - 1; c++) {
        const a = r0 + c;
        const b = r1 + c;
        const d = r1 + c + 1;
        const e = r0 + c + 1;
        indices.push(a, b, d, a, d, e);
      }
    }

    let geom = new T.BufferGeometry();
    geom.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    geom.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
    geom.setIndex(createIndexAttribute(T, indices, rows * cols));

    geom = finalizeGeometry(geom, {
      checkWinding: true,
      recomputeNormals: true,
      seamStitch: {
        baseOffset: 0,
        rows: rows,
        cols: cols,
        closedU: true,
        closedV: closedProfile
      }
    });

    if (creaseAngle > 0) {
      geom = applyCreaseAngleNormals(geom, creaseAngle);
    }

    return geom;
  }

  // ==================== 4. BEVEL BOX (EXACT ANALYTICAL ROUNDED BOX) ====================

  function bevelBox(w, h, d, radius, smoothness) {
    const T = getTHREE();
    const W = Math.max(0.002, safeNum(w, 1));
    const H = Math.max(0.002, safeNum(h, 1));
    const D = Math.max(0.002, safeNum(d, 1));
    const maxR = Math.min(W, H, D) * 0.45;
    const rawR = radius !== undefined ? safeNum(radius, 0.06) : 0.06;
    const r = clamp(rawR, 0.0005, maxR);
    const seg = clamp(Math.round(safeNum(smoothness, 4)), 1, 16);

    const cx = W * 0.5 - r;
    const cy = H * 0.5 - r;
    const cz = D * 0.5 - r;

    // 1D profile along each face axis: [0..seg] left bevel, [seg..seg+1] flat center, [seg+1..2*seg+1] right bevel
    const gridN = 2 * seg + 2; // vertices per axis on each face
    const dirSamples = new Float64Array(gridN);
    const signSamples = new Float64Array(gridN);

    for (let i = 0; i <= seg; i++) {
      const ang = (1 - i / seg) * (Math.PI * 0.25);
      dirSamples[i] = -Math.tan(ang);
      signSamples[i] = -1;
    }
    for (let i = 0; i <= seg; i++) {
      const ang = (i / seg) * (Math.PI * 0.25);
      dirSamples[seg + 1 + i] = Math.tan(ang);
      signSamples[seg + 1 + i] = 1;
    }

    // 6 faces with right-handed (uAxis x vAxis = wAxis) basis so triangles face outward
    const faces = [
      { u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1], su: W, sv: H, cu: cx, cv: cy, cw: cz },   // +Z
      { u: [-1, 0, 0], v: [0, 1, 0], w: [0, 0, -1], su: W, sv: H, cu: cx, cv: cy, cw: cz }, // -Z
      { u: [0, 0, -1], v: [0, 1, 0], w: [1, 0, 0], su: D, sv: H, cu: cz, cv: cy, cw: cx },  // +X
      { u: [0, 0, 1], v: [0, 1, 0], w: [-1, 0, 0], su: D, sv: H, cu: cz, cv: cy, cw: cx },  // -X
      { u: [1, 0, 0], v: [0, 0, -1], w: [0, 1, 0], su: W, sv: D, cu: cx, cv: cz, cw: cy },  // +Y
      { u: [1, 0, 0], v: [0, 0, 1], w: [0, -1, 0], su: W, sv: D, cu: cx, cv: cz, cw: cy }   // -Y
    ];

    const vertsPerFace = gridN * gridN;
    const totalVerts = vertsPerFace * 6;
    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);
    const indices = [];

    let vBase = 0;
    for (let f = 0; f < 6; f++) {
      const fc = faces[f];
      const ux = fc.u[0], uy = fc.u[1], uz = fc.u[2];
      const vx = fc.v[0], vy = fc.v[1], vz = fc.v[2];
      const wx = fc.w[0], wy = fc.w[1], wz = fc.w[2];

      for (let j = 0; j < gridN; j++) {
        const dv = dirSamples[j];
        const sv = signSamples[j] * fc.cv;
        for (let i = 0; i < gridN; i++) {
          const du = dirSamples[i];
          const su = signSamples[i] * fc.cu;

          // Exact unit sphere direction in local face basis
          const invLen = 1 / Math.hypot(du, dv, 1);
          const lnx = du * invLen;
          const lny = dv * invLen;
          const lnz = invLen;

          // World normal
          const nx = ux * lnx + vx * lny + wx * lnz;
          const ny = uy * lnx + vy * lny + wy * lnz;
          const nz = uz * lnx + vz * lny + wz * lnz;

          // Local coordinate along face axes
          const lu = su + r * lnx;
          const lv = sv + r * lny;
          const lw = fc.cw + r * lnz;

          // World position
          const px = ux * lu + vx * lv + wx * lw;
          const py = uy * lu + vy * lv + wy * lw;
          const pz = uz * lu + vz * lv + wz * lw;

          const idx = vBase + j * gridN + i;
          positions[idx * 3] = px;
          positions[idx * 3 + 1] = py;
          positions[idx * 3 + 2] = pz;

          normals[idx * 3] = nx;
          normals[idx * 3 + 1] = ny;
          normals[idx * 3 + 2] = nz;

          uvs[idx * 2] = clamp((lu + fc.su * 0.5) / fc.su, 0, 1);
          uvs[idx * 2 + 1] = clamp((lv + fc.sv * 0.5) / fc.sv, 0, 1);
        }
      }

      for (let j = 0; j < gridN - 1; j++) {
        for (let i = 0; i < gridN - 1; i++) {
          const a = vBase + j * gridN + i;
          const b = a + 1;
          const c = a + gridN + 1;
          const e = a + gridN;
          indices.push(a, b, c, a, c, e);
        }
      }

      vBase += vertsPerFace;
    }

    const geom = new T.BufferGeometry();
    geom.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    geom.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
    geom.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
    geom.setIndex(createIndexAttribute(T, indices, totalVerts));
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
    return geom;
  }

  // ==================== 5. LOOP SUBDIVISION ====================

  function weldGeometryForLoop(geometry) {
    const pos = geometry.attributes.position;
    const uvAttr = geometry.attributes.uv || null;
    const idxAttr = geometry.index;
    const vertCount = pos.count;
    const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(vertCount / 3);

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < vertCount; i++) {
      const x = safeNum(pos.getX(i), 0);
      const y = safeNum(pos.getY(i), 0);
      const z = safeNum(pos.getZ(i), 0);
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }
    const diag = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ);
    const tol = Math.max(1e-5, diag * 1e-6);
    const invTol = 1 / tol;

    const map = new Map();
    const remap = new Int32Array(vertCount);
    const verts = []; // flat [x, y, z, ...]

    for (let i = 0; i < vertCount; i++) {
      const x = safeNum(pos.getX(i), 0);
      const y = safeNum(pos.getY(i), 0);
      const z = safeNum(pos.getZ(i), 0);
      const key = Math.round(x * invTol) + "," + Math.round(y * invTol) + "," + Math.round(z * invTol);
      let id = map.get(key);
      if (id === undefined) {
        id = verts.length / 3;
        map.set(key, id);
        verts.push(x, y, z);
      }
      remap[i] = id;
    }

    const tris = [];
    const triUVs = uvAttr ? [] : null; // 6 floats per triangle: [u0,v0, u1,v1, u2,v2]

    for (let t = 0; t < triCount; t++) {
      const o0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
      const o1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
      const o2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
      const a = remap[o0];
      const b = remap[o1];
      const c = remap[o2];
      if (a === b || b === c || c === a) continue;
      tris.push(a, b, c);
      if (triUVs) {
        triUVs.push(
          safeNum(uvAttr.getX(o0), 0), safeNum(uvAttr.getY(o0), 0),
          safeNum(uvAttr.getX(o1), 0), safeNum(uvAttr.getY(o1), 0),
          safeNum(uvAttr.getX(o2), 0), safeNum(uvAttr.getY(o2), 0)
        );
      }
    }

    return {
      verts: new Float64Array(verts),
      tris: new Uint32Array(tris),
      triUVs: triUVs ? new Float32Array(triUVs) : null
    };
  }

  function loopSubdivideOnce(state) {
    const verts = state.verts;
    const tris = state.tris;
    const triUVs = state.triUVs;
    const vCount = verts.length / 3;
    const tCount = tris.length / 3;

    // Numeric edge key: u * stride + v (safe in IEEE-754 up to 2^26 vertices)
    const stride = Math.max(vCount + 1, 65536);
    const edgeMap = new Map();
    const neighbors = new Array(vCount);
    for (let i = 0; i < vCount; i++) neighbors[i] = new Set();

    function registerEdge(u, v, opp) {
      const lo = u < v ? u : v;
      const hi = u < v ? v : u;
      const key = lo * stride + hi;
      let info = edgeMap.get(key);
      if (!info) {
        info = { lo: lo, hi: hi, opp0: opp, opp1: -1, count: 1, midIdx: -1 };
        edgeMap.set(key, info);
      } else {
        if (info.count === 1) info.opp1 = opp;
        info.count++;
      }
      neighbors[lo].add(hi);
      neighbors[hi].add(lo);
    }

    for (let t = 0; t < tCount; t++) {
      const a = tris[t * 3];
      const b = tris[t * 3 + 1];
      const c = tris[t * 3 + 2];
      registerEdge(a, b, c);
      registerEdge(b, c, a);
      registerEdge(c, a, b);
    }

    // Track boundary adjacency for creases/open edges
    const boundaryNeighbors = new Array(vCount);
    edgeMap.forEach(function (info) {
      if (info.count === 1) {
        if (!boundaryNeighbors[info.lo]) boundaryNeighbors[info.lo] = [];
        if (!boundaryNeighbors[info.hi]) boundaryNeighbors[info.hi] = [];
        boundaryNeighbors[info.lo].push(info.hi);
        boundaryNeighbors[info.hi].push(info.lo);
      }
    });

    const edgeCount = edgeMap.size;
    const newVerts = new Float64Array((vCount + edgeCount) * 3);

    // Step 1: Update original (even) vertices using Loop weights
    for (let i = 0; i < vCount; i++) {
      const bNb = boundaryNeighbors[i];
      const o = i * 3;
      if (bNb && bNb.length === 2) {
        const b0 = bNb[0] * 3;
        const b1 = bNb[1] * 3;
        newVerts[o] = 0.75 * verts[o] + 0.125 * (verts[b0] + verts[b1]);
        newVerts[o + 1] = 0.75 * verts[o + 1] + 0.125 * (verts[b0 + 1] + verts[b1 + 1]);
        newVerts[o + 2] = 0.75 * verts[o + 2] + 0.125 * (verts[b0 + 2] + verts[b1 + 2]);
      } else if (bNb && bNb.length > 0) {
        // Corner or irregular boundary vertex: pin position
        newVerts[o] = verts[o];
        newVerts[o + 1] = verts[o + 1];
        newVerts[o + 2] = verts[o + 2];
      } else {
        const nSet = neighbors[i];
        const n = nSet.size;
        if (n < 3) {
          newVerts[o] = verts[o];
          newVerts[o + 1] = verts[o + 1];
          newVerts[o + 2] = verts[o + 2];
        } else {
          // Exact Loop trigonometric beta weight (smooth C2 everywhere, C1 at extraordinary vertices)
          const beta = n === 3
            ? 3 / 16
            : (1 / n) * (5 / 8 - Math.pow(3 / 8 + 0.25 * Math.cos((2 * Math.PI) / n), 2));
          const selfW = 1 - n * beta;
          let sx = 0, sy = 0, sz = 0;
          nSet.forEach(function (nb) {
            const no = nb * 3;
            sx += verts[no];
            sy += verts[no + 1];
            sz += verts[no + 2];
          });
          newVerts[o] = selfW * verts[o] + beta * sx;
          newVerts[o + 1] = selfW * verts[o + 1] + beta * sy;
          newVerts[o + 2] = selfW * verts[o + 2] + beta * sz;
        }
      }
    }

    // Step 2: Create new edge (odd) vertices
    let nextIdx = vCount;
    edgeMap.forEach(function (info) {
      const idx = nextIdx++;
      info.midIdx = idx;
      const o = idx * 3;
      const uo = info.lo * 3;
      const vo = info.hi * 3;
      if (info.count === 2 && info.opp0 >= 0 && info.opp1 >= 0) {
        const w0 = info.opp0 * 3;
        const w1 = info.opp1 * 3;
        newVerts[o] = 0.375 * (verts[uo] + verts[vo]) + 0.125 * (verts[w0] + verts[w1]);
        newVerts[o + 1] = 0.375 * (verts[uo + 1] + verts[vo + 1]) + 0.125 * (verts[w0 + 1] + verts[w1 + 1]);
        newVerts[o + 2] = 0.375 * (verts[uo + 2] + verts[vo + 2]) + 0.125 * (verts[w0 + 2] + verts[w1 + 2]);
      } else {
        newVerts[o] = 0.5 * (verts[uo] + verts[vo]);
        newVerts[o + 1] = 0.5 * (verts[uo + 1] + verts[vo + 1]);
        newVerts[o + 2] = 0.5 * (verts[uo + 2] + verts[vo + 2]);
      }
    });

    // Step 3: Split every triangle into 4 child triangles preserving winding
    const newTris = new Uint32Array(tCount * 4 * 3);
    const newTriUVs = triUVs ? new Float32Array(tCount * 4 * 6) : null;

    function getEdgeMid(u, v) {
      const lo = u < v ? u : v;
      const hi = u < v ? v : u;
      return edgeMap.get(lo * stride + hi).midIdx;
    }

    for (let t = 0; t < tCount; t++) {
      const a = tris[t * 3];
      const b = tris[t * 3 + 1];
      const c = tris[t * 3 + 2];
      const ab = getEdgeMid(a, b);
      const bc = getEdgeMid(b, c);
      const ca = getEdgeMid(c, a);

      const base = t * 12;
      newTris[base] = a; newTris[base + 1] = ab; newTris[base + 2] = ca;
      newTris[base + 3] = ab; newTris[base + 4] = b; newTris[base + 5] = bc;
      newTris[base + 6] = ca; newTris[base + 7] = bc; newTris[base + 8] = c;
      newTris[base + 9] = ab; newTris[base + 10] = bc; newTris[base + 11] = ca;

      if (newTriUVs) {
        const ub = t * 6;
        const ua0 = triUVs[ub], va0 = triUVs[ub + 1];
        const ub0 = triUVs[ub + 2], vb0 = triUVs[ub + 3];
        const uc0 = triUVs[ub + 4], vc0 = triUVs[ub + 5];
        const uab = 0.5 * (ua0 + ub0), vab = 0.5 * (va0 + vb0);
        const ubc = 0.5 * (ub0 + uc0), vbc = 0.5 * (vb0 + vc0);
        const uca = 0.5 * (uc0 + ua0), vca = 0.5 * (vc0 + va0);

        const ob = t * 24;
        newTriUVs[ob] = ua0; newTriUVs[ob + 1] = va0;
        newTriUVs[ob + 2] = uab; newTriUVs[ob + 3] = vab;
        newTriUVs[ob + 4] = uca; newTriUVs[ob + 5] = vca;

        newTriUVs[ob + 6] = uab; newTriUVs[ob + 7] = vab;
        newTriUVs[ob + 8] = ub0; newTriUVs[ob + 9] = vb0;
        newTriUVs[ob + 10] = ubc; newTriUVs[ob + 11] = vbc;

        newTriUVs[ob + 12] = uca; newTriUVs[ob + 13] = vca;
        newTriUVs[ob + 14] = ubc; newTriUVs[ob + 15] = vbc;
        newTriUVs[ob + 16] = uc0; newTriUVs[ob + 17] = vc0;

        newTriUVs[ob + 18] = uab; newTriUVs[ob + 19] = vab;
        newTriUVs[ob + 20] = ubc; newTriUVs[ob + 21] = vbc;
        newTriUVs[ob + 22] = uca; newTriUVs[ob + 23] = vca;
      }
    }

    return { verts: newVerts, tris: newTris, triUVs: newTriUVs };
  }

  function subdivide(geometry, levels) {
    const T = getTHREE();
    if (!geometry || !geometry.attributes || !geometry.attributes.position) {
      return bevelBox(1, 1, 1, 0.1, 3);
    }

    const lvls = clamp(Math.round(safeNum(levels, 1)), 1, 3);
    let state = weldGeometryForLoop(geometry);
    if (state.tris.length === 0) {
      const cloned = geometry.clone();
      return finalizeGeometry(cloned, { checkWinding: false, recomputeNormals: true });
    }

    for (let l = 0; l < lvls; l++) {
      const currentTris = state.tris.length / 3;
      if (currentTris * 4 > MAX_SUBDIV_TRIANGLES) {
        break;
      }
      state = loopSubdivideOnce(state);
    }

    const vCount = state.verts.length / 3;
    const tCount = state.tris.length / 3;

    // Compute smooth welded normals directly on the shared topological mesh
    const weldedNormals = new Float32Array(vCount * 3);
    for (let t = 0; t < tCount; t++) {
      const a = state.tris[t * 3];
      const b = state.tris[t * 3 + 1];
      const c = state.tris[t * 3 + 2];
      const ax = state.verts[a * 3], ay = state.verts[a * 3 + 1], az = state.verts[a * 3 + 2];
      const bx = state.verts[b * 3], by = state.verts[b * 3 + 1], bz = state.verts[b * 3 + 2];
      const cx = state.verts[c * 3], cy = state.verts[c * 3 + 1], cz = state.verts[c * 3 + 2];
      const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
      const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      weldedNormals[a * 3] += nx; weldedNormals[a * 3 + 1] += ny; weldedNormals[a * 3 + 2] += nz;
      weldedNormals[b * 3] += nx; weldedNormals[b * 3 + 1] += ny; weldedNormals[b * 3 + 2] += nz;
      weldedNormals[c * 3] += nx; weldedNormals[c * 3 + 1] += ny; weldedNormals[c * 3 + 2] += nz;
    }
    for (let i = 0; i < vCount; i++) {
      const o = i * 3;
      const len = Math.hypot(weldedNormals[o], weldedNormals[o + 1], weldedNormals[o + 2]);
      if (len > 1e-8) {
        weldedNormals[o] /= len;
        weldedNormals[o + 1] /= len;
        weldedNormals[o + 2] /= len;
      } else {
        weldedNormals[o] = 0;
        weldedNormals[o + 1] = 1;
        weldedNormals[o + 2] = 0;
      }
    }

    const outGeom = new T.BufferGeometry();

    if (state.triUVs) {
      // Deduplicate (vertexId, quantizedUV) pairs so UV seams stay crisp while normals remain 100% smooth
      const pairMap = new Map();
      const outPos = [];
      const outNorm = [];
      const outUV = [];
      const outIdx = new Uint32Array(tCount * 3);

      for (let t = 0; t < tCount; t++) {
        for (let c = 0; c < 3; c++) {
          const vid = state.tris[t * 3 + c];
          const u = state.triUVs[t * 6 + c * 2];
          const v = state.triUVs[t * 6 + c * 2 + 1];
          const key = vid + ":" + Math.round(u * 10000) + ":" + Math.round(v * 10000);
          let outV = pairMap.get(key);
          if (outV === undefined) {
            outV = outPos.length / 3;
            pairMap.set(key, outV);
            outPos.push(state.verts[vid * 3], state.verts[vid * 3 + 1], state.verts[vid * 3 + 2]);
            outNorm.push(weldedNormals[vid * 3], weldedNormals[vid * 3 + 1], weldedNormals[vid * 3 + 2]);
            outUV.push(u, v);
          }
          outIdx[t * 3 + c] = outV;
        }
      }

      const finalVertCount = outPos.length / 3;
      outGeom.setAttribute("position", new T.Float32BufferAttribute(new Float32Array(outPos), 3));
      outGeom.setAttribute("normal", new T.Float32BufferAttribute(new Float32Array(outNorm), 3));
      outGeom.setAttribute("uv", new T.Float32BufferAttribute(new Float32Array(outUV), 2));
      outGeom.setIndex(createIndexAttribute(T, finalVertCount > 65535 ? outIdx : new Uint16Array(outIdx), finalVertCount));
    } else {
      outGeom.setAttribute("position", new T.Float32BufferAttribute(new Float32Array(state.verts), 3));
      outGeom.setAttribute("normal", new T.Float32BufferAttribute(weldedNormals, 3));
      outGeom.setIndex(createIndexAttribute(T, vCount > 65535 ? state.tris : new Uint16Array(state.tris), vCount));
      autoBoxUVs(outGeom);
    }

    return finalizeGeometry(outGeom, { checkWinding: false, recomputeNormals: false });
  }

  // ==================== 6. CUSTOM MESH ====================

  function customMesh(vertices, faces, opts) {
    const T = getTHREE();
    const o = opts || {};
    const mirrorX = Boolean(o.mirrorX);
    const subdivLevels = Math.max(0, Math.min(3, Math.round(safeNum(o.subdivide, 0))));
    const flatShading = Boolean(o.flatShading);

    if (!Array.isArray(vertices) || vertices.length < 3 || !Array.isArray(faces) || faces.length === 0) {
      return bevelBox(1, 1, 1, 0.05, 2);
    }

    const verts = [];
    for (let i = 0; i < vertices.length; i++) {
      const p = toVec3(T, vertices[i], 0);
      verts.push(p.x, p.y, p.z);
    }
    const baseVertCount = vertices.length;

    const indices = [];
    for (let f = 0; f < faces.length; f++) {
      const face = faces[f];
      if (!Array.isArray(face) || face.length < 3) continue;
      const i0 = face[0] | 0;
      if (i0 < 0 || i0 >= baseVertCount) continue;
      for (let k = 1; k < face.length - 1; k++) {
        const i1 = face[k] | 0;
        const i2 = face[k + 1] | 0;
        if (i1 < 0 || i1 >= baseVertCount || i2 < 0 || i2 >= baseVertCount) continue;
        if (i0 === i1 || i1 === i2 || i2 === i0) continue;
        indices.push(i0, i1, i2);
      }
    }

    if (indices.length === 0) {
      return bevelBox(1, 1, 1, 0.05, 2);
    }

    // Mirror across X = 0 with centerline stitching and flipped winding
    if (mirrorX) {
      const mirrorMap = new Int32Array(baseVertCount);
      for (let i = 0; i < baseVertCount; i++) {
        const x = verts[i * 3];
        if (Math.abs(x) < 1e-5) {
          verts[i * 3] = 0;
          mirrorMap[i] = i; // Stitch centerline cleanly
        } else {
          const newIdx = verts.length / 3;
          verts.push(-x, verts[i * 3 + 1], verts[i * 3 + 2]);
          mirrorMap[i] = newIdx;
        }
      }

      const origTriLen = indices.length;
      for (let t = 0; t < origTriLen; t += 3) {
        const a = mirrorMap[indices[t]];
        const b = mirrorMap[indices[t + 1]];
        const c = mirrorMap[indices[t + 2]];
        if (a === b || b === c || c === a) continue;
        // Flipped winding for mirrored half
        indices.push(a, c, b);
      }
    }

    let geom = new T.BufferGeometry();
    const vertCount = verts.length / 3;
    geom.setAttribute("position", new T.Float32BufferAttribute(new Float32Array(verts), 3));
    geom.setIndex(createIndexAttribute(T, indices, vertCount));

    if (o.autoWinding !== false) {
      ensureOutwardWinding(geom);
    }

    if (subdivLevels > 0) {
      geom = subdivide(geom, subdivLevels);
    }

    if (flatShading) {
      if (geom.index) {
        geom = geom.toNonIndexed();
      }
      geom.computeVertexNormals();
      sanitizeNormals(geom);
      autoBoxUVs(geom);
      geom.computeBoundingBox();
      geom.computeBoundingSphere();
      return geom;
    }

    geom.computeVertexNormals();
    sanitizeNormals(geom);
    autoBoxUVs(geom);
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
    return geom;
  }

  // ==================== 7. PROJECT SURFACE (RAYCAST PROJECTION) ====================

  function setTempDoubleSide(rootObj, savedMap) {
    const T = getTHREE();
    function visit(node) {
      if (!node) return;
      if (node.isMesh && node.material) {
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (let i = 0; i < mats.length; i++) {
          const m = mats[i];
          if (m && !savedMap.has(m)) {
            savedMap.set(m, m.side);
            m.side = T.DoubleSide;
          }
        }
      }
      if (node.children) {
        for (let i = 0; i < node.children.length; i++) visit(node.children[i]);
      }
    }
    if (Array.isArray(rootObj)) {
      for (let i = 0; i < rootObj.length; i++) visit(rootObj[i]);
    } else {
      visit(rootObj);
    }
  }

  function restoreTempSide(savedMap) {
    savedMap.forEach(function (prevSide, mat) {
      mat.side = prevSide;
    });
  }

  function computeInterpolatedWorldNormal(T, hit, rayDir) {
    const obj = hit.object;
    const geom = obj && obj.geometry;
    const normalMatrix = new T.Matrix3().getNormalMatrix(obj.matrixWorld);
    let localN = hit.face && hit.face.normal ? hit.face.normal.clone() : new T.Vector3(0, 1, 0);

    // Interpolate smooth vertex normals using barycentric coords when available
    if (geom && geom.attributes && geom.attributes.position && geom.attributes.normal && hit.face) {
      const pos = geom.attributes.position;
      const norm = geom.attributes.normal;
      const a = hit.face.a;
      const b = hit.face.b;
      const c = hit.face.c;
      if (a < pos.count && b < pos.count && c < pos.count) {
        const invMat = obj.matrixWorld.clone().invert();
        const localPt = hit.point.clone().applyMatrix4(invMat);
        const va = new T.Vector3().fromBufferAttribute(pos, a);
        const vb = new T.Vector3().fromBufferAttribute(pos, b);
        const vc = new T.Vector3().fromBufferAttribute(pos, c);
        const bary = new T.Vector3();
        if (T.Triangle && typeof T.Triangle.getBarycoord === "function") {
          T.Triangle.getBarycoord(localPt, va, vb, vc, bary);
          if (Number.isFinite(bary.x) && Number.isFinite(bary.y) && Number.isFinite(bary.z)) {
            const na = new T.Vector3().fromBufferAttribute(norm, a);
            const nb = new T.Vector3().fromBufferAttribute(norm, b);
            const nc = new T.Vector3().fromBufferAttribute(norm, c);
            const smoothN = new T.Vector3()
              .addScaledVector(na, bary.x)
              .addScaledVector(nb, bary.y)
              .addScaledVector(nc, bary.z);
            if (smoothN.lengthSq() > 1e-8) {
              localN = smoothN.normalize();
            }
          }
        }
      }
    }

    const worldN = localN.applyMatrix3(normalMatrix);
    if (worldN.lengthSq() < 1e-10) {
      worldN.copy(rayDir).negate();
    }
    worldN.normalize();

    // Ensure normal points back toward the ray origin (outward exterior face)
    if (worldN.dot(rayDir) > 0) {
      worldN.negate();
    }
    return worldN;
  }

  function projectSurface(targetObj, x, z, yStart, dir) {
    const T = getTHREE();
    const originY = yStart !== undefined ? safeNum(yStart, 5) : 5;
    const rayDir = toVec3(T, dir || [0, -1, 0], 0);
    if (rayDir.lengthSq() < 1e-10) rayDir.set(0, -1, 0);
    else rayDir.normalize();

    const origin = new T.Vector3(safeNum(x, 0), originY, safeNum(z, 0));

    if (!targetObj) {
      return {
        hit: false,
        point: new T.Vector3(origin.x, 0, origin.z),
        normal: rayDir.clone().negate()
      };
    }

    if (Array.isArray(targetObj)) {
      for (let i = 0; i < targetObj.length; i++) {
        if (targetObj[i] && typeof targetObj[i].updateMatrixWorld === "function") {
          targetObj[i].updateMatrixWorld(true);
        }
      }
    } else {
      if (typeof targetObj.updateWorldMatrix === "function") {
        targetObj.updateWorldMatrix(true, true);
      } else if (typeof targetObj.updateMatrixWorld === "function") {
        targetObj.updateMatrixWorld(true);
      }
    }

    const savedSides = new Map();
    setTempDoubleSide(targetObj, savedSides);
    try {
      const raycaster = new T.Raycaster(origin, rayDir);
      const hits = Array.isArray(targetObj)
        ? raycaster.intersectObjects(targetObj, true)
        : raycaster.intersectObject(targetObj, true);

      if (hits && hits.length > 0) {
        const best = hits[0];
        const worldNormal = computeInterpolatedWorldNormal(T, best, rayDir);
        return {
          hit: true,
          point: best.point.clone(),
          normal: worldNormal
        };
      }
    } finally {
      restoreTempSide(savedSides);
    }

    return {
      hit: false,
      point: new T.Vector3(origin.x, 0, origin.z),
      normal: rayDir.clone().negate()
    };
  }

  // ==================== 8. CONFORMAL PATCH ====================

  function conformalPatch(targetObj, gridXZ, opts) {
    const T = getTHREE();
    const o = opts || {};
    let offsetIn = o.offsetIn !== undefined ? safeNum(o.offsetIn, -0.004) : -0.004;
    let offsetOut = o.offsetOut !== undefined ? safeNum(o.offsetOut, 0.012) : 0.012;
    if (offsetOut <= offsetIn + 1e-4) {
      const mid = 0.5 * (offsetIn + offsetOut);
      offsetIn = mid - 0.004;
      offsetOut = mid + 0.008;
    }

    const rayDir = toVec3(T, o.rayDir || o.dir || [0, -1, 0], 0);
    if (rayDir.lengthSq() < 1e-10) rayDir.set(0, -1, 0);
    else rayDir.normalize();

    const rayStartOpt = o.rayStart !== undefined ? o.rayStart : (o.yStart !== undefined ? o.yStart : 5);
    const rayPullback = typeof rayStartOpt === "number" ? Math.max(0.5, Math.abs(rayStartOpt)) : 5;

    if (!Array.isArray(gridXZ) || gridXZ.length < 2 || !Array.isArray(gridXZ[0]) || gridXZ[0].length < 2) {
      return bevelBox(0.3, 0.02, 0.2, 0.005, 2);
    }

    const rows = gridXZ.length;
    const cols = gridXZ[0].length;
    const hitPts = new Array(rows);
    const hitNorms = new Array(rows);
    const hitMask = new Array(rows);
    let anyHit = false;

    // Prepare target world matrix & DoubleSide once for the entire grid projection
    if (targetObj) {
      if (Array.isArray(targetObj)) {
        for (let i = 0; i < targetObj.length; i++) {
          if (targetObj[i] && typeof targetObj[i].updateMatrixWorld === "function") {
            targetObj[i].updateMatrixWorld(true);
          }
        }
      } else if (typeof targetObj.updateWorldMatrix === "function") {
        targetObj.updateWorldMatrix(true, true);
      } else if (typeof targetObj.updateMatrixWorld === "function") {
        targetObj.updateMatrixWorld(true);
      }
    }

    const savedSides = new Map();
    if (targetObj) setTempDoubleSide(targetObj, savedSides);

    try {
      const raycaster = new T.Raycaster();
      for (let r = 0; r < rows; r++) {
        hitPts[r] = new Array(cols);
        hitNorms[r] = new Array(cols);
        hitMask[r] = new Array(cols);
        const rowArr = gridXZ[r];

        for (let c = 0; c < cols; c++) {
          const cell = rowArr[Math.min(c, rowArr.length - 1)];
          let origin;
          let fallbackPt;

          if (Array.isArray(cell) && cell.length >= 3) {
            const base = new T.Vector3(safeNum(cell[0], 0), safeNum(cell[1], 0), safeNum(cell[2], 0));
            fallbackPt = base.clone();
            origin = base.clone().addScaledVector(rayDir, -rayPullback);
          } else if (cell && typeof cell === "object" && !Array.isArray(cell) && cell.z !== undefined && cell.y !== undefined) {
            const base = new T.Vector3(safeNum(cell.x, 0), safeNum(cell.y, 0), safeNum(cell.z, 0));
            fallbackPt = base.clone();
            origin = base.clone().addScaledVector(rayDir, -rayPullback);
          } else {
            const gx = Array.isArray(cell) ? safeNum(cell[0], 0) : safeNum(cell && cell.x, 0);
            const gz = Array.isArray(cell) ? safeNum(cell[1], 0) : safeNum(cell && cell.z, 0);
            const startY = typeof rayStartOpt === "number" ? rayStartOpt : 5;
            origin = new T.Vector3(gx, startY, gz);
            fallbackPt = new T.Vector3(gx, 0, gz);
          }

          let found = false;
          if (targetObj) {
            raycaster.set(origin, rayDir);
            const hits = Array.isArray(targetObj)
              ? raycaster.intersectObjects(targetObj, true)
              : raycaster.intersectObject(targetObj, true);
            if (hits && hits.length > 0) {
              hitPts[r][c] = hits[0].point.clone();
              hitNorms[r][c] = computeInterpolatedWorldNormal(T, hits[0], rayDir);
              hitMask[r][c] = true;
              found = true;
              anyHit = true;
            }
          }

          if (!found) {
            hitPts[r][c] = fallbackPt;
            hitNorms[r][c] = rayDir.clone().negate();
            hitMask[r][c] = false;
          }
        }
      }
    } finally {
      if (targetObj) restoreTempSide(savedSides);
    }

    // Smoothly fill any missed corner/edge rays from hitting neighbors so there are zero floor spikes
    if (anyHit) {
      const maxPasses = rows + cols;
      for (let pass = 0; pass < maxPasses; pass++) {
        let missing = 0;
        const fills = [];
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            if (hitMask[r][c]) continue;
            missing++;
            const sumP = new T.Vector3();
            const sumN = new T.Vector3();
            let count = 0;
            const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
            for (let d = 0; d < dirs.length; d++) {
              const nr = r + dirs[d][0];
              const nc = c + dirs[d][1];
              if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && hitMask[nr][nc]) {
                sumP.add(hitPts[nr][nc]);
                sumN.add(hitNorms[nr][nc]);
                count++;
              }
            }
            if (count > 0) {
              sumP.multiplyScalar(1 / count);
              if (sumN.lengthSq() > 1e-8) sumN.normalize();
              else sumN.copy(rayDir).negate();
              fills.push({ r: r, c: c, p: sumP, n: sumN });
            }
          }
        }
        if (missing === 0 || fills.length === 0) break;
        for (let k = 0; k < fills.length; k++) {
          const f = fills[k];
          hitPts[f.r][f.c] = f.p;
          hitNorms[f.r][f.c] = f.n;
          hitMask[f.r][f.c] = true;
        }
      }
    }

    // Compute front & back surface grids
    const front = new Array(rows);
    const back = new Array(rows);
    for (let r = 0; r < rows; r++) {
      front[r] = new Array(cols);
      back[r] = new Array(cols);
      for (let c = 0; c < cols; c++) {
        front[r][c] = hitPts[r][c].clone().addScaledVector(hitNorms[r][c], offsetOut);
        back[r][c] = hitPts[r][c].clone().addScaledVector(hitNorms[r][c], offsetIn);
      }
    }

    // Determine whether grid (r,c) -> (r,c+1) x (r+1,c) points along +hitNormal
    let orientSum = 0;
    const eC = new T.Vector3();
    const eR = new T.Vector3();
    const cr = new T.Vector3();
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        eC.subVectors(front[r][c + 1], front[r][c]);
        eR.subVectors(front[r + 1][c], front[r][c]);
        cr.crossVectors(eC, eR);
        orientSum += cr.dot(hitNorms[r][c]);
      }
    }
    const ccwFront = orientSum >= 0;

    const positions = [];
    const uvs = [];
    const indices = [];

    function pushVert(v, u, vv) {
      const idx = positions.length / 3;
      positions.push(v.x, v.y, v.z);
      uvs.push(u, vv);
      return idx;
    }

    function pushQuad(a, b, c, d, flip) {
      if (!flip) {
        indices.push(a, b, c, a, c, d);
      } else {
        indices.push(a, c, b, a, d, c);
      }
    }

    // Front face (separate vertices for sharp crisp bezel shading at rim)
    const frontBase = positions.length / 3;
    for (let r = 0; r < rows; r++) {
      const vv = r / (rows - 1);
      for (let c = 0; c < cols; c++) {
        pushVert(front[r][c], c / (cols - 1), vv);
      }
    }
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = frontBase + r * cols + c;
        const b = a + 1;
        const d = a + cols + 1;
        const e = a + cols;
        pushQuad(a, b, d, e, !ccwFront);
      }
    }

    // Back face (opposite winding)
    const backBase = positions.length / 3;
    for (let r = 0; r < rows; r++) {
      const vv = r / (rows - 1);
      for (let c = 0; c < cols; c++) {
        pushVert(back[r][c], c / (cols - 1), vv);
      }
    }
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = backBase + r * cols + c;
        const b = a + 1;
        const d = a + cols + 1;
        const e = a + cols;
        pushQuad(a, b, d, e, ccwFront);
      }
    }

    // 4 perimeter side walls (separate vertices for crisp normals)
    function addEdgeWall(frontEdge, backEdge, flipWall) {
      const len = frontEdge.length;
      const base = positions.length / 3;
      for (let k = 0; k < len; k++) {
        const u = len > 1 ? k / (len - 1) : 0;
        pushVert(frontEdge[k], u, 1);
        pushVert(backEdge[k], u, 0);
      }
      for (let k = 0; k < len - 1; k++) {
        const f0 = base + k * 2;
        const b0 = f0 + 1;
        const f1 = base + (k + 1) * 2;
        const b1 = f1 + 1;
        pushQuad(f0, b0, b1, f1, flipWall);
      }
    }

    const topF = [], topB = [], botF = [], botB = [];
    for (let c = 0; c < cols; c++) {
      topF.push(front[0][c]);
      topB.push(back[0][c]);
      botF.push(front[rows - 1][c]);
      botB.push(back[rows - 1][c]);
    }
    const leftF = [], leftB = [], rightF = [], rightB = [];
    for (let r = 0; r < rows; r++) {
      leftF.push(front[r][0]);
      leftB.push(back[r][0]);
      rightF.push(front[r][cols - 1]);
      rightB.push(back[r][cols - 1]);
    }

    // Orient perimeter quads outward matching ccwFront
    addEdgeWall(topF, topB, !ccwFront);
    addEdgeWall(botF, botB, ccwFront);
    addEdgeWall(leftF, leftB, ccwFront);
    addEdgeWall(rightF, rightB, !ccwFront);

    const geom = new T.BufferGeometry();
    const vertCount = positions.length / 3;
    geom.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    geom.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
    geom.setIndex(createIndexAttribute(T, indices, vertCount));

    return finalizeGeometry(geom, { checkWinding: true, recomputeNormals: true });
  }

  // ==================== 9. HIGH-POLY AUTOMOTIVE WHEEL ASSEMBLY ====================

  function makeWheelMaterial(T, spec) {
    const s = spec || {};
    const isPhys = (s.clearcoat && s.clearcoat > 0) && typeof T.MeshPhysicalMaterial === "function";
    const Ctor = isPhys ? T.MeshPhysicalMaterial : T.MeshStandardMaterial;
    const params = {
      color: new T.Color(s.color !== undefined ? s.color : 0xcccccc),
      metalness: s.metalness !== undefined ? clamp(s.metalness, 0, 1) : 0.1,
      roughness: s.roughness !== undefined ? clamp(s.roughness, 0.02, 1) : 0.5
    };
    if (s.envMapIntensity !== undefined) params.envMapIntensity = s.envMapIntensity;
    if (isPhys) {
      params.clearcoat = clamp(s.clearcoat, 0, 1);
      params.clearcoatRoughness = s.clearcoatRoughness !== undefined ? clamp(s.clearcoatRoughness, 0, 1) : 0.1;
    }
    const mat = new Ctor(params);
    mat.userData = { textureName: "none", repeatX: 1, repeatY: 1 };
    return mat;
  }

  function makeWheelMesh(T, name, geom, mat) {
    const mesh = new T.Mesh(geom, mat);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.pbrMaterial = mat;
    return mesh;
  }

  function buildSpokesGeometry(T, spokeStyle, rimSpokes, rHub, rAttach, xHub, xOuter, outDir) {
    const style = String(spokeStyle || "y5").toLowerCase();
    const geoms = [];
    const spokeThick = Math.max(0.011, (rAttach - rHub) * 0.10);

    // Chamfered machined-alloy trapezoid spoke profile
    function makeSpokeProfile(wOuter, wInner, thick) {
      const hw1 = wOuter * 0.5;
      const hw2 = wInner * 0.5;
      const ht = thick * 0.5;
      return [
        [-hw1, -ht * 0.85],
        [hw1, -ht * 0.85],
        [hw2, ht * 0.25],
        [hw2 * 0.72, ht],
        [-hw2 * 0.72, ht],
        [-hw2, ht * 0.25]
      ];
    }

    function radialPt(r, ang, x) {
      return [x, r * Math.cos(ang), r * Math.sin(ang)];
    }

    const axleHint = [outDir, 0, 0];

    if (style === "straight10") {
      const count = Math.max(5, rimSpokes === 5 ? 10 : Math.round(safeNum(rimSpokes, 10)));
      const prof = makeSpokeProfile(spokeThick * 1.15, spokeThick * 0.92, spokeThick * 1.25);
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2;
        const path = [
          radialPt(rHub * 0.82, ang, xHub),
          radialPt(rHub + (rAttach - rHub) * 0.35, ang, xHub + (xOuter - xHub) * 0.32),
          radialPt(rHub + (rAttach - rHub) * 0.72, ang, xHub + (xOuter - xHub) * 0.76),
          radialPt(rAttach * 1.01, ang, xOuter)
        ];
        geoms.push(sweep(prof, path, {
          tubularSegments: 8,
          scaleStart: 1.05,
          scaleEnd: 0.78,
          capStart: true,
          capEnd: true,
          upHint: axleHint
        }));
      }
    } else if (style === "turbine") {
      const count = Math.max(5, rimSpokes === 5 ? 10 : Math.round(safeNum(rimSpokes, 10)));
      const bladeW = spokeThick * 1.85;
      const bladeT = spokeThick * 0.68;
      // Sleek beveled aero turbine blade cross-section
      const prof = [
        [-bladeW * 0.5, -bladeT * 0.3],
        [0, -bladeT * 0.5],
        [bladeW * 0.5, -bladeT * 0.15],
        [bladeW * 0.42, bladeT * 0.45],
        [-bladeW * 0.25, bladeT * 0.5],
        [-bladeW * 0.5, bladeT * 0.15]
      ];
      const swirl = 0.44 * outDir;
      for (let i = 0; i < count; i++) {
        const baseAng = (i / count) * Math.PI * 2;
        const path = [
          radialPt(rHub * 0.82, baseAng, xHub),
          radialPt(rHub + (rAttach - rHub) * 0.34, baseAng + swirl * 0.28, xHub + (xOuter - xHub) * 0.36),
          radialPt(rHub + (rAttach - rHub) * 0.70, baseAng + swirl * 0.68, xHub + (xOuter - xHub) * 0.78),
          radialPt(rAttach * 1.01, baseAng + swirl, xOuter)
        ];
        geoms.push(sweep(prof, path, {
          tubularSegments: 10,
          scaleStart: 0.95,
          scaleEnd: 0.82,
          twist: 0.28 * outDir,
          capStart: true,
          capEnd: true,
          upHint: axleHint
        }));
      }
    } else {
      // Default "y5": Sculpted GT3 Forged Twin Y-Spokes
      const count = Math.max(3, Math.round(safeNum(rimSpokes, 5)));
      const stemProf = makeSpokeProfile(spokeThick * 1.55, spokeThick * 1.25, spokeThick * 1.35);
      const branchProf = makeSpokeProfile(spokeThick * 1.05, spokeThick * 0.85, spokeThick * 1.15);
      const rSplit = rHub + (rAttach - rHub) * 0.34;
      const xSplit = xHub + (xOuter - xHub) * 0.34;
      const splitAngle = (Math.PI / count) * 0.44;

      for (let i = 0; i < count; i++) {
        const baseAng = (i / count) * Math.PI * 2;

        // Sculpted root stem
        const stemPath = [
          radialPt(rHub * 0.78, baseAng, xHub),
          radialPt(rHub + (rSplit - rHub) * 0.55, baseAng, xHub + (xSplit - xHub) * 0.5),
          radialPt(rSplit * 1.04, baseAng, xSplit)
        ];
        geoms.push(sweep(stemProf, stemPath, {
          tubularSegments: 5,
          scaleStart: 1.08,
          scaleEnd: 0.96,
          capStart: true,
          capEnd: true,
          upHint: axleHint
        }));

        // Left & right twin Y-branches sweeping out into concave rim barrel
        for (let dir = -1; dir <= 1; dir += 2) {
          const branchPath = [
            radialPt(rSplit * 0.96, baseAng + dir * splitAngle * 0.08, xSplit),
            radialPt(rSplit + (rAttach - rSplit) * 0.38, baseAng + dir * splitAngle * 0.55, xSplit + (xOuter - xSplit) * 0.40),
            radialPt(rSplit + (rAttach - rSplit) * 0.74, baseAng + dir * splitAngle * 0.85, xSplit + (xOuter - xSplit) * 0.78),
            radialPt(rAttach * 1.01, baseAng + dir * splitAngle, xOuter)
          ];
          geoms.push(sweep(branchProf, branchPath, {
            tubularSegments: 7,
            scaleStart: 1.0,
            scaleEnd: 0.78,
            capStart: true,
            capEnd: true,
            upHint: axleHint
          }));
        }
      }
    }

    return mergeGeometries(geoms);
  }

  function wheelAssembly(opts) {
    const T = getTHREE();
    const o = opts || {};
    const name = String(o.name || "Wheel");
    const radius = Math.max(0.08, safeNum(o.radius, 0.35));
    const width = Math.max(0.06, safeNum(o.width, 0.27));
    const side = safeNum(o.side, 1) >= 0 ? 1 : -1; // +1 = right (+X outboard), -1 = left (-X outboard)
    const tireColor = o.tireColor || "#151618";
    const rimColor = o.rimColor || "#d0d4dc";
    const rimSpokes = o.rimSpokes !== undefined ? safeNum(o.rimSpokes, 5) : 5;
    const spokeStyle = o.spokeStyle || "y5";
    const caliperColor = o.caliperColor || "#e11d48";
    const brakeDisc = o.brakeDisc !== undefined ? Boolean(o.brakeDisc) : true;
    const segments = clamp(Math.round(safeNum(o.segments, 48)), 16, 96);

    const group = new T.Group();
    group.name = name;
    group.userData.isWheelAssembly = true;
    group.userData.partType = "wheel";

    const hw = width * 0.5;
    const rRim = radius * 0.675; // Low-profile performance tire
    const rLip = rRim + radius * 0.018;
    const rBarrelInner = rRim * 0.84;
    const rHub = rRim * 0.285;
    const rAttach = rRim * 0.90;

    // 1. High-Poly Hollow-Revolved Tire with Curved Sidewall Bulge, Chamfered Shoulders & Tread Grooves
    const gDepth = radius * 0.011;
    const tireProfile = [
      [-hw * 0.85, rRim - radius * 0.014],
      [-hw * 0.91, rRim + radius * 0.014],
      [-hw * 0.97, rRim + (radius - rRim) * 0.28],
      [-hw * 1.00, rRim + (radius - rRim) * 0.56],
      [-hw * 0.96, rRim + (radius - rRim) * 0.80],
      [-hw * 0.86, radius * 0.980],
      [-hw * 0.72, radius * 0.996],
      [-hw * 0.48, radius],
      [-hw * 0.42, radius - gDepth],
      [-hw * 0.36, radius],
      [-hw * 0.14, radius],
      [-hw * 0.08, radius - gDepth],
      [0, radius],
      [hw * 0.08, radius - gDepth],
      [hw * 0.14, radius],
      [hw * 0.36, radius],
      [hw * 0.42, radius - gDepth],
      [hw * 0.48, radius],
      [hw * 0.72, radius * 0.996],
      [hw * 0.86, radius * 0.980],
      [hw * 0.96, rRim + (radius - rRim) * 0.80],
      [hw * 1.00, rRim + (radius - rRim) * 0.56],
      [hw * 0.97, rRim + (radius - rRim) * 0.28],
      [hw * 0.91, rRim + radius * 0.014],
      [hw * 0.85, rRim - radius * 0.014]
    ];
    const tireGeom = hollowRevolve(tireProfile, { axis: "x", segments: segments });
    const tireMat = makeWheelMaterial(T, {
      color: tireColor,
      roughness: 0.86,
      metalness: 0.02,
      envMapIntensity: 0.35
    });
    group.add(makeWheelMesh(T, name + "_Tire", tireGeom, tireMat));

    // 2. Deep-Dish Hollow Forged Alloy Rim Barrel (flipX mirrors outboard dish cleanly for left/right sides)
    const rimProfile = [
      // Outboard stepped forged lip (+X when side = +1)
      [hw * 0.88, rLip],
      [hw * 0.90, rLip - radius * 0.010],
      [hw * 0.84, rRim * 0.945],
      [hw * 0.72, rRim * 0.915],
      [hw * 0.50, rRim * 0.885],
      // Deep inner barrel wall
      [-hw * 0.72, rRim * 0.875],
      [-hw * 0.86, rRim * 0.955],
      [-hw * 0.88, rRim * 0.920],
      [-hw * 0.84, rBarrelInner],
      // Inner lip return
      [hw * 0.56, rBarrelInner],
      [hw * 0.76, rRim * 0.885],
      [hw * 0.84, rRim * 0.920],
      [hw * 0.86, rLip - radius * 0.008]
    ];
    const rimGeom = hollowRevolve(rimProfile, {
      axis: "x",
      segments: segments,
      flipX: side < 0
    });
    const rimMat = makeWheelMaterial(T, {
      color: rimColor,
      metalness: 0.90,
      roughness: 0.18,
      clearcoat: 0.35,
      clearcoatRoughness: 0.12
    });
    group.add(makeWheelMesh(T, name + "_RimBarrel", rimGeom, rimMat));

    // 3. Sculpted Concave Radial Spokes
    const xHub = side * (hw * 0.34);
    const xOuter = side * (hw * 0.74);
    const spokesGeom = buildSpokesGeometry(T, spokeStyle, rimSpokes, rHub, rAttach, xHub, xOuter, side);
    group.add(makeWheelMesh(T, name + "_Spokes", spokesGeom, rimMat));

    // 4. Center Hub Cap + Machined Emblem Medallion + 5 Lug Nuts
    const hubProfile = [
      [hw * 0.18, rHub * 1.06],
      [hw * 0.44, rHub * 0.96],
      [hw * 0.48, rHub * 0.78],
      [hw * 0.40, rHub * 0.58],
      [hw * 0.44, rHub * 0.38],
      [hw * 0.44, 0.004],
      [hw * 0.18, 0.004]
    ];
    const hubGeom = hollowRevolve(hubProfile, {
      axis: "x",
      segments: Math.max(24, Math.floor(segments * 0.65)),
      flipX: side < 0
    });
    group.add(makeWheelMesh(T, name + "_CenterHub", hubGeom, rimMat));

    // Dark satin center badge cap
    const capThickness = hw * 0.08;
    const badgeGeom = new T.CylinderGeometry(rHub * 0.44, rHub * 0.46, capThickness, 24);
    badgeGeom.rotateZ(Math.PI * 0.5);
    badgeGeom.translate(side * (hw * 0.445), 0, 0);
    const badgeMat = makeWheelMaterial(T, {
      color: "#181c24",
      metalness: 0.55,
      roughness: 0.25,
      clearcoat: 0.75,
      clearcoatRoughness: 0.08
    });
    group.add(makeWheelMesh(T, name + "_CenterCap", badgeGeom, badgeMat));

    // 5 Chrome Lug Nuts around bolt circle
    const lugGeoms = [];
    const rBolt = rHub * 0.68;
    const lugR = rHub * 0.125;
    const lugLen = hw * 0.16;
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2 + Math.PI / 5;
      const g = new T.CylinderGeometry(lugR * 0.85, lugR, lugLen, 6);
      g.rotateZ(Math.PI * 0.5);
      g.translate(side * (hw * 0.43), rBolt * Math.cos(ang), rBolt * Math.sin(ang));
      lugGeoms.push(g);
    }
    const lugMat = makeWheelMaterial(T, {
      color: "#e6ebf2",
      metalness: 0.96,
      roughness: 0.12
    });
    group.add(makeWheelMesh(T, name + "_LugNuts", mergeGeometries(lugGeoms), lugMat));

    // 5. Recessed Drilled Metallic Brake Rotor + Painted Brembo Caliper inside hollow barrel
    if (brakeDisc) {
      const rRotor = rRim * 0.74;
      const xRotor = side * (hw * 0.03);
      const discHalfT = width * 0.042;

      // Brushed vented steel rotor with concentric cooling grooves & inner hat
      const rotorProfile = [
        [-discHalfT, rRotor * 0.42],
        [-discHalfT, rRotor * 0.985],
        [-discHalfT * 0.55, rRotor],
        [-discHalfT * 0.28, rRotor * 0.96],
        [discHalfT * 0.28, rRotor * 0.96],
        [discHalfT * 0.55, rRotor],
        [discHalfT, rRotor * 0.985],
        [discHalfT, rRotor * 0.84],
        [discHalfT * 0.80, rRotor * 0.82],
        [discHalfT, rRotor * 0.80],
        [discHalfT, rRotor * 0.66],
        [discHalfT * 0.80, rRotor * 0.64],
        [discHalfT, rRotor * 0.62],
        [discHalfT, rRotor * 0.42]
      ];
      const rotorGeom = hollowRevolve(rotorProfile, {
        axis: "x",
        segments: segments,
        flipX: side < 0
      });
      rotorGeom.translate(xRotor, 0, 0);
      const rotorMat = makeWheelMaterial(T, {
        color: "#b8bec8",
        metalness: 0.88,
        roughness: 0.30
      });
      group.add(makeWheelMesh(T, name + "_BrakeRotor", rotorGeom, rotorMat));

      // Dark anodized rotor hat bell connecting rotor to hub
      const hatGeom = new T.CylinderGeometry(rRotor * 0.46, rRotor * 0.43, hw * 0.36, 28);
      hatGeom.rotateZ(Math.PI * 0.5);
      hatGeom.translate(xRotor + side * (hw * 0.06), 0, 0);
      const hatMat = makeWheelMaterial(T, {
        color: "#2b303a",
        metalness: 0.72,
        roughness: 0.38
      });
      group.add(makeWheelMesh(T, name + "_RotorHat", hatGeom, hatMat));

      // Painted Brembo-style multi-piston brake caliper wrapping rotor perimeter cleanly behind spokes
      // With upHint=[1,0,0], sweep N points radially inward and B points axially along +X
      const calArcPts = [];
      const calRadius = rRotor * 0.90;
      const calCenterAng = -Math.PI * 0.35; // Clean rear-upper quadrant (~10 / 2 o'clock)
      const calSpan = 0.88;
      const calSteps = 8;
      const calX = xRotor + side * (hw * 0.045);
      for (let i = 0; i <= calSteps; i++) {
        const ang = calCenterAng - calSpan * 0.5 + (i / calSteps) * calSpan;
        calArcPts.push([calX, calRadius * Math.cos(ang), calRadius * Math.sin(ang)]);
      }

      const calRadial = rRotor * 0.27;
      const calAxial = width * 0.20; // Straddles rotor cleanly while staying well behind spokes
      const calProfile = [
        [-calRadial * 0.42, -calAxial * 0.46],
        [calRadial * 0.52, -calAxial * 0.46],
        [calRadial * 0.56, -calAxial * 0.14],
        [calRadial * 0.56, calAxial * 0.14],
        [calRadial * 0.52, calAxial * 0.46],
        [-calRadial * 0.42, calAxial * 0.46],
        [-calRadial * 0.54, calAxial * 0.26],
        [-calRadial * 0.54, -calAxial * 0.26]
      ];
      const caliperGeom = sweep(calProfile, calArcPts, {
        tubularSegments: 14,
        scaleStart: 0.88,
        scaleEnd: 0.88,
        capStart: true,
        capEnd: true,
        upHint: [1, 0, 0]
      });
      const caliperMat = makeWheelMaterial(T, {
        color: caliperColor,
        metalness: 0.25,
        roughness: 0.20,
        clearcoat: 0.92,
        clearcoatRoughness: 0.08
      });
      group.add(makeWheelMesh(T, name + "_BrakeCaliper", caliperGeom, caliperMat));
    }

    return group;
  }

  // ==================== EXPORT PUBLIC API ====================

  const api = {
    smoothLoft: smoothLoft,
    sweep: sweep,
    hollowRevolve: hollowRevolve,
    bevelBox: bevelBox,
    subdivide: subdivide,
    customMesh: customMesh,
    projectSurface: projectSurface,
    conformalPatch: conformalPatch,
    wheelAssembly: wheelAssembly,
    autoBoxUVs: autoBoxUVs,
    ensureOutwardWinding: ensureOutwardWinding,
    mergeGeometries: mergeGeometries
  };

  if (typeof window !== "undefined") window.CCStudio3DGeo = api;
  if (typeof globalThis !== "undefined") globalThis.CCStudio3DGeo = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
