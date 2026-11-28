import { useMemo, useState } from 'react';
import { RotateCcw, Sliders } from 'lucide-react';
import {
  analyzeCubic,
  analyzeIntegral,
  analyzeRational,
  analyzeUnitCircle,
  getLabsForTopic,
  IntegralFnId,
  MathLabKind,
  Point2D,
} from '../../utils/mathLabEngine';

const LAB_LABELS: Record<MathLabKind, string> = {
  cubic: 'Đồ thị & cực trị',
  rational: 'Phân thức & tiệm cận',
  integral: 'Tích phân & tổng Riemann',
  unit_circle: 'Đường tròn lượng giác',
};

function pointsToSvgPath(
  pts: Point2D[],
  toSvgX: (x: number) => number,
  toSvgY: (y: number) => number,
  yMin: number,
  yMax: number,
): string {
  const segments: string[] = [];
  let penDown = false;
  for (const p of pts) {
    if (!Number.isFinite(p.y) || p.y < yMin - 4 || p.y > yMax + 4) {
      penDown = false;
      continue;
    }
    const sx = toSvgX(p.x);
    const sy = toSvgY(p.y);
    segments.push(`${penDown ? 'L' : 'M'} ${sx.toFixed(1)} ${sy.toFixed(1)}`);
    penDown = true;
  }
  return segments.join(' ');
}

function CoordinateGrid({
  w,
  h,
  xMin,
  xMax,
  yMin,
  yMax,
  toSvgX,
  toSvgY,
}: {
  w: number;
  h: number;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  toSvgX: (x: number) => number;
  toSvgY: (y: number) => number;
}) {
  const xTicks: number[] = [];
  for (let x = Math.ceil(xMin); x <= Math.floor(xMax); x++) xTicks.push(x);
  const yTicks: number[] = [];
  for (let y = Math.ceil(yMin); y <= Math.floor(yMax); y++) yTicks.push(y);

  const axisX = toSvgY(0);
  const axisY = toSvgX(0);

  return (
    <g>
      {xTicks.map((x) => (
        <line
          key={`gx-${x}`}
          x1={toSvgX(x)}
          y1={0}
          x2={toSvgX(x)}
          y2={h}
          className={x === 0 ? 'ml-axis' : 'ml-grid'}
        />
      ))}
      {yTicks.map((y) => (
        <line
          key={`gy-${y}`}
          x1={0}
          y1={toSvgY(y)}
          x2={w}
          y2={toSvgY(y)}
          className={y === 0 ? 'ml-axis' : 'ml-grid'}
        />
      ))}
      {xTicks
        .filter((x) => x !== 0 && x % 2 === 0)
        .map((x) => (
          <text
            key={`tx-${x}`}
            x={toSvgX(x)}
            y={Math.min(h - 6, Math.max(14, axisX + 14))}
            textAnchor="middle"
            className="ml-tick"
          >
            {x}
          </text>
        ))}
      {yTicks
        .filter((y) => y !== 0 && y % 2 === 0)
        .map((y) => (
          <text
            key={`ty-${y}`}
            x={Math.min(w - 10, Math.max(14, axisY - 8))}
            y={toSvgY(y) + 3.5}
            textAnchor="end"
            className="ml-tick"
          >
            {y}
          </text>
        ))}
      <text x={w - 10} y={Math.max(14, axisX - 7)} textAnchor="end" className="ml-axis-label">
        x
      </text>
      <text x={Math.min(w - 14, axisY + 10)} y={14} textAnchor="start" className="ml-axis-label">
        y
      </text>
    </g>
  );
}

