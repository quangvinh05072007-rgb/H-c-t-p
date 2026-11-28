import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampTooltipPercent,
  computeOverallMasteryPct,
  computeScoreTrend,
  computeTargetProgress,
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
