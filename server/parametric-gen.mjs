// Sinh đề toán THPT tham số hóa (Parametric Question Generator) + Gợi ý 3 bước + Chấm tương đương biểu thức
// Mọi câu hỏi đều tính toán chính xác bằng đại số, có phương án nhiễu theo lỗi sai phổ biến và 3 bước gợi ý tăng dần.
import { verifyMathEquivalence } from '../shared/math-engine.mjs';
import { shortMatches, normalizeShort } from '../shared/grading.mjs';
import { TOPIC_BY_CODE, FORM_BY_CODE, formName } from '../shared/topics.mjs';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedToInt(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) return Math.abs(Math.floor(seed)) || 1;
  const s = String(seed ?? `${Date.now()}-${Math.random()}`);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

function shuffleWithRng(rng, arr) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function gcd(a, b) {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y) {
    [x, y] = [y, x % y];
  }
  return x || 1;
}

function fmtFrac(num, den) {
  if (den < 0) {
    num = -num;
    den = -den;
  }
  const g = gcd(num, den);
  const n = num / g;
  const d = den / g;
  if (d === 1) return `${n}`;
  return `\\frac{${n}}{${d}}`;
}

function fmtSigned(coef, variable = '', isFirst = false) {
  if (coef === 0) return '';
  const abs = Math.abs(coef);
  const sign = coef > 0 ? (isFirst ? '' : ' + ') : (isFirst ? '-' : ' - ');
  const numStr = variable && abs === 1 ? '' : `${abs}`;
  return `${sign}${numStr}${variable}`;
}

function buildMcqOptions(rng, correctStr, distractors) {
  const seen = new Set([correctStr]);
  const pool = [correctStr];
  for (const d of distractors) {
    if (!seen.has(d)) {
      seen.add(d);
      pool.push(d);
    }
    if (pool.length === 4) break;
  }
  const shuffled = shuffleWithRng(rng, pool);
  return {
    options: shuffled,
    answer: shuffled.indexOf(correctStr),
  };
}

