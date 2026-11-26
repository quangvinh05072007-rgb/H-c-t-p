export type LessonSectionLink = {
  id: string;
  label: string;
  count?: number;
};

export function buildLessonSections(opts: {
  hasGoals: boolean;
  formulaCount: number;
  formCount?: number;
  hasLab?: boolean;
  exampleCount: number;
  hasTipsOrTraps: boolean;
  trapCount: number;
  hasRelations: boolean;
}): LessonSectionLink[] {
  const sections: LessonSectionLink[] = [];
  if (opts.hasGoals) {
    sections.push({ id: 'sec-goals', label: 'Mục tiêu bài học' });
  }
  sections.push({
    id: 'sec-formulas',
    label: 'Kiến thức & công thức',
    count: opts.formulaCount > 0 ? opts.formulaCount : undefined,
  });
  if (opts.formCount && opts.formCount > 0) {
    sections.push({
      id: 'sec-forms',
      label: 'Dạng bài trọng tâm',
      count: opts.formCount,
    });
  }
  if (opts.hasLab) {
    sections.push({
      id: 'sec-lab',
      label: 'Mô phỏng đồ thị',
    });
  }
  if (opts.exampleCount > 0) {
    sections.push({
      id: 'sec-examples',
      label: 'Ví dụ minh họa',
      count: opts.exampleCount,
    });
  }
  if (opts.hasTipsOrTraps) {
    sections.push({
      id: 'sec-tips',
      label: 'Mẹo & bẫy sai',
      count: opts.trapCount > 0 ? opts.trapCount : undefined,
    });
  }
  if (opts.hasRelations) {
    sections.push({ id: 'sec-relations', label: 'Chuyên đề liên quan' });
  }
  return sections;
}

export function toggleRememberedIndex(current: number[], idx: number): number[] {
  if (idx < 0) return current;
  return current.includes(idx)
    ? current.filter((n) => n !== idx)
    : [...current, idx].sort((a, b) => a - b);
}

export function computeRememberedStats(
  remembered: number[],
  total: number,
): { count: number; total: number; pct: number } {
  if (total <= 0) return { count: 0, total: 0, pct: 0 };
  const valid = new Set(remembered.filter((n) => Number.isInteger(n) && n >= 0 && n < total));
  const count = valid.size;
  return { count, total, pct: Math.round((count / total) * 100) };
}

export function readRememberedFormulas(userId: number | string | undefined, topicCode: string): number[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`smartexam_remembered_${userId ?? 'anon'}_${topicCode}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((n) => Number.isInteger(n) && n >= 0) : [];
  } catch {
    return [];
  }
}

export function saveRememberedFormulas(
  userId: number | string | undefined,
  topicCode: string,
  indices: number[],
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `smartexam_remembered_${userId ?? 'anon'}_${topicCode}`,
      JSON.stringify(indices),
    );
  } catch {
    // ignore storage quota failures
  }
}
