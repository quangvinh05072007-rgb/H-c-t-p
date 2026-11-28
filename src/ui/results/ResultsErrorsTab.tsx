import { ArrowRight, BookMarked } from 'lucide-react';
import { go } from '../kit';
import { ProfileData } from './types';

interface ResultsErrorsTabProps {
  errors: ProfileData['errors'];
  reviewDue: number;
  errorTypesMeta?: Record<string, { label?: string; hint?: string; action?: string }>;
}

export function ResultsErrorsTab({
  errors,
  reviewDue,
  errorTypesMeta,
}: ResultsErrorsTabProps) {
  const totalErrorCount = errors.reduce((sum, item) => sum + item.n, 0);

  return (
    <section className="pf2-panel pf2-mastery-panel" aria-label="Phân tích lỗi sai 30 ngày">
      <div className="pf2-panel-head" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2>Phân tích lỗi sai (30 ngày gần đây)</h2>
          <p className="pf2-panel-sub tabular-nums">
            {totalErrorCount > 0
              ? `Tổng ${totalErrorCount} lượt sai đã chẩn đoán (không gồm bài chưa công bố đáp án)`
              : 'Chưa ghi nhận lỗi sai nào từ các bài đã công bố trong 30 ngày qua.'}
          </p>
        </div>

        <button type="button" className="btn primary sm" onClick={() => go('/chuyen-de')}>
          <BookMarked size={14} aria-hidden="true" />
          <span>Ôn theo Chuyên đề{reviewDue > 0 ? ` (${reviewDue} câu cần xem)` : ''}</span>
          <ArrowRight size={13} aria-hidden="true" />
        </button>
      </div>

      {errors.length === 0 ? (
        <div className="pf2-empty-inline">
          Chưa ghi nhận lỗi sai nào trong 30 ngày gần đây. Duy trì phong độ làm bài cẩn thận nhé!
        </div>
      ) : (
        <div className="pf2-error-grid">
          {errors.map((e) => {
            const share = totalErrorCount > 0 ? Math.round((e.n / totalErrorCount) * 100) : 0;
            const detail = errorTypesMeta?.[e.type];
            return (
              <div key={e.type} className="pf2-topic-row">
                <div className="pf2-topic-top">
                  <span className="pf2-topic-name">{e.label}</span>
                  <span className="pf2-topic-nums mono-num">
                    <strong className="is-weak">{e.n} câu</strong>
                    <small>{share}%</small>
                  </span>
                </div>
                <div className="pf2-bar" aria-hidden="true">
                  <span className="is-warn" style={{ width: `${Math.max(8, share)}%` }} />
                </div>
                {detail?.hint && (
                  <p className="tiny muted" style={{ margin: '6px 0 0', lineHeight: 1.45 }}>
                    {detail.hint}
                  </p>
                )}
                {detail?.action && (
                  <p className="tiny" style={{ margin: '4px 0 0', color: 'var(--primary)', fontWeight: 600 }}>
                    Khắc phục: {detail.action}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
