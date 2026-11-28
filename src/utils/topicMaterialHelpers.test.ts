import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampReaderPage,
  clampReaderZoom,
  detectMaterialKind,
  formatFileSize,
  materialKindLabel,
  MAX_MATERIAL_BYTES,
  validateMaterialUploadFile,
} from './topicMaterialHelpers';

test('detectMaterialKind identifies PDF and PNG/JPG correctly', () => {
  assert.equal(detectMaterialKind('application/pdf', 'ly-thuyet.pdf'), 'pdf');
  assert.equal(detectMaterialKind('', 'Bai1.PDF'), 'pdf');
  assert.equal(detectMaterialKind('image/png', 'so-do.png'), 'image');
  assert.equal(detectMaterialKind('image/jpeg', 'tom-tat.jpg'), 'image');
  assert.equal(detectMaterialKind('text/html', 'bad.html'), 'other');
  assert.equal(materialKindLabel('application/pdf', 'a.pdf'), 'PDF');
  assert.equal(materialKindLabel('image/png', 'a.png'), 'Hình ảnh');
});

test('formatFileSize formats bytes, KB, and MB cleanly in Vietnamese style', () => {
  assert.equal(formatFileSize(0), '0 KB');
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(245 * 1024), '245 KB');
  assert.equal(formatFileSize(2.5 * 1024 * 1024), '2,5 MB');
});

test('clampReaderZoom and clampReaderPage stay strictly within bounds', () => {
  assert.equal(clampReaderZoom(30), 70);
  assert.equal(clampReaderZoom(100), 100);
  assert.equal(clampReaderZoom(300), 180);
  assert.equal(clampReaderPage(0, 12), 1);
  assert.equal(clampReaderPage(5, 12), 5);
  assert.equal(clampReaderPage(99, 12), 12);
});

test('validateMaterialUploadFile enforces supported types and 20 MB ceiling', () => {
  assert.equal(validateMaterialUploadFile({ name: 'dao-ham.pdf', size: 1024 * 500, type: 'application/pdf' }), null);
  assert.equal(validateMaterialUploadFile({ name: 'anh.png', size: 1024 * 100, type: 'image/png' }), null);
  assert.notEqual(validateMaterialUploadFile({ name: 'script.html', size: 1024, type: 'text/html' }), null);
  assert.notEqual(validateMaterialUploadFile({ name: 'empty.pdf', size: 0, type: 'application/pdf' }), null);
  assert.notEqual(validateMaterialUploadFile({ name: 'huge.pdf', size: MAX_MATERIAL_BYTES + 1, type: 'application/pdf' }), null);
});
