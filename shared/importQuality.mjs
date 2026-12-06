/** Shared validation for reviewed imports. No parser metadata is accepted as proof of correctness. */
export function importProblems(q) {
  if (!q || typeof q !== 'object') return ['Thiếu dữ liệu câu hỏi'];
  const problems = [];
  if (!['mcq', 'tf', 'short'].includes(q.type)) problems.push('Loại câu không hợp lệ');
  if (!String(q?.stem ?? '').trim()) problems.push('Thiếu nội dung');
  if (!q?.topic) problems.push('Thiếu chuyên đề');
  if (![1, 2, 3].includes(Number(q?.level))) problems.push('Thiếu mức độ');
  if (q?.type !== 'short' && (!Array.isArray(q?.options) || q.options.length !== 4 || q.options.some(o => !String(o ?? '').trim()))) problems.push('Thiếu phương án');
  if (q?.type === 'mcq' && !(Number.isInteger(q.answer) && q.answer >= 0 && q.answer <= 3)) problems.push('Thiếu đáp án');
  if (q?.type === 'tf' && (!Array.isArray(q.answer) || q.answer.length !== 4 || q.answer.some(v => typeof v !== 'boolean'))) problems.push('Thiếu đáp án');
  if (q?.type === 'short' && (q.answer == null || !String(q.answer).trim())) problems.push('Thiếu đáp án');
  const text = [q?.stem, ...(Array.isArray(q?.options) ? q.options : []), q?.explanation].join('\n');
  if (text.includes('\uFFFD') || (q.type === 'short' && String(q.answer ?? '').includes('\uFFFD'))) problems.push('Còn ký hiệu chưa đọc được');
  if (/\[công thức MathType chưa đọc được\]/.test(text)) problems.push('Còn công thức chưa đọc được');
  if (/\[hình\]/.test(text)) problems.push('Còn hình chưa nhập được');
  if (q?.answerConflict && q?.answerReviewed !== true) problems.push('Đáp án mâu thuẫn cần xác nhận');
  if ((q?.ocrText || q?.visualMath) && q?.sourceReviewed !== true) problems.push('Cần đối chiếu ảnh gốc');
  return problems;
}

/** Match by original part/number first. Never use position to resolve an ambiguous key. */
export function matchImportKey(questions, entries) {
  const matches = entries.map(entry => {
    const compatible = questions.map((q, index) => ({ q, index })).filter(({ q }) => q.type === entry.kind);
    const original = compatible.filter(({ q }) => q.num === entry.num && (!entry.part || q.part === entry.part));
    const candidates = original.length ? original : entry.part ? [] : compatible.filter(({ q, index }) => q.num == null && index + 1 === entry.num);
    return { entry, index: candidates.length === 1 ? candidates[0].index : -1 };
  });
  const counts = new Map();
  for (const m of matches) if (m.index >= 0) counts.set(m.index, (counts.get(m.index) ?? 0) + 1);
  return matches.map(m => ({ ...m, safe: m.index >= 0 && counts.get(m.index) === 1 }));
}
