import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import assert from 'node:assert/strict';
import http from 'node:http';
import JSZip from 'jszip';
import { makeScanFixture } from './helpers/scanFixture.mjs';
import { readDocx } from '../shared/docx.mjs';
import { importProblems, matchImportKey } from '../shared/importQuality.mjs';
import { parseAnswerFileText, applyAnswerEntries } from '../shared/parse.mjs';
import { convertOfficePreview } from '../server/metafile.mjs';
import { locateScanQuestions, scanNumberingProblems } from '../server/scan-import.mjs';
import { runImportFile } from '../server/import-runner.mjs';
import { createApp } from '../server/app.mjs';
import { seedSample, SAMPLE_PASSWORD } from '../server/seed.mjs';

const question = { type: 'mcq', stem: 'Đạo hàm của x bình phương là gì?', options: ['2x','x','2','1'], answer: 0, topic: 'T11.DAOHAM', level: 1 };

test('PDF image mode sends cropped question images and source pages through the worker', async () => {
  const bytes = readFileSync(new URL('./fixtures/de-xuat-tu-word.pdf', import.meta.url));
  const result = await runImportFile('de.pdf', bytes, { pdfImages: true });
  assert.equal(result.info.engine, 'Ảnh cắt từ PDF');
  assert.deepEqual(result.questions.map(q => [q.type, q.sourcePage, q.answer]), [['mcq', 1, null], ['short', 1, '1']]);
  for (const q of result.questions) {
    assert.match(q.stem, /^\[\[img:\w+\]\]$/);
    assert.equal(q.stem, q.sourceStem);
    assert.ok(importProblems(q).includes('Cần đối chiếu ảnh gốc'));
  }
  assert.equal(result.images.length, 2);
  assert.ok(result.images.every(image => image.data.subarray(0, 4).equals(Buffer.from([137, 80, 78, 71]))));
});

