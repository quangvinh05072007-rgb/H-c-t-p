import { useMemo } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { fmtScore, go, scoreColor } from '../kit';
import {
  computeOverallMasteryPct,
  computeScoreTrend,
  computeTargetProgress,
  ScoreModeGroup,
  summarizeScoresByMode,
  summarizeTopicMastery,
} from '../../utils/studentProfileHelpers';
import { classifyEvidenceConfidence } from '../../utils/masteryModel';
import { ScoreProgressChart } from './ScoreProgressChart';
import { ProfileData, WeekBucket } from './types';

interface ResultsOverviewTabProps {
  data: ProfileData;
  activeTarget: number | null;
  strandsMeta?: Record<string, string>;
  chartMode: ScoreModeGroup;
  onChangeChartMode: (m: ScoreModeGroup) => void;
}

export function ResultsOverviewTab({
  data,
  activeTarget,
  strandsMeta,
  chartMode,
  onChangeChartMode,
}: ResultsOverviewTabProps) {
  const s = data.summary;
  const topicStatsAll = useMemo(() => summarizeTopicMastery(data.topics, 'all'), [data.topics]);
  const overallMasteryPct = useMemo(() => computeOverallMasteryPct(data.topics), [data.topics]);
  const scoreTrend = useMemo(() => computeScoreTrend(data.scores), [data.scores]);
  const modeSummaries = useMemo(() => summarizeScoresByMode(data.scores), [data.scores]);

  const evidenceTotal = Number(s.evidenceCount ?? s.totalAnswered ?? 0);
  const evidenceConf = classifyEvidenceConfidence(evidenceTotal);

  const currentRefScore = data.forecast?.score ?? s.avg10;
  const targetProgress = computeTargetProgress(currentRefScore, activeTarget);
  const assessedCountAll = topicStatsAll.total - topicStatsAll.unassessed;

  const weeklyDone = s.weeklyGoal?.done ?? 0;
  const weeklyTarget = s.weeklyGoal?.target ?? 50;
  const weeklyPct = weeklyTarget > 0 ? Math.min(100, Math.round((weeklyDone / weeklyTarget) * 100)) : 0;

  const strandSummary = useMemo(() => {
    const order = [
      { code: 'DS', name: strandsMeta?.DS || 'Đại số & Giải tích' },
      { code: 'HH', name: strandsMeta?.HH || 'Hình học & Đo lường' },
      { code: 'TK', name: strandsMeta?.TK || 'Xác suất & Thống kê' },
    ];
    return order.map((st) => {
      const items = data.topics.filter((t) => t.strand === st.code);
      const assessed = items.filter((t) => t.value !== null);
      const totalN = items.reduce((sum, x) => sum + Number(x.n || 0), 0);
      const avg = assessed.length
        ? Math.round((assessed.reduce((acc, x) => acc + (x.value ?? 0), 0) / assessed.length) * 100)
        : null;
      const strong = assessed.filter((t) => (t.value ?? 0) >= 0.75).length;
      return { ...st, total: items.length, assessed: assessed.length, strong, avg, totalN };
    });
  }, [data.topics, strandsMeta]);

  const insights = Array.isArray(data.insights) ? data.insights.slice(0, 3) : [];

  return (
    <div className="stack" style={{ gap: 16 }}>
      {/* 1. Dải 4 KPI tổng quan kèm số lượng minh chứng & độ tin cậy */}
      <section className="sh-kpi-strip pf2-kpi-strip" aria-label="Chỉ số tiến bộ tổng quan">
        <div className="sh-kpi-cell">
          <div className="pf2-kpi-top">
            <span className="sh-kpi-label">Điểm trung bình</span>
            {scoreTrend.delta !== null && (
              <span className={`pf2-delta is-${scoreTrend.direction}`}>
                {scoreTrend.direction === 'up' && <ArrowUpRight size={12} aria-hidden="true" />}
                {scoreTrend.direction === 'down' && <ArrowDownRight size={12} aria-hidden="true" />}
                {scoreTrend.direction === 'flat' && <Minus size={12} aria-hidden="true" />}
                <span className="mono-num">
                  {scoreTrend.delta > 0 ? `+${fmtScore(scoreTrend.delta)}` : fmtScore(scoreTrend.delta)}
                </span>
              </span>
            )}
          </div>
          <div className="pf2-kpi-val mono-num" style={{ color: s.avg10 !== null ? scoreColor(s.avg10) : undefined }}>
            {s.avg10 === null ? '—' : fmtScore(s.avg10)}
            {s.avg10 !== null && <small>/10</small>}
          </div>
          <div className="pf2-bar" aria-hidden="true">
            <span
              style={{
                width: `${s.avg10 !== null ? Math.min(100, Math.round(s.avg10 * 10)) : 0}%`,
                background: s.avg10 !== null ? scoreColor(s.avg10) : 'transparent',
              }}
            />
          </div>
          <span className="sh-kpi-sub tabular-nums">
            {s.best !== null
              ? `Cao nhất ${fmtScore(s.best)} · ${data.scores.length} bài công bố`
              : 'Chưa có bài tính điểm'}
          </span>
        </div>

        <div className="sh-kpi-cell">
          <div className="pf2-kpi-top">
            <span className="sh-kpi-label">{activeTarget ? 'Tiến độ mục tiêu' : 'Điểm dự báo'}</span>
            {activeTarget ? (
              <span className="pf2-kpi-tag mono-num">{fmtScore(activeTarget)}đ</span>
            ) : data.forecast?.basis ? (
              <span className="pf2-kpi-tag mono-num">{data.forecast.basis} bài</span>
            ) : null}
          </div>
          <div className="pf2-kpi-val mono-num">
            {activeTarget ? `${targetProgress.pct}%` : data.forecast ? fmtScore(data.forecast.score) : '—'}
          </div>
          <div className="pf2-bar" aria-hidden="true">
            <span
              style={{
                width: `${activeTarget ? targetProgress.pct : data.forecast ? Math.round(data.forecast.score * 10) : 0}%`,
                background: targetProgress.reached ? 'var(--good)' : 'var(--primary)',
              }}
            />
          </div>
          <span className="sh-kpi-sub tabular-nums">
            {activeTarget
              ? targetProgress.reached
                ? 'Đã đạt mục tiêu đặt ra'
                : targetProgress.gap !== null
                ? `Còn cách mục tiêu ${fmtScore(Math.abs(targetProgress.gap))} điểm`
                : 'Cần thêm bài công bố để ước lượng'
              : data.forecast
              ? `Khoảng dự báo ${fmtScore(data.forecast.low)} – ${fmtScore(data.forecast.high)}`
              : 'Đặt mục tiêu điểm để theo dõi sát hơn'}
          </span>
        </div>

        <div className="sh-kpi-cell">
          <div className="pf2-kpi-top">
            <span className="sh-kpi-label">Độ vững kiến thức</span>
            <span className={`conf-pill is-${evidenceConf.level}`} title={evidenceConf.label}>
              {evidenceConf.shortLabel}
            </span>
          </div>
          <div className="pf2-kpi-val mono-num">
            {overallMasteryPct !== null ? `${overallMasteryPct}%` : '—'}
          </div>
          <div className="pf2-bar" aria-hidden="true">
            <span
              style={{
                width: `${overallMasteryPct ?? 0}%`,
                background:
                  overallMasteryPct !== null && overallMasteryPct >= 75
                    ? 'var(--good)'
                    : overallMasteryPct !== null && overallMasteryPct < 50
                    ? 'var(--warn)'
                    : 'var(--primary)',
              }}
            />
          </div>
          <span className="sh-kpi-sub tabular-nums">
            {assessedCountAll > 0
              ? `${assessedCountAll}/${topicStatsAll.total} CĐ · ${evidenceTotal} câu minh chứng`
              : `${evidenceTotal} câu minh chứng (cần ≥5 câu/CĐ)`}
          </span>
        </div>

        <div className="sh-kpi-cell">
          <div className="pf2-kpi-top">
            <span className="sh-kpi-label">Nhịp học đều đặn</span>
            <span className="pf2-kpi-tag mono-num">{weeklyPct}% tuần</span>
          </div>
          <div className="pf2-kpi-val mono-num">
            {s.streak.current} <small>ngày</small>
          </div>
          <div className="pf2-bar" aria-hidden="true">
            <span
              style={{
                width: `${weeklyPct}%`,
                background: weeklyPct >= 100 ? 'var(--good)' : 'var(--primary)',
              }}
            />
          </div>
          <span className="sh-kpi-sub tabular-nums">
            Tuần này {weeklyDone}/{weeklyTarget} câu · Kỷ lục {s.streak.longest} ngày
          </span>
        </div>
      </section>

      {/* 2. Phân tách minh bạch 3 loại dữ liệu: Thi thử / Bài giao & Thi thật / Tự luyện */}
      <section className="res-mode-grid" aria-label="So sánh theo loại bài làm">
        {modeSummaries.map((m) => (
          <div key={m.key} className="res-mode-card">
            <div className="res-mode-card-head">
              <span>{m.label}</span>
              <span className="conf-pill is-low tabular-nums">{m.count} bài</span>
            </div>
            <div
              className="res-mode-score"
              style={{ color: m.avg10 !== null ? scoreColor(m.avg10) : 'var(--ink-3)' }}
            >
              {m.avg10 !== null ? fmtScore(m.avg10) : '—'}
              {m.avg10 !== null && <small style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink-3)' }}>/10</small>}
            </div>
            <div className="res-mode-meta tabular-nums">
              {m.count > 0 && m.best !== null
                ? `Trung bình ${m.count} bài · Cao nhất ${fmtScore(m.best)}`
                : 'Chưa có bài đã công bố điểm'}
            </div>
          </div>
        ))}
      </section>

      {/* 3. Biểu đồ điểm số tương tác + 3 mạch GDPT 2018 & Nhịp 4 tuần */}
      <div className="pf2-analytics-grid">
        <ScoreProgressChart
          points={data.scores}
          target={activeTarget}
          mode={chartMode}
          onChangeMode={onChangeChartMode}
        />

        <section className="pf2-panel pf2-side-panel" aria-label="Năng lực theo mạch và nhịp 4 tuần">
          <div className="pf2-side-block">
            <div className="pf2-panel-head is-tight">
              <h2>3 mạch kiến thức</h2>
              <span className="pf2-count-meta">GDPT 2018</span>
            </div>

            <div className="pf2-strands">
              {strandSummary.map((st) => {
                const barTone =
                  st.avg === null
                    ? 'var(--line)'
                    : st.avg >= 75
                    ? 'var(--good)'
                    : st.avg >= 50
                    ? 'var(--primary)'
                    : 'var(--warn)';
                return (
                  <div key={st.code} className="pf2-strand-row">
                    <div className="pf2-strand-top">
                      <span className="pf2-strand-name">{st.name}</span>
                      <span className="pf2-strand-val mono-num" style={{ color: st.avg === null ? 'var(--ink-3)' : barTone }}>
                        {st.avg === null ? '—' : `${st.avg}%`}
                      </span>
                    </div>
                    <div className="pf2-bar is-md" aria-hidden="true">
                      <span style={{ width: `${st.avg ?? 0}%`, background: barTone }} />
                    </div>
                    <div className="pf2-strand-sub tabular-nums">
                      {st.assessed > 0
                        ? `${st.strong}/${st.total} thành thạo · ${st.totalN} câu minh chứng`
                        : `${st.total} chuyên đề · ${st.totalN} câu (chưa đủ minh chứng)`}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pf2-divider" />

          <div className="pf2-side-block">
            <div className="pf2-panel-head is-tight">
              <h2>Nhịp 4 tuần gần đây</h2>
              <span className="pf2-count-meta">
                {data.trend && !data.trend.insufficientData && data.trend.delta !== null
                  ? data.trend.direction === 'up'
                    ? `Độ chính xác +${Math.round(data.trend.delta * 100)}%`
                    : data.trend.direction === 'down'
                    ? `Độ chính xác ${Math.round(data.trend.delta * 100)}%`
                    : 'Độ chính xác ổn định'
                  : 'Số câu & tỷ lệ đúng'}
              </span>
            </div>

            <WeeklyRhythm weeks={data.trend?.weeks ?? []} />
          </div>
        </section>
      </div>

      {/* 4. Nhận định tiến bộ tự động (từ engine shared/insights.mjs) */}
      {insights.length > 0 && (
        <section aria-label="Nhận định tiến bộ nổi bật">
          <div className="res-insights-grid">
            {insights.map((ins, i) => (
              <div key={i} className={`res-insight-card ${ins.tone ? `is-${ins.tone}` : ''}`}>
                <div className="res-insight-title">{ins.title}</div>
                <div className="res-insight-body">{ins.body}</div>
                {ins.action?.href && (
                  <button
                    type="button"
                    className="su-link"
                    style={{ alignSelf: 'flex-start', marginTop: 4 }}
                    onClick={() => go(ins.action!.href!.replace(/^#/, ''))}
                  >
                    {ins.action.label} →
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function WeeklyRhythm({ weeks }: { weeks: WeekBucket[] }) {
  const list = weeks.length === 4 ? weeks : [];
  if (!list.length) {
    return <div className="pf2-empty-inline">Chưa có dữ liệu luyện tập 4 tuần gần đây.</div>;
  }
  const maxQ = Math.max(10, ...list.map((w) => w.questions));
  const labels = ['3 tuần trước', '2 tuần trước', 'Tuần trước', 'Tuần này'];

  return (
    <div className="pf2-rhythm" aria-label="Biểu đồ nhịp học 4 tuần">
      {list.map((w, idx) => {
        const heightPct = w.questions > 0 ? Math.max(14, Math.round((w.questions / maxQ) * 100)) : 6;
        const accPct = w.accuracy !== null ? Math.round(w.accuracy * 100) : null;
        const tone =
          w.questions === 0
            ? 'is-empty'
            : accPct === null
            ? 'is-neutral'
            : accPct >= 75
            ? 'is-strong'
            : accPct >= 50
            ? 'is-ok'
            : 'is-weak';
        return (
          <div
            key={w.from}
            className={`pf2-rhythm-col ${idx === 3 ? 'is-current' : ''}`}
            title={`${labels[idx]} (${w.from} → ${w.to}): ${w.questions} câu${accPct !== null ? `, đúng ${accPct}%` : ''}`}
          >
            <span className="pf2-rhythm-q mono-num">{w.questions > 0 ? `${w.questions}` : '0'}</span>
            <div className="pf2-rhythm-track" aria-hidden="true">
              <div className={`pf2-rhythm-bar ${tone}`} style={{ height: `${heightPct}%` }} />
            </div>
            <span className="pf2-rhythm-acc mono-num">{accPct !== null ? `${accPct}%` : '—'}</span>
            <span className="pf2-rhythm-lbl">{idx === 3 ? 'Tuần này' : `T-${3 - idx}`}</span>
          </div>
        );
      })}
    </div>
  );
}
