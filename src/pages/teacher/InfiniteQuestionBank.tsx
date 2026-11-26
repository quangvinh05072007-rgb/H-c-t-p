import { useEffect, useRef, useState } from 'react';
import { Check, Eye, History, MessageSquare, MoreHorizontal, Search, Trash2, X } from 'lucide-react';
import { get, post } from '../../api';
import { MathText } from '../../ui/MathText';
import { formLabel, go, Loading, Modal, topicName, useApp, useAsync } from '../../ui/kit';
import { saveBuilderHandoff } from '../../utils/examHandoff';
import { useCurriculum } from '../../ui/OutcomePicker';

interface QuestionItem {
  id: number;
  type: 'mcq' | 'tf' | 'short';
  stem: string;
  options: string[];
  answer: any;
  explanation: string;
  topic: string;
  level: number;
  status: string;
  source: string;
  stats?: { n: number; p: number } | null;
  problems?: string[];
  explanationDraft?: string | null;
  approvals?: number[];
  sample?: number;
}

const TYPE_LABEL: Record<string, string> = {
  mcq: 'Trắc nghiệm',
  tf: 'Đúng / Sai',
  short: 'Trả lời ngắn',
};

const LEVEL_LABEL: Record<number, string> = {
  1: 'Biết',
  2: 'Hiểu',
  3: 'Vận dụng',
};

