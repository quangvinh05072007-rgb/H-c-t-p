import { createCanvas } from '@napi-rs/canvas';
import { PDFDocument } from 'pdf-lib';

function renderScan() {
  const canvas=createCanvas(1200,800),ctx=canvas.getContext('2d');
  ctx.fillStyle='white';ctx.fillRect(0,0,1200,800);ctx.fillStyle='black';ctx.font='38px sans-serif';
  ['PHAN I. Tra loi tu cau 1 den cau 2.','Cau 1. Tinh 1 + 1.','A. 1    B. 2    C. 3    D. 4','Cau 2. Tinh 3 - 1.','A. 1    B. 2    C. 3    D. 4','HET']
    .forEach((line,i)=>ctx.fillText(line,60,80+i*110));
  return canvas;
}

export function makeScanPhoto() {
  return renderScan().toBuffer('image/png');
}

export async function makeScanFixture() {
  const pdf=await PDFDocument.create();const page=pdf.addPage([600,400]);
  const png=await pdf.embedPng(makeScanPhoto());
  page.drawImage(png,{x:0,y:0,width:600,height:400});
  return Buffer.from(await pdf.save());
}
