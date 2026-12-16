// Shared Local In-Browser OCR Pipeline (0 bytes sent to cloud)
// Supports: Otsu + Integral-Image Adaptive Thresholding, A4/Top-half scan bands,
// Auto-Rotation (0 / 90 / 270 / 180 deg), and VIZ Date of Issue / Place of Birth extraction.

import { parseTd3Mrz } from './mrz.js';
import { detectMrzBoxesInCanvas, extractStraightenedMrzStrip, extractVizAboveMrz } from './mrz-cv.js';
import { runPaddleOnCanvas } from './paddle-browser.js';
import { alignDocumentInBrowser } from './docaligner-browser.js';

// Compact ~3KB local city/place-of-birth normalizer + ICAO Cyrillic->Latin transliterator
const CITY_OVERRIDES = {
  МОСКВА: 'MOSCOW', MOCKBA: 'MOSCOW', MOSKVA: 'MOSCOW',
  'САНКТ-ПЕТЕРБУРГ': 'SAINT PETERSBURG', 'САНКТ ПЕТЕРБУРГ': 'SAINT PETERSBURG', ЛЕНИНГРАД: 'LENINGRAD',
  ЕКАТЕРИНБУРГ: 'YEKATERINBURG', СВЕРДЛОВСК: 'SVERDLOVSK',
  'НИЖНИЙ НОВГОРОД': 'NIZHNY NOVGOROD', ГОРЬКИЙ: 'GORKY',
  'РОСТОВ-НА-ДОНУ': 'ROSTOV-ON-DON', КАЗАНЬ: 'KAZAN', КАЗАHЬ: 'KAZAN',
  НОВОСИБИРСК: 'NOVOSIBIRSK', САМАРА: 'SAMARA', КУЙБЫШЕВ: 'KUYBYSHEV',
  ЧЕЛЯБИНСК: 'CHELYABINSK', ОМСК: 'OMSK', УФА: 'UFA', КРАСНОЯРСК: 'KRASNOYARSK',
  ПЕРМЬ: 'PERM', ВОРОНЕЖ: 'VORONEZH', ВОЛГОГРАД: 'VOLGOGRAD', КРАСНОДАР: 'KRASNODAR',
  САРАТОВ: 'SARATOV', ТЮМЕНЬ: 'TYUMEN', ИЖЕВСК: 'IZHEVSK', БАРНАУЛ: 'BARNAUL',
  ИРКУТСК: 'IRKUTSK', ХАБАРОВСК: 'KHABAROVSK', ВЛАДИВОСТОК: 'VLADIVOSTOK',
  ЯРОСЛАВЛЬ: 'YAROSLAVL', МАХАЧКАЛА: 'MAKHACHKALA', ТОМСК: 'TOMSK', ОРЕНБУРГ: 'ORENBURG',
  КАЛИНИНГРАД: 'KALININGRAD', СОЧИ: 'SOCHI', ТУЛА: 'TULA', КУРСК: 'KURSK',
  МИНСК: 'MINSK', КИЕВ: 'KYIV', ОДЕССА: 'ODESA', ХАРЬКОВ: 'KHARKIV',
  АЛМАТЫ: 'ALMATY', АСТАНА: 'ASTANA', ТАШКЕНТ: 'TASHKENT', БИШКЕК: 'BISHKEK',
  ТБИЛИСИ: 'TBILISI', БАТУМИ: 'BATUMI', ЕРЕВАН: 'YEREVAN', БАКУ: 'BAKU',
  КИШИНЕВ: 'CHISINAU', РИГА: 'RIGA', ТАЛЛИН: 'TALLINN', ВИЛЬНЮС: 'VILNIUS',
};

const CYR_TO_LAT = {
  А: 'A', Б: 'B', В: 'V', Г: 'G', Д: 'D', Е: 'E', Ё: 'E', Ж: 'ZH', З: 'Z',
  И: 'I', Й: 'I', К: 'K', Л: 'L', М: 'M', Н: 'N', О: 'O', П: 'P', Р: 'R',
  С: 'S', Т: 'T', У: 'U', Ф: 'F', Х: 'KH', Ц: 'TS', Ч: 'CH', Ш: 'SH', Щ: 'SHCH',
  Ъ: '', Ы: 'Y', Ь: '', Э: 'E', Ю: 'IU', Я: 'IA',
};

