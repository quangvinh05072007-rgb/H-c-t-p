export type AssignmentFilter = 'all' | 'open' | 'upcoming' | 'closed';
export function assignmentState(a: { open_at: number; close_at: number }, now: number): Exclude<AssignmentFilter, 'all'> {
  return a.close_at < now ? 'closed' : a.open_at > now ? 'upcoming' : 'open';
}
export function assignmentAudience(a: { submitted?: number; students?: number; target?: number[] | null }) {
  const targeted = Array.isArray(a.target);
  const students = targeted ? new Set(a.target).size : Math.max(0, Number(a.students ?? 0));
  const submitted = Math.max(0, Number(a.submitted ?? 0));
  const percent = students > 0 ? Math.min(100, Math.max(0, Math.round(submitted / students * 100))) : 0;
  return { targeted, students, submitted, percent };
}
