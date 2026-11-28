import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Dumbbell,
  Eye,
  EyeOff,
  Lightbulb,
  Target,
} from 'lucide-react';
import { get, post } from '../../api';
import { TOPIC_CURRICULUM, TopicCurriculumEntry } from '../../data/topicCurriculum';
import { fmtDateTime, useApp, useAsync } from '../../ui/kit';
import { MathText } from '../../ui/MathText';
import { useCurriculum } from '../../ui/OutcomePicker';
import { Item, Review } from '../../ui/Question';
import {
  getStudyStatusMeta,
  splitFormulaParts,
  StudyStatusIcon,
} from '../../ui/selfstudy/TopicStudyHelpers';
import { TopicFormSummary, TopicPracticeView } from '../../ui/selfstudy/TopicPracticeView';
import { InteractiveMathLab } from '../../ui/selfstudy/InteractiveMathLab';
import { getLabsForTopic } from '../../utils/mathLabEngine';
import {
  buildLessonSections,
  computeRememberedStats,
  readRememberedFormulas,
  saveRememberedFormulas,
  toggleRememberedIndex,
} from '../../utils/lessonStudyHelpers';

export type StudyTopic = {
  code: string;
  grade: number;
  name: string;
};

type KnowledgeNode = {
  code: string;
  name: string;
  grade: number;
  strand?: string;
  questionCount: number;
  mastery: number | null;
  status: string;
  lastAt: number | null;
  forms?: TopicFormSummary[];
};

type KnowledgeEdge = {
  from: string;
  to: string;
};

type CurriculumWithExamples = TopicCurriculumEntry & {
  examples?: { title: string; problem: string; solution: string }[];
  objectives?: string[];
};

interface TopicStudyWorkspaceProps {
  topic: StudyTopic;
  subjectId: string;
  subjectName: string;
  domainLabel: string;
  topicIndex: number;
  totalTopics: number;
  masteryEntry?: { value: number; lastAt?: number | null; n?: number; last?: number };
  isPicked: boolean;
  pickedCount?: number;
  busy: boolean;
  onBack: () => void;
  onPrevTopic?: () => void;
  onNextTopic?: () => void;
  onSelectTopicCode: (code: string) => void;
  onTogglePick: (code: string) => void;
  onStartPractice: (codes: string[], count: number) => void;
  onStartPickedPractice?: (count: number) => void;
  onEvidenceUpdated?: () => void;
}

