// Pure UI helpers & types for Premium History (PA03)

export type HistoryCategory = 'all' | 'topic' | 'exam' | 'class';
export type HistoryItemCategory = 'topic' | 'exam' | 'class' | 'other';
export type HistoryTimeRange = 'all' | '7d' | '30d' | 'this_month' | 'custom';
export type HistorySort = 'newest' | 'oldest' | 'score_desc' | 'score_asc';
export type ScoreState = 'published' | 'unreleased' | 'pending' | 'cancelled';

export interface HistoryItem {
  id: number;
  title: string;
  category: HistoryItemCategory;
  categoryLabel: string;
  className: string | null;
  at: number;
  durationMin: number | null;
  status: string;
  score10: number | null;
  scoreState: ScoreState;
  canDownloadPdf: boolean;
  canRetake: boolean;
  variantCode: string | null;
  questions: number;
}

export interface HistoryResponse {
  items: HistoryItem[];
  total: number;
  totalAll: number;
  page: number;
  pageSize: number;
  totalPages: number;
  fromIndex: number;
  toIndex: number;
  counts: {
    all: number;
    topic: number;
    exam: number;
    class: number;
  };
  appealsOpen: number;
}

export interface HistoryFilterState {
  category: HistoryCategory;
  q: string;
  range: HistoryTimeRange;
  from: string;
  to: string;
  sort: HistorySort;
  page: number;
}

export const DEFAULT_HISTORY_STATE: HistoryFilterState = {
  category: 'all',
  q: '',
  range: 'all',
  from: '',
  to: '',
  sort: 'newest',
  page: 1,
};

export const HISTORY_CATEGORY_TABS: { key: HistoryCategory; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'topic', label: 'Chuyên đề' },
  { key: 'exam', label: 'Luyện đề' },
  { key: 'class', label: 'Bài trên lớp' },
];

export const HISTORY_TIME_OPTIONS: { value: HistoryTimeRange; label: string }[] = [
  { value: 'all', label: 'Tất cả thời gian' },
  { value: '7d', label: '7 ngày gần đây' },
  { value: '30d', label: '30 ngày gần đây' },
  { value: 'this_month', label: 'Tháng này' },
  { value: 'custom', label: 'Khoảng thời gian tùy chọn' },
];

export const HISTORY_SORT_OPTIONS: { value: HistorySort; label: string }[] = [
  { value: 'newest', label: 'Mới nhất' },
  { value: 'oldest', label: 'Cũ nhất' },
  { value: 'score_desc', label: 'Điểm cao nhất' },
  { value: 'score_asc', label: 'Điểm thấp nhất' },
];

export const SCORE_STATE_LABEL: Record<Exclude<ScoreState, 'published'>, string> = {
  unreleased: 'Chưa công bố',
  pending: 'Chờ chấm',
  cancelled: 'Đã hủy',
};

const STORAGE_KEY = 'smartexam_history_state_v1';

export function loadHistoryState(): HistoryFilterState {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_HISTORY_STATE };
    const parsed = JSON.parse(raw);
    const category: HistoryCategory = ['all', 'topic', 'exam', 'class'].includes(parsed.category)
      ? parsed.category
      : 'all';
    const range: HistoryTimeRange = ['all', '7d', '30d', 'this_month', 'custom'].includes(parsed.range)
      ? parsed.range
      : 'all';
    const sort: HistorySort = ['newest', 'oldest', 'score_desc', 'score_asc'].includes(parsed.sort)
      ? parsed.sort
      : 'newest';
    const page = Number.isInteger(parsed.page) && parsed.page >= 1 ? parsed.page : 1;
    return {
      category,
      q: typeof parsed.q === 'string' ? parsed.q : '',
      range,
      from: typeof parsed.from === 'string' ? parsed.from : '',
      to: typeof parsed.to === 'string' ? parsed.to : '',
      sort,
      page,
    };
  } catch {
    return { ...DEFAULT_HISTORY_STATE };
  }
}

export function saveHistoryState(state: HistoryFilterState): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

export function hasActiveHistoryFilter(state: HistoryFilterState): boolean {
  return state.category !== 'all' || state.q.trim().length > 0 || state.range !== 'all';
}

/** Format timestamp to DD/MM/YYYY in Vietnam timezone (Asia/Ho_Chi_Minh). */
export function formatHistoryDate(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(new Date(ms));
  const getPart = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${getPart('day')}/${getPart('month')}/${getPart('year')}`;
}

/** Format timestamp to HH:mm in Vietnam timezone (Asia/Ho_Chi_Minh). */
export function formatHistoryTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(ms));
}

export function formatHistoryDuration(durationMin: number | null | undefined): string | null {
  if (durationMin === null || durationMin === undefined || !Number.isFinite(durationMin) || durationMin <= 0) {
    return null;
  }
  return `${Math.round(durationMin)} phút`;
}

/** Build compact pagination tokens (page numbers + ellipsis) for clean pagination controls. */
export function buildPaginationPages(current: number, totalPages: number): (number | 'ellipsis')[] {
  if (totalPages <= 1) return [1];
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: (number | 'ellipsis')[] = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(totalPages - 1, current + 1);
  if (left > 2) pages.push('ellipsis');
  for (let p = left; p <= right; p++) pages.push(p);
  if (right < totalPages - 1) pages.push('ellipsis');
  pages.push(totalPages);
  return pages;
}

export function buildHistoryQueryString(state: HistoryFilterState, pageSize = 15): string {
  const params = new URLSearchParams();
  if (state.category !== 'all') params.set('category', state.category);
  if (state.q.trim()) params.set('q', state.q.trim());
  if (state.range !== 'all') params.set('range', state.range);
  if (state.range === 'custom') {
    if (state.from) params.set('from', state.from);
    if (state.to) params.set('to', state.to);
  }
  if (state.sort !== 'newest') params.set('sort', state.sort);
  params.set('page', String(Math.max(1, state.page)));
  params.set('pageSize', String(pageSize));
  return params.toString();
}
