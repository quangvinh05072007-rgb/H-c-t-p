// Hiển thị một câu hỏi: làm bài, xem lại có đáp án, hoặc chỉ xem.
import { Check, RotateCcw, X, ZoomIn } from 'lucide-react';
import { MathText } from './MathText';
import { ErrorTypeBadge, SourceBadge, useApp } from './kit';
import { shouldUseTwoColumnMcq } from '../utils/questionLayout';

export type Item = { qid: number; type: 'mcq' | 'tf' | 'short'; stem: string; options: string[]; no: number; topic?: string; level?: number };
export type Review = { correctAnswer: any; explanation?: string; source?: string; grade?: { points: number; max: number; correct: boolean; parts?: boolean[] } | null; diagnosis?: any };

const PART = { mcq: 'Phần I', tf: 'Phần II', short: 'Phần III' };

export function QuestionView({
  item,
  response,
  onChange,
  review,
  compact,
  eliminatedOptions,
  onToggleEliminate,
  onZoomImage,
}: {
  item: Item;
  response: any;
  onChange?: (v: any) => void;
  review?: Review | null;
  compact?: boolean;
  eliminatedOptions?: number[];
  onToggleEliminate?: (idx: number) => void;
  onZoomImage?: (url: string) => void;
}) {
  const ro = !onChange;
  const imgMatches = [...(item.stem?.matchAll(/\[\[img:(\d+)\]\]/g) ?? [])];
  const imageUrls = imgMatches.map((m) => `/api/images/${m[1]}`);
  const twoColMcq = item.type === 'mcq' && shouldUseTwoColumnMcq(item.options);
  const canEliminate = !ro && !review && Boolean(onToggleEliminate);

  return (
    <div className="q-view">
      {!compact && (
        <div className="row small muted mb between">
          <div className="row" style={{ gap: 8, alignItems: 'center' }}>
            <span className="badge blue">
              {PART[item.type]} · Câu {item.no}
            </span>
            <span>{{ mcq: 'Chọn một phương án', tf: 'Chọn Đúng hoặc Sai cho từng ý', short: 'Nhập kết quả, dùng dấu phẩy cho số thập phân' }[item.type]}</span>
          </div>

          {imageUrls.length > 0 && onZoomImage && (
            <button
              type="button"
              className="btn ghost sm q-zoom-btn"
              onClick={() => onZoomImage(imageUrls[0])}
              title="Phóng to đồ thị hoặc hình vẽ (Phím Z)"
            >
              <ZoomIn size={14} aria-hidden="true" />
              <span>Phóng to hình vẽ</span>
            </button>
          )}
        </div>
      )}

      <div className="q-stem-wrap">
        <MathText as="div" className="q-stem" text={item.stem} />
        {compact && imageUrls.length > 0 && onZoomImage && (
          <button
            type="button"
            className="q-zoom-inline-btn"
            onClick={() => onZoomImage(imageUrls[0])}
            title="Phóng to đồ thị hoặc hình vẽ (Phím Z)"
          >
            <ZoomIn size={14} aria-hidden="true" />
            <span>Phóng to hình vẽ</span>
          </button>
        )}
      </div>

      {item.type === 'mcq' && (
        <div className={`q-opt-grid ${twoColMcq ? 'is-two-col' : ''}`} role="group" aria-label="Các phương án trả lời">
          {item.options.map((o, i) => {
            const isElim = Boolean(eliminatedOptions?.includes(i));
            const isSelected = !review && response === i;
            let stateCls = isSelected ? 'is-selected' : '';
            if (review) {
              stateCls = i === review.correctAnswer ? 'is-right' : response === i ? 'is-wrong' : '';
            }
            if (isElim && !review) stateCls += ' is-eliminated';
            const letter = 'ABCD'[i] ?? String(i + 1);
            return (
              <div key={i} className={`q-opt-card ${stateCls} ${canEliminate ? 'has-elim' : ''}`}>
                <button
                  type="button"
                  className="q-opt-main"
                  disabled={ro}
                  onClick={() => {
                    if (isElim) {
                      onToggleEliminate?.(i);
                    } else {
                      onChange?.(response === i ? null : i);
                    }
                  }}
                  aria-pressed={response === i}
                >
                  <span className="q-opt-letter" aria-hidden="true">{letter}</span>
                  <span className="q-opt-body">
                    <MathText text={o} />
                  </span>
                  {isElim && !review && <span className="q-opt-elim-note">Đã loại</span>}
                </button>
                {canEliminate && (
                  <button
                    type="button"
                    className={`q-opt-elim ${isElim ? 'is-active' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleEliminate?.(i);
                    }}
                    title={isElim ? 'Khôi phục phương án này' : 'Loại trừ phương án này'}
                    aria-label={isElim ? `Khôi phục phương án ${letter}` : `Loại trừ phương án ${letter}`}
                  >
                    {isElim ? <RotateCcw size={13} aria-hidden="true" /> : <X size={13} aria-hidden="true" />}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {item.type === 'tf' && (
        <div className="q-tf-wrap">
          <div className="q-tf-list" role="group" aria-label="Các ý Đúng hoặc Sai">
            {item.options.map((s, i) => {
              const v = Array.isArray(response) ? response[i] : undefined;
              const set = (x: boolean) => {
                const next = Array.isArray(response) ? [...response] : [null, null, null, null];
                next[i] = next[i] === x ? null : x;
                onChange?.(next);
              };
              const correct = review ? review.correctAnswer?.[i] : undefined;
              const label = 'abcd'[i] ?? String(i + 1);
              return (
                <div className={`q-tf-row ${typeof v === 'boolean' ? 'is-answered' : ''}`} key={i}>
                  <div className="q-tf-content">
                    <span className="q-tf-badge" aria-hidden="true">{label}</span>
                    <div className="q-tf-text">
                      <MathText text={s} />
                      {review && typeof v === 'boolean' && v !== correct && (
                        <span className="q-tf-wrong-tag">Chưa đúng</span>
                      )}
                    </div>
                  </div>
                  <div className="q-tf-seg" role="group" aria-label={`Ý ${label}`}>
                    <button
                      type="button"
                      className={`q-tf-opt ${v === true ? 'is-true' : ''} ${review && correct === true ? 'is-mark' : ''}`}
                      disabled={ro}
                      onClick={() => set(true)}
                      aria-pressed={v === true}
                    >
                      {v === true && <Check size={13} aria-hidden="true" />}
                      <span>Đúng</span>
                    </button>
                    <button
                      type="button"
                      className={`q-tf-opt ${v === false ? 'is-false' : ''} ${review && correct === false ? 'is-mark' : ''}`}
                      disabled={ro}
                      onClick={() => set(false)}
                      aria-pressed={v === false}
                    >
                      {v === false && <X size={13} aria-hidden="true" />}
                      <span>Sai</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {review && <div className="q-tf-review-note">Viền nổi là đáp án đúng.</div>}
        </div>
      )}

      {item.type === 'short' && (
        <div className="q-short-panel">
          <label className="q-short-label" htmlFor={`q-short-${item.qid}`}>
            Đáp án của bạn
          </label>
          <div className="q-short-row">
            <input
              id={`q-short-${item.qid}`}
              className="q-short-input tabular-nums"
              inputMode="decimal"
              maxLength={12}
              placeholder="Ví dụ: -1,5"
              value={response ?? ''}
              readOnly={ro}
              onChange={(e) => onChange?.(e.target.value.replace(/[^0-9,.\-−/]/g, ''))}
              aria-label="Đáp án của bạn"
            />
            {review && (
              <span className={`q-short-review ${review.grade?.correct ? 'is-right' : 'is-wrong'}`}>
                Đáp án đúng: <strong>{String(review.correctAnswer).split(';')[0]}</strong>
              </span>
            )}
          </div>
          {!ro && !review && (
            <p className="q-short-hint">Dùng dấu phẩy (,) cho số thập phân.</p>
          )}
        </div>
      )}

      {review && <ReviewBox review={review} type={item.type} />}
    </div>
  );
}

export function ReviewBox({ review, type }: { review: Review; type: string }) {
  const { meta } = useApp();
  const g = review.grade;
  const d = review.diagnosis;
  const state = !g ? 'wrong' : g.correct ? 'right' : g.points > 0 ? 'half' : 'wrong';
  return (
    <div className={`feedback fb-${state}`}>
      <div className="row between">
        <b>{state === 'right' ? 'Chính xác!' : d?.kind === 'blank' ? 'Bỏ trống' : state === 'half' ? `Đúng ${g?.parts?.filter(Boolean).length ?? 0}/4 ý` : 'Chưa đúng'}</b>
        {g && (
          <span className="small strong">
            {(g.points / 1000).toLocaleString('vi-VN')} / {(g.max / 1000).toLocaleString('vi-VN')} điểm
          </span>
        )}
      </div>
      {d?.errors?.length > 0 && (
        <div className="stack mt" style={{ gap: 6 }}>
          {d.errors.map((e: any, i: number) => (
            <div key={i} className="row small" style={{ gap: 6 }}>
              <ErrorTypeBadge type={e.type} />
              <MathText text={e.note} />
            </div>
          ))}
          <div className="tiny muted">Gợi ý: {meta.errorTypes[d.errors[0].type]?.action}</div>
        </div>
      )}
      {review.explanation && (
        <div className="explain">
          <div className="row between tiny muted mb">
            <span className="strong">Lời giải</span>
            {review.source && <SourceBadge source={review.source} />}
          </div>
          <MathText as="div" text={review.explanation} />
        </div>
      )}
      {type === 'tf' && !review.explanation && null}
    </div>
  );
}

export function isAnswered(type: string, r: any) {
  if (type === 'mcq') return Number.isInteger(r);
  if (type === 'tf') return Array.isArray(r) && r.some((x) => typeof x === 'boolean');
  return typeof r === 'string' && r.trim() !== '';
}
