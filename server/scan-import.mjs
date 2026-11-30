import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const plain = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toUpperCase();

/** OCR is used only to locate boundaries. The question itself remains a source image. */
export function locateScanQuestions(pages) {
  const questions = [];
  let part = null, sectionType = 'mcq', essay = false, current = null, stopped = false;
  const close = (page, y) => { if (current) { current.end = { page, y }; questions.push(current); current = null; } };
  pages.forEach((page, index) => {
    if (stopped) return;
    for (const line of [...page.lines].sort((a, b) => a.bbox.y0 - b.bbox.y0)) {
      const text = plain(line.text).trim();
      if (/^(?:[-–\s]*HET(?:\s*[-–.]+)?$|(?:BANG\s+)?DAP\s*AN(?:\s+THAM KHAO)?\s*[:.]?$|BANG\s+DAP\s*AN\b)/.test(text)) { close(index, line.bbox.y0 - 8); stopped = true; break; }
      const section = text.match(/^PHAN\s+(III|II|I|[123])\b/);
      if (section) {
        close(index, line.bbox.y0 - 8);
        const detected = ({ 1: 'I', 2: 'II', 3: 'III' })[section[1]] ?? section[1];
        // In THPT 2025 papers OCR often merges the final two strokes of III.
        part = detected === 'II' && part === 'II' && /DEN\s+C[AU][UN]\s+6\b/.test(text) ? 'III' : detected;
        essay = /\bTU\s+LUAN\b/.test(text);
        sectionType = essay || part === 'III' ? 'short' : part === 'II' ? 'tf' : 'mcq';
        continue;
      }
      const question = text.match(/^(?:CAU|GAU|CAN|BAI|QUESTION)\s*(\d{1,3}|I|L)\s*(?:[.:),]|\(\d[\d.,]*\s*(?:D|DIEM)\))/);
      if (question) {
        close(index, line.bbox.y0 - 10);
        current = { num: /^[IL]$/.test(question[1]) ? 1 : Number(question[1]), part, type: sectionType, essay,
          start: { page: index, y: Math.max(0, line.bbox.y0 - 8) }, text: [] };
      }
      if (current) current.text.push(line.text);
    }
  });
  if (current) close(pages.length - 1, pages.at(-1).height);
  return questions;
}

export function scanNumberingProblems(pages, questions) {
  const expected = new Map();
  let part = null;
  for (const page of pages) for (const line of page.lines) {
    const text = plain(line.text).trim();
    const heading = text.match(/^PHAN\s+(III|II|I|[123])\b/);
    if (!heading) continue;
    const count = Number(text.match(/DEN\s+C[AU][UN]\s+(\d{1,3})\b/)?.[1]);
    const detected = ({ 1: 'I', 2: 'II', 3: 'III' })[heading[1]] ?? heading[1];
    part = detected === 'II' && part === 'II' && count === 6 ? 'III' : detected;
    if (count > 0 && count <= 100) expected.set(part, count);
  }
  const problems = [];
  for (const [name, count] of expected) {
    for (let number = 1; number <= count; number++) {
      if (questions.filter(q => q.part === name && q.num === number).length !== 1) problems.push(`${name}-${number}`);
    }
  }
  const keys = questions.map(q => `${q.part ?? '?'}-${q.num}`);
  if (new Set(keys).size !== keys.length) problems.push('trùng số câu');
  return problems;
}

function imageQuestion(segment, refs) {
  const stem = refs.join('\n');
  return { num: segment.num, part: segment.part, type: segment.type, stem, sourceStem: stem,
    sourcePage: segment.start.page + 1, sourceReviewed: false, visualMath: true,
    options: segment.type === 'short' ? [] : segment.type === 'tf' ? ['Ý a trong ảnh gốc', 'Ý b trong ảnh gốc', 'Ý c trong ảnh gốc', 'Ý d trong ảnh gốc'] : ['A', 'B', 'C', 'D'],
    answer: null, explanation: '', warnings: [segment.essay
      ? 'Câu tự luận được giữ dưới dạng ảnh. Kiểm tra loại câu trước khi cài đáp án chấm tự động.'
      : 'Kiểm tra ảnh cắt, loại câu và nhập đáp án trước khi lưu.'] };
}

export async function importPdfQuestionImages(bytes, layouts, options = {}) {
  const segments = locateScanQuestions(layouts);
  if (!segments.length || segments.length > 100 || scanNumberingProblems(layouts, segments).length) {
    throw Object.assign(new Error('Chưa xác định đủ ranh giới câu. Kiểm tra số câu và nhãn “Câu 1.” trong PDF.'), { status: 400 });
  }
  const { createCanvas } = await import('@napi-rs/canvas');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, verbosity: 0 }).promise;
  const questions = [];
  const images = [];
  let totalBytes = 0;
  let renderedPage = -1;
  let canvas;
  try {
    for (const segment of segments) {
      const refs = [];
      for (let index = segment.start.page; index <= segment.end.page; index++) {
        options.signal?.throwIfAborted();
        if (renderedPage !== index) {
          const page = await pdf.getPage(index + 1);
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: Math.min(1700 / base.width, 2400 / base.height) });
          canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
          await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
          page.cleanup();
          renderedPage = index;
          options.onProgress?.({ phase: 'crop', page: index + 1, pages: pdf.numPages });
        }
        const scale = canvas.height / layouts[index].height;
        const top = index === segment.start.page ? Math.floor(segment.start.y * scale) : 0;
        const bottom = index === segment.end.page ? Math.ceil(segment.end.y * scale) : canvas.height;
        const height = Math.min(canvas.height, bottom) - top;
        if (height < 2) continue;
        const crop = createCanvas(canvas.width, height);
        crop.getContext('2d').drawImage(canvas, 0, top, canvas.width, height, 0, 0, canvas.width, height);
        const data = crop.toBuffer('image/png');
        totalBytes += data.length;
        if (data.length > 5 * 1024 * 1024 || totalBytes > 25 * 1024 * 1024) {
          throw Object.assign(new Error('Ảnh câu hỏi vượt giới hạn dung lượng. Hãy chia nhỏ PDF.'), { status: 400 });
        }
        const key = `scan${questions.length + 1}p${index + 1}`;
        images.push({ key, mime: 'image/png', data, cx: 6000000, cy: Math.round(height / canvas.width * 6000000) });
        refs.push(`[[img:${key}]]`);
      }
      if (!refs.length) throw Object.assign(new Error(`Không cắt được ảnh câu ${segment.num}.`), { status: 400 });
      questions.push(imageQuestion(segment, refs));
    }
    const warnings = ['Mỗi câu được giữ dưới dạng ảnh. Kiểm tra vùng cắt và nhập bảng đáp án trước khi lưu.'];
    if (segments.some(segment => segment.essay)) warnings.push('Đề có phần tự luận. Ảnh vẫn giữ nội dung gốc, nhưng hệ thống hiện chỉ chấm tự động trắc nghiệm, đúng/sai và trả lời ngắn.');
    return { questions, images, info: { kind: 'pdf-scan', engine: 'Ảnh cắt từ PDF', pages: pdf.numPages }, warnings };
  } finally {
    await pdf.destroy();
  }
}

