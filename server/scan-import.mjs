import { createRequire } from 'node:module';
import { dirname, join, sep } from 'node:path';
import { parseAnswerLine, resolveAnswers } from '../shared/parse.mjs';
const require = createRequire(import.meta.url);

const plain = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toUpperCase();
const questionLabel = /^(?:CAU|GAU|CAN|BAI|QUESTION)\s*(\d{1,3}|I|L)\s*(?:[.:),]|\(\d[\d.,]*\s*(?:D|DIEM)\))/;
const inlineAnswer = /^\s*(?:Đáp\s*án|Đáp\s*số|Answer)\s*[:.]\s*(.+)$/iu;
const solutionLabel = /^\s*(?:Lời\s*giải|Hướng\s*dẫn\s*giải|Giải\s*chi\s*tiết|Solution)(?:\s*[:.]\s*|\s*$)(.*)$/iu;

function readingRegions(layouts) {
  return layouts.flatMap(({ width, height, lines }, page) => {
    const anchors = lines.filter(line => questionLabel.test(plain(line.text).trim()));
    const left = anchors.filter(line => line.bbox.x0 < width * .33);
    const right = anchors.filter(line => line.bbox.x0 >= width * .44 && line.bbox.x0 <= width * .72);
    if (!left.length || !right.length) return [{ page, width, height, lines, left: 0, right: width, top: 0 }];
    const split = Math.min(...right.map(line => line.bbox.x0)) - width * .025;
    // Spanning headings or passages divide the page into successive reading bands.
    const spanning = lines.filter(({ bbox }) => bbox.x0 < split && bbox.x1 > split);
    const regions = [];
    const addBand = (top, bottom) => {
      const band = lines.filter(({ bbox }) => bbox.y0 >= top && bbox.y0 < bottom && !(bbox.x0 < split && bbox.x1 > split));
      for (const [side, start, end] of [['left', 0, split], ['right', split, width]]) {
        const content = band.filter(({ bbox }) => side === 'left' ? bbox.x0 < split : bbox.x0 >= split);
        if (content.length) regions.push({ page, width, height: bottom, lines: content, left: start, right: end, top });
      }
    };
    let top = 0;
    for (const line of spanning.sort((a, b) => a.bbox.y0 - b.bbox.y0)) {
      const { y0, y1 } = line.bbox;
      if (y0 < top) {
        const previous = regions.at(-1);
        if (previous?.left === 0 && previous.right === width) {
          previous.lines.push(line);
          previous.height = top = Math.max(top, y1 + 2);
        }
        continue;
      }
      addBand(top, y0);
      top = Math.min(height, y1 + 2);
      regions.push({ page, width, height: top, lines: [line], left: 0, right: width, top: y0 });
    }
    addBand(top, height);
    return regions;
  });
}

function sharedRange(lines, index) {
  const first = plain(lines[index].text).trim();
  if (!/^(?:READ|MARK|CHOOSE|COMPLETE|DOC|DUA|SU DUNG|CHO)\b/.test(first)) return null;
  const text = lines.slice(index, index + 3).map(line => plain(line.text).trim()).join(' ');
  const match = text.match(/(?:QUESTIONS?\s+(?:FROM\s+)?|FROM\s+QUESTION\s+|TU\s+CAU\s+)(\d{1,3})\s*(?:TO|DEN|[-–])\s*(?:(?:QUESTION|CAU)\s+)?(\d{1,3})\b/);
  if (!match || Number(match[1]) >= Number(match[2])) return null;
  return { first: Number(match[1]), last: Number(match[2]) };
}

