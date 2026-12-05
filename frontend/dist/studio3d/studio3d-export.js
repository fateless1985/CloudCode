// SPDX-License-Identifier: MIT
/**
 * CloudCode Built-in Zero-Blender 3D Studio — Multi-Format Export Engine
 * Pure JavaScript, zero external CDN or runtime dependencies.
 * Exposes `window.CCStudio3DExport`:
 *   - toGLB(rootObject, options) -> Promise<Uint8Array>
 *   - toGLTF(rootObject, options) -> Promise<string>
 *   - toOBJ(rootObject, mtlFilename) -> { obj: string, mtl: string }
 *   - toSTL(rootObject) -> Uint8Array
 *   - toBlenderPy(sceneSpec, rootObject) -> string
 *   - uint8ToBase64(u8) -> string
 *   - downloadBytes(bytesOrStr, filename, mime) -> Promise<{ ok, canceled, filename, message, error }>
 *   - downloadBlob(blobOrBytes, filename, mime) -> Promise<{ ok, canceled, filename, message, error }>
 */
(function () {
  "use strict";

  // ── Numeric & Utility Helpers ──────────────────────────────────────────────

  function clamp01(v) {
    if (!Number.isFinite(v)) return 0;
    return v < 0 ? 0 : (v > 1 ? 1 : v);
  }

  function safeFloat(v) {
    return Number.isFinite(v) ? v : 0;
  }

  function fmtNum(v, decimals) {
    const n = safeFloat(v);
    const s = n.toFixed(decimals === undefined ? 6 : decimals);
    return s === "-0.000000" || s === "-0.0000" || s === "-0.00" ? s.slice(1) : s;
  }

  function sanitizeName(name, fallback) {
    const raw = String(name || "").trim();
    const cleaned = raw.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
    return cleaned || fallback || "Object";
  }

  function utf8Encode(str) {
    if (typeof TextEncoder !== "undefined") {
      return new TextEncoder().encode(str);
    }
    if (typeof Buffer !== "undefined") {
      const b = Buffer.from(str, "utf8");
      return new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
    }
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) {
        out.push(c);
      } else if (c < 0x800) {
        out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        const c2 = str.charCodeAt(++i);
        const cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
        out.push(
          0xf0 | (cp >> 18),
          0x80 | ((cp >> 12) & 0x3f),
          0x80 | ((cp >> 6) & 0x3f),
          0x80 | (cp & 0x3f)
        );
      } else {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return new Uint8Array(out);
  }

  function uint8ToBase64(input) {
    let u8;
    if (input instanceof Uint8Array) {
      u8 = input;
    } else if (input instanceof ArrayBuffer) {
      u8 = new Uint8Array(input);
    } else if (ArrayBuffer.isView(input)) {
      u8 = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    } else if (typeof input === "string") {
      u8 = utf8Encode(input);
    } else {
      u8 = new Uint8Array(0);
    }
    if (typeof Buffer !== "undefined" && typeof Buffer.from === "function") {
      return Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString("base64");
    }
    const CHUNK = 0x8000;
    const parts = [];
    for (let i = 0; i < u8.length; i += CHUNK) {
      const end = Math.min(i + CHUNK, u8.length);
      let s = "";
      for (let j = i; j < end; j++) {
        s += String.fromCharCode(u8[j]);
      }
      parts.push(s);
    }
    return btoa(parts.join(""));
  }

  function base64ToUint8(b64) {
    const clean = String(b64 || "").replace(/^data:[^;]+;base64,/, "").replace(/\s+/g, "");
    if (!clean) return new Uint8Array(0);
    if (typeof Buffer !== "undefined" && typeof Buffer.from === "function") {
      const buf = Buffer.from(clean, "base64");
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    }
    const bin = atob(clean);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      u8[i] = bin.charCodeAt(i);
    }
    return u8;
  }

  let hostSaveSeq = 0;

  function isEmbeddedWindow() {
    try {
      return typeof window !== "undefined" && Boolean(window.parent && window.parent !== window);
    } catch (_) {
      return false;
    }
  }

  function dataUrlToBase64(dataUrl) {
    const str = String(dataUrl || "");
    const commaIdx = str.indexOf(",");
    if (commaIdx === -1) return "";
    const meta = str.slice(0, commaIdx);
    const body = str.slice(commaIdx + 1);
    if (/;base64/i.test(meta)) {
      return body.replace(/\s+/g, "");
    }
    try {
      return uint8ToBase64(decodeURIComponent(body));
    } catch (_) {
      return uint8ToBase64(body);
    }
  }

  async function toBase64Payload(bytesOrStr) {
    if (typeof Blob !== "undefined" && bytesOrStr instanceof Blob) {
      if (typeof bytesOrStr.arrayBuffer === "function") {
        const buf = await bytesOrStr.arrayBuffer();
        return uint8ToBase64(new Uint8Array(buf));
      }
      return new Promise(function (resolve, reject) {
        const reader = new FileReader();
        reader.onload = function () { resolve(dataUrlToBase64(reader.result)); };
        reader.onerror = function () { reject(reader.error || new Error("Failed to read Blob")); };
        reader.readAsDataURL(bytesOrStr);
      });
    }
    if (typeof bytesOrStr === "string" && /^data:[^,]*,/i.test(bytesOrStr)) {
      return dataUrlToBase64(bytesOrStr);
    }
    return uint8ToBase64(bytesOrStr);
  }

  function triggerBrowserDownload(bytesOrStr, filename, mime) {
    if (typeof document === "undefined" || typeof Blob === "undefined" || typeof URL === "undefined") {
      return { ok: false, error: "Download API unavailable" };
    }
    const safeFile = String(filename || "export.bin");
    const a = document.createElement("a");
    let objUrl = null;
    if (typeof bytesOrStr === "string" && /^data:[^,]*,/i.test(bytesOrStr)) {
      a.href = bytesOrStr;
    } else {
      const blob = bytesOrStr instanceof Blob
        ? bytesOrStr
        : new Blob([bytesOrStr], { type: mime || "application/octet-stream" });
      objUrl = URL.createObjectURL(blob);
      a.href = objUrl;
    }
    a.download = safeFile;
    a.style.display = "none";
    (document.body || document.documentElement).appendChild(a);
    try {
      a.click();
    } finally {
      if (a.parentNode) a.parentNode.removeChild(a);
      if (objUrl) {
        setTimeout(function () {
          try { URL.revokeObjectURL(objUrl); } catch (_) {}
        }, 15000);
      }
    }
    return { ok: true, canceled: false, filename: safeFile, message: "Saved " + safeFile };
  }

  function postSaveToParent(filename, base64) {
    return new Promise(function (resolve) {
      const id = "ccsave_" + Date.now() + "_" + (++hostSaveSeq);
      let acked = false;
      let settled = false;

      function cleanup() {
        clearTimeout(ackTimer);
        clearTimeout(resultTimer);
        window.removeEventListener("message", onMessage);
      }

      function finish(res) {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(res);
      }

      function onMessage(ev) {
        const msg = ev && ev.data;
        if (!msg || typeof msg !== "object" || msg.id !== id) return;
        if (msg.type === "cloudcode-save-file-ack") {
          acked = true;
          clearTimeout(ackTimer);
          return;
        }
        if (msg.type === "cloudcode-save-file-result") {
          finish({
            ok: Boolean(msg.ok),
            handled: true,
            canceled: Boolean(msg.canceled),
            filename: filename,
            message: msg.message || "",
            error: msg.error || ""
          });
        }
      }

      window.addEventListener("message", onMessage);

      const ackTimer = setTimeout(function () {
        if (!acked) {
          finish({ ok: false, handled: false, fallback: true });
        }
      }, 1500);

      const resultTimer = setTimeout(function () {
        finish({ ok: false, handled: acked, canceled: false, error: "Save dialog timed out" });
      }, 300000);

      try {
        window.parent.postMessage({
          type: "cloudcode-save-file",
          id: id,
          filename: String(filename || "model.glb"),
          base64: String(base64 || "")
        }, "*");
      } catch (err) {
        finish({ ok: false, handled: false, fallback: true, error: err && err.message ? err.message : String(err) });
      }
    });
  }

  async function downloadBytes(bytesOrStr, filename, mime) {
    const safeFile = String(filename || "export.bin");
    if (isEmbeddedWindow()) {
      try {
        const base64 = await toBase64Payload(bytesOrStr);
        const hostRes = await postSaveToParent(safeFile, base64);
        if (hostRes && hostRes.handled) {
          return hostRes;
        }
      } catch (_) {
        // Fallback to standard browser download
      }
    }
    return triggerBrowserDownload(bytesOrStr, safeFile, mime);
  }

  function downloadBlob(blobOrBytes, filename, mime) {
    return downloadBytes(blobOrBytes, filename, mime);
  }

  // ── Pure-JS Fallback PNG Encoder (for DataTexture / Node mock canvases) ───

  const CRC32_TABLE = (function () {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes, start, length) {
    let c = 0xffffffff;
    const end = start + length;
    for (let i = start; i < end; i++) {
      c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function adler32(bytes) {
    let a = 1;
    let b = 0;
    for (let i = 0; i < bytes.length; i++) {
      a = (a + bytes[i]) % 65521;
      b = (b + a) % 65521;
    }
    return ((b << 16) | a) >>> 0;
  }

  function makePngChunk(typeStr, data) {
    const chunk = new Uint8Array(12 + data.length);
    const dv = new DataView(chunk.buffer);
    dv.setUint32(0, data.length, false);
    chunk[4] = typeStr.charCodeAt(0);
    chunk[5] = typeStr.charCodeAt(1);
    chunk[6] = typeStr.charCodeAt(2);
    chunk[7] = typeStr.charCodeAt(3);
    chunk.set(data, 8);
    const crc = crc32(chunk, 4, 4 + data.length);
    dv.setUint32(8 + data.length, crc, false);
    return chunk;
  }

  function encodeRGBAtoPNG(width, height, rgba) {
    const w = Math.max(1, width | 0);
    const h = Math.max(1, height | 0);
    const rowBytes = w * 4;
    const raw = new Uint8Array(h * (1 + rowBytes));
    for (let y = 0; y < h; y++) {
      const dst = y * (1 + rowBytes);
      raw[dst] = 0; // filter type 0 (None)
      const srcStart = y * rowBytes;
      if (rgba && srcStart + rowBytes <= rgba.length) {
        raw.set(rgba.subarray(srcStart, srcStart + rowBytes), dst + 1);
      } else {
        for (let x = 0; x < w; x++) {
          const p = dst + 1 + x * 4;
          raw[p] = 200; raw[p + 1] = 200; raw[p + 2] = 200; raw[p + 3] = 255;
        }
      }
    }
    // Wrap raw scanlines in uncompressed zlib (RFC 1950 + stored DEFLATE blocks)
    const MAX_BLK = 65535;
    const numBlocks = Math.max(1, Math.ceil(raw.length / MAX_BLK));
    const zlib = new Uint8Array(2 + raw.length + numBlocks * 5 + 4);
    zlib[0] = 0x78; // CMF: deflate, 32K window
    zlib[1] = 0x01; // FLG: no dict, check bits valid (0x7801 % 31 === 0)
    let pos = 2;
    let off = 0;
    for (let b = 0; b < numBlocks; b++) {
      const len = Math.min(MAX_BLK, raw.length - off);
      const isFinal = (b === numBlocks - 1) ? 1 : 0;
      zlib[pos++] = isFinal; // BFINAL=isFinal, BTYPE=00 (stored)
      zlib[pos++] = len & 0xff;
      zlib[pos++] = (len >>> 8) & 0xff;
      const nlen = (~len) & 0xffff;
      zlib[pos++] = nlen & 0xff;
      zlib[pos++] = (nlen >>> 8) & 0xff;
      zlib.set(raw.subarray(off, off + len), pos);
      pos += len;
      off += len;
    }
    const adler = adler32(raw);
    const zdv = new DataView(zlib.buffer);
    zdv.setUint32(pos, adler, false);

    const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const ihdrData = new Uint8Array(13);
    const idv = new DataView(ihdrData.buffer);
    idv.setUint32(0, w, false);
    idv.setUint32(4, h, false);
    ihdrData[8] = 8; // bit depth
    ihdrData[9] = 6; // RGBA
    ihdrData[10] = 0; // compression
    ihdrData[11] = 0; // filter
    ihdrData[12] = 0; // interlace
    const ihdr = makePngChunk("IHDR", ihdrData);
    const idat = makePngChunk("IDAT", zlib);
    const iend = makePngChunk("IEND", new Uint8Array(0));

    const png = new Uint8Array(sig.length + ihdr.length + idat.length + iend.length);
    let p = 0;
    png.set(sig, p); p += sig.length;
    png.set(ihdr, p); p += ihdr.length;
    png.set(idat, p); p += idat.length;
    png.set(iend, p);
    return png;
  }

  function isPngBytes(u8) {
    return !!(u8 && u8.length >= 8 &&
      u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47 &&
      u8[4] === 0x0d && u8[5] === 0x0a && u8[6] === 0x1a && u8[7] === 0x0a);
  }

  function isJpegBytes(u8) {
    return !!(u8 && u8.length >= 3 && u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff);
  }

  async function extractImageBytes(image) {
    if (!image) return null;

    // 1. Browser HTMLCanvasElement with toBlob
    if (typeof image.toBlob === "function" && typeof Blob !== "undefined") {
      try {
        const blob = await new Promise(function (resolve) {
          try {
            image.toBlob(function (b) { resolve(b || null); }, "image/png");
          } catch (_) {
            resolve(null);
          }
        });
        if (blob && typeof blob.arrayBuffer === "function") {
          const buf = await blob.arrayBuffer();
          const u8 = new Uint8Array(buf);
          if (isPngBytes(u8)) return { bytes: u8, mimeType: "image/png" };
        }
      } catch (_) {}
    }

    // 2. Canvas (real or mock) with toDataURL
    if (typeof image.toDataURL === "function") {
      try {
        const dataUrl = image.toDataURL("image/png");
        if (typeof dataUrl === "string" && dataUrl.indexOf("base64,") !== -1) {
          const u8 = base64ToUint8(dataUrl);
          if (isPngBytes(u8)) return { bytes: u8, mimeType: "image/png" };
          if (isJpegBytes(u8)) return { bytes: u8, mimeType: "image/jpeg" };
        }
      } catch (_) {}
    }

    // 3. OffscreenCanvas with convertToBlob
    if (typeof image.convertToBlob === "function") {
      try {
        const blob = await image.convertToBlob({ type: "image/png" });
        if (blob && typeof blob.arrayBuffer === "function") {
          const u8 = new Uint8Array(await blob.arrayBuffer());
          if (isPngBytes(u8)) return { bytes: u8, mimeType: "image/png" };
        }
      } catch (_) {}
    }

    // 4. HTMLImageElement / ImageBitmap -> draw onto temporary canvas in browser
    if (typeof document !== "undefined" && typeof document.createElement === "function") {
      const w = image.naturalWidth || image.videoWidth || image.width || 0;
      const h = image.naturalHeight || image.videoHeight || image.height || 0;
      if (w > 0 && h > 0) {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(image, 0, 0, w, h);
            const dataUrl = canvas.toDataURL("image/png");
            if (typeof dataUrl === "string" && dataUrl.indexOf("base64,") !== -1) {
              const u8 = base64ToUint8(dataUrl);
              if (isPngBytes(u8)) return { bytes: u8, mimeType: "image/png" };
            }
          }
        } catch (_) {}
      }
    }

    // 5. Raw RGBA pixel buffer (THREE.DataTexture or Node mock canvas with .data)
    if (image.data && (image.width > 0) && (image.height > 0)) {
      const rgba = image.data instanceof Uint8Array
        ? image.data
        : new Uint8Array(image.data.buffer || image.data, image.data.byteOffset || 0, image.data.byteLength || image.data.length);
      return { bytes: encodeRGBAtoPNG(image.width, image.height, rgba), mimeType: "image/png" };
    }

    // 6. Node mock canvas with getContext('2d').getImageData(...)
    if (typeof image.getContext === "function" && image.width > 0 && image.height > 0) {
      try {
        const ctx = image.getContext("2d");
        if (ctx && typeof ctx.getImageData === "function") {
          const imgData = ctx.getImageData(0, 0, image.width, image.height);
          if (imgData && imgData.data) {
            const rgba = new Uint8Array(imgData.data.buffer, imgData.data.byteOffset, imgData.data.byteLength);
            return { bytes: encodeRGBAtoPNG(image.width, image.height, rgba), mimeType: "image/png" };
          }
        }
      } catch (_) {}
    }

    // 7. Fallback: mock canvas with width/height only -> generate valid solid PNG
    if (image.width > 0 && image.height > 0) {
      const w = Math.min(64, image.width | 0);
      const h = Math.min(64, image.height | 0);
      return { bytes: encodeRGBAtoPNG(w, h, null), mimeType: "image/png" };
    }

    return null;
  }

  // ── Pure-JS Matrix & Geometry Helpers ──────────────────────────────────────

  function isExcludedNode(node, includeHidden) {
    if (!node) return true;
    if (!includeHidden && node.visible === false) return true;
    if (node.name === "__RigOverlay__") return true;
    const ud = node.userData;
    if (ud && (ud.excludeFromExport || ud.isHelper || ud.isSelectionHelper)) return true;
    if (node.isGridHelper || node.isAxesHelper || node.isBoxHelper || node.isCameraHelper || node.isLightHelper) {
      return true;
    }
    return false;
  }

  function isExportableMesh(node) {
    return !!(
      node &&
      node.isMesh &&
      node.geometry &&
      node.geometry.attributes &&
      node.geometry.attributes.position &&
      node.geometry.attributes.position.count > 0
    );
  }

  function getWorldMatrixElements(node) {
    if (node && node.matrixWorld && node.matrixWorld.elements && node.matrixWorld.elements.length === 16) {
      return node.matrixWorld.elements;
    }
    return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  }

  function det3x3(m) {
    const a = m[0], b = m[4], c = m[8];
    const d = m[1], e = m[5], f = m[9];
    const g = m[2], h = m[6], i = m[10];
    return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  }

  function computeNormalMatrix3(m) {
    // Inverse-transpose of upper-left 3x3 of column-major 4x4 matrix m
    const a00 = m[0], a10 = m[1], a20 = m[2];
    const a01 = m[4], a11 = m[5], a21 = m[6];
    const a02 = m[8], a12 = m[9], a22 = m[10];

    const c00 = a11 * a22 - a12 * a21;
    const c01 = -(a10 * a22 - a12 * a20);
    const c02 = a10 * a21 - a11 * a20;

    const c10 = -(a01 * a22 - a02 * a21);
    const c11 = a00 * a22 - a02 * a20;
    const c12 = -(a00 * a21 - a01 * a20);

    const c20 = a01 * a12 - a02 * a11;
    const c21 = -(a00 * a12 - a02 * a10);
    const c22 = a00 * a11 - a01 * a10;

    const det = a00 * c00 + a01 * c01 + a02 * c02;
    if (!Number.isFinite(det) || Math.abs(det) < 1e-12) {
      return [1, 0, 0, 0, 1, 0, 0, 0, 1];
    }
    const invDet = 1.0 / det;
    // Column-major 3x3 cofactor matrix / det = inverse transpose
    return [
      c00 * invDet, c01 * invDet, c02 * invDet,
      c10 * invDet, c11 * invDet, c12 * invDet,
      c20 * invDet, c21 * invDet, c22 * invDet,
    ];
  }

  function transformPoint(m, x, y, z, out, offset) {
    out[offset] = m[0] * x + m[4] * y + m[8] * z + m[12];
    out[offset + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    out[offset + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  }

  function transformNormal(nm, x, y, z, out, offset) {
    let nx = nm[0] * x + nm[3] * y + nm[6] * z;
    let ny = nm[1] * x + nm[4] * y + nm[7] * z;
    let nz = nm[2] * x + nm[5] * y + nm[8] * z;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-8) {
      nx /= len; ny /= len; nz /= len;
    } else {
      nx = 0; ny = 1; nz = 0;
    }
    out[offset] = nx;
    out[offset + 1] = ny;
    out[offset + 2] = nz;
  }

  function readVec3Attr(attr, index) {
    if (typeof attr.getX === "function") {
      return [safeFloat(attr.getX(index)), safeFloat(attr.getY(index)), safeFloat(attr.getZ(index))];
    }
    const base = index * (attr.itemSize || 3);
    return [safeFloat(attr.array[base]), safeFloat(attr.array[base + 1]), safeFloat(attr.array[base + 2])];
  }

  function readVec2Attr(attr, index) {
    if (typeof attr.getX === "function") {
      return [safeFloat(attr.getX(index)), safeFloat(attr.getY(index))];
    }
    const base = index * (attr.itemSize || 2);
    return [safeFloat(attr.array[base]), safeFloat(attr.array[base + 1])];
  }

  function computeSmoothNormals(positions, indices) {
    const vertCount = (positions.length / 3) | 0;
    const normals = new Float32Array(vertCount * 3);
    const triCount = indices ? ((indices.length / 3) | 0) : ((vertCount / 3) | 0);
    for (let t = 0; t < triCount; t++) {
      const i0 = indices ? indices[t * 3] : t * 3;
      const i1 = indices ? indices[t * 3 + 1] : t * 3 + 1;
      const i2 = indices ? indices[t * 3 + 2] : t * 3 + 2;
      const ax = positions[i0 * 3], ay = positions[i0 * 3 + 1], az = positions[i0 * 3 + 2];
      const bx = positions[i1 * 3], by = positions[i1 * 3 + 1], bz = positions[i1 * 3 + 2];
      const cx = positions[i2 * 3], cy = positions[i2 * 3 + 1], cz = positions[i2 * 3 + 2];
      const abx = bx - ax, aby = by - ay, abz = bz - az;
      const acx = cx - ax, acy = cy - ay, acz = cz - az;
      const nx = aby * acz - abz * acy;
      const ny = abz * acx - abx * acz;
      const nz = abx * acy - aby * acx;
      normals[i0 * 3] += nx; normals[i0 * 3 + 1] += ny; normals[i0 * 3 + 2] += nz;
      normals[i1 * 3] += nx; normals[i1 * 3 + 1] += ny; normals[i1 * 3 + 2] += nz;
      normals[i2 * 3] += nx; normals[i2 * 3 + 1] += ny; normals[i2 * 3 + 2] += nz;
    }
    for (let i = 0; i < vertCount; i++) {
      const o = i * 3;
      const len = Math.hypot(normals[o], normals[o + 1], normals[o + 2]);
      if (len > 1e-8) {
        normals[o] /= len;
        normals[o + 1] /= len;
        normals[o + 2] /= len;
      } else {
        normals[o] = 0;
        normals[o + 1] = 1;
        normals[o + 2] = 0;
      }
    }
    return normals;
  }

  function extractMaterialProps(mat) {
    const color = (mat && mat.color) ? [clamp01(mat.color.r), clamp01(mat.color.g), clamp01(mat.color.b)] : [0.8, 0.8, 0.8];
    const opacity = (mat && typeof mat.opacity === "number") ? clamp01(mat.opacity) : 1.0;
    const transparent = !!(mat && (mat.transparent || opacity < 0.999));
    const metalness = (mat && typeof mat.metalness === "number") ? clamp01(mat.metalness) : 0.0;
    const roughness = (mat && typeof mat.roughness === "number")
      ? clamp01(mat.roughness)
      : (mat && mat.isMeshBasicMaterial ? 1.0 : 0.6);
    const clearcoat = (mat && typeof mat.clearcoat === "number") ? clamp01(mat.clearcoat) : 0.0;
    const clearcoatRoughness = (mat && typeof mat.clearcoatRoughness === "number") ? clamp01(mat.clearcoatRoughness) : 0.0;
    const emissiveIntensity = (mat && typeof mat.emissiveIntensity === "number") ? Math.max(0, safeFloat(mat.emissiveIntensity)) : 1.0;
    const emissiveRaw = (mat && mat.emissive) ? [clamp01(mat.emissive.r), clamp01(mat.emissive.g), clamp01(mat.emissive.b)] : [0, 0, 0];
    const hasEmissiveColor = (emissiveRaw[0] > 0 || emissiveRaw[1] > 0 || emissiveRaw[2] > 0) && emissiveIntensity > 0;
    const doubleSided = !!(mat && mat.side === 2);
    const flatShading = !!(mat && mat.flatShading);
    const alphaTest = (mat && typeof mat.alphaTest === "number" && mat.alphaTest > 0) ? clamp01(mat.alphaTest) : 0;
    return {
      name: (mat && mat.name) ? String(mat.name) : "",
      color: color,
      opacity: opacity,
      transparent: transparent,
      metalness: metalness,
      roughness: roughness,
      clearcoat: clearcoat,
      clearcoatRoughness: clearcoatRoughness,
      emissiveRaw: emissiveRaw,
      emissiveIntensity: emissiveIntensity,
      hasEmissiveColor: hasEmissiveColor,
      doubleSided: doubleSided,
      flatShading: flatShading,
      alphaTest: alphaTest,
      map: (mat && mat.map) ? mat.map : null,
      emissiveMap: (mat && mat.emissiveMap) ? mat.emissiveMap : null,
      normalMap: (mat && mat.normalMap) ? mat.normalMap : null,
    };
  }

  function collectVisibleMeshes(rootObject, includeHidden) {
    const meshes = [];
    if (!rootObject) return meshes;
    if (typeof rootObject.updateMatrixWorld === "function") {
      rootObject.updateMatrixWorld(true);
    }
    function walk(node) {
      if (isExcludedNode(node, includeHidden)) return;
      if (isExportableMesh(node)) {
        meshes.push(node);
      }
      const children = node.children;
      if (children && children.length) {
        for (let i = 0; i < children.length; i++) {
          walk(children[i]);
        }
      }
    }
    walk(rootObject);
    return meshes;
  }

  function getMeshPrimitiveGroups(mesh) {
    const geom = mesh.geometry;
    const idxAttr = geom.index;
    const posCount = geom.attributes.position.count;
    const totalIndices = idxAttr ? idxAttr.count : posCount;
    const isMatArray = Array.isArray(mesh.material);
    if (isMatArray && Array.isArray(geom.groups) && geom.groups.length > 0) {
      const out = [];
      for (let i = 0; i < geom.groups.length; i++) {
        const g = geom.groups[i];
        const start = Math.max(0, g.start | 0);
        const count = Math.min(totalIndices - start, g.count === Infinity ? totalIndices - start : (g.count | 0));
        if (count >= 3) {
          out.push({
            start: start,
            count: count,
            material: mesh.material[g.materialIndex] || mesh.material[0] || null,
          });
        }
      }
      if (out.length > 0) return out;
    }
    return [{
      start: 0,
      count: totalIndices,
      material: isMatArray ? (mesh.material[0] || null) : (mesh.material || null),
    }];
  }

  // ── glTF 2.0 Core Document Builder (shared by toGLB & toGLTF) ──────────────

  function mapThreeWrapToGLTF(wrap) {
    // Three.js constants: RepeatWrapping=1000, ClampToEdgeWrapping=1001, MirroredRepeatWrapping=1002
    if (wrap === 1001) return 33071; // CLAMP_TO_EDGE
    if (wrap === 1002) return 33648; // MIRRORED_REPEAT
    return 10497; // REPEAT
  }

  function decomposeLocalTRS(node) {
    let tx = 0, ty = 0, tz = 0;
    let qx = 0, qy = 0, qz = 0, qw = 1;
    let sx = 1, sy = 1, sz = 1;

    if (node.matrixAutoUpdate === false && node.matrix && typeof node.matrix.decompose === "function") {
      const T = typeof THREE !== "undefined" ? THREE : (typeof globalThis !== "undefined" ? globalThis.THREE : null);
      if (T && T.Vector3 && T.Quaternion) {
        const p = new T.Vector3();
        const q = new T.Quaternion();
        const s = new T.Vector3();
        node.matrix.decompose(p, q, s);
        tx = p.x; ty = p.y; tz = p.z;
        qx = q.x; qy = q.y; qz = q.z; qw = q.w;
        sx = s.x; sy = s.y; sz = s.z;
      }
    } else {
      if (node.position) {
        tx = safeFloat(node.position.x);
        ty = safeFloat(node.position.y);
        tz = safeFloat(node.position.z);
      }
      if (node.quaternion) {
        qx = safeFloat(node.quaternion.x);
        qy = safeFloat(node.quaternion.y);
        qz = safeFloat(node.quaternion.z);
        qw = safeFloat(node.quaternion.w);
      }
      if (node.scale) {
        sx = safeFloat(node.scale.x);
        sy = safeFloat(node.scale.y);
        sz = safeFloat(node.scale.z);
      }
    }

    const qLen = Math.hypot(qx, qy, qz, qw);
    if (qLen > 1e-8) {
      qx /= qLen; qy /= qLen; qz /= qLen; qw /= qLen;
    } else {
      qx = 0; qy = 0; qz = 0; qw = 1;
    }

    const res = {};
    if (Math.abs(tx) > 1e-7 || Math.abs(ty) > 1e-7 || Math.abs(tz) > 1e-7) {
      res.translation = [tx, ty, tz];
    }
    if (Math.abs(qx) > 1e-7 || Math.abs(qy) > 1e-7 || Math.abs(qz) > 1e-7 || Math.abs(qw - 1) > 1e-7) {
      res.rotation = [qx, qy, qz, qw];
    }
    if (Math.abs(sx - 1) > 1e-7 || Math.abs(sy - 1) > 1e-7 || Math.abs(sz - 1) > 1e-7) {
      res.scale = [sx, sy, sz];
    }
    return res;
  }

  async function buildGLTFDocument(rootObject, options) {
    const opts = options || {};
    const includeHidden = !!opts.includeHidden;
    if (rootObject && typeof rootObject.updateMatrixWorld === "function") {
      rootObject.updateMatrixWorld(true);
    }

    const gltf = {
      asset: {
        version: "2.0",
        generator: "CloudCode 3D Studio Exporter",
      },
      scene: 0,
      scenes: [{ name: sanitizeName(opts.sceneName || (rootObject && rootObject.name), "Scene"), nodes: [] }],
      nodes: [],
      meshes: [],
      materials: [],
      accessors: [],
      bufferViews: [],
      buffers: [],
    };

    const extensionsUsed = new Set();
    const binParts = [];
    let binByteLength = 0;

    function appendToBin(typedOrU8, target) {
      const u8 = typedOrU8 instanceof Uint8Array
        ? typedOrU8
        : new Uint8Array(typedOrU8.buffer, typedOrU8.byteOffset, typedOrU8.byteLength);
      const pad = (4 - (binByteLength % 4)) % 4;
      if (pad > 0) {
        binParts.push(new Uint8Array(pad));
        binByteLength += pad;
      }
      const byteOffset = binByteLength;
      binParts.push(u8);
      binByteLength += u8.byteLength;
      const bv = {
        buffer: 0,
        byteOffset: byteOffset,
        byteLength: u8.byteLength,
      };
      if (target !== undefined) bv.target = target;
      const bvIndex = gltf.bufferViews.length;
      gltf.bufferViews.push(bv);
      return bvIndex;
    }

    const samplerMap = new Map();
    const imageMap = new Map();
    const textureMap = new Map();
    const materialMap = new Map();

    function getOrCreateSampler(tex) {
      const wrapS = mapThreeWrapToGLTF(tex && tex.wrapS);
      const wrapT = mapThreeWrapToGLTF(tex && tex.wrapT);
      const key = wrapS + ":" + wrapT;
      if (samplerMap.has(key)) return samplerMap.get(key);
      if (!gltf.samplers) gltf.samplers = [];
      const idx = gltf.samplers.length;
      gltf.samplers.push({
        magFilter: 9729, // LINEAR
        minFilter: 9987, // LINEAR_MIPMAP_LINEAR
        wrapS: wrapS,
        wrapT: wrapT,
      });
      samplerMap.set(key, idx);
      return idx;
    }

    async function getOrCreateImage(image) {
      if (!image) return -1;
      if (imageMap.has(image)) return imageMap.get(image);
      const extracted = await extractImageBytes(image);
      if (!extracted || !extracted.bytes || extracted.bytes.length === 0) {
        imageMap.set(image, -1);
        return -1;
      }
      if (!gltf.images) gltf.images = [];
      // Do NOT set bufferView.target for image data (glTF 2.0 spec compliance)
      const bvIndex = appendToBin(extracted.bytes, undefined);
      const idx = gltf.images.length;
      gltf.images.push({
        bufferView: bvIndex,
        mimeType: extracted.mimeType || "image/png",
      });
      imageMap.set(image, idx);
      return idx;
    }

    async function getOrCreateTextureInfo(tex) {
      if (!tex || !tex.image) return null;
      let texIdx;
      if (textureMap.has(tex)) {
        texIdx = textureMap.get(tex);
      } else {
        const imgIdx = await getOrCreateImage(tex.image);
        if (imgIdx < 0) return null;
        const samplerIdx = getOrCreateSampler(tex);
        if (!gltf.textures) gltf.textures = [];
        texIdx = gltf.textures.length;
        gltf.textures.push({
          sampler: samplerIdx,
          source: imgIdx,
        });
        textureMap.set(tex, texIdx);
      }
      const info = { index: texIdx };
      const rx = (tex.repeat && Number.isFinite(tex.repeat.x)) ? tex.repeat.x : 1;
      const ry = (tex.repeat && Number.isFinite(tex.repeat.y)) ? tex.repeat.y : 1;
      const ox = (tex.offset && Number.isFinite(tex.offset.x)) ? tex.offset.x : 0;
      const oy = (tex.offset && Number.isFinite(tex.offset.y)) ? tex.offset.y : 0;
      if (Math.abs(rx - 1) > 1e-6 || Math.abs(ry - 1) > 1e-6 || Math.abs(ox) > 1e-6 || Math.abs(oy) > 1e-6) {
        extensionsUsed.add("KHR_texture_transform");
        info.extensions = {
          KHR_texture_transform: {
            offset: [ox, 1 - ry - oy],
            scale: [rx, ry],
          },
        };
      }
      return info;
    }

    async function getOrCreateMaterial(mat) {
      const cacheKey = mat || "__DEFAULT__";
      if (materialMap.has(cacheKey)) return materialMap.get(cacheKey);
      const p = extractMaterialProps(mat);
      const idx = gltf.materials.length;
      const matDef = {
        name: p.name || ("Material_" + idx),
        pbrMetallicRoughness: {
          baseColorFactor: [p.color[0], p.color[1], p.color[2], p.opacity],
          metallicFactor: p.metalness,
          roughnessFactor: p.roughness,
        },
      };

      const baseTex = await getOrCreateTextureInfo(p.map);
      if (baseTex) {
        matDef.pbrMetallicRoughness.baseColorTexture = baseTex;
      }

      const emTex = await getOrCreateTextureInfo(p.emissiveMap);
      if (emTex) {
        matDef.emissiveTexture = emTex;
      }

      if (p.hasEmissiveColor || emTex) {
        if (p.hasEmissiveColor) {
          if (p.emissiveIntensity <= 1.0) {
            matDef.emissiveFactor = [
              clamp01(p.emissiveRaw[0] * p.emissiveIntensity),
              clamp01(p.emissiveRaw[1] * p.emissiveIntensity),
              clamp01(p.emissiveRaw[2] * p.emissiveIntensity),
            ];
          } else {
            matDef.emissiveFactor = [p.emissiveRaw[0], p.emissiveRaw[1], p.emissiveRaw[2]];
            extensionsUsed.add("KHR_materials_emissive_strength");
            matDef.extensions = matDef.extensions || {};
            matDef.extensions.KHR_materials_emissive_strength = {
              emissiveStrength: p.emissiveIntensity,
            };
          }
        } else {
          matDef.emissiveFactor = [1, 1, 1];
        }
      }

      const normTex = await getOrCreateTextureInfo(p.normalMap);
      if (normTex) {
        matDef.normalTexture = normTex;
      }

      if (p.clearcoat > 0.001) {
        extensionsUsed.add("KHR_materials_clearcoat");
        matDef.extensions = matDef.extensions || {};
        matDef.extensions.KHR_materials_clearcoat = {
          clearcoatFactor: p.clearcoat,
          clearcoatRoughnessFactor: p.clearcoatRoughness,
        };
      }

      if (p.transparent) {
        matDef.alphaMode = "BLEND";
      } else if (p.alphaTest > 0) {
        matDef.alphaMode = "MASK";
        matDef.alphaCutoff = p.alphaTest;
      }

      if (p.doubleSided) {
        matDef.doubleSided = true;
      }

      gltf.materials.push(matDef);
      materialMap.set(cacheKey, idx);
      return idx;
    }

    const activeRig = (
      rootObject &&
      rootObject.userData &&
      rootObject.userData.rig &&
      Array.isArray(rootObject.userData.rig.bones) &&
      rootObject.userData.rig.bones.length > 0
    ) ? rootObject.userData.rig : null;
    const rigBoneIndexMap = new Map();
    if (activeRig) {
      for (let bi = 0; bi < activeRig.bones.length; bi++) {
        rigBoneIndexMap.set(activeRig.bones[bi].name, bi);
      }
    }

    function addPrimitiveFromSlice(geom, start, count, matIndex, flatShading, rigSkinInfo) {
      const posAttr = geom.attributes.position;
      const normAttr = geom.attributes.normal;
      const uvAttr = geom.attributes.uv;
      const idxAttr = geom.index;
      const hasValidNorm = !!(normAttr && normAttr.count === posAttr.count);
      const hasValidUV = !!(uvAttr && uvAttr.count === posAttr.count);
      const triCount = (count / 3) | 0;
      if (triCount <= 0) return null;

      let posArr;
      let normArr;
      let uvArr = null;
      let indexArr = null;

      if (flatShading) {
        // De-index triangles and compute crisp per-face normals
        const vCount = triCount * 3;
        posArr = new Float32Array(vCount * 3);
        normArr = new Float32Array(vCount * 3);
        if (hasValidUV) uvArr = new Float32Array(vCount * 2);

        for (let t = 0; t < triCount; t++) {
          const r0 = start + t * 3;
          const i0 = idxAttr ? idxAttr.getX(r0) : r0;
          const i1 = idxAttr ? idxAttr.getX(r0 + 1) : r0 + 1;
          const i2 = idxAttr ? idxAttr.getX(r0 + 2) : r0 + 2;
          const p0 = readVec3Attr(posAttr, i0);
          const p1 = readVec3Attr(posAttr, i1);
          const p2 = readVec3Attr(posAttr, i2);

          const abx = p1[0] - p0[0], aby = p1[1] - p0[1], abz = p1[2] - p0[2];
          const acx = p2[0] - p0[0], acy = p2[1] - p0[1], acz = p2[2] - p0[2];
          let nx = aby * acz - abz * acy;
          let ny = abz * acx - abx * acz;
          let nz = abx * acy - aby * acx;
          const nLen = Math.hypot(nx, ny, nz);
          if (nLen > 1e-8) {
            nx /= nLen; ny /= nLen; nz /= nLen;
          } else {
            nx = 0; ny = 1; nz = 0;
          }

          const baseV = t * 3;
          const pts = [p0, p1, p2];
          const idxs = [i0, i1, i2];
          for (let k = 0; k < 3; k++) {
            const vo = (baseV + k) * 3;
            posArr[vo] = pts[k][0]; posArr[vo + 1] = pts[k][1]; posArr[vo + 2] = pts[k][2];
            normArr[vo] = nx; normArr[vo + 1] = ny; normArr[vo + 2] = nz;
            if (uvArr) {
              const uv = readVec2Attr(uvAttr, idxs[k]);
              const uo = (baseV + k) * 2;
              uvArr[uo] = uv[0];
              uvArr[uo + 1] = 1.0 - uv[1];
            }
          }
        }
        indexArr = vCount <= 65534 ? new Uint16Array(vCount) : new Uint32Array(vCount);
        for (let i = 0; i < vCount; i++) indexArr[i] = i;
      } else if (idxAttr) {
        // Indexed path (handles full mesh or geometry group slice cleanly via local remap)
        const sliceLen = triCount * 3;
        const isFullMesh = (start === 0 && sliceLen === idxAttr.count);
        if (isFullMesh) {
          const vCount = posAttr.count;
          posArr = new Float32Array(vCount * 3);
          for (let i = 0; i < vCount; i++) {
            const p = readVec3Attr(posAttr, i);
            posArr[i * 3] = p[0]; posArr[i * 3 + 1] = p[1]; posArr[i * 3 + 2] = p[2];
          }
          let maxIdx = 0;
          const rawIndices = new Uint32Array(sliceLen);
          for (let i = 0; i < sliceLen; i++) {
            const iv = idxAttr.getX(i) >>> 0;
            rawIndices[i] = iv;
            if (iv > maxIdx) maxIdx = iv;
          }
          // glTF 2.0 spec: 65535 (0xFFFF) is reserved for primitive restart in UNSIGNED_SHORT
          indexArr = maxIdx < 65535 ? new Uint16Array(rawIndices) : rawIndices;

          if (hasValidNorm) {
            normArr = new Float32Array(vCount * 3);
            for (let i = 0; i < vCount; i++) {
              const n = readVec3Attr(normAttr, i);
              const l = Math.hypot(n[0], n[1], n[2]);
              if (l > 1e-8) {
                normArr[i * 3] = n[0] / l; normArr[i * 3 + 1] = n[1] / l; normArr[i * 3 + 2] = n[2] / l;
              } else {
                normArr[i * 3] = 0; normArr[i * 3 + 1] = 1; normArr[i * 3 + 2] = 0;
              }
            }
          } else {
            normArr = computeSmoothNormals(posArr, indexArr);
          }

          if (hasValidUV) {
            uvArr = new Float32Array(vCount * 2);
            for (let i = 0; i < vCount; i++) {
              const uv = readVec2Attr(uvAttr, i);
              uvArr[i * 2] = uv[0];
              uvArr[i * 2 + 1] = 1.0 - uv[1];
            }
          }
        } else {
          // Remap subset of vertices referenced by this group
          const remap = new Map();
          const usedVerts = [];
          const rawIndices = new Uint32Array(sliceLen);
          for (let i = 0; i < sliceLen; i++) {
            const orig = idxAttr.getX(start + i) >>> 0;
            let mapped = remap.get(orig);
            if (mapped === undefined) {
              mapped = usedVerts.length;
              remap.set(orig, mapped);
              usedVerts.push(orig);
            }
            rawIndices[i] = mapped;
          }
          const vCount = usedVerts.length;
          posArr = new Float32Array(vCount * 3);
          for (let i = 0; i < vCount; i++) {
            const p = readVec3Attr(posAttr, usedVerts[i]);
            posArr[i * 3] = p[0]; posArr[i * 3 + 1] = p[1]; posArr[i * 3 + 2] = p[2];
          }
          indexArr = vCount <= 65534 ? new Uint16Array(rawIndices) : rawIndices;
          if (hasValidNorm) {
            normArr = new Float32Array(vCount * 3);
            for (let i = 0; i < vCount; i++) {
              const n = readVec3Attr(normAttr, usedVerts[i]);
              const l = Math.hypot(n[0], n[1], n[2]);
              if (l > 1e-8) {
                normArr[i * 3] = n[0] / l; normArr[i * 3 + 1] = n[1] / l; normArr[i * 3 + 2] = n[2] / l;
              } else {
                normArr[i * 3] = 0; normArr[i * 3 + 1] = 1; normArr[i * 3 + 2] = 0;
              }
            }
          } else {
            normArr = computeSmoothNormals(posArr, indexArr);
          }
          if (hasValidUV) {
            uvArr = new Float32Array(vCount * 2);
            for (let i = 0; i < vCount; i++) {
              const uv = readVec2Attr(uvAttr, usedVerts[i]);
              uvArr[i * 2] = uv[0];
              uvArr[i * 2 + 1] = 1.0 - uv[1];
            }
          }
        }
      } else {
        // Non-indexed path
        const vCount = triCount * 3;
        posArr = new Float32Array(vCount * 3);
        for (let i = 0; i < vCount; i++) {
          const p = readVec3Attr(posAttr, start + i);
          posArr[i * 3] = p[0]; posArr[i * 3 + 1] = p[1]; posArr[i * 3 + 2] = p[2];
        }
        indexArr = vCount <= 65534 ? new Uint16Array(vCount) : new Uint32Array(vCount);
        for (let i = 0; i < vCount; i++) indexArr[i] = i;

        if (hasValidNorm) {
          normArr = new Float32Array(vCount * 3);
          for (let i = 0; i < vCount; i++) {
            const n = readVec3Attr(normAttr, start + i);
            const l = Math.hypot(n[0], n[1], n[2]);
            if (l > 1e-8) {
              normArr[i * 3] = n[0] / l; normArr[i * 3 + 1] = n[1] / l; normArr[i * 3 + 2] = n[2] / l;
            } else {
              normArr[i * 3] = 0; normArr[i * 3 + 1] = 1; normArr[i * 3 + 2] = 0;
            }
          }
        } else {
          normArr = computeSmoothNormals(posArr, indexArr);
        }

        if (hasValidUV) {
          uvArr = new Float32Array(vCount * 2);
          for (let i = 0; i < vCount; i++) {
            const uv = readVec2Attr(uvAttr, start + i);
            uvArr[i * 2] = uv[0];
            uvArr[i * 2 + 1] = 1.0 - uv[1];
          }
        }
      }

      const vertCount = (posArr.length / 3) | 0;
      if (vertCount === 0) return null;

      if (rigSkinInfo && rigSkinInfo.worldMatrix) {
        const wm = rigSkinInfo.worldMatrix;
        const nm = computeNormalMatrix3(wm);
        const tmpPt = [0, 0, 0];
        for (let i = 0; i < vertCount; i++) {
          transformPoint(wm, posArr[i * 3], posArr[i * 3 + 1], posArr[i * 3 + 2], tmpPt, 0);
          posArr[i * 3] = tmpPt[0];
          posArr[i * 3 + 1] = tmpPt[1];
          posArr[i * 3 + 2] = tmpPt[2];

          const nx = normArr[i * 3], ny = normArr[i * 3 + 1], nz = normArr[i * 3 + 2];
          const tx = nm[0] * nx + nm[3] * ny + nm[6] * nz;
          const ty = nm[1] * nx + nm[4] * ny + nm[7] * nz;
          const tz = nm[2] * nx + nm[5] * ny + nm[8] * nz;
          const nl = Math.hypot(tx, ty, tz);
          if (nl > 1e-8) {
            normArr[i * 3] = tx / nl;
            normArr[i * 3 + 1] = ty / nl;
            normArr[i * 3 + 2] = tz / nl;
          }
        }
        if (det3x3(wm) < 0 && indexArr) {
          for (let i = 0; i + 2 < indexArr.length; i += 3) {
            const sw = indexArr[i + 1];
            indexArr[i + 1] = indexArr[i + 2];
            indexArr[i + 2] = sw;
          }
        }
      }

      // Exact min/max for POSITION accessor (required by glTF 2.0 validator)
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (let i = 0; i < vertCount; i++) {
        const x = posArr[i * 3], y = posArr[i * 3 + 1], z = posArr[i * 3 + 2];
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (z < minZ) minZ = z;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        if (z > maxZ) maxZ = z;
      }

      const posBV = appendToBin(posArr, 34962); // ARRAY_BUFFER
      const posAcc = gltf.accessors.length;
      gltf.accessors.push({
        bufferView: posBV,
        componentType: 5126, // FLOAT
        count: vertCount,
        type: "VEC3",
        min: [minX, minY, minZ],
        max: [maxX, maxY, maxZ],
      });

      const normBV = appendToBin(normArr, 34962);
      const normAcc = gltf.accessors.length;
      gltf.accessors.push({
        bufferView: normBV,
        componentType: 5126, // FLOAT
        count: vertCount,
        type: "VEC3",
      });

      const attributes = {
        POSITION: posAcc,
        NORMAL: normAcc,
      };

      if (uvArr) {
        const uvBV = appendToBin(uvArr, 34962);
        const uvAcc = gltf.accessors.length;
        gltf.accessors.push({
          bufferView: uvBV,
          componentType: 5126, // FLOAT
          count: vertCount,
          type: "VEC2",
        });
        attributes.TEXCOORD_0 = uvAcc;
      }

      if (rigSkinInfo) {
        const jIdx = Math.max(0, Math.min(255, rigSkinInfo.jointIndex | 0));
        const jointsArr = new Uint8Array(vertCount * 4);
        const weightsArr = new Float32Array(vertCount * 4);
        for (let i = 0; i < vertCount; i++) {
          jointsArr[i * 4] = jIdx;
          weightsArr[i * 4] = 1.0;
        }
        const jointsBV = appendToBin(jointsArr, 34962);
        const jointsAcc = gltf.accessors.length;
        gltf.accessors.push({
          bufferView: jointsBV,
          componentType: 5121, // UNSIGNED_BYTE
          count: vertCount,
          type: "VEC4",
        });
        const weightsBV = appendToBin(weightsArr, 34962);
        const weightsAcc = gltf.accessors.length;
        gltf.accessors.push({
          bufferView: weightsBV,
          componentType: 5126, // FLOAT
          count: vertCount,
          type: "VEC4",
        });
        attributes.JOINTS_0 = jointsAcc;
        attributes.WEIGHTS_0 = weightsAcc;
      }

      const primitive = {
        attributes: attributes,
        material: matIndex,
        mode: 4, // TRIANGLES
      };

      if (indexArr && indexArr.length > 0) {
        const idxBV = appendToBin(indexArr, 34963); // ELEMENT_ARRAY_BUFFER
        const idxAcc = gltf.accessors.length;
        gltf.accessors.push({
          bufferView: idxBV,
          componentType: indexArr instanceof Uint16Array ? 5123 : 5125, // UNSIGNED_SHORT or UNSIGNED_INT
          count: indexArr.length,
          type: "SCALAR",
        });
        primitive.indices = idxAcc;
      }

      return primitive;
    }

    async function buildNodeRecursive(obj) {
      if (isExcludedNode(obj, includeHidden)) return -1;

      const childIndices = [];
      if (obj.children && obj.children.length) {
        for (let i = 0; i < obj.children.length; i++) {
          const ci = await buildNodeRecursive(obj.children[i]);
          if (ci >= 0) childIndices.push(ci);
        }
      }

      let meshIdx = -1;
      if (isExportableMesh(obj)) {
        const groups = getMeshPrimitiveGroups(obj);
        const primitives = [];
        for (let g = 0; g < groups.length; g++) {
          const grp = groups[g];
          const matIndex = await getOrCreateMaterial(grp.material);
          const flat = !!(grp.material && grp.material.flatShading);
          const prim = addPrimitiveFromSlice(obj.geometry, grp.start, grp.count, matIndex, flat);
          if (prim) primitives.push(prim);
        }
        if (primitives.length > 0) {
          meshIdx = gltf.meshes.length;
          gltf.meshes.push({
            name: obj.name || ("Mesh_" + meshIdx),
            primitives: primitives,
          });
        }
      }

      // Skip empty non-mesh leaf nodes (e.g. lights, cameras, empty helpers)
      if (meshIdx < 0 && childIndices.length === 0) return -1;

      const nodeDef = {};
      if (obj.name) nodeDef.name = String(obj.name);
      const trs = decomposeLocalTRS(obj);
      if (trs.translation) nodeDef.translation = trs.translation;
      if (trs.rotation) nodeDef.rotation = trs.rotation;
      if (trs.scale) nodeDef.scale = trs.scale;
      if (meshIdx >= 0) nodeDef.mesh = meshIdx;
      if (childIndices.length > 0) nodeDef.children = childIndices;

      const nodeIndex = gltf.nodes.length;
      gltf.nodes.push(nodeDef);
      return nodeIndex;
    }

    if (activeRig) {
      // Skinned glTF 2.0 export: build Armature + Joint hierarchy, bind meshes to joint 0..N, and bake animations
      const bones = activeRig.bones;
      const jointNodeIndices = [];
      const childMap = new Map();
      for (const b of bones) childMap.set(b.name, []);
      for (let bi = 0; bi < bones.length; bi++) {
        const b = bones[bi];
        if (b.parent && childMap.has(b.parent)) {
          childMap.get(b.parent).push(bi);
        }
      }

      // Reserve node slots for joints
      const baseJointNodeIdx = gltf.nodes.length;
      for (let bi = 0; bi < bones.length; bi++) {
        jointNodeIndices.push(baseJointNodeIdx + bi);
        gltf.nodes.push({});
      }

      const ibmArr = new Float32Array(bones.length * 16);
      const topJointNodes = [];

      for (let bi = 0; bi < bones.length; bi++) {
        const b = bones[bi];
        const pb = (b.parent && rigBoneIndexMap.has(b.parent)) ? bones[rigBoneIndexMap.get(b.parent)] : null;
        const tx = b.head[0] - (pb ? pb.head[0] : 0);
        const ty = b.head[1] - (pb ? pb.head[1] : 0);
        const tz = b.head[2] - (pb ? pb.head[2] : 0);
        const jNode = {
          name: String(b.name),
          translation: [safeFloat(tx), safeFloat(ty), safeFloat(tz)],
        };
        const kids = childMap.get(b.name) || [];
        if (kids.length > 0) {
          jNode.children = kids.map((ci) => jointNodeIndices[ci]);
        }
        gltf.nodes[jointNodeIndices[bi]] = jNode;
        if (!pb) topJointNodes.push(jointNodeIndices[bi]);

        // Column-major inverse bind matrix T(-boneHead)
        const baseOff = bi * 16;
        ibmArr[baseOff + 0] = 1;
        ibmArr[baseOff + 5] = 1;
        ibmArr[baseOff + 10] = 1;
        ibmArr[baseOff + 12] = -safeFloat(b.head[0]);
        ibmArr[baseOff + 13] = -safeFloat(b.head[1]);
        ibmArr[baseOff + 14] = -safeFloat(b.head[2]);
        ibmArr[baseOff + 15] = 1;
      }

      const ibmBV = appendToBin(ibmArr); // No target per glTF 2.0 spec
      const ibmAcc = gltf.accessors.length;
      gltf.accessors.push({
        bufferView: ibmBV,
        componentType: 5126, // FLOAT
        count: bones.length,
        type: "MAT4",
      });

      gltf.skins = [{
        name: "Armature",
        joints: jointNodeIndices,
        skeleton: topJointNodes.length ? topJointNodes[0] : jointNodeIndices[0],
        inverseBindMatrices: ibmAcc,
      }];

      const armatureIdx = gltf.nodes.length;
      gltf.nodes.push({
        name: "Armature",
        children: topJointNodes,
      });
      gltf.scenes[0].nodes.push(armatureIdx);

      // Export all visible meshes baked into bind world space & skinned to their bone joint
      const meshes = collectVisibleMeshes(rootObject, includeHidden);
      for (let mi = 0; mi < meshes.length; mi++) {
        const obj = meshes[mi];
        const bName = (activeRig.bindings && activeRig.bindings[obj.uuid]) || (activeRig.bindingsByName && activeRig.bindingsByName[obj.name]) || "";
        const jointIdx = rigBoneIndexMap.has(bName) ? rigBoneIndexMap.get(bName) : 0;
        const wm = getWorldMatrixElements(obj);

        const groups = getMeshPrimitiveGroups(obj);
        const primitives = [];
        for (let g = 0; g < groups.length; g++) {
          const grp = groups[g];
          const matIndex = await getOrCreateMaterial(grp.material);
          const flat = !!(grp.material && grp.material.flatShading);
          const prim = addPrimitiveFromSlice(obj.geometry, grp.start, grp.count, matIndex, flat, {
            worldMatrix: wm,
            jointIndex: jointIdx,
          });
          if (prim) primitives.push(prim);
        }
        if (primitives.length > 0) {
          const meshIdx = gltf.meshes.length;
          gltf.meshes.push({
            name: obj.name || ("Mesh_" + meshIdx),
            primitives: primitives,
          });
          const nodeIndex = gltf.nodes.length;
          gltf.nodes.push({
            name: String(obj.name || ("Part_" + meshIdx)),
            mesh: meshIdx,
            skin: 0,
          });
          gltf.scenes[0].nodes.push(nodeIndex);
        }
      }

      // Serialize procedural animations (idle, walk, happy)
      const rigEngine = (typeof window !== "undefined" && window.CCStudio3DRig) || (typeof globalThis !== "undefined" && globalThis.CCStudio3DRig);
      if (rigEngine && typeof rigEngine.sampleClipKeyframes === "function") {
        const clipNames = Array.isArray(activeRig.animations) && activeRig.animations.length ? activeRig.animations : ["idle", "walk", "happy"];
        const animations = [];
        for (const clipName of clipNames) {
          const sampled = rigEngine.sampleClipKeyframes(activeRig, clipName, 25);
          if (!sampled || !sampled.channels || !sampled.channels.length) continue;

          const timeBV = appendToBin(sampled.times); // No target per glTF 2.0 spec
          const timeAcc = gltf.accessors.length;
          gltf.accessors.push({
            bufferView: timeBV,
            componentType: 5126, // FLOAT
            count: sampled.times.length,
            type: "SCALAR",
            min: [0],
            max: [sampled.duration],
          });

          const samplers = [];
          const channels = [];
          for (const ch of sampled.channels) {
            const targetNode = jointNodeIndices[ch.boneIndex];
            if (targetNode === undefined) continue;
            if (ch.rotations) {
              const rotBV = appendToBin(ch.rotations);
              const rotAcc = gltf.accessors.length;
              gltf.accessors.push({
                bufferView: rotBV,
                componentType: 5126, // FLOAT
                count: sampled.times.length,
                type: "VEC4",
              });
              const sIdx = samplers.length;
              samplers.push({ input: timeAcc, interpolation: "LINEAR", output: rotAcc });
              channels.push({ sampler: sIdx, target: { node: targetNode, path: "rotation" } });
            }
            if (ch.translations) {
              const trBV = appendToBin(ch.translations);
              const trAcc = gltf.accessors.length;
              gltf.accessors.push({
                bufferView: trBV,
                componentType: 5126, // FLOAT
                count: sampled.times.length,
                type: "VEC3",
              });
              const sIdx = samplers.length;
              samplers.push({ input: timeAcc, interpolation: "LINEAR", output: trAcc });
              channels.push({ sampler: sIdx, target: { node: targetNode, path: "translation" } });
            }
          }
          if (channels.length > 0) {
            animations.push({
              name: sampled.label || clipName,
              samplers: samplers,
              channels: channels,
            });
          }
        }
        if (animations.length > 0) gltf.animations = animations;
      }
    } else if (rootObject) {
      if (rootObject.isScene) {
        const ch = rootObject.children || [];
        for (let i = 0; i < ch.length; i++) {
          const idx = await buildNodeRecursive(ch[i]);
          if (idx >= 0) gltf.scenes[0].nodes.push(idx);
        }
      } else {
        const idx = await buildNodeRecursive(rootObject);
        if (idx >= 0) gltf.scenes[0].nodes.push(idx);
      }
    }

    // Pad binary buffer to 4-byte boundary
    const pad = (4 - (binByteLength % 4)) % 4;
    if (pad > 0) {
      binParts.push(new Uint8Array(pad));
      binByteLength += pad;
    }

    const binBuffer = new Uint8Array(binByteLength);
    let writePos = 0;
    for (let i = 0; i < binParts.length; i++) {
      binBuffer.set(binParts[i], writePos);
      writePos += binParts[i].byteLength;
    }

    if (binByteLength > 0) {
      gltf.buffers.push({ byteLength: binByteLength });
    } else {
      delete gltf.buffers;
      delete gltf.bufferViews;
      delete gltf.accessors;
    }

    if (gltf.meshes.length === 0) delete gltf.meshes;
    if (gltf.materials.length === 0) delete gltf.materials;
    if (gltf.nodes.length === 0) delete gltf.nodes;

    if (extensionsUsed.size > 0) {
      gltf.extensionsUsed = Array.from(extensionsUsed);
    }

    return { gltf: gltf, binBuffer: binBuffer };
  }

  // ── 1. toGLB(rootObject, options) -> Promise<Uint8Array> ──────────────────

  async function toGLB(rootObject, options) {
    const built = await buildGLTFDocument(rootObject, options);
    const jsonBytes = utf8Encode(JSON.stringify(built.gltf));
    const jsonPad = (4 - (jsonBytes.byteLength % 4)) % 4;
    const jsonChunkLen = jsonBytes.byteLength + jsonPad;

    const hasBin = built.binBuffer && built.binBuffer.byteLength > 0;
    const binPad = hasBin ? (4 - (built.binBuffer.byteLength % 4)) % 4 : 0;
    const binChunkLen = hasBin ? (built.binBuffer.byteLength + binPad) : 0;

    const totalLen = 12 + 8 + jsonChunkLen + (hasBin ? (8 + binChunkLen) : 0);
    const glb = new Uint8Array(totalLen);
    const dv = new DataView(glb.buffer);

    // 12-byte GLB header: magic 'glTF', version 2, total byte length
    dv.setUint32(0, 0x46546c67, true);
    dv.setUint32(4, 2, true);
    dv.setUint32(8, totalLen, true);

    // JSON chunk header + payload + 0x20 space padding
    let offset = 12;
    dv.setUint32(offset, jsonChunkLen, true);
    dv.setUint32(offset + 4, 0x4e4f534a, true); // 'JSON'
    offset += 8;
    glb.set(jsonBytes, offset);
    offset += jsonBytes.byteLength;
    for (let i = 0; i < jsonPad; i++) {
      glb[offset++] = 0x20;
    }

    // BIN chunk header + payload + 0x00 zero padding
    if (hasBin) {
      dv.setUint32(offset, binChunkLen, true);
      dv.setUint32(offset + 4, 0x004e4942, true); // 'BIN\0'
      offset += 8;
      glb.set(built.binBuffer, offset);
      offset += built.binBuffer.byteLength;
      for (let i = 0; i < binPad; i++) {
        glb[offset++] = 0x00;
      }
    }

    return glb;
  }

  // ── 2. toGLTF(rootObject, options) -> Promise<string> ─────────────────────

  async function toGLTF(rootObject, options) {
    const built = await buildGLTFDocument(rootObject, options);
    if (built.binBuffer && built.binBuffer.byteLength > 0 && built.gltf.buffers && built.gltf.buffers[0]) {
      built.gltf.buffers[0].uri = "data:application/octet-stream;base64," + uint8ToBase64(built.binBuffer);
    }
    return JSON.stringify(built.gltf, null, 2);
  }

  // ── 3. toOBJ(rootObject, mtlFilename) -> { obj: string, mtl: string } ─────

  function toOBJ(rootObject, mtlFilename) {
    const mtlFile = String(mtlFilename || "model.mtl");
    const meshes = collectVisibleMeshes(rootObject, false);

    const objLines = [
      "# Exported by CloudCode 3D Studio",
      "mtllib " + mtlFile,
      "",
    ];
    const mtlLines = [
      "# Exported by CloudCode 3D Studio",
      "",
    ];

    const matNameMap = new Map();
    const usedMatNames = new Set();
    const usedObjNames = new Set();

    function ensureMaterial(mat) {
      const key = mat || "__DEFAULT__";
      if (matNameMap.has(key)) return matNameMap.get(key);
      const p = extractMaterialProps(mat);
      let base = sanitizeName(p.name, "Material");
      let finalName = base;
      let suffix = 1;
      while (usedMatNames.has(finalName)) {
        finalName = base + "_" + suffix++;
      }
      usedMatNames.add(finalName);
      matNameMap.set(key, finalName);

      const ns = Math.round(Math.pow(1 - p.roughness, 2) * 900 + 10);
      const ks = 0.04 + (1 - p.roughness) * 0.5;
      const keR = p.emissiveRaw[0] * p.emissiveIntensity;
      const keG = p.emissiveRaw[1] * p.emissiveIntensity;
      const keB = p.emissiveRaw[2] * p.emissiveIntensity;

      mtlLines.push("newmtl " + finalName);
      mtlLines.push("Ka 0.000000 0.000000 0.000000");
      mtlLines.push("Kd " + fmtNum(p.color[0]) + " " + fmtNum(p.color[1]) + " " + fmtNum(p.color[2]));
      mtlLines.push("Ks " + fmtNum(ks) + " " + fmtNum(ks) + " " + fmtNum(ks));
      mtlLines.push("Ke " + fmtNum(keR) + " " + fmtNum(keG) + " " + fmtNum(keB));
      mtlLines.push("Ns " + ns);
      mtlLines.push("d " + fmtNum(p.opacity));
      mtlLines.push("Pm " + fmtNum(p.metalness));
      mtlLines.push("Pr " + fmtNum(p.roughness));
      mtlLines.push("illum 2");
      mtlLines.push("");

      return finalName;
    }

    let vOffset = 1;
    let vtOffset = 1;
    let vnOffset = 1;
    const tmp = [0, 0, 0];

    for (let mi = 0; mi < meshes.length; mi++) {
      const mesh = meshes[mi];
      const geom = mesh.geometry;
      const posAttr = geom.attributes.position;
      const normAttr = geom.attributes.normal;
      const uvAttr = geom.attributes.uv;
      const idxAttr = geom.index;
      const vCount = posAttr.count;
      const hasUV = !!(uvAttr && uvAttr.count === vCount);
      const hasNorm = !!(normAttr && normAttr.count === vCount);

      const m = getWorldMatrixElements(mesh);
      const nm = computeNormalMatrix3(m);
      const flipWinding = det3x3(m) < 0;

      let objBase = sanitizeName(mesh.name, "Mesh_" + mi);
      let objName = objBase;
      let objSuffix = 1;
      while (usedObjNames.has(objName)) {
        objName = objBase + "_" + objSuffix++;
      }
      usedObjNames.add(objName);
      objLines.push("o " + objName);

      // World-baked vertices
      const worldPos = new Float32Array(vCount * 3);
      for (let i = 0; i < vCount; i++) {
        const p = readVec3Attr(posAttr, i);
        transformPoint(m, p[0], p[1], p[2], worldPos, i * 3);
        objLines.push("v " + fmtNum(worldPos[i * 3]) + " " + fmtNum(worldPos[i * 3 + 1]) + " " + fmtNum(worldPos[i * 3 + 2]));
      }

      // UVs
      if (hasUV) {
        for (let i = 0; i < vCount; i++) {
          const uv = readVec2Attr(uvAttr, i);
          objLines.push("vt " + fmtNum(uv[0]) + " " + fmtNum(uv[1]));
        }
      }

      // World-baked normals (compute if missing)
      let localNormals = null;
      if (!hasNorm) {
        let idxCopy = null;
        if (idxAttr) {
          idxCopy = new Uint32Array(idxAttr.count);
          for (let i = 0; i < idxAttr.count; i++) idxCopy[i] = idxAttr.getX(i);
        }
        const rawPos = new Float32Array(vCount * 3);
        for (let i = 0; i < vCount; i++) {
          const p = readVec3Attr(posAttr, i);
          rawPos[i * 3] = p[0]; rawPos[i * 3 + 1] = p[1]; rawPos[i * 3 + 2] = p[2];
        }
        localNormals = computeSmoothNormals(rawPos, idxCopy);
      }

      for (let i = 0; i < vCount; i++) {
        let nx, ny, nz;
        if (hasNorm) {
          const n = readVec3Attr(normAttr, i);
          nx = n[0]; ny = n[1]; nz = n[2];
        } else {
          nx = localNormals[i * 3]; ny = localNormals[i * 3 + 1]; nz = localNormals[i * 3 + 2];
        }
        transformNormal(nm, nx, ny, nz, tmp, 0);
        objLines.push("vn " + fmtNum(tmp[0]) + " " + fmtNum(tmp[1]) + " " + fmtNum(tmp[2]));
      }

      const groups = getMeshPrimitiveGroups(mesh);
      for (let gi = 0; gi < groups.length; gi++) {
        const grp = groups[gi];
        const matName = ensureMaterial(grp.material);
        objLines.push("usemtl " + matName);
        const triCount = (grp.count / 3) | 0;
        for (let t = 0; t < triCount; t++) {
          const r0 = grp.start + t * 3;
          let a = idxAttr ? idxAttr.getX(r0) : r0;
          let b = idxAttr ? idxAttr.getX(r0 + 1) : r0 + 1;
          let c = idxAttr ? idxAttr.getX(r0 + 2) : r0 + 2;
          if (flipWinding) {
            const swap = b; b = c; c = swap;
          }
          const va = vOffset + a, vb = vOffset + b, vc = vOffset + c;
          const na = vnOffset + a, nb = vnOffset + b, nc = vnOffset + c;
          if (hasUV) {
            const ta = vtOffset + a, tb = vtOffset + b, tc = vtOffset + c;
            objLines.push("f " + va + "/" + ta + "/" + na + " " + vb + "/" + tb + "/" + nb + " " + vc + "/" + tc + "/" + nc);
          } else {
            objLines.push("f " + va + "//" + na + " " + vb + "//" + nb + " " + vc + "//" + nc);
          }
        }
      }

      vOffset += vCount;
      if (hasUV) vtOffset += vCount;
      vnOffset += vCount;
      objLines.push("");
    }

    return {
      obj: objLines.join("\n"),
      mtl: mtlLines.join("\n"),
    };
  }

  // ── 4. toSTL(rootObject) -> Uint8Array ────────────────────────────────────

  function toSTL(rootObject) {
    const meshes = collectVisibleMeshes(rootObject, false);

    let totalTris = 0;
    for (let mi = 0; mi < meshes.length; mi++) {
      const geom = meshes[mi].geometry;
      const count = geom.index ? geom.index.count : geom.attributes.position.count;
      totalTris += (count / 3) | 0;
    }

    const totalBytes = 84 + totalTris * 50;
    const out = new Uint8Array(totalBytes);
    const dv = new DataView(out.buffer);

    // 80-byte binary STL header (never start with "solid " so parsers recognize binary)
    const headerStr = "CloudCode 3D Studio Binary STL";
    for (let i = 0; i < headerStr.length && i < 80; i++) {
      out[i] = headerStr.charCodeAt(i);
    }
    dv.setUint32(80, totalTris, true);

    let offset = 84;
    const p0 = [0, 0, 0];
    const p1 = [0, 0, 0];
    const p2 = [0, 0, 0];

    for (let mi = 0; mi < meshes.length; mi++) {
      const mesh = meshes[mi];
      const geom = mesh.geometry;
      const posAttr = geom.attributes.position;
      const idxAttr = geom.index;
      const m = getWorldMatrixElements(mesh);
      const flipWinding = det3x3(m) < 0;
      const triCount = ((idxAttr ? idxAttr.count : posAttr.count) / 3) | 0;

      for (let t = 0; t < triCount; t++) {
        const r0 = t * 3;
        const i0 = idxAttr ? idxAttr.getX(r0) : r0;
        let i1 = idxAttr ? idxAttr.getX(r0 + 1) : r0 + 1;
        let i2 = idxAttr ? idxAttr.getX(r0 + 2) : r0 + 2;
        if (flipWinding) {
          const sw = i1; i1 = i2; i2 = sw;
        }
        const a = readVec3Attr(posAttr, i0);
        const b = readVec3Attr(posAttr, i1);
        const c = readVec3Attr(posAttr, i2);
        transformPoint(m, a[0], a[1], a[2], p0, 0);
        transformPoint(m, b[0], b[1], b[2], p1, 0);
        transformPoint(m, c[0], c[1], c[2], p2, 0);

        const abx = p1[0] - p0[0], aby = p1[1] - p0[1], abz = p1[2] - p0[2];
        const acx = p2[0] - p0[0], acy = p2[1] - p0[1], acz = p2[2] - p0[2];
        let nx = aby * acz - abz * acy;
        let ny = abz * acx - abx * acz;
        let nz = abx * acy - aby * acx;
        const nLen = Math.hypot(nx, ny, nz);
        if (nLen > 1e-8) {
          nx /= nLen; ny /= nLen; nz /= nLen;
        } else {
          nx = 0; ny = 0; nz = 0;
        }

        dv.setFloat32(offset, nx, true); offset += 4;
        dv.setFloat32(offset, ny, true); offset += 4;
        dv.setFloat32(offset, nz, true); offset += 4;
        dv.setFloat32(offset, p0[0], true); offset += 4;
        dv.setFloat32(offset, p0[1], true); offset += 4;
        dv.setFloat32(offset, p0[2], true); offset += 4;
        dv.setFloat32(offset, p1[0], true); offset += 4;
        dv.setFloat32(offset, p1[1], true); offset += 4;
        dv.setFloat32(offset, p1[2], true); offset += 4;
        dv.setFloat32(offset, p2[0], true); offset += 4;
        dv.setFloat32(offset, p2[1], true); offset += 4;
        dv.setFloat32(offset, p2[2], true); offset += 4;
        dv.setUint16(offset, 0, true); offset += 2;
      }
    }

    return out;
  }

  // ── 5. toBlenderPy(sceneSpec, rootObject) -> string ───────────────────────

  function parseHexToLinearRGB(hex, fallback) {
    if (Array.isArray(hex) && hex.length >= 3) {
      return [clamp01(hex[0]), clamp01(hex[1]), clamp01(hex[2])];
    }
    if (typeof hex === "number") {
      return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
    }
    if (typeof hex === "string") {
      const m = hex.trim().match(/^#?([0-9a-fA-F]{6})$/);
      if (m) {
        const n = parseInt(m[1], 16);
        return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
      }
    }
    return fallback || [0.09, 0.10, 0.13];
  }

  function pyStr(s) {
    return JSON.stringify(String(s || ""));
  }

  function pyRound(n) {
    const v = safeFloat(n);
    const r = Math.round(v * 100000) / 100000;
    return Object.is(r, -0) ? 0 : r;
  }

  function toBlenderPy(sceneSpec, rootObject) {
    const spec = (sceneSpec && typeof sceneSpec === "object") ? sceneSpec : {};
    const meshes = collectVisibleMeshes(rootObject, false);
    const modelName = sanitizeName(spec.name || (rootObject && rootObject.name), "CloudCodeModel");

    // Collect unique materials
    const matList = [];
    const matIndexMap = new Map();
    function regMat(mat) {
      const key = mat || "__DEFAULT__";
      if (matIndexMap.has(key)) return matIndexMap.get(key);
      const p = extractMaterialProps(mat);
      const idx = matList.length;
      matList.push({
        name: p.name || ("CCMat_" + idx),
        color: p.color,
        opacity: p.opacity,
        metalness: p.metalness,
        roughness: p.roughness,
        clearcoat: p.clearcoat,
        clearcoatRoughness: p.clearcoatRoughness,
        emissiveRaw: p.emissiveRaw,
        emissiveIntensity: p.hasEmissiveColor ? p.emissiveIntensity : 0,
        flatShading: p.flatShading,
        doubleSided: p.doubleSided,
      });
      matIndexMap.set(key, idx);
      return idx;
    }

    // Build mesh payloads (converted Three.js Y-up -> Blender Z-up: (x, y, z) -> (x, -z, y))
    const meshPayloads = [];
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    const tmp = [0, 0, 0];

    for (let mi = 0; mi < meshes.length; mi++) {
      const mesh = meshes[mi];
      const geom = mesh.geometry;
      const posAttr = geom.attributes.position;
      const uvAttr = geom.attributes.uv;
      const idxAttr = geom.index;
      const vCount = posAttr.count;
      const hasUV = !!(uvAttr && uvAttr.count === vCount);
      const m = getWorldMatrixElements(mesh);
      const flipWinding = det3x3(m) < 0;

      // Origin in Blender Z-up space from world translation
      const ox = safeFloat(m[12]);
      const oy = -safeFloat(m[14]);
      const oz = safeFloat(m[13]);

      const verts = [];
      for (let i = 0; i < vCount; i++) {
        const p = readVec3Attr(posAttr, i);
        transformPoint(m, p[0], p[1], p[2], tmp, 0);
        const bx = tmp[0];
        const by = -tmp[2];
        const bz = tmp[1];
        if (bx < minX) minX = bx;
        if (by < minY) minY = by;
        if (bz < minZ) minZ = bz;
        if (bx > maxX) maxX = bx;
        if (by > maxY) maxY = by;
        if (bz > maxZ) maxZ = bz;
        verts.push([pyRound(bx - ox), pyRound(by - oy), pyRound(bz - oz)]);
      }

      const uvs = hasUV ? [] : null;
      if (hasUV) {
        for (let i = 0; i < vCount; i++) {
          const uv = readVec2Attr(uvAttr, i);
          uvs.push([pyRound(uv[0]), pyRound(uv[1])]);
        }
      }

      const groups = getMeshPrimitiveGroups(mesh);
      const slotMatIndices = [];
      const slotLookup = new Map();
      const faces = [];
      const faceMatSlots = [];
      let anyFlat = false;

      for (let gi = 0; gi < groups.length; gi++) {
        const grp = groups[gi];
        if (grp.material && grp.material.flatShading) anyFlat = true;
        const globalMatIdx = regMat(grp.material);
        let slot = slotLookup.get(globalMatIdx);
        if (slot === undefined) {
          slot = slotMatIndices.length;
          slotLookup.set(globalMatIdx, slot);
          slotMatIndices.push(globalMatIdx);
        }
        const triCount = (grp.count / 3) | 0;
        for (let t = 0; t < triCount; t++) {
          const r0 = grp.start + t * 3;
          const a = idxAttr ? idxAttr.getX(r0) : r0;
          let b = idxAttr ? idxAttr.getX(r0 + 1) : r0 + 1;
          let c = idxAttr ? idxAttr.getX(r0 + 2) : r0 + 2;
          if (flipWinding) {
            const sw = b; b = c; c = sw;
          }
          // Avoid degenerate triangles with duplicate vertex indices (Blender rejects them)
          if (a !== b && b !== c && a !== c) {
            faces.push([a, b, c]);
            faceMatSlots.push(slot);
          }
        }
      }

      if (faces.length === 0) continue;

      meshPayloads.push({
        uuid: mesh.uuid,
        name: mesh.name || ("Part_" + mi),
        location: [pyRound(ox), pyRound(oy), pyRound(oz)],
        verts: verts,
        faces: faces,
        uvs: uvs,
        matIndices: slotMatIndices,
        faceMatSlots: slotMatIndices.length > 1 ? faceMatSlots : null,
        smooth: !anyFlat,
      });
    }

    if (!Number.isFinite(minX)) {
      minX = -1; minY = -1; minZ = 0;
      maxX = 1; maxY = 1; maxZ = 2;
    }

    const lighting = (spec.lighting && typeof spec.lighting === "object") ? spec.lighting : {};
    const bgRgb = parseHexToLinearRGB(lighting.bgColor || lighting.background, [0.08, 0.09, 0.12]);
    const exposureLinear = (Number.isFinite(lighting.exposure) && lighting.exposure > 0) ? lighting.exposure : 1.0;
    const blenderEV = Math.max(-2.5, Math.min(2.5, Math.log2(exposureLinear)));
    const keyColor = parseHexToLinearRGB(lighting.keyColor || (lighting.key && lighting.key.color), [1.0, 0.97, 0.93]);
    const keyInt = Number.isFinite(lighting.keyIntensity)
      ? lighting.keyIntensity
      : (lighting.key && Number.isFinite(lighting.key.intensity) ? lighting.key.intensity : 2.2);
    const fillColor = parseHexToLinearRGB(lighting.fillColor || (lighting.fill && lighting.fill.color), [0.78, 0.86, 1.0]);
    const fillInt = Number.isFinite(lighting.fillIntensity)
      ? lighting.fillIntensity
      : (lighting.fill && Number.isFinite(lighting.fill.intensity) ? lighting.fill.intensity : 1.0);
    const rimColor = parseHexToLinearRGB(lighting.rimColor || (lighting.rim && lighting.rim.color), [0.85, 0.92, 1.0]);
    const rimInt = Number.isFinite(lighting.rimIntensity)
      ? lighting.rimIntensity
      : (lighting.rim && Number.isFinite(lighting.rim.intensity) ? lighting.rim.intensity : 1.5);

    const lines = [
      "# Generated by CloudCode Built-in 3D Studio (Blender 4.0+ / 5.x compatible)",
      "# Run in Blender Scripting tab or via: blender --background --python <this_file.py>",
      "import bpy",
      "import mathutils",
      "",
      "bpy.ops.wm.read_factory_settings(use_empty=True)",
      "scene = bpy.context.scene",
      "try:",
      "    scene.view_settings.view_transform = 'AgX'",
      "    scene.view_settings.look = 'AgX - Punchy'",
      "except Exception:",
      "    pass",
      "scene.view_settings.exposure = " + pyRound(blenderEV),
      "",
      "# World background",
      "world = bpy.data.worlds.new('CloudCodeStudioWorld')",
      "world.use_nodes = True",
      "bg_node = world.node_tree.nodes.get('Background')",
      "if bg_node:",
      "    bg_node.inputs[0].default_value = (" + pyRound(bgRgb[0]) + ", " + pyRound(bgRgb[1]) + ", " + pyRound(bgRgb[2]) + ", 1.0)",
      "    bg_node.inputs[1].default_value = 0.65",
      "scene.world = world",
      "",
      "# Collection",
      "col = bpy.data.collections.new(" + pyStr(modelName) + ")",
      "scene.collection.children.link(col)",
      "",
      "def make_pbr_material(name, color, metalness, roughness, opacity=1.0, clearcoat=0.0, clearcoat_roughness=0.0, emissive=(0.0, 0.0, 0.0), emissive_strength=0.0, double_sided=False):",
      "    mat = bpy.data.materials.new(name=name)",
      "    mat.use_nodes = True",
      "    mat.use_backface_culling = not double_sided",
      "    bsdf = mat.node_tree.nodes.get('Principled BSDF')",
      "    if bsdf:",
      "        bsdf.inputs['Base Color'].default_value = (color[0], color[1], color[2], 1.0)",
      "        bsdf.inputs['Metallic'].default_value = float(metalness)",
      "        bsdf.inputs['Roughness'].default_value = float(roughness)",
      "        if 'Specular IOR Level' in bsdf.inputs:",
      "            bsdf.inputs['Specular IOR Level'].default_value = 0.5",
      "        if 'Alpha' in bsdf.inputs:",
      "            bsdf.inputs['Alpha'].default_value = float(opacity)",
      "        if clearcoat > 0.001 and 'Coat Weight' in bsdf.inputs:",
      "            bsdf.inputs['Coat Weight'].default_value = float(clearcoat)",
      "            if 'Coat Roughness' in bsdf.inputs:",
      "                bsdf.inputs['Coat Roughness'].default_value = float(clearcoat_roughness)",
      "        if emissive_strength > 0.001 and 'Emission Color' in bsdf.inputs:",
      "            bsdf.inputs['Emission Color'].default_value = (emissive[0], emissive[1], emissive[2], 1.0)",
      "            if 'Emission Strength' in bsdf.inputs:",
      "                bsdf.inputs['Emission Strength'].default_value = float(emissive_strength)",
      "    return mat",
      "",
      "def build_mesh_object(name, location, verts, faces, mats, uvs=None, face_mat_slots=None, smooth=True):",
      "    mesh = bpy.data.meshes.new(name + '_Mesh')",
      "    mesh.from_pydata(verts, [], faces)",
      "    if uvs:",
      "        uv_layer = mesh.uv_layers.new(name='UVMap')",
      "        for poly in mesh.polygons:",
      "            for loop_idx in poly.loop_indices:",
      "                v_idx = mesh.loops[loop_idx].vertex_index",
      "                if v_idx < len(uvs):",
      "                    uv_layer.data[loop_idx].uv = uvs[v_idx]",
      "    for m in mats:",
      "        mesh.materials.append(m)",
      "    if face_mat_slots:",
      "        for idx, poly in enumerate(mesh.polygons):",
      "            if idx < len(face_mat_slots):",
      "                poly.material_index = face_mat_slots[idx]",
      "    for poly in mesh.polygons:",
      "        poly.use_smooth = bool(smooth)",
      "    mesh.update()",
      "    obj = bpy.data.objects.new(name, mesh)",
      "    obj.location = mathutils.Vector(location)",
      "    col.objects.link(obj)",
      "    return obj",
      "",
      "# Materials",
      "MATERIALS = [",
    ];

    for (let i = 0; i < matList.length; i++) {
      const mt = matList[i];
      lines.push(
        "    make_pbr_material(" +
        pyStr(mt.name) + ", " +
        "(" + pyRound(mt.color[0]) + ", " + pyRound(mt.color[1]) + ", " + pyRound(mt.color[2]) + "), " +
        pyRound(mt.metalness) + ", " +
        pyRound(mt.roughness) + ", " +
        "opacity=" + pyRound(mt.opacity) + ", " +
        "clearcoat=" + pyRound(mt.clearcoat) + ", " +
        "clearcoat_roughness=" + pyRound(mt.clearcoatRoughness) + ", " +
        "emissive=(" + pyRound(mt.emissiveRaw[0]) + ", " + pyRound(mt.emissiveRaw[1]) + ", " + pyRound(mt.emissiveRaw[2]) + "), " +
        "emissive_strength=" + pyRound(mt.emissiveIntensity) + ", " +
        "double_sided=" + (mt.doubleSided ? "True" : "False") + "),"
      );
    }
    lines.push("]");
    lines.push("");
    lines.push("# Meshes");

    for (let i = 0; i < meshPayloads.length; i++) {
      const mp = meshPayloads[i];
      const matExpr = "[" + mp.matIndices.map(function (idx) { return "MATERIALS[" + idx + "]"; }).join(", ") + "]";
      lines.push("obj_" + i + " = build_mesh_object(");
      lines.push("    " + pyStr(mp.name) + ",");
      lines.push("    " + JSON.stringify(mp.location) + ",");
      lines.push("    " + JSON.stringify(mp.verts) + ",");
      lines.push("    " + JSON.stringify(mp.faces) + ",");
      lines.push("    " + matExpr + ",");
      lines.push("    uvs=" + (mp.uvs ? JSON.stringify(mp.uvs) : "None") + ",");
      lines.push("    face_mat_slots=" + (mp.faceMatSlots ? JSON.stringify(mp.faceMatSlots) : "None") + ",");
      lines.push("    smooth=" + (mp.smooth ? "True" : "False") + ",");
      lines.push(")");
    }

    const exportRig = (rootObject && rootObject.userData && rootObject.userData.rig && Array.isArray(rootObject.userData.rig.bones) && rootObject.userData.rig.bones.length > 0)
      ? rootObject.userData.rig
      : null;
    if (exportRig) {
      lines.push("");
      lines.push("# Armature Rig (Blender Z-up)");
      lines.push("arm_data = bpy.data.armatures.new(" + pyStr(modelName + "_Armature") + ")");
      lines.push("arm_obj = bpy.data.objects.new(" + pyStr(modelName + "_Rig") + ", arm_data)");
      lines.push("col.objects.link(arm_obj)");
      lines.push("bpy.context.view_layer.objects.active = arm_obj");
      lines.push("bpy.ops.object.mode_set(mode='EDIT')");
      lines.push("ebones = {}");
      for (const b of exportRig.bones) {
        const hZup = [pyRound(b.head[0]), pyRound(-b.head[2]), pyRound(b.head[1])];
        let tZup = [pyRound(b.tail[0]), pyRound(-b.tail[2]), pyRound(b.tail[1])];
        if (Math.hypot(tZup[0] - hZup[0], tZup[1] - hZup[1], tZup[2] - hZup[2]) < 0.01) {
          tZup = [hZup[0], hZup[1], pyRound(hZup[2] + 0.1)];
        }
        lines.push("eb = arm_data.edit_bones.new(" + pyStr(b.name) + ")");
        lines.push("eb.head = (" + hZup.join(", ") + ")");
        lines.push("eb.tail = (" + tZup.join(", ") + ")");
        lines.push("ebones[" + pyStr(b.name) + "] = eb");
      }
      for (const b of exportRig.bones) {
        if (b.parent) {
          lines.push("ebones[" + pyStr(b.name) + "].parent = ebones[" + pyStr(b.parent) + "]");
        }
      }
      lines.push("bpy.ops.object.mode_set(mode='OBJECT')");
      for (let i = 0; i < meshPayloads.length; i++) {
        const mp = meshPayloads[i];
        const bName = (exportRig.bindings && exportRig.bindings[mp.uuid]) || (exportRig.bindingsByName && exportRig.bindingsByName[mp.name]) || exportRig.bones[0].name;
        lines.push("vg = obj_" + i + ".vertex_groups.new(name=" + pyStr(bName) + ")");
        lines.push("vg.add(list(range(len(obj_" + i + ".data.vertices))), 1.0, 'REPLACE')");
        lines.push("mod = obj_" + i + ".modifiers.new(name='Armature', type='ARMATURE')");
        lines.push("mod.object = arm_obj");
        lines.push("obj_" + i + ".parent = arm_obj");
      }
    }

    const cx = pyRound((minX + maxX) * 0.5);
    const cy = pyRound((minY + maxY) * 0.5);
    const cz = pyRound((minZ + maxZ) * 0.5);
    const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 0.5);
    const radius = pyRound(span * 0.85 + 0.5);

    lines.push("");
    lines.push("# Studio 3-Point Lighting");
    lines.push("center = mathutils.Vector((" + cx + ", " + cy + ", " + cz + "))");
    lines.push("radius = " + radius);
    lines.push("light_defs = [");
    lines.push("    ('CloudCode_Key', (1.8, -2.0, 2.4), " + pyRound(keyInt * 120) + ", (" + pyRound(keyColor[0]) + ", " + pyRound(keyColor[1]) + ", " + pyRound(keyColor[2]) + ")),");
    lines.push("    ('CloudCode_Fill', (-2.4, -1.4, 1.4), " + pyRound(fillInt * 90) + ", (" + pyRound(fillColor[0]) + ", " + pyRound(fillColor[1]) + ", " + pyRound(fillColor[2]) + ")),");
    lines.push("    ('CloudCode_Rim', (1.6, 2.4, 2.2), " + pyRound(rimInt * 110) + ", (" + pyRound(rimColor[0]) + ", " + pyRound(rimColor[1]) + ", " + pyRound(rimColor[2]) + ")),");
    lines.push("]");
    lines.push("for lname, loff, energy, lcol in light_defs:");
    lines.push("    ld = bpy.data.lights.new(lname, type='AREA')");
    lines.push("    ld.energy = energy * max(1.0, radius * radius * 0.35)");
    lines.push("    ld.size = max(1.2, radius)");
    lines.push("    ld.color = lcol");
    lines.push("    lo = bpy.data.objects.new(lname, ld)");
    lines.push("    scene.collection.objects.link(lo)");
    lines.push("    lo.location = center + mathutils.Vector(loff) * radius");
    lines.push("    lo.rotation_euler = (center - lo.location).to_track_quat('-Z', 'Y').to_euler()");
    lines.push("");
    lines.push("# Camera");
    lines.push("cam_data = bpy.data.cameras.new('CloudCode_Camera')");
    lines.push("cam_data.lens = 50");
    lines.push("cam_obj = bpy.data.objects.new('CloudCode_Camera', cam_data)");
    lines.push("scene.collection.objects.link(cam_obj)");
    lines.push("cam_dir = mathutils.Vector((1.35, -1.65, 0.85)).normalized()");
    lines.push("cam_obj.location = center + cam_dir * (radius * 2.3)");
    lines.push("cam_obj.rotation_euler = (center - cam_obj.location).to_track_quat('-Z', 'Y').to_euler()");
    lines.push("scene.camera = cam_obj");
    lines.push("print('CloudCode 3D Studio scene rebuilt:', len(col.objects), 'objects')");
    lines.push("");

    return lines.join("\n");
  }

  // ── Export Public API ──────────────────────────────────────────────────────

  const api = {
    toGLB: toGLB,
    toGLTF: toGLTF,
    toOBJ: toOBJ,
    toSTL: toSTL,
    toBlenderPy: toBlenderPy,
    uint8ToBase64: uint8ToBase64,
    downloadBytes: downloadBytes,
    downloadBlob: downloadBlob,
  };

  if (typeof window !== "undefined") window.CCStudio3DExport = api;
  if (typeof globalThis !== "undefined") globalThis.CCStudio3DExport = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
