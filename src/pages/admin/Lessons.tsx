import { useMemo, useRef, useState } from 'react';
import { Eye, FileText, Search, Trash2, Upload, X } from 'lucide-react';
import { api, del, get } from '../../api';
import { ErrorBox, fmtDateTime, Loading, Modal, useApp, useAsync } from '../../ui/kit';
import { TopicMaterialReader } from '../../ui/selfstudy/TopicMaterialReader';
import {
  formatFileSize,
  materialKindLabel,
  TopicMaterialMeta,
  validateMaterialUploadFile,
} from '../../utils/topicMaterialHelpers';

type TopicRow = {
  code: string;
  grade: number;
  name: string;
  material: TopicMaterialMeta | null;
};

/** Quản trị nội dung quản lý file tài liệu học tập (PDF / Ảnh) cho từng chuyên đề. */
export function LessonAdmin() {
  const { toast } = useApp();
  const { data, error, loading, reload } = useAsync(
    () => get<{ topics: TopicRow[] }>('/api/lessons/manage'),
    [],
  );

  const [grade, setGrade] = useState<'all' | '12' | '11' | '10'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'uploaded' | 'missing'>('all');
  const [search, setSearch] = useState('');
  const [uploadingCode, setUploadingCode] = useState<string | null>(null);
  const [previewTopic, setPreviewTopic] = useState<TopicRow | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<TopicRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const targetTopicRef = useRef<TopicRow | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const topics = data?.topics ?? [];
  const uploadedCount = topics.filter((t) => Boolean(t.material)).length;

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return topics.filter((t) => {
      if (grade !== 'all' && String(t.grade) !== grade) return false;
      if (statusFilter === 'uploaded' && !t.material) return false;
      if (statusFilter === 'missing' && t.material) return false;
      if (
        q &&
        !`${t.name} ${t.code} ${t.material?.fileName ?? ''}`.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [topics, grade, statusFilter, search]);

  const hasFilters = Boolean(grade !== 'all' || statusFilter !== 'all' || search.trim());

  const triggerUpload = (topic: TopicRow) => {
    targetTopicRef.current = topic;
    fileInputRef.current?.click();
  };

  const handleFileSelected = async (file: File) => {
    const topic = targetTopicRef.current;
    if (!topic) return;
    const errMsg = validateMaterialUploadFile(file);
    if (errMsg) {
      toast(errMsg);
      return;
    }
    setUploadingCode(topic.code);
    try {
      const qs = new URLSearchParams({
        filename: file.name,
        title: topic.name,
      }).toString();
      await api(
        'POST',
        `/api/admin/lessons/${encodeURIComponent(topic.code)}/material?${qs}`,
        undefined,
        { raw: file, timeoutMs: 120000 },
      );
      toast(`Đã tải lên tài liệu cho "${topic.name}".`);
      reload();
    } catch (e: any) {
      toast(e?.message || 'Không thể tải lên tài liệu.');
    } finally {
      setUploadingCode(null);
      targetTopicRef.current = null;
    }
  };

  const handleDeleteMaterial = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await del(`/api/admin/lessons/${encodeURIComponent(confirmDelete.code)}/material`);
      toast(`Đã gỡ tài liệu của "${confirmDelete.name}".`);
      setConfirmDelete(null);
      reload();
    } catch (e: any) {
      toast(e?.message || 'Không thể xóa tài liệu.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="su-page">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,image/png,image/jpeg,.pdf,.png,.jpg,.jpeg"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) handleFileSelected(f);
        }}
      />

      <header className="nx-header">
        <div className="nx-header-main">
          <h1>Tài liệu chuyên đề</h1>
          <p className="nx-header-sub tabular-nums">
            Tải lên file PDF hoặc hình ảnh kiến thức để học sinh đọc trực tiếp trong mục Chuyên đề · {uploadedCount}/{topics.length} chuyên đề đã có tài liệu.
          </p>
        </div>
      </header>

      {loading ? (
        <Loading text="Đang tải danh sách chuyên đề…" />
      ) : error ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : (
        <>
          <div className="nx-filter-bar" role="search" aria-label="Lọc tài liệu chuyên đề">
            <label className="nx-search-wrap">
              <Search size={14} aria-hidden="true" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm chuyên đề hoặc tên file…"
                aria-label="Tìm chuyên đề"
              />
              {search && (
                <button
                  type="button"
                  className="nx-search-clear"
                  onClick={() => setSearch('')}
                  aria-label="Xóa tìm kiếm"
                >
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </label>

            <select
              className="nx-select"
              value={grade}
              onChange={(e) => setGrade(e.target.value as any)}
              aria-label="Khối lớp"
            >
              <option value="all">Tất cả khối</option>
              <option value="12">Lớp 12</option>
              <option value="11">Lớp 11</option>
              <option value="10">Lớp 10</option>
            </select>

            <select
              className="nx-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              aria-label="Trạng thái tài liệu"
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="uploaded">Đã có tài liệu</option>
              <option value="missing">Chưa có tài liệu</option>
            </select>

            {hasFilters && (
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => {
                  setGrade('all');
                  setStatusFilter('all');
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
                    <th style={{ width: 88 }}>Khối</th>
                    <th>Chuyên đề</th>
                    <th>Tài liệu kiến thức</th>
                    <th style={{ width: 220, textAlign: 'right' }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((t) => {
                    const m = t.material;
                    const isUploading = uploadingCode === t.code;
                    return (
                      <tr key={t.code}>
                        <td className="tabular-nums" style={{ color: 'var(--ink-2)', fontWeight: 600 }}>
                          Lớp {t.grade}
                        </td>
                        <td
                          className="strong"
                          style={{ maxWidth: 340, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                          title={t.name}
                        >
                          {t.name}
                        </td>
                        <td>
                          {m ? (
                            <div className="small" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, color: 'var(--ink)' }}>
                                <FileText size={13} aria-hidden="true" style={{ color: 'var(--primary)', flexShrink: 0 }} />
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 320 }} title={m.fileName}>
                                  {m.fileName}
                                </span>
                              </span>
                              <span className="tiny muted tabular-nums">
                                {materialKindLabel(m.mime, m.fileName)}
                                {m.pageCount ? ` · ${m.pageCount} trang` : ''}
                                {` · ${formatFileSize(m.size)}`}
                                {` · ${fmtDateTime(m.updatedAt)}`}
                              </span>
                            </div>
                          ) : (
                            <span className="small muted">Chưa tải tài liệu</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            {m && (
                              <button
                                type="button"
                                className="btn ghost sm"
                                onClick={() => setPreviewTopic(t)}
                                title="Xem trước tài liệu"
                              >
                                <Eye size={13} aria-hidden="true" />
                                <span>Xem</span>
                              </button>
                            )}
                            <button
                              type="button"
                              className={`btn sm ${m ? '' : 'primary'}`}
                              disabled={isUploading}
                              onClick={() => triggerUpload(t)}
                            >
                              <Upload size={13} aria-hidden="true" />
                              <span>{isUploading ? 'Đang tải…' : m ? 'Đổi file' : 'Tải lên'}</span>
                            </button>
                            {m && (
                              <button
                                type="button"
                                className="btn ghost sm"
                                onClick={() => setConfirmDelete(t)}
                                aria-label={`Gỡ tài liệu ${t.name}`}
                                title="Gỡ tài liệu"
                                style={{ color: 'var(--bad)' }}
                              >
                                <Trash2 size={13} aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {previewTopic && (
        <Modal
          title={`Xem trước tài liệu: ${previewTopic.name}`}
          onClose={() => setPreviewTopic(null)}
          width={920}
        >
          <TopicMaterialReader
            material={previewTopic.material}
            topicName={previewTopic.name}
          />
        </Modal>
      )}

      {confirmDelete && (
        <Modal title="Gỡ tài liệu chuyên đề?" onClose={() => setConfirmDelete(null)} width={440}>
          <p style={{ margin: '0 0 16px', fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.6 }}>
            Tài liệu <strong>{confirmDelete.material?.fileName}</strong> sẽ được gỡ khỏi chuyên đề{' '}
            <strong>{confirmDelete.name}</strong>. Bạn có thể tải lại file khác bất kỳ lúc nào.
          </p>
          <div className="row end" style={{ gap: 8 }}>
            <button type="button" className="btn ghost sm" onClick={() => setConfirmDelete(null)}>
              Hủy
            </button>
            <button
              type="button"
              className="btn sm"
              style={{ background: 'var(--bad)', color: '#fff', borderColor: 'var(--bad)' }}
              disabled={deleting}
              onClick={handleDeleteMaterial}
            >
              {deleting ? 'Đang gỡ…' : 'Gỡ tài liệu'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
