import { AtlasFilterBoard, AtlasPageKicker } from '../../ui/AtlasWorkflows';
import { matchesSearch } from '../../../shared/search.mjs';
import { useEffect, useMemo, useState } from 'react';
import { Check, Layers, Search, SlidersHorizontal, X } from 'lucide-react';
import { get, post } from '../../api';
import { ErrorBox, go, Loading, useApp, useAsync, useRoute } from '../../ui/kit';
import {
  getStudyStatusMeta,
  saveLastStudiedTopic,
  StudyStatusIcon,
} from '../../ui/selfstudy/TopicStudyHelpers';
import { StudyTopic, TopicStudyWorkspace } from './TopicStudyWorkspace';

// App chỉ dạy Toán THPT.
const SUBJECTS = [{ id: 'math', name: 'Toán học' }];

const DOMAINS: Record<'algebra' | 'geometry' | 'statistics', string> = {
  algebra: 'Đại số & Giải tích',
  geometry: 'Hình học & Đo lường',
  statistics: 'Xác suất & Thống kê',
};

function getTopicDomain(code: string): 'algebra' | 'geometry' | 'statistics' {
  if (['T10.HTL', 'T10.VECTO', 'T10.TOADOOXY', 'T11.SONGSONG', 'T11.VUONGGOC', 'T12.VECTOKG', 'T12.OXYZ'].includes(code)) {
    return 'geometry';
  }
  if (['T10.THONGKE', 'T10.TOHOP', 'T11.GHEPNHOM', 'T11.XACSUAT', 'T12.PHANTAN', 'T12.XSDK'].includes(code)) {
    return 'statistics';
  }
  return 'algebra';
}

type KnowledgeNodeSummary = {
  code: string;
  questionCount: number;
  mastery: number | null;
  status: string;
  lastAt: number | null;
};

