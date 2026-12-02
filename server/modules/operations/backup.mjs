import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

// Local SQLite snapshot; no second database runtime or network dependencies.
export function createVerifiedBackup(raw, { directory, reason = 'auto', now = Date.now(), keep = 14 } = {}) {
  if (!directory || !Number.isSafeInteger(keep) || keep < 1) throw new Error('Cấu hình sao lưu không hợp lệ.');
  if (typeof reason !== 'string' || !/^[a-zA-Z0-9_-]{1,40}$/.test(reason)) throw new Error('Nhãn sao lưu không hợp lệ.');
  const stamp = new Date(now + 7 * 3600000).toISOString().replace(/[-:]/g, '').replace('T', '-').replace('.', '').replace('Z', '');
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = path.join(directory, `smartexam-${stamp}-${randomUUID()}-${reason}.db`);
  const staging = fs.mkdtempSync(path.join(directory, '.snapshot-'));
  const snapshot = path.join(staging, 'database.db');
  try {
    raw.exec(`VACUUM INTO '${snapshot.replace(/'/g, "''")}'`);
    const check = new DatabaseSync(snapshot, { readOnly: true });
    try {
      const rows = check.prepare('PRAGMA quick_check').all();
      if (rows.length !== 1 || rows[0].quick_check !== 'ok') throw new Error('Bản sao lưu không đạt quick_check.');
    } finally { check.close(); }
    fs.chmodSync(snapshot, 0o600);
    const fd = fs.openSync(snapshot, 'r+');
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(snapshot, file);
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
  // Keep the newly created file even if the system clock moved backwards.
  const old = fs.readdirSync(directory).filter(name => /^smartexam-.*\.db$/.test(name) && name !== path.basename(file))
    .filter(name => fs.lstatSync(path.join(directory, name)).isFile())
    .sort((a, b) => fs.statSync(path.join(directory, a)).mtimeMs - fs.statSync(path.join(directory, b)).mtimeMs || a.localeCompare(b));
  for (const name of old.slice(0, Math.max(0, old.length - keep + 1))) fs.rmSync(path.join(directory, name));
  return file;
}
