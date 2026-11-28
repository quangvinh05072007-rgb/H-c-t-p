import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/app.mjs';
import { seedSample, SAMPLE_PASSWORD } from '../server/seed.mjs';
import { buildXlsx } from '../shared/xlsxWrite.mjs';
import { readXlsx } from '../shared/sheet.mjs';

let app, server, base;
before(async () => {
  app = createApp();
  seedSample(app);
  server = http.createServer(app.handle);
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await app.importJobs.close();
  app.db.close();
});

function client() {
  let cookie = '';
  return async (method, path, body, raw) => {
    const response = await fetch(base + path, {
      method,
      headers: { cookie, ...(raw ? { 'x-smartexam': '1' } : { 'content-type': 'application/json' }) },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
    });
    if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
    return { status: response.status, data: response.headers.get('content-type').includes('application/json')
      ? await response.json() : Buffer.from(await response.arrayBuffer()) };
  };
}

test('Student accounts preview, atomic creation, retry, class permission and credential reset', async () => {
  const teacher = client(), other = client(), student = client();
  for (const [request, username] of [[teacher, 'gv.lan'], [other, 'gv.minh'], [student, 'hs.an.nm']]) {
    assert.equal((await request('POST', '/api/login', { username, password: SAMPLE_PASSWORD })).status, 200);
  }
  const prefix = '/api/classes/1/students';
  const rows = [{ name: 'Lê Văn Học', username: 'hoc.test' }, { name: 'Trần Thị Sinh', username: '' }];
  assert.equal((await other('POST', prefix + '/preview', { rows })).status, 403);
  assert.equal((await student('POST', prefix + '/preview', { rows })).status, 403);
  const template = await teacher('GET', prefix + '/template.xlsx');
  assert.equal(template.status, 200);
  assert.deepEqual(await readXlsx(template.data), [['Họ và tên', 'Tên đăng nhập']]);
  const file = await buildXlsx([{ rows: [['Họ và tên', 'Tên đăng nhập'], ...rows.map((row) => [row.name, row.username])] }]);
  const preview = await teacher('POST', prefix + '/preview?filename=danh-sach.xlsx', undefined, file);
  assert.equal(preview.status, 200);
  assert.equal(preview.data.valid, true);
  assert.ok(preview.data.rows[1].username.startsWith('hs.1.'));
  const invalid = await teacher('POST', prefix + '/preview', { rows: [{ name: 'Học sinh', username: 'admin' }] });
  assert.equal(invalid.data.valid, false);
  assert.equal(invalid.data.batchToken, null);
  const duplicate = await teacher('POST', prefix + '/preview', { rows: [rows[0], rows[0]] });
  assert.equal(duplicate.data.valid, false);
  assert.match(duplicate.data.rows[1].errors.join(' '), /trùng/);
  assert.equal((await other('POST', prefix + '/commit', { batchToken: preview.data.batchToken })).status, 403);

  const [created, retry] = await Promise.all([
    teacher('POST', prefix + '/commit', { batchToken: preview.data.batchToken }),
    teacher('POST', prefix + '/commit', { batchToken: preview.data.batchToken }),
  ]);
  assert.equal(created.status, 200);
  assert.deepEqual(retry.data, created.data);
  assert.equal(app.db.get("SELECT COUNT(*) n FROM users WHERE username='hoc.test'").n, 1);
  const account = created.data.accounts[0];
  const login = client();
  assert.equal((await login('POST', '/api/login', { username: account.username, password: account.password })).status, 200);
  assert.equal((await login('GET', '/api/me')).data.user.mustChangePassword, true);
  assert.equal((await login('GET', '/api/student/class')).status, 403);
  const permanentPassword = 'MatKhauMoi-2026!';
  assert.equal((await login('POST', '/api/me/password', { oldPassword: account.password, newPassword: permanentPassword })).status, 200);
  assert.equal((await login('GET', '/api/me')).data.user.mustChangePassword, false);
  assert.equal((await login('GET', '/api/student/class')).data.class.id, 1);

  const reset = await teacher('POST', prefix + '/reset-preview', { ids: [account.id], reason: 'Học sinh quên mật khẩu' });
  assert.equal(reset.status, 200);
  const changed = await teacher('POST', prefix + '/reset-commit', { batchToken: reset.data.batchToken });
  assert.equal(changed.status, 200);
  assert.notEqual(changed.data.accounts[0].password, account.password);
  assert.equal((await login('GET', '/api/me')).status, 401);
  const loginNew = client();
  assert.equal((await loginNew('POST', '/api/login', { username: account.username, password: permanentPassword })).status, 401);
  assert.equal((await loginNew('POST', '/api/login', { username: account.username, password: changed.data.accounts[0].password })).status, 200);
  assert.equal((await loginNew('GET', '/api/me')).data.user.mustChangePassword, true);
  assert.equal((await loginNew('GET', '/api/student/class')).status, 403);
  assert.deepEqual((await teacher('POST', prefix + '/reset-commit', { batchToken: reset.data.batchToken })).data, changed.data);
  assert.equal(app.db.get("SELECT COUNT(*) n FROM audit_log WHERE action='student_password_reset' AND target=?", `user:${account.id}`).n, 1);
  assert.equal((await teacher('POST', prefix + '/reset-preview', { ids: [1], reason: 'Không thuộc lớp này' })).status, 403);
  assert.equal((await teacher('POST', prefix + '/reset-preview', { ids: [account.id], reason: 'x' })).status, 400);

  const stale = await teacher('POST', prefix + '/preview', { rows: [{ name: 'Danh sách chờ', username: 'race.test' }] });
  await teacher('POST', prefix + '/commit', { batchToken: (await teacher('POST', prefix + '/preview', { rows: [{ name: 'Đã được tạo', username: 'race.test' }] })).data.batchToken });
  assert.equal((await teacher('POST', prefix + '/commit', { batchToken: stale.data.batchToken })).status, 409);
  assert.equal(app.db.get("SELECT COUNT(*) n FROM users WHERE username='race.test'").n, 1);
  const audit = JSON.stringify(app.db.all("SELECT * FROM audit_log WHERE action IN ('student_password_reset','students_create')"));
  assert.equal(audit.includes(account.password), false);
  assert.equal(audit.includes(changed.data.accounts[0].password), false);
});