export function SelfStudy() {
  const { meta, user, toast } = useApp();
  const { data, error, loading, reload } = useAsync(() => get<any>('/api/student/home'), []);
  const { data: kMap } = useAsync(
    () =>
      user.role === 'student'
        ? get<{ nodes: KnowledgeNodeSummary[] }>('/api/student/knowledge-map').catch(() => null)
        : Promise.resolve(null),
    [user.role],
  );

  const [selectedSubject, setSelectedSubject] = useState('math');
  const [selectedGrade, setSelectedGrade] = useState<number>(user.class?.grade ?? 12);
  const [selectedStrand, setSelectedStrand] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'weak' | 'learning' | 'mastered' | 'unattempted'>('all');
  const [multiPickMode, setMultiPickMode] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [count, setCount] = useState<number>(10);
  const [busy, setBusy] = useState(false);
  const [activeTopicCode, setActiveTopicCode] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);

  useEffect(() => {
    if (!filterOpen) return;
    const onDown = (ev: MouseEvent) => {
      if (!(ev.target as HTMLElement | null)?.closest('.nx-filter-anchor')) setFilterOpen(false);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setFilterOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [filterOpen]);

  const otherTopicsBySubject: Record<string, StudyTopic[]> = useMemo(() => ({}), []);

  const mastery = useMemo(() => {
    return Object.fromEntries((data?.mastery ?? []).map((m: any) => [m.topic, m]));
  }, [data]);

  const nodeByCode = useMemo(() => {
    return Object.fromEntries((kMap?.nodes ?? []).map((n) => [n.code, n]));
  }, [kMap]);

  const rawTopics = useMemo<StudyTopic[]>(() => {
    return selectedSubject === 'math'
      ? (meta?.topics ?? []).filter((t: any) => t.grade === selectedGrade)
      : (otherTopicsBySubject[selectedSubject] || []).filter((t) => t.grade === selectedGrade);
  }, [selectedSubject, selectedGrade, meta, otherTopicsBySubject]);

  const allSubjectTopics = useMemo<StudyTopic[]>(() => {
    return selectedSubject === 'math'
      ? meta?.topics ?? []
      : otherTopicsBySubject[selectedSubject] || [];
  }, [selectedSubject, meta, otherTopicsBySubject]);

  const stats = useMemo(() => {
    let mastered = 0;
    let learning = 0;
    let weak = 0;
    let unattempted = 0;
    for (const t of rawTopics) {
      const m = mastery[t.code];
      const val = m?.value ?? null;
      if (val === null) unattempted++;
      else if (val >= 0.75) mastered++;
      else if (val >= 0.5) learning++;
      else weak++;
    }
    const completionRatio = rawTopics.length > 0 ? mastered / rawTopics.length : 0;
    return { total: rawTopics.length, mastered, learning, weak, unattempted, completionRatio };
  }, [rawTopics, mastery]);

  const filteredTopics = useMemo(() => {
    return rawTopics.filter((t) => {
      if (selectedStrand !== 'all') {
        const metaTopic = (meta?.topics ?? []).find((x) => x.code === t.code);
        const strand = metaTopic?.strand ?? (getTopicDomain(t.code) === 'geometry' ? 'HH' : getTopicDomain(t.code) === 'statistics' ? 'TK' : 'DS');
        if (strand !== selectedStrand) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        if (!matchesSearch(t.name,q) && !matchesSearch(t.code,q)) return false;
      }

      if (statusFilter !== 'all') {
        const m = mastery[t.code];
        const val = m?.value ?? null;
        if (statusFilter === 'unattempted') return val === null;
        if (statusFilter === 'weak') return val !== null && val < 0.5;
        if (statusFilter === 'learning') return val !== null && val >= 0.5 && val < 0.75;
        if (statusFilter === 'mastered') return val !== null && val >= 0.75;
      }
      return true;
    });
  }, [rawTopics, selectedStrand, meta?.topics, searchQuery, statusFilter, mastery]);

  useEffect(() => {
    if (picked.length > 0 && selectedSubject === 'math') {
      setMultiPickMode(true);
    }
  }, [picked.length, selectedSubject]);

  // Mở thẳng một chuyên đề từ đường dẫn #/tu-hoc?chuyen-de=MÃ (từ Hồ sơ, báo cáo bài làm…)
  const { query } = useRoute();
  const linkedTopic = query.get('chuyen-de');
  useEffect(() => {
    if (!linkedTopic || loading || !(meta?.topics ?? []).length) return;
    openTopicByCode(linkedTopic);
    history.replaceState(null, '', '#/tu-hoc');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedTopic, loading, meta?.topics?.length]);

  if (loading) return <Loading text="Đang tải không gian tự học…" />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;

  const toggle = (code: string) => {
    setPicked((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
  };

  const startPractice = async (topicCodes: string[], customCount?: number) => {
    if (!topicCodes.length) {
      toast('Vui lòng chọn ít nhất một chủ đề.');
      return;
    }
    setBusy(true);
    try {
      const a = await post<any>('/api/practice/start', {
        mode: 'topic',
        topics: topicCodes,
        count: customCount ?? count,
      });
      go(`/thi/${a.id}`);
    } catch (err: any) {
      toast(err.message || 'Không thể bắt đầu luyện tập chủ đề này.');
      setBusy(false);
    }
  };

  const openTopicByCode = (code: string) => {
    const mathTopic = (meta?.topics ?? []).find((t) => t.code === code);
    const subjTarget = allSubjectTopics.find((t) => t.code === code) || mathTopic;
    if (subjTarget) {
      const nextSubject = mathTopic && selectedSubject !== 'math' ? 'math' : selectedSubject;
      if (nextSubject !== selectedSubject) {
        setSelectedSubject(nextSubject);
      }
      setSelectedGrade(subjTarget.grade);
      setActiveTopicCode(subjTarget.code);
      const record = {
        code: subjTarget.code,
        name: subjTarget.name,
        subjectId: nextSubject,
        grade: subjTarget.grade,
        openedAt: Date.now(),
      };
      saveLastStudiedTopic(user.id, record);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const currentSubj = SUBJECTS.find((s) => s.id === selectedSubject) ?? SUBJECTS[0];

  // Giao diện chi tiết bài học khi chọn 1 chủ đề
  const activeTopic = activeTopicCode ? allSubjectTopics.find((t) => t.code === activeTopicCode) : null;
  if (activeTopic) {
    const seqList = filteredTopics.some((t) => t.code === activeTopic.code) ? filteredTopics : rawTopics;
    const activeIdx = Math.max(0, seqList.findIndex((t) => t.code === activeTopic.code));
    const domain = selectedSubject === 'math' ? getTopicDomain(activeTopic.code) : 'algebra';
    const domainLabel = selectedSubject === 'math' ? DOMAINS[domain] : currentSubj.name;

    return (
      <TopicStudyWorkspace
        topic={activeTopic}
        subjectId={selectedSubject}
        subjectName={currentSubj.name}
        domainLabel={domainLabel}
        topicIndex={activeIdx}
        totalTopics={seqList.length}
        masteryEntry={mastery[activeTopic.code]}
        isPicked={picked.includes(activeTopic.code)}
        pickedCount={picked.length}
        busy={busy}
        onBack={() => setActiveTopicCode(null)}
        onPrevTopic={activeIdx > 0 ? () => openTopicByCode(seqList[activeIdx - 1].code) : undefined}
        onNextTopic={activeIdx < seqList.length - 1 ? () => openTopicByCode(seqList[activeIdx + 1].code) : undefined}
        onSelectTopicCode={openTopicByCode}
        onTogglePick={toggle}
        onStartPractice={(codes, c) => startPractice(codes, c)}
        onStartPickedPractice={(c) => startPractice(picked, c)}
        onEvidenceUpdated={reload}
      />
    );
  }

  return (
    <div className="selfstudy-shell su-page atlas-domain atlas-study">
      <header className="nx-header">
        <div className="nx-header-main">
          <AtlasPageKicker text="LEARNING / BẢN ĐỒ KIẾN THỨC"/><h1>Khám phá kiến thức</h1>
          <p className="nx-header-sub tabular-nums">
            Lớp {selectedGrade} · {stats.mastered}/{stats.total} chuyên đề thành thạo
          </p>
        </div>
        <div className="nx-header-actions">
          {selectedSubject === 'math' && (
            <button
              type="button"
              className={`btn ${multiPickMode ? 'primary' : ''}`}
              aria-pressed={multiPickMode}
              title="Chọn nhiều chủ đề để luyện chung một đề"
              onClick={() => {
                if (multiPickMode) {
                  setMultiPickMode(false);
                  setPicked([]);
                } else {
                  setMultiPickMode(true);
                }
              }}
            >
              <Layers size={15} aria-hidden="true" />
              {multiPickMode ? `Đang ghép (${picked.length})` : 'Ghép chủ đề luyện'}
            </button>
          )}
        </div>
      </header>

      <AtlasFilterBoard label={'Tiến độ kiến thức lớp '+selectedGrade} items={[
        {key:'all',label:'Tất cả',count:stats.total,hint:'Toàn bộ chuyên đề'},
        {key:'mastered',label:'Thành thạo',count:stats.mastered,hint:'Từ 75% trở lên'},
        {key:'learning',label:'Đang học',count:stats.learning,hint:'Từ 50% đến dưới 75%'},
        {key:'weak',label:'Cần củng cố',count:stats.weak,hint:'Dưới 50%'},
        {key:'unattempted',label:'Chưa học',count:stats.unattempted,hint:'Chưa có minh chứng'}
      ]} active={statusFilter} onSelect={v=>setStatusFilter(v as typeof statusFilter)} />
      <div className="atlas-strand-tabs" role="group" aria-label="Mạch kiến thức">
        {[['all','Tất cả mạch'],['DS','Đại số & Giải tích'],['HH','Hình học'],['TK','Xác suất & Thống kê']].map(([k,label])=><button key={k} type="button" aria-pressed={selectedStrand===k} onClick={()=>setSelectedStrand(k)}>{label}</button>)}
        <a href="#/math-lab" className="atlas-strand-lab">Mở Math Lab ↗</a>
      </div>
      <div className="nx-toolbar" role="search" aria-label="Lọc chuyên đề tự học">
        <label className="nx-search-wrap">
          <Search size={14} aria-hidden="true" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm chuyên đề…"
            aria-label="Tìm chuyên đề"
          />
          {searchQuery && (
            <button type="button" className="nx-search-clear" onClick={() => setSearchQuery('')} aria-label="Xóa tìm kiếm">
              <X size={13} aria-hidden="true" />
            </button>
          )}
        </label>

        <div className="nx-seg" role="group" aria-label="Chọn khối lớp">
          {[12, 11, 10].map((g) => (
            <button
              key={g}
              type="button"
              className={selectedGrade === g ? 'is-active' : ''}
              onClick={() => {
                setSelectedGrade(g);
                setPicked([]);
              }}
            >
              Lớp {g}
            </button>
          ))}
        </div>

        <div className="nx-filter-anchor">
          {(() => {
            const extraCount = (selectedStrand !== 'all' ? 1 : 0) + (statusFilter !== 'all' ? 1 : 0);
            return (
              <>
                <button
                  type="button"
                  className={`nx-filter-btn ${extraCount > 0 ? 'has-active' : ''}`}
                  aria-expanded={filterOpen}
                  onClick={() => setFilterOpen((v) => !v)}
                >
                  <SlidersHorizontal size={14} aria-hidden="true" />
                  <span>Lọc thêm</span>
                  {extraCount > 0 && <span className="nx-filter-badge">{extraCount}</span>}
                </button>
                {filterOpen && (
                  <div className="nx-filter-popover" role="dialog" aria-label="Lọc chuyên đề nâng cao">
                    <div className="nx-filter-group">
                      <label htmlFor="ss-strand-sel">Mạch kiến thức</label>
                      <select
                        id="ss-strand-sel"
                        className="nx-select"
                        value={selectedStrand}
                        onChange={(e) => setSelectedStrand(e.target.value)}
                      >
                        <option value="all">Mọi mạch kiến thức</option>
                        <option value="DS">Đại số &amp; Giải tích</option>
                        <option value="HH">Hình học &amp; Đo lường</option>
                        <option value="TK">Xác suất &amp; Thống kê</option>
                      </select>
                    </div>
                    <div className="nx-filter-group">
                      <label htmlFor="ss-status-sel">Trạng thái học tập</label>
                      <select
                        id="ss-status-sel"
                        className="nx-select"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value as any)}
                      >
                        <option value="all">Mọi trạng thái</option>
                        <option value="weak">Cần củng cố ({stats.weak})</option>
                        <option value="learning">Đang học ({stats.learning})</option>
                        <option value="mastered">Thành thạo ({stats.mastered})</option>
                        <option value="unattempted">Chưa học ({stats.unattempted})</option>
                      </select>
                    </div>
                    <div className="nx-filter-foot">
                      <button
                        type="button"
                        className="btn ghost sm"
                        disabled={extraCount === 0 && !searchQuery.trim()}
                        onClick={() => {
                          setSearchQuery('');
                          setSelectedStrand('all');
                          setStatusFilter('all');
                        }}
                      >
                        Đặt lại
                      </button>
                      <button type="button" className="btn primary sm" onClick={() => setFilterOpen(false)}>
                        Xong
                      </button>
                    </div>
                  </div>
                )}
              </>
            );
          })()}
        </div>
      </div>

      {filteredTopics.length === 0 ? (
        <div className="su-card su-empty">
          Không tìm thấy chủ đề phù hợp.{' '}
          <button
            type="button"
            className="su-link"
            onClick={() => {
              setSearchQuery('');
              setStatusFilter('all');
            }}
          >
            Đặt lại bộ lọc
          </button>
        </div>
      ) : (
        <div className="su-topic-grid" role="list" aria-label="Danh sách chủ đề tự học">
          {filteredTopics.map((topic) => {
            const m = mastery[topic.code];
            const pctVal = m ? Math.round(m.value * 100) : null;
            const statusMeta = getStudyStatusMeta(pctVal);
            const bankNode = nodeByCode[topic.code];
            const metaTopic = (meta?.topics ?? []).find((x) => x.code === topic.code);
            const formCount = metaTopic?.forms?.length ?? 0;
            const strandCode = metaTopic?.strand ?? (getTopicDomain(topic.code) === 'geometry' ? 'HH' : getTopicDomain(topic.code) === 'statistics' ? 'TK' : 'DS');
            const strandText = meta?.strands?.[strandCode] ?? DOMAINS[getTopicDomain(topic.code)];
            const isPicked = picked.includes(topic.code);
            const picking = multiPickMode && selectedSubject === 'math';
            const barColor =
              statusMeta.key === 'weak' ? 'var(--warn)' : statusMeta.key === 'mastered' ? 'var(--good)' : 'var(--primary)';

            return (
              <button
                key={topic.code}
                type="button"
                role="listitem"
                aria-pressed={picking ? isPicked : undefined}
                className={`su-card su-topic atlas-topic atlas-strand-${strandCode} ${isPicked ? 'is-picked' : ''}`}
                onClick={() => (picking ? toggle(topic.code) : openTopicByCode(topic.code))}
              >
                <span className="atlas-topic-mark" aria-hidden="true">{strandCode==='HH'?'△':strandCode==='TK'?'σ':'ƒ(x)'}</span>
                <div className="su-exam-top" style={{ alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0, textAlign: 'left' }}>
                    <div className="tiny muted" style={{ marginBottom: 2 }}>{strandText}</div>
                    <span className="su-topic-name">{topic.name}</span>
                  </div>
                  {picking ? (
                    <span className={`su-chip ${isPicked ? 'is-info' : ''}`}>
                      {isPicked ? <Check size={12} aria-hidden="true" /> : null}
                      {isPicked ? 'Đã chọn' : 'Chọn'}
                    </span>
                  ) : (
                    <span className={`ss-status-tag ${statusMeta.className}`}>
                      <StudyStatusIcon status={statusMeta.key} size={12} />
                      <span>{statusMeta.label}</span>
                    </span>
                  )}
                </div>
                <div className="su-bar">
                  <span style={{ width: `${pctVal ?? 0}%`, background: barColor }} />
                </div>
                <div className="su-topic-foot">
                  <span className="tabular-nums">
                    {pctVal !== null ? `${pctVal}% thành thạo` : 'Chưa học'}
                    {formCount > 0 ? ` · ${formCount} dạng bài` : ''}
                  </span>
                  {selectedSubject === 'math' && bankNode ? (
                    <span className="tabular-nums">{bankNode.questionCount} câu</span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* 4. Thanh luyện tập kết hợp nhiều chủ đề */}
      {picked.length > 0 && selectedSubject === 'math' && (
        <aside className="ss-floating-dock" role="region" aria-label="Thanh luyện tập kết hợp">
          <div className="ss-dock-info">
            <strong className="tabular-nums">Đã chọn {picked.length} chủ đề</strong>
            <span>Tạo nhanh đề luyện tập tổng hợp các chuyên đề đã chọn</span>
          </div>

          <div className="ss-dock-actions">
            <div className="ss-count-segmented" role="group" aria-label="Chọn số câu hỏi">
              {[5, 10, 15, 20].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`ss-count-btn tabular-nums ${count === n ? 'is-active' : ''}`}
                  onClick={() => setCount(n)}
                >
                  {n} câu
                </button>
              ))}
            </div>

            <button
              type="button"
              className="ss-btn ss-btn-sm"
              onClick={() => {
                setPicked([]);
                setMultiPickMode(false);
              }}
            >
              Bỏ chọn
            </button>

            <button
              type="button"
              className="ss-btn ss-btn-primary ss-btn-sm"
              disabled={busy}
              onClick={() => startPractice(picked)}
            >
              {busy ? 'Đang tạo đề…' : `Luyện ngay (${count} câu)`}
            </button>
          </div>
        </aside>
      )}
    </div>
  );
}
