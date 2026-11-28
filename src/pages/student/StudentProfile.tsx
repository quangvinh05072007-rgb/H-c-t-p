import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  MessageSquareWarning,
  Minus,
  Target,
  X,
} from 'lucide-react';
import { get, put } from '../../api';
import { ErrorBox, fmtDate, fmtDateTime, fmtScore, go, Loading, scoreColor, useApp, useAsync } from '../../ui/kit';
import {
  clampTooltipPercent,
  computeOverallMasteryPct,
  computeScoreTrend,
  computeTargetProgress,
  summarizeTopicMastery,
  type TopicMasteryCell,
} from '../../utils/studentProfileHelpers';

type ScorePoint = { id: number; at: number; score10: number; type: string; title: string };
type HistoryRow = {
  id: number;
  title: string;
  type: string;
  className: string | null;
  at: number;
  score10: number | null;
  hidden: boolean;
  questions: number;
};
type FormMasteryRow = {
  form: string;
  topic: string;
  value: number;
  n: number;
  lastAt?: number | null;
};
type WeekBucket = {
  from: string;
  to: string;
  questions: number;
  correct: number;
  accuracy: number | null;
  insufficientData: boolean;
};

type Profile = {
  summary: {
    done: number;
    avg10: number | null;
    best: number | null;
    streak: { current: number; longest: number; activeToday?: boolean };
    weeklyGoal?: {
      weekStart: string;
      weekEnd: string;
      target: number;
      done: number;
      remaining: number;
      activeDays: number;
      met: boolean;
    };
    totalAnswered?: number;
    reviewDue: number;
    appealsOpen: number;
  };
  target: number | null;
  forecast: { score: number; low: number; high: number } | null;
  trend?: {
    weeks: WeekBucket[];
    insufficientData: boolean;
    delta: number | null;
    direction: 'up' | 'down' | 'flat' | null;
  };
  scores: ScorePoint[];
  history: HistoryRow[];
  topics: (TopicMasteryCell & { strand?: string })[];
  formMastery?: FormMasteryRow[];
  errors: { type: string; label: string; n: number }[];
};

const TYPE_LABEL: Record<string, string> = {
  assignment: 'Bài giao',
  timed: 'Thi thật',
  practice: 'Luyện tập',
  mock: 'Thi thử THPT',
};

const TARGET_PRESETS = [6, 7, 7.5, 8, 8.5, 9, 9.5];
const HISTORY_INITIAL_LIMIT = 8;

type MasteryTab = 'topics' | 'forms' | 'errors';

