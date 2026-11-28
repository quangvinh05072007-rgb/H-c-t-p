import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, FilePlus2 } from 'lucide-react';
import { get } from '../../api';
import { ErrorBox, fmtDateTime, fmtScore, go, Loading, scoreColor, useApp, useAsync } from '../../ui/kit';

type TodoItem = {
  kind: 'appeal' | 'closing' | 'review' | 'drafts' | 'import';
  label: string;
  meta: string;
  href: string;
  closeAt?: number;
};

function remainingLabel(closeAt: number, now: number): { label: string; dot: string } {
  const diff = closeAt - now;
  if (diff <= 0) return { label: 'Đã đóng', dot: '' };
  const hours = Math.floor(diff / 3_600_000);
  if (hours < 2) return { label: `Còn ${Math.max(1, Math.floor(diff / 60_000))} phút`, dot: 'is-bad' };
  if (hours < 24) return { label: `Hôm nay · còn ${hours} giờ`, dot: 'is-warn' };
  return { label: `Còn ${Math.floor(hours / 24)} ngày`, dot: 'is-good' };
}

export function TeacherHome() {
  const { user } = useApp();
  const { data, error, loading, reload } = useAsync(async () => {
    const [classes, assignments, exams, todo] = await Promise.all([
      get<{ classes: any[] }>('/api/classes?limit=50'),
      get<{ assignments: any[] }>('/api/assignments'),
      get<{ exams: any[] }>('/api/exams').catch(() => ({ exams: [] })),
      get<{ items: TodoItem[] }>('/api/teacher/todo').catch(() => ({ items: [] })),
    ]);
    return {
      classes: classes.classes ?? [],
      assignments: assignments.assignments ?? [],
      exams: exams.exams ?? [],
      todo: todo.items ?? [],
    };
  }, []);

  const [tab, setTab] = useState<'open' | 'closed'>('open');
  const [nowTs, setNowTs] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowTs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    return hour < 12 ? 'Chào buổi sáng' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
  }, []);

  if (loading && !data) return <Loading text="Đang mở bàn làm việc…" />;
  if (error || !data) return <ErrorBox error={error ?? 'Không tải được dữ liệu.'} onRetry={reload} />;

  const now = nowTs;
  const running = data.assignments.filter((a: any) => a.open_at <= now && a.close_at >= now);
  const upcoming = data.assignments.filter((a: any) => a.open_at > now);
  const closed = data.assignments.filter((a: any) => a.close_at < now);
  const totalStudents = data.classes.reduce((sum: number, c: any) => sum + Number(c.students ?? 0), 0);
  const list = tab === 'open' ? [...running, ...upcoming] : closed;

  const focusBanner = (() => {
    if (data.todo.length > 0) {
      const first = data.todo[0];
      return {
        kicker: `Ưu tiên xử lý · ${data.todo.length} việc cần xem`,
        title: first.label,
        meta: first.meta,
        cta: first.kind === 'appeal' ? 'Trả lời ngay' : first.kind === 'drafts' ? 'Duyệt ngay' : 'Xem chi tiết',
        onAction: () => go(first.href),
      };
    }
    if (running.length > 0) {
      const first = running[0];
      const rem = remainingLabel(first.close_at, now);
      return {
        kicker: `Đang mở trên lớp · ${running.length} bài thi/bài tập`,
        title: first.title,
        meta: `Lớp ${first.class_name} · ${first.submitted ?? 0}/${first.students ?? 0} học sinh đã nộp · ${rem.label}`,
        cta: 'Xem bảng điểm',
        onAction: () => go(`/lop/${first.class_id}/ket-qua/${first.id}`),
      };
    }
    return {
      kicker: `Bàn làm việc · ${data.classes.length} lớp · ${totalStudents} học sinh`,
      title: 'Tất cả lớp đều đang ổn định, không có việc tồn đọng',
      meta: 'Chọn đề trong kho để giao bài mới hoặc soạn nhanh một đề kiểm tra theo ma trận chuẩn.',
      cta: 'Giao đề từ kho',
      onAction: () => go('/thu-vien'),
    };
  })();

  const remainingTodos = data.todo.length > 1 ? data.todo.slice(1) : [];

  return (
    <div className="su-page sh-page">
      <header className="nx-header" style={{ borderBottom: 'none', paddingBottom: 0 }}>
        <div className="nx-header-main">
          <h1>{greeting}, {user?.displayName || 'Thầy/Cô'}</h1>
          <p className="nx-header-sub">
            {data.todo.length > 0
              ? `Có ${data.todo.length} việc cần xem · ${running.length} bài đang mở trên ${data.classes.length} lớp.`
              : `Mọi lớp đều ổn định · ${running.length} bài đang mở trên ${data.classes.length} lớp.`}
          </p>
        </div>
        <div className="nx-header-actions">
          <button type="button" className="btn ghost sm" onClick={() => go('/cham-phieu')}>
            Chấm phiếu OMR
          </button>
          <button type="button" className="btn sm" onClick={() => go('/ra-de')}>
            <FilePlus2 size={14} aria-hidden="true" /> Tạo đề mới
          </button>
        </div>
      </header>

      {/* Priority Focus Strip (Single Dominant CTA, Zero Decorative Dots) */}
      <section className="nx-spotlight is-teacher" aria-label="Tiêu điểm giảng dạy">
        <div className="nx-spotlight-body">
          <span className="nx-spotlight-kicker">{focusBanner.kicker}</span>
          <h2 className="nx-spotlight-title">{focusBanner.title}</h2>
          <span className="nx-spotlight-meta">{focusBanner.meta}</span>
        </div>
        <button type="button" className="btn primary" onClick={focusBanner.onAction}>
          {focusBanner.cta} <ArrowRight size={15} aria-hidden="true" />
        </button>
      </section>

      {/* Unified Single-Container 4-Column Hairline KPI Strip */}
      <section className="sh-kpi-strip" aria-label="Tóm tắt nhanh">
        <button type="button" className="sh-kpi-cell is-interactive" onClick={() => go('/lop-hoc')}>
          <span className="nx-stats-label">Lớp phụ trách</span>
          <strong className="nx-stats-value mono-num">{data.classes.length}</strong>
          <span className="nx-stats-sub"><span className="mono-num">{totalStudents}</span> học sinh</span>
        </button>

        <div className="sh-kpi-cell">
          <span className="nx-stats-label">Bài đang mở</span>
          <strong className="nx-stats-value mono-num">{running.length}</strong>
          <span className="nx-stats-sub">
            {upcoming.length > 0 ? <><span className="mono-num">{upcoming.length}</span> sắp mở</> : <><span className="mono-num">{closed.length}</span> bài đã đóng</>}
          </span>
        </div>

        <button type="button" className="sh-kpi-cell is-interactive" onClick={() => go('/thu-vien')}>
          <span className="nx-stats-label">Đề trong kho</span>
          <strong className="nx-stats-value mono-num">{data.exams.length}</strong>
          <span className="nx-stats-sub">Sẵn sàng giao lớp →</span>
        </button>

        <div className="sh-kpi-cell">
          <span className="nx-stats-label">Cần xử lý</span>
          <strong className="nx-stats-value mono-num" style={{ color: data.todo.length > 0 ? 'var(--warn)' : 'var(--good)' }}>
            {data.todo.length}
          </strong>
          <span className="nx-stats-sub">{data.todo.length > 0 ? 'Cần phản hồi' : 'Không tồn đọng'}</span>
        </div>
      </section>

      {/* Balanced 7:5 Workspace: Operations Left, Classes & Shortcuts Right */}
      <div className="su-split th-balanced-split">
        <div className="su-col" style={{ gap: 14 }}>
          {remainingTodos.length > 0 && (
            <section className="nx-panel" aria-label="Việc cần xử lý tiếp theo">
              <div className="nx-panel-head">
                <h2>Cần xử lý tiếp</h2>
                <span className="tiny muted mono-num">{remainingTodos.length} mục</span>
              </div>
              <div className="nx-row-list">
                {remainingTodos.slice(0, 4).map((t, i) => (
                  <div key={i} className="nx-row-item">
                    <div className="nx-row-copy">
                      <div className="nx-row-title">{t.label}</div>
                      <div className="nx-row-sub">{t.meta}</div>
                    </div>
                    <button type="button" className="nx-row-action" onClick={() => go(t.href)}>
                      {t.kind === 'appeal' ? 'Trả lời' : t.kind === 'drafts' ? 'Duyệt' : 'Xem'} <ArrowRight size={13} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="nx-panel" aria-label="Bài đã giao">
            <div className="nx-panel-head">
              <h2>Bài giao cho lớp</h2>
              <div className="nx-seg" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'open'}
                  className={tab === 'open' ? 'is-active' : ''}
                  onClick={() => setTab('open')}
                >
                  Đang mở ({running.length + upcoming.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'closed'}
                  className={tab === 'closed' ? 'is-active' : ''}
                  onClick={() => setTab('closed')}
                >
                  Đã đóng ({closed.length})
                </button>
              </div>
            </div>

            {list.length === 0 ? (
              <div className="sh-bento-empty">
                <span>{tab === 'open' ? 'Chưa có bài nào đang mở.' : 'Chưa có bài đã đóng.'}</span>
                <button type="button" className="nx-row-action" onClick={() => go('/thu-vien')}>
                  Giao từ Kho đề <ArrowRight size={13} aria-hidden="true" />
                </button>
              </div>
            ) : (
              <div className="nx-row-list">
                {list.slice(0, 6).map((a: any) => {
                  const isUpcoming = a.open_at > now;
                  const rem = remainingLabel(a.close_at, now);
                  return (
                    <div key={a.id} className="nx-row-item">
                      <div className="nx-row-copy">
                        <div className="nx-row-title">{a.title}</div>
                        <div className="nx-row-sub">
                          Lớp {a.class_name} · <span className="mono-num">{a.submitted ?? 0}/{a.students ?? 0}</span> đã nộp ·{' '}
                          {isUpcoming ? `Mở ${fmtDateTime(a.open_at)}` : tab === 'open' ? rem.label : 'Đã chấm'}
                        </div>
                      </div>
                      {tab === 'closed' && a.avg !== null && a.avg !== undefined && (
                        <strong className="mono-num small" style={{ color: scoreColor(a.avg), flexShrink: 0 }}>
                          TB {fmtScore(a.avg)}
                        </strong>
                      )}
                      <button type="button" className="nx-row-action" onClick={() => go(`/lop/${a.class_id}/ket-qua/${a.id}`)}>
                        Bảng điểm <ArrowRight size={13} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <div className="su-col" style={{ gap: 14 }}>
          <section className="nx-panel" aria-label="Lớp phụ trách">
            <div className="nx-panel-head">
              <h2>Lớp của tôi</h2>
              <a className="nx-inline-link" href="#/lop-hoc">Tất cả</a>
            </div>
            {data.classes.length === 0 ? (
              <div className="small muted">Chưa có lớp học nào.</div>
            ) : (
              <div className="nx-row-list">
                {data.classes.slice(0, 5).map((c: any) => (
                  <div key={c.id} className="nx-row-item">
                    <div className="nx-row-copy">
                      <div className="nx-row-title">{c.subject || 'Toán'} {c.name}</div>
                      <div className="nx-row-sub mono-num">
                        {c.students} học sinh{c.grade ? ` · Khối ${c.grade}` : ''}
                      </div>
                    </div>
                    <button type="button" className="nx-row-action" onClick={() => go(`/lop/${c.id}`)}>
                      Vào lớp <ArrowRight size={13} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="sh-bento-foot">
              <span className="tiny muted">Tổng hợp điểm &amp; tiến độ</span>
              <a className="nx-inline-link" href="#/bao-cao">
                Báo cáo định kỳ <ArrowRight size={13} aria-hidden="true" />
              </a>
            </div>
          </section>

          <section className="nx-panel th-quick-panel" aria-label="Lối tắt giảng dạy">
            <div className="nx-panel-head">
              <h2>Lối tắt nhanh</h2>
            </div>
            <div className="nx-row-list">
              <a className="nx-row-item is-link" href="#/thu-vien">
                <div className="nx-row-copy">
                  <div className="nx-row-title">Kho đề &amp; Trộn mã đề</div>
                  <div className="nx-row-sub"><span className="mono-num">{data.exams.length}</span> đề sẵn sàng giao hoặc xuất in</div>
                </div>
                <span className="nx-row-action">Mở <ArrowRight size={13} aria-hidden="true" /></span>
              </a>
              <a className="nx-row-item is-link" href="#/cham-phieu">
                <div className="nx-row-copy">
                  <div className="nx-row-title">Chấm phiếu tô OMR</div>
                  <div className="nx-row-sub">Nhận diện phiếu trắc nghiệm bằng OpenCV</div>
                </div>
                <span className="nx-row-action">Mở <ArrowRight size={13} aria-hidden="true" /></span>
              </a>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export default TeacherHome;
