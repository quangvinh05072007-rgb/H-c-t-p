import { matchesSearch } from '../../../shared/search.mjs';
import { CATEGORY_LABEL, CATEGORY_SHORT, EXAM_CATEGORIES } from '../../../shared/examCategory.mjs';
import { useEffect, useMemo, useState } from 'react';
import {
  BookOpenCheck,
  ChevronRight,
  Clock,
  LayoutGrid,
  List,
  Search,
  SlidersHorizontal,
  Timer,
  Trophy,
  X,
} from 'lucide-react';
import { get, post } from '../../api';
import { ErrorBox, fmtDateTime, fmtScore, go, Loading, Modal, scoreColor, useApp, useAsync } from '../../ui/kit';

type Attempt = { id: number; mode: 'practice' | 'timed'; score10: number | null; at: number };
type PracticeExam = {
  id: number;
  title: string;
  category: string;
  categoryLabel: string;
  grade?: number | null;
  createdAt?: number;
  durationMin: number;
  questionCount: number;
  counts?: { mcq: number; tf: number; short: number };
  author: string | null;
  completed: boolean;
  inProgress?: boolean;
  inProgressId?: number | null;
  inProgressMode?: 'practice' | 'timed' | null;
  attemptCount?: number;
  schoolAttemptCount?: number;
  bestScore: number | null;
  bestTimedScore: number | null;
  openAssignmentId?: number | null;
  lockedByAssignment?: boolean;
  history: Attempt[];
};
type PracticeResponse = { exams: PracticeExam[]; totalCount: number; completedCount: number };
type ViewMode = 'grid' | 'list';
type StatusTab = 'all' | 'todo' | 'doing' | 'done';
type SortOption = 'newest' | 'popular' | 'shortest' | 'fewest';
type DurationFilter = 'all' | 'short' | 'medium' | 'long';

const VIEW_STORAGE_KEY = 'smartexam_student_exams_view';
const LARGE_LIBRARY_THRESHOLD = 25;

const CAT_TONE: Record<string, string> = {
  'on-tap': 'green',
  'kiem-tra': 'teal',
  'giua-ky': 'sky',
  'cuoi-ky': 'violet',
  thpt: 'rose',
};

function readSavedView(): ViewMode | null {
  try {
    const v = localStorage.getItem(VIEW_STORAGE_KEY);
    return v === 'grid' || v === 'list' ? v : null;
  } catch {
    return null;
  }
}

function matchesDuration(durationMin: number, filter: DurationFilter): boolean {
  if (filter === 'short') return durationMin <= 30;
  if (filter === 'medium') return durationMin > 30 && durationMin <= 60;
  if (filter === 'long') return durationMin > 60;
  return true;
}