export async function importScannedPdf(bytes, options = {}) {
  const { createCanvas } = await import('@napi-rs/canvas');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const { createWorker } = await import('tesseract.js');
  const language = require('@tesseract.js-data/vie');
  const document = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, verbosity: 0 }).promise;
  let worker;
  const pages = [];
  try {
    if (document.numPages > 8) throw Object.assign(new Error('Mỗi lần đọc PDF scan tối đa 8 trang. Hãy chia file rồi nhập tiếp.'), { status: 400 });
    worker = await createWorker('vie', 1, { langPath: language.langPath, gzip: true, cacheMethod: 'none',
      logger: progress => options.onProgress?.({ phase: 'ocr', page: pages.length + 1, pages: document.numPages, progress: progress.progress ?? 0 }) });
    await worker.setParameters({ tessedit_pageseg_mode: '3', preserve_interword_spaces: '1' });
    for (let number = 1; number <= document.numPages; number++) {
      options.signal?.throwIfAborted();
      const page = await document.getPage(number);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(1700 / base.width, 2400 / base.height) });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      const image = canvas.toBuffer('image/png');
      const { data } = await worker.recognize(image, {}, { text: true, blocks: true });
      const lines = (data.blocks ?? []).flatMap(b => (b.paragraphs ?? []).flatMap(p => p.lines ?? []));
      pages.push({ canvas, width: canvas.width, height: canvas.height, lines, text: data.text, confidence: data.confidence });
      page.cleanup();
      options.onProgress?.({ phase: 'ocr', page: number, pages: document.numPages, progress: 1 });
    }
    const segments = locateScanQuestions(pages);
    if (!segments.length || segments.length > 100) throw Object.assign(new Error('Chưa xác định được ranh giới câu trong bản scan. Hãy dùng bản Word hoặc PDF rõ hơn có nhãn “Câu 1.”.'), { status: 400 });
    const numbering = scanNumberingProblems(pages, segments);
    if (numbering.length) throw Object.assign(new Error(`OCR chưa xác định đủ ranh giới câu: ${numbering.join(', ')}. Hãy dùng bản scan rõ hơn hoặc bản Word; hệ thống không tự gộp hay bỏ câu.`), { status: 400, extra: { code: 'SCAN_BOUNDARIES_INCOMPLETE' } });
    const images = [];
    const questions = segments.map((segment, index) => {
      const refs = [];
      for (let pageIndex = segment.start.page; pageIndex <= segment.end.page; pageIndex++) {
        const page = pages[pageIndex];
        const y = pageIndex === segment.start.page ? segment.start.y : 0;
        const end = pageIndex === segment.end.page ? segment.end.y : page.height;
        const height = Math.min(page.height - y, Math.ceil(end - y));
        if (height < 2) continue;
        const crop = createCanvas(page.width, height);
        crop.getContext('2d').drawImage(page.canvas, 0, y, page.width, height, 0, 0, page.width, height);
        const key = `scan${index + 1}p${pageIndex + 1}`;
        images.push({ key, mime: 'image/png', data: crop.toBuffer('image/png'), cx: 6000000, cy: Math.round(height / page.width * 6000000) });
        refs.push(`[[img:${key}]]`);
      }
      return { ...imageQuestion(segment, refs), ocrText: segment.text.join('\n') };
    });
    if (images.reduce((n, image) => n + image.data.length, 0) > 25 * 1024 * 1024) throw Object.assign(new Error('Ảnh câu hỏi vượt quá 25 MB; hãy chia nhỏ PDF scan.'), { status: 400 });
    return { questions, images, warnings: ['Bản scan được xử lý cục bộ. Công thức và hình giữ trong ảnh gốc; chữ OCR chỉ giúp tìm ranh giới câu, không dùng làm đáp án. Đối chiếu từng câu trước khi lưu.'],
      info: { kind: 'pdf-scan', engine: 'OCR cục bộ + ảnh nguồn', pages: document.numPages, detectedHeadings: pages.flatMap(p => p.lines.filter(l => /^PH/i.test(l.text.trim())).map(l => l.text)), confidence: Math.round(pages.reduce((n, p) => n + p.confidence, 0) / pages.length) } };
  } finally {
    await worker?.terminate();
    await document.destroy();
  }
}
