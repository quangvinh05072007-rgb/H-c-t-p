import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeCubic,
  analyzeIntegral,
  analyzeRational,
  analyzeUnitCircle,
  getLabsForTopic,
} from './mathLabEngine';

describe('Interactive Math Lab Engine', () => {
  it('analyzes cubic function y = x^3 - 3x + 1 with 2 extrema, inflection, and 3 BBT intervals', () => {
    const res = analyzeCubic(1, 0, -3, 1);
    assert.equal(res.isQuadratic, false);
    assert.equal(res.extrema.length, 2);
    assert.deepEqual(res.extrema[0], { kind: 'max', x: -1, y: 3 });
    assert.deepEqual(res.extrema[1], { kind: 'min', x: 1, y: -1 });
    assert.deepEqual(res.inflection, { x: 0, y: 1 });
    assert.equal(res.intervals.length, 3);
    assert.equal(res.intervals[0].trend, 'up');
    assert.equal(res.intervals[1].trend, 'down');
    assert.equal(res.intervals[2].trend, 'up');
  });

  it('analyzes strictly monotonic cubic y = x^3 + x with 0 extrema', () => {
    const res = analyzeCubic(1, 0, 1, 0);
    assert.equal(res.extrema.length, 0);
    assert.equal(res.intervals.length, 1);
    assert.equal(res.intervals[0].sign, '+');
  });

  it('analyzes rational function asymptotes and monotonicity', () => {
    // y = (2x - 1) / (x - 1) => TCĐ x = 1, TCN y = 2, ad - bc = -2 - (-1) = -1 < 0 => nghịch biến
    const res = analyzeRational(2, -1, 1, -1);
    assert.equal(res.verticalAsymptote, 1);
    assert.equal(res.horizontalAsymptote, 2);
    assert.equal(res.determinant, -1);
    assert.equal(res.monotonic, 'down');
    assert.ok(res.leftBranch.length > 10);
    assert.ok(res.rightBranch.length > 10);
  });

  it('converges Riemann midpoint sum toward exact definite integral as n increases', () => {
    const coarse = analyzeIntegral('quad', 0, 2, 4);
    const fine = analyzeIntegral('quad', 0, 2, 40);
    // Exact integral of 0.5x^2 + 0.5 on [0, 2] = [x^3/6 + 0.5x]_0^2 = 8/6 + 1 = 2.3333
    assert.ok(Math.abs(coarse.exactArea - 2.3333) < 0.001);
    assert.ok(fine.absError < coarse.absError);
    assert.ok(fine.absError < 0.01);
  });

  it('computes unit circle trigonometry and handles undefined tan at 90 deg', () => {
    const u45 = analyzeUnitCircle(45);
    assert.equal(u45.radLabel, 'π/4');
    assert.ok(Math.abs(u45.sin - Math.SQRT1_2) < 0.001);
    assert.ok(Math.abs(u45.cos - Math.SQRT1_2) < 0.001);
    assert.ok(u45.tan !== null && Math.abs(u45.tan - 1) < 0.001);

    const u90 = analyzeUnitCircle(90);
    assert.equal(u90.radLabel, 'π/2');
    assert.equal(u90.tan, null);
  });

  it('maps canonical topics to their appropriate math labs', () => {
    assert.deepEqual(getLabsForTopic('T12.KHAOSAT'), ['cubic', 'rational']);
    assert.deepEqual(getLabsForTopic('T12.NGUYENHAM'), ['integral']);
    assert.deepEqual(getLabsForTopic('T11.LUONGGIAC'), ['unit_circle']);
    assert.deepEqual(getLabsForTopic('UNKNOWN'), []);
  });
});
