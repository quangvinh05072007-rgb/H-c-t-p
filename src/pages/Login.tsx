import { FormEvent, KeyboardEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Moon,
  ShieldCheck,
  Sun,
  UserCheck,
} from 'lucide-react';
import { get, post, setSessionToken } from '../api';
import { Meta, User } from '../ui/kit';
import homeLogo from '../assets/smartexam-home-logo.jpg';
import {
  FieldErrors,
  getMinPasswordLength,
  getPasswordStrength,
  hasFieldErrors,
  normalizeUsername,
  validateLoginForm,
  validateRegisterForm,
} from '../utils/authValidation';

interface DemoAccount {
  u: string;
  role: User['role'];
  who: string;
}

const DEMO_META: Record<User['role'], { roleLabel: string; fallbackName: string; detail: string; code: string }> = {
  student: {
    roleLabel: 'Học sinh',
    fallbackName: 'Nguyễn Minh An',
    detail: 'Lớp 12A1 · Tự học & thi thử',
    code: 'HS',
  },
  teacher: {
    roleLabel: 'Giáo viên',
    fallbackName: 'Cô Nguyễn Thị Lan',
    detail: 'Toán 12A1 · Lớp & ra đề',
    code: 'GV',
  },
  admin: {
    roleLabel: 'Quản trị',
    fallbackName: 'Quản trị nội dung',
    detail: 'Ngân hàng & chuyên đề',
    code: 'QT',
  },
};

const ROLE_ORDER: User['role'][] = ['student', 'teacher', 'admin'];

const DEMO_ALLOWED =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_ENABLE_DEMO !== 'false';

function MathCurveStage() {
  return (
    <figure className="lg-math-figure" aria-hidden="true">
      <svg viewBox="0 0 480 156" className="lg-math-svg" role="presentation">
        <defs>
          <linearGradient id="lgCurveStroke" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#14b8a6" stopOpacity="0.45" />
            <stop offset="50%" stopColor="#2dd4bf" stopOpacity="1" />
            <stop offset="100%" stopColor="#5eead4" stopOpacity="0.65" />
          </linearGradient>
          <linearGradient id="lgCurveArea" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#14b8a6" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#14b8a6" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Coordinate axes */}
        <line x1="28" y1="86" x2="452" y2="86" stroke="rgba(255,255,255,0.14)" strokeWidth="1" />
        <line x1="240" y1="16" x2="240" y2="144" stroke="rgba(255,255,255,0.14)" strokeWidth="1" />
        <polygon points="454,86 447,82.5 447,89.5" fill="rgba(255,255,255,0.22)" />
        <polygon points="240,14 236.5,21 243.5,21" fill="rgba(255,255,255,0.22)" />

        {/* Extrema tangent guide lines */}
        <line x1="128" y1="42" x2="218" y2="42" stroke="rgba(45,212,191,0.45)" strokeWidth="1" strokeDasharray="4 4" />
        <line x1="262" y1="128" x2="352" y2="128" stroke="rgba(45,212,191,0.45)" strokeWidth="1" strokeDasharray="4 4" />
        <line x1="173" y1="42" x2="173" y2="86" stroke="rgba(255,255,255,0.12)" strokeWidth="1" strokeDasharray="3 3" />
        <line x1="307" y1="86" x2="307" y2="128" stroke="rgba(255,255,255,0.12)" strokeWidth="1" strokeDasharray="3 3" />

        {/* Subtle area under curve */}
        <path
          d="M 88 136 C 122 108, 146 42, 173 42 C 204 42, 224 74, 240 86 C 256 98, 276 128, 307 128 C 334 128, 358 66, 392 34 L 392 86 L 88 86 Z"
          fill="url(#lgCurveArea)"
        />

        {/* Cubic curve y = x^3 - 3x */}
        <path
          d="M 88 136 C 122 108, 146 42, 173 42 C 204 42, 224 74, 240 86 C 256 98, 276 128, 307 128 C 334 128, 358 66, 392 34"
          fill="none"
          stroke="url(#lgCurveStroke)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />

        {/* Key points: local max, inflection, local min */}
        <circle cx="173" cy="42" r="4" fill="#0b1116" stroke="#2dd4bf" strokeWidth="2" />
        <circle cx="240" cy="86" r="3" fill="#e4e4e7" />
        <circle cx="307" cy="128" r="4" fill="#0b1116" stroke="#2dd4bf" strokeWidth="2" />

        {/* Mathematical annotations */}
        <text x="444" y="79" fill="rgba(255,255,255,0.45)" fontSize="11" fontFamily="var(--font-mono)">x</text>
        <text x="247" y="24" fill="rgba(255,255,255,0.45)" fontSize="11" fontFamily="var(--font-mono)">y</text>
        <text x="148" y="31" fill="#5eead4" fontSize="10.5" fontFamily="var(--font-mono)">CĐ (−1; 2)</text>
        <text x="284" y="146" fill="#5eead4" fontSize="10.5" fontFamily="var(--font-mono)">CT (1; −2)</text>
        <text x="346" y="28" fill="rgba(255,255,255,0.72)" fontSize="11" fontFamily="var(--font-mono)">y = x³ − 3x</text>
      </svg>
    </figure>
  );
}

