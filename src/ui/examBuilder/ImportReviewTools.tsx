import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { maxPoints, POINTS } from '../../../shared/grading.mjs';
import './teacher-workflows.css';

type ReviewQuestion = {
  type: 'mcq' | 'tf' | 'short';
  answer: unknown;
  options?: string[];
};

const formatPoints = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });
const pointLabel = (value: number) => formatPoints.format(value / 1000);

export function ExamReviewMap({ questions, issues, visible, prefix }: {
  questions: ReviewQuestion[];
  issues: readonly string[][];
  visible: number[];
  prefix: string;
}) {
  const counts = [
    { type: 'mcq' as const, label: 'Trắc nghiệm' },
    { type: 'tf' as const, label: 'Đúng/Sai' },
    { type: 'short' as const, label: 'Trả lời ngắn' },
  ].map(({ type, label }) => {
    const count = questions.filter((q) => q.type === type).length;
    return { type, label, count, points: count * maxPoints(type) };
  });
  const totalPoints = counts.reduce((sum, part) => sum + part.points, 0);
  const issueCount = issues.filter((item) => item.length > 0).length;

  return (
    <section className="se-review-map" aria-label="Điều hướng rà soát đề">
      <div className="se-review-top">
        <h3>Rà soát <span>{questions.length} câu</span></h3>
        <strong className={issueCount ? 'se-review-status needs-review' : 'se-review-status ready'}>{issueCount ? `${issueCount} câu cần kiểm tra` : 'Đã đủ thông tin bắt buộc'}</strong>
      </div>
      <div className="se-review-points" aria-label="Điểm gốc tối đa theo loại câu">
        {counts.filter((part) => part.count > 0).map((part) => (
          <span key={part.type}>{part.label} <b>{part.count} câu · {pointLabel(part.points)} đ</b></span>
        ))}
        <span className="se-review-total">Tổng điểm gốc <b>{pointLabel(totalPoints)} đ</b></span>
      </div>
      <p className="small muted">Hệ thống quy đổi tổng điểm gốc về thang 10 khi chấm.</p>
      <div className="se-review-jump" aria-label="Đi đến câu hỏi">
        {visible.map((index) => {
          const needsReview = issues[index].length > 0;
          return (
            <button
              key={index}
              type="button"
              className={needsReview ? 'needs-review' : 'ready'}
              aria-label={`Đến câu ${index + 1}${needsReview ? ', cần kiểm tra' : ', đủ thông tin'}`}
              onClick={() => {
                const target = document.getElementById(`${prefix}-${index + 1}`);
                target?.focus({ preventScroll: true });
                target?.scrollIntoView({ block: 'start' });
              }}
            >
              {needsReview ? <AlertCircle size={13} aria-hidden="true" /> : <CheckCircle2 size={13} aria-hidden="true" />}
              {index + 1}
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function ExamReviewAnswer({ question, number, disabled, onChange }: {
  question: ReviewQuestion;
  number: number;
  disabled?: boolean;
  onChange: (answer: unknown) => void;
}) {
  const options = question.options ?? [];
  const answer = Array.isArray(question.answer) ? question.answer : [];
  return (
    <div className={`se-review-answer${question.type === 'tf' ? ' is-grouped' : ''}`}>
      <div className="se-review-answer-label">
        <strong>Đáp án</strong>
        <span className="se-review-score">{pointLabel(maxPoints(question.type))} đ tối đa</span>
      </div>
      {question.type === 'mcq' && (
        <select className="input" aria-label={`Đáp án câu ${number}`} value={typeof question.answer === 'number' ? question.answer : ''} disabled={disabled}
          onChange={(event) => onChange(event.target.value === '' ? null : Number(event.target.value))}>
          <option value="">Chưa chọn đáp án</option>
          {options.map((_, index) => <option key={index} value={index}>{'ABCD'[index]}</option>)}
        </select>
      )}
      {question.type === 'tf' && (
        <>
          <div className="se-review-truths">
            {Array.from({ length: 4 }, (_, index) => (
              <label key={index}>Ý {'abcd'[index]}
                <select className="input" aria-label={`Đáp án câu ${number} ý ${'abcd'[index]}`}
                  value={typeof answer[index] === 'boolean' ? String(answer[index]) : ''} disabled={disabled}
                  onChange={(event) => {
                    const value = event.target.value;
                    onChange(Array.from({ length: 4 }, (_, part) => part === index ? (value ? value === 'true' : null) : (answer[part] ?? null)));
                  }}>
                  <option value="">Chưa chọn</option><option value="true">Đúng</option><option value="false">Sai</option>
                </select>
              </label>
            ))}
          </div>
          <small className="muted">Từ 1 đến 4 ý đúng: {POINTS.tf.slice(1).map(pointLabel).join(' · ')} điểm.</small>
        </>
      )}
      {question.type === 'short' && (
        <input className="input" aria-label={`Đáp án câu ${number}`} value={String(question.answer ?? '')} disabled={disabled}
          placeholder="Nhập đáp án" onChange={(event) => onChange(event.target.value)} />
      )}
    </div>
  );
}
