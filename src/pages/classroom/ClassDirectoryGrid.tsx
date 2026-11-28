import { AtlasPageKicker, AtlasFilterBoard } from '../../ui/AtlasWorkflows';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  KeyRound,
  Layers,
  LayoutGrid,
  List,
  Plus,
  Search,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { ErrorBox, fmtScore, Modal } from '../../ui/kit';
import {
  DirectoryFilterState,
  formatDeadlineShort,
  loadDirectoryState,
  saveDirectoryState,
} from './classroomState';
import type { ClassroomSummary } from './types';

interface ClassDirectoryGridProps {
  role: 'student' | 'teacher';
  classes: ClassroomSummary[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onOpenClass: (cls: ClassroomSummary) => void | Promise<void>;
  onJoinByCode?: (code: string) => Promise<void>;
  onCreateClass?: (name: string, grade: number) => Promise<void>;
}

const GRADE_THEME: Record<number, { tint: string; iconColor: string; label: string }> = {
  12: { tint: 'grade-tint-12', iconColor: '#2563EB', label: 'Khối 12' },
  11: { tint: 'grade-tint-11', iconColor: '#0284C7', label: 'Khối 11' },
  10: { tint: 'grade-tint-10', iconColor: '#4F46E5', label: 'Khối 10' },
};

export function ClassDirectoryGrid({
  role,
  classes,
  loading,
  error,
  onRetry,
  onOpenClass,
  onJoinByCode,
  onCreateClass,
}: ClassDirectoryGridProps) {
  const [filters, setFilters] = useState<DirectoryFilterState>(() =>
    loadDirectoryState('mine'),
  );
  const [openingId, setOpeningId] = useState<number | null>(null);

  // Student Join Modal
  const [showJoin, setShowJoin] = useState(false);
  const [joinTargetClass, setJoinTargetClass] = useState<ClassroomSummary | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [joinErr, setJoinErr] = useState<string | null>(null);
  const [busyModal, setBusyModal] = useState(false);

  // Teacher Create Class Modal
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newGrade, setNewGrade] = useState(12);
  const [createErr, setCreateErr] = useState<string | null>(null);

  useEffect(() => {
    saveDirectoryState(filters);
  }, [filters]);

  const updateFilter = <K extends keyof DirectoryFilterState>(key: K, val: DirectoryFilterState[K]) => {
    setFilters((prev) => ({ ...prev, [key]: val }));
  };