export function StudentProfile() {
  const { user, meta, toast } = useApp();
  const { data, error, loading, reload } = useAsync(() => get<Profile>('/api/student/profile'), []);
  const [filter, setFilter] = useState<string>('all');
  const [masteryTab, setMasteryTab] = useState<MasteryTab>('topics');
  const [topicGrade, setTopicGrade] = useState<number | 'all'>(() => user.class?.grade ?? 12);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [editingGoal, setEditingGoal] = useState(false);
  const [savingGoal, setSavingGoal] = useState(false);
  const [localTarget, setLocalTarget] = useState<number | null | undefined>(undefined);

  const activeTarget = localTarget !== undefined ? localTarget : (data?.target ?? null);

  const history = useMemo(
    () => (data?.history ?? []).filter((h) => filter === 'all' || h.type === filter),
    [data, filter],
  );
  const visibleHistory = showAllHistory ? history : history.slice(0, HISTORY_INITIAL_LIMIT);

  const topicStatsAll = useMemo(
    () => summarizeTopicMastery(data?.topics ?? [], 'all'),
    [data?.topics],
  );
  const topicStatsView = useMemo(
    () => summarizeTopicMastery(data?.topics ?? [], topicGrade),
    [data?.topics, topicGrade],
  );
  const overallMasteryPct = useMemo(
    () => computeOverallMasteryPct(data?.topics ?? []),
    [data?.topics],
  );
  const scoreTrend = useMemo(
    () => computeScoreTrend(data?.scores ?? []),
    [data?.scores],
  );

  const strandSummary = useMemo(() => {
    const order = [
      { code: 'DS', name: meta?.strands?.DS || 'Đại số & Giải tích' },
      { code: 'HH', name: meta?.strands?.HH || 'Hình học & Đo lường' },
      { code: 'TK', name: meta?.strands?.TK || 'Xác suất & Thống kê' },
    ];
    return order.map((st) => {
      const items = (data?.topics ?? []).filter((t) => t.strand === st.code);
      const assessed = items.filter((t) => t.value !== null);
      const avg = assessed.length
        ? Math.round((assessed.reduce((acc, x) => acc + (x.value ?? 0), 0) / assessed.length) * 100)
        : null;
      const strong = assessed.filter((t) => (t.value ?? 0) >= 0.75).length;
      return { ...st, total: items.length, assessed: assessed.length, strong, avg };
    });
  }, [data?.topics, meta?.strands]);

  const formRows = useMemo(() => {
    const list = data?.formMastery ?? [];
    return list.map((fm) => ({
      ...fm,
      formName: meta?.forms?.find((f) => f.code === fm.form)?.name ?? fm.form,
      topicName: meta?.topics?.find((t) => t.code === fm.topic)?.name ?? fm.topic,
      pct: Math.round(fm.value * 100),
    }));
  }, [data?.formMastery, meta?.forms, meta?.topics]);

  const totalErrorCount = useMemo(
    () => (data?.errors ?? []).reduce((sum, item) => sum + item.n, 0),
    [data?.errors],
  );

  if (loading) return <Loading text="Đang tải tiến độ học tập…" />;
  if (error || !data) return <ErrorBox error={error ?? 'Không tải được dữ liệu tiến độ.'} onRetry={reload} />;

  const saveTarget = async (nextTarget: number | null) => {
    setSavingGoal(true);
    try {
      await put('/api/student/goal', { target: nextTarget });
      setLocalTarget(nextTarget);
      setEditingGoal(false);
      toast(nextTarget ? `Đã cập nhật mục tiêu ${fmtScore(nextTarget)} điểm.` : 'Đã xóa mục tiêu điểm.');
    } catch (e: any) {
      toast(e?.message || 'Không lưu được mục tiêu điểm.');
    } finally {
      setSavingGoal(false);
    }
  };

  const s = data.summary;
  const typesPresent = Array.from(new Set(data.history.map((h) => h.type)));
  const currentRefScore = data.forecast?.score ?? s.avg10;
  const targetProgress = computeTargetProgress(currentRefScore, activeTarget);
  const gradesToShow = topicGrade === 'all' ? [12, 11, 10] : [topicGrade];
  const assessedCountAll = topicStatsAll.total - topicStatsAll.unassessed;

  const weeklyDone = s.weeklyGoal?.done ?? 0;
  const weeklyTarget = s.weeklyGoal?.target ?? 50;
  const weeklyPct = weeklyTarget > 0 ? Math.min(100, Math.round((weeklyDone / weeklyTarget) * 100)) : 0;

  return (
    <div className="su-page pf2-page">
      <header className="nx-header pf2-header">
        <div className="nx-header-main">
          <h1>Kết quả & Tiến độ</h1>
          <p className="nx-header-sub tabular-nums">
            {s.done} bài đã nộp
            {typeof s.totalAnswered === 'number' && s.totalAnswered > 0 ? ` · ${s.totalAnswered} câu trong 90 ngày` : ''}
            {user.class?.name ? ` · Lớp ${user.class.name}` : ''}
          </p>
        </div>

        <div className="nx-header-actions">
          <div className="pf2-goal-wrap">
            <button
              type="button"
              className={`btn ghost sm pf2-goal-btn ${editingGoal ? 'is-open' : ''}`}
              aria-expanded={editingGoal}
              onClick={() => setEditingGoal((v) => !v)}
            >
              <Target size={14} aria-hidden="true" />
              <span>
                {activeTarget ? (
                  <>
                    Mục tiêu <b className="mono-num">{fmtScore(activeTarget)}</b>
                  </>
                ) : (
                  'Đặt mục tiêu'
                )}
              </span>
            </button>

            {editingGoal && (
              <div className="pf2-goal-pop" role="dialog" aria-label="Chọn điểm mục tiêu">
                <div className="pf2-goal-pop-head">
                  <span>Điểm mục tiêu</span>
                  <button
                    type="button"
                    className="pf2-icon-x"
                    aria-label="Đóng chọn mục tiêu"
                    onClick={() => setEditingGoal(false)}
                  >
                    <X size={13} />
                  </button>
                </div>
                <div className="pf2-goal-presets">
                  {TARGET_PRESETS.map((v) => (
                    <button
                      key={v}
                      type="button"
                      disabled={savingGoal}
                      className={`pf2-preset ${activeTarget === v ? 'is-on' : ''}`}
                      onClick={() => saveTarget(v)}
                    >
                      {fmtScore(v)}
                    </button>
                  ))}
                </div>
                {activeTarget !== null && (
                  <button
                    type="button"
                    disabled={savingGoal}
                    className="pf2-goal-clear"
                    onClick={() => saveTarget(null)}
                  >
                    Bỏ mục tiêu hiện tại
                  </button>
                )}
              </div>
            )}
          </div>

          <button type="button" className="btn ghost sm" onClick={() => go('/khieu-nai')}>
            <MessageSquareWarning size={14} aria-hidden="true" />
            <span>Khiếu nại{s.appealsOpen > 0 ? ` (${s.appealsOpen})` : ''}</span>
          </button>
        </div>
      </header>

      {/* Dải 4 chỉ số tiến độ hợp nhất */}
      <section className="sh-kpi-strip pf2-kpi-strip" aria-label="Tổng quan tiến độ học tập">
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
            {s.best !== null ? `Cao nhất ${fmtScore(s.best)} · ${data.scores.length} bài tính điểm` : 'Chưa có bài tính điểm'}
          </span>
        </div>

        <div className="sh-kpi-cell">
          <div className="pf2-kpi-top">
            <span className="sh-kpi-label">{activeTarget ? 'Tiến độ mục tiêu' : 'Điểm dự báo'}</span>
            {activeTarget && (
              <span className="pf2-kpi-tag mono-num">{fmtScore(activeTarget)}đ</span>
            )}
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
                  : 'Cần thêm bài để ước lượng'
              : data.forecast
                ? `Khoảng dự báo ${fmtScore(data.forecast.low)} – ${fmtScore(data.forecast.high)}`
                : 'Đặt mục tiêu để theo dõi tiến độ'}
          </span>
        </div>

        <div className="sh-kpi-cell">
          <div className="pf2-kpi-top">
            <span className="sh-kpi-label">Độ vững kiến thức</span>
            <span className="pf2-kpi-tag mono-num">
              {assessedCountAll}/{topicStatsAll.total} CĐ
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
              ? `${topicStatsAll.strong} vững · ${topicStatsAll.ok} đang lên · ${topicStatsAll.weak} còn yếu`
              : 'Chưa đủ câu đánh giá chuyên đề'}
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

      {/* Khối phân tích trực quan chính: Biểu đồ điểm số (trái) + Mạch kiến thức & Nhịp 4 tuần (phải) */}
      <div className="pf2-analytics-grid">
        <section className="pf2-panel pf2-chart-panel" aria-label="Quá trình điểm số">
          <div className="pf2-panel-head pf2-panel-head-inline">
            <div className="pf2-panel-title-wrap">
              <h2>Quá trình điểm số</h2>
              <p className="pf2-panel-sub">
                {data.scores.length >= 2
                  ? `Diễn biến qua ${data.scores.length} bài gần nhất · Nhấn điểm để xem lại bài`
                  : 'Diễn biến điểm các bài kiểm tra và đề luyện có từ 5 câu trở lên'}
              </p>
            </div>
            <div className="pf2-panel-badges">
              {scoreTrend.delta !== null && (
                <span className={`pf2-trend-pill is-${scoreTrend.direction}`}>
                  {scoreTrend.direction === 'up'
                    ? `Tiến bộ +${fmtScore(scoreTrend.delta)}`
                    : scoreTrend.direction === 'down'
                      ? `Giảm ${fmtScore(Math.abs(scoreTrend.delta))}`
                      : 'Giữ ổn định'}
                </span>
              )}
              <span className="pf2-count-meta mono-num">{data.scores.length} bài</span>
            </div>
          </div>

          <ScoreChart points={data.scores} target={activeTarget} />
        </section>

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
                        ? `${st.strong}/${st.total} thành thạo · ${st.assessed} chuyên đề có dữ liệu`
                        : `${st.total} chuyên đề · Chưa đủ dữ liệu`}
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

      {/* Khối theo dõi độ vững chi tiết: 1 khung thống nhất có tab chuyển gọn */}
      <section className="pf2-panel pf2-mastery-panel" aria-label="Tiến độ chi tiết theo chuyên đề">
        <div className="pf2-mastery-head">
          <div className="pf2-tabs" role="tablist" aria-label="Chế độ xem tiến độ chi tiết">
            <button
              type="button"
              role="tab"
              aria-selected={masteryTab === 'topics'}
              className={`pf2-tab ${masteryTab === 'topics' ? 'is-active' : ''}`}
              onClick={() => setMasteryTab('topics')}
            >
              <span>Chuyên đề</span>
              <em className="mono-num">{topicStatsView.total}</em>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={masteryTab === 'forms'}
              className={`pf2-tab ${masteryTab === 'forms' ? 'is-active' : ''}`}
              onClick={() => setMasteryTab('forms')}
            >
              <span>Dạng bài</span>
              <em className="mono-num">{formRows.length}</em>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={masteryTab === 'errors'}
              className={`pf2-tab ${masteryTab === 'errors' ? 'is-active' : ''}`}
              onClick={() => setMasteryTab('errors')}
            >
              <span>Lỗi 30 ngày</span>
              <em className="mono-num">{totalErrorCount}</em>
            </button>
          </div>

          {masteryTab === 'topics' && (
            <div className="seg" role="group" aria-label="Chọn khối lớp">
              {([12, 11, 10, 'all'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  className={topicGrade === g ? 'on' : ''}
                  onClick={() => setTopicGrade(g)}
                >
                  {g === 'all' ? 'Tất cả' : `Lớp ${g}`}
                </button>
              ))}
            </div>
          )}

          {masteryTab === 'errors' && data.errors.length > 0 && (
            <button type="button" className="su-link" onClick={() => go('/so-tay-loi-sai')}>
              Xem Sổ tay lỗi sai →
            </button>
          )}
        </div>

        {masteryTab === 'topics' && (
          <div className="pf2-mastery-body">
            <div className="pf2-summary-rail">
              <span className="pf2-legend-item">
                <i className="is-strong" />
                Vững ≥75% <b className="mono-num">{topicStatsView.strong}</b>
              </span>
              <span className="pf2-legend-item">
                <i className="is-ok" />
                Đang lên 50–74% <b className="mono-num">{topicStatsView.ok}</b>
              </span>
              <span className="pf2-legend-item">
                <i className="is-weak" />
                Cần cải thiện &lt;50% <b className="mono-num">{topicStatsView.weak}</b>
              </span>
              <span className="pf2-legend-item">
                <i className="is-none" />
                Chưa đủ dữ liệu <b className="mono-num">{topicStatsView.unassessed}</b>
              </span>
            </div>

            <div className="pf2-topic-groups">
              {gradesToShow.map((g) => {
                const list = data.topics.filter((t) => t.grade === g);
                if (!list.length) return null;
                return (
                  <div key={g} className="pf2-grade-group">
                    {topicGrade === 'all' && <div className="pf2-grade-label">Khối lớp {g}</div>}
                    <div className="pf2-topic-grid">
                      {list.map((t) => {
                        const pct = t.value === null ? null : Math.round(t.value * 100);
                        const band = t.band ?? 'none';
                        return (
                          <div
                            key={t.code}
                            className={`pf2-topic-row is-${band}`}
                            title={
                              pct === null
                                ? `${t.name}: ${t.n ? `mới làm ${t.n} câu, cần tối thiểu 5 câu để đánh giá` : 'chưa có dữ liệu'}`
                                : `${t.name}: tỷ lệ đúng ${pct}% qua ${t.n} câu`
                            }
                          >
                            <div className="pf2-topic-top">
                              <span className="pf2-topic-name">{t.name}</span>
                              <span className="pf2-topic-nums mono-num">
                                <strong className={`is-${band}`}>{pct === null ? '—' : `${pct}%`}</strong>
                                {t.n > 0 && <small>{t.n} câu</small>}
                              </span>
                            </div>
                            <div className="pf2-bar" aria-hidden="true">
                              <span className={`is-${band}`} style={{ width: `${pct ?? 0}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {masteryTab === 'forms' && (
          <div className="pf2-mastery-body">
            {formRows.length === 0 ? (
              <div className="pf2-empty-inline">
                Chưa có đủ lượt làm bài để thống kê tiến độ theo từng dạng toán.
              </div>
            ) : (
              <div className="pf2-form-grid">
                {formRows.map((fm) => {
                  const band = fm.pct >= 75 ? 'strong' : fm.pct >= 50 ? 'ok' : 'weak';
                  return (
                    <div key={fm.form} className="pf2-topic-row">
                      <div className="pf2-topic-top">
                        <div className="pf2-form-title-col">
                          <span className="pf2-topic-name">{fm.formName}</span>
                          <span className="pf2-form-topic">{fm.topicName}</span>
                        </div>
                        <span className="pf2-topic-nums mono-num">
                          <strong className={`is-${band}`}>{fm.pct}%</strong>
                          <small>{fm.n} lượt</small>
                        </span>
                      </div>
                      <div className="pf2-bar" aria-hidden="true">
                        <span className={`is-${band}`} style={{ width: `${fm.pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {masteryTab === 'errors' && (
          <div className="pf2-mastery-body">
            {data.errors.length === 0 ? (
              <div className="pf2-empty-inline">
                Chưa ghi nhận lỗi sai nào trong 30 ngày gần đây.
              </div>
            ) : (
              <div className="pf2-error-grid">
                {data.errors.map((e) => {
                  const share = totalErrorCount > 0 ? Math.round((e.n / totalErrorCount) * 100) : 0;
                  return (
                    <div key={e.type} className="pf2-topic-row">
                      <div className="pf2-topic-top">
                        <span className="pf2-topic-name">{e.label}</span>
                        <span className="pf2-topic-nums mono-num">
                          <strong className="is-weak">{e.n} câu</strong>
                          <small>{share}%</small>
                        </span>
                      </div>
                      <div className="pf2-bar" aria-hidden="true">
                        <span className="is-warn" style={{ width: `${Math.max(8, share)}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Nhật ký bài làm dạng bảng sạch sẽ */}
      <section className="pf2-panel pf2-history-panel" aria-label="Nhật ký kết quả bài làm">
        <div className="pf2-panel-head">
          <div>
            <h2>Nhật ký bài làm</h2>
            <p className="pf2-panel-sub">Nhấn vào từng bài để xem chi tiết đáp án và nhận xét</p>
          </div>
          {typesPresent.length > 1 && (
            <div className="seg" role="group" aria-label="Lọc loại bài làm">
              <button type="button" className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>
                Tất cả
              </button>
              {typesPresent.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={filter === t ? 'on' : ''}
                  onClick={() => setFilter(t)}
                >
                  {TYPE_LABEL[t] ?? t}
                </button>
              ))}
            </div>
          )}
        </div>

        {history.length === 0 ? (
          <div className="pf2-empty-inline">Chưa có bài làm nào được ghi nhận.</div>
        ) : (
          <div className="pf2-table">
            <div className="pf2-table-head" aria-hidden="true">
              <span>Bài làm</span>
              <span>Thời gian</span>
              <span>Quy mô</span>
              <span className="pf2-col-right">Kết quả</span>
            </div>
            {visibleHistory.map((h) => {
              const scorePct = h.score10 !== null ? Math.max(0, Math.min(100, h.score10 * 10)) : 0;
              return (
                <a key={h.id} className="pf2-trow" href={`#/ket-qua/${h.id}`}>
                  <div className="pf2-tcell-title">
                    <span className="pf2-row-title">{h.title}</span>
                    <span className="pf2-row-sub">
                      <span className={`pf2-type-dot is-${h.type}`} aria-hidden="true" />
                      <span>{TYPE_LABEL[h.type] ?? h.type}</span>
                      {h.className && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Lớp {h.className}</span>
                        </>
                      )}
                    </span>
                  </div>

                  <div className="pf2-tcell-date mono-num">{fmtDateTime(h.at)}</div>

                  <div className="pf2-tcell-qty mono-num">{h.questions} câu</div>

                  <div className="pf2-tcell-score">
                    {!h.hidden && h.score10 !== null && (
                      <div className="pf2-mini-meter" aria-hidden="true">
                        <span style={{ width: `${scorePct}%`, background: scoreColor(h.score10) }} />
                      </div>
                    )}
                    <strong className="mono-num" style={{ color: h.hidden ? 'var(--ink-3)' : scoreColor(h.score10) }}>
                      {h.hidden ? 'Chờ điểm' : h.score10 === null ? '—' : fmtScore(h.score10)}
                    </strong>
                    <ChevronRight size={14} className="pf2-row-chev" aria-hidden="true" />
                  </div>
                </a>
              );
            })}

            {history.length > HISTORY_INITIAL_LIMIT && (
              <div className="pf2-table-more">
                <button
                  type="button"
                  className="su-link"
                  onClick={() => setShowAllHistory((v) => !v)}
                >
                  {showAllHistory ? 'Thu gọn nhật ký' : `Xem tất cả ${history.length} bài làm`}
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

/** Biểu đồ nhịp 4 tuần: trực quan hóa số lượng câu làm và tỷ lệ đúng mỗi tuần. */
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

/** Biểu đồ tiến bộ điểm số hỗ trợ mượt cả 0 điểm, 1 điểm và nhiều điểm. */
function ScoreChart({ points, target }: { points: ScorePoint[]; target: number | null }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 600;
  const H = 250;
  const pad = { l: 34, r: 16, t: 16, b: 28 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const y = (v: number) => pad.t + ih - (Math.max(0, Math.min(10, v)) / 10) * ih;

  if (points.length === 0) {
    return (
      <div className="pf2-chart-empty">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Chưa có dữ liệu điểm số">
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
        <p className="pf2-chart-note">Hoàn thành bài kiểm tra đầu tiên để bắt đầu vẽ biểu đồ tiến bộ.</p>
      </div>
    );
  }

  if (points.length === 1) {
    const p = points[0];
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
          <span className="pf2-chart-foot-title">{p.title}</span>
          <span className="pf2-chart-foot-hint">Hoàn thành thêm 1 bài có điểm để nối đường xu hướng.</span>
        </div>
      </div>
    );
  }

  const x = (i: number) => pad.l + (i / (points.length - 1)) * iw;
  const linePath = points
    .map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.score10).toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L${x(points.length - 1).toFixed(1)} ${(pad.t + ih).toFixed(1)} L${x(0).toFixed(1)} ${(pad.t + ih).toFixed(1)} Z`;
  const hp = hover !== null ? points[hover] : null;
  const minScore = Math.min(...points.map((p) => p.score10));
  const maxScore = Math.max(...points.map((p) => p.score10));
  const firstScore = points[0].score10;
  const latestScore = points[points.length - 1].score10;

  return (
    <div className="pf2-chart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Điểm ${points.length} bài gần nhất, từ ${fmtScore(firstScore)} đến ${fmtScore(latestScore)}`}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id="pf2ScoreFill" x1="0" y1="0" x2="0" y2="1">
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
        <path d={areaPath} fill="url(#pf2ScoreFill)" />
        <path d={linePath} className="pf2-line" />
        {hp && <line x1={x(hover!)} x2={x(hover!)} y1={pad.t} y2={pad.t + ih} className="pf2-cross" />}
        {points.map((p, i) => (
          <circle
            key={p.id}
            cx={x(i)}
            cy={y(p.score10)}
            r={hover === i ? 5.5 : 3.8}
            className="pf2-dot"
          />
        ))}
        <text x={pad.l} y={H - 6} className="pf2-axis">
          {fmtDate(points[0].at)}
        </text>
        {points.length >= 3 && (
          <text x={pad.l + iw / 2} y={H - 6} className="pf2-axis" textAnchor="middle">
            {fmtDate(points[Math.floor(points.length / 2)].at)}
          </text>
        )}
        <text x={W - pad.r} y={H - 6} className="pf2-axis" textAnchor="end">
          {fmtDate(points[points.length - 1].at)}
        </text>
        {points.map((p, i) => (
          <rect
            key={`h${p.id}`}
            x={x(i) - iw / points.length / 2}
            y={pad.t}
            width={Math.max(14, iw / points.length)}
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
          <b className="mono-num" style={{ color: scoreColor(latestScore) }}>{fmtScore(latestScore)}</b>
        </div>
      </div>

      {hp && (
        <div
          className="pf2-tip"
          style={{ left: `${clampTooltipPercent(x(hover!), W)}%` }}
        >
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
}
