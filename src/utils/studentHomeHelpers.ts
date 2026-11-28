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
    const deadline = a.close_at ? formatDeadlineInfo(a.close_at, nowMs, formatDateTime) : { label: 'Đang mở', tone: 'info' as DeadlineTone };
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

