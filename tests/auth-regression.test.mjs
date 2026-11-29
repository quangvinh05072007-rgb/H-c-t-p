import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/app.mjs';
import { seedSample, SAMPLE_PASSWORD } from '../server/seed.mjs';

async function fixture(t, config = {}) {
  let clock = Date.now();
  const app = createApp({ dbFile: ':memory:', clock: () => clock, ...config });
  seedSample(app);
  const server = http.createServer(app.handle);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(async () => { await app.importJobs.close(); await new Promise(r => server.close(r)); app.db.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = async (method, path, body, headers = {}) => {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', cookie, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    return { status: res.status, data: await res.json(), headers: res.headers };
  };
  return { app, call, base, advance: () => { clock += 11 * 60 * 1000; } };
}
const account = { role: 'teacher', displayName: 'Giáo viên mới', username: 'gv.new', password: 'StrongTeacher123' };
const proxy = { origin: 'https://smartexam.example', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' };

test('Teacher registers without invitation and can log in, restore session and log out', async t => {
  const f = await fixture(t, { teacherInviteCode: 'LEGACY-IGNORED' });
  assert.equal((await f.call('POST', '/api/register', account)).status, 200);
  assert.equal((await f.call('GET', '/api/me')).data.user.username, account.username);
  assert.equal((await f.call('POST', '/api/logout', {})).status, 200);
  assert.equal((await f.call('GET', '/api/me')).status, 401);
  assert.equal((await f.call('POST', '/api/login', account)).status, 200);
  assert.equal((await f.call('GET', '/api/me')).data.user.role, 'teacher');
  assert.equal((await f.call('GET', '/api/admin/settings')).status, 403);
  assert.equal((await f.call('GET', '/api/classes/1')).status, 403);
});
test('Proxy host rewrite accepts same-origin browser fetch, preserves duplicate-name 409', async t => {
  const f = await fixture(t);
  assert.equal((await f.call('POST', '/api/register', account, proxy)).status, 200);
  assert.equal((await f.call('POST', '/api/login', account, proxy)).status, 200);
  assert.equal((await f.call('POST', '/api/register', account, proxy)).status, 409);
});
test('Foreign, opaque, malformed and untrusted forwarded origins remain blocked', async t => {
  const f = await fixture(t);
  for (const site of ['cross-site', 'same-site', 'none', '']) {
    assert.equal((await f.call('POST', '/api/register', account, { ...proxy, 'sec-fetch-site': site, 'x-forwarded-host': 'smartexam.example' })).status, 403);
  }
  for (const origin of ['null', 'not-a-url', 'file:///app', 'https://user:pass@smartexam.example']) {
    assert.equal((await f.call('POST', '/api/register', account, { ...proxy, origin })).status, 403);
  }
  assert.equal((await f.call('POST', '/api/login', {}, { origin: f.base, 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await f.call('POST', '/api/login', {}, { 'sec-fetch-site': 'cross-site' })).status, 403);
});
test('Registration rejects admin role, weak teacher password and duplicate username; rate limits attempts', async t => {
  const f = await fixture(t);
  assert.equal((await f.call('POST', '/api/register', { ...account, role: 'admin' })).status, 400);
  assert.equal((await f.call('POST', '/api/register', { ...account, password: '123456' })).status, 400);
  assert.equal((await f.call('POST', '/api/register', account)).status, 200);
  assert.equal((await f.call('POST', '/api/register', account)).status, 409);
  assert.equal((await f.call('POST', '/api/register', { ...account, username: 'gv.second' })).status, 200);
  assert.equal((await f.call('POST', '/api/register', { ...account, username: 'gv.third' })).status, 429);
  f.advance();
  assert.equal((await f.call('POST', '/api/register', { ...account, role: 'student', username: 'hs.new', password: '123456' })).status, 200);
});
test('Existing teacher/student/admin credentials work and incorrect passwords stay rejected', async t => {
  const f = await fixture(t);
  for (const username of ['gv.lan', 'hs.an.nm', 'quanly']) {
    assert.equal((await f.call('POST', '/api/login', { username, password: 'incorrect' })).status, 401);
    assert.equal((await f.call('POST', '/api/login', { username, password: SAMPLE_PASSWORD })).status, 200);
  }
});
