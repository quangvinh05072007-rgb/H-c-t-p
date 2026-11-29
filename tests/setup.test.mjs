// Khởi tạo dữ liệu thật, cấp tài khoản lớp và sao lưu trên máy chủ.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server/app.mjs';
import { initializeAdmin } from '../server/init-admin.mjs';

let app, server, base;
const fixedTime = Date.parse('2026-11-29T10:00:00Z');
const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'se-backup-'));
const adminInfo = { username: 'quantri.test', displayName: 'Quản trị kiểm thử', password: 'MatKhau-Test-7634' };
const teacherInfo = { username: 'giaovien.test', displayName: 'Giáo viên kiểm thử', password: 'MatKhau-Test-5418' };

before(async () => {
  app = createApp({ dbFile: ':memory:', backupDir, clock: () => fixedTime });
  server = http.createServer(app.handle);
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await app.importJobs.close();
  app.db.close();
  fs.rmSync(backupDir, { recursive: true, force: true });
});

function client() {
  let cookie = '';
  return async (method, url, body) => {
    const response = await fetch(base + url, {
      method,
      headers: { 'content-type': 'application/json', cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const session = response.headers.get('set-cookie');
    if (session) cookie = session.split(';')[0];
    return { status: response.status, data: await response.json() };
  };
}

test('Cài đặt mới: quản trị tạo tại máy chủ và đăng nhập qua giao diện API', async () => {
  const admin = client();
  assert.equal((await admin('POST', '/api/setup', { mode: 'sample' })).status, 404);
  assert.equal((await admin('POST', '/api/register', { ...adminInfo, role: 'admin' })).status, 400);
  initializeAdmin(app.db, adminInfo);
  const login = await admin('POST', '/api/login', adminInfo);
  assert.equal(login.status, 200);
  assert.equal(login.data.user.role, 'admin');
  assert.equal((await admin('GET', '/api/demo')).data.sample, false);
  assert.equal((await admin('GET', '/api/questions?status=approved')).data.questions.length, 0);
});

test('Giáo viên tự đăng ký, tạo lớp và cấp tài khoản hàng loạt có mật khẩu tạm', async () => {
  const teacher = client();
  const registered = await teacher('POST', '/api/register', { ...teacherInfo, role: 'teacher' });
  assert.equal(registered.status, 200);
  const cls = await teacher('POST', '/api/classes', { name: '12A1', grade: 12 });
  assert.equal(cls.status, 200);
  const route = `/api/classes/${cls.data.id}/students`;
  const rows = [{ name: 'Nguyễn Văn An', username: 'hs.an.1' }, { name: 'Nguyễn Văn An', username: 'hs.an.2' }];
  const duplicate = await teacher('POST', route + '/preview', { rows: [rows[0], rows[0]] });
  assert.equal(duplicate.data.valid, false);
  assert.equal(duplicate.data.batchToken, null);
  const preview = await teacher('POST', route + '/preview', { rows });
  assert.equal(preview.status, 200);
  assert.equal(preview.data.valid, true);
  const created = await teacher('POST', route + '/commit', { batchToken: preview.data.batchToken });
  assert.equal(created.status, 200);
  assert.deepEqual(created.data.accounts.map(({ username }) => username), ['hs.an.1', 'hs.an.2']);
  const { username, password } = created.data.accounts[1];
  const login = await client()('POST', '/api/login', { username, password });
  assert.equal(login.status, 200);
  assert.equal(login.data.user.class.name, '12A1');
  assert.equal(login.data.user.mustChangePassword, true);
});

test('Sao lưu tạo SQLite đọc được và giữ bản sao cũ nếu lần sao lưu kế tiếp thất bại', async () => {
  const file = app.backupNow('kiem-thu');
  assert.throws(() => app.db.tx(() => app.backupNow('kiem-thu')), /VACUUM.*transaction/i);
  const backup = new DatabaseSync(file, { readOnly: true });
  try {
    assert.equal(backup.prepare('PRAGMA quick_check').get().quick_check, 'ok');
    assert.equal(backup.prepare('SELECT COUNT(*) n FROM users').get().n, 4);
    assert.deepEqual(fs.readdirSync(backupDir), [path.basename(file)]);
  } finally {
    backup.close();
  }
  assert.equal((await client()('POST', '/api/admin/backups')).status, 404);
});
