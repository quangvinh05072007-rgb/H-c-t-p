import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart2,
  Compass,
  Search,
  Sigma,
  X,
} from 'lucide-react';
import { get, post } from '../../api';
import { ErrorBox, go, Loading, useApp, useAsync, useRoute } from '../../ui/kit';
import {
  saveLastStudiedTopic,
  StudyStatusIcon,
} from '../../ui/selfstudy/TopicStudyHelpers';
import { StudyTopic, TopicStudyWorkspace } from './TopicStudyWorkspace';
import { readStudySession, StudyStep } from '../../utils/studySession';
import {
  buildTopicCardModels,
  filterTopicCards,
  groupTopicsByStrand,
  StrandCode,
  STRAND_LABELS,
  summarizeGradeProgress,
  TopicNodeData,
  TopicStatusFilter,
} from '../../utils/topicsHubHelpers';

function StrandGlyph({ strand, size = 18 }: { strand: StrandCode; size?: number }) {
  if (strand === 'HH') return <Compass size={size} aria-hidden="true" />;
  if (strand === 'TK') return <BarChart2 size={size} aria-hidden="true" />;
  return <Sigma size={size} aria-hidden="true" />;
}

export function SelfStudy() {
  const { meta, user, toast } = useApp();
  const { data, error, loading, reload } = useAsync(() => get<any>('/api/student/home'), []);
  const { data: kMap, reload: reloadMap } = useAsync(
    () =>
      user.role === 'student'
        ? get<{ nodes: TopicNodeData[] }>('/api/student/knowledge-map').catch(() => null)
        : Promise.resolve(null),
    [user.role],
  );

  const [selectedGrade, setSelectedGrade] = useState<number>(user.class?.grade ?? 12);
  const [selectedStrand, setSelectedStrand] = useState<'all' | StrandCode>('all');
  const [statusFilter, setStatusFilter] = useState<TopicStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [activeTopicCode, setActiveTopicCode] = useState<string | null>(null);
  const [initialStep, setInitialStep] = useState<StudyStep | undefined>(undefined);
  const [sessionTick, setSessionTick] = useState(0);

  const masteryByCode = useMemo<Record<string, any>>(() => {
    return Object.fromEntries((data?.mastery ?? []).map((m: any) => [m.topic, m]));
  }, [data]);

  const nodeByCode = useMemo<Record<string, TopicNodeData>>(() => {
    return Object.fromEntries((kMap?.nodes ?? []).map((n) => [n.code, n]));
  }, [kMap]);

  const allCatalogTopics = useMemo(() => meta?.topics ?? [], [meta]);

  const allTopicCards = useMemo(() => {
    void sessionTick;
    return buildTopicCardModels({
      topics: allCatalogTopics,
      strandsMeta: meta?.strands,
      masteryByCode,
      nodeByCode,
      readSession: (code) => readStudySession(user.id, code),
    });
  }, [allCatalogTopics, meta?.strands, masteryByCode, nodeByCode, user.id, sessionTick]);

  const gradeTopicCards = useMemo(
    () => allTopicCards.filter((t) => t.grade === selectedGrade),
    [allTopicCards, selectedGrade],
  );

  const gradeSummary = useMemo(
    () => summarizeGradeProgress(selectedGrade, gradeTopicCards),
    [selectedGrade, gradeTopicCards],
  );


  const filteredTopics = useMemo(
    () =>
      filterTopicCards(gradeTopicCards, {
        strand: selectedStrand,
        status: statusFilter,
        query: searchQuery,
      }),
    [gradeTopicCards, selectedStrand, statusFilter, searchQuery],
  );

  const strandGroups = useMemo(() => groupTopicsByStrand(filteredTopics), [filteredTopics]);

  const hasActiveFilters =
    selectedStrand !== 'all' || statusFilter !== 'all' || searchQuery.trim().length > 0;

  // Deep-link: #/chuyen-de?chuyen-de=CODE or ?topic=CODE
  const { query } = useRoute();
  const linkedTopic = query.get('chuyen-de') || query.get('topic');
  useEffect(() => {
    if (!linkedTopic || loading || !allCatalogTopics.length) return;
    openTopicByCode(linkedTopic, false);
    history.replaceState(null, '', '#/chuyen-de');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedTopic, loading, allCatalogTopics.length]);

  const openTopicByCode = (code: string, resumeStep = false) => {
    const target = allCatalogTopics.find((t) => t.code === code);
    if (!target) return;
    setSelectedGrade(target.grade);
    const saved = readStudySession(user.id, target.code);
    setInitialStep(resumeStep ? saved.currentStep : undefined);
    setActiveTopicCode(target.code);
    saveLastStudiedTopic(user.id, {
      code: target.code,
      name: target.name,
      subjectId: 'math',
      grade: target.grade,
      openedAt: Date.now(),
    });
    setSessionTick((t) => t + 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startPractice = async (topicCodes: string[], customCount = 10) => {
    if (!topicCodes.length) {
      toast('Vui lòng chọn ít nhất một chuyên đề.');
      return;
    }
    setBusy(true);
    try {
      const a = await post<any>('/api/practice/start', {
        mode: 'topic',
        topics: topicCodes,
        count: customCount,
      });
      go(`/thi/${a.id}`);
    } catch (err: any) {
      toast(err.message || 'Không thể bắt đầu luyện tập chuyên đề này.');
      setBusy(false);
    }
  };

  const handleEvidenceUpdated = () => {
    reload();
    reloadMap();
    setSessionTick((t) => t + 1);
  };

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedStrand('all');
    setStatusFilter('all');
  };

  if (loading && !activeTopicCode) return <Loading text="Đang tải danh sách chuyên đề…" />;
  if (error && !activeTopicCode) return <ErrorBox error={error} onRetry={reload} />;

  // Active Topic Workspace
  const activeCard = activeTopicCode ? allTopicCards.find((t) => t.code === activeTopicCode) : null;
  if (activeCard) {
    const seqList = filteredTopics.some((t) => t.code === activeCard.code)
      ? filteredTopics
      : gradeTopicCards;
    const activeIdx = Math.max(
      0,
      seqList.findIndex((t) => t.code === activeCard.code),
    );
    const activeStudyTopic: StudyTopic = {
      code: activeCard.code,
      grade: activeCard.grade,
      name: activeCard.name,
    };

    return (
      <TopicStudyWorkspace
        key={activeCard.code}
        topic={activeStudyTopic}
        subjectId="math"
        subjectName="Toán học"
        domainLabel={activeCard.strandLabel}
        topicIndex={activeIdx}
        totalTopics={seqList.length}
        initialStep={initialStep}
        masteryEntry={masteryByCode[activeCard.code]}
        busy={busy}
        onBack={() => {
          setActiveTopicCode(null);
          setSessionTick((t) => t + 1);
        }}
        onPrevTopic={
          activeIdx > 0 ? () => openTopicByCode(seqList[activeIdx - 1].code, false) : undefined
        }
        onNextTopic={
          activeIdx < seqList.length - 1
            ? () => openTopicByCode(seqList[activeIdx + 1].code, false)
            : undefined
        }
        onSelectTopicCode={(c) => openTopicByCode(c, false)}
        onStartPractice={(codes, c) => startPractice(codes, c)}
        onEvidenceUpdated={handleEvidenceUpdated}
      />
    );
  }

  return (
    <div className="su-page cd1-page">
      {/* 1. Clean Academic Header + Grade Switcher + Curriculum Progress */}
      <header className="cd1-header">
        <div className="cd1-header-top">
          <div className="cd1-header-copy">
            <h1>Chuyên đề</h1>
            <p className="cd1-subtitle">Học chắc kiến thức, làm chủ từng dạng toán.</p>
          </div>

          <div className="cd1-grade-seg" role="group" aria-label="Chọn khối lớp">
            {[12, 11, 10].map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={selectedGrade === g}
                className={`cd1-grade-btn ${selectedGrade === g ? 'is-active' : ''}`}
                onClick={() => setSelectedGrade(g)}
              >
                Lớp {g}
              </button>
            ))}
          </div>
        </div>

        <div className="cd1-progress-strip" aria-label="Tiến độ chương trình">
          <div className="cd1-progress-meta tabular-nums">
            <span className="cd1-progress-grade">Toán lớp {gradeSummary.grade}</span>
            <span className="cd1-dot" aria-hidden="true">·</span>
            <span>
              <strong>{gradeSummary.masteredTopics}/{gradeSummary.totalTopics}</strong> chuyên đề thành thạo
            </span>
            {gradeSummary.totalForms > 0 && (
              <>
                <span className="cd1-dot" aria-hidden="true">·</span>
                <span>{gradeSummary.totalForms} dạng bài</span>
              </>
            )}
            {gradeSummary.weakTopics > 0 && (
              <>
                <span className="cd1-dot" aria-hidden="true">·</span>
                <span className="cd1-meta-warn">{gradeSummary.weakTopics} cần củng cố</span>
              </>
            )}
          </div>

          <div className="cd1-progress-meter">
            <span className="cd1-progress-pct tabular-nums">{gradeSummary.overallPct}%</span>
            <div className="cd1-progress-track" aria-hidden="true">
              <span
                className="cd1-progress-fill"
                style={{ width: `${gradeSummary.overallPct}%` }}
              />
            </div>
          </div>
        </div>
      </header>


      {/* 3. Single-Row Search & Visible Filter Toolbar */}
      <div className="cd1-toolbar" role="search" aria-label="Tìm kiếm và lọc chuyên đề">
        <div className="cd1-search">
          <Search size={15} className="cd1-search-ico" aria-hidden="true" />
          <input
            type="text"
            className="cd1-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm chuyên đề, dạng bài (vd: ham so, tich phan)…"
            aria-label="Tìm kiếm chuyên đề"
          />
          {searchQuery && (
            <button
              type="button"
              className="cd1-search-clear"
              onClick={() => setSearchQuery('')}
              aria-label="Xóa từ khóa tìm kiếm"
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="cd1-toolbar-right">
          <select
            className="cd1-select"
            aria-label="Lọc theo mạch kiến thức"
            value={selectedStrand}
            onChange={(e) => setSelectedStrand(e.target.value as 'all' | StrandCode)}
          >
            <option value="all">Tất cả mạch</option>
            <option value="DS">{meta?.strands?.DS ?? STRAND_LABELS.DS}</option>
            <option value="HH">{meta?.strands?.HH ?? STRAND_LABELS.HH}</option>
            <option value="TK">{meta?.strands?.TK ?? STRAND_LABELS.TK}</option>
          </select>

          <select
            className="cd1-select"
            aria-label="Lọc theo mức độ nắm vững"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as TopicStatusFilter)}
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="weak">Cần củng cố ({gradeSummary.weakTopics})</option>
            <option value="learning">Đang tiến bộ ({gradeSummary.learningTopics})</option>
            <option value="mastered">Thành thạo ({gradeSummary.masteredTopics})</option>
            <option value="unattempted">Chưa học ({gradeSummary.unattemptedTopics})</option>
          </select>
        </div>
      </div>

      {/* 4. Strand-Grouped Topic Directory or Clean Empty State */}
      {filteredTopics.length === 0 ? (
        <section className="cd1-empty" aria-label="Không có kết quả phù hợp">
          <svg
            className="cd1-empty-svg"
            width="56"
            height="56"
            viewBox="0 0 56 56"
            fill="none"
            aria-hidden="true"
          >
            <rect
              x="8"
              y="10"
              width="32"
              height="36"
              rx="6"
              stroke="currentColor"
              strokeWidth="1.75"
              opacity="0.35"
            />
            <path
              d="M15 20h18M15 27h12M15 34h9"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              opacity="0.4"
            />
            <circle cx="38" cy="36" r="9" fill="var(--surface)" stroke="var(--primary)" strokeWidth="2" />
            <path d="M44.5 42.5L49 47" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <h2>Không tìm thấy chuyên đề phù hợp</h2>
          <p>
            Không có chuyên đề nào khớp với bộ lọc hiện tại ở Toán lớp {selectedGrade}.
          </p>
          {hasActiveFilters && (
            <button type="button" className="cd1-reset-btn" onClick={resetFilters}>
              Xóa bộ lọc
            </button>
          )}
        </section>
      ) : (
        <div className="cd1-strands">
          {strandGroups.map((group) => (
            <section
              key={group.code}
              className="cd1-strand-section"
              aria-labelledby={`strand-heading-${group.code}`}
            >
              <div className="cd1-strand-head">
                <h2 id={`strand-heading-${group.code}`} className="cd1-strand-title">
                  {group.label}
                </h2>
                <span className="cd1-strand-meta tabular-nums">
                  {group.topics.length} chuyên đề
                  {group.masteredCount > 0 ? ` · ${group.masteredCount} thành thạo` : ''}
                </span>
              </div>

              <div className="cd1-grid" role="list" aria-label={group.label}>
                {group.topics.map((topic) => {
                  const barPct =
                    topic.assessment.pct !== null
                      ? topic.assessment.pct
                      : topic.sessionPct > 0
                      ? topic.sessionPct
                      : 0;
                  const metaParts: string[] = [];
                  if (topic.assessment.pct !== null) {
                    metaParts.push(`${topic.assessment.pct}%`);
                    if (topic.assessment.evidenceText) metaParts.push(topic.assessment.evidenceText);
                  }
                  if (topic.formCount > 0) {
                    metaParts.push(`${topic.formCount} dạng bài`);
                  }
                  if (topic.assessment.pct === null && topic.questionCount > 0) {
                    metaParts.push(`${topic.questionCount} câu hỏi`);
                  }
                  if (metaParts.length === 0) {
                    metaParts.push('Lý thuyết & bài tập');
                  }

                  return (
                    <button
                      key={topic.code}
                      type="button"
                      role="listitem"
                      className="cd1-card"
                      onClick={() => openTopicByCode(topic.code, topic.hasActiveSession)}
                    >
                      <div className="cd1-card-top">
                        <span
                          className={`cd1-strand-icon is-${topic.strand.toLowerCase()}`}
                          aria-hidden="true"
                        >
                          <StrandGlyph strand={topic.strand} size={18} />
                        </span>

                        <div className="cd1-card-body">
                          <span className="cd1-card-title">{topic.name}</span>
                          <span className={`cd1-status is-${topic.statusKey}`}>
                            <StudyStatusIcon status={topic.statusKey} size={12} />
                            <span>
                              {topic.statusKey === 'unattempted' && topic.sessionPct > 0
                                ? `Đang học · ${topic.sessionPct}%`
                                : topic.assessment.label}
                            </span>
                          </span>
                        </div>
                      </div>

                      <div className="cd1-card-bar" aria-hidden="true">
                        <span
                          className={`cd1-card-bar-fill is-${topic.statusKey}`}
                          style={{ width: `${barPct}%` }}
                        />
                      </div>

                      <div className="cd1-card-foot">
                        <span className="cd1-card-meta tabular-nums">
                          {metaParts.join(' · ')}
                        </span>
                        <span className="cd1-card-cta">
                          {topic.hasActiveSession ? 'Tiếp tục' : 'Vào học'}
                          <ArrowRight size={13} aria-hidden="true" />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
