import { MAX_IMAGE_BYTES, sniffImage } from '../shared/docx.mjs';

/** Convert Office previews to passive PNG; never execute embedded OLE objects. */
export async function convertOfficePreview(bytes) {
  if (!bytes?.length || bytes.length > MAX_IMAGE_BYTES) return null;
  try {
    return await renderPreview(bytes);
  } catch {
    return null;
  }
}

async function renderPreview(bytes) {
  const { convertMetafile, getMetafileInfo } = await import('emf-converter');
  const info = await getMetafileInfo(bytes);
  if (!info || info.width <= 0 || info.height <= 0 || info.width * info.height > 16_000_000) return null;
  const result = await convertMetafile(bytes, { format: 'png', maxWidth: 1800, maxHeight: 1800,
    dpiScale: 1, timeoutMs: 1500 });
  const data = result?.data;
  return data?.length <= MAX_IMAGE_BYTES && sniffImage(data) === 'image/png' ? data : null;
}
