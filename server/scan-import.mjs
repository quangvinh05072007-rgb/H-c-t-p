// Đọc PDF scan cục bộ bằng PDF.js + @napi-rs/canvas + Tesseract.js (không gửi file ra ngoài).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCanvas, ImageData } from '@napi-rs/canvas';
import { createWorker } from 'tesseract.js';
import vieData from '@tesseract.js-data/vie';
import engData from '@tesseract.js-data/eng';
import { parseExamText } from '../shared/parse.mjs';

const MAX_SCAN_PAGES = 8;
const MAX_CANVAS_DIM = 2200;
const QUESTION_START_RE = /^\s*(?:Câu|CÂU|Cau|CAU|Bài|BÀI)\s*(\d+)\s*[.:)]/u;

let cachedLangDir = null;

function ensureLocalTessdataDir() {
  if (cachedLangDir && fs.existsSync(cachedLangDir)) return cachedLangDir;
  const dir = path.join(os.tmpdir(), 'smartexam-tessdata-4.0.0');
  fs.mkdirSync(dir, { recursive: true });
  for (const pkg of [vieData, engData]) {
    const file = `${pkg.code}.traineddata.gz`;
    const src = path.join(pkg.langPath, file);
    const dst = path.join(dir, file);
    if (!fs.existsSync(dst) && fs.existsSync(src)) {
      try {
        fs.symlinkSync(src, dst);
      } catch {
        fs.copyFileSync(src, dst);
      }
    }
  }
  cachedLangDir = dir;
  return dir;
}

function pdfImageToCanvas(img) {
  const w = Number(img?.width) || 0;
  const h = Number(img?.height) || 0;
  if (!w || !h || !img.data?.length) return null;

  const rgba = new Uint8ClampedArray(w * h * 4);
  const src = img.data;

  if (img.kind === 3 && src.length >= w * h * 4) {
    rgba.set(src.subarray(0, w * h * 4));
  } else if (img.kind === 2 && src.length >= w * h * 3) {
    for (let i = 0, j = 0; j < rgba.length; i += 3, j += 4) {
      rgba[j] = src[i];
      rgba[j + 1] = src[i + 1];
      rgba[j + 2] = src[i + 2];
      rgba[j + 3] = 255;
    }
  } else if (img.kind === 1) {
    // 1-bit packed monochrome rows
    const rowBytes = Math.ceil(w / 8);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const byte = src[y * rowBytes + (x >> 3)] ?? 0;
        const bit = (byte >> (7 - (x & 7))) & 1;
        const val = bit ? 255 : 0;
        const j = (y * w + x) * 4;
        rgba[j] = val;
        rgba[j + 1] = val;
        rgba[j + 2] = val;
        rgba[j + 3] = 255;
      }
    }
  } else if (src.length === w * h) {
    // 8-bit grayscale fallback
    for (let i = 0, j = 0; i < src.length; i++, j += 4) {
      const v = src[i];
      rgba[j] = v;
      rgba[j + 1] = v;
      rgba[j + 2] = v;
      rgba[j + 3] = 255;
    }
  } else {
    return null;
  }

  const rawCanvas = createCanvas(w, h);
  rawCanvas.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);

  const maxSide = Math.max(w, h);
  if (maxSide <= MAX_CANVAS_DIM) return rawCanvas;

  const scale = MAX_CANVAS_DIM / maxSide;
  const scaled = createCanvas(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
  const sctx = scaled.getContext('2d');
  sctx.fillStyle = '#ffffff';
  sctx.fillRect(0, 0, scaled.width, scaled.height);
  sctx.drawImage(rawCanvas, 0, 0, scaled.width, scaled.height);
  return scaled;
}

async function extractPageScanCanvas(page, pdfjs) {
  const ops = await page.getOperatorList();
  const candidates = [];

  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    if (fn === pdfjs.OPS.paintImageXObject || fn === pdfjs.OPS.paintImageXObjectRepeat) {
      const name = ops.argsArray[i]?.[0];
      if (!name) continue;
      const store = String(name).startsWith('g_') ? page.commonObjs : page.objs;
      const img = await new Promise((resolve) => {
        try {
          store.get(name, resolve);
        } catch {
          resolve(null);
        }
      });
      if (img?.width && img?.height && img?.data) candidates.push(img);
    } else if (fn === pdfjs.OPS.paintInlineImageXObject) {
      const img = ops.argsArray[i]?.[0];
      if (img?.width && img?.height && img?.data) candidates.push(img);
    }
  }

  if (!candidates.length) return null;
  // Chọn ảnh có diện tích lớn nhất trên trang scan.
  candidates.sort((a, b) => b.width * b.height - a.width * a.height);
  return pdfImageToCanvas(candidates[0]);
}

function extractLines(ocrData) {
  if (Array.isArray(ocrData?.lines) && ocrData.lines.length) {
    return ocrData.lines.map((l) => ({
      text: String(l.text ?? '').trim(),
      bbox: l.bbox ?? null,
    }));
  }
  const out = [];
  for (const block of ocrData?.blocks ?? []) {
    for (const para of block.paragraphs ?? []) {
      for (const line of para.lines ?? []) {
        out.push({
          text: String(line.text ?? '').trim(),
          bbox: line.bbox ?? null,
        });
      }
    }
  }
  return out;
}

