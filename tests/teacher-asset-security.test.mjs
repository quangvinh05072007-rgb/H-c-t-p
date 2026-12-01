import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import { createApp } from '../server/app.mjs';
import { seedSample, SAMPLE_PASSWORD } from '../server/seed.mjs';

let app, server, base;
before(async () => {
  app = createApp({ dbFile: ':memory:' });
  seedSample(app);
  server = http.createServer(app.handle);
  await new Promise(resolve => server.listen(0, resolve));
  base = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  await new Promise(resolve => server.close(resolve));
  await app.importJobs.close();
  app.db.close();
});
async function login(username) {
  const response = await fetch(base + '/api/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: SAMPLE_PASSWORD })
  });
  assert.equal(response.status, 200, username);
  const cookie = response.headers.get('set-cookie').split(';')[0];
  return async (method, path, body, raw) => {
    const response = await fetch(base + path, {
      method, headers: { cookie, 'x-smartexam': '1', 'content-type': raw ? 'application/octet-stream' : 'application/json' },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body))
    });
    return { status: response.status, headers: response.headers, data: response.headers.get('content-type')?.includes('json')
      ? await response.json() : Buffer.from(await response.arrayBuffer()) };
  };
}
test('Private uploaded images are not readable or reusable by other accounts; duplicate uploads grant access only to uploader', async () => {
  const lan = await login('gv.lan'), minh = await login('gv.minh'), student = await login('hs.an.nm'), admin = await login('admin');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aF9sAAAAASUVORK5CYII=', 'base64');
  const uploaded = await lan('POST', '/api/images', undefined, png);
  assert.equal(uploaded.status, 200);
  const id = uploaded.data.id;
  assert.equal((await lan('GET', '/api/images/' + id)).status, 200);
  assert.equal((await admin('GET', '/api/images/' + id)).status, 200);
  assert.equal((await minh('GET', '/api/images/' + id)).status, 404);
  assert.equal((await student('GET', '/api/images/' + id)).status, 404);
  const question = { type: 'mcq', stem: 'Ảnh riêng [[img:' + id + ']]', options: ['1','2','3','4'], answer: 0, topic: 'T11.DAOHAM', level: 1 };
  assert.equal((await minh('POST', '/api/questions', question)).status, 403);
  const created = await lan('POST', '/api/questions', question);
  assert.equal(created.status, 200);
  assert.equal((await student('GET', '/api/images/' + id)).status, 404);
  const exam = await lan('POST', '/api/exams', { title: 'Đề riêng có hình', items: [{ qid: created.data.id }], durationMin: 15 });
  assert.equal(exam.status, 200);
  const assigned = await lan('POST', '/api/assignments', { examId: exam.data.id, classId: 1, openAt: Date.now() - 1000, closeAt: Date.now() + 3600000 });
  assert.equal(assigned.status, 200);
  assert.equal((await student('GET', '/api/images/' + id)).status, 404);
  const attempt = await student('POST', '/api/attempts/start', { assignmentId: assigned.data.ids[0] });
  assert.equal(attempt.status, 200);
  const authorized = await student('GET', '/api/images/' + id);
  assert.equal(authorized.status, 200);
  assert.match(authorized.headers.get('cache-control'), /no-store/);
  const duplicate = await minh('POST', '/api/images', undefined, png);
  assert.equal(duplicate.data.id, id);
  assert.equal((await minh('GET', '/api/images/' + id)).status, 200);
});
test('Word upload retains original bytes and denies cross-owner reads or attaching another owner original', async () => {
  const lan = await login('gv.lan'), minh = await login('gv.minh');
  const word = fs.readFileSync(new URL('./fixtures/de-soan-bang-word.docx', import.meta.url));
  const parsed = await lan('POST', '/api/exams/import-word?filename=de.docx', undefined, word);
  assert.equal(parsed.status, 200, JSON.stringify(parsed.data));
  assert.ok(parsed.data.documentId);
  const id = parsed.data.documentId;
  const file = await lan('GET', '/api/documents/' + id);
  assert.equal(file.status, 200);
  assert.deepEqual(file.data, word);
  assert.equal((await minh('GET', '/api/documents/' + id)).status, 404);
  const questions = [{ type: 'mcq', stem: 'Câu nhập riêng', options: ['1','2','3','4'], answer: 0, topic: 'T11.DAOHAM', level: 1 }];
  const payload = { documentId: id, questions, createExam: { title: 'Đề có file gốc', durationMin: 15 } };
  assert.equal((await minh('POST', '/api/exams/import-word/save', payload)).status, 404);
  const saved = await lan('POST', '/api/exams/import-word/save', payload);
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.equal((await lan('GET', '/api/exams/' + saved.data.exam.id)).data.exam.document.id, id);
  const duplicate = await minh('POST', '/api/exams/import-word?filename=de.docx', undefined, word);
  assert.equal(duplicate.status, 200);
  assert.notEqual(duplicate.data.documentId, id);
});

