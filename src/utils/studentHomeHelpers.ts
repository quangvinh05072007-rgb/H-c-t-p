export type DeadlineTone = 'bad' | 'warn' | 'info' | '';

export interface DeadlineBadgeInfo {
  label: string;
  tone: DeadlineTone;
}

export function formatDeadlineInfo(
  closeAt: number,
  nowMs = Date.now(),
  formatDateTime: (ms: number) => string = (ms) =>
    new Date(ms).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }),
): DeadlineBadgeInfo {
  const diff = closeAt - nowMs;
  if (diff <= 0) return { label: 'Đã hết hạn', tone: '' };
  const hours = Math.floor(diff / 3_600_000);
  if (hours < 2) return { label: `Còn ${Math.max(1, Math.floor(diff / 60_000))} phút`, tone: 'bad' };
  if (hours < 24) return { label: `Hôm nay · còn ${hours} giờ`, tone: 'warn' };
  return { label: `Hạn ${formatDateTime(closeAt)} · còn ${Math.floor(hours / 24)} ngày`, tone: 'info' };
}

export function computeNextExamCountdown(nowMs = Date.now()): { year: number; days: number } {
  const year = new Date(nowMs).getFullYear();
  let target = new Date(`${year}-06-26T07:30:00+07:00`).getTime();
  let examYear = year;
  if (nowMs > target) {
    examYear = year + 1;
    target = new Date(`${examYear}-06-26T07:30:00+07:00`).getTime();
  }
  return { year: examYear, days: Math.max(1, Math.ceil((target - nowMs) / 86_400_000)) };
}

export function computeExamRingProgress(daysRemaining: number): number {
  const clamped = Math.max(0, Math.min(365, Number(daysRemaining) || 0));
  const elapsed = (365 - clamped) / 365;
  return Math.max(0.12, Math.min(0.95, elapsed));
}

export function partitionStudentAssignments<T extends { state?: string; close_at?: number | null }>(assignments: T[]) {
  const open = assignments
    .filter((a) => a.state === 'open' || a.state === 'doing')
    .sort(
      (a, b) =>
        (a.state === 'doing' ? -1 : 0) - (b.state === 'doing' ? -1 : 0) ||
        (a.close_at ?? Infinity) - (b.close_at ?? Infinity),
    );
  const upcoming = assignments.filter((a) => a.state === 'upcoming');
  const done = assignments.filter((a) => a.state === 'done');
  return { open, upcoming, done };
}

export function computeGoalPercent(questions: number | undefined, goal: number | undefined): number {
  const q = Math.max(0, Number(questions ?? 0));
  const g = Math.max(1, Number(goal ?? 10));
  return Math.min(100, Math.round((q / g) * 100));
}

export function computeClassProgress(
  doneTasks: number | undefined,
  totalTasks: number | undefined,
  progressPct?: number,
): number {
  if (typeof progressPct === 'number' && Number.isFinite(progressPct)) {
    return Math.max(0, Math.min(100, Math.round(progressPct)));
  }
  const total = Math.max(0, Number(totalTasks ?? 0));
  const done = Math.max(0, Number(doneTasks ?? 0));
  if (!total) return 0;
  return Math.max(0, Math.min(100, Math.round((done / total) * 100)));
}

export interface UpcomingTestItem {
  id: string;
  kind: 'scheduled' | 'timed-exam' | 'milestone';
  title: string;
  scheduleLabel: string;
  metaLabel: string;
  tone: DeadlineTone;
  assignmentId?: number;
  attemptId?: number | null;
  state?: string;
}

export function buildUpcomingTests<
  T extends {
    id: number;
    title: string;
    state?: string;
    mode?: string;
    open_at?: number | null;
    close_at?: number | null;
    duration_min?: number | null;
    attempt_id?: number | null;
  },
