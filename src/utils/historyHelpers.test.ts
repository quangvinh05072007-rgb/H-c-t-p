import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyAttempt,
  computeAttemptDurationMin,
  matchesHistorySearch,
  matchesTimeRange,
  normalizeViText,
  paginateHistory,
  resolveScoreState,
  sortHistoryItems,
} from '../../shared/history.mjs';
import {
  buildHistoryQueryString,
  buildPaginationPages,
  DEFAULT_HISTORY_STATE,
  formatHistoryDate,
  formatHistoryDuration,
  formatHistoryTime,
  hasActiveHistoryFilter,
} from './historyHelpers';

test('normalizeViText & matchesHistorySearch support accented and unaccented Vietnamese multi-token search', () => {
  assert.equal(normalizeViText('Đề kiểm tra Giữa kỳ I – Hàm số'), 'de kiem tra giua ky i – ham so');
  assert.equal(matchesHistorySearch(['Đề kiểm tra Giữa kỳ I', '12A1'], 'de giua ky'), true);
  assert.equal(matchesHistorySearch(['Đề kiểm tra Giữa kỳ I', '12A1'], 'đề 12a1'), true);
  assert.equal(matchesHistorySearch(['Chuyên đề Nguyên hàm - Tích phân'], 'tich phan'), true);
  assert.equal(matchesHistorySearch(['Chuyên đề Nguyên hàm - Tích phân'], 'hinh hoc'), false);
  assert.equal(matchesHistorySearch(['Bất kỳ'], '   '), true);
});

test('classifyAttempt prioritizes structured fields and preserves legacy attempts under other', () => {
  assert.equal(classifyAttempt({ kind: 'assignment', assignment_id: 12, title: 'Đề thi thử số 1' }), 'class');
  assert.equal(classifyAttempt({ kind: 'practice', exam_id: 7, title: 'Luyện: Hàm số' }), 'exam');
  assert.equal(classifyAttempt({ kind: 'practice', mode: 'mock', title: 'Tổng hợp' }), 'exam');
  assert.equal(classifyAttempt({ kind: 'practice', mode: 'topic', title: 'Đề kiểm tra' }), 'topic');
  assert.equal(classifyAttempt({ kind: 'practice', mode: 'speed_drill', title: 'Phản xạ tốc độ' }), 'other');
  assert.equal(classifyAttempt({ kind: 'practice', mode: 'review', title: 'Ôn lại câu sai' }), 'other');
  assert.equal(classifyAttempt({ kind: 'practice', title: 'Sổ lỗi sai chương 1' }), 'other');
  assert.equal(classifyAttempt({ kind: 'practice', title: 'Đề thi thử THPT số 03' }), 'exam');
  assert.equal(classifyAttempt({ kind: 'practice', title: 'Luyện: Ứng dụng đạo hàm' }), 'topic');
});

test('computeAttemptDurationMin uses real elapsed time, guards idle sessions, and falls back honestly', () => {
  const start = 1760000000000;
  assert.equal(computeAttemptDurationMin({ started_at: start, submitted_at: start + 24 * 60000 }), 24);
  // Idle session > 6h falls back to times_json sum
  assert.equal(
    computeAttemptDurationMin({
      started_at: start,
      submitted_at: start + 10 * 3600000,
      times_json: JSON.stringify({ 1: 300, 2: 600 }),
    }),
    15,
  );
  // Missing timestamps falls back to exam duration_min
  assert.equal(computeAttemptDurationMin({ duration_min: 45 }), 45);
  assert.equal(computeAttemptDurationMin({}), null);
});

test('resolveScoreState distinguishes published, unreleased, pending, and cancelled honestly', () => {
  assert.deepEqual(resolveScoreState({ status: 'submitted', score10: 8.75 }, true), {
    scoreState: 'published',
    score10: 8.75,
  });
  assert.deepEqual(resolveScoreState({ status: 'submitted', score10: 0 }, true), {
    scoreState: 'published',
    score10: 0,
  });
  assert.deepEqual(resolveScoreState({ status: 'submitted', score10: 9.25 }, false), {
    scoreState: 'unreleased',
    score10: null,
  });
  assert.deepEqual(resolveScoreState({ status: 'submitted', score10: null }, true), {
    scoreState: 'pending',
    score10: null,
  });
  assert.deepEqual(resolveScoreState({ status: 'cancelled', score10: 8 }, true), {
    scoreState: 'cancelled',
    score10: null,
  });
});

