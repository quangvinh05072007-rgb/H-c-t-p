import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUpcomingTests,
  computeClassProgress,
  computeGoalPercent,
  computeNextExamCountdown,
  computeWeeklyTotal,
  formatDeadlineInfo,
  partitionStudentAssignments,
} from './studentHomeHelpers';

test('formatDeadlineInfo classifies expired, urgent, today, and multi-day deadlines', () => {
  const now = Date.UTC(2026, 10, 25, 10, 0, 0);
  assert.deepEqual(formatDeadlineInfo(now - 1000, now), { label: 'Đã hết hạn', tone: '' });
  assert.deepEqual(formatDeadlineInfo(now + 45 * 60_000, now), { label: 'Còn 45 phút', tone: 'bad' });
  assert.deepEqual(formatDeadlineInfo(now + 5 * 3_600_000, now), { label: 'Hôm nay · còn 5 giờ', tone: 'warn' });
  const multi = formatDeadlineInfo(now + 3 * 86_400_000, now, () => '10:00 28/11');
  assert.deepEqual(multi, { label: 'Hạn 10:00 28/11 · còn 3 ngày', tone: 'info' });
});

test('computeNextExamCountdown rolls over to next year after June 26', () => {
  const beforeExam = Date.parse('2026-05-01T00:00:00+07:00');
  const resBefore = computeNextExamCountdown(beforeExam);
  assert.equal(resBefore.year, 2026);
  assert.ok(resBefore.days >= 50);

  const afterExam = Date.parse('2026-07-01T00:00:00+07:00');
  const resAfter = computeNextExamCountdown(afterExam);
  assert.equal(resAfter.year, 2027);
  assert.ok(resAfter.days > 300);
});

test('partitionStudentAssignments prioritizes in-progress then earliest deadline', () => {
  const items = [
    { id: 1, state: 'open', close_at: 300 },
    { id: 2, state: 'done', close_at: 100 },
    { id: 3, state: 'doing', close_at: 500 },
    { id: 4, state: 'open', close_at: 200 },
    { id: 5, state: 'upcoming', close_at: 900 },
  ];
  const { open, upcoming, done } = partitionStudentAssignments(items);
  assert.deepEqual(open.map((x) => x.id), [3, 4, 1]);
  assert.deepEqual(upcoming.map((x) => x.id), [5]);
  assert.deepEqual(done.map((x) => x.id), [2]);
});

test('computeGoalPercent and computeClassProgress clamp values safely between 0 and 100', () => {
  assert.equal(computeGoalPercent(0, 10), 0);
  assert.equal(computeGoalPercent(5, 10), 50);
  assert.equal(computeGoalPercent(18, 10), 100);
  assert.equal(computeClassProgress(1, 6), 17);
  assert.equal(computeClassProgress(0, 0), 0);
  assert.equal(computeClassProgress(0, 0, 125), 100);
});

test('buildUpcomingTests orders scheduled tests, open timed exams, and THPT milestone', () => {
  const now = Date.UTC(2026, 10, 27, 8, 0, 0);
  const assignments = [
    { id: 10, title: 'Kiểm tra 15p Hình học', state: 'upcoming', mode: 'exam', open_at: now + 48 * 3_600_000, duration_min: 15 },
    { id: 11, title: 'Khảo sát Toán 12', state: 'open', mode: 'exam', close_at: now + 12 * 3_600_000, duration_min: 90 },
    { id: 12, title: 'Bài tập tự luyện', state: 'open', mode: 'practice', close_at: now + 24 * 3_600_000 },
    { id: 13, title: 'Kiểm tra đầu giờ', state: 'upcoming', mode: 'exam', open_at: now + 6 * 3_600_000, duration_min: 15 },
  ];
  const res = buildUpcomingTests(assignments, { year: 2027, days: 211 }, now, () => '14:00 27/11');
  assert.deepEqual(
    res.map((r) => [r.kind, r.id]),
    [
      ['scheduled', 'upcoming-13'],
      ['scheduled', 'upcoming-10'],
      ['timed-exam', 'exam-11'],
      ['milestone', 'thpt-2027'],
    ],
  );
  assert.equal(res[2].tone, 'warn');
  assert.equal(res[3].scheduleLabel, 'Còn 211 ngày');
});

test('computeWeeklyTotal sums non-negative daily question counts', () => {
  assert.equal(computeWeeklyTotal(undefined), 0);
  assert.equal(
    computeWeeklyTotal([
      { day: '2026-11-21', questions: 4 },
      { day: '2026-11-22', questions: -2 },
      { day: '2026-11-23', questions: 11 },
    ]),
    15,
  );
});