>(
  assignments: T[],
  examCountdown: { year: number; days: number },
  nowMs = Date.now(),
  formatDateTime: (ms: number) => string = (ms) =>
    new Date(ms).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }),
): UpcomingTestItem[] {
  const items: UpcomingTestItem[] = [];

  const scheduled = assignments
    .filter((a) => a.state === 'upcoming')
    .sort((a, b) => (a.open_at ?? Infinity) - (b.open_at ?? Infinity));

  for (const a of scheduled) {
    items.push({
      id: `upcoming-${a.id}`,
      kind: 'scheduled',
      title: a.title,
      scheduleLabel: a.open_at ? `Mở ${formatDateTime(a.open_at)}` : 'Sắp mở',
      metaLabel: a.mode === 'exam' ? `Kiểm tra ${a.duration_min || 45} phút` : 'Bài tập lớp',
      tone: 'info',
      assignmentId: a.id,
      attemptId: a.attempt_id,
      state: a.state,
    });
  }

  const timedOpen = assignments
    .filter((a) => (a.state === 'open' || a.state === 'doing') && a.mode === 'exam')
    .sort((a, b) => (a.close_at ?? Infinity) - (b.close_at ?? Infinity));

  for (const a of timedOpen) {
    const deadline = a.close_at
      ? formatDeadlineInfo(a.close_at, nowMs, formatDateTime)
      : { label: 'Đang mở', tone: 'info' as DeadlineTone };
    items.push({
      id: `exam-${a.id}`,
      kind: 'timed-exam',
      title: a.title,
      scheduleLabel: deadline.label,
      metaLabel: `Đề thi ${a.duration_min || 45} phút`,
      tone: deadline.tone,
      assignmentId: a.id,
      attemptId: a.attempt_id,
      state: a.state,
    });
  }

  items.push({
    id: `thpt-${examCountdown.year}`,
    kind: 'milestone',
    title: `Kỳ thi Tốt nghiệp THPT ${examCountdown.year}`,
    scheduleLabel: `Còn ${examCountdown.days} ngày`,
    metaLabel: 'Cấu trúc chuẩn 2025 · 90 phút',
    tone: 'info',
  });

  return items;
}

export function computeWeeklyTotal(week: { day: string; questions: number }[] | undefined): number {
  if (!Array.isArray(week)) return 0;
  return week.reduce((sum, d) => sum + Math.max(0, Number(d?.questions ?? 0)), 0);
}

export interface WeekCalendarDay {
  dayKey: string;
  weekdayLabel: string;
  dayNum: number;
  dateLabel: string;
  active: boolean;
  isToday: boolean;
  isFuture: boolean;
}

export interface WeeklyCalendarModel {
  days: WeekCalendarDay[];
  activeDaysCount: number;
  summaryText: string;
}

const VN_OFFSET_MS = 7 * 3_600_000;
const WEEKDAY_LABELS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

