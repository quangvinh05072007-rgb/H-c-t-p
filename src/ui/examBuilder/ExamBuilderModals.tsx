import { LevelBadge, Meta, Modal, topicName } from '../kit';
import { MathText } from '../MathText';
import { Draft, QuestionEditor } from '../QuestionEditor';

export type InlineEditingState = {
  idx: number | null;
  draft: Draft;
  status?: string;
  reason?: string;
};

interface ExamBuilderModalsProps {
  meta: Meta;
  swap: { idx: number; options: any[] } | null;
  swapSearch: string;
  onChangeSwapSearch: (val: string) => void;
  onCloseSwap: () => void;
  onConfirmSwap: (q: any) => void;
  editingQuestion: InlineEditingState | null;
  onChangeEditingQuestion: (updater: (prev: InlineEditingState | null) => InlineEditingState | null) => void;
  savingQuestion: boolean;
  onSaveInlineQuestion: () => void;
}

export function ExamBuilderModals({
  meta,
  swap,
  swapSearch,
  onChangeSwapSearch,
  onCloseSwap,
  onConfirmSwap,
  editingQuestion,
  onChangeEditingQuestion,
  savingQuestion,
  onSaveInlineQuestion,
}: ExamBuilderModalsProps) {
  return (
    <>
      {swap && (
        <Modal title="Chọn câu hỏi thay thế" onClose={onCloseSwap} width={760}>
          <div className="stack" style={{ gap: 10 }}>
            <input
              className="input sm"
              type="search"
              placeholder="Tìm nhanh trong danh sách câu thay thế…"
              value={swapSearch}
              onChange={(e) => onChangeSwapSearch(e.target.value)}
            />
            {swap.options.length === 0 ? (
              <div className="empty">
                Không còn câu hỏi thay thế cùng loại. Thầy/Cô có thể bấm &quot;+ Soạn câu mới&quot; ở tab Ngân hàng.
              </div>
            ) : (
              <div className="stack" style={{ gap: 8, maxHeight: 420, overflowY: 'auto' }}>
                {swap.options
                  .filter(
                    (q) =>
                      !swapSearch.trim() ||
                      q.stem.toLowerCase().includes(swapSearch.trim().toLowerCase()),
                  )
                  .slice(0, 30)
                  .map((q) => (
                    <div key={q.id} className="list-item" style={{ alignItems: 'flex-start', padding: '12px 14px' }}>
                      <div className="grow">
                        <MathText as="div" className="small" text={q.stem} />
                        <div className="row tiny" style={{ gap: 8, marginTop: 6 }}>
                          <LevelBadge level={q.level} />
                          <span className="muted">{topicName(meta, q.topic)}</span>
                        </div>
                      </div>
                      <button type="button" className="btn sm primary" onClick={() => onConfirmSwap(q)}>
                        Chọn câu này
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </Modal>
      )}

      {editingQuestion && (
        <Modal
          title={
            editingQuestion.idx === null
              ? 'Soạn câu hỏi mới & chèn ngay vào đề'
              : `Chỉnh sửa Câu ${editingQuestion.idx + 1} (#${editingQuestion.draft.id})`
          }
          onClose={() => onChangeEditingQuestion(() => null)}
          width={860}
        >
          <div className="stack" style={{ gap: 12 }}>
            <QuestionEditor
              q={editingQuestion.draft}
              onChange={(nq) =>
                onChangeEditingQuestion((prev) => (prev ? { ...prev, draft: { ...prev.draft, ...nq } } : null))
              }
            />
            {editingQuestion.idx !== null && (
              <label className="field">
                Ghi chú chỉnh sửa
                <input
                  className="input"
                  value={editingQuestion.reason || ''}
                  onChange={(e) =>
                    onChangeEditingQuestion((prev) => (prev ? { ...prev, reason: e.target.value } : null))
                  }
                  placeholder="Ví dụ: Chuẩn hóa công thức hoặc sửa đáp án"
                />
              </label>
            )}
            <div className="row between">
              <button type="button" className="btn" onClick={() => onChangeEditingQuestion(() => null)}>
                Hủy
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={savingQuestion}
                onClick={onSaveInlineQuestion}
              >
                {savingQuestion
                  ? 'Đang lưu…'
                  : editingQuestion.idx === null
                  ? 'Lưu & Chèn vào đề'
                  : 'Cập nhật trên tờ đề'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
