import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampTooltipPercent,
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
