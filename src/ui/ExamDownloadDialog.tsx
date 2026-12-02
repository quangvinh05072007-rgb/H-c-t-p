import { useRef, useState } from 'react';
import { Download, FileText } from 'lucide-react';
import { download } from '../api';
import { ErrorBox, Modal } from './kit';

const editions = [
  { id: 'student', label: 'Bản phát học sinh', detail: 'Chỉ gồm đề thi.' },
  { id: 'key', label: 'Bản có đáp án', detail: 'Đề thi và bảng đáp án.' },
  { id: 'solutions', label: 'Bản có lời giải', detail: 'Đề thi, đáp án và lời giải đã soạn.' },
] as const;

type Edition = typeof editions[number]['id'];
type Format = 'docx' | 'pdf';

export function ExamDownloadDialog({ exam, onClose }: {
  exam: { id: number; title: string; variants: string[] };
  onClose: () => void;
}) {
  const [edition, setEdition] = useState<Edition>('student');
  const [code, setCode] = useState('');
  const [format, setFormat] = useState<Format | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  async function exportExam(ext: Format) {
    if (inFlight.current) return;
    inFlight.current = true;
    setFormat(ext);
    setError('');
    const type = ext === 'pdf' ? 'PDF' : 'Word';
    setStatus(`Đang tạo tệp ${type}…`);
    const query = new URLSearchParams({ edition });
    if (code) query.set('code', code);
    try {
      await download(`/api/exams/${exam.id}/${ext}?${query}`, `de-thi-${exam.id}.${ext}`);
      setStatus(`Đã gửi tệp ${type} đến trình tải xuống.`);
    } catch (e) {
      setStatus('');
      setError(e instanceof Error ? e.message : 'Không tải được đề. Hãy thử lại.');
    } finally {
      inFlight.current = false;
      setFormat(null);
    }
  }

  return (
    <Modal title="Tải đề thi" width={540} onClose={onClose}>
      <div className="exam-download stack">
        <p className="exam-download-title">{exam.title}</p>
        <fieldset className="exam-download-editions" disabled={format !== null}>
          <legend>Chọn nội dung tệp</legend>
          {editions.map(option => (
            <label key={option.id} className="exam-download-edition">
              <input type="radio" name="exam-download-edition" value={option.id}
                checked={edition === option.id} onChange={() => setEdition(option.id)} />
              <span><strong>{option.label}</strong><small>{option.detail}</small></span>
            </label>
          ))}
        </fieldset>
        {exam.variants.length > 1 && <label className="field">Mã đề
          <select className="input" value={code} disabled={format !== null} onChange={e => setCode(e.target.value)}>
            <option value="">Tất cả mã đề</option>
            {exam.variants.map(variant => <option key={variant} value={variant}>Mã {variant}</option>)}
          </select>
        </label>}
        {error && <ErrorBox error={error} />}
        <div className="exam-download-actions">
          <button className="btn" type="button" disabled={format !== null} onClick={() => void exportExam('docx')}>
            <FileText size={16} aria-hidden="true" /> Tải Word
          </button>
          <button className="btn primary" type="button" disabled={format !== null} onClick={() => void exportExam('pdf')}>
            <Download size={16} aria-hidden="true" /> Tải PDF A4
          </button>
        </div>
        <div className="small muted" role="status">{status}</div>
      </div>
    </Modal>
  );
}
