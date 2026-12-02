// Khôi phục CSDL từ một bản sao lưu: node server/restore.mjs <file-sao-luu> [file-db-dich]
// Phải tắt máy chủ trước. Bản đang dùng được chép sang "*.truoc-khoi-phuc-<giờ>" trước khi thay.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { acquireDataLock, resolveDataDir } from './modules/operations/dataSafety.mjs';

const REQUIRED_TABLES = ['schools', 'users', 'questions', 'exams', 'assignments', 'attempts', 'audit_log'];

/** Kiểm tra bản sao lưu đọc được và có đủ bảng chính. Trả về số tài khoản. */
export function verifyBackup(file) {
  if (!fs.existsSync(file)) throw new Error(`Không thấy file sao lưu: ${file}`);
  let db;
  try {
    db = new DatabaseSync(file, { readOnly: true });
    const check = db.prepare('PRAGMA integrity_check').all();
    if (check.length !== 1 || check[0].integrity_check !== 'ok') throw new Error('Bản sao lưu bị hỏng (integrity_check không đạt).');
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name));
    const missing = REQUIRED_TABLES.filter((t) => !tables.has(t));
    if (missing.length) throw new Error(`Bản sao lưu thiếu bảng: ${missing.join(', ')}.`);
    return db.prepare('SELECT COUNT(*) n FROM users').get().n;
  } catch (e) {
    if (e.message.startsWith('Bản sao lưu')) throw e;
    throw new Error(`Không đọc được bản sao lưu: ${e.message}`);
  } finally {
    db?.close();
  }
}

export function restoreBackup(backupFile, dbFile, now = Date.now()) {
  if (path.resolve(backupFile) === path.resolve(dbFile)) throw new Error('Không thể khôi phục từ chính CSDL đang dùng.');
  if (['-wal', '-shm', '-journal'].some(s => fs.existsSync(backupFile + s))) throw new Error('Chỉ nhận bản sao lưu SQLite độc lập, không có sidecar.');
  const users = verifyBackup(backupFile);
  const release = acquireDataLock(dbFile);
  const staging = dbFile + '.restore-' + randomUUID();
  let kept = null;
  try {
    fs.copyFileSync(backupFile, staging, fs.constants.COPYFILE_EXCL);
    verifyBackup(staging);
    if (fs.existsSync(dbFile)) {
      const stamp = new Date(now + 7 * 3600000).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
      kept = dbFile + '.truoc-khoi-phuc-' + stamp + '-' + randomUUID();
      const current = new DatabaseSync(dbFile);
      try {
        current.exec('PRAGMA busy_timeout=1000');
        current.exec("VACUUM INTO '" + kept.replace(/'/g, "''") + "'");
        verifyBackup(kept);
        const checkpoint = current.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
        if (checkpoint.busy) throw new Error('CSDL đang được sử dụng; dừng mọi tiến trình trước khi khôi phục.');
      } finally { current.close(); }
    }
    // Do not delete sidecars manually. An offline database should have none
    // (or an empty WAL). If another writer remains, stop rather than replace.
    if (['-wal', '-shm', '-journal'].some(s => fs.existsSync(dbFile + s))) throw new Error('CSDL còn sidecar; kiểm tra tiến trình đang mở trước khi khôi phục.');
    const fd = fs.openSync(staging, 'r+');
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(staging, dbFile);
    return { users, kept };
  } finally {
    fs.rmSync(staging, { force: true });
    release();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const [src, dest] = process.argv.slice(2);
  if (!src) {
    console.error('Cách dùng: npm run restore -- data/backups/smartexam-….db');
    process.exit(1);
  }
  try {
    const read = f => fs.existsSync(path.join(root, f)) ? JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')) : {};
    const config = { ...read('config.json'), ...read('config.local.json') };
    const target = dest ?? path.join(resolveDataDir(root, config.dataDir), 'smartexam.db');
    const r = restoreBackup(path.resolve(src), path.resolve(target));
    console.log(`Đã khôi phục (${r.users} tài khoản).${r.kept ? ` Bản cũ giữ tại: ${r.kept}` : ''}`);
  } catch (e) {
    console.error(`Không khôi phục được: ${e.message}`);
    process.exit(1);
  }
}
