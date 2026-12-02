// Run locally on the server using the same configuration as npm start.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.mjs';
import { loadConfig } from './index.mjs';
import { resolveDataDir, acquireDataLock } from './modules/operations/dataSafety.mjs';
import { hashPassword } from './security.mjs';

export function initializeAdmin(db, { username, displayName, password }) {
  const login = String(username ?? '').trim().toLowerCase();
  const name = String(displayName ?? '').trim();
  if (!/^[a-z0-9._-]{3,32}$/.test(login)) throw new Error('Tên đăng nhập cần 3–32 ký tự không dấu.');
  if (name.length < 2 || name.length > 80) throw new Error('Họ tên cần 2–80 ký tự.');
  if (typeof password !== 'string' || password.trim().length < 12 || password.length > 128 || password.toLowerCase() === login) {
    throw new Error('Mật khẩu quản trị cần 12–128 ký tự và khác tên đăng nhập.');
  }
  const passHash = hashPassword(password);
  return db.tx(() => {
    if (db.get("SELECT id FROM users WHERE role = 'admin' LIMIT 1")) {
      throw new Error('Cơ sở dữ liệu đã có tài khoản quản trị.');
    }
    if (db.get('SELECT id FROM users WHERE username = ?', login)) throw new Error('Tên đăng nhập đã được sử dụng.');
    const workspace = db.get('SELECT id, sample FROM schools ORDER BY id LIMIT 1');
    if (workspace?.sample) throw new Error('Hãy dùng cơ sở dữ liệu thật để khởi tạo quản trị.');
    const schoolId = workspace?.id ?? Number(db.run('INSERT INTO schools (name, sample) VALUES (?, 0)', 'SmartExam AI').lastInsertRowid);
    const at = Date.now();
    const id = Number(db.run(
      'INSERT INTO users (school_id, role, username, display_name, pass_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      schoolId, 'admin', login, name, passHash, at,
    ).lastInsertRowid);
    db.run('INSERT INTO audit_log (school_id, user_id, action, at) VALUES (?, ?, ?, ?)', schoolId, id, 'admin_bootstrap', at);
    return id;
  });
}

const entry = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === entry) {
  let db, release;
  try {
    const root = path.resolve(path.dirname(entry), '..');
    const config = loadConfig();
    const dbFile = path.join(resolveDataDir(root, config.dataDir), 'smartexam.db');
    release = acquireDataLock(dbFile);
    db = openDb(dbFile);
    initializeAdmin(db, {
      username: process.env.SMARTEXAM_ADMIN_USERNAME,
      displayName: process.env.SMARTEXAM_ADMIN_NAME,
      password: process.env.ADMIN_PASSWORD,
    });
    console.log('Đã khởi tạo tài khoản quản trị.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    db?.close();
    release?.();
  }
}
