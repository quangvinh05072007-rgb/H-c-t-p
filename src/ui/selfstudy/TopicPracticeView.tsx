import { ArrowRight, Play, RefreshCw, ChevronRight } from 'lucide-react';
import '../../practice-result-compact.css';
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
  onStartPractice: (codes: string[], count: number) => void;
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
  onStartPractice,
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

      <section className="tp-compact" aria-label="Luyện tập chuyên đề">
        <aside className="tp-forms" aria-label="Dạng bài">
          <div className="tp-section-head"><h2>Dạng bài</h2><span>{questionCount} câu</span></div>
          <div className="tp-form-list">
            {[{ code: '', name: 'Tất cả dạng bài', questionCount, mastery: null }, ...forms].map((f) => (
              <button key={f.code} type="button" className={`tp-form ${selectedForm === f.code ? 'is-active' : ''}`}
                aria-pressed={selectedForm === f.code} disabled={!isBankTopic || quickLoading || checkingQuick}
                onClick={() => { onSelectForm(f.code); onLoadQuickQuestion([], f.code); }}>
                <span className="tp-form-copy"><strong>{f.name}</strong><small>{f.questionCount} câu{f.mastery !== null ? ` · ${f.mastery}% thành thạo` : ''}</small></span>
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            ))}
          </div>
        </aside>
        <div className="tp-main">
          <div className="tp-section-head tp-session">
            <h2>Luyện từng câu</h2>
            <span role="status" className="tabular-nums">Đúng <b>{sessionStats.correct}/{sessionStats.tried}</b></span>
          </div>
          <div className="tp-question-area">
            {!isBankTopic ? (
              <div className="tp-empty"><p>Môn {subjectName} chưa hỗ trợ luyện từng câu.</p><button type="button" className="btn primary" onClick={() => go('/luyen-tap')}>Mở kho đề</button></div>
            ) : quickLoading ? <Loading text="Đang tải câu hỏi…" /> : quickError ? (
              <div className="tp-empty" role="alert"><p>{quickError}</p><button type="button" className="btn" onClick={() => onLoadQuickQuestion(seenQids)}><RefreshCw size={14} /> Thử lại</button></div>
            ) : quickItem ? (
              <>
                <div className="tp-question-meta">{activeFormName || 'Câu hỏi luyện tập'}</div>
                <QuestionView item={quickItem} response={quickResp}
                  onChange={quickReview || checkingQuick ? undefined : onChangeQuickResp} review={quickReview} />
                <div className="tp-question-actions">
                  {!quickReview && <button type="button" className="btn ghost" disabled={checkingQuick} onClick={() => onLoadQuickQuestion(seenQids)}>Bỏ qua</button>}
                  {quickReview ? <button type="button" className="btn primary" onClick={() => onLoadQuickQuestion(seenQids)}>Câu tiếp theo <ArrowRight size={15} /></button> :
                    <button type="button" className="btn primary" disabled={!isAnswered(quickItem.type, quickResp) || checkingQuick} onClick={onCheckQuick}>{checkingQuick ? 'Đang chấm…' : 'Kiểm tra đáp án'}</button>}
                </div>
              </>
            ) : (
              <div className="tp-empty"><p>Chọn dạng bài hoặc bắt đầu luyện ngay.</p><button type="button" className="btn primary" onClick={() => onLoadQuickQuestion(seenQids)}>Bắt đầu luyện <ArrowRight size={15} /></button></div>
            )}
          </div>
          <div className="tp-batch">
            <div className="tp-batch-label"><strong>Luyện cả chuyên đề</strong><small>Tạo bài luyện tổng hợp</small></div>
            <div className="tp-counts" role="group" aria-label="Số câu luyện">
              {[5, 10, 15, 20].map(n => <button key={n} type="button" aria-pressed={customCount === n} className={customCount === n ? 'is-active' : ''} onClick={() => onChangeCount(n)}>{n}</button>)}
            </div>
            <button type="button" className="btn" disabled={busy || checkingQuick} onClick={() => onStartPractice([topicCode], customCount)}><Play size={14} />{busy ? 'Đang tạo…' : `Luyện ${customCount} câu`}</button>
          </div>
        </div>
      </section>
    </div>
  );
}
