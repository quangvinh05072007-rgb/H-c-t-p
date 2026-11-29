import assert from 'node:assert/strict';
import { test } from 'node:test';
import http from 'node:http';
import { createApp } from '../server/app.mjs';
import { seedSample, SAMPLE_PASSWORD } from '../server/seed.mjs';

test('JSON primitives and arrays are rejected before route handlers; valid login and role boundaries remain intact', async () => {
  const app = createApp({ dbFile: ':memory:' });
  seedSample(app);
  const server = http.createServer(app.handle);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    for (const body of ['null', '[]', 'true', '42', '"text"', '{bad']) {
      const res = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body });
      assert.equal(res.status, 400, body);
      assert.ok((await res.json()).error);
    }
    for (const username of ['admin', 'gv.lan', 'hs.an.nm']) {
      const res = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({username, password: SAMPLE_PASSWORD}) });
      assert.equal(res.status, 200);
      const cookie = res.headers.get('set-cookie').split(';')[0];
      const bad = await fetch(base + '/api/me/password', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: 'null' });
      assert.equal(bad.status, 400);
      const coverage = await fetch(base + '/api/bank/coverage', { headers: { cookie } });
      assert.equal(coverage.status, username === 'admin' ? 200 : 403);
      const lessons = await fetch(base + '/api/lessons/manage', { headers: { cookie } });
      assert.equal(lessons.status, username === 'admin' ? 200 : 403);
      const logout = await fetch(base + '/api/logout', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: '{}' });
      assert.equal(logout.status, 200);
      assert.equal((await fetch(base + '/api/me', { headers: { cookie } })).status, 401);
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
    await app.importJobs.close();
    app.db.close();
  }
});