// ───────────────────────── CÁC MẪU SINH THAM SỐ HÓA ─────────────────────────
const TEMPLATES = [
  // 1. T12.KHAOSAT.F1 — Tính đơn điệu hàm bậc 3
  {
    id: 'khs_cubic_mono',
    topic: 'T12.KHAOSAT',
    form: 'T12.KHAOSAT.F1',
    grade: 12,
    level: 1,
    build(rng) {
      const x1 = pick(rng, [-3, -2, -1, 0, 1]);
      const gap = pick(rng, [2, 3, 4]);
      const x2 = x1 + gap;
      // y' = 3(x - x1)(x - x2) = 3x^2 - 3(x1+x2)x + 3x1x2
      // y = x^3 - (3/2)(x1+x2)x^2 + 3x1x2 x + d  -> chọn x1+x2 chẵn để hệ số nguyên đẹp
      const adjX2 = (x1 + x2) % 2 === 0 ? x2 : x2 + 1;
      const b = -((3 * (x1 + adjX2)) / 2);
      const c = 3 * x1 * adjX2;
      const d = pick(rng, [-4, -2, 1, 3, 5]);
      const poly = `x^3${fmtSigned(b, 'x^2')}${fmtSigned(c, 'x')}${fmtSigned(d)}`;
      const correct = `$(${x1}; ${adjX2})$`;
      const { options, answer } = buildMcqOptions(rng, correct, [
        `$(-\\infty; ${x1})$`,
        `$(${adjX2}; +\\infty)$`,
        `$(${-adjX2}; ${-x1})$`,
        `$(${x1 - 1}; ${adjX2 + 1})$`,
      ]);
      return {
        type: 'mcq',
        level: 1,
        stem: `Cho hàm số $y = ${poly}$. Hàm số đã cho nghịch biến trên khoảng nào dưới đây?`,
        options,
        answer,
        hints: [
          'Tính đạo hàm $y\' = 3x^2 + 2bx + c$ và tìm hai nghiệm phân biệt $x_1 < x_2$ của phương trình $y\' = 0$.',
          `Ta có $y' = 3x^2${fmtSigned(2 * b, 'x')}${fmtSigned(c)} = 3(x ${x1 >= 0 ? `- ${x1}` : `+ ${-x1}`})(x ${adjX2 >= 0 ? `- ${adjX2}` : `+ ${-adjX2}`})$.`,
          'Vì hệ số $a = 3 > 0$, tam thức bậc hai $y\'$ mang dấu âm (hàm số nghịch biến) ở khoảng giữa hai nghiệm $(x_1; x_2)$.',
        ],
        explanation: `Ta có $y' = 3x^2${fmtSigned(2 * b, 'x')}${fmtSigned(c)} = 0 \\Leftrightarrow x = ${x1}$ hoặc $x = ${adjX2}$. Vì hệ số $a = 3 > 0$ nên $y' < 0$ trên khoảng $(${x1}; ${adjX2})$. Do đó hàm số nghịch biến trên $(${x1}; ${adjX2})$.`,
      };
    },
  },

  // 2. T12.KHAOSAT.F2 — Cực trị hàm bậc 3 (trả lời ngắn / trắc nghiệm)
  {
    id: 'khs_cubic_extrema',
    topic: 'T12.KHAOSAT',
    form: 'T12.KHAOSAT.F2',
    grade: 12,
    level: 2,
    build(rng) {
      const k = pick(rng, [1, 2, 3]);
      const d = pick(rng, [-3, -1, 2, 4, 6]);
      // y = x^3 - 3k^2 x + d -> y' = 3(x^2 - k^2) = 0 => x = -k (CĐ), x = k (CT)
      const yCD = (-k) ** 3 - 3 * k * k * (-k) + d; // 2k^3 + d
      const yCT = k ** 3 - 3 * k * k * k + d; // -2k^3 + d
      const askDiff = rng() > 0.45;
      const poly = `x^3 - ${3 * k * k}x${fmtSigned(d)}`;
      if (askDiff) {
        const val = yCD - yCT; // 4k^3
        return {
          type: 'short',
          level: 2,
          stem: `Cho hàm số $y = ${poly}$. Tính hiệu $y_{\\text{CĐ}} - y_{\\text{CT}}$ giữa giá trị cực đại và giá trị cực tiểu của hàm số.`,
          options: [],
          answer: String(val),
          hints: [
            'Tìm đạo hàm $y\'$ và giải phương trình $y\' = 0$ để xác định hoành độ hai điểm cực trị.',
            `Phương trình $y' = 3x^2 - ${3 * k * k} = 0$ có hai nghiệm $x = -${k}$ (điểm cực đại) và $x = ${k}$ (điểm cực tiểu).`,
            `Thay $x = -${k}$ và $x = ${k}$ vào hàm số ban đầu để tính $y_{\\text{CĐ}}$ và $y_{\\text{CT}}$, rồi lấy hiệu $y_{\\text{CĐ}} - y_{\\text{CT}}$.`,
          ],
          explanation: `Ta có $y' = 3x^2 - ${3 * k * k} = 0 \\Leftrightarrow x = \\pm ${k}$. Vì $a = 1 > 0$, hàm số đạt cực đại tại $x = -${k}$ với $y_{\\text{CĐ}} = ${yCD}$ và đạt cực tiểu tại $x = ${k}$ với $y_{\\text{CT}} = ${yCT}$. Vậy $y_{\\text{CĐ}} - y_{\\text{CT}} = ${yCD} - (${yCT}) = ${val}$.`,
        };
      }
      const correct = `$y_{\\text{CĐ}} = ${yCD}$`;
      const { options, answer } = buildMcqOptions(rng, correct, [
        `$y_{\\text{CĐ}} = ${yCT}$`,
        `$y_{\\text{CĐ}} = ${-k}$`,
        `$y_{\\text{CĐ}} = ${yCD + 2}$`,
        `$y_{\\text{CĐ}} = ${d}$`,
      ]);
      return {
        type: 'mcq',
        level: 2,
        stem: `Giá trị cực đại của hàm số $y = ${poly}$ bằng bao nhiêu?`,
        options,
        answer,
        hints: [
          'Phân biệt kỹ "điểm cực đại của hàm số" ($x_{\\text{CĐ}}$) và "giá trị cực đại" ($y_{\\text{CĐ}}$).',
          `Giải $y' = 3x^2 - ${3 * k * k} = 0$ được $x = -${k}$ và $x = ${k}$. Lập bảng xét dấu $y'$ để thấy $y'$ đổi dấu từ $+$ sang $-$ tại $x = -${k}$.`,
          `Thay $x = -${k}$ vào công thức $y = ${poly}$ để tính $y_{\\text{CĐ}}$.`,
        ],
        explanation: `Ta có $y' = 3x^2 - ${3 * k * k} = 0 \\Leftrightarrow x = -${k}$ hoặc $x = ${k}$. Qua $x = -${k}$, $y'$ đổi dấu từ dương sang âm nên $x_{\\text{CĐ}} = -${k}$ và $y_{\\text{CĐ}} = (-${k})^3 - ${3 * k * k}(-${k})${fmtSigned(d)} = ${yCD}$.`,
      };
    },
  },

  // 3. T12.KHAOSAT.F3 — GTLN / GTNN trên đoạn
  {
    id: 'khs_minmax_segment',
    topic: 'T12.KHAOSAT',
    form: 'T12.KHAOSAT.F3',
    grade: 12,
    level: 2,
    build(rng) {
      const k = pick(rng, [1, 2]);
      const d = pick(rng, [1, 2, 3, 5]);
      const a = 0;
      const b = k + 2;
      // y = x^3 - 3k^2 x + d trên [0; k+2]
      const f = (x) => x ** 3 - 3 * k * k * x + d;
      const vals = [f(a), f(k), f(b)];
      const maxV = Math.max(...vals);
      const minV = Math.min(...vals);
      const sum = maxV + minV;
      const poly = `x^3 - ${3 * k * k}x + ${d}`;
      return {
        type: 'short',
        level: 2,
        stem: `Gọi $M$ và $m$ lần lượt là giá trị lớn nhất và giá trị nhỏ nhất của hàm số $y = ${poly}$ trên đoạn $[${a}; ${b}]$. Tính $M + m$.`,
        options: [],
        answer: String(sum),
        hints: [
          `Tính đạo hàm $y'$ và tìm các nghiệm của $y' = 0$ thuộc khoảng $(${a}; ${b})$.`,
          `Ta có $y' = 3x^2 - ${3 * k * k} = 0 \\Rightarrow x = ${k} \\in (${a}; ${b})$ (loại nghiệm $x = -${k}$).`,
          `Tính lần lượt $y(${a}), y(${k}), y(${b})$, chọn số lớn nhất là $M$, số nhỏ nhất là $m$ rồi cộng lại.`,
        ],
        explanation: `Trên đoạn $[${a}; ${b}]$, $y' = 3x^2 - ${3 * k * k} = 0 \\Leftrightarrow x = ${k}$. Ta có $y(${a}) = ${f(a)}$, $y(${k}) = ${f(k)}$, $y(${b}) = ${f(b)}$. Suy ra $M = ${maxV}$, $m = ${minV}$, do đó $M + m = ${sum}$.`,
      };
    },
  },

  // 4. T12.KHAOSAT.F4 — Đường tiệm cận hàm phân thức bậc nhất/bậc nhất
  {
    id: 'khs_asymptotes',
    topic: 'T12.KHAOSAT',
    form: 'T12.KHAOSAT.F4',
    grade: 12,
    level: 1,
    build(rng) {
      const a = pick(rng, [2, 3, 4, -2, -3]);
      const c = pick(rng, [1, 2]);
      const m = pick(rng, [-3, -2, -1, 1, 2, 3]);
      const d = -c * m; // TCĐ: x = m
      let b = pick(rng, [-5, -3, 1, 3, 5]);
      if (a * d - b * c === 0) b += 2;
      const num = `${fmtSigned(a, 'x', true)}${fmtSigned(b)}`;
      const den = `${fmtSigned(c, 'x', true)}${fmtSigned(d)}`;
      const tcn = fmtFrac(a, c);
      const correct = `$x = ${m}$ và $y = ${tcn}$`;
      const { options, answer } = buildMcqOptions(rng, correct, [
        `$x = ${-m}$ và $y = ${tcn}$`,
        `$x = ${tcn}$ và $y = ${m}$`,
        `$x = ${m}$ và $y = ${fmtFrac(b, d || 1)}$`,
        `$x = ${-m}$ và $y = ${fmtFrac(-a, c)}$`,
      ]);
      return {
        type: 'mcq',
        level: 1,
        stem: `Đồ thị hàm số $y = \\dfrac{${num}}{${den}}$ có đường tiệm cận đứng và đường tiệm cận ngang lần lượt là:`,
        options,
        answer,
        hints: [
          'Với hàm $y = \\dfrac{ax+b}{cx+d}$ ($ad - bc \\ne 0, c \\ne 0$), tiệm cận đứng là nghiệm của mẫu số $cx+d=0$.',
          `Giải mẫu số $${den} = 0$ để tìm đường tiệm cận đứng $x = x_0$.`,
          `Đường tiệm cận ngang được xác định bởi tỉ số hệ số bậc cao nhất $y = \\dfrac{a}{c}$.`,
        ],
        explanation: `Kiểm tra $ad - bc = ${a * d - b * c} \\ne 0$. Nghiệm của mẫu số $${den} = 0 \\Leftrightarrow x = ${m}$ là tiệm cận đứng. Giới hạn khi $x \\to \\pm\\infty$ là $y = \\dfrac{${a}}{${c}} = ${tcn}$ là tiệm cận ngang.`,
      };
    },
  },

  // 5. T12.NGUYENHAM.F2 — Tích phân xác định đa thức
  {
    id: 'int_poly_definite',
    topic: 'T12.NGUYENHAM',
    form: 'T12.NGUYENHAM.F2',
    grade: 12,
    level: 1,
    build(rng) {
      const a = pick(rng, [3, 6]);
      const b = pick(rng, [2, 4, -2]);
      const c = pick(rng, [-3, -1, 1, 2, 4]);
      const lo = pick(rng, [0, 1]);
      const hi = lo + pick(rng, [1, 2]);
      // F(x) = (a/3)x^3 + (b/2)x^2 + cx
      const F = (x) => (a / 3) * x ** 3 + (b / 2) * x ** 2 + c * x;
      const val = F(hi) - F(lo);
      const expr = `${a}x^2${fmtSigned(b, 'x')}${fmtSigned(c)}`;
      return {
        type: 'short',
        level: 1,
        stem: `Tính tích phân $I = \\displaystyle\\int_{${lo}}^{${hi}} (${expr})\\,\\mathrm{d}x$.`,
        options: [],
        answer: String(val),
        hints: [
          'Tìm một nguyên hàm $F(x)$ bằng công thức $\\int x^n\\,\\mathrm{d}x = \\dfrac{x^{n+1}}{n+1}$.',
          `Một nguyên hàm là $F(x) = ${a / 3 === 1 ? '' : a / 3}x^3${fmtSigned(b / 2, 'x^2')}${fmtSigned(c, 'x')}$.`,
          `Áp dụng công thức Newton–Leibniz: $I = F(${hi}) - F(${lo})$.`,
        ],
        explanation: `Ta có $I = \\left.\\left(${a / 3 === 1 ? '' : a / 3}x^3${fmtSigned(b / 2, 'x^2')}${fmtSigned(c, 'x')}\\right)\\right|_{${lo}}^{${hi}} = ${F(hi)} - (${F(lo)}) = ${val}$.`,
      };
    },
  },

  // 6. T12.NGUYENHAM.F3 — Diện tích hình phẳng
  {
    id: 'int_area_parabola',
    topic: 'T12.NGUYENHAM',
    form: 'T12.NGUYENHAM.F3',
    grade: 12,
    level: 2,
    build(rng) {
      const k = pick(rng, [1, 2, 3]);
      // y = k^2 - x^2 và trục Ox -> nghiệm -k và k -> S = 4k^3 / 3
      const num = 4 * k * k * k;
      const exactFrac = fmtFrac(num, 3);
      const accepted = num % 3 === 0 ? String(num / 3) : `${exactFrac}; ${num}/3`;
      return {
        type: 'short',
        level: 2,
        stem: `Tính diện tích $S$ của hình phẳng giới hạn bởi đồ thị hàm số $y = ${k * k} - x^2$ và trục hoành (nhập phân số dạng a/b hoặc số nguyên).`,
        options: [],
        answer: accepted,
        hints: [
          `Giải phương trình hoành độ giao điểm $${k * k} - x^2 = 0$ để tìm hai cận tích phân.`,
          `Hai giao điểm là $x = -${k}$ và $x = ${k}$. Trên $[-${k}; ${k}]$, biểu thức $${k * k} - x^2 \\ge 0$.`,
          `Tính $S = \\int_{-${k}}^{${k}} (${k * k} - x^2)\\,\\mathrm{d}x = 2\\int_{0}^{${k}} (${k * k} - x^2)\\,\\mathrm{d}x$.`,
        ],
        explanation: `Phương trình hoành độ giao điểm: $${k * k} - x^2 = 0 \\Leftrightarrow x = \\pm ${k}$. Diện tích hình phẳng là $S = \\int_{-${k}}^{${k}} (${k * k} - x^2)\\,\\mathrm{d}x = \\left.(${k * k}x - \\frac{x^3}{3})\\right|_{-${k}}^{${k}} = ${exactFrac}$.`,
      };
    },
  },

  // 7. T12.OXYZ.F1 — Khoảng cách từ điểm đến mặt phẳng
  {
    id: 'oxyz_dist_plane',
    topic: 'T12.OXYZ',
    form: 'T12.OXYZ.F1',
    grade: 12,
    level: 1,
    build(rng) {
      // Bộ ba Pytago trong không gian: (1,2,2)->3, (2,3,6)->7, (1,4,8)->9
      const triples = [
        [1, 2, 2, 3],
        [2, -1, 2, 3],
        [2, 3, -6, 7],
      ];
      const [A, B, C, norm] = pick(rng, triples);
      const x0 = pick(rng, [-2, -1, 0, 1, 2, 3]);
      const y0 = pick(rng, [-1, 0, 1, 2]);
      const z0 = pick(rng, [-2, 1, 2, 3]);
      const mult = pick(rng, [1, 2, 3]);
      const sign = pick(rng, [-1, 1]);
      // Chọn D sao cho |Ax0 + By0 + Cz0 + D| = mult * norm
      const D = sign * mult * norm - (A * x0 + B * y0 + C * z0);
      const planeEq = `${fmtSigned(A, 'x', true)}${fmtSigned(B, 'y')}${fmtSigned(C, 'z')}${fmtSigned(D)} = 0`;
      return {
        type: 'short',
        level: 1,
        stem: `Trong không gian $Oxyz$, tính khoảng cách từ điểm $M(${x0}; ${y0}; ${z0})$ đến mặt phẳng $(P): ${planeEq}$.`,
        options: [],
        answer: String(mult),
        hints: [
          'Áp dụng công thức $d(M, (P)) = \\dfrac{|Ax_0 + By_0 + Cz_0 + D|}{\\sqrt{A^2 + B^2 + C^2}}$.',
          `Độ dài vectơ pháp tuyến là $\\sqrt{(${A})^2 + (${B})^2 + (${C})^2} = ${norm}$.`,
          `Thay tọa độ $M(${x0}; ${y0}; ${z0})$ vào vế trái phương trình $(P)$, lấy trị tuyệt đối rồi chia cho $${norm}$.`,
        ],
        explanation: `Ta có $d(M, (P)) = \\dfrac{|${A}\\cdot(${x0}) + (${B})\\cdot(${y0}) + (${C})\\cdot(${z0}) + (${D})|}{\\sqrt{${A * A} + ${B * B} + ${C * C}}} = \\dfrac{${mult * norm}}{${norm}} = ${mult}$.`,
      };
    },
  },

  // 8. T12.OXYZ.F4 — Tâm và bán kính mặt cầu
  {
    id: 'oxyz_sphere_radius',
    topic: 'T12.OXYZ',
    form: 'T12.OXYZ.F4',
    grade: 12,
    level: 1,
    build(rng) {
      const a = pick(rng, [-2, -1, 1, 2, 3]);
      const b = pick(rng, [-2, 0, 1, 2]);
      const c = pick(rng, [-3, -1, 1, 2]);
      const R = pick(rng, [2, 3, 4, 5]);
      const d = a * a + b * b + c * c - R * R;
      const eq = `x^2 + y^2 + z^2${fmtSigned(-2 * a, 'x')}${fmtSigned(-2 * b, 'y')}${fmtSigned(-2 * c, 'z')}${fmtSigned(d)} = 0`;
      const correct = `$R = ${R}$`;
      const { options, answer } = buildMcqOptions(rng, correct, [
        `$R = ${R * R}$`,
        `$R = ${R + 1}$`,
        `$R = ${Math.max(1, R - 1)}$`,
        `$R = ${Math.abs(d) || R + 2}$`,
      ]);
      return {
        type: 'mcq',
        level: 1,
        stem: `Trong không gian $Oxyz$, cho mặt cầu $(S): ${eq}$. Bán kính $R$ của mặt cầu $(S)$ bằng:`,
        options,
        answer,
        hints: [
          'Từ dạng khai triển $x^2 + y^2 + z^2 - 2ax - 2by - 2cz + d = 0$, chia hệ số của $x, y, z$ cho $-2$ để tìm tâm $I(a; b; c)$.',
          `Tâm mặt cầu là $I(${a}; ${b}; ${c})$ và hệ số tự do $d = ${d}$.`,
          'Áp dụng công thức bán kính $R = \\sqrt{a^2 + b^2 + c^2 - d}$.',
        ],
        explanation: `Mặt cầu $(S)$ có tâm $I(${a}; ${b}; ${c})$ và $d = ${d}$. Do đó $R = \\sqrt{(${a})^2 + (${b})^2 + (${c})^2 - (${d})} = \\sqrt{${R * R}} = ${R}$.`,
      };
    },
  },

  // 9. T12.XSDK.F1 — Xác suất có điều kiện
  {
    id: 'xsdk_conditional',
    topic: 'T12.XSDK',
    form: 'T12.XSDK.F1',
    grade: 12,
    level: 2,
    build(rng) {
      const pABNum = pick(rng, [1, 2, 3]);
      const pBNum = pick(rng, [4, 5, 6, 8]);
      const denom = 10;
      const pAB = (pABNum / denom).toFixed(1).replace('.', ',');
      const pB = (pBNum / denom).toFixed(1).replace('.', ',');
      const frac = fmtFrac(pABNum, pBNum);
      const dec = pABNum / pBNum;
      const accepted = `${frac}; ${pABNum}/${pBNum}; ${Number(dec.toFixed(4))}`;
      return {
        type: 'short',
        level: 2,
        stem: `Cho hai biến cố $A$ và $B$ với $P(B) = ${pB}$ và $P(A \\cap B) = ${pAB}$. Tính xác suất có điều kiện $P(A \\mid B)$ (nhập phân số tối giản a/b hoặc số thập phân).`,
        options: [],
        answer: accepted,
        hints: [
          'Nhớ lại định nghĩa xác suất có điều kiện của biến cố $A$ khi biết biến cố $B$ đã xảy ra.',
          'Công thức: $P(A \\mid B) = \\dfrac{P(A \\cap B)}{P(B)}$ (với $P(B) > 0$).',
          `Thay $P(A \\cap B) = \\dfrac{${pABNum}}{10}$ và $P(B) = \\dfrac{${pBNum}}{10}$ rồi rút gọn phân số.`,
        ],
        explanation: `Áp dụng công thức xác suất có điều kiện: $P(A \\mid B) = \\dfrac{P(A \\cap B)}{P(B)} = \\dfrac{${pAB}}{${pB}} = ${frac}$.`,
      };
    },
  },

  // 10. T11.DAOHAM.F1 — Tính đạo hàm tại điểm
  {
    id: 'daoham_at_point',
    topic: 'T11.DAOHAM',
    form: 'T11.DAOHAM.F1',
    grade: 11,
    level: 1,
    build(rng) {
      const a = pick(rng, [1, 2, 3]);
      const b = pick(rng, [-3, -2, 2, 4]);
      const c = pick(rng, [-5, -1, 3, 5]);
      const x0 = pick(rng, [-1, 1, 2]);
      const val = 3 * a * x0 * x0 + 2 * b * x0 + c;
      const poly = `${fmtSigned(a, 'x^3', true)}${fmtSigned(b, 'x^2')}${fmtSigned(c, 'x')} + 7`;
      return {
        type: 'short',
        level: 1,
        stem: `Cho hàm số $f(x) = ${poly}$. Tính giá trị đạo hàm $f'(${x0})$.`,
        options: [],
        answer: String(val),
        hints: [
          'Áp dụng quy tắc đạo hàm tổng và công thức $(x^n)\' = n x^{n-1}$.',
          `Ta thu được $f'(x) = ${3 * a}x^2${fmtSigned(2 * b, 'x')}${fmtSigned(c)}$.`,
          `Thay $x = ${x0}$ vào biểu thức $f'(x)$ vừa tìm được.`,
        ],
        explanation: `Ta có $f'(x) = ${3 * a}x^2${fmtSigned(2 * b, 'x')}${fmtSigned(c)}$. Thay $x = ${x0}$: $f'(${x0}) = ${3 * a}\\cdot(${x0})^2${fmtSigned(2 * b, `\\cdot(${x0})`)}${fmtSigned(c)} = ${val}$.`,
      };
    },
  },

  // 11. T11.DAYSO.F2 — Cấp số cộng
  {
    id: 'dayso_csc',
    topic: 'T11.DAYSO',
    form: 'T11.DAYSO.F2',
    grade: 11,
    level: 1,
    build(rng) {
      const u1 = pick(rng, [-3, -1, 2, 3, 5]);
      const d = pick(rng, [-4, -2, 2, 3, 4]);
      const n = pick(rng, [8, 10, 12, 15]);
      const un = u1 + (n - 1) * d;
      return {
        type: 'short',
        level: 1,
        stem: `Cho cấp số cộng $(u_n)$ có số hạng đầu $u_1 = ${u1}$ và công sai $d = ${d}$. Tính số hạng $u_{${n}}$.`,
        options: [],
        answer: String(un),
        hints: [
          'Dùng công thức số hạng tổng quát của cấp số cộng: $u_n = u_1 + (n - 1)d$.',
          `Lưu ý hệ số nhân với công sai $d$ là $n - 1 = ${n - 1}$ (tránh nhầm thành $${n}$).`,
          `Thay $u_1 = ${u1}, d = ${d}$ vào biểu thức $${u1} + ${n - 1} \\cdot (${d})$.`,
        ],
        explanation: `Theo công thức cấp số cộng: $u_{${n}} = u_1 + (${n} - 1)d = ${u1} + ${n - 1}\\cdot(${d}) = ${un}$.`,
      };
    },
  },

  // 12. T10.HAMBAC2.F2 — Đỉnh Parabol
  {
    id: 'hambac2_vertex',
    topic: 'T10.HAMBAC2',
    form: 'T10.HAMBAC2.F2',
    grade: 10,
    level: 1,
    build(rng) {
      const a = pick(rng, [1, 2, -1, -2]);
      const xv = pick(rng, [-2, -1, 1, 2, 3]);
      const yv = pick(rng, [-4, -2, 1, 3, 5]);
      // y = a(x - xv)^2 + yv = ax^2 - 2a xv x + (a xv^2 + yv)
      const b = -2 * a * xv;
      const c = a * xv * xv + yv;
      const poly = `${fmtSigned(a, 'x^2', true)}${fmtSigned(b, 'x')}${fmtSigned(c)}`;
      const correct = `$I(${xv}; ${yv})$`;
      const { options, answer } = buildMcqOptions(rng, correct, [
        `$I(${-xv}; ${yv})$`,
        `$I(${xv}; ${-yv})$`,
        `$I(${2 * xv}; ${yv})$`,
        `$I(${xv}; ${c})$`,
      ]);
      return {
        type: 'mcq',
        level: 1,
        stem: `Tọa độ đỉnh $I$ của parabol $(P): y = ${poly}$ là:`,
        options,
        answer,
        hints: [
          'Với parabol $y = ax^2 + bx + c$ ($a \\ne 0$), hoành độ đỉnh là $x_I = -\\dfrac{b}{2a}$.',
          `Thay $a = ${a}, b = ${b}$ vào công thức để tìm $x_I$.`,
          `Thay hoành độ $x_I = ${xv}$ vừa tìm được vào phương trình parabol để tính tung độ $y_I$.`,
        ],
        explanation: `Hoành độ đỉnh $x_I = -\\dfrac{${b}}{2\\cdot(${a})} = ${xv}$. Tung độ đỉnh $y_I = (${a})\\cdot(${xv})^2${fmtSigned(b, `\\cdot(${xv})`)}${fmtSigned(c)} = ${yv}$. Vậy $I(${xv}; ${yv})$.`,
      };
    },
  },
];

