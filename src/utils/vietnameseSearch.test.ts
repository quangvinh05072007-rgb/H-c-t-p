import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesViSearch, normalizeVi } from './vietnameseSearch';

test('normalizeVi strips Vietnamese diacritics and maps đ/Đ to d', () => {
  assert.equal(normalizeVi('Đạo hàm & Khảo sát hàm số'), 'dao ham & khao sat ham so');
  assert.equal(normalizeVi('  TÍCH   PHÂN  '), 'tich phan');
  assert.equal(normalizeVi('Xác suất có điều kiện'), 'xac suat co dieu kien');
});

test('matchesViSearch supports accent-insensitive multi-word queries', () => {
  const title = 'Ứng dụng đạo hàm để khảo sát và vẽ đồ thị hàm số';
  assert.equal(matchesViSearch(title, 'ham so'), true);
  assert.equal(matchesViSearch(title, 'dao ham do thi'), true);
  assert.equal(matchesViSearch(title, 'ĐỒ THỊ'), true);
  assert.equal(matchesViSearch(title, 'tich phan'), false);
  assert.equal(matchesViSearch([title, 'T12.KHAOSAT'], 'khaosat'), true);
  assert.equal(matchesViSearch(title, '   '), true);
});
