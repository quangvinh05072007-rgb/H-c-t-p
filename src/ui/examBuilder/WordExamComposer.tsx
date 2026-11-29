import { useState } from 'react';
import { FileUp, Printer } from 'lucide-react';
import { api, post } from '../../api';
import { ExamPrintModal } from '../ExamPrintModal';
import { MathText } from '../MathText';
import { QuestionEditor, type Draft } from '../QuestionEditor';
import { ErrorBox, go } from '../kit';
import { useServerDraft } from './useServerDraft';

function reviewProblems(q: Draft): string[] {
  const problems: string[] = [];
  if (!q.stem?.trim()) problems.push('Thiếu nội dung');
  if (!q.topic) problems.push('Thiếu chuyên đề');
  if (q.type !== 'short' && (q.options?.length !== 4 || q.options.some(o => !o?.trim()))) problems.push('Thiếu phương án');
  if (q.type === 'mcq' && !(Number.isInteger(q.answer) && q.answer >= 0 && q.answer <= 3)) problems.push('Thiếu đáp án');
  if (q.type === 'tf' && (!Array.isArray(q.answer) || q.answer.length !== 4 || q.answer.some((v: unknown) => typeof v !== 'boolean'))) problems.push('Thiếu đáp án');
  if (q.type === 'short' && (q.answer == null || !String(q.answer).trim())) problems.push('Thiếu đáp án');
  return problems;
}
export function WordExamComposer({ classId }: { classId: number | null }) {
  const [questions, setQuestions] = useState<Draft[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [filename, setFilename] = useState('');
  const [documentId, setDocumentId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [duration, setDuration] = useState(45);
  const [editing, setEditing] = useState<number | null>(null);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'issues'>('all');

  const draft = useServerDraft('word', { questions, warnings, filename, documentId, title, duration }, !!questions.length && !busy);
  const restoreDraft = () => draft.restore(d => {
    setQuestions(d.questions); setWarnings(d.warnings); setFilename(d.filename); setDocumentId(d.documentId);
    setTitle(d.title); setDuration(d.duration); setEditing(null);
  });
  async function readWord(file: File) {
    if (busy) return;
    if (!/\.docx$/i.test(file.name)) { setError('Chỉ hỗ trợ file Word .docx.'); return; }
    if (!file.size || file.size > 25 * 1024 * 1024) { setError('File Word phải lớn hơn 0 và không quá 25 MB.'); return; }
    setBusy(true);
    setError('');
    try {
      const result = await api<{ questions: Draft[]; warnings: string[]; documentId?: number }>(
        'POST', `/api/exams/import-word?filename=${encodeURIComponent(file.name)}`, undefined,
        { raw: await file.arrayBuffer(), timeoutMs: 60000 },
      );
      setQuestions(result.questions);
      setDocumentId(result.documentId ?? null);
      setWarnings(result.warnings ?? []);
      setFilename(file.name);
      setTitle(file.name.replace(/\.docx$/i, ''));
      setEditing(null);
      setReviewFilter('all');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Không đọc được file Word.');
    } finally {
      setBusy(false);
    }
  }

  async function save(action: 'save' | 'assign' | 'studio') {
    setBusy(true);
    setError('');
    try {
      const result = await post<{ exam: { id: number } }>('/api/exams/import-word/save', {
        origin: filename,
        documentId,
        questions,
        createExam: { title: title.trim(), durationMin: duration },
      });
      await draft.clear();
      const query = new URLSearchParams();
      if (classId) query.set('classId', String(classId));
      if (action === 'studio') {
        query.set('examId', String(result.exam.id));
        go(`/ra-de?${query}`);
        return;
      }
      if (action === 'assign') query.set('tab', 'assign');
      const suffix = query.size ? `?${query}` : '';
      go(`/de-thi/${result.exam.id}${suffix}`);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Không lưu được đề.');
    } finally {
      setBusy(false);
    }
  }

  const problems = questions.map(reviewProblems);
  const issueCount = problems.filter(p => p.length).length;
  const valid = Boolean(title.trim() && questions.length && !issueCount && Number.isInteger(duration) && duration >= 5 && duration <= 300);
  const selectFile = (file?: File) => {
    if (file && !busy && (!questions.length || window.confirm('Thay đề đang đối chiếu bằng file này?'))) void readWord(file);
  };
  return (
    <section className="composer-word stack">
      <ol className="composer-word-steps" aria-label="Các bước tạo đề">
        {['Tải file Word', 'Đối chiếu đề thi', 'Lưu và giao đề'].map((label, i) => <li key={label} className={questions.length && i === 0 ? 'is-done' : ''} aria-current={i === (questions.length ? 1 : 0) ? 'step' : undefined}><b>{i + 1}</b>{label}</li>)}
      </ol>
      <div className="row wrap" role="status"><span className="small muted">{draft.status}</span>
        {draft.recovered && <><button className="btn sm" onClick={restoreDraft}>Khôi phục bản nháp</button><button className="btn sm ghost" onClick={() => void draft.clear()}>Bỏ bản nháp</button></>}
      </div>
      <label className={`composer-upload card ${dragging ? 'is-dragging' : ''}`}
        onDragOver={e => { e.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); selectFile(e.dataTransfer.files[0]); }}>
        <FileUp size={23} aria-hidden="true" />
        <span><strong>{busy && !questions.length ? 'Đang đọc đề…' : filename || 'Kéo thả hoặc chọn file Word (.docx)'}</strong>
          <small>Chỉ nhận .docx · tối đa 25 MB / 100 câu. File gốc được giữ riêng theo tài khoản.</small>
        </span>
        <input type="file" accept=".docx" disabled={busy} onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          selectFile(file);
        }} />
      </label>
      {error && <ErrorBox error={error} />}
      {warnings.length > 0 && <details className="card"><summary>{warnings.length} ghi chú khi tách đề</summary>
        <ul>{warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
      </details>}
      {questions.length > 0 && <>
        <div className="composer-word-fields card">
          <label className="field">Tên đề<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
          <label className="field">Thời gian (phút)<input className="input" type="number" min={5} max={300} value={duration} onChange={(e) => setDuration(Number(e.target.value))} /></label>
        </div>
        <section aria-label="Đối chiếu câu hỏi" className="stack">
          <div className="row between wrap"><h2>{questions.length} câu đã tách</h2><div className="seg">
            <button type="button" className={reviewFilter === 'all' ? 'on' : ''} onClick={() => setReviewFilter('all')}>Tất cả</button>
            <button type="button" className={reviewFilter === 'issues' ? 'on' : ''} onClick={() => setReviewFilter('issues')}>Cần kiểm tra ({issueCount})</button>
          </div></div>
          <div className="composer-word-summary">
            {([['Trắc nghiệm', questions.filter(q => q.type === 'mcq').length], ['Đúng/Sai', questions.filter(q => q.type === 'tf').length], ['Trả lời ngắn', questions.filter(q => q.type === 'short').length], ['Cần kiểm tra', issueCount]] as const).map(([label, n]) => <div key={label}><strong>{n}</strong><span>{label}</span></div>)}
          </div>
          {reviewFilter === 'issues' && !issueCount && <p className="small muted">Không phát hiện thiếu trường bắt buộc. Thầy cô vẫn cần kiểm tra tính đúng của đề và đáp án.</p>}
          {questions.map((question, index) => reviewFilter === 'issues' && !problems[index].length ? null : (
            <article className="card stack composer-import-question" key={index}>
              <div className="row between wrap">
                <strong>Câu {index + 1} · {{ mcq: 'Trắc nghiệm', tf: 'Đúng/Sai', short: 'Trả lời ngắn' }[question.type]}</strong>
                {problems[index].length > 0 && <span className="small" style={{ color: 'var(--warn)' }}>{problems[index].join(' · ')}</span>}
                <button className="btn sm" type="button" aria-expanded={editing === index}
                  onClick={() => setEditing(editing === index ? null : index)}>{editing === index ? 'Thu gọn' : 'Đối chiếu và sửa'}</button>
              </div>
              {editing === index ? <QuestionEditor q={question} onChange={(next) =>
                setQuestions((current) => current.map((item, i) => i === index ? next : item))} /> : <div className="stack">
                <MathText text={question.stem} />
                {question.type !== 'short' && <div className="composer-review-options">{question.options.map((o, k) => <div key={k} className={(question.type === 'mcq' ? question.answer === k : question.answer?.[k] === true) ? 'is-answer' : ''}><b>{question.type === 'mcq' ? 'ABCD'[k] : 'abcd'[k]})</b><MathText text={o} />{question.type === 'tf' && typeof question.answer?.[k] === 'boolean' && <b>{question.answer[k] ? 'Đúng' : 'Sai'}</b>}</div>)}</div>}
                {question.type === 'short' && <div className="small">Đáp án: <MathText text={String(question.answer ?? 'Chưa có')} /></div>}
              </div>}
            </article>
          ))}
        </section>
        <footer className="composer-actions row wrap">
          {issueCount > 0 && <span className="small" style={{ color: 'var(--warn)' }}>Cần hoàn thiện {issueCount} câu trước khi lưu.</span>}
          <button className="btn" type="button" onClick={() => setPreview(true)}><Printer size={15} /> Xem bản A4</button>
          <button className="btn" type="button" disabled={busy || !valid} onClick={() => save('save')}>Lưu vào kho đề</button>
          <button className="btn" type="button" disabled={busy || !valid} onClick={() => save('studio')}>Lưu &amp; Mở xưởng A4</button>
          <button className="btn primary" type="button" disabled={busy || !valid} onClick={() => save('assign')}>Lưu &amp; Giao đề</button>
        </footer>
        {preview && <ExamPrintModal isOpen onClose={() => setPreview(false)} examTitle={title}
          durationMin={duration} items={questions.map((question, index) => ({ qid: index + 1, type: question.type }))}
          questions={Object.fromEntries(questions.map((question, index) => [index + 1, question]))} />}
      </>}
    </section>
  );
}
