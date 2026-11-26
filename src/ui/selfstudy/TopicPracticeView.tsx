import { ArrowRight, Play, RefreshCw, Zap } from 'lucide-react';
import { go, Loading } from '../kit';
import { MathText } from '../MathText';
import { isAnswered, Item, QuestionView, Review } from '../Question';
import { splitFormulaParts } from './TopicStudyHelpers';

export type TopicFormSummary = {
  code: string;
  name: string;
  questionCount: number;
  mastery: number | null;
  n: number;
  status: string;
};

interface TopicPracticeViewProps {
  topicCode: string;
  topicName: string;
  subjectName: string;
  isBankTopic: boolean;
  questionCount: number;
  forms: TopicFormSummary[];
  selectedForm: string;
  onSelectForm: (formCode: string) => void;
  activeFormName?: string | null;
  formulas: string[];
  showQuickRef: boolean;
  onCloseQuickRef: () => void;
  customCount: number;
  onChangeCount: (count: number) => void;
  busy: boolean;
  isPicked: boolean;
  pickedCount: number;
  onTogglePick: (code: string) => void;
  onStartPractice: (codes: string[], count: number) => void;
  onStartPickedPractice?: (count: number) => void;
  quickItem: Item | null;
  quickLoading: boolean;
  quickError: string | null;
  quickResp: any;
  onChangeQuickResp: (resp: any) => void;
  quickReview: Review | null;
  checkingQuick: boolean;
  seenQids: number[];
  sessionStats: { tried: number; correct: number };
  onLoadQuickQuestion: (excludeIds: number[], formOverride?: string) => void;
  onCheckQuick: () => void;
}

