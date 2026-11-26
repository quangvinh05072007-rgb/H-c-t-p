import { useMemo, useState } from 'react';
import { MoreHorizontal, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { get, post } from '../../api';
import { ErrorBox, go, Loading, topicName, useApp, useAsync } from '../../ui/kit';
import { MathText } from '../../ui/MathText';
import { TeacherBankHubTabs } from '../../ui/HubSwitchers';

const TYPE_SHORT: Record<string, string> = { mcq: 'TN', tf: 'Đ/S', short: 'TLN' };
const LEVEL_LABEL: Record<number, string> = { 1: 'Biết', 2: 'Hiểu', 3: 'Vận dụng' };

function tone(n: number) {
  return n === 0 ? 'is-zero' : n < 3 ? 'is-low' : 'is-ok';
}

/** Độ phủ: bảng chuyên đề × mức độ × loại câu, và số đề thi thử ghép được. */
export function BankCoverage() {
  const { data, error, loading, reload } = useAsync(() => get<any>('/api/bank/coverage'), []);
  const [grade, setGrade] = useState<number | 'all'>(12);
  const topics = useMemo(() => (data?.topics ?? []).filter((t: any) => grade === 'all' || t.grade === grade), [data, grade]);

  return (
    <div className="su-page">
      <header className="nx-header">
        <div className="nx-header-main">
          <h1>Độ phủ ngân hàng</h1>
          <p className="nx-header-sub">
            Số câu đã duyệt theo chuyên đề, mức độ và loại câu. Ô đỏ là vị trí cần bổ sung cho ma trận đề.
          </p>
        </div>
        <div className="nx-header-actions">
          <button type="button" className="btn primary" onClick={() => go('/nhap-de')}>
            <Plus size={15} aria-hidden="true" /> Bổ sung câu hỏi
          </button>
        </div>
      </header>

      <TeacherBankHubTabs active="coverage" />

      {loading ? (
        <Loading text="Đang phân tích độ phủ ngân hàng…" />
      ) : error ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : (
        <>
          <section className="nx-stats-strip" aria-label="Thống kê độ phủ">
            <div className="nx-stat-item">
              <span className="nx-stat-label">Đề thi thử ghép được</span>
              <span className="nx-stat-val" style={{ color: data.mockExams > 0 ? 'var(--good)' : 'var(--warn)' }}>
                {data.mockExams}
              </span>
              <span className="nx-stat-sub">Không trùng câu</span>
            </div>
            <div className="nx-stat-item">
              <span className="nx-stat-label">Trắc nghiệm 4 chọn</span>
              <span className="nx-stat-val">{data.byType.mcq}</span>
              <span className="nx-stat-sub">Câu đã duyệt</span>
            </div>
            <div className="nx-stat-item">
              <span className="nx-stat-label">Đúng / Sai &amp; TL ngắn</span>
              <span className="nx-stat-val">{data.byType.tf} · {data.byType.short}</span>
              <span className="nx-stat-sub">Phần II &amp; Phần III</span>
            </div>
            <div className="nx-stat-item">
              <span className="nx-stat-label">Chuyên đề còn mỏng</span>
              <span className="nx-stat-val" style={{ color: data.thin.length > 0 ? 'var(--warn)' : 'var(--good)' }}>
                {data.thin.length}
              </span>
              <span className="nx-stat-sub">Dưới 6 câu duyệt</span>
            </div>
          </section>

          <div className="nx-filter-bar">
            <span className="small strong" style={{ color: 'var(--ink-2)' }}>Khối lớp:</span>
            <select
              className="nx-select"
              value={grade}
              onChange={(e) => setGrade(e.target.value === 'all' ? 'all' : Number(e.target.value))}
              aria-label="Khối lớp"
            >
              <option value={12}>Lớp 12</option>
              <option value={11}>Lớp 11</option>
              <option value={10}>Lớp 10</option>
              <option value="all">Cả 3 khối</option>
            </select>
            <span className="tiny muted" style={{ marginLeft: 'auto' }}>
              TN: trắc nghiệm · Đ/S: đúng/sai · TLN: trả lời ngắn
            </span>
          </div>

          <section className="su-card" style={{ overflowX: 'auto' }} aria-label="Bảng độ phủ">
            <table className="su-cov">
              <thead>
                <tr>
                  <th rowSpan={2} style={{ textAlign: 'left' }}>Chuyên đề</th>
                  {[1, 2, 3].map((lv) => (
                    <th key={lv} colSpan={3}>{LEVEL_LABEL[lv]}</th>
                  ))}
                  <th rowSpan={2}>Tổng</th>
                </tr>
                <tr>
                  {[1, 2, 3].flatMap((lv) => (['mcq', 'tf', 'short'] as const).map((ty) => <th key={`${lv}${ty}`} className="su-cov-sub">{TYPE_SHORT[ty]}</th>))}
                </tr>
              </thead>
              <tbody>
                {topics.map((t: any) => (
                  <tr key={t.code}>
                    <th style={{ textAlign: 'left', fontWeight: 600 }}>
                      <button type="button" className="su-link" style={{ fontWeight: 600, color: 'var(--ink)' }} onClick={() => go(`/ngan-hang?topic=${t.code}`)}>
                        {t.name}
                      </button>
                    </th>
                    {[1, 2, 3].flatMap((lv) =>
                      (['mcq', 'tf', 'short'] as const).map((ty) => (
                        <td key={`${lv}${ty}`} className={`su-cov-cell ${tone(t.levels[lv][ty])}`}>{t.levels[lv][ty]}</td>
                      )),
                    )}
                    <td className="su-cov-total">{t.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}

const ISSUE_TONE: Record<string, string> = {
  'wrong-key': 'is-bad',
  hard: 'is-bad',
  'distractor-wins': 'is-bad',
  incomplete: 'is-warn',
  duplicate: 'is-warn',
  unsure: 'is-warn',
  dead: '',
  easy: '',
};
const ISSUE_FILTERS: [string, string][] = [
  ['all', 'Tất cả vấn đề'],
  ['wrong-key', 'Nghi sai đáp án'],
  ['hard', 'Quá khó'],
  ['distractor-wins', 'Nhiễu thắng đáp án'],
  ['duplicate', 'Trùng câu'],
  ['unsure', 'Nhiều em phân vân'],
  ['dead', 'Nhiễu không ai chọn'],
  ['easy', 'Quá dễ'],
  ['incomplete', 'Thiếu thông tin'],
];

/** Câu cần sửa: nhãn tự động gom từ mọi lần câu được dùng trong bài làm của học sinh. */
export function BankQuality() {
  const { meta, toast } = useApp();
  const { data, error, loading, reload } = useAsync(() => get<any>('/api/bank/quality'), []);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [openMenuId, setOpenMenuId] = useState<number | null>(null);

  const list = useMemo(() => {
    const qStr = search.trim().toLowerCase();
    return (data?.questions ?? []).filter((q: any) => {
      if (filter !== 'all' && !q.issues.some((i: any) => i.code === filter)) return false;
      if (qStr && !`${q.id} ${q.stem} ${topicName(meta, q.topic)}`.toLowerCase().includes(qStr)) return false;
      return true;
    });
  }, [data, filter, search, meta]);

  const archive = async (id: number) => {
    if (!confirm(`Ẩn câu #${id} khỏi ngân hàng? Đề đã dùng câu này vẫn giữ nguyên.`)) return;
    try {
      await post('/api/questions/archive', { ids: [id] });
      toast(`Đã ẩn câu #${id}.`);
      setOpenMenuId(null);
      reload();
    } catch (e: any) {
      toast(e.message);
    }
  };

  return (
    <div className="su-page">
      <header className="nx-header">
        <div className="nx-header-main">
          <h1>Câu hỏi cần rà soát</h1>
          <p className="nx-header-sub">
            Tự động phân tích {data ? `${data.analysedAttempts} bài làm đã nộp` : 'dữ liệu bài làm'} để phát hiện câu nghi sai đáp án, quá khó hoặc trùng lặp.
          </p>
        </div>
        <div className="nx-header-actions">
          <button type="button" className="btn primary" onClick={() => go('/ngan-hang')}>
            Mở ngân hàng câu hỏi
          </button>
        </div>
      </header>

      <TeacherBankHubTabs active="quality" />

      {loading ? (
        <Loading text="Đang phân tích chất lượng câu hỏi…" />
      ) : error ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : (
        <>
          <div className="nx-filter-bar" role="search">
            <label className="nx-search-wrap">
              <Search size={14} aria-hidden="true" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm mã câu, nội dung…"
                aria-label="Tìm câu cần sửa"
              />
              {search && (
                <button type="button" className="nx-search-clear" onClick={() => setSearch('')} aria-label="Xóa tìm kiếm">
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </label>

            <select className="nx-select" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Lọc theo vấn đề">
              {ISSUE_FILTERS.filter(([k]) => k === 'all' || data.counts[k]).map(([k, label]) => (
                <option key={k} value={k}>
                  {label} ({k === 'all' ? data.questions.length : data.counts[k]})
                </option>
              ))}
            </select>

            {(filter !== 'all' || search.trim()) && (
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => {
                  setFilter('all');
                  setSearch('');
                }}
              >
                <X size={13} aria-hidden="true" /> Xóa lọc
              </button>
            )}

            <span className="tiny muted tabular-nums" style={{ marginLeft: 'auto' }}>
              {list.length} câu cần rà soát
            </span>
          </div>

          {list.length === 0 ? (
            <div className="su-card su-empty">
              {data.questions.length === 0
                ? 'Chưa phát hiện câu nào cần sửa. Nhãn cảnh báo sẽ xuất hiện khi câu được dùng trong các bài kiểm tra.'
                : 'Không có câu nào khớp bộ lọc.'}
            </div>
          ) : (
            <section className="su-card su-bank-list" aria-label="Danh sách câu cần sửa">
              {list.map((q: any) => (
                <div key={q.id} className="su-bank-row" style={{ cursor: 'default' }}>
                  <div className="su-row-main">
                    <div className="su-bank-stem"><MathText text={String(q.stem).replace(/\[\[img:\d+\]\]/g, '[hình]').replace(/\s+/g, ' ')} /></div>
                    <div className="su-row-meta tabular-nums">
                      <span className="mono-code">#{q.id}</span>
                      <span>{topicName(meta, q.topic)}</span>
                      <span>· {LEVEL_LABEL[q.level] ?? q.level}</span>
                      {q.uses > 0 && <span>· {q.uses} lượt · đúng {Math.round((q.p ?? 0) * 100)}%</span>}
                      {q.issues.map((i: any) => (
                        <span key={i.code} className={`su-chip ${ISSUE_TONE[i.code] ?? ''}`}>{i.label}</span>
                      ))}
                    </div>
                  </div>
                  <div className="su-bank-actions">
                    <button type="button" className="btn sm" onClick={() => go(`/ngan-hang?edit=${q.id}`)}>
                      Sửa
                    </button>
                    <div className="nx-menu-anchor">
                      <button
                        type="button"
                        className="nx-more-btn"
                        aria-label={`Thao tác câu #${q.id}`}
                        aria-expanded={openMenuId === q.id}
                        onClick={() => setOpenMenuId(openMenuId === q.id ? null : q.id)}
                      >
                        <MoreHorizontal size={15} aria-hidden="true" />
                      </button>
                      {openMenuId === q.id && (
                        <div className="nx-more-menu" role="menu">
                          <button
                            type="button"
                            role="menuitem"
                            className="nx-more-item"
                            onClick={() => {
                              setOpenMenuId(null);
                              go(`/ngan-hang?edit=${q.id}`);
                            }}
                          >
                            <Pencil size={14} aria-hidden="true" /> Mở trình sửa chi tiết
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            className="nx-more-item is-danger"
                            onClick={() => archive(q.id)}
                          >
                            <Trash2 size={14} aria-hidden="true" /> Ẩn khỏi ngân hàng
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}
