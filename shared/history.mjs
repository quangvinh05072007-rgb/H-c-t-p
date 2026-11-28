// Logic thuần cho module Lịch sử bài làm (phân loại, thời lượng, lọc thời gian, sắp xếp, phân trang).
// Dùng chung giữa backend và unit test — không phụ thuộc CSDL hay DOM.
import { vnDay, addDays } from './spaced.mjs';

export const HISTORY_CATEGORIES = ['all', 'topic', 'exam', 'class'];

export const HISTORY_CATEGORY_LABEL = {
  topic: 'Chuyên đề',
  exam: 'Luyện đề',
  class: 'Bài trên lớp',
  other: 'Luyện tập',
};

/** Chuẩn hóa chuỗi tiếng Việt không dấu, chữ thường để tìm kiếm nhanh & chính xác. */
export function normalizeViText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchesHistorySearch(fields, query) {
  const q = normalizeViText(query);
  if (!q) return true;
  const hay = normalizeViText(Array.isArray(fields) ? fields.filter(Boolean).join(' ') : fields);
  const tokens = q.split(' ').filter(Boolean);
  return tokens.every((tok) => hay.includes(tok));
}

/**
 * Phân loại bài làm dựa trên trường cấu trúc của hệ thống trước (kind, assignment_id, exam_id, mode),
 * bảo toàn các bài làm cũ từ chức năng đã loại bỏ dưới nhóm 'other' (vẫn hiện ở bộ lọc Tất cả).
 */
export function classifyAttempt(att) {
  if (!att) return 'other';
  if (att.kind === 'assignment' || att.assignment_id != null) {
    return 'class';
  }
  const mode = String(att.mode ?? '').toLowerCase();
  if (att.exam_id != null || mode === 'mock' || mode === 'timed') {
    return 'exam';
  }
  if (mode === 'topic' || mode === 'form' || mode === 'weak') {
    return 'topic';
  }
  const titleNorm = normalizeViText(att.title);
  // Các bài làm từ tính năng cũ đã loại bỏ (Luyện nhanh / Sổ lỗi sai / Ôn câu sai) -> giữ nguyên ở 'other' (hiện trong 'Tất cả')
  if (
    mode === 'speed_drill' ||
    mode === 'review' ||
    titleNorm.includes('loi sai') ||
    titleNorm.includes('on lai cau') ||
    titleNorm.includes('phan xa toc do') ||
    titleNorm.includes('luyen nhanh')
  ) {
    return 'other';
  }
  // Bài luyện theo chuyên đề hoặc dạng toán
  if (
    titleNorm.startsWith('luyen:') ||
    titleNorm.startsWith('luyen dang:') ||
    titleNorm.includes('chuyen de') ||
    titleNorm.includes('dang bai') ||
    titleNorm.includes('dang toan')
  ) {
    return 'topic';
  }
  // Đề thi thử / đề kiểm tra tự luyện không gắn exam_id (dữ liệu cũ)
  if (
    titleNorm.includes('thi thu') ||
    titleNorm.startsWith('de ') ||
    titleNorm.includes('kiem tra') ||
    titleNorm.includes('khao sat')
  ) {
    return 'exam';
  }
  return 'topic';
}

/**
 * Tính thời lượng thực tế (phút) từ dữ liệu thật:
 * 1) Tổng giây ghi nhận trong times_json nếu hợp lệ (> 0) và khoảng started_at..submitted_at bất thường (> 6 giờ).
 * 2) Khoảng thời gian thực tế submitted_at - started_at (nếu hợp lệ trong 1s..6h).
 * 3) Fallback sang tổng giây trong times_json (nếu có).
 * 4) Fallback sang duration_min của đề/bài giao chỉ khi không có thời gian làm bài thực tế.
 */
export function computeAttemptDurationMin(att) {
  const started = Number(att?.started_at ?? 0);
  const submitted = Number(att?.submitted_at ?? 0);
  let timesSec = 0;
  const timesObj = typeof att?.times === 'object' && att.times !== null
    ? att.times
    : (() => {
        if (typeof att?.times_json !== 'string' || !att.times_json) return null;
        try {
          return JSON.parse(att.times_json);
        } catch {
          return null;
        }
      })();
  if (timesObj && typeof timesObj === 'object') {
    for (const v of Object.values(timesObj)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0 && n < 21600) timesSec += n;
    }
  }

  const MAX_REALISTIC_MS = 6 * 3600 * 1000;
  if (started > 0 && submitted > started) {
    const diffMs = submitted - started;
    if (diffMs <= MAX_REALISTIC_MS) {
      return Math.max(1, Math.round(diffMs / 60000));
    }
    if (timesSec > 0) {
      return Math.max(1, Math.round(timesSec / 60));
    }
  }
  if (timesSec > 0) {
    return Math.max(1, Math.round(timesSec / 60));
  }
  const fallbackMin = Number(att?.duration_min ?? 0);
  if (Number.isFinite(fallbackMin) && fallbackMin > 0) {
    return Math.round(fallbackMin);
  }
  return null;
}

