import { FormEvent, useEffect, useState } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  ShieldCheck,
  UserRound,
  LockKeyhole,
  BookOpen,
  GraduationCap,
  KeyRound,
  Layers,
  UserCheck,
  Zap,
} from 'lucide-react';
import { get, post, setSessionToken } from '../api';
import { AzotaLogo, Modal, User } from '../ui/kit';
import './login-premium.css';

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
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_ENABLE_DEMO !== 'false';

export function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [role, setRole] = useState<User['role']>('student');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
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
    if (busy) return;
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
    if (busy) return;
    setAuthMode(next);
    setPassword('');
    setShowPassword(false);
    setError(null);
  };

  return (
    <div className="se-auth">
      <section className="se-auth-story" aria-label="Giới thiệu SmartExam">
        <div className="se-auth-brand"><AzotaLogo size={40} /><span>SmartExam<small>HỌC TẬP &amp; KHẢO THÍ</small></span></div>
        <div className="se-auth-intro">
          <span className="se-auth-kicker">TOÁN THPT · GDPT 2018</span>
          <h1>Học có định hướng.<br />Thi với tự tin.</h1>
          <p>Một không gian học tập, luyện thi và giảng dạy Toán dành cho học sinh và giáo viên.</p>
        </div>
        <div className="se-auth-preview" aria-label="Các chức năng nổi bật">
          <div className="se-preview-caption"><span>KHÔNG GIAN HỌC TẬP</span><BookOpen size={19} aria-hidden="true" /></div>
          <div className="se-preview-feature"><span><Layers size={21} /></span><div><strong>Học theo chuyên đề</strong><small>Lý thuyết và dạng bài lớp 10, 11, 12</small></div></div>
          <div className="se-preview-feature"><span><Zap size={21} /></span><div><strong>Luyện tập thông minh</strong><small>Ôn lỗi sai, theo dõi tiến độ học tập</small></div></div>
          <div className="se-preview-feature"><span><GraduationCap size={21} /></span><div><strong>Không gian giáo viên</strong><small>Ra đề, giao bài và quản lý lớp học</small></div></div>
        </div>
        <div className="se-auth-story-foot">SmartExam · Học tập chủ động, đánh giá hiệu quả</div>
      </section>
      <section className="se-auth-pane" aria-label="Đăng nhập hoặc đăng ký">
        <div className="se-auth-card">
          <div className="se-auth-mobile-brand"><AzotaLogo size={32} /> SmartExam</div>
          <div className="se-auth-heading">
            <span className="se-auth-symbol"><ShieldCheck size={25} aria-hidden="true" /></span>
            <h2>{authMode === 'login' ? 'Chào mừng trở lại!' : 'Bắt đầu với SmartExam'}</h2>
            <p>{authMode === 'login' ? 'Đăng nhập để tiếp tục vào không gian của bạn.' : 'Tạo tài khoản học sinh hoặc giáo viên.'}</p>
          </div>
          <div className="se-auth-switch" role="group" aria-label="Chọn hình thức xác thực">
            <button type="button" disabled={busy} aria-pressed={authMode === 'login'} onClick={() => switchMode('login')}>Đăng nhập</button>
            <button type="button" disabled={busy} aria-pressed={authMode === 'register'} onClick={() => switchMode('register')}>Đăng ký</button>
          </div>
          <form onSubmit={handleFormSubmit} className="se-auth-form" aria-busy={busy}>
            <fieldset disabled={busy}>
              {authMode === 'register' && <>
                <div className="se-auth-field">
                  <span>Bạn là</span>
                  <div className="se-auth-roles" role="group" aria-label="Vai trò đăng ký">
                    <button type="button" aria-pressed={role === 'student'} onClick={() => { setRole('student'); setError(null); }}><GraduationCap size={18} /> Học sinh</button>
                    <button type="button" aria-pressed={role === 'teacher'} onClick={() => { setRole('teacher'); setError(null); }}><UserCheck size={18} /> Giáo viên</button>
                  </div>
                </div>
                <label className="se-auth-field">Họ và tên<input autoComplete="name" minLength={2} maxLength={80} value={displayName} onChange={e => setDisplayName(e.target.value)} required placeholder="Nhập họ và tên" /></label>
                {role === 'teacher' && <label className="se-auth-field">Mã mời giáo viên<input autoComplete="off" value={inviteCode} onChange={e => setInviteCode(e.target.value)} required placeholder="Mã do quản trị viên cấp" /></label>}
              </>}
              <label className="se-auth-field">Tên đăng nhập
                <span className="se-auth-input"><UserRound size={18} aria-hidden="true" /><input autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={32} minLength={authMode === 'register' ? 3 : undefined} pattern={authMode === 'register' ? '[A-Za-z0-9._\\\\-]{3,32}' : undefined} value={username} onChange={e => setUsername(e.target.value)} required placeholder="Nhập tên đăng nhập" /></span>
              </label>
              <div className="se-auth-field">
                <label htmlFor="se-auth-password">Mật khẩu {authMode === 'register' && <small>(ít nhất {minPasswordLength} ký tự)</small>}</label>
                <span className="se-auth-input"><LockKeyhole size={18} aria-hidden="true" /><input id="se-auth-password" type={showPassword ? 'text' : 'password'} autoComplete={authMode === 'register' ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} required maxLength={128} minLength={authMode === 'register' ? minPasswordLength : undefined} placeholder="Nhập mật khẩu" /><button type="button" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} aria-pressed={showPassword}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></span>
              </div>
              {error && <div className="alert error" role="alert">{error}</div>}
              <button className="se-auth-submit" type="submit" disabled={busy || !username.trim() || !password || (authMode === 'register' && (!displayName.trim() || password.length < minPasswordLength || (role === 'teacher' && !inviteCode.trim())))}>
                {busy ? 'Đang xử lý…' : authMode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'} {!busy && <ArrowRight size={19} aria-hidden="true" />}
              </button>
            </fieldset>
          </form>
          {authMode === 'login' && demoAccounts.length > 0 && <div className="se-auth-demo">
            <span>DỮ LIỆU MẪU</span>
            <button type="button" disabled={busy} onClick={() => setShowRoleModal(true)}><KeyRound size={17} /> Trải nghiệm tài khoản mẫu <ArrowRight size={16} /></button>
          </div>}
          <div className="se-auth-help"><ShieldCheck size={16} aria-hidden="true" /> {authMode === 'login' ? 'Quên mật khẩu? Liên hệ quản trị viên.' : 'Quyền truy cập được xác định bởi hệ thống.'}</div>
        </div>
        <footer className="se-auth-footer">SmartExam · Nền tảng Toán THPT</footer>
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
