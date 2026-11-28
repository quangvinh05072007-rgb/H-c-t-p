// Động cơ toán học thuần (pure functions) cho Phòng thí nghiệm đồ thị trực quan (Interactive Math Lab)
// Không phụ thuộc React/DOM — kiểm thử trực tiếp bằng node:test / tsx.

export type MathLabKind = 'cubic' | 'rational' | 'integral' | 'unit_circle';

export type Point2D = { x: number; y: number };

export type CubicMonotonicInterval = {
  from: string;
  to: string;
  sign: '+' | '-';
  trend: 'up' | 'down';
};

export type CubicAnalysis = {
  a: number;
  b: number;
  c: number;
  d: number;
  isQuadratic: boolean;
  extrema: { kind: 'max' | 'min'; x: number; y: number }[];
  inflection: Point2D | null;
  intervals: CubicMonotonicInterval[];
  points: Point2D[];
  derivativeFormula: string;
  equationFormula: string;
};

export type RationalAnalysis = {
  a: number;
  b: number;
  c: number;
  d: number;
  determinant: number;
  verticalAsymptote: number | null;
  horizontalAsymptote: number | null;
  monotonic: 'up' | 'down' | 'constant';
  leftBranch: Point2D[];
  rightBranch: Point2D[];
};

export type IntegralFnId = 'quad' | 'shifted_quad' | 'sine';

export type IntegralRect = {
  x0: number;
  x1: number;
  mid: number;
  height: number;
};

export type IntegralAnalysis = {
  fnId: IntegralFnId;
  fnLabel: string;
  a: number;
  b: number;
  n: number;
  exactArea: number;
  riemannSum: number;
  absError: number;
  rects: IntegralRect[];
  curvePoints: Point2D[];
};

export type UnitCircleAnalysis = {
  deg: number;
  normDeg: number;
  rad: number;
  radLabel: string;
  sin: number;
  cos: number;
  tan: number | null;
  quadrant: string;
};

function round(v: number, digits = 3): number {
  const f = 10 ** digits;
  const r = Math.round(v * f) / f;
  return Object.is(r, -0) ? 0 : r;
}

function fmtNum(n: number): string {
  const r = round(n, 2);
  return Object.is(r, -0) ? '0' : String(r);
}

function fmtTerm(coef: number, v: string, first = false): string {
  const r = round(coef, 2);
  if (r === 0) return '';
  const sign = r > 0 ? (first ? '' : ' + ') : first ? '-' : ' - ';
  const abs = Math.abs(r);
  const num = v && abs === 1 ? '' : String(abs);
  return `${sign}${num}${v}`;
}

export function getLabsForTopic(topicCode: string): MathLabKind[] {
  switch (topicCode) {
    case 'T12.KHAOSAT':
      return ['cubic', 'rational'];
    case 'T12.NGUYENHAM':
      return ['integral'];
    case 'T11.DAOHAM':
      return ['cubic'];
    case 'T11.LUONGGIAC':
    case 'T10.HTL':
      return ['unit_circle'];
    case 'T10.HAMBAC2':
      return ['cubic'];
    default:
      return [];
  }
}

