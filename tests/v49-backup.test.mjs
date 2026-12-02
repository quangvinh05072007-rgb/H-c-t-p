import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createVerifiedBackup } from '../server/modules/operations/backup.mjs';

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'se-v49-'));
  const db = new DatabaseSync(path.join(dir, 'source.db'));
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE attempts(id INTEGER PRIMARY KEY, score REAL); INSERT INTO attempts VALUES(1, 9.5)');
  t.after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  return { db, directory: path.join(dir, "backup's") };
}
function score(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try { return db.prepare('SELECT score FROM attempts').get().score; } finally { db.close(); }
}
test('V49 backup: same timestamp never overwrites a previous WAL snapshot', t => {
  const { db, directory } = fixture(t);
  const opts = { directory, now: 1760000000000, keep: 3 };
  const a = createVerifiedBackup(db, opts);
  db.exec('UPDATE attempts SET score=8');
  const b = createVerifiedBackup(db, opts);
  assert.notEqual(a, b);
  assert.equal(score(a), 9.5);
  assert.equal(score(b), 8);
});
test('V49 backup: retention preserves new snapshot even if clock moves backwards', t => {
  const { db, directory } = fixture(t);
  const a = createVerifiedBackup(db, { directory, now: 1760000000000, keep: 1 });
  const b = createVerifiedBackup(db, { directory, now: 1750000000000, keep: 1 });
  assert.equal(fs.existsSync(a), false);
  assert.equal(score(b), 9.5);
  assert.deepEqual(fs.readdirSync(directory), [path.basename(b)]);
});
test('V49 backup: invalid settings and failed snapshot do not prune valid data', t => {
  const { db, directory } = fixture(t);
  const a = createVerifiedBackup(db, { directory });
  assert.throws(() => createVerifiedBackup(db, { directory, reason: '../bad' }));
  assert.throws(() => createVerifiedBackup(db, { directory, keep: 0 }));
  assert.throws(() => createVerifiedBackup({ exec() { throw new Error('simulated failure'); } }, { directory, keep: 1 }));
  assert.equal(score(a), 9.5);
  assert.deepEqual(fs.readdirSync(directory), [path.basename(a)]);
});
