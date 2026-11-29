// Chuyển đổi hình/công thức xem trước dạng WMF/EMF trong file Word (.docx) sang PNG an toàn.
import { convertMetafile } from 'emf-converter';
import { MAX_IMAGE_BYTES, sniffImage } from '../shared/docx.mjs';

/**
 * Chuyển buffer WMF/EMF sang PNG (Uint8Array). Trả về null nếu không chuyển được
 * để bộ đọc Word giữ nguyên dấu [hình] / [công thức MathType chưa đọc được].
 * @param {Uint8Array | Buffer} bytes
 * @returns {Promise<Uint8Array | null>}
 */
export async function convertOfficePreview(bytes) {
  if (!bytes || !bytes.length || bytes.length > MAX_IMAGE_BYTES) return null;
  try {
    const converted = await convertMetafile(bytes, { format: 'png' });
    if (!converted?.data?.length || converted.data.length > MAX_IMAGE_BYTES) return null;
    if (sniffImage(converted.data) !== 'image/png') return null;
    return converted.data;
  } catch {
    return null;
  }
}
