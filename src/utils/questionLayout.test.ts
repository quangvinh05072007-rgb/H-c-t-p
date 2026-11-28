import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldUseTwoColumnMcq } from './questionLayout';

test('uses 2x2 grid for 4 compact math options', () => {
  assert.equal(
    shouldUseTwoColumnMcq([
      '$x = k\\pi$',
      '$x = k2\\pi$',
      '$x = \\frac{\\pi}{2} + k\\pi$',
      '$x = \\frac{\\pi}{2} + k2\\pi$',
    ]),
    true,
  );
});

test('falls back to 1-column stack for long text options', () => {
  assert.equal(
    shouldUseTwoColumnMcq([
      'Hàm số đồng biến trên khoảng $(-\\infty; 0)$ và nghịch biến trên $(0; +\\infty)$',
      'Hàm số nghịch biến trên toàn bộ tập xác định $\\mathbb{R}$',
      'Hàm số có đúng hai điểm cực trị phân biệt',
      'Đồ thị hàm số có tiệm cận ngang là đường thẳng $y = 2$',
    ]),
    false,
  );
});

test('falls back to 1-column stack when any option has an image, matrix, or != 4 choices', () => {
  assert.equal(shouldUseTwoColumnMcq(['$1$', '$2$', '[[img:42]]', '$4$']), false);
  assert.equal(shouldUseTwoColumnMcq(['$1$', '$2$', '$\\begin{cases} x=1 \\\\ y=2 \\end{cases}$', '$4$']), false);
  assert.equal(shouldUseTwoColumnMcq(['$1$', '$2$', '$3$']), false);
  assert.equal(shouldUseTwoColumnMcq([]), false);
});
