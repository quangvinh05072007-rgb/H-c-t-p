import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateThpt2025Matrix } from './examMatrixValidator';

const SAMPLE_TOPICS = [
  { code: 'T12.KHAOSAT', strand: 'DS', grade: 12 },
  { code: 'T12.NGUYENHAM', strand: 'DS', grade: 12 },
  { code: 'T12.OXYZ', strand: 'HH', grade: 12 },
  { code: 'T12.XSDK', strand: 'TK', grade: 12 },
];

describe('THPT 2025 Exam Matrix Validator', () => {
  it('marks a standard 12 MCQ / 4 TF / 6 Short 90-min exam across 3 strands as ready (100/100)', () => {
    const items = [
      // 12 MCQ (9 NB, 3 TH) across DS, HH, TK
      ...Array.from({ length: 4 }, (_, i) => ({ type: 'mcq', topic: 'T12.KHAOSAT', form: `T12.KHAOSAT.F${(i % 4) + 1}`, level: 1 })),
      ...Array.from({ length: 4 }, (_, i) => ({ type: 'mcq', topic: 'T12.OXYZ', form: `T12.OXYZ.F${(i % 4) + 1}`, level: 1 })),
      ...Array.from({ length: 2 }, (_, i) => ({ type: 'mcq', topic: 'T12.XSDK', form: `T12.XSDK.F${(i % 2) + 1}`, level: 2 })),
      ...Array.from({ length: 2 }, (_, i) => ({ type: 'mcq', topic: 'T12.NGUYENHAM', form: `T12.NGUYENHAM.F${(i % 2) + 1}`, level: 2 })),
      // 4 TF (2 TH, 2 VD)
      { type: 'tf', topic: 'T12.KHAOSAT', form: 'T12.KHAOSAT.F5', level: 2 },
      { type: 'tf', topic: 'T12.NGUYENHAM', form: 'T12.NGUYENHAM.F3', level: 2 },
      { type: 'tf', topic: 'T12.OXYZ', form: 'T12.OXYZ.F3', level: 3 },
      { type: 'tf', topic: 'T12.XSDK', form: 'T12.XSDK.F3', level: 3 },
      // 6 Short (1 TH, 5 VD)
      { type: 'short', topic: 'T12.KHAOSAT', form: 'T12.KHAOSAT.F6', level: 2 },
      { type: 'short', topic: 'T12.NGUYENHAM', form: 'T12.NGUYENHAM.F4', level: 3 },
      { type: 'short', topic: 'T12.OXYZ', form: 'T12.OXYZ.F2', level: 3 },
      { type: 'short', topic: 'T12.XSDK', form: 'T12.XSDK.F2', level: 3 },
      { type: 'short', topic: 'T12.KHAOSAT', form: 'T12.KHAOSAT.F3', level: 3 },
      { type: 'short', topic: 'T12.NGUYENHAM', form: 'T12.NGUYENHAM.F2', level: 3 },
    ];

    const report = validateThpt2025Matrix(items, 90, SAMPLE_TOPICS);
    assert.equal(report.status, 'ready');
    assert.equal(report.score, 100);
    assert.deepEqual(report.counts, { mcq: 12, tf: 4, short: 6, total: 22 });
    assert.ok(report.strandCounts.DS > 0 && report.strandCounts.HH > 0 && report.strandCounts.TK > 0);
  });

  it('flags missing exam parts, single strand, and repeated Tier-4 forms', () => {
    const items = Array.from({ length: 6 }, () => ({
      type: 'mcq',
      topic: 'T12.KHAOSAT',
      form: 'T12.KHAOSAT.F1',
      level: 1,
    }));

    const report = validateThpt2025Matrix(items, 45, SAMPLE_TOPICS);
    assert.equal(report.status, 'incomplete');
    const structCheck = report.checks.find((c) => c.id === 'structure_3parts');
    const formCheck = report.checks.find((c) => c.id === 'form_diversity');
    const strandCheck = report.checks.find((c) => c.id === 'strand_coverage');
    assert.equal(structCheck?.status, 'fail');
    assert.equal(formCheck?.status, 'warn');
    assert.equal(strandCheck?.status, 'fail');
  });
});