export function PracticeHub() {
  const { data, error, loading, reload } = useAsync(() => get<PracticeResponse>('/api/student/practice-exams'), []);
  const [status, setStatus] = useState<StatusTab>('all');
  const [cat, setCat] = useState<string>('all');
  const [grade, setGrade] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [durationFilter, setDurationFilter] = useState<DurationFilter>('all');
  const [advOpen, setAdvOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<PracticeExam | null>(null);
  const [savedView, setSavedView] = useState<ViewMode | null>(readSavedView);

  useEffect(() => {
    if (!advOpen) return;
    const onPointerDown = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target?.closest('.nx-filter-anchor')) setAdvOpen(false);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setAdvOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [advOpen]);

  const exams = data?.exams ?? [];
  const viewMode: ViewMode = savedView ?? (exams.length >= LARGE_LIBRARY_THRESHOLD ? 'list' : 'grid');

  const changeViewMode = (next: ViewMode) => {
    setSavedView(next);
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {}
  };

  const catCounts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const e of exams) m[e.category] = (m[e.category] ?? 0) + 1;
    return m;
  }, [exams]);

  const baseFiltered = useMemo(() => {
    const q = search.trim();
    return exams.filter((e) => {
      if (cat !== 'all' && e.category !== cat) return false;
      if (grade !== 'all' && String(e.grade ?? '') !== grade) return false;
      if (!matchesDuration(e.durationMin, durationFilter)) return false;
      if (q && !matchesSearch(e.title, q) && !matchesSearch(e.author || '', q)) return false;
      return true;
    });
  }, [exams, cat, grade, durationFilter, search]);

  const statusCounts = useMemo(() => {
    let todo = 0;
    let doing = 0;
    let done = 0;
    for (const e of baseFiltered) {
      if (e.inProgress) doing++;
      if (e.completed) done++;
      if (!e.completed && !e.inProgress) todo++;
    }
    return { all: baseFiltered.length, todo, doing, done };
  }, [baseFiltered]);

  const filtered = useMemo(() => {
    const list = baseFiltered.filter((e) => {
      if (status === 'todo') return !e.completed && !e.inProgress;
      if (status === 'doing') return Boolean(e.inProgress);
      if (status === 'done') return Boolean(e.completed);
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'popular') return (b.schoolAttemptCount ?? 0) - (a.schoolAttemptCount ?? 0) || b.id - a.id;
      if (sortBy === 'shortest') return a.durationMin - b.durationMin || a.questionCount - b.questionCount;
      if (sortBy === 'fewest') return a.questionCount - b.questionCount || a.durationMin - b.durationMin;
      return (b.createdAt ?? b.id) - (a.createdAt ?? a.id) || b.id - a.id;
    });
  }, [baseFiltered, status, sortBy]);

  const extraFilterCount =
    (grade !== 'all' ? 1 : 0) +
    (cat !== 'all' ? 1 : 0) +
    (durationFilter !== 'all' ? 1 : 0) +
    (sortBy !== 'newest' ? 1 : 0);
  const hasAnyFilter = status !== 'all' || search.trim() !== '' || extraFilterCount > 0;

  const resetAllFilters = () => {
    setStatus('all');
    setCat('all');
    setGrade('all');
    setSortBy('newest');
    setDurationFilter('all');
    setSearch('');
    setAdvOpen(false);
  };

  const totalCount = data?.totalCount ?? exams.length;

  return (
    <div className="su-page ex-page">
      <header className="nx-header">
        <div className="nx-header-main">
          <h1>Luyện đề</h1>
          <p className="nx-header-sub">
            <span className="mono-num">{totalCount}</span> đề thi thử, kiểm tra định kỳ và ôn tập.
          </p>
        </div>
      </header>

      {!loading && !error && (
        <div className="nx-toolbar" role="search" aria-label="Bộ lọc đề thi">
          <label className="nx-search-wrap">
            <Search size={14} aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên đề…"
              aria-label="Tìm theo tên đề"
            />
            {search && (
              <button
                type="button"
                className="nx-search-clear"
                onClick={() => setSearch('')}
                aria-label="Xóa từ khóa tìm kiếm"
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </label>

          <div className="nx-seg" role="group" aria-label="Trạng thái làm bài">
            {(
              [
                ['all', `Tất cả (${statusCounts.all})`],
                ['todo', `Chưa làm (${statusCounts.todo})`],
                ...(statusCounts.doing > 0 ? [['doing', `Đang làm (${statusCounts.doing})`] as const] : []),
                ['done', `Đã làm (${statusCounts.done})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={status === k ? 'is-active' : ''}
                onClick={() => setStatus(k as StatusTab)}
              >
                {label}
              </button>
            ))}
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
            <div className="ex-view-toggle" role="group" aria-label="Kiểu hiển thị">
              <button
                type="button"
                className={viewMode === 'grid' ? 'on' : ''}
                onClick={() => changeViewMode('grid')}
                title="Lưới Bento"
                aria-label="Lưới Bento"
              >
                <LayoutGrid size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={viewMode === 'list' ? 'on' : ''}
                onClick={() => changeViewMode('list')}
                title="Bảng dữ liệu"
                aria-label="Bảng dữ liệu"
              >
                <List size={14} aria-hidden="true" />
              </button>
            </div>

            <div className="nx-filter-anchor">
              <button
                type="button"
                className={`nx-filter-btn ${extraFilterCount > 0 ? 'has-active' : ''}`}
                aria-expanded={advOpen}
                onClick={() => setAdvOpen((v) => !v)}
              >
                <SlidersHorizontal size={14} aria-hidden="true" />
                <span>Lọc thêm</span>
                {extraFilterCount > 0 && <span className="nx-filter-badge mono-num">{extraFilterCount}</span>}
              </button>

              {advOpen && (
                <div className="nx-filter-popover" role="dialog" aria-label="Bộ lọc nâng cao">
                  <div className="nx-filter-group">
                    <label htmlFor="st-grade-sel">Khối lớp</label>
                    <select id="st-grade-sel" className="nx-select" value={grade} onChange={(e) => setGrade(e.target.value)}>
                      <option value="all">Mọi khối</option>
                      <option value="12">Lớp 12</option>
                      <option value="11">Lớp 11</option>
                      <option value="10">Lớp 10</option>
                    </select>
                  </div>

                  <div className="nx-filter-group">
                    <label htmlFor="st-cat-sel">Loại đề</label>
                    <select id="st-cat-sel" className="nx-select" value={cat} onChange={(e) => setCat(e.target.value)}>
                      <option value="all">Mọi loại đề</option>
                      {EXAM_CATEGORIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}{catCounts[c.code] ? ` (${catCounts[c.code]})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="nx-filter-group">
                    <label htmlFor="st-dur-sel">Thời lượng</label>
                    <select id="st-dur-sel" className="nx-select" value={durationFilter} onChange={(e) => setDurationFilter(e.target.value as DurationFilter)}>
                      <option value="all">Mọi thời lượng</option>
                      <option value="short">≤ 30 phút</option>
                      <option value="medium">31–60 phút</option>
                      <option value="long">&gt; 60 phút</option>
                    </select>
                  </div>

                  <div className="nx-filter-group">
                    <label htmlFor="st-sort-sel">Sắp xếp</label>
                    <select id="st-sort-sel" className="nx-select" value={sortBy} onChange={(e) => setSortBy(e.target.value as SortOption)}>
                      <option value="newest">Mới nhất</option>
                      <option value="popular">Nhiều bạn làm</option>
                      <option value="shortest">Ngắn nhất</option>
                      <option value="fewest">Ít câu nhất</option>
                    </select>
                  </div>

                  <div className="nx-filter-foot">
                    <button type="button" className="btn ghost sm" onClick={resetAllFilters} disabled={!hasAnyFilter}>
                      Đặt lại
                    </button>
                    <button type="button" className="btn primary sm" onClick={() => setAdvOpen(false)}>
                      Xong
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <Loading text="Đang mở kho đề…" />
      ) : error ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : filtered.length === 0 ? (
        <div className="su-card su-empty">
          <div>Không có đề phù hợp.</div>
          {hasAnyFilter && (
            <button type="button" className="btn sm" style={{ marginTop: 10 }} onClick={resetAllFilters}>
              Xóa bộ lọc
            </button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="ex-grid">
          {filtered.map((exam) => (
            <button key={exam.id} type="button" className="ex-card" onClick={() => setPicked(exam)}>
              <div className="ex-card-top">
                <span className="ex-card-cat">{CATEGORY_SHORT[exam.category] ?? exam.categoryLabel}</span>
                {exam.inProgress ? (
                  <span className="ex-status is-warn">Đang làm</span>
                ) : exam.bestScore !== null ? (
                  <span className="ex-best mono-num" style={{ color: scoreColor(exam.bestScore) }}>
                    <Trophy size={12} aria-hidden="true" /> {fmtScore(exam.bestScore)}
                  </span>
                ) : (
                  <span className="ex-new">Chưa làm</span>
                )}
              </div>
              <div className="ex-card-title">{exam.title}</div>
              <div className="ex-card-bottom">
                <span className="ex-card-specs tabular-nums">
                  <span>{exam.durationMin} phút</span>
                  <span className="ex-dot" aria-hidden="true">·</span>
                  <span>{exam.questionCount} câu</span>
                  {exam.grade ? (
                    <>
                      <span className="ex-dot" aria-hidden="true">·</span>
                      <span>Lớp {exam.grade}</span>
                    </>
                  ) : null}
                </span>
                <span className="ex-card-right">
                  {exam.attemptCount ? <span className="ex-attempts tabular-nums">{exam.attemptCount} lần</span> : null}
                  <ChevronRight size={14} aria-hidden="true" />
                </span>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="ex-list" role="table" aria-label="Danh sách đề luyện tập">
          <div className="ex-list-head" role="row">
            <span role="columnheader">Đề thi</span>
            <span role="columnheader">Quy mô</span>
            <span role="columnheader" style={{ textAlign: 'right' }}>Trạng thái</span>
            <span aria-hidden="true" />
          </div>
          {filtered.map((exam) => (
            <button key={exam.id} type="button" role="row" className="ex-row" onClick={() => setPicked(exam)}>
              <div className="ex-row-main" role="cell">
                <div className="ex-row-title">{exam.title}</div>
                <div className="ex-row-meta">
                  <span className="ex-row-cat">{CATEGORY_LABEL[exam.category] ?? exam.categoryLabel}</span>
                  {exam.grade ? (
                    <>
                      <span className="ex-dot" aria-hidden="true">·</span>
                      <span>Lớp {exam.grade}</span>
                    </>
                  ) : null}
                  {exam.attemptCount ? (
                    <>
                      <span className="ex-dot" aria-hidden="true">·</span>
                      <span className="tabular-nums">{exam.attemptCount} lần làm</span>
                    </>
                  ) : null}
                </div>
              </div>
              <div className="ex-row-spec tabular-nums" role="cell">
                {exam.questionCount} câu · {exam.durationMin} phút
              </div>
              <div className="ex-row-side" role="cell">
                {exam.inProgress ? (
                  <span className="ex-status is-warn">Đang làm</span>
                ) : exam.bestScore !== null ? (
                  <span className="ex-best mono-num" style={{ color: scoreColor(exam.bestScore) }}>
                    <Trophy size={12} aria-hidden="true" /> {fmtScore(exam.bestScore)}
                  </span>
                ) : (
                  <span className="ex-new">Chưa làm</span>
                )}
              </div>
              <ChevronRight size={14} className="ex-row-chevron" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      {picked && <ExamModeModal exam={picked} onClose={() => setPicked(null)} />}
    </div>
  );
}

function ExamModeModal({ exam, onClose }: { exam: PracticeExam; onClose: () => void }) {
  const { toast } = useApp();
  const [busy, setBusy] = useState<'practice' | 'timed' | 'assignment' | null>(null);
  const start = async (mode: 'practice' | 'timed') => {
    setBusy(mode);
    try {
      const att = await post<any>('/api/student/practice-exams/start', { examId: exam.id, mode });
      go(`/thi/${att.id}`);
    } catch (err: any) {
      toast(err.message || 'Không mở được đề.');
      setBusy(null);
    }
  };
  const startAssignment = async () => {
    if (!exam.openAssignmentId) return;
    setBusy('assignment');
    try {
      const att = await post<{ id: number }>('/api/attempts/start', { assignmentId: exam.openAssignmentId });
      go(`/thi/${att.id}`);
    } catch (err: any) {
      toast(err.message || 'Không mở được bài kiểm tra trên lớp.');
      setBusy(null);
    }
  };
  const c = exam.counts;
  const resume = (mode: 'practice' | 'timed') => exam.inProgress && exam.inProgressMode === mode;
  return (
    <Modal title={exam.title} onClose={onClose} width={620}>
      <div className="ex-modal-meta">
        <span className={`ex-card-cat is-${CAT_TONE[exam.category] ?? 'teal'}`}>{exam.categoryLabel}</span>
        <span><Clock size={13} aria-hidden="true" /> {exam.durationMin} phút</span>
        <span>{exam.questionCount} câu{c ? ` (${c.mcq} trắc nghiệm · ${c.tf} đúng/sai · ${c.short} trả lời ngắn)` : ''}</span>
      </div>

      {exam.lockedByAssignment ? (
        <div className="stack" style={{ gap: 12, padding: '12px 0' }}>
          <p className="small muted" style={{ margin: 0, lineHeight: 1.55 }}>
            {exam.openAssignmentId
              ? 'Đề này hiện đang được giáo viên giao làm bài kiểm tra trên lớp. Hãy vào làm trực tiếp trong phòng thi của lớp.'
              : 'Đề này có câu hỏi trùng với bài kiểm tra trên lớp đang mở. Hãy hoàn thành bài kiểm tra của lớp trước khi tự luyện đề này.'}
          </p>
          <div className="row" style={{ gap: 10 }}>
            {exam.openAssignmentId ? (
              <button type="button" className="btn primary" disabled={busy !== null} onClick={startAssignment}>
                {busy === 'assignment' ? 'Đang mở phòng thi…' : 'Vào làm bài kiểm tra của lớp →'}
              </button>
            ) : (
              <button type="button" className="btn primary" onClick={() => { onClose(); go('/lop-hoc'); }}>
                Xem bài tập trên lớp →
              </button>
            )}
            <button type="button" className="btn" onClick={onClose}>Đóng</button>
          </div>
        </div>
      ) : (
        <div className="ex-modes">
          <button type="button" className="ex-mode is-practice" disabled={busy !== null} onClick={() => start('practice')}>
            <div className="ex-mode-icon"><BookOpenCheck size={22} aria-hidden="true" /></div>
            <div className="ex-mode-name">{resume('practice') ? 'Luyện tập tiếp' : 'Luyện tập'}</div>
            <ul>
              <li>Không giới hạn thời gian</li>
              <li>Kiểm tra đáp án từng câu ngay</li>
              <li>Xem lời giải khi cần</li>
            </ul>
            <span className="ex-mode-go">{busy === 'practice' ? 'Đang mở…' : 'Bắt đầu luyện →'}</span>
          </button>
          <button type="button" className="ex-mode is-timed" disabled={busy !== null} onClick={() => start('timed')}>
            <div className="ex-mode-icon"><Timer size={22} aria-hidden="true" /></div>
            <div className="ex-mode-name">{resume('timed') ? 'Thi tiếp' : 'Thi thật'}</div>
            <ul>
              <li>Tính giờ {exam.durationMin} phút, hết giờ tự nộp</li>
              <li>Chỉ xem đáp án sau khi nộp</li>
              <li>Chấm theo thang của Bộ, ghi vào Hồ sơ</li>
            </ul>
            <span className="ex-mode-go">{busy === 'timed' ? 'Đang mở…' : 'Vào phòng thi →'}</span>
          </button>
        </div>
      )}

      {exam.history.length > 0 && (
        <div className="ex-history">
          <div className="ex-history-head">
            Các lần đã làm
            {exam.bestTimedScore !== null && <span>Điểm thi thật cao nhất <b style={{ color: scoreColor(exam.bestTimedScore) }}>{fmtScore(exam.bestTimedScore)}</b></span>}
          </div>
          {exam.history.map((h) => (
            <a key={h.id} className="ex-history-row" href={`#/ket-qua/${h.id}`}>
              <span className={`su-chip ${h.mode === 'timed' ? 'is-bad' : ''}`}>{h.mode === 'timed' ? 'Thi thật' : 'Luyện tập'}</span>
              <span className="ex-history-date">{fmtDateTime(h.at)}</span>
              <b style={{ color: scoreColor(h.score10) }}>{h.score10 === null ? '—' : fmtScore(h.score10)}</b>
              <ChevronRight size={15} aria-hidden="true" />
            </a>
          ))}
        </div>
      )}
    </Modal>
  );
}
