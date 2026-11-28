import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  Check,
  ClipboardCheck,
  Flame,
  Moon,
  Sparkles,
  Sun,
} from 'lucide-react';
import { get, post } from '../../api';
import { ErrorBox, fmtDateTime, fmtScore, go, Loading, scoreColor, useApp, useAsync } from '../../ui/kit';
import { readLastStudiedTopic } from '../../ui/selfstudy/TopicStudyHelpers';
import {
  buildUpcomingTests,
  buildWeeklyCalendar,
  computeExamRingProgress,
  computeNextExamCountdown,
  formatDeadlineInfo,
  partitionStudentAssignments,
  selectHomeRecommendation,
} from '../../utils/studentHomeHelpers';

function useSyncedTheme() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof document === 'undefined') return 'light';
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  });

  useEffect(() => {
    const onSync = (e: Event) => {
      const next = (e as CustomEvent<'light' | 'dark'>).detail;
      if (next === 'light' || next === 'dark') setTheme(next);
    };
    const observer = new MutationObserver(() => {
      setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    window.addEventListener('smartexam:theme', onSync);
    return () => {
      observer.disconnect();
      window.removeEventListener('smartexam:theme', onSync);
    };
  }, []);

  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    window.dispatchEvent(new CustomEvent('smartexam:theme', { detail: next }));
  };

  return { theme, toggle };
}

function TopicIllustration() {
  return (
    <svg viewBox="0 0 240 100" fill="none" className="hm2-art-svg" aria-hidden="true">
      {/* Notebook card */}
      <rect x="30" y="18" width="52" height="64" rx="8" stroke="#0D9488" strokeWidth="2.4" fill="var(--surface)" fillOpacity="0.65" />
      <rect x="24" y="22" width="12" height="56" rx="4" fill="#0D9488" fillOpacity="0.16" />
      <path d="M44 35h26M44 47h26M44 59h18" stroke="#0D9488" strokeWidth="2.4" strokeLinecap="round" />
      {/* Math function coordinate system & smooth cubic curve */}
      <path d="M114 78h94M150 18v68" stroke="#0D9488" strokeWidth="1.75" strokeLinecap="round" opacity="0.5" />
      <path
        d="M118 74C131 74 134 32 154 36C174 40 176 58 190 48C200 41 205 26 210 18"
        stroke="#0D9488"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="154" cy="36" r="3.5" fill="#0D9488" />
    </svg>
  );
}

