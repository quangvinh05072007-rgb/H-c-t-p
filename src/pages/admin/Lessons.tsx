import { useMemo, useState } from 'react';
import { History, Plus, RotateCcw, Search, X } from 'lucide-react';
import { del, get, post } from '../../api';
import { ErrorBox, fmtDateTime, go, Loading, Modal, useApp, useAsync } from '../../ui/kit';

type TopicRow = {
  code: string;
  grade: number;
  name: string;
  imported: { source: string | null; updatedAt: number; updatedBy: string | null } | null;
  versions: number;
};
type Version = { id: number; source: string | null; title: string | null; updatedAt: number; updatedBy: string | null; replacedAt: number };

/** Quản trị nội dung quản lý bài tự học: bố cục full-width 1 bảng duy nhất + thanh lọc ngang. */
export function LessonAdmin() {
  const { toast } = useApp();
  const { data, error, loading, reload } = useAsync(() => get<{ topics: TopicRow[] }>('/api/lessons/manage'), []);
  const [open, setOpen] = useState<TopicRow | null>(null);
  const [grade, setGrade] = useState<'all' | '12' | '11' | '10'>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'imported' | 'default'>('all');
  const [search, setSearch] = useState('');

  const topics = data?.topics ?? [];
  const importedCount = topics.filter((t) => t.imported).length;

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return topics.filter((t) => {
      if (grade !== 'all' && String(t.grade) !== grade) return false;
      if (sourceFilter === 'imported' && !t.imported) return false;
      if (sourceFilter === 'default' && t.imported) return false;
      if (q && !`${t.name} ${t.code} ${t.imported?.source ?? ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [topics, grade, sourceFilter, search]);

  const hasFilters = Boolean(grade !== 'all' || sourceFilter !== 'all' || search.trim());

  const reset = async (t: TopicRow) => {
    if (!window.confirm(`Đưa "${t.name}" về bài mặc định của app? Bài đang dùng được cất vào lịch sử, khôi phục lại được.`)) return;
    try {
      await del(`/api/lessons/${t.code}`);
      toast('Đã đưa về bài mặc định.');
      reload();
    } catch (e: any) {
      toast(e.message);
    }
  };

  return (
    <div className="su-page">
      <header className="nx-header">
        <div className="nx-header-main">
          <h1>Bài tự học</h1>
          <p className="nx-header-sub tabular-nums">
            Lý thuyết và ví dụ học sinh xem ở mục Tự học · {importedCount}/{topics.length} chuyên đề đang dùng bài quản trị biên soạn.
          </p>
        </div>
        <div className="nx-header-actions">
          <button type="button" className="btn primary" onClick={() => go('/nhap-de')}>
            <Plus size={15} aria-hidden="true" /> Nhập bài học
          </button>
        </div>
      </header>

      {loading ? (
        <Loading text="Đang tải danh sách bài tự học…" />
      ) : error ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : (
        <>
          <div className="nx-filter-bar" role="search" aria-label="Lọc bài tự học">
            <label className="nx-search-wrap">
              <Search size={14} aria-hidden="true" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm chuyên đề…"
                aria-label="Tìm chuyên đề"
              />
              {search && (
                <button type="button" className="nx-search-clear" onClick={() => setSearch('')} aria-label="Xóa tìm kiếm">
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </label>

            <select className="nx-select" value={grade} onChange={(e) => setGrade(e.target.value as any)} aria-label="Khối lớp">
              <option value="all">Tất cả khối</option>
              <option value="12">Lớp 12</option>
              <option value="11">Lớp 11</option>
              <option value="10">Lớp 10</option>
            </select>

            <select className="nx-select" value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value as any)} aria-label="Nguồn bài học">
              <option value="all">Mọi nguồn</option>
              <option value="imported">Bài quản trị biên soạn</option>
              <option value="default">Bài mặc định</option>
            </select>

            {hasFilters && (
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => {
                  setGrade('all');
                  setSourceFilter('all');
                  setSearch('');
                }}
              >
                <X size={13} aria-hidden="true" /> Xóa lọc
              </button>
            )}

            <span className="tiny muted tabular-nums" style={{ marginLeft: 'auto' }}>
              {shown.length}/{topics.length} chuyên đề
            </span>
          </div>

          {shown.length === 0 ? (
            <div className="su-card su-empty">Không có chuyên đề nào khớp bộ lọc.</div>
          ) : (
            <div className="su-card table-wrap" style={{ padding: 0, overflow: 'hidden' }}>
              <table className="t" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th style={{ width: 92 }}>Khối</th>
                    <th>Chuyên đề</th>
                    <th>Bài đang dùng</th>
                    <th style={{ width: 130 }}>Lịch sử</th>
                    <th style={{ width: 140, textAlign: 'right' }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((t) => (
                    <tr key={t.code}>
                      <td className="tabular-nums" style={{ color: 'var(--ink-2)', fontWeight: 600 }}>Lớp {t.grade}</td>
                      <td className="strong" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 360 }} title={t.name}>
                        {t.name}
                      </td>
                      <td>
                        {t.imported ? (
                          <span className="small">
                            <span style={{ color: 'var(--good)', fontWeight: 600 }}>Đã nhập</span>
                            <span className="muted tabular-nums">
                              {' · '}{fmtDateTime(t.imported.updatedAt)}
                              {t.imported.updatedBy ? ` · ${t.imported.updatedBy}` : ''}
                              {t.imported.source ? ` · ${t.imported.source.replace(/^Gói nhập: /, '')}` : ''}
                            </span>
                          </span>
                        ) : (
                          <span className="small muted">Bài mặc định chuẩn GDPT 2018</span>
                        )}
                      </td>
                      <td>
                        {t.versions > 0 ? (
                          <button type="button" className="btn ghost sm" onClick={() => setOpen(t)}>
                            <History size={13} aria-hidden="true" /> {t.versions} bản cũ
                          </button>
                        ) : (
                          <span className="small muted">—</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {t.imported ? (
                          <button type="button" className="btn sm" onClick={() => reset(t)}>
                            <RotateCcw size={13} aria-hidden="true" /> Về mặc định
                          </button>
                        ) : (
                          <button type="button" className="btn ghost sm" onClick={() => go('/nhap-de')}>
                            Cập nhật
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {open && (
        <LessonHistory
          topic={open}
          onClose={() => setOpen(null)}
          onRestored={() => {
            setOpen(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

function LessonHistory({ topic, onClose, onRestored }: { topic: TopicRow; onClose: () => void; onRestored: () => void }) {
  const { toast } = useApp();
  const { data, error, loading, reload } = useAsync(() => get<{ versions: Version[] }>(`/api/lessons/${topic.code}/versions`), [topic.code]);
  const restore = async (v: Version) => {
    if (!window.confirm('Dùng lại bản này? Bài đang dùng được cất vào lịch sử.')) return;
    try {
      await post(`/api/lessons/${topic.code}/restore`, { versionId: v.id });
      toast('Đã khôi phục bài học.');
      onRestored();
    } catch (e: any) {
      toast(e.message);
    }
  };
  return (
    <Modal title={`Lịch sử bài học: ${topic.name}`} onClose={onClose} width={640}>
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : (
        <table className="t">
          <thead>
            <tr>
              <th>Bản</th>
              <th>Dùng đến</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data!.versions.map((v) => (
              <tr key={v.id}>
                <td>
                  <div className="small">
                    {fmtDateTime(v.updatedAt)}
                    {v.updatedBy ? ` · ${v.updatedBy}` : ''}
                  </div>
                  <div className="small muted">{v.source ? v.source.replace(/^Gói nhập: /, '') : 'Không rõ nguồn'}</div>
                  {v.title && <div className="small muted">{v.title}</div>}
                </td>
                <td className="small">{fmtDateTime(v.replacedAt)}</td>
                <td style={{ textAlign: 'right' }}>
                  <button type="button" className="btn sm" onClick={() => restore(v)}>
                    Dùng lại
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}
