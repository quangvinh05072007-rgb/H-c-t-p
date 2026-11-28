import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWeeklyCalendar,
  computeExamRingProgress,
  selectHomeRecommendation,
} from './studentHomeHelpers';

test('buildWeeklyCalendar generates Mon-Sun week in UTC+7 and marks active study days accurately', () => {
  // 2026-11-28 is Saturday (T7) in Vietnam time
  const satNoonVn = new Date('2026-11-28T12:00:00+07:00').getTime();
  const cal = buildWeeklyCalendar(
    [
      { day: '2026-11-23', questions: 5 }, // Mon T2
      { day: '2026-11-25', questions: 0 }, // Wed T4 (0 questions -> inactive)
      { day: '2026-11-28', questions: 12 }, // Sat T7 (today, active)
    ],
    satNoonVn,
  );

  assert.equal(cal.days.length, 7);
  assert.deepEqual(
    cal.days.map((d) => d.weekdayLabel),
    ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'],
  );
  assert.equal(cal.days[0].dayKey, '2026-11-23');
  assert.equal(cal.days[0].active, true);
  assert.equal(cal.days[2].active, false);
  assert.equal(cal.days[5].dayKey, '2026-11-28');
  assert.equal(cal.days[5].isToday, true);
  assert.equal(cal.days[5].active, true);
  assert.equal(cal.days[6].dayKey, '2026-11-29');
  assert.equal(cal.days[6].isFuture, true);
  assert.equal(cal.activeDaysCount, 2);
  assert.equal(cal.summaryText, 'Đã học 2/7 ngày trong tuần này.');

  const emptyCal = buildWeeklyCalendar([], satNoonVn);
  assert.equal(emptyCal.activeDaysCount, 0);
  assert.equal(emptyCal.summaryText, 'Chưa có hoạt động trong tuần.');
});

test('selectHomeRecommendation follows academic priority without removed mistake/instant features', () => {
  const now = new Date('2026-11-28T10:00:00+07:00').getTime();

  const rec1 = selectHomeRecommendation({
    practiceInProgress: { id: 9, title: 'Đề luyện Tích phân' },
    openAssignments: [{ id: 1, title: 'Kiểm tra 15p', state: 'open', close_at: now + 3_600_000 }],
    lastStudiedTopic: { code: 'T12.KSHS', name: 'Khảo sát hàm số', grade: 12 },
    weakTopics: [{ code: 'T12.OXYZ', name: 'Oxyz', pct: 40, n: 6 }],
    nowMs: now,
  });
  assert.equal(rec1.kind, 'practice-in-progress');
  assert.equal(rec1.attemptId, 9);

  const rec2 = selectHomeRecommendation({
    practiceInProgress: null,
    openAssignments: [{ id: 2, title: 'Kiểm tra giữa kỳ', state: 'open', close_at: now + 7_200_000 }],
    lastStudiedTopic: { code: 'T12.KSHS', name: 'Khảo sát hàm số', grade: 12 },
    weakTopics: [],
    nowMs: now,
  });
  assert.equal(rec2.kind, 'class-assignment');
  assert.equal(rec2.assignmentId, 2);

  const rec3 = selectHomeRecommendation({
    practiceInProgress: null,
    openAssignments: [],
    lastStudiedTopic: { code: 'T12.KSHS', name: 'Khảo sát hàm số', grade: 12 },
    weakTopics: [{ code: 'T12.OXYZ', name: 'Oxyz', pct: 40, n: 6 }],
    nowMs: now,
  });
  assert.equal(rec3.kind, 'continue-topic');
  assert.equal(rec3.topicCode, 'T12.KSHS');

  const rec4 = selectHomeRecommendation({
    practiceInProgress: null,
    openAssignments: [],
    lastStudiedTopic: null,
    weakTopics: [
      { code: 'T12.TP', name: 'Tích phân', pct: 55, n: 8 },
      { code: 'T12.OXYZ', name: 'Oxyz', pct: 35, n: 6 },
    ],
    nowMs: now,
  });
  assert.equal(rec4.kind, 'weak-topic');
  assert.equal(rec4.topicCode, 'T12.OXYZ');

  const rec5 = selectHomeRecommendation({
    practiceInProgress: null,
    openAssignments: [],
    lastStudiedTopic: null,
    weakTopics: [],
    starterTopic: { code: 'T12.KSHS', name: 'Ứng dụng đạo hàm', grade: 12, formCount: 6 },
    nowMs: now,
  });
  assert.equal(rec5.kind, 'start-topic');
  assert.equal(rec5.topicCode, 'T12.KSHS');
});

test('computeExamRingProgress clamps cleanly within visual range', () => {
  assert.ok(computeExamRingProgress(210) > 0.3 && computeExamRingProgress(210) < 0.6);
  assert.equal(computeExamRingProgress(400), 0.12);
  assert.equal(computeExamRingProgress(0), 0.95);
});
