import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.mjs';
import { seedSample, SAMPLE_PASSWORD } from '../server/seed.mjs';

async function fixture(t) {
  const app = createApp();
  seedSample(app);
  // Existing demo assignments are unrelated to each isolated regression scenario.
  app.db.run('UPDATE assignments SET close_at=?', Date.now() - 86400000);
  const server = http.createServer(app.handle);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await app.importJobs.close();
    await new Promise(resolve => server.close(resolve));
    app.db.close();
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  async function client(username) {
    const login = await fetch(base + '/api/login', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password: SAMPLE_PASSWORD }),
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    return async (method, path, body, headers = {}, raw) => {
      const response = await fetch(base + path, {
        method, headers: { cookie, 'content-type': 'application/json', ...headers },
        body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
      });
      return { status: response.status, data: await response.json() };
    };
  }
  const teacher = await client('gv.lan');
  const student = await client('hs.an.nm');
  const sid = app.db.get("SELECT id FROM users WHERE username='hs.an.nm'").id;
  const exam = app.db.get('SELECT * FROM exams WHERE official=1 AND superseded_by IS NULL LIMIT 1');
  async function assign() {
    const r = await teacher('POST', '/api/assignments', {
      examId: exam.id, classId: 1, openAt: Date.now() - 1000,
      closeAt: Date.now() + 3600000, showResult: 'after_close',
    });
    assert.equal(r.status, 200);
    const id = r.data.ids[0];
    const attempt = await student('POST', '/api/attempts/start', { assignmentId: id });
    assert.equal(attempt.status, 200);
    return { id, attempt: attempt.data };
  }
  return { app, client, teacher, student, sid, exam, assign };
}

test('duplicate search never includes another teacher private question even at threshold zero', async t => {
  const f = await fixture(t);
  const other = await f.client('gv.minh');
  const q = { type: 'mcq', stem: 'Câu bí mật riêng kiểm tra đạo hàm của hàm số x bình phương', options: ['2x','x','2','1'], answer: 0, topic: 'T11.DAOHAM', level: 1 };
  const created = await f.teacher('POST', '/api/questions', q);
  assert.equal(created.status, 200);
  assert.equal((await other('GET', `/api/questions/${created.data.id}`)).status, 404);
  for (const threshold of [0, 0.65, -1]) {
    const found = await other('POST', '/api/questions/check-duplicate', { stem: q.stem, threshold, limit: 10000 });
    assert.equal(found.status, 200);
    assert.ok(!found.data.duplicates.some(x => x.id === created.data.id));
    assert.ok(found.data.duplicates.length <= 20);
  }
  const own = await f.teacher('POST', '/api/questions/check-duplicate', { stem: q.stem });
  assert.ok(own.data.duplicates.some(x => x.id === created.data.id));
});

test('both instant-check aliases block all assigned question types until release', async t => {
  const f = await fixture(t);
  const { id, attempt } = await f.assign();
  assert.equal(attempt.answersVisible, false);
  assert.deepEqual(new Set(attempt.items.map(q => q.type)), new Set(['mcq','tf','short']));
  const before = f.app.db.get('SELECT xp FROM users WHERE id=?', f.sid).xp;
  for (const type of ['mcq','tf','short']) {
    const qid = attempt.items.find(q => q.type === type).qid;
    for (const path of ['/api/practice/instant/check','/api/student/infinite-stream/check']) {
      const r = await f.student('POST', path, { qid, response: null });
      assert.equal(r.status, 403);
      assert.equal(r.data.correctAnswer, undefined);
    }
  }
  assert.equal(f.app.db.get('SELECT xp FROM users WHERE id=?', f.sid).xp, before);
  await f.student('POST', `/api/attempts/${attempt.id}/submit`, { responses: {} });
  f.app.db.run('UPDATE assignments SET close_at=? WHERE id=?', Date.now() - 1000, id);
  assert.equal((await f.student('POST', '/api/practice/instant/check', { qid: attempt.items[0].qid, response: null })).status, 200);
});

test('pre-existing practice cannot reveal locked answers through check, submit, result or retake', async t => {
  const f = await fixture(t);
  const practice = await f.student('POST', '/api/student/practice-exams/start', { examId: f.exam.id });
  assert.equal(practice.status, 200);
  const { id, attempt } = await f.assign();
  const qid = practice.data.items.find(q => attempt.items.some(it => it.qid === q.qid)).qid;
  assert.equal((await f.student('POST', `/api/practice/${practice.data.id}/check`, { qid, response: null })).status, 403);
  assert.equal((await f.student('POST', '/api/student/practice-exams/start', { examId: f.exam.id })).status, 403);
  assert.equal((await f.student('POST', `/api/attempts/${practice.data.id}/retake`, {})).status, 403);
  const done = await f.student('POST', `/api/practice/${practice.data.id}/finish`, { responses: {} });
  assert.equal(done.status, 200);
  assert.equal(done.data.answersVisible, false);
  assert.equal(done.data.result, undefined);
  const result = await f.student('GET', `/api/attempts/${practice.data.id}/result`);
  assert.equal(result.data.answersVisible, false);
  assert.equal(result.data.canRetake, false);
  assert.equal(result.data.result, undefined);
  await f.student('POST', `/api/attempts/${attempt.id}/submit`, { responses: {} });
  f.app.db.run('UPDATE assignments SET close_at=? WHERE id=?', Date.now() - 1000, id);
  const released = await f.student('GET', `/api/attempts/${practice.data.id}/result`);
  assert.equal(released.data.answersVisible, true);
  assert.ok(released.data.result.items.length);
});

