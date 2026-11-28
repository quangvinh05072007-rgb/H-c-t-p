/**
 * Pure helper utilities for Admin-managed topic study material files
 * (PDF / PNG / JPG) and document viewer controls.
 */

export type TopicMaterialMeta = {
  id: number;
  topic: string;
  documentId: number;
  title: string;
  fileName: string;
  mime: string;
  size: number;
  pageCount: number | null;
  uploadedBy: string | null;
  updatedAt: number;
  url: string;
};

export const MAX_MATERIAL_BYTES = 20 * 1024 * 1024;
export const MIN_READER_ZOOM = 70;
export const MAX_READER_ZOOM = 180;
export const ZOOM_STEP = 15;

export function detectMaterialKind(mime?: string | null, fileName?: string | null): 'pdf' | 'image' | 'other' {
  const m = String(mime ?? '').toLowerCase();
  const n = String(fileName ?? '').toLowerCase();
  if (m === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
  if (m === 'image/png' || m === 'image/jpeg' || /\.(png|jpe?g)$/.test(n)) return 'image';
  return 'other';
}

export function formatFileSize(bytes?: number | null): string {
  const n = Number(bytes ?? 0);
  if (!Number.isFinite(n) || n <= 0) return '0 KB';
  if (n < 1024) return `${Math.round(n)} B`;
  const kb = n / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1).replace('.', ',')} MB`;
}

export function clampReaderZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 100;
  return Math.max(MIN_READER_ZOOM, Math.min(MAX_READER_ZOOM, Math.round(zoom)));
}

export function clampReaderPage(page: number, totalPages: number): number {
  const total = Math.max(1, Math.floor(Number(totalPages) || 1));
  if (!Number.isFinite(page)) return 1;
  return Math.max(1, Math.min(total, Math.floor(page)));
}

export function validateMaterialUploadFile(file: { name: string; size: number; type?: string }): string | null {
  if (!file || !file.name) return 'Vui lòng chọn tệp tài liệu hợp lệ.';
  const kind = detectMaterialKind(file.type, file.name);
  if (kind === 'other') {
    return 'Chỉ hỗ trợ tải lên tệp PDF hoặc hình ảnh PNG, JPG.';
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return 'Tệp tải lên đang trống.';
  }
  if (file.size > MAX_MATERIAL_BYTES) {
    return 'Dung lượng tệp vượt quá giới hạn 20 MB.';
  }
  return null;
}

export function materialKindLabel(mime?: string | null, fileName?: string | null): string {
  const kind = detectMaterialKind(mime, fileName);
  if (kind === 'pdf') return 'PDF';
  if (kind === 'image') return 'Hình ảnh';
  return 'Tài liệu';
}
