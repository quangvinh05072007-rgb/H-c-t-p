import { Sparkles } from 'lucide-react';
import { Modal } from '../kit';
import { MathText } from '../MathText';

interface ImportModalsProps {
  qs: any[];
  readyCount: number;
  saved: number[] | null;
  createExamModalOpen: boolean;
  onCloseCreateExam: () => void;
  newExamTitle: string;
  onChangeExamTitle: (v: string) => void;
  newExamDuration: number;
  onChangeExamDuration: (v: number) => void;
  assignAfterCreate: boolean;
  onChangeAssignAfterCreate: (v: boolean) => void;
  creatingExam: boolean;
  onCreateExam: () => void;
  dupCompareIdx: number | null;
  onCloseDupCompare: () => void;
  dupMatches: Record<string, { bank: any[]; batch: any[] }>;
  onRemoveQuestion: (idx: number) => void;
  onToast: (msg: string) => void;
}

export function ImportModals({
  qs,
  readyCount,
  saved,
  createExamModalOpen,
  onCloseCreateExam,
  newExamTitle,
  onChangeExamTitle,
  newExamDuration,
  onChangeExamDuration,
  assignAfterCreate,
  onChangeAssignAfterCreate,
  creatingExam,
  onCreateExam,
  dupCompareIdx,
  onCloseDupCompare,
  dupMatches,
  onRemoveQuestion,
  onToast,
}: ImportModalsProps) {
  return (
    <>
      {createExamModalOpen && (
        <Modal
          title={`Tạo đề thi mới từ ${qs.length} câu đã bóc tách`}
          onClose={onCloseCreateExam}
        >
          <div className="stack" style={{ gap: 14 }}>
            <label>
              <span className="small strong">Tên đề thi</span>
              <input
                className="input"
                value={newExamTitle}
                onChange={(e) => onChangeExamTitle(e.target.value)}
                placeholder="Nhập tên đề thi..."
                autoFocus
              />
            </label>
            <div className="grid-2" style={{ gap: 12 }}>
              <label>
                <span className="small strong">Thời gian làm bài</span>
                <select
                  className="input"
                  value={newExamDuration}
                  onChange={(e) => onChangeExamDuration(Number(e.target.value))}
                >
                  <option value={15}>15 phút (kiểm tra nhanh)</option>
                  <option value={45}>45 phút (1 tiết)</option>
                  <option value={60}>60 phút</option>
                  <option value={90}>90 phút (chuẩn tốt nghiệp)</option>
                  <option value={120}>120 phút</option>
                </select>
              </label>
              <div>
                <span className="small strong">Số câu trong đề</span>
                <div
                  className="input tabular-nums"
                  style={{ background: 'var(--surface-subtle)', display: 'flex', alignItems: 'center' }}
                >
                  <strong>
                    {qs.length} câu ({readyCount} đủ chuẩn)
                  </strong>
                </div>
              </div>
            </div>

            <label className="row small" style={{ gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={assignAfterCreate}
                onChange={(e) => onChangeAssignAfterCreate(e.target.checked)}
              />
              Mở ngay ngăn kéo Giao đề cho lớp sau khi tạo
            </label>

            <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn ghost" onClick={onCloseCreateExam}>
                Hủy
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={creatingExam || !newExamTitle.trim()}
                onClick={onCreateExam}
              >
                <Sparkles size={14} />{' '}
                {creatingExam
                  ? 'Đang tạo đề…'
                  : assignAfterCreate
                  ? 'Tạo đề & Chọn lớp giao →'
                  : 'Tạo đề & Xem chi tiết →'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {dupCompareIdx !== null && qs[dupCompareIdx] && dupMatches[String(dupCompareIdx)] && (
        <Modal
          title={`Đối chiếu câu nghi trùng · Câu ${qs[dupCompareIdx].num || dupCompareIdx + 1}`}
          onClose={onCloseDupCompare}
          width={860}
        >
          {(() => {
            const cur = qs[dupCompareIdx];
            const matchInfo = dupMatches[String(dupCompareIdx)];
            const bankDup = matchInfo.bank?.[0];
            const batchDup = matchInfo.batch?.[0];
            const peerQ = batchDup ? qs[batchDup.batchIndex] : null;
            return (
              <div className="stack" style={{ gap: 14 }}>
                <div className="grid-2" style={{ gap: 12, alignItems: 'stretch' }}>
                  <div style={{ padding: 12, borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface)' }}>
                    <div className="tiny strong muted mb" style={{ marginBottom: 6 }}>
                      CÂU ĐANG NHẬP MỚI
                    </div>
                    <MathText as="div" className="q-stem" text={cur.stem} />
                    {cur.type !== 'short' && cur.options?.length > 0 && (
                      <div className="stack mt" style={{ gap: 4, marginTop: 8 }}>
                        {cur.options.map((o: string, k: number) => (
                          <div key={k} className="small">
                            <b>{cur.type === 'tf' ? 'abcd'[k] + ')' : 'ABCD'[k] + '.'}</b> <MathText text={o} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div style={{ padding: 12, borderRadius: 10, border: '1px solid #f59e0b', background: 'var(--surface-subtle)' }}>
                    <div className="row between tiny strong mb" style={{ marginBottom: 6, color: '#b45309' }}>
                      <span>
                        {bankDup
                          ? `CÂU #${bankDup.id} ĐÃ CÓ TRONG NGÂN HÀNG`
                          : `CÂU ${batchDup.batchIndex + 1} TRONG CÙNG FILE`}
                      </span>
                      <span className="tabular-nums">
                        Tương đồng {Math.round((bankDup?.score ?? batchDup?.score ?? 0) * 100)}%
                      </span>
                    </div>
                    <MathText as="div" className="q-stem" text={bankDup?.stem ?? peerQ?.stem ?? ''} />
                    {peerQ && peerQ.type !== 'short' && peerQ.options?.length > 0 && (
                      <div className="stack mt" style={{ gap: 4, marginTop: 8 }}>
                        {peerQ.options.map((o: string, k: number) => (
                          <div key={k} className="small">
                            <b>{peerQ.type === 'tf' ? 'abcd'[k] + ')' : 'ABCD'[k] + '.'}</b> <MathText text={o} />
                          </div>
                        ))}
                      </div>
                    )}
                    {bankDup?.reason && (
                      <div className="tiny muted mt" style={{ marginTop: 8 }}>
                        Nhận định hệ thống: {bankDup.reason}
                      </div>
                    )}
                  </div>
                </div>

                <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
                  <button type="button" className="btn ghost" onClick={onCloseDupCompare}>
                    Giữ lại để xem sau
                  </button>
                  {!saved && (
                    <button
                      type="button"
                      className="btn primary"
                      onClick={() => {
                        onRemoveQuestion(dupCompareIdx);
                        onCloseDupCompare();
                        onToast('Đã loại bỏ câu trùng khỏi đợt nhập.');
                      }}
                    >
                      Bỏ câu đang nhập này
                    </button>
                  )}
                </div>
              </div>
            );
          })()}
        </Modal>
      )}
    </>
  );
}
