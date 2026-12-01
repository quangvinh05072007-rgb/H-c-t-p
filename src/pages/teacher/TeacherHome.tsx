import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, BarChart3, ClipboardList, Database, FileUp, FolderOpen, GraduationCap, Sun } from 'lucide-react';
import { get } from '../../api';
import { ErrorBox, fmtDateTime, fmtScore, go, Loading, scoreColor, useApp, useAsync } from '../../ui/kit';

type TodoItem = {
  kind: 'appeal' | 'closing' | 'review' | 'drafts' | 'import';
  label: string;
  meta: string;
  href: string;
  closeAt?: number;
};

type TeacherOverview = {
  now?: number;
  classes: { id: number; name: string; grade: number; students: number }[];
  assignments: { id: number; title: string; class_id: number; class_name: string; open_at: number; close_at: number; submitted: number; students: number; avg: number | null }[];
  todo: TodoItem[];
  recentExams: { id: number; title: string }[];
  metrics: { classCount: number; studentCount: number; pendingAppeals: number; pendingWritten: number; completionRate: number | null; openCount: number; upcomingCount: number; closedCount: number; todoCount: number };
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
  const { data, error, loading, reload } = useAsync(() => get<TeacherOverview>('/api/teacher/overview'), []);

  const [tab, setTab] = useState<'open' | 'upcoming' | 'closed'>('open');
  useEffect(() => {
    const timer = setInterval(reload, 60000);
    return () => clearInterval(timer);
  }, [reload]);

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    return hour < 12 ? 'Chào buổi sáng' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
  }, []);

  if (loading && !data) return <Loading text="Đang mở bàn làm việc…" />;
  if (error || !data) return <ErrorBox error={error ?? 'Không tải được dữ liệu.'} onRetry={reload} />;

  const now = data.now ?? Date.now();
  const { metrics } = data;
  const running = data.assignments.filter((a) => a.open_at <= now && a.close_at >= now);
  const upcoming = data.assignments.filter((a) => a.open_at > now);
  const closed = data.assignments.filter((a) => a.close_at < now);
  const list = tab === 'open' ? running : tab === 'upcoming' ? upcoming : closed;

  return (
    <div className="su-page sh-page teacher-home">
      <header className="nx-header teacher-welcome" style={{ borderBottom: 'none', paddingBottom: 0 }}>
        <div className="nx-header-main">
          <span className="teacher-greeting-icon" aria-hidden="true"><Sun size={22} /></span>
          <h1>{greeting}, {user?.displayName || 'Thầy/Cô'}</h1>
          <p className="nx-header-sub">
            {metrics.todoCount > 0
              ? `Có ${metrics.todoCount} việc cần xem · ${metrics.openCount} bài đang mở trên ${metrics.classCount} lớp.`
              : `Không có việc cần xử lý · ${metrics.openCount} bài đang mở trên ${metrics.classCount} lớp.`}
          </p>
        </div>
        <time className="teacher-home-date" dateTime={new Date(now).toISOString()}>
          {new Date(now).toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        </time>
      </header>

      <section className="teacher-start-grid" aria-label="Tạo và quản lý đề">
        {[
          { href: '/thu-vien', title: 'Kho đề', description: 'Xem, sắp xếp và giao đề đã lưu.', icon: FolderOpen, tone: 'blue' },
          { href: '/tai-de', title: 'Nhập đề có sẵn', description: 'Tải tệp, dán văn bản hoặc nhập từ ảnh chụp.', icon: FileUp, tone: 'violet' },
          { href: '/tao-de', title: 'Tạo đề từ ngân hàng chung', description: 'Chọn câu hỏi, lập ma trận và sinh đề từ kho SmartExam.', icon: Database, tone: 'teal' },
        ].map(({ href, title, description, icon: Icon, tone }) => (
          <a key={href} href={`#${href}`} className={`teacher-start-card is-${tone}`}>
            <span className="teacher-start-icon"><Icon size={22} aria-hidden="true" /></span>
            <strong>{title}</strong>
            <span>{description}</span>
            <ArrowRight size={16} className="teacher-start-arrow" aria-hidden="true" />
          </a>
        ))}
      </section>
      <nav className="teacher-quick-tags" aria-label="Chọn nhanh công việc">
        <a href="#/lop-hoc"><GraduationCap size={15} aria-hidden="true" /> {metrics.classCount} lớp phụ trách</a>
        <button type="button" onClick={() => {
          setTab('open');
          document.getElementById('teacher-assignments')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}><ClipboardList size={15} aria-hidden="true" /> {metrics.openCount} bài đang mở</button>
        <a href="#/bao-cao"><BarChart3 size={15} aria-hidden="true" /> Báo cáo định kỳ</a>
      </nav>

      <section aria-label="Tổng quan lớp đang hoạt động">
        <dl className="teacher-overview-stats">
          <div><dt>Học sinh</dt><dd>{metrics.studentCount}</dd></div>
          <div><dt>Bài tự luận cần chấm</dt><dd>{metrics.pendingWritten}</dd></div>
          <div><dt>Phúc khảo đang chờ</dt><dd>{metrics.pendingAppeals}</dd></div>
          <div><dt>Lượt giao đã hoàn thành</dt><dd>{metrics.completionRate === null ? '—' : `${metrics.completionRate}%`}</dd></div>
        </dl>
      </section>

      <div className="su-split th-balanced-split">
        <div className="su-col" style={{ gap: 14 }}>
          {metrics.todoCount > 0 && (
            <section className="nx-panel" aria-label="Việc cần xử lý tiếp theo">
              <div className="nx-panel-head">
                <h2>Cần xử lý tiếp</h2>
                <span className="tiny muted mono-num">{metrics.todoCount} mục</span>
              </div>
              <div className="nx-row-list">
                {data.todo.slice(0, 4).map((t, i) => (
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

          <section id="teacher-assignments" className="nx-panel" aria-label="Bài đã giao">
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
                  Đang mở ({metrics.openCount})
                </button>
                <button type="button" role="tab" aria-selected={tab === 'upcoming'}
                  className={tab === 'upcoming' ? 'is-active' : ''} onClick={() => setTab('upcoming')}>
                  Sắp mở ({metrics.upcomingCount})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'closed'}
                  className={tab === 'closed' ? 'is-active' : ''}
                  onClick={() => setTab('closed')}
                >
                  Đã đóng ({metrics.closedCount})
                </button>
              </div>
            </div>

            {list.length === 0 ? (
              <div className="sh-bento-empty">
                <span>{tab === 'open' ? 'Chưa có bài nào đang mở.' : tab === 'upcoming' ? 'Chưa có bài nào sắp mở.' : 'Chưa có bài đã đóng.'}</span>
                <button type="button" className="nx-row-action" onClick={() => go('/thu-vien')}>
                  Giao từ Kho đề <ArrowRight size={13} aria-hidden="true" />
                </button>
              </div>
            ) : (
              <div className="nx-row-list">
                {list.slice(0, 6).map((a) => {
                  const isUpcoming = a.open_at > now;
                  const rem = remainingLabel(a.close_at, now);
                  return (
                    <div key={a.id} className="nx-row-item">
                      <div className="nx-row-copy">
                        <div className="nx-row-title">{a.title}</div>
                        <div className="nx-row-sub">
                          Lớp {a.class_name} · <span className="mono-num">{a.submitted ?? 0}/{a.students ?? 0}</span> đã nộp ·{' '}
                          {isUpcoming ? `Mở ${fmtDateTime(a.open_at)}` : tab === 'open' ? rem.label : 'Đã đóng'}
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
                {data.classes.slice(0, 5).map((c) => (
                  <div key={c.id} className="nx-row-item">
                    <div className="nx-row-copy">
                      <div className="nx-row-title">{c.name}</div>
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
          </section>
          {data.recentExams.length > 0 && (
            <section className="nx-panel" aria-label="Đề dùng gần đây">
              <div className="nx-panel-head"><h2>Đề dùng gần đây</h2></div>
              <div className="nx-row-list">
                {data.recentExams.map(exam => <a className="nx-row-item" key={exam.id} href={`#/de-thi/${exam.id}`}>{exam.title}</a>)}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

export default TeacherHome;