export function normalizePlaceOfBirthToLatin(raw) {
  if (!raw) return '';
  let s = raw
    .replace(/\s*\/\s*(USSR|RUSSIA|RUSSIAN FEDERATION|СССР|РФ)\b.*$/i, '')
    .replace(/^\s*(Г\.|ГОР\.|ПОС\.|С\.|Д\.|M\s*\.|G\s*\.)\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const up = s.toUpperCase();
  if (CITY_OVERRIDES[up]) return CITY_OVERRIDES[up];
  // Check substring match for common Russian OCR lookalikes (e.g. "M .MOCKBA" -> "MOSCOW")
  for (const [k, v] of Object.entries(CITY_OVERRIDES)) {
    if (k.length >= 5 && up.includes(k)) return v;
  }
  // Transliterate any remaining Cyrillic characters to ICAO Latin
  let out = '';
  for (const ch of up) {
    out += CYR_TO_LAT[ch] !== undefined ? CYR_TO_LAT[ch] : ch;
  }
  return out.replace(/[^A-Z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function imageToCanvas(source) {
  const w = source.naturalWidth || source.width;
  const h = source.naturalHeight || source.height;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d').drawImage(source, 0, 0, w, h);
  return c;
}

export function rotateCanvas(src, deg) {
  const norm = ((deg % 360) + 360) % 360;
  if (norm === 0) return src;
  const rad = (norm * Math.PI) / 180;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const absCos = Math.abs(Math.cos(rad));
  const absSin = Math.abs(Math.sin(rad));
  c.width = Math.round(src.width * absCos + src.height * absSin);
  c.height = Math.round(src.width * absSin + src.height * absCos);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate(rad);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}

function applyOtsu(ctx, outW, outH) {
  const imgData = ctx.getImageData(0, 0, outW, outH);
  const data = imgData.data;
  const hist = new Int32Array(256);
  const grays = new Uint8Array(outW * outH);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const g = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    grays[p] = g;
    hist[g]++;
  }
  const total = outW * outH;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let threshold = 140;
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
      threshold = t;
    }
  }
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const v = grays[p] < threshold ? 0 : 255;
    data[i] = data[i + 1] = data[i + 2] = v;
    data[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
}

// Fast O(W*H) integral-image local adaptive threshold (handles shadows, glare, dark desk backgrounds)
function applyAdaptiveThreshold(ctx, outW, outH, radius = 24, offset = 16) {
  const imgData = ctx.getImageData(0, 0, outW, outH);
  const data = imgData.data;
  const grays = new Uint8Array(outW * outH);
  const integral = new Float64Array((outW + 1) * (outH + 1));

  for (let y = 0; y < outH; y++) {
    let rowSum = 0;
    const rowIdx = (y + 1) * (outW + 1);
    const prevIdx = y * (outW + 1);
    for (let x = 0; x < outW; x++) {
      const i = (y * outW + x) * 4;
      const g = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
      grays[y * outW + x] = g;
      rowSum += g;
      integral[rowIdx + x + 1] = integral[prevIdx + x + 1] + rowSum;
    }
  }

  for (let y = 0; y < outH; y++) {
    const y1 = Math.max(0, y - radius);
    const y2 = Math.min(outH - 1, y + radius);
    for (let x = 0; x < outW; x++) {
      const x1 = Math.max(0, x - radius);
      const x2 = Math.min(outW - 1, x + radius);
      const count = (x2 - x1 + 1) * (y2 - y1 + 1);
      const sum =
        integral[(y2 + 1) * (outW + 1) + (x2 + 1)] -
        integral[y1 * (outW + 1) + (x2 + 1)] -
        integral[(y2 + 1) * (outW + 1) + x1] +
        integral[y1 * (outW + 1) + x1];
      const mean = sum / count;
      const p = y * outW + x;
      const v = grays[p] < mean - offset ? 0 : 255;
      const i = p * 4;
      data[i] = data[i + 1] = data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

function applyContrastGray(ctx, outW, outH) {
  const imgData = ctx.getImageData(0, 0, outW, outH);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const g = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const stretched = Math.max(0, Math.min(255, Math.round((g - 35) * 1.4)));
    data[i] = data[i + 1] = data[i + 2] = stretched;
  }
  ctx.putImageData(imgData, 0, 0);
}

export function cropAndPreprocess(srcCanvas, { yStart = 0, yEnd = 1, filter = 'otsu', targetWidth = 1700 } = {}) {
  const srcW = srcCanvas.width;
  const srcH = srcCanvas.height;
  const cy = Math.floor(srcH * yStart);
  const ch = Math.max(20, Math.floor(srcH * (yEnd - yStart)));
  const scale = Math.min(3.0, Math.max(1.0, targetWidth / Math.max(1, srcW)));
  const outW = Math.round(srcW * scale);
  const outH = Math.round(ch * scale);

  const c = document.createElement('canvas');
  c.width = outW;
  c.height = outH;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(srcCanvas, 0, cy, srcW, ch, 0, 0, outW, outH);

  if (filter === 'otsu') applyOtsu(ctx, outW, outH);
  else if (filter === 'adaptive') applyAdaptiveThreshold(ctx, outW, outH);
  else if (filter === 'gray') applyContrastGray(ctx, outW, outH);

  return c;
}

export function parseVizExtras(vizText, mrzFields) {
  const out = { issueDate: '', birthPlace: '' };
  const dobYear = mrzFields?.birthDate ? parseInt(mrzFields.birthDate.slice(0, 4), 10) : 1900;
  const expYear = mrzFields?.expiryDate ? parseInt(mrzFields.expiryDate.slice(0, 4), 10) : 2040;

  const months = {
    JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06',
    JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12',
    ENE: '01', ABR: '04', AGO: '08', DIC: '12',
  };

  const foundDates = [];
  for (const m of vizText.matchAll(/\b(\d{2})[\s./-](\d{2})[\s./-](19\d{2}|20\d{2})\b/g)) {
    const dd = parseInt(m[1], 10);
    const mm = parseInt(m[2], 10);
    const yyyy = parseInt(m[3], 10);
    if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) {
      foundDates.push({ iso: `${yyyy}-${m[2]}-${m[1]}`, ddmm: `${m[1]}.${m[2]}.${yyyy}`, yyyy });
    }
  }
  for (const m of vizText.toUpperCase().matchAll(/\b(\d{2})\s+(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC|ENE|ABR|AGO|DIC)\s+(19\d{2}|20\d{2})\b/g)) {
    const mm = months[m[2]];
    const yyyy = parseInt(m[3], 10);
    foundDates.push({ iso: `${yyyy}-${mm}-${m[1]}`, ddmm: `${m[1]}.${mm}.${yyyy}`, yyyy });
  }

  const issueCandidate = foundDates.find(
    (d) =>
      d.iso !== mrzFields?.birthDate &&
      d.iso !== mrzFields?.expiryDate &&
      d.yyyy > dobYear &&
      d.yyyy <= expYear
  );
  if (issueCandidate) out.issueDate = issueCandidate.ddmm;

  const lines = vizText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    if (/place\s+of\s+birth|lugar\s+de\s+nacimiento|geburtsort|lieu\s+de\s+naissance|место\s+рожд/i.test(lines[i])) {
      let cand = (lines[i + 1] || '')
        .replace(/\b\d{2}[\s./-]\d{2}[\s./-]\d{4}\b/g, '')
        .replace(/^\s*[MFМЖ]\s*\/\s*[MFМЖ]\s*/i, '') // strip Russian passport "M / M" sex column on the same row
        .replace(/[^A-Za-zА-Яа-яЁё\s./-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      // If bilingual "Г. МОСКВА / USSR" and Cyrillic got garbled by eng model, keep clean Latin part after '/' if needed
      if (cand.includes('/')) {
        const parts = cand.split('/').map((s) => s.trim()).filter((s) => s.length >= 2);
        const cleanParts = parts.filter((s) => !/^[MF]$/i.test(s));
        if (cleanParts.length > 0) cand = cleanParts.join(' / ');
      }
      if (cand.length >= 3 && cand.length <= 42) {
        out.birthPlace = normalizePlaceOfBirthToLatin(cand) || cand;
        break;
      }
    }
  }
  return out;
}

/**
 * Multi-strategy local passport recognizer:
 * mode = 'hybrid' (CV+ocrb -> PaddleOCR v4 ONNX fallback) | 'paddle' (neural ONNX only) | 'tesseract' (CV+ocrb only)
 */
export async function recognizePassportMultiStrategy(
  sourceImg,
  {
    getOcrbWorker,
    getEngWorker,
    vendorPaddleBaseUrl,
    vendorDocAlignerBaseUrl,
    useDocAligner = true,
    mode = 'hybrid',
    onProgress,
    onMrzReady,
    shouldCancel,
    includeViz = true,
  }
) {
  const isCancelled = () => Boolean(shouldCancel && shouldCancel());
  const rawCanvas = imageToCanvas(sourceImg);
  let baseCanvas = rawCanvas;
  let docAlignerInfo = null;

  // --- STAGE 0: Document 4-corner perspective flatten ---
  if (useDocAligner && vendorDocAlignerBaseUrl && vendorPaddleBaseUrl && !isCancelled()) {
    try {
      const da = await alignDocumentInBrowser(rawCanvas, {
        docalignerBaseUrl: vendorDocAlignerBaseUrl,
        ortBaseUrl: vendorPaddleBaseUrl,
        onProgress,
      });
      if (da.ok && da.flattenedCanvas) {
        docAlignerInfo = {
          used: true,
          confs: da.confs.map((c) => Number(c.toFixed(2))),
          elapsedMs: da.elapsedMs,
          flattenedCanvas: da.flattenedCanvas,
        };
        baseCanvas = da.flattenedCanvas;
      } else {
        docAlignerInfo = { used: false, confs: da.confs.map((c) => Number(c.toFixed(2))), elapsedMs: da.elapsedMs };
      }
    } catch (err) {
      console.warn('Align skipped:', err);
    }
  }
  if (isCancelled()) return { cancelled: true, parsed: { ok: false } };

  const aspect = baseCanvas.width / Math.max(1, baseCanvas.height);

  let best = {
    parsed: { ok: false, checks: { passed: 0, total: 4 } },
    raw: '',
    strategy: { name: 'none', rot: 0 },
    mrzCanvas: null,
    orientedCanvas: baseCanvas,
    cvBox: null,
    cvFlipped180: false,
  };
  let paddleRawAll = '';

  const updateBest = (name, rot, raw, parsed, mrzCanvas, orientedCanvas, cvBox = null, cvFlipped180 = false) => {
    const score = (parsed.checks?.passed || 0) + (parsed.ok ? 1 : 0);
    const bestScore = (best.parsed.checks?.passed || 0) + (best.parsed.ok ? 1 : 0);
    if (score > bestScore || (!best.mrzCanvas && raw)) {
      best = { parsed, raw, strategy: { name, rot }, mrzCanvas, orientedCanvas, cvBox, cvFlipped180 };
    }
    return parsed.ok && (parsed.checks?.passed || 0) >= 4;
  };

  // --- A. Fast CV + ocrb pass ---
  if (mode !== 'paddle' && !isCancelled()) {
    const wOcrb = await getOcrbWorker();
    const tryCandidate = async (name, rot, mrzCanvas, orientedCanvas, cvBox = null, cvFlipped180 = false) => {
      if (isCancelled()) return true;
      onProgress?.('Читаем нижнюю строку паспорта...', 38);
      const res = await wOcrb.recognize(mrzCanvas);
      if (isCancelled()) return true;
      const raw = (res?.data?.text || '').trim();
      const parsed = parseTd3Mrz(raw);
      return updateBest(name, rot, raw, parsed, mrzCanvas, orientedCanvas, cvBox, cvFlipped180);
    };

    onProgress?.('Ищем паспортные строки на фото...', 26);
    const cvBoxes = detectMrzBoxesInCanvas(baseCanvas, 6);
    for (let i = 0; i < cvBoxes.length; i++) {
      if (isCancelled()) break;
      const b = cvBoxes[i];
      const angLabel = `${b.angleDeg >= 0 ? '+' : ''}${b.angleDeg.toFixed(1)}°`;
      const strip = extractStraightenedMrzStrip(baseCanvas, b, { targetWidth: 1800 });
      const oriented = Math.abs(b.angleDeg) > 2 ? rotateCanvas(baseCanvas, -b.angleDeg) : baseCanvas;
      if (await tryCandidate(`auto-deskew (${angLabel})`, Math.round(-b.angleDeg), strip, oriented, b, false)) {
        break;
      }
      const strip180 = rotateCanvas(strip, 180);
      const oriented180 = rotateCanvas(baseCanvas, 180 - b.angleDeg);
      if (await tryCandidate(`auto-deskew (${angLabel} + 180°)`, Math.round(180 - b.angleDeg), strip180, oriented180, b, true)) {
        break;
      }
    }

    if (!isCancelled() && (!best.parsed.ok || (best.parsed.checks?.passed || 0) < 3)) {
      const strategies = [
        { name: 'bottom-otsu', rot: 0, yStart: aspect > 2.6 ? 0 : 0.64, yEnd: 1.0, filter: 'otsu', targetWidth: 1800 },
        { name: 'bottom-gray', rot: 0, yStart: aspect > 2.6 ? 0 : 0.56, yEnd: 1.0, filter: 'gray', targetWidth: 1800 },
        { name: 'bottom-adaptive', rot: 0, yStart: 0.52, yEnd: 1.0, filter: 'adaptive', targetWidth: 1800 },
        { name: 'A4: верхняя', rot: 0, yStart: 0.0, yEnd: 0.55, filter: 'adaptive', targetWidth: 2000 },
        { name: 'rot-270', rot: 270, yStart: 0.58, yEnd: 1.0, filter: 'adaptive', targetWidth: 1800 },
        { name: 'rot-90', rot: 90, yStart: 0.58, yEnd: 1.0, filter: 'adaptive', targetWidth: 1800 },
        { name: 'rot-180', rot: 180, yStart: 0.58, yEnd: 1.0, filter: 'adaptive', targetWidth: 1800 },
      ];

      for (let i = 0; i < strategies.length; i++) {
        if (isCancelled()) break;
        const st = strategies[i];
        onProgress?.('Подбираем угол и контраст...', 42 + i * 5);
        const oriented = rotateCanvas(baseCanvas, st.rot);
        const mrzCanvas = cropAndPreprocess(oriented, st);
        if (await tryCandidate(st.name, st.rot, mrzCanvas, oriented)) {
          break;
        }
        if (best.parsed.ok && (best.parsed.checks?.passed || 0) >= 3) break;
      }
    }
  }
  if (isCancelled()) return { cancelled: true, parsed: { ok: false } };

  // --- B. Deep fallback recognizer ---
  const shouldRunPaddle =
    Boolean(vendorPaddleBaseUrl) &&
    (mode === 'paddle' || (mode === 'hybrid' && (!best.parsed.ok || (best.parsed.checks?.passed || 0) < 3)));

  if (shouldRunPaddle && !isCancelled()) {
    onProgress?.('Глубокое распознавание фото...', 72);
    const pRes0 = await runPaddleOnCanvas(baseCanvas, vendorPaddleBaseUrl, onProgress);
    if (isCancelled()) return { cancelled: true, parsed: { ok: false } };
    paddleRawAll = pRes0.rawText;
    const pParsed0 = parseTd3Mrz(pRes0.rawText);
    const done0 = updateBest('deep-0', 0, pRes0.rawText, pParsed0, best.mrzCanvas, baseCanvas);

    if (!done0 && (!best.parsed.ok || (best.parsed.checks?.passed || 0) < 3) && !isCancelled()) {
      onProgress?.('Проверяем перевёрнутое фото...', 80);
      const flipped = rotateCanvas(baseCanvas, 180);
      const pRes180 = await runPaddleOnCanvas(flipped, vendorPaddleBaseUrl, onProgress);
      if (isCancelled()) return { cancelled: true, parsed: { ok: false } };
      const pParsed180 = parseTd3Mrz(pRes180.rawText);
      if (pParsed180.ok || (pParsed180.checks?.passed || 0) > (pParsed0.checks?.passed || 0)) {
        paddleRawAll = pRes180.rawText;
      }
      updateBest('deep-180', 180, pRes180.rawText, pParsed180, best.mrzCanvas, flipped);
    }
  }
  if (isCancelled()) return { cancelled: true, parsed: { ok: false } };

  // Emit MRZ fields IMMEDIATELY so the Passport Ready Card appears without waiting for secondary VIZ OCR!
  if (best.parsed.ok && best.parsed.fields && onMrzReady) {
    try {
      await onMrzReady({
        parsed: best.parsed,
        docAlignerInfo,
        orientedCanvas: best.orientedCanvas,
        mrzCanvas: best.mrzCanvas,
        mrzRaw: best.raw,
      });
    } catch {}
  }

  // --- C. Upper VIZ zone (Date of Issue + Place of Birth) — fast 1150px canvas + 7s cap so it never hangs ---
  let vizRaw = paddleRawAll;
  let vizExtras = { issueDate: '', birthPlace: '' };
  if (includeViz && best.parsed.ok && best.parsed.fields && !isCancelled()) {
    if (paddleRawAll) {
      vizExtras = parseVizExtras(paddleRawAll, best.parsed.fields);
    }
    if ((!vizExtras.issueDate || !vizExtras.birthPlace) && getEngWorker) {
      try {
        onProgress?.('Проверяем дату выдачи и место рождения...', 88);
        const wEng = await Promise.race([
          getEngWorker(),
          new Promise((res) => setTimeout(() => res(null), 7000)),
        ]);
        if (wEng && !isCancelled()) {
          const isA4Top = best.strategy.name.includes('A4: верхняя');
          const topCanvas = best.cvBox
            ? extractVizAboveMrz(baseCanvas, best.cvBox, { flipped180: best.cvFlipped180, targetWidth: 1150 })
            : cropAndPreprocess(best.orientedCanvas, {
                yStart: isA4Top ? 0.04 : 0.06,
                yEnd: isA4Top ? 0.42 : 0.72,
                filter: 'gray',
                targetWidth: 1150,
              });
          const topRes = await Promise.race([
            wEng.recognize(topCanvas),
            new Promise((res) => setTimeout(() => res(null), 7000)),
          ]);
          if (topRes && !isCancelled()) {
            const engViz = (topRes?.data?.text || '').trim();
            vizRaw = paddleRawAll ? `${paddleRawAll}\n--- viz ---\n${engViz}` : engViz;
            const engExtras = parseVizExtras(engViz, best.parsed.fields);
            if (!vizExtras.issueDate) vizExtras.issueDate = engExtras.issueDate;
            if (!vizExtras.birthPlace) vizExtras.birthPlace = engExtras.birthPlace;
          }
        }
      } catch {}
    }
  }

  return {
    cancelled: isCancelled(),
    parsed: best.parsed,
    mrzRaw: best.raw,
    strategyName: best.strategy.name,
    rotationUsed: best.strategy.rot,
    mrzCanvas: best.mrzCanvas,
    orientedCanvas: best.orientedCanvas,
    vizRaw,
    vizExtras,
    paddleRawAll,
    docAlignerInfo,
  };
}
