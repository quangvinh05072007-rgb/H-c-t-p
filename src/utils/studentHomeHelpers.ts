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