/** Xác định trạng thái hiển thị điểm trung thực — không coi bài chưa công bố / chờ chấm là 0 điểm. */
export function resolveScoreState(att, scoreVisible) {
  const status = String(att?.status ?? '');
  if (status === 'cancelled' || status === 'void') {
    return { scoreState: 'cancelled', score10: null };
  }
  if (!scoreVisible) {
    return { scoreState: 'unreleased', score10: null };
  }
  if (att?.score10 === null || att?.score10 === undefined || Number.isNaN(Number(att.score10))) {
    return { scoreState: 'pending', score10: null };
  }
  return { scoreState: 'published', score10: Number(att.score10) };
}

/**
 * Kiểm tra timestamp bài làm có nằm trong khoảng thời gian theo múi giờ Việt Nam (Asia/Ho_Chi_Minh).
 * @param {number} atMs
 * @param {string} range
 * @param {{ from?: string, to?: string, nowMs?: number }} [opts]
 */
export function matchesTimeRange(atMs, range, opts = {}) {
  const { from, to, nowMs = Date.now() } = opts;
  if (!range || range === 'all') return true;
  if (!Number.isFinite(atMs) || atMs <= 0) return false;
  const itemDay = vnDay(atMs);
  const today = vnDay(nowMs);
  if (range === '7d') {
    return itemDay >= addDays(today, -6) && itemDay <= today;
  }
  if (range === '30d') {
    return itemDay >= addDays(today, -29) && itemDay <= today;
  }
  if (range === 'this_month') {
    return itemDay.slice(0, 7) === today.slice(0, 7);
  }
  if (range === 'custom') {
    const validFrom = typeof from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : null;
    const validTo = typeof to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : null;
    if (validFrom && itemDay < validFrom) return false;
    if (validTo && itemDay > validTo) return false;
    return true;
  }
  return true;
}

/**
 * Sắp xếp lịch sử theo timestamp thực tế hoặc điểm thực tế.
 * Các bài chưa có điểm (null / chưa công bố / chờ chấm) luôn đặt cuối danh sách khi sắp xếp theo điểm,
 * tuyệt đối không coi là 0 điểm.
 */
export function sortHistoryItems(items, sort = 'newest') {
  const list = items.slice();
  if (sort === 'oldest') {
    return list.sort((a, b) => (a.at - b.at) || (a.id - b.id));
  }
  if (sort === 'score_desc') {
    return list.sort((a, b) => {
      const aHas = a.scoreState === 'published' && a.score10 !== null;
      const bHas = b.scoreState === 'published' && b.score10 !== null;
      if (aHas !== bHas) return aHas ? -1 : 1;
      if (aHas && bHas && b.score10 !== a.score10) return b.score10 - a.score10;
      return (b.at - a.at) || (b.id - a.id);
    });
  }
  if (sort === 'score_asc') {
    return list.sort((a, b) => {
      const aHas = a.scoreState === 'published' && a.score10 !== null;
      const bHas = b.scoreState === 'published' && b.score10 !== null;
      if (aHas !== bHas) return aHas ? -1 : 1;
      if (aHas && bHas && a.score10 !== b.score10) return a.score10 - b.score10;
      return (b.at - a.at) || (b.id - a.id);
    });
  }
  // Mặc định: mới nhất trước
  return list.sort((a, b) => (b.at - a.at) || (b.id - a.id));
}

/** Phân trang an toàn, luôn kẹp page trong [1, totalPages]. */
export function paginateHistory(items, page = 1, pageSize = 15) {
  const size = Math.min(50, Math.max(5, Math.floor(Number(pageSize) || 15)));
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / size));
  const safePage = Math.min(totalPages, Math.max(1, Math.floor(Number(page) || 1)));
  const start = (safePage - 1) * size;
  const pageItems = items.slice(start, start + size);
  return {
    items: pageItems,
    total,
    page: safePage,
    pageSize: size,
    totalPages,
    fromIndex: total === 0 ? 0 : start + 1,
    toIndex: total === 0 ? 0 : Math.min(total, start + pageItems.length),
  };
}