export function analyzeCubic(
  a: number,
  b: number,
  c: number,
  d: number,
  xMin = -5,
  xMax = 5,
  samples = 160,
): CubicAnalysis {
  const f = (x: number) => a * x ** 3 + b * x ** 2 + c * x + d;
  const fpp = (x: number) => 6 * a * x + 2 * b;
  const isQuadratic = Math.abs(a) < 1e-6;

  const extrema: { kind: 'max' | 'min'; x: number; y: number }[] = [];
  const intervals: CubicMonotonicInterval[] = [];
  let inflection: Point2D | null = null;

  if (!isQuadratic) {
    const ix = -b / (3 * a);
    inflection = { x: round(ix), y: round(f(ix)) };
    // y' = 3ax^2 + 2bx + c
    const delta = 4 * b * b - 12 * a * c;
    if (delta > 1e-6) {
      const sq = Math.sqrt(delta);
      const r1 = (-2 * b - sq) / (6 * a);
      const r2 = (-2 * b + sq) / (6 * a);
      const [x1, x2] = r1 < r2 ? [r1, r2] : [r2, r1];
      const pushExt = (x: number) => {
        const sec = fpp(x);
        extrema.push({ kind: sec < 0 ? 'max' : 'min', x: round(x), y: round(f(x)) });
      };
      pushExt(x1);
      pushExt(x2);

      const outerSign: '+' | '-' = a > 0 ? '+' : '-';
      const innerSign: '+' | '-' = a > 0 ? '-' : '+';
      intervals.push(
        { from: '-∞', to: fmtNum(x1), sign: outerSign, trend: outerSign === '+' ? 'up' : 'down' },
        { from: fmtNum(x1), to: fmtNum(x2), sign: innerSign, trend: innerSign === '+' ? 'up' : 'down' },
        { from: fmtNum(x2), to: '+∞', sign: outerSign, trend: outerSign === '+' ? 'up' : 'down' },
      );
    } else {
      const s: '+' | '-' = a > 0 ? '+' : '-';
      intervals.push({ from: '-∞', to: '+∞', sign: s, trend: s === '+' ? 'up' : 'down' });
    }
  } else if (Math.abs(b) > 1e-6) {
    // Parabol y = bx^2 + cx + d
    const vx = -c / (2 * b);
    extrema.push({ kind: b > 0 ? 'min' : 'max', x: round(vx), y: round(f(vx)) });
    const leftSign: '+' | '-' = b > 0 ? '-' : '+';
    const rightSign: '+' | '-' = b > 0 ? '+' : '-';
    intervals.push(
      { from: '-∞', to: fmtNum(vx), sign: leftSign, trend: leftSign === '+' ? 'up' : 'down' },
      { from: fmtNum(vx), to: '+∞', sign: rightSign, trend: rightSign === '+' ? 'up' : 'down' },
    );
  } else {
    const s: '+' | '-' = c >= 0 ? '+' : '-';
    intervals.push({ from: '-∞', to: '+∞', sign: s, trend: s === '+' ? 'up' : 'down' });
  }

  const points: Point2D[] = [];
  for (let i = 0; i <= samples; i++) {
    const x = xMin + ((xMax - xMin) * i) / samples;
    points.push({ x: round(x, 4), y: round(f(x), 4) });
  }

  const eqParts = [
    fmtTerm(a, 'x³', true),
    fmtTerm(b, 'x²', Math.abs(a) < 1e-6),
    fmtTerm(c, 'x', Math.abs(a) < 1e-6 && Math.abs(b) < 1e-6),
    fmtTerm(d, '', Math.abs(a) < 1e-6 && Math.abs(b) < 1e-6 && Math.abs(c) < 1e-6),
  ]
    .filter(Boolean)
    .join('');

  const derParts = [
    fmtTerm(3 * a, 'x²', true),
    fmtTerm(2 * b, 'x', Math.abs(a) < 1e-6),
    fmtTerm(c, '', Math.abs(a) < 1e-6 && Math.abs(b) < 1e-6),
  ]
    .filter(Boolean)
    .join('');

  return {
    a,
    b,
    c,
    d,
    isQuadratic,
    extrema,
    inflection,
    intervals,
    points,
    equationFormula: `y = ${eqParts || '0'}`,
    derivativeFormula: `y' = ${derParts || '0'}`,
  };
}

export function analyzeRational(
  a: number,
  b: number,
  c: number,
  d: number,
  xMin = -6,
  xMax = 6,
  samplesPerBranch = 90,
): RationalAnalysis {
  const det = round(a * d - b * c, 4);
  const hasAsymptote = Math.abs(c) > 1e-6;
  const va = hasAsymptote ? round(-d / c, 4) : null;
  const ha = hasAsymptote ? round(a / c, 4) : null;
  const monotonic: 'up' | 'down' | 'constant' =
    Math.abs(det) < 1e-6 ? 'constant' : det > 0 ? 'up' : 'down';

  const evalFn = (x: number) => (a * x + b) / (c * x + d);
  const leftBranch: Point2D[] = [];
  const rightBranch: Point2D[] = [];

  if (va !== null) {
    const eps = 0.08;
    const leftEnd = Math.min(xMax, va - eps);
    if (leftEnd > xMin) {
      for (let i = 0; i <= samplesPerBranch; i++) {
        const x = xMin + ((leftEnd - xMin) * i) / samplesPerBranch;
        const y = evalFn(x);
        if (Math.abs(y) <= 18) leftBranch.push({ x: round(x, 4), y: round(y, 4) });
      }
    }
    const rightStart = Math.max(xMin, va + eps);
    if (xMax > rightStart) {
      for (let i = 0; i <= samplesPerBranch; i++) {
        const x = rightStart + ((xMax - rightStart) * i) / samplesPerBranch;
        const y = evalFn(x);
        if (Math.abs(y) <= 18) rightBranch.push({ x: round(x, 4), y: round(y, 4) });
      }
    }
  } else if (Math.abs(d) > 1e-6) {
    for (let i = 0; i <= samplesPerBranch; i++) {
      const x = xMin + ((xMax - xMin) * i) / samplesPerBranch;
      leftBranch.push({ x: round(x, 4), y: round(evalFn(x), 4) });
    }
  }

  return {
    a,
    b,
    c,
    d,
    determinant: det,
    verticalAsymptote: va,
    horizontalAsymptote: ha,
    monotonic,
    leftBranch,
    rightBranch,
  };
}

