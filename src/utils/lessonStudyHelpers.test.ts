import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLessonSections,
  computeRememberedStats,
  toggleRememberedIndex,
} from './lessonStudyHelpers';

test('buildLessonSections includes only present sections in reading order', () => {
  const full = buildLessonSections({
    hasGoals: true,
    formulaCount: 7,
    exampleCount: 2,
    hasTipsOrTraps: true,
    trapCount: 3,
    hasRelations: true,
  });
  assert.deepEqual(
    full.map((s) => s.id),
    ['sec-goals', 'sec-formulas', 'sec-examples', 'sec-tips', 'sec-relations'],
  );
  assert.equal(full[1].count, 7);
  assert.equal(full[2].count, 2);
  assert.equal(full[3].count, 3);

  const minimal = buildLessonSections({
    hasGoals: false,
    formulaCount: 4,
    exampleCount: 0,
    hasTipsOrTraps: false,
    trapCount: 0,
    hasRelations: false,
  });
  assert.deepEqual(
    minimal.map((s) => s.id),
    ['sec-formulas'],
  );
});

test('toggleRememberedIndex toggles cleanly and keeps sorted order', () => {
  let list: number[] = [];
  list = toggleRememberedIndex(list, 3);
  list = toggleRememberedIndex(list, 0);
  assert.deepEqual(list, [0, 3]);
  list = toggleRememberedIndex(list, 3);
  assert.deepEqual(list, [0]);
});

test('computeRememberedStats ignores out-of-range and duplicate indices', () => {
  assert.deepEqual(computeRememberedStats([0, 1, 1, 99, -1], 4), {
    count: 2,
    total: 4,
    pct: 50,
  });
  assert.deepEqual(computeRememberedStats([0, 1], 0), {
    count: 0,
    total: 0,
    pct: 0,
  });
});
