import { createHash, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword, verifyPasswordAsync, newToken } from '../security.mjs';
import { STRANDS, TOPICS, FORMS, LEVELS, SOURCES, SOURCE_HINT, ERROR_TYPES, QUESTION_TYPES } from '../../shared/topics.mjs';
import { OFFICIAL_BLUEPRINT } from '../../shared/generate.mjs';
import { isMathVerifyAvailable, verifyMathEquivalence, validateMathExpression } from '../math-verify.mjs';
import { isOmrAvailable } from '../omr.mjs';
import { lanAddresses } from '../network.mjs';

export function registerAuthAndSystemRoutes(ctx) {
  const {
    route,
    db,
    now,
    fail,
    audit,
    config,
    limiter,
    regLimiter,
    mathLimiter,
    sessionCookie,
    publicUser,
    ensureWorkspace,
    DUMMY_HASH,
    SESSION_MS,
  } = ctx;

  const ALL_ROLES = ['admin', 'teacher', 'student'];
  const SELF_REGISTER_ROLES = ['teacher', 'student'];
  const startedAt = now();
  const teacherPolicy = config.teacherRegistration ?? process.env.SMARTEXAM_TEACHER_REGISTRATION ?? 'open';
  if (!['open', 'invite'].includes(teacherPolicy)) throw new Error('SMARTEXAM_TEACHER_REGISTRATION must be open or invite');
  const configuredInvite = config.teacherInviteCode ?? process.env.SMARTEXAM_TEACHER_INVITE_CODE ?? '';
  const inviteHash = value => createHash('sha256').update(value).digest();
  const expectedInvite = teacherPolicy === 'invite' && typeof configuredInvite === 'string' && configuredInvite.length >= 12 && configuredInvite.length <= 256
    ? inviteHash(configuredInvite)
    : null;

  // ---- kiểm tra sức khỏe & sẵn sàng vận hành ----
  route('GET', '/api/health', null, () => ({
    status: 'ok',
    uptimeSec: Math.max(0, Math.floor((now() - startedAt) / 1000)),
    timestamp: now(),
  }));

  route('GET', '/api/ready', null, () => {
    try {
      const check = db.get('SELECT 1 AS ok');
      const hasSchema = Boolean(db.get("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users'"));
      if (!check?.ok || !hasSchema) fail(503, 'Cơ sở dữ liệu chưa sẵn sàng.');
      return { status: 'ready', db: 'ok', timestamp: now() };
    } catch (err) {
      if (err?.status) throw err;
      fail(503, 'Không thể kết nối cơ sở dữ liệu.');
    }
  });

  // ---- Tự đăng ký Học sinh và Giáo viên theo cấu hình ----
  route('POST', '/api/register', null, async ({ req, body, ip, setCookie }) => {
    const regKey = `reg|${ip ?? 'local'}`;
    if (regLimiter.blocked(regKey, now())) fail(429, 'Thao tác đăng ký quá nhanh. Đợi một lát rồi thử lại.');
    const role = String(body.role ?? 'student').trim();
    if (!SELF_REGISTER_ROLES.includes(role)) {
      regLimiter.fail(regKey, now());
      fail(400, 'Chỉ hỗ trợ đăng ký vai trò Học sinh hoặc Giáo viên.');
    }
    if (role === 'teacher' && teacherPolicy === 'invite') {
      if (!expectedInvite) fail(503, 'Đăng ký giáo viên chưa mở. Liên hệ quản trị viên.');
      const invite = body.teacherInviteCode;
      if (typeof invite !== 'string' || invite.length > 256 || !timingSafeEqual(expectedInvite, inviteHash(invite))) {
        regLimiter.fail(regKey, now());
        fail(403, 'Mã mời giáo viên không hợp lệ.');
      }
    }
    const displayName = String(body.displayName ?? '').trim();
    if (displayName.length < 2 || displayName.length > 80) {
      regLimiter.fail(regKey, now());
      fail(400, 'Họ tên cần từ 2 đến 80 ký tự.');
    }
    const username = String(body.username ?? '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      regLimiter.fail(regKey, now());
      fail(400, 'Tên đăng nhập 3–32 ký tự: chữ không dấu, số, dấu chấm hoặc gạch.');
    }
    const minPassLen = role === 'teacher' ? 8 : 6;
    const password = String(body.password ?? '');
    if (password.length < minPassLen || password.length > 128 || !password.trim()) {
      regLimiter.fail(regKey, now());
      fail(400, `Mật khẩu cần ${minPassLen}–128 ký tự và không chỉ chứa khoảng trắng.`);
    }
    if (db.get('SELECT id FROM users WHERE username = ?', username)) {
      regLimiter.fail(regKey, now());
      fail(409, 'Tên đăng nhập này đã được sử dụng. Hãy chọn tên khác.');
    }

    // Ghi nhận mọi lượt tạo tài khoản thành công vào cửa sổ giới hạn tốc độ để chống spam tạo hàng loạt.
    regLimiter.fail(regKey, now());

    const workspaceId = ensureWorkspace();
    const t = now();
    const passHash = hashPassword(password);
    const token = newToken();
    const userId = db.tx(() => {
      const id = Number(
        db.run(
          'INSERT INTO users (school_id, role, username, display_name, pass_hash, class_id, created_at) VALUES (?,?,?,?,?,NULL,?)',
          workspaceId,
          role,
          username,
          displayName,
          passHash,
          t,
        ).lastInsertRowid,
      );
      db.run('DELETE FROM sessions WHERE expires_at < ?', t);
      db.run('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?,?,?,?)', token, id, t, t + SESSION_MS);
      return id;
    });
    const u = db.get('SELECT * FROM users WHERE id = ?', userId);
    setCookie(sessionCookie(token, SESSION_MS / 1000, req));
    audit(u, 'register', role, ip);
    return { token, user: publicUser(u) };
  });

  // ---- phiên đăng nhập ----
  route('POST', '/api/login', null, async ({ req, body, ip, setCookie }) => {
    if (body.role !== undefined && !ALL_ROLES.includes(body.role)) fail(400, 'Vai trò không hợp lệ.');
    const username = String(body.username ?? '').trim().toLowerCase();
    const key = `${username}|${ip}`;
    if (limiter.blocked(key, now())) fail(429, 'Sai mật khẩu quá nhiều lần. Đợi 10 phút rồi thử lại.');
    const u = db.get('SELECT * FROM users WHERE username = ? AND active = 1', username);
    // Luôn băm một lần dù không có tài khoản: không lộ tên đăng nhập nào tồn tại qua thời gian trả lời.
    const okPw = u ? await verifyPasswordAsync(body.password ?? '', u.pass_hash) : (await verifyPasswordAsync(body.password ?? '', DUMMY_HASH), false);
    if (!okPw) {
      limiter.fail(key, now());
      fail(401, 'Sai tên đăng nhập hoặc mật khẩu.');
    }
    limiter.reset(key);
    const roleLabelMap = { admin: 'Quản trị nội dung', teacher: 'Giáo viên', student: 'Học sinh' };
    if (body.role && body.role !== u.role) fail(403, `Tài khoản này thuộc vai trò ${roleLabelMap[u.role] ?? u.role}. Hãy đổi lựa chọn rồi đăng nhập lại.`);
    const token = newToken();
    db.tx(() => {
      db.run('DELETE FROM sessions WHERE expires_at < ?', now());
      db.run('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?,?,?,?)', token, u.id, now(), now() + SESSION_MS);
    });
    setCookie(sessionCookie(token, SESSION_MS / 1000, req));
    audit(u, 'login', null, ip);
    return { token, user: publicUser(u) };
  });

  route('POST', '/api/logout', ALL_ROLES, ({ req, user, token, setCookie, ip }) => {
    db.run('DELETE FROM sessions WHERE token = ?', token);
    setCookie(sessionCookie('', 0, req));
    audit(user, 'logout', null, ip);
    return { ok: true };
  });

  route('GET', '/api/me', ALL_ROLES, ({ user }) => ({ user: publicUser(user) }));

  route('POST', '/api/me/password', ALL_ROLES, async ({ user, token, body, ip }) => {
    const pwKey = `pw:${user.id}|${ip ?? ''}`;
    if (limiter.blocked(pwKey, now())) fail(429, 'Nhập sai mật khẩu cũ quá nhiều lần. Đợi 10 phút rồi thử lại.');
    const oldPw = String(body.oldPassword ?? '');
    const okOld = await verifyPasswordAsync(oldPw, user.pass_hash);
    if (!okOld) {
      limiter.fail(pwKey, now());
      fail(400, 'Mật khẩu cũ không đúng.');
    }
    limiter.reset(pwKey);
    const newPw = String(body.newPassword ?? '');
    if (newPw.length < 6 || newPw.length > 128 || !newPw.trim()) fail(400, 'Mật khẩu mới cần 6–128 ký tự và không chỉ chứa khoảng trắng.');
    if (newPw === oldPw) fail(400, 'Mật khẩu mới phải khác mật khẩu cũ.');
    db.tx(() => {
      db.run('UPDATE users SET pass_hash = ?, must_change_password = 0 WHERE id = ?', hashPassword(newPw), user.id);
      db.run('DELETE FROM sessions WHERE user_id = ? AND token != ?', user.id, token ?? '');
    });
    audit(user, 'password_change', null, ip);
    return { ok: true };
  });

  // ---- siêu dữ liệu 4 tầng kiến thức ----
  route('GET', '/api/meta', null, ({ user }) => ({
    strands: STRANDS,
    topics: TOPICS.map(({ code, grade, strand, name, forms }) => ({
      code,
      grade,
      strand,
      name,
      forms: (forms ?? []).map(({ code: fc, name: fn }) => ({ code: fc, name: fn })),
    })),
    forms: FORMS.map(({ code, topic, grade, strand, name }) => ({ code, topic, grade, strand, name })),
    levels: LEVELS,
    sources: SOURCES,
    sourceHints: SOURCE_HINT,
    errorTypes: ERROR_TYPES,
    types: QUESTION_TYPES,
    officialBlueprint: OFFICIAL_BLUEPRINT,
    mathVerifyAvailable: isMathVerifyAvailable(),
    omrAvailable: isOmrAvailable(),
    teacherRegistrationRequiresInvite: teacherPolicy === 'invite',
    coreEngines: {
      computeEngine: true,
      miniSearch: true,
      pdfExport: true,
      docxExport: true,
    },
    lanIps: user && (user.role === 'teacher' || user.role === 'admin')
      ? lanAddresses()
      : [],
    serverNow: now(),
  }));

  // ---- kiểm tra biểu thức toán ----
  route('POST', '/api/math/verify', null, async ({ body, ip }) => {
    const k = `math:${ip ?? 'local'}`;
    if (mathLimiter.blocked(k, now())) fail(429, 'Gửi quá nhiều yêu cầu kiểm tra biểu thức. Đợi một lát.');
    mathLimiter.fail(k, now());
    const expr1 = String(body.expr1 ?? '').trim();
    const expr2 = String(body.expr2 ?? '').trim();
    if (!expr1 || !expr2) fail(400, 'Cần truyền cả hai biểu thức expr1 và expr2.');
    if (expr1.length > 1500 || expr2.length > 1500) fail(400, 'Biểu thức quá dài (tối đa 1500 ký tự).');
    return verifyMathEquivalence(expr1, expr2);
  });

  route('POST', '/api/math/validate', null, async ({ body, ip }) => {
    const k = `math:${ip ?? 'local'}`;
    if (mathLimiter.blocked(k, now())) fail(429, 'Gửi quá nhiều yêu cầu kiểm tra biểu thức. Đợi một lát.');
    mathLimiter.fail(k, now());
    const expr = String(body.expr ?? '').trim();
    if (!expr) fail(400, 'Cần truyền biểu thức expr.');
    if (expr.length > 1500) fail(400, 'Biểu thức quá dài (tối đa 1500 ký tự).');
    return validateMathExpression(expr);
  });

  // ---- sao lưu nội bộ (dùng cho tiến trình định kỳ) ----
  function backupNow(reason = 'auto') {
    if (!config.backupDir) fail(400, 'Chưa cấu hình thư mục sao lưu.');
    fs.mkdirSync(config.backupDir, { recursive: true });
    const stamp = new Date(now() + 7 * 3600000).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 13);
    const file = path.join(config.backupDir, `smartexam-${stamp}-${reason}.db`);
    const stagingDir = fs.mkdtempSync(path.join(config.backupDir, '.snapshot-'));
    const stagingFile = path.join(stagingDir, 'database.db');
    try {
      db.raw.exec(`VACUUM INTO '${stagingFile.replace(/'/g, "''")}'`);
      fs.renameSync(stagingFile, file);
    } finally {
      fs.rmSync(stagingDir, { recursive: true, force: true });
    }
    const all = fs.readdirSync(config.backupDir).filter((f) => /^smartexam-.*\.db$/.test(f)).sort();
    for (const old of all.slice(0, Math.max(0, all.length - (config.keepBackups ?? 14)))) fs.rmSync(path.join(config.backupDir, old));
    return file;
  }

  // ---- tài khoản mẫu (3 vai trò: Quản trị nội dung, Giáo viên, Học sinh) ----
  route('GET', '/api/demo', null, () => {
    const isSample = process.env.NODE_ENV !== 'production' && process.env.SMARTEXAM_DEMO === 'true' && !!db.get("SELECT id FROM users WHERE username = 'hs.an.nm' AND school_id IN (SELECT id FROM schools WHERE sample = 1)");
    return {
      sample: isSample,
      accounts: isSample
        ? [
            { u: 'admin', role: 'admin', who: 'Quản trị nội dung — Ngân hàng, Lộ trình & Đề có sẵn' },
            { u: 'gv.lan', role: 'teacher', who: 'Cô Nguyễn Thị Lan — GV Toán 12A1 (Lớp & Ra bài)' },
            { u: 'hs.an.nm', role: 'student', who: 'Nguyễn Minh An — Học sinh lớp 12A1' },
          ]
        : [],
    };
  });

  route('GET', '/api/setup', null, () => ({ needsSetup: false }));

  return { backupNow };
}
