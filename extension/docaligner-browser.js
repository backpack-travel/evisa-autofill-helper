// Local In-Browser 4-Corner Document Detector & Perspective Flattener
// Uses DocAligner LCNet100 ONNX (4.55 MB) via onnxruntime-web + pure-JS 3x3 homography bilinear warp.
// 100% offline in browser RAM — 0 bytes sent to any server.

let docAlignerSessionPromise = null;
let ortModuleCache = null;

async function fetchModelInput(url) {
  try {
    const r = await fetch(url);
    if (r.ok) return new Uint8Array(await r.arrayBuffer());
  } catch {}
  const jr = await fetch(`${url}.json`);
  if (!jr.ok) throw new Error(`Failed to load model ${url}`);
  const { b64 } = await jr.json();
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function getDocAlignerSession(docalignerBaseUrl, ortBaseUrl, onProgress) {
  if (!docAlignerSessionPromise) {
    docAlignerSessionPromise = (async () => {
      onProgress?.('Выравниваем фото паспорта...');
      const daBase = docalignerBaseUrl.endsWith('/') ? docalignerBaseUrl : `${docalignerBaseUrl}/`;
      const ortBase = ortBaseUrl.endsWith('/') ? ortBaseUrl : `${ortBaseUrl}/`;

      const ort = ortModuleCache || (await import(`${ortBase}ort.min.mjs`));
      ortModuleCache = ort;
      ort.env.wasm.wasmPaths = ortBase;
      ort.env.wasm.numThreads = 1;

      const modelBytes = await fetchModelInput(`${daBase}docaligner-lcnet100.onnx`);
      const session = await ort.InferenceSession.create(modelBytes, {
        executionProviders: ['wasm'],
      });
      return { session, ort };
    })().catch((err) => {
      docAlignerSessionPromise = null;
      throw err;
    });
  }
  return docAlignerSessionPromise;
}

// Solve 8x8 linear system A * x = b via Gaussian elimination with partial pivoting
function solveLinear8(A, b) {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-10) return null;
    [M[col], M[pivot]] = [M[pivot], M[col]];
    const div = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j <= n; j++) M[r][j] -= factor * M[col][j];
    }
  }
  return M.map((row) => row[n]);
}

// Computes 3x3 homography mapping dst (output flat rect) -> src (original quad corners)
function computeHomographyDstToSrc(dstPts, srcPts) {
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const [dx, dy] = dstPts[i];
    const [sx, sy] = srcPts[i];
    A.push([dx, dy, 1, 0, 0, 0, -sx * dx, -sx * dy]);
    b.push(sx);
    A.push([0, 0, 0, dx, dy, 1, -sy * dx, -sy * dy]);
    b.push(sy);
  }
  const h = solveLinear8(A, b);
  if (!h) return null;
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

function quadArea(pts) {
  let area = 0;
  for (let i = 0; i < 4; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % 4];
    area += x1 * y2 - x2 * y1;
  }
  return Math.abs(area) / 2;
}

