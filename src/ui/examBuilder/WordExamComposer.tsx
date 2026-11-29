import { useState } from 'react';
import { FileUp, Printer, ArrowUp, ArrowDown, Copy, Trash2, Plus, Download } from 'lucide-react';
import { api, post, download } from '../../api';
import { ExamPrintModal } from '../ExamPrintModal';
import { MathText } from '../MathText';
import { QuestionEditor, type Draft } from '../QuestionEditor';
import { ErrorBox, go, useApp } from '../kit';
import { useServerDraft } from './useServerDraft';

type Imported = Draft & { num?: number; part?: string | null; sourceIndex?: number };
type KeyEntry = { num: number; part: string | null; kind: string; value: any };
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
  const { meta } = useApp();
  const [questions, setQuestions] = useState<Imported[]>([]);
  const [originals, setOriginals] = useState<Imported[]>([]);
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
  const [title, setTitle] = useState('');
  const [duration, setDuration] = useState(45);
  const [editing, setEditing] = useState<number | null>(null);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'issues'>('all');

  const draft = useServerDraft('word', { questions, originals, warnings, filename, documentId, title, duration }, !!questions.length && !busy);
  const restoreDraft = () => draft.restore(d => {
    setQuestions(d.questions); setOriginals(d.originals ?? []); setSelected([]); setKeyEntries([]); setWarnings(d.warnings); setFilename(d.filename); setDocumentId(d.documentId);
    setTitle(d.title); setDuration(d.duration); setEditing(null);
  });
  async function readWord(file: File) {
    if (busy) return;
    if (!/\.(docx|pdf|xlsx|csv|txt)$/i.test(file.name)) { setError('Chỉ hỗ trợ Word, PDF có chữ, Excel, CSV hoặc TXT.'); return; }
    if (!file.size || file.size > 25 * 1024 * 1024) { setError('File phải lớn hơn 0 và không quá 25 MB.'); return; }
    setBusy(true);
    setError('');
    try {
      const result = await api<{ questions: Imported[]; warnings: string[]; documentId?: number }>(
        'POST', `/api/exams/import-file?filename=${encodeURIComponent(file.name)}`, undefined,
        { raw: await file.arrayBuffer(), timeoutMs: 60000 },
      );
      setOriginals(result.questions);
      setQuestions(result.questions.map((q, sourceIndex) => ({ ...q, sourceIndex })));
      setSelected([]); setKeyEntries([]); setKeyMessage('');
      setDocumentId(result.documentId ?? null);
      setWarnings(result.warnings ?? []);
      setFilename(file.name);
      setTitle(file.name.replace(/\.[^.]+$/, ''));
      setEditing(null);
      setReviewFilter('all');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Không đọc được file.');
    } finally {
      setBusy(false);
    }
  }

  async function save(action: 'save' | 'assign' | 'studio') {
    if (busy || !valid) return;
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

  async function parseKey(file?: File) {
    if (busy) return;
    if (file && (!/\.(docx|pdf|xlsx|csv|txt)$/i.test(file.name) || file.size > 5 * 1024 * 1024)) { setError('File đáp án không hợp lệ hoặc quá 5 MB.'); return; }
    setBusy(true); setError(''); setKeyEntries([]);
    try {
      const result = file ? await api<{entries: KeyEntry[]}>('POST', '/api/exams/import-answers?filename=' + encodeURIComponent(file.name), undefined, { raw: file, timeoutMs: 60000 }) : await post<{entries: KeyEntry[]}>('/api/exams/import-answers', {text: keyText});
      setKeyEntries(result.entries); setKeyMessage('Đọc được ' + result.entries.length + ' mục. Kiểm tra trước khi áp dụng.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Không đọc được đáp án.'); }
    finally { setBusy(false); }
  }
  const keyMatches = keyEntries.map(entry => {
    const candidates = questions.map((q, i) => ({q, i})).filter(({q, i}) => q.type === entry.kind && (entry.part ? q.part === entry.part && q.num === entry.num : i + 1 === entry.num));
    return { entry, index: candidates.length === 1 ? candidates[0].i : -1 };
  });
  const keyTargets = new Map<number, number>();
  for (const m of keyMatches) if (m.index >= 0) keyTargets.set(m.index, (keyTargets.get(m.index) ?? 0) + 1);
  const safeMatches = keyMatches.filter(m => m.index >= 0 && keyTargets.get(m.index) === 1);
  function applyKey(overwrite: boolean) {
    if (overwrite && !window.confirm('Ghi đè đáp án hiện có ở các câu khớp duy nhất?')) return;
    let applied = 0;
    const next = [...questions];
    for (const {entry, index} of safeMatches) {
      const q = next[index];
      if (overwrite || reviewProblems(q).includes('Thiếu đáp án')) {
        next[index] = {...q, answer: entry.value}; applied++;
      }
    }
    setQuestions(next); setKeyEntries([]); setKeyMessage('Đã cập nhật ' + applied + ' câu; bỏ qua ' + (keyEntries.length - applied) + ' mục.');
  }
  const editList = (next: Imported[]) => { setQuestions(next); setEditing(null); setSelected([]); setKeyEntries([]); };
  const move = (i: number, delta: number) => {
    const next = [...questions]; const j = i + delta;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]]; editList(next);
  };
  const addQuestion = () => {
    if (questions.length >= 100) return;
    setQuestions([...questions, {type:'mcq', stem:'', options:['','','',''], answer:null, explanation:'', topic:null, level:1}]);
    setEditing(questions.length); setReviewFilter('all'); setSelected([]); setKeyEntries([]);
  };
  const problems = questions.map(reviewProblems);
  const issueCount = problems.filter(p => p.length).length;
  const valid = Boolean(title.trim() && questions.length && !issueCount && Number.isInteger(duration) && duration >= 5 && duration <= 300);
  const selectFile = (file?: File) => {
    if (file && !busy && (!questions.length || window.confirm('Thay đề đang đối chiếu bằng file này?'))) void readWord(file);
  };
  return (
    <section className="composer-word stack">
      <ol className="composer-word-steps" aria-label="Các bước tạo đề">
        {['Tải file đề thi', 'Đối chiếu đề thi', 'Lưu và giao đề'].map((label, i) => <li key={label} className={questions.length && i === 0 ? 'is-done' : ''} aria-current={i === (questions.length ? 1 : 0) ? 'step' : undefined}><b>{i + 1}</b>{label}</li>)}
      </ol>
      <div className="row wrap" role="status"><span className="small muted">{draft.status}</span>
        {draft.recovered && <><button className="btn sm" onClick={restoreDraft}>Khôi phục bản nháp</button><button className="btn sm ghost" onClick={() => void draft.clear()}>Bỏ bản nháp</button></>}
      </div>
      <label className={`composer-upload card ${dragging ? 'is-dragging' : ''}`}
        onDragOver={e => { e.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); selectFile(e.dataTransfer.files[0]); }}>
        <FileUp size={23} aria-hidden="true" />
        <span><strong>{busy && !questions.length ? 'Đang đọc đề…' : filename || 'Kéo thả hoặc chọn file đề thi'}</strong>
          <small>Word (.docx), PDF có chữ, Excel (.xlsx), CSV, TXT · tối đa 25 MB / 100 câu. PDF scan chưa hỗ trợ OCR.</small>
        </span>
        <input type="file" accept=".docx,.pdf,.xlsx,.csv,.txt" disabled={busy} onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          selectFile(file);
        }} />
      </label>
      <div className="row wrap"><button type="button" className="btn sm" disabled={busy || questions.length >= 100} onClick={addQuestion}><Plus size={14}/> Thêm câu thủ công</button>{documentId && <button type="button" className="btn sm" onClick={() => download(`/api/documents/${documentId}`, filename).catch(e => setError(e.message))}><Download size={14}/> Tải file gốc</button>}</div>
      {error && <ErrorBox error={error} />}
      {warnings.length > 0 && <details className="card"><summary>{warnings.length} ghi chú khi tách đề</summary>
        <ul>{warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
      </details>}
      {questions.length > 0 && <>
        <div className="composer-word-fields card">
          <label className="field">Tên đề<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
          <label className="field">Thời gian (phút)<input className="input" type="number" min={5} max={300} value={duration} onChange={(e) => setDuration(Number(e.target.value))} /></label>
        </div>
        <details className="card stack"><summary>Nhập bảng đáp án riêng</summary>
          <p className="small muted">Không ghi đè tự động. Dùng số câu hiện tại, ví dụ 1.A, 2.B hoặc ghi tiêu đề phần để đối chiếu số câu gốc.</p>
          <textarea className="input" rows={3} value={keyText} onChange={e => setKeyText(e.target.value)} placeholder="1. A&#10;2. B" aria-label="Bảng đáp án" />
          <div className="row wrap"><button className="btn sm" disabled={busy || !keyText.trim()} onClick={() => void parseKey()}>Đọc bảng đáp án</button><label className="field small">Hoặc tải file đáp án<input type="file" accept=".docx,.pdf,.xlsx,.csv,.txt" disabled={busy} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void parseKey(f); }} /></label></div>
          {keyMessage && <p className="small" role="status">{keyMessage}</p>}
          {keyEntries.length > 0 && <><p className="small">{safeMatches.length} mục khớp duy nhất · {keyEntries.length - safeMatches.length} mục không khớp hoặc trùng.</p>
            <div className="key-preview">{keyMatches.map((m,i) => <div key={i} className="small">{m.entry.part ?? ''} {m.entry.num}: {m.entry.kind === 'mcq' ? 'ABCD'[m.entry.value] : m.entry.kind === 'tf' ? m.entry.value.map((x:boolean)=>x?'Đ':'S').join('') : String(m.entry.value)} → {m.index >= 0 && keyTargets.get(m.index) === 1 ? 'Câu ' + (m.index+1) : 'Bỏ qua'}</div>)}</div>
            <div className="row wrap"><button className="btn sm primary" disabled={!safeMatches.length || busy} onClick={() => applyKey(false)}>Điền đáp án còn thiếu</button><button className="btn sm" disabled={!safeMatches.length || busy} onClick={() => applyKey(true)}>Ghi đè đáp án khớp</button></div></>}
        </details>
        <section aria-label="Đối chiếu câu hỏi" className="stack">
          <div className="card stack"><div className="row wrap"><label className="row small"><input type="checkbox" checked={compare} onChange={e=>setCompare(e.target.checked)} /> So sánh bản tách ban đầu</label><button className="btn sm" onClick={() => setSelected(questions.map((_,i)=>i))}>Chọn tất cả câu</button><button className="btn sm ghost" onClick={() => setSelected([])}>Bỏ chọn</button></div>
          {selected.length > 0 && <div className="row wrap"><span className="small">{selected.length} câu đã chọn</span><select className="input" aria-label="Chuyên đề hàng loạt" value={bulkTopic} onChange={e=>setBulkTopic(e.target.value)}><option value="">Giữ chuyên đề</option>{meta.topics.map(t=><option key={t.code} value={t.code}>{t.name}</option>)}</select><select className="input" aria-label="Mức độ hàng loạt" value={bulkLevel} onChange={e=>setBulkLevel(e.target.value)}><option value="">Giữ mức độ</option><option value="1">Biết</option><option value="2">Hiểu</option><option value="3">Vận dụng</option></select><button className="btn sm" disabled={!bulkTopic&&!bulkLevel} onClick={()=>{setQuestions(questions.map((q,i)=>selected.includes(i)?{...q,...(bulkTopic?{topic:bulkTopic}:{}),...(bulkLevel?{level:Number(bulkLevel)}:{})}:q));setSelected([]);}}>Áp dụng</button></div>}
          </div>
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
                <label className="row"><input type="checkbox" aria-label={`Chọn câu ${index+1}`} checked={selected.includes(index)} onChange={e=>setSelected(old=>e.target.checked?[...old,index]:old.filter(i=>i!==index))} /><strong>Câu {index + 1} · {{ mcq: 'Trắc nghiệm', tf: 'Đúng/Sai', short: 'Trả lời ngắn' }[question.type]}</strong></label>
                {problems[index].length > 0 && <span className="small" style={{ color: 'var(--warn)' }}>{problems[index].join(' · ')}</span>}
                <div className="row wrap"><button className="btn sm ghost" aria-label={`Lên câu ${index+1}`} disabled={index===0||busy} onClick={()=>move(index,-1)}><ArrowUp size={14}/></button><button className="btn sm ghost" aria-label={`Xuống câu ${index+1}`} disabled={index===questions.length-1||busy} onClick={()=>move(index,1)}><ArrowDown size={14}/></button><button className="btn sm ghost" aria-label={`Nhân bản câu ${index+1}`} disabled={questions.length>=100||busy} onClick={()=>editList([...questions.slice(0,index+1),{...question},...questions.slice(index+1)])}><Copy size={14}/></button><button className="btn sm ghost" aria-label={`Xóa câu ${index+1}`} disabled={busy} onClick={()=>{if(window.confirm('Xóa câu này khỏi bản nháp?'))editList(questions.filter((_,i)=>i!==index));}}><Trash2 size={14}/></button></div>
                <button className="btn sm" type="button" aria-expanded={editing === index}
                  onClick={() => setEditing(editing === index ? null : index)}>{editing === index ? 'Thu gọn' : 'Đối chiếu và sửa'}</button>
              </div>
              <div className={compare ? "composer-compare" : "stack"}>{compare && <div className="card stack"><strong className="small">Bản tách ban đầu (không phải bản hiển thị Word)</strong>{question.sourceIndex != null && originals[question.sourceIndex] ? <><MathText text={originals[question.sourceIndex].stem}/>{originals[question.sourceIndex].options?.map((o,i)=><MathText key={i} text={o}/>)}</> : <span className="small muted">Câu mới, không có nguồn.</span>}</div>}
              {editing === index ? <QuestionEditor q={question} onChange={(next) =>
                setQuestions((current) => current.map((item, i) => i === index ? {...item, ...next} : item))} /> : <div className="stack">
                <MathText text={question.stem} />
                {question.type !== 'short' && <div className="composer-review-options">{question.options.map((o, k) => <div key={k} className={(question.type === 'mcq' ? question.answer === k : question.answer?.[k] === true) ? 'is-answer' : ''}><b>{question.type === 'mcq' ? 'ABCD'[k] : 'abcd'[k]})</b><MathText text={o} />{question.type === 'tf' && typeof question.answer?.[k] === 'boolean' && <b>{question.answer[k] ? 'Đúng' : 'Sai'}</b>}</div>)}</div>}
                {question.type === 'short' && <div className="small">Đáp án: <MathText text={String(question.answer ?? 'Chưa có')} /></div>}
              </div>}</div>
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
