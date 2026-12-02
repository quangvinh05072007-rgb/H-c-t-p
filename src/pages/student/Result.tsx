import { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  CircleMinus,
  CircleX,
  Download,
  Eye,
  Loader2,
  Lock,
  MessageSquareWarning,
  RotateCcw,
  Timer,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { download, get, post } from '../../api';
import { Bar, ErrorBox, ErrorTypeBadge, fmtDateTime, fmtScore, go, Loading, Modal, pct, useApp, useAsync } from '../../ui/kit';
import { QuestionView } from '../../ui/Question';
import { formatHistoryDuration } from '../../utils/historyHelpers';
import './result-page.css';

const PART_NAMES: Record<'I' | 'II' | 'III', string> = {
  I: 'Phần I: Trắc nghiệm nhiều lựa chọn',
  II: 'Phần II: Trắc nghiệm đúng/sai',
  III: 'Phần III: Trả lời ngắn',
};

const APPEAL_STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  open: { label: 'Chờ xử lý', cls: 'amber' },
  accepted: { label: 'Đã giải quyết · Chấp nhận', cls: 'green' },
  rejected: { label: 'Đã phản hồi · Không chấp nhận', cls: 'red' },
};

export function AttemptReview({ data, showAll = false, onAppeal }: { data: any; showAll?: boolean; onAppeal?: (qid: number) => void }) {
  const [filter, setFilter] = useState<'wrong' | 'all'>(showAll ? 'all' : 'wrong');

  const r = data.result;
  const byQ = Object.fromEntries((r?.items ?? []).map((x: any) => [x.qid, x]));
  const list = data.items.filter((it: any) => filter === 'all' || !byQ[it.qid]?.grade?.correct);

  return (
    <div className="card">
      <div className="card-head">
        <div>
          <h2>Xem lại từng câu</h2>
          <p className="tiny muted" style={{ margin: '2px 0 0' }}>
            Đối chiếu câu trả lời của em với đáp án và lời giải trong bài làm này.
          </p>
        </div>
        <div className="seg">
          <button type="button" className={filter === 'wrong' ? 'on' : ''} onClick={() => setFilter('wrong')}>
            Câu chưa đúng
          </button>
          <button type="button" className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>
            Tất cả
          </button>
        </div>
      </div>
      {list.length === 0 && <div className="empty">Không có câu sai trong bài này.</div>}
      <div className="stack">
        {list.map((it: any) => {
          const x = byQ[it.qid];
          return (
            <div key={it.qid} className="card flat">
              <QuestionView
                item={it}
                response={data.responses?.[it.qid]}
                review={
                  x
                    ? {
                        correctAnswer: x.correctAnswer,
                        explanation: x.explanation,
                        source: x.source,
                        grade: x.grade,
                        diagnosis: x.diagnosis,
                      }
                    : null
                }
              />
              {onAppeal && (
                <div className="row mt" style={{ gap: 8 }}>
                  <button type="button" className="btn ghost sm" onClick={() => onAppeal(it.qid)}>
                    <MessageSquareWarning size={14} aria-hidden="true" />
                    <span>Khiếu nại câu này</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ResultSummary({ data }: { data: any }) {
  const { meta } = useApp();
  const r = data.result;
  const errs = Object.entries(r.errorCount ?? {}).filter(([, n]) => (n as number) > 0) as [string, number][];
  const maxErr = Math.max(1, ...errs.map(([, n]) => n));
  return (
    <div className="grid-2">
      <div className="card">
        <h2>Điểm từng phần</h2>
        {(['I', 'II', 'III'] as const).map((p) =>
          r.byPart?.[p]?.max ? (
            <div key={p} className="mb">
              <div className="row between small">
                <span>{PART_NAMES[p]}</span>
                <b className="tabular-nums">
                  {fmtScore(r.byPart[p].points)} / {fmtScore(r.byPart[p].max)}
                </b>
              </div>
              <Bar value={r.byPart[p].points / r.byPart[p].max} />
            </div>
          ) : null,
        )}
        <h3 className="mt">Theo chuyên đề</h3>
        {(r.topics ?? []).map((t: any) => (
          <div key={t.topic} className="mb">
            <div className="row between small">
              <span>{t.name}</span>
              <span className="muted tabular-nums">{pct(t.ratio)}</span>
            </div>
            <Bar value={t.ratio} />
          </div>
        ))}
      </div>
      <div className="card">
        <h2>Kiểu lỗi ghi nhận</h2>
        {errs.length === 0 ? (
          <p className="muted">Không có lỗi sai nào được ghi nhận.</p>
        ) : (
          <div className="stack">
            {errs
              .sort((a, b) => b[1] - a[1])
              .map(([k, n]) => (
                <div key={k}>
                  <div className="row between small">
                    <ErrorTypeBadge type={k} />
                    <b>{n} lỗi</b>
                  </div>
                  <div className="bar mt" style={{ marginTop: 4 }}>
                    <span style={{ width: `${(n / maxErr) * 100}%`, background: 'var(--violet)' }} />
                  </div>
                  <div className="tiny muted">{meta.errorTypes[k]?.hint}</div>
                </div>
              ))}
          </div>
        )}
        {r.dominantError && (
          <div className="alert info mt small">
            <b>Gợi ý:</b> {meta.errorTypes[r.dominantError]?.action}.
          </div>
        )}
      </div>
    </div>
  );
}

function fmtDurationSec(sec: number) {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s} giây`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m} phút ${r} giây` : `${m} phút`;
}

function verdict(score: number) {
  if (score >= 9) return 'Xuất sắc';
  if (score >= 8) return 'Giỏi';
  if (score >= 6.5) return 'Khá';
  if (score >= 5) return 'Trung bình';
  return 'Cần cố gắng';
}

export function ResultPage({
  attemptId,
  embedded = false,
  backLabel,
  onBack,
  onViewAnswers,
}: {
  attemptId: number;
  embedded?: boolean;
  backLabel?: string;
  onBack?: () => void;
  onViewAnswers?: () => void;
}) {
  const { toast } = useApp();
  const { data, error, loading, reload } = useAsync(() => get<any>(`/api/attempts/${attemptId}/result`), [attemptId]);
  const [retaking, setRetaking] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [appealOpen, setAppealOpen] = useState(false);
  const [appealReason, setAppealReason] = useState('');
  const [submittingAppeal, setSubmittingAppeal] = useState(false);

  const handleBack = () => (onBack ? onBack() : go('/lich-su'));
  const resolvedBackLabel = backLabel ?? 'Lịch sử';
  const handleViewAnswers = () => (onViewAnswers ? onViewAnswers() : go(`/ket-qua/${attemptId}/dap-an`));

  const handleRetake = async () => {
    setRetaking(true);
    try {
      const next = data?.retryAssignment
        ? await post<{ id: number }>('/api/attempts/start', { assignmentId: data.retryAssignment.id, retryAfterAttemptId: attemptId })
        : await post<{ id: number }>(`/api/attempts/${attemptId}/retake`);
      go(`/thi/${next.id}`);
    } catch (e: any) {
      toast(e?.message || 'Không thể bắt đầu làm lại đề này.');
      setRetaking(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      const fallback = `de-thi-${attemptId}${data?.variantCode ? `-ma-${data.variantCode}` : ''}.pdf`;
      await download(`/api/attempts/${attemptId}/pdf`, fallback);
    } catch (e: any) {
      toast(e?.message || 'Không thể tải đề PDF. Vui lòng thử lại.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleSubmitAppeal = async () => {
    if (appealReason.trim().length < 10) {
      toast('Vui lòng nhập lý do khiếu nại ít nhất 10 ký tự.');
      return;
    }
    setSubmittingAppeal(true);
    try {
      await post(`/api/attempts/${attemptId}/appeals`, { reason: appealReason.trim() });
      toast('Đã gửi khiếu nại. Giáo viên sẽ xem xét và phản hồi em.');
      setAppealOpen(false);
      setAppealReason('');
      reload();
    } catch (e: any) {
      toast(e?.message || 'Không thể gửi khiếu nại.');
    } finally {
      setSubmittingAppeal(false);
    }
  };

  if (loading) return <Loading text="Đang tải kết quả bài làm…" />;
  if (error || !data) return <ErrorBox error={error ?? 'Không tải được kết quả bài làm.'} onRetry={reload} />;

  const total = data.items?.length ?? 0;
  const answeredCount =
    data.answeredCount ??
    Object.values(data.responses ?? {}).filter((v: any) => v !== null && v !== undefined && v !== '').length;
  const scoreVisible = data.scoreVisible !== undefined ? Boolean(data.scoreVisible) : Boolean(data.result);
  const answersVisible =
    data.answersVisible !== undefined
      ? Boolean(data.answersVisible)
      : Boolean(data.result?.items?.length || data.kind === 'practice');
  const releaseLabel = data.releaseAt ? fmtDateTime(data.releaseAt) : 'khi giáo viên công bố';
  const durationLabel = formatHistoryDuration(data.durationMin);
  const categoryLabel =
    data.categoryLabel ||
    (data.kind === 'assignment' ? 'Bài trên lớp' : data.mode === 'mock' || data.mode === 'timed' ? 'Luyện đề' : 'Chuyên đề');

  // Bài đã nộp nhưng điểm chưa công bố
  if (!scoreVisible || !data.result) {
    return (
      <div className="su-page" style={{ maxWidth: 720, ...(embedded ? { margin: '0 auto', padding: '28px 20px 48px' } : {}) }}>
        <section className="su-card" style={{ textAlign: 'center', padding: 28 }}>
          <CheckCircle2 size={36} color="var(--good)" aria-hidden="true" />
          <div className="su-row-meta" style={{ justifyContent: 'center', marginTop: 8 }}>
            {categoryLabel}
            {data.className ? ` · Lớp ${data.className}` : ''}
          </div>
          <h1 style={{ margin: '6px 0', fontSize: 22 }}>{data.title}</h1>
          <p className="su-sub" style={{ margin: '0 auto 14px', maxWidth: 460 }}>
            {data.status === 'auto_submitted' ? 'Hết giờ, hệ thống đã tự động ghi nhận bài làm. ' : 'Đã ghi nhận bài nộp. '}
            Điểm và đáp án sẽ mở {releaseLabel}.
          </p>
          <div className="su-stats" style={{ justifyContent: 'center' }}>
            <span className="su-stat">Đã trả lời <b className="tabular-nums">{answeredCount}/{total}</b></span>
            <span className="su-stat">Nộp lúc <b style={{ fontSize: 13 }} className="tabular-nums">{data.submittedAt ? fmtDateTime(data.submittedAt) : 'vừa xong'}</b></span>
            {durationLabel && <span className="su-stat">Thời gian <b className="tabular-nums">{durationLabel}</b></span>}
          </div>
          <div className="su-actions" style={{ justifyContent: 'center', maxWidth: 360, margin: '16px auto 0' }}>
            {data.retryAssignment && <button type="button" className="btn primary" disabled={retaking} onClick={handleRetake}>
              Làm lượt {data.retryAssignment.nextAttempt}/{data.retryAssignment.maxAttempts}
            </button>}
            <button type="button" className="btn" onClick={reload}>Kiểm tra lại</button>
            <button type="button" className="btn" onClick={handleBack}>{embedded ? resolvedBackLabel : 'Về Lịch sử'}</button>
          </div>
        </section>
      </div>
    );
  }

  const r = data.result;
  const rItems = r.items ?? [];
  const correctCount = rItems.filter((x: any) => x.grade?.correct).length;
  const blankCount = rItems.filter((x: any) => x.diagnosis?.kind === 'blank').length;
  const wrongCount = Math.max(0, rItems.length - correctCount - blankCount);
  const delta = data.previous?.score10 != null ? Math.round((r.score10 - data.previous.score10) * 100) / 100 : null;
  const scoreProgress = Math.min(100, Math.max(0, r.score10 * 10));
  const activeParts = (['I', 'II', 'III'] as const).filter((p) => r.byPart?.[p]?.max);
  const totalTimeSec = Object.values(data.times ?? {}).reduce((sum: number, v: any) => sum + (Number(v) > 0 ? Number(v) : 0), 0);

  return (
    <div className={`su-page student-result${embedded ? ' is-embedded' : ''}`}>
      <header className="student-result-head">
        <div>
          <button type="button" className="su-link student-result-back" onClick={handleBack}>
            <ArrowLeft size={14} aria-hidden="true" /> {resolvedBackLabel}
          </button>
          <h1>{data.title}</h1>
          <p className="student-result-meta tabular-nums">
            <span>{categoryLabel}</span>
            {data.className && (
              <>
                <span aria-hidden="true">·</span>
                <span>Lớp {data.className}</span>
              </>
            )}
            {data.submittedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span>Nộp {fmtDateTime(data.submittedAt)}</span>
              </>
            )}
            {durationLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span>Thời gian cho phép: {durationLabel}</span>
              </>
            )}
            {data.variantCode && (
              <>
                <span aria-hidden="true">·</span>
                <span>Mã đề {data.variantCode}</span>
              </>
            )}
            {data.status === 'auto_submitted' && (
              <>
                <span aria-hidden="true">·</span>
                <span>Tự nộp khi hết giờ</span>
              </>
            )}
          </p>
        </div>
      </header>

      <section className="student-result-report" aria-label="Tổng quan kết quả bài làm">
        <div className="student-result-overview">
          <div className="student-result-score">
            <h2>Điểm bài làm</h2>
            <div className="student-result-score-ring">
              <svg viewBox="0 0 128 128" aria-hidden="true">
                <circle cx="64" cy="64" r="57" />
                <circle cx="64" cy="64" r="57" pathLength="100" strokeDasharray={`${scoreProgress} 100`} />
              </svg>
              <div className="student-result-score-value tabular-nums">
                <strong>{fmtScore(r.score10)}</strong><span> / 10</span>
              </div>
            </div>
            <div className="student-result-verdict">{verdict(r.score10)}</div>
            {data.totalAttempts > 1 && (
              <span className="student-result-score-note tabular-nums">
                Lần làm thứ {data.attemptNumber}/{data.totalAttempts}
              </span>
            )}
            {delta !== null && Math.abs(delta) >= 0.01 && (
              <span className="student-result-score-note tabular-nums">
                {delta > 0 ? <TrendingUp size={14} aria-hidden="true" /> : <TrendingDown size={14} aria-hidden="true" />}
                {delta > 0 ? '+' : '−'}{fmtScore(Math.abs(delta))} so với lần trước ({fmtScore(data.previous.score10)})
              </span>
            )}
          </div>

          <div className="student-result-detail">
            {answersVisible && (
              <dl className="student-result-stats">
                <div className="is-correct">
                  <dt><CheckCircle2 size={16} aria-hidden="true" /> Câu đúng</dt>
                  <dd className="tabular-nums">{correctCount}</dd>
                </div>
                <div className="is-incorrect">
                  <dt><CircleX size={16} aria-hidden="true" /> Câu sai</dt>
                  <dd className="tabular-nums">{wrongCount}</dd>
                </div>
                <div className="is-blank">
                  <dt><CircleMinus size={16} aria-hidden="true" /> Bỏ trống</dt>
                  <dd className="tabular-nums">{blankCount}</dd>
                </div>
              </dl>
            )}

            {activeParts.length > 0 && (
              <div className="student-result-parts">
                <h2>Điểm từng phần</h2>
                {activeParts.map((p) => (
                  <div key={p} className="student-result-part">
                    <div className="student-result-part-label">
                      <span>{PART_NAMES[p]}</span>
                      <strong className="tabular-nums">{fmtScore(r.byPart[p].points)} / {fmtScore(r.byPart[p].max)}</strong>
                    </div>
                    <div className="student-result-track" aria-hidden="true">
                      <span style={{ width: `${Math.min(100, Math.max(0, (r.byPart[p].points / r.byPart[p].max) * 100))}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
            {answersVisible && totalTimeSec > 0 && (
              <p className="student-result-time tabular-nums">
                <Timer size={16} aria-hidden="true" /> Thời lượng ghi nhận <strong>{fmtDurationSec(totalTimeSec)}</strong>
              </p>
            )}
          </div>
        </div>
          <div className="student-result-actions" aria-label="Thao tác với bài làm">
          {answersVisible && (
            <button type="button" className="btn primary" onClick={handleViewAnswers}>
              <Eye size={15} aria-hidden="true" /> Xem lại bài làm
            </button>
          )}
          {data.canRetake && (
            <button type="button" className="btn" onClick={handleRetake} disabled={retaking}>
              <RotateCcw size={15} aria-hidden="true" /> {retaking ? 'Đang tạo đề…' : 'Làm lại đề'}
            </button>
          )}
          {data.canDownloadPdf && (
            <button
              type="button"
              className="btn"
              onClick={handleDownloadPdf}
              disabled={downloadingPdf}
              title="Tải đề thi PDF"
            >
              {downloadingPdf ? (
                <Loader2 size={15} className="hs3-spin" aria-hidden="true" />
              ) : (
                <Download size={15} aria-hidden="true" />
              )}
              <span>{downloadingPdf ? 'Đang tải PDF…' : 'Tải đề PDF'}</span>
            </button>
          )}
          {data.canAppeal && (
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                setAppealReason('');
                setAppealOpen(true);
              }}
            >
              <MessageSquareWarning size={15} aria-hidden="true" /> Khiếu nại
            </button>
          )}
        </div>
      </section>

      {/* Nhận xét giáo viên */}
      {(data.teacherFeedback || data.teacherStamp) && (
        <section className="su-card su-feedback" aria-label="Phản hồi của giáo viên">
          <div style={{ flex: 1, minWidth: 0 }}>
            <strong>{data.teacherStamp || 'Phản hồi của giáo viên'}</strong>
            {data.feedbackAt && (
              <span className="su-row-meta" style={{ display: 'inline-flex', marginLeft: 8 }}>
                {fmtDateTime(data.feedbackAt)}
              </span>
            )}
            {data.teacherFeedback && <p>“{data.teacherFeedback}”</p>}
          </div>
        </section>
      )}

      {r.late && !r.late.accepted && (
        <div className="su-card" style={{ background: 'var(--warn-soft)', borderColor: 'transparent', fontSize: 13 }}>
          Một phần bài làm lúc mất mạng được gửi sau giờ nộp. Giáo viên sẽ xem xét có tính hay không.
        </div>
      )}

      {!answersVisible && (
        <section className="su-card" style={{ background: 'var(--warn-soft)', borderColor: 'transparent' }} aria-label="Đáp án tạm ẩn">
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <Lock size={18} color="var(--warn)" aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Đáp án và lời giải đang tạm ẩn</strong>
              <div className="su-row-meta">Sẽ mở {releaseLabel} (hoặc khi giáo viên công bố). Tải đề PDF và khiếu nại cũng mở lúc đó.</div>
              <button type="button" className="btn sm" style={{ marginTop: 10 }} onClick={reload}>
                Kiểm tra lại
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Danh sách khiếu nại đã gửi cho bài làm này (nếu có) */}
      {Array.isArray(data.appeals) && data.appeals.length > 0 && (
        <section className="su-card" aria-label="Khiếu nại của bài làm này">
          <div className="su-card-head">
            <h2>Khiếu nại đã gửi ({data.appeals.length})</h2>
            <a className="su-link" href="#/khieu-nai">Xem tất cả khiếu nại</a>
          </div>
          <div className="stack" style={{ gap: 10 }}>
            {data.appeals.map((ap: any) => {
              const st = APPEAL_STATUS_LABEL[ap.status] ?? { label: ap.status, cls: '' };
              const qNo = ap.qid ? data.items?.find((x: any) => x.qid === ap.qid)?.no : null;
              return (
                <div key={ap.id} className="rp3-appeal-row">
                  <div className="row between" style={{ gap: 8 }}>
                    <strong className="small">{qNo ? `Câu ${qNo}` : 'Khiếu nại chung bài làm'}</strong>
                    <span className={`badge ${st.cls}`}>{st.label}</span>
                  </div>
                  <p className="small preserve-lines" style={{ margin: '4px 0' }}>{ap.reason}</p>
                  <div className="tiny muted tabular-nums">Gửi lúc {fmtDateTime(ap.createdAt)}</div>
                  {ap.note && (
                    <div className="rp3-appeal-note">
                      <strong className="tiny">Phản hồi của giáo viên:</strong>
                      <p className="small preserve-lines" style={{ margin: '2px 0 0' }}>{ap.note}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Modal gửi khiếu nại gắn sẵn attemptId */}
      {appealOpen && (
        <Modal title="Gửi khiếu nại bài làm" onClose={() => !submittingAppeal && setAppealOpen(false)} width={480}>
          <div className="stack" style={{ gap: 12 }}>
            <p className="small muted" style={{ margin: 0, lineHeight: 1.55 }}>
              Khiếu nại được gắn tự động với bài <strong>{data.title}</strong>. Nếu muốn khiếu nại riêng một câu hỏi, em cũng có thể bấm trực tiếp trong mục <strong>Xem lại bài làm</strong>.
            </p>
            <textarea
              className="input"
              rows={4}
              autoFocus
              placeholder="Nêu rõ lý do khiếu nại (tối thiểu 10 ký tự)..."
              value={appealReason}
              onChange={(e) => setAppealReason(e.target.value)}
              style={{ width: '100%', fontSize: 13.5 }}
            />
            <div className="row end" style={{ gap: 8 }}>
              <button type="button" className="btn" disabled={submittingAppeal} onClick={() => setAppealOpen(false)}>
                Hủy
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={submittingAppeal || appealReason.trim().length < 10}
                onClick={handleSubmitAppeal}
              >
                {submittingAppeal ? 'Đang gửi…' : 'Gửi khiếu nại'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
