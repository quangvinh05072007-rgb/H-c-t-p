import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignmentAudience, assignmentState } from './assessmentHubHelpers';
test('assignment status boundaries', () => {
  const a = { open_at: 10, close_at: 20 };
  assert.equal(assignmentState(a, 9), 'upcoming');
  assert.equal(assignmentState(a, 10), 'open');
  assert.equal(assignmentState(a, 20), 'open');
  assert.equal(assignmentState(a, 21), 'closed');
});
test('targeted assignments use actual audience, not entire class', () => {
  assert.deepEqual(assignmentAudience({ students: 40, submitted: 2, target: [2, 3, 3] }), { targeted: true, students: 2, submitted: 2, percent: 100 });
  assert.equal(assignmentAudience({ students: 40, submitted: 2 }).percent, 5);
  assert.equal(assignmentAudience({ students: 0, submitted: 0 }).percent, 0);
});
