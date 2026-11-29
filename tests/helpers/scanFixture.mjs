// Tạo file PDF dạng ảnh scan (không có lớp chữ) dùng cho kiểm thử OCR cục bộ.
import { createCanvas } from '@napi-rs/canvas';
import { PDFDocument } from 'pdf-lib';

/**
 * Tạo PDF 1 trang chỉ gồm ảnh raster chứa 2 câu trắc nghiệm Toán rõ nét (không có text layer).
 * @returns {Promise<Buffer>}
 */
export async function makeScanFixture() {
  const width = 1200;
  const height = 1600;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#111111';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('PHAN I. TRAC NGHIEM NHIEU LUA CHON', 80, 110);

  ctx.font = '28px sans-serif';
  const lines = [
    ['Cau 1. Gia tri cua bieu thuc 2 + 2 bang', 210],
    ['A. 3', 270],
    ['B. 4', 325],
    ['C. 5', 380],
    ['D. 6', 435],
    ['Cau 2. Nghiem cua phuong trinh 2x = 8 la', 590],
    ['A. 2', 650],
    ['B. 4', 705],
    ['C. 6', 760],
    ['D. 8', 815],
  ];

  for (const [text, y] of lines) {
    ctx.fillText(text, 80, y);
  }

  const pngBytes = canvas.toBuffer('image/png');
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const pngImage = await pdf.embedPng(pngBytes);
  page.drawImage(pngImage, { x: 0, y: 0, width: 595, height: 842 });
  return Buffer.from(await pdf.save());
}
