/**
 * Mô hình năng lực & độ tin cậy minh chứng thống nhất giữa Tự học và Kết quả.
 * Khớp ngưỡng MIN_EVIDENCE = 5 và phân ngưỡng 50% / 75% trong shared/progress.mjs.
 */

export const MIN_EVIDENCE = 5;
export const HIGH_CONFIDENCE_EVIDENCE = 15;

export type MasteryBand = 'mastered' | 'learning' | 'weak' | 'insufficient' | 'unattempted';
export type EvidenceConfidence = 'none' | 'low' | 'medium' | 'high';

export interface MasteryAssessment {
  pct: number | null;
  n: number;
  band: MasteryBand;
  label: string;
  confidence: EvidenceConfidence;
  confidenceLabel: string;
  evidenceText: string;
  isReliable: boolean;
}

export function classifyEvidenceConfidence(n: number): {
  level: EvidenceConfidence;
  label: string;
  shortLabel: string;
  isReliable: boolean;
} {
  const count = Math.max(0, Math.floor(Number(n) || 0));
  if (count === 0) {
    return { level: 'none', label: 'Chưa có dữ liệu', shortLabel: 'Chưa có', isReliable: false };
  }
  if (count < MIN_EVIDENCE) {
    return {
      level: 'low',
      label: `Chưa đủ minh chứng (${count}/${MIN_EVIDENCE} câu)`,
      shortLabel: 'Ít dữ liệu',
      isReliable: false,
    };
  }
  if (count < HIGH_CONFIDENCE_EVIDENCE) {
    return {
      level: 'medium',
      label: `Độ tin cậy trung bình (${count} câu)`,
      shortLabel: 'Tin cậy TB',
      isReliable: true,
    };
  }
  return {
    level: 'high',
    label: `Độ tin cậy cao (${count} câu)`,
    shortLabel: 'Tin cậy cao',
    isReliable: true,
  };
}

/**
 * Chuẩn hóa hiển thị năng lực từ tỉ lệ (0..1 hoặc null) và số câu minh chứng (n).
 * Luôn nhất quán giữa Tự học và Kết quả:
 * - >= 75%: Thành thạo (mastered)
 * - 50%..74%: Đang tiến bộ (learning)
 * - < 50%: Cần củng cố (weak)
 * - n < 5: hiển thị cảnh báo độ tin cậy thấp, không gắn nhãn "Thành thạo" sớm.
 */
export function assessMastery(value: number | null | undefined, n: number = 0): MasteryAssessment {
  const count = Math.max(0, Math.floor(Number(n) || 0));
  const conf = classifyEvidenceConfidence(count);
  const rawPct =
    value === null || value === undefined || Number.isNaN(Number(value))
      ? null
      : Math.max(0, Math.min(100, Math.round(Number(value) * 100)));

  if (count === 0 && rawPct === null) {
    return {
      pct: null,
      n: 0,
      band: 'unattempted',
      label: 'Chưa học',
      confidence: 'none',
      confidenceLabel: conf.label,
      evidenceText: '0 câu',
      isReliable: false,
    };
  }

  if (count > 0 && count < MIN_EVIDENCE) {
    return {
      pct: rawPct,
      n: count,
      band: rawPct !== null && rawPct < 50 ? 'weak' : 'insufficient',
      label: rawPct !== null && rawPct < 50 ? 'Cần củng cố' : 'Mới bắt đầu',
      confidence: 'low',
      confidenceLabel: conf.label,
      evidenceText: `${count}/${MIN_EVIDENCE} câu`,
      isReliable: false,
    };
  }

  if (rawPct === null) {
    return {
      pct: null,
      n: count,
      band: 'insufficient',
      label: 'Chưa đủ dữ liệu',
      confidence: conf.level,
      confidenceLabel: conf.label,
      evidenceText: `${count} câu`,
      isReliable: false,
    };
  }

  if (rawPct >= 75) {
    return {
      pct: rawPct,
      n: count,
      band: 'mastered',
      label: 'Thành thạo',
      confidence: conf.level,
      confidenceLabel: conf.label,
      evidenceText: `${count} câu`,
      isReliable: conf.isReliable,
    };
  }

  if (rawPct >= 50) {
    return {
      pct: rawPct,
      n: count,
      band: 'learning',
      label: 'Đang tiến bộ',
      confidence: conf.level,
      confidenceLabel: conf.label,
      evidenceText: `${count} câu`,
      isReliable: conf.isReliable,
    };
  }

  return {
    pct: rawPct,
    n: count,
    band: 'weak',
    label: 'Cần củng cố',
    confidence: conf.level,
    confidenceLabel: conf.label,
    evidenceText: `${count} câu`,
    isReliable: conf.isReliable,
  };
}

