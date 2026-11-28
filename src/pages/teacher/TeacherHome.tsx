import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, BellRing, CircleCheck, ClipboardCheck, FilePlus2, FolderOpen, Users } from 'lucide-react';
import { get } from '../../api';
import { MathSignature, RoleActionStrip } from '../../ui/RoleWorkspace';
import { AtlasMetric, AtlasSectionTitle } from '../../ui/Atlas';
import { assignmentAudience } from '../../utils/assessmentHubHelpers';
import { ErrorBox, fmtDateTime, fmtScore, go, Loading, scoreColor, useApp, useAsync } from '../../ui/kit';

type TodoItem = {
  kind: 'appeal' | 'closing' | 'review' | 'drafts' | 'import' | 'late';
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
      get<{ exams: any[] }>('/api/exams'),
      get<{ items: TodoItem[] }>('/api/teacher/todo'),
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
  const completion = running.reduce((sum, a) => { const m = assignmentAudience(a); return {current: sum.current + m.submitted, total: sum.total + m.students}; }, {current:0,total:0});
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
        meta: `Lớp ${first.class_name} · ${assignmentAudience(first).submitted}/${assignmentAudience(first).students} học sinh đã nộp · ${rem.label}`,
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

  return (
    <div className="su-page sh-page atlas-dashboard atlas-teacher" style={{ gap: 20 }}>
      <header className="nx-header" style={{ borderBottom: 'none', paddingBottom: 0 }}>
        <div className="nx-header-main">
          <div className="atlas-kicker"><span className="atlas-kicker-dot" /> TEACHING ATLAS <span className="atlas-kicker-sep">/</span> ĐIỀU HÀNH</div>
          <h1>{greeting}, <span>{user?.displayName || 'Thầy/Cô'}</span></h1>
          <p className="nx-header-sub">
            {data.todo.length > 0
              ? `Có ${data.todo.length} việc cần xem và ${running.length} bài đang mở trên lớp.`
              : `Mọi thứ đều gọn gàng · ${running.length} bài đang mở trên ${data.classes.length} lớp.`}
          </p>
        </div>
        <div className="nx-header-actions">
          <button type="button" className="btn" onClick={() => go('/ra-de')}>
            <FilePlus2 size={15} aria-hidden="true" /> Tạo đề mới
          </button>
        </div>
      </header>

      {/* Minimalist Focus Strip (Quiet Chrome 2026) */}
      <div className="atlas-teacher-lead"><section className="nx-spotlight is-teacher se-signature-hero" aria-label="Tiêu điểm giảng dạy">
        <MathSignature />
        <div className="nx-spotlight-body">
          <span className="nx-spotlight-kicker">
            <span className="nx-focus-dot" aria-hidden="true" /> {focusBanner.kicker}
          </span>
          <h2 className="nx-spotlight-title">{focusBanner.title}</h2>
          <span className="nx-spotlight-meta">{focusBanner.meta}</span>
        </div>
        <button type="button" className="btn primary" onClick={focusBanner.onAction}>
          {focusBanner.cta} <ArrowRight size={15} aria-hidden="true" />
        </button>
      </section>

      <AtlasMetric title="Tiến độ bài đang mở" current={completion.current} total={completion.total} detail="lượt nộp / lượt được giao" href="/danh-gia" linkText="Mở trung tâm đánh giá" /></div>
      <AtlasSectionTitle index="01" title="Công cụ giảng dạy" description="Từ soạn đề đến đánh giá trong một không gian." />
      <RoleActionStrip role="teacher" />
      <AtlasSectionTitle index="02" title="Toàn cảnh lớp học" description="Số liệu cập nhật từ dữ liệu của các lớp phụ trách." />
      <section className="nx-stats-strip" aria-label="Tóm tắt nhanh">
        <button type="button" className="nx-stats-cell" onClick={() => go('/lop-hoc')}>
          <div className="nx-stat-head">
            <span className="nx-stats-label">Lớp phụ trách</span>
            <span className="nx-stat-ico is-blue" aria-hidden="true"><Users size={14} /></span>
          </div>
          <strong className="nx-stats-value mono-num">{data.classes.length}</strong>
          <span className="nx-stats-sub"><span className="mono-num">{totalStudents}</span> học sinh</span>
        </button>

        <div className="nx-stats-cell">
          <div className="nx-stat-head">
            <span className="nx-stats-label">Bài đang mở</span>
            <span className="nx-stat-ico is-green" aria-hidden="true"><ClipboardCheck size={14} /></span>
          </div>
          <strong className="nx-stats-value mono-num">{running.length}</strong>
          <span className="nx-stats-sub">
            {upcoming.length > 0 ? <><span className="mono-num">{upcoming.length}</span> sắp mở</> : <><span className="mono-num">{closed.length}</span> bài đã đóng</>}
          </span>
        </div>

        <button type="button" className="nx-stats-cell" onClick={() => go('/thu-vien')}>
          <div className="nx-stat-head">
            <span className="nx-stats-label">Đề trong kho</span>
            <span className="nx-stat-ico is-indigo" aria-hidden="true"><FolderOpen size={14} /></span>
          </div>
          <strong className="nx-stats-value mono-num">{data.exams.length}</strong>
          <span className="nx-stats-sub">Sẵn sàng giao lớp</span>
        </button>

        <div className="nx-stats-cell">
          <div className="nx-stat-head">
            <span className="nx-stats-label">Cần xử lý</span>
            <span className={`nx-stat-ico ${data.todo.length > 0 ? 'is-amber' : 'is-green'}`} aria-hidden="true"><BellRing size={14} /></span>
          </div>
          <strong className="nx-stats-value mono-num" style={{ color: data.todo.length > 0 ? 'var(--warn)' : 'var(--good)' }}>
            {data.todo.length}
          </strong>
          <span className="nx-stats-sub">{data.todo.length > 0 ? 'Cần phản hồi' : 'Không tồn đọng'}</span>
        </div>
      </section>

      <AtlasSectionTitle index="03" title="Điều hành hôm nay" description="Ưu tiên công việc và theo dõi bài giao." />
      {/* Calm 2-column workspace: Operations left, Classes right */}
      <div className="su-split">
        <div className="su-col" style={{ gap: 16 }}>
          {data.todo.length > 0 && (
            <section className="nx-panel" aria-label="Việc cần xử lý">
              <div className="nx-panel-head">
                <h2>Cần xử lý ngay</h2>
                <span className="tiny muted tabular-nums">{data.todo.length} mục</span>
              </div>
              <div className="nx-row-list">
                {data.todo.slice(0, 4).map((t, i) => (
                  <div key={i} className="nx-row-item">
                    <div className="nx-row-copy">
                      <div className="nx-row-title">{t.label}</div>
                      <div className="nx-row-sub">{t.meta}</div>
                    </div>
                    <button type="button" className="btn sm" onClick={() => go(t.href)}>
                      {t.kind === 'appeal' ? 'Trả lời' : t.kind === 'drafts' ? 'Duyệt' : 'Xem'}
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
              <div style={{ padding: '20px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <span className="small muted">
                  {tab === 'open' ? 'Chưa có bài nào đang mở.' : 'Chưa có bài đã đóng.'}
                </span>
                <button type="button" className="btn sm" onClick={() => go('/thu-vien')}>
                  Giao từ Kho đề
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
                          Lớp {a.class_name} · <span className="mono-num">{assignmentAudience(a).submitted}/{assignmentAudience(a).students}</span> đã nộp ·{' '}
                          {isUpcoming ? `Mở ${fmtDateTime(a.open_at)}` : tab === 'open' ? rem.label : 'Đã chấm'}
                        </div>
                        <progress className="atlas-inline-progress" max={100} value={assignmentAudience(a).percent} aria-label={'Tỷ lệ nộp bài '+a.title} />
                      </div>
                      {tab === 'closed' && a.avg !== null && a.avg !== undefined && (
                        <strong className="mono-num small" style={{ color: scoreColor(a.avg), flexShrink: 0 }}>
                          TB {fmtScore(a.avg)}
                        </strong>
                      )}
                      <button type="button" className="btn sm" onClick={() => go(`/lop/${a.class_id}/ket-qua/${a.id}`)}>
                        Bảng điểm
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
            <a className="atlas-panel-link" href="#/danh-gia">Xem toàn bộ bài giao <ArrowRight size={14}/></a>
          </section>
        </div>

        <div className="su-col" style={{ gap: 16 }}>
          <section className="nx-panel" aria-label="Lớp phụ trách">
            <div className="nx-panel-head">
              <h2>Lớp của tôi</h2>
              <a className="su-link small" href="#/lop-hoc">Tất cả</a>
            </div>
            {data.classes.length === 0 ? (
              <div className="small muted">Chưa có lớp học nào.</div>
            ) : (
              <div className="nx-row-list">
                {data.classes.slice(0, 5).map((c: any) => (
                  <div key={c.id} className="nx-row-item">
                    <div className="nx-row-copy">
                      <div className="nx-row-title">{c.subject || 'Toán'} {c.name}</div>
                      <div className="nx-row-sub tabular-nums">
                        {c.students} học sinh{c.grade ? ` · Khối ${c.grade}` : ''}
                      </div>
                    </div>
                    <button type="button" className="btn sm" onClick={() => go(`/lop/${c.id}`)}>
                      Vào lớp
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div style={{ paddingTop: 8, borderTop: '1px solid var(--line-subtle, var(--line))', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="tiny muted">Tổng hợp điểm &amp; tiến độ các lớp</span>
              <a className="su-link small" href="#/bao-cao" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                Báo cáo định kỳ <ArrowRight size={13} aria-hidden="true" />
              </a>
            </div>
          </section>

          {data.todo.length === 0 && (
            <section className="nx-panel" aria-label="Trạng thái công việc">
              <div className="row" style={{ gap: 10 }}>
                <CircleCheck size={17} style={{ color: 'var(--good)', flexShrink: 0 }} aria-hidden="true" />
                <div>
                  <div className="small strong">Không có việc tồn đọng</div>
                  <div className="tiny muted">Mọi lớp học và bài giao đều ổn định.</div>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

export default TeacherHome;