const INTEGRAL_FNS: Record<
  IntegralFnId,
  { label: string; f: (x: number) => number; F: (x: number) => number }
> = {
  quad: {
    label: 'f(x) = 0.5x² + 0.5',
    f: (x) => 0.5 * x * x + 0.5,
    F: (x) => (x ** 3) / 6 + 0.5 * x,
  },
  shifted_quad: {
    label: 'f(x) = 4 - 0.5x²',
    f: (x) => 4 - 0.5 * x * x,
    F: (x) => 4 * x - (x ** 3) / 6,
  },
  sine: {
    label: 'f(x) = sin(x) + 1.5',
    f: (x) => Math.sin(x) + 1.5,
    F: (x) => -Math.cos(x) + 1.5 * x,
  },
};

export function analyzeIntegral(
  fnId: IntegralFnId,
  a: number,
  b: number,
  n: number,
  xMin = -3,
  xMax = 4,
): IntegralAnalysis {
  const def = INTEGRAL_FNS[fnId] ?? INTEGRAL_FNS.quad;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const count = Math.max(1, Math.min(60, Math.round(n)));
  const exact = def.F(hi) - def.F(lo);
  const dx = (hi - lo) / count;

  const rects: IntegralRect[] = [];
  let riemann = 0;
  for (let i = 0; i < count; i++) {
    const x0 = lo + i * dx;
    const x1 = x0 + dx;
    const mid = (x0 + x1) / 2;
    const h = def.f(mid);
    riemann += h * dx;
    rects.push({ x0: round(x0, 4), x1: round(x1, 4), mid: round(mid, 4), height: round(h, 4) });
  }

  const curvePoints: Point2D[] = [];
  const samples = 140;
  for (let i = 0; i <= samples; i++) {
    const x = xMin + ((xMax - xMin) * i) / samples;
    curvePoints.push({ x: round(x, 4), y: round(def.f(x), 4) });
  }

  return {
    fnId,
    fnLabel: def.label,
    a: lo,
    b: hi,
    n: count,
    exactArea: round(exact, 4),
    riemannSum: round(riemann, 4),
    absError: round(Math.abs(exact - riemann), 4),
    rects,
    curvePoints,
  };
}

const SPECIAL_RAD_LABELS: Record<number, string> = {
  0: '0',
  30: 'π/6',
  45: 'π/4',
  60: 'π/3',
  90: 'π/2',
  120: '2π/3',
  135: '3π/4',
  150: '5π/6',
  180: 'π',
  210: '7π/6',
  225: '5π/4',
  240: '4π/3',
  270: '3π/2',
  300: '5π/3',
  315: '7π/4',
  330: '11π/6',
  360: '2π',
};

export function analyzeUnitCircle(deg: number): UnitCircleAnalysis {
  const normDeg = ((deg % 360) + 360) % 360;
  const rad = (normDeg * Math.PI) / 180;
  const s = Math.sin(rad);
  const c = Math.cos(rad);
  const tan = Math.abs(c) < 1e-6 ? null : round(s / c, 4);

  const quadrant =
    normDeg === 0 || normDeg === 90 || normDeg === 180 || normDeg === 270
      ? 'Trên trục tọa độ'
      : normDeg < 90
        ? 'Góc phần tư I (sin > 0, cos > 0)'
        : normDeg < 180
          ? 'Góc phần tư II (sin > 0, cos < 0)'
          : normDeg < 270
            ? 'Góc phần tư III (sin < 0, cos < 0)'
            : 'Góc phần tư IV (sin < 0, cos > 0)';

  return {
    deg,
    normDeg,
    rad: round(rad, 4),
    radLabel: SPECIAL_RAD_LABELS[normDeg] ?? `${round(rad / Math.PI, 2)}π`,
    sin: round(s, 4),
    cos: round(c, 4),
    tan,
    quadrant,
  };
}
