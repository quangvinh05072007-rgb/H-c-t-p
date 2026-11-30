// Kiểm thử tăng cường bảo mật, chống leo thang đặc quyền, giới hạn tốc độ đăng ký,
// cô lập dữ liệu đa trường (IDOR), kiểm tra sức khỏe hệ thống & chống số liệu giả.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import JSZip from 'jszip';
import { createApp } from '../server/app.mjs';
import { seedSample, SAMPLE_PASSWORD } from '../server/seed.mjs';
import { hashPassword } from '../server/security.mjs';

let clock = Date.parse('2026-10-19T08:00:00+07:00');
let app;
let server;
let base;

function makeClient(baseUrl) {
  let cookie = '';
  return {
    async call(method, path, body, extraHeaders = {}) {
      const headers = { ...extraHeaders };
      if (cookie) headers.cookie = cookie;
      let payload;
      if (body instanceof Buffer) {
        payload = body;
        headers['x-smartexam'] = '1';
        headers['content-type'] = 'application/octet-stream';
      } else if (body !== undefined) {
        payload = JSON.stringify(body);
        headers['content-type'] = 'application/json';
      }
      const res = await fetch(baseUrl + path, { method, headers, body: payload });
      const sc = res.headers.get('set-cookie');
      if (sc) cookie = sc.split(';')[0];
      const ct = res.headers.get('content-type') ?? '';
      const data = ct.includes('json') ? await res.json().catch(() => null) : await res.text();
      return { status: res.status, data, headers: res.headers };
    },
    get(p, h) { return this.call('GET', p, undefined, h); },
    post(p, b = {}, h) { return this.call('POST', p, b, h); },
    del(p, b = {}, h) { return this.call('DELETE', p, b, h); },
    async login(username, password = SAMPLE_PASSWORD) {
      const r = await this.post('/api/login', { username, password });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      return r.data.user;
    },
  };
}

before(async () => {
  app = createApp({ dbFile: ':memory:', clock: () => clock });
  seedSample(app);
  server = http.createServer(app.handle);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server?.close();
  app?.db?.close();
});

test('Health & readiness endpoints, X-Request-Id correlation and standardized error schema', async () => {
  const c = makeClient(base);
  const h = await c.get('/api/health');
  assert.equal(h.status, 200);
  assert.equal(h.data.status, 'ok');
  assert.ok(h.headers.get('x-request-id'));
  assert.equal(h.headers.get('x-content-type-options'), 'nosniff');
  assert.match(h.headers.get('permissions-policy') ?? '', /camera=\(self\)/);

  const ready = await c.get('/api/ready');
  assert.equal(ready.status, 200);
  assert.equal(ready.data.status, 'ready');
  assert.equal(ready.data.db, 'ok');

  const notFound = await c.get('/api/does-not-exist');
  assert.equal(notFound.status, 404);
  assert.equal(notFound.data.code, 'NOT_FOUND');
  assert.equal(notFound.data.requestId, notFound.headers.get('x-request-id'));
});

test('Registration allows teachers without invitation, blocks admin role, and enforces rate limit', async () => {
  // Teacher self-registration is explicitly enabled; admin registration stays blocked.
  const c = makeClient(base);
  const adminAttempt = await c.post('/api/register', {
    role: 'admin',
    displayName: 'Fake Admin',
    username: 'fake.admin',
    password: 'Password123',
  });
  assert.equal(adminAttempt.status, 400);

  const uninvitedTeacher = await c.post('/api/register', {
    role: 'teacher',
    displayName: 'Uninvited Teacher',
    username: 'gv.uninvited',
    password: 'Password123',
  });
  assert.equal(uninvitedTeacher.status, 200);
  assert.equal(uninvitedTeacher.data.user.role, 'teacher');
  assert.equal((await c.get('/api/exams')).status, 200);
  assert.equal((await c.get('/api/import/jobs')).status, 403);

  // Student self-registration succeeds
  const stu = await c.post('/api/register', {
    role: 'student',
    displayName: 'Nguyễn Học Sinh Mới',
    username: 'hs.new.01',
    password: 'Password123',
  });
  assert.equal(stu.status, 200);
  assert.equal(stu.data.user.role, 'student');

  // New student has zero attempts -> competency radar must NOT fabricate fake percentages
  const home = await c.get('/api/student/home');
  assert.equal(home.status, 200);
  assert.ok(Array.isArray(home.data.radar));
  assert.ok(home.data.radar.every((m) => m.pct === null && m.total === 0), 'zero-data radar must not fabricate percentages');
  assert.equal(home.data.prediction.hasData, false);
  assert.equal(home.data.prediction.min, null);

  // Rapid registration attempts from same IP hit 429 rate limit (5 attempts window)
  const r4 = await c.post('/api/register', { role: 'student', displayName: 'HS 02', username: 'hs.new.02', password: 'Password123' });
  assert.equal(r4.status, 200);
  const r5 = await c.post('/api/register', { role: 'student', displayName: 'HS 03', username: 'hs.new.03', password: 'Password123' });
  assert.equal(r5.status, 200);
  const r6 = await c.post('/api/register', { role: 'student', displayName: 'HS 04', username: 'hs.new.04', password: 'Password123' });
  assert.equal(r6.status, 429);
  assert.equal(r6.data.code, 'RATE_LIMITED');
});