function cropCanvasPng(sourceCanvas, y0, y1) {
  const top = Math.max(0, Math.floor(y0));
  const bottom = Math.min(sourceCanvas.height, Math.ceil(y1));
  const h = Math.max(24, bottom - top);
  const w = sourceCanvas.width;
  const crop = createCanvas(w, h);
  const ctx = crop.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(sourceCanvas, 0, top, w, h, 0, 0, w, h);
  return {
    data: crop.toBuffer('image/png'),
    cx: w * 9525,
    cy: h * 9525,
  };
}

/**
 * Đọc PDF scan cục bộ: trích ảnh trang scan, OCR tiếng Việt/Anh offline, giữ ảnh gốc để đối chiếu.
 * @param {Buffer | Uint8Array} buf
 * @param {{ signal?: AbortSignal, onProgress?: (p: any) => void }} [options]
 */
export async function importScannedPdf(buf, options = {}) {
  options.signal?.throwIfAborted?.();
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buf),
    isEvalSupported: false,
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  }).promise;

  if (doc.numPages > MAX_SCAN_PAGES) {
    await doc.destroy();
    throw Object.assign(
      new Error(`PDF scan hỗ trợ tối đa ${MAX_SCAN_PAGES} trang mỗi lần nhập. Hãy chia nhỏ file.`),
      { status: 400 },
    );
  }

  const langPath = ensureLocalTessdataDir();
  const worker = await createWorker(['vie', 'eng'], 1, {
    langPath,
    cacheMethod: 'none',
    gzip: true,
  });

  const images = [];
  const pageTexts = [];
  const questionCrops = [];

  try {
    for (let pageNo = 1; pageNo <= doc.numPages; pageNo++) {
      options.signal?.throwIfAborted?.();
      options.onProgress?.({ stage: 'ocr', page: pageNo, pages: doc.numPages });

      const page = await doc.getPage(pageNo);
      const canvas = await extractPageScanCanvas(page, pdfjs);
      if (!canvas) continue;

      const pagePng = canvas.toBuffer('image/png');
      options.signal?.throwIfAborted?.();

      const recognized = await worker.recognize(pagePng, {}, { text: true, blocks: true });
      const ocrText = String(recognized?.data?.text ?? '').normalize('NFKC').trim();
      pageTexts.push(ocrText);

      const lines = extractLines(recognized?.data);
      const starts = [];
      for (const line of lines) {
        const m = line.text.match(QUESTION_START_RE);
        if (m && line.bbox) {
          starts.push({ num: Number(m[1]), y: line.bbox.y0 });
        }
      }

      if (starts.length) {
        for (let i = 0; i < starts.length; i++) {
          const y0 = Math.max(0, starts[i].y - 12);
          const y1 = i + 1 < starts.length
            ? Math.max(y0 + 40, starts[i + 1].y - 8)
            : canvas.height;
          const key = `scan${images.length + 1}`;
          const cropped = cropCanvasPng(canvas, y0, y1);
          images.push({ key, mime: 'image/png', ...cropped });
          questionCrops.push({ pageNo, num: starts[i].num, key });
        }
      } else {
        const key = `scan${images.length + 1}`;
        images.push({
          key,
          mime: 'image/png',
          data: pagePng,
          cx: canvas.width * 9525,
          cy: canvas.height * 9525,
        });
        questionCrops.push({ pageNo, num: null, key });
      }
    }
  } finally {
    await worker.terminate().catch(() => {});
    await doc.destroy().catch(() => {});
  }

  const combinedText = pageTexts.filter(Boolean).join('\n');
  const parsed = parseExamText(combinedText);
  const warnings = [...(parsed.warnings ?? [])];

  let questions = parsed.questions.map((q, idx) => {
    const crop = questionCrops[idx] ?? questionCrops.find((c) => c.num === q.num) ?? questionCrops[0];
    const token = crop ? `[[img:${crop.key}]]` : '';
    const ocrSummary = [
      q.stem,
      ...(q.options ?? []).map((o, k) => `${q.type === 'tf' ? 'abcd'[k] + ')' : 'ABCD'[k] + '.'} ${o}`),
    ]
      .filter(Boolean)
      .join('\n');
    return {
      ...q,
      stem: token || q.stem,
      sourceStem: token || q.stem,
      ocrText: ocrSummary || q.raw || q.stem,
      sourceReviewed: false,
      visualMath: true,
    };
  });

  if (!questions.length) {
    questions = pageTexts.map((txt, idx) => {
      const crop = questionCrops[idx] ?? questionCrops[0];
      const token = crop ? `[[img:${crop.key}]]` : '';
      return {
        num: idx + 1,
        part: 'I',
        type: 'mcq',
        stem: token || txt || `Trang scan ${idx + 1}`,
        sourceStem: token,
        ocrText: txt || `Trang scan ${idx + 1}`,
        options: ['Phương án A (xem ảnh)', 'Phương án B (xem ảnh)', 'Phương án C (xem ảnh)', 'Phương án D (xem ảnh)'],
        answer: null,
        explanation: '',
        warnings: ['Không tự tách được câu hỏi từ văn bản OCR. Hãy xem ảnh gốc và chỉnh lại.'],
        sourceReviewed: false,
        visualMath: true,
      };
    });
  }

  warnings.unshift(
    'PDF scan đã được đọc bằng OCR cục bộ và giữ ảnh gốc. Thầy/Cô cần đối chiếu ảnh cắt, loại câu và đáp án trước khi lưu.',
  );

  return {
    questions,
    warnings,
    info: {
      kind: 'pdf-scan',
      pages: doc.numPages,
      engine: 'OCR cục bộ (Tesseract)',
      importedImages: images.length,
    },
    images,
  };
}
