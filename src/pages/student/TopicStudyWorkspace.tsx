import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { api, get, post } from '../../api';
import { AzotaLogo, useApp } from '../../ui/kit';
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
  const [materialsError, setMaterialsError] = useState<string | null>(null);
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
    setMaterialsError(null);
    get<{ materials: Record<string, TopicMaterialMeta> }>('/api/lessons/materials')
      .then((res) => setMaterials(res?.materials ?? {}))
      .catch(() => setMaterialsError('Không tải được học liệu. Vui lòng thử lại.'))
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
    if (!quickItem || checkingQuick || quickReview || quickLoading) return;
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
    document.getElementById('main-content')?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  };

  const content = (
    <div className={'selfstudy-shell tdoc-workspace' + (focusMode ? ' is-focused' : '')}>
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

      <header className="tdoc-chrome">
        <div className="tdoc-topbar">
          <button type="button" className="tdoc-back-link" onClick={onBack}
            title="Về danh sách chuyên đề" aria-label="Về danh sách chuyên đề">
            <ArrowLeft size={17} aria-hidden="true" />
          </button>
          <a className="tdoc-brand" href="#/" aria-label="SmartExam — Trang chủ">
            <AzotaLogo size={25} />
            <span>SmartExam</span>
          </a>
          <div className="tdoc-identity">
            <span className="tdoc-grade-label">Toán {topic.grade}</span>
            <span className="tdoc-sep" aria-hidden="true">·</span>
            <h1 className="tdoc-title" title={topic.name}>{topic.name}</h1>
          </div>
          {isAdmin && <a className="tdoc-admin-link" href="#/bai-tu-hoc">Quản trị</a>}
        </div>
        <div className="tdoc-tabbar">
          <div className="tdoc-tabs" role="group" aria-label="Nội dung chuyên đề">
            <button type="button" aria-pressed={activeTab === 'knowledge'}
              className={`tdoc-tab ${activeTab === 'knowledge' ? 'is-active' : ''}`}
              onClick={() => switchTab('knowledge')}>
              <span>Kiến thức</span>
            </button>
            <button type="button" aria-pressed={activeTab === 'practice'}
              className={`tdoc-tab ${activeTab === 'practice' ? 'is-active' : ''}`}
              onClick={() => switchTab('practice')}>
              <span>Luyện tập</span>
            </button>
          </div>
          <button type="button" className="tdoc-focus-btn"
            aria-pressed={focusMode} onClick={() => setFocusMode((v) => !v)}
            title={focusMode ? 'Thoát tập trung (Esc)' : 'Tập trung'}
            aria-label={focusMode ? 'Thoát tập trung' : 'Tập trung'}>
            {focusMode ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
            <span>{focusMode ? 'Thoát tập trung' : 'Tập trung'}</span>
          </button>
        </div>
      </header>

      {/* 4. Main Content Area */}
      {activeTab === 'knowledge' ? (
        materialsError ? <div className="tdoc-shell tdoc-empty" role="alert"><p>{materialsError}</p><button type="button" className="btn sm" onClick={loadMaterials}>Thử lại</button></div> : <TopicMaterialReader
          material={activeMaterial}
          loading={materialsLoading}
          topicName={topic.name}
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

          <span className="tdoc-order-text tabular-nums">{topicIndex + 1} / {totalTopics}</span>
        </nav>
      )}
    </div>
  );

  return content;
}