test('Teacher workspace draft, nested folder and reversible trash isolation', async () => {
  const lan = await login('gv.lan'), minh = await login('gv.minh');
  const draft = { title: 'Nháp riêng', questions: [{ stem: 'Chỉ mình tôi' }] };
  assert.equal((await lan('PUT', '/api/teacher/exam-drafts/word', draft)).status, 200);
  assert.deepEqual((await lan('GET', '/api/teacher/exam-drafts/word')).data.draft, draft);
  assert.equal((await minh('GET', '/api/teacher/exam-drafts/word')).data.draft, null);
  assert.equal((await lan('DELETE', '/api/teacher/exam-drafts/word')).status, 200);
  assert.equal((await lan('GET', '/api/teacher/exam-drafts/word')).data.draft, null);
  const parent = await lan('POST', '/api/exam-folders', { name: 'Năm học' });
  assert.equal(parent.status, 200);
  assert.equal((await minh('POST', '/api/exam-folders', { name: 'Sai quyền', parentId: parent.data.id })).status, 404);
  const child = await lan('POST', '/api/exam-folders', { name: 'Học kỳ I', parentId: parent.data.id });
  assert.equal(child.status, 200);
  assert.equal((await lan('GET', '/api/exam-folders')).data.folders.find(f => f.id === child.data.id).parent_id, parent.data.id);
  assert.equal((await lan('DELETE', '/api/exam-folders/' + parent.data.id)).status, 200);
  assert.equal((await lan('GET', '/api/exam-folders')).data.folders.find(f => f.id === child.data.id).parent_id, null);
  const q = await lan('POST', '/api/questions', { type: 'mcq', stem: 'Câu kiểm tra thùng rác', options: ['1','2','3','4'], answer: 0, topic: 'T11.DAOHAM', level: 1 });
  const exam = await lan('POST', '/api/exams', { title: 'Đề sẽ khôi phục', items: [{ qid: q.data.id }], durationMin: 15 });
  assert.equal(exam.status, 200);
  const id = exam.data.id;
  assert.equal((await minh('POST', '/api/exams/' + id + '/trash', {})).status, 404);
  assert.equal((await lan('POST', '/api/exams/' + id + '/trash', {})).status, 200);
  assert.equal((await lan('GET', '/api/exams/' + id)).status, 404);
  assert.equal((await lan('GET', '/api/exams')).data.exams.some(e => e.id === id), false);
  assert.equal((await lan('GET', '/api/teacher/exam-trash')).data.exams.some(e => e.id === id), true);
  assert.equal((await minh('POST', '/api/exams/' + id + '/restore', {})).status, 404);
  assert.equal((await lan('POST', '/api/assignments', { examId: id, classId: 1 })).status, 400);
  assert.equal((await lan('POST', '/api/exams/' + id + '/restore', {})).status, 200);
  assert.equal((await lan('GET', '/api/exams/' + id)).status, 200);
});

test('Class archive preserves data and blocks new assignments, roster and join', async () => {
  const lan = await login('gv.lan'), minh = await login('gv.minh'), student = await login('hs.an.nm');
  const cls = await lan('POST', '/api/classes', { name: 'Lớp lưu trữ thử', grade: 12, academicYear: '2025-2026' });
  assert.equal(cls.status, 200);
  const id = cls.data.id;
  assert.equal((await minh('POST', '/api/classes/' + id + '/archive', { archived: true })).status, 403);
  assert.equal((await lan('POST', '/api/classes/' + id + '/archive', { archived: true })).status, 200);
  const detail = await lan('GET', '/api/classes/' + id);
  assert.equal(detail.data.class.academicYear, '2025–2026');
  assert.ok(detail.data.class.archived_at);
  assert.equal((await student('POST', '/api/student/class/join', { code: cls.data.code })).status, 404);
  assert.equal((await lan('POST', '/api/classes/' + id + '/students/preview', { rows: [{ name: 'Học sinh mới' }] })).status, 409);
  const exam = (await lan('GET', '/api/exams')).data.exams.find(e => e.mine || e.visibility === 'school');
  assert.ok(exam);
  assert.equal((await lan('POST', '/api/assignments', { examId: exam.id, classId: id })).status, 409);
  assert.equal((await lan('POST', '/api/classes/' + id + '/archive', { archived: false })).status, 200);
  assert.equal((await student('POST', '/api/student/class/join', { code: cls.data.code })).status, 200);
});

