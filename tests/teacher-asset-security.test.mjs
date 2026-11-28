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