export function TopicPracticeView({
  topicCode,
  topicName,
  subjectName,
  isBankTopic,
  questionCount,
  forms,
  selectedForm,
  onSelectForm,
  activeFormName,
  formulas,
  showQuickRef,
  onCloseQuickRef,
  customCount,
  onChangeCount,
  busy,
  isPicked,
  pickedCount,
  onTogglePick,
  onStartPractice,
  onStartPickedPractice,
  quickItem,
  quickLoading,
  quickError,
  quickResp,
  onChangeQuickResp,
  quickReview,
  checkingQuick,
  seenQids,
  sessionStats,
  onLoadQuickQuestion,
  onCheckQuick,
}: TopicPracticeViewProps) {
  return (
    <div className="tw-body">
      {showQuickRef && formulas.length > 0 && (
        <section className="tl-quick-ref" aria-label="Tra nhanh công thức">
          <div className="tl-quick-ref-head">
            <strong>Bảng công thức nhanh · {topicName}</strong>
            <button type="button" className="su-link" onClick={onCloseQuickRef}>
              Đóng
            </button>
          </div>
          <ol className="tl-quick-ref-list">
            {formulas.map((formula, idx) => {
              const split = splitFormulaParts(formula);
              return (
                <li key={idx}>
                  {split ? (
                    <>
                      <strong>{split.lead}: </strong>
                      <MathText text={split.body} />
                    </>
                  ) : (
                    <MathText text={formula} />
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <section className="ss-content-stage" aria-label="Không gian luyện tập chuyên đề">
        <div className="ss-stage-body">
          <div className="tw-practice-grid">
            <div className="tw-practice-panel">
              <div className="tw-panel-head">
                <h2>Tạo đề luyện chuyên đề</h2>
                <span className="ex-count-inline tabular-nums">{questionCount} câu</span>
              </div>

              <div className="su-pills" role="group" aria-label="Số câu luyện">
                {[5, 10, 15, 20].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`su-pill tabular-nums ${customCount === n ? 'on' : ''}`}
                    onClick={() => onChangeCount(n)}
                    style={{ flex: 1 }}
                  >
                    {n} câu
                  </button>
                ))}
              </div>

              <button
                type="button"
                className="btn primary"
                disabled={busy}
                onClick={() => onStartPractice([topicCode], customCount)}
                style={{ width: '100%', justifyContent: 'center' }}
              >
                <Play size={15} aria-hidden="true" />
                {busy ? 'Đang tạo đề…' : `Luyện ${customCount} câu chuyên đề này`}
              </button>

              <div className="tw-practice-links">
                <button
                  type="button"
                  className="su-link"
                  onClick={() => onTogglePick(topicCode)}
                >
                  {isPicked ? '✓ Đã thêm vào đề ghép chủ đề' : '+ Ghép thêm chủ đề khác'}
                </button>
                {pickedCount > 0 && onStartPickedPractice && (
                  <button
                    type="button"
                    className="su-link"
                    disabled={busy}
                    onClick={() => onStartPickedPractice(customCount)}
                  >
                    Luyện {pickedCount} chủ đề đã chọn →
                  </button>
                )}
                <button
                  type="button"
                  className="su-link"
                  onClick={() => go('/so-tay-loi-sai')}
                >
                  Ôn lại các câu đã làm sai →
                </button>
              </div>
            </div>

            <div className="tw-quick-panel">
              <div className="tw-panel-head">
                <h2>Luyện tức thì từng câu</h2>
                {sessionStats.tried > 0 && (
                  <span className="ex-count-inline tabular-nums">
                    Đúng {sessionStats.correct}/{sessionStats.tried} câu
                  </span>
                )}
              </div>

              {isBankTopic && forms.length > 0 && (
                <div className="row wrap" style={{ gap: 8, marginBottom: 12, alignItems: 'center' }}>
                  <label className="tiny muted" htmlFor="tw-form-filter" style={{ fontWeight: 600 }}>
                    Dạng bài:
                  </label>
                  <select
                    id="tw-form-filter"
                    className="ex-select"
                    value={selectedForm}
                    onChange={(e) => {
                      const nextForm = e.target.value;
                      onSelectForm(nextForm);
                      onLoadQuickQuestion([], nextForm);
                    }}
                    style={{ flex: 1, minWidth: 200 }}
                  >
                    <option value="">Tất cả dạng bài ({questionCount} câu)</option>
                    {forms.map((f) => (
                      <option key={f.code} value={f.code}>
                        {f.name} ({f.questionCount} câu{f.mastery !== null ? ` · ${f.mastery}%` : ''})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {!isBankTopic ? (
                <div className="ss-callout-box">
                  <p style={{ margin: '0 0 10px', fontSize: 14, color: 'var(--ink-2)' }}>
                    Luyện tức thì từng câu hiện áp dụng cho ngân hàng Toán THPT. Với môn{' '}
                    {subjectName}, bạn có thể mở Kho Đề Thi để luyện tập.
                  </p>
                  <button
                    type="button"
                    className="btn sm primary"
                    onClick={() => go('/luyen-tap')}
                  >
                    Mở Kho Đề Thi
                  </button>
                </div>
              ) : quickLoading ? (
                <Loading text="Đang tải câu hỏi phù hợp…" />
              ) : quickError ? (
                <div className="ss-callout-box">
                  <p style={{ margin: '0 0 10px', color: 'var(--ink-2)' }}>{quickError}</p>
                  <button
                    type="button"
                    className="ex-adv-btn"
                    onClick={() => onLoadQuickQuestion(seenQids)}
                  >
                    <RefreshCw size={14} aria-hidden="true" />
                    <span>Thử tải lại</span>
                  </button>
                </div>
              ) : quickItem ? (
                <div className="tw-quick-question">
                  {activeFormName && (
                    <div className="tiny" style={{ color: 'var(--primary)', fontWeight: 600, marginBottom: 8 }}>
                      Dạng bài: {activeFormName}
                    </div>
                  )}
                  <QuestionView
                    item={quickItem}
                    response={quickResp}
                    onChange={quickReview ? undefined : onChangeQuickResp}
                    review={quickReview}
                  />
                  <div className="tw-quick-actions">
                    <button
                      type="button"
                      className="ex-adv-btn"
                      onClick={() => onLoadQuickQuestion(seenQids)}
                      disabled={quickLoading || checkingQuick}
                    >
                      <RefreshCw size={14} aria-hidden="true" />
                      <span>Đổi câu khác</span>
                    </button>

                    {!quickReview ? (
                      <button
                        type="button"
                        className="btn sm primary"
                        disabled={!isAnswered(quickItem.type, quickResp) || checkingQuick}
                        onClick={onCheckQuick}
                      >
                        {checkingQuick ? 'Đang chấm…' : 'Kiểm tra đáp án'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn sm primary"
                        onClick={() => onLoadQuickQuestion(seenQids)}
                      >
                        <span>Câu tiếp theo</span>
                        <ArrowRight size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="tw-quick-empty">
                  <p>
                    Làm thử từng câu của chuyên đề hoặc chọn 1 dạng bài cụ thể, chấm đáp án và lưu câu sai để ôn lại ngay tại chỗ.
                  </p>
                  <button
                    type="button"
                    className="btn sm primary"
                    onClick={() => onLoadQuickQuestion(seenQids)}
                  >
                    <Zap size={14} aria-hidden="true" />
                    <span>Lấy một câu thử ngay</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
