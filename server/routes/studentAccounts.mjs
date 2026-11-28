import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { LoginLimiter, tempPassword } from '../security.mjs';
import { readXlsx } from '../../shared/sheet.mjs';
import { buildXlsx } from '../../shared/xlsxWrite.mjs';

const scrypt = promisify(crypto.scrypt);
const LIMIT = 100;
const TTL = 15 * 60 * 1000;
const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

async function passwordHash(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function registerStudentAccountRoutes(ctx) {
  const { route, db, now, fail, audit, STAFF, teacherClassIds, classStudents } = ctx;
  const batches = new Map();
  const limiter = new LoginLimiter(30, 10 * 60 * 1000);

  function ownedClass(user, id) {
    const classId = Number(id);
    if (!Number.isSafeInteger(classId) || !teacherClassIds(user).includes(classId)) fail(403, 'Bạn không phụ trách lớp này.');
    const cls = db.get('SELECT id, name, archived_at FROM classes WHERE id = ? AND school_id = ?', classId, user.school_id);
    if (cls?.archived_at) fail(409, 'Lớp đã lưu trữ. Mở lại lớp để cấp tài khoản.');
    return cls;
  }

  function checkRate(user) {
    const key = String(user.id);
    if (limiter.blocked(key, now())) fail(429, 'Thao tác quá nhiều lần. Thử lại sau.');
    limiter.fail(key, now());
  }

  function remember(user, classId, kind, data) {
    for (const [key, batch] of batches) if (batch.expires <= now()) batches.delete(key);
    if (batches.size >= 200) fail(429, 'Có nhiều danh sách đang chờ xử lý. Hãy thử lại sau.');
    const token = crypto.randomBytes(24).toString('hex');
    const expiryTimer = setTimeout(() => batches.delete(token), TTL);
    expiryTimer.unref();
    batches.set(token, { owner: user.id, classId, kind, expires: now() + TTL, data, result: null, pending: null });
    return token;
  }

  function batchFor(user, classId, token, kind) {
    const batch = batches.get(String(token));
    if (!batch || batch.owner !== user.id || batch.classId !== classId || batch.kind !== kind || batch.expires <= now()) {
      fail(409, 'Phiên xác nhận đã hết hạn. Hãy xem trước lại danh sách.');
    }
    return batch;
  }

  async function credentials(rows) {
    const result = [];
    // Bound the scrypt work in flight and keep hashing outside the SQLite transaction.
    for (let start = 0; start < rows.length; start += 4) {
      result.push(...await Promise.all(rows.slice(start, start + 4).map(async (row) => {
        const password = tempPassword();
        return { ...row, password, hash: await passwordHash(password) };
      })));
    }
    return result;
  }

  function inspect(user, classId, input) {
    if (!Array.isArray(input) || !input.length || input.length > LIMIT) fail(400, 'Mỗi lần nhập từ 1 đến 100 học sinh.');
    const usernames = new Set();
    const names = new Set();
    const existingNames = new Set(classStudents(classId).map((student) => student.display_name.normalize('NFC').toLocaleLowerCase('vi')));
    return input.map((row, index) => {
      const name = String(row?.name ?? '').trim().replace(/\s+/g, ' ');
      const username = String(row?.username ?? '').trim().toLowerCase() || `hs.${classId}.${crypto.randomBytes(5).toString('hex')}`;
      const errors = [];
      const warnings = [];
      if (name.length < 2 || name.length > 80) errors.push('Họ tên cần từ 2 đến 80 ký tự.');
      if (!/^[a-z0-9._-]{3,32}$/.test(username)) errors.push('Tài khoản cần 3–32 ký tự không dấu, số, dấu chấm hoặc gạch.');
      if (usernames.has(username)) errors.push('Tài khoản trùng trong danh sách.');
      usernames.add(username);
      if (db.get('SELECT id FROM users WHERE username = ?', username)) errors.push('Tài khoản đã tồn tại. Học sinh có tài khoản dùng mã lớp để tham gia.');
      const nameKey = name.normalize('NFC').toLocaleLowerCase('vi');
      if (names.has(nameKey) || existingNames.has(nameKey)) {
        warnings.push('Có học sinh trùng họ tên. Kiểm tra đúng người trước khi tạo.');
      }
      names.add(nameKey);
      return { line: index + 1, name, username, errors, warnings };
    });
  }

  route('GET', '/api/classes/:id/students/template.xlsx', STAFF, async ({ user, params }) => {
    ownedClass(user, params.id);
    return { __file: { name: 'mau-hoc-sinh.xlsx', type: mime, data: await buildXlsx([{
      name: 'Hoc sinh', columns: [{ header: 'Họ và tên', width: 30 }, { header: 'Tên đăng nhập', width: 25 }], rows: [],
    }]) } };
  });

  route('POST', '/api/classes/:id/students/preview', STAFF, async ({ user, params, body, raw, query }) => {
    const cls = ownedClass(user, params.id);
    checkRate(user);
    let input = body.rows;
    if (query.filename) {
      if (!/\.xlsx$/i.test(query.filename)) fail(400, 'Chọn file Excel .xlsx theo mẫu.');
      let cells;
      try { cells = await readXlsx(raw); } catch { fail(400, 'Không đọc được file Excel. Hãy dùng mẫu .xlsx.'); }
      if (String(cells[0]?.[0]).trim() !== 'Họ và tên' || String(cells[0]?.[1]).trim() !== 'Tên đăng nhập') {
        fail(400, 'Giữ hai tiêu đề Họ và tên, Tên đăng nhập trong file mẫu.');
      }
      input = cells.slice(1).map((row) => ({ name: row[0], username: row[1] }));
    }
    const rows = inspect(user, cls.id, input);
    const valid = rows.every((row) => !row.errors.length);
    const token = valid ? remember(user, cls.id, 'create', rows.map(({ name, username }) => ({ name, username }))) : null;
    return { rows, batchToken: token, valid, expiresInSeconds: TTL / 1000 };
  });

  route('POST', '/api/classes/:id/students/commit', STAFF, async ({ user, params, body, ip }) => {
    const cls = ownedClass(user, params.id);
    const batch = batchFor(user, cls.id, body.batchToken, 'create');
    if (batch.result) return batch.result;
    if (batch.pending) return batch.pending;
    batch.pending = (async () => {
      const created = await credentials(batch.data);
      // Recheck access and usernames after hashing because another request may have changed them.
      ownedClass(user, cls.id);
      const result = db.tx(() => {
        const rows = inspect(user, cls.id, batch.data);
        if (rows.some((row) => row.errors.length)) fail(409, 'Tài khoản đã thay đổi. Hãy xem trước lại danh sách.');
        const accounts = created.map((row) => {
          const id = Number(db.run(
            "INSERT INTO users (school_id, role, username, display_name, pass_hash, class_id, created_at, must_change_password) VALUES (?, 'student', ?, ?, ?, ?, ?, 1)",
            user.school_id, row.username, row.name, row.hash, cls.id, now(),
          ).lastInsertRowid);
          db.run('INSERT INTO class_members (class_id, student_id, joined_at) VALUES (?,?,?)', cls.id, id, now());
          return { id, name: row.name, username: row.username, password: row.password };
        });
        audit(user, 'students_create', `Lớp #${cls.id}: ${accounts.length} tài khoản`, ip, { target: `class:${cls.id}` });
        return { accounts, className: cls.name };
      });
      batch.result = result;
      return result;
    })();
    try { return await batch.pending; } finally { batch.pending = null; }
  });

  route('POST', '/api/classes/:id/students/reset-preview', STAFF, ({ user, params, body }) => {
    const cls = ownedClass(user, params.id);
    checkRate(user);
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(Number))] : [];
    if (!ids.length || ids.length > LIMIT || ids.some((id) => !Number.isSafeInteger(id))) fail(400, 'Chọn từ 1 đến 100 học sinh.');
    const members = classStudents(cls.id);
    if (ids.some((id) => !members.some((member) => member.id === id))) fail(403, 'Có học sinh không thuộc lớp đang mở.');
    const reason = String(body.reason ?? '').trim();
    if (reason.length < 5 || reason.length > 300) fail(400, 'Nhập lý do từ 5 đến 300 ký tự.');
    const rows = ids.map((id) => {
      const member = members.find((member) => member.id === id);
      return { id, name: member.display_name, username: member.username };
    });
    return { batchToken: remember(user, cls.id, 'reset', { rows, reason }), rows };
  });

  route('POST', '/api/classes/:id/students/reset-commit', STAFF, async ({ user, params, body, ip }) => {
    const cls = ownedClass(user, params.id);
    const batch = batchFor(user, cls.id, body.batchToken, 'reset');
    if (batch.result) return batch.result;
    if (batch.pending) return batch.pending;
    batch.pending = (async () => {
      const prepared = await credentials(batch.data.rows);
      ownedClass(user, cls.id);
      const result = db.tx(() => {
        const ids = new Set(classStudents(cls.id).map((member) => member.id));
        if (prepared.some((row) => !ids.has(row.id))) fail(409, 'Danh sách lớp đã thay đổi. Hãy kiểm tra lại.');
        for (const row of prepared) {
          db.run('UPDATE users SET pass_hash = ?, must_change_password = 1 WHERE id = ? AND school_id = ?', row.hash, row.id, user.school_id);
          db.run('DELETE FROM sessions WHERE user_id = ?', row.id);
          audit(user, 'student_password_reset', `Học sinh #${row.id} tại lớp #${cls.id}`, ip, {
            target: `user:${row.id}`, reason: batch.data.reason,
          });
        }
        return { accounts: prepared.map(({ hash, ...row }) => row), className: cls.name };
      });
      batch.result = result;
      return result;
    })();
    try { return await batch.pending; } finally { batch.pending = null; }
  });
}
