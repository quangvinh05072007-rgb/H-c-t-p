import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCircle2, Clock, FileUp, MessageSquareWarning, X } from 'lucide-react';
import { get } from '../api';
import { fmtDateTime, go } from './kit';

export interface TeacherNotificationItem {
  id: string;
  kind: 'appeal' | 'late' | 'import' | 'closing';
  priority: 'high' | 'medium' | 'normal';
  title: string;
  subtitle: string;
  detail: string;
  at: number;
  href: string;
}

interface NotificationsPayload {
  unreadCount: number;
  totalCount: number;
  counts?: { appeals: number; late: number; imports: number; closing: number };
  notifications: TeacherNotificationItem[];
}

function KindBadge({ kind }: { kind: TeacherNotificationItem['kind'] }) {
  if (kind === 'appeal') {
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, fontWeight: 600, color: 'var(--bad)' }}>
        <MessageSquareWarning size={13} /> Khiếu nại điểm
      </span>
    );
  }
  if (kind === 'late') {
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, fontWeight: 600, color: 'var(--warn)' }}>
        <Clock size={13} /> Nộp muộn chờ duyệt
      </span>
    );
  }
  if (kind === 'import') {
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, fontWeight: 600, color: 'var(--primary)' }}>
        <FileUp size={13} /> Nhập đề hoàn tất
      </span>
    );
  }
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, fontWeight: 600, color: 'var(--ink-2)' }}>
      <Clock size={13} /> Sắp hết hạn
    </span>
  );
}

export function TeacherNotifications({
  variant = 'cockpit',
  collapsed = false,
}: {
  variant?: 'cockpit' | 'sidebar';
  collapsed?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<NotificationsPayload>({ unreadCount: 0, totalCount: 0, notifications: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const requestInFlight = useRef(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const load = async () => {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    try {
      setLoading(true);
      const res = await get<NotificationsPayload>('/api/teacher/notifications');
      setData(res);
      setError(false);
      setLoaded(true);
    } catch {
      setError(true);
    } finally {
      requestInFlight.current = false;
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const timer = setInterval(load, 45000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); triggerRef.current?.focus(); }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const badgeCount = data.totalCount || 0;
  const toggle = () => { setOpen(v => !v); if (!open) void load(); };

  return (
    <div
      ref={wrapRef}
      className={variant === 'sidebar' ? 'nav-item-group teacher-notif-wrap' : 'teacher-notif-mobile'}
    >
      <button
        ref={triggerRef}
        type="button"
        className={`teacher-notif-trigger ${open ? 'is-active' : ''} ${variant === 'cockpit' ? 'is-mobile' : ''}`}
        aria-label={`Thông báo giáo viên (${badgeCount} việc cần xử lý)`}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Thông báo giáo viên"
        onClick={toggle}
      >
        <span className="teacher-notif-icon">
          <Bell size={17} strokeWidth={1.8} aria-hidden="true" />
          {badgeCount > 0 && (collapsed || variant === 'cockpit') && <span className="teacher-notif-dot" aria-hidden="true" />}
        </span>
        {variant === 'sidebar' && !collapsed && <>
          <span className="teacher-notif-label">Thông báo</span>
          {badgeCount > 0 && <span className="teacher-notif-count tabular-nums">{badgeCount > 99 ? '99+' : badgeCount}</span>}
        </>}
      </button>

      {open && (
        <div
          className={variant === 'sidebar' ? 'nav-popover is-utility teacher-notif-panel' : 'teacher-notif-panel teacher-notif-mobile-panel'}
          role="dialog"
          aria-label="Trung tâm thông báo giáo viên"
        >
          <div className="notif-header">
            <div className="row between" style={{ alignItems: 'center' }}>
              <div>
                <div className="strong" style={{ fontSize: 14, color: 'var(--ink)' }}>
                  Việc cần xử lý
                </div>
                <div className="tiny muted tabular-nums">
                  {error ? 'Không thể cập nhật thông báo' : !loaded ? 'Đang kiểm tra thông báo' : badgeCount > 0 ? `${badgeCount} mục đang chờ thao tác` : 'Không có việc cần xử lý'}
                </div>
              </div>
              <button
                type="button"
                className="btn ghost sm"
                style={{ padding: '4px 6px' }}
                aria-label="Đóng thông báo"
                onClick={() => { setOpen(false); triggerRef.current?.focus(); }}
              >
                <X size={15} />
              </button>
            </div>
          </div>

          <div className="notif-body" style={{ maxHeight: 360 }}>
            {error ? (
              <div className="notif-empty" role="status">Không tải được thông báo. <button type="button" className="btn sm" disabled={loading} onClick={() => void load()}>Thử lại</button></div>
            ) : (loading || !loaded) && data.notifications.length === 0 ? (
              <div className="notif-empty">Đang kiểm tra cập nhật…</div>
            ) : data.notifications.length === 0 ? (
              <div className="notif-empty">
                <CheckCircle2 size={24} style={{ color: 'var(--good)', margin: '0 auto 8px', display: 'block' }} />
                Không có khiếu nại, bài nộp muộn hay file nhập đề nào đang chờ duyệt.
              </div>
            ) : (
              <div className="notif-list">
                {data.notifications.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      go(item.href);
                    }}
                    style={{
                      textAlign: 'left',
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 10,
                      border: '1px solid var(--line)',
                      background: item.priority === 'high' ? 'var(--warn-soft)' : 'var(--surface-2)',
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                      display: 'grid',
                      gap: 4,
                    }}
                  >
                    <div className="row between" style={{ alignItems: 'center', gap: 6 }}>
                      <KindBadge kind={item.kind} />
                      <span className="tiny muted tabular-nums">{fmtDateTime(item.at)}</span>
                    </div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--ink)', lineHeight: 1.3 }}>
                      {item.title}
                    </div>
                    <div className="tiny muted">
                      {item.subtitle}
                      {item.detail ? ` · ${item.detail}` : ''}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default TeacherNotifications;