export interface HubTopicInput {
  code: string;
  name: string;
  grade: number;
  masteryValue: number | null;
  n: number;
  questionCount: number;
}

export interface SmartRecommendation {
  kind: 'review' | 'weak_topic' | 'continue_topic' | 'start_topic';
  code?: string;
  title: string;
  subtitle: string;
  reason: string;
  priorityScore: number;
  pct: number | null;
  n: number;
}

export interface TodayMission {
  kind: 'review' | 'weak_topic' | 'daily_goal' | 'completed';
  title: string;
  detail: string;
  ctaLabel: string;
  topicCode?: string;
  todayQuestions: number;
  dailyGoal: number;
  progressPct: number;
  reviewDue: number;
}

/**
 * Tạo kế hoạch nhiệm vụ hôm nay và tối đa 3 đề xuất thông minh chỉ từ dữ liệu thực tế:
 * Ưu tiên 1: Câu đến hạn ôn giãn cách (reviewDue > 0)
 * Ưu tiên 2: Chuyên đề yếu nhất (< 50%, ưu tiên có nhiều minh chứng)
 * Ưu tiên 3: Chuyên đề đang tiến bộ (50%–74%) hoặc chưa học ở khối lớp hiện tại.
 */
export function buildSmartLearningPlan(input: {
  topics: HubTopicInput[];
  selectedGrade: number;
  reviewDue: number;
  todayQuestions: number;
  dailyGoal: number;
  lastStudiedCode?: string | null;
}): {
  mission: TodayMission;
  recommendations: SmartRecommendation[];
} {
  const dailyGoal = Math.max(1, input.dailyGoal || 10);
  const todayQuestions = Math.max(0, input.todayQuestions || 0);
  const reviewDue = Math.max(0, input.reviewDue || 0);
  const progressPct = Math.min(100, Math.round((todayQuestions / dailyGoal) * 100));

  const assessedTopics = input.topics.map((t) => ({
    ...t,
    assessment: assessMastery(t.masteryValue, t.n),
  }));

  // Ưu tiên chuyên đề yếu (< 50%), sau đó đang tiến bộ (50–74%), ưu tiên đúng khối lớp
  const weakTopics = assessedTopics
    .filter((t) => t.assessment.pct !== null && t.assessment.pct < 50)
    .sort((a, b) => {
      const gradeDiff = (b.grade === input.selectedGrade ? 1 : 0) - (a.grade === input.selectedGrade ? 1 : 0);
      if (gradeDiff !== 0) return gradeDiff;
      return (a.assessment.pct ?? 0) - (b.assessment.pct ?? 0) || b.n - a.n;
    });

  const learningTopics = assessedTopics
    .filter((t) => t.assessment.pct !== null && t.assessment.pct >= 50 && t.assessment.pct < 75)
    .sort((a, b) => {
      const gradeDiff = (b.grade === input.selectedGrade ? 1 : 0) - (a.grade === input.selectedGrade ? 1 : 0);
      if (gradeDiff !== 0) return gradeDiff;
      return (a.assessment.pct ?? 0) - (b.assessment.pct ?? 0);
    });

  const unattemptedInGrade = assessedTopics.filter(
    (t) => t.grade === input.selectedGrade && t.assessment.pct === null,
  );

  // 1. Nhiệm vụ hôm nay
  let mission: TodayMission;
  if (reviewDue > 0) {
    mission = {
      kind: 'review',
      title: `Ôn ${reviewDue} câu đến hạn hôm nay`,
      detail: 'Ôn lại đúng lịch lặp lại giãn cách giúp khóa chặt kiến thức vừa sai.',
      ctaLabel: `Ôn ${Math.min(10, reviewDue)} câu ngay`,
      todayQuestions,
      dailyGoal,
      progressPct,
      reviewDue,
    };
  } else if (weakTopics[0]) {
    const w = weakTopics[0];
    mission = {
      kind: 'weak_topic',
      title: `Củng cố: ${w.name}`,
      detail: `Đang đạt ${w.assessment.pct}% (${w.n} câu) — xem nhanh lý thuyết và làm 5–8 câu để cải thiện.`,
      ctaLabel: 'Mở chuyên đề này',
      topicCode: w.code,
      todayQuestions,
      dailyGoal,
      progressPct,
      reviewDue,
    };
  } else if (todayQuestions >= dailyGoal) {
    mission = {
      kind: 'completed',
      title: `Đã hoàn thành mục tiêu ${todayQuestions}/${dailyGoal} câu hôm nay`,
      detail: learningTopics[0]
        ? `Gợi ý nâng cao thêm ở "${learningTopics[0].name}" (${learningTopics[0].assessment.pct}%).`
        : 'Duy trì nhịp học đều đặn hoặc chuyển sang luyện đề tổng hợp.',
      ctaLabel: learningTopics[0] ? 'Học tiếp chuyên đề gợi ý' : 'Mở bài mới',
      topicCode: learningTopics[0]?.code ?? unattemptedInGrade[0]?.code,
      todayQuestions,
      dailyGoal,
      progressPct,
      reviewDue,
    };
  } else {
    const remaining = Math.max(1, dailyGoal - todayQuestions);
    const nextTopic = learningTopics[0] ?? unattemptedInGrade[0] ?? assessedTopics[0];
    mission = {
      kind: 'daily_goal',
      title: `Làm thêm ${remaining} câu để đạt mục tiêu hôm nay`,
      detail: nextTopic
        ? `Bắt đầu từ "${nextTopic.name}" (Lớp ${nextTopic.grade}).`
        : 'Chọn một chuyên đề bên dưới để bắt đầu phiên tự học.',
      ctaLabel: nextTopic ? 'Bắt đầu học' : 'Chọn chuyên đề',
      topicCode: nextTopic?.code,
      todayQuestions,
      dailyGoal,
      progressPct,
      reviewDue,
    };
  }

  // 2. Đề xuất thông minh (tối đa 3 mục không trùng lặp)
  const recommendations: SmartRecommendation[] = [];
  const usedCodes = new Set<string>();

  if (reviewDue > 0) {
    recommendations.push({
      kind: 'review',
      title: `Ôn tập giãn cách (${reviewDue} câu)`,
      subtitle: 'Ưu tiên cao nhất',
      reason: 'Các câu từng làm sai đã đến chu kỳ nhắc lại hôm nay.',
      priorityScore: 100,
      pct: null,
      n: reviewDue,
    });
  }

  for (const w of weakTopics) {
    if (recommendations.length >= 3) break;
    if (usedCodes.has(w.code)) continue;
    usedCodes.add(w.code);
    recommendations.push({
      kind: 'weak_topic',
      code: w.code,
      title: w.name,
      subtitle: `Lớp ${w.grade} · ${w.assessment.pct}% (${w.n} câu)`,
      reason: w.assessment.isReliable
        ? 'Chuyên đề yếu cần ưu tiên củng cố.'
        : 'Tỉ lệ đúng còn thấp — cần thêm minh chứng.',
      priorityScore: 80 - (w.assessment.pct ?? 0),
      pct: w.assessment.pct,
      n: w.n,
    });
  }

  for (const l of learningTopics) {
    if (recommendations.length >= 3) break;
    if (usedCodes.has(l.code)) continue;
    usedCodes.add(l.code);
    recommendations.push({
      kind: 'continue_topic',
      code: l.code,
      title: l.name,
      subtitle: `Lớp ${l.grade} · ${l.assessment.pct}% (${l.n} câu)`,
      reason: 'Sắp đạt ngưỡng thành thạo 75% — luyện thêm để vững.',
      priorityScore: 55,
      pct: l.assessment.pct,
      n: l.n,
    });
  }

  for (const u of unattemptedInGrade) {
    if (recommendations.length >= 3) break;
    if (usedCodes.has(u.code)) continue;
    usedCodes.add(u.code);
    recommendations.push({
      kind: 'start_topic',
      code: u.code,
      title: u.name,
      subtitle: `Lớp ${u.grade} · ${u.questionCount > 0 ? `${u.questionCount} câu` : 'Chưa học'}`,
      reason: 'Chuyên đề mới trong chương trình lớp đang học.',
      priorityScore: 30,
      pct: null,
      n: 0,
    });
  }

  return { mission, recommendations };
}
