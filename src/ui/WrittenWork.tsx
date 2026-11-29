import { useState } from 'react';
import { api, download, get, post } from '../api';
import { ErrorBox, fmtDateTime, fmtScore, Loading, useAsync } from './kit';

type WrittenSubmission = { filename: string; submitted_at: number; score: number | null; feedback?: string | null; graded_at?: number | null };
export function StudentWrittenWork({ assignmentId, canUpload }: { assignmentId: number; canUpload: boolean }) {
  const path = '/api/student/written-work/' + assignmentId;
  const { data, loading, error, reload } = useAsync(() => get<{ submission: WrittenSubmission | null }>(path), [assignmentId]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const submission = data?.submission;
  const upload = async (file: File) => {
    if (busy) return;
    if (file.size > 5 * 1024 * 1024) { setMessage('File tối đa 5 MB.'); return; }
    setBusy(true); setMessage('');
    try { await api('POST', path + '?filename=' + encodeURIComponent(file.name), undefined, { raw: file }); setMessage('Đã nộp bài tự luận.'); reload(); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Không nộp được bài.'); }
    finally { setBusy(false); }
  };
  return <section className="card stack" style={{ marginTop: 8, gap: 8 }}>
    <strong>Bài tự luận (điểm riêng)</strong>
    {loading ? <Loading /> : error ? <ErrorBox error={error} onRetry={reload} /> : <>
      {submission ? <>
        <button type="button" className="btn sm ghost" onClick={() => download(path + '/file', submission.filename).catch(e => setMessage(e.message))}>Tải bài đã nộp: {submission.filename}</button>
        <small className="muted">Nộp lúc {fmtDateTime(submission.submitted_at)}</small>
        {submission.score != null ? <><strong>Điểm tự luận: {fmtScore(submission.score)}/10</strong>{submission.feedback && <p className="small">{submission.feedback}</p>}</> : <span className="small muted">Chờ giáo viên chấm hoặc công bố.</span>}
      </> : <span className="small muted">Chưa nộp file.</span>}
      {canUpload && submission?.score == null && <label className="field small">Nộp {submission ? 'lại ' : ''}file PDF/JPG/PNG (tối đa 5 MB)
        <input type="file" accept=".pdf,.png,.jpg,.jpeg" disabled={busy} onChange={e => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (file) void upload(file); }} />
      </label>}
    </>}
    {message && <small role="status">{message}</small>}
  </section>;
}

type WrittenRow = Partial<WrittenSubmission> & { student_id: number; name: string };
export function TeacherWrittenWork({ assignmentId }: { assignmentId: number }) {
  const path = '/api/assignments/' + assignmentId + '/written-work';
  const { data, loading, error, reload } = useAsync(() => get<{ rows: WrittenRow[] }>(path), [assignmentId]);
  const [editing, setEditing] = useState<WrittenRow | null>(null);
  const [score, setScore] = useState('');
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function grade() {
    if (!editing || busy || !score.trim()) return;
    setBusy(true); setMessage('');
    try {
      await post(path + '/' + editing.student_id + '/grade', { score: Number(score), feedback });
      setEditing(null); setMessage('Đã lưu điểm tự luận.'); reload();
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Không lưu được điểm.'); }
    finally { setBusy(false); }
  }
  return <section className="card stack">
    <h2>Chấm bài tự luận</h2><p className="small muted">Điểm tự luận được lưu riêng trên thang 10, không tự động cộng vào điểm trắc nghiệm.</p>
    {message && <p role="status" className="small">{message}</p>}
    {loading ? <Loading /> : error ? <ErrorBox error={error} onRetry={reload} /> : (data?.rows ?? []).map(row => <div className="row between wrap" key={row.student_id}>
      <div><strong>{row.name}</strong><div className="small muted">{row.submitted_at ? (row.score == null ? 'Đã nộp · chờ chấm' : fmtScore(row.score) + '/10') : 'Chưa nộp'}</div></div>
      {row.submitted_at && <div className="row wrap"><button className="btn sm" onClick={() => download(path + '/' + row.student_id + '/file', row.filename ?? 'bai-tu-luan').catch(e => setMessage(e.message))}>Tải bài</button>
        <button className="btn sm primary" onClick={() => { setEditing(row); setScore(row.score == null ? '' : String(row.score)); setFeedback(row.feedback ?? ''); }}> {row.score == null ? 'Chấm' : 'Sửa điểm'}</button></div>}
    </div>)}
    {editing && <form className="card stack" onSubmit={e => { e.preventDefault(); void grade(); }}><strong>Chấm: {editing.name}</strong>
      <label className="field">Điểm /10<input className="input" type="number" required min={0} max={10} step={0.01} value={score} onChange={e => setScore(e.target.value)} /></label>
      <label className="field">Nhận xét<textarea className="input" maxLength={2000} value={feedback} onChange={e => setFeedback(e.target.value)} /></label>
      <div className="row"><button className="btn primary" disabled={busy} type="submit">Lưu điểm</button><button className="btn ghost" disabled={busy} type="button" onClick={() => setEditing(null)}>Hủy</button></div>
    </form>}
  </section>;
}
