import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Camera, ClipboardPaste, FileUp, Printer, ArrowUp, ArrowDown, Copy, Trash2, Plus, Download } from 'lucide-react';
import { ApiError, api, get, post, download } from '../../api';
import { ExamPrintModal } from '../ExamPrintModal';
import { MathText } from '../MathText';
import { QuestionEditor, type Draft } from '../QuestionEditor';
import { ErrorBox, go, useApp, useAsync } from '../kit';
import { PdfQuestionCrop } from './PdfQuestionCrop';
import { ExamReviewAnswer, ExamReviewMap } from './ImportReviewTools';
import { checkExamPhotos, photosToPdf } from './photosToPdf';
import { useServerDraft } from './useServerDraft';
import { importProblems, matchImportKey } from '../../../shared/importQuality.mjs';

import { EXAM_CATEGORIES } from '../../../shared/examCategory.mjs';

type SaveAction = 'save' | 'assign' | 'studio';
type Submission = { action: SaveAction; requestKey: string };
type TargetClass = { id: number; name: string; grade: number; archived_at: number | null };
type Imported = Draft & { num?: number; part?: string | null; sourceIndex?: number; sourcePage?: number; answerReviewed?: boolean; sourceReviewed?: boolean; answerConflict?: boolean; visualMath?: boolean };
type ImportJob = { id: number; name: string; state: string; errorCode?: string };
type ImportResult = { questions: Imported[]; warnings: string[]; documentId?: number };
type KeyMatch = { entry: KeyEntry; index: number; safe: boolean };
type KeyEntry = { num: number; part: string | null; kind: string; value: any };
const reviewProblems = importProblems;
const sourceOptions = [
  { id: 'file', label: 'Tải tệp', icon: FileUp },
  { id: 'paste', label: 'Dán văn bản', icon: ClipboardPaste },
  { id: 'photo', label: 'Ảnh chụp', icon: Camera },
] as const;
const pasteExample = 'Câu 1. 2 + 2 bằng bao nhiêu?\nA. 3\nB. 4\nC. 5\nD. 6\nĐáp án: B';
export function WordExamComposer({ classId }: { classId: number | null }) {
  const { meta, toast } = useApp();
  const [questions, setQuestions] = useState<Imported[]>([]);
  const [originals, setOriginals] = useState<Imported[]>([]);
  const [recoverableJobs, setRecoverableJobs] = useState<ImportJob[]>([]);
  useEffect(() => { let alive = true; void get<{ jobs: ImportJob[] }>('/api/exams/import-jobs').then(r => { if (alive) setRecoverableJobs(r.jobs); }).catch(() => {}); return () => { alive = false; }; }, []);
  const [photos, setPhotos] = useState<File[]>([]);
  const [source, setSource] = useState<(typeof sourceOptions)[number]['id']>('file');
  const [pastedExam, setPastedExam] = useState('');
  const [cropIndex, setCropIndex] = useState<number | null>(null);
  const [pdfPreviewPage, setPdfPreviewPage] = useState(1);
  const pdfPreviewRef = useRef<HTMLElement>(null);
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [importProgress, setImportProgress] = useState('');
  const currentJob = useRef<number | null>(null);
  const sequence = useRef(0);
  useEffect(() => () => { sequence.current++; if (currentJob.current) void post(`/api/exams/import-jobs/${currentJob.current}/cancel`, {}).catch(() => {}); }, []);
  const [compare, setCompare] = useState(false);
  const [keyText, setKeyText] = useState('');
  const [keyEntries, setKeyEntries] = useState<KeyEntry[]>([]);
  const [keyMessage, setKeyMessage] = useState('');
  const [bulkTopic, setBulkTopic] = useState('');
  const [bulkLevel, setBulkLevel] = useState('');
  const [selected, setSelected] = useState<number[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [filename, setFilename] = useState('');
  const [documentId, setDocumentId] = useState<number | null>(null);
  const [importJobId, setImportJobId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [duration, setDuration] = useState(45);
  const [editing, setEditing] = useState<number | null>(null);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'issues'>('all');

  const [configuring, setConfiguring] = useState(false);
  const [category, setCategory] = useState('');
  const [targetClass, setTargetClass] = useState(classId);
  const [grade, setGrade] = useState<number | null>(null);
  const [mode, setMode] = useState<'exam' | 'homework'>('exam');
  const [shuffle, setShuffle] = useState(false);
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [savedExamId, setSavedExamId] = useState<number | null>(null);
  const [published, setPublished] = useState<{ examId: number; classId: number | null; url: string } | null>(null);
  const publishHeading = useRef<HTMLHeadingElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const focusReview = useRef(false);
  const saveLock = useRef(false);
  const classes = useAsync(() => configuring
    ? get<{ classes: TargetClass[] }>('/api/classes')
    : Promise.resolve({ classes: [] }), [configuring]);
  const eligibleClasses = (classes.data?.classes ?? []).filter(c => !c.archived_at && (grade === null || c.grade === grade));
  useEffect(() => {
    if (published || (configuring && !submission)) publishHeading.current?.focus();
    else if (focusReview.current) {
      focusReview.current = false;
      reviewHeading.current?.focus();
    }
  }, [configuring, published, submission]);
  const snapshot = { questions, originals: submission ? [] : originals, warnings, filename, documentId, title, duration, keyText, importJobId,
    configuring, category, targetClass, grade, mode, shuffle, submission };
  const draft = useServerDraft('word', snapshot, !!questions.length && !busy && !published);
  const restoreDraft = () => draft.restore(d => {
    setQuestions(d.questions); setOriginals(d.originals ?? []); setSelected([]); setKeyEntries([]); setWarnings(d.warnings); setFilename(d.filename); setDocumentId(d.documentId);
    setTitle(d.title); setDuration(d.duration); setKeyText(d.keyText ?? ''); setImportJobId(d.importJobId ?? null); setEditing(null);
    setConfiguring(d.configuring ?? Boolean(d.submission?.action === 'assign'));
    setCategory(d.category ?? '');
    setTargetClass(d.targetClass === undefined ? classId : d.targetClass);
    setGrade(d.grade ?? null);
    setMode(d.mode ?? 'exam');
    setShuffle(d.shuffle ?? false);
    setSubmission(d.submission ?? null);
  });
  async function readWord(file: File | { name: string }, scan = false, resumeId?: number, photoPages?: File[]) {
    if (busy || !draft.loaded) return;
    if (!/\.(docx|pdf|xlsx|csv|txt)$/i.test(file.name)) { setError('Chỉ hỗ trợ Word, PDF có chữ, Excel, CSV hoặc TXT.'); return; }
    if (!resumeId && !photoPages && (!(file instanceof File) || !file.size || file.size > 25 * 1024 * 1024)) { setError('File phải lớn hơn 0 và không quá 25 MB.'); return; }
    setBusy(true);
    setError('');
    const own = ++sequence.current;
    try {
      if (photoPages) {
        setImportProgress('Đang ghép ảnh theo thứ tự trang…');
        file = await photosToPdf(photoPages);
        if (sequence.current !== own) return;
      }
      setImportProgress('Đang tải file và xếp hàng đọc đề…'); setScanFile(null);
      let created = { id: resumeId ?? 0 };
      if (!resumeId) {
        if (!(file instanceof File)) throw new Error('Chọn lại file đề thi.');
        created = await api<{ id: number }>('POST', `/api/exams/import-jobs?filename=${encodeURIComponent(file.name)}${scan ? '&scan=1' : ''}`, undefined, { raw: file, timeoutMs: 60000 });
      }
      if (sequence.current !== own) { void post(`/api/exams/import-jobs/${created.id}/cancel`, {}).catch(() => {}); return; }
      currentJob.current = created.id;
      let result: ImportResult | null = null;
      const started = Date.now();
      while (Date.now() - started < 130000) {
        if (sequence.current !== own) return;
        const response = await get<{ job: { state: string; error?: string; errorCode?: string; progress?: { phase?: string; page?: number; pages?: number; progress?: number }; result: ImportResult | null } }>(`/api/exams/import-jobs/${created.id}`);
        if (sequence.current !== own) return;
        const job = response.job;
        if (job.state === 'completed') { result = job.result; break; }
        if (job.state === 'failed' || job.state === 'cancelled') {
          if (job.errorCode === 'PDF_SCAN_REQUIRES_OCR' && file instanceof File) setScanFile(file);
          throw new Error(job.error || 'Đã hủy đọc đề.');
        }
        setImportProgress(job.progress?.page ? `Đang đọc trang ${job.progress.page}/${job.progress.pages ?? '?'}${job.progress.phase === 'ocr' ? ' · OCR cục bộ' : ''}` : 'Đang tách câu và giữ công thức, hình ảnh…');
        await new Promise(resolve => setTimeout(resolve, 500));
      }
      if (!result) { await post(`/api/exams/import-jobs/${created.id}/cancel`, {}).catch(() => {}); throw new Error('Đọc đề quá lâu. Hãy thử file nhỏ hơn.'); }
      setRecoverableJobs([]);
      setPhotos([]);
      setCropIndex(null);
      setPdfPreviewPage(result.questions[0]?.sourcePage ?? 1);
      setImportJobId(created.id);
      setOriginals(result.questions);
      setQuestions(result.questions.map((q, sourceIndex) => ({ ...q, sourceIndex })));
      setSelected([]); setKeyText(''); setKeyEntries([]); setKeyMessage('');
      setDocumentId(result.documentId ?? null);
      setWarnings(result.warnings ?? []);
      setFilename(file.name);
      setTitle(file.name.replace(/\.[^.]+$/, ''));
      setEditing(null);
      setReviewFilter('all');
    } catch (error) {
      if (sequence.current === own) setError(error instanceof Error ? error.message : 'Không đọc được file.');
    } finally {
      if (sequence.current === own) { currentJob.current = null; setImportProgress(''); setBusy(false); }
    }
  }

  async function save(action: SaveAction) {
    if (saveLock.current || busy || cropIndex !== null || !valid || published) return;
    if (action === 'assign' && (targetClass == null || (!submission && !eligibleClasses.some(c => c.id === targetClass)))) return;
    saveLock.current = true;
    setBusy(true);
    setError('');
    let examSaved = false;
    try {
      const pending = submission ?? {
        action,
        requestKey: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      };
      const quick = pending.action === 'assign';
      if (!await draft.flush({ ...snapshot, originals: [], submission: pending }) && quick) {
        throw new Error('Chưa lưu được bản nháp. Kiểm tra kết nối rồi thử lại.');
      }
      setSubmission(pending);
      const result = await post<{ exam: { id: number } }>('/api/exams/import-word/save', {
        origin: filename,
        documentId,
        jobId: importJobId,
        questions,
        requestKey: pending.requestKey,
        createExam: { title: title.trim(), durationMin: duration, category: category || undefined,
          ...(quick ? { variants: shuffle ? 4 : 1, keepOrder: !shuffle } : {}) },
      });
      examSaved = true;
      setSavedExamId(result.exam.id);
      if (quick) {
        const { ids } = await post<{ ids: number[] }>('/api/assignments', {
          examId: result.exam.id, classIds: [targetClass], mode, durationMin: duration,
          variantMode: 'random', requestKey: pending.requestKey,
        });
        const { distributionToken } = await post<{ distributionToken: string }>(`/api/assignments/${ids[0]}/distribution-link`);
        setPublished({ examId: result.exam.id, classId: targetClass, url: `${location.origin}${location.pathname}#/vao-bai/${distributionToken}` });
        await draft.clear();
        return;
      }
      await draft.clear();
      const query = new URLSearchParams();
      if (classId) query.set('classId', String(classId));
      if (pending.action === 'studio') {
        query.set('examId', String(result.exam.id));
        go(`/ra-de?${query}`);
        return;
      }
      go(`/de-thi/${result.exam.id}${query.size ? `?${query}` : ''}`);
    } catch (error) {
      if (!examSaved && error instanceof ApiError && [400, 413, 422].includes(error.status)) {
        await draft.flush({ ...snapshot, submission: null });
        setSubmission(null);
      }
      setError(error instanceof Error ? error.message : 'Không hoàn tất được đề.');
    } finally {
      saveLock.current = false;
      setBusy(false);
    }
  }

  async function parseKey(file?: File) {
    if (busy) return;
    if (file && (!/\.(docx|pdf|xlsx|csv|txt)$/i.test(file.name) || file.size > 5 * 1024 * 1024)) { setError('File đáp án không hợp lệ hoặc quá 5 MB.'); return; }
    setBusy(true); setError(''); setKeyEntries([]); setKeyMessage('');
    try {
      const result = file ? await api<{entries: KeyEntry[]}>('POST', '/api/exams/import-answers?filename=' + encodeURIComponent(file.name), undefined, { raw: file, timeoutMs: 60000 }) : await post<{entries: KeyEntry[]}>('/api/exams/import-answers', {text: keyText});
      setKeyEntries(result.entries); setKeyMessage('Đọc được ' + result.entries.length + ' mục. Kiểm tra trước khi áp dụng.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Không đọc được đáp án.'); }
    finally { setBusy(false); }
  }
  const keyMatches: KeyMatch[] = matchImportKey(questions, keyEntries);
  const safeMatches = keyMatches.filter(m => m.safe);
  function applyKey(overwrite: boolean) {
    if (overwrite && !window.confirm('Ghi đè đáp án hiện có ở các câu khớp duy nhất?')) return;
    let applied = 0;
    const next = [...questions];
    for (const {entry, index} of safeMatches) {
      const q = next[index];
      if (overwrite || reviewProblems(q).includes('Thiếu đáp án')) {
        next[index] = {...q, answer: entry.value, answerReviewed: true}; applied++;
      }
    }
    setQuestions(next); setKeyEntries([]); setKeyMessage('Đã cập nhật ' + applied + ' câu; bỏ qua ' + (keyEntries.length - applied) + ' mục.');
  }
  const editList = (next: Imported[]) => { setQuestions(next); setEditing(null); setCropIndex(null); setSelected([]); setKeyEntries([]); };
  const move = (i: number, delta: number) => {
    const next = [...questions]; const j = i + delta;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]]; editList(next);
  };
  function joinScanQuestions(index: number) {
    const current = questions[index];
    const next = questions[index + 1];
    if (!next || !window.confirm('Ghép nội dung câu sau vào câu này và xóa đáp án hiện có để kiểm tra lại?')) return;
    const shared = next.sharedStem;
    const repeatsPassage = shared && shared === current.sharedStem && current.stem.startsWith(shared) && next.stem.startsWith(shared);
    const joined = {
      ...current,
      stem: [current.stem, repeatsPassage ? next.stem.slice(shared.length).trimStart() : next.stem].filter(Boolean).join('\n'),
      ocrText: [current.ocrText, next.ocrText].filter(Boolean).join('\n'),
      answer: null,
      answerReviewed: false,
      sourceReviewed: false,
      visualMath: true,
    };
    editList([...questions.slice(0, index), joined, ...questions.slice(index + 2)]);
    setEditing(index);
    setReviewFilter('all');
  }
  const addQuestion = async () => {
    if (questions.length >= 100 || !draft.loaded) return;
    if (draft.recovered) {
      if (!window.confirm('Thay bản nháp đã lưu bằng đề mới?')) return;
      if (!(await draft.clear())) return;
    }
    setQuestions([...questions, {type:'mcq', stem:'', options:['','','',''], answer:null, explanation:'', topic:null, level:1}]);
    setEditing(questions.length); setCropIndex(null); setReviewFilter('all'); setSelected([]); setKeyEntries([]);
  };
  const problems = questions.map(reviewProblems);
  const visibleQuestions = questions.map((_, index) => index).filter((index) => reviewFilter === 'all' || problems[index].length > 0 || cropIndex === index || editing === index);
  const issueCount = problems.filter(p => p.length).length;
  const durationValid = Number.isInteger(duration) && duration >= 5 && duration <= 300;
  const valid = Boolean(title.trim() && questions.length && !issueCount && durationValid);
  const selectFile = async (file?: File, scan = false) => {
    if (!file || busy || !draft.loaded) return;
    if ((questions.length || draft.recovered) && !window.confirm('Thay đề đang đối chiếu hoặc bản nháp đã lưu bằng nội dung vừa nhập?')) return;
    if (draft.recovered && !(await draft.clear())) return;
    setCropIndex(null);
    void readWord(file, scan);
  };
  function readPastedExam() {
    const text = pastedExam.trim();
    if (!text) return;
    void selectFile(new File([text], 'Đề dán.txt', { type: 'text/plain' }), false);
  }
  function choosePhotos(next: File[]) {
    try {
      checkExamPhotos(next);
      setPhotos(next);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không chọn được ảnh.');
    }
  }
  function movePhoto(index: number, delta: number) {
    const next = [...photos];
    const [photo] = next.splice(index, 1);
    next.splice(index + delta, 0, photo);
    setPhotos(next);
  }
  async function readPhotos() {
    if (!photos.length || busy || !draft.loaded) return;
    if ((questions.length || draft.recovered) && !window.confirm('Thay đề đang đối chiếu hoặc bản nháp đã lưu bằng các ảnh này?')) return;
    if (draft.recovered && !(await draft.clear())) return;
    setCropIndex(null);
    void readWord({ name: 'anh-de-thi.pdf' }, true, undefined, photos);
  }
  const hasPdf = Boolean(documentId && /\.pdf$/i.test(filename));
  function viewPdfPage(page: number) {
    setPdfPreviewPage(page);
    pdfPreviewRef.current?.focus({ preventScroll: true });
    if (window.matchMedia('(max-width: 900px)').matches) pdfPreviewRef.current?.scrollIntoView({ block: 'nearest' });
  }
  const examFields = (
    <div className="composer-word-fields">
      <label className="field">Tên đề<input className="input" disabled={busy} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label className="field">Thời gian (phút)<input className="input" type="number" min={5} max={300} disabled={busy} value={duration} onChange={(e) => setDuration(Number(e.target.value))} /></label>
    </div>
  );
  const publishedClass = classes.data?.classes.find(item => item.id === published?.classId)?.name;
  if (published) return <section className="card stack composer-publish" aria-labelledby="composer-published-heading">
    <header className="row wrap composer-publish-heading">
      <CheckCircle2 size={24} className="composer-publish-check" aria-hidden="true" />
      <div>
        <h2 id="composer-published-heading" tabIndex={-1} ref={publishHeading}>Đã giao đề</h2>
        <p><strong>{title}</strong>{publishedClass && <> · Lớp {publishedClass}</>}</p>
      </div>
    </header>
    <p className="small muted">Gửi liên kết cho học sinh trong lớp. Học sinh cần đăng nhập để vào làm bài.</p>
    <label className="field">Liên kết vào bài
      <input className="input" value={published.url} readOnly onFocus={event => event.currentTarget.select()} />
    </label>
    <div className="composer-publish-actions">
      <button className="btn primary" type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(published.url); toast('Đã sao chép liên kết.'); }
        catch { toast('Chọn địa chỉ trong ô để sao chép.'); }
      }}>Sao chép liên kết</button>
      <a className="btn" href={published.url} target="_blank" rel="noreferrer">Mở liên kết trong tab mới</a>
      <a className="btn" href={`#/de-thi/${published.examId}?tab=assign`}>Xem đề đã giao</a>
    </div>
  </section>;

  return (
    <section className="composer-word stack">
      <ol className="composer-word-steps" aria-label="Các bước tạo đề">
        {['Nhập đề thi', 'Đối chiếu đề thi', 'Lưu và giao đề'].map((label, i) => <li key={label} className={questions.length && (i === 0 || (configuring && i === 1)) ? 'is-done' : ''} aria-current={i === (configuring ? 2 : questions.length ? 1 : 0) ? 'step' : undefined}><b>{i + 1}</b>{label}</li>)}
      </ol>
      <div className="row wrap" role="status"><span className="small muted">{draft.status}</span>
        {draft.loadFailed && <button className="btn sm" onClick={draft.retryLoad}>Tải lại bản nháp</button>}
        {draft.recovered && <><button className="btn sm" disabled={busy} onClick={restoreDraft}>Khôi phục bản nháp</button><button className="btn sm ghost" disabled={busy} onClick={() => void draft.clear()}>Bỏ bản nháp</button></>}
        {questions.length > 0 && !draft.recovered && <button className="btn sm" disabled={busy} onClick={() => void draft.flush()}>Lưu bản nháp ngay</button>}
      </div>
      {error && <ErrorBox error={error} />}
      {submission && <section className="card stack" aria-label="Tiếp tục lưu hoặc giao đề">
        <p>Thông tin đề đã được lưu trong bản nháp. Thử lại sẽ tiếp tục cùng yêu cầu.</p>
        <button className="btn primary" type="button" disabled={busy} onClick={() => void save(submission.action)}>
          {busy ? 'Đang xử lý…' : 'Tiếp tục yêu cầu'}
        </button>
        {!busy && savedExamId !== null && <button className="btn" type="button" onClick={async () => {
          if (await draft.clear()) go(`/de-thi/${savedExamId}?tab=assign`);
        }}>Mở đề đã lưu</button>}
        {!busy && savedExamId === null && <button className="btn" type="button" onClick={async () => {
          if (!window.confirm('Yêu cầu trước có thể đã lưu đề. Kiểm tra Kho đề trước khi tạo yêu cầu mới. Quay lại chỉnh sửa?')) return;
          if (await draft.flush({ ...snapshot, submission: null })) setSubmission(null);
        }}>Quay lại chỉnh sửa</button>}
      </section>}
      {configuring && !submission && <section className="card stack composer-publish" aria-labelledby="quick-exam-heading">
          <header className="composer-publish-heading">
            <h2 id="quick-exam-heading" tabIndex={-1} ref={publishHeading}>Lưu và giao đề</h2>
            <p className="small muted">{questions.length} câu trong đề</p>
          </header>
          {examFields}
          {classes.error && <ErrorBox error={classes.error} onRetry={classes.reload} />}
          <div className="composer-publish-fields">
            <div className="field"><label htmlFor="quick-exam-grade">Khối</label>
              <select id="quick-exam-grade" className="input" value={grade ?? ''} onChange={event => {
                const next = Number(event.target.value) || null;
                setGrade(next);
                if (next !== null && !classes.data?.classes.some(c => c.id === targetClass && c.grade === next)) setTargetClass(null);
              }} disabled={busy}>
                <option value="">Tất cả</option>
                {[10, 11, 12].map(value => <option key={value} value={value}>{value}</option>)}
              </select>
            </div>
            <div className="field"><label htmlFor="quick-exam-class">Lớp nhận đề</label>
              <select id="quick-exam-class" className="input" value={targetClass ?? ''} onChange={event => setTargetClass(Number(event.target.value) || null)} disabled={busy || classes.loading || Boolean(classes.error) || !eligibleClasses.length}>
                <option value="">{classes.loading ? 'Đang tải lớp…' : 'Chọn lớp'}</option>
                {eligibleClasses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="field composer-publish-category"><label htmlFor="quick-exam-category">Loại đề</label>
              <select id="quick-exam-category" className="input" value={category} onChange={event => setCategory(event.target.value)} disabled={busy}>
                <option value="">Theo tên và thời lượng</option>
                {EXAM_CATEGORIES.map(c => <option key={c.code} value={c.code}>{c.label}</option>)}
              </select>
            </div>
            <div className="field"><label htmlFor="quick-exam-mode">Hình thức</label>
              <select id="quick-exam-mode" className="input" value={mode} onChange={event => setMode(event.target.value === 'homework' ? 'homework' : 'exam')} disabled={busy}>
                <option value="exam">Kiểm tra</option><option value="homework">Bài tập</option>
              </select>
            </div>
            <div className="field"><label htmlFor="quick-exam-variants">Mã đề</label>
              <select id="quick-exam-variants" className="input" value={shuffle ? 'shuffle' : 'original'} onChange={event => setShuffle(event.target.value === 'shuffle')} disabled={busy}>
                <option value="original">Thứ tự gốc</option><option value="shuffle">Trộn 4 mã</option>
              </select>
            </div>
          </div>
          {!classes.loading && !classes.error && !eligibleClasses.length && <p className="small muted" role="status">
            {grade === null ? 'Chưa có lớp đang hoạt động để giao đề.' : 'Khối này chưa có lớp đang hoạt động. Hãy chọn khối khác.'}
          </p>}
          {(!title.trim() || !durationValid) && <p className="small muted" role="status">
            {!title.trim() ? 'Nhập tên đề để tiếp tục.' : 'Thời gian làm bài từ 5 đến 300 phút.'}
          </p>}
          <div className="composer-publish-actions">
            <button className="btn" type="button" disabled={busy} onClick={() => {
              focusReview.current = true;
              setConfiguring(false);
            }}><ArrowLeft size={16} aria-hidden="true" /> Quay lại đối chiếu</button>
            <button className="btn primary" type="button"
              disabled={busy || !valid || !eligibleClasses.some(c => c.id === targetClass)}
              onClick={() => void save('assign')}>{busy ? 'Đang lưu và giao đề…' : 'Lưu & Giao đề'}</button>
          </div>
        </section>}
      <div className={submission || configuring ? undefined : 'stack'} hidden={Boolean(submission || configuring)}>
      {!questions.length && !draft.recovered && recoverableJobs.length > 0 && <details className="card"><summary>Tiếp tục tác vụ đọc đề gần đây</summary><div className="stack">{recoverableJobs.map(job => <div className="row between" key={job.id}><span className="small">{job.name} · {({ completed: 'Đã đọc xong', failed: 'Chưa đọc được', cancelled: 'Đã hủy', queued: 'Đang chờ', running: 'Đang đọc' } as Record<string,string>)[job.state]}</span><button className="btn sm" disabled={busy || !draft.loaded} onClick={async () => {
        try { if (job.state === 'failed' || job.state === 'cancelled') await post(`/api/exams/import-jobs/${job.id}/retry`, {}); void readWord({ name: job.name }, false, job.id); }
        catch (e) { setError(e instanceof Error ? e.message : 'Không mở được tác vụ.'); }
      }}>{job.state === 'failed' || job.state === 'cancelled' ? 'Thử đọc lại' : 'Tiếp tục'}</button></div>)}</div></details>}
      <details className="composer-intake card se-intake" open={!questions.length}>
        <summary className="se-intake-heading">
          <span>Nguồn đề</span>
          {questions.length > 0 && <small>{filename || 'Bản soạn thủ công'}</small>}
        </summary>
        <div className="stack se-intake-body">
        <div role="group" aria-label="Cách nhập đề" className="composer-intake-options">
          {sourceOptions.map(({ id, label, icon: SourceIcon }) => (
            <button key={id} type="button" className="btn" aria-pressed={source === id} disabled={busy}
              onClick={() => setSource(id)}><SourceIcon size={17} aria-hidden="true" />{label}</button>
          ))}
        </div>
        <div hidden={source !== 'file'}>
          <label className={`composer-upload ${dragging ? 'is-dragging' : ''}`}
            onDragOver={e => { e.preventDefault(); if (!busy) setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={e => { e.preventDefault(); setDragging(false); selectFile(e.dataTransfer.files[0]); }}>
            <FileUp size={23} aria-hidden="true" />
            <span><strong>Kéo thả hoặc chọn tệp đề thi</strong>
              <small>Word (.docx), PDF, Excel (.xlsx), CSV, TXT · tối đa 25 MB / 100 câu.</small>
            </span>
            <input type="file" accept=".docx,.pdf,.xlsx,.csv,.txt" disabled={busy || !draft.loaded} onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              selectFile(file);
            }} />
          </label>
          <p className="small muted composer-scan-option">PDF được cắt thành ảnh từng câu để giữ công thức và hình vẽ. Với PDF scan, tối đa 8 trang.</p>
        </div>
        <div hidden={source !== 'paste'}><div className="stack">
          <label className="field">
            Văn bản đề thi
            <textarea className="input" rows={7} value={pastedExam} onChange={event => setPastedExam(event.target.value)}
              disabled={busy} placeholder={pasteExample} />
          </label>
          <small>Mỗi câu bắt đầu bằng “Câu 1.”. Có thể thêm dòng “Đáp án: B” hoặc nhập bảng đáp án sau khi tách câu.</small>
          <div className="row wrap between">
            <button className="btn ghost sm" type="button" disabled={busy || Boolean(pastedExam.trim())} onClick={() => setPastedExam(pasteExample)}>Điền đề mẫu</button>
            <button className="btn primary sm" type="button" disabled={busy || !draft.loaded || !pastedExam.trim()} onClick={readPastedExam}>Tách câu hỏi</button>
          </div>
        </div></div>
        <div hidden={source !== 'photo'}><div className="stack">
          <label className="field">Nhập từ ảnh chụp
            <small>Chọn 1–8 ảnh JPG/PNG. Kiểm tra thứ tự rồi đọc đề bằng OCR.</small>
            <input type="file" accept=".jpg,.jpeg,.png" multiple disabled={busy || !draft.loaded} onChange={event => {
              const next = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = '';
              if (next.length) choosePhotos(next);
            }} />
          </label>
          {photos.length > 0 && <>
            <ol className="stack">{photos.map((photo, index) => <li key={index}>
              <div className="row wrap"><span>{photo.name}</span>
                <button className="btn sm ghost" type="button" aria-label={'Đưa ảnh ' + (index + 1) + ' lên'} disabled={busy || index === 0} onClick={() => movePhoto(index, -1)}><ArrowUp size={14} /></button>
                <button className="btn sm ghost" type="button" aria-label={'Đưa ảnh ' + (index + 1) + ' xuống'} disabled={busy || index === photos.length - 1} onClick={() => movePhoto(index, 1)}><ArrowDown size={14} /></button>
                <button className="btn sm ghost" type="button" aria-label={'Bỏ ảnh ' + (index + 1)} disabled={busy} onClick={() => setPhotos(photos.filter((_, i) => i !== index))}><Trash2 size={14} /></button>
              </div>
            </li>)}</ol>
            <button className="btn sm" type="button" disabled={busy || !draft.loaded} onClick={() => void readPhotos()}>Ghép ảnh và đọc đề</button>
          </>}
        </div></div>
        </div>
      </details>
      {importProgress && <div className="card row between" role="status"><span>{importProgress}</span><button className="btn sm" onClick={async () => { sequence.current++; const id = currentJob.current; currentJob.current = null; if (id) await post(`/api/exams/import-jobs/${id}/cancel`, {}).catch(() => {}); setBusy(false); setImportProgress(''); }}>Hủy đọc đề</button></div>}
      {scanFile && !busy && <button className="btn" onClick={() => void readWord(scanFile, true)}>Đọc lại bản scan bằng OCR cục bộ</button>}
      <div className="row wrap"><button type="button" className="btn sm" disabled={busy || !draft.loaded || questions.length >= 100} onClick={addQuestion}><Plus size={14}/> Thêm câu thủ công</button>{documentId && <button type="button" className="btn sm" onClick={() => download(`/api/documents/${documentId}`, filename).catch(e => setError(e.message))}><Download size={14}/> Tải file gốc</button>}</div>
      {warnings.length > 0 && <details className="card se-intake"><summary>{warnings.length} ghi chú khi tách đề</summary>
        <ul>{warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
      </details>}
      {questions.length > 0 && <>
        {examFields}
        <details className="card stack"><summary>Nhập bảng đáp án riêng</summary>
          <p className="small muted">Không ghi đè tự động. Ưu tiên số câu gốc, kể cả sau khi đổi thứ tự. Nên ghi PHẦN I / II / III; câu trùng số hoặc đáp án mâu thuẫn sẽ không tự ghép.</p>
          <textarea className="input" rows={3} value={keyText} disabled={busy} onChange={e => { setKeyText(e.target.value); setKeyEntries([]); setKeyMessage(''); }} placeholder="1. A&#10;2. B" aria-label="Bảng đáp án" />
          <div className="row wrap"><button className="btn sm" disabled={busy || !keyText.trim()} onClick={() => void parseKey()}>Đọc bảng đáp án</button><label className="field small">Hoặc tải file đáp án<input type="file" accept=".docx,.pdf,.xlsx,.csv,.txt" disabled={busy} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void parseKey(f); }} /></label></div>
          {keyMessage && <p className="small" role="status">{keyMessage}</p>}
          {keyEntries.length > 0 && <><p className="small">{safeMatches.length} mục khớp duy nhất · {keyEntries.length - safeMatches.length} mục không khớp hoặc trùng.</p>
            <div className="key-preview">{keyMatches.map((m,i) => <div key={i} className="small">{m.entry.part ?? ''} {m.entry.num}: {m.entry.kind === 'mcq' ? 'ABCD'[m.entry.value] : m.entry.kind === 'tf' ? m.entry.value.map((x:boolean)=>x?'Đ':'S').join('') : String(m.entry.value)} → {m.safe ? 'Câu ' + (m.index+1) : 'Bỏ qua'}</div>)}</div>
            <div className="row wrap"><button className="btn sm primary" disabled={!safeMatches.length || busy} onClick={() => applyKey(false)}>Điền đáp án còn thiếu</button><button className="btn sm" disabled={!safeMatches.length || busy} onClick={() => applyKey(true)}>Ghi đè đáp án khớp</button></div></>}
        </details>
        <div className={hasPdf ? 'composer-pdf-review' : undefined}>
        <section aria-label="Đối chiếu câu hỏi" className="stack">
          <details className="card se-review-bulk">
            <summary>Đối chiếu nguồn &amp; sửa hàng loạt{selected.length > 0 ? ` · ${selected.length} câu đã chọn` : ''}</summary>
            <div className="stack"><div className="row wrap"><label className="row small"><input type="checkbox" checked={compare} onChange={e=>setCompare(e.target.checked)} /> So sánh bản tách ban đầu</label><button className="btn sm" onClick={() => setSelected(questions.map((_,i)=>i))}>Chọn tất cả câu</button><button className="btn sm ghost" onClick={() => setSelected([])}>Bỏ chọn</button></div>
          {selected.length > 0 && <div className="row wrap"><span className="small">{selected.length} câu đã chọn</span><select className="input" aria-label="Chuyên đề hàng loạt" value={bulkTopic} onChange={e=>setBulkTopic(e.target.value)}><option value="">Giữ chuyên đề</option>{meta.topics.map(t=><option key={t.code} value={t.code}>{t.name}</option>)}</select><select className="input" aria-label="Mức độ hàng loạt" value={bulkLevel} onChange={e=>setBulkLevel(e.target.value)}><option value="">Giữ mức độ</option><option value="1">Biết</option><option value="2">Hiểu</option><option value="3">Vận dụng</option></select><button className="btn sm" disabled={!bulkTopic&&!bulkLevel} onClick={()=>{setQuestions(questions.map((q,i)=>selected.includes(i)?{...q,...(bulkTopic?{topic:bulkTopic}:{}),...(bulkLevel?{level:Number(bulkLevel)}:{})}:q));setSelected([]);}}>Áp dụng</button></div>}
          </div></details>
          <div className="row between wrap se-review-heading"><h2 id="composer-review-heading" tabIndex={-1} ref={reviewHeading}>{questions.length} câu đã tách</h2><div className="seg">
            <button type="button" className={reviewFilter === 'all' ? 'on' : ''} onClick={() => setReviewFilter('all')}>Tất cả</button>
            <button type="button" className={reviewFilter === 'issues' ? 'on' : ''} onClick={() => setReviewFilter('issues')}>Cần kiểm tra ({issueCount})</button>
          </div></div>
          <ExamReviewMap questions={questions} issues={problems} visible={visibleQuestions} prefix="word-review-question" />
          {reviewFilter === 'issues' && !issueCount && <p className="small muted">Không phát hiện thiếu trường bắt buộc. Thầy cô vẫn cần kiểm tra tính đúng của đề và đáp án.</p>}
          {visibleQuestions.map((index) => {
            const question = questions[index];
            return (
            <article className="card stack composer-import-question se-review-target" key={index} id={`word-review-question-${index + 1}`} tabIndex={-1}>
              <div className="row between wrap">
                <label className="row"><input type="checkbox" aria-label={`Chọn câu ${index+1}`} checked={selected.includes(index)} onChange={e=>setSelected(old=>e.target.checked?[...old,index]:old.filter(i=>i!==index))} /><strong>Câu {index + 1} · {{ mcq: 'Trắc nghiệm', tf: 'Đúng/Sai', short: 'Trả lời ngắn' }[question.type]}</strong></label>
                {problems[index].length > 0 && <span className="small" style={{ color: 'var(--warn)' }}>{problems[index].join(' · ')}</span>}
                <div className="row wrap"><button className="btn sm ghost" aria-label={`Lên câu ${index+1}`} disabled={index===0||busy} onClick={()=>move(index,-1)}><ArrowUp size={14}/></button><button className="btn sm ghost" aria-label={`Xuống câu ${index+1}`} disabled={index===questions.length-1||busy} onClick={()=>move(index,1)}><ArrowDown size={14}/></button><button className="btn sm ghost" aria-label={`Nhân bản câu ${index+1}`} disabled={questions.length>=100||busy} onClick={()=>editList([...questions.slice(0,index+1),{...question},...questions.slice(index+1)])}><Copy size={14}/></button><button className="btn sm ghost" aria-label={`Xóa câu ${index+1}`} disabled={busy} onClick={()=>{if(window.confirm('Xóa câu này khỏi bản nháp?'))editList(questions.filter((_,i)=>i!==index));}}><Trash2 size={14}/></button></div>
                <button className="btn sm" type="button" aria-expanded={editing === index}
                  onClick={() => setEditing(editing === index ? null : index)}>{editing === index ? 'Thu gọn' : 'Đối chiếu và sửa'}</button>
              </div>
              {editing !== index && <ExamReviewAnswer question={question} number={index + 1} disabled={busy} onChange={(answer) => {
                setQuestions((current) => current.map((item, i) => i === index ? { ...item, answer, answerReviewed: false } : item));
              }} />}
              {hasPdf && <div className="row wrap">
                {question.sourcePage != null && cropIndex === null && <button className="btn sm ghost" type="button" onClick={() => viewPdfPage(question.sourcePage!)}>Xem PDF · Trang {question.sourcePage}</button>}
                <button className="btn sm" type="button" disabled={busy}
                aria-expanded={cropIndex === index} onClick={() => setCropIndex(cropIndex === index ? null : index)}>
                {cropIndex === index ? 'Đóng trang PDF gốc' : 'Mở trang gốc và cắt lại'}
                </button>
              </div>}
              {(question.ocrText || question.visualMath) && (questions[index + 1]?.ocrText || questions[index + 1]?.visualMath) &&
                <button className="btn sm" type="button" disabled={busy || cropIndex !== null} onClick={() => joinScanQuestions(index)}>Gộp nội dung câu tiếp theo</button>}
              {(question.ocrText || question.visualMath) && <label className="row small"><input type="checkbox" checked={Boolean(question.sourceReviewed)} onChange={e => setQuestions(current => current.map((q,i) => i === index ? { ...q, sourceReviewed: e.target.checked } : q))} /> Tôi đã đối chiếu công thức, hình và loại câu này với bản gốc</label>}
              {question.answerConflict && <label className="row small"><input type="checkbox" checked={Boolean(question.answerReviewed)} onChange={e => setQuestions(current => current.map((q,i) => i === index ? { ...q, answerReviewed: e.target.checked } : q))} /> Tôi đã xác nhận đáp án sau khi đối chiếu các nguồn mâu thuẫn</label>}
              <div className={compare || cropIndex === index ? "composer-compare" : "stack"}>
              {cropIndex === index && documentId && <PdfQuestionCrop documentId={documentId} startPage={question.sourcePage ?? 1} disabled={busy} canInsert={questions.length < 100}
                onApply={(id, action, page) => {
                  const marker = '[[img:' + id + ']]';
                  if (action === 'insert') {
                    const added: Imported = {
                      type: 'mcq', stem: marker, sourceStem: marker, options: ['A', 'B', 'C', 'D'], answer: null, explanation: '',
                      topic: question.topic, level: question.level, sourcePage: page, visualMath: true, sourceReviewed: false,
                    };
                    editList([...questions.slice(0, index + 1), added, ...questions.slice(index + 1)]);
                    setEditing(index + 1);
                    setReviewFilter('all');
                    return;
                  }
                  setQuestions(current => current.map((q, i) => i === index ? {
                    ...q, stem: [action === 'append' ? q.stem : q.sharedStem, marker].filter(Boolean).join('\n'),
                    ...(action === 'replace' ? { sourcePage: page, sourceStem: [q.sharedStem, marker].filter(Boolean).join('\n') } : {}),
                    visualMath: true, sourceReviewed: false,
                  } : q));
                  setCropIndex(null);
                }} />}
              {compare && cropIndex !== index && <div className="card stack"><strong className="small">Bản tách ban đầu (không phải bản hiển thị Word)</strong>{question.sourceIndex != null && originals[question.sourceIndex] ? <><MathText text={originals[question.sourceIndex].stem}/>{originals[question.sourceIndex].options?.map((o,i)=><MathText key={i} text={o}/>)}</> : <span className="small muted">Câu mới, không có nguồn.</span>}</div>}
              {editing === index ? <QuestionEditor q={question} onChange={(next) =>
                setQuestions((current) => current.map((item, i) => i === index ? {...item, ...next} : item))} /> : <div className="stack">
                <MathText text={question.stem} />
                {question.type !== 'short' && <div className="composer-review-options">{question.options.map((o, k) => <div key={k} className={(question.type === 'mcq' ? question.answer === k : question.answer?.[k] === true) ? 'is-answer' : ''}><b>{question.type === 'mcq' ? 'ABCD'[k] : 'abcd'[k]})</b><MathText text={o} />{question.type === 'tf' && typeof question.answer?.[k] === 'boolean' && <b>{question.answer[k] ? 'Đúng' : 'Sai'}</b>}</div>)}</div>}
                {question.type === 'short' && <div className="small">Đáp án: <MathText text={String(question.answer ?? 'Chưa có')} /></div>}
              </div>}</div>
            </article>
            );
          })}
        </section>
        {hasPdf && documentId && cropIndex === null && <aside className="composer-pdf-source" aria-label="Đối chiếu PDF gốc" tabIndex={-1} ref={pdfPreviewRef}>
          <PdfQuestionCrop key={documentId} documentId={documentId} startPage={pdfPreviewPage} />
        </aside>}
        </div>
        <footer className="composer-actions row wrap">
          <div className="composer-save-status small" role="status">
            {issueCount > 0 && <button className="btn ghost sm" type="button" onClick={() => {
              setReviewFilter('issues');
              document.getElementById('composer-review-heading')?.focus();
            }}>Xem {issueCount} câu cần kiểm tra</button>}
            {!title.trim() && <span>Nhập tên đề.</span>}
            {!durationValid && <span>Thời gian làm bài từ 5 đến 300 phút.</span>}
            {valid && cropIndex === null && <span>{questions.length} câu · Có thể lưu đề</span>}
            {cropIndex !== null && <span>Hoàn thành cắt ảnh trước khi lưu.</span>}
          </div>
          <button className="btn" type="button" onClick={() => setPreview(true)}><Printer size={15} /> Xem bản A4</button>
          <button className="btn" type="button" disabled={busy || cropIndex !== null || !valid} onClick={() => save('save')}>Lưu vào kho đề</button>
          <button className="btn" type="button" disabled={busy || cropIndex !== null || !valid} onClick={() => save('studio')}>Lưu &amp; Mở xưởng A4</button>
          <button className="btn primary" type="button" disabled={busy || cropIndex !== null || !valid}
            onClick={() => setConfiguring(true)}>Tạo đề nhanh <ArrowRight size={16} aria-hidden="true" /></button>
        </footer>
        {preview && <ExamPrintModal isOpen onClose={() => setPreview(false)} examTitle={title}
          durationMin={duration} items={questions.map((question, index) => ({ qid: index + 1, type: question.type }))}
          questions={Object.fromEntries(questions.map((question, index) => [index + 1, question]))} />}
      </>}
      </div>
    </section>
  );
}
