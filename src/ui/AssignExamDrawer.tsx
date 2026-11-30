import { useEffect, useState } from 'react';
import { Check, Clock, Send, Users, X } from 'lucide-react';
import { get, post } from '../api';
import { ErrorBox, go, Loading, useApp, useAsync } from './kit';

const toLocal = (ms: number) => {
  const d = new Date(ms - new Date().getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
};

export interface AssignExamDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  examId: number;
  examTitle: string;
  durationMin?: number;
  defaultClassId?: number | null;
  onAssigned?: (classIds: number[]) => void;
  embedded?: boolean;
}

export function AssignExamDrawer({
  isOpen,
  onClose,
  examId,
  examTitle,
  durationMin = 90,
  defaultClassId = null,
  onAssigned,
  embedded = false,
}: AssignExamDrawerProps) {
  const { toast, user } = useApp();
  const { data, error, loading, reload } = useAsync(
    () => (isOpen ? get<{ classes: any[] }>('/api/classes') : Promise.resolve({ classes: [] })),
    [isOpen],
  );

  const [classIds, setClassIds] = useState<number[]>(defaultClassId ? [defaultClassId] : []);
  const [mode, setMode] = useState<'exam' | 'homework'>('exam');
  const [writtenWork, setWrittenWork] = useState(false);
  const [maxAttempts, setMaxAttempts] = useState(1);
  const [sharedExam, setSharedExam] = useState(false);
  const [lifecycle, setLifecycle] = useState<'published' | 'draft'>('published');
  const [openAt, setOpenAt] = useState(() => toLocal(Date.now()));
  const [closeAt, setCloseAt] = useState(() => toLocal(Date.now() + 7 * 86400000));
  const [duration, setDuration] = useState<number>(durationMin);
  const [variantMode, setVariantMode] = useState<'per_student' | 'random' | 'list'>('per_student');
  const [variantList, setVariantList] = useState<Record<number, string>>({});
  const [targeted, setTargeted] = useState(false);
  const [studentIds, setStudentIds] = useState<number[]>([]);
  const roster = useAsync(async () => {
    if (!isOpen || (!targeted && variantMode !== 'list')) return [];
    const classrooms = await Promise.all(classIds.map(id => get<{ students: { id: number; name?: string; display_name?: string; displayName?: string }[] }>(`/api/classes/${id}`)));
    return [...new Map(classrooms.flatMap(room => room.students ?? []).map(student => [student.id, student])).values()];
  }, [isOpen, targeted, variantMode, classIds.join(',')]);
  const variants = useAsync(async () => isOpen && variantMode === 'list' ? (await get(`/api/exams/${examId}`)).exam.variants as string[] : [], [isOpen, variantMode, examId]);
  const [showResult, setShowResult] = useState<'score_only_until_close' | 'after_close' | 'after_submit'>('score_only_until_close');
  const [resultCustom, setResultCustom] = useState(false);
  const [busy, setBusy] = useState(false);

  const selectMode = (next: 'exam' | 'homework') => {
    setMode(next);
    if (!resultCustom) {
      setShowResult(next === 'exam' ? 'score_only_until_close' : 'after_submit');
    }
  };

  useEffect(() => {
    setTargeted(false);
    setMaxAttempts(1);
    setSharedExam(false);
    setLifecycle('published');
    setStudentIds([]);
    setVariantList({});
  }, [isOpen, examId]);

  useEffect(() => {
    setDuration(durationMin);
  }, [durationMin, examId]);

  useEffect(() => {
    if (defaultClassId && isOpen) {
      setClassIds((prev) => (prev.includes(defaultClassId) ? prev : [...prev, defaultClassId]));
    }
  }, [defaultClassId, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const classes = (data?.classes ?? []).filter(c => !c.archived_at);
  const validSelected = classIds.filter((cid) => classes.some((c: any) => c.id === cid));
  const attemptLimit = mode === 'homework' && writtenWork ? 1 : maxAttempts;

  const toggleClass = (cid: number) => {
    setClassIds((prev) => (prev.includes(cid) ? prev.filter((x) => x !== cid) : [...prev, cid]));
  };

  const handleSubmit = async (stayHere = false) => {
    if (!validSelected.length) {
      toast('Vui lòng chọn ít nhất một lớp học.');
      return;
    }
    if (busy || ((targeted || variantMode === 'list') && (roster.loading || roster.error)) ||
        (variantMode === 'list' && (variants.loading || variants.error))) return;
    const selected = (roster.data ?? []).filter(student => studentIds.includes(student.id)).map(student => student.id);
    if (targeted && !selected.length) {
      toast('Chọn ít nhất một học sinh nhận bài.');
      return;
    }
    if (!openAt || !closeAt || !(new Date(closeAt).getTime() > new Date(openAt).getTime())) { toast('Giờ đóng phải sau giờ mở.'); return; }
    setBusy(true);
    try {
      const created = await post<{ ids: number[]; sharedExamId?: number }>('/api/assignments', {
        examId,
        classIds: validSelected,
        sharedExam: sharedExam && validSelected.length >= 2,
        studentIds: targeted ? selected : undefined,
        mode,
        lifecycle,
        maxAttempts: attemptLimit,
        writtenWork: mode === 'homework' && writtenWork,
        variantMode,
        variantList: variantMode === 'list' ? Object.fromEntries((roster.data ?? []).filter(s => variantList[s.id] && (!targeted || selected.includes(s.id))).map(s => [s.id, variantList[s.id]])) : undefined,
        openAt: new Date(openAt).getTime(),
        closeAt: new Date(closeAt).getTime(),
        durationMin: mode === 'exam' ? Math.max(5, Number(duration) || durationMin) : durationMin,
        showResult,
      });
      if (lifecycle === 'draft') toast('Đã lưu bản nháp.');
      else toast(`Đã giao đề "${examTitle}" cho ${targeted ? `${selected.length} học sinh` : `${validSelected.length} lớp`}.`);
      onAssigned?.(validSelected);
      onClose();
      if (created.sharedExamId || (lifecycle === 'draft' && created.ids.length === 1)) {
        go(user?.role === 'admin' ? `/bai-giao/${created.ids[0]}` : `/lop/${validSelected[0]}/ket-qua/${created.ids[0]}`);
      } else if (!stayHere) {
        go(validSelected.length === 1 ? `/lop/${validSelected[0]}/bai-giao` : '/lop-hoc');
      }
    } catch (e: any) {
      toast(e.message || 'Không giao được bài cho lớp.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={embedded ? "no-print card" : "assign-drawer-backdrop no-print"}
      role={embedded ? "region" : "dialog"}
      aria-modal={embedded ? undefined : true}
      aria-labelledby="assign-drawer-title"
      onClick={(e) => {
        if (!embedded && e.target === e.currentTarget) onClose();
      }}
    >
      <aside className={embedded ? "stack" : "assign-drawer-panel"}>
        <header className="assign-drawer-head">
          <div style={{ minWidth: 0 }}>
            <span className="assign-drawer-kicker">Giao đề tức thì</span>
            <h2 id="assign-drawer-title">{examTitle}</h2>
          </div>
          <button type="button" className="btn ghost sm" onClick={onClose} aria-label="Đóng ngăn kéo giao bài">
            <X size={16} />
          </button>
        </header>

        <div className="assign-drawer-body stack" style={{ gap: 16 }}>
          {loading ? (
            <Loading text="Đang tải danh sách lớp…" />
          ) : error ? (
            <ErrorBox error={error} onRetry={reload} />
          ) : (
            <>
              <section className="stack" style={{ gap: 8 }}>
                <div className="row between" style={{ alignItems: 'center' }}>
                  <label className="small strong">Chọn lớp nhận bài ({validSelected.length} đã chọn)</label>
                  {classes.length > 1 && (
                    <button
                      type="button"
                      className="btn ghost sm"
                      style={{ fontSize: 12 }}
                      onClick={() =>
                        setClassIds(validSelected.length === classes.length ? [] : classes.map((c: any) => c.id))
                      }
                    >
                      {validSelected.length === classes.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
                    </button>
                  )}
                </div>

                {classes.length === 0 ? (
                  <div className="alert warn small">Bạn chưa phụ trách lớp nào. Hãy tạo lớp trước ở mục Lớp học.</div>
                ) : (
                  <div className="assign-class-grid">
                    {classes.map((c: any) => {
                      const checked = validSelected.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => toggleClass(c.id)}
                          className={`assign-class-tile ${checked ? 'is-checked' : ''}`}
                          aria-pressed={checked}
                        >
                          <div className="assign-class-check">
                            {checked && <Check size={13} />}
                          </div>
                          <div style={{ minWidth: 0, textAlign: 'left', flex: 1 }}>
                            <div className="assign-class-name">{c.name}</div>
                            <div className="assign-class-meta tabular-nums">
                              <Users size={11} /> {c.students ?? 0} học sinh · Khối {c.grade || 12}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {validSelected.length >= 2 && <label className="small">
                <input type="checkbox" checked={sharedExam} onChange={event => setSharedExam(event.target.checked)} /> Tổ chức thành một kỳ thi chung
              </label>}
              <fieldset className="stack" style={{ gap: 8 }}>
                <legend className="small strong">Người nhận bài</legend>
                <label className="small">
                  <input type="checkbox" checked={targeted} onChange={event => setTargeted(event.target.checked)} /> Chỉ giao cho học sinh được chọn
                </label>
                {targeted && (roster.loading ? <Loading text="Đang tải danh sách học sinh…" /> : roster.error
                  ? <ErrorBox error={roster.error} onRetry={roster.reload} />
                  : (roster.data ?? []).length ? (roster.data ?? []).map(student => (
                    <label key={student.id} className="small">
                      <input type="checkbox" checked={studentIds.includes(student.id)}
                        onChange={event => setStudentIds(current => event.target.checked ? [...current, student.id] : current.filter(id => id !== student.id))} />
                      {' '}{student.name ?? student.display_name ?? student.displayName ?? `#${student.id}`}
                    </label>
                  )) : <p className="small muted">Chọn lớp có học sinh để lập danh sách người nhận.</p>)}
              </fieldset>

              <section className="stack" style={{ gap: 8 }}>
                <label className="small strong">Hình thức giao bài</label>
                <div className="seg" style={{ width: '100%', display: 'flex' }}>
                  <button
                    type="button"
                    style={{ flex: 1 }}
                    className={mode === 'exam' ? 'on' : ''}
                    onClick={() => selectMode('exam')}
                  >
                    Thi online (tính giờ)
                  </button>
                  <button
                    type="button"
                    style={{ flex: 1 }}
                    className={mode === 'homework' ? 'on' : ''}
                    onClick={() => selectMode('homework')}
                  >
                    Bài tập tự luyện
                  </button>
                </div>
              </section>

              <section className="grid-2" style={{ gap: 10 }}>
                <div className="field">
                  <label htmlFor="drawer-open-at">Mở đề lúc</label>
                  <input
                    id="drawer-open-at"
                    className="input"
                    type="datetime-local"
                    value={openAt}
                    onChange={(e) => setOpenAt(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="drawer-close-at">Hạn đóng bài</label>
                  <input
                    id="drawer-close-at"
                    className="input"
                    type="datetime-local"
                    value={closeAt}
                    onChange={(e) => setCloseAt(e.target.value)}
                  />
                </div>
              </section>

              {mode === 'homework' && <label className="row small"><input type="checkbox" checked={writtenWork} onChange={e => setWrittenWork(e.target.checked)} /> Cho phép nộp bài tự luận PDF/ảnh (chấm riêng)</label>}
              {mode === 'exam' && (
                <div className="field">
                  <label htmlFor="drawer-duration" className="row" style={{ gap: 6, alignItems: 'center' }}>
                    <Clock size={14} /> Thời gian làm bài (phút)
                  </label>
                  <input
                    id="drawer-duration"
                    className="input"
                    type="number"
                    min={5}
                    max={300}
                    value={duration}
                    onChange={(e) => setDuration(Number(e.target.value))}
                  />
                </div>
              )}

              <section className="grid-2" style={{ gap: 10 }}>
                <div className="field">
                  <label htmlFor="drawer-variants">Phân bổ mã đề</label>
                  <select
                    id="drawer-variants"
                    className="input"
                    value={variantMode}
                    onChange={(e) => setVariantMode(e.target.value as any)}
                  >
                    <option value="per_student">Mỗi học sinh một thứ tự riêng</option>
                    <option value="random">Chia đều các mã đề đã tạo</option>
                    <option value="list">Chỉ định mã đề cho từng học sinh</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="drawer-results">Công bố điểm & đáp án</label>
                  <select
                    id="drawer-results"
                    className="input"
                    value={(sharedExam && validSelected.length >= 2) || attemptLimit > 1 ? 'after_close' : showResult}
                    disabled={(sharedExam && validSelected.length >= 2) || attemptLimit > 1}
                    onChange={(e) => {
                      setResultCustom(true);
                      setShowResult(e.target.value as any);
                    }}
                  >
                    <option value="score_only_until_close">Xem điểm ngay, ẩn đáp án tới khi đóng bài (Khuyên dùng)</option>
                    <option value="after_close">Ẩn cả điểm & đáp án tới khi đóng bài</option>
                    <option value="after_submit">Mở điểm & đáp án ngay sau khi nộp</option>
                  </select>
                </div>
              </section>

              <section className="grid-2">
                <div className="field">
                  <label htmlFor="drawer-lifecycle">Trạng thái tạo bài</label>
                  <select id="drawer-lifecycle" className="input" value={lifecycle} onChange={event => setLifecycle(event.target.value as typeof lifecycle)}>
                    <option value="published">Phát hành khi lưu</option>
                    <option value="draft">Lưu bản nháp</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="drawer-attempts">Số lượt làm</label>
                  <select id="drawer-attempts" className="input" value={attemptLimit}
                    disabled={mode === 'homework' && writtenWork} onChange={event => setMaxAttempts(Number(event.target.value))}>
                    {Array.from({ length: 10 }, (_, index) => <option key={index + 1}>{index + 1}</option>)}
                  </select>
                </div>
                {attemptLimit > 1 && <p className="small muted">Bài nhiều lượt công bố điểm và đáp án sau khi đóng.</p>}
              </section>

              {variantMode === 'list' && <section className="stack">
                <p className="tiny muted">Những học sinh chưa chỉ định mã sẽ được chia tự động.</p>
                {(roster.loading || variants.loading) && <Loading />}
                {(roster.error || variants.error) && <ErrorBox error={roster.error || variants.error || 'Không tải được danh sách.'} />}
                {(roster.data ?? []).filter(s => !targeted || studentIds.includes(s.id)).map(s => <label className="row between" key={s.id}>
                  <span>{s.display_name ?? s.name}</span>
                  <select className="input" style={{ width: 'auto' }} value={variantList[s.id] ?? ''} onChange={e => setVariantList(old => ({ ...old, [s.id]: e.target.value }))}>
                    <option value="">Tự chia</option>
                    {(variants.data ?? []).map(code => <option key={code}>{code}</option>)}
                  </select>
                </label>)}
              </section>}
            </>
          )}
        </div>

        <footer className="assign-drawer-foot">
          <button type="button" className="btn ghost" onClick={onClose}>
            Để sau
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy || !validSelected.length || (variantMode === 'list' && (roster.loading || !!roster.error || variants.loading || !!variants.error))}
            onClick={() => handleSubmit(true)}
          >
            {lifecycle === 'draft' ? 'Lưu nháp & ở lại' : 'Giao & Ở lại'}
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={busy || !validSelected.length || (variantMode === 'list' && (roster.loading || !!roster.error || variants.loading || !!variants.error))}
            onClick={() => handleSubmit(false)}
          >
            <Send size={14} /> {busy ? 'Đang lưu…' : lifecycle === 'draft' ? 'Lưu bản nháp' : `Giao cho ${targeted ? `${studentIds.length} học sinh` : `${validSelected.length || '…'} lớp`}`}
          </button>
        </footer>
      </aside>
    </div>
  );
}
