import { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Download,
  ExternalLink,
  FileText,
  Folder,
  FolderPlus,
  LayoutGrid,
  List,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import { del, download, get, post, put } from '../../api';
import { CATEGORY_SHORT, EXAM_CATEGORIES } from '../../../shared/examCategory.mjs';
import { TERM_LABEL } from '../../../shared/examMeta.mjs';
import { ErrorBox, fmtScore, go, Loading, scoreColor, useApp, useAsync, useRoute } from '../../ui/kit';
import { AssignExamDrawer } from '../../ui/AssignExamDrawer';
import { matchesViSearch } from '../../utils/vietnameseSearch';

type ExamRow = {
  id: number;
  title: string;
  durationMin: number;
  createdAt: number;
  author: string;
  isSystem?: boolean;
  mine: boolean;
  canEdit?: boolean;
  visibility: string;
  category: string;
  official: boolean;
  version: number;
  locked: boolean;
  status: 'ready' | 'printed' | 'used';
  schoolYear: string;
  grade: number | null;
  term: string;
  session: string | null;
  source: string | null;
  examDate: string | null;
  tags: string[];
  folderIds: number[];
  classes: string[];
  avgScore: number | null;
  submissions: number;
  questionCount: number;
  variantCount: number;
  uses: number;
};
type FolderRow = { id: number; name: string; n: number; parent_id?: number | null };
type TeacherViewMode = 'list' | 'grid';

const TEACHER_VIEW_STORAGE_KEY = 'smartexam_teacher_exams_view';
const CAT_TONE: Record<string, string> = { 'on-tap': 'green', 'kiem-tra': 'teal', 'giua-ky': 'sky', 'cuoi-ky': 'violet', thpt: 'rose' };
const CAT_LABEL = Object.fromEntries(EXAM_CATEGORIES.map((c) => [c.code, c.label]));
const STATUS_LABEL = { ready: 'Sẵn sàng', printed: 'Đã in · khóa', used: 'Đang dùng · khóa' };

function readTeacherView(): TeacherViewMode {
  try {
    const v = localStorage.getItem(TEACHER_VIEW_STORAGE_KEY);
    return v === 'grid' || v === 'list' ? v : 'list';
  } catch {
    return 'list';
  }
}

/** Kho đề: bố cục toàn chiều ngang, thanh bộ lọc ngang gọn, bảng danh sách 1 dòng + menu thao tác '...'. */
export function ExamLibrary() {
  const { user, toast } = useApp();
  const isAdmin = user.role === 'admin';
  const { query } = useRoute();
  const requestedClass = query.get('classId');
  const defaultClassId = requestedClass && /^\d+$/.test(requestedClass) ? Number(requestedClass) : null;
  const suffix = defaultClassId ? `?classId=${defaultClassId}` : '';
  const editSuffix = defaultClassId ? `&classId=${defaultClassId}` : '';

  const { data, error, loading, reload } = useAsync(() => get<{ exams: ExamRow[] }>('/api/exams'), []);
  const [trashOpen, setTrashOpen] = useState(false);
  const trash = useAsync(() => trashOpen ? get<{ exams: { id: number; title: string; trashed_at: number }[] }>('/api/teacher/exam-trash') : Promise.resolve({ exams: [] }), [trashOpen]);
  const folders = useAsync(() => get<{ folders: FolderRow[] }>('/api/exam-folders'), []);

  const [scope, setScope] = useState<'all' | 'mine' | 'official' | 'shared'>('all');
  const [year, setYear] = useState('');
  const [grade, setGrade] = useState('');
  const [category, setCategory] = useState('');
  const [folderId, setFolderId] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | 'ready' | 'locked'>('all');
  const [sort, setSort] = useState<'new' | 'date' | 'used'>('new');
  const [viewMode, setViewMode] = useState<TeacherViewMode>(readTeacherView);
  const [filterOpen, setFilterOpen] = useState(false);
  const [assignTarget, setAssignTarget] = useState<ExamRow | null>(null);
  const [actionMenu, setActionMenu] = useState<number | null>(null);
  const [officialBusy, setOfficialBusy] = useState(false);
  const [cloningId, setCloningId] = useState<number | null>(null);

  const changeViewMode = (next: TeacherViewMode) => {
    setViewMode(next);
    setActionMenu(null);
    try {
      localStorage.setItem(TEACHER_VIEW_STORAGE_KEY, next);
    } catch {}
  };

  useEffect(() => {
    if (actionMenu === null && !filterOpen) return;
    const onPointerDown = (ev: MouseEvent) => {
      const el = ev.target as HTMLElement | null;
      if (actionMenu !== null && !el?.closest('.nx-menu-anchor')) setActionMenu(null);
      if (filterOpen && !el?.closest('.nx-filter-anchor')) setFilterOpen(false);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setActionMenu(null);
        setFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [actionMenu, filterOpen]);

  const all = data?.exams ?? [];
  const years = useMemo(
    () => Array.from(new Set(all.map((e) => e.schoolYear).filter(Boolean))).sort((a, b) => b.localeCompare(a)),
    [all],
  );

  const counts = useMemo(
    () => ({
      all: all.length,
      mine: all.filter((e) => e.mine).length,
      official: all.filter((e) => e.official).length,
      shared: all.filter((e) => e.visibility === 'school' && !e.official).length,
    }),
    [all],
  );

  const shown = useMemo(() => {
    const q = search.trim();
    const selFolderNum = folderId ? Number(folderId) : null;
    const selGradeNum = grade ? Number(grade) : null;

    let list = all.filter((e) => {
      if (scope === 'mine' && !e.mine) return false;
      if (scope === 'official' && !e.official) return false;
      if (scope === 'shared' && !(e.visibility === 'school' && !e.official)) return false;
      if (selFolderNum && !e.folderIds.includes(selFolderNum)) return false;
      if (year && e.schoolYear !== year) return false;
      if (selGradeNum !== null && (e.grade ?? 0) !== selGradeNum) return false;
      if (category && e.category !== category) return false;
      if (status === 'ready' && e.locked) return false;
      if (status === 'locked' && !e.locked) return false;
      if (q && !matchesViSearch(`${e.title} ${e.author} ${e.source ?? ''} ${e.session ?? ''} ${e.tags.join(' ')}`, q)) return false;
      return true;
    });
    list = [...list].sort((a, b) =>
      sort === 'used'
        ? b.submissions - a.submissions || b.uses - a.uses
        : sort === 'date'
        ? String(b.examDate ?? '').localeCompare(String(a.examDate ?? '')) || b.createdAt - a.createdAt
        : b.createdAt - a.createdAt,
    );
    return list;
  }, [all, scope, year, grade, category, folderId, status, sort, search]);

  const extraFilterCount =
    (category ? 1 : 0) +
    (year ? 1 : 0) +
    (status !== 'all' ? 1 : 0) +
    (folderId ? 1 : 0) +
    (scope === 'official' || scope === 'shared' ? 1 : 0) +
    (sort !== 'new' ? 1 : 0);
  const hasFilters = Boolean(scope !== 'all' || year || grade || category || folderId || status !== 'all' || search.trim() || sort !== 'new');
  const clearFilters = () => {
    setScope('all');
    setYear('');
    setGrade('');
    setCategory('');
    setFolderId('');
    setStatus('all');
    setSort('new');
    setSearch('');
  };

  const rawFolders = folders.data?.folders ?? [];
  const folderPath = (folder: FolderRow) => {
    const parts = [folder.name], seen = new Set([folder.id]);
    let parent = rawFolders.find(f => f.id === folder.parent_id);
    while (parent && !seen.has(parent.id)) { parts.unshift(parent.name); seen.add(parent.id); const parentId = parent.parent_id; parent = rawFolders.find(f => f.id === parentId); }
    return parts.join(' / ');
  };
  const folderList = rawFolders.map(f => ({ ...f, label: folderPath(f) })).sort((a, b) => a.label.localeCompare(b.label, 'vi'));
  const activeFolder = folderId ? folderList.find((f) => String(f.id) === folderId) ?? null : null;

  const newFolder = async (parentId: number | null = null) => {
    const name = window.prompt('Tên thư mục mới (vd "Ôn thi HK2 – 12A1"):', '');
    if (!name?.trim()) return;
    try {
      const r = await post<{ id: number }>('/api/exam-folders', { name, parentId });
      await folders.reload();
      setFolderId(String(r.id));
      toast(`Đã tạo thư mục "${name.trim()}".`);
    } catch (e: any) {
      toast(e.message);
    }
  };
  const renameFolder = async (f: FolderRow) => {
    const name = window.prompt('Đổi tên thư mục:', f.name);
    if (!name?.trim() || name === f.name) return;
    try {
      await put(`/api/exam-folders/${f.id}`, { name });
      await folders.reload();
      toast('Đã đổi tên thư mục.');
    } catch (e: any) {
      toast(e.message);
    }
  };
  const removeFolder = async (f: FolderRow) => {
    if (!window.confirm(`Xóa thư mục "${f.name}"? Đề trong thư mục không bị xóa.`)) return;
    try {
      await del(`/api/exam-folders/${f.id}`);
      if (folderId === String(f.id)) setFolderId('');
      await folders.reload();
      toast('Đã xóa thư mục.');
    } catch (e: any) {
      toast(e.message);
    }
  };
  const toggleInFolder = async (exam: ExamRow, targetFolderId: number) => {
    const add = !exam.folderIds.includes(targetFolderId);
    try {
      await post(`/api/exam-folders/${targetFolderId}/items`, { examId: exam.id, add });
      await Promise.all([reload(), folders.reload()]);
      toast(add ? 'Đã thêm đề vào thư mục.' : 'Đã gỡ đề khỏi thư mục.');
    } catch (e: any) {
      toast(e.message);
    }
  };

  const cloneExam = async (exam: ExamRow) => {
    if (cloningId) return;
    setCloningId(exam.id);
    setActionMenu(null);
    try {
      const res = await post<{ id: number }>(`/api/exams/${exam.id}/clone`, {
        title: `${exam.title} (Bản sao)`,
      });
      toast(`Đã nhân bản đề #${res.id}.`);
      reload();
    } catch (e: any) {
      toast(e.message || 'Không nhân bản được đề thi.');
    } finally {
      setCloningId(null);
    }
  };

  const trashExam = async (e: ExamRow) => {
    if (!window.confirm(`Chuyển "${e.title}" vào thùng rác? Có thể khôi phục sau.`)) return;
    setActionMenu(null);
    try {
      await post(`/api/exams/${e.id}/trash`, {});
      await Promise.all([reload(), folders.reload(), trash.reload()]);
      toast('Đã chuyển đề vào thùng rác.');
    } catch (err: any) { toast(err.message); }
  };
  const restoreExam = async (id: number) => {
    try {
      await post(`/api/exams/${id}/restore`, {});
      await Promise.all([reload(), folders.reload(), trash.reload()]);
      toast('Đã khôi phục đề.');
    } catch (err: any) { toast(err.message); }
  };

  const renderMoreMenu = (e: ExamRow) => (
    <div className="nx-menu-anchor">
      <button
        type="button"
        className="nx-more-btn"
        onClick={() => setActionMenu(actionMenu === e.id ? null : e.id)}
        aria-label={`Thao tác khác cho ${e.title}`}
        title="Thao tác khác"
        aria-expanded={actionMenu === e.id}
      >
        <MoreHorizontal size={15} aria-hidden="true" />
      </button>
      {actionMenu === e.id && (
        <div className="nx-more-menu" role="menu">
          <a role="menuitem" className="nx-more-item" href={`#/de-thi/${e.id}${suffix}`} onClick={() => setActionMenu(null)}>
            <ExternalLink size={14} aria-hidden="true" /> Xem chi tiết đề
          </a>
          {(e.canEdit || e.mine) && (
            <a role="menuitem" className="nx-more-item" href={`#/ra-de?examId=${e.id}${editSuffix}`} onClick={() => setActionMenu(null)}>
              <Pencil size={14} aria-hidden="true" /> Sửa trong Xưởng A4
            </a>
          )}
          <a role="menuitem" className="nx-more-item" href={`#/dao-de?examId=${e.id}${editSuffix}`} onClick={() => setActionMenu(null)}>
            <Shuffle size={14} aria-hidden="true" /> Đảo mã đề &amp; In A4
          </a>
          <button type="button" role="menuitem" className="nx-more-item" disabled={cloningId === e.id} onClick={() => cloneExam(e)}>
            <Copy size={14} aria-hidden="true" /> {cloningId === e.id ? 'Đang nhân bản…' : 'Nhân bản đề'}
          </button>
          <div className="nx-more-divider" />
          <button
            type="button"
            role="menuitem"
            className="nx-more-item"
            onClick={() => {
              setActionMenu(null);
              download(`/api/exams/${e.id}/docx?edition=student`, `de-thi-${e.id}.docx`).catch((err) => toast(err.message));
            }}
          >
            <FileText size={14} aria-hidden="true" /> Tải Word phát học sinh
          </button>
          <button
            type="button"
            role="menuitem"
            className="nx-more-item"
            onClick={() => {
              setActionMenu(null);
              download(`/api/exams/${e.id}/pdf?edition=student`, `de-thi-${e.id}.pdf`).catch((err) => toast(err.message));
            }}
          >
            <Download size={14} aria-hidden="true" /> Tải PDF phát học sinh
          </button>
          {e.mine && !e.locked && !e.official && e.visibility === 'private' && (
            <button type="button" role="menuitem" className="nx-more-item" onClick={() => trashExam(e)}><Trash2 size={14} /> Chuyển vào thùng rác</button>
          )}
          <div className="nx-more-divider" />
          <div style={{ padding: '4px 10px', fontSize: 11, fontWeight: 700, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Thư mục
          </div>
          {folderList.length === 0 ? (
            <div style={{ padding: '4px 10px', fontSize: 12, color: 'var(--ink-3)' }}>Chưa có thư mục</div>
          ) : (
            folderList.map((f) => (
              <label key={f.id} className="nx-more-item" style={{ cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={e.folderIds.includes(f.id)}
                  onChange={() => toggleInFolder(e, f.id)}
                />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.label}</span>
              </label>
            ))
          )}
          <button
            type="button"
            role="menuitem"
            className="nx-more-item"
            onClick={() => {
              setActionMenu(null);
              newFolder();
            }}
          >
            <FolderPlus size={14} aria-hidden="true" /> Tạo thư mục mới
          </button>
        </div>
      )}
    </div>
  );

  // Quick 1-click segmented tab state
  const activeQuickTab =
    scope === 'official' && !grade
      ? 'official'
      : scope === 'mine' && !grade
      ? 'mine'
      : grade === '12'
      ? '12'
      : grade === '11'
      ? '11'
      : grade === '10'
      ? '10'
      : 'all';

  return (
    <div className="su-page kl-page" style={{ gap: 18 }}>
      <header className="nx-header">
        <div className="nx-header-main">
          <h1>{isAdmin ? 'Đề thi có sẵn' : 'Kho đề & Ra bài'}</h1>
          <a className="btn sm" href="#/tai-san">Kho tài sản</a>
          <a className="btn sm" href="#/ky-thi">Kỳ thi chung</a>
          <p className="nx-header-sub tabular-nums">
            {isAdmin
              ? `${counts.all} đề trong hệ thống · ${counts.official} đề chính thức mở cho giáo viên & học sinh`
              : `${counts.official} đề có sẵn để tham khảo & giao lớp · ${counts.mine} đề của bạn`}
          </p>
        </div>
        <div className="nx-header-actions">
          {isAdmin && (
            <button
              type="button"
              className="btn sm"
              disabled={officialBusy}
              title="Tự ghép đề 22 câu chuẩn THPT 2025 từ câu đã duyệt"
              onClick={async () => {
                setOfficialBusy(true);
                try {
                  const r = await post<{ id: number; title: string }>('/api/exams/official', {});
                  toast(`Đã tạo "${r.title}".`);
                  go(`/de-thi/${r.id}${suffix}`);
                } catch (e: any) {
                  toast(e.message);
                } finally {
                  setOfficialBusy(false);
                }
              }}
            >
              {officialBusy ? 'Đang ghép…' : 'Ghép chuẩn Bộ'}
            </button>
          )}
          <button className="btn sm" type="button" aria-expanded={trashOpen} onClick={() => setTrashOpen(v => !v)}><Trash2 size={14} /> Thùng rác</button>
          <a className="btn primary" href={`#/ra-de${suffix}`}>
            <Plus size={15} aria-hidden="true" /> {isAdmin ? 'Soạn đề có sẵn' : 'Tạo đề thi'}
          </a>
        </div>
      </header>

      {trashOpen && <section className="card stack">
        <div className="row between"><h2>Thùng rác đề cá nhân</h2><button className="btn ghost sm" onClick={() => setTrashOpen(false)}>Đóng</button></div>
        {trash.loading ? <Loading /> : trash.error ? <ErrorBox error={trash.error} onRetry={trash.reload} /> : !(trash.data?.exams.length) ? <p className="muted">Thùng rác trống.</p> : trash.data.exams.map(e =>
          <div className="row between wrap" key={e.id}><span>{e.title}</span><button className="btn sm" onClick={() => restoreExam(e.id)}>Khôi phục</button></div>)}
        <small className="muted">Chỉ đề riêng chưa sử dụng được đưa vào thùng rác. Đề đã giao, đã in và đề hệ thống luôn được bảo toàn.</small>
      </section>}
      {loading ? (
        <Loading text="Đang mở kho đề…" />
      ) : error ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : (
        <section className="kl-full-main" aria-label="Danh sách đề thi">
          {/* STRICT MAX-3-CONTROLS TOOLBAR: Search + Quick Tabs + Filter Popover */}
          <div className="nx-toolbar" role="search" aria-label="Lọc đề thi">
            <label className="nx-search-wrap">
              <Search size={14} aria-hidden="true" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên đề…"
                aria-label="Tìm đề thi"
              />
              {search && (
                <button type="button" className="nx-search-clear" onClick={() => setSearch('')} aria-label="Xóa tìm kiếm">
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </label>

            <div className="nx-seg" role="tablist" aria-label="Lọc nhanh">
              {[
                { key: 'all', label: `Tất cả (${counts.all})`, onClick: () => { setScope('all'); setGrade(''); } },
                { key: 'official', label: `Có sẵn (${counts.official})`, onClick: () => { setScope('official'); setGrade(''); } },
                ...(!isAdmin ? [{ key: 'mine', label: `Của tôi (${counts.mine})`, onClick: () => { setScope('mine'); setGrade(''); } }] : []),
                { key: '12', label: 'Lớp 12', onClick: () => { setScope('all'); setGrade('12'); } },
                { key: '11', label: 'Lớp 11', onClick: () => { setScope('all'); setGrade('11'); } },
                { key: '10', label: 'Lớp 10', onClick: () => { setScope('all'); setGrade('10'); } },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={activeQuickTab === t.key}
                  className={activeQuickTab === t.key ? 'is-active' : ''}
                  onClick={t.onClick}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
              <div className="ex-view-toggle" role="group" aria-label="Kiểu hiển thị">
                <button type="button" className={viewMode === 'list' ? 'on' : ''} onClick={() => changeViewMode('list')} title="Bảng dữ liệu" aria-label="Bảng dữ liệu">
                  <List size={14} aria-hidden="true" />
                </button>
                <button type="button" className={viewMode === 'grid' ? 'on' : ''} onClick={() => changeViewMode('grid')} title="Lưới Bento" aria-label="Lưới Bento">
                  <LayoutGrid size={14} aria-hidden="true" />
                </button>
              </div>

              <div className="nx-filter-anchor">
                <button
                  type="button"
                  className={`nx-filter-btn ${extraFilterCount > 0 ? 'has-active' : ''}`}
                  aria-expanded={filterOpen}
                  onClick={() => setFilterOpen((v) => !v)}
                >
                  <Folder size={14} aria-hidden="true" />
                  <span>Lọc thêm</span>
                  {extraFilterCount > 0 && <span className="nx-filter-badge mono-num">{extraFilterCount}</span>}
                </button>

              {filterOpen && (
                <div className="nx-filter-popover" role="dialog" aria-label="Bộ lọc nâng cao">
                  <label className="nx-filter-field">
                    Loại đề
                    <select className="nx-select" value={category} onChange={(e) => setCategory(e.target.value)}>
                      <option value="">Mọi loại đề</option>
                      {EXAM_CATEGORIES.map((c) => (
                        <option key={c.code} value={c.code}>{c.label}</option>
                      ))}
                    </select>
                  </label>

                  <label className="nx-filter-field">
                    Trạng thái
                    <select className="nx-select" value={status} onChange={(e) => setStatus(e.target.value as any)}>
                      <option value="all">Mọi trạng thái</option>
                      <option value="ready">Sẵn sàng</option>
                      <option value="locked">Đang dùng · khóa</option>
                    </select>
                  </label>

                  {years.length > 0 && (
                    <label className="nx-filter-field">
                      Năm học
                      <select className="nx-select" value={year} onChange={(e) => setYear(e.target.value)}>
                        <option value="">Mọi năm học</option>
                        {years.map((y) => (
                          <option key={y} value={y}>{y}</option>
                        ))}
                      </select>
                    </label>
                  )}

                  <label className="nx-filter-field">
                    Thư mục
                    <div className="row" style={{ gap: 6 }}>
                      <select className="nx-select" style={{ flex: 1 }} value={folderId} onChange={(e) => setFolderId(e.target.value)}>
                        <option value="">Mọi thư mục</option>
                        {folderList.map((f) => (
                          <option key={f.id} value={String(f.id)}>{f.label} ({f.n})</option>
                        ))}
                      </select>
                      <button type="button" className="btn sm" onClick={() => newFolder()} title="Tạo thư mục mới" aria-label="Tạo thư mục mới" style={{ padding: '0 8px' }}>
                        <FolderPlus size={14} />
                      </button>
                      {activeFolder && (
                        <>
                          <button type="button" className="btn sm" onClick={() => newFolder(activeFolder.id)} title="Tạo thư mục con" aria-label="Tạo thư mục con"><FolderPlus size={13} /> Con</button>
                          <button type="button" className="btn sm" onClick={() => renameFolder(activeFolder)} title="Đổi tên thư mục" style={{ padding: '0 8px' }}>
                            <Pencil size={13} />
                          </button>
                          <button type="button" className="btn sm danger" onClick={() => removeFolder(activeFolder)} title="Xóa thư mục" style={{ padding: '0 8px' }}>
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  </label>

                  <label className="nx-filter-field">
                    Sắp xếp
                    <select className="nx-select" value={sort} onChange={(e) => setSort(e.target.value as any)}>
                      <option value="new">Mới tạo</option>
                      <option value="date">Ngày thi</option>
                      <option value="used">Nhiều bài làm</option>
                    </select>
                  </label>

                  {hasFilters && (
                    <div className="nx-filter-popover-foot">
                      <button type="button" className="btn ghost sm" onClick={() => { clearFilters(); setFilterOpen(false); }}>
                        Xóa lọc
                      </button>
                    </div>
                  )}
                </div>
              )}
              </div>
            </div>
          </div>

          {shown.length === 0 ? (
            <div className="su-card su-empty">
              <div style={{ marginBottom: 8 }}>Không có đề nào khớp bộ lọc hiện tại.</div>
              {hasFilters && (
                <button type="button" className="btn sm" onClick={clearFilters}>
                  Xóa bộ lọc
                </button>
              )}
            </div>
          ) : viewMode === 'list' ? (
            <div className="kl-table" role="table" aria-label="Bảng quản lý đề thi">
              <div className="kl-table-head" role="row">
                <span role="columnheader">Đề thi</span>
                <span role="columnheader">Quy mô</span>
                <span role="columnheader">Trạng thái</span>
                <span role="columnheader" className="kl-col-actions">Thao tác</span>
              </div>
              {shown.map((e) => {
                const quietMeta = [
                  CATEGORY_SHORT[e.category] ?? CAT_LABEL[e.category] ?? 'Đề thi',
                  e.grade ? `Lớp ${e.grade}` : null,
                  e.official ? 'Đề có sẵn' : e.mine ? 'Của bạn' : null,
                ].filter(Boolean);
                return (
                  <div key={e.id} role="row" className="kl-trow">
                    <div className="kl-tcell kl-tcell-main" role="cell">
                      <div className="kl-trow-title-line">
                        <a className="kl-trow-title" href={`#/de-thi/${e.id}${suffix}`} title={e.title}>
                          {e.title}
                        </a>
                        {e.version > 1 && <span className="kl-ver">v{e.version}</span>}
                      </div>
                      <div className="kl-trow-meta">
                        <span>{quietMeta.join(' · ')}</span>
                      </div>
                    </div>

                    <div className="kl-tcell kl-tcell-spec" role="cell">
                      <div className="kl-trow-primary tabular-nums">{e.questionCount} câu · {e.durationMin} phút</div>
                      <div className="kl-trow-sub tabular-nums">{e.variantCount} mã đề</div>
                    </div>

                    <div className="kl-tcell kl-tcell-usage" role="cell">
                      <div className={`nx-status ${e.status === 'used' ? 'nx-state-warn' : 'nx-state-good'}`}>
                        <span>
                          {e.classes.length > 0
                            ? `${e.classes.slice(0, 2).join(', ')}${e.classes.length > 2 ? ` +${e.classes.length - 2}` : ''}`
                            : STATUS_LABEL[e.status]}
                        </span>
                      </div>
                      <div className="kl-trow-sub tabular-nums">
                        {e.avgScore !== null ? (
                          <>
                            TB <b className="mono-num" style={{ color: scoreColor(e.avgScore) }}>{fmtScore(e.avgScore)}</b> · {e.submissions} bài
                          </>
                        ) : e.classes.length > 0 ? (
                          `${e.submissions} bài nộp`
                        ) : (
                          isAdmin ? (e.official ? 'Đang mở cho hệ thống' : 'Bản nháp nội bộ') : 'Chưa giao lớp'
                        )}
                      </div>
                    </div>

                    <div className="kl-tcell kl-tcell-actions" role="cell">
                      {isAdmin ? (
                        <a className="nx-row-action" href={`#/de-thi/${e.id}${suffix}`}>
                          Chi tiết →
                        </a>
                      ) : (
                        <button type="button" className="nx-row-action" onClick={() => setAssignTarget(e)}>
                          Giao bài →
                        </button>
                      )}
                      {renderMoreMenu(e)}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="kl-grid">
              {shown.map((e) => (
                <article key={e.id} className="kl-card">
                  <div className="kl-card-top">
                    <span className="tiny muted">
                      {CATEGORY_SHORT[e.category] ?? CAT_LABEL[e.category] ?? 'Đề'}
                      {e.official ? ' · Có sẵn' : ''}
                    </span>
                    <span className="nx-status" style={{ fontSize: 12 }}>
                      <span className={`nx-dot ${e.status === 'used' ? 'is-warn' : 'is-good'}`} />
                      {e.locked ? <Lock size={11} aria-hidden="true" /> : null}
                      {STATUS_LABEL[e.status]}
                    </span>
                  </div>
                  <a className="kl-title" href={`#/de-thi/${e.id}${suffix}`} title={e.title}>
                    {e.title}
                  </a>
                  <div className="kl-meta tabular-nums">
                    {e.questionCount} câu · {e.durationMin} phút{e.grade ? ` · Lớp ${e.grade}` : ''}
                  </div>
                  <div className="kl-actions">
                    {isAdmin ? (
                      <a className="btn sm" href={`#/de-thi/${e.id}${suffix}`}>
                        Chi tiết
                      </a>
                    ) : (
                      <button type="button" className="btn sm" onClick={() => setAssignTarget(e)}>
                        Giao bài
                      </button>
                    )}
                    {renderMoreMenu(e)}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      <AssignExamDrawer
        isOpen={!!assignTarget}
        onClose={() => setAssignTarget(null)}
        examId={assignTarget?.id ?? 0}
        examTitle={assignTarget?.title ?? ''}
        durationMin={assignTarget?.durationMin ?? 90}
        defaultClassId={defaultClassId}
        onAssigned={() => reload()}
      />
    </div>
  );
}

/** Thông tin đề trong trang chi tiết: xem nhanh + sửa (được cả khi đề đã khóa, vì không đổi nội dung đề). */
export function ExamMetaPanel({ id, exam, onSaved }: { id: number; exam: any; onSaved: () => void }) {
  const { toast } = useApp();
  const m = exam.meta ?? {};
  const st = exam.stats ?? { classes: [], avgScore: null, submissions: 0 };
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState(() => ({
    title: exam.title ?? '',
    category: exam.categorySet ? exam.category : '',
    schoolYear: m.guessed?.schoolYear ? '' : m.schoolYear ?? '',
    grade: m.guessed?.grade ? '' : String(m.grade ?? ''),
    term: m.guessed?.term ? '' : m.term ?? '',
    session: m.session ?? '',
    source: m.source ?? '',
    examDate: m.examDate ?? '',
    tags: (m.tags ?? []).join(', '),
  }));
  const set = (k: keyof typeof f) => (e: any) => setF((p) => ({ ...p, [k]: e.target.value }));
  const save = async () => {
    setBusy(true);
    try {
      await put(`/api/exams/${id}/meta`, { ...f, grade: f.grade === '' ? null : Number(f.grade) });
      toast('Đã lưu thông tin đề.');
      setEditing(false);
      onSaved();
    } catch (e: any) {
      toast(e.message);
    } finally {
      setBusy(false);
    }
  };
  const guess = (k: string) => (m.guessed?.[k] ? ' (tự đoán)' : '');
  return (
    <div className="kl-meta-panel">
      <div className="kl-meta-line">
        <span><b>{CAT_LABEL[exam.category] ?? 'Đề'}</b></span>
        <span>{m.grade ? `Lớp ${m.grade}` : 'Chưa rõ khối'}{guess('grade')}</span>
        <span>Năm học {m.schoolYear}{guess('schoolYear')}</span>
        <span>{TERM_LABEL[m.term] ?? m.term}{guess('term')}</span>
        {m.session && <span>{m.session}</span>}
        {m.source && <span>{m.source}</span>}
        {m.examDate && <span>Thi {m.examDate.split('-').reverse().join('/')}</span>}
        {(m.tags ?? []).map((t: string) => <span key={t}>#{t}</span>)}
        {exam.canEditMeta && !editing && <button type="button" className="su-link" onClick={() => setEditing(true)}>Sửa thông tin</button>}
      </div>
      {exam.document && (
        <div className="kl-meta-line">
          <span>Đề gốc: <b>{exam.document.name}</b> ({Math.max(1, Math.round(exam.document.size / 1024))} KB)</span>
          <button type="button" className="su-link" onClick={() => download(`/api/documents/${exam.document.id}`, exam.document.name).catch((e: any) => toast(e.message))}>Tải về</button>
        </div>
      )}
      <div className="kl-meta-line kl-muted">
        {st.classes.length ? `Đã giao: ${st.classes.join(', ')}` : 'Chưa giao lớp nào'}
        {st.submissions ? ` · ${st.submissions} bài đã chấm · ĐTB ${st.avgScore === null ? '—' : fmtScore(st.avgScore)}` : ''}
      </div>
      {editing && (
        <div className="kl-meta-form">
          <label className="field" style={{ gridColumn: '1 / -1' }}>Tên đề<input className="input" value={f.title} onChange={set('title')} maxLength={200} /></label>
          <label className="field">Loại đề
            <select className="input" value={f.category} onChange={set('category')}>
              <option value="">Tự đoán theo tên</option>
              {EXAM_CATEGORIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
            </select>
          </label>
          <label className="field">Khối
            <select className="input" value={f.grade} onChange={set('grade')}>
              <option value="">Tự đoán theo câu hỏi</option>
              {[12, 11, 10].map((g) => <option key={g} value={g}>Lớp {g}</option>)}
            </select>
          </label>
          <label className="field">Năm học<input className="input" value={f.schoolYear} onChange={set('schoolYear')} placeholder="2025-2026" /></label>
          <label className="field">Học kỳ
            <select className="input" value={f.term} onChange={set('term')}>
              <option value="">Tự đoán theo ngày</option>
              {Object.entries(TERM_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="field">Kỳ thi / lần<input className="input" value={f.session} onChange={set('session')} placeholder="Lần 1" maxLength={60} /></label>
          <label className="field">Nguồn<input className="input" value={f.source} onChange={set('source')} placeholder="Sở GD&ĐT Hà Nội" maxLength={120} /></label>
          <label className="field">Ngày thi<input className="input" type="date" value={f.examDate} onChange={set('examDate')} /></label>
          <label className="field">Thẻ (cách nhau dấu phẩy)<input className="input" value={f.tags} onChange={set('tags')} placeholder="ôn thi, 12A1" /></label>
          <div className="row" style={{ gap: 8, gridColumn: '1 / -1' }}>
            <button type="button" className="btn primary sm" disabled={busy} onClick={save}>{busy ? 'Đang lưu…' : 'Lưu thông tin'}</button>
            <button type="button" className="btn sm" onClick={() => setEditing(false)}>Hủy</button>
          </div>
        </div>
      )}
    </div>
  );
}
