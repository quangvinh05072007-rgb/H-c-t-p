import { assessMastery, MasteryAssessment } from './masteryModel';
import { computeSessionProgressPct, StudyStep, TopicStudySession } from './studySession';
import { matchesViSearch } from './vietnameseSearch';

export type StrandCode = 'DS' | 'HH' | 'TK';
export type TopicStatusFilter = 'all' | 'weak' | 'learning' | 'mastered' | 'unattempted';

export interface TopicCatalogItem {
  code: string;
  grade: number;
  name: string;
  strand?: string;
  forms?: { code: string; name: string }[];
}

export interface TopicNodeData {
  code: string;
  questionCount: number;
  mastery: number | null;
  n?: number;
  status: string;
  lastAt: number | null;
}

export interface TopicCardModel {
  code: string;
  grade: number;
  name: string;
  strand: StrandCode;
  strandLabel: string;
  formCount: number;
  formNames: string[];
  questionCount: number;
  assessment: MasteryAssessment;
  statusKey: 'mastered' | 'learning' | 'weak' | 'unattempted';
  sessionPct: number;
  currentStep: StudyStep;
  hasActiveSession: boolean;
}

export interface StrandGroup {
  code: StrandCode;
  label: string;
  topics: TopicCardModel[];
  masteredCount: number;
}

export interface GradeProgressSummary {
  grade: number;
  totalTopics: number;
  masteredTopics: number;
  learningTopics: number;
  weakTopics: number;
  unattemptedTopics: number;
  totalForms: number;
  overallPct: number;
}

export interface SmartFocusItem {
  kind: 'practice-in-progress' | 'continue-topic' | 'recommended-weak' | 'recommended-next';
  kicker: string;
  title: string;
  meta: string;
  ctaLabel: string;
  topicCode?: string;
  resumeStep?: boolean;
  attemptId?: number;
}

export const STRAND_ORDER: StrandCode[] = ['DS', 'HH', 'TK'];

export const STRAND_LABELS: Record<StrandCode, string> = {
  DS: 'Đại số & Giải tích',
  HH: 'Hình học & Đo lường',
  TK: 'Xác suất & Thống kê',
};

const GEOMETRY_CODES = new Set([
  'T10.HTL',
  'T10.VECTO',
  'T10.TOADOOXY',
  'T11.SONGSONG',
  'T11.VUONGGOC',
  'T12.VECTOKG',
  'T12.OXYZ',
]);

const STATS_CODES = new Set([
  'T10.THONGKE',
  'T10.TOHOP',
  'T11.GHEPNHOM',
  'T11.XACSUAT',
  'T12.PHANTAN',
  'T12.XSDK',
]);

const STEP_LABELS: Record<StudyStep, string> = {
  knowledge: 'Kiến thức trọng tâm',
  examples: 'Ví dụ minh họa',
  practice: 'Luyện tập dạng bài',
  verify: 'Kiểm chứng kiến thức',
};

export function resolveTopicStrand(code: string, explicitStrand?: string): StrandCode {
  if (explicitStrand === 'DS' || explicitStrand === 'HH' || explicitStrand === 'TK') {
    return explicitStrand;
  }
  if (GEOMETRY_CODES.has(code)) return 'HH';
  if (STATS_CODES.has(code)) return 'TK';
  return 'DS';
}

export function getStudyStepLabel(step: StudyStep): string {
  return STEP_LABELS[step] ?? 'Lý thuyết trọng tâm';
}

export function buildTopicCardModels(params: {
  topics: TopicCatalogItem[];
  strandsMeta?: Record<string, string>;
  masteryByCode: Record<string, { value?: number | null; n?: number } | undefined>;
  nodeByCode: Record<string, TopicNodeData | undefined>;
  readSession: (code: string) => TopicStudySession;
}): TopicCardModel[] {
  const { topics, strandsMeta, masteryByCode, nodeByCode, readSession } = params;

  return topics.map((t) => {
    const strand = resolveTopicStrand(t.code, t.strand);
    const strandLabel = strandsMeta?.[strand] ?? STRAND_LABELS[strand];
    const m = masteryByCode[t.code];
    const node = nodeByCode[t.code];
    const rawVal =
      m?.value !== undefined && m?.value !== null
        ? m.value
        : node?.mastery !== null && node?.mastery !== undefined
        ? node.mastery / 100
        : null;
    const n = Number(m?.n ?? node?.n ?? 0);
    const assessment = assessMastery(rawVal, n);
    const statusKey: TopicCardModel['statusKey'] =
      assessment.band === 'mastered'
        ? 'mastered'
        : assessment.band === 'weak'
        ? 'weak'
        : assessment.band === 'unattempted'
        ? 'unattempted'
        : 'learning';

    const session = readSession(t.code);
    const sessionPct = computeSessionProgressPct(session);

    return {
      code: t.code,
      grade: t.grade,
      name: t.name,
      strand,
      strandLabel,
      formCount: t.forms?.length ?? 0,
      formNames: (t.forms ?? []).map((f) => f.name),
      questionCount: node?.questionCount ?? 0,
      assessment,
      statusKey,
      sessionPct,
      currentStep: session.currentStep,
      hasActiveSession: sessionPct > 0 || session.completedSteps.length > 0,
    };
  });
}

