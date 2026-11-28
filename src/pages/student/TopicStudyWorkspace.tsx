import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { api, get, post } from '../../api';
import { useApp } from '../../ui/kit';
import { Item, Review } from '../../ui/Question';
import { TopicMaterialReader } from '../../ui/selfstudy/TopicMaterialReader';
import { TopicFormSummary, TopicPracticeView } from '../../ui/selfstudy/TopicPracticeView';
import { StudyStep } from '../../utils/studySession';
import { TopicMaterialMeta, validateMaterialUploadFile } from '../../utils/topicMaterialHelpers';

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
  n?: number;
  status: string;
  lastAt: number | null;
  forms?: TopicFormSummary[];
};

type QuickQuestion = Item & { genId?: string | null };
type WorkspaceTab = 'knowledge' | 'practice';

interface TopicStudyWorkspaceProps {
  topic: StudyTopic;
  subjectId: string;
  subjectName: string;
  domainLabel: string;
  topicIndex: number;
  totalTopics: number;
  initialStep?: StudyStep;
  masteryEntry?: { value: number; lastAt?: number | null; n?: number; last?: number };
  busy: boolean;
  onBack: () => void;
  onPrevTopic?: () => void;
  onNextTopic?: () => void;
  onSelectTopicCode: (code: string) => void;
  onStartPractice: (codes: string[], count: number) => void;
  onEvidenceUpdated?: () => void;
}

