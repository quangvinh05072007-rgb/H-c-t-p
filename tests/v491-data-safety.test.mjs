import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { acquireDataLock, configureSqlite, resolveDataDir } from '../server/modules/operations/dataSafety.mjs';
import { restoreBackup } from '../server/restore.mjs';

test('V49.1 SQLite durability profiles and busy timeout', () => {
  const db = new DatabaseSync(':memory:');
  try {
    configureSqlite(db, 'FULL');
    assert.equal(db.prepare('PRAGMA synchronous').get().synchronous, 2);
    assert.equal(db.prepare('PRAGMA busy_timeout').get().timeout, 10000);
    configureSqlite(db, 'NORMAL');
    assert.equal(db.prepare('PRAGMA synchronous').get().synchronous, 1);
    assert.throws(() => configureSqlite(db, 'invalid'));
  } finally { db.close(); }
});
test('V49.1 data path and lock fail closed', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'se-lock-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(resolveDataDir(dir, 'data', {}), path.join(dir,'data'));
  assert.throws(() => resolveDataDir(dir, 'data', { SMARTEXAM_DATA_DIR:dir, SMARTEXAM_REQUIRE_DISK:'1' }));
  const file = path.join(dir,'database.db');
  const release = acquireDataLock(file);
  try { assert.throws(() => acquireDataLock(file), /locked/); } finally { release(); }
  acquireDataLock(file)();
});
test('V49.1 restore preserves old rows and refuses active service lock', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'se-restore-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const target = path.join(dir,'target.db'), backup = path.join(dir,'backup.db');
  function create(file, id) {
    const db = new DatabaseSync(file);
    try {
      for (const table of ['schools','users','questions','exams','assignments','attempts','audit_log']) db.exec('CREATE TABLE '+table+' (id INTEGER)');
      db.exec('INSERT INTO users VALUES('+id+')');
    } finally { db.close(); }
  }
  function value(file) { const db = new DatabaseSync(file, {readOnly:true}); try {return db.prepare('SELECT id FROM users').get().id;} finally {db.close();} }
  create(target, 9); create(backup, 8);
  const release = acquireDataLock(target);
  try { assert.throws(() => restoreBackup(backup,target), /locked/); } finally {release();}
  assert.equal(value(target),9);
  const restored=restoreBackup(backup,target);
  assert.equal(value(restored.kept),9);
  assert.equal(value(target),8);
  assert.throws(()=>restoreBackup(target,target));
});