// Pure-JS bilinear perspective warp from 4 source corners -> clean flat rectangle canvas
export function warpPerspectiveCanvas(srcCanvas, srcQuad, outW, outH) {
  const srcW = srcCanvas.width;
  const srcH = srcCanvas.height;
  const srcData = srcCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, srcW, srcH).data;

  const dstPts = [
    [0, 0],
    [outW - 1, 0],
    [outW - 1, outH - 1],
    [0, outH - 1],
  ];
  const H = computeHomographyDstToSrc(dstPts, srcQuad);
  if (!H) return null;

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const outCtx = out.getContext('2d');
  const outImg = outCtx.createImageData(outW, outH);
  const dst = outImg.data;

  const [h0, h1, h2, h3, h4, h5, h6, h7, h8] = H;

  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const denom = h6 * x + h7 * y + h8;
      const sx = (h0 * x + h1 * y + h2) / denom;
      const sy = (h3 * x + h4 * y + h5) / denom;
      const oi = (y * outW + x) * 4;

      if (sx < 0 || sy < 0 || sx >= srcW - 1 || sy >= srcH - 1) {
        dst[oi] = 255;
        dst[oi + 1] = 255;
        dst[oi + 2] = 255;
        dst[oi + 3] = 255;
        continue;
      }

      const x0 = sx | 0;
      const y0 = sy | 0;
      const fx = sx - x0;
      const fy = sy - y0;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const i00 = (y0 * srcW + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + srcW * 4;
      const i11 = i01 + 4;

      dst[oi] = Math.round(srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11);
      dst[oi + 1] = Math.round(srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11);
      dst[oi + 2] = Math.round(srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11);
      dst[oi + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return out;
}

/**
 * Runs DocAligner LCNet100 ONNX to locate the 4 corners of the document and perspective-flatten it.
 * Returns { ok, corners, confs, flattenedCanvas, elapsedMs }
 */
export async function alignDocumentInBrowser(srcCanvas, { docalignerBaseUrl, ortBaseUrl, onProgress }) {
  const t0 = performance.now();
  const { session, ort } = await getDocAlignerSession(docalignerBaseUrl, ortBaseUrl, onProgress);

  onProgress?.('DocAligner ONNX ищет 4 угла паспорта и выпрямляет перспективу...');

  const W = srcCanvas.width;
  const H = srcCanvas.height;
  // Pad 8% black border so corners touching image edge are detected cleanly
  const pad = Math.round(Math.max(W, H) * 0.08);
  const pW = W + pad * 2;
  const pH = H + pad * 2;

  const inp = document.createElement('canvas');
  inp.width = 256;
  inp.height = 256;
  const ictx = inp.getContext('2d', { willReadFrequently: true });
  ictx.fillStyle = '#000000';
  ictx.fillRect(0, 0, 256, 256);
  const dx = (pad / pW) * 256;
  const dy = (pad / pH) * 256;
  const dw = (W / pW) * 256;
  const dh = (H / pH) * 256;
  ictx.drawImage(srcCanvas, 0, 0, W, H, dx, dy, dw, dh);

  const rgba = ictx.getImageData(0, 0, 256, 256).data;
  const floatData = new Float32Array(3 * 256 * 256);
  const plane = 256 * 256;
  // BGR [0..1] normalization (matches DocAligner training — highest confidence)
  for (let i = 0, p = 0; p < plane; i += 4, p++) {
    floatData[p] = rgba[i + 2] / 255.0; // B
    floatData[plane + p] = rgba[i + 1] / 255.0; // G
    floatData[plane * 2 + p] = rgba[i] / 255.0; // R
  }

  const tensor = new ort.Tensor('float32', floatData, [1, 3, 256, 256]);
  const outputs = await session.run({ img: tensor });
  const hm = outputs.heatmap.data; // [1, 4, 128, 128]
  const hmPlane = 128 * 128;

  const corners = [];
  const confs = [];
  for (let k = 0; k < 4; k++) {
    const offset = k * hmPlane;
    let bestIdx = 0;
    let bestVal = -Infinity;
    for (let j = 0; j < hmPlane; j++) {
      const v = hm[offset + j];
      if (v > bestVal) {
        bestVal = v;
        bestIdx = j;
      }
    }
    const hy = Math.floor(bestIdx / 128);
    const hx = bestIdx % 128;
    const px = ((hx + 0.5) / 128.0) * pW - pad;
    const py = ((hy + 0.5) / 128.0) * pH - pad;
    corners.push([Math.max(0, Math.min(W - 1, px)), Math.max(0, Math.min(H - 1, py))]);
    confs.push(bestVal);
  }

  const minConf = Math.min(...confs);
  const avgConf = confs.reduce((a, b) => a + b, 0) / 4;
  const areaRatio = quadArea(corners) / Math.max(1, W * H);

  // Sanity check: all 4 corners confident and document occupies >= 10% of frame
  if (minConf < 0.35 || avgConf < 0.55 || areaRatio < 0.1) {
    return { ok: false, corners, confs, flattenedCanvas: null, elapsedMs: Math.round(performance.now() - t0) };
  }

  // Estimate natural width/height of the detected quad so we don't stretch a 2-page spread or portrait sheet
  const topW = Math.hypot(corners[1][0] - corners[0][0], corners[1][1] - corners[0][1]);
  const botW = Math.hypot(corners[2][0] - corners[3][0], corners[2][1] - corners[3][1]);
  const leftH = Math.hypot(corners[3][0] - corners[0][0], corners[3][1] - corners[0][1]);
  const rightH = Math.hypot(corners[2][0] - corners[1][0], corners[2][1] - corners[1][1]);
  const natW = Math.max(topW, botW);
  const natH = Math.max(leftH, rightH);

  // Keep natural aspect ratio scaled to ~1320px long side
  const scale = 1320 / Math.max(1, Math.max(natW, natH));
  const outW = Math.max(320, Math.round(natW * scale));
  const outH = Math.max(220, Math.round(natH * scale));

  const flattenedCanvas = warpPerspectiveCanvas(srcCanvas, corners, outW, outH);
  return {
    ok: Boolean(flattenedCanvas),
    corners,
    confs,
    areaRatio,
    flattenedCanvas,
    elapsedMs: Math.round(performance.now() - t0),
  };
}
