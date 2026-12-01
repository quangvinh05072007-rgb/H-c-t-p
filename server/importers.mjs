// Nhập Word, PDF có chữ hoặc scan qua OCR cục bộ, Excel/CSV và văn bản.
import { readDocx } from '../shared/docx.mjs';
import { convertOfficePreview } from './metafile.mjs';
import { parseExamText, parseAnswerFileText } from '../shared/parse.mjs';
import { assessQuestion } from '../shared/review.mjs';
import { readXlsx, parseCsv, rowsToQuestions } from '../shared/sheet.mjs';
import { classifyQuestion } from '../shared/classify.mjs';
import { validateMathExpression } from '../shared/math-engine.mjs';

/** Nối các mảnh chữ trên một dòng: chỉ chèn dấu cách khi khoảng hở đủ lớn (PDF từ Word tách từng dấu tiếng Việt thành mảnh riêng). */
function joinRow(items) {
  let out = '';
  let prevEnd = null;
  for (const it of items) {
    if (prevEnd !== null && it.x - prevEnd > 0.18 * it.h && !/^\s/.test(it.s) && !/\s$/.test(out)) out += ' ';
    out += it.s;
    prevEnd = it.x + it.w;
  }
  return out.normalize('NFKC').replace(/\s+/g, ' ').trim();
}

export async function pdfToText(buf, { includeLayout = false, signal } = {}) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: true, disableFontFace: true, verbosity: 0 }).promise;
  if (doc.numPages > 80) { await doc.destroy(); throw Object.assign(new Error('Mỗi file PDF tối đa 80 trang. Hãy chia nhỏ file.'), { status: 400 }); }
  const lines = [];
  const scannedPages = [];
  const imagePages = [];
  const pageTexts = [];
  const layouts = [];
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      signal?.throwIfAborted();
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const rows = new Map();
      const pageLines = [];
      for (const it of content.items) {
        if (!('str' in it)) continue;
        const y = Math.round(it.transform[5] / 3) * 3;
        if (!rows.has(y)) rows.set(y, []);
        rows.get(y).push({ x: it.transform[4], w: it.width ?? 0, h: Math.abs(it.transform[3]) || 10, s: it.str });
      }
      const layout = includeLayout ? page.getViewport({ scale: 1 }) : null;
      const linesWithBounds = [];
      for (const [y, items] of [...rows.entries()].sort((a, b) => b[0] - a[0])) {
        const text = joinRow(items.sort((a, b) => a.x - b.x));
        pageLines.push(text);
        if (!layout) continue;
        const runs = [];
        for (const item of items.filter(item => item.s.trim())) {
          const run = runs.at(-1);
          const previous = run?.at(-1);
          if (previous && item.x - previous.x - previous.w < layout.width * 0.045) run.push(item);
          else runs.push([item]);
        }
        for (const run of runs) {
          const [x0, baseline] = layout.convertToViewportPoint(run[0].x, y);
          const [x1] = layout.convertToViewportPoint(run.at(-1).x + run.at(-1).w, y);
          const y0 = Math.max(0, baseline - Math.max(...run.map(item => item.h)));
          linesWithBounds.push({ text: joinRow(run), bbox: { x0, x1, y0, y1: baseline } });
        }
      }
      const nativeLength = pageLines.join('').replace(/\s/g, '').length;
      // Treat short selectable headers or watermarks as incidental when question anchors are raster.
      const missingAnchors = includeLayout && nativeLength < 120 &&
        !pageLines.some(line => /^\s*(?:câu|cau|bài|bai|question)\s*\d{1,3}\b/iu.test(line));
      if (includeLayout || nativeLength < 20) {
        const ops = await page.getOperatorList();
        const imageOps = [pdfjs.OPS.paintImageXObject, pdfjs.OPS.paintInlineImageXObject, pdfjs.OPS.paintImageMaskXObject, pdfjs.OPS.paintImageXObjectRepeat];
        if (ops.fnArray.some(op => imageOps.includes(op))) {
          imagePages.push(p);
          if (nativeLength < 20 || missingAnchors) scannedPages.push(p);
        }
      }
      if (layout) layouts.push({ width: layout.width, height: layout.height, lines: linesWithBounds });
      lines.push(...pageLines);
      pageTexts.push(pageLines.join('\n'));
    }
    return { text: lines.join('\n'), pages: doc.numPages, scannedPages, imagePages, pageTexts, layouts };
  } finally {
    await doc.destroy();
  }
}