/** OCR is used only to locate boundaries. The question itself remains a source image. */
export function locateScanQuestions(pages) {
  const questions = [];
  let part = null, sectionType = 'mcq', essay = false, current = null, stopped = false;
  let passage = null;
  const close = (page, y) => { if (current) { current.end ??= { page, y }; questions.push(current); current = null; } };
  pages.forEach((page, index) => {
    if (stopped) return;
    const lines = [...page.lines].sort((a, b) => a.bbox.y0 - b.bbox.y0 || (a.bbox.x0 ?? 0) - (b.bbox.x0 ?? 0));
    for (const [lineIndex, line] of lines.entries()) {
      const text = plain(line.text).trim();
      if (/^(?:[-–\s]*HET(?:\s*[-–.]+)?$|(?:BANG\s+)?DAP\s*AN(?:\s+THAM KHAO)?\s*[:.]?$|BANG\s+DAP\s*AN\b)/.test(text)) { close(index, line.bbox.y0 - 8); stopped = true; break; }
      const section = text.match(/^PHAN\s+(III|II|I|[123])\b/);
      if (section) {
        close(index, line.bbox.y0 - 8);
        passage = null;
        const detected = ({ 1: 'I', 2: 'II', 3: 'III' })[section[1]] ?? section[1];
        // In THPT 2025 papers OCR often merges the final two strokes of III.
        part = detected === 'II' && part === 'II' && /DEN\s+C[AU][UN]\s+6\b/.test(text) ? 'III' : detected;
        essay = /\bTU\s+LUAN\b/.test(text);
        sectionType = essay || part === 'III' ? 'short' : part === 'II' ? 'tf' : 'mcq';
        continue;
      }
      const range = sharedRange(lines, lineIndex);
      if (range && (!passage || range.first !== passage.first || range.last !== passage.last)) {
        close(index, line.bbox.y0 - 10);
        passage = { ...range, start: { page: index, y: Math.max(0, line.bbox.y0 - 8) } };
        continue;
      }
      const question = text.match(questionLabel);
      if (question) {
        close(index, line.bbox.y0 - 2);
        const num = /^[IL]$/.test(question[1]) ? 1 : Number(question[1]);
        if (passage && (num < passage.first || num > passage.last)) passage = null;
        if (passage && !passage.end) passage.end = { page: index, y: line.bbox.y0 - 10 };
        current = { num, part, type: sectionType, essay, passage,
          start: { page: index, y: Math.max(0, line.bbox.y0 - 8) }, text: [], answerCands: [], explanation: [] };
      }
      if (!current) continue;
      const answer = line.text.match(inlineAnswer);
      const solution = line.text.match(solutionLabel);
      // ASCII equivalents are common in OCR; reserve them for hiding content, not grading.
      if (answer || solution || /^(?:DAP\s*(?:AN|SO)|LOI\s*GIAI|HUONG\s*DAN\s*GIAI)\s*(?:[:.]|$)/.test(text)) {
        current.end ??= { page: index, y: line.bbox.y0 - 6 };
        if (answer && !line.ocr) {
          const value = parseAnswerLine(current.type, answer[1]);
          if (value != null) current.answerCands.push({ src: 'line', value });
        }
        if (solution) {
          current.inSolution = true;
          if (!line.ocr && solution[1]) current.explanation.push(solution[1]);
        }
      } else if (!current.end) current.text.push(line.text);
      else if (current.inSolution && !line.ocr) current.explanation.push(line.text);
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
    answer: null, answerCands: segment.answerCands, explanation: segment.explanation.join('\n'), warnings: [segment.essay
      ? 'Câu tự luận được giữ dưới dạng ảnh. Kiểm tra loại câu trước khi cài đáp án chấm tự động.'
      : 'Kiểm tra ảnh cắt, loại câu và nhập đáp án trước khi lưu. Kiểm tra cả đáp án, tô màu hoặc khoanh sẵn còn nằm trong ảnh.'] };
}

export async function importPdfQuestionImages(bytes, layouts, scannedPages, options = {}) {
  const { createCanvas } = await import('@napi-rs/canvas');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const standardFontDataUrl = join(dirname(require.resolve('pdfjs-dist/package.json')), 'standard_fonts') + sep;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, standardFontDataUrl, verbosity: 0 }).promise;
  let worker;
  let renderedPage = -1;
  let canvas;
  const images = [];
  let totalBytes = 0;

  async function render(index) {
    if (renderedPage === index) return canvas;
    options.signal?.throwIfAborted();
    const page = await pdf.getPage(index + 1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(1700 / base.width, 2400 / base.height) });
    canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    page.cleanup();
    renderedPage = index;
    return canvas;
  }

  try {
    const pages = layouts ?? Array.from({ length: pdf.numPages }, () => null);
    const needsOcr = (scannedPages ?? pages.map((_, index) => index + 1)).slice();
    async function recognize(numbers) {
      if (!numbers.length) return;
      if (!worker) {
        const { createWorker } = await import('tesseract.js');
        const language = require('@tesseract.js-data/vie');
        worker = await createWorker('vie', 1, { langPath: language.langPath, gzip: true, cacheMethod: 'none' });
        await worker.setParameters({ tessedit_pageseg_mode: '3', preserve_interword_spaces: '1' });
      }
      for (const number of numbers) {
        options.onProgress?.({ phase: 'ocr', page: number, pages: pdf.numPages });
        const image = await render(number - 1);
        const { data } = await worker.recognize(image.toBuffer('image/png'), {}, { text: true, blocks: true });
        const source = pages[number - 1];
        const nativeLines = (source?.lines ?? []).map(line => ({
          ...line,
          bbox: { x0: line.bbox.x0 * image.width / source.width, x1: line.bbox.x1 * image.width / source.width,
            y0: line.bbox.y0 * image.height / source.height, y1: line.bbox.y1 * image.height / source.height },
        }));
        const ocrLines = (data.blocks ?? []).flatMap(block => (block.paragraphs ?? []).flatMap(paragraph => paragraph.lines ?? []))
          .filter(line => !nativeLines.some(native => line.bbox.x0 < native.bbox.x1 && line.bbox.x1 > native.bbox.x0 &&
            line.bbox.y0 < native.bbox.y1 && line.bbox.y1 > native.bbox.y0))
          .map(line => ({ ...line, ocr: true }));
        pages[number - 1] = { width: image.width, height: image.height, lines: [...nativeLines, ...ocrLines], confidence: data.confidence };
      }
    }

    if (needsOcr.length > 8) throw Object.assign(new Error('Mỗi lần đọc tối đa 8 trang cần OCR. Hãy chia file rồi nhập tiếp.'), { status: 400 });
    await recognize(needsOcr);
    let regions = readingRegions(pages);
    let segments = locateScanQuestions(regions);
    const fallback = (options.imagePages ?? []).filter(number => !needsOcr.includes(number));
    if ((!segments.length || scanNumberingProblems(regions, segments).length) && fallback.length && fallback.length + needsOcr.length <= 8) {
      await recognize(fallback);
      needsOcr.push(...fallback);
      regions = readingRegions(pages);
      segments = locateScanQuestions(regions);
    }
    if (!segments.length || segments.length > 100) {
      throw Object.assign(new Error('Chưa xác định đủ ranh giới câu. Kiểm tra số câu và nhãn “Câu 1.” trong PDF.'), { status: 400 });
    }
    const numbering = scanNumberingProblems(regions, segments);
    if (numbering.length) throw Object.assign(new Error('Chưa xác định đủ ranh giới câu: ' + numbering.join(', ') + '.'), { status: 400, extra: { code: 'SCAN_BOUNDARIES_INCOMPLETE' } });

    async function cropRange({ start, end }) {
      const refs = [];
      for (let index = start.page; index <= end.page; index++) {
        options.signal?.throwIfAborted();
        const region = regions[index];
        const first = Math.max(region.top, index === start.page ? start.y : region.top);
        const last = Math.min(region.height, index === end.page ? end.y : region.height);
        if (last <= first) continue;
        const source = await render(region.page);
        const scaleX = source.width / pages[region.page].width;
        const scaleY = source.height / pages[region.page].height;
        const x = Math.floor(region.left * scaleX);
        const y = Math.floor(first * scaleY);
        const width = Math.min(source.width, Math.ceil(region.right * scaleX)) - x;
        const height = Math.min(source.height, Math.ceil(last * scaleY)) - y;
        if (height < 2 || width < 2) continue;
        const crop = createCanvas(width, height);
        crop.getContext('2d').drawImage(source, x, y, width, height, 0, 0, width, height);
        const data = crop.toBuffer('image/png');
        totalBytes += data.length;
        if (data.length > 5 * 1024 * 1024 || totalBytes > 25 * 1024 * 1024) {
          throw Object.assign(new Error('Ảnh câu hỏi vượt giới hạn dung lượng. Hãy chia nhỏ PDF.'), { status: 400 });
        }
        const key = 'scan' + (images.length + 1);
        images.push({ key, mime: 'image/png', data, cx: 6000000, cy: Math.round(height / width * 6000000) });
        refs.push('[[img:' + key + ']]');
        options.onProgress?.({ phase: 'crop', page: region.page + 1, pages: pdf.numPages });
      }
      return refs;
    }

    const questions = [];
    const passages = new Map();
    const ocrIndexes = new Set(needsOcr.map(number => number - 1));
    for (const segment of segments) {
      if (segment.passage && !passages.has(segment.passage)) {
        const refs = await cropRange(segment.passage);
        if (!refs.length) throw Object.assign(new Error('Không cắt được đoạn dùng chung trước câu ' + segment.num + '.'), { status: 400 });
        passages.set(segment.passage, refs);
      }
      const refs = await cropRange(segment);
      if (!refs.length) throw Object.assign(new Error('Không cắt được ảnh câu ' + segment.num + '.'), { status: 400 });
      const sourcePage = regions[segment.start.page].page + 1;
      const shared = passages.get(segment.passage) ?? [];
      const question = imageQuestion(segment, [...shared, ...refs]);
      if (shared.length) question.sharedStem = shared.join('\n');
      question.sourcePage = sourcePage;
      if (regions.slice(segment.start.page, segment.end.page + 1).some(region => ocrIndexes.has(region.page))) question.ocrText = segment.text.join('\n');
      questions.push(question);
    }

    resolveAnswers(questions);
    const warnings = ['Kiểm tra vùng cắt và xác nhận đáp án trước khi lưu.'];
    const withHiddenNotes = segments.filter(segment => segment.end && (segment.answerCands.length || segment.inSolution)).length;
    if (withHiddenNotes) warnings.push('Đã tách dòng đáp án hoặc lời giải có nhãn khỏi ảnh của ' + withHiddenNotes + ' câu. Kiểm tra lại nếu đề có đáp án in ngay trong phần câu hỏi.');
    if (needsOcr.length) warnings.push('Đã dùng OCR tìm ranh giới câu ở ' + needsOcr.length + ' trang scan.');
    if (passages.size) warnings.push('Đã ghép ' + passages.size + ' đoạn hoặc hướng dẫn dùng chung vào các câu thuộc phạm vi tương ứng.');
    if (segments.some(segment => segment.essay)) warnings.push('Đề có phần tự luận. Ảnh vẫn giữ nội dung gốc, nhưng hệ thống hiện chỉ chấm tự động trắc nghiệm, đúng/sai và trả lời ngắn.');
    const info = { kind: 'pdf-scan', engine: needsOcr.length ? 'OCR cục bộ + ảnh nguồn' : 'Ảnh cắt từ PDF', pages: pdf.numPages,
      scannedPages: needsOcr, sharedPassages: passages.size };
    return { questions, images, warnings, info };
  } finally {
    await worker?.terminate();
    await pdf.destroy();
  }
}

export function importScannedPdf(bytes, options = {}) {
  return importPdfQuestionImages(bytes, null, null, options);
}
