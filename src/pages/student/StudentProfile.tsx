import { AtlasPageKicker } from '../../ui/AtlasWorkflows';
import { useMemo, useState } from 'react';
import {
  BookCheck,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Flame,
  Lightbulb,
  MessageSquareWarning,
  Target,
  TrendingUp,
  TriangleAlert,
} from 'lucide-react';
import { get, post } from '../../api';
import { ErrorBox, fmtDate, fmtDateTime, fmtScore, go, Loading, scoreColor, useApp, useAsync } from '../../ui/kit';
import {
  clampTooltipPercent,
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
type Insight = {
  key: string;
  tone: 'bad' | 'warn' | 'info' | 'good';
  title: string;
  body: string;
  action?: { kind: 'topic' | 'notebook' | 'practice'; topic?: string };
};
type FormMasteryRow = {
  form: string;
  topic: string;
  value: number;
  n: number;
  lastAt?: number | null;
};

type Profile = {
  summary: {
    done: number;
    avg10: number | null;
    best: number | null;
    streak: { current: number; longest: number };
    reviewDue: number;
    appealsOpen: number;
  };
  target: number | null;
  forecast: { score: number; low: number; high: number } | null;
  scores: ScorePoint[];
  history: HistoryRow[];
  topics: (TopicMasteryCell & { strand?: string })[];
  formMastery?: FormMasteryRow[];
  errors: { type: string; label: string; n: number }[];
  insights: Insight[];
};

const TYPE_LABEL: Record<string, string> = {
  assignment: 'Bài giao',
  timed: 'Thi thật',
  practice: 'Luyện tập',
  mock: 'Thi thử THPT',
};
const TYPE_TONE: Record<string, string> = {
  assignment: 'var(--cyan)',
  timed: 'var(--bad)',
  practice: 'var(--good)',
  mock: 'var(--warn)',
};
const ICON = { bad: TriangleAlert, warn: CircleAlert, info: Lightbulb, good: TrendingUp } as const;
const HISTORY_INITIAL_LIMIT = 8;

export function StudentProfile() {
  const { user, meta, toast } = useApp();
  const { data, error, loading, reload } = useAsync(() => get<Profile>('/api/student/profile'), []);
  const [filter, setFilter] = useState<string>('all');
  const [topicGrade, setTopicGrade] = useState<number | 'all'>(() => user.class?.grade ?? 12);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [busy, setBusy] = useState(false);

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

  const priorityForms = useMemo(() => {
    const list = data?.formMastery ?? [];
    return list.slice(0, 6).map((fm) => ({
      ...fm,
      formName: meta?.forms?.find((f) => f.code === fm.form)?.name ?? fm.form,
      topicName: meta?.topics?.find((t) => t.code === fm.topic)?.name ?? fm.topic,
      pct: Math.round(fm.value * 100),
    }));
  }, [data?.formMastery, meta?.forms, meta?.topics]);

  if (loading) return <Loading text="Đang mở hồ sơ…" />;
  if (error || !data) return <ErrorBox error={error ?? 'Không mở được hồ sơ.'} onRetry={reload} />;

  const practiceTopic = async (topic?: string) => {
    setBusy(true);
    try {
      const a = await post<any>(
        '/api/practice/start',
        topic ? { mode: 'topic', topics: [topic], count: 8 } : { mode: 'weak', count: 10 },
      );
      go(`/thi/${a.id}`);
    } catch (e: any) {
      toast(e.message);
      setBusy(false);
    }
  };

  const runAction = (a?: Insight['action']) => {
    if (!a) return;
    if (a.kind === 'notebook') go('/so-tay-loi-sai');
    else if (a.kind === 'topic') go(`/tu-hoc?chuyen-de=${encodeURIComponent(a.topic ?? '')}`);
    else practiceTopic();
  };

  const actionLabel = (a?: Insight['action']) =>
    !a
      ? null
      : a.kind === 'notebook'
      ? 'Mở Sổ tay lỗi sai'
      : a.kind === 'topic'
      ? 'Học chuyên đề này'
      : 'Luyện 10 câu';

  const s = data.summary;
  const typesPresent = Array.from(new Set(data.history.map((h) => h.type)));
  const currentRefScore = data.forecast?.score ?? s.avg10;
  const targetProgress = computeTargetProgress(currentRefScore, data.target);
  const gradesToShow = topicGrade === 'all' ? [12, 11, 10] : [topicGrade];

  return (
    <div className="su-page pf-page atlas-domain">
      <header className="nx-header">
        <div className="nx-header-main">
          <AtlasPageKicker text="ANALYTICS / HỒ SƠ NĂNG LỰC"/><h1>Kết quả học tập</h1>
          <p className="nx-header-sub tabular-nums">
            {s.done} bài đã hoàn thành{user.class?.name ? ` · Lớp ${user.class.name}` : ''} · Theo dõi điểm số, tiến độ và chuyên đề cần củng cố.
          </p>
        </div>
        <div className="nx-header-actions">
          <button type="button" className="btn ghost sm" onClick={() => go('/khieu-nai')}>
            <MessageSquareWarning size={14} aria-hidden="true" /> Khiếu nại{s.appealsOpen > 0 ? ` (${s.appealsOpen})` : ''}
          </button>
          <button type="button" className="btn primary" disabled={busy} onClick={() => practiceTopic()}>
            Luyện 10 câu yếu
          </button>
        </div>
      </header>

      <section className="nx-stats-strip" aria-label="Chỉ số học tập tổng quan">
        <div className="nx-stat-item">
          <div className="nx-stat-head">
            <span className="nx-stat-label">Điểm TB (10 bài)</span>
            <span className={`nx-stat-ico ${s.avg10 !== null && s.avg10 < 5 ? 'is-rose' : 'is-blue'}`} aria-hidden="true">
              <TrendingUp size={15} />
            </span>
          </div>
          <span className="nx-stat-val" style={{ color: scoreColor(s.avg10) }}>
            {s.avg10 === null ? '—' : fmtScore(s.avg10)}
          </span>
          <span className="nx-stat-sub">Cao nhất: {s.best === null ? '—' : fmtScore(s.best)}</span>
        </div>
        <div className="nx-stat-item">
          <div className="nx-stat-head">
            <span className="nx-stat-label">Mục tiêu · Dự báo</span>
            <span className="nx-stat-ico is-indigo" aria-hidden="true"><Target size={15} /></span>
          </div>
          <span className="nx-stat-val">
            {data.target ? fmtScore(data.target) : data.forecast ? fmtScore(data.forecast.score) : '—'}
          </span>
          <span className="nx-stat-sub">
            {data.target ? `${targetProgress.pct}% mục tiêu` : data.forecast ? 'Dự báo hiện tại' : 'Chưa đặt mục tiêu'}
          </span>
        </div>
        <div className="nx-stat-item">
          <div className="nx-stat-head">
            <span className="nx-stat-label">Chuyên đề thành thạo</span>
            <span className="nx-stat-ico is-green" aria-hidden="true"><BookCheck size={15} /></span>
          </div>
          <span className="nx-stat-val">
            {topicStatsAll.strong}/{topicStatsAll.total}
          </span>
          <span className="nx-stat-sub">
            {topicStatsAll.weak > 0
              ? `${topicStatsAll.weak} cần củng cố`
              : topicStatsAll.ok > 0
              ? `${topicStatsAll.ok} đang học`
              : 'Chưa đủ dữ liệu'}
          </span>
        </div>
        <div className="nx-stat-item">
          <div className="nx-stat-head">
            <span className="nx-stat-label">Chuỗi học tập</span>
            <span className="nx-stat-ico is-amber" aria-hidden="true"><Flame size={15} /></span>
          </div>
          <span className="nx-stat-val">{s.streak.current} ngày</span>
          <span className="nx-stat-sub">Kỷ lục {s.streak.longest} ngày</span>
        </div>
      </section>

      {/* Gợi ý hành động bám mục tiêu & dạng bài yếu nhất */}
      {(() => {
        const gap =
          data.target !== null && currentRefScore !== null
            ? Math.max(0, Number((data.target - currentRefScore).toFixed(2)))
            : null;
        const weakestForm = priorityForms[0] ?? null;
        const weakestTopic = (data.topics ?? [])
          .filter((t) => t.value !== null && t.value < 0.65)
          .sort((a, b) => (a.value ?? 1) - (b.value ?? 1))[0] ?? null;

        if (!weakestForm && !weakestTopic && !(gap !== null && gap > 0)) return null;

        const headline =
          gap !== null && gap > 0 && data.target !== null
            ? `Còn thiếu khoảng ${fmtScore(gap)} điểm so với mục tiêu ${fmtScore(data.target)}`
            : weakestForm
            ? `Ưu tiên củng cố: ${weakestForm.formName}`
            : `Ưu tiên củng cố: ${weakestTopic!.name}`;

        const subline = weakestForm
          ? `Dạng yếu nhất hiện tại là "${weakestForm.formName}" (${weakestForm.pct}% · ${weakestForm.topicName}). Luyện tập trung 1 lượt giúp cải thiện điểm nhanh nhất.`
          : weakestTopic
          ? `Chuyên đề "${weakestTopic.name}" đang ở mức ${Math.round((weakestTopic.value ?? 0) * 100)}%. Làm thêm 8 câu trọng tâm để nâng tỷ lệ đúng.`
          : 'Luyện tập trung 10 câu thuộc nhóm chuyên đề còn yếu để thu hẹp khoảng cách điểm.';

        return (
          <section className="nx-panel pf-goal-bridge" aria-label="Lộ trình tăng điểm nhanh">
            <div className="nx-row-copy">
              <div className="nx-row-title">{headline}</div>
              <div className="nx-row-sub" style={{ whiteSpace: 'normal' }}>{subline}</div>
            </div>
            <button
              type="button"
              className="btn primary sm"
              disabled={busy}
              onClick={() =>
                weakestForm
                  ? go(`/luyen-vo-han?topic=${encodeURIComponent(weakestForm.topic)}&form=${encodeURIComponent(weakestForm.form)}`)
                  : weakestTopic
                  ? practiceTopic(weakestTopic.code)
                  : practiceTopic()
              }
            >
              {weakestForm ? 'Luyện dạng này ngay →' : 'Luyện bù điểm ngay →'}
            </button>
          </section>
        );
      })()}

      {/* Hàng 1: Xu hướng điểm + Điểm cần chú ý */}
      <div className="pf-top">
        <section className="su-card pf-card" aria-label="Xu hướng điểm">
          <div className="su-card-head">
            <h2>Xu hướng điểm</h2>
            <span className="pf-meta-muted tabular-nums">{data.scores.length} bài có điểm</span>
          </div>
          <ScoreChart points={data.scores} target={data.target} />
        </section>

        <section className="su-card pf-card" aria-label="Điểm cần chú ý">
          <div className="su-card-head">
            <h2>Điểm cần chú ý</h2>
            {data.insights.length > 0 && (
              <span className="pf-meta-muted tabular-nums">{data.insights.length} mục</span>
            )}
          </div>
          {data.insights.length === 0 ? (
            <div className="pf-calm-empty">
              <CheckCircle2 size={18} aria-hidden="true" />
              <span>Tiến độ ổn định, chưa phát hiện điểm yếu nổi bật.</span>
            </div>
          ) : (
            <div className="pf-insights">
              {data.insights.map((it) => {
                const I = ICON[it.tone];
                const label = actionLabel(it.action);
                return (
                  <div key={it.key} className={`pf-insight is-${it.tone}`}>
                    <div className="pf-insight-icon">
                      <I size={15} aria-hidden="true" />
                    </div>
                    <div className="pf-insight-body">
                      <strong>{it.title}</strong>
                      <p>{it.body}</p>
                      {label && (
                        <button
                          type="button"
                          className="su-link"
                          disabled={busy}
                          onClick={() => runAction(it.action)}
                        >
                          {label} →
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Hàng 1.5: Năng lực theo 3 Mạch kiến thức GDPT 2018 */}
      <section className="t4-strand-strip" aria-label="Năng lực theo 3 mạch kiến thức">
        {strandSummary.map((st) => (
          <div key={st.code} className="t4-strand-item">
            <div className="t4-strand-head">
              <span className="t4-strand-name">{st.name}</span>
              <span
                className="t4-strand-pct"
                style={{
                  color:
                    st.avg === null
                      ? 'var(--ink-3)'
                      : st.avg >= 75
                        ? 'var(--good)'
                        : st.avg < 50
                          ? 'var(--bad)'
                          : 'var(--warn)',
                }}
              >
                {st.avg === null ? '—' : `${st.avg}%`}
              </span>
            </div>
            <div className="su-bar" aria-hidden="true">
              <span
                style={{
                  width: `${st.avg ?? 0}%`,
                  background: st.avg !== null && st.avg >= 75 ? 'var(--good)' : st.avg !== null && st.avg < 50 ? 'var(--warn)' : 'var(--primary)',
                }}
              />
            </div>
            <div className="t4-strand-sub">
              {st.assessed > 0
                ? `${st.strong}/${st.total} chuyên đề thành thạo · Đã đánh giá ${st.assessed}`
                : `${st.total} chuyên đề · Chưa đủ dữ liệu`}
            </div>
          </div>
        ))}
      </section>

      {/* Hàng 2: Bản đồ chuyên đề (có bộ chuyển khối lớp gọn) */}
      <section className="su-card pf-card" aria-label="Bản đồ chuyên đề">
        <div className="pf-map-head">
          <div className="pf-map-title">
            <h2>Bản đồ chuyên đề</h2>
            <span className="pf-meta-muted tabular-nums">
              {topicStatsView.strong}/{topicStatsView.total} thành thạo
            </span>
          </div>

          <div className="pf-map-controls">
            <div className="pf-legend" aria-hidden="true">
              <span><i className="is-weak" />&lt;50%</span>
              <span><i className="is-ok" />50–75%</span>
              <span><i className="is-strong" />&gt;75%</span>
              <span><i className="is-none" />Chưa đánh giá</span>
            </div>

            <div className="seg" role="group" aria-label="Chọn khối lớp xem bản đồ chuyên đề">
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
          </div>
        </div>

        <div className="pf-map-body">
          {gradesToShow.map((g) => {
            const list = data.topics.filter((t) => t.grade === g);
            if (!list.length) return null;
            return (
              <div key={g} className={topicGrade === 'all' ? 'pf-grade' : 'pf-grade-single'}>
                {topicGrade === 'all' && <div className="pf-grade-name">Lớp {g}</div>}
                <div className="pf-cells">
                  {list.map((t) => {
                    const pct = t.value === null ? null : Math.round(t.value * 100);
                    return (
                      <button
                        key={t.code}
                        type="button"
                        className={`pf-cell is-${t.band ?? 'none'}`}
                        onClick={() => go(`/tu-hoc?chuyen-de=${encodeURIComponent(t.code)}`)}
                        title={
                          pct === null
                            ? `${t.name}: ${t.n ? `mới ${t.n} câu, cần thêm để đánh giá` : 'chưa làm câu nào'}`
                            : `${t.name}: đúng ${pct}% (${t.n} câu)`
                        }
                      >
                        <span className="pf-cell-name">{t.name}</span>
                        <span className="pf-cell-val tabular-nums">
                          {pct === null ? (t.n ? `${t.n} câu` : '—') : `${pct}%`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Hàng 2.5: Dạng bài cần củng cố (Tầng 4 — nối trực tiếp Luyện tức thì) */}
      {priorityForms.length > 0 && (
        <section className="su-card pf-card" aria-label="Dạng bài ưu tiên luyện tập">
          <div className="su-card-head">
            <h2>Dạng bài cần củng cố</h2>
            <span className="pf-meta-muted">Xếp từ mức thành thạo thấp đến cao</span>
          </div>
          <div className="t4-form-grid">
            {priorityForms.map((fm) => (
              <div key={fm.form} className="t4-form-row">
                <div className="t4-form-info">
                  <div className="t4-form-name">{fm.formName}</div>
                  <div className="t4-form-meta">
                    <span>{fm.topicName}</span>
                    <span aria-hidden="true">·</span>
                    <strong
                      style={{
                        color: fm.pct >= 75 ? 'var(--good)' : fm.pct < 50 ? 'var(--bad)' : 'var(--warn)',
                      }}
                    >
                      {fm.pct}% ({fm.n} lượt)
                    </strong>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => go(`/luyen-vo-han?topic=${encodeURIComponent(fm.topic)}&form=${encodeURIComponent(fm.form)}`)}
                >
                  Luyện →
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Hàng 3: Lịch sử làm bài + Kiểu lỗi 30 ngày */}
      <div className="pf-bottom">
        <section className="su-card pf-card" aria-label="Lịch sử làm bài">
          <div className="su-card-head">
            <h2>Lịch sử làm bài</h2>
            {typesPresent.length > 1 && (
              <div className="seg" role="group" aria-label="Lọc loại bài">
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
            <div className="pf-calm-empty">Chưa có lịch sử làm bài.</div>
          ) : (
            <>
              <div className="pf-history-list">
                {visibleHistory.map((h) => (
                  <a key={h.id} className="pf-row" href={`#/ket-qua/${h.id}`}>
                    <span className="pf-row-main">
                      <span className="pf-row-title">{h.title}</span>
                      <span className="pf-row-meta tabular-nums">
                        <span
                          className="pf-row-type"
                          style={{ color: TYPE_TONE[h.type] ?? 'var(--primary)' }}
                        >
                          {TYPE_LABEL[h.type] ?? h.type}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{fmtDateTime(h.at)}</span>
                        {h.className && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Lớp {h.className}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{h.questions} câu</span>
                      </span>
                    </span>
                    <b className="pf-row-score tabular-nums" style={{ color: scoreColor(h.score10) }}>
                      {h.hidden ? 'Chờ điểm' : h.score10 === null ? '—' : fmtScore(h.score10)}
                    </b>
                    <ChevronRight size={15} className="pf-row-chev" aria-hidden="true" />
                  </a>
                ))}
              </div>

              {history.length > HISTORY_INITIAL_LIMIT && (
                <div className="pf-history-more">
                  <button
                    type="button"
                    className="su-link"
                    onClick={() => setShowAllHistory((v) => !v)}
                  >
                    {showAllHistory ? 'Thu gọn' : `Xem tất cả ${history.length} bài`}
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        <section className="su-card pf-card" aria-label="Kiểu lỗi 30 ngày">
          <div className="su-card-head">
            <h2>Kiểu lỗi · 30 ngày</h2>
            {data.errors.length > 0 && (
              <button type="button" className="su-link" onClick={() => go('/so-tay-loi-sai')}>
                Sổ tay lỗi sai →
              </button>
            )}
          </div>
          {data.errors.length === 0 ? (
            <div className="pf-calm-empty">Chưa ghi nhận lỗi nào trong 30 ngày qua.</div>
          ) : (
            <div className="pf-error-list">
              {data.errors.map((e) => (
                <div key={e.type} className="pf-error-item">
                  <div className="su-topic-foot">
                    <span className="pf-error-label">{e.label}</span>
                    <b className="tabular-nums">{e.n} câu</b>
                  </div>
                  <div className="su-bar">
                    <span
                      style={{
                        width: `${Math.max(6, Math.round((e.n / data.errors[0].n) * 100))}%`,
                        background: 'var(--warn)',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/** Biểu đồ đường điểm theo thời gian với vùng tô nhẹ, đường mục tiêu và chú thích tự căn mép. */
function ScoreChart({ points, target }: { points: ScorePoint[]; target: number | null }) {
  const [hover, setHover] = useState<number | null>(null);
  if (points.length < 2) {
    return (
      <div className="pf-calm-empty" style={{ padding: '24px 0' }}>
        Cần ít nhất 2 bài có điểm để vẽ xu hướng.
      </div>
    );
  }
  const W = 560;
  const H = 200;
  const pad = { l: 30, r: 14, t: 14, b: 24 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const x = (i: number) => pad.l + (points.length === 1 ? iw / 2 : (i / (points.length - 1)) * iw);
  const y = (v: number) => pad.t + ih - (v / 10) * ih;
  const linePath = points
    .map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.score10).toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L${x(points.length - 1).toFixed(1)} ${(pad.t + ih).toFixed(1)} L${x(0).toFixed(1)} ${(pad.t + ih).toFixed(1)} Z`;
  const hp = hover !== null ? points[hover] : null;

  return (
    <div className="pf-chart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Điểm ${points.length} bài gần nhất, từ ${fmtScore(points[0].score10)} đến ${fmtScore(points[points.length - 1].score10)}`}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id="pfScoreFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.18" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 2.5, 5, 7.5, 10].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="pf-grid" />
            <text x={pad.l - 6} y={y(v) + 4} className="pf-axis" textAnchor="end">
              {v.toLocaleString('vi-VN')}
            </text>
          </g>
        ))}
        {target ? (
          <g>
            <line x1={pad.l} x2={W - pad.r} y1={y(target)} y2={y(target)} className="pf-target" />
            <text x={W - pad.r} y={y(target) - 5} className="pf-axis" textAnchor="end">
              Mục tiêu {fmtScore(target)}
            </text>
          </g>
        ) : null}
        <path d={areaPath} fill="url(#pfScoreFill)" />
        <path d={linePath} className="pf-line" />
        {hp && <line x1={x(hover!)} x2={x(hover!)} y1={pad.t} y2={pad.t + ih} className="pf-cross" />}
        {points.map((p, i) => (
          <circle
            key={p.id}
            cx={x(i)}
            cy={y(p.score10)}
            r={hover === i ? 5.5 : 4}
            className="pf-dot"
          />
        ))}
        <text x={pad.l} y={H - 5} className="pf-axis">
          {fmtDate(points[0].at)}
        </text>
        <text x={W - pad.r} y={H - 5} className="pf-axis" textAnchor="end">
          {fmtDate(points[points.length - 1].at)}
        </text>
        {points.map((p, i) => (
          <rect
            key={`h${p.id}`}
            x={x(i) - iw / points.length / 2}
            y={pad.t}
            width={Math.max(12, iw / points.length)}
            height={ih}
            fill="transparent"
            onMouseEnter={() => setHover(i)}
            onClick={() => go(`/ket-qua/${p.id}`)}
            style={{ cursor: 'pointer' }}
          />
        ))}
      </svg>
      {hp && (
        <div
          className="pf-tip"
          style={{ left: `${clampTooltipPercent(x(hover!), W)}%` }}
        >
          <b className="tabular-nums">{fmtScore(hp.score10)}</b> · {TYPE_LABEL[hp.type] ?? hp.type}
          <div>{hp.title}</div>
          <small>{fmtDateTime(hp.at)}</small>
        </div>
      )}
    </div>
  );
}