/** Gắn chuyên đề/dạng bài/mức độ và kiểm định biểu thức toán học cho câu chưa có, giữ lại độ tin cậy để giáo viên xem. */
export function tagDrafts(questions, kind = null) {
  return questions.map((q) => {
    const c = classifyQuestion(q.ocrText ? { ...q, stem: q.ocrText } : q);
    let mathValid = true;
    let mathError = null;
    if (q.type === 'short' && q.answer !== null && q.answer !== undefined && String(q.answer).trim()) {
      const firstAns = String(q.answer).split(';')[0].trim();
      const v = validateMathExpression(firstAns);
      mathValid = v.valid;
      mathError = v.error ?? null;
    }
    const tagged = {
      ...q,
      topic: q.topic ?? c.topic,
      form: q.form ?? c.form ?? null,
      formConfidence: q.form ? 1 : (c.formConfidence ?? 0),
      level: q.level ?? c.level,
      tagConfidence: q.topic ? 1 : c.confidence,
      topicAlternatives: c.alternatives,
      mathValid,
      ...(mathError ? { mathError } : {}),
    };
    return { ...tagged, suspicion: assessQuestion(tagged, { kind }) };
  });
}

/** Chữ của file đáp án riêng (Word, PDF, Excel/CSV, txt) để đọc bảng đáp án. */
export async function answerFileToText(name, buf) {
  const ext = (name.match(/\.([a-z0-9]+)$/i)?.[1] ?? '').toLowerCase();
  if (ext === 'docx') return (await readDocx(buf)).text;
  if (ext === 'pdf') return (await pdfToText(buf)).text;
  if (ext === 'xlsx') return (await readXlsx(buf)).map((r) => r.join(' | ')).join('\n');
  if (ext === 'csv') return parseCsv(buf.toString('utf8')).map((r) => r.join(' | ')).join('\n');
  if (ext === 'txt' || ext === 'md') return buf.toString('utf8');
  throw Object.assign(new Error(`File đáp án .${ext} chưa hỗ trợ. Dùng .docx, .pdf, .xlsx, .csv hoặc .txt.`), { status: 400 });
}

export function answerEntriesFromText(text) {
  return parseAnswerFileText(text);
}

/**
 * Nhập một file (Word, PDF có chữ, Excel, CSV, văn bản). Không gọi LLM. Trả về { questions, warnings, info, images }.
 */
export async function importFile(name, buf, options = {}) {
  options ??= {};
  try {
    return await parseImportFile(name, buf, options);
  } catch (error) {
    if (error.status || options.signal?.aborted) throw error;
    throw Object.assign(new Error('Không đọc được file đề. File có thể hỏng hoặc không đúng định dạng; hãy lưu lại rồi tải lên.'), { status: 400, cause: error });
  }
}