test('mixed PDF uses OCR on scan pages, reads columns in order and reuses the shared passage', async () => {
  const pdf = await PDFDocument.create();
  const first = pdf.addPage([600, 800]);
  const text = (value, x, y) => first.drawText(value, { x, y, size: 12 });
  text('Read the following passage carefully and answer questions 1 to 3.', 35, 755);
  text('This shared reading passage stretches across the page above both columns.', 35, 725);
  text('Question 1: First column.', 35, 680);
  text('A. Alpha    B. Beta', 35, 652);
  first.drawText('Answer: A', { x: 35, y: 638, size: 12, color: rgb(0, 0, 1) });
  text('Question 2: Still in the left column.', 35, 610);
  text('A. Red    B. Green', 35, 580);
  text('Question 3: At the top of the right column.', 322, 680);
  first.drawRectangle({ x: 345, y: 625, width: 90, height: 28, color: rgb(1, 0, 0) });
  const raster = createCanvas(1200, 1600);
  const ctx = raster.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, raster.width, raster.height);
  ctx.fillStyle = '#000'; ctx.font = '40px sans-serif';
  ['A. This is the continuation of question three.', 'B. Another answer choice.', 'Cau 4. Tinh 1 + 1.', 'A. 1    B. 2    C. 3    D. 4', 'HET']
    .forEach((line, i) => ctx.fillText(line, 60, 140 + i * 140));
  const second = pdf.addPage([600, 800]);
  second.drawImage(await pdf.embedPng(raster.toBuffer('image/png')), { x: 0, y: 0, width: 600, height: 800 });
  second.drawText('Selectable document header above the scanned questions', { x: 30, y: 785, size: 9 });

  const result = await runImportFile('mixed.pdf', Buffer.from(await pdf.save()), { pdfImages: true });
  assert.deepEqual(result.info.scannedPages, [2]);
  assert.equal(result.info.sharedPassages, 1);
  assert.deepEqual(result.questions.map(q => [q.num, q.sourcePage]), [[1, 1], [2, 1], [3, 1], [4, 2]]);
  const [q1, q2, q3, q4] = result.questions;
  assert.ok(q1.sharedStem && q1.sharedStem === q2.sharedStem && q2.sharedStem === q3.sharedStem);
  assert.equal(q4.sharedStem, undefined);
  assert.equal(q1.answer, 0);
  assert.equal(q2.answer, null);
  assert.equal(q1.ocrText, undefined);
  assert.match(q3.ocrText, /continuation of question three/i);
  assert.equal(q3.stem.slice(q3.sharedStem.length).match(/\[\[img:/g).length, 2);
  const ownImage = async q => {
    const key = q.stem.slice(q.sharedStem.length).match(/\[\[img:(\w+)\]\]/)[1];
    return loadImage(result.images.find(image => image.key === key).data);
  };
  const left = await ownImage(q1);
  const right = await ownImage(q3);
  assert.ok(left.width < 1000 && right.width < 1000);
  const leftPixels = createCanvas(left.width, left.height).getContext('2d');
  leftPixels.drawImage(left, 0, 0);
  const leftRgba = leftPixels.getImageData(0, 0, left.width, left.height).data;
  assert.equal(leftRgba.some((v, i) => i % 4 === 2 && v > 240 && leftRgba[i - 1] < 10 && leftRgba[i - 2] < 10), false);
  const pixels = createCanvas(right.width, right.height).getContext('2d');
  pixels.drawImage(right, 0, 0);
  const rgba = pixels.getImageData(0, 0, right.width, right.height).data;
  assert.ok(rgba.some((v, i) => i % 4 === 0 && v > 240 && rgba[i + 1] < 10 && rgba[i + 2] < 10));
});

test('key files preserve decimal dots, decimal commas, fractions and compact TF', () => {
  const entries = parseAnswerFileText('PHẦN III\n1. -0.25\n2. 1/2\n3. 2,75\nPHẦN II\n1. TFTF');
  assert.deepEqual(entries.map(e => [e.part, e.num, e.kind, e.value]), [
    ['III',1,'short','-0.25'], ['III',2,'short','1/2'], ['III',3,'short','2,75'], ['II',1,'tf',[true,false,true,false]],
  ]);
});

test('key matching follows original numbers after reordering and refuses duplicate source numbers', () => {
  const questions = [{ ...question, num: 2, part: 'I' }, { ...question, num: 1, part: 'I' }];
  const entries = [{ num: 1, part: 'I', kind: 'mcq', value: 1 }];
  assert.equal(matchImportKey(questions, entries)[0].index, 1);
  assert.equal(matchImportKey(questions, entries)[0].safe, true);
  const ambiguous = [...questions, { ...questions[1] }];
  assert.equal(matchImportKey(ambiguous, entries)[0].safe, false);
  assert.equal(applyAnswerEntries(ambiguous, entries).applied, 0);
  assert.equal(matchImportKey(questions, [...entries, ...entries]).every(e => !e.safe), true);
  const unnumberedKey = [{ num: 1, kind: 'mcq', value: 1 }];
  assert.equal(matchImportKey([{ ...question, num: 5 }], unnumberedKey)[0].safe, false);
  assert.equal(matchImportKey([question], unnumberedKey)[0].safe, true);
});

test('unresolved formulas, figures, partial TF and unchecked scans cannot become ready', () => {
  assert.ok(importProblems({ ...question, stem: '[hình]' }).length);
  assert.ok(importProblems({ ...question, stem: '[công thức MathType chưa đọc được]' }).length);
  assert.ok(importProblems({ ...question, type: 'tf', answer: [true,false] }).includes('Thiếu đáp án'));
  assert.ok(importProblems({ ...question, ocrText: 'OCR', sourceReviewed: 'true' }).includes('Cần đối chiếu ảnh gốc'));
  assert.deepEqual(importProblems({ ...question, ocrText: 'OCR', sourceReviewed: true }), []);
  assert.ok(importProblems({ ...question, visualMath: true }).includes('Cần đối chiếu ảnh gốc'));
});

function wmfRectangle() {
  const record = (fn, values = []) => {
    const b = Buffer.alloc(6 + values.length * 2); b.writeUInt32LE(3 + values.length); b.writeUInt16LE(fn,4);
    values.forEach((v,i) => b.writeInt16LE(v,6+i*2)); return b;
  };
  const records = [record(0x020b,[0,0]), record(0x020c,[1000,2000]), record(0x041b,[900,1900,100,100]), record(0)];
  const placeable = Buffer.alloc(22); placeable.writeUInt32LE(0x9ac6cdd7); placeable.writeInt16LE(2000,10); placeable.writeInt16LE(1000,12); placeable.writeUInt16LE(1440,14);
  let checksum = 0; for (let i=0;i<10;i++) checksum ^= placeable.readUInt16LE(i*2); placeable.writeUInt16LE(checksum,20);
  const header = Buffer.alloc(18); header.writeUInt16LE(1); header.writeUInt16LE(9,2); header.writeUInt16LE(0x300,4);
  header.writeUInt32LE(9+records.reduce((n,r)=>n+r.length/2,0),6); header.writeUInt16LE(1,10); header.writeUInt32LE(7,12);
  return Buffer.concat([placeable,header,...records]);
}

test('legacy MathType objects use passive WMF previews without executing their OLE data', async () => {
  const zip = new JSZip();
  zip.file('word/document.xml', '<w:document xmlns:w="w" xmlns:v="v" xmlns:o="o" xmlns:r="r"><w:body><w:p><w:r><w:t>Câu 1. </w:t><w:object><v:shape style="width:24pt;height:20pt"><v:imagedata r:id="preview"/></v:shape><o:OLEObject ProgID="Equation.DSMT4" r:id="binary"/></w:object></w:r></w:p></w:body></w:document>');
  zip.file('word/_rels/document.xml.rels','<Relationships><Relationship Id="preview" Target="media/preview.wmf"/><Relationship Id="binary" Target="embeddings/never-execute.bin"/></Relationships>');
  zip.file('word/media/preview.wmf', wmfRectangle());
  zip.file('word/embeddings/never-execute.bin', 'untrusted executable content must not run');
  const result = await readDocx(await zip.generateAsync({ type: 'nodebuffer' }), { convertImage: convertOfficePreview });
  assert.equal(result.stats.oleEquations, 1);
  assert.equal(result.stats.preservedEquations, 1);
  assert.equal(result.stats.convertedMetafiles, 1);
  assert.equal(result.images[0].mime, 'image/png');
  assert.match(result.text, /\[\[img:/);
  assert.doesNotMatch(result.text, /chưa đọc được/);
});

test('scan boundaries handle comma labels, OCR Gâu and the III heading with a missing stroke', () => {
  const line = (text, y) => ({ text, bbox: { y0: y, y1: y+20 } });
  const q = locateScanQuestions([{ height: 700, lines: [line('PHẦN II. từ câu 1 đến câu 4',10), line('Câu 4, Cho bảng số liệu',60), line('PHẦN II. từ câu 1 đến câu 6',220), line('Gâu I. Tính thể tích',270), line('HẾT',500)] }]);
  assert.deepEqual(q.map(q => [q.part,q.num,q.type]), [['II',4,'tf'],['III',1,'short']]);
  assert.equal(q[0].end.y, 212);
  assert.ok(q[1].end.y < 500);
  assert.deepEqual(scanNumberingProblems([{ lines: [line('PHẦN I. từ câu 1 đến câu 2',0)] }], [{part:'I',num:2}]), ['I-1']);
});

async function fixture(t, config = {}) {
  const app = createApp({ ...config, importRunner: async () => ({ questions: [{ ...question }], warnings: [], info: { kind: 'txt' } }), ...config });
  seedSample(app);
  const server = http.createServer(app.handle); await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(async () => { await app.importJobs.close(); await new Promise(r=>server.close(r)); app.db.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  async function client(username) {
    const login = await fetch(base+'/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username,password:SAMPLE_PASSWORD})});
    assert.equal(login.status,200); const cookie=login.headers.get('set-cookie').split(';')[0];
    return async(method,path,body,raw) => {
      const r=await fetch(base+path,{method,headers:{cookie,'content-type':raw?'application/octet-stream':'application/json',...(raw?{'x-smartexam':'1'}:{})},body:raw??(body===undefined?undefined:JSON.stringify(body))});
      return {status:r.status,data:r.headers.get('content-type')?.includes('json')?await r.json():Buffer.from(await r.arrayBuffer())};
    };
  }
  return {app,client,teacher:await client('gv.lan')};
}

test('teacher background jobs retain the original, isolate owners and save a retry only once', async t => {
  const f=await fixture(t); const other=await f.client('gv.minh'), student=await f.client('hs.an.nm');
  const source=Buffer.from('Câu 1. Test original');
  const created=await f.teacher('POST','/api/exams/import-jobs?filename=original.txt',undefined,source);
  assert.equal(created.status,200); let job;
  for(let i=0;i<100;i++){job=(await f.teacher('GET',`/api/exams/import-jobs/${created.data.id}`)).data.job;if(job.state==='completed')break;await new Promise(r=>setTimeout(r,10));}
  assert.equal(job.state,'completed');
  assert.ok((await f.teacher('GET','/api/exams/import-jobs')).data.jobs.some(j=>j.id===job.id));
  assert.ok(!(await other('GET','/api/exams/import-jobs')).data.jobs.some(j=>j.id===job.id));
  assert.equal((await other('GET',`/api/exams/import-jobs/${job.id}`)).status,404);
  assert.equal((await student('GET',`/api/exams/import-jobs/${job.id}`)).status,403);
  assert.deepEqual((await f.teacher('GET',`/api/documents/${job.result.documentId}`)).data,source);
  const payload={jobId:job.id,documentId:job.result.documentId,questions:job.result.questions,createExam:{title:'Retry safe import',durationMin:45}};
  const first=await f.teacher('POST','/api/exams/import-word/save',payload);
  assert.equal(first.status,200);
  assert.deepEqual(await f.teacher('POST','/api/exams/import-word/save',payload),first);
  assert.equal((await f.teacher('POST','/api/exams/import-word/save',{...payload,createExam:{title:'Changed retry',durationMin:45}})).status,409);
  assert.equal(f.app.db.get('SELECT COUNT(*) n FROM exams WHERE title=?','Retry safe import').n,1);
  assert.ok(!(await f.teacher('GET','/api/exams/import-jobs')).data.jobs.some(j=>j.id===job.id));
});

test('server rejects unresolved imports instead of publishing a partial exam', async t => {
  const f=await fixture(t);const admin=await f.client('admin');
  const bad={...question,stem:'Bài có [hình] chưa nhập được'};
  assert.equal((await f.teacher('POST','/api/exams/import-word/save',{questions:[bad],createExam:{title:'Unsafe',durationMin:45}})).status,400);
  const before=f.app.db.get('SELECT COUNT(*) n FROM questions').n;
  assert.equal((await admin('POST','/api/import/commit',{questions:[question,bad],createExam:{title:'Partial',durationMin:45}})).status,400);
  assert.equal(f.app.db.get('SELECT COUNT(*) n FROM questions').n,before);
  const draft=await admin('POST','/api/import/commit',{questions:[bad]});assert.equal(draft.status,200);assert.equal(draft.data.drafts,1);
});

test('cancelling an import keeps the HTTP server responsive and does not save late parser output', async t => {
  let release;
  const f=await fixture(t,{importRunner:async()=>new Promise(resolve=>{release=resolve;})});
  const before=f.app.db.get('SELECT COUNT(*) n FROM documents').n;
  const created=await f.teacher('POST','/api/exams/import-jobs?filename=pending.txt',undefined,Buffer.from('pending'));
  for(let i=0;i<100&&!release;i++)await new Promise(r=>setTimeout(r,5));
  assert.ok(release);
  assert.equal((await f.teacher('GET','/api/health')).status,200);
  assert.equal((await f.teacher('POST',`/api/exams/import-jobs/${created.data.id}/cancel`,{})).status,200);
  release({questions:[question],warnings:[],info:{kind:'txt'}});
  await new Promise(r=>setTimeout(r,20));
  const job=(await f.teacher('GET',`/api/exams/import-jobs/${created.data.id}`)).data.job;
  assert.equal(job.state,'cancelled');assert.equal(job.result,null);
  assert.equal(f.app.db.get('SELECT COUNT(*) n FROM documents').n,before);
});

test('PDF scan OCR is local, preserves source crops and never invents answers', {timeout:45000}, async () => {
  const bytes = await makeScanFixture();
  await assert.rejects(runImportFile('scan.pdf',bytes),e=>e.extra?.code==='PDF_SCAN_REQUIRES_OCR');
  const result=await runImportFile('scan.pdf',bytes,{scanOcr:true});
  assert.equal(result.questions.length,2);
  assert.equal(result.info.kind,'pdf-scan');
  for(const q of result.questions){assert.equal(q.answer,null);assert.equal(q.sourceReviewed,false);assert.match(q.sourceStem,/\[\[img:/);assert.ok(q.ocrText);}
  assert.ok(result.images.every(im=>im.mime==='image/png'&&im.data.length>100));
});

test('Mixed content on one page recovers a raster question when the native anchors are incomplete', async () => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([600, 800]);
  page.drawText('PHAN I. Tra loi tu cau 1 den cau 2.', { x: 35, y: 748, size: 19 });
  page.drawText('Cau 1. Tinh 1 + 1.', { x: 35, y: 675, size: 22 });
  page.drawText('A. 1      B. 2      C. 3      D. 4', { x: 35, y: 625, size: 18 });
  const canvas = createCanvas(1000, 370);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'white'; ctx.fillRect(0, 0, 1000, 370);
  ctx.fillStyle = 'black'; ctx.font = '44px sans-serif';
  ctx.fillText('Cau 2. Tinh 3 - 1.', 35, 92);
  ctx.fillText('A. 1      B. 2      C. 3      D. 4', 35, 195);
  page.drawImage(await pdf.embedPng(canvas.toBuffer('image/png')), { x: 20, y: 370, width: 540, height: 200 });
  const result = await runImportFile('same-page.pdf', Buffer.from(await pdf.save()), { pdfImages: true });
  assert.deepEqual(result.questions.map(q => [q.num, q.sourcePage, q.answer]), [[1, 1, null], [2, 1, null]]);
  assert.deepEqual(result.info.scannedPages, [1]);
});


test('PDF question crop renders symbols from a standard font not embedded in the file', async () => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([600, 800]);
  const symbol = await pdf.embedFont(StandardFonts.Symbol);
  page.drawText('Cau 1. Doc ky hieu:', { x: 35, y: 740, size: 18 });
  page.drawText('αβγ', { font: symbol, x: 270, y: 670, size: 32 });
  page.drawText('A. 1      B. 2      C. 3      D. 4', { x: 35, y: 605, size: 18 });
  const result = await runImportFile('standard-symbol.pdf', Buffer.from(await pdf.save()), { pdfImages: true });
  assert.equal(result.questions.length, 1);
  const crop = await loadImage(result.images[0].data);
  const canvas = createCanvas(crop.width, crop.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(crop, 0, 0);
  const { data } = ctx.getImageData(Math.floor(crop.width * 0.45), 0, Math.floor(crop.width * 0.18), crop.height);
  let ink = 0;
  for (let pixel = 0; pixel < data.length; pixel += 4) {
    if (data[pixel] < 128 && data[pixel + 3] > 128) ink++;
  }
  assert.ok(ink > 500, 'The formula region should contain visible math glyphs');
});


test('PDF question crop preserves a formula element just above the next question', async () => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([600, 800]);
  page.drawText('Cau 1. Tinh gia tri:', { x: 35, y: 740, size: 18 });
  page.drawRectangle({ x: 445, y: 587, width: 15, height: 4, color: rgb(0, 0, 1) });
  page.drawText('Cau 2. Tinh 1 + 1.', { x: 35, y: 565, size: 18 });
  const result = await runImportFile('close-questions.pdf', Buffer.from(await pdf.save()), { pdfImages: true });
  assert.equal(result.questions.length, 2);
  const crop = await loadImage(result.images[0].data);
  const canvas = createCanvas(crop.width, crop.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(crop, 0, 0);
  const { data } = ctx.getImageData(Math.floor(crop.width * 0.73), 0, Math.floor(crop.width * 0.05), crop.height);
  let ink = 0;
  for (let pixel = 0; pixel < data.length; pixel += 4) {
    if (data[pixel] < 64 && data[pixel + 2] > 192 && data[pixel + 3] > 128) ink++;
  }
  assert.ok(ink > 250, 'The first crop should retain the formula element');
});