test('Written homework accepts only assigned student files and stores manual grade independently', async () => {
  const lan = await login('gv.lan'), minh = await login('gv.minh'), student = await login('hs.an.nm');
  const exam = (await lan('GET', '/api/exams')).data.exams.find(e => e.mine || e.visibility === 'school');
  const a = await lan('POST', '/api/assignments', { examId: exam.id, classIds: [1, 1], mode: 'homework', writtenWork: true, showResult: 'after_submit', openAt: Date.now() - 1000, closeAt: Date.now() + 3600000 });
  assert.equal(a.status, 200, JSON.stringify(a.data));
  assert.equal(a.data.ids.length, 1);
  const id = a.data.ids[0];
  const sid = (await student('GET', '/api/me')).data.user.id;
  const path = '/api/student/written-work/' + id;
  assert.equal((await student('POST', path, undefined, Buffer.from('not a file'))).status, 400);
  const pdf = Buffer.from('%PDF-1.4\n%%EOF');
  assert.equal((await student('POST', path + '?filename=bai.pdf', undefined, pdf)).status, 200);
  const teacherPath = '/api/assignments/' + id + '/written-work';
  assert.equal((await minh('GET', teacherPath)).status, 404);
  assert.equal((await lan('GET', teacherPath + '/' + sid + '/file')).status, 200);
  assert.equal((await minh('POST', teacherPath + '/' + sid + '/grade', { score: 9 })).status, 404);
  assert.equal((await lan('POST', teacherPath + '/' + sid + '/grade', { score: 11 })).status, 400);
  assert.equal((await lan('POST', teacherPath + '/' + sid + '/grade', { score: 8.5, feedback: 'Trình bày tốt' })).status, 200);
  assert.equal((await student('GET', path)).data.submission.score, 8.5);
  assert.equal((await student('POST', path + '?filename=replace.pdf', undefined, pdf)).status, 409);
  assert.equal(app.db.get('SELECT COUNT(*) n FROM attempts WHERE assignment_id = ?', id).n, 0);
  assert.equal((await lan('POST', '/api/exams/' + exam.id + '/trash', {})).status, 409);
});

