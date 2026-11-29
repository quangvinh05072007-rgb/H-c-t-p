import { ArrowLeft, MessageSquareWarning } from 'lucide-react';
import { get } from '../../api';
import { ErrorBox, fmtDateTime, go, Loading, useAsync } from '../../ui/kit';

const APPEAL_STATUS: Record<string, { label: string; badge: string }> = {
  open: { label: 'Chờ xử lý', badge: 'amber' },
  in_progress: { label: 'Đang xử lý', badge: 'blue' },
  accepted: { label: 'Đã giải quyết · Chấp nhận', badge: 'green' },
  rejected: { label: 'Đã phản hồi · Không chấp nhận', badge: 'red' },
};

export function MyAppeals({ embedded = false }: { embedded?: boolean }) {
  const { data, error, loading, reload } = useAsync(() => get<{ appeals: any[] }>('/api/student/appeals'), []);

  return (
    <div className="stack" style={{ gap: 14 }}>
      {!embedded && (
        <header className="hs3-header">
          <div className="hs3-header-copy">
            <button
              type="button"
              className="su-link"
              onClick={() => go('/lich-su')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginBottom: 6 }}
            >
              <ArrowLeft size={14} aria-hidden="true" /> Lịch sử
            </button>
            <h1>Khiếu nại</h1>
            <p className="hs3-subtitle">Theo dõi các khiếu nại điểm đã gửi và phản hồi từ giáo viên.</p>
          </div>
        </header>
      )}

      {loading && <Loading text="Đang tải danh sách khiếu nại…" />}
      {error && <ErrorBox error={error} onRetry={reload} />}

      {!loading && !error && (data?.appeals?.length ?? 0) === 0 && (
        <section className="hs3-table-shell">
          <div className="hs3-empty">
            <span className="hs3-cat-icon is-class" aria-hidden="true" style={{ marginBottom: 4 }}>
              <MessageSquareWarning size={20} strokeWidth={1.85} />
            </span>
            <h2>Chưa có khiếu nại nào</h2>
            <p>Khi cần xem xét lại điểm số hoặc đáp án bài trên lớp, em có thể gửi khiếu nại trực tiếp trong chi tiết bài làm.</p>
            <div className="hs3-empty-actions">
              <a className="btn sm" href="#/lich-su">
                Về Lịch sử
              </a>
            </div>
          </div>
        </section>
      )}

      {!loading && !error && (data?.appeals?.length ?? 0) > 0 && (
        <section className="hs3-table-shell" aria-label="Danh sách khiếu nại đã gửi">
          <div className="hs3-appeals-list">
            {data!.appeals.map((a: any) => {
              const st = APPEAL_STATUS[a.status] ?? { label: a.status, badge: '' };
              const targetHref = a.qid ? `#/ket-qua/${a.attemptId}/dap-an?cau=${a.qid}` : `#/ket-qua/${a.attemptId}`;
              return (
                <article key={a.id} className="hs3-appeal-card">
                  <div className="row between" style={{ gap: 10, alignItems: 'flex-start' }}>
                    <div style={{ minWidth: 0 }}>
                      <a href={targetHref} className="hs3-appeal-title">
                        {a.title}
                      </a>
                      <div className="tiny muted tabular-nums" style={{ marginTop: 2 }}>
                        Gửi {fmtDateTime(a.createdAt)}
                        {a.qid ? ' · Khiếu nại câu hỏi' : ' · Khiếu nại bài làm'}
                      </div>
                    </div>
                    <span className={`badge ${st.badge}`}>{st.label}</span>
                  </div>

                  <p className="small preserve-lines" style={{ margin: '8px 0 0', color: 'var(--ink-2)' }}>
                    {a.reason}
                  </p>

                  {a.note && (
                    <div className="rp3-appeal-note">
                      <div className="row between" style={{ gap: 8 }}>
                        <strong className="tiny">Phản hồi của giáo viên</strong>
                        {a.resolvedAt && <time className="tiny muted tabular-nums">{fmtDateTime(a.resolvedAt)}</time>}
                      </div>
                      <p className="small preserve-lines" style={{ margin: '4px 0 0' }}>{a.note}</p>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
