import { Component, ReactNode, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  ChevronRight,
  CircleCheck,
  ClipboardList,
  Compass,
  Database,
  FolderOpen,
  GraduationCap,
  Home,
  ListChecks,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sun,
  User as UserIcon,
  Zap,
} from 'lucide-react';
import { get, post, put, setSessionToken, setUnauthorizedHandler } from './api';
import {
  AppCtx,
  AzotaLogo,
  ErrorBox,
  fmtDateTime,
  fmtScore,
  go,
  Loading,
  Meta,
  Modal,
  scoreColor,
  useApp,
  useAsync,
  User,
  useRoute,
} from './ui/kit';
import { InstallApp } from './ui/InstallApp';
import { TeacherNotifications } from './ui/TeacherNotifications';
import { buildRoutes, getSearchItems, Login, matchRoute, pathMatchesAny } from './routes';
import {
  buildUpcomingTests,
  computeGoalPercent,
  computeNextExamCountdown,
  computeWeeklyTotal,
  formatDeadlineInfo,
  partitionStudentAssignments,
} from './utils/studentHomeHelpers';

type SubItem = {
  path?: string;
  label: string;
  icon: typeof Home;
  action?: () => void;
  danger?: boolean;
};

class PageErrorBoundary extends Component<
  { resetKey: string; children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { resetKey: string; children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(err: Error) {
    return { hasError: true, message: err?.message || 'Lỗi hiển thị giao diện.' };
  }

  componentDidUpdate(prevProps: { resetKey: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, message: '' });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="card" style={{ maxWidth: 560, margin: '40px auto', padding: 28, textAlign: 'center' }}>
          <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>Trang gặp sự cố hiển thị</h2>
          <p className="small muted" style={{ margin: '0 0 16px', lineHeight: 1.5 }}>
            {this.state.message}
          </p>
          <div className="row center" style={{ gap: 10 }}>
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                go('/');
              }}
            >
              Về trang chủ
            </button>
            <button type="button" className="btn" onClick={() => window.location.reload()}>
              Tải lại trang
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

type StudentGoalPlan = {
  target: number | null;
  forecast: { score: number; low: number; high: number; basis: number } | null;
  gainTopics: { topic: string; name: string; mastery: number; gain: number }[];
  plan: { kind: 'review' | 'topic' | 'daily'; label: string; topic?: string; count?: number; done?: boolean; progress?: number; goal?: number }[];
  week: { day: string; questions: number }[];
  dailyGoal: number;
};

const BENTO_TARGET_OPTIONS = [5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];
const BENTO_WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