test('Teacher file and answer import are private; detailed matrix is exact', async () => {
  const lan=await login('gv.lan'), minh=await login('gv.minh'), student=await login('hs.an.nm');
  const csv=Buffer.from('Loại,Nội dung,A,B,C,D,Đáp án,Chủ đề,Mức độ,Lời giải\nTN,Đạo hàm x bình phương,2x,x,2,1,A,T11.DAOHAM,1,');
  const imported=await lan('POST','/api/exams/import-file?filename=de.csv',undefined,csv);
  assert.equal(imported.status,200,JSON.stringify(imported.data));
  assert.equal(imported.data.questions.length,1);
  assert.equal((await minh('GET','/api/documents/'+imported.data.documentId)).status,404);
  for(const name of ['de-xuat-tu-word.pdf','mau-excel-that.xlsx']) {
    const bytes=fs.readFileSync(new URL('./fixtures/'+name,import.meta.url));
    const result=await lan('POST','/api/exams/import-file?filename='+name,undefined,bytes);
    assert.equal(result.status,200,JSON.stringify(result.data));
    assert.ok(result.data.questions.length>0);
  }
  const key=await lan('POST','/api/exams/import-answers',{text:'1. A\n2. B'});
  assert.equal(key.status,200);
  assert.equal(key.data.entries.length,2);
  assert.equal((await student('POST','/api/exams/import-answers',{text:'1. A'})).status,403);
  const coverage=await lan('GET','/api/exams/bank-coverage');
  assert.equal(coverage.status,200);
  assert.equal((await student('GET','/api/exams/bank-coverage')).status,403);
  const cell=coverage.data.cells.find(c=>c.available>0);
  assert.ok(cell);
  const one={topic:cell.topic,type:cell.type,level:cell.level,count:1};
  const generated=await lan('POST','/api/exams/generate',{cells:[one],seed:'exact'});
  assert.equal(generated.status,200,JSON.stringify(generated.data));
  assert.equal(generated.data.items.length,1);
  assert.equal(generated.data.items[0].topic,one.topic);
  assert.equal(generated.data.items[0].type,one.type);
  assert.equal(generated.data.items[0].level,one.level);
  const locked=await lan('POST','/api/exams/generate',{cells:[one],seed:'another',lockedIds:[generated.data.items[0].qid]});
  assert.equal(locked.status,200);
  assert.equal(locked.data.items[0].qid,generated.data.items[0].qid);
  assert.equal((await lan('POST','/api/exams/generate',{cells:[one],lockedIds:[999999999]})).status,409);
  const incorrect=await lan('POST','/api/exams',{title:'Ma trận không khớp',items:generated.data.items,blueprint:{cells:[{...one,count:2}]}});
  assert.equal(incorrect.status,409);
  assert.equal((await lan('POST','/api/exams/generate',{cells:[one,one]})).status,400);
  assert.equal((await lan('POST','/api/exams/generate',{cells:[{...one,count:0}]})).status,400);
  const unavailable=coverage.data.cells.find(c=>c.available<(c.type==='mcq'?60:20));
  assert.ok(unavailable);
  assert.equal((await lan('POST','/api/exams/generate',{cells:[{topic:unavailable.topic,type:unavailable.type,level:unavailable.level,count:unavailable.available+1}]})).status,409);
  const template=await lan('POST','/api/blueprints',{name:'Ma trận chính xác',blueprint:{counts:{mcq:one.type==='mcq'?1:0,tf:one.type==='tf'?1:0,short:one.type==='short'?1:0},levels:{1:40,2:30,3:30},topics:[one.topic],durationMin:45,cells:[one],strictFresh:true}});
  assert.equal(template.status,200);
  const stored=(await lan('GET','/api/blueprints')).data.blueprints.find(b=>b.id===template.data.id);
  assert.deepEqual(stored.blueprint.cells,[one]);
  assert.equal(stored.blueprint.strictFresh,true);
});

test('Asset catalog lists owned files, links references and archives only the current workspace', async () => {
  const lan = await login('gv.lan'), minh = await login('gv.minh'), student = await login('hs.an.nm'), admin = await login('admin');
  const original = fs.readFileSync(new URL('./fixtures/de-co-hinh-bang.docx', import.meta.url));
  const imported = await lan('POST', '/api/exams/import-word?filename=' + encodeURIComponent('Đề kiểm định kho.docx'), undefined, original);
  assert.equal(imported.status, 200);
  const id = imported.data.documentId;
  const questions = [{ type: 'mcq', stem: 'Câu liên kết tài liệu', options: ['1','2','3','4'], answer: 0, topic: 'T11.DAOHAM', level: 1 }];
  const saved = await lan('POST', '/api/exams/import-word/save', {
    documentId: id, questions, createExam: { title: 'Đề nguồn tài sản', durationMin: 15 }
  });
  assert.equal(saved.status, 200);
  const listing = '/api/assets?kind=document&q=de%20kiem%20dinh';
  const first = await lan('GET', listing);
  assert.equal(first.status, 200);
  assert.equal(first.data.items.length, 1);
  assert.equal(first.data.items[0].id, id);
  assert.equal(first.data.items[0].size, original.length);
  assert.match(first.data.items[0].sha, /^[a-f0-9]{64}$/);
  const detail = '/api/assets/document/' + id;
  assert.ok((await lan('GET', detail)).data.references.exams.some(exam => exam.id === saved.data.exam.id));
  assert.equal((await minh('GET', detail)).status, 404);
  assert.equal((await student('GET', listing)).status, 403);
  assert.equal((await lan('PUT', detail, { archived: true })).status, 200);
  assert.equal((await lan('GET', listing)).data.items.length, 0);
  assert.equal((await lan('GET', listing + '&state=archived')).data.items[0].id, id);
  assert.equal((await admin('GET', listing)).data.items[0].id, id);
  const download = await lan('GET', '/api/documents/' + id);
  assert.equal(download.status, 200);
  assert.deepEqual(download.data, original);
  assert.ok(download.headers.get('content-disposition').includes("filename*=UTF-8''" + encodeURIComponent('Đề kiểm định kho.docx')));
  assert.equal((await lan('PUT', detail, { archived: false })).status, 200);
  assert.equal((await lan('GET', listing)).data.items[0].id, id);
});
