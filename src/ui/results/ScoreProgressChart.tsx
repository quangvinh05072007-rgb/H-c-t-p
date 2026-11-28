import { useMemo, useState } from 'react';
import { fmtDate, fmtDateTime, fmtScore, go, scoreColor } from '../kit';
import {
  clampTooltipPercent,
  computeScoreTrend,
  filterScoresByMode,
  ScoreModeGroup,
} from '../../utils/studentProfileHelpers';
import { ScorePoint, TYPE_LABEL } from './types';

const MODE_OPTIONS: { key: ScoreModeGroup; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'mock', label: 'Thi thử' },
  { key: 'assigned', label: 'Bài giao' },
  { key: 'practice', label: 'Tự luyện' },
];

interface ScoreProgressChartProps {
  points: ScorePoint[];
  target: number | null;
  mode: ScoreModeGroup;
  onChangeMode: (m: ScoreModeGroup) => void;
}

export function ScoreProgressChart({
  points,
  target,
  mode,
  onChangeMode,
}: ScoreProgressChartProps) {
  const [hover, setHover] = useState<number | null>(null);

  const filtered = useMemo(() => filterScoresByMode(points, mode), [points, mode]);
  const trend = useMemo(() => computeScoreTrend(filtered), [filtered]);

  const W = 600;
  const H = 248;
  const pad = { l: 34, r: 16, t: 16, b: 28 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const y = (v: number) => pad.t + ih - (Math.max(0, Math.min(10, v)) / 10) * ih;

  return (
    <section className="pf2-panel pf2-chart-panel" aria-label="Biểu đồ tiến bộ điểm số">
      <div className="pf2-panel-head pf2-panel-head-inline">
        <div className="pf2-panel-title-wrap">
          <h2>Biểu đồ điểm số</h2>
          <p className="pf2-panel-sub">
            {filtered.length >= 2
              ? `Diễn biến ${filtered.length} bài gần nhất · Nhấn điểm để mở báo cáo chi tiết`
              : 'Thống kê các bài đã công bố điểm (từ 5 câu trở lên)'}
          </p>
        </div>

        <div className="pf2-panel-badges" style={{ flexWrap: 'wrap' }}>
          {trend.delta !== null && (
            <span className={`pf2-trend-pill is-${trend.direction}`}>
              {trend.direction === 'up'
                ? `Tiến bộ +${fmtScore(trend.delta)}`
                : trend.direction === 'down'
                ? `Giảm ${fmtScore(Math.abs(trend.delta))}`
                : 'Giữ ổn định'}
            </span>
          )}
          <div className="seg" role="group" aria-label="Lọc biểu đồ theo loại bài">
            {MODE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                className={mode === opt.key ? 'on' : ''}
                onClick={() => {
                  onChangeMode(opt.key);
                  setHover(null);
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="pf2-chart-empty">
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Chưa có dữ liệu điểm số cho bộ lọc này">
            {[0, 2.5, 5, 7.5, 10].map((v) => (
              <g key={v}>
                <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="pf2-grid" />
                <text x={pad.l - 8} y={y(v) + 4} className="pf2-axis" textAnchor="end">
                  {v.toLocaleString('vi-VN')}
                </text>
              </g>
            ))}
            {target ? (
              <g>
                <line x1={pad.l} x2={W - pad.r} y1={y(target)} y2={y(target)} className="pf2-target-line" />
                <text x={W - pad.r} y={y(target) - 6} className="pf2-target-lbl" textAnchor="end">
                  Mục tiêu {fmtScore(target)}
                </text>
              </g>
            ) : null}
          </svg>
          <p className="pf2-chart-note">
            {mode === 'all'
              ? 'Hoàn thành bài kiểm tra hoặc đề luyện đầu tiên để bắt đầu vẽ đường tiến bộ.'
              : 'Chưa có bài đã công bố điểm trong nhóm này.'}
          </p>
        </div>
      ) : filtered.length === 1 ? (
        (() => {
          const p = filtered[0];
          const cx = pad.l + iw * 0.5;
          const cy = y(p.score10);
          return (
            <div className="pf2-chart">
              <svg
                viewBox={`0 0 ${W} ${H}`}
                role="img"
                aria-label={`1 bài có điểm: ${fmtScore(p.score10)} ngày ${fmtDate(p.at)}`}
              >
                {[0, 2.5, 5, 7.5, 10].map((v) => (
                  <g key={v}>
                    <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="pf2-grid" />
                    <text x={pad.l - 8} y={y(v) + 4} className="pf2-axis" textAnchor="end">
                      {v.toLocaleString('vi-VN')}
                    </text>
                  </g>
                ))}
                {target ? (
                  <g>
                    <line x1={pad.l} x2={W - pad.r} y1={y(target)} y2={y(target)} className="pf2-target-line" />
                    <text x={W - pad.r} y={y(target) - 6} className="pf2-target-lbl" textAnchor="end">
                      Mục tiêu {fmtScore(target)}
                    </text>
                  </g>
                ) : null}
                <line x1={cx} x2={cx} y1={cy} y2={pad.t + ih} className="pf2-cross" />
                <circle cx={cx} cy={cy} r={11} className="pf2-dot-halo" />
                <circle
                  cx={cx}
                  cy={cy}
                  r={5.5}
                  className="pf2-dot"
                  style={{ cursor: 'pointer' }}
                  onClick={() => go(`/ket-qua/${p.id}`)}
                />
                <text x={cx} y={Math.max(pad.t + 12, cy - 16)} className="pf2-single-val" textAnchor="middle">
                  {fmtScore(p.score10)} điểm
                </text>
                <text x={cx} y={H - 6} className="pf2-axis" textAnchor="middle">
                  {fmtDate(p.at)}
                </text>
              </svg>
              <div className="pf2-chart-foot">
                <span className="pf2-chart-foot-title">
                  {p.title} ({TYPE_LABEL[p.type] ?? p.type})
                </span>
                <span className="pf2-chart-foot-hint">Hoàn thành thêm 1 bài để vẽ đường xu hướng.</span>
              </div>
            </div>
          );
        })()
      ) : (
        (() => {
          const x = (i: number) => pad.l + (i / (filtered.length - 1)) * iw;
          const linePath = filtered
            .map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.score10).toFixed(1)}`)
            .join(' ');
          const areaPath = `${linePath} L${x(filtered.length - 1).toFixed(1)} ${(pad.t + ih).toFixed(1)} L${x(0).toFixed(1)} ${(pad.t + ih).toFixed(1)} Z`;
          const hp = hover !== null ? filtered[hover] : null;
          const minScore = Math.min(...filtered.map((p) => p.score10));
          const maxScore = Math.max(...filtered.map((p) => p.score10));
          const firstScore = filtered[0].score10;
          const latestScore = filtered[filtered.length - 1].score10;

          return (
            <div className="pf2-chart">
              <svg
                viewBox={`0 0 ${W} ${H}`}
                role="img"
                aria-label={`Điểm ${filtered.length} bài gần nhất, từ ${fmtScore(firstScore)} đến ${fmtScore(latestScore)}`}
                onMouseLeave={() => setHover(null)}
              >
                <defs>
                  <linearGradient id="resScoreFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.18" />
                    <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
                  </linearGradient>
                </defs>
                {[0, 2.5, 5, 7.5, 10].map((v) => (
                  <g key={v}>
                    <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="pf2-grid" />
                    <text x={pad.l - 8} y={y(v) + 4} className="pf2-axis" textAnchor="end">
                      {v.toLocaleString('vi-VN')}
                    </text>
                  </g>
                ))}
                {target ? (
                  <g>
                    <line x1={pad.l} x2={W - pad.r} y1={y(target)} y2={y(target)} className="pf2-target-line" />
                    <text x={W - pad.r} y={y(target) - 6} className="pf2-target-lbl" textAnchor="end">
                      Mục tiêu {fmtScore(target)}
                    </text>
                  </g>
                ) : null}
                <path d={areaPath} fill="url(#resScoreFill)" />
                <path d={linePath} className="pf2-line" />
                {hp && <line x1={x(hover!)} x2={x(hover!)} y1={pad.t} y2={pad.t + ih} className="pf2-cross" />}
                {filtered.map((p, i) => (
                  <circle
                    key={p.id}
                    cx={x(i)}
                    cy={y(p.score10)}
                    r={hover === i ? 5.5 : 3.8}
                    className="pf2-dot"
                  />
                ))}
                <text x={pad.l} y={H - 6} className="pf2-axis">
                  {fmtDate(filtered[0].at)}
                </text>
                {filtered.length >= 3 && (
                  <text x={pad.l + iw / 2} y={H - 6} className="pf2-axis" textAnchor="middle">
                    {fmtDate(filtered[Math.floor(filtered.length / 2)].at)}
                  </text>
                )}
                <text x={W - pad.r} y={H - 6} className="pf2-axis" textAnchor="end">
                  {fmtDate(filtered[filtered.length - 1].at)}
                </text>
                {filtered.map((p, i) => (
                  <rect
                    key={`h${p.id}`}
                    x={x(i) - iw / filtered.length / 2}
                    y={pad.t}
                    width={Math.max(14, iw / filtered.length)}
                    height={ih}
                    fill="transparent"
                    onMouseEnter={() => setHover(i)}
                    onClick={() => go(`/ket-qua/${p.id}`)}
                    style={{ cursor: 'pointer' }}
                  />
                ))}
              </svg>

              <div className="pf2-chart-summary" aria-label="Tóm tắt điểm số">
                <div className="pf2-cs-item">
                  <span>Bài đầu</span>
                  <b className="mono-num">{fmtScore(firstScore)}</b>
                </div>
                <div className="pf2-cs-item">
                  <span>Thấp nhất</span>
                  <b className="mono-num">{fmtScore(minScore)}</b>
                </div>
                <div className="pf2-cs-item">
                  <span>Cao nhất</span>
                  <b className="mono-num">{fmtScore(maxScore)}</b>
                </div>
                <div className="pf2-cs-item">
                  <span>Gần nhất</span>
                  <b className="mono-num" style={{ color: scoreColor(latestScore) }}>
                    {fmtScore(latestScore)}
                  </b>
                </div>
              </div>

              {hp && (
                <div className="pf2-tip" style={{ left: `${clampTooltipPercent(x(hover!), W)}%` }}>
                  <div className="pf2-tip-top">
                    <strong className="mono-num">{fmtScore(hp.score10)} điểm</strong>
                    <span>{TYPE_LABEL[hp.type] ?? hp.type}</span>
                  </div>
                  <div className="pf2-tip-title">{hp.title}</div>
                  <small className="mono-num">{fmtDateTime(hp.at)}</small>
                </div>
              )}
            </div>
          );
        })()
      )}
    </section>
  );
}