test('bank instant checks are idempotent across aliases and concurrent requests using durable receipts', async t => {
  const f = await fixture(t);
  const qid = f.exam.items[0].qid;
  const initial = await f.student('POST', '/api/practice/instant/check', { qid, response: null });
  assert.equal(initial.status, 200);
  const before = f.app.db.get('SELECT xp FROM users WHERE id=?', f.sid).xp;
  const evidenceBefore = f.app.db.get('SELECT COUNT(*) n FROM evidence WHERE student_id=?', f.sid).n;
  const replay = await Promise.all(Array.from({ length: 5 }, (_, i) => f.student('POST', i % 2 ? '/api/student/infinite-stream/check' : '/api/practice/instant/check', { qid, response: 1 })));
  for (const r of replay) assert.deepEqual(r, initial);
  assert.equal(f.app.db.get('SELECT xp FROM users WHERE id=?', f.sid).xp, before);
  assert.equal(f.app.db.get('SELECT COUNT(*) n FROM evidence WHERE student_id=?', f.sid).n, evidenceBefore);
  // The receipt is stored in SQLite, rather than an in-process response cache.
  assert.equal(f.app.db.get('SELECT COUNT(*) n FROM instant_checks WHERE student_id=?', f.sid).n, 1);
  // A cached result must not bypass a subsequently opened exam.
  await f.assign();
  assert.equal((await f.student('POST', '/api/practice/instant/check', { qid, response: null })).status, 403);
});

test('generated instant check can be retried without duplicated evidence or XP', async t => {
  const f = await fixture(t);
  const next = await f.student('POST', '/api/practice/instant/next', { generate: true });
  const payload = { genId: next.data.question.genId, qid: 0, response: 0 };
  const first = await f.student('POST', '/api/practice/instant/check', payload);
  assert.equal(first.status, 200);
  const before = f.app.db.get('SELECT COUNT(*) n FROM evidence WHERE student_id=?', f.sid).n;
  const replay = await f.student('POST', '/api/student/infinite-stream/check', payload);
  assert.deepEqual(replay, first);
  assert.equal(f.app.db.get('SELECT COUNT(*) n FROM evidence WHERE student_id=?', f.sid).n, before);
});

test('an open targeted assignment protects answers before entering the room, without blocking other students', async t => {
  const f = await fixture(t);
  const assigned = await f.teacher('POST', '/api/assignments', {
    examId: f.exam.id, classId: 1, openAt: Date.now() - 1000,
    closeAt: Date.now() + 3600000, showResult: 'after_close',
  });
  assert.equal(assigned.status, 200);
  const qid = f.exam.items[0].qid;
  assert.equal((await f.student('POST', '/api/practice/instant/check', { qid, response: null })).status, 403);
  f.app.db.run('UPDATE assignments SET target_json=? WHERE id=?', JSON.stringify([f.sid + 1]), assigned.data.ids[0]);
  assert.equal((await f.student('POST', '/api/practice/instant/check', { qid, response: null })).status, 200);
});

test('a bank-check receipt survives reopening the database and prevents duplicate XP', async t => {
  const f = await fixture(t);
  const qid = f.exam.items[0].qid;
  const first = await f.student('POST', '/api/practice/instant/check', { qid, response: null });
  assert.equal(first.status, 200);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'smartexam-replay-'));
  const file = path.join(dir, 'saved.db');
  f.app.db.raw.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  const restarted = createApp({ dbFile: file });
  const server = http.createServer(restarted.handle);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await restarted.importJobs.close();
    await new Promise(resolve => server.close(resolve));
    restarted.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'hs.an.nm', password: SAMPLE_PASSWORD }) });
  assert.equal(login.status, 200);
  const result = await fetch(base + '/api/practice/instant/check', { method: 'POST',
    headers: { 'content-type': 'application/json', cookie: login.headers.get('set-cookie').split(';')[0] },
    body: JSON.stringify({ qid, response: 1 }) });
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), first.data);
  assert.equal(restarted.db.get('SELECT xp FROM users WHERE id=?', f.sid).xp, first.data.stats.xp);
});

test('null origin, misleading MIME and untrusted forwarded host are rejected; valid uploads still work', async t => {
  const f = await fixture(t);
  const body = { name: 'CSRF regression', grade: 12 };
  assert.equal((await f.teacher('POST', '/api/classes', body, { origin: 'null' })).status, 403);
  assert.equal((await f.teacher('POST', '/api/classes', body, { 'content-type': 'text/plain; application/json' })).status, 400);
  assert.equal((await f.teacher('POST', '/api/classes', body, { origin: 'https://evil.invalid', 'x-forwarded-host': 'evil.invalid' })).status, 403);
  assert.equal((await f.teacher('POST', '/api/classes', body, { 'content-type': 'Application/JSON; charset=utf-8' })).status, 200);
  const invalid = await f.teacher('POST', '/api/exams/import-file?filename=broken.docx', undefined,
    { 'content-type': 'application/octet-stream', 'x-smartexam': '1' }, Buffer.from('not a zip'));
  assert.equal(invalid.status, 400);
  assert.equal(invalid.data.code, 'BAD_REQUEST');
  const text = 'Câu 1. Đạo hàm của x bình phương là?\nA. 2x\nB. x\nC. 2\nD. 1\nĐáp án: A';
  const valid = await f.teacher('POST', '/api/exams/import-file?filename=valid.txt', undefined,
    { 'content-type': 'application/octet-stream', 'x-smartexam': '1' }, Buffer.from(text));
  assert.equal(valid.status, 200);
  assert.equal(valid.data.questions.length, 1);
});
