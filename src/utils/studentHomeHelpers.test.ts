import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeClassProgress,
  computeGoalPercent,
  computeNextExamCountdown,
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
