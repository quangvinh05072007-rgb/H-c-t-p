import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Bell, Copy, Info, Layers, LogOut, MoreHorizontal, Plus, Users } from 'lucide-react';
import { AzotaLogo } from '../../ui/kit';
import '../../classroom-compact.css';
import type { ClassInfo, ClassroomSummary, ClassroomTab } from './types';

interface ClassroomHeaderAndTabsProps {
  cls: ClassInfo;
  role: 'student' | 'teacher' | 'admin';
  activeTab: ClassroomTab;
  onSelectTab: (tab: ClassroomTab) => void;
  onBackToDirectory: () => void;
  onCopyCode: () => void;
  allClasses?: ClassroomSummary[];
  onSwitchClass?: (classId: number) => void;
  onRequestLeave?: () => void;
  counts?: {
    modules?: number;
    openQuizzes?: number;
    openHomework?: number;
    announcements?: number;
    members?: number;
    appeals?: number;
  };
  primaryAction?: {
    label: string;
    onClick: () => void;
  };
}

export function ClassroomHeaderAndTabs({
  cls,
  role,
  activeTab,
  onSelectTab,
  onBackToDirectory,
  onCopyCode,
  allClasses = [],
  onSwitchClass,
  onRequestLeave,
  counts = {},
  primaryAction,
}: ClassroomHeaderAndTabsProps) {
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const headerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) setHeaderMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHeaderMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);
  const switchableClasses = role === 'student' ? allClasses.filter(c => c.enrolled) : allClasses;
  const mainTab = activeTab === 'assignments' ? 'quizzes' : activeTab;
  const tabs: { key: ClassroomTab; label: string; count?: number }[] = role === 'student'
    ? [{ key: 'quizzes', label: 'Bài giao', count: (counts.openQuizzes ?? 0) + (counts.openHomework ?? 0) }, { key: 'grades', label: 'Kết quả' }]
    : [{ key: 'overview', label: 'Tổng quan' }, { key: 'quizzes', label: 'Bài giao', count: (counts.openQuizzes ?? 0) + (counts.openHomework ?? 0) }, { key: 'people', label: 'Học sinh' }, { key: 'grades', label: 'Kết quả', count: counts.appeals }];
  return (
    <div className="cls-header-shell cc-header">
      <header className="cc-top">
        <button type="button" className="cc-icon" onClick={onBackToDirectory} title="Danh sách lớp" aria-label="Về danh sách lớp"><ArrowLeft size={17} /></button>
        <a href="#/" className="cc-brand" aria-label="SmartExam trang chủ"><AzotaLogo size={26} /><span>SmartExam</span></a>
        <div className="cc-identity">
          <h1 title={`${cls.subject || 'Toán'} ${cls.name}`}>{cls.subject || 'Toán'} {cls.name}</h1>
          <span>{role === 'student' ? cls.teacher || 'Giáo viên bộ môn' : `${counts.members ?? cls.students ?? 0} học sinh`}</span>
        </div>
        <div className="cc-actions">
          {role !== 'student' && cls.code && <button type="button" className="cc-code" onClick={onCopyCode} title="Sao chép mã lớp"><Copy size={13} /><span>{cls.code}</span></button>}
          {primaryAction && <button type="button" className="cls-btn cls-btn-primary cc-primary" onClick={primaryAction.onClick}><Plus size={15} /><span>{primaryAction.label}</span></button>}
          <button type="button" className={`cc-icon ${activeTab === 'announcements' ? 'is-active' : ''}`} aria-label="Thông báo lớp học" aria-pressed={activeTab === 'announcements'} title="Thông báo" onClick={() => onSelectTab('announcements')}><Bell size={17} /></button>
          {/* Secondary Details Menu (Join code, copy, switch class, leave class) */}
          <div className="cls-dropdown-wrap" ref={headerRef}>
            <button
              type="button"
              className="cls-btn cls-btn-icon"
              aria-label="Tùy chọn lớp học"
              aria-expanded={headerMenuOpen}
              onClick={() => setHeaderMenuOpen((v) => !v)}
              title="Chi tiết & tùy chọn lớp học"
            >
              <MoreHorizontal size={18} />
            </button>

            {headerMenuOpen && (
              <div className="cls-dropdown-menu align-right" role="menu">
                {cls.code && (
                  <div className="cls-dropdown-section">
                    <div className="cls-dropdown-caption">Mã tham gia lớp</div>
                    <div className="cls-code-copy-box">
                      <code>{cls.code}</code>
                      <button
                        type="button"
                        className="cls-btn cls-btn-sm cls-btn-ghost"
                        onClick={() => {
                          onCopyCode();
                          setHeaderMenuOpen(false);
                        }}
                      >
                        <Copy size={14} /> Sao chép
                      </button>
                    </div>
                  </div>
                )}

                {switchableClasses.length > 1 && onSwitchClass && (
                  <div className="cls-dropdown-section">
                    <div className="cls-dropdown-caption">Chuyển nhanh lớp học</div>
                    <div className="cls-dropdown-scroll">
                      {switchableClasses.map((other) => (
                        <button
                          key={other.id}
                          type="button"
                          role="menuitem"
                          className={`cls-dropdown-item ${other.id === cls.id ? 'is-current' : ''}`}
                          onClick={() => {
                            setHeaderMenuOpen(false);
                            onSwitchClass(other.id);
                          }}
                        >
                          <span>{other.subject || 'Toán'} {other.name}</span>
                          <span className="cls-dropdown-hint">K{other.grade}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="cls-dropdown-section">
                  <button
                    type="button"
                    role="menuitem"
                    className="cls-dropdown-item"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      onSelectTab('info');
                    }}
                  >
                    <Info size={15} />
                    <span>Thông tin lớp học</span>
                  </button>
                  {role === 'student' && <button type="button" role="menuitem" className="cls-dropdown-item" onClick={() => { setHeaderMenuOpen(false); onSelectTab('people'); }}><Users size={15} /><span>Thành viên</span></button>}
                  {(counts.modules ?? 0) > 0 && <button type="button" role="menuitem" className="cls-dropdown-item" onClick={() => { setHeaderMenuOpen(false); onSelectTab('modules'); }}><Layers size={15} /><span>Học phần cũ ({counts.modules})</span></button>}
                </div>

                {role === 'student' && onRequestLeave && (
                  <div className="cls-dropdown-section">
                    <button
                      type="button"
                      role="menuitem"
                      className="cls-dropdown-item is-danger"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        onRequestLeave();
                      }}
                    >
                      <LogOut size={15} />
                      <span>Rời lớp học</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <nav className="cc-tabs" aria-label="Điều hướng lớp học">
        {tabs.map(item => <button key={item.key} type="button" aria-pressed={mainTab === item.key} className={mainTab === item.key ? 'is-active' : ''} onClick={() => onSelectTab(item.key)}>{item.label}{Boolean(item.count) && <span className="cc-tab-count">{item.count}</span>}</button>)}
      </nav>
    </div>
  );
}
