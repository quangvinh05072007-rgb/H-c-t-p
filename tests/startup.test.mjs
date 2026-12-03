import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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

test('Lệnh khôi phục dùng thư mục dữ liệu của máy chủ và hỗ trợ đích ghi đè', async (t) => {
  const { openDb } = await import('../server/db.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'smartexam-restore-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const serverDir = fileURLToPath(new URL('../server/', import.meta.url));
  fs.cpSync(serverDir, path.join(dir, 'server'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ dataDir: 'base-data' }));
  fs.writeFileSync(path.join(dir, 'config.local.json'), JSON.stringify({ dataDir: 'school-data' }));
  const backupFile = path.join(dir, 'backup.db');
  const backup = openDb(backupFile);
  backup.close();

  const runRestore = (...args) => {
    const result = spawnSync(process.execPath, ['server/restore.mjs', backupFile, ...args], {
      cwd: dir,
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
  };
  runRestore();
  assert.deepEqual(fs.readFileSync(path.join(dir, 'school-data', 'smartexam.db')), fs.readFileSync(backupFile));
  assert.equal(fs.existsSync(path.join(dir, 'data', 'smartexam.db')), false);
  assert.equal(fs.existsSync(path.join(dir, 'base-data', 'smartexam.db')), false);
  runRestore('separate/restore.db');
  assert.deepEqual(fs.readFileSync(path.join(dir, 'separate', 'restore.db')), fs.readFileSync(backupFile));
  const absoluteDir = path.join(dir, 'absolute-data');
  fs.writeFileSync(path.join(dir, 'config.local.json'), JSON.stringify({ dataDir: absoluteDir }));
  runRestore();
  assert.deepEqual(fs.readFileSync(path.join(absoluteDir, 'smartexam.db')), fs.readFileSync(backupFile));
});
