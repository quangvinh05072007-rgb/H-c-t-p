import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assessMastery,
  buildSmartLearningPlan,
  classifyEvidenceConfidence,
  MIN_EVIDENCE,
} from './masteryModel';

test('classifyEvidenceConfidence assigns clear reliability tiers', () => {
  assert.equal(classifyEvidenceConfidence(0).level, 'none');
  assert.equal(classifyEvidenceConfidence(3).level, 'low');
  assert.equal(classifyEvidenceConfidence(3).isReliable, false);
  assert.equal(classifyEvidenceConfidence(MIN_EVIDENCE).level, 'medium');
  assert.equal(classifyEvidenceConfidence(MIN_EVIDENCE).isReliable, true);
  assert.equal(classifyEvidenceConfidence(18).level, 'high');
});

test('assessMastery enforces unified 50/75 thresholds and prevents premature mastered badge', () => {
  const empty = assessMastery(null, 0);
  assert.equal(empty.band, 'unattempted');
  assert.equal(empty.pct, null);

  const sparseHigh = assessMastery(0.95, 2);
  assert.equal(sparseHigh.band, 'insufficient');
  assert.equal(sparseHigh.isReliable, false);

  const strong = assessMastery(0.82, 16);
  assert.equal(strong.band, 'mastered');
  assert.equal(strong.confidence, 'high');

  const learning = assessMastery(0.62, 7);
  assert.equal(learning.band, 'learning');
  assert.equal(learning.confidence, 'medium');

  const weak = assessMastery(0.35, 8);
  assert.equal(weak.band, 'weak');
});

test('buildSmartLearningPlan prioritizes spaced-repetition review then weak topics', () => {
  const topics = [
    { code: 'T12.HS', name: 'Hàm số', grade: 12, masteryValue: 0.85, n: 12, questionCount: 20 },
    { code: 'T12.OXYZ', name: 'Tọa độ Oxyz', grade: 12, masteryValue: 0.32, n: 9, questionCount: 18 },
    { code: 'T12.TP', name: 'Tích phân', grade: 12, masteryValue: 0.61, n: 6, questionCount: 15 },
    { code: 'T12.XSDK', name: 'Xác suất ĐK', grade: 12, masteryValue: null, n: 0, questionCount: 10 },
  ];

  const withDue = buildSmartLearningPlan({
    topics,
    selectedGrade: 12,
    reviewDue: 4,
    todayQuestions: 3,
    dailyGoal: 10,
  });
  assert.equal(withDue.mission.kind, 'review');
  assert.equal(withDue.recommendations[0].kind, 'review');
  assert.equal(withDue.recommendations[1].code, 'T12.OXYZ');
  assert.equal(withDue.recommendations[2].code, 'T12.TP');

  const noDue = buildSmartLearningPlan({
    topics,
    selectedGrade: 12,
    reviewDue: 0,
    todayQuestions: 2,
    dailyGoal: 10,
  });
  assert.equal(noDue.mission.kind, 'weak_topic');
  assert.equal(noDue.mission.topicCode, 'T12.OXYZ');
  assert.equal(noDue.recommendations.length, 3);
});
