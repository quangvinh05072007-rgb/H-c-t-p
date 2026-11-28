export type TopicMasteryCell = {
  code: string;
  grade: number;
  name: string;
  n: number;
  value: number | null;
  band: 'weak' | 'ok' | 'strong' | null;
};

export type TopicMasterySummary = {
  total: number;
  strong: number;
  ok: number;
  weak: number;
  unassessed: number;
};

export function summarizeTopicMastery(
  topics: TopicMasteryCell[],
  grade?: number | 'all',
): TopicMasterySummary {
  const list =
    grade && grade !== 'all' ? topics.filter((t) => t.grade === grade) : topics;
  let strong = 0;
  let ok = 0;
  let weak = 0;
  let unassessed = 0;
  for (const t of list) {
    if (t.band === 'strong') strong++;
    else if (t.band === 'ok') ok++;
    else if (t.band === 'weak') weak++;
    else unassessed++;
  }
  return { total: list.length, strong, ok, weak, unassessed };
}

export function computeTargetProgress(
  currentScore: number | null,
  target: number | null,
): { pct: number; gap: number | null; reached: boolean } {
  if (!target || target <= 0) {
    return { pct: 0, gap: null, reached: false };
  }
  if (currentScore === null || Number.isNaN(currentScore)) {
    return { pct: 0, gap: null, reached: false };
  }
  const pct = Math.max(0, Math.min(100, Math.round((currentScore / target) * 100)));
  const gap = Math.round((currentScore - target) * 10) / 10;
  return { pct, gap, reached: currentScore >= target };
}

export function clampTooltipPercent(xPx: number, widthPx: number): number {
  if (widthPx <= 0) return 50;
  const raw = (xPx / widthPx) * 100;
  return Math.max(14, Math.min(86, Math.round(raw * 10) / 10));
}

export type ScoreTrendSummary = {
  delta: number | null;
  direction: 'up' | 'down' | 'flat' | null;
  first: number | null;
  latest: number | null;
};

export function computeScoreTrend(points: { score10: number }[]): ScoreTrendSummary {
  if (points.length === 0) {
    return { delta: null, direction: null, first: null, latest: null };
  }
  const first = points[0].score10;
  const latest = points[points.length - 1].score10;
  if (points.length < 2) {
    return { delta: null, direction: null, first, latest };
  }
  const delta = Math.round((latest - first) * 100) / 100;
  const direction = delta >= 0.25 ? 'up' : delta <= -0.25 ? 'down' : 'flat';
  return { delta, direction, first, latest };
}

export function computeOverallMasteryPct(topics: TopicMasteryCell[]): number | null {
  const assessed = topics.filter((t) => t.value !== null);
  if (!assessed.length) return null;
  const sum = assessed.reduce((acc, t) => acc + (t.value ?? 0), 0);
  return Math.round((sum / assessed.length) * 100);
}

export type ScoreModeGroup = 'all' | 'mock' | 'assigned' | 'practice';

export interface ScoreModeSummary {
  key: 'mock' | 'assigned' | 'practice';
  label: string;
  count: number;
  avg10: number | null;
  best: number | null;
}

export function scoreModeGroupOf(type: string): 'mock' | 'assigned' | 'practice' {
  if (type === 'mock') return 'mock';
  if (type === 'assignment' || type === 'timed') return 'assigned';
  return 'practice';
}

export function filterScoresByMode<T extends { type: string }>(
  items: T[],
  mode: ScoreModeGroup,
): T[] {
  if (mode === 'all') return items;
  return items.filter((item) => scoreModeGroupOf(item.type) === mode);
}

export function summarizeScoresByMode(
  scores: { type: string; score10: number }[],
): ScoreModeSummary[] {
  const groups: { key: 'mock' | 'assigned' | 'practice'; label: string }[] = [
    { key: 'mock', label: 'Thi thử THPT' },
    { key: 'assigned', label: 'Bài giao & Thi thật' },
    { key: 'practice', label: 'Tự luyện' },
  ];
  return groups.map(({ key, label }) => {
    const list = scores.filter((s) => scoreModeGroupOf(s.type) === key);
    if (!list.length) return { key, label, count: 0, avg10: null, best: null };
    const sum = list.reduce((acc, s) => acc + s.score10, 0);
    return {
      key,
      label,
      count: list.length,
      avg10: Math.round((sum / list.length) * 100) / 100,
      best: Math.max(...list.map((s) => s.score10)),
    };
  });
}


