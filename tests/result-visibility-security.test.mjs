import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/app.mjs';
import { seedSample, SAMPLE_PASSWORD } from '../server/seed.mjs';

let app, server, base;
before(async () => {
  app = createApp();
  seedSample(app);
  server = http.createServer(app.handle);
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  app.db.close();
});

function client() {
  let cookie = '';
  return async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { cookie, 'content-type': 'application/json', 'x-smartexam': '1' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return { status: res.status, data: await res.json() };
  };
}

async function login(username) {
  const c = client();
  const res = await c('POST', '/api/login', { username, password: SAMPLE_PASSWORD });
  assert.equal(res.status, 200, `login failed for ${username}`);
  return c;
}

function getSeededStudent() {
  const stu = app.db.get("SELECT id, username, school_id, class_id FROM users WHERE role = 'student' AND class_id IS NOT NULL ORDER BY id ASC LIMIT 1");
  assert.ok(stu, 'seeded student must exist');
  return stu;
}

function createFreshAssignment({ showResult, closeAtOffsetMs, student }) {
  const db = app.db;
  const cls = db.get('SELECT id, school_id FROM classes WHERE id = ?', student.class_id);
  const exam = db.get("SELECT id FROM exams WHERE school_id = ? AND official = 1 AND superseded_by IS NULL ORDER BY id ASC LIMIT 1", cls.school_id);
  const teacher = db.get("SELECT id FROM users WHERE role = 'teacher' AND school_id = ? LIMIT 1", cls.school_id);
  const now = Date.now();
  const r = db.run(
    `INSERT INTO assignments (school_id, class_id, exam_id, title, mode, open_at, close_at, duration_min, show_result, variant_mode, created_by, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    cls.school_id,
    cls.id,
    exam.id,
    `Kiểm tra bảo mật (${showResult})`,
    'exam',
    now - 60_000,
    now + closeAtOffsetMs,
    45,
    showResult,
    'per_student',
    teacher.id,
    now,
  );
  return Number(r.lastInsertRowid);
}

test('after_close assignment does not leak score, answers, mistakes, or mastery evidence before close_at', async () => {
  const student = getSeededStudent();
  const st = await login(student.username);
  const beforeProfile = await st('GET', '/api/student/profile');
  const beforeMistakes = await st('GET', '/api/student/mistakes');
  const beforeProgress = await st('GET', '/api/student/progress');
  assert.equal(beforeProfile.status, 200);
  assert.equal(beforeMistakes.status, 200);
  assert.equal(beforeProgress.status, 200);

  const asgId = createFreshAssignment({ showResult: 'after_close', closeAtOffsetMs: 3600_000, student });
  const started = await st('POST', '/api/attempts/start', { assignmentId: asgId });
  assert.equal(started.status, 200);
  const attId = started.data.id;
  const layoutQids = new Set(started.data.items.map((it) => it.qid));
  assert.ok(layoutQids.size > 0);

  // Deliberately submit wrong / blank answers so every question generates wrong evidence
  const responses = {};
  for (const it of started.data.items) {
    responses[it.qid] = it.type === 'mcq' ? 0 : it.type === 'tf' ? [false, false, false, false] : '999999';
  }
  assert.equal((await st('POST', `/api/attempts/${attId}/submit`, { responses, times: {}, version: -1 })).status, 400);
  const submitted = await st('POST', `/api/attempts/${attId}/submit`, { responses, times: {}, version: 1 });
  assert.equal(submitted.status, 200);
  assert.equal(submitted.data.scoreVisible, false);
  assert.equal(submitted.data.answersVisible, false);
  assert.equal(submitted.data.result, undefined);

  // /result endpoint must not expose score or result breakdown
  const resView = await st('GET', `/api/attempts/${attId}/result`);
  assert.equal(resView.status, 200);
  assert.equal(resView.data.scoreVisible, false);
  assert.equal(resView.data.answersVisible, false);
  assert.equal(resView.data.result, undefined);

  // /profile must hide score and not add locked attempt's evidence
  const afterProfile = await st('GET', '/api/student/profile');
  const row = afterProfile.data.history.find((h) => h.id === attId);
  assert.ok(row, 'submitted attempt appears in history');
  assert.equal(row.score10, null);
  assert.equal(row.hidden, true);
  assert.equal(row.answersVisible, false);
  assert.equal(afterProfile.data.summary.evidenceCount, beforeProfile.data.summary.evidenceCount);

  // /mistakes and /review/due must NOT leak any question from the locked assignment
  const afterMistakes = await st('GET', '/api/student/mistakes');
  for (const m of afterMistakes.data.mistakes) {
    assert.equal(layoutQids.has(m.qid), false, `locked question #${m.qid} leaked into /mistakes`);
  }
  const afterReview = await st('GET', '/api/student/review/due');
  for (const r of afterReview.data.items) {
    assert.equal(layoutQids.has(r.qid), false, `locked question #${r.qid} leaked into /review/due`);
  }

  // Retake and appeals must be forbidden before answersVisible
  const retake = await st('POST', `/api/attempts/${attId}/retake`, {});
  assert.equal(retake.status, 403);

  // Once close_at passes (teacher releases results), score + answers + breakdown unlock cleanly
  app.db.run('UPDATE assignments SET close_at = ? WHERE id = ?', Date.now() - 1000, asgId);
  const unlocked = await st('GET', `/api/attempts/${attId}/result`);
  assert.equal(unlocked.status, 200);
  assert.equal(unlocked.data.scoreVisible, true);
  assert.equal(unlocked.data.answersVisible, true);
  assert.ok(unlocked.data.result && Array.isArray(unlocked.data.result.items) && unlocked.data.result.items.length > 0);
  assert.ok(unlocked.data.result.byPart, 'byPart is visible once unlocked');
});