async function parseImportFile(name, buf, options = {}) {
  const ext = (name.match(/\.([a-z0-9]+)$/i)?.[1] ?? '').toLowerCase();
  const info = { file: name, kind: ext };
  let parsed;

  if (ext === 'docx') {
    const { text, stats, images: pics } = await readDocx(buf, { convertImage: convertOfficePreview });
    Object.assign(info, stats, { engine: 'Word OMML' });
    parsed = parseExamText(text);
    parsed.images = pics;
    const equations = pics.filter(image => image.equation).map(image => `[[img:${image.key}]]`);
    for (const question of parsed.questions) {
      const content = [question.stem, ...(question.options ?? []), question.explanation].join(' ');
      if (equations.some(marker => content.includes(marker))) question.visualMath = true;
    }
    if (stats.importedImages) parsed.warnings.push(`Đã nhập ${stats.importedImages} hình vào câu hỏi. Kiểm tra hình nằm đúng câu.`);
    if (stats.skippedImages + stats.unreadableImages) parsed.warnings.push(`${stats.skippedImages + stats.unreadableImages} hình/biểu đồ chưa nhập được (định dạng EMF/WMF, biểu đồ hoặc hình vẽ của Word, hoặc quá lớn) — câu đó được đánh dấu [hình]; hãy chụp hình rồi bổ sung.`);
    if (stats.unknownMath?.length) parsed.warnings.push(`Công thức dùng cấu trúc chưa hỗ trợ (${stats.unknownMath.join(', ')}) — nội dung bên trong vẫn được đọc nhưng hình dạng có thể sai. Kiểm tra các câu có công thức.`);
    if (stats.preservedEquations) parsed.warnings.push(`Đã giữ ${stats.preservedEquations} công thức MathType dưới dạng ảnh. Đối chiếu với file gốc; muốn sửa công thức, chuyển sang Office Math trong Word.`);
    if (stats.oleEquations > stats.preservedEquations) parsed.warnings.push(`${stats.oleEquations - stats.preservedEquations} công thức MathType chưa đọc được. Trong Word, dùng MathType → Convert Equations sang Office Math rồi nhập lại.`);
    if (stats.convertedMetafiles) parsed.warnings.push(`Đã chuyển ${stats.convertedMetafiles} hình/công thức WMF/EMF sang PNG.`);
  } else if (ext === 'doc') {
    throw Object.assign(new Error('File .doc (Word 97–2003) chưa hỗ trợ. Mở bằng Word và lưu thành .docx rồi nhập lại.'), { status: 400 });
  } else if (ext === 'pdf') {
    const { text, pages, scannedPages, imagePages, layouts } = await pdfToText(buf, { includeLayout: options.pdfImages, signal: options.signal });
    info.pages = pages;
    if (options.pdfImages) {
      const { importPdfQuestionImages } = await import('./scan-import.mjs');
      const result = await importPdfQuestionImages(buf, layouts, scannedPages, { ...options, imagePages });
      return { ...result, questions: tagDrafts(result.questions, 'pdf-scan') };
    }
    if (scannedPages.length || text.replace(/\s/g, '').length < 20) {
      if (options.scanOcr) {
        const { importScannedPdf } = await import('./scan-import.mjs');
        const scan = await importScannedPdf(buf, options);
        return { ...scan, questions: tagDrafts(scan.questions, 'pdf-scan') };
      }
      const pagesLabel = scannedPages.length ? ` (trang ${scannedPages.join(', ')})` : '';
      throw Object.assign(
        new Error(`PDF là bản scan${pagesLabel}, không có lớp chữ. App không tự đọc ảnh: hãy chuyển đề sang Word (.docx) hoặc gói nhập chuẩn (.json/.zip) rồi nhập lại.`),
        { status: 400, extra: { code: 'PDF_SCAN_REQUIRES_OCR' } },
      );
    }
    parsed = parseExamText(text);
    info.engine = 'PDF Text';
    parsed.warnings.push('PDF văn bản đã được tách câu. Hãy rà soát lại các phân số hoặc ký hiệu đặc biệt trước khi duyệt.');
  } else if (ext === 'xlsx') {
    parsed = rowsToQuestions(await readXlsx(buf));
    info.engine = 'Excel (.xlsx)';
  } else if (ext === 'csv') {
    parsed = rowsToQuestions(parseCsv(buf.toString('utf8')));
    info.engine = 'CSV';
  } else if (ext === 'txt' || ext === 'md' || ext === 'tex') {
    parsed = parseExamText(buf.toString('utf8'));
    info.engine = 'Văn bản / LaTeX';
  } else if (ext === 'json' || ext === 'zip') {
    throw Object.assign(new Error('Đây là gói nhập chuẩn: hãy dùng khung "Gói nhập chuẩn" ở đầu trang Nhập đề.'), { status: 400 });
  } else if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) {
    throw Object.assign(new Error('App không tự đọc đề từ ảnh. Hãy chuyển đề sang Word (.docx) hoặc gói nhập chuẩn (.json/.zip) rồi nhập lại.'), { status: 400 });
  } else {
    throw Object.assign(new Error(`Chưa hỗ trợ file .${ext}. Dùng .docx, .pdf có chữ, .xlsx, .csv, .txt hoặc gói nhập .json/.zip.`), { status: 400 });
  }
  return { questions: tagDrafts(parsed.questions, ext), warnings: parsed.warnings, info, images: parsed.images ?? [] };
}

export function importText(text) {
  const parsed = parseExamText(text);
  return { questions: tagDrafts(parsed.questions), warnings: parsed.warnings, info: { kind: 'text', engine: 'Văn bản / LaTeX' } };
}