// ───────────────────────── BỘ NHỚ TẠM CÂU SINH ĐỘNG ─────────────────────────
const GENERATED_STORE = new Map();
const MAX_GENERATED_STORE = 600;
const GENERATED_TTL_MS = 1000 * 60 * 60 * 3; // 3 giờ

function pruneGeneratedStore() {
  const cutoff = Date.now() - GENERATED_TTL_MS;
  for (const [k, v] of GENERATED_STORE) {
    if (v.createdAt < cutoff || GENERATED_STORE.size > MAX_GENERATED_STORE) {
      GENERATED_STORE.delete(k);
    } else {
      break;
    }
  }
}

export function storeGeneratedQuestion(userId, q) {
  pruneGeneratedStore();
  const genId = `gen_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  GENERATED_STORE.set(genId, { userId, question: q, createdAt: Date.now() });
  return genId;
}

export function getGeneratedQuestion(genId, userId) {
  const entry = GENERATED_STORE.get(String(genId ?? ''));
  if (!entry) return null;
  if (userId != null && entry.userId !== userId) return null;
  return entry.question;
}

export function generateParametricQuestion({ topic, form, grade, level, seed } = {}) {
  let pool = TEMPLATES;
  if (form && FORM_BY_CODE[form]) {
    const exactForm = pool.filter((t) => t.form === form);
    if (exactForm.length) pool = exactForm;
  }
  if (pool === TEMPLATES && topic && topic !== 'all') {
    const byTopic = pool.filter((t) => t.topic === topic);
    if (byTopic.length) pool = byTopic;
  }
  if (pool === TEMPLATES && grade) {
    const byGrade = pool.filter((t) => t.grade === Number(grade));
    if (byGrade.length) pool = byGrade;
  }
  if (level && [1, 2, 3].includes(Number(level))) {
    const byLevel = pool.filter((t) => t.level === Number(level));
    if (byLevel.length) pool = byLevel;
  }

  const rng = mulberry32(seedToInt(seed));
  const tpl = pick(rng, pool);
  const built = tpl.build(rng);
  const topicMeta = TOPIC_BY_CODE[tpl.topic];

  return {
    id: 0,
    templateId: tpl.id,
    isGenerated: true,
    type: built.type,
    topic: tpl.topic,
    topicName: topicMeta?.name || tpl.topic,
    form: tpl.form,
    formName: formName(tpl.form),
    grade: tpl.grade,
    strand: topicMeta?.strand || 'DS',
    level: built.level ?? tpl.level,
    stem: built.stem,
    options: built.options ?? [],
    answer: built.answer,
    hints: built.hints,
    explanation: built.explanation,
  };
}

export function supportedParametricForms() {
  return [...new Set(TEMPLATES.map((t) => t.form))];
}

// ───────────────────────── GỢI Ý 3 BƯỚC CHO CÂU TỪ NGÂN HÀNG ─────────────────────────
const FORM_HINT_SEEDS = {
  'T12.KHAOSAT.F1': [
    'Xác định tập xác định, sau đó tính đạo hàm $y\'$ và giải phương trình $y\' = 0$.',
    'Lập bảng xét dấu của $y\'$ dựa vào quy tắc dấu tam thức hoặc thử giá trị đại diện trong từng khoảng.',
  ],
  'T12.KHAOSAT.F2': [
    'Tìm tập xác định và giải $y\' = 0$ (hoặc điểm không xác định của $y\'$).',
    'Kiểm tra xem $y\'$ có đổi dấu qua điểm nghi ngờ không: $+$ sang $-$ là cực đại, $-$ sang $+$ là cực tiểu.',
  ],
  'T12.KHAOSAT.F3': [
    'Nếu tìm GTLN/GTNN trên đoạn $[a; b]$, chỉ cần tính giá trị tại hai đầu mút và các điểm $x_0 \\in (a; b)$ thỏa $y\'(x_0)=0$.',
    'So sánh trực tiếp các giá trị vừa tính để chốt $M = \\max$ và $m = \\min$.',
  ],
  'T12.KHAOSAT.F4': [
    'Tiệm cận đứng xuất hiện tại nghiệm mẫu làm giới hạn ra $\\pm\\infty$; tiệm cận ngang là giới hạn khi $x \\to \\pm\\infty$.',
    'Kiểm tra xem nghiệm của mẫu có bị triệt tiêu bởi tử số hay không trước khi kết luận tiệm cận đứng.',
  ],
  'T12.NGUYENHAM.F1': [
    'Phân tích biểu thức dưới dấu tích phân về các hàm cơ bản trong bảng nguyên hàm.',
    'Nếu đề cho điều kiện $F(x_0) = y_0$, thay $x = x_0$ để tìm hằng số $C$.',
  ],
  'T12.NGUYENHAM.F2': [
    'Tìm một nguyên hàm $F(x)$ của hàm dưới dấu tích phân rồi áp dụng $I = F(b) - F(a)$.',
    'Với bài toán dùng tính chất tích phân, chú ý tách cận $\\int_a^c = \\int_a^b + \\int_b^c$ hoặc đổi dấu khi đảo cận.',
  ],
  'T12.OXYZ.F1': [
    'Đọc ngay tọa độ vectơ pháp tuyến $\\vec{n} = (A; B; C)$ từ hệ số của $x, y, z$ trong phương trình mặt phẳng.',
    'Áp dụng công thức khoảng cách $d(M, (P)) = \\dfrac{|Ax_0 + By_0 + Cz_0 + D|}{\\sqrt{A^2+B^2+C^2}}$.',
  ],
  'T12.OXYZ.F4': [
    'Xác định tâm $I(a; b; c)$ và bán kính $R$ từ phương trình chính tắc hoặc khai triển mặt cầu.',
    'Kiểm tra điều kiện tồn tại mặt cầu $a^2 + b^2 + c^2 - d > 0$ nếu có tham số.',
  ],
  'T12.XSDK.F1': [
    'Gọi tên rõ biến cố điều kiện (đã biết xảy ra) đặt ở mẫu số của công thức $P(A\\mid B) = \\dfrac{P(A\\cap B)}{P(B)}$.',
    'Kiểm tra xem phép thử có hoàn lại hay không hoàn lại để cập nhật đúng số phần tử còn lại.',
  ],
};

export function buildBankQuestionHints(q) {
  if (Array.isArray(q.hints) && q.hints.length) return q.hints;
  const fName = q.form ? formName(q.form) : null;
  const tName = TOPIC_BY_CODE[q.topic]?.name || 'chuyên đề hiện tại';
  const seed = q.form && FORM_HINT_SEEDS[q.form] ? FORM_HINT_SEEDS[q.form] : null;

  const step1 = seed
    ? seed[0]
    : `Nhận diện dạng bài: ${fName || tName}. Đọc kỹ dữ kiện đề bài và viết ra công thức cốt lõi trước khi tính.`;

  const step2 = seed
    ? seed[1]
    : 'Thay lần lượt các giả thiết vào công thức trung gian, chú ý điều kiện xác định và dấu đại số ở mỗi bước biến đổi.';

  // Bước 3: trích 1 câu mở đầu hướng giải từ explanation (nếu có) mà không để lộ đáp án A/B/C/D cuối cùng
  let step3 = 'Kiểm tra lại kết quả tính toán ở bước cuối, đối chiếu đơn vị và yêu cầu chính xác của đề trước khi chốt.';
  if (typeof q.explanation === 'string' && q.explanation.trim().length > 24) {
    const firstSentence = q.explanation
      .trim()
      .split(/(?<=[.!?])\s+/)[0]
      ?.replace(/chọn\s*(đáp án\s*)?[A-D]\.?/gi, '')
      .trim();
    if (firstSentence && firstSentence.length >= 16 && firstSentence.length <= 220) {
      step3 = `Gợi ý triển khai: ${firstSentence}`;
    }
  }
  return [step1, step2, step3];
}

// ───────────────────────── CHẤM TƯƠNG ĐƯƠNG BIỂU THỨC TOÁN ─────────────────────────
function expandPlainMath(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/,/g, '.')
    .replace(/\bsqrt\(([^)]+)\)/gi, '\\sqrt{$1}')
    .replace(/\bpi\b/gi, '\\pi');
}

export function gradeShortEquivalent(studentRaw, expectedRaw) {
  const s = String(studentRaw ?? '').trim();
  if (!normalizeShort(s)) return { equivalent: false, method: 'blank' };
  if (shortMatches(expectedRaw, s)) return { equivalent: true, method: 'exact_or_numeric' };

  const expandedStudent = expandPlainMath(s);
  if (shortMatches(expectedRaw, expandedStudent)) return { equivalent: true, method: 'normalized_math' };

  for (const ans of String(expectedRaw ?? '').split(';').map((x) => x.trim()).filter(Boolean)) {
    const expandedAns = expandPlainMath(ans);
    const eq = verifyMathEquivalence(expandedAns, expandedStudent);
    if (eq.valid && eq.equivalent) return { equivalent: true, method: 'symbolic_ce' };
  }
  return { equivalent: false, method: 'mismatch' };
}

// ───────────────────────── ĐÁNH GIÁ NHỊP TỐC ĐỘ CHUẨN THPT 90 PHÚT ─────────────────────────
export function assessPace(seconds, level = 1, type = 'mcq') {
  const sec = Math.max(1, Math.round(Number(seconds) || 15));
  const baseByType =
    type === 'tf'
      ? { 1: 150, 2: 210, 3: 270 }
      : type === 'short'
        ? { 1: 90, 2: 150, 3: 240 }
        : { 1: 45, 2: 90, 3: 150 };
  const targetSec = baseByType[level] ?? 90;

  if (sec <= Math.round(targetSec * 0.65)) {
    return { status: 'fast', label: `Nhanh (${sec}s / chuẩn ${targetSec}s)`, targetSec, seconds: sec };
  }
  if (sec <= Math.round(targetSec * 1.35)) {
    return { status: 'good', label: `Đúng nhịp thi (${sec}s / chuẩn ${targetSec}s)`, targetSec, seconds: sec };
  }
  return { status: 'slow', label: `Hơi chậm (${sec}s / chuẩn ${targetSec}s)`, targetSec, seconds: sec };
}