export function TopicStudyWorkspace({
  topic,
  subjectId,
  subjectName,
  topicIndex,
  totalTopics,
  initialStep,
  busy,
  onBack,
  onPrevTopic,
  onNextTopic,
  onStartPractice,
  onEvidenceUpdated,
}: TopicStudyWorkspaceProps) {
  const { user, toast } = useApp();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(() =>
    initialStep === 'practice' || initialStep === 'verify' ? 'practice' : 'knowledge',
  );
  const [focusMode, setFocusMode] = useState(false);

  // Admin-uploaded study materials map
  const [materials, setMaterials] = useState<Record<string, TopicMaterialMeta>>({});
  const [materialsLoading, setMaterialsLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Practice state
  const [customCount, setCustomCount] = useState<number>(10);
  const [kMap, setKMap] = useState<{ nodes: KnowledgeNode[] } | null>(null);
  const [selectedForm, setSelectedForm] = useState<string>('');
  const [activeFormName, setActiveFormName] = useState<string | null>(null);
  const [quickItem, setQuickItem] = useState<QuickQuestion | null>(null);
  const [quickLoading, setQuickLoading] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [quickResp, setQuickResp] = useState<any>(null);
  const [quickReview, setQuickReview] = useState<Review | null>(null);
  const [checkingQuick, setCheckingQuick] = useState(false);
  const [seenQids, setSeenQids] = useState<number[]>([]);
  const [sessionStats, setSessionStats] = useState({ tried: 0, correct: 0 });

  const isBankTopic = subjectId === 'math';
  const isAdmin = user.role === 'admin';

  const loadMaterials = useCallback(() => {
    setMaterialsLoading(true);
    get<{ materials: Record<string, TopicMaterialMeta> }>('/api/lessons/materials')
      .then((res) => setMaterials(res?.materials ?? {}))
      .catch(() => setMaterials({}))
      .finally(() => setMaterialsLoading(false));
  }, []);

  useEffect(() => {
    loadMaterials();
  }, [loadMaterials]);

  useEffect(() => {
    setActiveTab(initialStep === 'practice' || initialStep === 'verify' ? 'practice' : 'knowledge');
    setSelectedForm('');
    setActiveFormName(null);
    setQuickItem(null);
    setQuickResp(null);
    setQuickReview(null);
    setQuickError(null);
    setSeenQids([]);
    setSessionStats({ tried: 0, correct: 0 });
  }, [topic.code, initialStep]);

  useEffect(() => {
    if (!focusMode) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setFocusMode(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focusMode]);

  useEffect(() => {
    if (!isBankTopic) {
      setKMap(null);
      return;
    }
    let alive = true;
    get<{ nodes: KnowledgeNode[] }>('/api/student/knowledge-map')
      .then((res) => {
        if (alive) setKMap(res);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isBankTopic]);

  const handleUploadFile = async (file: File) => {
    const errMsg = validateMaterialUploadFile(file);
    if (errMsg) {
      toast(errMsg);
      return;
    }
    setUploading(true);
    try {
      const qs = new URLSearchParams({ filename: file.name, title: topic.name }).toString();
      const res = await api<{ ok: boolean; material: TopicMaterialMeta }>(
        'POST',
        `/api/admin/lessons/${encodeURIComponent(topic.code)}/material?${qs}`,
        undefined,
        { raw: file, timeoutMs: 120000 },
      );
      if (res?.material) {
        setMaterials((prev) => ({ ...prev, [topic.code]: res.material }));
      } else {
        loadMaterials();
      }
      toast('Đã tải lên tài liệu kiến thức.');
    } catch (e: any) {
      toast(e?.message || 'Không thể tải lên tài liệu.');
    } finally {
      setUploading(false);
    }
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
          genId: q.genId ?? null,
          type: q.type,
          stem: q.stem,
          options: q.options ?? [],
          no: nextExclude.length + 1,
          topic: q.topicName || topic.name,
          level: q.level,
        });
        if (q.id && q.id > 0) {
          setSeenQids((prev) => (prev.includes(q.id) ? prev : [...prev, q.id]));
        }
      } catch (e: any) {
        setQuickError(e?.message || 'Chưa có câu hỏi luyện tập cho chuyên đề này.');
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
        qid: quickItem.genId ? undefined : quickItem.qid,
        genId: quickItem.genId || undefined,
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
  const questionCount = currentNode?.questionCount ?? 0;
  const activeMaterial = materials[topic.code] ?? null;

  const switchTab = (next: WorkspaceTab) => {
    setActiveTab(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const content = (
    <div className={focusMode ? 'tl-focus-inner tdoc-workspace' : 'selfstudy-shell tdoc-workspace'}>
      {/* Hidden input for quick Admin upload if admin previews a topic */}
      {isAdmin && (
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,image/png,image/jpeg,.pdf,.png,.jpg,.jpeg"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) handleUploadFile(f);
          }}
        />
      )}

      {focusMode ? (
        <div className="tdoc-focus-bar" role="banner">
          <div className="tdoc-focus-left">
            <button type="button" className="btn ghost sm" onClick={onBack}>
              <ArrowLeft size={14} aria-hidden="true" />
              <span>Chuyên đề</span>
            </button>
            <strong className="tdoc-focus-title" title={topic.name}>
              {topic.name}
            </strong>
          </div>
          <div className="tdoc-focus-right">
            <div className="tdoc-tabs is-compact" role="tablist" aria-label="Chế độ xem chuyên đề">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'knowledge'}
                className={`tdoc-tab ${activeTab === 'knowledge' ? 'is-active' : ''}`}
                onClick={() => switchTab('knowledge')}
              >
                <BookOpen size={14} aria-hidden="true" />
                <span>Kiến thức</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'practice'}
                className={`tdoc-tab ${activeTab === 'practice' ? 'is-active' : ''}`}
                onClick={() => switchTab('practice')}
              >
                <Dumbbell size={14} aria-hidden="true" />
                <span>Luyện tập</span>
              </button>
            </div>
            <button type="button" className="btn sm" onClick={() => setFocusMode(false)}>
              <Minimize2 size={14} aria-hidden="true" />
              <span>Thoát tập trung</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* 1. Clean Top Breadcrumb & Lesson Order */}
          <div className="tdoc-topbar">
            <nav className="tdoc-breadcrumb" aria-label="Đường dẫn chuyên đề">
              <button type="button" className="tdoc-back-link" onClick={onBack}>
                <ArrowLeft size={15} aria-hidden="true" />
                <span>Chuyên đề</span>
              </button>
              <span className="tdoc-sep" aria-hidden="true">/</span>
              <span className="tdoc-grade-label">Toán {topic.grade}</span>
            </nav>

            <span className="tdoc-order-text tabular-nums">
              Bài {topicIndex + 1}/{totalTopics}
            </span>
          </div>

          {/* 2. Clean Topic Header */}
          <header className="tdoc-header">
            <h1 className="tdoc-title">{topic.name}</h1>
            <p className="tdoc-subtitle">Lý thuyết, phương pháp giải và bài tập vận dụng.</p>
          </header>

          {/* 3. Two-Tab Bar (Kiến thức | Luyện tập) + Focus Mode */}
          <div className="tdoc-tabbar">
            <div className="tdoc-tabs" role="tablist" aria-label="Nội dung chuyên đề">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'knowledge'}
                className={`tdoc-tab ${activeTab === 'knowledge' ? 'is-active' : ''}`}
                onClick={() => switchTab('knowledge')}
              >
                <BookOpen size={15} aria-hidden="true" />
                <span>Kiến thức</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'practice'}
                className={`tdoc-tab ${activeTab === 'practice' ? 'is-active' : ''}`}
                onClick={() => switchTab('practice')}
              >
                <Dumbbell size={15} aria-hidden="true" />
                <span>Luyện tập</span>
              </button>
            </div>

            <button
              type="button"
              className="tdoc-focus-btn"
              onClick={() => setFocusMode(true)}
              aria-label="Bật chế độ tập trung"
              title="Bật chế độ tập trung"
            >
              <Maximize2 size={14} aria-hidden="true" />
              <span>Chế độ tập trung</span>
            </button>
          </div>
        </>
      )}

      {/* 4. Main Content Area */}
      {activeTab === 'knowledge' ? (
        <TopicMaterialReader
          material={activeMaterial}
          loading={materialsLoading}
          topicName={topic.name}
          onGoPractice={() => switchTab('practice')}
          canUpload={isAdmin}
          uploading={uploading}
          onTriggerUpload={() => fileInputRef.current?.click()}
        />
      ) : (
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
          formulas={[]}
          showQuickRef={false}
          onCloseQuickRef={() => {}}
          customCount={customCount}
          onChangeCount={setCustomCount}
          busy={busy}
          onStartPractice={onStartPractice}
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

      {/* 5. Clean Bottom Navigation */}
      {!focusMode && (
        <nav className="tdoc-footer" aria-label="Điều hướng bài học">
          <div className="tdoc-footer-nav">
            <button
              type="button"
              className="tdoc-nav-btn"
              disabled={!onPrevTopic}
              onClick={onPrevTopic}
            >
              <ChevronLeft size={15} aria-hidden="true" />
              <span>Bài trước</span>
            </button>

            <button
              type="button"
              className="tdoc-nav-btn"
              disabled={!onNextTopic}
              onClick={onNextTopic}
            >
              <span>Bài tiếp theo</span>
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          </div>

          {activeTab === 'knowledge' ? (
            <button
              type="button"
              className="btn primary tdoc-cta-btn"
              onClick={() => switchTab('practice')}
            >
              <span>Luyện tập ngay</span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              className="btn sm tdoc-cta-secondary"
              onClick={() => switchTab('knowledge')}
            >
              <BookOpen size={14} aria-hidden="true" />
              <span>Xem lại tài liệu</span>
            </button>
          )}
        </nav>
      )}
    </div>
  );

  if (focusMode) {
    return (
      <div className="tl-focus-mode" role="dialog" aria-label={`Chế độ tập trung: ${topic.name}`}>
        {content}
      </div>
    );
  }

  return content;
}