export function Login({
  onLogin,
  meta,
  theme = 'light',
  onToggleTheme,
}: {
  onLogin: (u: User) => void;
  meta?: Meta | null;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
}) {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [role, setRole] = useState<User['role']>('student');
  const [teacherInviteCode, setTeacherInviteCode] = useState('');
  const requiresInvite = role === 'teacher' && meta?.teacherRegistrationRequiresInvite === true;
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);

  const [submitted, setSubmitted] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [demoBusyUser, setDemoBusyUser] = useState<string | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);

  useEffect(() => {
    if (!DEMO_ALLOWED) return;
    let cancelled = false;
    get<{ sample?: boolean; accounts?: DemoAccount[] }>('/api/demo')
      .then((res) => {
        if (cancelled) return;
        if (res?.sample && Array.isArray(res.accounts) && res.accounts.length > 0) {
          const valid = res.accounts.filter((a) => a.role === 'admin' || a.role === 'student' || a.role === 'teacher');
          valid.sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
          setDemoAccounts(valid);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const minPasswordLength = authMode === 'register' ? getMinPasswordLength(role) : 1;
  const passwordStrength = useMemo(
    () => getPasswordStrength(password, getMinPasswordLength(role)),
    [password, role],
  );

  const validationErrors: FieldErrors = useMemo(() => {
    if (authMode === 'login') {
      return validateLoginForm({ username, password });
    }
    return validateRegisterForm({
      displayName,
      username,
      password,
      confirmPassword,
      role,
    });
  }, [
    authMode,
    displayName,
    username,
    password,
    confirmPassword,
    role,
  ]);

  const showError = (field: keyof FieldErrors) => (submitted || touched[field]) ? validationErrors[field] : undefined;

  const markTouched = (field: string) => {
    setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));
  };

  const handlePasswordKeyEvent = (e: KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLockOn(e.getModifierState('CapsLock'));
    }
  };

  const doLogin = async (u: string, p: string, r?: User['role'], viaDemo = false) => {
    setBusy(true);
    if (viaDemo) setDemoBusyUser(u);
    setServerError(null);
    try {
      const payload: { username: string; password: string; role?: User['role'] } = {
        username: normalizeUsername(u),
        password: p,
      };
      if (r) payload.role = r;
      const res = await post('/api/login', payload);
      if (res.token) setSessionToken(res.token);
      onLogin(res.user);
    } catch (err: any) {
      setServerError(err?.message || 'Đăng nhập không thành công. Vui lòng kiểm tra lại thông tin.');
    } finally {
      setBusy(false);
      setDemoBusyUser(null);
    }
  };

  const doRegister = async () => {
    setBusy(true);
    setServerError(null);
    try {
      const payload: Record<string, string> = {
        displayName: displayName.trim(),
        username: normalizeUsername(username),
        password,
        role,
      };
      if (requiresInvite) payload.teacherInviteCode = teacherInviteCode;
      const res = await post('/api/register', payload);
      if (res.token) setSessionToken(res.token);
      onLogin(res.user);
    } catch (err: any) {
      setServerError(err?.message || 'Đăng ký không thành công. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setServerError(null);
    if (hasFieldErrors(validationErrors)) {
      const order: Array<[keyof FieldErrors, string]> = [
        ['displayName', 'lg-display-name'],
        ['username', 'lg-username'],
        ['password', 'lg-password'],
        ['confirmPassword', 'lg-confirm-password'],
      ];
      const first = order.find(([k]) => Boolean(validationErrors[k]));
      if (first) {
        document.getElementById(first[1])?.focus();
      }
      return;
    }
    if (authMode === 'login') {
      void doLogin(username, password);
    } else {
      void doRegister();
    }
  };

  const switchMode = (next: 'login' | 'register') => {
    setAuthMode(next);
    setServerError(null);
    setSubmitted(false);
    setTouched({});
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  return (
    <div className="lg-split">
      {/* Left Architectural Mathematical Showcase */}
      <section className="lg-showcase" aria-label="Giới thiệu SmartExam">
        <div className="lg-showcase-inner">
          <div className="lg-showcase-brand">
            <img src={homeLogo} alt="Mathematics & AI" width={64} height={64} />
            <span>SmartExam</span>
          </div>

          <div className="lg-showcase-hero">
            <h1>Học chắc bản chất. Luyện đúng cấu trúc Toán THPT.</h1>
            <p className="lg-showcase-lead">
              Nền tảng tự học chuyên đề, phòng thi thử chuẩn GDPT 2018 và xưởng soạn đề dành cho trường THPT.
            </p>
          </div>

          <MathCurveStage />

          <ol className="lg-pillars">
            <li className="lg-pillar">
              <span className="lg-pillar-num" aria-hidden="true">01.</span>
              <div>
                <strong>Chuyên đề &amp; Học liệu chuẩn</strong>
                <span>Đọc tài liệu trực tiếp, hệ thống lý thuyết và bài tập theo từng khối lớp 10–11–12.</span>
              </div>
            </li>

            <li className="lg-pillar">
              <span className="lg-pillar-num" aria-hidden="true">02.</span>
              <div>
                <strong>Phòng thi &amp; Phân tích kết quả</strong>
                <span>Đề 3 phần chuẩn 2025, chấm tự động tức thì và chỉ rõ từng dạng bài cần ôn lại.</span>
              </div>
            </li>

            <li className="lg-pillar">
              <span className="lg-pillar-num" aria-hidden="true">03.</span>
              <div>
                <strong>Lớp học &amp; Xưởng soạn đề A4</strong>
                <span>Giao bài linh hoạt, trộn mã đề xuất Word/PDF và theo dõi tiến độ từng học sinh.</span>
              </div>
            </li>
          </ol>
        </div>

        <div className="lg-showcase-foot">
          <span>Toán lớp 10, 11, 12</span>
          <span aria-hidden="true">·</span>
          <span>Chuẩn GDPT 2018</span>
          <span aria-hidden="true">·</span>
          <span>Học sinh · Giáo viên · Quản trị</span>
        </div>
      </section>

      {/* Right Clean Auth Studio */}
      <main className="lg-auth-pane" aria-label="Đăng nhập hoặc đăng ký">
        {onToggleTheme && (
          <button
            type="button"
            className="lg-theme-btn"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            title={theme === 'dark' ? 'Giao diện sáng' : 'Giao diện tối'}
          >
            {theme === 'dark' ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
          </button>
        )}

        <div className="lg-auth-box">
          <div className="lg-auth-head">
            <h2>{authMode === 'login' ? 'Đăng nhập tài khoản' : 'Tạo tài khoản mới'}</h2>
            <p>
              {authMode === 'login'
                ? 'Vào bàn học, phòng thi hoặc không gian soạn đề của bạn.'
                : 'Đăng ký tài khoản cá nhân để lưu lịch sử luyện đề và tiến độ học.'}
            </p>
          </div>

          <div className="lg-tabs" role="tablist" aria-label="Chọn đăng nhập hoặc đăng ký">
            <button
              type="button"
              role="tab"
              aria-selected={authMode === 'login'}
              className={`lg-tab ${authMode === 'login' ? 'is-active' : ''}`}
              onClick={() => switchMode('login')}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authMode === 'register'}
              className={`lg-tab ${authMode === 'register' ? 'is-active' : ''}`}
              onClick={() => switchMode('register')}
            >
              Đăng ký tài khoản
            </button>
          </div>

          <form onSubmit={handleFormSubmit} className="lg-form" noValidate>
            {authMode === 'register' && (
              <div className="lg-field">
                <span className="lg-label" id="lg-role-label">Vai trò sử dụng</span>
                <div className="lg-role-switch" role="group" aria-labelledby="lg-role-label">
                  <button
                    type="button"
                    aria-pressed={role === 'student'}
                    className={`lg-role-option ${role === 'student' ? 'is-selected' : ''}`}
                    onClick={() => {
                      setRole('student');
                      setServerError(null);
                    }}
                  >
                    <GraduationCap size={16} aria-hidden="true" />
                    <span>Học sinh</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={role === 'teacher'}
                    className={`lg-role-option ${role === 'teacher' ? 'is-selected' : ''}`}
                    onClick={() => {
                      setRole('teacher');
                      setServerError(null);
                    }}
                  >
                    <UserCheck size={16} aria-hidden="true" />
                    <span>Giáo viên</span>
                  </button>
                </div>
              </div>
            )}

            {authMode === 'register' && (
              <div className="lg-field">
                <label className="lg-label" htmlFor="lg-display-name">Họ và tên</label>
                    <input
                      id="lg-display-name"
                      className={`input lg-input ${showError('displayName') ? 'is-invalid' : ''}`}
                      autoComplete="name"
                      value={displayName}
                      onChange={(e) => {
                        setDisplayName(e.target.value);
                        setServerError(null);
                      }}
                      onBlur={() => markTouched('displayName')}
                      placeholder={role === 'teacher' ? 'VD: Thầy Trần Văn Minh' : 'VD: Nguyễn Minh An'}
                      aria-invalid={Boolean(showError('displayName'))}
                      aria-describedby={showError('displayName') ? 'lg-display-name-err' : undefined}
                    />
                    {showError('displayName') && (
                      <span id="lg-display-name-err" className="lg-field-err">{showError('displayName')}</span>
                    )}
                  </div>
                )}

                <div className="lg-field">
                  <label className="lg-label" htmlFor="lg-username">Tên đăng nhập</label>
                  <input
                    id="lg-username"
                    className={`input lg-input ${showError('username') ? 'is-invalid' : ''}`}
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      setServerError(null);
                    }}
                    onBlur={() => markTouched('username')}
                    placeholder={authMode === 'register' ? 'Viết liền không dấu, VD: minh.an' : 'Nhập tên đăng nhập'}
                    aria-invalid={Boolean(showError('username'))}
                    aria-describedby={showError('username') ? 'lg-username-err' : undefined}
                  />
                  {showError('username') && (
                    <span id="lg-username-err" className="lg-field-err">{showError('username')}</span>
                  )}
                </div>

                <div className="lg-field">
                  <div className="lg-label-row">
                    <label className="lg-label" htmlFor="lg-password">
                      {authMode === 'register'
                        ? `Mật khẩu (tối thiểu ${minPasswordLength} ký tự)`
                        : 'Mật khẩu'}
                    </label>
                    {capsLockOn && <span className="lg-caps-hint">Đang bật Caps Lock</span>}
                  </div>
                  <div className="lg-input-wrap">
                    <input
                      id="lg-password"
                      className={`input lg-input has-toggle ${showError('password') ? 'is-invalid' : ''}`}
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setServerError(null);
                      }}
                      onKeyUp={handlePasswordKeyEvent}
                      onKeyDown={handlePasswordKeyEvent}
                      onBlur={() => markTouched('password')}
                      placeholder="Nhập mật khẩu"
                      aria-invalid={Boolean(showError('password'))}
                      aria-describedby={showError('password') ? 'lg-password-err' : undefined}
                    />
                    <button
                      type="button"
                      className="lg-pw-toggle"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      aria-pressed={showPassword}
                    >
                      {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                    </button>
                  </div>
                  {showError('password') && (
                    <span id="lg-password-err" className="lg-field-err">{showError('password')}</span>
                  )}
                  {authMode === 'register' && password.length > 0 && (
                    <div className="lg-strength" aria-live="polite">
                      <div className="lg-strength-bars" aria-hidden="true">
                        {[1, 2, 3].map((step) => (
                          <span
                            key={step}
                            className={`lg-strength-bar ${passwordStrength.score >= step ? `is-${passwordStrength.level}` : ''}`}
                          />
                        ))}
                      </div>
                      <span className={`lg-strength-text is-${passwordStrength.level}`}>
                        {passwordStrength.valid && <Check size={12} aria-hidden="true" />}
                        {passwordStrength.label}
                      </span>
                    </div>
                  )}
                </div>

                {authMode === 'register' && (
                  <div className="lg-field">
                    <label className="lg-label" htmlFor="lg-confirm-password">Nhập lại mật khẩu</label>
                    <div className="lg-input-wrap">
                      <input
                        id="lg-confirm-password"
                        className={`input lg-input has-toggle ${showError('confirmPassword') ? 'is-invalid' : ''}`}
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          setServerError(null);
                        }}
                        onBlur={() => markTouched('confirmPassword')}
                        placeholder="Nhập lại mật khẩu vừa đặt"
                        aria-invalid={Boolean(showError('confirmPassword'))}
                        aria-describedby={showError('confirmPassword') ? 'lg-confirm-password-err' : undefined}
                      />
                      <button
                        type="button"
                        className="lg-pw-toggle"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        aria-label={showConfirmPassword ? 'Ẩn mật khẩu xác nhận' : 'Hiện mật khẩu xác nhận'}
                        aria-pressed={showConfirmPassword}
                      >
                        {showConfirmPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                      </button>
                    </div>
                    {showError('confirmPassword') && (
                      <span id="lg-confirm-password-err" className="lg-field-err">{showError('confirmPassword')}</span>
                    )}
                  </div>
                )}

                {authMode === 'register' && requiresInvite && (
                  <div className="lg-field">
                    <label className="lg-label" htmlFor="lg-teacher-invite">Mã mời giáo viên</label>
                    <input id="lg-teacher-invite" className="input lg-input" type="password" value={teacherInviteCode}
                      autoComplete="off" required maxLength={256} onChange={event => {
                        setTeacherInviteCode(event.target.value);
                        setServerError(null);
                      }} />
                  </div>
                )}

                {serverError && (
                  <div className="lg-error-alert" role="alert">
                    <AlertCircle size={16} aria-hidden="true" />
                    <span>{serverError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  className="btn primary lg-submit"
                  disabled={busy}
                >
                  {busy && !demoBusyUser
                    ? authMode === 'register'
                      ? 'Đang tạo tài khoản…'
                      : 'Đang xác thực…'
                    : authMode === 'register'
                      ? role === 'teacher'
                        ? 'Tạo tài khoản Giáo viên'
                        : 'Tạo tài khoản Học sinh'
                      : 'Đăng nhập'}
              {!(busy && !demoBusyUser) && <ArrowRight size={16} aria-hidden="true" />}
            </button>
          </form>

          {authMode === 'login' && demoAccounts.length > 0 && (
            <section className="lg-demo-section" aria-label="Đăng nhập nhanh bằng tài khoản mẫu">
              <div className="lg-divider">
                <span>Dùng thử nhanh với tài khoản mẫu</span>
              </div>
              <div className="lg-demo-grid">
                {demoAccounts.map((acc) => {
                  const info = DEMO_META[acc.role];
                  const isLoading = demoBusyUser === acc.u;
                  return (
                    <button
                      key={acc.u}
                      type="button"
                      className={`lg-quick-card is-${acc.role}`}
                      disabled={busy}
                      onClick={() => void doLogin(acc.u, 'demo1234', acc.role, true)}
                    >
                      <span className="lg-quick-top">
                        <span className="lg-quick-code" aria-hidden="true">
                          {acc.role === 'admin' ? <ShieldCheck size={14} /> : acc.role === 'teacher' ? <UserCheck size={14} /> : <KeyRound size={14} />}
                        </span>
                        <strong>{info.roleLabel}</strong>
                      </span>
                      <span className="lg-quick-name">{isLoading ? 'Đang vào…' : info.fallbackName}</span>
                      <span className="lg-quick-sub">{info.detail}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