function CubicLab({ isQuadraticDefault }: { isQuadraticDefault: boolean }) {
  const [a, setA] = useState(isQuadraticDefault ? 0 : 1);
  const [b, setB] = useState(isQuadraticDefault ? 1 : 0);
  const [c, setC] = useState(isQuadraticDefault ? -2 : -3);
  const [d, setD] = useState(isQuadraticDefault ? -1 : 1);

  const w = 420;
  const h = 290;
  const xMin = -5;
  const xMax = 5;
  const yMin = -6;
  const yMax = 6;
  const toSvgX = (x: number) => ((x - xMin) / (xMax - xMin)) * w;
  const toSvgY = (y: number) => h - ((y - yMin) / (yMax - yMin)) * h;

  const data = useMemo(() => analyzeCubic(a, b, c, d, xMin, xMax, 180), [a, b, c, d]);
  const pathD = useMemo(() => pointsToSvgPath(data.points, toSvgX, toSvgY, yMin, yMax), [data.points]);

  const reset = () => {
    setA(isQuadraticDefault ? 0 : 1);
    setB(isQuadraticDefault ? 1 : 0);
    setC(isQuadraticDefault ? -2 : -3);
    setD(isQuadraticDefault ? -1 : 1);
  };

  return (
    <div className="ml-body">
      <div className="ml-stage-col">
        <div className="ml-formula-bar tabular-nums">
          <strong>{data.equationFormula}</strong>
          <span className="ml-sep">·</span>
          <span className="muted">{data.derivativeFormula}</span>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="ml-svg" role="img" aria-label={`Đồ thị ${data.equationFormula}`}>
          <CoordinateGrid w={w} h={h} xMin={xMin} xMax={xMax} yMin={yMin} yMax={yMax} toSvgX={toSvgX} toSvgY={toSvgY} />
          <path d={pathD} className="ml-curve" fill="none" />
          {data.inflection && Math.abs(data.inflection.y) <= yMax && (
            <g>
              <circle cx={toSvgX(data.inflection.x)} cy={toSvgY(data.inflection.y)} r={4.5} className="ml-pt-inflect" />
              <text
                x={toSvgX(data.inflection.x) + 8}
                y={toSvgY(data.inflection.y) - 6}
                className="ml-pt-label"
              >
                U({data.inflection.x}; {data.inflection.y})
              </text>
            </g>
          )}
          {data.extrema
            .filter((ex) => ex.x >= xMin && ex.x <= xMax && ex.y >= yMin && ex.y <= yMax)
            .map((ex, i) => (
              <g key={i}>
                <line
                  x1={toSvgX(ex.x)}
                  y1={toSvgY(0)}
                  x2={toSvgX(ex.x)}
                  y2={toSvgY(ex.y)}
                  className="ml-guide-line"
                />
                <circle
                  cx={toSvgX(ex.x)}
                  cy={toSvgY(ex.y)}
                  r={5.5}
                  className={ex.kind === 'max' ? 'ml-pt-max' : 'ml-pt-min'}
                />
                <text
                  x={toSvgX(ex.x) + 8}
                  y={toSvgY(ex.y) + (ex.kind === 'max' ? -8 : 15)}
                  className="ml-pt-label strong"
                >
                  {ex.kind === 'max' ? 'CĐ' : 'CT'}({ex.x}; {ex.y})
                </text>
              </g>
            ))}
        </svg>
        <div className="ml-bbt-strip tabular-nums">
          <span className="ml-bbt-title">Bảng biến thiên:</span>
          {data.intervals.map((iv, idx) => (
            <span key={idx} className={`ml-bbt-cell is-${iv.trend}`}>
              ({iv.from}; {iv.to}): {iv.sign === '+' ? '↗ Đồng biến' : '↘ Nghịch biến'}
            </span>
          ))}
        </div>
      </div>

      <div className="ml-controls-col">
        <div className="ml-controls-head">
          <span>
            <Sliders size={14} aria-hidden="true" /> Tham số hàm số
          </span>
          <button type="button" className="btn ghost sm" onClick={reset}>
            <RotateCcw size={13} /> Đặt lại
          </button>
        </div>

        <label className="ml-slider">
          <div className="ml-slider-row">
            <span>Hệ số a (x³)</span>
            <strong className="tabular-nums">{a}</strong>
          </div>
          <input type="range" min={-2} max={2} step={0.5} value={a} onChange={(e) => setA(Number(e.target.value))} />
        </label>

        <label className="ml-slider">
          <div className="ml-slider-row">
            <span>Hệ số b (x²)</span>
            <strong className="tabular-nums">{b}</strong>
          </div>
          <input type="range" min={-3} max={3} step={0.5} value={b} onChange={(e) => setB(Number(e.target.value))} />
        </label>

        <label className="ml-slider">
          <div className="ml-slider-row">
            <span>Tham số m = c (x)</span>
            <strong className="tabular-nums">{c}</strong>
          </div>
          <input type="range" min={-6} max={4} step={0.5} value={c} onChange={(e) => setC(Number(e.target.value))} />
        </label>

        <label className="ml-slider">
          <div className="ml-slider-row">
            <span>Hệ số tự do d</span>
            <strong className="tabular-nums">{d}</strong>
          </div>
          <input type="range" min={-4} max={4} step={0.5} value={d} onChange={(e) => setD(Number(e.target.value))} />
        </label>

        <div className="ml-presets">
          <span className="ml-preset-lbl">Mẫu nhanh:</span>
          <button type="button" className="btn ghost sm" onClick={() => { setA(1); setB(0); setC(-3); setD(1); }}>
            2 cực trị
          </button>
          <button type="button" className="btn ghost sm" onClick={() => { setA(1); setB(0); setC(1); setD(0); }}>
            Đơn điệu (Δ&lt;0)
          </button>
          <button type="button" className="btn ghost sm" onClick={() => { setA(0); setB(1); setC(-2); setD(-1); }}>
            Parabol
          </button>
        </div>

        <div className="ml-readout tabular-nums">
          {data.extrema.length > 0 ? (
            data.extrema.map((ex, i) => (
              <div key={i} className="ml-readout-row">
                <span>{ex.kind === 'max' ? 'Điểm cực đại' : 'Điểm cực tiểu'}</span>
                <strong>
                  ({ex.x}; {ex.y})
                </strong>
              </div>
            ))
          ) : (
            <div className="ml-readout-row">
              <span>Cực trị</span>
              <strong>Không có cực trị</strong>
            </div>
          )}
          {data.inflection && (
            <div className="ml-readout-row">
              <span>Tâm đối xứng (uốn)</span>
              <strong>
                ({data.inflection.x}; {data.inflection.y})
              </strong>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function RationalLab() {
  const [a, setA] = useState(2);
  const [b, setB] = useState(-1);
  const [c, setC] = useState(1);
  const [d, setD] = useState(-1);

  const w = 420;
  const h = 290;
  const xMin = -6;
  const xMax = 6;
  const yMin = -6;
  const yMax = 6;
  const toSvgX = (x: number) => ((x - xMin) / (xMax - xMin)) * w;
  const toSvgY = (y: number) => h - ((y - yMin) / (yMax - yMin)) * h;

  const data = useMemo(() => analyzeRational(a, b, c, d, xMin, xMax), [a, b, c, d]);
  const leftD = useMemo(() => pointsToSvgPath(data.leftBranch, toSvgX, toSvgY, yMin, yMax), [data.leftBranch]);
  const rightD = useMemo(() => pointsToSvgPath(data.rightBranch, toSvgX, toSvgY, yMin, yMax), [data.rightBranch]);

  return (
    <div className="ml-body">
      <div className="ml-stage-col">
        <div className="ml-formula-bar tabular-nums">
          <strong>
            y = ({a}x {b >= 0 ? `+ ${b}` : `- ${Math.abs(b)}`}) / ({c}x {d >= 0 ? `+ ${d}` : `- ${Math.abs(d)}`})
          </strong>
          <span className="ml-sep">·</span>
          <span className="muted">D = ad − bc = {data.determinant}</span>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="ml-svg" role="img" aria-label="Đồ thị hàm phân thức và đường tiệm cận">
          <CoordinateGrid w={w} h={h} xMin={xMin} xMax={xMax} yMin={yMin} yMax={yMax} toSvgX={toSvgX} toSvgY={toSvgY} />
          {data.verticalAsymptote !== null && data.verticalAsymptote >= xMin && data.verticalAsymptote <= xMax && (
            <line
              x1={toSvgX(data.verticalAsymptote)}
              y1={0}
              x2={toSvgX(data.verticalAsymptote)}
              y2={h}
              className="ml-asymptote"
            />
          )}
          {data.horizontalAsymptote !== null && data.horizontalAsymptote >= yMin && data.horizontalAsymptote <= yMax && (
            <line
              x1={0}
              y1={toSvgY(data.horizontalAsymptote)}
              x2={w}
              y2={toSvgY(data.horizontalAsymptote)}
              className="ml-asymptote"
            />
          )}
          {leftD && <path d={leftD} className="ml-curve" fill="none" />}
          {rightD && <path d={rightD} className="ml-curve" fill="none" />}
          {data.verticalAsymptote !== null && data.horizontalAsymptote !== null && (
            <circle
              cx={toSvgX(data.verticalAsymptote)}
              cy={toSvgY(data.horizontalAsymptote)}
              r={4.5}
              className="ml-pt-inflect"
            />
          )}
        </svg>
      </div>

      <div className="ml-controls-col">
        <div className="ml-controls-head">
          <span>
            <Sliders size={14} aria-hidden="true" /> Hệ số y = (ax + b)/(cx + d)
          </span>
          <button type="button" className="btn ghost sm" onClick={() => { setA(2); setB(-1); setC(1); setD(-1); }}>
            <RotateCcw size={13} /> Đặt lại
          </button>
        </div>

        {[
          { lbl: 'Hệ số a', val: a, set: setA, min: -4, max: 4 },
          { lbl: 'Hệ số b', val: b, set: setB, min: -4, max: 4 },
          { lbl: 'Hệ số c (≠ 0)', val: c, set: (v: number) => setC(v === 0 ? 1 : v), min: -2, max: 2 },
          { lbl: 'Hệ số d', val: d, set: setD, min: -4, max: 4 },
        ].map((ctrl) => (
          <label key={ctrl.lbl} className="ml-slider">
            <div className="ml-slider-row">
              <span>{ctrl.lbl}</span>
              <strong className="tabular-nums">{ctrl.val}</strong>
            </div>
            <input
              type="range"
              min={ctrl.min}
              max={ctrl.max}
              step={1}
              value={ctrl.val}
              onChange={(e) => ctrl.set(Number(e.target.value))}
            />
          </label>
        ))}

        <div className="ml-readout tabular-nums">
          <div className="ml-readout-row">
            <span>Tiệm cận đứng (TCĐ)</span>
            <strong>{data.verticalAsymptote !== null ? `x = ${data.verticalAsymptote}` : 'Không có'}</strong>
          </div>
          <div className="ml-readout-row">
            <span>Tiệm cận ngang (TCN)</span>
            <strong>{data.horizontalAsymptote !== null ? `y = ${data.horizontalAsymptote}` : 'Không có'}</strong>
          </div>
          <div className="ml-readout-row">
            <span>Chiều biến thiên</span>
            <strong>
              {data.monotonic === 'up'
                ? '↗ Đồng biến trên từng khoảng'
                : data.monotonic === 'down'
                  ? '↘ Nghịch biến trên từng khoảng'
                  : 'Hàm hằng (ad = bc)'}
            </strong>
          </div>
        </div>
      </div>
    </div>
  );
}

function IntegralLab() {
  const [fnId, setFnId] = useState<IntegralFnId>('quad');
  const [a, setA] = useState(0);
  const [b, setB] = useState(2);
  const [n, setN] = useState(8);

  const w = 420;
  const h = 290;
  const xMin = -2.5;
  const xMax = 3.5;
  const yMin = -0.5;
  const yMax = 5;
  const toSvgX = (x: number) => ((x - xMin) / (xMax - xMin)) * w;
  const toSvgY = (y: number) => h - ((y - yMin) / (yMax - yMin)) * h;

  const data = useMemo(() => analyzeIntegral(fnId, a, b, n, xMin, xMax), [fnId, a, b, n]);
  const curveD = useMemo(() => pointsToSvgPath(data.curvePoints, toSvgX, toSvgY, yMin, yMax), [data.curvePoints]);

  return (
    <div className="ml-body">
      <div className="ml-stage-col">
        <div className="ml-formula-bar tabular-nums">
          <strong>{data.fnLabel}</strong>
          <span className="ml-sep">·</span>
          <span className="muted">
            Đoạn [{data.a}; {data.b}] · {data.n} hình chữ nhật
          </span>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="ml-svg" role="img" aria-label="Mô phỏng tích phân và tổng Riemann">
          <CoordinateGrid w={w} h={h} xMin={xMin} xMax={xMax} yMin={yMin} yMax={yMax} toSvgX={toSvgX} toSvgY={toSvgY} />
          {data.rects.map((r, i) => {
            const rx = toSvgX(r.x0);
            const rw = Math.max(1, toSvgX(r.x1) - rx);
            const yTop = toSvgY(Math.max(0, r.height));
            const yBot = toSvgY(Math.min(0, r.height));
            return (
              <rect
                key={i}
                x={rx}
                y={yTop}
                width={rw}
                height={Math.max(0, yBot - yTop)}
                className="ml-riemann-rect"
              />
            );
          })}
          <path d={curveD} className="ml-curve" fill="none" />
        </svg>
      </div>

      <div className="ml-controls-col">
        <div className="ml-controls-head">
          <span>
            <Sliders size={14} aria-hidden="true" /> Thiết lập tích phân
          </span>
          <button type="button" className="btn ghost sm" onClick={() => { setFnId('quad'); setA(0); setB(2); setN(8); }}>
            <RotateCcw size={13} /> Đặt lại
          </button>
        </div>

        <div className="ml-presets">
          {([
            ['quad', '0.5x² + 0.5'],
            ['shifted_quad', '4 − 0.5x²'],
            ['sine', 'sin(x) + 1.5'],
          ] as [IntegralFnId, string][]).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              className={`btn sm ${fnId === id ? 'primary' : 'ghost'}`}
              onClick={() => setFnId(id)}
            >
              {lbl}
            </button>
          ))}
        </div>

        <label className="ml-slider">
          <div className="ml-slider-row">
            <span>Cận dưới a</span>
            <strong className="tabular-nums">{a}</strong>
          </div>
          <input type="range" min={-2} max={2} step={0.5} value={a} onChange={(e) => setA(Number(e.target.value))} />
        </label>

        <label className="ml-slider">
          <div className="ml-slider-row">
            <span>Cận trên b</span>
            <strong className="tabular-nums">{b}</strong>
          </div>
          <input type="range" min={-1} max={3} step={0.5} value={b} onChange={(e) => setB(Number(e.target.value))} />
        </label>

        <label className="ml-slider">
          <div className="ml-slider-row">
            <span>Số phân hoạch n</span>
            <strong className="tabular-nums">{n}</strong>
          </div>
          <input type="range" min={2} max={40} step={1} value={n} onChange={(e) => setN(Number(e.target.value))} />
        </label>

        <div className="ml-readout tabular-nums">
          <div className="ml-readout-row">
            <span>Tích phân chính xác</span>
            <strong>{data.exactArea}</strong>
          </div>
          <div className="ml-readout-row">
            <span>Tổng Riemann ({data.n} dải)</span>
            <strong>{data.riemannSum}</strong>
          </div>
          <div className="ml-readout-row">
            <span>Sai số |I − Sₙ|</span>
            <strong>{data.absError}</strong>
          </div>
        </div>
      </div>
    </div>
  );
}

function UnitCircleLab() {
  const [deg, setDeg] = useState(45);
  const data = useMemo(() => analyzeUnitCircle(deg), [deg]);

  const size = 280;
  const cx = size / 2;
  const cy = size / 2;
  const R = 102;
  const px = cx + data.cos * R;
  const py = cy - data.sin * R;

  return (
    <div className="ml-body">
      <div className="ml-stage-col">
        <div className="ml-formula-bar tabular-nums">
          <strong>
            α = {data.normDeg}° = {data.radLabel}
          </strong>
          <span className="ml-sep">·</span>
          <span className="muted">{data.quadrant}</span>
        </div>
        <svg viewBox={`0 0 ${size} ${size}`} className="ml-svg ml-svg-square" role="img" aria-label="Đường tròn lượng giác tương tác">
          <line x1={12} y1={cy} x2={size - 12} y2={cy} className="ml-axis" />
          <line x1={cx} y1={12} x2={cx} y2={size - 12} className="ml-axis" />
          <circle cx={cx} cy={cy} r={R} fill="none" className="ml-unit-circle" />
          {/* cos projection */}
          <line x1={cx} y1={cy} x2={px} y2={cy} className="ml-cos-seg" />
          {/* sin projection */}
          <line x1={px} y1={cy} x2={px} y2={py} className="ml-sin-seg" />
          {/* radius */}
          <line x1={cx} y1={cy} x2={px} y2={py} className="ml-curve" />
          <circle cx={px} cy={py} r={5.5} className="ml-pt-max" />
          <text x={size - 14} y={cy - 6} textAnchor="end" className="ml-axis-label">
            cos
          </text>
          <text x={cx + 8} y={20} className="ml-axis-label">
            sin
          </text>
        </svg>
      </div>

      <div className="ml-controls-col">
        <div className="ml-controls-head">
          <span>
            <Sliders size={14} aria-hidden="true" /> Điều chỉnh góc lượng giác
          </span>
          <button type="button" className="btn ghost sm" onClick={() => setDeg(45)}>
            <RotateCcw size={13} /> 45°
          </button>
        </div>

        <label className="ml-slider">
          <div className="ml-slider-row">
            <span>Góc α (độ)</span>
            <strong className="tabular-nums">
              {deg}° ({data.radLabel})
            </strong>
          </div>
          <input type="range" min={0} max={360} step={5} value={deg} onChange={(e) => setDeg(Number(e.target.value))} />
        </label>

        <div className="ml-presets">
          {[30, 45, 60, 120, 150, 225, 315].map((a) => (
            <button key={a} type="button" className={`btn sm ${deg === a ? 'primary' : 'ghost'}`} onClick={() => setDeg(a)}>
              {a}°
            </button>
          ))}
        </div>

        <div className="ml-readout tabular-nums">
          <div className="ml-readout-row">
            <span>sin(α)</span>
            <strong style={{ color: 'var(--bad)' }}>{data.sin}</strong>
          </div>
          <div className="ml-readout-row">
            <span>cos(α)</span>
            <strong style={{ color: 'var(--primary)' }}>{data.cos}</strong>
          </div>
          <div className="ml-readout-row">
            <span>tan(α)</span>
            <strong>{data.tan === null ? 'Không xác định' : data.tan}</strong>
          </div>
        </div>
      </div>
    </div>
  );
}

export function InteractiveMathLab({ topicCode }: { topicCode: string }) {
  const labs = useMemo(() => getLabsForTopic(topicCode), [topicCode]);
  const [selectedLab, setSelectedLab] = useState<MathLabKind | null>(null);

  if (!labs.length) return null;
  const activeLab: MathLabKind = selectedLab && labs.includes(selectedLab) ? selectedLab : labs[0];

  return (
    <div className="ml-lab">
      <div className="ml-head">
        <div>
          <h3 className="ml-title">Phòng thí nghiệm đồ thị tương tác</h3>
          <p className="ml-sub">
            Kéo thanh trượt để quan sát sự thay đổi trực tiếp của đồ thị, cực trị, tiệm cận và bảng biến thiên.
          </p>
        </div>
        {labs.length > 1 && (
          <div className="ml-tabs" role="tablist" aria-label="Chọn mô phỏng toán học">
            {labs.map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={activeLab === k}
                className={`ml-tab ${activeLab === k ? 'on' : ''}`}
                onClick={() => setSelectedLab(k)}
              >
                {LAB_LABELS[k]}
              </button>
            ))}
          </div>
        )}
      </div>

      {activeLab === 'cubic' && <CubicLab isQuadraticDefault={topicCode === 'T10.HAMBAC2'} />}
      {activeLab === 'rational' && <RationalLab />}
      {activeLab === 'integral' && <IntegralLab />}
      {activeLab === 'unit_circle' && <UnitCircleLab />}
    </div>
  );
}