test('matchesTimeRange filters 7d, 30d, this_month, and custom dates in Vietnam timezone', () => {
  // 2026-05-15 10:00:00 +07:00
  const nowMs = Date.parse('2026-05-15T10:00:00+07:00');
  const day6Ago = Date.parse('2026-05-09T12:00:00+07:00');
  const day8Ago = Date.parse('2026-05-07T12:00:00+07:00');
  const prevMonth = Date.parse('2026-04-25T12:00:00+07:00');

  assert.equal(matchesTimeRange(day6Ago, '7d', { nowMs }), true);
  assert.equal(matchesTimeRange(day8Ago, '7d', { nowMs }), false);
  assert.equal(matchesTimeRange(prevMonth, '30d', { nowMs }), true);
  assert.equal(matchesTimeRange(prevMonth, 'this_month', { nowMs }), false);
  assert.equal(matchesTimeRange(day8Ago, 'this_month', { nowMs }), true);
  assert.equal(matchesTimeRange(day8Ago, 'custom', { from: '2026-05-01', to: '2026-05-10', nowMs }), true);
  assert.equal(matchesTimeRange(day8Ago, 'custom', { from: '2026-05-08', to: '2026-05-15', nowMs }), false);
});

test('sortHistoryItems sorts by numeric timestamp/score and places null/unreleased scores LAST', () => {
  const sample = [
    { id: 1, at: 1000, scoreState: 'published', score10: 7.5 },
    { id: 2, at: 3000, scoreState: 'unreleased', score10: null },
    { id: 3, at: 2000, scoreState: 'published', score10: 9.25 },
    { id: 4, at: 2500, scoreState: 'published', score10: 0 },
    { id: 5, at: 1500, scoreState: 'pending', score10: null },
  ];

  assert.deepEqual(sortHistoryItems(sample, 'newest').map((x: { id: number }) => x.id), [2, 4, 3, 5, 1]);
  assert.deepEqual(sortHistoryItems(sample, 'oldest').map((x: { id: number }) => x.id), [1, 5, 3, 4, 2]);
  assert.deepEqual(sortHistoryItems(sample, 'score_desc').map((x: { id: number }) => x.id), [3, 1, 4, 2, 5]);
  // 0 is a real published score and must rank BEFORE unreleased/pending (never equal to null)
  assert.deepEqual(sortHistoryItems(sample, 'score_asc').map((x: { id: number }) => x.id), [4, 1, 3, 2, 5]);
});

test('paginateHistory clamps out-of-range page and computes fromIndex/toIndex accurately', () => {
  const rows = Array.from({ length: 32 }, (_, i) => ({ id: i + 1 }));
  const p1 = paginateHistory(rows, 1, 15);
  assert.equal(p1.totalPages, 3);
  assert.equal(p1.fromIndex, 1);
  assert.equal(p1.toIndex, 15);
  assert.equal(p1.items.length, 15);

  const pOverflow = paginateHistory(rows, 99, 15);
  assert.equal(pOverflow.page, 3);
  assert.equal(pOverflow.fromIndex, 31);
  assert.equal(pOverflow.toIndex, 32);
  assert.equal(pOverflow.items.length, 2);

  const empty = paginateHistory([], 1, 15);
  assert.equal(empty.fromIndex, 0);
  assert.equal(empty.toIndex, 0);
  assert.equal(empty.totalPages, 1);
});

test('frontend historyHelpers formatting, query building, and pagination tokens', () => {
  const ts = Date.parse('2026-04-08T14:05:00+07:00');
  assert.equal(formatHistoryDate(ts), '08/04/2026');
  assert.equal(formatHistoryTime(ts), '14:05');
  assert.equal(formatHistoryDuration(45), '45 phút');
  assert.equal(formatHistoryDuration(null), null);
  assert.equal(formatHistoryDuration(0), null);

  assert.deepEqual(buildPaginationPages(1, 1), [1]);
  assert.deepEqual(buildPaginationPages(1, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(buildPaginationPages(5, 10), [1, 'ellipsis', 4, 5, 6, 'ellipsis', 10]);

  assert.equal(hasActiveHistoryFilter(DEFAULT_HISTORY_STATE), false);
  assert.equal(hasActiveHistoryFilter({ ...DEFAULT_HISTORY_STATE, category: 'exam' }), true);
  assert.equal(
    buildHistoryQueryString({ ...DEFAULT_HISTORY_STATE, category: 'class', q: 'giữa kỳ', sort: 'score_desc', page: 2 }, 15),
    'category=class&q=gi%E1%BB%AFa+k%E1%BB%B3&sort=score_desc&page=2&pageSize=15',
  );
});
