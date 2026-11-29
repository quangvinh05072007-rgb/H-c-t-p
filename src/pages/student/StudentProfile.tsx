import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileText,
  GraduationCap,
  LibraryBig,
  Loader2,
  MessageSquareWarning,
  Search,
  X,
} from 'lucide-react';
import { download, get } from '../../api';
import { ErrorBox, fmtScore, go, scoreColor, useApp } from '../../ui/kit';
import {
  buildHistoryQueryString,
  buildPaginationPages,
  DEFAULT_HISTORY_STATE,
  formatHistoryDate,
  formatHistoryDuration,
  formatHistoryTime,
  hasActiveHistoryFilter,
  HISTORY_CATEGORY_TABS,
  HISTORY_SORT_OPTIONS,
  HISTORY_TIME_OPTIONS,
  HistoryCategory,
  HistoryFilterState,
  HistoryItem,
  HistoryResponse,
  HistorySort,
  HistoryTimeRange,
  loadHistoryState,
  saveHistoryState,
  SCORE_STATE_LABEL,
} from '../../utils/historyHelpers';

const PAGE_SIZE = 15;

function CategoryIcon({ category }: { category: HistoryItem['category'] }) {
  if (category === 'topic') {
    return (
      <span className="hs3-cat-icon is-topic" aria-hidden="true">
        <LibraryBig size={19} strokeWidth={1.85} />
      </span>
    );
  }
  if (category === 'exam') {
    return (
      <span className="hs3-cat-icon is-exam" aria-hidden="true">
        <FileText size={19} strokeWidth={1.85} />
      </span>
    );
  }
  if (category === 'class') {
    return (
      <span className="hs3-cat-icon is-class" aria-hidden="true">
        <GraduationCap size={19} strokeWidth={1.85} />
      </span>
    );
  }
  return (
    <span className="hs3-cat-icon is-other" aria-hidden="true">
      <ClipboardList size={19} strokeWidth={1.85} />
    </span>
  );
}

