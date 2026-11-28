import { TopicMasteryCell } from '../../utils/studentProfileHelpers';

export type ScorePoint = {
  id: number;
  at: number;
  score10: number;
  type: string;
  title: string;
};

export type HistoryRow = {
  id: number;
  title: string;
  type: string;
  className: string | null;
  at: number;
  score10: number | null;
  hidden: boolean;
  answersVisible?: boolean;
  questions: number;
};

export type FormMasteryRow = {
  form: string;
  topic: string;
  value: number;
  n: number;
  lastAt?: number | null;
};

export type WeekBucket = {
  from: string;
  to: string;
  questions: number;
  correct: number;
  accuracy: number | null;
  insufficientData: boolean;
};

export type InsightItem = {
  kind?: string;
  tone?: 'good' | 'warn' | 'bad' | 'info';
  title: string;
  body: string;
  action?: { label: string; href?: string; topic?: string } | null;
};

export type ProfileData = {
  summary: {
    done: number;
    avg10: number | null;
    best: number | null;
    streak: { current: number; longest: number; activeToday?: boolean };
    weeklyGoal?: {
      weekStart: string;
      weekEnd: string;
      target: number;
      done: number;
      remaining: number;
      activeDays: number;
      met: boolean;
    };
    totalAnswered?: number;
    evidenceCount?: number;
    reviewDue: number;
    appealsOpen: number;
  };
  target: number | null;
  forecast: { score: number; low: number; high: number; basis?: number } | null;
  trend?: {
    weeks: WeekBucket[];
    insufficientData: boolean;
    delta: number | null;
    direction: 'up' | 'down' | 'flat' | null;
  };
  scores: ScorePoint[];
  history: HistoryRow[];
  topics: (TopicMasteryCell & { strand?: string })[];
  formMastery?: FormMasteryRow[];
  errors: { type: string; label: string; n: number }[];
  insights?: InsightItem[];
};

export const TYPE_LABEL: Record<string, string> = {
  assignment: 'Bài giao',
  timed: 'Thi thật',
  practice: 'Tự luyện',
  mock: 'Thi thử THPT',
};