export function TopicStudyWorkspace({
  topic,
  subjectId,
  subjectName,
  domainLabel,
  topicIndex,
  totalTopics,
  masteryEntry,
  isPicked,
  pickedCount = 0,
  busy,
  onBack,
  onPrevTopic,
  onNextTopic,
  onSelectTopicCode,
  onTogglePick,
  onStartPractice,
  onStartPickedPractice,
  onEvidenceUpdated,
}: TopicStudyWorkspaceProps) {
  const { user, toast } = useApp();
  // Lý thuyết là chế độ mặc định; Luyện tập mở bằng nút bấm rõ ràng
  const [view, setView] = useState<'theory' | 'practice'>('theory');
  const [customCount, setCustomCount] = useState<number>(10);
  const [showQuickRef, setShowQuickRef] = useState(false);

  // Tự nhẩm công thức (Active Recall), đánh dấu Đã nhớ, mở/đóng lời giải ví dụ
  const [recallMode, setRecallMode] = useState(false);
  const [revealedFormulas, setRevealedFormulas] = useState<Record<number, boolean>>({});
  const [remembered, setRemembered] = useState<number[]>(() =>
    readRememberedFormulas(user.id, topic.code),
  );
  const [openSolutions, setOpenSolutions] = useState<Record<number, boolean>>({ 0: true });

  // Bản đồ tri thức & số câu hỏi ngân hàng
  const [kMap, setKMap] = useState<{ nodes: KnowledgeNode[]; edges: KnowledgeEdge[] } | null>(null);

  // Luyện tức thì 1 câu (hỗ trợ lọc theo Dạng bài Tầng 4)
  const [selectedForm, setSelectedForm] = useState<string>('');
  const [activeFormName, setActiveFormName] = useState<string | null>(null);
  const [quickItem, setQuickItem] = useState<Item | null>(null);
  const [quickLoading, setQuickLoading] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [quickResp, setQuickResp] = useState<any>(null);
  const [quickReview, setQuickReview] = useState<Review | null>(null);
  const [checkingQuick, setCheckingQuick] = useState(false);
  const [seenQids, setSeenQids] = useState<number[]>([]);
  const [sessionStats, setSessionStats] = useState({ tried: 0, correct: 0 });

  const isBankTopic = subjectId === 'math';
  const { data: lessonData } = useAsync(
    () =>
      get<{ lessons: Record<string, CurriculumWithExamples> }>('/api/lessons').catch(() => ({
        lessons: {} as Record<string, CurriculumWithExamples>,
      })),
    [],
  );
  const curriculum = (lessonData?.lessons?.[topic.code] ?? TOPIC_CURRICULUM[topic.code]) as
    | CurriculumWithExamples
    | undefined;
  const hasExamples = Boolean(curriculum?.examples && curriculum.examples.length > 0);
  const { data: standard } = useCurriculum(isBankTopic ? topic.code : null);
  const standardOutcomes = standard?.curriculum ? standard.outcomes : [];

  useEffect(() => {
    setView('theory');
    setShowQuickRef(false);
    setRevealedFormulas({});
    setOpenSolutions({ 0: true });
    setRecallMode(false);
    setRemembered(readRememberedFormulas(user.id, topic.code));
    setSelectedForm('');
    setActiveFormName(null);
    setQuickItem(null);
    setQuickResp(null);
    setQuickReview(null);
    setQuickError(null);
    setSeenQids([]);
    setSessionStats({ tried: 0, correct: 0 });
  }, [topic.code, user.id]);

  useEffect(() => {
    if (!isBankTopic) {
      setKMap(null);
      return;
    }
    let alive = true;
    get<{ nodes: KnowledgeNode[]; edges: KnowledgeEdge[] }>('/api/student/knowledge-map')
      .then((res) => {
        if (alive) setKMap(res);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isBankTopic]);

  const handleToggleRemembered = (idx: number) => {
    setRemembered((prev) => {
      const next = toggleRememberedIndex(prev, idx);
      saveRememberedFormulas(user.id, topic.code, next);
      return next;
    });
  };

  const loadQuickQuestion = useCallback(
    async (nextExclude: number[], formOverride?: string) => {
      if (!isBankTopic) return;
      const targetForm = formOverride !== undefined ? formOverride : selectedForm;
      setQuickLoading(true);
      setQuickError(null);
      setQuickResp(null);
      setQuickReview(null);
      try {
        const res = await post<{ question: any }>('/api/practice/instant/next', {
          mode: 'topic',
          topic: topic.code,
          form: targetForm || null,
          grade: topic.grade,
          excludeIds: nextExclude,
        });
        const q = res.question;
        setActiveFormName(q.formName || null);
        setQuickItem({
          qid: q.id,
          type: q.type,
          stem: q.stem,
          options: q.options ?? [],
          no: nextExclude.length + 1,
          topic: q.topicName || topic.name,
          level: q.level,
        });
        setSeenQids((prev) => (prev.includes(q.id) ? prev : [...prev, q.id]));
      } catch (e: any) {
        setQuickError(e?.message || 'Chưa có câu hỏi luyện nhanh cho chuyên đề này.');
      } finally {
        setQuickLoading(false);
      }
    },
    [isBankTopic, selectedForm, topic.code, topic.grade, topic.name],
  );

  const handleCheckQuick = async () => {
    if (!quickItem) return;
    setCheckingQuick(true);
    try {
      const res = await post<any>('/api/practice/instant/check', {
        qid: quickItem.qid,
        response: quickResp,
        seconds: 20,
      });
      setQuickReview({
        correctAnswer: res.correctAnswer,
        explanation: res.explanation,
        grade: {
          points: res.points,
          max: res.max,
          correct: res.correct,
          parts: res.parts ?? undefined,
        },
        diagnosis: res.diagnosis,
      });
      setSessionStats((prev) => ({
        tried: prev.tried + 1,
        correct: prev.correct + (res.correct ? 1 : 0),
      }));
      onEvidenceUpdated?.();
    } catch (e: any) {
      toast(e?.message || 'Không thể chấm câu này.');
    } finally {
      setCheckingQuick(false);
    }
  };

  const currentNode = kMap?.nodes.find((n) => n.code === topic.code);
  const topicForms: TopicFormSummary[] = currentNode?.forms ?? [];
  const pctVal = masteryEntry
    ? Math.round(masteryEntry.value * 100)
    : currentNode?.mastery ?? null;
  const lastAt = masteryEntry?.lastAt ?? masteryEntry?.last ?? currentNode?.lastAt ?? null;
  const questionCount = currentNode?.questionCount ?? 0;
  const statusMeta = getStudyStatusMeta(pctVal);

  const openPracticeForForm = (formCode: string) => {
    setSelectedForm(formCode);
    setSeenQids([]);
    setView('practice');
    loadQuickQuestion([], formCode);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const prerequisites =
    kMap?.edges
      .filter((e) => e.to === topic.code)
      .map((e) => kMap.nodes.find((n) => n.code === e.from))
      .filter((n): n is KnowledgeNode => Boolean(n)) ?? [];

  const nextTopics =
    kMap?.edges
      .filter((e) => e.from === topic.code)
      .map((e) => kMap.nodes.find((n) => n.code === e.to))
      .filter((n): n is KnowledgeNode => Boolean(n)) ?? [];

  const formulaCount = curriculum?.formulas?.length ?? 0;
  const exampleCount = curriculum?.examples?.length ?? 0;
  const trapCount = curriculum?.commonTraps?.length ?? 0;
  const hasGoals = Boolean(standardOutcomes.length || curriculum?.objectives?.length);
  const hasTipsOrTraps = Boolean(curriculum?.keyExamTips || trapCount > 0);
  const hasRelations = prerequisites.length > 0 || nextTopics.length > 0;

  const rememberedStats = useMemo(
    () => computeRememberedStats(remembered, formulaCount),
    [remembered, formulaCount],
  );

  const hasLab = isBankTopic && getLabsForTopic(topic.code).length > 0;

  const sections = useMemo(
    () =>
      buildLessonSections({
        hasGoals,
        formulaCount,
        formCount: isBankTopic ? topicForms.length : 0,
        hasLab,
        exampleCount,
        hasTipsOrTraps,
        trapCount,
        hasRelations,
      }),
    [hasGoals, formulaCount, isBankTopic, topicForms.length, hasLab, exampleCount, hasTipsOrTraps, trapCount, hasRelations],
  );

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="selfstudy-shell tl-shell atlas-lesson">
      {/* 1. Thanh điều hướng trên cùng siêu gọn */}
      <div className="ss-lesson-topbar">
        <nav className="ss-breadcrumb" aria-label="Đường dẫn bài học">
          <button type="button" className="ss-breadcrumb-btn" onClick={onBack}>
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Tự học</span>
          </button>
          <span aria-hidden="true">/</span>
          <span>Lớp {topic.grade}</span>
          <span aria-hidden="true">·</span>
          <span>{domainLabel}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            Bài {topicIndex + 1}/{totalTopics}
          </span>
        </nav>

        <div className="tw-top-nav">
          <button
            type="button"
            className="ex-adv-btn"
            disabled={!onPrevTopic}
            onClick={onPrevTopic}
            aria-label="Chủ đề trước"
          >
            <ChevronLeft size={15} aria-hidden="true" />
            <span>Bài trước</span>
          </button>
          <button
            type="button"
            className="ex-adv-btn"
            disabled={!onNextTopic}
            onClick={onNextTopic}
            aria-label="Chủ đề tiếp theo"
          >
            <span>Bài tiếp theo</span>
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 2. Đầu bài phẳng gọn: Tiêu đề + Tóm tắt + Nút Luyện tập rõ ràng */}
      <header className="tl-hero">
        <div className="tl-hero-main">
          <div className="atlas-kicker">LEARNING ATLAS / BÀI HỌC</div><h1 className="tl-title">{topic.name}</h1>
          <p className="tl-summary">
            <MathText
              text={
                curriculum?.summary ??
                'Hệ thống kiến thức trọng tâm, công thức cần nhớ và ví dụ minh họa theo chương trình GDPT 2018.'
              }
            />
          </p>
          <div className="tl-meta-line tabular-nums">
            <span className={`ss-status-tag ${statusMeta.className}`}>
              <StudyStatusIcon status={statusMeta.key} size={12} />
              <span>{pctVal !== null ? `${pctVal}% thành thạo` : statusMeta.label}</span>
            </span>
            <span aria-hidden="true">·</span>
            <span>{formulaCount} mục kiến thức</span>
            {exampleCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{exampleCount} ví dụ</span>
              </>
            )}
            {trapCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{trapCount} bẫy sai</span>
              </>
            )}
            {lastAt && (
              <>
                <span aria-hidden="true">·</span>
                <span>Ôn {fmtDateTime(lastAt)}</span>
              </>
            )}
          </div>
        </div>

        <div className="tl-hero-actions">
          {view === 'theory' ? (
            <button
              type="button"
              className="btn primary tl-practice-btn"
              onClick={() => {
                setView('practice');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              <Dumbbell size={16} aria-hidden="true" />
              <span>
                Luyện tập{isBankTopic && questionCount > 0 ? ` (${questionCount} câu)` : ''}
              </span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          ) : (
            <div className="tl-practice-head-actions">
              {formulaCount > 0 && (
                <button
                  type="button"
                  className={`ex-adv-btn ${showQuickRef ? 'on' : ''}`}
                  aria-expanded={showQuickRef}
                  onClick={() => setShowQuickRef((v) => !v)}
                >
                  <BookOpen size={14} aria-hidden="true" />
                  <span>{showQuickRef ? 'Ẩn công thức' : 'Tra công thức'}</span>
                </button>
              )}
              <button
                type="button"
                className="btn sm"
                onClick={() => {
                  setView('theory');
                  setShowQuickRef(false);
                }}
              >
                <ArrowLeft size={14} aria-hidden="true" />
                <span>Quay lại lý thuyết</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* 3A. CHẾ ĐỘ CHÍNH: LÝ THUYẾT (Cột đọc rộng rãi + Mục lục dính gọn bên phải) */}
      {view === 'theory' && (
        <div className="tl-layout">
          <article className="tl-reader" aria-label="Nội dung lý thuyết chuyên đề">
            {/* Mục tiêu học tập / Yêu cầu cần đạt */}
            {hasGoals && (
              <section id="sec-goals" className="tl-section tl-goals-box">
                <div className="tl-goals-head">
                  <Target size={15} aria-hidden="true" />
                  <h2>{standardOutcomes.length ? 'Yêu cầu cần đạt' : 'Mục tiêu bài học'}</h2>
                </div>
                {standardOutcomes.length ? (
                  <ul className="tl-goals-list">
                    {standardOutcomes.map((o) => (
                      <li key={o.code}>
                        <MathText text={o.text} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <ul className="tl-goals-list">
                    {curriculum!.objectives!.map((obj, i) => (
                      <li key={i}>
                        <MathText text={obj} />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {/* 1. Kiến thức & công thức (dạng sổ tay 1 lớp sạch, không khung lồng khung) */}
            <section id="sec-formulas" className="tl-section">
              <div className="tl-sec-head">
                <div className="tw-sec-title">
                  <h2>Kiến thức &amp; công thức</h2>
                  {formulaCount > 0 && (
                    <span className="ex-count-inline tabular-nums">
                      Đã nhớ {rememberedStats.count}/{rememberedStats.total}
                    </span>
                  )}
                </div>

                {formulaCount > 0 && (
                  <button
                    type="button"
                    className={`ex-adv-btn ${recallMode ? 'on' : ''}`}
                    onClick={() => {
                      setRecallMode((v) => !v);
                      setRevealedFormulas({});
                    }}
                    aria-pressed={recallMode}
                  >
                    {recallMode ? (
                      <Eye size={14} aria-hidden="true" />
                    ) : (
                      <EyeOff size={14} aria-hidden="true" />
                    )}
                    <span>{recallMode ? 'Hiện công thức' : 'Tự nhẩm'}</span>
                  </button>
                )}
              </div>

              {recallMode && (
                <div className="ss-recall-notice" style={{ marginBottom: 12 }}>
                  Đang bật chế độ tự nhẩm — hãy tự nhớ lại nội dung rồi nhấn vào từng mục để kiểm tra.
                </div>
              )}

              {formulaCount > 0 ? (
                <ol className="tl-formula-list">
                  {curriculum!.formulas.map((formula, idx) => {
                    const split = splitFormulaParts(formula);
                    const isHidden = recallMode && !revealedFormulas[idx];
                    const isKnown = remembered.includes(idx);

                    return (
                      <li
                        key={idx}
                        className={`tl-formula-row ${isKnown ? 'is-known' : ''} ${
                          recallMode ? 'is-recall' : ''
                        }`}
                      >
                        <span className="tl-formula-num tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </span>

                        <div
                          className="tl-formula-content"
                          onClick={
                            recallMode
                              ? () =>
                                  setRevealedFormulas((prev) => ({
                                    ...prev,
                                    [idx]: !prev[idx],
                                  }))
                              : undefined
                          }
                          role={recallMode ? 'button' : undefined}
                          tabIndex={recallMode ? 0 : undefined}
                          onKeyDown={
                            recallMode
                              ? (e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setRevealedFormulas((prev) => ({
                                      ...prev,
                                      [idx]: !prev[idx],
                                    }));
                                  }
                                }
                              : undefined
                          }
                        >
                          {split ? (
                            <>
                              <div className="tl-formula-lead">{split.lead}</div>
                              {isHidden ? (
                                <div className="ss-recall-masked">
                                  <span>Đang che để tự nhẩm</span>
                                  <strong style={{ color: 'var(--primary)' }}>Nhấn để mở</strong>
                                </div>
                              ) : (
                                <div className="ss-formula-expression tl-formula-math">
                                  <MathText text={split.body} />
                                </div>
                              )}
                            </>
                          ) : isHidden ? (
                            <div className="ss-recall-masked">
                              <span>Nội dung mục #{idx + 1} đang che</span>
                              <strong style={{ color: 'var(--primary)' }}>Nhấn để mở</strong>
                            </div>
                          ) : (
                            <div className="ss-formula-expression tl-formula-math">
                              <MathText text={formula} />
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          className={`tl-known-btn ${isKnown ? 'on' : ''}`}
                          aria-pressed={isKnown}
                          aria-label={
                            isKnown
                              ? `Bỏ đánh dấu đã nhớ mục ${idx + 1}`
                              : `Đánh dấu đã nhớ mục ${idx + 1}`
                          }
                          title={isKnown ? 'Đã nhớ' : 'Đánh dấu đã nhớ'}
                          onClick={() => handleToggleRemembered(idx)}
                        >
                          <Check size={13} aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <div className="ss-callout-box">
                  Nội dung kiến thức &amp; công thức cho chuyên đề này đang được hoàn thiện.
                </div>
              )}
            </section>

            {/* 1.5. Các dạng bài chuẩn (Tầng 4) — nối thẳng từ Lý thuyết sang Luyện đúng dạng */}
            {isBankTopic && topicForms.length > 0 && (
              <section id="sec-forms" className="tl-section">
                <div className="tl-sec-head">
                  <div className="tw-sec-title">
                    <h2>Các dạng bài trọng tâm</h2>
                    <span className="ex-count-inline tabular-nums">{topicForms.length} dạng chuẩn</span>
                  </div>
                </div>
                <div className="t4-form-grid">
                  {topicForms.map((f) => (
                    <div key={f.code} className="t4-form-row">
                      <div className="t4-form-info">
                        <div className="t4-form-name">{f.name}</div>
                        <div className="t4-form-meta">
                          <span className="t4-form-code">{f.code}</span>
                          <span aria-hidden="true">·</span>
                          <span>{f.questionCount} câu</span>
                          {f.mastery !== null && (
                            <>
                              <span aria-hidden="true">·</span>
                              <strong style={{ color: f.mastery >= 75 ? 'var(--good)' : f.mastery < 50 ? 'var(--bad)' : 'var(--warn)' }}>
                                {f.mastery}%
                              </strong>
                            </>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn sm"
                        disabled={f.questionCount === 0}
                        onClick={() => openPracticeForForm(f.code)}
                      >
                        Luyện →
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 1.8. Phòng thí nghiệm đồ thị tương tác (Interactive Math Lab) */}
            {hasLab && (
              <section id="sec-lab" className="tl-section">
                <InteractiveMathLab topicCode={topic.code} />
              </section>
            )}

            {/* 2. Ví dụ minh họa */}
            {hasExamples && (
              <section id="sec-examples" className="tl-section">
                <div className="tl-sec-head">
                  <div className="tw-sec-title">
                    <h2>Ví dụ minh họa</h2>
                    <span className="ex-count-inline tabular-nums">{exampleCount} ví dụ</span>
                  </div>
                </div>

                <div className="tl-example-list">
                  {curriculum!.examples!.map((ex, i) => {
                    const isOpen = Boolean(openSolutions[i]);
                    return (
                      <div key={i} className="tl-example-item">
                        <div className="tl-example-head">
                          <span className="tl-example-badge tabular-nums">Ví dụ {i + 1}</span>
                          <strong>{ex.title}</strong>
                        </div>
                        <div className="ss-formula-expression tl-example-problem">
                          <MathText text={ex.problem} />
                        </div>
                        <button
                          type="button"
                          className="tw-sol-toggle"
                          aria-expanded={isOpen}
                          onClick={() =>
                            setOpenSolutions((prev) => ({ ...prev, [i]: !prev[i] }))
                          }
                        >
                          {isOpen ? (
                            <ChevronUp size={14} aria-hidden="true" />
                          ) : (
                            <ChevronDown size={14} aria-hidden="true" />
                          )}
                          <span>{isOpen ? 'Ẩn hướng dẫn giải' : 'Xem hướng dẫn giải'}</span>
                        </button>
                        {isOpen && (
                          <div className="tl-example-solution ss-formula-expression">
                            <MathText text={ex.solution} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 3. Kinh nghiệm & Bẫy sai */}
            {hasTipsOrTraps && (
              <section id="sec-tips" className="tl-section">
                <div className="tl-sec-head">
                  <div className="tw-sec-title">
                    <h2>Mẹo giải &amp; bẫy sai thường gặp</h2>
                    {trapCount > 0 && (
                      <span className="ex-count-inline tabular-nums">{trapCount} bẫy sai</span>
                    )}
                  </div>
                </div>

                <div className="tw-tips-stack">
                  {curriculum?.keyExamTips && (
                    <div className="tl-tip-block">
                      <div className="tl-tip-title">
                        <Lightbulb size={15} aria-hidden="true" />
                        <span>Kinh nghiệm giải nhanh</span>
                      </div>
                      <div className="ss-formula-expression tl-tip-body">
                        <MathText text={curriculum.keyExamTips} />
                      </div>
                    </div>
                  )}

                  {trapCount > 0 && (
                    <ul className="tl-trap-list">
                      {curriculum!.commonTraps!.map((trap, idx) => (
                        <li key={idx} className="tl-trap-item">
                          <AlertTriangle size={15} aria-hidden="true" />
                          <div className="ss-formula-expression">
                            <MathText text={trap} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            )}

            {/* 4. Chuyên đề liên quan */}
            {hasRelations && (
              <section id="sec-relations" className="tl-section">
                <div className="tl-sec-head">
                  <h2>Chuyên đề liên quan</h2>
                </div>
                <div className="tl-relations-grid">
                  {prerequisites.length > 0 && (
                    <div>
                      <div className="ss-relation-heading">Kiến thức nền tảng</div>
                      <div className="ss-relation-list">
                        {prerequisites.map((node) => (
                          <button
                            key={node.code}
                            type="button"
                            className="ex-adv-btn"
                            onClick={() => onSelectTopicCode(node.code)}
                          >
                            <ArrowLeft size={13} aria-hidden="true" />
                            <span>{node.name}</span>
                            {node.mastery !== null && (
                              <span className="ex-count-inline tabular-nums">{node.mastery}%</span>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {nextTopics.length > 0 && (
                    <div>
                      <div className="ss-relation-heading">Mở rộng tiếp theo</div>
                      <div className="ss-relation-list">
                        {nextTopics.map((node) => (
                          <button
                            key={node.code}
                            type="button"
                            className="ex-adv-btn"
                            onClick={() => onSelectTopicCode(node.code)}
                          >
                            <span>{node.name}</span>
                            {node.mastery !== null && (
                              <span className="ex-count-inline tabular-nums">{node.mastery}%</span>
                            )}
                            <ArrowRight size={13} aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Lời kết chuyển sang luyện tập */}
            <div className="tw-theory-cta">
              <span>Đã nắm xong lý thuyết? Bắt đầu áp dụng ngay vào bài tập.</span>
              <button
                type="button"
                className="btn sm primary"
                onClick={() => {
                  setView('practice');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              >
                <Dumbbell size={14} aria-hidden="true" />
                <span>Vào Luyện tập</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          </article>

          {/* Cột phụ dính bên phải: Mục lục nhảy nhanh + Tiến độ + Lối tắt Luyện tập */}
          <aside className="tl-aside" aria-label="Mục lục và tiến độ bài học">
            <div className="tl-aside-card">
              <div className="tl-aside-heading">Trong bài học này</div>
              <nav className="tl-toc" aria-label="Mục lục chuyên đề">
                {sections.map((sec) => (
                  <button
                    key={sec.id}
                    type="button"
                    className="tl-toc-link"
                    onClick={() => scrollToSection(sec.id)}
                  >
                    <span>{sec.label}</span>
                    {sec.count !== undefined && (
                      <em className="tabular-nums">{sec.count}</em>
                    )}
                  </button>
                ))}
              </nav>

              <div className="tl-aside-divider" />

              <div className="tl-aside-meter">
                <div className="tl-meter-row">
                  <span>Đã nhớ lý thuyết</span>
                  <strong className="tabular-nums">
                    {rememberedStats.count}/{rememberedStats.total}
                  </strong>
                </div>
                <div className="ss-progress-track">
                  <div
                    className="ss-progress-fill"
                    style={{ width: `${rememberedStats.pct}%` }}
                  />
                </div>
              </div>

              <div className="tl-aside-meter">
                <div className="tl-meter-row">
                  <span>Độ thành thạo</span>
                  <strong className="tabular-nums">
                    {pctVal !== null ? `${pctVal}%` : 'Chưa làm'}
                  </strong>
                </div>
                <div className="ss-progress-track">
                  <div
                    className={`ss-progress-fill ${
                      statusMeta.key === 'weak'
                        ? 'is-warn'
                        : statusMeta.key === 'learning'
                        ? 'is-accent'
                        : ''
                    }`}
                    style={{ width: `${pctVal ?? 0}%` }}
                  />
                </div>
              </div>

              <button
                type="button"
                className="btn sm primary"
                style={{ width: '100%', justifyContent: 'center', marginTop: 4 }}
                onClick={() => {
                  setView('practice');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              >
                <Dumbbell size={14} aria-hidden="true" />
                <span>
                  Luyện tập{isBankTopic && questionCount > 0 ? ` (${questionCount} câu)` : ''}
                </span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* 3B. CHẾ ĐỘ LUYỆN TẬP */}
      {view === 'practice' && (
        <TopicPracticeView
          topicCode={topic.code}
          topicName={topic.name}
          subjectName={subjectName}
          isBankTopic={isBankTopic}
          questionCount={questionCount}
          forms={topicForms}
          selectedForm={selectedForm}
          onSelectForm={setSelectedForm}
          activeFormName={activeFormName}
          formulas={curriculum?.formulas ?? []}
          showQuickRef={showQuickRef}
          onCloseQuickRef={() => setShowQuickRef(false)}
          customCount={customCount}
          onChangeCount={setCustomCount}
          busy={busy}
          isPicked={isPicked}
          pickedCount={pickedCount}
          onTogglePick={onTogglePick}
          onStartPractice={onStartPractice}
          onStartPickedPractice={onStartPickedPractice}
          quickItem={quickItem}
          quickLoading={quickLoading}
          quickError={quickError}
          quickResp={quickResp}
          onChangeQuickResp={setQuickResp}
          quickReview={quickReview}
          checkingQuick={checkingQuick}
          seenQids={seenQids}
          sessionStats={sessionStats}
          onLoadQuickQuestion={loadQuickQuestion}
          onCheckQuick={handleCheckQuick}
        />
      )}

      {/* 4. Thanh điều hướng cuối trang gọn */}
      <nav className="tw-footer-bar" aria-label="Điều hướng giữa các bài học">
        <button
          type="button"
          className="tw-foot-link"
          disabled={!onPrevTopic}
          onClick={onPrevTopic}
        >
          <ChevronLeft size={15} aria-hidden="true" />
          <span>Bài trước</span>
        </button>

        <button type="button" className="tw-foot-link" onClick={onBack}>
          Danh sách chủ đề
        </button>

        <button
          type="button"
          className="tw-foot-link"
          disabled={!onNextTopic}
          onClick={onNextTopic}
        >
          <span>Bài tiếp theo</span>
          <ChevronRight size={15} aria-hidden="true" />
        </button>
      </nav>
    </div>
  );
}
