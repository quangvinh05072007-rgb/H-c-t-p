import { createHash } from 'node:crypto';
import { toQuestion } from '../db.mjs';
import { LoginLimiter, posInt } from '../security.mjs';
import { gradeQuestion } from '../../shared/grading.mjs';
import { overdueDays } from '../../shared/spaced.mjs';
import { buildProgress } from '../../shared/progress.mjs';
import { hashSeed } from '../../shared/rng.mjs';
import { generateExam, imageOptions, makeVariant, variantLayout, toOriginalResponse, OFFICIAL_BLUEPRINT } from '../../shared/generate.mjs';
import { diagnoseItem, recommend, selectPractice } from '../../shared/diagnose.mjs';
import { examCategory, CATEGORY_LABEL } from '../../shared/examCategory.mjs';
import { buildInsights } from '../../shared/insights.mjs';
import { TOPICS, TOPIC_BY_CODE, FORM_BY_CODE, formName, STRANDS, ERROR_TYPES } from '../../shared/topics.mjs';
import { examToPdf } from '../../shared/exportExamPdf.mjs';
import {
  HISTORY_CATEGORY_LABEL,
  classifyAttempt,
  computeAttemptDurationMin,
  matchesHistorySearch,
  matchesTimeRange,
  paginateHistory,
  resolveScoreState,
  sortHistoryItems,
} from '../../shared/history.mjs';
import {
  generateParametricQuestion,
  storeGeneratedQuestion,
  getGeneratedQuestion,
  buildBankQuestionHints,
  gradeShortEquivalent,
  assessPace,
} from '../parametric-gen.mjs';

