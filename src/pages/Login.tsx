import { FormEvent, useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  GraduationCap,
  KeyRound,
  Layers,
  UserCheck,
  Zap,
} from 'lucide-react';
import { get, post, setSessionToken } from '../api';
import { AzotaLogo, Modal, User } from '../ui/kit';

interface DemoAccount {
  u: string;
  role: User['role'];
  who: string;
}

const DEMO_FALLBACK: Record<string, { name: string; sub: string }> = {
  admin: { name: 'Quản trị nội dung', sub: 'Ngân hàng câu hỏi, Lộ trình học & Đề có sẵn' },
  'gv.lan': { name: 'Cô Nguyễn Thị Lan', sub: 'Giáo viên · Quản lý lớp, giao bài & tham khảo đề' },
  'hs.an.nm': { name: 'Nguyễn Minh An', sub: 'Học sinh · Lớp 12A1' },
};

const DEMO_ALLOWED =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_ENABLE_DEMO === 'true';

export function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [role, setRole] = useState<User['role']>('student');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);

  useEffect(() => {
    if (!DEMO_ALLOWED) return;
    let cancelled = false;
    get<{ sample?: boolean; accounts?: DemoAccount[] }>('/api/demo')
      .then((res) => {
        if (cancelled) return;
        if (res?.sample && Array.isArray(res.accounts) && res.accounts.length > 0) {
          setDemoAccounts(res.accounts.filter((a) => a.role === 'admin' || a.role === 'student' || a.role === 'teacher'));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const doLogin = async (u: string, p: string, r?: User['role']) => {
    setBusy(true);
    setError(null);
    try {
      const payload: { username: string; password: string; role?: User['role'] } = {
        username: u.trim(),
        password: p,
      };
      if (r) payload.role = r;
      const res = await post('/api/login', payload);
      if (res.token) setSessionToken(res.token);
      onLogin(res.user);
    } catch (err: any) {
      setError(err?.message || 'Đăng nhập không thành công. Vui lòng kiểm tra lại thông tin.');
    } finally {
      setBusy(false);
    }
  };

  const doRegister = async () => {
    setBusy(true);
    setError(null);
    try {
      const payload: Record<string, string> = {
        displayName: displayName.trim(),
        username: username.trim(),
        password,
        role,
      };
      if (role === 'teacher' && inviteCode.trim()) payload.inviteCode = inviteCode.trim();
      const res = await post('/api/register', payload);
      if (res.token) setSessionToken(res.token);
      onLogin(res.user);
    } catch (err: any) {
      setError(err?.message || 'Đăng ký không thành công. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  };

  const minPasswordLength = authMode === 'register' && role === 'teacher' ? 8 : 6;

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (authMode === 'login') {
      if (!username.trim() || !password) return;
      doLogin(username, password);
    } else {
      if (!displayName.trim() || !username.trim() || password.length < minPasswordLength) return;
      if (role === 'teacher' && !inviteCode.trim()) {
        setError('Vui lòng nhập mã mời Giáo viên do quản trị hệ thống cấp.');
        return;
      }
      doRegister();
    }
  };

  const switchMode = (next: 'login' | 'register') => {
    setAuthMode(next);
    setError(null);
  };

  return (
    <div className="lg-split atlas-login">
      {/* Left Architectural Editorial Showcase */}
      <section className="lg-showcase" aria-label="Giới thiệu SmartExam">
        <svg className="atlas-login-art" viewBox="0 0 480 400" aria-hidden="true" fill="none"><g stroke="#b8f5d7" opacity=".18">{Array.from({length:13},(_,i)=><path key={'v'+i} d={'M'+(i*40)+' 0v400'}/>)}{Array.from({length:11},(_,i)=><path key={'h'+i} d={'M0 '+(i*40)+'h480'}/>)}<circle cx="240" cy="200" r="118"/><circle cx="240" cy="200" r="175"/></g><path d="M0 100C100 100 120 320 240 320S380 100 480 100" stroke="#b8f5d7" strokeWidth="2"/><path d="M0 360L480 40" stroke="#a5b4fc" strokeDasharray="6 9"/><circle cx="240" cy="320" r="6" fill="#b8f5d7"/></svg>
        <div className="lg-showcase-inner">
          <div className="lg-showcase-brand">
            <AzotaLogo size={36} />
            <span>SmartExam</span>
          </div>

          <div>
            <div className="atlas-login-label">SMARTEXAM / ATLAS</div><h1>Hiểu bản chất.<br/>Làm chủ Toán học.</h1>
            <p className="lg-showcase-lead">
              Nền tảng tự học, luyện thi và giảng dạy Toán 10–11–12 theo chương trình GDPT 2018.
            </p>
          </div>

          <div className="lg-pillars">
            <div className="lg-pillar">
              <span className="lg-pillar-icon" aria-hidden="true">
                <Layers size={17} />
              </span>
              <div>
                <strong>Lộ trình chuẩn theo từng dạng bài</strong>
                <span>Khối lớp · 3 mạch kiến thức · 23 chuyên đề cùng hệ thống dạng bài trọng tâm.</span>
              </div>
            </div>

            <div className="lg-pillar">
              <span className="lg-pillar-icon" aria-hidden="true">
                <Zap size={17} />
              </span>
              <div>
                <strong>Luyện tức thì &amp; Sổ lỗi sai thông minh</strong>
                <span>Chấm từng câu ngay lập tức, phân tích độ thành thạo và nhắc ôn đúng lúc dễ quên.</span>
              </div>
            </div>

            <div className="lg-pillar">
              <span className="lg-pillar-icon" aria-hidden="true">
                <BookOpen size={17} />
              </span>
              <div>
                <strong>Quản lý lớp học &amp; Ra đề linh hoạt</strong>
                <span>Giáo viên giao bài, trộn mã đề in A4, chấm phiếu OMR và theo dõi tiến độ từng học sinh.</span>
              </div>
            </div>
          </div>
        </div>

        <div className="lg-showcase-foot">
          <span>3 vai trò: Quản trị · Giáo viên · Học sinh</span>
          <span aria-hidden="true">·</span>
          <span>Chuẩn GDPT 2018</span>
          <span aria-hidden="true">·</span>
          <span>Toán lớp 10, 11, 12</span>
        </div>
      </section>

      {/* Right Clean Auth Studio */}
      <section className="lg-auth-pane" aria-label="Đăng nhập hoặc đăng ký">
        <div className="lg-auth-box">
          <div className="lg-auth-head">
            <h2>{authMode === 'login' ? 'Đăng nhập tài khoản' : 'Tạo tài khoản mới'}</h2>
            <p>
              {authMode === 'login'
                ? 'Vào bàn học hoặc không gian soạn đề của bạn.'
                : 'Chọn vai trò Học sinh hoặc Giáo viên để bắt đầu ngay.'}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Chọn đăng nhập hoặc đăng ký"
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 4,
              padding: 3,
              borderRadius: 6,
              background: 'var(--surface-2)',
              border: '1px solid var(--line)',
            }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={authMode === 'login'}
              onClick={() => switchMode('login')}
              style={{
                padding: '7px 10px',
                borderRadius: 4,
                border: authMode === 'login' ? '1px solid var(--line)' : '1px solid transparent',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: 13,
                background: authMode === 'login' ? 'var(--surface)' : 'transparent',
                color: authMode === 'login' ? 'var(--ink)' : 'var(--ink-3)',
                boxShadow: 'none',
              }}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authMode === 'register'}
              onClick={() => switchMode('register')}
              style={{
                padding: '7px 10px',
                borderRadius: 4,
                border: authMode === 'register' ? '1px solid var(--line)' : '1px solid transparent',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: 13,
                background: authMode === 'register' ? 'var(--surface)' : 'transparent',
                color: authMode === 'register' ? 'var(--ink)' : 'var(--ink-3)',
                boxShadow: 'none',
              }}
            >
              Đăng ký tài khoản
            </button>
          </div>

          {authMode === 'login' && demoAccounts.length > 0 && (
            <>
              <button type="button" className="lg-demo-btn" onClick={() => setShowRoleModal(true)}>
                <div className="lg-demo-main">
                  <span className="lg-demo-icon" aria-hidden="true">
                    <KeyRound size={16} />
                  </span>
                  <div>
                    <strong>Đăng nhập nhanh bằng tài khoản mẫu</strong>
                    <small>Quản trị nội dung · Giáo viên · Học sinh 12A1</small>
                  </div>
                </div>
                <span className="lg-demo-go">
                  Chọn <ArrowRight size={14} aria-hidden="true" />
                </span>
              </button>

              <div className="lg-divider">
                <span>hoặc tài khoản cá nhân</span>
              </div>
            </>
          )}

          <form onSubmit={handleFormSubmit} className="lg-form">
            {authMode === 'register' && (
              <>
                <div className="field">
                  <span>Bạn là</span>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <button
                      type="button"
                      onClick={() => setRole('student')}
                      className={`btn ${role === 'student' ? 'primary' : ''}`}
                      style={{ justifyContent: 'center', gap: 6 }}
                    >
                      <GraduationCap size={16} aria-hidden="true" /> Học sinh
                    </button>
                    <button
                      type="button"
                      onClick={() => setRole('teacher')}
                      className={`btn ${role === 'teacher' ? 'primary' : ''}`}
                      style={{ justifyContent: 'center', gap: 6 }}
                    >
                      <UserCheck size={16} aria-hidden="true" /> Giáo viên
                    </button>
                  </div>
                </div>

                <label className="field">
                  <span>Họ và tên</span>
                  <input
                    className="input"
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    required
                    placeholder={role === 'teacher' ? 'VD: Thầy Trần Văn Minh' : 'VD: Nguyễn Minh An'}
                  />
                </label>

                {role === 'teacher' && (
                  <label className="field">
                    <span>Mã mời Giáo viên (do quản trị cấp)</span>
                    <input
                      className="input"
                      autoComplete="off"
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                      required
                      placeholder="Nhập mã mời giáo viên"
                    />
                  </label>
                )}
              </>
            )}

            <label className="field">
              <span>Tên đăng nhập</span>
              <input
                className="input"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                placeholder={authMode === 'register' ? 'Viết liền không dấu, VD: minh.an' : 'Nhập tên đăng nhập'}
              />
            </label>

            <label className="field">
              <span>
                {authMode === 'register'
                  ? `Mật khẩu (tối thiểu ${minPasswordLength} ký tự)`
                  : 'Mật khẩu'}
              </span>
              <input
                className="input"
                type="password"
                autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={authMode === 'register' ? minPasswordLength : undefined}
                placeholder="Nhập mật khẩu"
              />
            </label>

            {error && (
              <div className="alert error" role="alert">
                {error}
              </div>
            )}

            <button
              type="submit"
              className="btn primary lg-submit"
              disabled={
                busy ||
                !username.trim() ||
                !password ||
                (authMode === 'register' &&
                  (!displayName.trim() ||
                    password.length < minPasswordLength ||
                    (role === 'teacher' && !inviteCode.trim())))
              }
            >
              {busy
                ? authMode === 'register'
                  ? 'Đang tạo tài khoản…'
                  : 'Đang xác thực…'
                : authMode === 'register'
                  ? role === 'teacher'
                    ? 'Tạo tài khoản Giáo viên'
                    : 'Tạo tài khoản Học sinh'
                  : 'Đăng nhập'}
              {!busy && <ArrowRight size={16} aria-hidden="true" />}
            </button>
          </form>
        </div>
      </section>

      {showRoleModal && demoAccounts.length > 0 && (
        <Modal title="Chọn tài khoản mẫu" onClose={() => setShowRoleModal(false)} width={450}>
          <div className="lg-role-wrap">
            <p className="lg-role-desc">
              Dữ liệu mẫu đã sẵn sàng để bạn xem thử luồng tự học, luyện tức thì, thi thử và quản lý lớp học:
            </p>
            <div className="lg-role-list">
              {demoAccounts.map((acc) => {
                const info = DEMO_FALLBACK[acc.u];
                const code = acc.role === 'admin' ? 'QT' : acc.role === 'student' ? 'HS' : 'GV';
                return (
                  <button
                    key={acc.u}
                    type="button"
                    className={`lg-role-btn is-${acc.role}`}
                    onClick={() => {
                      setShowRoleModal(false);
                      doLogin(acc.u, 'demo1234', acc.role);
                    }}
                  >
                    <div className="lg-role-left">
                      <span className="lg-role-avatar" aria-hidden="true">
                        {code}
                      </span>
                      <div>
                        <strong>{info?.name || acc.who}</strong>
                        <small>{info?.sub || acc.u}</small>
                      </div>
                    </div>
                    <span className="lg-role-go">
                      Vào <ArrowRight size={14} aria-hidden="true" />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
