import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../server/index.mjs';

// Khởi động máy chủ thật (không qua createApp trực tiếp) để bắt lỗi ở tệp khởi động.
test('Máy chủ khởi động được và trả lời /api/meta', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'smartexam-start-'));
  const log = console.log;
  console.log = () => {};
  try {
    const { server, app } = startServer({ port: 0, dataDir: dir, viteMiddleware: (req, res) => res.end('') });
    await new Promise((r) => (server.listening ? r() : server.once('listening', r)));
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/meta`);
    assert.equal(res.status, 200);
    assert.ok(Array.isArray((await res.json()).topics));
    await new Promise((r) => server.close(r));
    await app.importJobs.close();
    app.db.close();
  } finally {
    console.log = log;
    process.removeAllListeners('SIGINT');
    process.removeAllListeners('SIGTERM');
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Khởi tạo quản trị trên dữ liệu thật, giữ người dùng cũ và từ chối ghi đè', async () => {
  const { openDb } = await import('../server/db.mjs');
  const { initializeAdmin } = await import('../server/init-admin.mjs');
  const { verifyPasswordAsync } = await import('../server/security.mjs');
  const db = openDb(':memory:');
  try {
    const schoolId = Number(db.run('INSERT INTO schools(name) VALUES (?)', 'SmartExam').lastInsertRowid);
    db.run('INSERT INTO users(school_id,role,username,display_name,pass_hash,created_at) VALUES (?,?,?,?,?,?)',
      schoolId, 'teacher', 'teacher.test', 'GV kiểm thử', 'fixture', Date.now());
    const info = { username: 'Admin.Test', displayName: 'Quản trị kiểm thử', password: 'Test-admin-strong-872' };
    assert.throws(() => initializeAdmin(db, { ...info, password: 'weak' }), /12–128/);
    const id = initializeAdmin(db, info);
    const admin = db.get('SELECT * FROM users WHERE id = ?', id);
    assert.equal(admin.role, 'admin');
    assert.equal(admin.username, 'admin.test');
    assert.equal(admin.school_id, schoolId);
    assert.equal(await verifyPasswordAsync(info.password, admin.pass_hash), true);
    assert.throws(() => initializeAdmin(db, { ...info, username: 'another.admin' }), /đã có/);
    assert.equal(db.get('SELECT pass_hash FROM users WHERE username = ?', 'teacher.test').pass_hash, 'fixture');
  } finally {
    db.close();
  }
});