export function StudentBentoDashboard() {
  const { user, toast } = useApp();
  const { data, error, loading, reload } = useAsync(async () => {
    const [home, mistakes, goal] = await Promise.all([
      get<any>('/api/student/home'),
      get<any>('/api/student/mistakes').catch(() => ({
        mistakes: [],
        totalMistakes: 0,
        dueCount: 0,
        notedCount: 0,
        topWeakTopics: [],
      })),
      get<StudentGoalPlan>('/api/student/goal').catch(() => null),
    ]);
    return { home, mistakes, goal };
  }, []);

  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'todo' | 'done'>('todo');
  const [goalOverride, setGoalOverride] = useState<StudentGoalPlan | null>(null);

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    return hour < 12 ? 'Chào buổi sáng' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
  }, []);
  const exam = useMemo(() => computeNextExamCountdown(), []);

  if (loading) return <Loading text="Đang mở bàn học…" />;
  if (error || !data) return <ErrorBox error={error ?? 'Không tải được dữ liệu.'} onRetry={reload} />;

  const home = data.home;
  const assignments: any[] = home.assignments ?? [];
  const { open, done } = partitionStudentAssignments(assignments);
  const upcomingTests = buildUpcomingTests(assignments, exam, Date.now(), fmtDateTime);

  const recent = home.recentAttempt || done[0] || null;
  const practiceInProgress = home.practiceInProgress;
  const dueCount: number = data.mistakes?.dueCount ?? 0;
  const today = home.today ?? { questions: 0, correct: 0, goal: 10 };
  const streak = home.streak ?? 0;
  const goalPercent = computeGoalPercent(today.questions, today.goal);
  const goal: StudentGoalPlan | null = goalOverride ?? data.goal ?? null;
  const weeklyTotal = computeWeeklyTotal(goal?.week);
  const todoCount = open.length + (practiceInProgress ? 1 : 0);
  const feedback = home.teacherFeedback;

  const run = async (fn: () => Promise<{ id: number }>, failMsg: string) => {
    setBusy(true);
    try {
      const attempt = await fn();
      go(`/thi/${attempt.id}`);
    } catch (e: any) {
      toast(e.message || failMsg);
      setBusy(false);
    }
  };
  const startAssignment = (assignmentId: number) =>
    run(() => post('/api/attempts/start', { assignmentId }), 'Không thể bắt đầu bài làm.');
  const startMistakeExam = () =>
    run(() => post('/api/student/mistakes/practice', { count: 8, title: 'Ôn tập câu sai nhanh' }), 'Không thể tạo đề ôn câu sai.');
  const startTopicPractice = (topic: string, name?: string) =>
    run(() => post('/api/practice/start', { mode: 'topic', topics: [topic], count: 8 }), `Không thể tạo bài luyện ${name || topic}.`);
  const startMock = () =>
    run(() => post('/api/practice/start', { mode: 'mock' }), 'Không thể tạo đề thi thử.');
  const startReview = (count = 10) =>
    run(() => post('/api/practice/start', { mode: 'review', count }), 'Không thể tạo bài ôn câu đến hạn.');

  const saveTarget = async (value: string) => {
    try {
      const next = await put<StudentGoalPlan>('/api/student/goal', { target: value === '' ? null : Number(value) });
      setGoalOverride(next);
      toast(value === '' ? 'Đã bỏ mục tiêu điểm.' : `Đã đặt mục tiêu ${fmtScore(Number(value))} điểm.`);
    } catch (e: any) {
      toast(e.message || 'Không lưu được mục tiêu.');
    }
  };

  const enrolledClasses = user.classes?.length ? user.classes : user.class ? [user.class] : [];
  const classLine = enrolledClasses.length ? `Lớp ${enrolledClasses[0].name} · ` : '';

  const spotlight = (() => {
    if (practiceInProgress) {
      return {
        kicker: 'Đang làm dở',
        title: practiceInProgress.title,
        meta: 'Tiếp tục bài tự luyện để hoàn thành mục tiêu hôm nay.',
        cta: 'Làm tiếp ngay',
        onAction: () => go(`/thi/${practiceInProgress.id}`),
      };
    }
    if (open.length > 0) {
      const first = open[0];
      const d = formatDeadlineInfo(first.close_at, Date.now(), fmtDateTime);
      return {
        kicker: 'Ưu tiên số 1 · Bài trên lớp',
        title: first.title,
        meta: `${d.label}${first.duration_min ? ` · ${first.duration_min} phút` : ''}`,
        cta: first.state === 'doing' ? 'Làm tiếp bài' : 'Vào làm ngay',
        onAction: () => (first.attempt_id ? go(`/thi/${first.attempt_id}`) : startAssignment(first.id)),
      };
    }
    if (dueCount > 0) {
      return {
        kicker: 'Ưu tiên số 1 · Ôn câu sai đến hạn',
        title: `Ôn lại ${dueCount} câu sai đến hạn`,
        meta: 'Chỉ mất khoảng 5 phút để củng cố các dạng hay nhầm.',
        cta: 'Ôn ngay bây giờ',
        onAction: () => startMistakeExam(),
      };
    }
    return {
      kicker: 'Gợi ý luyện tập',
      title: 'Thi thử Toán THPT chuẩn 2025 · 90 phút',
      meta: 'Đã xong hết bài trên lớp — làm 1 đề thi thử hoặc luyện chuyên đề yếu.',
      cta: 'Bắt đầu thi thử',
      onAction: () => startMock(),
    };
  })();

  return (
    <div className="su-page sh-bento-page">
      <header className="nx-header sh-bento-header">
        <div className="nx-header-main">
          <div className="nx-header-kicker">
            {classLine}Còn <span className="mono-num">{exam.days}</span> ngày tới kỳ thi THPT <span className="mono-num">{exam.year}</span>
          </div>
          <h1>{greeting}, {user.displayName}</h1>
        </div>
        <div className="nx-header-actions">
          <a className="btn ghost sm" href="#/luyen-vo-han">
            <Zap size={14} aria-hidden="true" /> Luyện nhanh
          </a>
          <a className="btn sm" href="#/luyen-tap">
            Kho đề thi
          </a>
        </div>
      </header>

      {/* High-density 12-column Bento Workspace (3 balanced architectural zones) */}
      <div className="sh-bento-grid" data-testid="student-bento-grid">
        {/* Zone 1: Priority Focus Bar (Single Dominant Action) */}
        <section className="widget-card sh-bento-cell sh-bento-focus nx-spotlight" data-testid="bento-focus" aria-label="Việc ưu tiên ngay lúc này">
          <div className="nx-spotlight-body">
            <span className="nx-spotlight-kicker">{spotlight.kicker}</span>
            <h2 className="nx-spotlight-title">{spotlight.title}</h2>
            <span className="nx-spotlight-meta">{spotlight.meta}</span>
          </div>
          <button type="button" className="btn primary" disabled={busy} onClick={spotlight.onAction}>
            {spotlight.cta} <ArrowRight size={15} aria-hidden="true" />
          </button>
        </section>

        {/* Zone 2: Unified Single-Container 4-Column Hairline KPI Strip */}
        <section className="sh-kpi-strip" aria-label="Chỉ số học tập">
          <div className="sh-kpi-cell" data-testid="bento-kpi-today">
            <span className="nx-stats-label">Hôm nay</span>
            <strong className="nx-stats-value mono-num">
              {today.questions || 0}<small>/{today.goal || 10} câu</small>
            </strong>
            <div className="sh-kpi-meter" aria-hidden="true">
              <span style={{ width: `${goalPercent}%` }} />
            </div>
            <span className="nx-stats-sub"><span className="mono-num">{goalPercent}%</span> mục tiêu ngày</span>
          </div>

          <div className="sh-kpi-cell" data-testid="bento-kpi-streak">
            <span className="nx-stats-label">Chuỗi học</span>
            <strong className="nx-stats-value mono-num">
              {streak}<small>ngày</small>
            </strong>
            <span className="nx-stats-sub">Tuần này <span className="mono-num">{weeklyTotal}</span> câu</span>
          </div>

          <button type="button" className="sh-kpi-cell is-interactive" data-testid="bento-kpi-mistakes" onClick={() => go('/so-tay-loi-sai')}>
            <span className="nx-stats-label">Câu sai đến hạn</span>
            <strong className="nx-stats-value mono-num" style={{ color: dueCount > 0 ? 'var(--warn)' : 'var(--good)' }}>
              {dueCount}
            </strong>
            <span className="nx-stats-sub">{dueCount > 0 ? 'Mở sổ lỗi sai →' : 'Không tồn đọng'}</span>
          </button>

          <button type="button" className="sh-kpi-cell is-interactive" data-testid="bento-kpi-recent" onClick={() => go('/ho-so')}>
            <span className="nx-stats-label">Bài gần nhất</span>
            <strong className="nx-stats-value mono-num" style={{ color: recent?.score10 != null ? scoreColor(recent.score10) : undefined }}>
              {recent?.score10 != null ? fmtScore(recent.score10) : '—'}
              {recent?.score10 != null && <small>/10</small>}
            </strong>
            <span className="nx-stats-sub">{recent ? recent.title : 'Xem kết quả →'}</span>
          </button>
        </section>

        {feedback && (
          <section className="widget-card sh-bento-cell sh-bento-feedback" aria-label="Lời phê của giáo viên">
            <div className="nx-row-copy">
              <div className="nx-row-title">{feedback.teacherStamp || 'Lời phê mới từ giáo viên'} · {feedback.title}</div>
              {feedback.teacherFeedback && <div className="nx-row-sub">“{feedback.teacherFeedback}”</div>}
            </div>
            <a className="nx-row-action" href={`#/ket-qua/${feedback.id}`}>Xem lời phê <ArrowRight size={13} aria-hidden="true" /></a>
          </section>
        )}

        {/* Left Bento Column: Active Assignments + Upcoming Tests (hugs content with zero void) */}
        <div className="sh-bento-left-stack">
          {/* Bento Cell 1: Active Assignments */}
          <section
            className="widget-card sh-bento-cell sh-bento-assignments"
            data-testid="bento-active-assignments"
            data-bento-cell="active-assignments"
            aria-label="Active Assignments — Bài tập đang mở"
          >
            <div className="sh-bento-head">
              <div className="sh-bento-title-wrap">
                <h2>Bài tập trên lớp</h2>
                <span className="sh-bento-count mono-num">{tab === 'todo' ? todoCount : done.length}</span>
              </div>
              <div className="nx-seg" role="tablist" aria-label="Lọc bài tập">
                <button type="button" role="tab" aria-selected={tab === 'todo'} className={tab === 'todo' ? 'is-active' : ''} onClick={() => setTab('todo')}>
                  Đang mở ({todoCount})
                </button>
                <button type="button" role="tab" aria-selected={tab === 'done'} className={tab === 'done' ? 'is-active' : ''} onClick={() => setTab('done')}>
                  Đã nộp ({done.length})
                </button>
              </div>
            </div>

            {tab === 'todo' ? (
              todoCount === 0 ? (
                <div className="sh-bento-empty">
                  <CircleCheck size={15} style={{ color: 'var(--good)', flexShrink: 0 }} aria-hidden="true" />
                  <span>Đã hoàn thành hết bài tập đang mở.</span>
                  <a className="nx-inline-link" href="#/luyen-tap">Mở kho đề →</a>
                </div>
              ) : (
                <div className="nx-row-list">
                  {practiceInProgress && (
                    <div className="nx-row-item">
                      <div className="nx-row-copy">
                        <div className="nx-row-title">{practiceInProgress.title}</div>
                        <div className="nx-row-sub">
                          <span className="sh-inline-warn">Đang làm dở</span> · Tự luyện
                        </div>
                      </div>
                      <button type="button" className="nx-row-action" disabled={busy} onClick={() => go(`/thi/${practiceInProgress.id}`)}>
                        Làm tiếp <ArrowRight size={13} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                  {open.map((a) => {
                    const d = formatDeadlineInfo(a.close_at, Date.now(), fmtDateTime);
                    return (
                      <div key={a.id} className="nx-row-item">
                        <div className="nx-row-copy">
                          <div className="nx-row-title">{a.title}</div>
                          <div className="nx-row-sub tabular-nums">
                            <span className={d.tone === 'bad' ? 'sh-inline-bad' : d.tone === 'warn' ? 'sh-inline-warn' : undefined}>{d.label}</span>
                            {' · '}
                            <span>{a.mode === 'exam' ? `Thi ${a.duration_min || 45} phút` : 'Bài tập'}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="nx-row-action"
                          disabled={busy}
                          onClick={() => (a.attempt_id ? go(`/thi/${a.attempt_id}`) : startAssignment(a.id))}
                        >
                          {a.state === 'doing' ? 'Làm tiếp' : 'Vào làm'} <ArrowRight size={13} aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )
            ) : done.length === 0 ? (
              <div className="sh-bento-empty">
                <span>Chưa có bài nào đã nộp.</span>
              </div>
            ) : (
              <div className="nx-row-list">
                {done.slice(0, 5).map((a) => (
                  <div key={a.id} className="nx-row-item">
                    <div className="nx-row-copy">
                      <div className="nx-row-title">{a.title}</div>
                      <div className="nx-row-sub tabular-nums">Đã nộp{a.duration_min ? ` · ${a.duration_min} phút` : ''}</div>
                    </div>
                    {a.score10 != null && (
                      <strong className="mono-num small" style={{ color: scoreColor(a.score10) }}>
                        {fmtScore(a.score10)}
                      </strong>
                    )}
                    <a className="nx-row-action" href={`#/ket-qua/${a.attempt_id}`}>Xem <ArrowRight size={13} aria-hidden="true" /></a>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Bento Cell 3: Upcoming Tests */}
          <section
            className="widget-card sh-bento-cell sh-bento-tests"
            data-testid="bento-upcoming-tests"
            data-bento-cell="upcoming-tests"
            aria-label="Upcoming Tests — Lịch kiểm tra sắp tới"
          >
            <div className="sh-bento-head">
              <div className="sh-bento-title-wrap">
                <h2>Lịch kiểm tra sắp tới</h2>
                <span className="sh-bento-count mono-num">{upcomingTests.length}</span>
              </div>
            </div>

            <div className="nx-row-list">
              {upcomingTests.slice(0, 4).map((item) => (
                <div key={item.id} className="nx-row-item">
                  <div className="nx-row-copy">
                    <div className="nx-row-title">{item.title}</div>
                    <div className="nx-row-sub tabular-nums">
                      <span className={item.tone === 'bad' ? 'sh-inline-bad' : item.tone === 'warn' ? 'sh-inline-warn' : undefined}>
                        {item.scheduleLabel}
                      </span>
                      {' · '}
                      <span>{item.metaLabel}</span>
                    </div>
                  </div>
                  {item.kind === 'scheduled' ? (
                    <span className="tiny muted sh-upcoming-tag">Sắp mở</span>
                  ) : item.kind === 'timed-exam' && item.assignmentId ? (
                    <button
                      type="button"
                      className="nx-row-action"
                      disabled={busy}
                      onClick={() => (item.attemptId ? go(`/thi/${item.attemptId}`) : startAssignment(item.assignmentId!))}
                    >
                      {item.state === 'doing' ? 'Thi tiếp' : 'Vào thi'} <ArrowRight size={13} aria-hidden="true" />
                    </button>
                  ) : (
                    <button type="button" className="nx-row-action" disabled={busy} onClick={() => startMock()}>
                      Thi thử <ArrowRight size={13} aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Bento Cell 2: Learning Progress (Includes compact daily practice suggestions) */}
        <section
          className="widget-card sh-bento-cell sh-bento-progress"
          data-testid="bento-learning-progress"
          data-bento-cell="learning-progress"
          aria-label="Learning Progress — Tiến độ học tập"
        >
          <div className="sh-bento-head">
            <div className="sh-bento-title-wrap">
              <h2>Tiến độ học tập</h2>
            </div>
            <select
              className="nx-select sh-target-select"
              value={goal?.target ?? ''}
              onChange={(e) => saveTarget(e.target.value)}
              aria-label="Chọn mục tiêu điểm"
            >
              <option value="">Mục tiêu: Chưa đặt</option>
              {BENTO_TARGET_OPTIONS.map((v) => (
                <option key={v} value={v}>Mục tiêu {fmtScore(v)}</option>
              ))}
            </select>
          </div>

          <div className="sh-progress-summary">
            {goal?.forecast ? (
              <div className="sh-forecast-readout">
                <span className="tiny muted">Dự báo điểm thi</span>
                <div className="sh-forecast-nums">
                  <strong className="mono-num" style={{ color: scoreColor(goal.forecast.score) }}>
                    {fmtScore(goal.forecast.score)}
                  </strong>
                  <span className="tiny muted mono-num">
                    ({fmtScore(goal.forecast.low)}–{fmtScore(goal.forecast.high)})
                  </span>
                </div>
              </div>
            ) : (
              <div className="small muted">Hoàn thành thêm 2 bài từ 10 câu để mở dự báo điểm tự động.</div>
            )}
          </div>

          {goal?.week && (
            <div className="sh-week-block">
              <div className="sh-week-head">
                <span className="tiny muted">Nhịp học 7 ngày qua</span>
                <span className="tiny muted tabular-nums">{weeklyTotal} câu</span>
              </div>
              <div className="su-week sh-bento-week" aria-label="Số câu đã làm 7 ngày qua">
                {goal.week.map((d) => {
                  const h = Math.min(1, d.questions / (goal.dailyGoal || 10));
                  const wd = BENTO_WEEKDAY[new Date(`${d.day}T12:00:00+07:00`).getDay()];
                  return (
                    <div key={d.day} className="su-week-day" title={`${d.day}: ${d.questions} câu`}>
                      <div className="su-week-bar">
                        <span
                          className={d.questions > 0 ? 'has-activity' : 'is-zero'}
                          style={{
                            height: d.questions > 0 ? `${Math.max(18, Math.round(h * 100))}%` : '4px',
                            background: d.questions > 0 ? (h >= 1 ? 'var(--good)' : 'var(--primary)') : undefined,
                          }}
                        />
                      </div>
                      <small className="tabular-nums">{wd}</small>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {(goal?.gainTopics?.length ?? 0) > 0 && (
            <div className="sh-topics-block">
              <div className="sh-section-label">Chuyên đề cần củng cố</div>
              <div className="nx-row-list">
                {goal!.gainTopics.slice(0, 3).map((t) => {
                  const pct = Math.round(t.mastery * 100);
                  return (
                    <div key={t.topic} className="nx-row-item sh-topic-item">
                      <div className="nx-row-copy">
                        <div className="sh-topic-line">
                          <span className="nx-row-title">{t.name}</span>
                          <span className="tiny muted mono-num">{pct}%</span>
                        </div>
                        <div className="sh-topic-bar" aria-hidden="true">
                          <span style={{ width: `${Math.max(4, pct)}%` }} />
                        </div>
                      </div>
                      <button type="button" className="nx-row-action" disabled={busy} onClick={() => startTopicPractice(t.topic, t.name)}>
                        Luyện <ArrowRight size={12} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {goal && goal.plan.length > 0 && (
            <div className="sh-topics-block" data-testid="bento-quick-plan">
              <div className="sh-section-label">Gợi ý hôm nay</div>
              <div className="nx-row-list">
                {goal.plan.slice(0, 2).map((p, i) => (
                  <div key={i} className="nx-row-item">
                    <span className="nx-row-title" style={{ textDecoration: p.done ? 'line-through' : undefined, opacity: p.done ? 0.55 : 1 }}>
                      {p.label}
                    </span>
                    {p.kind === 'review' && (
                      <button type="button" className="nx-row-action" disabled={busy} onClick={() => startReview(p.count)}>
                        Ôn ngay <ArrowRight size={12} aria-hidden="true" />
                      </button>
                    )}
                    {p.kind === 'topic' && p.topic && (
                      <button type="button" className="nx-row-action" disabled={busy} onClick={() => startTopicPractice(p.topic!, p.label)}>
                        Luyện <ArrowRight size={12} aria-hidden="true" />
                      </button>
                    )}
                    {p.kind === 'daily' && !p.done && (
                      <button type="button" className="nx-row-action" onClick={() => go('/luyen-vo-han')}>
                        Làm tiếp <ArrowRight size={12} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="sh-bento-foot">
            <span className="tiny muted">Bản đồ năng lực &amp; lịch sử</span>
            <a className="nx-inline-link" href="#/ho-so">
              Xem kết quả <ArrowRight size={13} aria-hidden="true" />
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}

export function App() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [toastMsg, setToast] = useState<string | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const { path } = useRoute();

  const [accountOpen, setAccountOpen] = useState(false);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const navShellRef = useRef<HTMLDivElement>(null);
  const mobilePopoverRef = useRef<HTMLDivElement>(null);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('smartexam_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('smartexam_sidebar_collapsed', String(next));
      } catch {}
      return next;
    });
  };

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('smartexam_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {}
    return 'light';
  });
  const toggleTheme = () => {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  };
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('smartexam_theme', theme);
    } catch {}
  }, [theme]);
  useEffect(() => {
    const onThemeSync = (e: Event) => {
      const next = (e as CustomEvent<'light' | 'dark'>).detail;
      if (next === 'light' || next === 'dark') setTheme(next);
    };
    window.addEventListener('smartexam:theme', onThemeSync);
    return () => window.removeEventListener('smartexam:theme', onThemeSync);
  }, []);

  useEffect(() => {
    setAccountOpen(false);
    document.getElementById('main-content')?.scrollTo({ top: 0 });
  }, [path]);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!navShellRef.current?.contains(target) && !mobilePopoverRef.current?.contains(target)) {
        setAccountOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAccountOpen(false);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickSearchOpen((v) => !v);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const refreshUser = useCallback(() => {
    get('/api/me')
      .then((r) => setUser(r.user))
      .catch(() => setUser(null));
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    get('/api/meta').then(setMeta).catch((e) => setBootError(e.message));
    refreshUser();
  }, [refreshUser]);

  const toast = useCallback((s: string) => {
    setToast(s);
    setTimeout(() => setToast((t) => (t === s ? null : t)), 3500);
  }, []);

  if (bootError) return <div className="main"><ErrorBox error={bootError} onRetry={() => location.reload()} /></div>;
  if (!meta || user === undefined) return <Loading text="Đang mở SmartExam…" />;
  if (!user) {
    return (
      <Suspense fallback={<Loading text="Đang tải trang…" />}>
        <Login onLogin={(u: User) => { setUser(u); go('/'); }} />
        <InstallApp />
      </Suspense>
    );
  }

  const logout = async () => {
    setAccountOpen(false);
    await post('/api/logout').catch(() => {});
    setSessionToken(null);
    setUser(null);
    go('/');
  };

  const routes = buildRoutes(user.role, logout);
  let page: JSX.Element | null = null;
  if (user.role === 'student' && (path === '/' || path === '')) {
    page = <StudentBentoDashboard />;
  } else {
    for (const [pat, render] of routes) {
      const m = matchRoute(pat, path);
      if (m) {
        page = render(m);
        break;
      }
    }
  }

  // Focus Mode: full-screen distraction-free canvas for taking exams & authoring A4 exams
  const inExam = path.startsWith('/thi/') || /^\/ket-qua\/\d+\/dap-an(?:\/|$)/.test(path);
  const inAuthorFocus = user.role !== 'student' && pathMatchesAny(path, ['/ra-de', '/soan-de', '/de-thi-moi']);
  const hideChrome = inExam || inAuthorFocus;
  const classScreen = pathMatchesAny(path, ['/lop-hoc', '/lop', '/danh-sach-lop', '/tat-ca-lop']);

  // Role-scoped Active Matchers
  const isHomeActive = path === '/' || path === '';

  // Admin 4 content-studio pillars: Ngân hàng · Đề thi có sẵn · Bài tự học · Chương trình
  const isAdminBankActive = isHomeActive || pathMatchesAny(path, ['/ngan-hang', '/nhap-de', '/do-phu', '/can-sua']);
  const isAdminExamsActive = pathMatchesAny(path, ['/thu-vien', '/kho-de', '/de-thi', '/tai-lieu', '/ra-de', '/soan-de', '/de-thi-moi', '/dao-de', '/tron-de']);
  const isAdminLessonsActive = pathMatchesAny(path, ['/bai-tu-hoc']);
  const isAdminCurriculumActive = pathMatchesAny(path, ['/chuong-trinh']);

  // Teacher 3 focused pillars: Tổng quan · Lớp học · Kho đề & Ra bài
  const isTeacherClassesActive = pathMatchesAny(path, [
    '/lop-hoc', '/lop', '/danh-sach-lop', '/tat-ca-lop', '/hoc-sinh',
    '/bai-giao', '/bai-tap', '/bai-lam', '/khieu-nai', '/tien-bo',
  ]);
  const isTeacherExamsActive = pathMatchesAny(path, [
    '/thu-vien', '/kho-de', '/de-thi', '/tai-lieu', '/ra-de', '/soan-de', '/de-thi-moi', '/dao-de', '/tron-de',
  ]);

  // Student 5 pillars: Trang chủ · Tự học · Luyện đề · Lớp học · Kết quả
  const isStudentLearnActive = pathMatchesAny(path, [
    '/tu-hoc', '/ban-do-tri-thuc', '/mon-hoc', '/hoc-phan', '/on-tap', '/chuyen-de',
    '/luyen-vo-han', '/nhiem-vu', '/so-tay-loi-sai', '/loi-sai', '/ghi-chu', '/ngan-hang',
  ]);
  const isStudentExamsActive = pathMatchesAny(path, ['/luyen-tap', '/de-thi', '/kho-de', '/thu-vien', '/phong-thi']);
  const isStudentClassesActive = pathMatchesAny(path, [
    '/lop-hoc', '/lop', '/danh-sach-lop', '/tat-ca-lop', '/bai-giao', '/bai-tap',
    '/lich-thi', '/thong-bao',
  ]);
  const isStudentResultsActive = pathMatchesAny(path, ['/ho-so', '/ket-qua', '/tien-bo', '/khieu-nai']);

  const primaryNavItems =
    user.role === 'student'
      ? [
          { path: '/', label: 'Trang chủ', icon: Home, active: isHomeActive },
          { path: '/tu-hoc', label: 'Tự học', icon: BookOpen, active: isStudentLearnActive },
          { path: '/luyen-tap', label: 'Luyện đề', icon: ClipboardList, active: isStudentExamsActive },
          { path: '/lop-hoc', label: 'Lớp học', icon: GraduationCap, active: isStudentClassesActive },
          { path: '/ho-so', label: 'Kết quả', icon: BarChart3, active: isStudentResultsActive },
        ]
      : user.role === 'admin'
      ? [
          { path: '/ngan-hang', label: 'Ngân hàng', icon: Database, active: isAdminBankActive },
          { path: '/thu-vien', label: 'Đề có sẵn', icon: FolderOpen, active: isAdminExamsActive },
          { path: '/bai-tu-hoc', label: 'Bài tự học', icon: BookOpen, active: isAdminLessonsActive },
          { path: '/chuong-trinh', label: 'Chương trình', icon: ListChecks, active: isAdminCurriculumActive },
        ]
      : [
          { path: '/', label: 'Tổng quan', icon: Home, active: isHomeActive },
          { path: '/lop-hoc', label: 'Lớp học', icon: GraduationCap, active: isTeacherClassesActive },
          { path: '/thu-vien', label: 'Kho đề', icon: FolderOpen, active: isTeacherExamsActive },
        ];

  // Only list truly standalone tools not already represented as hub tabs in primary pages
  const secondaryNavItems =
    user.role === 'teacher'
      ? [
          { path: '/bao-cao', label: 'Báo cáo định kỳ', icon: BarChart3, active: pathMatchesAny(path, ['/bao-cao']) },
          { path: '/cham-phieu', label: 'Chấm phiếu OMR', icon: ClipboardList, active: pathMatchesAny(path, ['/cham-phieu']) },
        ]
      : [];

  const currentCrumb = (() => {
    const matchedPrimary = primaryNavItems.find((i) => i.active);
    const matchedSecondary = secondaryNavItems.find((i) => i.active);
    if (pathMatchesAny(path, ['/tai-khoan'])) return 'Tài khoản';
    if (user.role === 'student') {
      if (pathMatchesAny(path, ['/luyen-vo-han'])) return 'Tự học · Luyện nhanh';
      if (pathMatchesAny(path, ['/so-tay-loi-sai', '/loi-sai'])) return 'Tự học · Sổ lỗi sai';
    }
    if (user.role === 'admin') {
      if (pathMatchesAny(path, ['/nhap-de'])) return 'Ngân hàng · Nhập đề';
      if (pathMatchesAny(path, ['/do-phu'])) return 'Ngân hàng · Độ phủ';
      if (pathMatchesAny(path, ['/can-sua'])) return 'Ngân hàng · Cần sửa';
    }
    if (matchedSecondary) return matchedSecondary.label;
    if (matchedPrimary) return matchedPrimary.label;
    return 'Tổng quan';
  })();

  const utilitySubItems: SubItem[] = [
    { path: '/tai-khoan', label: 'Hồ sơ & Tài khoản', icon: UserIcon },
    ...(user.role === 'admin'
      ? [
          { path: '/nhap-de', label: 'Nhập đề & gói học liệu', icon: ClipboardList },
          { path: '/do-phu', label: 'Độ phủ ngân hàng', icon: BarChart3 },
          { path: '/can-sua', label: 'Câu hỏi cần sửa', icon: ListChecks },
        ]
      : user.role === 'teacher'
      ? [
          { path: '/bao-cao', label: 'Báo cáo định kỳ', icon: BarChart3 },
          { path: '/cham-phieu', label: 'Chấm phiếu OMR', icon: ClipboardList },
        ]
      : [
          { path: '/so-tay-loi-sai', label: 'Sổ lỗi sai', icon: BookOpen },
          { path: '/khieu-nai', label: 'Khiếu nại điểm', icon: ListChecks },
        ]),
    {
      label: theme === 'dark' ? 'Giao diện sáng' : 'Giao diện tối',
      icon: theme === 'dark' ? Sun : Moon,
      action: () => {
        toggleTheme();
        setAccountOpen(false);
      },
    },
    {
      label: 'Đăng xuất',
      icon: LogOut,
      action: logout,
      danger: true,
    },
  ];

  const roleLabel =
    user.role === 'admin' ? 'Quản trị nội dung' : user.role === 'teacher' ? 'Giáo viên' : 'Học sinh';
  const initials = user.displayName.trim().split(/\s+/).slice(-2).map((p) => p[0]).join('').toUpperCase();

  const filteredSearchItems = getSearchItems(user.role).filter(
    (item) =>
      !searchFilter.trim() ||
      item.title.toLowerCase().includes(searchFilter.toLowerCase()) ||
      item.desc.toLowerCase().includes(searchFilter.toLowerCase()),
  );

  const renderUtilityPopover = () => (
    <div className="nav-popover is-utility" role="menu" aria-label="Tài khoản và tiện ích">
      <div className="nav-popover-header">
        <strong>{user.displayName}</strong>
        <small>{roleLabel}</small>
      </div>
      {utilitySubItems.map((sub, idx) => {
        const IconComp = sub.icon;
        const active = sub.path ? pathMatchesAny(path, [sub.path]) : false;
        if (sub.path) {
          return (
            <a
              key={sub.path}
              href={`#${sub.path}`}
              role="menuitem"
              className={`nav-popover-item ${active ? 'is-active' : ''}`}
              onClick={() => setAccountOpen(false)}
            >
              <IconComp size={15} />
              <span>{sub.label}</span>
            </a>
          );
        }
        return (
          <div key={sub.label}>
            {sub.danger && idx > 0 && <div className="nav-popover-divider" />}
            <button
              type="button"
              role="menuitem"
              className={`nav-popover-item ${sub.danger ? 'is-danger' : ''}`}
              onClick={() => sub.action?.()}
            >
              <IconComp size={15} />
              <span>{sub.label}</span>
            </button>
          </div>
        );
      })}
    </div>
  );

  return (
    <AppCtx.Provider value={{ meta, user, refreshUser, toast }}>
      <div
        className={`app ${hideChrome ? 'exam-app' : 'workspace-app'} ${sidebarCollapsed ? 'sidebar-is-collapsed' : ''}`}
      >
        <a
          href="#main-content"
          className="skip-link"
          onClick={(e) => {
            e.preventDefault();
            document.getElementById('main-content')?.focus();
          }}
        >
          Đến nội dung chính
        </a>

        {/* CALM 4-PILLAR DESKTOP SIDEBAR */}
        {!hideChrome && (
          <aside
            ref={navShellRef}
            className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''}`}
            aria-label="Thanh điều hướng chính"
          >
            <div className="sidebar-header">
              <a className="brand workspace-brand" href="#/" aria-label="SmartExam — Trang chủ" title="SmartExam">
                <AzotaLogo size={sidebarCollapsed ? 26 : 26} />
                {!sidebarCollapsed && <span className="brand-title">SmartExam</span>}
              </a>
              <button
                type="button"
                className="sidebar-collapse-toggle"
                onClick={toggleSidebar}
                title={sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
                aria-label={sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
              >
                {sidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
              </button>
            </div>

            <nav className="sidebar-nav-list" aria-label={user.role === 'student' ? 'Danh mục học sinh' : user.role === 'admin' ? 'Danh mục quản trị nội dung' : 'Danh mục giáo viên'}>
              {primaryNavItems.map((item) => {
                const IconComp = item.icon;
                return (
                  <div key={item.path} className="nav-item-group">
                    <div className={`nav-item-row ${item.active ? 'is-active' : ''}`}>
                      <a
                        href={`#${item.path}`}
                        aria-label={item.label}
                        title={sidebarCollapsed ? item.label : undefined}
                        aria-current={item.active ? 'page' : undefined}
                        className="nav nav-primary-link"
                      >
                        <IconComp size={16} strokeWidth={1.8} />
                        {!sidebarCollapsed && <span className="rail-label">{item.label}</span>}
                      </a>
                    </div>
                  </div>
                );
              })}

              {secondaryNavItems.length > 0 && (
                <>
                  {!sidebarCollapsed && <div className="sidebar-section-label">Công cụ</div>}
                  {sidebarCollapsed && <div className="sidebar-mini-divider" />}
                  {secondaryNavItems.map((item) => {
                    const IconComp = item.icon;
                    return (
                      <div key={item.path} className="nav-item-group">
                        <div className={`nav-item-row ${item.active ? 'is-active' : ''}`}>
                          <a
                            href={`#${item.path}`}
                            aria-label={item.label}
                            title={sidebarCollapsed ? item.label : undefined}
                            aria-current={item.active ? 'page' : undefined}
                            className="nav nav-primary-link"
                          >
                            <IconComp size={15} strokeWidth={1.75} />
                            {!sidebarCollapsed && <span className="rail-label">{item.label}</span>}
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </nav>

            <div className="spacer" />

            {/* Ultra-clean single-row Sidebar Footer: Account Trigger only */}
            <div className="sidebar-footer-group">
              <div className="nav-item-group">
                <button
                  type="button"
                  aria-label="Tài khoản và tiện ích"
                  title={sidebarCollapsed ? `${user.displayName} (${roleLabel})` : 'Tài khoản & Tiện ích'}
                  aria-haspopup="menu"
                  aria-expanded={accountOpen}
                  className={`sidebar-footer-account ${pathMatchesAny(path, ['/tai-khoan']) || accountOpen ? 'is-active' : ''}`}
                  onClick={() => setAccountOpen((v) => !v)}
                >
                  <span className="workspace-avatar" style={{ width: 26, height: 26, fontSize: 10.5, flexShrink: 0 }} aria-hidden="true">
                    {initials}
                  </span>
                  {!sidebarCollapsed && (
                    <>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {user.displayName}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>{roleLabel}</div>
                      </div>
                      <ChevronRight size={13} className="sidebar-footer-chevron" />
                    </>
                  )}
                </button>
                {accountOpen && renderUtilityPopover()}
              </div>
            </div>
          </aside>
        )}

        {/* MAIN WORKSPACE WITH CRISP CONTEXTUAL DESKTOP TOPBAR */}
        <main
          className={`main${hideChrome ? '' : ' workspace-main'}${classScreen ? ' class-management-main' : ''}`}
          id="main-content"
          tabIndex={-1}
        >
          {/* Contextual 48px Desktop Topbar (Breadcrumb + Command Search + Theme + Notifications) */}
          {!hideChrome && (
            <header className="nx-desktop-bar" aria-label="Thanh công cụ không gian làm việc">
              <div className="nx-breadcrumb">
                <a href="#/" className="nx-breadcrumb-root">SmartExam</a>
                <span className="nx-breadcrumb-sep" aria-hidden="true">/</span>
                <span className="nx-breadcrumb-curr">{currentCrumb}</span>
              </div>
              <div className="nx-desktop-bar-actions">
                <button
                  type="button"
                  className="nx-cmd-trigger"
                  onClick={() => setQuickSearchOpen(true)}
                  aria-label="Mở tìm kiếm nhanh"
                >
                  <Search size={13} aria-hidden="true" />
                  <span>Tìm nhanh…</span>
                  <kbd>⌘K</kbd>
                </button>
                {user.role === 'teacher' && <TeacherNotifications variant="cockpit" />}
                <button
                  type="button"
                  className="se-icon-btn"
                  onClick={toggleTheme}
                  title={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
                  aria-label={theme === 'dark' ? 'Chế độ sáng' : 'Chế độ tối'}
                >
                  {theme === 'dark' ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
                </button>
              </div>
            </header>
          )}

          {/* Focus Mode Exit Bar for A4 Exam Studio */}
          {inAuthorFocus && (
            <div className="nx-focus-bar">
              <div className="row" style={{ gap: 10 }}>
                <a href="#/thu-vien" className="btn ghost sm">
                  <ArrowLeft size={14} aria-hidden="true" /> Quay lại Kho đề
                </a>
                <span className="tiny muted">Chế độ tập trung · Xưởng soạn đề A4</span>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="se-icon-btn"
                  onClick={toggleTheme}
                  title={theme === 'dark' ? 'Chế độ sáng' : 'Chế độ tối'}
                  aria-label={theme === 'dark' ? 'Chế độ sáng' : 'Chế độ tối'}
                >
                  {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
                </button>
              </div>
            </div>
          )}

          {/* Minimal Mobile-Only Bar (hidden on Desktop) */}
          {!hideChrome && (
            <header className="nx-mobile-bar">
              <a className="row" href="#/" style={{ gap: 8, textDecoration: 'none', color: 'var(--ink)', fontWeight: 700, fontSize: 14 }}>
                <AzotaLogo size={22} />
                <span>SmartExam</span>
              </a>
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="se-icon-btn"
                  onClick={() => setQuickSearchOpen(true)}
                  aria-label="Tìm kiếm nhanh"
                >
                  <Search size={15} />
                </button>
                <button
                  type="button"
                  className="se-icon-btn"
                  onClick={toggleTheme}
                  aria-label={theme === 'dark' ? 'Chế độ sáng' : 'Chế độ tối'}
                >
                  {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
                </button>
                <button
                  type="button"
                  className="se-icon-btn"
                  onClick={() => setAccountOpen((v) => !v)}
                  aria-label="Tài khoản"
                >
                  <UserIcon size={15} />
                </button>
              </div>
            </header>
          )}

          <div className={inExam ? undefined : 'workspace-content'}>
            <PageErrorBoundary resetKey={path}>
              <Suspense fallback={<Loading text="Đang tải trang…" />}>
                {page ?? (
                  <div
                    className="card empty"
                    style={{ maxWidth: 520, margin: '48px auto', padding: '36px 24px', textAlign: 'center', borderRadius: 14 }}
                  >
                    <div style={{ display: 'inline-flex', padding: 12, borderRadius: 12, background: 'var(--primary-soft)', color: 'var(--primary)', marginBottom: 12 }}>
                      <Compass size={26} />
                    </div>
                    <h2 style={{ fontSize: 19, fontWeight: 700, margin: '0 0 8px', color: 'var(--ink)' }}>
                      Không tìm thấy trang yêu cầu
                    </h2>
                    <p style={{ color: 'var(--ink-3)', fontSize: 13.5, margin: '0 0 20px', lineHeight: 1.5 }}>
                      Đường dẫn <code>{path}</code> không khả dụng hoặc bạn không có quyền truy cập mục này.
                    </p>
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                      <a className="btn primary sm" href="#/">
                        <Home size={14} /> Về trang chính
                      </a>
                      {user.role === 'admin' ? (
                        <a className="btn sm" href="#/thu-vien">
                          <FolderOpen size={14} /> Đề có sẵn
                        </a>
                      ) : (
                        <a className="btn sm" href="#/lop-hoc">
                          <GraduationCap size={14} /> Lớp học
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </Suspense>
            </PageErrorBoundary>
          </div>
        </main>

        {/* CLEAN 4-TAB MOBILE BOTTOM BAR */}
        {!hideChrome && (
          <nav className="tabbar nav-tabbar-clean" aria-label="Điều hướng di động">
            {primaryNavItems.map((item) => {
              const IconComp = item.icon;
              return (
                <a
                  key={item.path}
                  href={`#${item.path}`}
                  aria-current={item.active ? 'page' : undefined}
                  className={item.active ? 'active' : ''}
                >
                  <IconComp size={19} />
                  <span>{item.label}</span>
                </a>
              );
            })}
          </nav>
        )}

        {/* MOBILE UTILITY POPOVER */}
        {!hideChrome && accountOpen && (
          <div className="nx-mobile-only-popover">
            <div className="nav-mobile-backdrop" onClick={() => setAccountOpen(false)} aria-hidden="true" />
            <div ref={mobilePopoverRef} className="nav-mobile-popover" role="menu" aria-label="Tài khoản & Tiện ích">
              <div className="nav-popover-header">
                <strong>{user.displayName}</strong>
                <small>{roleLabel}</small>
              </div>
              {utilitySubItems.map((sub, idx) => {
                const IconComp = sub.icon;
                const active = sub.path ? pathMatchesAny(path, [sub.path]) : false;
                if (sub.path) {
                  return (
                    <a
                      key={sub.path}
                      href={`#${sub.path}`}
                      role="menuitem"
                      className={`nav-popover-item ${active ? 'is-active' : ''}`}
                      onClick={() => setAccountOpen(false)}
                    >
                      <IconComp size={15} />
                      <span>{sub.label}</span>
                    </a>
                  );
                }
                return (
                  <div key={sub.label}>
                    {sub.danger && idx > 0 && <div className="nav-popover-divider" />}
                    <button
                      type="button"
                      role="menuitem"
                      className={`nav-popover-item ${sub.danger ? 'is-danger' : ''}`}
                      onClick={() => sub.action?.()}
                    >
                      <IconComp size={15} />
                      <span>{sub.label}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* QUICK SEARCH MODAL (Ctrl/Cmd + K) */}
        {quickSearchOpen && (
          <Modal
            title="Tìm kiếm & Đi nhanh"
            onClose={() => {
              setQuickSearchOpen(false);
              setSearchFilter('');
            }}
            width={520}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  autoFocus
                  className="input"
                  placeholder="Gõ tên trang, đề thi, OMR, ngân hàng…"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  style={{ width: '100%', paddingLeft: 34, fontSize: 14 }}
                />
                <Search
                  size={15}
                  style={{
                    position: 'absolute',
                    left: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--ink-3)',
                    pointerEvents: 'none',
                  }}
                />
              </div>
              <div style={{ maxHeight: 320, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                {filteredSearchItems.length === 0 ? (
                  <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--ink-3)', fontSize: 13 }}>
                    Không tìm thấy mục nào khớp với &quot;{searchFilter}&quot;
                  </div>
                ) : (
                  filteredSearchItems.map((item) => {
                    const IconComp = item.icon;
                    return (
                      <a
                        key={item.path}
                        href={`#${item.path}`}
                        onClick={() => {
                          setQuickSearchOpen(false);
                          setSearchFilter('');
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '9px 12px',
                          borderRadius: 8,
                          textDecoration: 'none',
                          color: 'var(--ink)',
                          background: 'var(--surface-2)',
                          border: '1px solid var(--line)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <IconComp size={15} />
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 13.5 }}>{item.title}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>{item.desc}</div>
                          </div>
                        </div>
                        <span style={{ fontSize: 12, color: 'var(--primary)', fontWeight: 600 }}>Đi tới →</span>
                      </a>
                    );
                  })
                )}
              </div>
            </div>
          </Modal>
        )}

        {!hideChrome && <InstallApp />}
        {toastMsg && (
          <div className="toast" role="status">
            {toastMsg}
          </div>
        )}
      </div>
    </AppCtx.Provider>
  );
}