export function InfiniteQuestionBank({
  onEdit,
  onHistory,
  onDiscuss,
  onCreateExamFromIds,
  onCounts,
  classId = null,
  refreshKey = 0,
}: {
  onEdit?: (q: QuestionItem) => void;
  onHistory?: (id: number) => void;
  onDiscuss?: (id: number) => void;
  onCreateNew?: () => void;
  onCreateExamFromIds?: (ids: number[]) => void;
  onCounts?: (counts: { approved?: number; draft?: number }) => void;
  classId?: number | null;
  refreshKey?: number;
}) {
  const { meta, toast } = useApp();
  const curriculumAll = useCurriculum();
  const outcomeText: Record<string, string> = Object.fromEntries((curriculumAll.data?.outcomes ?? []).map((o) => [o.code, o.text]));
  const [usageOf, setUsageOf] = useState<number | null>(null);

  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [hasMore, setHasMore] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [offset, setOffset] = useState<number>(0);

  // Unified single-row Filter Bar state
  const [search, setSearch] = useState<string>('');
  const [status, setStatus] = useState<string>('all');
  const [type, setType] = useState<string>('');
  const [topic, setTopic] = useState<string>('');
  const [form, setForm] = useState<string>('');
  const [formOptions, setFormOptions] = useState<{ form: string; n: number }[]>([]);
  useEffect(() => {
    setForm('');
    if (!topic) return setFormOptions([]);
    get<{ forms: { form: string; n: number }[] }>(`/api/bank/forms?topic=${encodeURIComponent(topic)}`)
      .then((r) => setFormOptions(r.forms))
      .catch(() => setFormOptions([]));
  }, [topic]);
  const [grade, setGrade] = useState<string>('');
  const [level, setLevel] = useState<string>('');

  // Multi-select & bulk state
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [lastBulkId, setLastBulkId] = useState<number | null>(null);
  const [busyBulk, setBusyBulk] = useState(false);

  // Row ... dropdown & Quick Preview drawer
  const [openMenuId, setOpenMenuId] = useState<number | null>(null);
  const [previewQuestion, setPreviewQuestion] = useState<QuestionItem | null>(null);

  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (openMenuId === null) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (!(ev.target as HTMLElement | null)?.closest('.nx-menu-anchor')) {
        setOpenMenuId(null);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpenMenuId(null);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenuId]);

  const loadBatch = async (reset = false) => {
    if (loading && !reset) return;
    setLoading(true);

    const currentOffset = reset ? 0 : offset;
    const params = new URLSearchParams();
    params.set('limit', '25');
    params.set('offset', String(currentOffset));
    if (status) params.set('status', status);
    if (type) params.set('type', type);
    if (topic) params.set('topic', topic);
    if (form) params.set('form', form);
    if (grade) params.set('grade', grade);
    if (level) params.set('level', level);
    if (search.trim()) params.set('q', search.trim());

    try {
      const res = await get<any>(`/api/questions?${params.toString()}`);
      const newItems: QuestionItem[] = res.questions || [];
      setTotalCount(res.total ?? newItems.length);
      setHasMore(res.hasMore ?? newItems.length === 25);
      if (res.counts && onCounts) onCounts(res.counts);

      if (reset) {
        setQuestions(newItems);
        setOffset(newItems.length);
      } else {
        setQuestions((prev) => {
          const existing = new Set(prev.map((x) => x.id));
          return [...prev, ...newItems.filter((x) => !existing.has(x.id))];
        });
        setOffset(currentOffset + newItems.length);
      }
    } catch (err: any) {
      toast(err.message || 'Lỗi khi tải ngân hàng câu hỏi.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBatch(true);
  }, [status, type, topic, form, grade, level, search, refreshKey]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !loading) {
          loadBatch(false);
        }
      },
      { threshold: 0.1, rootMargin: '200px' },
    );

    if (sentinelRef.current) {
      observer.observe(sentinelRef.current);
    }

    return () => observer.disconnect();
  }, [hasMore, loading, offset]);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const approveIds = async (ids: number[]) => {
    if (!ids.length) return;
    setBusyBulk(true);
    try {
      const r = await post<any>('/api/questions/approve', { ids });
      toast(
        `Đã duyệt ${r.approved.length} câu${r.pending?.length ? `, ${r.pending.length} câu chờ lượt 2` : ''}${r.rejected?.length ? `, ${r.rejected.length} câu thiếu thông tin` : ''}.`,
      );
      setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
      loadBatch(true);
    } catch (e: any) {
      toast(e.message || 'Không duyệt được câu hỏi.');
    } finally {
      setBusyBulk(false);
    }
  };

  const handleBulkUpdate = async (action: 'set_topic' | 'set_level', value: string) => {
    if (!value || !selectedIds.length) return;
    setBusyBulk(true);
    try {
      const r = await post<any>('/api/questions/bulk', { ids: selectedIds, action, value });
      setLastBulkId(r.batchId);
      toast(`Đã cập nhật ${r.changed} câu hỏi.`);
      loadBatch(true);
    } catch (e: any) {
      toast(e.message || 'Không cập nhật hàng loạt được.');
    } finally {
      setBusyBulk(false);
    }
  };

  const handleUndoBulk = async () => {
    if (!lastBulkId) return;
    try {
      const r = await post<any>(`/api/questions/bulk/${lastBulkId}/undo`, {});
      toast(`Đã hoàn tác ${r.restored} câu hỏi.`);
      setLastBulkId(null);
      loadBatch(true);
    } catch (e: any) {
      toast(e.message || 'Không hoàn tác được.');
    }
  };

  const archiveIds = async (ids: number[]) => {
    if (!ids.length) return;
    if (!confirm(`Ẩn ${ids.length} câu khỏi ngân hàng? Đề cũ đã dùng câu này vẫn giữ nguyên.`)) return;
    setBusyBulk(true);
    try {
      await post('/api/questions/archive', { ids });
      toast(`Đã ẩn ${ids.length} câu hỏi.`);
      setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
      if (previewQuestion && ids.includes(previewQuestion.id)) setPreviewQuestion(null);
      loadBatch(true);
    } catch (e: any) {
      toast(e.message || 'Lỗi khi ẩn câu hỏi.');
    } finally {
      setBusyBulk(false);
    }
  };

  const handleOpenInBuilder = async () => {
    if (!selectedIds.length) return;
    setBusyBulk(true);
    try {
      await post('/api/questions/approve', { ids: selectedIds }).catch(() => {});
      const chosen = questions.filter((q) => selectedIds.includes(q.id));
      const questionsMap: Record<number, any> = {};
      for (const q of chosen) questionsMap[q.id] = q;
      saveBuilderHandoff({
        title: `Đề chọn lọc từ ngân hàng (${chosen.length} câu)`,
        durationMin: Math.max(15, Math.round(chosen.length * 2)),
        items: chosen.map((q) => ({
          qid: q.id,
          type: q.type,
          topic: q.topic,
          level: q.level,
        })),
        questions: questionsMap,
        classId,
        source: 'bank',
      });
      go(`/ra-de?handoff=1${classId ? `&classId=${classId}` : ''}`);
    } catch (e: any) {
      toast(e.message || 'Không chuyển được sang Xưởng A4.');
    } finally {
      setBusyBulk(false);
    }
  };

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

  const extraFilterCount =
    (topic ? 1 : 0) +
    (form ? 1 : 0) +
    (type ? 1 : 0) +
    (level ? 1 : 0) +
    (status !== 'all' ? 1 : 0);
  const hasFilters = Boolean(search.trim() || grade || extraFilterCount > 0);
  const clearFilters = () => {
    setSearch('');
    setTopic('');
    setForm('');
    setGrade('');
    setType('');
    setLevel('');
    setStatus('all');
  };

  const allLoadedSelected = questions.length > 0 && questions.every((q) => selectedIds.includes(q.id));

  return (
    <div className="stack" style={{ position: 'relative', gap: 12 }}>
      {/* STRICT MAX-3-CONTROLS TOOLBAR: Search + Grade Tabs + Lọc thêm Popover */}
      <div className="nx-toolbar" role="search" aria-label="Lọc câu hỏi">
        <label className="nx-search-wrap">
          <Search size={14} aria-hidden="true" />
          <input
            type="text"
            placeholder="Tìm câu hỏi, công thức…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Tìm câu hỏi"
          />
          {search && (
            <button type="button" className="nx-search-clear" onClick={() => setSearch('')} aria-label="Xóa tìm kiếm">
              <X size={13} aria-hidden="true" />
            </button>
          )}
        </label>

        <div className="nx-seg" role="tablist" aria-label="Chọn nhanh khối lớp">
          {[
            { key: '', label: 'Tất cả' },
            { key: '12', label: 'Lớp 12' },
            { key: '11', label: 'Lớp 11' },
            { key: '10', label: 'Lớp 10' },
          ].map((g) => (
            <button
              key={g.key || 'all'}
              type="button"
              role="tab"
              aria-selected={grade === g.key}
              className={grade === g.key ? 'is-active' : ''}
              onClick={() => setGrade(g.key)}
            >
              {g.label}
            </button>
          ))}
        </div>

        <div className="nx-filter-anchor" style={{ marginLeft: 'auto', gap: 10 }}>
          <span className="tiny muted tabular-nums">{questions.length}/{totalCount} câu</span>
          <button
            type="button"
            className={`nx-filter-btn ${extraFilterCount > 0 ? 'has-active' : ''}`}
            aria-expanded={filterOpen}
            onClick={() => setFilterOpen((v) => !v)}
          >
            <span>Lọc thêm</span>
            {extraFilterCount > 0 && <span className="nx-filter-badge">{extraFilterCount}</span>}
          </button>

          {filterOpen && (
            <div className="nx-filter-popover" role="dialog" aria-label="Bộ lọc nâng cao câu hỏi">
              <label className="nx-filter-field">
                Chuyên đề
                <select className="nx-select" value={topic} onChange={(e) => setTopic(e.target.value)}>
                  <option value="">Mọi chuyên đề</option>
                  {meta.topics.map((t) => (
                    <option key={t.code} value={t.code}>
                      Lớp {t.grade}: {t.name}
                    </option>
                  ))}
                </select>
              </label>

              {formOptions.length > 0 && (
                <label className="nx-filter-field">
                  Dạng bài chuẩn
                  <select className="nx-select" value={form} onChange={(e) => setForm(e.target.value)}>
                    <option value="">Mọi dạng bài</option>
                    {formOptions.map((f) => (
                      <option key={f.form} value={f.form}>{formLabel(meta, f.form)} ({f.n})</option>
                    ))}
                  </select>
                </label>
              )}

              <label className="nx-filter-field">
                Dạng câu hỏi
                <select className="nx-select" value={type} onChange={(e) => setType(e.target.value)}>
                  <option value="">Mọi dạng câu</option>
                  <option value="mcq">Trắc nghiệm</option>
                  <option value="tf">Đúng / Sai</option>
                  <option value="short">Trả lời ngắn</option>
                </select>
              </label>

              <label className="nx-filter-field">
                Mức độ nhận thức
                <select className="nx-select" value={level} onChange={(e) => setLevel(e.target.value)}>
                  <option value="">Mọi mức độ</option>
                  <option value="1">Biết</option>
                  <option value="2">Hiểu</option>
                  <option value="3">Vận dụng</option>
                </select>
              </label>

              <label className="nx-filter-field">
                Trạng thái duyệt
                <select className="nx-select" value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="all">Mọi trạng thái</option>
                  <option value="approved">Đã duyệt</option>
                  <option value="draft">Bản nháp</option>
                </select>
              </label>

              <div className="nx-filter-popover-foot">
                <span className="tiny muted">{totalCount} câu khớp</span>
                {hasFilters && (
                  <button type="button" className="btn ghost sm" onClick={() => { clearFilters(); setFilterOpen(false); }}>
                    Xóa lọc
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Contextual Batch Action Bar — ONLY rendered when user selects rows (or can undo) */}
      {(selectedIds.length > 0 || lastBulkId) && (
        <div className="teacher-batch-bar">
          <label className="row tiny strong" style={{ gap: 6, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={allLoadedSelected}
              onChange={() => setSelectedIds(allLoadedSelected ? [] : questions.map((q) => q.id))}
            />
            Đã chọn {selectedIds.length} câu
          </label>
          {selectedIds.length > 0 && (
            <>
              <button type="button" className="btn sm" disabled={busyBulk} onClick={handleOpenInBuilder}>
                Đưa vào Xưởng A4
              </button>
              {onCreateExamFromIds && (
                <button type="button" className="btn sm" disabled={busyBulk} onClick={() => onCreateExamFromIds(selectedIds)}>
                  Lưu thành đề mới
                </button>
              )}
              <button type="button" className="btn good sm" disabled={busyBulk} onClick={() => approveIds(selectedIds)}>
                Duyệt
              </button>
              <select
                className="nx-select"
                style={{ height: 30, fontSize: 12 }}
                value=""
                disabled={busyBulk}
                onChange={(e) => handleBulkUpdate('set_topic', e.target.value)}
                aria-label="Đổi chuyên đề hàng loạt"
              >
                <option value="">Đổi chuyên đề…</option>
                {meta.topics.map((t) => (
                  <option key={t.code} value={t.code}>{t.name}</option>
                ))}
              </select>
              <select
                className="nx-select"
                style={{ height: 30, fontSize: 12 }}
                value=""
                disabled={busyBulk}
                onChange={(e) => handleBulkUpdate('set_level', e.target.value)}
                aria-label="Đổi mức độ hàng loạt"
              >
                <option value="">Đổi mức độ…</option>
                {[1, 2, 3].map((l) => (
                  <option key={l} value={l}>{LEVEL_LABEL[l]}</option>
                ))}
              </select>
              <button type="button" className="btn danger sm" disabled={busyBulk} onClick={() => archiveIds(selectedIds)}>
                Ẩn
              </button>
              <button type="button" className="btn ghost sm" onClick={() => setSelectedIds([])}>
                Bỏ chọn
              </button>
            </>
          )}
          {lastBulkId && (
            <button type="button" className="btn sm" style={{ marginLeft: 'auto' }} onClick={handleUndoBulk}>
              Hoàn tác
            </button>
          )}
        </div>
      )}

      {usageOf !== null && <QuestionUsageModal qid={usageOf} onClose={() => setUsageOf(null)} />}

      {/* Full-Width Calm Questions Stream (Max 3 quiet metadata items per row) */}
      {!loading && questions.length === 0 ? (
        <div className="su-card su-empty">
          <div style={{ marginBottom: 8 }}>Không tìm thấy câu hỏi nào khớp bộ lọc hiện tại.</div>
          {hasFilters && (
            <button type="button" className="btn sm" onClick={clearFilters}>
              Xóa bộ lọc
            </button>
          )}
        </div>
      ) : (
        <div className="su-card su-bank-list">
          {questions.map((q) => {
            const isPreview = previewQuestion?.id === q.id;
            const isChecked = selectedIds.includes(q.id);
            const quietMeta = [
              TYPE_LABEL[q.type] || q.type,
              LEVEL_LABEL[q.level] || `Mức ${q.level}`,
              topicName(meta, q.topic),
            ].filter(Boolean);

            return (
              <div
                key={q.id}
                className={`su-bank-row ${isChecked ? 'is-checked' : ''} ${isPreview ? 'is-preview' : ''}`}
                onClick={() => setPreviewQuestion(q)}
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => toggleSelect(q.id)}
                  aria-label={`Chọn câu #${q.id}`}
                />
                <div className="su-row-main">
                  <div className="su-bank-stem">
                    <MathText text={q.stem.replace(/\[\[img:\d+\]\]/g, '[hình]').replace(/\s+/g, ' ')} />
                  </div>
                  <div className="su-row-meta tabular-nums" style={{ gap: 8 }}>
                    <span className="nx-status" style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                      <span className={`nx-dot ${q.status === 'approved' ? 'is-good' : 'is-warn'}`} aria-hidden="true" />
                      {q.status === 'approved' ? 'Đã duyệt' : 'Nháp'}
                    </span>
                    <span>{'· '}{quietMeta.join(' · ')}</span>
                    {(q as any).usedIn > 0 && (
                      <button
                        type="button"
                        className="su-link"
                        style={{ fontSize: 12, color: 'var(--ink-3)' }}
                        onClick={(ev) => { ev.stopPropagation(); setUsageOf(q.id); }}
                        title="Xem câu này nằm trong những đề nào"
                      >
                        {'· '}Trong {(q as any).usedIn} đề
                      </button>
                    )}
                  </div>
                </div>
                <div className="su-bank-actions" onClick={(e) => e.stopPropagation()}>
                  {onEdit ? (
                    <button type="button" className="btn sm" onClick={() => onEdit(q)}>Sửa</button>
                  ) : (
                    <button type="button" className="btn sm" onClick={() => setPreviewQuestion(q)}>Xem</button>
                  )}
                  <div className="nx-menu-anchor">
                    <button
                      type="button"
                      className="nx-more-btn"
                      aria-label={`Thao tác cho câu #${q.id}`}
                      aria-expanded={openMenuId === q.id}
                      onClick={() => setOpenMenuId(openMenuId === q.id ? null : q.id)}
                    >
                      <MoreHorizontal size={15} aria-hidden="true" />
                    </button>
                    {openMenuId === q.id && (
                      <div className="nx-more-menu" role="menu">
                        <button
                          type="button"
                          role="menuitem"
                          className="nx-more-item"
                          onClick={() => {
                            setOpenMenuId(null);
                            setPreviewQuestion(q);
                          }}
                        >
                          <Eye size={14} aria-hidden="true" /> Xem đề &amp; lời giải
                        </button>
                        {q.status === 'draft' && (
                          <button
                            type="button"
                            role="menuitem"
                            className="nx-more-item"
                            onClick={() => {
                              setOpenMenuId(null);
                              approveIds([q.id]);
                            }}
                          >
                            <Check size={14} aria-hidden="true" /> Duyệt câu hỏi
                          </button>
                        )}
                        {onDiscuss && (
                          <button
                            type="button"
                            role="menuitem"
                            className="nx-more-item"
                            onClick={() => {
                              setOpenMenuId(null);
                              onDiscuss(q.id);
                            }}
                          >
                            <MessageSquare size={14} aria-hidden="true" /> Góp ý
                          </button>
                        )}
                        {onHistory && (
                          <button
                            type="button"
                            role="menuitem"
                            className="nx-more-item"
                            onClick={() => {
                              setOpenMenuId(null);
                              onHistory(q.id);
                            }}
                          >
                            <History size={14} aria-hidden="true" /> Lịch sử phiên bản
                          </button>
                        )}
                        <div className="nx-more-divider" />
                        <button
                          type="button"
                          role="menuitem"
                          className="nx-more-item is-danger"
                          onClick={() => {
                            setOpenMenuId(null);
                            archiveIds([q.id]);
                          }}
                        >
                          <Trash2 size={14} aria-hidden="true" /> Ẩn câu hỏi
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Infinite Scroll Sentinel */}
      <div ref={sentinelRef} style={{ height: 48, display: 'grid', placeItems: 'center' }}>
        {loading && <Loading text="Đang tải thêm câu hỏi…" />}
        {!loading && !hasMore && questions.length > 0 && (
          <span className="tiny muted tabular-nums">Đã hiển thị toàn bộ {totalCount} câu hỏi khớp bộ lọc</span>
        )}
      </div>

      {/* Quick Preview Slide-out Panel */}
      {previewQuestion && (
        <div className="quick-preview-panel">
          <div className="row between mb" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 12 }}>
            <div className="meta-inline-line">
              <strong className="tabular-nums" style={{ color: 'var(--ink)' }}>#{previewQuestion.id}</strong>
              <span>·</span>
              <span>{TYPE_LABEL[previewQuestion.type] || previewQuestion.type}</span>
              <span>·</span>
              <span>{LEVEL_LABEL[previewQuestion.level] || ''}</span>
            </div>
            <button type="button" className="btn ghost sm" onClick={() => setPreviewQuestion(null)}>
              <X size={14} aria-hidden="true" /> Đóng
            </button>
          </div>

          <div className="tiny muted mb strong">
            {topicName(meta, previewQuestion.topic)}
            {(previewQuestion as any).form ? ` · ${formLabel(meta, (previewQuestion as any).form)}` : ''}
          </div>

          <div className="mb" style={{ fontSize: 15.5, lineHeight: 1.55, color: 'var(--ink)' }}>
            <MathText as="div" text={previewQuestion.stem} />
          </div>

          {previewQuestion.type !== 'short' && (
            <div className="stack mb" style={{ gap: 8 }}>
              {previewQuestion.options?.map((opt, i) => {
                const ok =
                  previewQuestion.type === 'mcq'
                    ? previewQuestion.answer === i
                    : Array.isArray(previewQuestion.answer)
                    ? previewQuestion.answer[i]
                    : null;
                return (
                  <div
                    key={i}
                    className="card flat"
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      background: ok ? 'var(--good-soft)' : 'var(--surface-2)',
                      border: ok ? '1px solid var(--good)' : '1px solid var(--line)',
                      color: 'var(--ink)',
                    }}
                  >
                    <b>{previewQuestion.type === 'mcq' ? 'ABCD'[i] + '.' : 'abcd'[i] + ')'}</b> <MathText text={opt} />
                    {ok && (
                      <span className="small strong" style={{ marginLeft: 8, color: 'var(--good)' }}>
                        ✓ Đúng
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {previewQuestion.type === 'short' && (
            <div className="card flat mb" style={{ background: 'var(--surface-2)', padding: 12, borderRadius: 10, color: 'var(--ink)' }}>
              Đáp án số: <b>{String(previewQuestion.answer ?? '—')}</b>
            </div>
          )}

          {previewQuestion.explanation && (
            <div className="feedback-box" style={{ background: 'var(--primary-soft)', border: '1px solid var(--line-strong)', color: 'var(--ink)' }}>
              <div className="strong small mb" style={{ color: 'var(--primary)' }}>Lời giải chi tiết</div>
              <MathText as="div" text={previewQuestion.explanation} />
            </div>
          )}

          <div className="row between mt" style={{ paddingTop: 14, borderTop: '1px solid var(--line)' }}>
            {onEdit && (
              <button
                type="button"
                className="btn sm"
                onClick={() => {
                  onEdit(previewQuestion);
                  setPreviewQuestion(null);
                }}
              >
                Chỉnh sửa câu này
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Câu này đang nằm trong những đề nào; đề nào còn dùng nội dung cũ của câu (câu đã sửa sau khi ra đề). */
function QuestionUsageModal({ qid, onClose }: { qid: number; onClose: () => void }) {
  const { data, error, loading } = useAsync(() => get<any>(`/api/questions/${qid}/usage`), [qid]);
  return (
    <Modal title={`Câu #${qid} nằm trong các đề`} onClose={onClose} width={560}>
      {loading ? (
        <div className="su-row-meta">Đang tải…</div>
      ) : error ? (
        <div className="su-row-meta">{error}</div>
      ) : (
        <div className="su-list">
          {(data?.exams ?? []).map((e: any) => (
            <a key={e.id} className="su-row" href={`#/de-thi/${e.id}`} style={{ textDecoration: 'none', color: 'inherit', padding: '8px 0' }}>
              <div className="su-row-main">
                <div className="su-row-title">{e.title}{e.version > 1 ? ` (v${e.version})` : ''}</div>
                <div className="su-row-meta">
                  Câu {e.position}{e.part ? ` · Phần ${e.part}` : ''}{e.assigned ? ` · đã giao ${e.assigned} lần` : ''}{e.official ? ' · đề chính thức' : ''}
                  {e.outdated && <span className="su-chip is-warn">Đề đang dùng nội dung cũ của câu</span>}
                </div>
              </div>
            </a>
          ))}
          {(data?.exams ?? []).length === 0 && <div className="su-row-meta">Câu chưa nằm trong đề nào.</div>}
        </div>
      )}
    </Modal>
  );
}
