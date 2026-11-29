// Kiểm tra chất lượng câu hỏi vừa nhập trước khi lưu/duyệt (dùng chung giữa giao diện và kiểm thử).

const UNRESOLVED_IMAGE_RE = /\[hình\]/;
const UNRESOLVED_MATHTYPE_RE = /\[công thức MathType chưa đọc được\]/;

/**
 * Kiểm tra xem câu hỏi còn dấu giữ chỗ hình ảnh/công thức chưa xử lý hay không.
 * @param {Record<string, any>} q
 * @returns {{ image: boolean, mathType: boolean }}
 */
export function hasUnresolvedImportMarkers(q) {
  const joined = [
    q?.stem ?? '',
    ...(Array.isArray(q?.options) ? q.options : []),
    q?.explanation ?? '',
  ].join('\n');
  return {
    image: UNRESOLVED_IMAGE_RE.test(joined),
    mathType: UNRESOLVED_MATHTYPE_RE.test(joined),
  };
}

/**
 * Trả về danh sách lý do ngắn gọn khiến câu hỏi vừa nhập chưa đủ chuẩn lưu/duyệt.
 * Mảng rỗng nghĩa là câu hỏi đã đầy đủ thông tin và đã qua đối chiếu cần thiết.
 * @param {Record<string, any> | null | undefined} q
 * @returns {string[]}
 */
export function importProblems(q) {
  if (!q || typeof q !== 'object') return ['Thiếu dữ liệu câu hỏi'];

  const out = [];
  if (!String(q.stem ?? '').trim()) out.push('Thiếu đề bài');
  if (!q.topic) out.push('Thiếu chuyên đề');

  if (q.type === 'mcq') {
    if (!Array.isArray(q.options) || q.options.length !== 4 || q.options.some((o) => !String(o ?? '').trim())) {
      out.push('Thiếu phương án A–D');
    }
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) {
      out.push('Thiếu đáp án');
    }
  } else if (q.type === 'tf') {
    if (!Array.isArray(q.options) || q.options.length !== 4 || q.options.some((o) => !String(o ?? '').trim())) {
      out.push('Thiếu ý a)–d)');
    }
    if (!Array.isArray(q.answer) || q.answer.length !== 4 || q.answer.some((v) => typeof v !== 'boolean')) {
      out.push('Thiếu đáp án Đ/S');
    }
  } else if (q.type === 'short') {
    if (!String(q.answer ?? '').trim()) {
      out.push('Thiếu đáp án');
    }
  } else {
    out.push('Loại câu không hợp lệ');
  }

  const markers = hasUnresolvedImportMarkers(q);
  if (markers.image) out.push('Còn [hình] chưa thay');
  if (markers.mathType) out.push('Còn công thức MathType lỗi');

  if ((q.ocrText || q.visualMath) && q.sourceReviewed !== true) {
    out.push('Chưa đối chiếu bản gốc');
  }
  if (q.answerConflict && q.answerReviewed !== true) {
    out.push('Chưa xác nhận đáp án mâu thuẫn');
  }

  return out;
}
