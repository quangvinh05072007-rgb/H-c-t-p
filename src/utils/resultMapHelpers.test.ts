import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAnswerMapGroups, buildRemediationPlan } from './resultMapHelpers';

test('buildAnswerMapGroups partitions items by Part I/II/III and classifies status accurately', () => {
  const items = [
    { qid: 1, no: 1, type: 'mcq', topic: 'T12.HS' },
    { qid: 2, no: 2, type: 'mcq', topic: 'T12.HS' },
    { qid: 3, no: 1, type: 'tf', topic: 'T12.OXYZ' },
    { qid: 4, no: 1, type: 'short', topic: 'T12.TP' },
  ];
  const resultItems = [
    { qid: 1, grade: { correct: true, points: 250, max: 250 }, diagnosis: null },
    { qid: 2, grade: { correct: false, points: 0, max: 250 }, diagnosis: { kind: 'error' } },
    { qid: 3, grade: { correct: false, points: 500, max: 1000 }, diagnosis: { kind: 'error' } },
    { qid: 4, grade: { correct: false, points: 0, max: 500 }, diagnosis: { kind: 'blank' } },
  ];

  const groups = buildAnswerMapGroups(items, resultItems);
  assert.equal(groups.length, 3);
  assert.equal(groups[0].partCode, 'I');
  assert.equal(groups[0].right, 1);
  assert.equal(groups[0].wrong, 1);
  assert.equal(groups[1].partCode, 'II');
  assert.equal(groups[1].half, 1);
  assert.equal(groups[2].partCode, 'III');
  assert.equal(groups[2].blank, 1);

  const plan = buildRemediationPlan(items, {
    items: resultItems,
    topics: [
      { topic: 'T12.HS', name: 'Hàm số', ratio: 0.5, wrong: 1, total: 2 },
      { topic: 'T12.TP', name: 'Tích phân', ratio: 0, wrong: 1, total: 1 },
      { topic: 'T12.GOOD', name: 'Tốt', ratio: 1, wrong: 0, total: 2 },
    ],
  });
  assert.equal(plan.hasRemediation, true);
  assert.deepEqual(plan.missedQids, [2, 3, 4]);
  assert.deepEqual(plan.weakTopics.map((t) => t.topic), ['T12.TP', 'T12.HS']);
});

test('buildRemediationPlan returns empty plan when result items are hidden', () => {
  const plan = buildRemediationPlan([{ qid: 1, type: 'mcq' }], { items: [], topics: [] });
  assert.equal(plan.hasRemediation, false);
  assert.deepEqual(plan.missedQids, []);
});
