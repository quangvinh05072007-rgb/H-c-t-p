import { useMemo, useState } from 'react';
import { ArrowRight, Award, CalendarClock, CircleCheck, ClipboardList, Flame, RotateCcw, Target, TrendingUp } from 'lucide-react';
import { get, post, put } from '../../api';
import { ErrorBox, fmtDateTime, fmtScore, go, Loading, scoreColor, useApp, useAsync } from '../../ui/kit';
import { buildUpcomingTests, computeNextExamCountdown, computeWeeklyTotal, formatDeadlineInfo, partitionStudentAssignments } from '../../utils/studentHomeHelpers';
import { MathSignature, RoleActionStrip } from '../../ui/RoleWorkspace';
import { AtlasMetric, AtlasSectionTitle } from '../../ui/Atlas';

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

export function StudentHome() {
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
    <div className="su-page sh-bento-page atlas-dashboard atlas-student">
      <header className="nx-header sh-bento-header">
        <div className="nx-header-main">
          <div className="atlas-kicker"><span className="atlas-kicker-dot" /> LEARNING ATLAS <span className="atlas-kicker-sep">/</span> HÔM NAY</div>
          <div className="nx-header-kicker">
            {classLine}Còn <span className="mono-num">{exam.days}</span> ngày tới kỳ thi THPT <span className="mono-num">{exam.year}</span>
          </div>
          <h1>{greeting}, <span>{user.displayName}</span></h1>
        </div>
      </header>

      {/* High-density 12-column Bento Workspace */}
      <div className="sh-bento-grid" data-testid="student-bento-grid">
        {/* Focus Strip Bento Cell */}
        <section className="widget-card sh-bento-cell sh-bento-focus nx-spotlight se-signature-hero" data-testid="bento-focus" aria-label="Việc ưu tiên ngay lúc này">
          <MathSignature />
          <div className="nx-spotlight-body">
            <span className="nx-spotlight-kicker">{spotlight.kicker}</span>
            <h2 className="nx-spotlight-title">{spotlight.title}</h2>
            <span className="nx-spotlight-meta">{spotlight.meta}</span>
          </div>
          <button type="button" className="btn primary" disabled={busy} onClick={spotlight.onAction}>
            {spotlight.cta} <ArrowRight size={15} aria-hidden="true" />
          </button>
        </section>

        <AtlasMetric title="Nhịp học hôm nay" current={today.questions ?? 0} total={today.goal ?? 10} detail="câu đã làm / mục tiêu ngày" href="/ho-so" linkText="Xem hành trình" />
        <AtlasSectionTitle index="01" title="Bắt đầu học" description="Chọn một hoạt động phù hợp với mục tiêu." />
        <RoleActionStrip role="student" />
        <AtlasSectionTitle index="02" title="Hành trình của bạn" description="Theo dõi kết quả thực tế, không chỉ điểm số." />

        {/* 4 Compact KPI Bento Cells */}
        <div className="widget-card sh-bento-cell sh-bento-kpi" data-testid="bento-kpi-today">
          <div className="nx-stat-head">
            <span className="nx-stats-label">Câu đúng hôm nay</span>
            <span className="nx-stat-ico is-blue" aria-hidden="true"><Target size={14} /></span>
          </div>
          <strong className="nx-stats-value mono-num">
            {today.correct ?? 0}<small>/{today.questions ?? 0} câu</small>
          </strong>
          <div className="sh-kpi-meter" aria-hidden="true">
            <span style={{ width: `${today.questions > 0 ? Math.min(100, Math.round((today.correct ?? 0) / today.questions * 100)) : 0}%` }} />
          </div>
          <span className="nx-stats-sub">{today.questions > 0 ? `${Math.round((today.correct ?? 0) / today.questions * 100)}% câu đúng` : 'Chưa có lượt luyện hôm nay'}</span>
        </div>

        <div className="widget-card sh-bento-cell sh-bento-kpi" data-testid="bento-kpi-streak">
          <div className="nx-stat-head">
            <span className="nx-stats-label">Chuỗi học</span>
            <span className="nx-stat-ico is-green" aria-hidden="true"><Flame size={14} /></span>
          </div>
          <strong className="nx-stats-value mono-num">
            {streak}<small>ngày</small>
          </strong>
          <span className="nx-stats-sub">Tuần này <span className="mono-num">{weeklyTotal}</span> câu</span>
        </div>

        <button type="button" className="widget-card sh-bento-cell sh-bento-kpi is-interactive" data-testid="bento-kpi-mistakes" onClick={() => go('/so-tay-loi-sai')}>
          <div className="nx-stat-head">
            <span className="nx-stats-label">Câu sai đến hạn</span>
            <span className={`nx-stat-ico ${dueCount > 0 ? 'is-amber' : 'is-green'}`} aria-hidden="true"><RotateCcw size={14} /></span>
          </div>
          <strong className="nx-stats-value mono-num" style={{ color: dueCount > 0 ? 'var(--warn)' : 'var(--good)' }}>
            {dueCount}
          </strong>
          <span className="nx-stats-sub">{dueCount > 0 ? 'Mở sổ lỗi sai' : 'Không tồn đọng'}</span>
        </button>

        <button type="button" className="widget-card sh-bento-cell sh-bento-kpi is-interactive" data-testid="bento-kpi-recent" onClick={() => go('/ho-so')}>
          <div className="nx-stat-head">
            <span className="nx-stats-label">Bài gần nhất</span>
            <span className={`nx-stat-ico ${recent?.score10 != null && recent.score10 < 5 ? 'is-rose' : 'is-indigo'}`} aria-hidden="true"><Award size={14} /></span>
          </div>
          <strong className="nx-stats-value mono-num" style={{ color: recent?.score10 != null ? scoreColor(recent.score10) : undefined }}>
            {recent?.score10 != null ? fmtScore(recent.score10) : '—'}
            {recent?.score10 != null && <small>/10</small>}
          </strong>
          <span className="nx-stats-sub">{recent ? recent.title : 'Xem kết quả học tập'}</span>
        </button>

        {feedback && (
          <section className="widget-card sh-bento-cell sh-bento-feedback" aria-label="Lời phê của giáo viên">
            <div className="nx-row-copy">
              <div className="nx-row-title">{feedback.teacherStamp || 'Lời phê mới từ giáo viên'} · {feedback.title}</div>
              {feedback.teacherFeedback && <div className="nx-row-sub">“{feedback.teacherFeedback}”</div>}
            </div>
            <a className="btn sm" href={`#/ket-qua/${feedback.id}`}>Xem lời phê</a>
          </section>
        )}

        <AtlasSectionTitle index="03" title="Bàn học cá nhân" description="Nhiệm vụ, lịch kiểm tra và chuyên đề cần củng cố." />
        {/* Bento Cell 1: Active Assignments */}
        <section
          className="widget-card sh-bento-cell sh-bento-assignments"
          data-testid="bento-active-assignments"
          data-bento-cell="active-assignments"
          aria-label="Active Assignments — Bài tập đang mở"
        >
          <div className="sh-bento-head">
            <div className="sh-bento-title-wrap">
              <ClipboardList size={15} className="sh-bento-ico" aria-hidden="true" />
              <h2>Bài tập đang mở</h2>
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
                <CircleCheck size={16} style={{ color: 'var(--good)', flexShrink: 0 }} aria-hidden="true" />
                <span>Đã hoàn thành hết bài tập đang mở.</span>
                <a className="su-link small" href="#/luyen-tap">Mở kho đề</a>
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
                    <button type="button" className="btn sm" disabled={busy} onClick={() => go(`/thi/${practiceInProgress.id}`)}>
                      Làm tiếp
                    </button>
                  </div>
                )}
                {open.map((a) => {
                  const d = formatDeadlineInfo(a.close_at, Date.now(), fmtDateTime);
                  return (
                    <div key={a.id} className="nx-row-item">
                      <div className="nx-row-copy">
                        <div className="nx-row-title">{a.title}</div>
                        <div className="nx-row-sub">
                          <span className={d.tone === 'bad' ? 'sh-inline-bad' : d.tone === 'warn' ? 'sh-inline-warn' : undefined}>{d.label}</span>
                          {' · '}
                          <span className="mono-num">{a.mode === 'exam' ? `Thi ${a.duration_min || 45} phút` : 'Bài tập'}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn sm"
                        disabled={busy}
                        onClick={() => (a.attempt_id ? go(`/thi/${a.attempt_id}`) : startAssignment(a.id))}
                      >
                        {a.state === 'doing' ? 'Làm tiếp' : 'Vào làm'}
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
                    <div className="nx-row-sub">Đã nộp{a.duration_min ? ` · ${a.duration_min} phút` : ''}</div>
                  </div>
                  {a.score10 != null && (
                    <strong className="mono-num small" style={{ color: scoreColor(a.score10) }}>
                      {fmtScore(a.score10)}
                    </strong>
                  )}
                  <a className="btn sm" href={`#/ket-qua/${a.attempt_id}`}>Xem</a>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Bento Cell 2: Learning Progress */}
        <section
          className="widget-card sh-bento-cell sh-bento-progress"
          data-testid="bento-learning-progress"
          data-bento-cell="learning-progress"
          aria-label="Learning Progress — Tiến độ học tập"
        >
          <div className="sh-bento-head">
            <div className="sh-bento-title-wrap">
              <TrendingUp size={15} className="sh-bento-ico" aria-hidden="true" />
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
                <span className="tiny muted mono-num">{weeklyTotal} câu</span>
              </div>
              <div className="su-week sh-bento-week" aria-label="Số câu đã làm 7 ngày qua">
                {goal.week.map((d) => {
                  const h = Math.min(1, d.questions / (goal.dailyGoal || 10));
                  const wd = BENTO_WEEKDAY[new Date(`${d.day}T12:00:00+07:00`).getDay()];
                  return (
                    <div key={d.day} className="su-week-day" title={`${d.day}: ${d.questions} câu`}>
                      <div className="su-week-bar">
                        <span style={{ height: `${Math.max(h * 100, d.questions ? 10 : 0)}%`, background: h >= 1 ? 'var(--good)' : 'var(--primary)' }} />
                      </div>
                      <small className="mono-num">{wd}</small>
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
                          <span style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
                        </div>
                      </div>
                      <button type="button" className="btn sm" disabled={busy} onClick={() => startTopicPractice(t.topic, t.name)}>
                        Luyện
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="sh-bento-foot">
            <span className="tiny muted">Bản đồ năng lực &amp; lịch sử</span>
            <a className="su-link small" href="#/ho-so" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              Xem kết quả <ArrowRight size={13} aria-hidden="true" />
            </a>
          </div>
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
              <CalendarClock size={15} className="sh-bento-ico" aria-hidden="true" />
              <h2>Lịch kiểm tra sắp tới</h2>
              <span className="sh-bento-count mono-num">{upcomingTests.length}</span>
            </div>
            <a className="su-link small" href="#/luyen-tap">Kho đề thi</a>
          </div>

          <div className="nx-row-list">
            {upcomingTests.slice(0, 4).map((item) => (
              <div key={item.id} className="nx-row-item">
                <div className="nx-row-copy">
                  <div className="nx-row-title">{item.title}</div>
                  <div className="nx-row-sub">
                    <span className={item.tone === 'bad' ? 'sh-inline-bad' : item.tone === 'warn' ? 'sh-inline-warn' : undefined}>
                      {item.scheduleLabel}
                    </span>
                    {' · '}
                    <span className="mono-num">{item.metaLabel}</span>
                  </div>
                </div>
                {item.kind === 'scheduled' ? (
                  <span className="tiny muted sh-upcoming-tag">Sắp mở</span>
                ) : item.kind === 'timed-exam' && item.assignmentId ? (
                  <button
                    type="button"
                    className="btn sm"
                    disabled={busy}
                    onClick={() => (item.attemptId ? go(`/thi/${item.attemptId}`) : startAssignment(item.assignmentId!))}
                  >
                    {item.state === 'doing' ? 'Thi tiếp' : 'Vào thi'}
                  </button>
                ) : (
                  <button type="button" className="btn sm" disabled={busy} onClick={() => startMock()}>
                    Thi thử
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Optional Recommended Quick Practice Bento Strip */}
        {goal && goal.plan.length > 0 && (
          <section className="widget-card sh-bento-cell sh-bento-plan" data-testid="bento-quick-plan" aria-label="Gợi ý luyện thêm">
            <div className="sh-bento-head">
              <div className="sh-bento-title-wrap">
                <h2>Gợi ý luyện nhanh</h2>
                <span className="sh-bento-count mono-num">{goal.plan.slice(0, 3).length}</span>
              </div>
              <a className="su-link small" href="#/luyen-vo-han">Luyện vô hạn</a>
            </div>
            <div className="sh-plan-grid">
              {goal.plan.slice(0, 3).map((p, i) => (
                <div key={i} className="sh-plan-item">
                  <span className="nx-row-title" style={{ textDecoration: p.done ? 'line-through' : undefined, opacity: p.done ? 0.55 : 1 }}>
                    {p.label}
                  </span>
                  {p.kind === 'review' && (
                    <button type="button" className="btn sm" disabled={busy} onClick={() => startReview(p.count)}>
                      Ôn ngay
                    </button>
                  )}
                  {p.kind === 'topic' && p.topic && (
                    <button type="button" className="btn sm" disabled={busy} onClick={() => startTopicPractice(p.topic!, p.label)}>
                      Luyện
                    </button>
                  )}
                  {p.kind === 'daily' && !p.done && (
                    <button type="button" className="btn sm" onClick={() => go('/luyen-vo-han')}>
                      Làm tiếp
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

