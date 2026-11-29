import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Bell, ClipboardList, Copy, Info, LayoutDashboard, LogOut, Plus, Settings, Table2, Users } from 'lucide-react';
import '../../classroom-compact.css';
import type { ClassInfo, ClassroomSummary, ClassroomTab } from './types';

interface ClassroomHeaderAndTabsProps {
  cls: ClassInfo;
  role: 'student' | 'teacher' | 'admin';
  activeTab: ClassroomTab;
  onSelectTab: (tab: ClassroomTab) => void;
  onBackToDirectory: () => void;
  onCopyCode?: () => void;
  allClasses?: ClassroomSummary[];
  onSwitchClass?: (classId: number) => void;
  onRequestLeave?: () => void;
  counts?: {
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
  const sharedTabs = [
    { key: 'quizzes', label: 'Bài tập và đề thi', icon: ClipboardList, count: (counts.openQuizzes ?? 0) + (counts.openHomework ?? 0) },
    { key: 'announcements', label: 'Bảng tin', icon: Bell },
    { key: 'grades', label: 'Bảng điểm', icon: Table2, count: role !== 'student' ? counts.appeals : undefined },
  ] as const;
  const tabs = role === 'student' ? sharedTabs : [
    { key: 'people', label: 'Danh sách học sinh', icon: Users },
    ...sharedTabs,
    { key: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  ] as const;
  return (
    <div className="cls-header-shell cc-header">
      <header className="cc-top">
        <button type="button" className="cc-icon" onClick={onBackToDirectory} title="Danh sách lớp" aria-label="Về danh sách lớp"><ArrowLeft size={17} /></button>
        <div className="cc-identity">
          <h1 title={`${cls.subject || 'Toán'} ${cls.name}`}>{cls.subject || 'Toán'} {cls.name}</h1>
          <span>{role === 'student' ? cls.teacher || 'Giáo viên bộ môn' : `${counts.members ?? cls.students ?? 0} học sinh`}</span>
        </div>
        <div className="cc-actions">
          {primaryAction && <button type="button" className="cls-btn cls-btn-primary cc-primary" onClick={primaryAction.onClick}><Plus size={15} /><span>{primaryAction.label}</span></button>}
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
              <Settings size={18} aria-hidden="true" />
            </button>

            {headerMenuOpen && (
              <div className="cls-dropdown-menu align-right" role="menu">
                {role !== 'student' && cls.code && onCopyCode && (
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
        {tabs.map(({ key, label, icon: Icon, ...item }) => (
          <button key={key} type="button" aria-pressed={mainTab === key} className={mainTab === key ? 'is-active' : ''}
            onClick={() => onSelectTab(key)}>
            <Icon size={17} aria-hidden="true" /><span>{label}</span>
            {'count' in item && Boolean(item.count) && <span className="cc-tab-count">{item.count}</span>}
          </button>
        ))}
      </nav>
    </div>
  );
}