function ExamIllustration() {
  return (
    <svg viewBox="0 0 240 100" fill="none" className="hm2-art-svg" aria-hidden="true">
      {/* Exam sheet with checkboxes */}
      <rect x="52" y="16" width="58" height="68" rx="8" stroke="#3B71CA" strokeWidth="2.4" fill="var(--surface)" fillOpacity="0.7" />
      <rect x="70" y="11" width="22" height="10" rx="3.5" stroke="#3B71CA" strokeWidth="2.2" fill="var(--surface)" />
      <path d="M64 36l4 4 8-8M64 52l4 4 8-8M64 68l4 4 8-8" stroke="#3B71CA" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M84 36h15M84 52h15M84 68h11" stroke="#3B71CA" strokeWidth="2.2" strokeLinecap="round" opacity="0.7" />
      {/* Precision stopwatch */}
      <circle cx="158" cy="54" r="28" stroke="#3B71CA" strokeWidth="2.6" fill="var(--surface)" fillOpacity="0.7" />
      <path d="M148 20h20M158 20v6" stroke="#3B71CA" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M158 38v16l12 7" stroke="#3B71CA" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function StudentHome() {
  const { meta, user, toast } = useApp();
  const { theme, toggle: toggleTheme } = useSyncedTheme();
  const { data, error, loading, reload } = useAsync(async () => {
    const [home, history] = await Promise.all([
      get<any>('/api/student/home'),
      get<{ items: any[] }>('/api/student/history?page=1&limit=4').catch(() => ({ items: [] })),
    ]);
    return { home, historyItems: history?.items ?? [] };
  }, []);

  const [busy, setBusy] = useState(false);

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    return hour < 12 ? 'Chào buổi sáng' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
  }, []);

  const exam = useMemo(() => computeNextExamCountdown(), []);
  const ringProgress = useMemo(() => computeExamRingProgress(exam.days), [exam.days]);
  const ringRadius = 40;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - ringProgress);

  const lastStudied = useMemo(() => readLastStudiedTopic(user.id), [user.id]);

  if (loading) return <Loading text="Đang mở trang chủ…" />;
  if (error || !data) return <ErrorBox error={error ?? 'Không tải được dữ liệu.'} onRetry={reload} />;

  const home = data.home;
  const assignments: any[] = home.assignments ?? [];
  const { open } = partitionStudentAssignments(assignments);
  const upcomingTests = buildUpcomingTests(assignments, exam, Date.now(), fmtDateTime);
  const streak = Math.max(0, Number(home.streak ?? 0));
  const weekCalendar = buildWeeklyCalendar(home.days);
  const practiceInProgress = home.practiceInProgress ?? null;
  const feedback = home.teacherFeedback ?? null;

  const recentAttempts: any[] =
    data.historyItems.length > 0 ? data.historyItems : home.recentAttempts ?? [];

  const studentGrade = user.class?.grade ?? 12;
  const gradeTopics = (meta?.topics ?? []).filter((t) => t.grade === studentGrade);
  const topicNameByCode = Object.fromEntries((meta?.topics ?? []).map((t) => [t.code, t.name]));

  const weakTopics = (home.mastery ?? [])
    .filter((m: any) => Number(m.n ?? 0) >= 3 && Number(m.value ?? 1) < 0.65)
    .map((m: any) => ({
      code: m.topic,
      name: topicNameByCode[m.topic] || m.topic,
      pct: Math.round(Number(m.value) * 100),
      n: Number(m.n ?? 0),
    }));

  const starterTopic = gradeTopics[0]
    ? {
        code: gradeTopics[0].code,
        name: gradeTopics[0].name,
        grade: gradeTopics[0].grade,
        formCount: gradeTopics[0].forms?.length ?? 0,
      }
    : null;

  const validLastStudied =
    lastStudied && (meta?.topics ?? []).some((t) => t.code === lastStudied.code)
      ? { code: lastStudied.code, name: lastStudied.name, grade: lastStudied.grade }
      : null;

  const recommendation = selectHomeRecommendation({
    practiceInProgress,
    openAssignments: open,
    lastStudiedTopic: validLastStudied,
    weakTopics,
    starterTopic,
    formatDateTime: fmtDateTime,
  });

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

  const startMock = () =>
    run(() => post('/api/practice/start', { mode: 'mock' }), 'Không thể tạo đề thi thử.');

  const handleRecommendationClick = () => {
    if (recommendation.kind === 'class-assignment' && recommendation.assignmentId) {
      if (recommendation.attemptId) {
        go(`/thi/${recommendation.attemptId}`);
      } else {
        startAssignment(recommendation.assignmentId);
      }
      return;
    }
    if (recommendation.href) {
      go(recommendation.href.replace(/^#/, ''));
    }
  };

  const enrolledClasses = user.classes?.length ? user.classes : user.class ? [user.class] : [];
  const classPrefix = enrolledClasses.length ? `Lớp ${enrolledClasses[0].name} · ` : '';

  return (
    <div className="su-page hm2-page">
      {/* 1. Lời chào cá nhân */}
      <header className="hm2-greeting-row">
        <div className="hm2-greeting-copy">
          <h1>{greeting}, {user.displayName}!</h1>
          <p className="hm2-greeting-sub">{classPrefix}Sẵn sàng tiến bộ hơn mỗi ngày.</p>
        </div>

        <button
          type="button"
          className="hm2-theme-btn"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
          aria-label={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
        >
          {theme === 'dark' ? <Moon size={18} aria-hidden="true" /> : <Sun size={18} aria-hidden="true" />}
        </button>
      </header>

      {/* 2. Banner định hướng học tập và đếm ngược kỳ thi */}
      <section className="hm2-hero-banner" aria-label="Định hướng học tập và đếm ngược kỳ thi">
        <div className="hm2-hero-copy">
          <span className="hm2-hero-kicker">Hành trình chinh phục kỳ thi</span>
          <h2 className="hm2-hero-title">Tốt nghiệp THPT {exam.year}</h2>
          <p className="hm2-hero-sub">Từng bước chuẩn bị vững vàng cho mục tiêu của bạn.</p>
          <a href="#/luyen-tap" className="hm2-hero-cta">
            <span>Khám phá đề thi</span>
            <ArrowRight size={15} aria-hidden="true" />
          </a>
        </div>

        <div className="hm2-countdown-ring" aria-label={`Còn ${exam.days} ngày tới kỳ thi Tốt nghiệp THPT ${exam.year}`}>
          <svg viewBox="0 0 96 96" className="hm2-ring-svg" aria-hidden="true">
            <circle cx="48" cy="48" r={ringRadius} className="hm2-ring-track" />
            <circle
              cx="48"
              cy="48"
              r={ringRadius}
              className="hm2-ring-fill"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringOffset}
              transform="rotate(-90 48 48)"
            />
          </svg>
          <div className="hm2-ring-inner">
            <strong className="tabular-nums">{exam.days}</strong>
            <span>ngày còn lại</span>
          </div>
        </div>
      </section>

      {/* 3. Bắt đầu học tập — Chuyên đề và Luyện đề đặt cạnh nhau */}
      <section className="hm2-start-section" aria-label="Bắt đầu học tập">
        <h2 className="hm2-section-heading">Bắt đầu học tập</h2>
        <div className="hm2-start-grid">
          <a href="#/chuyen-de" className="hm2-start-card">
            <div className="hm2-card-art is-mint">
              <TopicIllustration />
            </div>
            <div className="hm2-start-body">
              <h3>Học theo chuyên đề</h3>
              <p>Làm chủ từng dạng toán.</p>
              <span className="hm2-card-link">
                Khám phá <ArrowRight size={14} aria-hidden="true" />
              </span>
            </div>
          </a>

          <a href="#/luyen-tap" className="hm2-start-card">
            <div className="hm2-card-art is-blue">
              <ExamIllustration />
            </div>
            <div className="hm2-start-body">
              <h3>Luyện đề thi</h3>
              <p>Rèn kỹ năng và kiểm tra năng lực.</p>
              <span className="hm2-card-link">
                Vào kho đề <ArrowRight size={14} aria-hidden="true" />
              </span>
            </div>
          </a>
        </div>
      </section>

      {/* Phần phía dưới: Bố cục 2 cột bất đối xứng (Cột trái ~60%, Cột phải ~40%) */}
      <div className="hm2-lower-grid">
        {/* CỘT TRÁI: Đề xuất học tập -> Bài tập trên lớp -> Hoạt động gần đây */}
        <div className="hm2-col-main">
          {/* 4. Đề xuất học tập */}
          <section className="hm2-card hm2-rec-card" aria-label="Đề xuất học tập">
            <div className="hm2-card-head">
              <div className="hm2-card-title-group">
                <h2>Đề xuất học tập</h2>
              </div>
              <span className="hm2-kicker-text">{recommendation.kicker}</span>
            </div>

            <div className="hm2-rec-body">
              <div className="hm2-rec-icon" aria-hidden="true">
                <Sparkles size={17} />
              </div>
              <div className="hm2-rec-copy">
                <div className="hm2-rec-title">{recommendation.title}</div>
                <div className="hm2-rec-meta">{recommendation.meta}</div>
              </div>
              <button
                type="button"
                className="hm2-rec-cta"
                disabled={busy}
                onClick={handleRecommendationClick}
              >
                <span>{recommendation.ctaLabel}</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>

            {feedback && (
              <div className="hm2-feedback-note">
                <div className="hm2-feedback-copy">
                  <strong>{feedback.teacherStamp || 'Nhận xét từ giáo viên'}</strong>
                  <span> · {feedback.title}</span>
                  {feedback.teacherFeedback && <p>“{feedback.teacherFeedback}”</p>}
                </div>
                <a href={`#/ket-qua/${feedback.id}`} className="hm2-inline-link">
                  Xem lời phê <ArrowRight size={13} aria-hidden="true" />
                </a>
              </div>
            )}
          </section>

          {/* 5. Bài tập trên lớp */}
          <section className="hm2-card" aria-label="Bài tập trên lớp">
            <div className="hm2-card-head">
              <h2>Bài tập trên lớp</h2>
              <span className="hm2-card-count tabular-nums">{open.length} bài</span>
            </div>

            {open.length === 0 ? (
              <div className="hm2-empty-box">
                <ClipboardCheck size={22} className="hm2-empty-ico" aria-hidden="true" />
                <strong>Không có bài tập đang mở</strong>
                <a href="#/lop-hoc" className="hm2-muted-link">
                  Vào lớp học <ArrowRight size={13} aria-hidden="true" />
                </a>
              </div>
            ) : (
              <>
                <div className="hm2-list">
                  {open.slice(0, 3).map((a) => {
                    const d = formatDeadlineInfo(a.close_at, Date.now(), fmtDateTime);
                    return (
                      <div key={a.id} className="hm2-list-row">
                        <div className="hm2-row-main">
                          <div className="hm2-row-title">{a.title}</div>
                          <div className="hm2-row-meta tabular-nums">
                            <span
                              className={
                                d.tone === 'bad'
                                  ? 'hm2-tone-bad'
                                  : d.tone === 'warn'
                                  ? 'hm2-tone-warn'
                                  : undefined
                              }
                            >
                              {d.label}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span>{a.mode === 'exam' ? `Thi ${a.duration_min || 45} phút` : 'Bài tập'}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="hm2-row-btn"
                          disabled={busy}
                          onClick={() => (a.attempt_id ? go(`/thi/${a.attempt_id}`) : startAssignment(a.id))}
                        >
                          {a.state === 'doing' ? 'Làm tiếp' : 'Vào làm'}
                        </button>
                      </div>
                    );
                  })}
                </div>
                <div className="hm2-card-foot">
                  <a href="#/lop-hoc" className="hm2-inline-link">
                    Vào lớp học <ArrowRight size={13} aria-hidden="true" />
                  </a>
                </div>
              </>
            )}
          </section>

          {/* 8. Hoạt động gần đây */}
          <section className="hm2-card" aria-label="Hoạt động gần đây">
            <div className="hm2-card-head">
              <h2>Hoạt động gần đây</h2>
              <a href="#/lich-su" className="hm2-inline-link">
                Xem lịch sử <ArrowRight size={13} aria-hidden="true" />
              </a>
            </div>

            {recentAttempts.length === 0 ? (
              <div className="hm2-empty-inline">
                Những bài làm của bạn sẽ xuất hiện tại đây.
              </div>
            ) : (
              <div className="hm2-list">
                {recentAttempts.slice(0, 3).map((item) => {
                  const score = item.score10;
                  const timeMs = item.submittedAt ?? item.submitted_at ?? item.startedAt ?? item.started_at;
                  return (
                    <a key={item.id} href={`#/ket-qua/${item.id}`} className="hm2-list-row is-link">
                      <div className="hm2-row-main">
                        <div className="hm2-row-title">{item.title}</div>
                        <div className="hm2-row-meta tabular-nums">
                          {item.categoryLabel || (item.kind === 'practice' ? 'Luyện tập' : 'Bài trên lớp')}
                          {timeMs ? ` · ${fmtDateTime(timeMs)}` : ''}
                        </div>
                      </div>
                      <span
                        className="hm2-recent-score tabular-nums"
                        style={{ color: score != null ? scoreColor(score) : 'var(--ink-3)' }}
                      >
                        {score != null ? `${fmtScore(score)} đ` : 'Đã nộp'}
                      </span>
                    </a>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* CỘT PHẢI: Hoạt động học tập (tích hợp Streak vào lịch 7 ngày) -> Lịch kiểm tra sắp tới */}
        <div className="hm2-col-side">
          {/* 6. Hoạt động học tập tích hợp Streak vào lịch */}
          <section className="hm2-card hm2-cal-card" aria-label="Hoạt động học tập và chuỗi ngày học">
            <div className="hm2-card-head">
              <div>
                <h2>Hoạt động học tập</h2>
                <p className="hm2-card-sub">Lịch học tuần này</p>
              </div>
              <div
                className={`hm2-streak-inline ${streak > 0 ? 'is-active' : ''}`}
                aria-label={`Chuỗi học tập ${streak} ngày liên tiếp`}
              >
                <Flame size={15} aria-hidden="true" />
                <strong className="tabular-nums">{streak} ngày</strong>
              </div>
            </div>

            <div className="hm2-week-cal" role="list" aria-label="Các ngày học trong tuần">
              {weekCalendar.days.map((day) => (
                <div
                  key={day.dayKey}
                  role="listitem"
                  className={`hm2-cal-day ${day.active ? 'is-done' : ''} ${day.isToday ? 'is-today' : ''} ${
                    day.isFuture ? 'is-future' : ''
                  }`}
                  title={`${day.weekdayLabel} (${day.dateLabel}): ${day.active ? 'Đã học' : 'Chưa có hoạt động'}`}
                >
                  <span className="hm2-cal-wk">{day.weekdayLabel}</span>
                  <span className="hm2-cal-dot tabular-nums">
                    {day.active ? <Check size={14} strokeWidth={2.6} aria-hidden="true" /> : day.dayNum}
                  </span>
                </div>
              ))}
            </div>

            <p className="hm2-cal-summary tabular-nums">{weekCalendar.summaryText}</p>
          </section>

          {/* 7. Lịch kiểm tra sắp tới */}
          <section className="hm2-card" aria-label="Lịch kiểm tra sắp tới">
            <div className="hm2-card-head">
              <h2>Lịch kiểm tra sắp tới</h2>
              <CalendarDays size={16} className="hm2-head-ico" aria-hidden="true" />
            </div>

            <div className="hm2-list">
              {upcomingTests.slice(0, 3).map((item) => (
                <div key={item.id} className="hm2-list-row">
                  <div className="hm2-row-main">
                    <div className="hm2-row-title">{item.title}</div>
                    <div className="hm2-row-meta tabular-nums">
                      <span
                        className={
                          item.tone === 'bad'
                            ? 'hm2-tone-bad'
                            : item.tone === 'warn'
                            ? 'hm2-tone-warn'
                            : undefined
                        }
                      >
                        {item.scheduleLabel}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>{item.metaLabel}</span>
                    </div>
                  </div>
                  {item.kind === 'scheduled' ? (
                    <span className="hm2-sched-label">Sắp mở</span>
                  ) : item.kind === 'timed-exam' && item.assignmentId ? (
                    <button
                      type="button"
                      className="hm2-row-btn"
                      disabled={busy}
                      onClick={() => (item.attemptId ? go(`/thi/${item.attemptId}`) : startAssignment(item.assignmentId!))}
                    >
                      {item.state === 'doing' ? 'Thi tiếp' : 'Vào thi'}
                    </button>
                  ) : (
                    <button type="button" className="hm2-row-btn" disabled={busy} onClick={startMock}>
                      Thi thử
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