test('Teacher self-registration validates passwords, establishes a session and keeps private data isolated', async () => {
  const teacherApp = createApp({ dbFile: ':memory:', clock: () => clock, teacherInviteCode: 'LEGACY-IGNORED' });
  seedSample(teacherApp);
  const teacherSrv = http.createServer(teacherApp.handle);
  await new Promise((r) => teacherSrv.listen(0, '127.0.0.1', r));
  const teacherBase = `http://127.0.0.1:${teacherSrv.address().port}`;
  try {
    const c = makeClient(teacherBase);
    const shortPw = await c.post('/api/register', {
      role: 'teacher', displayName: 'GV Mật Khẩu Ngắn', username: 'gv.shortpw', password: '123456',
    });
    assert.equal(shortPw.status, 400);
    const ok = await c.post('/api/register', {
      role: 'teacher', displayName: 'Cô Giáo Mới', username: 'gv.new', password: 'StrongPassword1',
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.data.user.role, 'teacher');
    assert.ok(ok.data.token);
    assert.equal((await c.get('/api/classes')).status, 200);
    assert.deepEqual((await c.get('/api/classes')).data.classes, []);
    assert.equal((await c.get('/api/admin/lessons')).status, 403);
    assert.equal((await c.get('/api/classes/1')).status, 403);
    const duplicate = await c.post('/api/register', {
      role: 'teacher', displayName: 'GV Trùng Tên', username: 'gv.new', password: 'StrongPassword1',
    });
    assert.equal(duplicate.status, 409);
    await c.login('gv.new', 'StrongPassword1');
    assert.equal((await c.get('/api/exams')).status, 200);
    assert.equal((await c.get('/api/meta')).data.teacherRegistrationRequiresInvite, false);
  } finally {
    teacherSrv.close();
    teacherApp.db.close();
  }
});

test('CSRF Origin mismatch is rejected on state-changing API calls', async () => {
  const c = makeClient(base);
  const evil = await c.post(
    '/api/login',
    { username: 'hs.an.nm', password: SAMPLE_PASSWORD },
    { origin: 'https://evil-attacker.example' },
  );
  assert.equal(evil.status, 403);
  assert.equal(evil.data.code, 'FORBIDDEN');
});

test('Cross-school tenant isolation blocks question delete/restore and class join/switch IDOR', async () => {
  // Create a second isolated school with its own admin, class, and question
  const school2 = Number(app.db.run('INSERT INTO schools (name, sample) VALUES (?, 0)', 'Trường Thứ Hai').lastInsertRowid);
  const pw = hashPassword(SAMPLE_PASSWORD);
  const admin2Id = Number(
    app.db.run(
      'INSERT INTO users (school_id, role, username, display_name, pass_hash, created_at) VALUES (?,?,?,?,?,?)',
      school2,
      'admin',
      'admin.school2',
      'Admin School 2',
      pw,
      clock,
    ).lastInsertRowid,
  );
  const class2Id = Number(
    app.db.run(
      'INSERT INTO classes (school_id, name, grade, teacher_id, code) VALUES (?,?,?,?,?)',
      school2,
      '12X9',
      12,
      admin2Id,
      'S2-9999',
    ).lastInsertRowid,
  );
  const q2Id = Number(
    app.db.run(
      `INSERT INTO questions (school_id, type, stem, options_json, answer_json, explanation, topic, level, source, status, created_by, approved_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?, 'teacher', 'approved', ?, ?, ?, ?)`,
      school2,
      'short',
      'Câu bí mật trường 2',
      '[]',
      '"42"',
      'Lời giải',
      'T12.KHAOSAT',
      1,
      admin2Id,
      admin2Id,
      clock,
      clock,
    ).lastInsertRowid,
  );

  // Admin from school 1 CANNOT delete or restore school 2's question
  const admin1 = makeClient(base);
  await admin1.login('admin');
  const delRes = await admin1.del(`/api/questions/${q2Id}`, { reason: 'Thử xóa chéo trường' });
  assert.equal(delRes.status, 404);
  const restoreRes = await admin1.post(`/api/questions/${q2Id}/restore`, { version: 1 });
  assert.equal(restoreRes.status, 404);

  // Student from school 1 CANNOT join or switch into school 2's class even knowing its join code
  const stu1 = makeClient(base);
  await stu1.login('hs.an.nm');
  assert.equal((await stu1.post('/api/student/class/join', { code: 'S2-9999' })).status, 404);
  assert.equal((await stu1.post('/api/student/class/switch', { classId: class2Id, code: 'S2-9999' })).status, 404);
});

test('Package ZIP import rejects archives exceeding file-count safety cap', async () => {
  const admin1 = makeClient(base);
  await admin1.login('admin');
  const zip = new JSZip();
  zip.file('goi.json', '{"format":"smartexam-package","version":1,"questions":[]}');
  for (let i = 0; i < 505; i++) zip.file(`dummy/f${i}.txt`, 'x');
  const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  const r = await admin1.call('POST', '/api/import/package?filename=too-many.zip&dryRun=1', buf);
  assert.equal(r.status, 400);
  assert.match(r.data.error, /quá nhiều tệp/);
});

test('Browser same-origin registration and login work when a reverse proxy rewrites Host', async () => {
  clock += 11 * 60 * 1000;
  const c = makeClient(base);
  const proxyHeaders = {
    origin: 'https://smartexam.example',
    'sec-fetch-site': 'same-origin',
    'sec-fetch-mode': 'cors',
    'sec-fetch-dest': 'empty',
  };
  // The public browser origin differs from the internal backend Host.
  const signup = await c.post('/api/register', {
    role: 'teacher', displayName: 'GV Sau Proxy', username: 'gv.proxy', password: 'StrongPassword123',
  }, proxyHeaders);
  assert.equal(signup.status, 200, JSON.stringify(signup.data));
  const login = await c.post('/api/login', { username: 'gv.proxy', password: 'StrongPassword123' }, proxyHeaders);
  assert.equal(login.status, 200, JSON.stringify(login.data));
  assert.equal((await c.get('/api/me')).data.user.username, 'gv.proxy');
  const duplicate = await c.post('/api/register', {
    role: 'teacher', displayName: 'GV Trùng', username: 'gv.proxy', password: 'StrongPassword123',
  }, proxyHeaders);
  assert.equal(duplicate.status, 409, 'Duplicate username must reach registration validation, not a false CSRF 403');
  for (const site of ['cross-site', 'same-site', 'none', '']) {
    const denied = await c.post('/api/login', { username: 'gv.proxy', password: 'StrongPassword123' }, {
      ...proxyHeaders, 'sec-fetch-site': site, 'x-forwarded-host': 'smartexam.example',
    });
    assert.equal(denied.status, 403, site);
  }
  assert.equal((await c.post('/api/login', {}, { ...proxyHeaders, origin: 'null' })).status, 403);
  assert.equal((await c.post('/api/login', {}, { ...proxyHeaders, origin: 'not-a-url' })).status, 403);
  assert.equal((await c.post('/api/login', {}, { origin: base, 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await c.post('/api/login', {}, { 'sec-fetch-site': 'cross-site' })).status, 403);
});

test('Invite-only teacher enrollment fails closed while student registration remains available', async () => {
  const fixtureCode = 'fixture-only-teacher-code';
  const protectedApp = createApp({ dbFile: ':memory:', teacherRegistration: 'invite', teacherInviteCode: fixtureCode });
  const listener = http.createServer(protectedApp.handle);
  try {
    await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
    const client = makeClient('http://127.0.0.1:' + listener.address().port);
    const meta = await client.get('/api/meta');
    assert.equal(meta.data.teacherRegistrationRequiresInvite, true);
    assert.equal(JSON.stringify(meta.data).includes(fixtureCode), false);
    const request = { role: 'teacher', username: 'invited.teacher', displayName: 'Giáo viên thử nghiệm', password: 'sample-password' };
    assert.equal((await client.post('/api/register', request)).status, 403);
    assert.equal((await client.post('/api/register', { ...request, teacherInviteCode: 'wrong-code' })).status, 403);
    assert.equal(protectedApp.db.get("SELECT COUNT(*) n FROM users WHERE username = 'invited.teacher'").n, 0);
    assert.equal((await client.post('/api/register', { ...request, username: 'independent.student', role: 'student' })).status, 200);
    assert.equal((await client.post('/api/register', { ...request, teacherInviteCode: fixtureCode })).status, 200);
    assert.equal(protectedApp.db.get("SELECT role FROM users WHERE username = 'invited.teacher'").role, 'teacher');
    assert.equal(protectedApp.db.all('SELECT detail FROM audit_log').some(row => row.detail?.includes(fixtureCode)), false);
  } finally {
    await new Promise(resolve => listener.close(resolve));
    await protectedApp.importJobs.close();
    protectedApp.db.close();
  }
});
