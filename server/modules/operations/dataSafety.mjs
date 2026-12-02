import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export function resolveDataDir(root, configured = 'data', env = process.env) {
  const dir = path.resolve(root, env.SMARTEXAM_DATA_DIR || configured);
  if (env.SMARTEXAM_REQUIRE_DISK === '1') {
    if (process.platform !== 'linux' || !path.isAbsolute(env.SMARTEXAM_DATA_DIR || '')) throw new Error('Cloud requires an absolute persistent disk path.');
    const mounts = fs.readFileSync('/proc/self/mountinfo', 'utf8').split('\n');
    const found = mounts.some(line => line.split(' ')[4]?.replace(/\\040/g, ' ') === dir);
    if (!found) throw new Error('Persistent disk is not mounted at ' + dir + '; refusing to create a temporary database.');
    const dbFile = path.join(dir, 'smartexam.db');
    const initialized = fs.existsSync(path.join(dir, '.smartexam-initialized'));
    if (!fs.existsSync(dbFile) && (initialized || env.SMARTEXAM_ALLOW_INIT !== '1')) throw new Error('Database missing. Restore it or explicitly authorize first initialization.');
    if (fs.existsSync(dbFile) && (!fs.statSync(dbFile).isFile() || fs.statSync(dbFile).size === 0)) throw new Error('Existing database is not a valid nonempty file. Restore it before startup.');
  }
  return dir;
}

// Exclusive cooperative lock. Never automatically remove a stale lock: PID reuse
// and container restarts make guessing unsafe. Operator must confirm no writer.
export function acquireDataLock(dbFile) {
  const lock = dbFile + '.smartexam-lock';
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  const token = randomUUID();
  try { fs.mkdirSync(lock, { mode: 0o700 }); }
  catch (e) {
    if (e.code === 'EEXIST') throw new Error('Database is locked; stop SmartExam first. For a stale lock, verify no writer before removing ' + lock);
    throw e;
  }
  try { fs.writeFileSync(path.join(lock, 'owner'), token, { flag: 'wx', mode: 0o600 }); }
  catch (e) { fs.rmSync(lock, { recursive: true, force: true }); throw e; }
  return () => {
    try {
      if (fs.readFileSync(path.join(lock, 'owner'), 'utf8') === token) fs.rmSync(lock, { recursive: true });
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  };
}

export function configureSqlite(db, mode = process.env.SMARTEXAM_SQLITE_SYNC || 'FULL') {
  if (!['FULL', 'NORMAL'].includes(mode)) throw new Error('SMARTEXAM_SQLITE_SYNC must be FULL or NORMAL');
  db.exec('PRAGMA busy_timeout = 10000; PRAGMA synchronous = ' + mode + ';');
}