function formatVnDayKey(vnDate: Date): string {
  const y = vnDate.getUTCFullYear();
  const m = String(vnDate.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vnDate.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Builds the Mon -> Sun calendar strip for the current week in Vietnam time (UTC+7),
 * highlighting real active learning days (questions > 0) for streak calendar integration.
 */
export function buildWeeklyCalendar(
  activityRows: { day: string; questions?: number }[] | undefined,
  nowMs = Date.now(),
): WeeklyCalendarModel {
  const activeSet = new Set<string>();
  for (const row of activityRows ?? []) {
    if (row?.day && Number(row.questions ?? 0) > 0) {
      activeSet.add(String(row.day));
    }
  }

  const vnNow = new Date(nowMs + VN_OFFSET_MS);
  const todayKey = formatVnDayKey(vnNow);
  // getUTCDay(): 0 = Sun, 1 = Mon ... 6 = Sat -> offset from Monday (0..6)
  const mondayOffset = (vnNow.getUTCDay() + 6) % 7;
  const mondayStartMs =
    Date.UTC(vnNow.getUTCFullYear(), vnNow.getUTCMonth(), vnNow.getUTCDate()) - mondayOffset * 86_400_000;

  const days: WeekCalendarDay[] = [];
  let activeDaysCount = 0;

  for (let i = 0; i < 7; i++) {
    const d = new Date(mondayStartMs + i * 86_400_000);
    const key = formatVnDayKey(d);
    const active = activeSet.has(key);
    if (active) activeDaysCount++;
    const dayNum = d.getUTCDate();
    const monthNum = d.getUTCMonth() + 1;
    days.push({
      dayKey: key,
      weekdayLabel: WEEKDAY_LABELS[i],
      dayNum,
      dateLabel: `${String(dayNum).padStart(2, '0')}/${String(monthNum).padStart(2, '0')}`,
      active,
      isToday: key === todayKey,
      isFuture: key > todayKey,
    });
  }

  const summaryText =
    activeDaysCount === 0
      ? 'Chưa có hoạt động trong tuần.'
      : `Đã học ${activeDaysCount}/7 ngày trong tuần này.`;

  return { days, activeDaysCount, summaryText };
}

export interface HomeRecommendation {
  kind: 'practice-in-progress' | 'class-assignment' | 'continue-topic' | 'weak-topic' | 'start-topic' | 'mock-exam';
  kicker: string;
  title: string;
  meta: string;
  ctaLabel: string;
  href?: string;
  attemptId?: number;
  assignmentId?: number;
  topicCode?: string;
}

export function selectHomeRecommendation(params: {
  practiceInProgress?: { id: number; title?: string } | null;
  openAssignments: {
    id: number;
    title: string;
    state?: string;
    close_at?: number | null;
    duration_min?: number | null;
    attempt_id?: number | null;
  }[];
  lastStudiedTopic?: { code: string; name: string; grade: number } | null;
  weakTopics: { code: string; name: string; pct: number; n: number }[];
  starterTopic?: { code: string; name: string; grade: number; formCount?: number } | null;
  nowMs?: number;
  formatDateTime?: (ms: number) => string;
}): HomeRecommendation {
  const {
    practiceInProgress,
    openAssignments,
    lastStudiedTopic,
    weakTopics,
    starterTopic,
    nowMs = Date.now(),
    formatDateTime,
  } = params;

  if (practiceInProgress?.id) {
    return {
      kind: 'practice-in-progress',
      kicker: 'Đang làm dở',
      title: practiceInProgress.title || 'Bài luyện tập đang mở',
      meta: 'Tiếp tục hoàn thành bài làm để lưu kết quả vào lịch sử.',
      ctaLabel: 'Làm tiếp',
      attemptId: practiceInProgress.id,
      href: `#/thi/${practiceInProgress.id}`,
    };
  }

  if (openAssignments.length > 0) {
    const first = openAssignments[0];
    const deadline = first.close_at
      ? formatDeadlineInfo(first.close_at, nowMs, formatDateTime).label
      : 'Đang mở';
    const meta = first.duration_min ? `${deadline} · ${first.duration_min} phút` : deadline;
    return {
      kind: 'class-assignment',
      kicker: 'Ưu tiên · Bài tập trên lớp',
      title: first.title,
      meta,
      ctaLabel: first.state === 'doing' ? 'Làm tiếp bài' : 'Vào làm ngay',
      assignmentId: first.id,
      attemptId: first.attempt_id ?? undefined,
    };
  }

  if (lastStudiedTopic) {
    return {
      kind: 'continue-topic',
      kicker: `Tiếp tục chuyên đề · Lớp ${lastStudiedTopic.grade}`,
      title: lastStudiedTopic.name,
      meta: 'Quay lại bài học gần nhất để hoàn tất lý thuyết và bài tập.',
      ctaLabel: 'Học tiếp',
      topicCode: lastStudiedTopic.code,
      href: `#/chuyen-de?chuyen-de=${encodeURIComponent(lastStudiedTopic.code)}`,
    };
  }

  if (weakTopics.length > 0) {
    const weakest = [...weakTopics].sort((a, b) => a.pct - b.pct)[0];
    return {
      kind: 'weak-topic',
      kicker: 'Gợi ý củng cố',
      title: weakest.name,
      meta: `Độ nắm vững hiện tại ${weakest.pct}% (${weakest.n} câu) — nên ôn lại trọng tâm.`,
      ctaLabel: 'Củng cố ngay',
      topicCode: weakest.code,
      href: `#/chuyen-de?chuyen-de=${encodeURIComponent(weakest.code)}`,
    };
  }

  if (starterTopic) {
    return {
      kind: 'start-topic',
      kicker: `Lộ trình gợi ý · Lớp ${starterTopic.grade}`,
      title: starterTopic.name,
      meta:
        starterTopic.formCount && starterTopic.formCount > 0
          ? `${starterTopic.formCount} dạng bài trọng tâm kèm ví dụ và bài luyện tập.`
          : 'Bắt đầu hệ thống kiến thức trọng tâm và luyện từng dạng bài.',
      ctaLabel: 'Bắt đầu học',
      topicCode: starterTopic.code,
      href: `#/chuyen-de?chuyen-de=${encodeURIComponent(starterTopic.code)}`,
    };
  }

  return {
    kind: 'mock-exam',
    kicker: 'Gợi ý luyện đề',
    title: 'Đề thi thử Toán THPT chuẩn 2025',
    meta: 'Làm đề chuẩn 90 phút để đánh giá năng lực tổng thể.',
    ctaLabel: 'Vào kho đề',
    href: '#/luyen-tap',
  };
}
