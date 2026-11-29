import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importProblems, hasUnresolvedImportMarkers } from '../shared/importQuality.mjs';
import { convertOfficePreview } from '../server/metafile.mjs';
import { importFile } from '../server/importers.mjs';
import { makeScanFixture } from './helpers/scanFixture.mjs';

test('importProblems flags missing fields, unresolved markers, and unreviewed source/conflict gates', () => {
  const valid = {
    type: 'mcq',
    stem: 'Đạo hàm của $x^2$ là',
    options: ['2x', 'x', '2', '1'],
    answer: 0,
    topic: 'T11.DAOHAM',
  };
  assert.deepEqual(importProblems(valid), []);

  assert.ok(importProblems({ ...valid, stem: '   ' }).includes('Thiếu đề bài'));
  assert.ok(importProblems({ ...valid, topic: null }).includes('Thiếu chuyên đề'));
  assert.ok(importProblems({ ...valid, options: ['a', '', 'c', 'd'] }).includes('Thiếu phương án A–D'));
  assert.ok(importProblems({ ...valid, answer: null }).includes('Thiếu đáp án'));

  const tfBad = { type: 'tf', stem: 'Cho hàm số', options: ['a', 'b', 'c', 'd'], answer: [true, false, null, true], topic: 'T12.HAMSO' };
  assert.ok(importProblems(tfBad).includes('Thiếu đáp án Đ/S'));
  assert.deepEqual(importProblems({ ...tfBad, answer: [true, false, true, false] }), []);

  const shortBad = { type: 'short', stem: 'Tính 1+1', answer: '', topic: 'T10.MENHDE' };
  assert.ok(importProblems(shortBad).includes('Thiếu đáp án'));
  assert.deepEqual(importProblems({ ...shortBad, answer: '2' }), []);

  const withMarkers = { ...valid, stem: 'Xem [hình] và [công thức MathType chưa đọc được]' };
  assert.deepEqual(hasUnresolvedImportMarkers(withMarkers), { image: true, mathType: true });
  assert.ok(importProblems(withMarkers).includes('Còn [hình] chưa thay'));
  assert.ok(importProblems(withMarkers).includes('Còn công thức MathType lỗi'));

  const ocrUnreviewed = { ...valid, ocrText: 'Câu 1...' };
  assert.ok(importProblems(ocrUnreviewed).includes('Chưa đối chiếu bản gốc'));
  assert.deepEqual(importProblems({ ...ocrUnreviewed, sourceReviewed: true }), []);

  const visualMathUnreviewed = { ...valid, visualMath: true };
  assert.ok(importProblems(visualMathUnreviewed).includes('Chưa đối chiếu bản gốc'));
  assert.deepEqual(importProblems({ ...visualMathUnreviewed, sourceReviewed: true }), []);

  const conflictUnreviewed = { ...valid, answerConflict: [{ label: 'A' }, { label: 'B' }] };
  assert.ok(importProblems(conflictUnreviewed).includes('Chưa xác nhận đáp án mâu thuẫn'));
  assert.deepEqual(importProblems({ ...conflictUnreviewed, answerReviewed: true }), []);
});

test('convertOfficePreview safely returns null for invalid buffers', async () => {
  assert.equal(await convertOfficePreview(null), null);
  assert.equal(await convertOfficePreview(Buffer.from('not a metafile')), null);
});

test('importFile with scanOcr reads raster PDF fixture locally and preserves source crops', async () => {
  const buf = await makeScanFixture();
  const res = await importFile('scan-test.pdf', buf, { scanOcr: true });
  assert.equal(res.info.kind, 'pdf-scan');
  assert.equal(res.info.pages, 1);
  assert.ok(res.images.length >= 1, 'preserves raster crops');
  assert.ok(res.questions.length >= 1, 'extracts at least one question');
  assert.ok(res.questions.every((q) => typeof q.ocrText === 'string' && q.ocrText.length > 0));
  assert.ok(res.questions.every((q) => q.stem.includes('[[img:')));
});
