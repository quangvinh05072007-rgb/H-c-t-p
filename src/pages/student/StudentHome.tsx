import { useMemo, useState } from 'react';
import { ArrowRight, Award, CircleCheck, Flame, RotateCcw, Sparkles, Target } from 'lucide-react';
import { get, post, put } from '../../api';
import { ErrorBox, fmtDateTime, fmtScore, go, Loading, scoreColor, useApp, useAsync } from '../../ui/kit';
import {
  computeGoalPercent,
  computeNextExamCountdown,
  formatDeadlineInfo,
  partitionStudentAssignments,
} from '../../utils/studentHomeHelpers';

type GoalPlan = {
  target: number | null;
  forecast: { score: number; low: number; high: number; basis: number } | null;
  gainTopics: { topic: string; name: string; mastery: number; gain: number }[];
  plan: { kind: 'review' | 'topic' | 'daily'; label: string; topic?: string; count?: number; done?: boolean; progress?: number; goal?: number }[];
  week: { day: string; questions: number }[];
  dailyGoal: number;
};

const TARGET_OPTIONS = [5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];
const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

export function StudentHome() {
  const { user, toast } = useApp();
  const { data, error, loading, reload } = useAsync(async () => {
    const [home, mistakes, goal] = await Promise.all([
      get<any>('/api/student/home'),
      get<any>('/api/student/mistakes').catch(() => ({ mistakes: [], totalMistakes: 0, dueCount: 0, notedCount: 0, topWeakTopics: [] })),
      get<GoalPlan>('/api/student/goal').catch(() => null),
    ]);
    return { home, mistakes, goal };
  }, []);

  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'todo' | 'done'>('todo');
  const [goalOverride, setGoalOverride] = useState<GoalPlan | null>(null);

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    return hour < 12 ? 'Chào buổi sáng' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
  }, []);
  const exam = useMemo(() => computeNextExamCountdown(), []);

  if (loading) return <Loading text="Đang mở bàn học…" />;
  if (error || !data) return <ErrorBox error={error ?? 'Không tải được dữ liệu.'} onRetry={reload} />;

  const home = data.home;
  const assignments: any[] = home.assignments ?? [];
  const { open, upcoming, done } = partitionStudentAssignments(assignments);

  const recent = home.recentAttempt || done[0] || null;
  const practiceInProgress = home.practiceInProgress;
  const dueCount: number = data.mistakes?.dueCount ?? 0;
  const today = home.today ?? { questions: 0, correct: 0, goal: 10 };
  const streak = home.streak ?? 0;
  const goalPercent = computeGoalPercent(today.questions, today.goal);
  const goal: GoalPlan | null = goalOverride ?? data.goal ?? null;
  const todoCount = open.length + (practiceInProgress ? 1 : 0);
  const feedback = home.teacherFeedback;

  const run = async (fn: () => Promise<{ id: number }>, failMsg: string) => {
    setBusy(true);
    try {
      const a = await fn();
      go(`/thi/${a.id}`);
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
      const next = await put<GoalPlan>('/api/student/goal', { target: value === '' ? null : Number(value) });
      setGoalOverride(next);
      toast(value === '' ? 'Đã bỏ mục tiêu điểm.' : `Đã đặt mục tiêu ${fmtScore(Number(value))} điểm.`);
    } catch (e: any) {
      toast(e.message || 'Không lưu được mục tiêu.');
    }
  };

  const enrolledClasses = user.classes?.length ? user.classes : user.class ? [user.class] : [];
  const classLine = enrolledClasses.length ? `Lớp ${enrolledClasses[0].name} · ` : '';

  // Single Priority #1 Spotlight Action (eliminates choice paralysis!)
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
    <div className="su-page sh-page" style={{ gap: 20 }}>
      <header className="nx-header" style={{ borderBottom: 'none', paddingBottom: 0 }}>
        <div className="nx-header-main">
          <div className="nx-header-kicker tabular-nums">
            {classLine}Còn {exam.days} ngày tới kỳ thi THPT {exam.year}
          </div>
          <h1>{greeting}, {user.displayName}</h1>
        </div>
      </header>

      {/* Single #1 Priority Action Spotlight (Sole Primary CTA on page) */}
      <section className="nx-spotlight" aria-label="Việc ưu tiên ngay lúc này">
        <div className="nx-spotlight-body">
          <span className="nx-spotlight-kicker">
            <Sparkles size={13} aria-hidden="true" /> {spotlight.kicker}
          </span>
          <h2 className="nx-spotlight-title">{spotlight.title}</h2>
          <span className="nx-spotlight-meta">{spotlight.meta}</span>
        </div>
        <button type="button" className="btn primary" disabled={busy} onClick={spotlight.onAction}>
          {spotlight.cta} <ArrowRight size={15} aria-hidden="true" />
        </button>
      </section>

      {/* Hairline 4-metric calm summary strip with semantic icon medallions */}
      <section className="nx-stats-strip" aria-label="Tiến độ hôm nay">
        <div className="nx-stats-cell">
          <div className="nx-stat-head">
            <span className="nx-stats-label">Hôm nay</span>
            <span className="nx-stat-ico is-blue" aria-hidden="true"><Target size={15} /></span>
          </div>
          <strong className="nx-stats-value">
            {today.questions || 0}<small>/{today.goal || 10} câu</small>
          </strong>
          <span className="nx-stats-sub">{goalPercent}% mục tiêu ngày</span>
        </div>

        <div className="nx-stats-cell">
          <div className="nx-stat-head">
            <span className="nx-stats-label">Chuỗi học</span>
            <span className="nx-stat-ico is-green" aria-hidden="true"><Flame size={15} /></span>
          </div>
          <strong className="nx-stats-value">
            {streak}<small>ngày</small>
          </strong>
          <span className="nx-stats-sub">Duy trì đều mỗi ngày</span>
        </div>

        <button type="button" className="nx-stats-cell" onClick={() => go('/so-tay-loi-sai')}>
          <div className="nx-stat-head">
            <span className="nx-stats-label">Câu sai đến hạn</span>
            <span className={`nx-stat-ico ${dueCount > 0 ? 'is-amber' : 'is-green'}`} aria-hidden="true"><RotateCcw size={15} /></span>
          </div>
          <strong className="nx-stats-value" style={{ color: dueCount > 0 ? 'var(--warn)' : 'var(--good)' }}>
            {dueCount}
          </strong>
          <span className="nx-stats-sub">{dueCount > 0 ? 'Mở sổ lỗi sai' : 'Không tồn đọng'}</span>
        </button>

        <button type="button" className="nx-stats-cell" onClick={() => go('/ho-so')}>
          <div className="nx-stat-head">
            <span className="nx-stats-label">Bài gần nhất</span>
            <span className={`nx-stat-ico ${recent?.score10 != null && recent.score10 < 5 ? 'is-rose' : 'is-indigo'}`} aria-hidden="true"><Award size={15} /></span>
          </div>
          <strong className="nx-stats-value" style={{ color: recent?.score10 != null ? scoreColor(recent.score10) : undefined }}>
            {recent?.score10 != null ? fmtScore(recent.score10) : '—'}
            {recent?.score10 != null && <small>/10</small>}
          </strong>
          <span className="nx-stats-sub">{recent ? recent.title : 'Xem kết quả học tập'}</span>
        </button>
      </section>

      {feedback && (
        <section className="nx-panel" aria-label="Lời phê của giáo viên" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <div className="nx-row-copy">
            <div className="nx-row-title">{feedback.teacherStamp || 'Lời phê mới từ giáo viên'} · {feedback.title}</div>
            {feedback.teacherFeedback && <div className="nx-row-sub">“{feedback.teacherFeedback}”</div>}
          </div>
          <a className="btn sm" href={`#/ket-qua/${feedback.id}`}>Xem lời phê</a>
        </section>
      )}

      {/* Clean 2-column workspace */}
      <div className="su-split">
        <div className="su-col" style={{ gap: 16 }}>
          <section className="nx-panel" aria-label="Bài trên lớp">
            <div className="nx-panel-head">
              <h2>Bài trên lớp</h2>
              <div className="nx-seg" role="tablist">
                <button type="button" role="tab" aria-selected={tab === 'todo'} className={tab === 'todo' ? 'is-active' : ''} onClick={() => setTab('todo')}>
                  Cần làm ({todoCount})
                </button>
                <button type="button" role="tab" aria-selected={tab === 'done'} className={tab === 'done' ? 'is-active' : ''} onClick={() => setTab('done')}>
                  Đã nộp ({done.length})
                </button>
              </div>
            </div>

            {tab === 'todo' ? (
              todoCount === 0 && upcoming.length === 0 ? (
                <div className="row" style={{ gap: 10, padding: '8px 0' }}>
                  <CircleCheck size={16} style={{ color: 'var(--good)' }} aria-hidden="true" />
                  <span className="small muted">Đã hoàn thành hết bài trên lớp. Bạn có thể chuyển sang Tự học.</span>
                </div>
              ) : (
                <div className="nx-row-list">
                  {open.map((a) => {
                    const d = formatDeadlineInfo(a.close_at, Date.now(), fmtDateTime);
                    return (
                      <div key={a.id} className="nx-row-item">
                        <div className="nx-row-copy">
                          <div className="nx-row-title">{a.title}</div>
                          <div className="nx-row-sub">
                            {d.label} · {a.mode === 'exam' ? `Thi ${a.duration_min || 45} phút` : 'Bài tập'}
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
                  {upcoming.map((a) => (
                    <div key={a.id} className="nx-row-item">
                      <div className="nx-row-copy">
                        <div className="nx-row-title">{a.title}</div>
                        <div className="nx-row-sub">Mở lúc {fmtDateTime(a.open_at)}</div>
                      </div>
                      <span className="tiny muted">Sắp mở</span>
                    </div>
                  ))}
                </div>
              )
            ) : done.length === 0 ? (
              <div className="small muted" style={{ padding: '8px 0' }}>Chưa nộp bài nào.</div>
            ) : (
              <div className="nx-row-list">
                {done.slice(0, 5).map((a) => (
                  <div key={a.id} className="nx-row-item">
                    <div className="nx-row-copy">
                      <div className="nx-row-title">{a.title}</div>
                      <div className="nx-row-sub">Đã nộp</div>
                    </div>
                    {a.score10 != null && (
                      <strong className="tabular-nums small" style={{ color: scoreColor(a.score10) }}>
                        {fmtScore(a.score10)}
                      </strong>
                    )}
                    <a className="btn sm" href={`#/ket-qua/${a.attempt_id}`}>Xem</a>
                  </div>
                ))}
              </div>
            )}
          </section>

          {goal && goal.plan.length > 0 && (
            <section className="nx-panel" aria-label="Gợi ý hôm nay">
              <div className="nx-panel-head">
                <h2>Gợi ý luyện thêm</h2>
                <a className="su-link small" href="#/luyen-vo-han">Luyện nhanh</a>
              </div>
              <div className="nx-row-list">
                {goal.plan.slice(0, 3).map((p, i) => (
                  <div key={i} className="nx-row-item">
                    <div className="nx-row-copy">
                      <div className="nx-row-title" style={{ textDecoration: p.done ? 'line-through' : undefined, opacity: p.done ? 0.6 : 1 }}>
                        {p.label}
                      </div>
                    </div>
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

        <div className="su-col" style={{ gap: 16 }}>
          <section className="nx-panel" aria-label="Mục tiêu & Nhịp học">
            <div className="nx-panel-head">
              <h2>Mục tiêu điểm</h2>
              <select className="nx-select" style={{ height: 32, fontSize: 12.5 }} value={goal?.target ?? ''} onChange={(e) => saveTarget(e.target.value)} aria-label="Chọn mục tiêu điểm">
                <option value="">Chưa đặt</option>
                {TARGET_OPTIONS.map((v) => (
                  <option key={v} value={v}>{fmtScore(v)} điểm</option>
                ))}
              </select>
            </div>

            {goal?.forecast ? (
              <div className="small muted tabular-nums">
                Dự báo hiện tại: <strong style={{ color: scoreColor(goal.forecast.score) }}>{fmtScore(goal.forecast.score)}</strong> (khoảng {fmtScore(goal.forecast.low)}–{fmtScore(goal.forecast.high)})
              </div>
            ) : (
              <div className="small muted">Làm thêm 2 bài từ 10 câu để mở dự báo điểm tự động.</div>
            )}

            {goal?.week && (
              <div className="su-week" aria-label="Số câu đã làm 7 ngày qua" style={{ marginTop: 4 }}>
                {goal.week.map((d) => {
                  const h = Math.min(1, d.questions / (goal.dailyGoal || 10));
                  const wd = WEEKDAY[new Date(`${d.day}T12:00:00+07:00`).getDay()];
                  return (
                    <div key={d.day} className="su-week-day" title={`${d.day}: ${d.questions} câu`}>
                      <div className="su-week-bar">
                        <span style={{ height: `${Math.max(h * 100, d.questions ? 8 : 0)}%`, background: h >= 1 ? 'var(--good)' : 'var(--primary)' }} />
                      </div>
                      <small>{wd}</small>
                    </div>
                  );
                })}
              </div>
            )}

            {(goal?.gainTopics?.length ?? 0) > 0 && (
              <div className="nx-row-list" style={{ marginTop: 4 }}>
                {goal!.gainTopics.slice(0, 2).map((t) => (
                  <div key={t.topic} className="nx-row-item">
                    <div className="nx-row-copy">
                      <div className="nx-row-title">{t.name}</div>
                      <div className="nx-row-sub tabular-nums">Thành thạo {Math.round(t.mastery * 100)}%</div>
                    </div>
                    <button type="button" className="btn sm" disabled={busy} onClick={() => startTopicPractice(t.topic, t.name)}>
                      Luyện
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div style={{ paddingTop: 8, borderTop: '1px solid var(--line-subtle, var(--line))', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="tiny muted">Bản đồ năng lực &amp; lịch sử</span>
              <a className="su-link small" href="#/ho-so" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                Xem kết quả <ArrowRight size={13} aria-hidden="true" />
              </a>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