function EmptyHistoryIllustration({ mode }: { mode: 'empty' | 'not-found' }) {
  if (mode === 'not-found') {
    return (
      <svg className="hs3-empty-svg" viewBox="0 0 88 72" fill="none" aria-hidden="true">
        <rect x="14" y="10" width="44" height="52" rx="8" fill="var(--hs3-mint)" stroke="var(--hs3-teal)" strokeOpacity="0.28" strokeWidth="1.5" />
        <path d="M24 24H48M24 33H42M24 42H36" stroke="var(--hs3-teal)" strokeOpacity="0.55" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="58" cy="46" r="14" fill="var(--surface)" stroke="var(--hs3-teal)" strokeWidth="2" />
        <path d="M68 56L75 63" stroke="var(--hs3-teal)" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M53.5 41.5L62.5 50.5M62.5 41.5L53.5 50.5" stroke="var(--ink-3)" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg className="hs3-empty-svg" viewBox="0 0 88 72" fill="none" aria-hidden="true">
      <rect x="16" y="12" width="46" height="50" rx="8" fill="var(--hs3-mint)" stroke="var(--hs3-teal)" strokeOpacity="0.28" strokeWidth="1.5" />
      <rect x="26" y="8" width="26" height="9" rx="4.5" fill="var(--surface)" stroke="var(--hs3-teal)" strokeWidth="1.5" />
      <path d="M27 29H51M27 38H47M27 47H41" stroke="var(--hs3-teal)" strokeOpacity="0.55" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="64" cy="48" r="13" fill="var(--surface)" stroke="var(--hs3-teal)" strokeWidth="1.8" />
      <path d="M64 41.5V48L68.5 50.5" stroke="var(--hs3-teal)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function StudentProfile() {
  const { toast } = useApp();
  const [filterState, setFilterState] = useState<HistoryFilterState>(() => loadHistoryState());
  const [searchInput, setSearchInput] = useState<string>(() => loadHistoryState().q);
  const [data, setData] = useState<HistoryResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  const reqSeq = useRef(0);

  // Sync state to sessionStorage so returning from Result Detail preserves exact page & filters
  useEffect(() => {
    saveHistoryState(filterState);
  }, [filterState]);

  // Debounce search input smoothly without losing immediate typing responsiveness
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilterState((prev) => {
        if (prev.q === searchInput) return prev;
        return { ...prev, q: searchInput, page: 1 };
      });
    }, 160);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchHistory = useCallback(async (state: HistoryFilterState) => {
    const seq = ++reqSeq.current;
    setLoading(true);
    setError(null);
    try {
      const qs = buildHistoryQueryString(state, PAGE_SIZE);
      const res = await get<HistoryResponse>(`/api/student/history?${qs}`);
      if (seq !== reqSeq.current) return;
      setData(res);
      if (res.page !== state.page) {
        setFilterState((prev) => (prev.page === res.page ? prev : { ...prev, page: res.page }));
      }
    } catch (e: any) {
      if (seq !== reqSeq.current) return;
      setError(e?.message || 'Không tải được lịch sử bài làm.');
    } finally {
      if (seq === reqSeq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHistory(filterState);
  }, [filterState, fetchHistory]);

  const updateCategory = (category: HistoryCategory) => {
    setFilterState((prev) => ({ ...prev, category, page: 1 }));
  };

  const updateRange = (range: HistoryTimeRange) => {
    setFilterState((prev) => ({
      ...prev,
      range,
      from: range === 'custom' ? prev.from : '',
      to: range === 'custom' ? prev.to : '',
      page: 1,
    }));
  };

  const updateSort = (sort: HistorySort) => {
    setFilterState((prev) => ({ ...prev, sort, page: 1 }));
  };

  const updatePage = (page: number) => {
    setFilterState((prev) => ({ ...prev, page }));
    document.getElementById('main-content')?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const resetFilters = () => {
    setSearchInput('');
    setFilterState({ ...DEFAULT_HISTORY_STATE });
  };

  const handleDownloadPdf = async (item: HistoryItem) => {
    if (downloadingId !== null) return;
    setDownloadingId(item.id);
    try {
      const fallback = `de-thi-${item.id}${item.variantCode ? `-ma-${item.variantCode}` : ''}.pdf`;
      await download(`/api/attempts/${item.id}/pdf`, fallback);
    } catch (e: any) {
      toast(e?.message || 'Không thể tải đề PDF. Vui lòng thử lại.');
    } finally {
      setDownloadingId(null);
    }
  };

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalAll = data?.totalAll ?? 0;
  const totalPages = data?.totalPages ?? 1;
  const currentPage = data?.page ?? filterState.page;
  const appealsOpen = data?.appealsOpen ?? 0;
  const isInitialLoad = loading && data === null;
  const showControls = totalAll > 0 || hasActiveHistoryFilter(filterState) || isInitialLoad;

  return (
    <div className="su-page hs3-page">
      {/* 1. Header — Tinh gọn, không KPI bar, không banner */}
      <header className="hs3-header">
        <div className="hs3-header-copy">
          <h1>Lịch sử</h1>
          <p className="hs3-subtitle">Xem lại bài làm và kết quả của bạn.</p>
        </div>

        <button
          type="button"
          className="hs3-appeal-btn"
          onClick={() => go('/khieu-nai')}
        >
          <MessageSquareWarning size={15} strokeWidth={1.85} aria-hidden="true" />
          <span>Khiếu nại{appealsOpen > 0 ? ` (${appealsOpen})` : ''}</span>
        </button>
      </header>

      {/* 2. Bộ lọc loại bài làm (Underline Tabs) */}
      {showControls && (
        <nav className="hs3-tabs" role="tablist" aria-label="Lọc theo loại bài làm">
          {HISTORY_CATEGORY_TABS.map((t) => {
            const active = filterState.category === t.key;
            const count = data?.counts?.[t.key];
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={active}
                className={`hs3-tab ${active ? 'is-active' : ''}`}
                onClick={() => updateCategory(t.key)}
              >
                <span>{t.label}</span>
                {typeof count === 'number' && count > 0 && (
                  <span className="hs3-tab-count tabular-nums">{count}</span>
                )}
              </button>
            );
          })}
        </nav>
      )}

      {/* 3. Thanh tìm kiếm, lọc thời gian & sắp xếp */}
      {showControls && (
        <div className="hs3-toolbar-wrap" role="region" aria-label="Tìm kiếm và sắp xếp lịch sử">
          <div className="hs3-toolbar">
            <label className="hs3-search">
              <Search size={15} className="hs3-search-ico" aria-hidden="true" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm bài làm..."
                aria-label="Tìm bài làm"
              />
              {searchInput && (
                <button
                  type="button"
                  className="hs3-search-clear"
                  aria-label="Xóa từ khóa tìm kiếm"
                  onClick={() => {
                    setSearchInput('');
                    setFilterState((prev) => ({ ...prev, q: '', page: 1 }));
                  }}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </label>

            <div className="hs3-toolbar-right">
              <select
                className="hs3-select"
                value={filterState.range}
                onChange={(e) => updateRange(e.target.value as HistoryTimeRange)}
                aria-label="Lọc theo thời gian"
              >
                {HISTORY_TIME_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <select
                className="hs3-select"
                value={filterState.sort}
                onChange={(e) => updateSort(e.target.value as HistorySort)}
                aria-label="Sắp xếp bài làm"
              >
                {HISTORY_SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filterState.range === 'custom' && (
            <div className="hs3-custom-dates" aria-label="Chọn khoảng thời gian tùy chọn">
              <label className="hs3-date-field">
                <span>Từ ngày</span>
                <input
                  type="date"
                  value={filterState.from}
                  max={filterState.to || undefined}
                  onChange={(e) => setFilterState((prev) => ({ ...prev, from: e.target.value, page: 1 }))}
                />
              </label>
              <label className="hs3-date-field">
                <span>Đến ngày</span>
                <input
                  type="date"
                  value={filterState.to}
                  min={filterState.from || undefined}
                  onChange={(e) => setFilterState((prev) => ({ ...prev, to: e.target.value, page: 1 }))}
                />
              </label>
              {(filterState.from || filterState.to) && (
                <button
                  type="button"
                  className="hs3-link-btn"
                  onClick={() => setFilterState((prev) => ({ ...prev, from: '', to: '', page: 1 }))}
                >
                  Xóa ngày
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* 4. Danh sách lịch sử — Bảng thống nhất 3 cột (Phương án A) */}
      <section className="hs3-table-shell" aria-label="Danh sách lịch sử bài làm">
        {error ? (
          <div className="hs3-state-box">
            <ErrorBox error={error} onRetry={() => fetchHistory(filterState)} />
          </div>
        ) : isInitialLoad ? (
          <div className="hs3-skeleton-list" aria-busy="true" aria-label="Đang tải danh sách lịch sử">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="hs3-skeleton-row">
                <div className="hs3-sk-icon" />
                <div className="hs3-sk-copy">
                  <div className="hs3-sk-line is-title" />
                  <div className="hs3-sk-line is-meta" />
                </div>
                <div className="hs3-sk-date" />
                <div className="hs3-sk-score" />
              </div>
            ))}
          </div>
        ) : totalAll === 0 ? (
          <div className="hs3-empty" data-testid="history-empty-initial">
            <EmptyHistoryIllustration mode="empty" />
            <h2>Chưa có bài làm nào</h2>
            <p>Các bài luyện tập và bài kiểm tra đã nộp sẽ được lưu tại đây.</p>
            <div className="hs3-empty-actions">
              <a className="btn primary sm" href="#/chuyen-de">
                Khám phá chuyên đề
              </a>
              <a className="btn sm" href="#/luyen-tap">
                Luyện đề thi
              </a>
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="hs3-empty" data-testid="history-empty-search">
            <EmptyHistoryIllustration mode="not-found" />
            <h2>Không tìm thấy bài làm</h2>
            <p>Hãy thử thay đổi từ khóa hoặc bộ lọc.</p>
            <div className="hs3-empty-actions">
              <button type="button" className="btn sm" onClick={resetFilters}>
                Xóa bộ lọc
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className={`hs3-table-wrap ${loading ? 'is-refreshing' : ''}`}>
              <div className="hs3-table" role="table" aria-label="Lịch sử bài làm" data-testid="history-table">
                <div className="hs3-thead" role="rowgroup">
                  <div className="hs3-head-row" role="row">
                    <div role="columnheader" className="hs3-th hs3-th-work">Bài làm</div>
                    <div role="columnheader" className="hs3-th hs3-th-date">Ngày nộp</div>
                    <div role="columnheader" className="hs3-th hs3-th-score">Điểm</div>
                  </div>
                </div>
                <div className="hs3-tbody" role="rowgroup">
                  {items.map((item) => {
                    const durationText = formatHistoryDuration(item.durationMin);
                    const dateStr = formatHistoryDate(item.at);
                    const timeStr = formatHistoryTime(item.at);
                    const isDownloading = downloadingId === item.id;

                    return (
                      <div key={item.id} role="row" className="hs3-row" data-testid={`history-row-${item.id}`}>
                        <div role="cell" className="hs3-td hs3-td-work">
                          <div className="hs3-work-cell">
                            <CategoryIcon category={item.category} />

                            <div className="hs3-work-body">
                              <a
                                href={`#/ket-qua/${item.id}`}
                                className="hs3-title-link"
                              >
                                {item.title}
                              </a>

                              <div className="hs3-meta-line">
                                <span>{item.categoryLabel}</span>
                                {item.className && (
                                  <>
                                    <span className="hs3-sep" aria-hidden="true">·</span>
                                    <span>Lớp {item.className}</span>
                                  </>
                                )}
                                <span className="hs3-sep hs3-mobile-only" aria-hidden="true">·</span>
                                <span className="hs3-mobile-only tabular-nums">{dateStr}</span>
                                {durationText && (
                                  <>
                                    <span className="hs3-sep" aria-hidden="true">·</span>
                                    <span className="tabular-nums">{durationText}</span>
                                  </>
                                )}
                                {item.canDownloadPdf && (
                                  <>
                                    <span className="hs3-sep" aria-hidden="true">·</span>
                                    <button
                                      type="button"
                                      className={`hs3-pdf-link ${isDownloading ? 'is-loading' : ''}`}
                                      title="Tải đề thi PDF"
                                      aria-label={`Tải đề thi PDF: ${item.title}`}
                                      disabled={downloadingId !== null}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDownloadPdf(item);
                                      }}
                                    >
                                      {isDownloading ? (
                                        <Loader2 size={12} className="hs3-spin" aria-hidden="true" />
                                      ) : (
                                        <ArrowDown size={12} strokeWidth={2.2} aria-hidden="true" />
                                      )}
                                      <span>PDF</span>
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>

                        <div role="cell" className="hs3-td hs3-td-date">
                          <span className="hs3-date-main tabular-nums">{dateStr}</span>
                          {timeStr && <span className="hs3-date-time tabular-nums">{timeStr}</span>}
                        </div>

                        <div role="cell" className="hs3-td hs3-td-score">
                          {item.scoreState === 'published' && item.score10 !== null ? (
                            <span className="hs3-score-box tabular-nums">
                              <strong className="hs3-score-val" style={{ color: scoreColor(item.score10) }}>
                                {fmtScore(item.score10)}
                              </strong>
                              <span className="hs3-score-den">/10</span>
                            </span>
                          ) : (
                            <span className={`hs3-score-state is-${item.scoreState}`}>
                              {SCORE_STATE_LABEL[item.scoreState === 'published' ? 'pending' : item.scoreState]}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 5. Footer & Phân trang */}
            <footer className="hs3-footer" aria-label="Phân trang lịch sử">
              <div className="hs3-footer-info tabular-nums">
                Hiển thị {data?.fromIndex ?? 0}–{data?.toIndex ?? 0} trong {total} bài làm
              </div>

              {totalPages > 1 && (
                <nav className="hs3-pagination" aria-label="Điều hướng trang">
                  <button
                    type="button"
                    className="hs3-page-btn"
                    disabled={currentPage <= 1 || loading}
                    aria-label="Trang trước"
                    onClick={() => updatePage(currentPage - 1)}
                  >
                    <ChevronLeft size={15} aria-hidden="true" />
                  </button>

                  {buildPaginationPages(currentPage, totalPages).map((token, idx) =>
                    token === 'ellipsis' ? (
                      <span key={`e-${idx}`} className="hs3-page-ellipsis" aria-hidden="true">
                        …
                      </span>
                    ) : (
                      <button
                        key={token}
                        type="button"
                        className={`hs3-page-btn tabular-nums ${token === currentPage ? 'is-active' : ''}`}
                        aria-current={token === currentPage ? 'page' : undefined}
                        disabled={loading}
                        onClick={() => updatePage(token)}
                      >
                        {token}
                      </button>
                    ),
                  )}

                  <button
                    type="button"
                    className="hs3-page-btn"
                    disabled={currentPage >= totalPages || loading}
                    aria-label="Trang sau"
                    onClick={() => updatePage(currentPage + 1)}
                  >
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                </nav>
              )}
            </footer>
          </>
        )}
      </section>
    </div>
  );
}
