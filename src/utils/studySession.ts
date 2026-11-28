/**
 * Lưu tiến độ phiên tự học 4 bước cho từng chuyên đề theo tài khoản học sinh:
 * Kiến thức -> Ví dụ -> Luyện tập -> Kiểm chứng.
 */

export type StudyStep = 'knowledge' | 'examples' | 'practice' | 'verify';

export const STUDY_STEPS: { id: StudyStep; index: number; label: string; shortLabel: string }[] = [
  { id: 'knowledge', index: 1, label: 'Kiến thức', shortLabel: 'Kiến thức' },
  { id: 'examples', index: 2, label: 'Ví dụ', shortLabel: 'Ví dụ' },
  { id: 'practice', index: 3, label: 'Luyện tập', shortLabel: 'Luyện tập' },
  { id: 'verify', index: 4, label: 'Kiểm chứng', shortLabel: 'Kiểm chứng' },
];

export interface VerifySummary {
  correct: number;
  total: number;
  passed: boolean;
  at: number;
}

export interface TopicStudySession {
  topicCode: string;
  currentStep: StudyStep;
  completedSteps: StudyStep[];
  verifyResult: VerifySummary | null;
  updatedAt: number;
}

const SESSION_PREFIX = 'smartexam_study_session_v1_';

function isValidStep(v: unknown): v is StudyStep {
  return v === 'knowledge' || v === 'examples' || v === 'practice' || v === 'verify';
}

export function createDefaultSession(topicCode: string, nowMs: number = Date.now()): TopicStudySession {
  return {
    topicCode,
    currentStep: 'knowledge',
    completedSteps: [],
    verifyResult: null,
    updatedAt: nowMs,
  };
}

export function markStepCompleted(
  session: TopicStudySession,
  step: StudyStep,
  nowMs: number = Date.now(),
): TopicStudySession {
  const set = new Set<StudyStep>(session.completedSteps);
  set.add(step);
  const ordered = STUDY_STEPS.map((s) => s.id).filter((id) => set.has(id));
  return {
    ...session,
    completedSteps: ordered,
    updatedAt: nowMs,
  };
}

export function computeSessionProgressPct(session: TopicStudySession | null | undefined): number {
  if (!session || !Array.isArray(session.completedSteps)) return 0;
  const unique = new Set(session.completedSteps.filter(isValidStep));
  return Math.round((unique.size / STUDY_STEPS.length) * 100);
}

export function getNextStep(step: StudyStep): StudyStep | null {
  const idx = STUDY_STEPS.findIndex((s) => s.id === step);
  if (idx < 0 || idx >= STUDY_STEPS.length - 1) return null;
  return STUDY_STEPS[idx + 1].id;
}

export function stepLabel(step: StudyStep): string {
  return STUDY_STEPS.find((s) => s.id === step)?.label ?? 'Kiến thức';
}

export function readStudySession(
  userId: number | string | undefined,
  topicCode: string,
): TopicStudySession {
  if (typeof window === 'undefined') return createDefaultSession(topicCode);
  try {
    const raw = window.localStorage.getItem(`${SESSION_PREFIX}${userId ?? 'anon'}_${topicCode}`);
    if (!raw) return createDefaultSession(topicCode);
    const parsed = JSON.parse(raw);
    const currentStep: StudyStep = isValidStep(parsed?.currentStep) ? parsed.currentStep : 'knowledge';
    const completedSteps: StudyStep[] = Array.isArray(parsed?.completedSteps)
      ? parsed.completedSteps.filter(isValidStep)
      : [];
    const verifyResult: VerifySummary | null =
      parsed?.verifyResult &&
      typeof parsed.verifyResult.correct === 'number' &&
      typeof parsed.verifyResult.total === 'number'
        ? {
            correct: parsed.verifyResult.correct,
            total: parsed.verifyResult.total,
            passed: Boolean(parsed.verifyResult.passed),
            at: Number(parsed.verifyResult.at) || Date.now(),
          }
        : null;
    return {
      topicCode,
      currentStep,
      completedSteps: STUDY_STEPS.map((s) => s.id).filter((id) => completedSteps.includes(id)),
      verifyResult,
      updatedAt: Number(parsed?.updatedAt) || Date.now(),
    };
  } catch {
    return createDefaultSession(topicCode);
  }
}

export function saveStudySession(
  userId: number | string | undefined,
  session: TopicStudySession,
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${SESSION_PREFIX}${userId ?? 'anon'}_${session.topicCode}`,
      JSON.stringify(session),
    );
  } catch {
    // ignore storage quota failures
  }
}
