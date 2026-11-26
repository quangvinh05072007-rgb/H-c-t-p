import { FilePlus2 } from 'lucide-react';
import { Loading, Meta, topicName } from '../kit';
import { MathText } from '../MathText';

interface BankFilter {
  q: string;
  type: string;
  topic: string;
  level: string;
}

interface ExamBuilderInspectorBankProps {
  meta: Meta;
  bankFilter: BankFilter;
  onChangeFilter: (updater: (prev: BankFilter) => BankFilter) => void;
  bankItems: any[];
  bankTotal: number;
  bankLoading: boolean;
  usedQids: Set<any>;
  onAddQuestion: (q: any) => void;
  onCreateNewQuestion: () => void;
}

export function ExamBuilderInspectorBank({
  meta,
  bankFilter,
  onChangeFilter,
  bankItems,
  bankTotal,
  bankLoading,
  usedQids,
  onAddQuestion,
  onCreateNewQuestion,
}: ExamBuilderInspectorBankProps) {
  return (
    <div className="inspector-body stack" style={{ gap: 12 }}>
      <button
        type="button"
        className="btn primary block sm"
        onClick={onCreateNewQuestion}
      >
        <FilePlus2 size={15} /> + Soạn câu mới chèn ngay vào đề
      </button>

      <div className="stack" style={{ gap: 6 }}>
        <input
          className="input sm"
          type="search"
          placeholder="Tìm đề bài câu hỏi trong kho…"
          value={bankFilter.q}
          onChange={(e) => onChangeFilter((f) => ({ ...f, q: e.target.value }))}
        />
        <div className="grid-2" style={{ gap: 6 }}>
          <select
            className="input sm"
            value={bankFilter.type}
            onChange={(e) => onChangeFilter((f) => ({ ...f, type: e.target.value }))}
          >
            <option value="">Mọi loại câu</option>
            <option value="mcq">Trắc nghiệm A–D</option>
            <option value="tf">Đúng / Sai</option>
            <option value="short">Trả lời ngắn</option>
          </select>
          <select
            className="input sm"
            value={bankFilter.level}
            onChange={(e) => onChangeFilter((f) => ({ ...f, level: e.target.value }))}
          >
            <option value="">Mọi mức độ</option>
            <option value="1">Nhận biết</option>
            <option value="2">Thông hiểu</option>
            <option value="3">Vận dụng</option>
          </select>
        </div>
        <select
          className="input sm"
          value={bankFilter.topic}
          onChange={(e) => onChangeFilter((f) => ({ ...f, topic: e.target.value }))}
        >
          <option value="">Mọi chuyên đề</option>
          {meta.topics.map((t) => (
            <option key={t.code} value={t.code}>
              Lớp {t.grade}: {t.name}
            </option>
          ))}
        </select>
      </div>

      <div className="tiny muted tabular-nums">
        Tìm thấy {bankTotal} câu đã duyệt (hiển thị {bankItems.length})
      </div>

      {bankLoading ? (
        <Loading text="Đang tìm câu hỏi…" />
      ) : bankItems.length === 0 ? (
        <div className="empty small muted">
          Không có câu hỏi đã duyệt khớp bộ lọc. Hãy thử từ khóa khác hoặc bấm &quot;+ Soạn câu mới&quot;.
        </div>
      ) : (
        <div className="builder-bank-picker-list">
          {bankItems.map((q) => {
            const added = usedQids.has(q.id);
            return (
              <div key={q.id} className={`builder-bank-item ${added ? 'is-added' : ''}`}>
                <div className="row between" style={{ alignItems: 'center', gap: 6 }}>
                  <span className="tiny muted tabular-nums">
                    #{q.id} · {meta.types[q.type]} · {meta.levels[q.level]}
                  </span>
                  <button
                    type="button"
                    className={`btn sm ${added ? 'ghost' : 'primary'}`}
                    style={{ minHeight: 26, padding: '2px 10px', fontSize: 11.5 }}
                    disabled={added}
                    onClick={() => onAddQuestion(q)}
                  >
                    {added ? 'Đã có' : '+ Chèn'}
                  </button>
                </div>
                <div className="small" style={{ lineHeight: 1.45 }}>
                  <MathText
                    text={q.stem.length > 140 ? q.stem.slice(0, 140) + '…' : q.stem}
                  />
                </div>
                <div className="tiny muted">{topicName(meta, q.topic)}</div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
