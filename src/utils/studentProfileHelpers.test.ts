import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampTooltipPercent,
  computeOverallMasteryPct,
  computeScoreTrend,
  computeTargetProgress,
  filterScoresByMode,
  scoreModeGroupOf,
  summarizeScoresByMode,
  summarizeTopicMastery,
  type TopicMasteryCell,
} from './studentProfileHelpers';

const SAMPLE_TOPICS: TopicMasteryCell[] = [
  { code: 'T12.HS', grade: 12, name: 'Hàm số', n: 12, value: 0.85, band: 'strong' },
  { code: 'T12.OXYZ', grade: 12, name: 'Oxyz', n: 8, value: 0.62, band: 'ok' },
  { code: 'T12.XSDK', grade: 12, name: 'Xác suất', n: 6, value: 0.33, band: 'weak' },
  { code: 'T12.TP', grade: 12, name: 'Tích phân', n: 0, value: null, band: null },
  { code: 'T11.LG', grade: 11, name: 'Lượng giác', n: 10, value: 0.8, band: 'strong' },
];

test('summarizeTopicMastery counts bands overall and by grade', () => {
  assert.deepEqual(summarizeTopicMastery(SAMPLE_TOPICS), {
    total: 5,
    strong: 2,
    ok: 1,
    weak: 1,
    unassessed: 1,
  });

  assert.deepEqual(summarizeTopicMastery(SAMPLE_TOPICS, 12), {
    total: 4,
    strong: 1,
    ok: 1,
    weak: 1,
    unassessed: 1,
  });

  assert.deepEqual(summarizeTopicMastery(SAMPLE_TOPICS, 10), {
    total: 0,
    strong: 0,
    ok: 0,
    weak: 0,
    unassessed: 0,
  });
});

test('computeTargetProgress computes percentage, gap, and reached flag', () => {
  assert.deepEqual(computeTargetProgress(7.2, 8.0), {
    pct: 90,
    gap: -0.8,
    reached: false,
  });
  assert.deepEqual(computeTargetProgress(8.5, 8.0), {
    pct: 100,
    gap: 0.5,
    reached: true,
  });
  assert.deepEqual(computeTargetProgress(null, 8.0), {
    pct: 0,
    gap: null,
    reached: false,
  });
});

test('clampTooltipPercent prevents edge overflow', () => {
  assert.equal(clampTooltipPercent(0, 560), 14);
  assert.equal(clampTooltipPercent(560, 560), 86);
  assert.equal(clampTooltipPercent(280, 560), 50);
});

test('computeScoreTrend evaluates growth direction across attempts', () => {
  assert.deepEqual(computeScoreTrend([]), { delta: null, direction: null, first: null, latest: null });
  assert.deepEqual(computeScoreTrend([{ score10: 6.5 }]), { delta: null, direction: null, first: 6.5, latest: 6.5 });
  assert.deepEqual(computeScoreTrend([{ score10: 6.0 }, { score10: 7.25 }]), {
    delta: 1.25,
    direction: 'up',
    first: 6.0,
    latest: 7.25,
  });
  assert.deepEqual(computeScoreTrend([{ score10: 7.5 }, { score10: 6.75 }]), {
    delta: -0.75,
    direction: 'down',
    first: 7.5,
    latest: 6.75,
  });
  assert.deepEqual(computeScoreTrend([{ score10: 7.0 }, { score10: 7.1 }]), {
    delta: 0.1,
    direction: 'flat',
    first: 7.0,
    latest: 7.1,
  });
});

test('computeOverallMasteryPct averages only assessed topics', () => {
  assert.equal(computeOverallMasteryPct(SAMPLE_TOPICS), 65);
  assert.equal(
    computeOverallMasteryPct([{ code: 'T10.A', grade: 10, name: 'Mệnh đề', n: 0, value: null, band: null }]),
    null,
  );
});

test('scoreModeGroupOf, filterScoresByMode, and summarizeScoresByMode separate mock, assigned, and practice', () => {
  assert.equal(scoreModeGroupOf('mock'), 'mock');
  assert.equal(scoreModeGroupOf('assignment'), 'assigned');
  assert.equal(scoreModeGroupOf('timed'), 'assigned');
  assert.equal(scoreModeGroupOf('practice'), 'practice');

  const sampleScores = [
    { id: 1, at: 1000, score10: 7.5, type: 'mock', title: 'Thi thử 1' },
    { id: 2, at: 2000, score10: 8.5, type: 'mock', title: 'Thi thử 2' },
    { id: 3, at: 3000, score10: 6.0, type: 'assignment', title: 'Bài giao tuần 1' },
    { id: 4, at: 4000, score10: 7.0, type: 'timed', title: 'Đề thi bấm giờ' },
    { id: 5, at: 5000, score10: 9.0, type: 'practice', title: 'Tự luyện Hàm số' },
  ];

  assert.equal(filterScoresByMode(sampleScores, 'all').length, 5);
  assert.equal(filterScoresByMode(sampleScores, 'mock').length, 2);
  assert.equal(filterScoresByMode(sampleScores, 'assigned').length, 2);
  assert.equal(filterScoresByMode(sampleScores, 'practice').length, 1);

  const summary = summarizeScoresByMode(sampleScores);
  assert.deepEqual(summary, [
    { key: 'mock', label: 'Thi thử THPT', count: 2, avg10: 8, best: 8.5 },
    { key: 'assigned', label: 'Bài giao & Thi thật', count: 2, avg10: 6.5, best: 7 },
    { key: 'practice', label: 'Tự luyện', count: 1, avg10: 9, best: 9 },
  ]);
});
