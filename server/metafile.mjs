/** Convert Office previews to passive PNG; never execute embedded OLE objects. */
export async function convertOfficePreview(bytes) {
  const { convertMetafile, getMetafileInfo } = await import('emf-converter');
  const info = await getMetafileInfo(bytes);
  if (!info || info.width <= 0 || info.height <= 0 || info.width * info.height > 16_000_000) return null;
  const result = await convertMetafile(bytes, { format: 'png', maxWidth: 1800, maxHeight: 1800,
    dpiScale: 1, timeoutMs: 1500 });
  return result?.data ?? null;
}
