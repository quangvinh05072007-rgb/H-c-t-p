// Máy chủ API SmartExam AI. createApp(config) trả về hàm xử lý yêu cầu http, dùng cho cả chạy thật và test.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { openDb, toQuestion } from './db.mjs';
import { hashPassword, LoginLimiter, parseCookies, sanitizeFilename } from './security.mjs';
import { gradeAttempt, gradeQuestion } from '../shared/grading.mjs';
import { vnDay, scheduleReview, startOfDayMs } from '../shared/spaced.mjs';
import { makeVariant, toOriginalResponse } from '../shared/generate.mjs';
import { diagnoseAttempt, diagnoseItem, computeMastery, computeFormMastery, recommend } from '../shared/diagnose.mjs';
import { TOPIC_BY_CODE, QUESTION_TYPES } from '../shared/topics.mjs';
import { registerReports } from './reports.mjs';
import { registerCurriculum } from './curriculum.mjs';
import { registerAuthAndSystemRoutes } from './routes/authAndSystem.mjs';
import { registerQuestionRoutes } from './routes/questions.mjs';
import { registerImportAndLessonRoutes } from './routes/importAndLessons.mjs';
import { registerExamAndOmrRoutes } from './routes/examsAndOmr.mjs';
import { registerClassroomAndTeacherRoutes } from './routes/classroomAndTeacher.mjs';
import { registerStudentAccountRoutes } from './routes/studentAccounts.mjs';
import { registerStudentRoutes } from './routes/student.mjs';

export const SAVE_GRACE_MS = 30 * 1000; // ân hạn mạng sau giờ nộp

function assignmentReleaseAt(assignment) {
  return assignment.close_at + (assignment.max_attempts > 1 || assignment.shared_exam_id ? SAVE_GRACE_MS : 0);
}
export const LATE_WINDOW_MS = 15 * 60 * 1000; // nhận bản đồng bộ muộn (mất mạng) để giáo viên quyết định
const SESSION_MS = 12 * 3600 * 1000;
const DAY_GOAL = 10;

class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}
const fail = (status, message, extra) => {
  throw new HttpError(status, message, extra);
};

const DUMMY_HASH = hashPassword('khong-co-tai-khoan');
const dayKey = vnDay; // ngày lịch giờ Việt Nam

/** Kiểm tra câu hỏi đủ điều kiện duyệt. Trả về danh sách lỗi (rỗng = hợp lệ). */
export function validateQuestion(q) {
  const errs = [];
  if (!QUESTION_TYPES[q.type]) errs.push('Loại câu không hợp lệ.');
  if (!String(q.stem ?? '').trim()) errs.push('Thiếu đề bài.');
  if (!TOPIC_BY_CODE[q.topic]) errs.push('Chưa chọn chuyên đề.');
  if (![1, 2, 3].includes(Number(q.level))) errs.push('Chưa chọn mức độ.');
  if (q.type === 'mcq') {
    if (!Array.isArray(q.options) || q.options.length !== 4 || q.options.some((o) => !String(o ?? '').trim())) errs.push('Cần đủ 4 phương án A–D.');
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) errs.push('Chưa chọn đáp án đúng.');
  } else if (q.type === 'tf') {
    if (!Array.isArray(q.options) || q.options.length !== 4 || q.options.some((o) => !String(o ?? '').trim())) errs.push('Cần đủ 4 ý a)–d).');
    if (!Array.isArray(q.answer) || q.answer.length !== 4 || q.answer.some((x) => typeof x !== 'boolean')) errs.push('Chọn Đúng/Sai cho cả 4 ý.');
  } else if (q.type === 'short') {
    if (!String(q.answer ?? '').trim()) errs.push('Chưa nhập đáp án.');
  }
  return errs;
}

