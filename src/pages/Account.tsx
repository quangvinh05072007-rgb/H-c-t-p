import { FormEvent, useEffect, useState } from 'react';
import { LogOut, Moon, ShieldCheck, Sun, User as UserIcon } from 'lucide-react';
import { post } from '../api';
import { useApp } from '../ui/kit';

export function Account({ onLogout }: { onLogout: () => void }) {
  const { user, toast } = useApp();
  const [oldPassword, setOld] = useState('');
  const [newPassword, setNew] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentTheme, setCurrentTheme] = useState<'light' | 'dark'>(() => {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  });

  useEffect(() => {
    const observer = new MutationObserver(() => {
      const attr = document.documentElement.getAttribute('data-theme');
      setCurrentTheme(attr === 'dark' ? 'dark' : 'light');
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  const setThemeMode = (t: 'light' | 'dark') => {
    document.documentElement.setAttribute('data-theme', t);
    try {
      localStorage.setItem('smartexam_theme', t);
    } catch {}
    setCurrentTheme(t);
    window.dispatchEvent(new CustomEvent('smartexam:theme', { detail: t }));
    toast(t === 'dark' ? 'Đã bật giao diện tối.' : 'Đã bật giao diện sáng.');
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await post('/api/me/password', { oldPassword, newPassword });
      setOld('');
      setNew('');
      toast('Đã đổi mật khẩu thành công.');
    } catch (err: any) {
      setError(err.message || 'Không đổi được mật khẩu.');
    } finally {
      setSaving(false);
    }
  };

  const classNames = (user.classes ?? []).map((c) => c.name);
  const classSummary = classNames.length > 0
    ? ` · Lớp ${classNames.join(', ')}`
    : user.class
      ? ` · Lớp ${user.class.name}`
      : '';

  return (
    <div className="su-page account-page">
      <header className="nx-header">
        <div className="nx-header-main">
          <h1>Tài khoản &amp; Bảo mật</h1>
          <p className="nx-header-sub">Quản lý thông tin đăng nhập, mật khẩu và giao diện hiển thị.</p>
        </div>
        <div className="nx-header-actions">
          <button type="button" className="btn sm" onClick={onLogout}>
            <LogOut size={15} aria-hidden="true" /> Đăng xuất
          </button>
        </div>
      </header>

      <section className="card account-profile">
        <div className="row" style={{ gap: 14, alignItems: 'center' }}>
          <span className="page-intro-icon"><UserIcon size={20} aria-hidden="true" /></span>
          <div>
            <h2 style={{ margin: 0, fontSize: 16 }}>{user.displayName}</h2>
            <p className="small muted" style={{ margin: '2px 0 0' }}>
              {user.username} · {user.role === 'admin' ? 'Quản trị nội dung' : user.role === 'teacher' ? 'Giáo viên Toán THPT' : 'Học sinh'}{classSummary}
            </p>
          </div>
        </div>
      </section>

      <div className="account-layout">
        <form className="card stack" onSubmit={save}>
          <div>
            <h2 style={{ margin: '0 0 4px', fontSize: 15.5 }}>Đổi mật khẩu</h2>
            <p className="small muted" style={{ margin: 0 }}>Cập nhật mật khẩu định kỳ để bảo vệ tài khoản của bạn.</p>
          </div>
          <label className="field" htmlFor="account-current-password">
            Mật khẩu hiện tại
            <input
              id="account-current-password"
              className="input"
              type="password"
              value={oldPassword}
              onChange={(e) => setOld(e.target.value)}
              autoComplete="current-password"
              placeholder="Nhập mật khẩu hiện tại"
            />
          </label>
          <label className="field" htmlFor="account-new-password">
            Mật khẩu mới (ít nhất 6 ký tự)
            <input
              id="account-new-password"
              className="input"
              type="password"
              value={newPassword}
              onChange={(e) => setNew(e.target.value)}
              autoComplete="new-password"
              placeholder="Nhập mật khẩu mới"
            />
          </label>
          {error && <div className="alert error">{error}</div>}
          <div>
            <button type="submit" className="btn primary" disabled={saving || !oldPassword || newPassword.length < 6}>
              {saving ? 'Đang cập nhật…' : 'Cập nhật mật khẩu'}
            </button>
          </div>
        </form>

        <aside className="stack">
          <section className="card">
            <h2 style={{ margin: '0 0 4px', fontSize: 15.5 }}>Giao diện hiển thị</h2>
            <p className="small muted" style={{ margin: '0 0 12px' }}>
              Đồng bộ tức thì toàn hệ thống giữa chế độ sáng và chế độ tối.
            </p>
            <div className="seg" role="group" aria-label="Chọn giao diện sáng hoặc tối">
              <button
                type="button"
                className={currentTheme === 'light' ? 'on' : ''}
                onClick={() => setThemeMode('light')}
              >
                <Sun size={14} aria-hidden="true" style={{ marginRight: 5, verticalAlign: '-2px' }} />
                Chế độ sáng
              </button>
              <button
                type="button"
                className={currentTheme === 'dark' ? 'on' : ''}
                onClick={() => setThemeMode('dark')}
              >
                <Moon size={14} aria-hidden="true" style={{ marginRight: 5, verticalAlign: '-2px' }} />
                Chế độ tối
              </button>
            </div>
          </section>

          <section className="card">
            <div className="row" style={{ gap: 8, alignItems: 'center', marginBottom: 6 }}>
              <ShieldCheck size={16} style={{ color: 'var(--good)' }} aria-hidden="true" />
              <h2 style={{ margin: 0, fontSize: 15.5 }}>Quyền riêng tư</h2>
            </div>
            <p className="small muted" style={{ margin: 0, lineHeight: 1.6 }}>
              SmartExam chỉ lưu tên hiển thị và tên đăng nhập của học sinh — không lưu email, số điện thoại hay ngày sinh. Học sinh chỉ xem được bài của mình; giáo viên chỉ xem lớp mình phụ trách.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