export function registerStudentRoutes(ctx) {
  const {
    route,
    db,
    now,
    fail,
    audit,
    saveFlaggedToNotebook,
    DAY_GOAL,
    SAVE_GRACE_MS,
    assignmentReleaseAt,
    LATE_WINDOW_MS,
    dayKey,
    publicUser,
    studentClassIds,
    classStudents,
    questionsMap,
    attemptQuestions,
    visibilityFor,
    lockedAnswerData,
    attemptView,
    bumpActivity,
    recordEvidence,
    finalize,
    getAttempt,
    finalizeIfExpired,
    sweepExpired,
    ownAttempt,
    mergeEvents,
    studentMastery,
    studentFormMastery,
    shuffleArray,
    studentProfile,
  } = ctx;

  // ---- học sinh ----
  route('GET', '/api/student/home', ['student'], ({ user }) => {
    sweepExpired('AND student_id = ?', user.id);
    const t = now();
    const enrolledIds = studentClassIds(user.id);
    const asg = enrolledIds.length
      ? db.all(
          `SELECT a.id, a.class_id, c.name class_name, a.title, a.mode, a.open_at, a.close_at, a.duration_min, a.show_result, a.max_attempts, a.shared_exam_id, t.attempt_no, t.id attempt_id, t.status, t.score10, t.deadline_at
           FROM assignments a
           JOIN classes c ON c.id = a.class_id
           LEFT JOIN assignment_latest_attempts t ON t.assignment_id = a.id AND t.student_id = ?
           WHERE a.lifecycle = 'published' AND a.class_id IN (${enrolledIds.map(() => '?').join(',')})
             AND (a.target_json IS NULL OR EXISTS (SELECT 1 FROM json_each(a.target_json) j WHERE j.value = ?))
           ORDER BY a.close_at ASC`,
          user.id,
          ...enrolledIds,
          user.id,
        )
      : [];
    const items = asg.map((a) => {
      const done = !!(a.status && a.status !== 'in_progress');
      const resultClosed = t > assignmentReleaseAt(a);
      const scoreVisible = done && (a.show_result === 'after_submit' || a.show_result === 'score_only_until_close' || resultClosed);
      const answersVisible = done && (a.show_result === 'after_submit' || resultClosed);
      return {
        ...a,
        scoreVisible,
        answersVisible,
        score10: scoreVisible ? a.score10 : null,
        canRetry: done && a.attempt_no < a.max_attempts && t >= a.open_at && t <= a.close_at,
        state: done ? 'done' : a.status === 'in_progress' ? 'doing' : t < a.open_at ? 'upcoming' : t > a.close_at ? 'missed' : 'open',
      };
    });
    const profile = studentProfile(user.id);
    const today = db.get('SELECT questions, correct FROM activity WHERE student_id = ? AND day = ?', user.id, dayKey(t)) ?? { questions: 0, correct: 0 };
    const fresh = db.get('SELECT * FROM users WHERE id = ?', user.id);
    const streakAlive = fresh.last_active_day === dayKey(t) || fresh.last_active_day === dayKey(t - 86400000);
    const completedAttempts = (profile.attempts || []).filter((a) => a.status && a.status !== 'in_progress');
    const recentAttempt = completedAttempts[0] || null;
    return {
      assignments: items,
      classes: publicUser(fresh)?.classes ?? [],
      practiceInProgress: db.get("SELECT id, title FROM attempts WHERE student_id = ? AND kind = 'practice' AND status = 'in_progress' ORDER BY started_at DESC LIMIT 1", user.id) ?? null,
      today: { ...today, goal: DAY_GOAL },
      xp: fresh.xp,
      streak: streakAlive ? fresh.streak : 0,
      mastery: profile.mastery,
      formMastery: profile.formMastery,
      recommendations: profile.recommendations,
      errorCount: profile.errorCount,
      review: profile.review,
      days: profile.days,
      recentAttempt,
      recentAttempts: completedAttempts.slice(0, 3),
      teacherFeedback: profile.teacherFeedback,
      radar: profile.radar,
      prediction: profile.prediction,
    };
  });

  // ---- lớp học sinh & tham gia bằng mã (hỗ trợ nhiều lớp) ----
  route('GET', '/api/student/class', ['student'], ({ user, query }) => {
    sweepExpired('AND student_id = ?', user.id);
    const t = now();
    const freshUser = db.get('SELECT class_id FROM users WHERE id = ?', user.id);
    const enrolledIds = studentClassIds(user.id);
    const hasQueryClassId = query?.classId !== undefined && query?.classId !== '';
    const requestedClassId = hasQueryClassId ? posInt(query.classId) : null;
    if (hasQueryClassId && !requestedClassId) fail(400, 'Mã lớp không hợp lệ.');
    if (requestedClassId && !enrolledIds.includes(requestedClassId)) {
      fail(403, 'Em chưa tham gia lớp học này. Hãy nhập mã lớp do giáo viên cung cấp.');
    }
    const classId = requestedClassId || (enrolledIds.includes(freshUser?.class_id) ? freshUser.class_id : enrolledIds[0] ?? null);

    const rawClasses = enrolledIds.length
      ? db.all(
          `SELECT c.id, c.name, c.grade, c.academic_year, c.archived_at, u.display_name teacher,
                  (SELECT COUNT(DISTINCT s.id) FROM users s WHERE s.role = 'student' AND s.active = 1 AND (s.id IN (SELECT student_id FROM class_members WHERE class_id = c.id) OR s.class_id = c.id)) students,
                  (SELECT COUNT(*) FROM class_modules cm WHERE cm.class_id = c.id) module_count,
                  (SELECT COUNT(*) FROM assignments a WHERE a.class_id = c.id AND a.lifecycle = 'published' AND (a.target_json IS NULL OR EXISTS (SELECT 1 FROM json_each(a.target_json) j WHERE j.value = ?))) assignment_count,
                  (SELECT COUNT(*) FROM assignments a JOIN assignment_latest_attempts t2 ON t2.assignment_id = a.id AND t2.student_id = ? AND t2.status != 'in_progress' WHERE a.class_id = c.id AND a.lifecycle = 'published' AND (a.target_json IS NULL OR EXISTS (SELECT 1 FROM json_each(a.target_json) j WHERE j.value = ?))) done_count,
                  (SELECT COUNT(*) FROM assignments a LEFT JOIN assignment_latest_attempts t2 ON t2.assignment_id = a.id AND t2.student_id = ? WHERE a.class_id = c.id AND a.lifecycle = 'published' AND a.open_at <= ? AND a.close_at >= ? AND (a.target_json IS NULL OR EXISTS (SELECT 1 FROM json_each(a.target_json) j WHERE j.value = ?)) AND (t2.id IS NULL OR t2.status = 'in_progress')) pending_count,
                  (SELECT COUNT(*) FROM class_materials mat WHERE mat.class_id = c.id) material_count,
                  (SELECT COUNT(*) FROM student_material_views smv JOIN class_materials mat ON mat.id = smv.material_id WHERE mat.class_id = c.id AND smv.student_id = ?) viewed_count,
                  (SELECT MIN(a.close_at) FROM assignments a LEFT JOIN assignment_latest_attempts t2 ON t2.assignment_id = a.id AND t2.student_id = ? WHERE a.class_id = c.id AND a.lifecycle = 'published' AND a.close_at >= ? AND (a.target_json IS NULL OR EXISTS (SELECT 1 FROM json_each(a.target_json) j WHERE j.value = ?)) AND (t2.id IS NULL OR t2.status = 'in_progress')) next_deadline,
                  (SELECT COUNT(*) FROM assignments a WHERE a.class_id = c.id AND a.lifecycle = 'published' AND a.open_at <= ? AND a.close_at >= ?) active_assignments,
                  (SELECT COUNT(*) FROM assignments a WHERE a.class_id = c.id AND a.lifecycle = 'published' AND a.open_at > ?) upcoming_assignments
           FROM classes c
           LEFT JOIN users u ON u.id = c.teacher_id
           WHERE c.id IN (${enrolledIds.map(() => '?').join(',')})
           ORDER BY c.grade DESC, c.name ASC`,
          user.id, user.id, user.id, user.id, t, t, user.id, user.id, user.id, t, user.id, t, t, t, ...enrolledIds,
        )
      : [];

    const allClasses = rawClasses.map((c) => {
      const totalTasks = Number(c.assignment_count || 0);
      const doneTasks = Number(c.done_count || 0);
      const progressPct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;
      return {
        ...c,
        pending_count: Number(c.pending_count || 0),
        done_count: Number(c.done_count || 0),
        viewed_count: Number(c.viewed_count || 0),
        totalTasks,
        doneTasks,
        progressPct,
        enrolled: true,
        active: c.id === classId,
        status: c.archived_at || (c.assignment_count > 0 && c.active_assignments === 0 && c.upcoming_assignments === 0) ? 'ended' : 'active',
        academicYear: c.academic_year,
        subject: 'Toán học',
      };
    });

    if (!classId) {
      return {
        class: null,
        assignments: [],
        allClasses,
        classmates: [],
        modules: [],
        announcements: [],
        activeClassId: null,
        lastStudyAt: null,
        appealsCount: 0,
      };
    }

    const cls = db.get(
      `SELECT c.id, c.name, c.grade, c.academic_year, c.archived_at, u.display_name teacher,
              (SELECT COUNT(DISTINCT s.id) FROM users s WHERE s.role = 'student' AND s.active = 1 AND (s.id IN (SELECT student_id FROM class_members WHERE class_id = c.id) OR s.class_id = c.id)) students
       FROM classes c
       LEFT JOIN users u ON u.id = c.teacher_id
       WHERE c.id = ?`,
      classId,
    );
    if (!cls) {
      return {
        class: null,
        assignments: [],
        allClasses,
        classmates: [],
        modules: [],
        announcements: [],
        activeClassId: null,
        lastStudyAt: null,
        appealsCount: 0,
      };
    }

    const asg = db.all(
      `SELECT a.id, a.title, a.mode, a.open_at, a.close_at, a.duration_min, a.show_result, a.module_id, a.exam_id, a.written_work, a.max_attempts, a.shared_exam_id, t.attempt_no,
              (SELECT json_array_length(e.items_json) FROM exams e WHERE e.id = a.exam_id) question_count,
              t.id attempt_id, t.status, t.score10, t.deadline_at, t.started_at, t.submitted_at,
              t.teacher_feedback, t.teacher_stamp, t.feedback_at
       FROM assignments a
       LEFT JOIN assignment_latest_attempts t ON t.assignment_id = a.id AND t.student_id = ?
       WHERE a.class_id = ? AND a.lifecycle = 'published' AND (a.target_json IS NULL OR EXISTS (SELECT 1 FROM json_each(a.target_json) j WHERE j.value = ?))
       ORDER BY a.open_at DESC`,
      user.id,
      classId,
      user.id,
    );
    const items = asg.map((a) => {
      const done = !!(a.status && a.status !== 'in_progress');
      const resultClosed = t > assignmentReleaseAt(a);
      const scoreVisible = done && (a.show_result === 'after_submit' || a.show_result === 'score_only_until_close' || resultClosed);
      const answersVisible = done && (a.show_result === 'after_submit' || resultClosed);
      return {
        ...a,
        resultVisible: scoreVisible,
        scoreVisible,
        answersVisible,
        score10: scoreVisible ? a.score10 : null,
        canRetry: done && a.attempt_no < a.max_attempts && t >= a.open_at && t <= a.close_at,
        state: done ? 'done' : a.status === 'in_progress' ? 'doing' : t < a.open_at ? 'upcoming' : t > a.close_at ? 'missed' : 'open',
      };
    });

    const rawModules = db.all('SELECT id, week_no, title, description, sort_order, locked, created_at FROM class_modules WHERE class_id = ? ORDER BY sort_order ASC, week_no ASC, id ASC', classId);
    const rawMaterials = db.all('SELECT id, module_id, kind, title, summary, content, topic_code, sort_order, created_at FROM class_materials WHERE class_id = ? ORDER BY sort_order ASC, id ASC', classId);
    const viewedRows = db.all('SELECT material_id, viewed_at FROM student_material_views WHERE student_id = ?', user.id);
    const viewedMap = Object.fromEntries(viewedRows.map((v) => [v.material_id, v.viewed_at]));
    const matByMod = {};
    for (const mat of rawMaterials) {
      (matByMod[mat.module_id] ??= []).push({ ...mat, viewed: !!viewedMap[mat.id], viewed_at: viewedMap[mat.id] ?? null });
    }
    const modules = rawModules.map((m) => ({ ...m, locked: !!m.locked, materials: matByMod[m.id] ?? [] }));

    const announcements = db.all(
      `SELECT ca.id, ca.title, ca.body, ca.pinned, ca.created_at, u.display_name author_name
       FROM class_announcements ca LEFT JOIN users u ON u.id = ca.created_by
       WHERE ca.class_id = ? ORDER BY ca.pinned DESC, ca.created_at DESC`,
      classId,
    );

    const lastAttemptAt = items.reduce((mx, a) => Math.max(mx, Number(a.submitted_at || a.started_at || 0)), 0);
    const lastViewAt = rawMaterials.reduce((mx, mat) => Math.max(mx, Number(viewedMap[mat.id] || 0)), 0);
    const lastStudyAt = Math.max(lastAttemptAt, lastViewAt) || null;

    const appealsCount = Number(
      db.get(
        `SELECT COUNT(*) c FROM score_appeals ap JOIN attempts t2 ON t2.id = ap.attempt_id JOIN assignments a ON a.id = t2.assignment_id WHERE a.class_id = ? AND t2.student_id = ? AND ap.status = 'open'`,
        classId,
        user.id,
      )?.c || 0,
    );

    return {
      class: { ...cls, academicYear: cls.academic_year, subject: 'Toán học' },
      assignments: items,
      allClasses,
      classmates: [],
      modules,
      announcements,
      activeClassId: classId,
      lastStudyAt,
      appealsCount,
    };
  });

  route('POST', '/api/student/materials/:matId/view', ['student'], ({ user, params }) => {
    const matId = posInt(params.matId);
    if (!matId) fail(404, 'Không tìm thấy tài liệu.');
    const mat = db.get(
      `SELECT m.id, m.school_id, m.class_id, cm.locked module_locked
       FROM class_materials m
       LEFT JOIN class_modules cm ON cm.id = m.module_id
       WHERE m.id = ? AND m.school_id = ?`,
      matId,
      user.school_id,
    );
    if (!mat) fail(404, 'Không tìm thấy tài liệu.');
    if (!studentClassIds(user.id).includes(mat.class_id)) fail(403, 'Em chưa tham gia lớp học chứa tài liệu này.');
    if (mat.module_locked) fail(403, 'Học phần này đang bị giáo viên tạm khóa.');
    const t = now();
    db.run(
      'INSERT INTO student_material_views (student_id, material_id, viewed_at) VALUES (?,?,?) ON CONFLICT(student_id, material_id) DO UPDATE SET viewed_at = excluded.viewed_at',
      user.id,
      matId,
      t,
    );
    return { ok: true, viewedAt: t };
  });

  const joinCodeLimiter = new LoginLimiter(8, 10 * 60 * 1000);
  const joinCodeKey = (user) => String(user.id);
  function checkJoinCodeRate(user) {
    if (joinCodeLimiter.blocked(joinCodeKey(user), now())) fail(429, 'Đã nhập sai mã nhiều lần. Hãy thử lại sau 10 phút.');
  }

  route('POST', '/api/student/class/switch', ['student'], ({ user, body, ip }) => {
    const targetId = posInt(body?.classId);
    if (!targetId) fail(400, 'Thiếu thông tin lớp cần chuyển.');
    const enrolled = studentClassIds(user.id).includes(targetId);
    if (!enrolled) checkJoinCodeRate(user);
    const cls = db.get('SELECT id, name, grade, code, archived_at FROM classes WHERE id = ? AND school_id = ?', targetId, user.school_id);
    if (!cls) {
      if (!enrolled) joinCodeLimiter.fail(joinCodeKey(user), now());
      fail(404, 'Không tìm thấy lớp học.');
    }
    if (!enrolled) {
      if (cls.archived_at) fail(409, 'Lớp đã lưu trữ.');
      const providedCode = String(body?.code ?? '').trim().toUpperCase();
      if (!providedCode || providedCode !== String(cls.code ?? '').trim().toUpperCase()) {
        joinCodeLimiter.fail(joinCodeKey(user), now());
        fail(403, 'Vui lòng nhập đúng mã lớp do giáo viên cung cấp để tham gia lớp học này.');
      }
      db.run('INSERT OR IGNORE INTO class_members (class_id, student_id, joined_at) VALUES (?,?,?)', cls.id, user.id, now());
    }
    db.run('UPDATE users SET class_id = ? WHERE id = ?', cls.id, user.id);
    audit(user, 'class_switch', `${cls.name} (#${cls.id})`, ip);
    const updated = db.get('SELECT * FROM users WHERE id = ?', user.id);
    const { code: _joinCode, ...classSummary } = cls;
    return { ok: true, class: classSummary, user: publicUser(updated) };
  });

  route('GET', '/api/student/notifications', ['student'], ({ user }) => {
    const t = now();
    const enrolledIds = studentClassIds(user.id);
    if (!enrolledIds.length) return { notifications: [], unreadCount: 0 };

    const asg = db.all(
      `SELECT a.id, a.title, a.mode, a.open_at, a.close_at, a.duration_min, c.name class_name, u.display_name teacher_name,
              t.id attempt_id, t.status, t.score10
       FROM assignments a
       JOIN classes c ON c.id = a.class_id
       LEFT JOIN users u ON u.id = a.created_by
       LEFT JOIN assignment_latest_attempts t ON t.assignment_id = a.id AND t.student_id = ?
       WHERE a.lifecycle = 'published' AND a.class_id IN (${enrolledIds.map(() => '?').join(',')})
         AND (a.target_json IS NULL OR EXISTS (SELECT 1 FROM json_each(a.target_json) j WHERE j.value = ?))
       ORDER BY a.open_at DESC LIMIT 15`,
      user.id,
      ...enrolledIds,
      user.id,
    );

    const notifications = asg.map((a) => {
      const state = a.status && a.status !== 'in_progress' ? 'done' : a.status === 'in_progress' ? 'doing' : t < a.open_at ? 'upcoming' : t > a.close_at ? 'missed' : 'open';
      const isNew = state === 'open' && (t - a.open_at < 7 * 86400000);
      return {
        id: a.id,
        title: a.title,
        mode: a.mode,
        modeLabel: a.mode === 'exam' ? 'Đề kiểm tra' : 'Bài tập về nhà',
        className: a.class_name,
        teacherName: a.teacher_name || 'Giáo viên bộ môn',
        openAt: a.open_at,
        closeAt: a.close_at,
        durationMin: a.duration_min,
        state,
        isNew,
        attemptId: a.attempt_id,
      };
    });

    const unreadCount = notifications.filter((n) => n.state === 'open' || n.state === 'doing').length;
    return { notifications, unreadCount };
  });

  route('POST', '/api/student/class/join', ['student'], ({ user, body, ip }) => {
    const raw = String(body.code ?? '').trim();
    if (!raw) fail(400, 'Vui lòng nhập mã lớp học.');
    checkJoinCodeRate(user);
    const code = raw.toUpperCase();
    const cls = db.get(
      `SELECT c.id, c.name, c.grade, c.code, u.display_name teacher
       FROM classes c
       LEFT JOIN users u ON u.id = c.teacher_id
       WHERE UPPER(c.code) = ? AND c.school_id = ? AND c.archived_at IS NULL`,
      code,
      user.school_id,
    );
    if (!cls) {
      joinCodeLimiter.fail(joinCodeKey(user), now());
      fail(404, 'Mã lớp không hợp lệ hoặc không tìm thấy lớp.');
    }
    db.tx(() => {
      db.run('INSERT OR IGNORE INTO class_members (class_id, student_id, joined_at) VALUES (?,?,?)', cls.id, user.id, now());
      db.run('UPDATE users SET class_id = ? WHERE id = ?', cls.id, user.id);
    });
    audit(user, 'class_join', `${cls.name} (#${cls.id})`, ip);
    const updated = db.get('SELECT * FROM users WHERE id = ?', user.id);
    const { code: _joinCode, ...classSummary } = cls;
    return { ok: true, class: classSummary, user: publicUser(updated) };
  });

  route('POST', '/api/student/class/leave', ['student'], ({ user, body, ip }) => {
    const u = db.get('SELECT class_id FROM users WHERE id = ?', user.id);
    const leaveId = body?.classId ? posInt(body.classId) : u?.class_id;
    if (leaveId && studentClassIds(user.id).includes(leaveId) && db.get('SELECT archived_at FROM classes WHERE id = ?', leaveId)?.archived_at) fail(409, 'Lớp đã lưu trữ để bảo toàn lịch sử học tập.');
    if (leaveId) {
      const cls = db.get('SELECT name, code FROM classes WHERE id = ? AND school_id = ?', leaveId, user.school_id);
      db.tx(() => {
        db.run('DELETE FROM class_members WHERE class_id = ? AND student_id = ?', leaveId, user.id);
        const remaining = db.all('SELECT class_id FROM class_members WHERE student_id = ? ORDER BY joined_at ASC, class_id ASC', user.id);
        const nextActive = u?.class_id === leaveId ? (remaining[0]?.class_id ?? null) : u?.class_id ?? (remaining[0]?.class_id ?? null);
        db.run('UPDATE users SET class_id = ? WHERE id = ?', nextActive, user.id);
      });
      audit(user, 'class_leave', cls ? `${cls.name} (#${cls.id})` : 'Rời lớp', ip);
    }
    const updated = db.get('SELECT * FROM users WHERE id = ?', user.id);
    return { ok: true, user: publicUser(updated) };
  });

  // ---- tự luyện đề ----
  route('GET', '/api/student/practice-exams', ['student'], ({ user }) => {
    const rows = db.all(
      `SELECT e.id, e.title, e.duration_min, e.blueprint_json, e.items_json, e.variants_json, e.dept, e.category, e.created_at, u.display_name author
       FROM exams e
       LEFT JOIN users u ON u.id = e.created_by
       WHERE e.school_id = ? AND e.official = 1 AND e.superseded_by IS NULL
       ORDER BY e.id DESC`,
      user.school_id,
    );
    const rootOf = Object.fromEntries(db.all('SELECT id, root_id FROM exams WHERE school_id = ?', user.school_id).map((r) => [r.id, r.root_id ?? r.id]));
    const attempts = db.all(
      `SELECT id, exam_id, title, mode, score10, status, started_at, submitted_at, layout_json
       FROM attempts
       WHERE student_id = ? AND kind = 'practice' AND (mode IS NULL OR mode != 'mock')
       ORDER BY started_at DESC`,
      user.id,
    );
    const byExam = {};
    const titleToId = {};
    for (const e of rows) if (!(e.title in titleToId)) titleToId[e.title] = e.id;
    const currentByRoot = Object.fromEntries(rows.map((e) => [rootOf[e.id] ?? e.id, e.id]));
    for (const att of attempts) {
      const eid = att.exam_id ? currentByRoot[rootOf[att.exam_id] ?? att.exam_id] : titleToId[att.title];
      if (!eid) continue;
      (byExam[eid] ??= []).push(att);
    }
    const popularity = Object.fromEntries(
      db.all(
        `SELECT exam_id, COUNT(DISTINCT student_id) n FROM attempts WHERE school_id = ? AND exam_id IS NOT NULL AND kind = 'practice' GROUP BY exam_id`,
        user.school_id,
      ).map((r) => [r.exam_id, r.n]),
    );
    const lockedQids = lockedAnswerData(user.id).questionIds;
    const classes = studentClassIds(user.id);
    const openAssignmentByExam = {};
    if (classes.length) {
      const tNow = now();
      const openRows = db.all(
        `SELECT id, exam_id, target_json FROM assignments
         WHERE lifecycle = 'published' AND school_id = ? AND class_id IN (${classes.map(() => '?').join(',')}) AND open_at <= ? AND close_at >= ?
         ORDER BY open_at DESC`,
        user.school_id, ...classes, tNow, tNow,
      );
      for (const a of openRows) {
        if (Array.isArray(a.target) && !a.target.includes(user.id)) continue;
        if (!(a.exam_id in openAssignmentByExam)) openAssignmentByExam[a.exam_id] = a.id;
      }
    }
    const exams = rows.map((e) => {
      const items = e.items ?? [];
      const blueprint = e.blueprint ?? {};
      const mcq = items.filter((x) => x.type === 'mcq').length;
      const tf = items.filter((x) => x.type === 'tf').length;
      const short = items.filter((x) => x.type === 'short').length;
      const dur = e.duration_min || blueprint.durationMin || 90;
      const list = byExam[e.id] ?? [];
      const done = list.filter((a) => a.status !== 'in_progress');
      const scoreFor = (a) => (a.layout ?? []).some((it) => lockedQids.has(Number(it.qid))) ? null : a.score10;
      const scored = done.filter((a) => scoreFor(a) !== null);
      const timed = scored.filter((a) => a.mode === 'timed');
      const inProgress = list.find((a) => a.status === 'in_progress') ?? null;
      const category = examCategory(e.category, e.title, dur);
      const topics = [...new Set(items.map((x) => x.topic).filter(Boolean))];
      const openAssignmentId = openAssignmentByExam[e.id] ?? null;
      const lockedByAssignment = lockedQids.size > 0 && items.some((x) => lockedQids.has(Number(x.qid)));
      return {
        id: e.id,
        title: e.title,
        subject: e.dept || 'Toán',
        category,
        categoryLabel: CATEGORY_LABEL[category],
        grade: topics.length && topics.every((t) => t.startsWith(topics[0].slice(0, 3))) ? Number(topics[0].slice(1, 3)) || null : null,
        topics,
        createdAt: e.created_at,
        durationMin: dur,
        questionCount: items.length,
        counts: { mcq, tf, short },
        author: e.author || 'Tổ Toán',
        completed: done.length > 0,
        inProgress: Boolean(inProgress),
        inProgressId: inProgress?.id ?? null,
        inProgressMode: inProgress ? (inProgress.mode === 'timed' ? 'timed' : 'practice') : null,
        attemptCount: done.length,
        schoolAttemptCount: popularity[e.id] ?? 0,
        bestScore: scored.length ? Math.max(...scored.map((a) => a.score10)) : null,
        bestTimedScore: timed.length ? Math.max(...timed.map((a) => a.score10)) : null,
        score10: scored[0]?.score10 ?? null,
        attemptId: done[0]?.id ?? null,
        openAssignmentId,
        lockedByAssignment,
        history: done.slice(0, 6).map((a) => ({ id: a.id, mode: a.mode === 'timed' ? 'timed' : 'practice', score10: scoreFor(a), at: a.submitted_at ?? a.started_at })),
      };
    });
    return { exams, totalCount: exams.length, completedCount: exams.filter((x) => x.completed).length };
  });

  route('POST', '/api/student/practice-exams/start', ['student'], ({ user, body, ip }) => {
    const examId = posInt(body.examId);
    if (!examId) fail(400, 'Thiếu mã đề thi.');
    const mode = body.mode === 'timed' ? 'timed' : 'practice';
    const exam = db.get('SELECT * FROM exams WHERE id = ? AND school_id = ? AND official = 1 AND superseded_by IS NULL', examId, user.school_id);
    if (!exam) fail(404, 'Không tìm thấy đề thi.');
    const items = exam.items && exam.items.length ? exam.items : [];
    if (!items.length) fail(400, 'Đề thi chưa có câu hỏi.');
    assertPracticeUnlocked(user, items);
    const open = db.get("SELECT * FROM attempts WHERE student_id = ? AND exam_id = ? AND kind = 'practice' AND status = 'in_progress' AND COALESCE(mode, 'practice') = ? ORDER BY id DESC LIMIT 1", user.id, exam.id, mode === 'timed' ? 'timed' : 'practice');
    if (open) {
      const cur = finalizeIfExpired(open);
      if (cur.status === 'in_progress') return attemptView(cur);
    }
    const t = now();
    const layout = makeVariant(items, `pe-${user.id}-${exam.id}-${t}`);
    const dur = exam.duration_min || 90;
    const r = db.run(
      'INSERT INTO attempts (school_id, student_id, kind, title, layout_json, started_at, deadline_at, mode, exam_id) VALUES (?,?,?,?,?,?,?,?,?)',
      user.school_id, user.id, 'practice', exam.title, JSON.stringify(layout), t, mode === 'timed' ? t + dur * 60000 : null, mode === 'timed' ? 'timed' : null, exam.id,
    );
    audit(user, 'practice_exam_start', `Đề #${exam.id} (${mode === 'timed' ? 'thi thật' : 'luyện tập'}): ${exam.title}`, ip);
    return attemptView(getAttempt(Number(r.lastInsertRowid)));
  });

  route('GET', '/api/student/progress', ['student'], ({ user }) => {
    const t = now();
    const locked = lockedAnswerData(user.id);
    let evidence = db.all('SELECT topic, level, score, attempt_id, at FROM evidence WHERE student_id = ? AND topic IS NOT NULL AND at > ?', user.id, t - 90 * 86400000);
    if (locked.attemptIds.size) evidence = evidence.filter((e) => e.attempt_id == null || !locked.attemptIds.has(e.attempt_id));
    const activity = db.all('SELECT day, questions, correct FROM activity WHERE student_id = ? AND day >= ?', user.id, dayKey(t - 120 * 86400000));
    const revDueRows = db.all('SELECT qid FROM review_items WHERE student_id = ? AND due_day <= ?', user.id, dayKey(t));
    const reviewDue = locked.questionIds.size ? revDueRows.filter((r) => !locked.questionIds.has(r.qid)).length : revDueRows.length;
    return buildProgress({ evidence, activity, reviewDue, nowMs: t, dayGoal: DAY_GOAL });
  });

  // ---- làm bài ----
  function ownWrittenAssignment(user, id) {
    const a = db.get('SELECT * FROM assignments WHERE id=? AND school_id=? AND written_work=1 AND mode=?', id, user.school_id, 'homework');
    if (!a || a.lifecycle !== 'published' || !studentClassIds(user.id).includes(a.class_id) || (Array.isArray(a.target) && !a.target.includes(user.id))) fail(404, 'Không tìm thấy bài tự luận.');
    return a;
  }
  route('GET', '/api/student/written-work/:id', ['student'], ({ user, params }) => {
    const a = ownWrittenAssignment(user, params.id);
    const w = db.get('SELECT filename,submitted_at,score,feedback,graded_at FROM written_work_submissions WHERE assignment_id=? AND student_id=? AND school_id=?', a.id, user.id, user.school_id);
    const visible = a.show_result !== 'after_close' || now() > assignmentReleaseAt(a);
    return { submission: w ? { ...w, score: visible ? w.score : null, feedback: visible ? w.feedback : null, graded_at: visible ? w.graded_at : null } : null };
  });
  route('GET', '/api/student/written-work/:id/file', ['student'], ({ user, params }) => {
    const a = ownWrittenAssignment(user, params.id);
    const w = db.get('SELECT filename,mime,data FROM written_work_submissions WHERE assignment_id=? AND student_id=? AND school_id=?', a.id, user.id, user.school_id);
    if (!w) fail(404, 'Chưa có bài nộp.');
    return { __file: { name: w.filename, type: w.mime, data: Buffer.from(w.data) } };
  });
  route('POST', '/api/student/written-work/:id', ['student'], ({ user, params, query, raw, ip }) => {
    const a = ownWrittenAssignment(user, params.id);
    if (now() < a.open_at || now() > a.close_at || db.get('SELECT archived_at FROM classes WHERE id=?', a.class_id)?.archived_at) fail(409, 'Bài chưa mở hoặc đã đóng.');
    if (a.module_id && db.get('SELECT locked FROM class_modules WHERE id=?', a.module_id)?.locked) fail(403, 'Bài đang khóa.');
    if (!raw?.length || raw.length > 5 * 1024 * 1024) fail(400, 'File tối đa 5 MB.');
    const mime = raw.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? 'image/png' : raw.subarray(0,3).equals(Buffer.from([255,216,255])) ? 'image/jpeg' : raw.subarray(0,5).toString() === '%PDF-' ? 'application/pdf' : null;
    if (!mime) fail(400, 'Chỉ nhận PDF, JPG hoặc PNG.');
    const old = db.get('SELECT graded_at FROM written_work_submissions WHERE assignment_id=? AND student_id=?', a.id, user.id);
    if (old?.graded_at) fail(409, 'Bài đã được chấm, không thể thay file.');
    const extension = mime === 'image/png' ? '.png' : mime === 'image/jpeg' ? '.jpg' : '.pdf';
    const filename = String(query.filename ?? 'bai-tu-luan').split(/[\\/]/).pop().replace(/[^\p{L}\p{N}._ -]/gu, '').slice(0, 100).replace(/\.[^.]+$/, '') + extension;
    db.run('INSERT INTO written_work_submissions (assignment_id,student_id,school_id,filename,mime,data,submitted_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(assignment_id,student_id) DO UPDATE SET filename=excluded.filename,mime=excluded.mime,data=excluded.data,submitted_at=excluded.submitted_at', a.id, user.id, user.school_id, filename, mime, raw, now());
    audit(user, 'written_work_submit', `#${a.id}`, ip);
    return { ok: true };
  });

  route('POST', '/api/attempts/start', ['student'], ({ user, body, ip }) => {
    let assignmentId = posInt(body?.assignmentId);
    if (body?.distributionToken !== undefined) {
      const token = body.distributionToken;
      if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) fail(404, 'Không tìm thấy bài được giao.');
      const hash = createHash('sha256').update(token).digest('hex');
      const active = db.get(`SELECT a.id FROM assignment_links l JOIN assignments a ON a.id = l.assignment_id JOIN classes c ON c.id = a.class_id
        WHERE l.token_hash = ? AND a.school_id = ? AND c.school_id = a.school_id AND c.archived_at IS NULL AND l.expires_at >= ? AND a.close_at >= ? AND a.lifecycle = 'published'`,
        hash, user.school_id, now(), now());
      if (!active) fail(404, 'Liên kết đã hết hạn hoặc không tìm thấy bài được giao.');
      assignmentId = active.id;
    }
    if (!assignmentId) fail(400, 'Thiếu mã bài được giao.');
    const a = db.get('SELECT * FROM assignments WHERE id = ? AND school_id = ?', assignmentId, user.school_id);
    if (!a || a.lifecycle !== 'published' || !studentClassIds(user.id).includes(a.class_id) || (Array.isArray(a.target) && !a.target.includes(user.id))) fail(404, 'Không tìm thấy bài được giao.');
    const existing = db.get('SELECT * FROM assignment_latest_attempts WHERE assignment_id = ? AND student_id = ?', a.id, user.id);
    const retryId = body.retryAfterAttemptId === undefined ? null : posInt(body.retryAfterAttemptId);
    if (body.retryAfterAttemptId !== undefined && !retryId) fail(400, 'Mã lượt làm trước không hợp lệ.');
    if (existing && !retryId) return attemptView(finalizeIfExpired(existing));
    if (retryId) {
      const prior = db.get('SELECT id, attempt_no FROM attempts WHERE id = ? AND assignment_id = ? AND student_id = ?', retryId, a.id, user.id);
      if (!prior || !existing) fail(404, 'Không tìm thấy lượt làm trước.');
      if (prior.id !== existing.id) {
        const replay = db.get('SELECT * FROM attempts WHERE assignment_id = ? AND student_id = ? AND attempt_no = ?', a.id, user.id, prior.attempt_no + 1);
        if (replay) return attemptView(finalizeIfExpired(replay));
        fail(409, 'Lượt làm này đã thay đổi.');
      }
      if (finalizeIfExpired(existing).status === 'in_progress') fail(409, 'Bạn đang có một lượt làm chưa nộp.');
      if (existing.attempt_no >= a.max_attempts) fail(409, 'Bạn đã dùng hết số lượt làm bài.');
    }
    const t = now();
    if (t < a.open_at) fail(400, 'Bài chưa mở. Quay lại đúng giờ mở bài.');
    if (t > a.close_at) fail(400, 'Bài đã đóng. Hỏi giáo viên nếu cần làm bù.');
    const attemptNumber = (existing?.attempt_no ?? 0) + 1;
    const exam = db.get('SELECT * FROM exams WHERE id = ?', a.exam_id);
    const codes = exam.variants.map((v) => v.code);
    const perStudent = a.variant_mode === 'per_student';
    let code = perStudent ? null : a.variant_map?.[user.id];
    if (!perStudent && !codes.includes(code)) code = codes[hashSeed(`${a.id}-${user.id}`) % codes.length];
    const layout = perStudent ? makeVariant(exam.items, `${a.id}-${user.id}-${exam.id}${attemptNumber > 1 ? '-' + attemptNumber : ''}`) : variantLayout(exam.id, exam.items, exam.variants.find((v) => v.code === code));
    const deadline = a.mode === 'exam' ? Math.min(t + a.duration_min * 60000, a.close_at) : a.close_at;
    return db.tx(() => {
      const r = db.run(
        'INSERT INTO attempts (school_id, assignment_id, student_id, kind, title, layout_json, started_at, deadline_at, client_id, variant_code, attempt_no) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        user.school_id, a.id, user.id, 'assignment', a.title, JSON.stringify(layout), t, deadline, String(body.clientId ?? '').slice(0, 40) || null, code, attemptNumber,
      );
      audit(user, 'attempt_start', `bài giao #${a.id}, lượt ${attemptNumber}`, ip);
      return attemptView(getAttempt(Number(r.lastInsertRowid)));
    });
  });

  route('GET', '/api/attempts/:id', ['student'], ({ user, params }) => attemptView(finalizeIfExpired(ownAttempt(user, params.id))));

  function validateAttemptPayload(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'Dữ liệu bài làm không hợp lệ.');
    const version = Number(body.version ?? 0);
    if (!Number.isSafeInteger(version) || version < 0) fail(400, 'Phiên bản bản lưu không hợp lệ.');
    if (body.baseVersion !== undefined && (!Number.isSafeInteger(body.baseVersion) || body.baseVersion < 0)) {
      fail(400, 'Phiên bản gốc của bài làm không hợp lệ.');
    }
    const isPlainObj = (v) => v === undefined || (v !== null && typeof v === 'object' && !Array.isArray(v));
    if (!isPlainObj(body?.responses) || !isPlainObj(body?.times)) fail(400, 'Dữ liệu bài làm không hợp lệ.');
    if (body?.responses && JSON.stringify(body.responses).length > 262144) fail(400, 'Dữ liệu câu trả lời vượt quá giới hạn.');
    if (body?.times && JSON.stringify(body.times).length > 131072) fail(400, 'Dữ liệu thời gian vượt quá giới hạn.');
  }

  function checkSaveBase(att, body, version) {
    if (body.baseVersion === undefined || body.responses === undefined) return;
    if (body.baseVersion === att.version && version > att.version) return;
    // The previous write may have succeeded even if its response was lost.
    if (version === att.version && JSON.stringify(body.responses) === JSON.stringify(att.responses)) return;
    fail(409, 'Bài làm đã thay đổi trên thiết bị khác. Bản trên máy này vẫn được giữ.');
  }

  function keepLateDraft(att, body, t, events) {
    if (att.kind !== 'assignment' || !att.deadline_at || t <= att.deadline_at + SAVE_GRACE_MS ||
        !['in_progress', 'auto_submitted'].includes(att.status) || body.responses === undefined) return false;
    const version = Number(body.version) || 0;
    if (version === att.late?.version) {
      if (JSON.stringify(body.responses) !== JSON.stringify(att.late.responses)) {
        fail(409, 'Đã có một bản đồng bộ muộn khác cùng phiên bản.');
      }
      return true;
    }
    if (t > att.deadline_at + LATE_WINDOW_MS || att.late?.accepted ||
        version <= att.version || version < (att.late?.version ?? 0)) return false;
    const clientId = String(body.clientId ?? '').slice(0, 40) || null;
    const replacesPending = att.late && body.baseVersion === att.late.version;
    if (!replacesPending) {
      checkSaveBase(att, body, version);
      if (body.baseVersion !== undefined && att.late?.clientId && att.late.clientId !== clientId) {
        fail(409, 'Thiết bị khác đã gửi một bản đồng bộ muộn. Bản trên máy này vẫn được giữ.');
      }
    }
    const flagged = Array.isArray(body.flagged) ? body.flagged.slice(0, 60) : [];
    const draft = { responses: body.responses, times: body.times ?? {}, flagged, at: t, version, clientId };
    db.run('UPDATE attempts SET late_json = ?, events_json = ? WHERE id = ?', JSON.stringify(draft), JSON.stringify(events), att.id);
    return true;
  }

  route('PUT', '/api/attempts/:id/save', ['student'], ({ user, params, body }) => {
    const att = ownAttempt(user, params.id);
    validateAttemptPayload(body);
    const t = now();
    const version = Number(body.version) || 0;
    const events = mergeEvents(att, body, body.clientId);
    if (att.status !== 'in_progress' || (att.deadline_at && t > att.deadline_at + SAVE_GRACE_MS)) {
      return db.tx(() => {
        const late = keepLateDraft(att, body, t, events);
        const done = att.status === 'in_progress' ? finalize(late ? { ...att, events } : att, att.responses, att.times, 'auto_submitted') : att;
        return { closed: true, late, status: done.status, serverNow: t, version: done.version };
      });
    }
    checkSaveBase(att, body, version);
    if (version > att.version && body.responses !== undefined) {
      db.run('UPDATE attempts SET responses_json = ?, times_json = ?, version = ?, saved_at = ?, events_json = ? WHERE id = ?', JSON.stringify(body.responses), JSON.stringify(body.times ?? {}), version, t, JSON.stringify(events), att.id);
    } else {
      db.run('UPDATE attempts SET events_json = ? WHERE id = ?', JSON.stringify(events), att.id);
    }
    return { ok: true, version: body.responses === undefined ? att.version : Math.max(version, att.version), serverNow: t, deadlineAt: att.deadline_at };
  });

  route('POST', '/api/attempts/:id/submit', ['student'], ({ user, params, body, ip }) => {
    const att = ownAttempt(user, params.id);
    validateAttemptPayload(body);
    const t = now();
    const version = Number(body.version) || 0;
    const inTime = !att.deadline_at || t <= att.deadline_at + SAVE_GRACE_MS;
    const events = mergeEvents(att, body, body.clientId);
    if (att.status === 'in_progress' && inTime) checkSaveBase(att, body, version);
    return db.tx(() => {
      const late = keepLateDraft(att, body, t, events);
      if (att.status !== 'in_progress') return { ...attemptView(att), late };
      const useBody = inTime && version >= att.version && body.responses !== undefined;
      db.run('UPDATE attempts SET events_json = ?, version = ? WHERE id = ?', JSON.stringify(events), useBody ? version : att.version, att.id);
      const result = finalize({ ...att, events }, useBody ? body.responses : att.responses, useBody ? body.times ?? {} : att.times, inTime ? 'submitted' : 'auto_submitted');
      if (inTime) saveFlaggedToNotebook(att, body.flagged);
      audit(user, 'attempt_submit', `bài làm #${att.id}${inTime ? '' : ' (quá giờ, chốt bằng bản lưu)'}`, ip);
      return { ...attemptView(result), late };
    });
  });

  /**
   * Đánh giá quyền tải đề PDF sạch cho một bài làm (bắt buộc kiểm tra tại backend).
   * - Kiểm tra sở hữu, trường học, trạng thái hoàn thành, chính sách công bố của giáo viên (với bài trên lớp)
   *   và tính toàn vẹn của snapshot đề thi.
   */
  function evaluateAttemptPdfAccess(att, user, vis, { loadQuestions = false } = {}) {
    if (!att || att.student_id !== user.id || att.school_id !== user.school_id) {
      return { allowed: false, status: 404, reason: 'Không tìm thấy bài làm.' };
    }
    if (att.status === 'in_progress' || att.status === 'cancelled' || att.status === 'void') {
      return { allowed: false, status: 403, reason: 'Bài làm chưa hoàn thành hoặc không hợp lệ để tải đề.' };
    }
    const layout = Array.isArray(att.layout) ? att.layout : [];
    if (!layout.length) {
      return { allowed: false, status: 422, reason: 'Bài làm không có dữ liệu câu hỏi để xuất PDF.' };
    }
    if (att.kind === 'assignment' || att.assignment_id != null) {
      const asg = db.get('SELECT id, class_id, exam_id, duration_min, show_result, close_at FROM assignments WHERE id = ? AND school_id = ?', att.assignment_id, user.school_id);
      if (!asg) return { allowed: false, status: 404, reason: 'Không tìm thấy bài giao tương ứng.' };
      if (!vis.answersVisible) {
        return { allowed: false, status: 403, reason: 'Đề kiểm tra này chưa được phép tải xuống cho đến khi công bố đáp án.' };
      }
      if (!loadQuestions) return { allowed: true };
      const exam = db.get('SELECT id, snapshot_json, duration_min FROM exams WHERE id = ?', asg.exam_id);
      const snap = exam?.snapshot;
      if (!snap || !layout.every((it) => snap[it.qid])) {
        return { allowed: false, status: 422, reason: 'Dữ liệu snapshot đề thi không đầy đủ để tái tạo chính xác bản PDF.' };
      }
      return { allowed: true, qmap: snap, durationMin: asg.duration_min || exam.duration_min || 45 };
    }
    // Bài tự luyện / Luyện đề
    if (!loadQuestions) {
      if (att.snapshot_json || att.exam_id != null) return { allowed: true };
      return { allowed: layout.length > 0 };
    }
    let snap = att.snapshot || null;
    let durationMin = null;
    if (!snap && att.exam_id) {
      const ex = db.get('SELECT snapshot_json, duration_min FROM exams WHERE id = ? AND school_id = ?', att.exam_id, user.school_id);
      if (ex?.snapshot && layout.every((it) => ex.snapshot[it.qid])) {
        snap = Object.fromEntries(layout.map((it) => [it.qid, ex.snapshot[it.qid]]));
      }
      durationMin = ex?.duration_min ?? null;
    } else if (att.exam_id) {
      const ex = db.get('SELECT duration_min FROM exams WHERE id = ?', att.exam_id);
      durationMin = ex?.duration_min ?? null;
    }
    if (!snap) {
      const ids = layout.map((it) => it.qid);
      const fallback = questionsMap(att.school_id, ids);
      if (ids.every((id) => fallback[id])) {
        snap = fallback;
      }
    }
    if (!snap || !layout.every((it) => snap[it.qid])) {
      return { allowed: false, status: 422, reason: 'Không đủ dữ liệu câu hỏi gốc để tái tạo chính xác đề PDF.' };
    }
    if (!durationMin) {
      durationMin = computeAttemptDurationMin(att) || (att.deadline_at && att.started_at ? Math.max(5, Math.round((att.deadline_at - att.started_at) / 60000)) : 45);
    }
    return { allowed: true, qmap: snap, durationMin };
  }

  /** Xóa hoàn toàn đáp án & lời giải khỏi bản sao câu hỏi trước khi đưa vào PDF sạch của học sinh. */
  function stripSecretsFromQuestions(qmap, layout) {
    const clean = {};
    for (const it of layout) {
      const q = qmap[it.qid];
      if (!q) continue;
      clean[it.qid] = {
        id: q.id,
        type: q.type,
        stem: q.stem,
        options: Array.isArray(q.options) ? q.options : [],
        topic: q.topic ?? null,
        level: q.level ?? 2,
      };
    }
    return clean;
  }

  route('GET', '/api/attempts/:id/pdf', ['student'], async ({ user, params, ip }) => {
    const att = finalizeIfExpired(ownAttempt(user, params.id));
    const vis = visibilityFor(att);
    const access = evaluateAttemptPdfAccess(att, user, vis, { loadQuestions: true });
    if (!access.allowed) {
      fail(access.status || 403, access.reason || 'Em không có quyền tải đề PDF này.');
    }
    const school = db.get('SELECT name FROM schools WHERE id = ?', user.school_id);
    const cleanQmap = stripSecretsFromQuestions(access.qmap, att.layout);
    const vCode = att.variant_code ? String(att.variant_code) : null;
    const buf = await examToPdf(
      {
        title: att.title || 'ĐỀ LUYỆN TẬP',
        school: school?.name || 'SMARTEXAM',
        durationMin: access.durationMin || 45,
      },
      [{ code: vCode, layout: att.layout }],
      cleanQmap,
      {
        withSolutions: false,
        includeAnswerKey: false,
        imageResolver: ctx.imageResolver ? ctx.imageResolver(user.school_id) : undefined,
        footerLabel: 'SmartExam',
      },
    );
    audit(user, 'attempt_export_pdf', `bài làm #${att.id}`, ip, { target: `attempt:${att.id}` });
    const safe = String(att.title || 'de-thi')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .replace(/[^\w-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60);
    return {
      __file: {
        name: `${safe || 'de-thi'}${vCode ? `-ma-${vCode}` : ''}.pdf`,
        type: 'application/pdf',
        data: buf,
      },
    };
  });

  route('GET', '/api/attempts/:id/result', ['student'], ({ user, params }) => {
    const att = finalizeIfExpired(ownAttempt(user, params.id));
    if (att.status === 'in_progress') fail(403, 'Em chưa nộp bài này.');
    const view = attemptView(att);
    const vis = visibilityFor(att);
    const asg = att.assignment_id
      ? db.get(
          `SELECT a.id, a.exam_id, a.lifecycle, a.open_at, a.close_at, a.duration_min, a.max_attempts, c.name class_name
           FROM assignments a LEFT JOIN classes c ON c.id = a.class_id
           WHERE a.id = ?`,
          att.assignment_id,
        )
      : null;
    const linkedExamId = att.exam_id ?? asg?.exam_id ?? null;
    const examRow = linkedExamId ? db.get('SELECT duration_min FROM exams WHERE id = ?', linkedExamId) : null;

    // Chỉ so sánh các lần làm cùng một đề (cùng exam_id hoặc cùng assignment_id) — không so sánh đề khác nhau
    let prev = null;
    let attemptNumber = 1;
    let totalAttempts = 1;
    if (view.result && view.scoreVisible !== false && (linkedExamId != null || att.assignment_id != null)) {
      const sameRows = linkedExamId != null
        ? db.all(
            `SELECT a.id, a.score10, a.submitted_at, a.started_at
             FROM attempts a
             LEFT JOIN assignments s ON s.id = a.assignment_id
             WHERE a.student_id = ? AND a.status != 'in_progress' AND a.score10 IS NOT NULL
               AND (a.exam_id = ? OR s.exam_id = ?)
             ORDER BY COALESCE(a.submitted_at, a.started_at) ASC, a.id ASC`,
            user.id,
            linkedExamId,
            linkedExamId,
          )
        : db.all(
            `SELECT id, score10, submitted_at, started_at
             FROM attempts
             WHERE student_id = ? AND status != 'in_progress' AND score10 IS NOT NULL AND assignment_id = ?
             ORDER BY COALESCE(submitted_at, started_at) ASC, id ASC`,
            user.id,
            att.assignment_id,
          );
      const visibleComparable = sameRows.filter((row) => {
        if (row.id === att.id) return true;
        const rowAtt = getAttempt(row.id);
        return rowAtt ? visibilityFor(rowAtt).scoreVisible : false;
      });
      totalAttempts = Math.max(1, visibleComparable.length);
      const myIdx = visibleComparable.findIndex((x) => x.id === att.id);
      if (myIdx >= 0) {
        attemptNumber = myIdx + 1;
        if (myIdx > 0) prev = visibleComparable[myIdx - 1];
      }
    }

    const retryAssignment = asg?.lifecycle === 'published' && asg.max_attempts > att.attempt_no &&
      now() >= asg.open_at && now() <= asg.close_at &&
      db.get('SELECT id FROM assignment_latest_attempts WHERE assignment_id = ? AND student_id = ?', asg.id, user.id)?.id === att.id
      ? { id: asg.id, nextAttempt: att.attempt_no + 1, maxAttempts: asg.max_attempts }
      : null;
    const category = classifyAttempt(att);
    const pdfAccess = evaluateAttemptPdfAccess(att, user, vis, { loadQuestions: false });
    const canRetake = !hasLockedPracticeQuestions(user, att.layout) && (att.kind === 'practice' || (att.kind === 'assignment' && vis.answersVisible));
    const canAppeal = Boolean(
      att.kind === 'assignment' &&
      vis.answersVisible &&
      asg &&
      now() <= Math.max(asg.close_at || 0, att.submitted_at ?? 0) + 14 * 86400000,
    );
    const appeals = db
      .all('SELECT id, qid, reason, status, note, created_at, resolved_at FROM score_appeals WHERE attempt_id = ? AND student_id = ? ORDER BY id DESC', att.id, user.id)
      .map((a) => ({
        id: a.id,
        qid: a.qid,
        reason: a.reason,
        status: a.status,
        note: a.note,
        createdAt: a.created_at,
        resolvedAt: a.resolved_at,
      }));
    const target = db.get('SELECT target_score FROM users WHERE id = ?', user.id)?.target_score ?? null;
    const durationMin = computeAttemptDurationMin({
      ...att,
      duration_min: asg?.duration_min ?? examRow?.duration_min ?? null,
    });

    return {
      ...view,
      category,
      categoryLabel: HISTORY_CATEGORY_LABEL[category] || 'Luyện tập',
      className: asg?.class_name ?? null,
      durationMin,
      variantCode: att.variant_code ?? null,
      attemptNumber,
      totalAttempts,
      retryAssignment,
      canDownloadPdf: pdfAccess.allowed,
      canRetake,
      canAppeal,
      appeals,
      previous: prev ? { id: prev.id, score10: prev.score10, at: prev.submitted_at ?? prev.started_at } : null,
      targetScore: target,
    };
  });

  route('POST', '/api/attempts/:id/retake', ['student'], ({ user, params, ip }) => {
    const old = ownAttempt(user, params.id);
    if (old.kind === 'assignment' && (old.status === 'in_progress' || !visibilityFor(old).answersVisible)) {
      fail(403, 'Chưa thể làm lại khi bài kiểm tra chưa công bố đáp án.');
    }
    assertPracticeUnlocked(user, old.layout);
    const t = now();
    const rawItems = Array.isArray(old.layout) ? old.layout : (old.layout?.items || []);
    if (!rawItems.length) fail(400, 'Bài thi không có câu hỏi để làm lại.');
    const items = rawItems.map((x) => ({ qid: x.qid, type: x.type, fixedOptions: x.fixedOptions }));
    const layout = makeVariant(items, `retake-${user.id}-${old.id}-${t}`);
    const asg = old.assignment_id ? db.get('SELECT exam_id, duration_min FROM assignments WHERE id = ?', old.assignment_id) : null;
    const linkedExamId = old.exam_id ?? asg?.exam_id ?? null;
    const nextMode = old.mode === 'mock' ? 'mock' : linkedExamId != null ? 'practice' : old.mode ?? null;
    const dur = asg?.duration_min || (old.deadline_at && old.started_at ? Math.max(10, Math.round((old.deadline_at - old.started_at) / 60000)) : 45);
    const snap = attemptQuestions(old);
    const snapJson = snap ? JSON.stringify(Object.fromEntries(items.map((x) => [x.qid, snap[x.qid]]).filter(([, v]) => Boolean(v)))) : null;
    const r = db.run(
      'INSERT INTO attempts (school_id, student_id, kind, title, layout_json, started_at, deadline_at, mode, exam_id, snapshot_json) VALUES (?,?,?,?,?,?,?,?,?,?)',
      user.school_id,
      user.id,
      'practice',
      `Làm lại: ${String(old.title || 'Bài luyện').replace(/^Làm lại:\s*/, '')}`,
      JSON.stringify(layout),
      t,
      t + dur * 60000,
      nextMode,
      linkedExamId,
      snapJson,
    );
    audit(user, 'attempt_retake', `Làm lại bài #${old.id}: ${old.title}`, ip);
    return attemptView(getAttempt(Number(r.lastInsertRowid)));
  });

  // ---- khiếu nại điểm (học sinh) ----
  const APPEAL_DAYS = 14;
  route('POST', '/api/attempts/:id/appeals', ['student'], ({ user, params, body, ip }) => {
    const att = ownAttempt(user, params.id);
    if (att.kind !== 'assignment' || att.status === 'in_progress') fail(400, 'Chỉ khiếu nại được bài đã nộp.');
    if (!visibilityFor(att).answersVisible) fail(403, 'Em chưa xem được đáp án bài này nên chưa khiếu nại được.');
    const asg = db.get('SELECT close_at FROM assignments WHERE id = ?', att.assignment_id);
    if (now() > Math.max(asg.close_at, att.submitted_at ?? 0) + APPEAL_DAYS * 86400000) fail(400, `Đã quá ${APPEAL_DAYS} ngày kể từ khi có kết quả.`);
    const reason = String(body.reason ?? '').trim();
    if (reason.length < 10) fail(400, 'Hãy nêu lý do cụ thể (ít nhất 10 ký tự).');
    const qid = body.qid === undefined || body.qid === null ? null : Number(body.qid);
    if (qid !== null && !att.layout.some((x) => x.qid === qid)) fail(400, 'Câu này không có trong bài của em.');
    const open = db.all("SELECT qid FROM score_appeals WHERE attempt_id = ? AND status = 'open'", att.id);
    if (open.some((x) => x.qid === qid)) fail(409, 'Em đã gửi khiếu nại cho câu này, đang chờ giáo viên.');
    if (open.length >= 5) fail(429, 'Em đang có quá nhiều khiếu nại chưa được xử lý.');
    const id = Number(db.run('INSERT INTO score_appeals (school_id, attempt_id, student_id, qid, reason, created_at) VALUES (?,?,?,?,?,?)', user.school_id, att.id, user.id, qid, reason.slice(0, 1000), now()).lastInsertRowid);
    audit(user, 'appeal_create', `bài làm #${att.id}${qid ? ` câu #${qid}` : ''}`, ip, { target: `appeal:${id}`, reason });
    return { id };
  });

  route('GET', '/api/student/appeals', ['student'], ({ user }) => ({
    appeals: db
      .all('SELECT a.id, a.attempt_id, a.qid, a.reason, a.status, a.note, a.created_at, a.resolved_at, s.title FROM score_appeals a JOIN attempts s ON s.id = a.attempt_id WHERE a.student_id = ? ORDER BY a.id DESC', user.id)
      .map((a) => ({ id: a.id, attemptId: a.attempt_id, qid: a.qid, title: a.title, reason: a.reason, status: a.status, note: a.note, createdAt: a.created_at, resolvedAt: a.resolved_at })),
  }));

  // ---- ôn giãn cách & SỔ TAY LỖI SAI ----
  route('GET', '/api/student/review/due', ['student'], ({ user }) => {
    const t = now();
    const locked = lockedAnswerData(user.id);
    let rows = db.all('SELECT r.qid, r.box, r.due_day, r.lapses, q.topic, q.level FROM review_items r JOIN questions q ON q.id = r.qid WHERE r.student_id = ? AND r.due_day <= ? ORDER BY r.due_day, r.qid', user.id, dayKey(t));
    let totalRows = db.all('SELECT qid FROM review_items WHERE student_id = ?', user.id);
    if (locked.questionIds.size) {
      rows = rows.filter((r) => !locked.questionIds.has(r.qid));
      totalRows = totalRows.filter((r) => !locked.questionIds.has(r.qid));
    }
    return {
      today: dayKey(t),
      count: rows.length,
      total: totalRows.length,
      items: rows.map((r) => ({ qid: r.qid, topic: r.topic, level: r.level, box: r.box + 1, boxes: 5, dueDay: r.due_day, overdueDays: overdueDays({ due_day: r.due_day }, t), lapses: r.lapses })),
    };
  });

  route('GET', '/api/student/mistakes', ['student'], ({ user }) => {
    const t = now();
    const today = dayKey(t);
    const locked = lockedAnswerData(user.id);
    let wrongRaw = db.all(
      `SELECT qid, error_type, attempt_id, at
       FROM evidence
       WHERE student_id = ? AND correct = 0
       ORDER BY at DESC`,
      user.id,
    );
    if (locked.attemptIds.size || locked.questionIds.size) {
      wrongRaw = wrongRaw.filter((w) => (w.attempt_id == null || !locked.attemptIds.has(w.attempt_id)) && !locked.questionIds.has(w.qid));
    }
    const wrongByQ = {};
    for (const w of wrongRaw) {
      if (!wrongByQ[w.qid]) {
        wrongByQ[w.qid] = { qid: w.qid, error_type: w.error_type, wrong_count: 1, last_wrong_at: w.at };
      } else {
        wrongByQ[w.qid].wrong_count++;
        if (w.at > wrongByQ[w.qid].last_wrong_at) {
          wrongByQ[w.qid].last_wrong_at = w.at;
          if (w.error_type) wrongByQ[w.qid].error_type = w.error_type;
        }
      }
    }
    const wrongEv = Object.values(wrongByQ).sort((a, b) => b.last_wrong_at - a.last_wrong_at);

    let revRows = db.all('SELECT qid, box, due_day, lapses FROM review_items WHERE student_id = ?', user.id);
    let noteRows = db.all('SELECT qid, note, tag, updated_at FROM student_notes WHERE student_id = ?', user.id);
    if (locked.questionIds.size) {
      revRows = revRows.filter((r) => !locked.questionIds.has(r.qid));
      noteRows = noteRows.filter((n) => !locked.questionIds.has(n.qid));
    }

    const revByQ = Object.fromEntries(revRows.map((r) => [r.qid, r]));
    const noteByQ = Object.fromEntries(noteRows.map((n) => [n.qid, n]));

    const allQids = [...new Set([...wrongEv.map((w) => w.qid), ...revRows.map((r) => r.qid), ...noteRows.map((n) => n.qid)])];
    const qmap = questionsMap(user.school_id, allQids);

    const errorBreakdown = {};
    for (const w of wrongEv) {
      const et = w.error_type || 'concept';
      errorBreakdown[et] = (errorBreakdown[et] ?? 0) + Number(w.wrong_count || 1);
    }

    const mistakes = allQids
      .map((qid) => {
        const q = qmap[qid];
        if (!q) return null;
        const w = wrongByQ[qid];
        const r = revByQ[qid];
        const n = noteByQ[qid];
        const flaggedOnly = !w && !r;
        const errCode = flaggedOnly ? 'flagged' : w?.error_type || 'concept';
        const errInfo = flaggedOnly
          ? { name: 'Đã đánh dấu', hint: 'Em đã đánh dấu câu này để xem lại.', action: 'Đọc lại lời giải và tự làm lại một lần.' }
          : ERROR_TYPES[errCode] || {
              name: 'Nhầm bản chất / Công thức',
              hint: 'Cần xem lại định nghĩa và điều kiện áp dụng công thức.',
              action: 'Ghi chú lại công thức trọng tâm và làm 3 câu tương tự.',
            };
        const dueDay = r?.due_day || today;
        const isDueNow = dueDay <= today;
        return {
          qid: q.id,
          type: q.type,
          stem: q.stem,
          options: q.options ?? [],
          answer: q.answer,
          explanation: q.explanation,
          topic: q.topic,
          topicName: TOPIC_BY_CODE[q.topic]?.name || q.topic || 'Chuyên đề Toán',
          grade: TOPIC_BY_CODE[q.topic]?.grade || 12,
          level: q.level,
          wrongCount: flaggedOnly ? 0 : Number(w?.wrong_count || (r ? Math.max(1, r.lapses) : 1)),
          lastWrongAt: w?.last_wrong_at || t,
          errorType: errCode,
          errorName: errInfo.name,
          errorHint: errInfo.hint,
          errorAction: errInfo.action,
          box: r ? r.box + 1 : 1,
          dueDay,
          isDue: isDueNow,
          note: n?.note || '',
          tag: n?.tag || (isDueNow ? 'important' : 'formula_trap'),
          noteUpdatedAt: n?.updated_at || null,
        };
      })
      .filter(Boolean);

    const topicMistakeCounts = {};
    for (const m of mistakes) topicMistakeCounts[m.topic] = (topicMistakeCounts[m.topic] ?? 0) + m.wrongCount;
    const topWeakTopics = Object.entries(topicMistakeCounts)
      .map(([code, count]) => ({ topic: code, name: TOPIC_BY_CODE[code]?.name || code, wrongCount: count }))
      .sort((a, b) => b.wrongCount - a.wrongCount);

    return {
      mistakes,
      totalMistakes: mistakes.length,
      dueCount: mistakes.filter((m) => m.isDue).length,
      notedCount: mistakes.filter((m) => m.note.trim().length > 0).length,
      errorBreakdown,
      topWeakTopics,
    };
  });

  route('POST', '/api/student/mistakes/note', ['student'], ({ user, body }) => {
    const qid = posInt(body.qid);
    if (!qid) fail(400, 'Thiếu mã câu hỏi.');
    const q = db.get('SELECT id, status FROM questions WHERE id = ? AND school_id = ?', qid, user.school_id);
    if (!q) fail(404, 'Không tìm thấy câu hỏi.');
    if (q.status !== 'approved') {
      const seen = db.get('SELECT 1 ok FROM evidence WHERE student_id = ? AND qid = ? LIMIT 1', user.id, qid)
        || db.get('SELECT 1 ok FROM review_items WHERE student_id = ? AND qid = ? LIMIT 1', user.id, qid);
      if (!seen) fail(404, 'Không tìm thấy câu hỏi.');
    }
    const note = String(body.note ?? '').trim().slice(0, 1000);
    const validTags = ['important', 'formula_trap', 'careless', 'mastered'];
    const tag = validTags.includes(body.tag) ? body.tag : 'important';
    const updatedAt = now();
    db.run(
      `INSERT INTO student_notes (student_id, qid, school_id, note, tag, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(student_id, qid) DO UPDATE SET note = excluded.note, tag = excluded.tag, updated_at = excluded.updated_at`,
      user.id, qid, user.school_id, note, tag, updatedAt,
    );
    return { ok: true, qid, note, tag, updatedAt };
  });

  route('POST', '/api/student/mistakes/practice', ['student'], ({ user, body, ip }) => {
    const requestedIds = Array.isArray(body.qids) ? body.qids.map(Number).filter(Boolean) : [];
    const topic = body.topic ? String(body.topic) : null;
    const count = Math.min(20, Math.max(1, Number(body.count) || 10));
    const locked = lockedAnswerData(user.id);

    let pool = db.all("SELECT id, type, topic, level, status FROM questions WHERE school_id = ? AND status = 'approved' AND (scope IS NULL OR scope != 'private')", user.school_id);
    if (locked.questionIds.size) pool = pool.filter((q) => !locked.questionIds.has(q.id));
    let picked = [];
    if (requestedIds.length > 0) {
      const idSet = new Set(requestedIds.filter((id) => !locked.questionIds.has(id)));
      picked = pool.filter((q) => idSet.has(q.id)).slice(0, count);
    } else {
      const wrongRows = db.all('SELECT DISTINCT qid, attempt_id FROM evidence WHERE student_id = ? AND correct = 0', user.id);
      const wrongQids = new Set(wrongRows.filter((r) => r.attempt_id == null || !locked.attemptIds.has(r.attempt_id)).map((r) => r.qid));
      const revQids = new Set(db.all('SELECT qid FROM review_items WHERE student_id = ?', user.id).map((r) => r.qid).filter((id) => !locked.questionIds.has(id)));
      let candidates = pool.filter((q) => wrongQids.has(q.id) || revQids.has(q.id));
      if (topic && topic !== 'all') candidates = candidates.filter((q) => q.topic === topic);
      if (!candidates.length) candidates = topic && topic !== 'all' ? pool.filter((q) => q.topic === topic) : pool;
      picked = candidates.slice(0, count);
    }

    if (!picked.length) fail(400, 'Chưa có câu hỏi phù hợp để tạo đề ôn lỗi sai.');
    const t = now();
    const layout = makeVariant(picked.map((q) => ({ qid: q.id, type: q.type, fixedOptions: imageOptions(q) })), `mistake-${user.id}-${t}`);
    const title = body.title ? String(body.title).slice(0, 120) : `Đề Quét Sạch Lỗi Sai Cá Nhân (${picked.length} câu)`;
    const r = db.run(
      'INSERT INTO attempts (school_id, student_id, kind, title, layout_json, started_at, deadline_at) VALUES (?,?,?,?,?,?,?)',
      user.school_id, user.id, 'practice', title, JSON.stringify(layout), t, t + Math.max(15, picked.length * 3) * 60000,
    );
    audit(user, 'mistake_practice_start', `${picked.length} câu`, ip);
    return attemptView(getAttempt(Number(r.lastInsertRowid)));
  });

  // ---- luyện tập thích ứng ----
  route('POST', '/api/practice/start', ['student'], ({ user, body, ip }) => {
    const mode = body.mode ?? 'weak';
    const count = Math.min(20, Math.max(3, Number(body.count) || 8));
    const locked = lockedAnswerData(user.id);
    let pool = db.all("SELECT id, type, topic, form, level, status FROM questions WHERE school_id = ? AND status = 'approved' AND (scope IS NULL OR scope != 'private')", user.school_id);
    if (locked.questionIds.size) pool = pool.filter((q) => !locked.questionIds.has(q.id));
    const mastery = studentMastery(user.id);
    const hist = {};
    for (const e of db.all('SELECT qid, correct, attempt_id, at FROM evidence WHERE student_id = ? ORDER BY at', user.id)) {
      if (e.attempt_id != null && locked.attemptIds.has(e.attempt_id)) continue;
      hist[e.qid] = { lastCorrect: !!e.correct, lastAt: e.at };
    }
    const dueRows = db.all('SELECT qid FROM review_items WHERE student_id = ? AND due_day <= ?', user.id, dayKey(now()));
    const due = new Set(dueRows.map((r) => r.qid).filter((id) => !locked.questionIds.has(id)));
    let topics;
    let forms = (Array.isArray(body.forms) ? body.forms : body.form ? [body.form] : []).filter((f) => FORM_BY_CODE[f]);
    let title;
    if (mode === 'speed_drill') {
      const mcqs = pool.filter((q) => q.type === 'mcq');
      const candidates = mcqs.length >= count ? mcqs : pool;
      topics = [...new Set(candidates.map((q) => q.topic))];
      title = `Luyện phản xạ tốc độ 15 phút (${count} câu)`;
    } else if (mode === 'review') {
      if (!due.size) fail(400, 'Chưa có câu nào đến hạn ôn. Quay lại sau nhé.');
      const dueQs = pool.filter((q) => due.has(q.id));
      topics = [...new Set(dueQs.map((q) => q.topic))];
      title = 'Ôn lại câu từng sai';
    } else if (mode === 'form') {
      if (!forms.length) fail(400, 'Chọn ít nhất một dạng bài.');
      topics = [...new Set(forms.map((f) => FORM_BY_CODE[f].topic))];
      title = forms.length === 1 ? `Luyện dạng: ${formName(forms[0])}` : `Luyện ${forms.length} dạng bài`;
    } else if (mode === 'topic') {
      topics = (Array.isArray(body.topics) ? body.topics : []).filter((t) => TOPIC_BY_CODE[t]);
      if (!topics.length) fail(400, 'Chọn ít nhất một chuyên đề.');
      title = topics.length === 1 ? `Luyện: ${TOPIC_BY_CODE[topics[0]].name}` : `Luyện ${topics.length} chuyên đề`;
    } else {
      const recs = recommend(mastery, {}, 2);
      topics = recs.map((r) => r.topic);
      if (!topics.length) {
        const firstCid = studentClassIds(user.id)[0] ?? user.class_id;
        const grade = firstCid ? db.get('SELECT grade FROM classes WHERE id = ?', firstCid)?.grade ?? 12 : 12;
        const cnt = {};
        for (const q of pool) if (TOPIC_BY_CODE[q.topic]?.grade === grade) cnt[q.topic] = (cnt[q.topic] ?? 0) + 1;
        topics = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => k);
      }
      title = 'Luyện chuyên đề cần cải thiện';
    }
    if (mode === 'mock') {
      const g = generateExam(pool, { ...OFFICIAL_BLUEPRINT, seed: `mock-${user.id}-${now()}` });
      const need = OFFICIAL_BLUEPRINT.counts;
      const got = { mcq: 0, tf: 0, short: 0 };
      for (const it of g.items) got[it.type]++;
      if (got.mcq < need.mcq || got.tf < need.tf || got.short < need.short) {
        fail(400, `Ngân hàng chưa đủ câu đã duyệt để ghép đề thi thử (cần ${need.mcq} trắc nghiệm, ${need.tf} đúng/sai, ${need.short} trả lời ngắn). Báo giáo viên bổ sung.`);
      }
      const byId = Object.fromEntries(pool.map((q) => [q.id, q]));
      const mockLayout = makeVariant(g.items.map((it) => ({ qid: it.qid, type: it.type, fixedOptions: imageOptions(byId[it.qid] ?? it) })), `mock-${user.id}-${now()}`);
      const mr = db.run(
        "INSERT INTO attempts (school_id, student_id, kind, title, layout_json, started_at, deadline_at, mode) VALUES (?,?,?,?,?,?,?,'mock')",
        user.school_id, user.id, 'practice', 'Thi thử tốt nghiệp THPT (mô phỏng)', JSON.stringify(mockLayout), now(), now() + OFFICIAL_BLUEPRINT.durationMin * 60000,
      );
      audit(user, 'practice_start', 'mock: thi thử THPT', ip);
      return attemptView(getAttempt(Number(mr.lastInsertRowid)));
    }
    let picked = selectPractice({ pool, topics, forms, mastery, history: hist, due, count, seed: `${user.id}-${now()}`, now: now() });
    if (mode === 'speed_drill') {
      const mcqs = pool.filter((q) => q.type === 'mcq');
      picked = shuffleArray(mcqs.length >= count ? mcqs : pool).slice(0, count);
    } else if (mode === 'review') {
      picked = pool.filter((q) => due.has(q.id)).slice(0, count);
    }
    if (!picked.length) fail(400, 'Ngân hàng chưa có câu đã duyệt cho chuyên đề này. Báo giáo viên bổ sung.');
    const layout = makeVariant(picked.map((q) => ({ qid: q.id, type: q.type, fixedOptions: imageOptions(q) })), `p-${user.id}-${now()}`);
    const deadline = mode === 'speed_drill' ? now() + 15 * 60000 : null;
    const r = db.run(
      'INSERT INTO attempts (school_id, student_id, kind, title, layout_json, started_at, deadline_at, mode) VALUES (?,?,?,?,?,?,?,?)',
      user.school_id,
      user.id,
      'practice',
      title,
      JSON.stringify(layout),
      now(),
      deadline,
      mode,
    );
    audit(user, 'practice_start', `${mode}: ${forms.length ? forms.join(',') : topics.join(',')}`, ip);
    return attemptView(getAttempt(Number(r.lastInsertRowid)));
  });

  // ---- MỤC TIÊU ĐIỂM, DỰ BÁO ĐIỂM & HỒ SƠ HỌC TẬP ----
  function goalPlan(user) {
    const t = now();
    const target = db.get('SELECT target_score FROM users WHERE id = ?', user.id)?.target_score ?? null;

    const rows = db.all(
      "SELECT id FROM attempts WHERE student_id = ? AND status != 'in_progress' AND score10 IS NOT NULL ORDER BY COALESCE(submitted_at, started_at) DESC LIMIT 12",
      user.id,
    );
    const graded = [];
    for (const { id } of rows) {
      const att = getAttempt(id);
      if (!att || !visibilityFor(att).scoreVisible) continue;
      const n = Array.isArray(att.layout) ? att.layout.length : 0;
      if (n < 10) continue;
      const resp = att.responses ?? {};
      const answered = att.layout.filter((it) => {
        const v = resp[it.qid];
        return v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && v.every((x) => x === null || x === undefined));
      }).length;
      if (answered < n / 2) continue;
      graded.push({ score: Number(att.score10), at: att.submitted_at ?? att.started_at, layout: att.layout });
      if (graded.length >= 6) break;
    }
    let forecast = null;
    if (graded.length >= 2) {
      let ws = 0, s = 0;
      graded.forEach((g, i) => { const w = Math.pow(0.8, i); ws += w; s += w * g.score; });
      const mean = s / ws;
      const sd = Math.sqrt(graded.reduce((acc, g) => acc + (g.score - mean) ** 2, 0) / graded.length);
      const spread = Math.max(0.5, Math.min(1.5, sd));
      const round = (x) => Math.round(Math.max(0, Math.min(10, x)) * 4) / 4;
      forecast = { score: round(mean), low: round(mean - spread), high: round(mean + spread), basis: graded.length };
    }

    const share = {};
    let total = 0;
    for (const g of graded) for (const it of g.layout) {
      const q = db.get('SELECT topic FROM questions WHERE id = ?', it.qid);
      if (q?.topic) { share[q.topic] = (share[q.topic] ?? 0) + 1; total++; }
    }
    if (!total) {
      const g12 = TOPICS.filter((x) => x.grade === 12);
      for (const x of g12) share[x.code] = 1;
      total = g12.length;
    }
    const mastery = studentMastery(user.id);
    const gainTopics = Object.values(mastery)
      .filter((m) => m.value < 0.75 && share[m.topic])
      .map((m) => {
        const sh = share[m.topic] / total;
        return { topic: m.topic, name: m.name, mastery: m.value, share: Math.round(sh * 1000) / 1000, gain: Math.round(sh * 10 * (0.85 - m.value) * 100) / 100 };
      })
      .filter((x) => x.gain > 0.05)
      .sort((x, y) => y.gain - x.gain)
      .slice(0, 3);

    const locked = lockedAnswerData(user.id);
    const dueRows = db.all('SELECT qid FROM review_items WHERE student_id = ? AND due_day <= ?', user.id, dayKey(t));
    const dueCount = locked.questionIds.size ? dueRows.filter((r) => !locked.questionIds.has(r.qid)).length : dueRows.length;
    const today = db.get('SELECT questions FROM activity WHERE student_id = ? AND day = ?', user.id, dayKey(t))?.questions ?? 0;
    const dailyGoal = 10;
    const week = [];
    for (let i = 6; i >= 0; i--) {
      const day = dayKey(t - i * 86400000);
      week.push({ day, questions: db.get('SELECT questions FROM activity WHERE student_id = ? AND day = ?', user.id, day)?.questions ?? 0 });
    }
    const plan = [];
    if (dueCount > 0) plan.push({ kind: 'review', label: `Ôn ${dueCount} câu sai đến hạn`, count: Math.min(10, dueCount) });
    if (gainTopics[0]) plan.push({ kind: 'topic', label: `Luyện 8 câu: ${gainTopics[0].name}`, topic: gainTopics[0].topic, count: 8 });
    plan.push({ kind: 'daily', label: `Làm đủ ${dailyGoal} câu hôm nay`, done: today >= dailyGoal, progress: Math.min(today, dailyGoal), goal: dailyGoal });

    return { target, forecast, gainTopics, plan, week, dailyGoal };
  }
  ctx.goalPlan = goalPlan;

  route('GET', '/api/student/goal', ['student'], ({ user }) => goalPlan(user));

  // ---- Lịch sử bài làm có phân loại, tìm kiếm tiếng Việt, lọc thời gian, sắp xếp & phân trang phía server ----
  route('GET', '/api/student/history', ['student'], ({ user, query }) => {
    sweepExpired('AND student_id = ?', user.id);
    const t = now();
    const rows = db.all(
      `SELECT a.id, a.school_id, a.student_id, a.kind, a.mode, a.title, a.status, a.score10,
              a.started_at, a.submitted_at, a.deadline_at, a.assignment_id, a.exam_id,
              a.variant_code, a.layout_json, a.times_json, a.snapshot_json,
              s.show_result, s.close_at, s.max_attempts, s.shared_exam_id, s.duration_min as asg_duration_min,
              e.duration_min as exam_duration_min,
              c.name class_name
       FROM attempts a
       LEFT JOIN assignments s ON s.id = a.assignment_id
       LEFT JOIN classes c ON c.id = s.class_id
       LEFT JOIN exams e ON e.id = COALESCE(a.exam_id, s.exam_id)
       WHERE a.student_id = ? AND a.status != 'in_progress'
       ORDER BY COALESCE(a.submitted_at, a.started_at) DESC, a.id DESC`,
      user.id,
    );

    const counts = { all: 0, topic: 0, exam: 0, class: 0 };
    const normalized = rows.map((row) => {
      let layoutLen = 0;
      if (Array.isArray(row.layout)) {
        layoutLen = row.layout.length;
      } else if (typeof row.layout_json === 'string' && row.layout_json) {
        try {
          const parsed = JSON.parse(row.layout_json);
          layoutLen = Array.isArray(parsed) ? parsed.length : 0;
        } catch {}
      }
      const isAssignment = row.kind === 'assignment' || row.assignment_id != null;
      const closed = !row.close_at || t > assignmentReleaseAt(row);
      const policy = row.show_result || 'score_only_until_close';
      const scoreVisible = !isAssignment || policy === 'after_submit' || policy === 'score_only_until_close' || closed;
      const answersVisible = !isAssignment || policy === 'after_submit' || closed;

      const category = classifyAttempt(row);
      counts.all++;
      if (category === 'topic' || category === 'exam' || category === 'class') {
        counts[category]++;
      }

      const { scoreState, score10 } = resolveScoreState(row, scoreVisible);
      const canDownloadPdf =
        layoutLen > 0 &&
        row.status !== 'cancelled' &&
        row.status !== 'void' &&
        (!isAssignment || answersVisible);
      const canRetake = !isAssignment || answersVisible;
      const durationMin = computeAttemptDurationMin({
        started_at: row.started_at,
        submitted_at: row.submitted_at,
        times_json: row.times_json,
        duration_min: row.asg_duration_min ?? row.exam_duration_min ?? null,
      });

      return {
        id: row.id,
        title: row.title || 'Bài luyện tập',
        category,
        categoryLabel: HISTORY_CATEGORY_LABEL[category] || 'Luyện tập',
        className: row.class_name ?? null,
        at: Number(row.submitted_at ?? row.started_at ?? 0),
        durationMin,
        status: row.status,
        score10,
        scoreState,
        canDownloadPdf,
        canRetake,
        variantCode: row.variant_code ?? null,
        questions: layoutLen,
      };
    });

    const categoryFilter = ['all', 'topic', 'exam', 'class'].includes(String(query.category || 'all'))
      ? String(query.category || 'all')
      : 'all';
    const searchQuery = String(query.q || '').trim();
    const timeRange = ['all', '7d', '30d', 'this_month', 'custom'].includes(String(query.range || 'all'))
      ? String(query.range || 'all')
      : 'all';
    const sortBy = ['newest', 'oldest', 'score_desc', 'score_asc'].includes(String(query.sort || 'newest'))
      ? String(query.sort || 'newest')
      : 'newest';

    const filtered = normalized.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (searchQuery && !matchesHistorySearch([item.title, item.categoryLabel, item.className], searchQuery)) {
        return false;
      }
      if (!matchesTimeRange(item.at, timeRange, { from: query.from, to: query.to, nowMs: t })) {
        return false;
      }
      return true;
    });

    const sorted = sortHistoryItems(filtered, sortBy);
    const paged = paginateHistory(sorted, query.page, query.pageSize ?? 15);
    const appealsOpen = Number(
      db.get("SELECT COUNT(*) c FROM score_appeals WHERE student_id = ? AND status = 'open'", user.id)?.c || 0,
    );

    return {
      ...paged,
      totalAll: normalized.length,
      counts,
      appealsOpen,
    };
  });

  route('GET', '/api/student/profile', ['student'], ({ user }) => {
    const t = now();
    const locked = lockedAnswerData(user.id);
    const rows = db.all(
      `SELECT a.id, a.student_id, a.kind, a.mode, a.title, a.status, a.score10, a.started_at, a.submitted_at, a.assignment_id, a.exam_id, a.layout_json, a.result_json,
              c.name class_name
       FROM attempts a
       LEFT JOIN assignments s ON s.id = a.assignment_id
       LEFT JOIN classes c ON c.id = s.class_id
       WHERE a.student_id = ? AND a.status != 'in_progress'
       ORDER BY COALESCE(a.submitted_at, a.started_at) DESC LIMIT 120`,
      user.id,
    );
    const kindOf = (a) => (a.mode === 'mock' ? 'mock' : a.mode === 'timed' ? 'timed' : a.kind === 'assignment' ? 'assignment' : 'practice');
    const history = rows.map((a) => {
      const vis = visibilityFor(a);
      return {
        id: a.id,
        title: a.title || 'Bài luyện',
        type: kindOf(a),
        className: a.class_name ?? null,
        at: a.submitted_at ?? a.started_at,
        score10: vis.scoreVisible ? a.score10 : null,
        hidden: !vis.scoreVisible,
        answersVisible: vis.answersVisible,
        questions: (a.layout ?? []).length,
      };
    });
    const scores = history.filter((h) => h.score10 !== null && h.questions >= 5).slice(0, 40).reverse().map((h) => ({ id: h.id, at: h.at, score10: h.score10, type: h.type, title: h.title }));
    const recentResults = rows
      .filter((a) => a.result?.items && visibilityFor(a).answersVisible)
      .slice(0, 5)
      .map((a) => {
        const typeOf = Object.fromEntries((a.layout ?? []).map((x) => [x.qid, x.type]));
        return { items: a.result.items.map((x) => ({ type: typeOf[x.qid] ?? 'mcq', blank: x.diagnosis?.kind === 'blank' })) };
      });
    let evidence = db.all('SELECT topic, level, score, correct, error_type, attempt_id, at FROM evidence WHERE student_id = ? AND at > ?', user.id, t - 90 * 86400000);
    if (locked.attemptIds.size) evidence = evidence.filter((e) => e.attempt_id == null || !locked.attemptIds.has(e.attempt_id));
    const activity = db.all('SELECT day, questions, correct FROM activity WHERE student_id = ? AND day >= ?', user.id, dayKey(t - 120 * 86400000));
    const revDueRows = db.all('SELECT qid FROM review_items WHERE student_id = ? AND due_day <= ?', user.id, dayKey(t));
    const reviewDue = locked.questionIds.size ? revDueRows.filter((r) => !locked.questionIds.has(r.qid)).length : revDueRows.length;
    const progress = buildProgress({ evidence, activity, reviewDue, nowMs: t, dayGoal: DAY_GOAL });
    const goal = goalPlan(user);
    const accByTopic = Object.fromEntries(progress.topics.map((x) => [x.topic, x]));
    const topics = TOPICS.map(({ code, grade, strand, name }) => ({
      code,
      grade,
      strand,
      name,
      n: accByTopic[code]?.n ?? 0,
      value: accByTopic[code]?.value ?? null,
      band: accByTopic[code]?.band ?? null,
    }));
    const formMastery = Object.values(studentFormMastery(user.id)).sort((a, b) => a.value - b.value);
    const errCount = {};
    for (const e of evidence) if (e.error_type && !e.correct && e.at >= t - 30 * 86400000) errCount[e.error_type] = (errCount[e.error_type] ?? 0) + 1;
    const errors = Object.entries(errCount).sort((a, b) => b[1] - a[1]).map(([type, n]) => ({ type, label: ERROR_TYPES[type]?.label ?? type, n }));
    const scored = scores.map((x) => x.score10);
    const last10 = scored.slice(-10);
    const appealsOpen = db.get("SELECT COUNT(*) n FROM score_appeals p JOIN attempts a ON a.id = p.attempt_id WHERE a.student_id = ? AND p.status = 'open'", user.id)?.n ?? 0;
    return {
      summary: {
        done: history.length,
        avg10: last10.length ? Math.round((last10.reduce((x, y) => x + y, 0) / last10.length) * 100) / 100 : null,
        best: scored.length ? Math.max(...scored) : null,
        streak: progress.streak,
        weeklyGoal: progress.weeklyGoal,
        totalAnswered: progress.totalAnswered,
        evidenceCount: evidence.length,
        reviewDue,
        appealsOpen,
      },
      target: goal.target,
      forecast: goal.forecast,
      trend: progress.trend,
      scores,
      history: history.slice(0, 60),
      topics,
      formMastery,
      errors,
      insights: buildInsights({ scores, evidence, activity, recentResults, target: goal.target, forecast: goal.forecast?.score ?? null, reviewDue, nowMs: t }),
    };
  });

  route('PUT', '/api/student/goal', ['student'], ({ user, body }) => {
    const v = body?.target === null ? null : Number(body?.target);
    if (v !== null && !(Number.isFinite(v) && v >= 1 && v <= 10)) fail(400, 'Mục tiêu điểm phải từ 1 đến 10.');
    db.run('UPDATE users SET target_score = ? WHERE id = ?', v === null ? null : Math.round(v * 4) / 4, user.id);
    return goalPlan(user);
  });

  // ---- LUYỆN TỨC THÌ (INSTANT PRACTICE) & BẢN ĐỒ TRI THỨC 4 TẦNG ----
  function handleInstantNext({ user, body }) {
    const mode = body.mode ?? 'adaptive';
    const grade = body.grade ? Number(body.grade) : null;
    const topic = body.topic ? String(body.topic) : null;
    const form = body.form && FORM_BY_CODE[body.form] ? String(body.form) : null;
    const level = body.level ? Number(body.level) : null;
    const forceGenerate = Boolean(body.generate);
    const excludeIds = new Set((Array.isArray(body.excludeIds) ? body.excludeIds : []).map(Number));

    const buildGeneratedPayload = (opts = {}) => {
      const genQ = generateParametricQuestion({
        topic: opts.topic ?? (topic && topic !== 'all' ? topic : null),
        form: opts.form ?? form,
        grade: opts.grade ?? grade,
        level: opts.level ?? level,
        seed: body.seed ?? `${user.id}-${now()}-${Math.random()}`,
      });
      const genId = storeGeneratedQuestion(user.id, genQ);
      return {
        question: {
          id: 0,
          genId,
          isGenerated: true,
          type: genQ.type,
          stem: genQ.stem,
          options: genQ.type !== 'short' ? genQ.options : [],
          topic: genQ.topic,
          topicName: genQ.topicName,
          form: genQ.form,
          formName: genQ.formName,
          level: genQ.level,
          grade: genQ.grade,
          strand: genQ.strand,
          hints: genQ.hints,
        },
      };
    };

    if (forceGenerate) {
      return buildGeneratedPayload();
    }

    const locked = lockedAnswerData(user.id);
    const allApproved = db.all(
      "SELECT id, type, topic, form, level, status, stem, options_json, answer_json, explanation, source FROM questions WHERE school_id = ? AND status = 'approved' AND (scope IS NULL OR scope != 'private')",
      user.school_id,
    ).map(toQuestion).filter((q) => !locked.questionIds.has(q.id));

    if (!allApproved.length) {
      return buildGeneratedPayload();
    }

    let pool = allApproved;
    if (grade) pool = pool.filter((q) => TOPIC_BY_CODE[q.topic]?.grade === grade);
    if (topic && topic !== 'all') pool = pool.filter((q) => q.topic === topic);
    if (form) {
      const formMatched = pool.filter((q) => q.form === form);
      if (formMatched.length) pool = formMatched;
    }
    if (level && [1, 2, 3].includes(level)) {
      const lvMatched = pool.filter((q) => q.level === level);
      if (lvMatched.length) pool = lvMatched;
    }

    let candidates = pool.filter((q) => !excludeIds.has(q.id));
    // Nếu ngân hàng cho chuyên đề/dạng bài này đã hết câu chưa làm -> tự động sinh biến thể mới!
    if (!candidates.length && excludeIds.size > 0 && (topic || form || grade)) {
      return buildGeneratedPayload();
    }
    if (!candidates.length) candidates = pool.length ? pool : allApproved;

    if (mode === 'review') {
      const dueIds = new Set(db.all('SELECT qid FROM review_items WHERE student_id = ? AND due_day <= ?', user.id, dayKey(now())).map((r) => r.qid));
      const dueQs = candidates.filter((q) => dueIds.has(q.id));
      if (dueQs.length) candidates = dueQs;
    } else if (mode === 'weak') {
      const fm = studentFormMastery(user.id);
      const weakForms = new Set(Object.values(fm).filter((m) => m.value < 0.6).map((m) => m.form));
      const weakFormQs = candidates.filter((q) => q.form && weakForms.has(q.form));
      if (weakFormQs.length) {
        candidates = weakFormQs;
      } else {
        const mastery = studentMastery(user.id);
        const weakTopics = new Set(Object.values(mastery).filter((m) => m.value < 0.6).map((m) => m.topic));
        const weakQs = candidates.filter((q) => weakTopics.has(q.topic));
        if (weakQs.length) candidates = weakQs;
      }
    }

    if (!candidates.length) candidates = allApproved;
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    if (!chosen) fail(404, 'Không tìm thấy câu hỏi phù hợp với bộ lọc.');

    const topicMeta = TOPIC_BY_CODE[chosen.topic];
    return {
      question: {
        id: chosen.id,
        genId: null,
        isGenerated: false,
        type: chosen.type,
        stem: chosen.stem,
        options: chosen.type !== 'short' ? chosen.options : [],
        topic: chosen.topic,
        topicName: topicMeta?.name || chosen.topic || 'Toán THPT',
        form: chosen.form ?? null,
        formName: chosen.form ? formName(chosen.form) : null,
        level: chosen.level,
        grade: topicMeta?.grade || 12,
        strand: topicMeta?.strand || null,
        hints: buildBankQuestionHints(chosen),
      },
    };
  }

  function hasLockedPracticeQuestions(user, items) {
    const locked = lockedAnswerData(user.id).questionIds;
    return (items ?? []).some(it => locked.has(Number(it.qid)));
  }
  function assertPracticeUnlocked(user, items) {
    if (hasLockedPracticeQuestions(user, items)) fail(403, 'Câu hỏi đang thuộc bài kiểm tra chưa công bố đáp án. Hãy luyện câu khác.');
  }

  function handleInstantCheck(request) {
    const { user, body } = request;
    const qid = posInt(body.qid ?? body.questionId);
    const genId = body.genId ? String(body.genId) : null;
    if (genId) {
      if (!getGeneratedQuestion(genId, user.id)) fail(404, 'Biến thể câu hỏi đã hết hạn.');
    } else {
      assertPracticeUnlocked(user, [{ qid }]);
      const q = qid && db.get("SELECT id FROM questions WHERE id = ? AND school_id = ? AND status = 'approved' AND (scope IS NULL OR scope != 'private')", qid, user.school_id);
      if (!q) fail(404, 'Không tìm thấy câu hỏi.');
    }
    const key = genId ? `generated:${genId}` : `bank:${qid}`;
    const day = dayKey(now());
    return db.tx(() => {
      const prior = db.get('SELECT result_json FROM instant_checks WHERE student_id = ? AND question_key = ? AND day = ?', user.id, key, day);
      if (prior) return prior.result;
      const result = gradeInstantQuestion(request);
      db.run('INSERT INTO instant_checks(student_id, question_key, day, result_json) VALUES (?,?,?,?)', user.id, key, day, JSON.stringify(result));
      db.run('DELETE FROM instant_checks WHERE day < ?', dayKey(now() - 7 * 86400000));
      return result;
    });
  }

  function gradeInstantQuestion({ user, body }) {
    const resp = body.response;
    const seconds = Math.max(1, Math.round(Number(body.seconds) || 15));
    const genId = body.genId ? String(body.genId) : null;

    if (genId) {
      const genQ = getGeneratedQuestion(genId, user.id);
      if (!genQ) fail(404, 'Biến thể câu hỏi đã hết hạn, vui lòng nhấn "Câu tiếp theo" hoặc "Sinh biến thể mới".');

      let g;
      if (genQ.type === 'short') {
        const eq = gradeShortEquivalent(resp, genQ.answer);
        const answered = String(resp ?? '').trim() !== '';
        g = { points: eq.equivalent ? 500 : 0, max: 500, correct: eq.equivalent, answered };
      } else {
        g = gradeQuestion(genQ, resp);
      }
      const d = diagnoseItem(genQ, resp, seconds);
      const t = now();

      db.run(
        'INSERT INTO evidence (school_id, student_id, qid, topic, form, level, score, correct, error_type, attempt_id, at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        user.school_id,
        user.id,
        0,
        genQ.topic,
        genQ.form ?? null,
        genQ.level,
        g.points / g.max,
        g.correct ? 1 : 0,
        d?.errors?.[0]?.type ?? (d?.kind === 'blank' ? 'blank' : null),
        null,
        t,
      );
      bumpActivity(user.id, 1, g.correct ? 1 : 0, g.correct ? 18 : 4);

      const freshUser = db.get('SELECT xp, streak, last_active_day FROM users WHERE id = ?', user.id);
      const today = db.get('SELECT questions, correct FROM activity WHERE student_id = ? AND day = ?', user.id, dayKey(t)) ?? { questions: 0, correct: 0 };
      const topicMastery = studentMastery(user.id)[genQ.topic] ?? null;
      const fm = genQ.form ? (studentFormMastery(user.id)[genQ.form] ?? null) : null;

      return {
        correct: g.correct,
        points: g.points,
        max: g.max,
        parts: g.parts ?? null,
        correctAnswer: genQ.answer,
        explanation: genQ.explanation,
        diagnosis: d,
        pace: assessPace(seconds, genQ.level, genQ.type),
        mastery: topicMastery,
        formMastery: fm,
        isGenerated: true,
        stats: {
          xp: freshUser.xp,
          streak: freshUser.streak,
          todayQuestions: today.questions,
          todayCorrect: today.correct,
        },
      };
    }

    const qid = posInt(body.qid ?? body.questionId);
    const row = qid ? db.get("SELECT * FROM questions WHERE id = ? AND school_id = ? AND status = 'approved' AND (scope IS NULL OR scope != 'private')", qid, user.school_id) : null;
    if (!row) fail(404, 'Không tìm thấy câu hỏi.');
    const q = toQuestion(row);

    const { g, d } = recordEvidence({ id: null, school_id: user.school_id, student_id: user.id }, q, resp, seconds);
    bumpActivity(user.id, 1, g.correct ? 1 : 0, g.correct ? 15 : 3);

    const freshUser = db.get('SELECT xp, streak, last_active_day FROM users WHERE id = ?', user.id);
    const today = db.get('SELECT questions, correct FROM activity WHERE student_id = ? AND day = ?', user.id, dayKey(now())) ?? { questions: 0, correct: 0 };
    const topicMastery = studentMastery(user.id)[q.topic] ?? null;
    const fm = q.form ? (studentFormMastery(user.id)[q.form] ?? null) : null;

    return {
      correct: g.correct,
      points: g.points,
      max: g.max,
      parts: g.parts ?? null,
      correctAnswer: q.answer,
      explanation: q.explanation,
      diagnosis: d,
      pace: assessPace(seconds, q.level, q.type),
      mastery: topicMastery,
      formMastery: fm,
      isGenerated: false,
      stats: {
        xp: freshUser.xp,
        streak: freshUser.streak,
        todayQuestions: today.questions,
        todayCorrect: today.correct,
      },
    };
  }

  route('POST', '/api/practice/instant/next', ['student'], handleInstantNext);
  route('POST', '/api/student/infinite-stream/next', ['student'], handleInstantNext);
  route('POST', '/api/practice/instant/check', ['student'], handleInstantCheck);
  route('POST', '/api/student/infinite-stream/check', ['student'], handleInstantCheck);

  route('POST', '/api/practice/:id/check', ['student'], ({ user, params, body }) => {
    const att = ownAttempt(user, params.id);
    if (att.kind !== 'practice') fail(400, 'Chỉ bài luyện tập mới xem đáp án từng câu.');
    if (att.status !== 'in_progress') fail(400, 'Bài luyện đã kết thúc.');
    if (att.mode === 'mock' || att.mode === 'timed') fail(400, 'Bài thi thật không xem đáp án giữa chừng. Nộp bài để xem kết quả.');
    const qid = Number(body.qid);
    const it = att.layout.find((x) => x.qid === qid);
    if (!it) fail(400, 'Câu không thuộc bài này.');
    assertPracticeUnlocked(user, [{ qid }]);
    const q = attemptQuestions(att)[qid];
    let checked = att.checked ?? {};
    if (!checked[qid]) {
      const resp = toOriginalResponse(it, body.response);
      const res = db.tx(() => {
        const { g, d } = recordEvidence(att, q, resp, Number(body.seconds) || undefined);
        bumpActivity(user.id, 1, g.correct ? 1 : 0, g.correct ? 10 : 2);
        return { g, d };
      });
      checked = { ...checked, [qid]: { points: res.g.points, max: res.g.max, correct: res.g.correct, parts: res.g.parts ?? null, diagnosis: res.d } };
      const responses = { ...att.responses, [qid]: body.response };
      db.run('UPDATE attempts SET checked_json = ?, responses_json = ? WHERE id = ?', JSON.stringify(checked), JSON.stringify(responses), att.id);
    }
    const correctAnswer = q.type === 'mcq' ? (it.perm ?? [0, 1, 2, 3]).indexOf(q.answer) : q.answer;
    return { ...checked[qid], correctAnswer, explanation: q.explanation, source: q.source };
  });

  route('POST', '/api/practice/:id/finish', ['student'], ({ user, params, body }) => {
    const att = ownAttempt(user, params.id);
    if (att.kind !== 'practice') fail(400, 'Không phải bài luyện tập.');
    if (att.status !== 'in_progress') return attemptView(att);
    const done = db.tx(() => finalize(att, { ...att.responses, ...(body.responses ?? {}) }, body.times ?? att.times, 'submitted'));
    saveFlaggedToNotebook(att, body.flagged);
    return attemptView(done);
  });

  route('GET', '/api/student/knowledge-map', ['student'], ({ user }) => {
    const masteryMap = studentMastery(user.id);
    const formMasteryMap = studentFormMastery(user.id);
    const qCounts = db.all(
      "SELECT topic, COUNT(*) count FROM questions WHERE school_id = ? AND status = 'approved' AND (scope IS NULL OR scope != 'private') GROUP BY topic",
      user.school_id,
    );
    const fCounts = db.all(
      "SELECT form, COUNT(*) count FROM questions WHERE school_id = ? AND status = 'approved' AND (scope IS NULL OR scope != 'private') AND form IS NOT NULL GROUP BY form",
      user.school_id,
    );
    const countsByTopic = Object.fromEntries(qCounts.map((r) => [r.topic, r.count]));
    const countsByForm = Object.fromEntries(fCounts.map((r) => [r.form, r.count]));

    const statusOf = (val) => (val === null ? 'unattempted' : val >= 75 ? 'mastered' : val >= 50 ? 'learning' : 'weak');

    const nodes = TOPICS.map((t) => {
      const m = masteryMap[t.code];
      const val = m ? Math.round(m.value * 100) : null;
      const forms = (t.forms ?? []).map((f) => {
        const fm = formMasteryMap[f.code];
        const fVal = fm ? Math.round(fm.value * 100) : null;
        return {
          code: f.code,
          name: f.name,
          questionCount: countsByForm[f.code] || 0,
          mastery: fVal,
          n: fm?.n ?? 0,
          status: statusOf(fVal),
        };
      });
      return {
        code: t.code,
        name: t.name,
        grade: t.grade,
        strand: t.strand,
        questionCount: countsByTopic[t.code] || 0,
        mastery: val,
        n: m?.n ?? 0,
        status: statusOf(val),
        lastAt: m?.lastAt || null,
        forms,
      };
    });

    const edges = [
      { from: 'T10.HAMBAC2', to: 'T11.DAOHAM' },
      { from: 'T11.DAOHAM', to: 'T12.KHAOSAT' },
      { from: 'T12.KHAOSAT', to: 'T12.NGUYENHAM' },
      { from: 'T10.VECTO', to: 'T11.SONGSONG' },
      { from: 'T11.SONGSONG', to: 'T11.VUONGGOC' },
      { from: 'T11.VUONGGOC', to: 'T12.VECTOKG' },
      { from: 'T12.VECTOKG', to: 'T12.OXYZ' },
      { from: 'T10.TOHOP', to: 'T11.XACSUAT' },
      { from: 'T11.XACSUAT', to: 'T12.XSDK' },
      { from: 'T10.THONGKE', to: 'T11.GHEPNHOM' },
      { from: 'T11.GHEPNHOM', to: 'T12.PHANTAN' },
      { from: 'T10.MENHDE', to: 'T10.TOHOP' },
      { from: 'T10.TOADOOXY', to: 'T12.OXYZ' },
      { from: 'T11.GIOIHAN', to: 'T11.DAOHAM' },
      { from: 'T11.DAYSO', to: 'T11.GIOIHAN' },
    ];

    return { strands: STRANDS, nodes, edges };
  });
}