  // Học sinh ít lớp: không cần ô tìm kiếm/bộ lọc (và bỏ qua bộ lọc đã lưu để không ẩn nhầm lớp).
  const showToolbar = role !== 'student' || classes.length > 5;
  const filteredClasses = useMemo(() => {
    if (!showToolbar) return classes;
    const q = filters.search.trim().toLowerCase();
    return classes.filter((c) => {
      if (filters.statusFilter !== 'all') {
        const st = c.status ?? 'active';
        if (st !== filters.statusFilter) return false;
      }
      if (filters.gradeFilter !== 'all' && c.grade !== Number(filters.gradeFilter)) {
        return false;
      }
      if (q) {
        const hay = `${c.name} ${c.code ?? ''} ${c.teacher ?? ''} ${c.subject ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [classes, filters.gradeFilter, filters.search, filters.statusFilter, showToolbar]);

  const statusCounts = useMemo(() => {
    const active = classes.filter((c) => (c.status ?? 'active') === 'active').length;
    const ended = classes.filter((c) => c.status === 'ended').length;
    return { all: classes.length, active, ended };
  }, [classes]);

  const handleCardClick = async (cls: ClassroomSummary) => {
    if (role === 'student' && !cls.enrolled) {
      setJoinTargetClass(cls);
      setJoinErr(null);
      setShowJoin(true);
      return;
    }
    if (openingId !== null) return;
    setOpeningId(cls.id);
    try {
      await onOpenClass(cls);
    } finally {
      setOpeningId(null);
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onJoinByCode) return;
    const code = joinCode.trim().toUpperCase();
    if (!code) {
      setJoinErr('Vui lòng nhập mã lớp học.');
      return;
    }
    setBusyModal(true);
    setJoinErr(null);
    try {
      await onJoinByCode(code);
      setShowJoin(false);
      setJoinCode('');
    } catch (err: any) {
      setJoinErr(err.message || 'Mã lớp không hợp lệ hoặc không tìm thấy lớp.');
    } finally {
      setBusyModal(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateClass) return;
    if (!newName.trim()) {
      setCreateErr('Vui lòng nhập tên lớp.');
      return;
    }
    setBusyModal(true);
    setCreateErr(null);
    try {
      await onCreateClass(newName.trim(), newGrade);
      setShowCreate(false);
      setNewName('');
    } catch (err: any) {
      setCreateErr(err.message || 'Không thể tạo lớp học.');
    } finally {
      setBusyModal(false);
    }
  };

  const totalStudents = classes.reduce((s, c) => s + Number(c.students || 0), 0);
  const activeTasksCount =
    role === 'student'
      ? classes.reduce((s, c) => s + Number(c.pending_count || 0), 0)
      : classes.reduce((s, c) => s + Number(c.active_assignments || 0), 0);

  return (
    <div className="cls-scope cls-directory su-page atlas-domain atlas-classes">
      <header className="nx-header">
        <div className="nx-header-main">
          <AtlasPageKicker text="CLASSROOM / KHÔNG GIAN LỚP HỌC"/><h1>Lớp học của tôi</h1>
          <p className="nx-header-sub tabular-nums">
            {classes.length} lớp học
            {totalStudents > 0 ? ` · ${totalStudents} học sinh` : ''}
            {activeTasksCount > 0 ? ` · ${activeTasksCount} bài đang mở` : ''}
          </p>
        </div>

        <div className="nx-header-actions">
          {role === 'student' && onJoinByCode && (
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                setJoinTargetClass(null);
                setJoinErr(null);
                setShowJoin(true);
              }}
            >
              <KeyRound size={15} aria-hidden="true" /> Tham gia bằng mã
            </button>
          )}

          {role !== 'student' && onCreateClass && (
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                setCreateErr(null);
                setShowCreate(true);
              }}
            >
              <Plus size={15} aria-hidden="true" /> Tạo lớp mới
            </button>
          )}
        </div>
      </header>

      {showToolbar && !loading && !error && <AtlasFilterBoard label="Trạng thái lớp" items={[{key:'all',label:'Tất cả lớp',count:statusCounts.all,hint:'Danh sách lớp'},{key:'active',label:'Đang hoạt động',count:statusCounts.active,hint:'Lớp hiện hành'},{key:'ended',label:'Đã kết thúc',count:statusCounts.ended,hint:'Lưu trữ'}]} active={filters.statusFilter} onSelect={v=>updateFilter('statusFilter',v as DirectoryFilterState['statusFilter'])}/>}
      {showToolbar && (
        <div className="nx-filter-bar" role="search" aria-label="Lọc lớp học">
          <label className="nx-search-wrap">
            <Search size={14} aria-hidden="true" />
            <input
              type="text"
              aria-label="Tìm lớp học theo tên hoặc mã"
              placeholder="Tìm tên lớp, mã lớp…"
              value={filters.search}
              onChange={(e) => updateFilter('search', e.target.value)}
            />
            {filters.search && (
              <button
                type="button"
                className="nx-search-clear"
                onClick={() => updateFilter('search', '')}
                aria-label="Xóa từ khóa tìm kiếm"
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </label>

          <select
            aria-label="Trạng thái lớp"
            className="nx-select"
            value={filters.statusFilter}
            onChange={(e) => updateFilter('statusFilter', e.target.value as DirectoryFilterState['statusFilter'])}
          >
            <option value="all">Tất cả ({statusCounts.all})</option>
            <option value="active">Đang học ({statusCounts.active})</option>
            <option value="ended">Đã kết thúc ({statusCounts.ended})</option>
          </select>

          <select
            aria-label="Lọc theo khối lớp"
            className="nx-select"
            value={filters.gradeFilter}
            onChange={(e) => updateFilter('gradeFilter', e.target.value as DirectoryFilterState['gradeFilter'])}
          >
            <option value="all">Mọi khối</option>
            <option value="12">Khối 12</option>
            <option value="11">Khối 11</option>
            <option value="10">Khối 10</option>
          </select>

          {(filters.search.trim() || filters.statusFilter !== 'all' || filters.gradeFilter !== 'all') && (
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => setFilters((p) => ({ ...p, search: '', statusFilter: 'all', gradeFilter: 'all' }))}
            >
              <X size={13} aria-hidden="true" /> Xóa lọc
            </button>
          )}

          {role !== 'student' && (
            <div className="ex-view-toggle" role="group" aria-label="Kiểu hiển thị" style={{ marginLeft: 'auto' }}>
              <button
                type="button"
                className={filters.viewMode === 'grid' ? 'on' : ''}
                onClick={() => updateFilter('viewMode', 'grid')}
                title="Dạng thẻ lớp học"
                aria-label="Hiển thị dạng thẻ"
              >
                <LayoutGrid size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={filters.viewMode === 'table' ? 'on' : ''}
                onClick={() => updateFilter('viewMode', 'table')}
                title="Dạng bảng"
                aria-label="Hiển thị dạng bảng"
              >
                <List size={15} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <div className="cls-card-grid" aria-label="Đang tải danh sách lớp">
          {[1, 2, 3].map((n) => (
            <div key={n} className="cls-class-card is-skeleton">
              <div className="cls-skel-line w-40" />
              <div className="cls-skel-line w-70" />
              <div className="cls-skel-line w-55" />
              <div className="cls-skel-bar" />
              <div className="cls-skel-line w-100" />
            </div>
          ))}
        </div>
      )}

      {!loading && error && <ErrorBox error={error} onRetry={onRetry} />}

      {/* Empty State */}
      {!loading && !error && filteredClasses.length === 0 && (
        <div className="cls-empty-card">
          <div className="cls-empty-icon">
            <BookOpen size={24} />
          </div>
          <h2>
            {classes.length > 0 ? 'Không tìm thấy lớp học phù hợp' : 'Chưa có lớp học nào'}
          </h2>
          <p>
            {classes.length > 0
              ? 'Hãy thử xóa từ khóa tìm kiếm hoặc chuyển sang bộ lọc tất cả lớp.'
              : role === 'student'
              ? 'Nhập mã lớp do giáo viên cung cấp để tham gia vào lớp học của bạn.'
              : 'Tạo lớp học đầu tiên để bắt đầu xây dựng học phần và giao bài tập.'}
          </p>
          <div className="cls-empty-actions">
            {classes.length > 0 && (
              <button
                type="button"
                className="cls-btn cls-btn-ghost"
                onClick={() =>
                  setFilters((p) => ({ ...p, search: '', statusFilter: 'all', gradeFilter: 'all' }))
                }
              >
                Xóa bộ lọc
              </button>
            )}
            {role === 'student' && onJoinByCode && (
              <button type="button" className="cls-btn cls-btn-primary" onClick={() => setShowJoin(true)}>
                <KeyRound size={16} /> Tham gia bằng mã
              </button>
            )}
            {role !== 'student' && onCreateClass && (
              <button type="button" className="cls-btn cls-btn-primary" onClick={() => setShowCreate(true)}>
                <Plus size={16} /> Tạo lớp mới
              </button>
            )}
          </div>
        </div>
      )}

      {role === 'student' && !loading && !error && filteredClasses.length > 0 && (
        <div className="sc-grid">
          {filteredClasses.map((c) => (
            <StudentClassCard key={c.id} c={c} busy={openingId === c.id} onOpen={() => handleCardClick(c)} />
          ))}
        </div>
      )}

      {/* Class Cards Grid (giáo viên / quản lý) */}
      {!loading && !error && filteredClasses.length > 0 && (role as string) !== 'student' && filters.viewMode === 'grid' && (
        <div className="cls-card-grid">
          {filteredClasses.map((c) => {
            const theme = GRADE_THEME[c.grade] ?? GRADE_THEME[12];
            const isEnded = c.status === 'ended';
            const dl = c.next_deadline ? formatDeadlineShort(c.next_deadline) : null;
            const progressPct =
              role === 'student'
                ? c.progressPct ?? 0
                : c.total_assignments
                ? Math.round(((c.completed_assignments ?? 0) / c.total_assignments) * 100)
                : 0;
            const pendingCount = role === 'student' ? c.pending_count ?? 0 : c.active_assignments ?? 0;

            return (
              <button
                key={c.id}
                type="button"
                className={`cls-class-card ${c.enrolled ? 'is-enrolled' : ''} ${openingId === c.id ? 'is-busy' : ''}`}
                onClick={() => handleCardClick(c)}
              >
                {/* Top: Subject Pastel Icon + Status */}
                <div className="cls-class-card-top">
                  <div className={`cls-subject-tile ${theme.tint}`} aria-hidden="true">
                    <BookOpen size={20} style={{ color: theme.iconColor }} />
                  </div>
                  <div className="cls-class-card-top-meta">
                    <span className="cls-grade-text">
                      {theme.label} · {c.academicYear || '2026–2027'}
                    </span>
                    {c.enrolled && (
                      <span className="cls-status-tag is-primary">
                        <UserCheck size={12} /> Lớp đang học
                      </span>
                    )}
                    {!c.enrolled && isEnded && (
                      <span className="cls-status-tag is-muted">Đã kết thúc</span>
                    )}
                  </div>
                </div>

                {/* Class Title & Teacher */}
                <div className="cls-class-card-heading">
                  <h2 className="cls-class-card-title">
                    {c.subject || 'Toán học'} {c.name}
                  </h2>
                  <p className="cls-class-card-teacher">
                    Giáo viên: <span>{c.teacher || 'Bộ môn Toán'}</span>
                  </p>
                </div>

                {/* Clean Stats Line */}
                <div className="cls-class-card-stats">
                  <span>
                    <Users size={14} /> {c.students} học sinh
                  </span>
                  <span className="cls-dot" aria-hidden="true">·</span>
                  <span>
                    <Layers size={14} /> {c.module_count ?? 0} học phần
                  </span>
                  {role !== 'student' && c.code && (
                    <>
                      <span className="cls-dot" aria-hidden="true">·</span>
                      <span className="cls-code-inline">{c.code}</span>
                    </>
                  )}
                </div>

                {/* Học sinh: chỉ một nhãn nhỏ khi có bài cần làm (cả thẻ đã bấm được để vào lớp) */}
                {role === 'student' ? (
                  pendingCount > 0 || openingId === c.id || !c.enrolled ? (
                    <div className="cls-class-card-deadline">
                      {openingId === c.id ? (
                        <span className="is-muted">Đang mở lớp…</span>
                      ) : !c.enrolled ? (
                        <span className="is-active"><KeyRound size={14} /> Tham gia bằng mã</span>
                      ) : (
                        <span className={dl?.urgent ? 'is-urgent' : 'is-active'}>
                          <Clock size={14} />
                          {pendingCount} bài cần làm{dl ? ` · ${dl.label}` : ''}
                        </span>
                      )}
                    </div>
                  ) : null
                ) : (
                  <>
                {/* Progress Bar */}
                  <div className="cls-class-card-progress">
                  <div className="cls-progress-label">
                    <span>Tiến độ bài giao</span>
                    <strong className="tabular-nums">{progressPct}%</strong>
                  </div>
                  <div className="cls-progress-track">
                    <div
                      className="cls-progress-fill"
                      style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }}
                    />
                  </div>
                  </div>

                  {/* Pending / Nearest Deadline */}
                  <div className="cls-class-card-deadline">
                  {pendingCount > 0 ? (
                    <span className={dl?.urgent ? 'is-urgent' : 'is-active'}>
                      <Clock size={14} />
                      {pendingCount} bài đang mở
                      {dl ? ` · ${dl.label}` : ''}
                    </span>
                  ) : c.avg_score !== null && c.avg_score !== undefined ? (
                    <span className="is-good">
                      <Sparkles size={14} />
                      Điểm TB lớp: {fmtScore(c.avg_score)} đ
                    </span>
                  ) : (
                    <span className="is-muted">
                      {dl ? (
                        <>
                          <Calendar size={14} /> {dl.label}
                        </>
                      ) : (
                        <>
                          <CheckCircle2 size={14} /> Không có bài sắp đến hạn
                        </>
                      )}
                    </span>
                  )}
                  </div>

                  </>
                )}

                {/* Chân thẻ "Vào lớp học" chỉ còn cho giáo viên/quản lý */}
                {role !== 'student' && (
                <div className="cls-class-card-cta">
                  <span>
                    {openingId === c.id ? 'Đang mở lớp…' : 'Vào lớp học'}
                  </span>
                  <ArrowRight size={16} />
                </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Teacher Optional Table View */}
      {!loading && !error && filteredClasses.length > 0 && role !== 'student' && filters.viewMode === 'table' && (
        <div className="cls-table-surface">
          <table className="cls-table">
            <thead>
              <tr>
                <th>Lớp học</th>
                <th>Khối</th>
                <th>Sĩ số</th>
                <th>Học phần</th>
                <th>Mã tham gia</th>
                <th>Đang mở</th>
                <th className="text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filteredClasses.map((c) => (
                <tr key={c.id} className="cls-table-row-click" onClick={() => handleCardClick(c)}>
                  <td>
                    <div className="cls-table-primary">
                      {c.subject || 'Toán học'} {c.name}
                    </div>
                    <div className="cls-table-sub">{c.teacher || 'Chưa phân công'} · {c.academicYear || '2026–2027'}</div>
                  </td>
                  <td>Khối {c.grade}</td>
                  <td className="tabular-nums">{c.students} HS</td>
                  <td className="tabular-nums">{c.module_count ?? 0}</td>
                  <td>
                    <code className="cls-code-chip">{c.code}</code>
                  </td>
                  <td>
                    {(c.active_assignments ?? 0) > 0 ? (
                      <span className="cls-status-tag is-good">{c.active_assignments} bài mở</span>
                    ) : (
                      <span className="cls-muted-text">{c.total_assignments ?? 0} bài</span>
                    )}
                  </td>
                  <td className="text-right">
                    <span className="cls-inline-link">
                      Vào lớp học <ArrowRight size={14} />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Student Join by Code Modal */}
      {showJoin && (
        <Modal
          title={joinTargetClass ? `Tham gia lớp ${joinTargetClass.subject || 'Toán học'} ${joinTargetClass.name}` : 'Tham gia lớp bằng mã'}
          onClose={() => {
            setShowJoin(false);
            setJoinTargetClass(null);
          }}
          width={440}
        >
          <form onSubmit={handleJoinSubmit} className="stack" style={{ gap: 16 }}>
            {joinErr && <div className="cls-alert is-bad">{joinErr}</div>}
            <p className="cls-modal-desc">
              {joinTargetClass
                ? `Lớp ${joinTargetClass.name} yêu cầu mã tham gia từ giáo viên (${joinTargetClass.teacher || 'Bộ môn Toán'}).`
                : <>Nhập mã lớp gồm 6–10 ký tự do giáo viên bộ môn cung cấp (ví dụ: <strong>12A1-8842</strong>).</>}
            </p>
            <label className="field">
              <span>Mã tham gia lớp</span>
              <input
                className="input"
                placeholder="VD: 12A1-8842"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                autoFocus
                required
              />
            </label>
            <div className="row end" style={{ gap: 8 }}>
              <button type="button" className="cls-btn cls-btn-ghost" onClick={() => setShowJoin(false)} disabled={busyModal}>
                Hủy
              </button>
              <button type="submit" className="cls-btn cls-btn-primary" disabled={busyModal}>
                {busyModal ? 'Đang kiểm tra…' : 'Tham gia lớp'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Teacher Create Class Modal */}
      {showCreate && (
        <Modal title="Tạo lớp học mới" onClose={() => setShowCreate(false)} width={440}>
          <form onSubmit={handleCreateSubmit} className="stack" style={{ gap: 16 }}>
            {createErr && <div className="cls-alert is-bad">{createErr}</div>}
            <label className="field">
              <span>Tên lớp</span>
              <input
                className="input"
                placeholder="VD: 12A1, 11B2, 10C3…"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                autoFocus
                required
              />
            </label>
            <label className="field">
              <span>Khối lớp</span>
              <select className="select" value={newGrade} onChange={(e) => setNewGrade(Number(e.target.value))}>
                <option value={10}>Khối 10</option>
                <option value={11}>Khối 11</option>
                <option value={12}>Khối 12</option>
              </select>
            </label>
            <p className="cls-modal-desc">
              Hệ thống tự động tạo mã tham gia riêng để học sinh nhập mã vào lớp.
            </p>
            <div className="row end" style={{ gap: 8 }}>
              <button type="button" className="cls-btn cls-btn-ghost" onClick={() => setShowCreate(false)} disabled={busyModal}>
                Hủy
              </button>
              <button type="submit" className="cls-btn cls-btn-primary" disabled={busyModal}>
                {busyModal ? 'Đang tạo…' : 'Tạo lớp ngay'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}


// ===================== Học sinh: thẻ lớp Compact Premium =====================
function StudentClassCard({ c, busy, onOpen }: { c: ClassroomSummary; busy: boolean; onOpen: () => void }) {
  const pending = c.pending_count ?? 0;
  const next = c.nextUrgent ?? null;
  const dl = next ? formatDeadlineShort(next.closeAt) : c.next_deadline ? formatDeadlineShort(c.next_deadline) : null;
  const total = c.totalTasks ?? c.total_assignments ?? 0;
  const done = c.doneTasks ?? c.done_count ?? 0;
  const pct = Math.max(0, Math.min(100, Math.round(c.progressPct ?? (total ? (done / total) * 100 : 0))));

  return (
    <button
      type="button"
      className={`sc2-card ${busy ? 'is-busy' : ''}`}
      onClick={onOpen}
      aria-label={`Vào lớp ${c.name}`}
    >
      <div className="sc2-top">
        <span className="sc2-kicker">
          {c.subject || 'Toán học'} · Khối {c.grade}
        </span>
        {!c.enrolled ? (
          <span className="sc2-state is-need-code">
            <KeyRound size={12} aria-hidden="true" /> Cần mã lớp
          </span>
        ) : pending > 0 ? (
          <span className={`sc2-state ${dl?.urgent ? 'is-urgent' : 'is-warn'}`}>
            {pending} bài cần làm
          </span>
        ) : (
          <span className="sc2-state is-done">
            <CheckCircle2 size={12} aria-hidden="true" /> Đã xong
          </span>
        )}
      </div>

      <div className="sc2-heading">
        <h2 className="sc2-name">Lớp {c.name}</h2>
        <span className="sc2-teacher">{c.teacher || 'Tổ Toán'}</span>
      </div>

      <div className="sc2-progress">
        <div className="sc2-progress-row">
          <span className="sc2-progress-label">
            {total ? `Hoàn thành ${done}/${total} việc` : 'Chưa có bài giao'}
          </span>
          {total > 0 && <strong className="tabular-nums">{pct}%</strong>}
        </div>
        <div className="su-bar" aria-hidden="true">
          <span style={{ width: `${pct}%` }} />
        </div>
        {busy ? (
          <div className="sc2-deadline">Đang mở lớp…</div>
        ) : pending > 0 ? (
          <div className={`sc2-deadline ${dl?.urgent ? 'is-urgent' : ''}`}>
            <Clock size={12} aria-hidden="true" />
            <span>
              {next ? next.title : `${pending} bài cần làm`}
              {dl ? ` · ${dl.label}` : ''}
            </span>
          </div>
        ) : null}
      </div>

      <div className="sc2-foot">
        <span className="tabular-nums">
          <Users size={13} aria-hidden="true" /> {c.students} học sinh
        </span>
        <span className="sc2-dot" aria-hidden="true">·</span>
        <span className="tabular-nums">
          <Layers size={13} aria-hidden="true" /> {c.module_count ?? 0} học phần
        </span>
        <span className="sc2-go">
          Vào lớp <ArrowRight size={14} aria-hidden="true" />
        </span>
      </div>
    </button>
  );
}

