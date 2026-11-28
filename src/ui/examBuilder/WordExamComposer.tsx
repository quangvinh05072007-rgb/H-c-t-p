import { useState } from 'react';
import { FileUp, Printer } from 'lucide-react';
import { api, post } from '../../api';
import { ExamPrintModal } from '../ExamPrintModal';
import { MathText } from '../MathText';
import { QuestionEditor, type Draft } from '../QuestionEditor';
import { ErrorBox, go } from '../kit';
import { useServerDraft } from './useServerDraft';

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

  const draft = useServerDraft('word', { questions, warnings, filename, documentId, title, duration }, !!questions.length && !busy);
  const restoreDraft = () => draft.restore(d => {
    setQuestions(d.questions); setWarnings(d.warnings); setFilename(d.filename); setDocumentId(d.documentId);
    setTitle(d.title); setDuration(d.duration); setEditing(null);
  });
  async function readWord(file: File) {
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

  const valid = Boolean(title.trim() && questions.length && Number.isInteger(duration) && duration >= 5 && duration <= 300);
  return (
    <section className="composer-word stack">
      <div className="row wrap" role="status"><span className="small muted">{draft.status}</span>
        {draft.recovered && <><button className="btn sm" onClick={restoreDraft}>Khôi phục bản nháp</button><button className="btn sm ghost" onClick={() => void draft.clear()}>Bỏ bản nháp</button></>}
      </div>
      <label className="composer-upload card">
        <FileUp size={23} aria-hidden="true" />
        <span><strong>{busy && !questions.length ? 'Đang đọc đề…' : filename || 'Chọn file Word (.docx)'}</strong>
          <small>Đề nhập được lưu vào kho riêng sau khi thầy cô đối chiếu.</small>
        </span>
        <input type="file" accept=".docx" disabled={busy} onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file && (!questions.length || window.confirm('Thay đề đang đối chiếu bằng file này?'))) void readWord(file);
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
          <h2>{questions.length} câu đã tách</h2>
          {questions.map((question, index) => (
            <article className="card stack composer-import-question" key={index}>
              <div className="row between wrap">
                <strong>Câu {index + 1} · {{ mcq: 'Trắc nghiệm', tf: 'Đúng/Sai', short: 'Trả lời ngắn' }[question.type]}</strong>
                {!question.topic && <span className="small muted">Cần chọn chuyên đề</span>}
                {(question.answer == null || question.answer === '' ||
                  (question.type === 'tf' && question.answer.some?.((value: unknown) => typeof value !== 'boolean'))) &&
                  <span className="small muted">Cần bổ sung đáp án</span>}
                <button className="btn sm" type="button" aria-expanded={editing === index}
                  onClick={() => setEditing(editing === index ? null : index)}>{editing === index ? 'Thu gọn' : 'Đối chiếu và sửa'}</button>
              </div>
              {editing === index ? <QuestionEditor q={question} onChange={(next) =>
                setQuestions((current) => current.map((item, i) => i === index ? next : item))} /> : <MathText text={question.stem} />}
            </article>
          ))}
        </section>
        <footer className="composer-actions row wrap">
          <button className="btn" type="button" onClick={() => setPreview(true)}><Printer size={15} /> Xem bản A4</button>
          <button className="btn" type="button" disabled={busy || !valid} onClick={() => save('save')}>Lưu đề riêng</button>
          <button className="btn" type="button" disabled={busy || !valid} onClick={() => save('studio')}>Lưu &amp; Mở xưởng A4</button>
          <button className="btn primary" type="button" disabled={busy || !valid} onClick={() => save('assign')}>Lưu &amp; Giao lớp</button>
        </footer>
        {preview && <ExamPrintModal isOpen onClose={() => setPreview(false)} examTitle={title}
          durationMin={duration} items={questions.map((question, index) => ({ qid: index + 1, type: question.type }))}
          questions={Object.fromEntries(questions.map((question, index) => [index + 1, question]))} />}
      </>}
    </section>
  );
}