export function createApp(config = {}) {
  const db = openDb(config.dbFile ?? ':memory:');
  let clockFn = config.clock ?? (() => Date.now());
  const now = () => clockFn();
  const limiter = new LoginLimiter();
  const regLimiter = new LoginLimiter(5, 10 * 60 * 1000, 1000);
  const mathLimiter = new LoginLimiter(120, 60 * 1000, 5000);
  const distDir = config.distDir;
  const isHttpsReq = (req) => Boolean(req?.socket?.encrypted || String(req?.headers?.['x-forwarded-proto'] ?? '').split(',')[0].trim().toLowerCase() === 'https');
  const sessionCookie = (token, maxAge, req) =>
    `se_session=${token}; HttpOnly; ${isHttpsReq(req) ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax'}; Path=/; Max-Age=${maxAge}`;

  // ---------------- tiện ích ----------------
  /** Ghi nhật ký (chỉ thêm). extra: { target, old, new, reason, outcome: 'ok' | 'denied' }. */
  function audit(user, action, detail, ip, extra = {}) {
    const js = (v) => (v === undefined ? null : JSON.stringify(v));
    db.run(
      'INSERT INTO audit_log (school_id, user_id, action, detail, ip, at, target, old_json, new_json, reason, outcome) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      user?.school_id ?? null,
      user?.id ?? null,
      action,
      detail ? String(detail).slice(0, 500) : null,
      ip ?? null,
      now(),
      extra.target ?? null,
      js(extra.old),
      js(extra.new),
      extra.reason ? String(extra.reason).slice(0, 500) : null,
      extra.outcome ?? 'ok',
    );
  }

  /** Từ chối thao tác nhạy cảm: ghi nhận lần thử rồi trả 403. */
  function deny(user, action, target, why, ip) {
    audit(user, action, why, ip, { target, outcome: 'denied' });
    fail(403, `Bạn không có quyền làm việc này. ${why}`);
  }

  /** Lý do bắt buộc cho thao tác nhạy cảm. */
  function needReason(body) {
    const r = String(body?.reason ?? '').trim();
    if (r.length < 5) fail(400, 'Phải nhập lý do (ít nhất 5 ký tự).');
    return r;
  }

  const VERSION_FIELDS = ['type', 'stem', 'options', 'answer', 'explanation', 'topic', 'form', 'level', 'status', 'distractors', 'group_id', 'ocrText', 'sourceStem'];
  const questionSnapshot = (row) => Object.fromEntries(VERSION_FIELDS.map((k) => [k, (k === 'ocrText' ? row.ocrText ?? row.ocr_text : k === 'sourceStem' ? row.sourceStem ?? row.source_stem : row[k]) ?? null]));
  /** Lưu trạng thái TRƯỚC khi sửa, để xem lịch sử và khôi phục. */
  function recordVersion(row, user, reason) {
    const n = (db.get('SELECT MAX(version) v FROM question_versions WHERE qid = ?', row.id)?.v ?? 0) + 1;
    db.run('INSERT INTO question_versions (school_id, qid, version, snapshot_json, changed_by, reason, at) VALUES (?,?,?,?,?,?,?)', row.school_id, row.id, n, JSON.stringify(questionSnapshot(row)), user?.id ?? null, reason ? String(reason).slice(0, 300) : null, now());
    return n;
  }
  function writeQuestionFields(id, f) {
    db.run(
      'UPDATE questions SET type = ?, stem = ?, options_json = ?, answer_json = ?, explanation = ?, topic = ?, form = ?, level = ?, status = ?, distractors_json = ?, group_id = ?, ocr_text = ?, source_stem = ?, updated_at = ? WHERE id = ?',
      f.type,
      f.stem,
      JSON.stringify(f.options ?? []),
      JSON.stringify(f.answer ?? null),
      f.explanation ?? '',
      f.topic,
      f.form ?? null,
      Number(f.level),
      f.status,
      JSON.stringify(f.distractors ?? {}),
      f.group_id ?? null,
      String(f.ocrText ?? ''),
      String(f.sourceStem ?? ''),
      now(),
      id,
    );
  }

  /** Không gian làm việc mặc định dùng nội bộ (gỡ bỏ hoàn toàn cấp Trường). */
  function ensureWorkspace() {
    const row = db.get('SELECT id FROM schools ORDER BY id LIMIT 1');
    if (row) return row.id;
    return Number(db.run('INSERT INTO schools (name, sample) VALUES (?, 0)', 'SmartExam AI').lastInsertRowid);
  }

  const reviewPolicy = () => 'single';
  /** Đề xem được: quản trị thấy toàn bộ đề hệ thống; giáo viên thấy đề dùng chung (có sẵn) hoặc đề mình tạo. */
  function visibleExam(user, id) {
    const e = db.get('SELECT * FROM exams WHERE id = ?', id);
    if (!e || e.school_id !== user.school_id || e.trashed_at) fail(404, 'Không tìm thấy đề.');
    if (user.role !== 'admin' && e.visibility === 'private' && e.created_by !== user.id) fail(404, 'Không tìm thấy đề.');
    return e;
  }

  /** Giáo viên thấy câu dùng chung (của hệ thống) và câu riêng mình tạo; quản trị thấy toàn bộ. */
  function canSeeQuestion(user, q) {
    if (user.role === 'admin') return true;
    return q.scope !== 'private' || q.created_by === user.id;
  }
  /** Quản trị sửa/xóa mọi câu hỏi hệ thống; giáo viên chỉ sửa được câu riêng mình tự soạn. */
  function canManageQuestion(user, q) {
    if (user.role === 'admin') return true;
    return q.created_by === user.id && q.scope === 'private';
  }
  const VISIBLE_Q_SQL = "(scope IS NULL OR scope != 'private' OR created_by = ?)";

  /** Đề đã dùng (đã giao, đã có người làm, đã tải gói in) thì khóa: không sửa đè, không trộn lại mã đề. */
  function examUsage(e) {
    const assigned = db.get('SELECT COUNT(*) n FROM assignments WHERE exam_id = ?', e.id).n;
    const attempts = db.get('SELECT COUNT(*) n FROM attempts WHERE exam_id = ?', e.id).n;
    return { assigned, attempts, printed: Boolean(e.locked_at) && !assigned && !attempts };
  }
  function examLocked(e) {
    if (e.locked_at) return true;
    const u = examUsage(e);
    return u.assigned > 0 || u.attempts > 0;
  }
  function lockReason(e) {
    const u = examUsage(e);
    if (u.assigned) return `đã giao ${u.assigned} lần`;
    if (u.attempts) return `đã có ${u.attempts} lượt làm`;
    if (e.locked_at) return 'đã tải gói in';
    return null;
  }

  const META_COLS = { schoolYear: 'school_year', grade: 'grade', term: 'term', session: 'session', source: 'source', examDate: 'exam_date' };
  function writeExamMeta(examId, meta) {
    for (const [k, col] of Object.entries(META_COLS)) if (k in meta) db.run(`UPDATE exams SET ${col} = ? WHERE id = ?`, meta[k], examId);
    if ('tags' in meta) db.run('UPDATE exams SET tags_json = ? WHERE id = ?', JSON.stringify(meta.tags ?? []), examId);
  }
  /** Mọi phiên bản cùng gốc với đề (để gộp thống kê lớp đã giao, điểm TB). */
  function examVersionIds(e) {
    const root = e.root_id ?? e.id;
    return db.all('SELECT id FROM exams WHERE id = ? OR root_id = ?', root, root).map((r) => r.id);
  }
  function examStats(e) {
    const ids = examVersionIds(e);
    const ph = ids.map(() => '?').join(',');
    const classes = db.all(`SELECT DISTINCT c.name FROM assignments a JOIN classes c ON c.id = a.class_id WHERE a.exam_id IN (${ph}) ORDER BY c.name`, ...ids).map((r) => r.name);
    const s = db.get(
      `SELECT AVG(t.score10) avg, COUNT(*) n FROM attempts t LEFT JOIN assignments a ON a.id = t.assignment_id
       WHERE t.status != 'in_progress' AND t.score10 IS NOT NULL AND (a.exam_id IN (${ph}) OR t.exam_id IN (${ph}))`,
      ...ids, ...ids,
    );
    return { classes, avgScore: s.avg === null ? null : Math.round(s.avg * 100) / 100, submissions: s.n };
  }

  /** Lưu file đề gốc (cùng người tải và nội dung thì dùng lại, không gộp quyền giữa các chủ sở hữu). */
  function saveDocument(user, doc) {
    const sha = crypto.createHash('sha256').update(doc.data).digest('hex');
    const found = db.get('SELECT id FROM documents WHERE school_id = ? AND sha = ? AND uploaded_by = ?', user.school_id, sha, user.id);
    if (found) return found.id;
    return Number(db.run('INSERT INTO documents (school_id, sha, name, mime, size, data, uploaded_by, created_at) VALUES (?,?,?,?,?,?,?,?)',
      user.school_id, sha, doc.name, doc.mime, doc.data.length, doc.data, user.id, now()).lastInsertRowid);
  }
  function documentInfo(id) {
    if (!id) return null;
    const d = db.get('SELECT id, name, size, mime, created_at FROM documents WHERE id = ?', id);
    return d ? { id: d.id, name: d.name, size: d.size, mime: d.mime, createdAt: d.created_at } : null;
  }

  function questionUsed(schoolId, qid) {
    if (db.get('SELECT 1 x FROM evidence WHERE school_id = ? AND qid = ? LIMIT 1', schoolId, qid)) return true;
    return db.all('SELECT items_json FROM exams WHERE school_id = ?', schoolId).some((e) => e.items.some((x) => x.qid === qid));
  }

  /** Bài làm thuộc lớp mình phụ trách. Sai quyền → ghi nhận và 403. */
  function staffAttempt(user, id, action, ip) {
    const att = db.get('SELECT * FROM attempts WHERE id = ?', id);
    if (!att) fail(404, 'Không tìm thấy bài làm.');
    const target = `attempt:${att.id}`;
    const asg = att.assignment_id ? db.get('SELECT * FROM assignments WHERE id = ?', att.assignment_id) : null;
    if (!asg) fail(400, 'Chỉ bài được giao mới thao tác được.');
    if (!teacherClassIds(user).includes(asg.class_id)) deny(user, action, target, 'Bạn không phụ trách lớp này.', ip);
    return { att, asg };
  }

  /** Danh sách ID các lớp học sinh đang tham gia (hỗ trợ nhiều lớp). */
  function studentClassIds(studentId) {
    const rows = db.all('SELECT class_id FROM class_members WHERE student_id = ? ORDER BY joined_at ASC, class_id ASC', studentId);
    if (rows.length) return rows.map((r) => r.class_id);
    const u = db.get('SELECT class_id FROM users WHERE id = ?', studentId);
    return u?.class_id ? [u.class_id] : [];
  }

  /** Danh sách học sinh đang hoạt động trong một lớp (qua class_members). */
  function classStudents(classId) {
    return db.all(
      `SELECT DISTINCT u.id, u.username, u.display_name, u.xp, u.streak, u.last_active_day, u.target_score, u.class_id
       FROM users u JOIN classes c ON c.id = ? AND c.school_id = u.school_id
       WHERE u.role = 'student' AND u.active = 1
         AND (EXISTS (SELECT 1 FROM class_members m WHERE m.student_id = u.id AND m.class_id = c.id)
           OR (u.class_id = c.id AND NOT EXISTS (SELECT 1 FROM class_members m WHERE m.student_id = u.id)))
       ORDER BY u.display_name`,
      classId,
    );
  }

  function publicUser(u) {
    if (!u) return null;
    const enrolled = u.role === 'student'
      ? db.all(
          `SELECT c.id, c.name, c.grade, t.display_name teacher_name
           FROM class_members cm
           JOIN classes c ON c.id = cm.class_id
           LEFT JOIN users t ON t.id = c.teacher_id
           WHERE cm.student_id = ?
           ORDER BY cm.joined_at ASC, c.id ASC`,
          u.id,
        )
      : [];
    let cls = u.class_id ? db.get('SELECT id, name, grade FROM classes WHERE id = ?', u.class_id) : null;
    if (u.role === 'student' && !cls && enrolled.length) {
      cls = { id: enrolled[0].id, name: enrolled[0].name, grade: enrolled[0].grade };
    }
    if (u.role === 'student' && cls && !enrolled.some((c) => c.id === cls.id)) {
      enrolled.unshift({ ...cls, teacher_name: null });
    }
    return { id: u.id, role: u.role, username: u.username, displayName: u.display_name, class: cls, classes: enrolled, xp: u.xp, streak: u.streak, mustChangePassword: Boolean(u.must_change_password) };
  }

  function questionsMap(schoolId, ids) {
    if (!ids.length) return {};
    const rows = db.all(`SELECT * FROM questions WHERE school_id = ? AND id IN (${ids.map(() => '?').join(',')})`, schoolId, ...ids);
    return Object.fromEntries(rows.map((r) => [r.id, toQuestion(r)]));
  }

  /** Học sinh được giao bài (bài giao cho cả lớp thì target = null). */
  const targeted = (a, students) => (Array.isArray(a.target) ? students.filter((s) => a.target.includes(s.id)) : students);

  function teacherClassIds(user) {
    if (user.role === 'admin') return db.all('SELECT id FROM classes WHERE school_id = ?', user.school_id).map((c) => c.id);
    return db.all('SELECT id FROM classes WHERE teacher_id = ? AND school_id = ?', user.id, user.school_id).map((c) => c.id);
  }

  function selectedClassIds(user, value) {
    const allowed = teacherClassIds(user);
    if (value === undefined) return allowed;
    if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(Number(value)) || Number(value) < 1) fail(400, 'Mã lớp không hợp lệ.');
    const id = Number(value);
    if (!allowed.includes(id)) fail(403, 'Bạn không phụ trách lớp này.');
    return [id];
  }

  function canSeeStudent(user, studentId) {
    if (user.role === 'student') return user.id === studentId;
    const s = db.get("SELECT id FROM users WHERE id = ? AND role = 'student'", studentId);
    if (!s) return false;
    const allowed = new Set(teacherClassIds(user));
    if (!allowed.size) return false;
    return studentClassIds(studentId).some((cid) => allowed.has(cid));
  }

  // ---------------- câu hỏi trong bài làm ----------------
  function attemptQuestions(att) {
    if (att.assignment_id) {
      const asg = db.get('SELECT exam_id FROM assignments WHERE id = ?', att.assignment_id);
      const exam = db.get('SELECT snapshot_json FROM exams WHERE id = ?', asg.exam_id);
      return exam.snapshot;
    }
    if (att.snapshot) return att.snapshot;
    // Bài tự luyện: chụp câu hỏi đúng lúc làm để giáo viên sửa câu về sau không làm đổi bài cũ
    const ids = att.layout.map((x) => x.qid);
    let snap = null;
    if (att.exam_id) {
      const ex = db.get('SELECT snapshot_json FROM exams WHERE id = ?', att.exam_id);
      if (ex?.snapshot && ids.every((id) => ex.snapshot[id])) snap = Object.fromEntries(ids.map((id) => [id, ex.snapshot[id]]));
    }
    snap ??= questionsMap(att.school_id, ids);
    if (att.id) db.run('UPDATE attempts SET snapshot_json = ? WHERE id = ? AND snapshot_json IS NULL', JSON.stringify(snap), att.id);
    return snap;
  }

  function publicItem(it, q, i, partIndex) {
    const options = q.type === 'mcq' ? (it.perm ?? [0, 1, 2, 3]).map((k) => q.options[k]) : q.type === 'tf' ? q.options : [];
    return { qid: it.qid, type: q.type, stem: q.stem, options, no: partIndex, topic: q.topic, form: q.form ?? null, level: q.level };
  }

  function originalResponses(att, responses) {
    const out = {};
    for (const it of att.layout) out[it.qid] = toOriginalResponse(it, responses?.[it.qid]);
    return out;
  }

  function visibilityFor(att) {
    if (att.kind === 'practice') {
      const locked = lockedAnswerData(att.student_id).questionIds;
      const done = att.status !== 'in_progress' && !(att.layout ?? []).some(it => locked.has(Number(it.qid)));
      return { scoreVisible: done, answersVisible: done, policy: 'after_submit', releaseAt: null };
    }
    if (att.status === 'in_progress') {
      return { scoreVisible: false, answersVisible: false, policy: 'after_close', releaseAt: null };
    }
    const asg = db.get('SELECT show_result, close_at, max_attempts, shared_exam_id FROM assignments WHERE id = ?', att.assignment_id);
    if (!asg) return { scoreVisible: false, answersVisible: false, policy: 'after_close', releaseAt: null };
    const releaseAt = assignmentReleaseAt(asg);
    const closed = now() > releaseAt;
    const policy = asg.show_result || 'score_only_until_close';
    const scoreVisible = policy === 'after_submit' || policy === 'score_only_until_close' || closed;
    const answersVisible = policy === 'after_submit' || closed;
    return { scoreVisible, answersVisible, policy, releaseAt };
  }

  function resultVisible(att) {
    return visibilityFor(att).scoreVisible;
  }

  function attemptView(att) {
    const qmap = attemptQuestions(att);
    const counters = { mcq: 0, tf: 0, short: 0 };
    const items = att.layout.map((it, i) => publicItem(it, qmap[it.qid], i, ++counters[it.type]));
    const vis = visibilityFor(att);
    const resp = att.responses ?? {};
    const answeredCount = Object.values(resp).filter((v) => {
      if (v === null || v === undefined || v === '') return false;
      if (Array.isArray(v)) return v.some((x) => x !== null && x !== undefined);
      return true;
    }).length;
    const locked = att.kind === 'practice' ? lockedAnswerData(att.student_id).questionIds : new Set();
    const view = {
      id: att.id,
      kind: att.kind,
      mode: att.mode ?? null,
      title: att.title,
      status: att.status,
      startedAt: att.started_at,
      deadlineAt: att.deadline_at,
      submittedAt: att.submitted_at,
      serverNow: now(),
      version: att.version,
      attemptNumber: att.attempt_no ?? 1,
      responses: att.responses,
      lateVersion: att.late && !att.late.accepted ? att.late.version : null,
      times: att.times,
      checked: att.kind === 'practice'
        ? Object.fromEntries(Object.entries(att.checked ?? {}).filter(([qid]) => !locked.has(Number(qid))))
        : att.checked,
      items,
      answeredCount,
      resultVisible: vis.scoreVisible,
      scoreVisible: vis.scoreVisible,
      answersVisible: vis.answersVisible,
      resultPolicy: vis.policy,
      releaseAt: vis.releaseAt,
      teacherFeedback: vis.scoreVisible ? att.teacher_feedback ?? null : null,
      teacherStamp: vis.scoreVisible ? att.teacher_stamp ?? null : null,
      feedbackAt: vis.scoreVisible ? att.feedback_at ?? null : null,
    };
    if (vis.scoreVisible) view.result = resultDetail(att, qmap, vis.answersVisible);
    return view;
  }

  function resultDetail(att, qmap, includeItems = true) {
    const byQ = Object.fromEntries((att.result?.items ?? []).map((x) => [x.qid, x]));
    const diag = Object.fromEntries((att.diagnosis?.items ?? []).map((x) => [x.qid, x]));
    return {
      score10: att.score10,
      points: att.points,
      max: att.max_points,
      byPart: includeItems ? att.result?.byPart : null,
      errorCount: includeItems ? att.diagnosis?.errorCount : null,
      topics: includeItems ? att.diagnosis?.topics : [],
      forms: includeItems ? (att.diagnosis?.forms ?? []) : [],
      dominantError: includeItems ? att.diagnosis?.dominantError : null,
      late: att.late ? { at: att.late.at, accepted: !!att.late.accepted } : null,
      items: includeItems
        ? att.layout.map((it) => {
            const q = qmap[it.qid];
            const correctDisplayed = q.type === 'mcq' ? (it.perm ?? [0, 1, 2, 3]).indexOf(q.answer) : q.answer;
            return { qid: it.qid, correctAnswer: correctDisplayed, explanation: q.explanation, source: q.source, grade: byQ[it.qid] ?? null, diagnosis: diag[it.qid] ?? null };
          })
        : [],
    };
  }

  /** Trả về danh sách attempt_id và qid thuộc bài giao chưa được phép công bố đáp án. */
  function lockedAnswerData(studentId) {
    const tNow = now();
    const rows = db.all(
      `SELECT a.id, a.layout_json, a.status, s.show_result, s.close_at, s.max_attempts, s.shared_exam_id
       FROM attempts a
       JOIN assignments s ON s.id = a.assignment_id
       WHERE a.student_id = ? AND a.kind = 'assignment'`,
      studentId,
    );
    const attemptIds = new Set();
    const questionIds = new Set();
    for (const r of rows) {
      const policy = r.show_result || 'score_only_until_close';
      const closed = !r.close_at || tNow > assignmentReleaseAt(r);
      const answersVisible = r.status !== 'in_progress' && (policy === 'after_submit' || closed);
      if (!answersVisible) {
        attemptIds.add(r.id);
        let layout = Array.isArray(r.layout) ? r.layout : [];
        if (!layout.length && typeof r.layout_json === 'string') {
          try {
            const parsed = JSON.parse(r.layout_json);
            if (Array.isArray(parsed)) layout = parsed;
          } catch {}
        }
        for (const it of layout) {
          if (it?.qid != null) questionIds.add(Number(it.qid));
        }
      }
    }
    // Protect an open assignment even before the student opens the exam room.
    const classes = studentClassIds(studentId);
    if (classes.length) {
      const pending = db.all(`SELECT a.* FROM assignments a
        WHERE a.lifecycle = 'published' AND a.class_id IN (${classes.map(() => '?').join(',')}) AND a.open_at <= ? AND a.close_at + CASE WHEN a.max_attempts > 1 OR a.shared_exam_id IS NOT NULL THEN ? ELSE 0 END >= ?
        AND NOT EXISTS (SELECT 1 FROM attempts t WHERE t.assignment_id = a.id AND t.student_id = ?)`,
        ...classes, tNow, SAVE_GRACE_MS, tNow, studentId);
      for (const assignment of pending) {
        if (Array.isArray(assignment.target) && !assignment.target.includes(studentId)) continue;
        const exam = db.get('SELECT items_json FROM exams WHERE id = ?', assignment.exam_id);
        for (const it of exam?.items ?? []) questionIds.add(Number(it.qid));
      }
    }
    // A practice attempt opened before the assignment must not bypass its release policy
    // through results, history, mastery or mistake summaries after it is submitted.
    if (questionIds.size) {
      for (const practice of db.all("SELECT id, layout_json FROM attempts WHERE student_id = ? AND kind = 'practice'", studentId)) {
        if ((practice.layout ?? []).some(it => questionIds.has(Number(it.qid)))) attemptIds.add(practice.id);
      }
    }
    return { attemptIds, questionIds };
  }

  // ---------------- chấm và ghi bằng chứng học tập ----------------
  function bumpActivity(studentId, nQuestions, nCorrect, xp) {
    const t = now();
    const day = dayKey(t);
    db.run(
      'INSERT INTO activity (student_id, day, questions, correct) VALUES (?,?,?,?) ON CONFLICT(student_id, day) DO UPDATE SET questions = questions + excluded.questions, correct = correct + excluded.correct',
      studentId,
      day,
      nQuestions,
      nCorrect,
    );
    const u = db.get('SELECT last_active_day, streak FROM users WHERE id = ?', studentId);
    let streak = u.streak;
    if (u.last_active_day !== day) {
      const yesterday = dayKey(t - 86400000);
      streak = u.last_active_day === yesterday ? streak + 1 : 1;
    }
    db.run('UPDATE users SET xp = xp + ?, streak = ?, last_active_day = ? WHERE id = ?', xp, streak, day, studentId);
  }

  function recordEvidence(att, q, response, seconds, { at = now(), rescore = false, credited = false } = {}) {
    const originalGrade = gradeQuestion(q, response);
    const g = credited ? { ...originalGrade, points: originalGrade.max, correct: true } : originalGrade;
    const d = credited ? null : diagnoseItem(q, response, seconds);
    const previous = rescore && db.get('SELECT id FROM evidence WHERE attempt_id = ? AND qid = ?', att.id, q.id);
    if (previous) {
      db.run('UPDATE evidence SET score = ?, correct = ?, error_type = ? WHERE id = ?',
        g.points / g.max, g.correct ? 1 : 0, d?.errors?.[0]?.type ?? (d?.kind === 'blank' ? 'blank' : null), previous.id);
    } else db.run(
      'INSERT INTO evidence (school_id, student_id, qid, topic, form, level, score, correct, error_type, attempt_id, at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      att.school_id,
      att.student_id,
      q.id,
      q.topic,
      q.form ?? null,
      q.level,
      g.points / g.max,
      g.correct ? 1 : 0,
      d?.errors?.[0]?.type ?? (d?.kind === 'blank' ? 'blank' : null),
      att.id,
      at,
    );
    if (!rescore) {
      const cur = db.get('SELECT * FROM review_items WHERE student_id = ? AND qid = ?', att.student_id, q.id);
      const prev = cur ? { box: cur.box, due_day: cur.due_day ?? vnDay(cur.due_at), last_day: cur.last_day, lapses: cur.lapses } : null;
      const { state, action } = scheduleReview(prev, g.correct, at);
      if (!['skip', 'early', 'none'].includes(action)) storeReview(att, q.id, state);
    }
    return { g, d };
  }

  function rebuildReview(att, qid) {
    const history = db.all('SELECT correct, at FROM evidence WHERE student_id = ? AND qid = ? AND school_id = ? ORDER BY at, id', att.student_id, qid, att.school_id);
    let state = null;
    for (const event of history) state = scheduleReview(state, Boolean(event.correct), event.at).state;
    storeReview(att, qid, state);
  }

  function storeReview(att, qid, next) {
    if (next) {
      db.run(
        'INSERT INTO review_items (student_id, qid, school_id, box, due_at, due_day, last_day, lapses) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(student_id, qid) DO UPDATE SET box = excluded.box, due_at = excluded.due_at, due_day = excluded.due_day, last_day = excluded.last_day, lapses = excluded.lapses',
        att.student_id, qid, att.school_id, next.box, startOfDayMs(next.due_day), next.due_day, next.last_day, next.lapses,
      );
    } else {
      db.run('DELETE FROM review_items WHERE student_id = ? AND qid = ?', att.student_id, qid);
    }
  }

  function saveFlaggedToNotebook(att, flagged) {
    if (!Array.isArray(flagged) || !flagged.length) return;
    const inAttempt = new Set((att.layout ?? []).map((it) => Number(it.qid)));
    const qids = [...new Set(flagged.map(Number))].filter((q) => Number.isInteger(q) && inAttempt.has(q)).slice(0, 60);
    const t = now();
    db.run('UPDATE attempts SET flagged_json = ? WHERE id = ?', JSON.stringify(qids), att.id);
    for (const qid of qids) {
      db.run(
        `INSERT INTO student_notes (student_id, qid, school_id, note, tag, updated_at)
         VALUES (?, ?, ?, ?, 'important', ?)
         ON CONFLICT(student_id, qid) DO NOTHING`,
        att.student_id, qid, att.school_id, 'Đánh dấu xem lại khi làm bài', t,
      );
    }
  }

  /** Chốt bài: chấm, chẩn đoán, ghi bằng chứng. Gọi trong giao dịch. Bỏ qua câu đã "kiểm tra" khi luyện tập. */
  function finalize(att, responses, times, status, opts = {}) {
    const qmap = attemptQuestions(att);
    const qs = att.layout.map((it) => qmap[it.qid]);
    const orig = originalResponses(att, responses);
    const previousItems = opts.rescore ? att.result?.items ?? [] : [];
    const creditedQuestions = new Set(previousItems.filter(item => item.appealCredit).map(item => item.qid));
    const grade = gradeAttempt(qs, orig, creditedQuestions);
    // Older records may have adjusted totals before score_override was stored.
    const itemPoints = previousItems.reduce((sum, item) => sum + item.points, 0) / 1000;
    const hasLegacyOverride = previousItems.length > 0 && att.points != null && Math.abs(itemPoints - att.points) > 0.000001;
    const override = opts.rescore ? att.score_override ?? (hasLegacyOverride ? att.score10 : null) : null;
    const diag = diagnoseAttempt(qs, orig, times);
    const t = opts.rescore ? att.submitted_at ?? now() : status === 'auto_submitted' ? Math.min(att.deadline_at ?? now(), now()) : now();
    db.run(
      `UPDATE attempts SET status = ?, submitted_at = ?, responses_json = ?, times_json = ?, score10 = ?, points = ?, max_points = ?, result_json = ?, diagnosis_json = ?, score_override = ? WHERE id = ?`,
      status,
      t,
      JSON.stringify(responses ?? {}),
      JSON.stringify(times ?? {}),
      override ?? grade.score10,
      override == null ? grade.points : Math.round(override * grade.max * 10) / 100,
      grade.max,
      JSON.stringify(grade),
      JSON.stringify(diag),
      override,
      att.id,
    );
    let n = 0;
    let nc = 0;
    for (const q of qs) {
      if (att.checked?.[q.id]) continue;
      const answered = gradeQuestion(q, orig[q.id]).answered;
      if (!answered && att.kind === 'practice') continue;
      const { g } = recordEvidence(att, q, orig[q.id], times?.[q.id], opts.rescore ? { at: t, rescore: true, credited: creditedQuestions.has(q.id) } : undefined);
      if (opts.rescore) rebuildReview(att, q.id);
      n++;
      if (g.correct) nc++;
    }
    if (!opts.rescore) bumpActivity(att.student_id, n, nc, att.kind === 'assignment' ? 50 + nc * 5 : nc * 10 + n * 2);
    return getAttempt(att.id);
  }

  function getAttempt(id) {
    return db.get('SELECT * FROM attempts WHERE id = ?', id);
  }

  /** Bài hết giờ mà chưa nộp → chốt bằng bản lưu cuối. */
  function finalizeIfExpired(att) {
    if (att && att.status === 'in_progress' && att.deadline_at && now() > att.deadline_at + SAVE_GRACE_MS) {
      return db.tx(() => finalize(att, att.responses, att.times, 'auto_submitted'));
    }
    return att;
  }

  function sweepExpired(where, ...params) {
    const rows = db.all(`SELECT * FROM attempts WHERE status = 'in_progress' AND deadline_at IS NOT NULL AND deadline_at < ? ${where}`, now() - SAVE_GRACE_MS, ...params);
    for (const a of rows) finalizeIfExpired(a);
  }

  function ownAttempt(user, id) {
    const att = db.get('SELECT * FROM attempts WHERE id = ? AND school_id = ?', id, user.school_id);
    if (!att || att.student_id !== user.id) fail(404, 'Không tìm thấy bài làm.');
    return att;
  }

  function mergeEvents(att, body, clientId) {
    const ev = Array.isArray(att.events) ? att.events.slice() : [];
    for (const e of Array.isArray(body.events) ? body.events.slice(0, 50) : []) {
      if (['hidden', 'blur', 'fullscreen_exit', 'paste', 'offline', 'online'].includes(e?.type)) ev.push({ type: e.type, at: Number(e.at) || now() });
    }
    if (clientId && att.client_id && clientId !== att.client_id && !ev.some((e) => e.type === 'second_device' && e.client === clientId)) {
      ev.push({ type: 'second_device', at: now(), client: String(clientId).slice(0, 40) });
    }
    return ev.slice(-500);
  }

  // ---------------- năng lực học sinh ----------------
  function studentMastery(studentId, opts = {}) {
    const excludeLocked = opts.excludeLocked !== false;
    const locked = excludeLocked ? lockedAnswerData(studentId).attemptIds : null;
    let ev = db.all('SELECT topic, level, score, attempt_id, at FROM evidence WHERE student_id = ? AND topic IS NOT NULL', studentId);
    if (locked && locked.size) ev = ev.filter((r) => r.attempt_id == null || !locked.has(r.attempt_id));
    return computeMastery(ev, now());
  }

  function studentFormMastery(studentId, opts = {}) {
    const excludeLocked = opts.excludeLocked !== false;
    const locked = excludeLocked ? lockedAnswerData(studentId).attemptIds : null;
    let ev = db.all('SELECT topic, form, level, score, attempt_id, at FROM evidence WHERE student_id = ? AND form IS NOT NULL', studentId);
    if (locked && locked.size) ev = ev.filter((r) => r.attempt_id == null || !locked.has(r.attempt_id));
    return computeFormMastery(ev, now());
  }

  function studentErrorCount(studentId, sinceMs = 60 * 86400000, opts = {}) {
    const excludeLocked = opts.excludeLocked !== false;
    const locked = excludeLocked ? lockedAnswerData(studentId).attemptIds : null;
    let rows = db.all(
      'SELECT error_type, attempt_id FROM evidence WHERE student_id = ? AND correct = 0 AND error_type IS NOT NULL AND at > ?',
      studentId,
      now() - sinceMs,
    );
    if (locked && locked.size) rows = rows.filter((r) => r.attempt_id == null || !locked.has(r.attempt_id));
    const out = { concept: 0, formula: 0, transform: 0, careless: 0, blank: 0 };
    for (const r of rows) out[r.error_type] = (out[r.error_type] ?? 0) + 1;
    return out;
  }

  function buildCompetencyRadar(evidence, attempts) {
    const levelStats = { 1: { c: 0, t: 0 }, 2: { c: 0, t: 0 }, 3: { c: 0, t: 0 } };
    for (const ev of evidence) {
      if (ev.level && levelStats[ev.level]) {
        levelStats[ev.level].t++;
        if (ev.correct) levelStats[ev.level].c++;
      }
    }
    const partStats = { I: { c: 0, t: 0 }, II: { c: 0, t: 0 }, III: { c: 0, t: 0 } };
    for (const att of attempts) {
      if (Array.isArray(att.items)) {
        for (const it of att.items) {
          const p = it.type === 'mcq' ? 'I' : it.type === 'tf' ? 'II' : 'III';
          if (partStats[p]) {
            partStats[p].t++;
            if (it.correct) partStats[p].c++;
          }
        }
      }
    }
    const pct = (c, t) => (t > 0 ? Math.round((c / t) * 100) : null);
    const pI = pct(partStats.I.c, partStats.I.t);
    const pII = pct(partStats.II.c, partStats.II.t);
    const pIII = pct(partStats.III.c, partStats.III.t);
    const l1 = pct(levelStats[1].c, levelStats[1].t);
    const l2 = pct(levelStats[2].c, levelStats[2].t);
    const l3 = pct(levelStats[3].c, levelStats[3].t);

    const totalPartItems = partStats.I.t + partStats.II.t + partStats.III.t;
    let prediction;
    if (totalPartItems < 3) {
      prediction = {
        min: null,
        max: null,
        hasData: false,
        bracket: 'Chưa đủ dữ liệu',
        advice: 'Hoàn thành ít nhất 1 đề luyện tập để hệ thống phân tích năng lực thực tế.',
      };
    } else {
      const weights = [
        [pI, 3.0],
        [pII, 4.0],
        [pIII, 3.0],
      ].filter(([v]) => v !== null);
      const totalW = weights.reduce((s, [, w]) => s + w, 0);
      const weightedPct = totalW > 0 ? weights.reduce((s, [v, w]) => s + v * w, 0) / totalW : 0;
      const expectedScore = Math.min(10, Math.max(0, weightedPct / 10));
      const minScore = Math.max(0, Math.round((expectedScore - 0.45) * 4) / 4);
      const maxScore = Math.min(10, Math.round((expectedScore + 0.55) * 4) / 4);
      prediction = {
        min: minScore,
        max: maxScore,
        hasData: true,
        bracket: `${minScore.toFixed(2).replace('.', ',')} – ${maxScore.toFixed(2).replace('.', ',')} điểm`,
        advice:
          pII !== null && pII < 70
            ? 'Cần rèn luyện thêm câu Đúng/Sai (Phần II) để tối ưu điểm số 1,0 đ/câu.'
            : pIII !== null && pIII < 60
              ? 'Nên luyện kỹ kỹ năng tính toán và chuẩn hóa đáp số Phần III (0,5 đ/câu).'
              : 'Duy trì phản xạ làm đề tổng hợp để ổn định phong độ.',
      };
    }

    return {
      metrics: [
        { label: 'Phần I (Trắc nghiệm)', pct: pI, total: partStats.I.t, correct: partStats.I.c, target: '3,0 đ', color: '#0d9488' },
        { label: 'Phần II (Đúng/Sai)', pct: pII, total: partStats.II.t, correct: partStats.II.c, target: '4,0 đ', color: '#0284c7' },
        { label: 'Phần III (Trả lời ngắn)', pct: pIII, total: partStats.III.t, correct: partStats.III.c, target: '3,0 đ', color: '#d97706' },
        { label: 'Nhận biết (Mức 1)', pct: l1, total: levelStats[1].t, correct: levelStats[1].c, target: 'Cơ bản', color: '#6366f1' },
        { label: 'Thông hiểu (Mức 2)', pct: l2, total: levelStats[2].t, correct: levelStats[2].c, target: 'Trọng tâm', color: '#8b5cf6' },
        { label: 'Vận dụng (Mức 3)', pct: l3, total: levelStats[3].t, correct: levelStats[3].c, target: 'Phân hóa 8+', color: '#ec4899' },
      ],
      prediction,
    };
  }

  function shuffleArray(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function studentProfile(studentId, forStaff = false) {
    const u = db.get('SELECT * FROM users WHERE id = ?', studentId);
    const excludeLocked = !forStaff;
    const locked = excludeLocked ? lockedAnswerData(studentId) : { attemptIds: new Set(), questionIds: new Set() };
    const mastery = studentMastery(studentId, { excludeLocked });
    const errorCount = studentErrorCount(studentId, 60 * 86400000, { excludeLocked });
    const { blank, ...errs } = errorCount;
    const tNow = now();
    const attempts = db
      .all(
        `SELECT a.id, a.kind, a.title, a.status, a.score10, a.points, a.max_points, a.result_json, a.submitted_at, a.started_at, a.teacher_feedback, a.teacher_stamp, a.feedback_at, s.mode, s.show_result, s.close_at FROM attempts a LEFT JOIN assignments s ON s.id = a.assignment_id
         WHERE a.student_id = ? ORDER BY a.started_at DESC LIMIT 30`,
        studentId,
      )
      .map((a) => {
        const isDone = a.status !== 'in_progress';
        const closed = !a.close_at || tNow > a.close_at;
        const policy = a.show_result || 'after_submit';
        const canSeeScore = forStaff || a.kind === 'practice' || (isDone && (policy === 'after_submit' || policy === 'score_only_until_close' || closed));
        const canSeeAnswers = forStaff || a.kind === 'practice' || (isDone && (policy === 'after_submit' || closed));
        let stats = null;
        let items = [];
        if (a.result_json && canSeeAnswers) {
          try {
            const res = JSON.parse(a.result_json);
            if (Array.isArray(res.items)) {
              items = res.items;
              const c = res.items.filter((i) => i.correct).length;
              const b = res.items.filter((i) => !i.answered).length;
              const w = res.items.length - c - b;
              stats = { correct: c, wrong: w, blank: b, total: res.items.length };
            }
          } catch {}
        }
        const { result_json, show_result, close_at, ...rest } = a;
        return {
          ...rest,
          score10: canSeeScore && isDone ? a.score10 : null,
          points: canSeeScore && isDone ? a.points : null,
          max_points: canSeeScore && isDone ? a.max_points : null,
          teacher_feedback: canSeeScore ? a.teacher_feedback : null,
          teacher_stamp: canSeeScore ? a.teacher_stamp : null,
          feedback_at: canSeeScore ? a.feedback_at : null,
          scoreVisible: canSeeScore,
          answersVisible: canSeeAnswers,
          stats,
          items,
        };
      });
    const allReviewRows = db.all('SELECT qid, due_day FROM review_items WHERE student_id = ?', studentId);
    const visibleReviewRows = excludeLocked && locked.questionIds.size ? allReviewRows.filter((r) => !locked.questionIds.has(r.qid)) : allReviewRows;
    const todayKey = dayKey(tNow);
    const due = visibleReviewRows.filter((r) => r.due_day <= todayKey).length;
    const reviewTotal = visibleReviewRows.length;
    const days = db.all('SELECT day, questions, correct FROM activity WHERE student_id = ? ORDER BY day DESC LIMIT 28', studentId);
    let evidence = db.all('SELECT topic, level, score, correct, attempt_id, at FROM evidence WHERE student_id = ?', studentId);
    if (excludeLocked && locked.attemptIds.size) evidence = evidence.filter((e) => e.attempt_id == null || !locked.attemptIds.has(e.attempt_id));
    const competency = buildCompetencyRadar(evidence, attempts);
    const feedbackRows = db.all(
      `SELECT a.id, a.kind, a.status, a.title, a.teacher_feedback, a.teacher_stamp, a.feedback_at, s.show_result, s.close_at, COALESCE(u.display_name, 'Giáo viên bộ môn') as teacher_name
       FROM attempts a
       LEFT JOIN assignments s ON s.id = a.assignment_id
       LEFT JOIN users u ON u.id = s.created_by
       WHERE a.student_id = ? AND (a.teacher_feedback IS NOT NULL OR a.teacher_stamp IS NOT NULL)
       ORDER BY a.feedback_at DESC LIMIT 10`,
      studentId,
    );
    const rowFeedback = feedbackRows.find((r) => {
      if (forStaff || r.kind === 'practice') return true;
      if (r.status === 'in_progress') return false;
      const closed = !r.close_at || tNow > r.close_at;
      const policy = r.show_result || 'score_only_until_close';
      return policy === 'after_submit' || policy === 'score_only_until_close' || closed;
    }) ?? null;
    const teacherFeedback = rowFeedback
      ? {
          id: rowFeedback.id,
          title: rowFeedback.title,
          teacherFeedback: rowFeedback.teacher_feedback,
          teacherStamp: rowFeedback.teacher_stamp,
          feedbackAt: rowFeedback.feedback_at,
          teacherName: rowFeedback.teacher_name,
        }
      : null;
    const formMastery = studentFormMastery(studentId, { excludeLocked });
    return {
      student: publicUser(u),
      mastery: Object.values(mastery).sort((a, b) => a.value - b.value),
      formMastery: Object.values(formMastery).sort((a, b) => a.value - b.value),
      errorCount,
      blankCount: blank,
      recommendations: recommend(mastery, errs),
      attempts,
      review: { due, total: reviewTotal },
      days,
      teacherFeedback,
      radar: competency.metrics,
      prediction: competency.prediction,
    };
  }

  // ---------------- định tuyến ----------------
  const routes = [];
  const route = (method, pattern, roles, handler) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
    routes.push({ method, pattern, re, keys, roles, handler });
  };
  const reports = registerReports({ route, db, now, fail, audit, teacherClassIds, classStudents, sweepExpired, saveGraceMs: SAVE_GRACE_MS });
  const curriculum = registerCurriculum({ route, db, now, fail, audit });

  const ctx = {
    route,
    db,
    now,
    fail,
    audit,
    deny,
    needReason,
    STAFF: ['admin', 'teacher'],
    ADMIN: ['admin'],
    ensureWorkspace,
    studentClassIds,
    classStudents,
    studentFormMastery,
    SESSION_MS,
    DAY_GOAL,
    SAVE_GRACE_MS,
    assignmentReleaseAt,
    LATE_WINDOW_MS,
    DUMMY_HASH,
    dayKey,
    config,
    limiter,
    regLimiter,
    mathLimiter,
    sessionCookie,
    getClockFn: () => clockFn,
    setClockFn: (fn) => {
      clockFn = fn;
    },
    curriculum,
    validateQuestion,
    VERSION_FIELDS,
    questionSnapshot,
    recordVersion,
    writeQuestionFields,
    reviewPolicy,
    visibleExam,
    canSeeQuestion,
    canManageQuestion,
    VISIBLE_Q_SQL,
    questionUsed,
    examLocked,
    lockReason,
    writeExamMeta,
    examStats,
    saveDocument,
    documentInfo,
    questionsMap,
    teacherClassIds,
    selectedClassIds,
    canSeeStudent,
    targeted,
    staffAttempt,
    publicUser,
    attemptQuestions,
    visibilityFor,
    lockedAnswerData,
    attemptView,
    resultDetail,
    bumpActivity,
    recordEvidence,
    saveFlaggedToNotebook,
    finalize,
    getAttempt,
    finalizeIfExpired,
    sweepExpired,
    ownAttempt,
    mergeEvents,
    studentMastery,
    shuffleArray,
    studentProfile,
  };

  const { backupNow } = registerAuthAndSystemRoutes(ctx);
  registerQuestionRoutes(ctx);
  const { importJobs } = registerImportAndLessonRoutes(ctx);
  registerExamAndOmrRoutes(ctx);
  registerClassroomAndTeacherRoutes(ctx);
  registerStudentRoutes(ctx);
  registerStudentAccountRoutes(ctx);

  // ---------------- xử lý http ----------------
  function authUser(req, cookies) {
    const auth = req.headers['authorization'];
    const bearer = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : null;
    const token = bearer || cookies.se_session;
    if (!token) return { token: null, user: null };
    const s = db.get('SELECT * FROM sessions WHERE token = ?', token);
    if (!s || s.expires_at < now()) return { token, user: null };
    const user = db.get('SELECT * FROM users WHERE id = ? AND active = 1', s.user_id);
    return { token, user };
  }

  async function readBody(req, limit) {
    const chunks = [];
    let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > limit) throw new HttpError(413, `File quá lớn (tối đa ${Math.round(limit / 1e6)} MB).`);
      chunks.push(c);
    }
    return Buffer.concat(chunks);
  }

  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };

  function serveStatic(req, res, pathname) {
    if (!distDir) return false;
    let decoded;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      return false;
    }
    const rootDir = path.resolve(distDir);
    let file = path.resolve(rootDir, '.' + (decoded.startsWith('/') ? decoded : `/${decoded}`));
    if (file !== rootDir && !file.startsWith(rootDir + path.sep)) return false;
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(rootDir, 'index.html');
    if (!fs.existsSync(file)) return false;
    const immutable = /[\\/]assets[\\/].+-[\w-]+\.[\w]+$/.test(file);
    res.writeHead(200, { 'x-content-type-options': 'nosniff', 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream', 'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache' });
    fs.createReadStream(file).pipe(res);
    return true;
  }

  const ERROR_CODE_BY_STATUS = {
    400: 'BAD_REQUEST',
    401: 'UNAUTHORIZED',
    403: 'FORBIDDEN',
    404: 'NOT_FOUND',
    409: 'CONFLICT',
    413: 'PAYLOAD_TOO_LARGE',
    429: 'RATE_LIMITED',
    500: 'INTERNAL_ERROR',
    503: 'SERVICE_UNAVAILABLE',
  };

  function originMatchesHost(req) {
    const origin = req.headers.origin;
    const site = req.headers['sec-fetch-site'];
    // Fetch Metadata is generated by the browser; page scripts cannot set Sec-* headers.
    // Reject cross-origin writes even if a proxy rewrites Origin or Host.
    if (site && site !== 'same-origin') return false;
    if (!origin) return true; // non-browser API clients still pass the JSON/custom-header check
    if (origin === 'null') return false;
    const hostHeader = String((config.trustProxy ? req.headers['x-forwarded-host'] : null) || req.headers.host || '').split(',')[0].trim().toLowerCase();
    try {
      const parsed = new URL(origin);
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password ||
          parsed.pathname !== '/' || parsed.search || parsed.hash) return false;
      if (hostHeader && parsed.host.toLowerCase() === hostHeader) return true;
      // A same-origin fetch can reach an internal Host behind a reverse proxy.
      // Do not infer trust from arbitrary X-Forwarded-Host supplied by clients.
      return site === 'same-origin' && req.headers['sec-fetch-dest'] === 'empty' &&
        ['cors', 'same-origin'].includes(req.headers['sec-fetch-mode']);
    } catch {
      return false;
    }
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://x');
    const requestId = crypto.randomUUID();
    const headers = {
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'same-origin',
      'x-permitted-cross-domain-policies': 'none',
      'permissions-policy': 'camera=(self), microphone=(), geolocation=()',
      'x-request-id': requestId,
    };
    if (!url.pathname.startsWith('/api/')) {
      if (serveStatic(req, res, url.pathname)) return;
      res.writeHead(404, headers);
      res.end('Not found');
      return;
    }
    const send = (status, obj) => {
      res.writeHead(status, { ...headers, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify(obj));
    };
    try {
      const r = routes.find((x) => x.method === req.method && x.re.test(url.pathname));
      if (!r) fail(404, 'Không có API này.');
      // Chống CSRF: yêu cầu ghi phải là JSON hoặc có header riêng, đồng thời Origin (nếu trình duyệt gửi) phải khớp Host.
      if (req.method !== 'GET') {
        if (String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() !== 'application/json' && !req.headers['x-smartexam']) {
          fail(400, 'Yêu cầu không hợp lệ.');
        }
        if (!originMatchesHost(req)) {
          fail(403, 'Nguồn gửi yêu cầu không hợp lệ. Hãy mở app bằng địa chỉ máy chủ chính rồi thử lại.', { reason: 'ORIGIN_MISMATCH' });
        }
      }
      const m = url.pathname.match(r.re);
      let params;
      try {
        params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      } catch {
        fail(400, 'Đường dẫn không hợp lệ.');
      }
      const cookies = parseCookies(req.headers.cookie);
      const { token, user } = authUser(req, cookies);
      if (r.roles && !user) fail(401, 'Phiên đăng nhập đã hết. Đăng nhập lại.');
      if (r.roles && !r.roles.includes(user.role)) {
        audit(user, 'denied', `${req.method} ${r.pattern}`, req.socket?.remoteAddress, { target: url.pathname, outcome: 'denied' });
        fail(403, 'Bạn không có quyền làm việc này.');
      }
      if (r.roles && user?.must_change_password && !['/api/me', '/api/me/password', '/api/logout'].includes(url.pathname)) {
        fail(403, 'Vui lòng đổi mật khẩu tạm trước khi tiếp tục.');
      }
      let raw = null;
      let body = {};
      if (req.method !== 'GET') {
        const bodyLimit =
          url.pathname === '/api/import/package'
            ? 50 * 1024 * 1024
            : url.pathname === '/api/import' || url.pathname === '/api/import/answers' || url.pathname === '/api/import/jobs' || url.pathname === '/api/exams/import-jobs' || url.pathname === '/api/exams/import-word' || url.pathname === '/api/exams/import-file' || url.pathname === '/api/exams/import-answers'
            ? 26 * 1024 * 1024
            : /^\/api\/(admin\/)?lessons\/[^/]+\/material$/.test(url.pathname)
            ? 22 * 1024 * 1024
            : url.pathname === '/api/images' || url.pathname === '/api/omr/scan' || /^\/api\/student\/written-work\/\d+$/.test(url.pathname)
              ? 8 * 1024 * 1024
              : 3 * 1024 * 1024;
        raw = await readBody(req, bodyLimit);
        if (String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() === 'application/json' && raw.length) {
          try {
            body = JSON.parse(raw.toString('utf8'));
          } catch {
            fail(400, 'Dữ liệu gửi lên không phải JSON hợp lệ.');
          }
        }
      }
      const cookieOut = [];
      const result = await r.handler({
        req,
        user,
        token,
        cookies,
        params,
        query: Object.fromEntries(url.searchParams),
        body,
        raw,
        ip: req.socket?.remoteAddress,
        requestId,
        setCookie: (c) => cookieOut.push(c),
      });
      if (cookieOut.length) res.setHeader('set-cookie', cookieOut);
      if (result?.__file) {
        const f = result.__file;
        const isHtml = (f.type ?? '').includes('html');
        const safeName = sanitizeFilename(f.name).toWellFormed();
        const asciiName = safeName.replace(/[^ -~]/g, '_');
        const encodedName = encodeURIComponent(safeName).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
        const attachment = `attachment; filename="${asciiName}"; filename*=UTF-8''${encodedName}`;
        res.writeHead(200, f.inline ? { ...headers, 'content-type': f.type, 'content-disposition': 'inline', 'cache-control': 'private, no-store', ...(isHtml ? {} : { 'content-security-policy': "default-src 'none'; sandbox" }) } : { ...headers, 'content-type': f.type, 'content-disposition': attachment, 'cache-control': 'no-store' });
        res.end(f.data);
        return;
      }
      send(200, result ?? {});
    } catch (e) {
      const status = e.status ?? 500;
      if (!e.status) console.error(`[${requestId}] ${req.method} ${url.pathname} -> ${status}`, e);
      const code = e.extra?.code ?? ERROR_CODE_BY_STATUS[status] ?? 'ERROR';
      send(status, {
        error: status >= 500 && !(e instanceof HttpError) && !e.status ? 'Lỗi máy chủ. Thử lại; nếu vẫn lỗi, báo quản trị kèm mã yêu cầu.' : e.message,
        code,
        requestId,
        ...(e.extra ?? {}),
      });
    }
  }

  return {
    handle,
    db,
    now,
    backupNow,
    importJobs,
    materializeDueReports: reports.materializeDueReports,
    internals: {
      finalize,
      getAttempt,
      makeVariant,
      withClock(fn, body) {
        const prev = clockFn;
        clockFn = fn;
        try {
          return body();
        } finally {
          clockFn = prev;
        }
      },
    },
  };
}
