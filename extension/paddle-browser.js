// Local In-Browser Neural OCR powered by PaddleOCR v4 ONNX (15.4 MB) + onnxruntime-web
// 100% offline in browser RAM — 0 bytes sent to any external server.

let paddleInstancePromise = null;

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

export async function getPaddleBrowserOcr(vendorPaddleBaseUrl, onProgress) {
  if (!paddleInstancePromise) {
    paddleInstancePromise = (async () => {
      onProgress?.('Загружаем модуль распознавания...');
      const base = vendorPaddleBaseUrl.endsWith('/') ? vendorPaddleBaseUrl : `${vendorPaddleBaseUrl}/`;

      const [ort, esearch, dicRes, detBytes, recBytes] = await Promise.all([
        import(`${base}ort.min.mjs`),
        import(`${base}esearch-ocr.js`),
        fetch(`${base}ppocr_keys_v1.txt`),
        fetchModelInput(`${base}det.onnx`),
        fetchModelInput(`${base}rec.onnx`),
      ]);

      if (!dicRes.ok) throw new Error(`Failed to load PaddleOCR dictionary (${dicRes.status})`);
      const decodeDic = await dicRes.text();

      // Single-threaded WASM works everywhere (Firefox, Chrome, HTTP 127.0.0.1, MV3 extensions) without COOP/COEP headers
      ort.env.wasm.wasmPaths = base;
      ort.env.wasm.numThreads = 1;

      onProgress?.('Подготавливаем распознавание...');
      const instance = await esearch.init({
        ort,
        ortOption: { executionProviders: ['wasm'] },
        det: {
          input: detBytes,
          ratio: 1,
        },
        rec: {
          input: recBytes,
          decodeDic,
          imgh: 48,
          optimize: { space: false },
        },
      });

      return instance;
    })().catch((err) => {
      paddleInstancePromise = null;
      throw err;
    });
  }
  return paddleInstancePromise;
}

/**
 * Runs PaddleOCR v4 ONNX on a canvas (clamped to <= 1280px wide for fast ~2-4s browser inference).
 * Returns { lines: string[], items: Array<{text, mean, box}>, rawText: string }
 */
export async function runPaddleOnCanvas(canvas, vendorPaddleBaseUrl, onProgress) {
  const ocr = await getPaddleBrowserOcr(vendorPaddleBaseUrl, onProgress);

  // Downscale huge 4000px phone photos to ~1280px so DBNet runs fast & crisply in browser WASM
  const maxDim = 1280;
  let workCanvas = canvas;
  if (Math.max(canvas.width, canvas.height) > maxDim) {
    const sc = maxDim / Math.max(canvas.width, canvas.height);
    workCanvas = document.createElement('canvas');
    workCanvas.width = Math.round(canvas.width * sc);
    workCanvas.height = Math.round(canvas.height * sc);
    const ctx = workCanvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, workCanvas.width, workCanvas.height);
  }

  onProgress?.('Читаем данные с разворота паспорта...');
  const res = await ocr.ocr(workCanvas);
  const srcItems = Array.isArray(res?.src) ? res.src : [];
  const lines = srcItems.map((it) => (it.text || '').trim()).filter(Boolean);
  return {
    lines,
    items: srcItems,
    rawText: lines.join('\n'),
  };
}