export function summarizeGradeProgress(grade: number, gradeTopics: TopicCardModel[]): GradeProgressSummary {
  let masteredTopics = 0;
  let learningTopics = 0;
  let weakTopics = 0;
  let unattemptedTopics = 0;
  let totalForms = 0;
  let scoreSum = 0;

  for (const t of gradeTopics) {
    totalForms += t.formCount;
    if (t.statusKey === 'mastered') {
      masteredTopics++;
      scoreSum += t.assessment.pct ?? 100;
    } else if (t.statusKey === 'weak') {
      weakTopics++;
      scoreSum += t.assessment.pct ?? 0;
    } else if (t.statusKey === 'learning') {
      learningTopics++;
      scoreSum += t.assessment.pct ?? 0;
    } else {
      unattemptedTopics++;
      scoreSum += t.sessionPct > 0 ? Math.round(t.sessionPct * 0.4) : 0;
    }
  }

  const totalTopics = gradeTopics.length;
  const overallPct = totalTopics > 0 ? Math.min(100, Math.round(scoreSum / totalTopics)) : 0;

  return {
    grade,
    totalTopics,
    masteredTopics,
    learningTopics,
    weakTopics,
    unattemptedTopics,
    totalForms,
    overallPct,
  };
}

export function filterTopicCards(
  topics: TopicCardModel[],
  filters: {
    strand: 'all' | StrandCode;
    status: TopicStatusFilter;
    query: string;
  },
): TopicCardModel[] {
  const q = filters.query.trim();
  return topics.filter((t) => {
    if (filters.strand !== 'all' && t.strand !== filters.strand) return false;
    if (filters.status !== 'all' && t.statusKey !== filters.status) return false;
    if (q) {
      return matchesViSearch([t.name, t.code, t.strandLabel, ...t.formNames], q);
    }
    return true;
  });
}

export function groupTopicsByStrand(topics: TopicCardModel[]): StrandGroup[] {
  const byStrand: Record<StrandCode, TopicCardModel[]> = {
    DS: [],
    HH: [],
    TK: [],
  };

  for (const t of topics) {
    byStrand[t.strand].push(t);
  }

  return STRAND_ORDER.filter((code) => byStrand[code].length > 0).map((code) => ({
    code,
    label: byStrand[code][0]?.strandLabel ?? STRAND_LABELS[code],
    topics: byStrand[code],
    masteredCount: byStrand[code].filter((t) => t.statusKey === 'mastered').length,
  }));
}

export function selectSmartFocusItem(params: {
  gradeTopics: TopicCardModel[];
  allTopics: TopicCardModel[];
  practiceInProgress?: { id: number; title?: string } | null;
  lastStudiedCode?: string | null;
}): SmartFocusItem | null {
  const { gradeTopics, allTopics, practiceInProgress, lastStudiedCode } = params;

  // 1. Active in-progress practice exam always has highest priority
  if (practiceInProgress?.id) {
    return {
      kind: 'practice-in-progress',
      kicker: 'Đang làm dở',
      title: practiceInProgress.title || 'Bài luyện tập chuyên đề',
      meta: 'Tiếp tục hoàn thành bài luyện đang mở để ghi nhận kết quả.',
      ctaLabel: 'Làm tiếp',
      attemptId: practiceInProgress.id,
    };
  }

  // 2. Continue recently studied topic (prefer matching selected grade, fallback to any grade if active session)
  if (lastStudiedCode) {
    const inGrade = gradeTopics.find((t) => t.code === lastStudiedCode);
    const recent = inGrade ?? allTopics.find((t) => t.code === lastStudiedCode);
    if (recent) {
      const stepText = getStudyStepLabel(recent.currentStep);
      const progressPart =
        recent.sessionPct > 0
          ? `Tiến độ phiên ${recent.sessionPct}%`
          : recent.assessment.pct !== null
          ? `Độ nắm vững ${recent.assessment.pct}%`
          : recent.formCount > 0
          ? `${recent.formCount} dạng bài trọng tâm`
          : 'Đang học dở';
      return {
        kind: 'continue-topic',
        kicker: `Tiếp tục học · Lớp ${recent.grade}`,
        title: recent.name,
        meta: `${stepText} · ${progressPart}`,
        ctaLabel: 'Học tiếp',
        topicCode: recent.code,
        resumeStep: true,
      };
    }
  }

  // 3. Weakest topic in selected grade (needs reinforcement)
  const weakSorted = gradeTopics
    .filter((t) => t.statusKey === 'weak')
    .sort((a, b) => (a.assessment.pct ?? 0) - (b.assessment.pct ?? 0));
  if (weakSorted.length > 0) {
    const target = weakSorted[0];
    return {
      kind: 'recommended-weak',
      kicker: 'Gợi ý củng cố',
      title: target.name,
      meta: `${target.strandLabel} · Độ nắm vững ${target.assessment.pct ?? 0}% (${target.assessment.evidenceText})`,
      ctaLabel: 'Củng cố ngay',
      topicCode: target.code,
      resumeStep: false,
    };
  }

  // 4. First learning or unattempted topic in selected grade
  const nextTopic =
    gradeTopics.find((t) => t.statusKey === 'learning') ??
    gradeTopics.find((t) => t.statusKey === 'unattempted') ??
    gradeTopics[0];
  if (nextTopic) {
    const metaParts = [nextTopic.strandLabel];
    if (nextTopic.formCount > 0) metaParts.push(`${nextTopic.formCount} dạng bài`);
    if (nextTopic.questionCount > 0) metaParts.push(`${nextTopic.questionCount} câu luyện tập`);
    return {
      kind: 'recommended-next',
      kicker: nextTopic.statusKey === 'learning' ? 'Đang tiến bộ' : 'Đề xuất bắt đầu',
      title: nextTopic.name,
      meta: metaParts.join(' · '),
      ctaLabel: nextTopic.statusKey === 'learning' ? 'Học tiếp' : 'Bắt đầu học',
      topicCode: nextTopic.code,
      resumeStep: nextTopic.hasActiveSession,
    };
  }

  return null;
}
