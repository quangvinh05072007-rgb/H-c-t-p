import { useMemo, useState } from 'react';
import { ChevronRight, Lock } from 'lucide-react';
import { fmtDateTime, fmtScore, scoreColor } from '../kit';
import { filterScoresByMode, ScoreModeGroup } from '../../utils/studentProfileHelpers';
import { HistoryRow, TYPE_LABEL } from './types';

const HISTORY_INITIAL_LIMIT = 12;

interface ResultsHistoryTabProps {
  history: HistoryRow[];
}

export function ResultsHistoryTab({ history }: ResultsHistoryTabProps) {
  const [modeFilter, setModeFilter] = useState<ScoreModeGroup>('all');
  const [showAll, setShowAll] = useState(false);

  const counts = useMemo(
    () => ({
      all: history.length,
      mock: filterScoresByMode(history, 'mock').length,
      assigned: filterScoresByMode(history, 'assigned').length,
      practice: filterScoresByMode(history, 'practice').length,
    }),
    [history],
  );

  const filtered = useMemo(
    () => filterScoresByMode(history, modeFilter),
    [history, modeFilter],
  );
  const visible = showAll ? filtered : filtered.slice(0, HISTORY_INITIAL_LIMIT);

  return (
    <section className="pf2-panel pf2-history-panel" aria-label="Lịch sử tất cả bài làm">
      <div className="pf2-panel-head" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2>Lịch sử bài làm</h2>
          <p className="pf2-panel-sub">
            Phân biệt rõ Thi thử, Bài được giao và Bài tự luyện · Nhấn vào bài để xem chi tiết
          </p>
        </div>

        <div className="seg" role="group" aria-label="Lọc lịch sử theo nhóm bài">
          {(
            [
              { key: 'all', label: `Tất cả (${counts.all})` },
              { key: 'mock', label: `Thi thử (${counts.mock})` },
              { key: 'assigned', label: `Bài giao (${counts.assigned})` },
              { key: 'practice', label: `Tự luyện (${counts.practice})` },
            ] as const
          ).map((opt) => (
            <button
              key={opt.key}
              type="button"
              className={modeFilter === opt.key ? 'on' : ''}
              onClick={() => {
                setModeFilter(opt.key);
                setShowAll(false);
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="pf2-empty-inline">
          {modeFilter === 'all'
            ? 'Chưa có bài làm nào được ghi nhận.'
            : 'Không có bài làm nào thuộc nhóm này.'}
        </div>
      ) : (
        <div className="pf2-table">
          <div className="pf2-table-head" aria-hidden="true">
            <span>Bài làm</span>
            <span>Thời gian</span>
            <span>Quy mô</span>
            <span className="pf2-col-right">Kết quả</span>
          </div>

          {visible.map((h) => {
            const scorePct = h.score10 !== null ? Math.max(0, Math.min(100, h.score10 * 10)) : 0;
            const answersLocked = !h.hidden && h.answersVisible === false;
            return (
              <a key={h.id} className="pf2-trow" href={`#/ket-qua/${h.id}`}>
                <div className="pf2-tcell-title">
                  <span className="pf2-row-title">{h.title}</span>
                  <span className="pf2-row-sub">
                    <span className={`pf2-type-dot is-${h.type}`} aria-hidden="true" />
                    <span>{TYPE_LABEL[h.type] ?? h.type}</span>
                    {h.className && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Lớp {h.className}</span>
                      </>
                    )}
                    {answersLocked && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: 'var(--warn)' }}>
                          <Lock size={11} aria-hidden="true" />
                          Chờ mở đáp án
                        </span>
                      </>
                    )}
                  </span>
                </div>

                <div className="pf2-tcell-date mono-num">{fmtDateTime(h.at)}</div>

                <div className="pf2-tcell-qty mono-num">{h.questions} câu</div>

                <div className="pf2-tcell-score">
                  {!h.hidden && h.score10 !== null && (
                    <div className="pf2-mini-meter" aria-hidden="true">
                      <span style={{ width: `${scorePct}%`, background: scoreColor(h.score10) }} />
                    </div>
                  )}
                  <strong
                    className="mono-num"
                    style={{
                      color: h.hidden ? 'var(--ink-3)' : scoreColor(h.score10),
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    {h.hidden ? (
                      <>
                        <Lock size={12} aria-hidden="true" />
                        Chờ công bố
                      </>
                    ) : h.score10 === null ? (
                      '—'
                    ) : (
                      fmtScore(h.score10)
                    )}
                  </strong>
                  <ChevronRight size={14} className="pf2-row-chev" aria-hidden="true" />
                </div>
              </a>
            );
          })}

          {filtered.length > HISTORY_INITIAL_LIMIT && (
            <div className="pf2-table-more">
              <button type="button" className="su-link" onClick={() => setShowAll((v) => !v)}>
                {showAll ? 'Thu gọn lịch sử' : `Xem tất cả ${filtered.length} bài làm`}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
