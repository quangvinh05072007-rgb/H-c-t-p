import { Component, ReactNode, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  ChevronRight,
  ClipboardList,
  Compass,
  Database,
  FolderOpen,
  GraduationCap,
  Home,
  ListChecks,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { get, post, setSessionToken, setUnauthorizedHandler } from './api';
import {
  AppCtx,
  AzotaLogo,
  ErrorBox,
  go,
  Loading,
  Meta,
  Modal,
  User,
  useRoute,
} from './ui/kit';
import { InstallApp } from './ui/InstallApp';
import { TeacherNotifications } from './ui/TeacherNotifications';
import { buildRoutes, getSearchItems, Login, matchRoute, pathMatchesAny } from './routes';
import { RoleSectionNav, type WorkspaceLink } from './ui/RoleWorkspace';

type SubItem = {
  path?: string;
  label: string;
  icon: typeof Home;
  action?: () => void;
  danger?: boolean;
};

class PageErrorBoundary extends Component<
  { resetKey: string; children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { resetKey: string; children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(err: Error) {
    return { hasError: true, message: err?.message || 'Lỗi hiển thị giao diện.' };
  }

  componentDidUpdate(prevProps: { resetKey: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, message: '' });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="card" style={{ maxWidth: 560, margin: '40px auto', padding: 28, textAlign: 'center' }}>
          <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>Trang gặp sự cố hiển thị</h2>
          <p className="small muted" style={{ margin: '0 0 16px', lineHeight: 1.5 }}>
            {this.state.message}
          </p>
          <div className="row center" style={{ gap: 10 }}>
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                go('/');
              }}
            >
              Về trang chủ
            </button>
            <button type="button" className="btn" onClick={() => window.location.reload()}>
              Tải lại trang
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [toastMsg, setToast] = useState<string | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const { path } = useRoute();

  const [accountOpen, setAccountOpen] = useState(false);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const navShellRef = useRef<HTMLDivElement>(null);
  const mobilePopoverRef = useRef<HTMLDivElement>(null);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('smartexam_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('smartexam_sidebar_collapsed', String(next));
      } catch {}
      return next;
    });
  };

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('smartexam_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {}
    return 'light';
  });
  const toggleTheme = () => {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  };
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('smartexam_theme', theme);
    } catch {}
  }, [theme]);
  useEffect(() => {
    const onThemeSync = (e: Event) => {
      const next = (e as CustomEvent<'light' | 'dark'>).detail;
      if (next === 'light' || next === 'dark') setTheme(next);
    };
    window.addEventListener('smartexam:theme', onThemeSync);
    return () => window.removeEventListener('smartexam:theme', onThemeSync);
  }, []);

  useEffect(() => {
    setAccountOpen(false);
    document.getElementById('main-content')?.scrollTo({ top: 0 });
  }, [path]);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!navShellRef.current?.contains(target) && !mobilePopoverRef.current?.contains(target)) {
        setAccountOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAccountOpen(false);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickSearchOpen((v) => !v);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const refreshUser = useCallback(() => {
    get('/api/me')
      .then((r) => setUser(r.user))
      .catch(() => setUser(null));
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    get('/api/meta').then(setMeta).catch((e) => setBootError(e.message));
    refreshUser();
  }, [refreshUser]);

  const toast = useCallback((s: string) => {
    setToast(s);
    setTimeout(() => setToast((t) => (t === s ? null : t)), 3500);
  }, []);

  if (bootError) return <div className="main"><ErrorBox error={bootError} onRetry={() => location.reload()} /></div>;
  if (!meta || user === undefined) return <Loading text="Đang mở SmartExam…" />;
  if (!user) {
    return (
      <Suspense fallback={<Loading text="Đang tải trang…" />}>
        <Login onLogin={(u: User) => { setUser(u); go('/'); }} />
        <InstallApp />
      </Suspense>
    );
  }

  const logout = async () => {
    setAccountOpen(false);
    await post('/api/logout').catch(() => {});
    setSessionToken(null);
    setUser(null);
    go('/');
  };

  const routes = buildRoutes(user.role, logout);
  let page: JSX.Element | null = null;
  for (const [pat, render] of routes) {
    const m = matchRoute(pat, path);
    if (m) {
      page = render(m);
      break;
    }
  }

  // Focus Mode: full-screen distraction-free canvas for taking exams & authoring A4 exams
  const inExam = path.startsWith('/thi/') || /^\/ket-qua\/\d+\/dap-an(?:\/|$)/.test(path);
  const inAuthorFocus = user.role !== 'student' && pathMatchesAny(path, ['/ra-de', '/soan-de', '/de-thi-moi']);
  const hideChrome = inExam || inAuthorFocus;
  const classScreen = pathMatchesAny(path, ['/lop-hoc', '/lop', '/danh-sach-lop', '/tat-ca-lop']);

  // Role-scoped Active Matchers
  const isHomeActive = path === '/' || path === '';

  // Admin 4 content-studio pillars: Ngân hàng · Đề thi có sẵn · Bài tự học · Chương trình
  const isAdminBankActive = isHomeActive || pathMatchesAny(path, ['/ngan-hang', '/nhap-de', '/do-phu', '/can-sua']);
  const isAdminExamsActive = pathMatchesAny(path, ['/thu-vien', '/kho-de', '/de-thi', '/tai-lieu', '/ra-de', '/soan-de', '/de-thi-moi', '/dao-de', '/tron-de']);
  const isAdminLessonsActive = pathMatchesAny(path, ['/bai-tu-hoc']);
  const isAdminCurriculumActive = pathMatchesAny(path, ['/chuong-trinh']);

  // Teacher 3 focused pillars: Tổng quan · Lớp học · Kho đề & Ra bài
  const isTeacherClassesActive = pathMatchesAny(path, [
    '/lop-hoc', '/lop', '/danh-sach-lop', '/tat-ca-lop', '/hoc-sinh',
    '/bai-tap', '/tien-bo',
  ]);
  const isTeacherExamsActive = pathMatchesAny(path, [
    '/thu-vien', '/kho-de', '/de-thi', '/tai-lieu', '/ra-de', '/soan-de', '/de-thi-moi', '/dao-de', '/tron-de',
  ]);

  const isTeacherAssessmentActive = pathMatchesAny(path, ['/danh-gia', '/bai-giao', '/bai-lam', '/cham-phieu', '/khieu-nai']);
  const isTeacherReportsActive = pathMatchesAny(path, ['/bao-cao']);

  // Student 5 pillars: Trang chủ · Tự học · Luyện đề · Lớp học · Kết quả
  const isStudentLearnActive = pathMatchesAny(path, [
    '/tu-hoc', '/math-lab', '/ban-do-tri-thuc', '/mon-hoc', '/hoc-phan', '/on-tap', '/chuyen-de',
    '/luyen-vo-han', '/nhiem-vu', '/so-tay-loi-sai', '/loi-sai', '/ghi-chu', '/ngan-hang',
  ]);
  const isStudentExamsActive = pathMatchesAny(path, ['/luyen-tap', '/de-thi', '/kho-de', '/thu-vien', '/phong-thi']);
  const isStudentClassesActive = pathMatchesAny(path, [
    '/lop-hoc', '/lop', '/danh-sach-lop', '/tat-ca-lop', '/bai-giao', '/bai-tap',
    '/lich-thi', '/thong-bao',
  ]);
  const isStudentResultsActive = pathMatchesAny(path, ['/ho-so', '/ket-qua', '/tien-bo', '/khieu-nai']);

  const primaryNavItems =
    user.role === 'student'
      ? [
          { path: '/', label: 'Hôm nay', icon: Home, active: isHomeActive },
          { path: '/tu-hoc', label: 'Học & luyện', icon: BookOpen, active: isStudentLearnActive },
          { path: '/luyen-tap', label: 'Thi thử', icon: ClipboardList, active: isStudentExamsActive },
          { path: '/lop-hoc', label: 'Lớp học', icon: GraduationCap, active: isStudentClassesActive },
          { path: '/ho-so', label: 'Tiến bộ', icon: BarChart3, active: isStudentResultsActive },
        ]
      : user.role === 'admin'
      ? [
          { path: '/ngan-hang', label: 'Ngân hàng', icon: Database, active: isAdminBankActive },
          { path: '/thu-vien', label: 'Đề có sẵn', icon: FolderOpen, active: isAdminExamsActive },
          { path: '/bai-tu-hoc', label: 'Bài tự học', icon: BookOpen, active: isAdminLessonsActive },
          { path: '/chuong-trinh', label: 'Chương trình', icon: ListChecks, active: isAdminCurriculumActive },
        ]
      : [
          { path: '/', label: 'Tổng quan', icon: Home, active: isHomeActive },
          { path: '/lop-hoc', label: 'Lớp học', icon: GraduationCap, active: isTeacherClassesActive },
          { path: '/thu-vien', label: 'Xưởng đề', icon: FolderOpen, active: isTeacherExamsActive },
          { path: '/danh-gia', label: 'Đánh giá', icon: ClipboardList, active: isTeacherAssessmentActive },
          { path: '/bao-cao', label: 'Báo cáo', icon: BarChart3, active: isTeacherReportsActive },
        ];

  // Expose related tasks inside their own section; account remains for account settings.
  const sectionLinks: WorkspaceLink[] =
    user.role === 'student' && isStudentLearnActive ? [
      { href: '/tu-hoc', label: 'Chuyên đề', aliases: ['/ban-do-tri-thuc', '/mon-hoc', '/hoc-phan', '/on-tap', '/chuyen-de', '/ngan-hang'] },
      { href: '/math-lab', label: 'Math Lab' },
      { href: '/luyen-vo-han', label: 'Luyện nhanh', aliases: ['/nhiem-vu'] },
      { href: '/so-tay-loi-sai', label: 'Sổ lỗi sai', aliases: ['/loi-sai', '/ghi-chu'] },
    ] : user.role === 'student' && isStudentResultsActive ? [
      { href: '/ho-so', label: 'Hồ sơ năng lực', aliases: ['/ket-qua'] },
      { href: '/tien-bo', label: 'Câu cần ôn' },
      { href: '/khieu-nai', label: 'Phản hồi điểm' },
    ] : user.role === 'teacher' && isTeacherExamsActive ? [
      { href: '/thu-vien', label: 'Thư viện đề', aliases: ['/kho-de', '/de-thi', '/tai-lieu'] },
      { href: '/ra-de', label: 'Soạn đề', aliases: ['/soan-de', '/de-thi-moi'] },
      { href: '/dao-de', label: 'Trộn mã & in', aliases: ['/tron-de'] },
    ] : user.role === 'teacher' && isTeacherAssessmentActive ? [
      { href: '/danh-gia', label: 'Bài giao & kết quả', aliases: ['/bai-giao', '/bai-lam'] },
      { href: '/cham-phieu', label: 'Chấm phiếu OMR' },
      { href: '/khieu-nai', label: 'Phản hồi điểm' },
    ] : [];
  const utilitySubItems: SubItem[] = [
    { path: '/tai-khoan', label: 'Hồ sơ & Tài khoản', icon: UserIcon },
    ...(user.role === 'admin'
      ? [
          { path: '/nhap-de', label: 'Nhập đề & gói học liệu', icon: ClipboardList },
          { path: '/do-phu', label: 'Độ phủ ngân hàng', icon: BarChart3 },
          { path: '/can-sua', label: 'Câu hỏi cần sửa', icon: ListChecks },
        ]
      : user.role === 'teacher'
      ? [
          { path: '/bao-cao', label: 'Báo cáo định kỳ', icon: BarChart3 },
          { path: '/cham-phieu', label: 'Chấm phiếu OMR', icon: ClipboardList },
        ]
      : [
          { path: '/so-tay-loi-sai', label: 'Sổ lỗi sai', icon: BookOpen },
          { path: '/khieu-nai', label: 'Khiếu nại điểm', icon: ListChecks },
        ]),
    {
      label: theme === 'dark' ? 'Giao diện sáng' : 'Giao diện tối',
      icon: theme === 'dark' ? Sun : Moon,
      action: () => {
        toggleTheme();
        setAccountOpen(false);
      },
    },
    {
      label: 'Đăng xuất',
      icon: LogOut,
      action: logout,
      danger: true,
    },
  ];

  const roleLabel =
    user.role === 'admin' ? 'Quản trị nội dung' : user.role === 'teacher' ? 'Giáo viên' : 'Học sinh';
  const initials = user.displayName.trim().split(/\s+/).slice(-2).map((p) => p[0]).join('').toUpperCase();

  const activeSection = primaryNavItems.find(item => item.active)?.label ?? 'Không gian làm việc';
  const normalizeSearch = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  const filteredSearchItems = getSearchItems(user.role).filter(
    (item) =>
      !searchFilter.trim() ||
      normalizeSearch(item.title).includes(normalizeSearch(searchFilter.trim())) ||
      normalizeSearch(item.desc).includes(normalizeSearch(searchFilter.trim())),
  );

  const renderUtilityPopover = () => (
    <div className="nav-popover is-utility" role="menu" aria-label="Tài khoản và tiện ích">
      <div className="nav-popover-header">
        <strong>{user.displayName}</strong>
        <small>{roleLabel}</small>
      </div>
      {utilitySubItems.map((sub, idx) => {
        const IconComp = sub.icon;
        const active = sub.path ? pathMatchesAny(path, [sub.path]) : false;
        if (sub.path) {
          return (
            <a
              key={sub.path}
              href={`#${sub.path}`}
              role="menuitem"
              className={`nav-popover-item ${active ? 'is-active' : ''}`}
              onClick={() => setAccountOpen(false)}
            >
              <IconComp size={15} />
              <span>{sub.label}</span>
            </a>
          );
        }
        return (
          <div key={sub.label}>
            {sub.danger && idx > 0 && <div className="nav-popover-divider" />}
            <button
              type="button"
              role="menuitem"
              className={`nav-popover-item ${sub.danger ? 'is-danger' : ''}`}
              onClick={() => sub.action?.()}
            >
              <IconComp size={15} />
              <span>{sub.label}</span>
            </button>
          </div>
        );
      })}
    </div>
  );

  return (
    <AppCtx.Provider value={{ meta, user, refreshUser, toast }}>
      <div
        className={`app ${hideChrome ? 'exam-app' : 'workspace-app'} ${sidebarCollapsed ? 'sidebar-is-collapsed' : ''} se-role-${user.role} se-atlas`}
      >
        <a
          href="#main-content"
          className="skip-link"
          onClick={(e) => {
            e.preventDefault();
            document.getElementById('main-content')?.focus();
          }}
        >
          Đến nội dung chính
        </a>

        {/* CALM 4-PILLAR DESKTOP SIDEBAR */}
        {!hideChrome && (
          <aside
            ref={navShellRef}
            className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''}`}
            aria-label="Thanh điều hướng chính"
          >
            <div className="sidebar-header">
              <a className="brand workspace-brand" href="#/" aria-label="SmartExam — Trang chủ" title="SmartExam">
                <AzotaLogo size={sidebarCollapsed ? 26 : 26} />
                {!sidebarCollapsed && <span className="atlas-wordmark"><span className="brand-title">SmartExam</span><small>ATLAS</small></span>}
              </a>
              <button
                type="button"
                className="sidebar-collapse-toggle"
                onClick={toggleSidebar}
                title={sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
                aria-label={sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
              >
                {sidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
              </button>
            </div>

            {!sidebarCollapsed && <div className="atlas-role-chip"><span className="atlas-role-dot" />{user.role === 'student' ? 'Không gian học tập' : user.role === 'teacher' ? 'Không gian giảng dạy' : 'Quản trị học liệu'}</div>}
            <button type="button" className="atlas-rail-search" onClick={() => setQuickSearchOpen(true)} aria-label="Tìm kiếm chức năng"><Search size={17} />{!sidebarCollapsed && <><span>Tìm nhanh</span><kbd>Ctrl K</kbd></>}</button>
            <div className="sidebar-section-label">Không gian làm việc</div>
            <nav className="sidebar-nav-list" aria-label={user.role === 'student' ? 'Danh mục học sinh' : user.role === 'admin' ? 'Danh mục quản trị nội dung' : 'Danh mục giáo viên'}>
              {primaryNavItems.map((item) => {
                const IconComp = item.icon;
                return (
                  <div key={item.path} className="nav-item-group">
                    <div className={`nav-item-row ${item.active ? 'is-active' : ''}`}>
                      <a
                        href={`#${item.path}`}
                        aria-label={item.label}
                        title={sidebarCollapsed ? item.label : undefined}
                        aria-current={item.active ? 'page' : undefined}
                        className="nav nav-primary-link"
                      >
                        <IconComp size={18} />
                        {!sidebarCollapsed && <span className="rail-label">{item.label}</span>}
                      </a>
                    </div>
                  </div>
                );
              })}
            </nav>

            {!sidebarCollapsed && user.role !== 'admin' && <div className="atlas-rail-quick"><span className="sidebar-section-label">Truy cập nhanh</span>{(user.role === 'student' ? [{label:'Luyện nhanh',href:'/luyen-vo-han'},{label:'Sổ lỗi sai',href:'/so-tay-loi-sai'}] : [{label:'Soạn đề mới',href:'/ra-de'},{label:'Chấm phiếu OMR',href:'/cham-phieu'}]).map(item => <a key={item.href} href={'#'+item.href}><span>{item.label}</span><ArrowRight size={13}/></a>)}</div>}
            <div className="spacer" />

            {/* Clean Sidebar Footer: Notifications + Theme + Account */}
            <div className="sidebar-footer-group" style={{ gap: 4 }}>
              {user.role === 'teacher' && (
                <TeacherNotifications variant="sidebar" collapsed={sidebarCollapsed} />
              )}
              <button
                type="button"
                className="nx-sidebar-theme-btn"
                onClick={toggleTheme}
                title={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
                aria-label={theme === 'dark' ? 'Chế độ sáng' : 'Chế độ tối'}
              >
                {theme === 'dark' ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
                {!sidebarCollapsed && <span>{theme === 'dark' ? 'Chế độ sáng' : 'Chế độ tối'}</span>}
              </button>
              <div className="nav-item-group">
                <button
                  type="button"
                  aria-label="Tài khoản và tiện ích"
                  title={sidebarCollapsed ? `${user.displayName} (${roleLabel})` : 'Tài khoản & Tiện ích'}
                  aria-haspopup="menu"
                  aria-expanded={accountOpen}
                  className={`sidebar-footer-account ${pathMatchesAny(path, ['/tai-khoan']) || accountOpen ? 'is-active' : ''}`}
                  onClick={() => setAccountOpen((v) => !v)}
                >
                  <span className="workspace-avatar" style={{ width: 28, height: 28, fontSize: 11, flexShrink: 0 }} aria-hidden="true">
                    {initials}
                  </span>
                  {!sidebarCollapsed && (
                    <>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {user.displayName}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--nav-muted)' }}>{roleLabel}</div>
                      </div>
                      <ChevronRight size={14} className="sidebar-footer-chevron" />
                    </>
                  )}
                </button>
                {accountOpen && renderUtilityPopover()}
              </div>
            </div>
          </aside>
        )}

        {/* MAIN WORKSPACE (No redundant desktop topbar!) */}
        <main
          className={`main${hideChrome ? '' : ' workspace-main'}${classScreen ? ' class-management-main' : ''}`}
          id="main-content"
          tabIndex={-1}
        >
          {/* Focus Mode Exit Bar for A4 Exam Studio */}
          {inAuthorFocus && (
            <div className="nx-focus-bar">
              <div className="row" style={{ gap: 10 }}>
                <a href="#/thu-vien" className="btn ghost sm">
                  <ArrowLeft size={14} aria-hidden="true" /> Quay lại Kho đề
                </a>
                <span className="tiny muted">Chế độ tập trung · Xưởng soạn đề A4</span>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="se-icon-btn"
                  onClick={toggleTheme}
                  title={theme === 'dark' ? 'Chế độ sáng' : 'Chế độ tối'}
                  aria-label={theme === 'dark' ? 'Chế độ sáng' : 'Chế độ tối'}
                >
                  {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
                </button>
              </div>
            </div>
          )}

          {/* Minimal Mobile-Only Bar (hidden on Desktop) */}
          {!hideChrome && (
            <header className="nx-mobile-bar">
              <a className="row" href="#/" style={{ gap: 8, textDecoration: 'none', color: 'var(--ink)', fontWeight: 700, fontSize: 14 }}>
                <AzotaLogo size={22} />
                <span>SmartExam</span>
              </a>
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="se-icon-btn"
                  onClick={() => setQuickSearchOpen(true)}
                  aria-label="Tìm kiếm nhanh"
                >
                  <Search size={15} />
                </button>
                <button
                  type="button"
                  className="se-icon-btn"
                  onClick={toggleTheme}
                  aria-label={theme === 'dark' ? 'Chế độ sáng' : 'Chế độ tối'}
                >
                  {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
                </button>
                <button
                  type="button"
                  className="se-icon-btn"
                  onClick={() => setAccountOpen((v) => !v)}
                  aria-label="Tài khoản"
                >
                  <UserIcon size={15} />
                </button>
              </div>
            </header>
          )}

          {!hideChrome && <header className="atlas-topbar"><div className="atlas-breadcrumb"><span>{roleLabel}</span><ChevronRight size={14} aria-hidden="true"/><strong>{activeSection}</strong></div><div className="atlas-topbar-actions"><button type="button" onClick={() => setQuickSearchOpen(true)} className="atlas-command" aria-label="Tìm kiếm nhanh"><Search size={16}/><span>Đi nhanh đến chức năng</span><kbd>Ctrl K</kbd></button><span className="atlas-topbar-date">{new Intl.DateTimeFormat('vi-VN',{day:'numeric',month:'long',timeZone:'Asia/Ho_Chi_Minh'}).format(new Date())}</span></div></header>}
          <div className={inExam ? undefined : 'workspace-content'}>
            {!hideChrome && sectionLinks.length > 0 && <RoleSectionNav path={path} links={sectionLinks} />}
            <PageErrorBoundary resetKey={path}>
              <Suspense fallback={<Loading text="Đang tải trang…" />}>
                {page ?? (
                  <div
                    className="card empty"
                    style={{ maxWidth: 520, margin: '48px auto', padding: '36px 24px', textAlign: 'center', borderRadius: 14 }}
                  >
                    <div style={{ display: 'inline-flex', padding: 12, borderRadius: 12, background: 'var(--primary-soft)', color: 'var(--primary)', marginBottom: 12 }}>
                      <Compass size={26} />
                    </div>
                    <h2 style={{ fontSize: 19, fontWeight: 700, margin: '0 0 8px', color: 'var(--ink)' }}>
                      Không tìm thấy trang yêu cầu
                    </h2>
                    <p style={{ color: 'var(--ink-3)', fontSize: 13.5, margin: '0 0 20px', lineHeight: 1.5 }}>
                      Đường dẫn <code>{path}</code> không khả dụng hoặc bạn không có quyền truy cập mục này.
                    </p>
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                      <a className="btn primary sm" href="#/">
                        <Home size={14} /> Về trang chính
                      </a>
                      {user.role === 'admin' ? (
                        <a className="btn sm" href="#/thu-vien">
                          <FolderOpen size={14} /> Đề có sẵn
                        </a>
                      ) : (
                        <a className="btn sm" href="#/lop-hoc">
                          <GraduationCap size={14} /> Lớp học
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </Suspense>
            </PageErrorBoundary>
          </div>
        </main>

        {/* CLEAN 4-TAB MOBILE BOTTOM BAR */}
        {!hideChrome && (
          <nav className="tabbar nav-tabbar-clean" aria-label="Điều hướng di động">
            {primaryNavItems.map((item) => {
              const IconComp = item.icon;
              return (
                <a
                  key={item.path}
                  href={`#${item.path}`}
                  aria-current={item.active ? 'page' : undefined}
                  className={item.active ? 'active' : ''}
                >
                  <IconComp size={19} />
                  <span>{item.label}</span>
                </a>
              );
            })}
          </nav>
        )}

        {/* MOBILE UTILITY POPOVER */}
        {!hideChrome && accountOpen && (
          <div className="nx-mobile-only-popover">
            <div className="nav-mobile-backdrop" onClick={() => setAccountOpen(false)} aria-hidden="true" />
            <div ref={mobilePopoverRef} className="nav-mobile-popover" role="menu" aria-label="Tài khoản & Tiện ích">
              <div className="nav-popover-header">
                <strong>{user.displayName}</strong>
                <small>{roleLabel}</small>
              </div>
              {utilitySubItems.map((sub, idx) => {
                const IconComp = sub.icon;
                const active = sub.path ? pathMatchesAny(path, [sub.path]) : false;
                if (sub.path) {
                  return (
                    <a
                      key={sub.path}
                      href={`#${sub.path}`}
                      role="menuitem"
                      className={`nav-popover-item ${active ? 'is-active' : ''}`}
                      onClick={() => setAccountOpen(false)}
                    >
                      <IconComp size={15} />
                      <span>{sub.label}</span>
                    </a>
                  );
                }
                return (
                  <div key={sub.label}>
                    {sub.danger && idx > 0 && <div className="nav-popover-divider" />}
                    <button
                      type="button"
                      role="menuitem"
                      className={`nav-popover-item ${sub.danger ? 'is-danger' : ''}`}
                      onClick={() => sub.action?.()}
                    >
                      <IconComp size={15} />
                      <span>{sub.label}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* QUICK SEARCH MODAL (Ctrl/Cmd + K) */}
        {quickSearchOpen && (
          <Modal
            title="Tìm kiếm & Đi nhanh"
            onClose={() => {
              setQuickSearchOpen(false);
              setSearchFilter('');
            }}
            width={520}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  autoFocus
                  className="input"
                  placeholder="Gõ tên trang, đề thi, OMR, ngân hàng…"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  style={{ width: '100%', paddingLeft: 34, fontSize: 14 }}
                />
                <Search
                  size={15}
                  style={{
                    position: 'absolute',
                    left: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--ink-3)',
                    pointerEvents: 'none',
                  }}
                />
              </div>
              <div style={{ maxHeight: 320, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                {filteredSearchItems.length === 0 ? (
                  <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--ink-3)', fontSize: 13 }}>
                    Không tìm thấy mục nào khớp với &quot;{searchFilter}&quot;
                  </div>
                ) : (
                  filteredSearchItems.map((item) => {
                    const IconComp = item.icon;
                    return (
                      <a
                        key={item.path}
                        href={`#${item.path}`}
                        onClick={() => {
                          setQuickSearchOpen(false);
                          setSearchFilter('');
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '9px 12px',
                          borderRadius: 8,
                          textDecoration: 'none',
                          color: 'var(--ink)',
                          background: 'var(--surface-2)',
                          border: '1px solid var(--line)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <IconComp size={15} />
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 13.5 }}>{item.title}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>{item.desc}</div>
                          </div>
                        </div>
                        <span style={{ fontSize: 12, color: 'var(--primary)', fontWeight: 600 }}>Đi tới →</span>
                      </a>
                    );
                  })
                )}
              </div>
            </div>
          </Modal>
        )}

        {!hideChrome && <InstallApp />}
        {toastMsg && (
          <div className="toast" role="status">
            {toastMsg}
          </div>
        )}
      </div>
    </AppCtx.Provider>
  );
}