test('score_only_until_close exposes aggregate score but hides byPart, topics, errorCount, items, and mistakes until close_at', async () => {
  const student = getSeededStudent();
  const st = await login(student.username);
  const asgId = createFreshAssignment({ showResult: 'score_only_until_close', closeAtOffsetMs: 3600_000, student });
  const started = await st('POST', '/api/attempts/start', { assignmentId: asgId });
  assert.equal(started.status, 200);
  const attId = started.data.id;
  const layoutQids = new Set(started.data.items.map((it) => it.qid));

  const responses = {};
  for (const it of started.data.items) {
    responses[it.qid] = it.type === 'mcq' ? 1 : it.type === 'tf' ? [true, false, true, false] : '0';
  }
  assert.equal((await st('POST', `/api/attempts/${attId}/submit`, { responses, times: {}, version: -1 })).status, 400);
  const submitted = await st('POST', `/api/attempts/${attId}/submit`, { responses, times: {}, version: 1 });
  assert.equal(submitted.status, 200);
  assert.equal(submitted.data.scoreVisible, true);
  assert.equal(submitted.data.answersVisible, false);

  const resView = await st('GET', `/api/attempts/${attId}/result`);
  assert.equal(resView.status, 200);
  assert.equal(typeof resView.data.result.score10, 'number');
  assert.equal(resView.data.result.byPart, null, 'byPart must be hidden before answersVisible');
  assert.equal(resView.data.result.errorCount, null, 'errorCount must be hidden before answersVisible');
  assert.deepEqual(resView.data.result.topics, [], 'topics breakdown must be hidden before answersVisible');
  assert.deepEqual(resView.data.result.forms, [], 'forms breakdown must be hidden before answersVisible');
  assert.equal(resView.data.result.dominantError, null, 'dominantError must be hidden before answersVisible');
  assert.deepEqual(resView.data.result.items, [], 'items must be hidden before answersVisible');

  const afterMistakes = await st('GET', '/api/student/mistakes');
  for (const m of afterMistakes.data.mistakes) {
    assert.equal(layoutQids.has(m.qid), false, `score_only_until_close question #${m.qid} leaked into /mistakes`);
  }

  // Unlock and verify full detail becomes visible
  app.db.run('UPDATE assignments SET close_at = ? WHERE id = ?', Date.now() - 1000, asgId);
  const unlocked = await st('GET', `/api/attempts/${attId}/result`);
  assert.equal(unlocked.data.answersVisible, true);
  assert.ok(unlocked.data.result.byPart !== null);
  assert.ok(unlocked.data.result.items.length === layoutQids.size);
});
