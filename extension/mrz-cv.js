// Pure-JS Zero-Dependency Rotation-Invariant MRZ Band Detector + Deskew Straightener
// Runs 100% locally in the browser in ~25ms (no 10MB OpenCV.js download needed).
// Pipeline: Separable Blackhat -> Sobel Magnitude -> Separable Closing -> Otsu ->
// Connected Components -> PCA Principal Axis Orientation -> Full-Res Rotated Crop.

function dilate1D(src, dst, w, h, radius, horizontal) {
  if (horizontal) {
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        let mx = 0;
        const x1 = Math.max(0, x - radius);
        const x2 = Math.min(w - 1, x + radius);
        for (let k = x1; k <= x2; k++) {
          const v = src[row + k];
          if (v > mx) mx = v;
        }
        dst[row + x] = mx;
      }
    }
  } else {
    for (let y = 0; y < h; y++) {
      const y1 = Math.max(0, y - radius);
      const y2 = Math.min(h - 1, y + radius);
      const row = y * w;
      for (let x = 0; x < w; x++) {
        let mx = 0;
        for (let k = y1; k <= y2; k++) {
          const v = src[k * w + x];
          if (v > mx) mx = v;
        }
        dst[row + x] = mx;
      }
    }
  }
}

function erode1D(src, dst, w, h, radius, horizontal) {
  if (horizontal) {
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        let mn = 255;
        const x1 = Math.max(0, x - radius);
        const x2 = Math.min(w - 1, x + radius);
        for (let k = x1; k <= x2; k++) {
          const v = src[row + k];
          if (v < mn) mn = v;
        }
        dst[row + x] = mn;
      }
    }
  } else {
    for (let y = 0; y < h; y++) {
      const y1 = Math.max(0, y - radius);
      const y2 = Math.min(h - 1, y + radius);
      const row = y * w;
      for (let x = 0; x < w; x++) {
        let mn = 255;
        for (let k = y1; k <= y2; k++) {
          const v = src[k * w + x];
          if (v < mn) mn = v;
        }
        dst[row + x] = mn;
      }
    }
  }
}

function morphClose(src, w, h, rx, ry) {
  const a = new Uint8Array(w * h);
  const b = new Uint8Array(w * h);
  dilate1D(src, a, w, h, rx, true);
  dilate1D(a, b, w, h, ry, false);
  erode1D(b, a, w, h, rx, true);
  erode1D(a, b, w, h, ry, false);
  return b;
}

function otsuThreshold(gray) {
  const hist = new Int32Array(256);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const total = gray.length;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let th = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxVar) {
      maxVar = between;
      th = t;
    }
  }
  return th;
}

/**
 * Detects candidate MRZ rotated rectangles in any angle/position on the image.
 * Returns up to `maxCandidates` descriptors: { cx, cy, rw, rh, angleDeg, ar, score } in full-res coords.
 */
