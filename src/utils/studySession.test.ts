import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSessionProgressPct,
  createDefaultSession,
  getNextStep,
  markStepCompleted,
} from './studySession';

test('studySession tracks 4-step progress cleanly without duplicates', () => {
  let s = createDefaultSession('T12.KHAOSAT', 1000);
  assert.equal(computeSessionProgressPct(s), 0);
  assert.equal(getNextStep('knowledge'), 'examples');
  assert.equal(getNextStep('examples'), 'practice');
  assert.equal(getNextStep('practice'), 'verify');
  assert.equal(getNextStep('verify'), null);

  s = markStepCompleted(s, 'knowledge', 2000);
  s = markStepCompleted(s, 'knowledge', 2100);
  assert.deepEqual(s.completedSteps, ['knowledge']);
  assert.equal(computeSessionProgressPct(s), 25);

  s = markStepCompleted(s, 'verify', 3000);
  assert.deepEqual(s.completedSteps, ['knowledge', 'verify']);
  assert.equal(computeSessionProgressPct(s), 50);
});
