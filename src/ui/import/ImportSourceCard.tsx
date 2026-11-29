import { RefObject } from 'react';
import { ClipboardPaste } from 'lucide-react';
import { download } from '../../api';
import { Icon } from '../kit';

const SAMPLE_TEXT = `PHẦN I
Câu 1. Đạo hàm của hàm số $y = x^4$ là
A. $4x^3$   B. $x^3$   C. $4x$   D. $x^4$
Đáp án: A
Câu 2. Trong không gian Oxyz, mặt cầu $(x-2)^2+y^2+(z+1)^2=4$ có bán kính bằng
A. 4
*B. 2
C. 16
D. $\\sqrt2$
PHẦN III
Câu 1. Tính $\\int_0^3 2x\\,dx$.
Đáp án: 9`;

interface ImportSourceCardProps {
  mode: 'file' | 'text';
  onChangeMode: (m: 'file' | 'text') => void;
  text: string;
  onChangeText: (t: string) => void;
  busy: boolean;
  error: string | null;
  fileRef: RefObject<HTMLInputElement>;
  onParseFiles: (files: File[]) => void;
  onParseText: () => void;
  onToast: (msg: string) => void;
}

export function ImportSourceCard({
  mode,
  onChangeMode,
  text,
  onChangeText,
  busy,
  error,
  fileRef,
  onParseFiles,
  onParseText,
  onToast,
}: ImportSourceCardProps) {
  return (
    <div className="card">
      <div className="row between wrap mb" style={{ gap: 10 }}>
        <div className="seg">
          <button type="button" className={mode === 'file' ? 'on' : ''} onClick={() => onChangeMode('file')}>
            Chọn file hoặc Dán ảnh
          </button>
          <button type="button" className={mode === 'text' ? 'on' : ''} onClick={() => onChangeMode('text')}>
            Dán văn bản đề
          </button>
        </div>
        <span className="import-paste-image-hint">
          <ClipboardPaste size={14} /> Mẹo: Bấm Ctrl+V để dán trực tiếp ảnh chụp đề thi
        </span>
      </div>

      {mode === 'file' ? (
        <div className="stack" style={{ gap: 12 }}>
          <label
            className="import-dropzone"
            style={{ borderStyle: 'dashed', cursor: 'pointer' }}
            role="button"
            tabIndex={0}
            aria-label="Chọn file đề thi"
            aria-disabled={busy}
            onKeyDown={(e) => {
              if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                if (!busy) fileRef.current?.click();
              }
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files.length) onParseFiles(Array.from(e.dataTransfer.files));
            }}
          >
            <input
              ref={fileRef}
              type="file"
              multiple
              hidden
              disabled={busy}
              accept=".docx,.pdf,.xlsx,.csv,.txt,.png,.jpg,.jpeg,.webp"
              onChange={(e) => e.target.files?.length && onParseFiles(Array.from(e.target.files))}
            />
            <span className="page-intro-icon">
              <Icon name="upload" />
            </span>
            <div className="strong" role="status">
              {busy ? 'Đang đưa file vào hàng đợi…' : 'Kéo thả tới 10 file vào đây hoặc bấm để chọn'}
            </div>
            <div className="small muted">
              Word (.docx giữ công thức), PDF, Excel/CSV và văn bản. Với PDF ảnh, bật đọc bản scan ở phía trên. Gói .json/.zip: dùng khung Gói nhập chuẩn phía trên.
            </div>
          </label>

          <div className="row between wrap small" style={{ gap: 10 }}>
            <button
              type="button"
              className="btn sm"
              onClick={() =>
                download('/api/import/template.csv', 'mau-nhap-cau-hoi.csv').catch((e) => onToast(e.message))
              }
            >
              Tải file Excel/CSV mẫu
            </button>
          </div>
        </div>
      ) : (
        <div className="stack" style={{ gap: 10 }}>
          <textarea
            className="input"
            aria-label="Nội dung đề thi"
            style={{ minHeight: 200, fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 13 }}
            value={text}
            onChange={(e) => onChangeText(e.target.value)}
            placeholder={
              'Dán đề vào đây. Mỗi câu bắt đầu bằng "Câu 1.", phương án "A. B. C. D.", ý đúng/sai "a) b) c) d)". Đánh dấu đáp án bằng * hoặc dòng "Đáp án: B".'
            }
          />
          <div className="row between">
            <button type="button" className="btn ghost sm" onClick={() => onChangeText(SAMPLE_TEXT)}>
              Điền đoạn đề mẫu chuẩn 2025
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={busy || !text.trim()}
              onClick={onParseText}
            >
              {busy ? 'Đang tách câu…' : 'Tách câu hỏi'}
            </button>
          </div>
        </div>
      )}

      {error && <div className="alert error mt">{error}</div>}
    </div>
  );
}