export function detectMrzBoxesInCanvas(srcCanvas, maxCandidates = 4) {
  const fullW = srcCanvas.width;
  const fullH = srcCanvas.height;
  const workW = Math.min(640, fullW);
  const scale = workW / Math.max(1, fullW);
  const workH = Math.max(40, Math.round(fullH * scale));

  const sm = document.createElement('canvas');
  sm.width = workW;
  sm.height = workH;
  const sctx = sm.getContext('2d', { willReadFrequently: true });
  sctx.drawImage(srcCanvas, 0, 0, workW, workH);
  const rgba = sctx.getImageData(0, 0, workW, workH).data;

  const gray = new Uint8Array(workW * workH);
  for (let i = 0, p = 0; i < rgba.length; i += 4, p++) {
    gray[p] = Math.round(0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]);
  }

  const allCands = [];

  // Two kernel scales catch both close-up phone photos and smaller passports on a desk
  for (const [bhR, clR] of [[4, 6], [6, 9]]) {
    const closedBh = morphClose(gray, workW, workH, bhR, bhR);
    const blackhat = new Uint8Array(workW * workH);
    for (let i = 0; i < gray.length; i++) {
      const diff = closedBh[i] - gray[i];
      blackhat[i] = diff > 0 ? diff : 0;
    }

    // Rotation-invariant Sobel gradient magnitude
    const mag = new Uint8Array(workW * workH);
    let maxMag = 1;
    const rawMag = new Float32Array(workW * workH);
    for (let y = 1; y < workH - 1; y++) {
      for (let x = 1; x < workW - 1; x++) {
        const i = y * workW + x;
        const gx =
          -blackhat[i - workW - 1] + blackhat[i - workW + 1] -
          2 * blackhat[i - 1] + 2 * blackhat[i + 1] -
          blackhat[i + workW - 1] + blackhat[i + workW + 1];
        const gy =
          -blackhat[i - workW - 1] - 2 * blackhat[i - workW] - blackhat[i - workW + 1] +
          blackhat[i + workW - 1] + 2 * blackhat[i + workW] + blackhat[i + workW + 1];
        const m = Math.hypot(gx, gy);
        rawMag[i] = m;
        if (m > maxMag) maxMag = m;
      }
    }
    const inv = 255 / maxMag;
    for (let i = 0; i < rawMag.length; i++) mag[i] = Math.min(255, Math.round(rawMag[i] * inv));

    const closedMag = morphClose(mag, workW, workH, clR, clR);
    const th = otsuThreshold(closedMag);

    const bin = new Uint8Array(workW * workH);
    for (let i = 0; i < closedMag.length; i++) bin[i] = closedMag[i] >= th ? 1 : 0;

    // Connected components + PCA principal axis orientation
    const visited = new Uint8Array(workW * workH);
    const queue = new Int32Array(workW * workH);

    for (let start = 0; start < bin.length; start++) {
      if (!bin[start] || visited[start]) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;

      let sx = 0;
      let sy = 0;
      let count = 0;

      while (head < tail) {
        const idx = queue[head++];
        const x = idx % workW;
        const y = (idx - x) / workW;
        sx += x;
        sy += y;
        count++;

        if (x > 0 && bin[idx - 1] && !visited[idx - 1]) { visited[idx - 1] = 1; queue[tail++] = idx - 1; }
        if (x + 1 < workW && bin[idx + 1] && !visited[idx + 1]) { visited[idx + 1] = 1; queue[tail++] = idx + 1; }
        if (y > 0 && bin[idx - workW] && !visited[idx - workW]) { visited[idx - workW] = 1; queue[tail++] = idx - workW; }
        if (y + 1 < workH && bin[idx + workW] && !visited[idx + workW]) { visited[idx + workW] = 1; queue[tail++] = idx + workW; }
      }

      if (count < 140) continue;

      const cx = sx / count;
      const cy = sy / count;
      let mu20 = 0;
      let mu02 = 0;
      let mu11 = 0;
      for (let k = 0; k < tail; k++) {
        const idx = queue[k];
        const x = idx % workW;
        const y = (idx - x) / workW;
        const dx = x - cx;
        const dy = y - cy;
        mu20 += dx * dx;
        mu02 += dy * dy;
        mu11 += dx * dy;
      }
      const rad = 0.5 * Math.atan2(2 * mu11, mu20 - mu02);
      const cosA = Math.cos(rad);
      const sinA = Math.sin(rad);

      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
      for (let k = 0; k < tail; k++) {
        const idx = queue[k];
        const x = idx % workW;
        const y = (idx - x) / workW;
        const dx = x - cx;
        const dy = y - cy;
        const u = dx * cosA + dy * sinA;
        const v = -dx * sinA + dy * cosA;
        if (u < minU) minU = u;
        if (u > maxU) maxU = u;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }

      const rw = maxU - minU;
      const rh = maxV - minV;
      if (rh < 6 || rw < workW * 0.22) continue;

      const ar = rw / Math.max(1, rh);
      if (ar < 3.4 || ar > 30.0) continue;

      // Recenter using exact projected box midpoint
      const midU = (minU + maxU) / 2;
      const midV = (minV + maxV) / 2;
      const boxCx = cx + midU * cosA - midV * sinA;
      const boxCy = cy + midU * sinA + midV * cosA;

      let angleDeg = (rad * 180) / Math.PI;
      while (angleDeg >= 90) angleDeg -= 180;
      while (angleDeg < -90) angleDeg += 180;

      const areaScore = (rw * rh) / (workW * workH);
      const arBonus = ar >= 5.5 && ar <= 16.5 ? 2.4 : 1.0;
      // MRZ lives near bottom (upright) OR near top (180° upside down / A4 top-half scan)
      const edgeBonus = boxCy > workH * 0.55 || boxCy < workH * 0.35 ? 1.5 : 1.0;
      const fillRatio = count / Math.max(1, rw * rh);
      if (fillRatio < 0.35) continue;

      allCands.push({
        cx: boxCx / scale,
        cy: boxCy / scale,
        rw: rw / scale,
        rh: rh / scale,
        angleDeg,
        ar,
        score: areaScore * arBonus * edgeBonus * fillRatio,
      });
    }
  }

  allCands.sort((a, b) => b.score - a.score);
  const picked = [];
  for (const c of allCands) {
    const dup = picked.some((p) => Math.hypot(c.cx - p.cx, c.cy - p.cy) < fullW * 0.06 && Math.abs(c.angleDeg - p.angleDeg) < 8);
    if (!dup) picked.push(c);
    if (picked.length >= maxCandidates) break;
  }
  return picked;
}

