const MAX_PHOTOS = 8;
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export function checkExamPhotos(files: File[]) {
  if (!files.length || files.length > MAX_PHOTOS) throw new Error('Chọn từ 1 đến 8 ảnh theo thứ tự trang.');
  if (files.some(file => !/\.(png|jpe?g)$/i.test(file.name) || !file.size)) {
    throw new Error('Mỗi ảnh phải là file JPG hoặc PNG hợp lệ.');
  }
  if (files.reduce((sum, file) => sum + file.size, 0) > MAX_UPLOAD_BYTES) {
    throw new Error('Tổng dung lượng ảnh tối đa 25 MB. Hãy chia thành nhiều lượt.');
  }
}

export async function photosToPdf(files: File[]) {
  checkExamPhotos(files);
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Trình duyệt không hỗ trợ xử lý ảnh.');
  for (const file of files) {
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new Error('Không đọc được ảnh: ' + file.name);
    }
    try {
      const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(value => value ? resolve(value) : reject(new Error('Không chuyển được ảnh: ' + file.name)), 'image/jpeg', 0.94);
      });
      const image = await pdf.embedJpg(await blob.arrayBuffer());
      const page = pdf.addPage([canvas.width / 3, canvas.height / 3]);
      page.drawImage(image, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
    } finally {
      bitmap.close();
    }
  }
  canvas.width = canvas.height = 0;
  const bytes = await pdf.save();
  if (bytes.byteLength > MAX_UPLOAD_BYTES) throw new Error('PDF tạo từ ảnh vượt 25 MB. Hãy chia thành nhiều lượt.');
  const name = files[0].name.replace(/\.[^.]+$/, '') + '-scan.pdf';
  return new File([new Uint8Array(bytes).buffer], name, { type: 'application/pdf' });
}
