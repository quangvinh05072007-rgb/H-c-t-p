import { createHash } from 'node:crypto';
// Canonical JSON object ordering; array ordering remains significant.
function canonicalJson(value) {
  if (Array.isArray(value)) return '[' + value.map(v => canonicalJson(v)).join(',') + ']';
  if (value !== null && typeof value === 'object') return '{' + Object.keys(value).sort().filter(k => value[k] !== undefined).map(k => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
  return JSON.stringify(value) ?? 'null';
}
const digest = text => createHash('sha256').update(text).digest('hex');
// Called inside the same synchronous SQLite transaction as the operation.
export function replayQuickExam(db, user, operation, key, payload, fail) {
  if (key == null) return null;
  if (typeof key !== 'string' || !/^[a-zA-Z0-9_-]{12,128}$/.test(key)) fail(400, 'Mã yêu cầu không hợp lệ.');
  const hash = digest(canonicalJson(payload));
  const row = db.get('SELECT request_hash, result_json AS result_text FROM quick_exam_requests WHERE school_id=? AND user_id=? AND operation=? AND request_key=?', user.school_id, user.id, operation, key);
  if (row && row.request_hash !== hash) fail(409, 'Yêu cầu đã được dùng với cấu hình khác. Khôi phục cấu hình cũ để tiếp tục.');
  return { hash, result: row ? JSON.parse(row.result_text) : null };
}
export function recordQuickExam(db, user, operation, key, replay, result) {
  if (replay) db.run('INSERT INTO quick_exam_requests VALUES (?,?,?,?,?,?)', user.school_id, user.id, operation, key, replay.hash, JSON.stringify(result));
  return result;
}