/**
 * Extracts a straightened, full-resolution horizontal MRZ strip canvas from a detected rotated box.
 */
export function extractStraightenedMrzStrip(srcCanvas, box, { targetWidth = 1800 } = {}) {
  const padX = 1.12;
  const padY = box.ar > 13.5 ? 2.6 : 1.65;
  const w = box.rw * padX;
  const h = box.rh * padY;
  const outW = Math.round(Math.max(1400, Math.min(2000, targetWidth)));
  const outH = Math.max(80, Math.round(outW * (h / Math.max(1, w))));
  const zoom = outW / Math.max(1, w);

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Transform: move center -> scale -> counter-rotate by -angleDeg -> draw source centered on (box.cx, box.cy)
  ctx.translate(outW / 2, outH / 2);
  ctx.scale(zoom, zoom);
  ctx.rotate((-box.angleDeg * Math.PI) / 180);
  ctx.drawImage(srcCanvas, -box.cx, -box.cy);

  // Enhance contrast (autocontrast grayscale) for crisp OCR-B
  const imgData = ctx.getImageData(0, 0, outW, outH);
  const d = imgData.data;
  const grays = new Uint8Array(outW * outH);
  const hist = new Int32Array(256);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    grays[p] = g;
    hist[g]++;
  }
  // 2%..98% percentile stretch
  const total = outW * outH;
  let acc = 0, lo = 0, hi = 255;
  for (let t = 0; t < 256; t++) { acc += hist[t]; if (acc >= total * 0.02) { lo = t; break; } }
  acc = 0;
  for (let t = 255; t >= 0; t--) { acc += hist[t]; if (acc >= total * 0.02) { hi = t; break; } }
  const span = Math.max(16, hi - lo);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const v = Math.max(0, Math.min(255, Math.round(((grays[p] - lo) * 255) / span)));
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
  return out;
}

/**
 * Extracts the exact ICAO 9303 Visual Inspection Zone (VIZ) directly ABOVE a detected MRZ strip,
 * properly deskewed (and 180°-flipped if needed). Works on A4 sheets, upside-down photos, and desk shots!
 */
export function extractVizAboveMrz(srcCanvas, box, { flipped180 = false, targetWidth = 1600 } = {}) {
  const vizW = box.rw * 1.12;
  const vizH = box.rw * 0.58; // ICAO 9303 VIZ height above MRZ is ~56% of MRZ width
  const outW = Math.round(Math.max(1200, Math.min(1800, targetWidth)));
  const outH = Math.round(outW * (vizH / Math.max(1, vizW)));
  const zoom = outW / Math.max(1, vizW);
  const totalAngle = box.angleDeg + (flipped180 ? 180 : 0);

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Anchor bottom-center of output canvas just above the MRZ center
  ctx.translate(outW / 2, outH + box.rh * 0.35 * zoom);
  ctx.scale(zoom, zoom);
  ctx.rotate((-totalAngle * Math.PI) / 180);
  ctx.drawImage(srcCanvas, -box.cx, -box.cy);

  // Gentle contrast boost for crisp VIZ text
  const imgData = ctx.getImageData(0, 0, outW, outH);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const v = Math.max(0, Math.min(255, Math.round((g - 30) * 1.35)));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(imgData, 0, 0);
  return out;
}
