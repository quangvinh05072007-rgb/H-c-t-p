import { replayQuickExam, recordQuickExam } from '../quick-exam-idempotency.mjs';
import { createHash, randomBytes } from 'node:crypto';
import { posInt, safeCsvCell } from '../security.mjs';
import { buildXlsx } from '../../shared/xlsxWrite.mjs';
import { generateExam, imageOptions, apportion, makeVariants, assignVariants, toOriginalResponse } from '../../shared/generate.mjs';
import { computeMastery, computeFormMastery } from '../../shared/diagnose.mjs';
import { isDue, overdueDays } from '../../shared/spaced.mjs';
import { TOPIC_BY_CODE, FORM_BY_CODE, FORMS, formName } from '../../shared/topics.mjs';
import { generateParametricQuestion } from '../parametric-gen.mjs';

export function registerClassroomAndTeacherRoutes(ctx) {
  const {
    route,
    db,
    now,
    fail,
    audit,
    saveFlaggedToNotebook,
    deny,
    needReason,
    STAFF,
    SAVE_GRACE_MS,
    dayKey,
    questionsMap,
    teacherClassIds,
    selectedClassIds,
    classStudents,
    canSeeStudent,
    targeted,
    staffAttempt,
    sweepExpired,
    attemptQuestions,
    attemptView,
    resultDetail,
    finalize,
    studentMastery,
    shuffleArray,
    studentProfile,
  } = ctx;

  // ---- lớp, giao đề, báo cáo ----
  function makeClassCode(schoolId, name) {
    const prefix = String(name || 'LOP').replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'LOP';
    let code;
    do {
      code = `${prefix}-${randomBytes(5).toString('hex').toUpperCase()}`;
    } while (db.get('SELECT id FROM classes WHERE school_id = ? AND UPPER(code) = ?', schoolId, code));
    return code;
  }

  route('GET', '/api/classes', STAFF, ({ user, query }) => {
    const ids = teacherClassIds(user);
    const myCount = ids.length;
    const totalAllCount = myCount;

    const isPaginated = query.page !== undefined || query.limit !== undefined;
    const page = Math.max(1, parseInt(query.page || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(query.limit || '12', 10) || 12));
    const offset = (page - 1) * limit;

    if (!ids.length) {
      return {
        classes: [],
        totalAllCount,
        myCount,
        total: 0,
        page: 1,
        limit,
        totalPages: 0,
        gradeCounts: { all: 0, 10: 0, 11: 0, 12: 0 },
      };
    }

    const gradeRows = db.all(
      `SELECT c.grade, COUNT(*) count FROM classes c WHERE c.id IN (${ids.map(() => '?').join(',')}) GROUP BY c.grade`,
      ...ids,
    );
    const gradeCounts = { all: ids.length, 10: 0, 11: 0, 12: 0 };
    for (const r of gradeRows) {
      if (gradeCounts[r.grade] !== undefined) {
        gradeCounts[r.grade] = Number(r.count || 0);
      }
    }

    const where = [`c.id IN (${ids.map(() => '?').join(',')})`];
    const params = [...ids];

    if (query.grade && query.grade !== 'all') {
      const g = Number(query.grade);
      if ([10, 11, 12].includes(g)) {
        where.push('c.grade = ?');
        params.push(g);
      }
    }

    if (query.search && String(query.search).trim()) {
      const term = `%${String(query.search).trim()}%`;
      where.push('(c.name LIKE ? OR c.code LIKE ? OR u.display_name LIKE ?)');
      params.push(term, term, term);
    }

    const whereClause = where.join(' AND ');
    const totalRow = db.get(
      `SELECT COUNT(*) count FROM classes c LEFT JOIN users u ON u.id = c.teacher_id WHERE ${whereClause}`,
      ...params,
    );
    const total = Number(totalRow?.count || 0);
    const totalPages = isPaginated ? Math.max(1, Math.ceil(total / limit)) : 1;

    const t = now();
    let querySql = `
      SELECT c.id, c.name, c.grade, c.code, c.academic_year, c.archived_at, u.display_name teacher,
             (SELECT COUNT(DISTINCT s.id) FROM users s WHERE s.role = 'student' AND s.active = 1 AND (s.id IN (SELECT student_id FROM class_members WHERE class_id = c.id) OR s.class_id = c.id)) students,
             (SELECT COUNT(*) FROM assignments a WHERE a.class_id = c.id AND a.lifecycle = 'published' AND a.open_at <= ? AND a.close_at >= ?) active_assignments,
             (SELECT COUNT(*) FROM assignments a WHERE a.class_id = c.id AND a.lifecycle = 'published' AND a.open_at > ?) upcoming_assignments,
             (SELECT COUNT(*) FROM assignments a WHERE a.class_id = c.id AND a.lifecycle = 'published' AND a.close_at < ?) completed_assignments,
             (SELECT COUNT(*) FROM assignments a WHERE a.class_id = c.id AND a.lifecycle = 'published') total_assignments,
             (SELECT COUNT(*) FROM class_modules cm WHERE cm.class_id = c.id) module_count,
             (SELECT MIN(a.close_at) FROM assignments a WHERE a.class_id = c.id AND a.lifecycle = 'published' AND a.close_at >= ?) next_deadline,
             (SELECT AVG(t2.score10) FROM assignment_latest_attempts t2 JOIN assignments a2 ON a2.id = t2.assignment_id WHERE a2.class_id = c.id AND t2.status != 'in_progress' AND t2.score10 IS NOT NULL) avg_score
      FROM classes c
      LEFT JOIN users u ON u.id = c.teacher_id
      WHERE ${whereClause}
      ORDER BY c.grade DESC, c.name
    `;
    const queryParams = [t, t, t, t, t, ...params];

    if (isPaginated) {
      querySql += ' LIMIT ? OFFSET ?';
      queryParams.push(limit, offset);
    }

    const rows = db.all(querySql, ...queryParams);
    return {
      classes: rows.map((r) => ({
        ...r,
        mine: true,
        academicYear: r.academic_year,
        subject: 'Toán học',
        status: r.archived_at || (r.total_assignments > 0 && r.active_assignments === 0 && r.upcoming_assignments === 0) ? 'ended' : 'active',
      })),
      totalAllCount,
      myCount,
      total,
      page: isPaginated ? page : 1,
      limit: isPaginated ? limit : total,
      totalPages,
      gradeCounts,
    };
  });

  route('POST', '/api/classes', STAFF, ({ user, body, ip }) => {
    const name = String(body.name ?? '').trim();
    const grade = Number(body.grade);
    if (!name || ![10, 11, 12].includes(grade)) fail(400, 'Nhập tên lớp và chọn khối 10, 11 hoặc 12.');
    const year = new Date(now() + 7 * 3600000);
    const start = year.getUTCFullYear() - (year.getUTCMonth() < 7 ? 1 : 0);
    const academicYear = cleanAcademicYear(body.academicYear ?? `${start}–${start + 1}`);
    const teacherId = user.id;
    const code = makeClassCode(user.school_id, name);
    const r = db.run('INSERT INTO classes (school_id, name, grade, teacher_id, code, academic_year) VALUES (?,?,?,?,?,?)', user.school_id, name, grade, teacherId, code, academicYear);
    audit(user, 'class_create', name, ip);
    return { id: Number(r.lastInsertRowid), name, grade, code };
  });

  function cleanAcademicYear(value) {
    const match = /^(20\d{2})[-–](20\d{2})$/.exec(String(value).trim());
    if (!match || Number(match[2]) !== Number(match[1]) + 1) fail(400, 'Năm học có dạng 2026–2027.');
    return match[1] + '–' + match[2];
  }
  function requireActiveClass(id) {
    if (db.get('SELECT archived_at FROM classes WHERE id = ?', id)?.archived_at) fail(409, 'Lớp đã lưu trữ. Mở lại lớp trước khi giao bài.');
  }
  route('POST', '/api/classes/:id/archive', STAFF, ({ user, params, body, ip }) => {
    const id = Number(params.id);
    if (!teacherClassIds(user).includes(id)) fail(403, 'Bạn không phụ trách lớp này.');
    if (typeof body.archived !== 'boolean') fail(400, 'Chọn lưu trữ hoặc mở lại lớp.');
    if (body.archived) {
      sweepExpired('AND assignment_id IN (SELECT id FROM assignments WHERE class_id = ?)', id);
      if (db.get("SELECT 1 n FROM assignments WHERE class_id = ? AND lifecycle = 'published' AND close_at >= ? LIMIT 1", id, now()) ||
          db.get("SELECT 1 n FROM attempts t JOIN assignments a ON a.id=t.assignment_id WHERE a.class_id=? AND t.status='in_progress' LIMIT 1", id))
        fail(409, 'Lớp còn bài đang mở hoặc sắp mở. Hãy hoàn tất các bài giao trước khi lưu trữ.');
    }
    const cls = db.get('SELECT academic_year FROM classes WHERE id = ?', id);
    const academicYear = cleanAcademicYear(body.academicYear ?? cls.academic_year);
    db.run('UPDATE classes SET archived_at = ?, academic_year = ? WHERE id = ?', body.archived ? now() : null, academicYear, id);
    audit(user, body.archived ? 'class_archive' : 'class_restore', `Lớp #${id}`, ip);
    return { ok: true, academicYear, archived: body.archived };
  });

  function classWeakGroups(cid, minN = 3) {
    const students = classStudents(cid);
    if (!students.length) return [];
    const sids = students.map((s) => s.id);
    const ev = db.all(
      `SELECT e.student_id, e.topic, e.form, e.level, e.score, e.at FROM evidence e WHERE e.student_id IN (${sids.map(() => '?').join(',')}) AND e.topic IS NOT NULL`,
      ...sids,
    );
    const byStudent = {};
    for (const e of ev) (byStudent[e.student_id] ??= []).push(e);
    const groups = {};
    for (const s of students) {
      for (const m of Object.values(computeMastery(byStudent[s.id] ?? [], now()))) {
        if (m.n >= minN && m.value < 0.5) (groups[m.topic] ??= []).push({ id: s.id, name: s.display_name, value: m.value, n: m.n });
      }
    }
    return Object.entries(groups)
      .map(([topic, list]) => ({ topic, name: TOPIC_BY_CODE[topic]?.name ?? topic, students: list.sort((x, y) => x.value - y.value) }))
      .sort((x, y) => y.students.length - x.students.length || x.topic.localeCompare(y.topic));
  }

  function classWeakFormGroups(cid, minN = 2) {
    const students = classStudents(cid);
    if (!students.length) return [];
    const sids = students.map((s) => s.id);
    const ev = db.all(
      `SELECT e.student_id, e.topic, e.form, e.level, e.score, e.at FROM evidence e WHERE e.student_id IN (${sids.map(() => '?').join(',')}) AND e.form IS NOT NULL`,
      ...sids,
    );
    const byStudent = {};
    for (const e of ev) (byStudent[e.student_id] ??= []).push(e);
    const groups = {};
    for (const s of students) {
      for (const m of Object.values(computeFormMastery(byStudent[s.id] ?? [], now()))) {
        if (m.n >= minN && m.value < 0.55) {
          (groups[m.form] ??= { form: m.form, name: m.name, topic: m.topic, students: [] }).students.push({
            id: s.id,
            name: s.display_name,
            value: m.value,
            n: m.n,
          });
        }
      }
    }
    return Object.values(groups)
      .map((g) => ({ ...g, students: g.students.sort((x, y) => x.value - y.value) }))
      .sort((x, y) => y.students.length - x.students.length || x.form.localeCompare(y.form));
  }

  route('POST', '/api/classes/:id/join-code/rotate', STAFF, ({ user, params, ip }) => {
    const id = posInt(params.id);
    if (!teacherClassIds(user).includes(id)) fail(403, 'Bạn không phụ trách lớp này.');
    requireActiveClass(id);
    const cls = db.get('SELECT name FROM classes WHERE id = ? AND school_id = ?', id, user.school_id);
    if (!cls) fail(404, 'Không tìm thấy lớp.');
    const code = makeClassCode(user.school_id, cls.name);
    db.run('UPDATE classes SET code = ? WHERE id = ? AND school_id = ?', code, id, user.school_id);
    audit(user, 'class_join_code_rotate', `Lớp #${id}`, ip);
    return { code };
  });

  route('GET', '/api/classes/:id/weak-groups', STAFF, ({ user, params }) => {
    const cid = Number(params.id);
    if (!teacherClassIds(user).includes(cid)) fail(404, 'Không tìm thấy lớp.');
    return { groups: classWeakGroups(cid), formGroups: classWeakFormGroups(cid) };
  });

  // ---- HEATMAP 2D (HỌC SINH × DẠNG BÀI TẦNG 4) & GIAO ĐỀ BÙ HỔNG CÁ NHÂN HÓA ----
  route('GET', '/api/classes/:id/form-heatmap', STAFF, ({ user, params }) => {
    const cid = Number(params.id);
    if (!teacherClassIds(user).includes(cid)) fail(404, 'Không tìm thấy lớp.');
    const cls = db.get('SELECT id, name, grade FROM classes WHERE id = ?', cid);
    if (!cls) fail(404, 'Không tìm thấy lớp.');
    const students = classStudents(cid);
    const sids = students.map((s) => s.id);
    const t = now();

    const ev = sids.length
      ? db.all(
          `SELECT e.student_id, e.topic, e.form, e.level, e.score, e.at
           FROM evidence e
           WHERE e.student_id IN (${sids.map(() => '?').join(',')}) AND e.form IS NOT NULL`,
          ...sids,
        )
      : [];

    const byStudent = {};
    const activeForms = new Set();
    for (const e of ev) {
      if (!FORM_BY_CODE[e.form]) continue;
      (byStudent[e.student_id] ??= []).push(e);
      activeForms.add(e.form);
    }

    // Ưu tiên các dạng bài lớp đã có dữ liệu; bổ sung thêm dạng trọng tâm của khối lớp để ma trận đủ giàu
    const gradeForms = FORMS.filter((f) => f.grade === cls.grade);
    const orderedFormCodes = [...activeForms];
    for (const gf of gradeForms) {
      if (orderedFormCodes.length >= 12) break;
      if (!activeForms.has(gf.code)) orderedFormCodes.push(gf.code);
    }
    const selectedForms = orderedFormCodes
      .slice(0, 14)
      .map((code) => FORM_BY_CODE[code])
      .filter(Boolean);

    const perStudentMaps = {};
    for (const s of students) {
      perStudentMaps[s.id] = computeFormMastery(byStudent[s.id] ?? [], t);
    }

    const formSummaries = selectedForms.map((f) => {
      const vals = [];
      let weakCount = 0;
      for (const s of students) {
        const entry = perStudentMaps[s.id]?.[f.code];
        if (entry && entry.n >= 1) {
          vals.push(entry.value);
          if (entry.value < 0.65) weakCount++;
        }
      }
      const avgMastery = vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) : null;
      return {
        code: f.code,
        name: f.name,
        topic: f.topic,
        topicName: TOPIC_BY_CODE[f.topic]?.name ?? f.topic,
        grade: f.grade,
        avgMastery,
        attemptedStudents: vals.length,
        weakCount,
      };
    });

    // Sắp xếp cột: dạng có nhiều học sinh yếu hoặc điểm TB thấp lên trước
    formSummaries.sort((a, b) => {
      const aHas = a.avgMastery !== null ? 0 : 1;
      const bHas = b.avgMastery !== null ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;
      return (a.avgMastery ?? 101) - (b.avgMastery ?? 101) || b.weakCount - a.weakCount;
    });

    const studentRows = students.map((s) => {
      const fm = perStudentMaps[s.id] ?? {};
      const cells = {};
      let weakCount = 0;
      const weakForms = [];
      for (const f of formSummaries) {
        const entry = fm[f.code];
        if (entry && entry.n >= 1) {
          const pct = Math.round(entry.value * 100);
          cells[f.code] = { mastery: pct, n: entry.n, band: entry.band };
          if (pct < 65) {
            weakCount++;
            weakForms.push({ code: f.code, name: f.name, mastery: pct });
          }
        } else {
          cells[f.code] = { mastery: null, n: 0, band: 'none' };
        }
      }
      weakForms.sort((a, b) => a.mastery - b.mastery);
      return {
        id: s.id,
        displayName: s.display_name,
        username: s.username,
        weakCount,
        topWeakForms: weakForms.slice(0, 3),
        cells,
      };
    });

    studentRows.sort((a, b) => b.weakCount - a.weakCount || a.displayName.localeCompare(b.displayName, 'vi'));

    return {
      classId: cid,
      className: cls.name,
      grade: cls.grade,
      forms: formSummaries,
      students: studentRows,
      summary: {
        totalStudents: students.length,
        studentsWithGaps: studentRows.filter((r) => r.weakCount > 0).length,
        totalWeakCells: studentRows.reduce((acc, r) => acc + r.weakCount, 0),
      },
    };
  });

  route('POST', '/api/classes/:id/assign-remediation', STAFF, ({ user, params, body, ip }) => {
    const cid = Number(params.id);
    const cls = db.get('SELECT * FROM classes WHERE id = ?', cid);
    if (!cls) fail(404, 'Không tìm thấy lớp.');
    if (!teacherClassIds(user).includes(cid)) deny(user, 'practice_assign', `class:${cid}`, 'Bạn không phụ trách lớp này.', ip);
    requireActiveClass(cid);

    const allStudents = classStudents(cid);
    if (!allStudents.length) fail(400, 'Lớp chưa có học sinh.');

    const targetIds =
      Array.isArray(body?.studentIds) && body.studentIds.length
        ? allStudents.filter((s) => body.studentIds.map(Number).includes(s.id))
        : allStudents;
    if (!targetIds.length) fail(400, 'Không có học sinh hợp lệ được chọn.');

    const count = Math.min(15, Math.max(3, Math.floor(Number(body?.count) || 6)));
    const days = Math.min(30, Math.max(1, Math.floor(Number(body?.days) || 5)));
    const customPrefix = String(body?.title ?? '').trim() || 'Phiếu bù hổng cá nhân';
    const closeAt = now() + days * 86400000;
    const t = now();

    const bankApproved = db.all(
      "SELECT id, type, topic, form, level, status, group_id, options_json FROM questions WHERE school_id = ? AND status = 'approved' AND (scope IS NULL OR scope != 'private')",
      user.school_id,
    );
    const gradeFallbackForms = FORMS.filter((f) => f.grade === cls.grade).slice(0, 3).map((f) => f.code);

    const plans = [];

    db.tx(() => {
      for (const stu of targetIds) {
        const ev = db.all(
          'SELECT topic, form, level, score, at FROM evidence WHERE student_id = ? AND form IS NOT NULL',
          stu.id,
        );
        const fmMap = computeFormMastery(ev, t);
        const weakSorted = Object.values(fmMap)
          .filter((m) => FORM_BY_CODE[m.form] && m.value < 0.72)
          .sort((a, b) => a.value - b.value)
          .map((m) => m.form);

        const targetForms = weakSorted.length ? weakSorted.slice(0, 3) : gradeFallbackForms;
        const targetTopics = [...new Set(targetForms.map((fc) => FORM_BY_CODE[fc]?.topic).filter(Boolean))];

        const chosenIds = [];
        const usedSet = new Set();

        // 1. Ưu tiên câu ngân hàng đúng Dạng bài Tầng 4 yếu
        for (const fc of targetForms) {
          const formQs = bankApproved.filter((q) => q.form === fc && !usedSet.has(q.id));
          for (const q of formQs) {
            if (chosenIds.length >= count) break;
            chosenIds.push(q.id);
            usedSet.add(q.id);
            if (chosenIds.filter((id) => bankApproved.find((b) => b.id === id)?.form === fc).length >= Math.ceil(count / targetForms.length)) {
              break;
            }
          }
        }

        // 2. Nếu chưa đủ số câu -> sinh câu tham số hóa đúng dạng bài và lưu vào ngân hàng để ExamRoom chấm trơn tru
        let genAttempt = 0;
        while (chosenIds.length < count && genAttempt < count * 2) {
          const fc = targetForms[genAttempt % targetForms.length];
          genAttempt++;
          const gq = generateParametricQuestion({
            form: fc,
            topic: FORM_BY_CODE[fc]?.topic,
            grade: cls.grade,
            seed: `rem-${cid}-${stu.id}-${t}-${genAttempt}`,
          });
          const ins = db.run(
            `INSERT INTO questions (school_id, type, topic, form, level, status, stem, options_json, answer_json, explanation, source, created_by, approved_by, created_at)
             VALUES (?,?,?,?,?,'approved',?,?,?,?,?,?,?,?)`,
            user.school_id,
            gq.type,
            gq.topic,
            gq.form,
            gq.level,
            gq.stem,
            JSON.stringify(gq.options ?? []),
            JSON.stringify(gq.answer),
            gq.explanation,
            'ai_generated',
            user.id,
            user.id,
            t,
          );
          const newId = Number(ins.lastInsertRowid);
          chosenIds.push(newId);
          usedSet.add(newId);
        }

        // 3. Dự phòng thêm từ cùng chuyên đề nếu vẫn thiếu
        if (chosenIds.length < count) {
          for (const q of bankApproved) {
            if (chosenIds.length >= count) break;
            if (!usedSet.has(q.id) && targetTopics.includes(q.topic)) {
              chosenIds.push(q.id);
              usedSet.add(q.id);
            }
          }
        }

        const qmap = questionsMap(user.school_id, chosenIds);
        const items = chosenIds
          .filter((qid) => qmap[qid])
          .map((qid) => {
            const q = qmap[qid];
            return {
              qid,
              type: q.type,
              topic: q.topic,
              form: q.form ?? null,
              level: q.level,
              group: q.group_id ?? null,
              fixedOptions: imageOptions(q),
            };
          });

        if (!items.length) continue;

        const formLabels = targetForms.map((fc) => formName(fc)).slice(0, 2).join(', ');
        const title = `${customPrefix} · ${stu.display_name}`;
        const variants = makeVariants(items, 1, `rem-${stu.id}-${t}`);
        const durationMin = Math.max(15, items.length * 4);

        const examId = Number(
          db
            .run(
              'INSERT INTO exams (school_id, title, blueprint_json, items_json, duration_min, variants_json, snapshot_json, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
              user.school_id,
              title,
              JSON.stringify({ remediation: true, studentId: stu.id, forms: targetForms }),
              JSON.stringify(items),
              durationMin,
              JSON.stringify(variants),
              JSON.stringify(qmap),
              user.id,
              t,
            )
            .lastInsertRowid,
        );

        const assignmentId = Number(
          db
            .run(
              'INSERT INTO assignments (school_id, exam_id, class_id, mode, title, open_at, close_at, duration_min, show_result, created_by, created_at, variant_mode, variant_map_json, target_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
              user.school_id,
              examId,
              cid,
              'homework',
              title,
              t,
              closeAt,
              durationMin,
              'after_submit',
              user.id,
              t,
              'random',
              JSON.stringify({ [stu.id]: variants[0].code }),
              JSON.stringify([stu.id]),
            )
            .lastInsertRowid,
        );

        plans.push({
          studentId: stu.id,
          studentName: stu.display_name,
          assignmentId,
          examId,
          title,
          targetForms: targetForms.map((fc) => ({ code: fc, name: formName(fc) })),
          formSummary: formLabels,
          questionCount: items.length,
        });
      }
    });

    if (!plans.length) fail(400, 'Không thể tạo phiếu bù hổng cho lớp này.');
    audit(user, 'remediation_assign', `Giao ${plans.length} phiếu bù hổng cá nhân hóa cho lớp ${cls.name}`, ip, {
      target: `class:${cid}`,
      new: { count, days, students: plans.length },
    });

    return {
      createdCount: plans.length,
      totalStudents: targetIds.length,
      plans,
    };
  });

  function assignTopicPractice(user, cid, topic, ids, opts, ip) {
    requireActiveClass(cid);
    const count = Math.min(30, Math.max(3, Math.floor(Number(opts.count) || 10)));
    const rawPool = db.all("SELECT id, type, topic, form, level, status FROM questions WHERE school_id = ? AND status = 'approved' AND (scope IS NULL OR scope != 'private') AND topic = ?", user.school_id, topic);
    if (!rawPool.length) fail(400, 'Ngân hàng chưa có câu đã duyệt cho chuyên đề này.');
    const formFilter = opts.form && FORM_BY_CODE[opts.form] ? String(opts.form) : null;
    const formPool = formFilter ? rawPool.filter((q) => q.form === formFilter) : [];
    const pool = formPool.length >= 3 ? formPool : rawPool;
    const avail = { mcq: 0, tf: 0, short: 0 };
    for (const q of pool) avail[q.type]++;
    const want = apportion(count, { mcq: avail.mcq ? 6 : 0, tf: avail.tf ? 1.5 : 0, short: avail.short ? 2.5 : 0 });
    const counts = Object.fromEntries(Object.keys(avail).map((t) => [t, Math.min(avail[t], want[t] ?? 0)]));
    const done = db.all(`SELECT DISTINCT qid FROM evidence WHERE student_id IN (${ids.map(() => '?').join(',')})`, ...ids).map((r) => r.qid);
    const res = generateExam(pool, { counts, levels: opts.levels ?? { 1: 40, 2: 40, 3: 20 }, topics: [topic], forms: formPool.length >= 3 ? [formFilter] : undefined, avoidIds: done, seed: `${user.id}-${now()}` });
    if (!res.items.length) fail(400, 'Không chọn được câu nào cho phiếu luyện.');
    const qmap = questionsMap(user.school_id, res.items.map((x) => x.qid));
    const items = res.items.map((x) => ({ qid: x.qid, type: x.type, topic: x.topic, form: x.form ?? qmap[x.qid]?.form ?? null, level: x.level, group: qmap[x.qid].group_id ?? null, fixedOptions: imageOptions(qmap[x.qid]) }));
    const label = formFilter ? `${TOPIC_BY_CODE[topic].name} · ${formName(formFilter)}` : TOPIC_BY_CODE[topic].name;
    const title = String(opts.title ?? '').trim() || `Phiếu luyện: ${label}`;
    const variants = makeVariants(items, 1, `${user.id}-${now()}`);
    const closeAt = now() + Math.min(30, Math.max(1, Number(opts.days) || 7)) * 86400000;
    const out = db.tx(() => {
      const examId = Number(
        db
          .run('INSERT INTO exams (school_id, title, blueprint_json, items_json, duration_min, variants_json, snapshot_json, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)', user.school_id, title, JSON.stringify({ counts, topic, form: formFilter }), JSON.stringify(items), 45, JSON.stringify(variants), JSON.stringify(qmap), user.id, now())
          .lastInsertRowid,
      );
      const assignmentId = Number(
        db
          .run(
            'INSERT INTO assignments (school_id, exam_id, class_id, mode, title, open_at, close_at, duration_min, show_result, created_by, created_at, variant_mode, variant_map_json, target_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
            user.school_id,
            examId,
            cid,
            'homework',
            title,
            now(),
            closeAt,
            45,
            'after_submit',
            user.id,
            now(),
            'random',
            JSON.stringify(Object.fromEntries(ids.map((id) => [id, variants[0].code]))),
            JSON.stringify(ids),
          )
          .lastInsertRowid,
      );
      return { examId, assignmentId };
    });
    audit(user, 'practice_assign', `${ids.length} học sinh, ${items.length} câu, ${label}`, ip, { target: `assignment:${out.assignmentId}`, new: { topic, form: formFilter, students: ids, items: items.length } });
    return { ...out, students: ids.length, items: items.length, warnings: res.warnings, shortages: res.shortages };
  }

  route('POST', '/api/classes/:id/practice-assignment', STAFF, ({ user, params, body, ip }) => {
    const cid = Number(params.id);
    const target = `class:${cid}`;
    const cls = db.get('SELECT * FROM classes WHERE id = ?', cid);
    if (!cls) fail(404, 'Không tìm thấy lớp.');
    if (!teacherClassIds(user).includes(cid)) deny(user, 'practice_assign', target, 'Bạn không phụ trách lớp này.', ip);
    requireActiveClass(cid);
    const topic = String(body.topic ?? '');
    if (!TOPIC_BY_CODE[topic]) fail(400, 'Chọn chuyên đề.');
    const form = body.form && FORM_BY_CODE[body.form] ? String(body.form) : null;
    const enrolledIds = classStudents(cid).map((r) => r.id);
    let ids;
    if (Array.isArray(body.studentIds) && body.studentIds.length) {
      ids = [...new Set(body.studentIds.map(Number))];
      if (ids.some((id) => !enrolledIds.includes(id))) fail(400, 'Có học sinh không thuộc lớp này.');
    } else if (form) {
      ids = (classWeakFormGroups(cid).find((g) => g.form === form)?.students ?? []).map((s) => s.id);
    } else {
      ids = (classWeakGroups(cid).find((g) => g.topic === topic)?.students ?? []).map((s) => s.id);
    }
    if (!ids.length) fail(400, 'Chưa có học sinh nào yếu chuyên đề này (cần ít nhất 3 câu đã làm). Chọn học sinh thủ công.');
    return assignTopicPractice(user, cid, topic, ids, { count: body.count, title: body.title, days: body.days, form }, ip);
  });

  route('POST', '/api/classes/:id/differentiated', STAFF, ({ user, params, body, ip }) => {
    const cid = Number(params.id);
    const cls = db.get('SELECT * FROM classes WHERE id = ?', cid);
    if (!cls) fail(404, 'Không tìm thấy lớp.');
    if (!teacherClassIds(user).includes(cid)) deny(user, 'practice_assign', `class:${cid}`, 'Bạn không phụ trách lớp này.', ip);
    requireActiveClass(cid);
    const topic = String(body.topic ?? '');
    if (!TOPIC_BY_CODE[topic]) fail(400, 'Chọn chuyên đề.');
    const students = classStudents(cid).map((r) => r.id);
    if (!students.length) fail(400, 'Lớp chưa có học sinh.');
    const groups = { weak: [], mid: [], strong: [] };
    for (const sid of students) {
      const m = studentMastery(sid)[topic];
      const v = m && m.n >= 3 ? m.value : null;
      (v === null ? groups.mid : v < 0.5 ? groups.weak : v < 0.75 ? groups.mid : groups.strong).push(sid);
    }
    const plan = [
      ['weak', 'Cần hỗ trợ', { 1: 60, 2: 40, 3: 0 }],
      ['mid', 'Đang học', { 1: 30, 2: 50, 3: 20 }],
      ['strong', 'Khá giỏi', { 1: 0, 2: 40, 3: 60 }],
    ];
    const name = TOPIC_BY_CODE[topic].name;
    const created = [];
    const skipped = [];
    for (const [key, label, levels] of plan) {
      const ids = groups[key];
      if (!ids.length) continue;
      try {
        const r = assignTopicPractice(user, cid, topic, ids, { count: body.count ?? 8, days: body.days, levels, title: `Phiếu luyện ${name} · nhóm ${label}`, form: body.form }, ip);
        created.push({ group: key, label, students: ids.length, assignmentId: r.assignmentId, items: r.items });
      } catch (e) {
        skipped.push({ group: key, label, students: ids.length, reason: e.message });
      }
    }
    if (!created.length) fail(400, skipped[0]?.reason ?? 'Không tạo được phiếu nào.');
    return { topic, created, skipped };
  });

  route('GET', '/api/classes/:id', STAFF, ({ user, params }) => {
    const id = Number(params.id);
    if (!teacherClassIds(user).includes(id)) fail(403, 'Bạn không phụ trách lớp này.');
    sweepExpired('AND assignment_id IN (SELECT id FROM assignments WHERE class_id = ?)', id);
    const cls = db.get(
      `SELECT c.id, c.name, c.grade, c.code, c.teacher_id, c.academic_year, c.archived_at, u.display_name teacher
       FROM classes c LEFT JOIN users u ON u.id = c.teacher_id WHERE c.id = ?`,
      id,
    );
    const students = classStudents(id);
    const sids = students.map((s) => s.id);
    const heat = {};
    const ev = sids.length
      ? db.all(`SELECT e.student_id, e.topic, e.form, e.level, e.score, e.at FROM evidence e WHERE e.student_id IN (${sids.map(() => '?').join(',')}) AND e.topic IS NOT NULL`, ...sids)
      : [];
    const byStudent = {};
    for (const e of ev) (byStudent[e.student_id] ??= []).push(e);
    const classEv = ev;
    for (const s of students) heat[s.id] = computeMastery(byStudent[s.id] ?? [], now());
    const classMastery = Object.values(computeMastery(classEv, now())).sort((a, b) => a.value - b.value);
    const classFormMastery = Object.values(computeFormMastery(classEv, now())).sort((a, b) => a.value - b.value);
    const errors = sids.length
      ? db.all(`SELECT e.error_type, COUNT(*) n FROM evidence e WHERE e.student_id IN (${sids.map(() => '?').join(',')}) AND e.correct = 0 AND e.error_type IS NOT NULL GROUP BY e.error_type`, ...sids)
      : [];
    const assignments = db.all(
      `SELECT a.id, a.title, a.mode, a.open_at, a.close_at, a.duration_min, a.show_result, a.module_id, a.exam_id,
              (SELECT COUNT(*) FROM assignment_latest_attempts t WHERE t.assignment_id = a.id AND t.status != ?) submitted,
              (SELECT COUNT(*) FROM assignment_latest_attempts t WHERE t.assignment_id = a.id AND t.status = ?) doing,
              (SELECT AVG(score10) FROM assignment_latest_attempts t WHERE t.assignment_id = a.id AND t.status != ?) avg,
              (SELECT json_array_length(e.items_json) FROM exams e WHERE e.id = a.exam_id) question_count
       FROM assignments a WHERE a.class_id = ? ORDER BY a.open_at DESC`,
      'in_progress',
      'in_progress',
      'in_progress',
      id,
    );
    const rawModules = db.all('SELECT id, week_no, title, description, sort_order, locked, created_at FROM class_modules WHERE class_id = ? ORDER BY sort_order ASC, week_no ASC, id ASC', id);
    const rawMaterials = db.all('SELECT id, module_id, kind, title, summary, content, topic_code, sort_order, created_at FROM class_materials WHERE class_id = ? ORDER BY sort_order ASC, id ASC', id);
    const matByMod = {};
    for (const mat of rawMaterials) (matByMod[mat.module_id] ??= []).push(mat);
    const modules = rawModules.map((m) => ({ ...m, locked: !!m.locked, materials: matByMod[m.id] ?? [] }));
    const announcements = db.all(
      `SELECT ca.id, ca.title, ca.body, ca.pinned, ca.created_at, u.display_name author_name
       FROM class_announcements ca LEFT JOIN users u ON u.id = ca.created_by
       WHERE ca.class_id = ? ORDER BY ca.pinned DESC, ca.created_at DESC`,
      id,
    );
    const appealsCount = Number(
      db.get(
        `SELECT COUNT(*) c FROM score_appeals ap JOIN attempts t ON t.id = ap.attempt_id JOIN assignments a ON a.id = t.assignment_id WHERE a.class_id = ? AND ap.status = 'open'`,
        id,
      )?.c || 0,
    );
    const actions = [];
    for (const m of classMastery.filter((m) => m.band === 'weak' && m.n >= 6).slice(0, 3)) actions.push({ kind: 'reteach', topic: m.topic, text: `Dạy lại chuyên đề "${m.name}" cho cả lớp — năng lực chung ${Math.round(m.value * 100)}%.` });
    const lowStudents = students.filter((s) => {
      const vals = Object.values(heat[s.id]);
      return vals.length >= 2 && vals.filter((v) => v.band === 'weak').length >= Math.ceil(vals.length / 2);
    });
    if (lowStudents.length) actions.push({ kind: 'tutor', students: lowStudents.map((s) => s.id), text: `Kèm riêng ${lowStudents.length} em yếu ở hơn nửa số chuyên đề: ${lowStudents.map((s) => s.display_name).join(', ')}.` });
    return {
      class: { ...cls, academicYear: cls.academic_year, subject: 'Toán học' },
      students,
      heat,
      classMastery,
      classFormMastery,
      errors: Object.fromEntries(errors.map((e) => [e.error_type, e.n])),
      assignments,
      actions,
      modules,
      announcements,
      appealsCount,
    };
  });

  route('POST', '/api/classes/:id/modules', STAFF, ({ user, params, body, ip }) => {
    const id = Number(params.id);
    if (!teacherClassIds(user).includes(id)) fail(403, 'Bạn không phụ trách lớp này.');
    const title = String(body.title ?? '').trim();
    if (!title) fail(400, 'Nhập tên học phần.');
    const weekNo = Math.max(1, Math.min(52, Number(body.weekNo) || 1));
    const description = String(body.description ?? '').trim();
    const locked = body.locked ? 1 : 0;
    const maxSort = Number(db.get('SELECT COALESCE(MAX(sort_order), 0) m FROM class_modules WHERE class_id = ?', id)?.m || 0);
    const r = db.run(
      'INSERT INTO class_modules (school_id, class_id, week_no, title, description, sort_order, locked, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      user.school_id, id, weekNo, title, description, maxSort + 1, locked, user.id, now(),
    );
    audit(user, 'module_create', `Lớp #${id}: Tuần ${weekNo} - ${title}`, ip);
    return { id: Number(r.lastInsertRowid), week_no: weekNo, title, description, locked: !!locked, sort_order: maxSort + 1, materials: [] };
  });

  route('PATCH', '/api/classes/:id/modules/:mid', STAFF, ({ user, params, body, ip }) => {
    const id = Number(params.id);
    const mid = Number(params.mid);
    if (!teacherClassIds(user).includes(id)) fail(403, 'Bạn không phụ trách lớp này.');
    const existing = db.get('SELECT * FROM class_modules WHERE id = ? AND class_id = ? AND school_id = ?', mid, id, user.school_id);
    if (!existing) fail(404, 'Không tìm thấy học phần.');
    const title = body.title !== undefined ? String(body.title).trim() : existing.title;
    if (!title) fail(400, 'Tên học phần không được trống.');
    const weekNo = body.weekNo !== undefined ? Math.max(1, Math.min(52, Number(body.weekNo) || existing.week_no)) : existing.week_no;
    const description = body.description !== undefined ? String(body.description).trim() : existing.description;
    const locked = body.locked !== undefined ? (body.locked ? 1 : 0) : existing.locked;
    const sortOrder = body.sortOrder !== undefined ? Number(body.sortOrder) : existing.sort_order;
    db.run('UPDATE class_modules SET week_no = ?, title = ?, description = ?, locked = ?, sort_order = ? WHERE id = ?', weekNo, title, description, locked, sortOrder, mid);
    audit(user, 'module_update', `Học phần #${mid}: ${title} (${locked ? 'khóa' : 'mở'})`, ip);
    return { ok: true, id: mid, week_no: weekNo, title, description, locked: !!locked, sort_order: sortOrder };
  });

  route('DELETE', '/api/classes/:id/modules/:mid', STAFF, ({ user, params, ip }) => {
    const id = Number(params.id);
    const mid = Number(params.mid);
    if (!teacherClassIds(user).includes(id)) fail(403, 'Bạn không phụ trách lớp này.');
    const existing = db.get('SELECT * FROM class_modules WHERE id = ? AND class_id = ? AND school_id = ?', mid, id, user.school_id);
    if (!existing) fail(404, 'Không tìm thấy học phần.');
    db.tx(() => {
      db.run('UPDATE assignments SET module_id = NULL WHERE module_id = ? AND class_id = ?', mid, id);
      const mats = db.all('SELECT id FROM class_materials WHERE module_id = ?', mid);
      for (const m of mats) db.run('DELETE FROM student_material_views WHERE material_id = ?', m.id);
      db.run('DELETE FROM class_materials WHERE module_id = ?', mid);
      db.run('DELETE FROM class_modules WHERE id = ?', mid);
    });
    audit(user, 'module_delete', `Xóa học phần #${mid}: ${existing.title}`, ip);
    return { ok: true };
  });

  route('POST', '/api/classes/:id/materials', STAFF, ({ user, params, body, ip }) => {
    const id = Number(params.id);
    if (!teacherClassIds(user).includes(id)) fail(403, 'Bạn không phụ trách lớp này.');
    const moduleId = Number(body.moduleId);
    const mod = db.get('SELECT id FROM class_modules WHERE id = ? AND class_id = ? AND school_id = ?', moduleId, id, user.school_id);
    if (!mod) fail(400, 'Chọn học phần hợp lệ.');
    const title = String(body.title ?? '').trim();
    if (!title) fail(400, 'Nhập tiêu đề tài liệu.');
    const kind = ['doc', 'video', 'link', 'note'].includes(body.kind) ? body.kind : 'doc';
    const summary = String(body.summary ?? '').trim();
    const content = String(body.content ?? '').trim();
    const topicCode = body.topicCode && TOPIC_BY_CODE[body.topicCode] ? String(body.topicCode) : null;
    const maxSort = Number(db.get('SELECT COALESCE(MAX(sort_order), 0) m FROM class_materials WHERE module_id = ?', moduleId)?.m || 0);
    const r = db.run(
      'INSERT INTO class_materials (school_id, class_id, module_id, kind, title, summary, content, topic_code, sort_order, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      user.school_id, id, moduleId, kind, title, summary, content, topicCode, maxSort + 1, user.id, now(),
    );
    audit(user, 'material_create', `Lớp #${id} / Học phần #${moduleId}: ${title}`, ip);
    return { id: Number(r.lastInsertRowid), module_id: moduleId, kind, title, summary, content, topic_code: topicCode, sort_order: maxSort + 1, created_at: now() };
  });

  route('DELETE', '/api/classes/:id/materials/:matId', STAFF, ({ user, params, ip }) => {
    const id = Number(params.id);
    const matId = Number(params.matId);
    if (!teacherClassIds(user).includes(id)) fail(403, 'Bạn không phụ trách lớp này.');
    const existing = db.get('SELECT * FROM class_materials WHERE id = ? AND class_id = ? AND school_id = ?', matId, id, user.school_id);
    if (!existing) fail(404, 'Không tìm thấy tài liệu.');
    db.tx(() => {
      db.run('DELETE FROM student_material_views WHERE material_id = ?', matId);
      db.run('DELETE FROM class_materials WHERE id = ?', matId);
    });
    audit(user, 'material_delete', `Xóa tài liệu #${matId}: ${existing.title}`, ip);
    return { ok: true };
  });

  route('POST', '/api/classes/:id/announcements', STAFF, ({ user, params, body, ip }) => {
    const id = Number(params.id);
    if (!teacherClassIds(user).includes(id)) fail(403, 'Bạn không phụ trách lớp này.');
    const title = String(body.title ?? '').trim();
    const content = String(body.body ?? '').trim();
    if (!title || !content) fail(400, 'Nhập tiêu đề và nội dung thông báo.');
    const pinned = body.pinned ? 1 : 0;
    const createdAt = now();
    const r = db.run(
      'INSERT INTO class_announcements (school_id, class_id, title, body, pinned, created_by, created_at) VALUES (?,?,?,?,?,?,?)',
      user.school_id, id, title, content, pinned, user.id, createdAt,
    );
    audit(user, 'announcement_create', `Lớp #${id}: ${title}`, ip);
    return { id: Number(r.lastInsertRowid), title, body: content, pinned: !!pinned, created_at: createdAt, author_name: user.display_name };
  });

  route('DELETE', '/api/classes/:id/announcements/:annId', STAFF, ({ user, params, ip }) => {
    const id = Number(params.id);
    const annId = Number(params.annId);
    if (!teacherClassIds(user).includes(id)) fail(403, 'Bạn không phụ trách lớp này.');
    const existing = db.get('SELECT * FROM class_announcements WHERE id = ? AND class_id = ? AND school_id = ?', annId, id, user.school_id);
    if (!existing) fail(404, 'Không tìm thấy thông báo.');
    db.run('DELETE FROM class_announcements WHERE id = ?', annId);
    audit(user, 'announcement_delete', `Xóa thông báo #${annId}: ${existing.title}`, ip);
    return { ok: true };
  });

  route('PATCH', '/api/assignments/:id/module', STAFF, ({ user, params, body }) => {
    const aid = Number(params.id);
    const a = db.get('SELECT id, class_id FROM assignments WHERE id = ? AND school_id = ?', aid, user.school_id);
    if (!a || !teacherClassIds(user).includes(a.class_id)) fail(404, 'Không tìm thấy bài giao.');
    const moduleId = body.moduleId ? Number(body.moduleId) : null;
    if (moduleId) {
      const mod = db.get('SELECT id FROM class_modules WHERE id = ? AND class_id = ?', moduleId, a.class_id);
      if (!mod) fail(400, 'Học phần không thuộc lớp này.');
    }
    db.run('UPDATE assignments SET module_id = ? WHERE id = ?', moduleId, aid);
    return { ok: true, moduleId };
  });

  route('POST', '/api/assignments', STAFF, ({ user, body, ip }) => {
    // Recover a previous assignment before recomputing plans against a changed roster.
    // Current authorization still applies; this path never creates or changes a row.
    if (body.requestKey != null) {
      const receipt = replayQuickExam(db, user, 'assign', body.requestKey, body, fail)?.result;
      if (receipt) {
        const allowed = new Set(teacherClassIds(user));
        if (!receipt.ids?.length || receipt.ids.some(id => {
          const row = db.get('SELECT class_id FROM assignments WHERE id=? AND school_id=?', id, user.school_id);
          return !row || !allowed.has(row.class_id);
        })) fail(404, 'Không tìm thấy bài đã giao hoặc bạn không còn quyền quản lý.');
        return receipt;
      }
    }
    const examId = posInt(body.examId);
    const exam = examId ? db.get('SELECT * FROM exams WHERE id = ? AND school_id = ?', examId, user.school_id) : null;
    if (!exam || exam.trashed_at || (user.role !== 'admin' && exam.visibility !== 'school' && exam.created_by !== user.id)) fail(400, 'Chọn đề để giao.');
    const classIds = [...new Set((Array.isArray(body.classIds) ? body.classIds : [body.classId]).map(Number))];
    if (classIds.some(id => !Number.isSafeInteger(id) || id <= 0)) fail(400, 'Mã lớp không hợp lệ.');
    if (!classIds.length) fail(400, 'Chọn ít nhất một lớp.');
    const mine = teacherClassIds(user);
    for (const c of classIds) { if (!mine.includes(c)) fail(403, 'Bạn chỉ giao đề cho lớp mình phụ trách.'); requireActiveClass(c); }
    const maxAttempts = body.maxAttempts ?? 1;
    if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10) fail(400, 'Số lượt làm phải từ 1 đến 10.');
    const lifecycle = body.lifecycle ?? 'published';
    if (!['draft', 'published'].includes(lifecycle)) fail(400, 'Trạng thái tạo bài không hợp lệ.');
    if (maxAttempts > 1 && body.writtenWork === true) fail(400, 'Bài có nộp tự luận chỉ hỗ trợ một lượt.');
    const mode = body.mode === 'homework' ? 'homework' : 'exam';
    const openAt = body.openAt == null ? now() : Number(body.openAt);
    const closeAt = body.closeAt == null ? openAt + 7 * 86400000 : Number(body.closeAt);
    if (!Number.isSafeInteger(openAt) || !Number.isSafeInteger(closeAt) || openAt <= 0 || closeAt <= openAt) fail(400, 'Giờ đóng phải sau giờ mở.');
    const duration = body.durationMin == null ? exam.duration_min : Number(body.durationMin);
    if (!Number.isInteger(duration) || duration < 5 || duration > 600) fail(400, 'Thời gian làm bài từ 5 đến 600 phút.');
    const codes = exam.variants.map((v) => v.code);
    const variantMode = body.variantMode === 'list' ? 'list' : body.variantMode === 'per_student' ? 'per_student' : 'random';
    const list = variantMode === 'list' && body.variantList && typeof body.variantList === 'object' ? body.variantList : {};
    const requestedModuleId = body.moduleId ? Number(body.moduleId) : null;
    const sharedExam = body.sharedExam === true;
    if (sharedExam && classIds.length < 2) fail(400, 'Chọn ít nhất hai lớp cho kỳ thi chung.');
    const targetedAudience = body.studentIds !== undefined;
    if (targetedAudience && (!Array.isArray(body.studentIds) || !body.studentIds.length ||
        body.studentIds.length > 5000 || body.studentIds.some(id => !Number.isSafeInteger(id) || id <= 0))) {
      fail(400, 'Chọn ít nhất một học sinh hợp lệ.');
    }
    const requested = new Set(targetedAudience ? body.studentIds : []);
    const coveredStudents = new Set();
    const plans = classIds.map((c) => {
      const studentIds = classStudents(c).map(r => r.id).filter(id => !targetedAudience || requested.has(id));
      if (sharedExam && studentIds.some(id => coveredStudents.has(id))) {
        fail(400, 'Kỳ thi chung cần danh sách không trùng học sinh giữa các lớp.');
      }
      if ((targetedAudience || sharedExam) && !studentIds.length) fail(400, 'Mỗi lớp được chọn cần có ít nhất một học sinh nhận bài.');
      for (const id of studentIds) coveredStudents.add(id);
      const target = targetedAudience || sharedExam ? JSON.stringify(studentIds) : null;
      const own = Object.fromEntries(Object.entries(list).filter(([sid]) => studentIds.includes(Number(sid))));
      if (variantMode === 'per_student') return { target, variants: {} };
      const res = assignVariants({ studentIds, codes, mode: variantMode, seed: `${exam.id}-${c}-${body.variantSeed ?? now()}`, list: own });
      if (res.errors.length) fail(400, res.errors.join(' '));
      return { target, variants: res.map };
    });
    if (targetedAudience && [...requested].some(id => !coveredStudents.has(id))) fail(400, 'Có học sinh không thuộc lớp nhận bài hoặc không còn hoạt động.');
    const covered = new Set(plans.flatMap(({ variants }) => Object.keys(variants)));
    for (const sid of Object.keys(list)) if (!covered.has(String(sid))) fail(400, `Học sinh #${sid} không thuộc lớp được giao.`);
    const defaultResultPolicy = mode === 'exam' ? 'score_only_until_close' : 'after_submit';
    const showResultPolicy = sharedExam || maxAttempts > 1 ? 'after_close' : ['after_submit', 'score_only_until_close', 'after_close'].includes(body.showResult)
      ? body.showResult
      : defaultResultPolicy;
    const result = db.tx(() => {
      const replay = replayQuickExam(db, user, 'assign', body.requestKey, body, fail);
      if (replay?.result) return replay.result;
      const sharedExamId = sharedExam ? Number(db.run('INSERT INTO shared_exams (school_id) VALUES (?)', user.school_id).lastInsertRowid) : null;
      const created = classIds.map((c, i) => {
        const modOk = requestedModuleId ? db.get('SELECT id FROM class_modules WHERE id = ? AND class_id = ?', requestedModuleId, c)?.id ?? null : null;
        return Number(
          db.run(
            'INSERT INTO assignments (school_id, exam_id, class_id, mode, title, open_at, close_at, duration_min, show_result, created_by, created_at, variant_mode, variant_map_json, module_id, written_work, target_json, max_attempts, lifecycle, shared_exam_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
            user.school_id, exam.id, c, mode, String(body.title || exam.title), openAt, closeAt, duration, showResultPolicy, user.id, now(), variantMode, JSON.stringify(plans[i].variants), modOk, mode === 'homework' && body.writtenWork === true ? 1 : 0, plans[i].target, maxAttempts, lifecycle, sharedExamId,
          ).lastInsertRowid,
        );
      });
      audit(user, 'assignment_create', `đề #${exam.id} → lớp ${classIds.join(',')}`, ip);
      return recordQuickExam(db, user, 'assign', body.requestKey, replay, { ids: created, ...(sharedExamId ? { sharedExamId } : {}) });
    });
    return result;
  });

  function distributionAssignment(user, id) {
    const assignment = db.get('SELECT id, class_id, close_at, lifecycle, shared_exam_id FROM assignments WHERE id = ? AND school_id = ?', posInt(id), user.school_id);
    if (!assignment || !teacherClassIds(user).includes(assignment.class_id)) fail(404, 'Không tìm thấy bài giao.');
    return assignment;
  }

  function sharedExamAssignments(user, id) {
    const group = db.get('SELECT id FROM shared_exams WHERE id = ? AND school_id = ?', id, user.school_id);
    const rows = group ? db.all(`SELECT a.id, a.class_id, a.close_at, a.lifecycle, c.name AS className, a.title
      FROM assignments a JOIN classes c ON c.id = a.class_id WHERE a.shared_exam_id = ? AND a.school_id = ? ORDER BY a.id`, id, user.school_id) : [];
    const allowed = new Set(teacherClassIds(user));
    if (!rows.length || rows.some(row => !allowed.has(row.class_id))) fail(404, 'Không tìm thấy kỳ thi chung.');
    return rows;
  }

  route('GET', '/api/shared-exams', STAFF, ({ user }) => ({
    exams: db.all(`SELECT grouped.id, first.id AS assignmentId, first.class_id AS classId, first.title, first.lifecycle,
          first.open_at AS openAt, first.close_at AS closeAt, grouped.classCount
        FROM (
          SELECT a.shared_exam_id AS id, MIN(a.id) AS firstId, COUNT(*) AS classCount
          FROM assignments a JOIN shared_exams e ON e.id = a.shared_exam_id
          WHERE a.school_id = ? AND e.school_id = a.school_id
          GROUP BY a.shared_exam_id
          HAVING SUM(CASE WHEN a.class_id NOT IN (SELECT value FROM json_each(?)) THEN 1 ELSE 0 END) = 0
        ) grouped JOIN assignments first ON first.id = grouped.firstId
        ORDER BY grouped.id DESC LIMIT 100`, user.school_id, JSON.stringify(teacherClassIds(user))),
  }));

  route('GET', '/api/shared-exams/:id', STAFF, ({ user, params }) => {
    const classes = sharedExamAssignments(user, posInt(params.id));
    return { title: classes[0].title, lifecycle: classes[0].lifecycle, classes };
  });

  route('POST', '/api/assignments/:id/lifecycle', STAFF, ({ user, params, body, ip }) => {
    const a = distributionAssignment(user, params.id);
    const rows = a.shared_exam_id ? sharedExamAssignments(user, a.shared_exam_id) : [a];
    const action = body?.action;
    if (!['publish', 'cancel'].includes(action)) fail(400, 'Chọn phát hành hoặc hủy bài giao.');
    const next = action === 'publish' ? 'published' : 'cancelled';
    db.tx(() => {
      for (const item of rows) {
        if (item.lifecycle === next) continue;
        if (item.lifecycle === 'cancelled') fail(409, 'Bài giao đã hủy.');
        if (action === 'publish') {
          requireActiveClass(item.class_id);
          if (item.close_at <= now()) fail(409, 'Hãy gia hạn bài trước khi phát hành.');
        } else if (db.get('SELECT 1 FROM attempts WHERE assignment_id = ? LIMIT 1', item.id) ||
            db.get('SELECT 1 FROM written_work_submissions WHERE assignment_id = ? LIMIT 1', item.id)) {
          fail(409, 'Không thể hủy bài đã có lượt làm.');
        }
        db.run('UPDATE assignments SET lifecycle = ? WHERE id = ?', next, item.id);
        if (action === 'cancel') db.run('DELETE FROM assignment_links WHERE assignment_id = ?', item.id);
        audit(user, 'assignment_lifecycle', null, ip, { target: `assignment:${item.id}`, old: { lifecycle: item.lifecycle }, new: { lifecycle: next } });
      }
    });
    return { lifecycle: next };
  });

  route('GET', '/api/assignments/:id/distribution-link', STAFF, ({ user, params }) => {
    const a = distributionAssignment(user, params.id);
    const link = db.get('SELECT expires_at FROM assignment_links WHERE assignment_id = ?', a.id);
    const archived = db.get('SELECT archived_at FROM classes WHERE id = ?', a.class_id)?.archived_at;
    const expiresAt = link ? Math.min(link.expires_at, a.close_at) : null;
    return { active: a.lifecycle === 'published' && !archived && expiresAt !== null && expiresAt >= now(), expiresAt };
  });

  route('POST', '/api/assignments/:id/distribution-link', STAFF, ({ user, params, ip }) => {
    const a = distributionAssignment(user, params.id);
    requireActiveClass(a.class_id);
    if (a.lifecycle !== 'published' || a.close_at <= now()) fail(409, 'Chỉ tạo liên kết cho bài đã phát hành và còn hạn.');
    const token = randomBytes(32).toString('base64url');
    const hash = createHash('sha256').update(token).digest('hex');
    db.tx(() => {
      db.run(`INSERT INTO assignment_links (assignment_id, token_hash, expires_at) VALUES (?, ?, ?)
        ON CONFLICT(assignment_id) DO UPDATE SET token_hash = excluded.token_hash, expires_at = excluded.expires_at`, a.id, hash, a.close_at);
      audit(user, 'assignment_link_issue', null, ip, { target: `assignment:${a.id}` });
    });
    return { active: true, distributionToken: token, expiresAt: a.close_at };
  });

  route('PUT', '/api/assignments/:id/distribution-link', STAFF, ({ user, params, body, ip }) => {
    const a = distributionAssignment(user, params.id);
    if (body?.revoke !== true) fail(400, 'Chọn thu hồi liên kết.');
    db.tx(() => {
      const result = db.run('DELETE FROM assignment_links WHERE assignment_id = ?', a.id);
      if (result.changes) audit(user, 'assignment_link_revoke', null, ip, { target: `assignment:${a.id}` });
    });
    return { active: false, expiresAt: null };
  });

  route('POST', '/api/assignments/:id/release-results', STAFF, ({ user, params, ip }) => {
    const asgId = posInt(params.id);
    const a = asgId ? db.get('SELECT * FROM assignments WHERE id = ? AND school_id = ?', asgId, user.school_id) : null;
    if (!a || !teacherClassIds(user).includes(a.class_id)) fail(404, 'Không tìm thấy bài giao.');
    if (a.shared_exam_id) fail(409, 'Kỳ thi chung công bố theo lịch đã đặt.');
    if (a.lifecycle !== 'published' || (a.max_attempts > 1 && now() <= a.close_at + SAVE_GRACE_MS)) fail(409, 'Bài nhiều lượt chỉ công bố đáp án sau khi đóng.');
    db.run("UPDATE assignments SET show_result = 'after_submit' WHERE id = ?", a.id);
    audit(user, 'assignment_release_results', `công bố đáp án bài giao #${a.id}`, ip, { target: `assignment:${a.id}` });
    return { ok: true, showResult: 'after_submit' };
  });

  route('GET', '/api/assignments/:id/variants', STAFF, ({ user, params }) => {
    const a = db.get('SELECT * FROM assignments WHERE id = ? AND school_id = ?', params.id, user.school_id);
    if (!a || !teacherClassIds(user).includes(a.class_id)) fail(404, 'Không tìm thấy bài giao.');
    const students = targeted(a, classStudents(a.class_id));
    return { mode: a.variant_mode, students: students.map((s) => ({ id: s.id, name: s.display_name, code: a.variant_map?.[s.id] ?? null })) };
  });

  // ---- VIỆC CẦN XỬ LÝ CỦA GIÁO VIÊN ----
  function teacherTodo(user, ids, assignments) {
    const t = now();
    const items = [];
    const inList = ids.map(() => '?').join(',');
    if (ids.length) {
      const appeals = db.all(
        `SELECT p.id, a.class_id, c.name class_name, a.id assignment_id, a.title FROM score_appeals p
         JOIN attempts t ON t.id = p.attempt_id JOIN assignments a ON a.id = t.assignment_id JOIN classes c ON c.id = a.class_id
         WHERE p.school_id = ? AND p.status = 'open' AND a.class_id IN (${inList}) ORDER BY p.created_at`,
        user.school_id, ...ids,
      );
      const byClass = {};
      for (const ap of appeals) (byClass[ap.class_id] ??= { ...ap, n: 0 }).n++;
      for (const g of Object.values(byClass)) {
        items.push({ kind: 'appeal', priority: 1, label: `${g.n} khiếu nại điểm chờ trả lời`, meta: `Lớp ${g.class_name}`, href: `/lop/${g.class_id}/ket-qua?view=appeals` });
      }
      const asgs = assignments ?? db.all(`SELECT a.*, c.name class_name FROM assignments a JOIN classes c ON c.id = a.class_id WHERE a.lifecycle = 'published' AND a.class_id IN (${inList})`, ...ids);
      for (const a of asgs) {
        const students = a.students ?? targeted(a, classStudents(a.class_id)).length;
        const submitted = a.submitted ?? db.get("SELECT COUNT(*) n FROM assignment_latest_attempts WHERE assignment_id = ? AND status != 'in_progress'", a.id).n;
        const missing = Math.max(0, students - submitted);
        if (a.open_at <= t && a.close_at > t && a.close_at - t <= 48 * 3600000 && missing > 0) {
          items.push({ kind: 'closing', priority: 2, label: `${a.title}: còn ${missing}/${students} em chưa nộp`, meta: `Lớp ${gName(a.class_name)} · đóng ${new Date(a.close_at).toISOString()}`, closeAt: a.close_at, href: `/lop/${a.class_id}/ket-qua/${a.id}` });
        }
        if (a.close_at <= t && t - a.close_at <= 7 * 86400000 && submitted > 0) {
          const avg = assignments ? a.avg : db.get("SELECT AVG(score10) v FROM assignment_latest_attempts WHERE assignment_id = ? AND status != 'in_progress'", a.id).v;
          items.push({ kind: 'review', priority: 3, label: `Xem kết quả: ${a.title}`, meta: `Lớp ${a.class_name} · ${submitted}/${students} bài · TB ${avg === null ? '—' : (Math.round(avg * 100) / 100).toString().replace('.', ',')}`, href: `/lop/${a.class_id}/ket-qua/${a.id}` });
        }
      }
    }
    if (user.role === 'admin') {
      const drafts = db.get(
        "SELECT COUNT(*) n FROM questions WHERE school_id = ? AND status = 'draft'",
        user.school_id,
      ).n;
      if (drafts > 0) items.push({ kind: 'drafts', priority: 4, label: `${drafts} câu nháp chờ duyệt`, meta: 'Ngân hàng câu hỏi', href: '/ngan-hang' });
      const jobs = ctx.importJobs.list(user).filter((j) => j.state === 'completed' && !(j.savedIds?.length));
      if (jobs.length) items.push({ kind: 'import', priority: 5, label: `${jobs.length} file đã tách xong chờ đối chiếu`, meta: jobs.slice(0, 2).map((j) => j.name).join(', '), href: '/nhap-de' });
    }
    items.sort((x, y) => x.priority - y.priority || (x.closeAt ?? 0) - (y.closeAt ?? 0));
    return items;
  }

  route('GET', '/api/teacher/todo', STAFF, ({ user }) => ({ items: teacherTodo(user, teacherClassIds(user)) }));

  function gName(n) {
    return n || '';
  }

  function listAssignments(ids) {
    if (!ids.length) return [];
    sweepExpired(`AND assignment_id IN (SELECT id FROM assignments WHERE class_id IN (${ids.map(() => '?').join(',')}))`, ...ids);
    return db.all(
      `SELECT a.*, c.name class_name,
        (SELECT COUNT(DISTINCT s.id) FROM users s WHERE s.school_id = a.school_id AND s.role='student' AND s.active = 1 AND (EXISTS (SELECT 1 FROM class_members m WHERE m.student_id = s.id AND m.class_id = a.class_id) OR (s.class_id = a.class_id AND NOT EXISTS (SELECT 1 FROM class_members m WHERE m.student_id = s.id))) AND (a.target_json IS NULL OR EXISTS (SELECT 1 FROM json_each(a.target_json) target WHERE target.value = s.id))) students,
        (SELECT COUNT(*) FROM assignment_latest_attempts t WHERE t.assignment_id = a.id AND t.status != 'in_progress') submitted,
        (SELECT COUNT(*) FROM assignment_latest_attempts t WHERE t.assignment_id = a.id AND t.status = 'in_progress') doing,
        (SELECT AVG(score10) FROM assignment_latest_attempts t WHERE t.assignment_id = a.id AND t.status != 'in_progress') avg
       FROM assignments a JOIN classes c ON c.id = a.class_id WHERE a.class_id IN (${ids.map(() => '?').join(',')}) ORDER BY a.open_at DESC`,
      ...ids,
    );
  }

  route('GET', '/api/assignments', STAFF, ({ user, query }) => ({ assignments: listAssignments(selectedClassIds(user, query.classId)) }));

  route('GET', '/api/teacher/overview', STAFF, ({ user }) => {
    const allowedIds = teacherClassIds(user);
    const empty = {
      classes: [], assignments: [], todo: [], recentExams: [],
      metrics: { classCount: 0, studentCount: 0, pendingAppeals: 0, pendingWritten: 0, completionRate: null, openCount: 0, upcomingCount: 0, closedCount: 0, todoCount: 0 },
    };
    if (!allowedIds.length) return empty;
    const allowedSlots = allowedIds.map(() => '?').join(',');
    const classes = db.all(
      `SELECT c.id, c.name, c.grade,
         (SELECT COUNT(*) FROM users s WHERE s.school_id = c.school_id AND s.role = 'student' AND s.active = 1
           AND ((s.class_id = c.id AND NOT EXISTS (SELECT 1 FROM class_members m WHERE m.student_id = s.id)) OR EXISTS (SELECT 1 FROM class_members m WHERE m.class_id = c.id AND m.student_id = s.id))) students
       FROM classes c WHERE c.school_id = ? AND c.archived_at IS NULL AND c.id IN (${allowedSlots}) ORDER BY c.name, c.id`,
      user.school_id, ...allowedIds,
    );
    const ids = classes.map(c => c.id);
    if (!ids.length) return empty;
    const slots = ids.map(() => '?').join(',');
    const listed = listAssignments(ids).filter(a => a.lifecycle === 'published');
    const t = now();
    const currentCounts = db.all(
      `SELECT a.id, COUNT(*) submitted, AVG(t.score10) avg
       FROM assignment_latest_attempts t JOIN assignments a ON a.id = t.assignment_id JOIN users s ON s.id = t.student_id
       WHERE a.school_id = ? AND a.class_id IN (${slots}) AND a.open_at <= ?
         AND t.status IN ('submitted', 'auto_submitted') AND s.school_id = a.school_id AND s.role = 'student' AND s.active = 1
         AND ((s.class_id = a.class_id AND NOT EXISTS (SELECT 1 FROM class_members m WHERE m.student_id = s.id))
           OR EXISTS (SELECT 1 FROM class_members m WHERE m.student_id = s.id AND m.class_id = a.class_id))
         AND (a.target_json IS NULL OR EXISTS (SELECT 1 FROM json_each(a.target_json) target WHERE target.value = s.id))
       GROUP BY a.id`,
      user.school_id, ...ids, t,
    );
    const byAssignment = new Map(currentCounts.map(row => [row.id, row]));
    const assignments = listed.map(a => ({
      ...a, submitted: byAssignment.get(a.id)?.submitted ?? 0, avg: byAssignment.get(a.id)?.avg ?? null,
    }));
    const todo = teacherTodo(user, ids, assignments);
    const opened = assignments.filter(a => a.open_at <= t && a.close_at >= t);
    const upcoming = assignments.filter(a => a.open_at > t).sort((a, b) => a.open_at - b.open_at);
    const closed = assignments.filter(a => a.close_at < t);
    const eligible = [...opened, ...closed];
    const targetCount = eligible.reduce((sum, a) => sum + a.students, 0);
    const completed = eligible.reduce((sum, a) => sum + a.submitted, 0);
    const studentCount = db.get(
      `SELECT COUNT(*) n FROM users s WHERE s.school_id = ? AND s.role = 'student' AND s.active = 1 AND
       ((s.class_id IN (${slots}) AND NOT EXISTS (SELECT 1 FROM class_members m WHERE m.student_id = s.id)) OR EXISTS (SELECT 1 FROM class_members m WHERE m.student_id = s.id AND m.class_id IN (${slots})))`,
      user.school_id, ...ids, ...ids,
    ).n;
    const pendingAppeals = db.get(
      `SELECT COUNT(*) n FROM score_appeals p JOIN attempts t ON t.id = p.attempt_id JOIN assignments a ON a.id = t.assignment_id
       WHERE p.school_id = ? AND p.status = 'open' AND a.class_id IN (${slots})`, user.school_id, ...ids,
    ).n;
    const pendingWritten = db.get(
      `SELECT COUNT(*) n FROM written_work_submissions w JOIN assignments a ON a.id = w.assignment_id
       WHERE w.school_id = ? AND w.graded_at IS NULL AND a.class_id IN (${slots})`, user.school_id, ...ids,
    ).n;
    const recentExams = db.all(
      `SELECT e.id, e.title FROM exams e JOIN assignments a ON a.exam_id = e.id WHERE
       e.school_id = ? AND e.trashed_at IS NULL AND (e.created_by = ? OR e.visibility = 'school' OR ? = 'admin')
       AND a.lifecycle = 'published' AND a.class_id IN (${slots}) GROUP BY e.id ORDER BY MAX(a.created_at) DESC, e.id DESC LIMIT 5`,
      user.school_id, user.id, user.role, ...ids,
    );
    const preview = [...opened.slice(0, 6), ...upcoming.slice(0, 6), ...closed.slice(0, 6)].map(a => ({
      id: a.id, title: a.title, class_id: a.class_id, class_name: a.class_name,
      open_at: a.open_at, close_at: a.close_at, students: a.students, submitted: a.submitted, avg: a.avg,
    }));
    return {
      now: t, classes: classes.slice(0, 5), assignments: preview, todo: todo.slice(0, 4), recentExams,
      metrics: {
        classCount: classes.length, studentCount, pendingAppeals, pendingWritten,
        completionRate: targetCount ? Math.round(100 * completed / targetCount) : null,
        openCount: opened.length, upcomingCount: upcoming.length, closedCount: closed.length, todoCount: todo.length,
      },
    };
  });

  function writtenAssignment(user, id) {
    const a = db.get('SELECT * FROM assignments WHERE id = ? AND school_id = ? AND written_work = 1 AND mode = ?', id, user.school_id, 'homework');
    if (!a || !teacherClassIds(user).includes(a.class_id)) fail(404, 'Không tìm thấy bài tự luận.');
    return a;
  }
  route('GET', '/api/assignments/:id/written-work', STAFF, ({ user, params }) => {
    const a = writtenAssignment(user, params.id);
    const submitted = db.all('SELECT w.student_id, u.display_name name, w.filename, w.submitted_at, w.score, w.feedback, w.graded_at FROM written_work_submissions w JOIN users u ON u.id=w.student_id WHERE w.assignment_id=? AND w.school_id=? ORDER BY w.submitted_at DESC', a.id, user.school_id);
    const students = targeted(a, classStudents(a.class_id));
    const byId = new Map(submitted.map(r => [r.student_id, r]));
    return { rows: [...submitted, ...students.filter(s => !byId.has(s.id)).map(s => ({ student_id: s.id, name: s.display_name, submitted_at: null }))] };
  });
  route('GET', '/api/assignments/:id/written-work/:studentId/file', STAFF, ({ user, params, ip }) => {
    const a = writtenAssignment(user, params.id);
    const w = db.get('SELECT filename,mime,data FROM written_work_submissions WHERE assignment_id=? AND student_id=? AND school_id=?', a.id, Number(params.studentId), user.school_id);
    if (!w) fail(404, 'Chưa có bài nộp.');
    audit(user, 'written_work_download', `#${a.id}/${params.studentId}`, ip);
    return { __file: { name: w.filename, type: w.mime, data: Buffer.from(w.data) } };
  });
  route('POST', '/api/assignments/:id/written-work/:studentId/grade', STAFF, ({ user, params, body, ip }) => {
    const a = writtenAssignment(user, params.id);
    const w = db.get('SELECT score,feedback FROM written_work_submissions WHERE assignment_id=? AND student_id=? AND school_id=?', a.id, Number(params.studentId), user.school_id);
    if (!w) fail(404, 'Chưa có bài nộp.');
    const score = Number(body.score);
    if (body.score == null || body.score === '' || !Number.isFinite(score) || score < 0 || score > 10) fail(400, 'Điểm tự luận từ 0 đến 10.');
    const feedback = String(body.feedback ?? '').trim().slice(0, 2000);
    const rounded = Math.round(score * 100) / 100;
    db.run('UPDATE written_work_submissions SET score=?, feedback=?, graded_by=?, graded_at=? WHERE assignment_id=? AND student_id=? AND school_id=?', rounded, feedback, user.id, now(), a.id, Number(params.studentId), user.school_id);
    audit(user, 'written_work_grade', `#${a.id}/${params.studentId}`, ip, { old: { score: w.score }, new: { score: rounded } });
    return { ok: true };
  });

  route('GET', '/api/assignments/:id/report', STAFF, ({ user, params, ip }) => {
    const a = db.get('SELECT a.*, c.name class_name FROM assignments a JOIN classes c ON c.id = a.class_id WHERE a.id = ? AND a.school_id = ?', params.id, user.school_id);
    if (!a || !teacherClassIds(user).includes(a.class_id)) fail(404, 'Không tìm thấy bài giao.');
    sweepExpired('AND assignment_id = ?', a.id);
    const exam = db.get('SELECT * FROM exams WHERE id = ?', a.exam_id);
    const students = targeted(a, classStudents(a.class_id));
    const atts = db.all('SELECT * FROM assignment_latest_attempts WHERE assignment_id = ?', a.id);
    const byStudent = Object.fromEntries(atts.map((t) => [t.student_id, t]));
    const done = atts.filter((t) => t.status !== 'in_progress');
    const qmap = exam.snapshot;
    const sorted = done.slice().sort((x, y) => y.score10 - x.score10);
    const k = Math.max(1, Math.round(sorted.length * 0.27));
    const upper = sorted.slice(0, k);
    const lower = sorted.slice(-k);
    const itemScore = (t, qid) => {
      const it = t.result?.items?.find((x) => x.qid === qid);
      return it ? it.points / it.max : 0;
    };
    const items = exam.items.map((it) => {
      const q = qmap[it.qid];
      const p = done.length ? done.reduce((s, t) => s + itemScore(t, it.qid), 0) / done.length : null;
      const disc = sorted.length >= 4 ? upper.reduce((s, t) => s + itemScore(t, it.qid), 0) / k - lower.reduce((s, t) => s + itemScore(t, it.qid), 0) / k : null;
      let choices = null;
      if (q.type === 'mcq') {
        choices = [0, 0, 0, 0, 0];
        for (const t of done) {
          const layoutItem = t.layout.find((x) => x.qid === it.qid);
          const r = toOriginalResponse(layoutItem, t.responses?.[it.qid]);
          if (Number.isInteger(r)) choices[r]++;
          else choices[4]++;
        }
      }
      const secs = done.map((t) => Number(t.times?.[it.qid] ?? 0)).filter((x) => x > 0).sort((x, y) => x - y);
      const medianSec = secs.length ? secs[Math.floor(secs.length / 2)] : null;
      const flaggedBy = done.filter((t) => Array.isArray(t.flagged) && t.flagged.includes(it.qid)).length;
      const flags = [];
      if (p !== null && done.length >= 5 && p < 0.2) flags.push('Quá khó hoặc sai đáp án — kiểm tra lại');
      if (p !== null && done.length >= 5 && p > 0.95) flags.push('Quá dễ');
      if (disc !== null && disc < 0) flags.push('Độ phân biệt âm — học sinh giỏi sai nhiều hơn, nghi đáp án sai');
      if (choices && done.length >= 5) {
        const top = choices.slice(0, 4).map((n, i) => ({ n, i })).sort((x, y) => y.n - x.n)[0];
        if (top.i !== q.answer && top.n > choices[q.answer]) flags.push(`Phương án ${'ABCD'[top.i]} (gốc) được chọn nhiều hơn đáp án`);
      }
      if (choices && done.length >= 10) {
        const dead = choices.slice(0, 4).map((n, i) => ({ n, i })).filter((x) => x.i !== q.answer && x.n === 0);
        if (dead.length) flags.push(`Phương án nhiễu ${dead.map((x) => 'ABCD'[x.i]).join(', ')} (gốc) không ai chọn — nên thay bằng lỗi sai phổ biến hơn`);
      }
      if (done.length >= 5 && flaggedBy / done.length >= 0.3) flags.push(`${flaggedBy}/${done.length} em đánh dấu còn phân vân — nên chữa kỹ trên lớp`);
      return { qid: it.qid, type: q.type, topic: q.topic, level: q.level, stem: q.stem, options: q.options, answer: q.answer, p, disc, choices, flags, medianSec, flaggedBy };
    });
    const meds = items.map((x) => x.medianSec).filter((x) => x !== null).sort((x, y) => x - y);
    const examMedian = meds.length ? meds[Math.floor(meds.length / 2)] : null;
    if (examMedian && done.length >= 5) for (const x of items) if (x.medianSec !== null && x.medianSec >= Math.max(90, examMedian * 2.5)) x.flags.push(`Cả lớp làm lâu (trung vị ${Math.round(x.medianSec)} giây, gấp ${Math.round((x.medianSec / examMedian) * 10) / 10} lần câu khác)`);
    const errorCount = { concept: 0, formula: 0, transform: 0, careless: 0 };
    for (const t of done) for (const [kk, v] of Object.entries(t.diagnosis?.errorCount ?? {})) errorCount[kk] = (errorCount[kk] ?? 0) + v;
    const topicAgg = {};
    for (const t of done)
      for (const tp of t.diagnosis?.topics ?? []) {
        const x = (topicAgg[tp.topic] ??= { topic: tp.topic, name: tp.name, points: 0, max: 0 });
        x.points += tp.points;
        x.max += tp.max;
      }
    const hist = Array(11).fill(0);
    for (const t of done) hist[Math.min(10, Math.floor(t.score10))]++;
    audit(user, 'report_view', `bài giao #${a.id}`, ip);
    return {
      assignment: { id: a.id, classId: a.class_id, title: a.title, mode: a.mode, className: a.class_name, openAt: a.open_at, closeAt: a.close_at, durationMin: a.duration_min, examId: a.exam_id, writtenWork: Boolean(a.written_work), lifecycle: a.lifecycle, sharedExamId: a.shared_exam_id, maxAttempts: a.max_attempts, showResult: a.show_result || 'after_submit' },
      summary: {
        students: students.length,
        submitted: done.length,
        doing: atts.length - done.length,
        avg: done.length ? Math.round((done.reduce((s, t) => s + t.score10, 0) / done.length) * 100) / 100 : null,
        hist,
      },
      rows: students.map((s) => {
        const t = byStudent[s.id];
        const ev = t?.events ?? [];
        const resp = t?.responses ?? {};
        const answeredCount = t
          ? Object.values(resp).filter((v) => {
              if (v === null || v === undefined || v === '') return false;
              if (Array.isArray(v)) return v.some((x) => x !== null && x !== undefined);
              return true;
            }).length
          : 0;
        return {
          studentId: s.id,
          name: s.display_name,
          status: t ? t.status : 'not_started',
          score10: t && t.status !== 'in_progress' ? t.score10 : null,
          byPart: t?.result?.byPart ?? null,
          dominantError: t?.diagnosis?.dominantError ?? null,
          attemptId: t?.id ?? null,
          variantCode: t?.variant_code ?? null,
          startedAt: t?.started_at ?? null,
          deadlineAt: t?.deadline_at ?? null,
          lastSavedAt: t?.saved_at ?? null,
          answeredCount,
          totalItems: exam.items.length,
          signals: {
            hidden: ev.filter((e) => e.type === 'hidden' || e.type === 'blur').length,
            fullscreenExit: ev.filter((e) => e.type === 'fullscreen_exit').length,
            paste: ev.filter((e) => e.type === 'paste').length,
            secondDevice: ev.filter((e) => e.type === 'second_device').length,
            offline: ev.filter((e) => e.type === 'offline').length,
          },
          late: t?.late ? { at: t.late.at, accepted: !!t.late.accepted } : null,
        };
      }),
      items,
      errorCount,
      topics: Object.values(topicAgg).map((x) => ({ ...x, ratio: x.max ? x.points / x.max : 0 })).sort((x, y) => x.ratio - y.ratio),
    };
  });

  route('POST', '/api/attempts/:id/reopen', STAFF, ({ user, params, body, ip }) => {
    const { att } = staffAttempt(user, params.id, 'attempt_reopen', ip);
    requireActiveClass(db.get('SELECT class_id FROM assignments WHERE id = ?', att.assignment_id)?.class_id ?? 0);
    const reason = needReason(body);
    if (att.status === 'in_progress') fail(400, 'Bài đang làm, không cần mở lại.');
    const latest = db.get('SELECT id FROM assignment_latest_attempts WHERE assignment_id = ? AND student_id = ?', att.assignment_id, att.student_id);
    const assignment = db.get('SELECT max_attempts, close_at, shared_exam_id FROM assignments WHERE id = ?', att.assignment_id);
    if (latest?.id !== att.id || ((assignment?.max_attempts > 1 || assignment?.shared_exam_id) && now() > assignment.close_at)) fail(409, 'Không thể mở lại lượt cũ hoặc bài nhiều lượt đã đóng.');
    const minutes = Math.min(180, Math.max(5, Number(body.minutes) || 15));
    const requestedDeadline = now() + minutes * 60000;
    const deadline = (assignment?.max_attempts > 1 || assignment?.shared_exam_id) ? Math.min(requestedDeadline, assignment.close_at) : requestedDeadline;
    db.tx(() => {
      db.run('DELETE FROM evidence WHERE attempt_id = ?', att.id);
      db.run("UPDATE attempts SET status = 'in_progress', submitted_at = NULL, score10 = NULL, points = NULL, max_points = NULL, score_override = NULL, result_json = NULL, diagnosis_json = NULL, late_json = NULL, deadline_at = ? WHERE id = ?", deadline, att.id);
    });
    audit(user, 'attempt_reopen', `bài làm #${att.id}`, ip, { target: `attempt:${att.id}`, old: { status: att.status, score10: att.score10, deadline_at: att.deadline_at }, new: { status: 'in_progress', deadline_at: deadline }, reason });
    return { ok: true, deadlineAt: deadline };
  });

  route('POST', '/api/attempts/:id/score', STAFF, ({ user, params, body, ip }) => {
    const { att } = staffAttempt(user, params.id, 'score_edit', ip);
    const reason = needReason(body);
    if (att.status === 'in_progress') fail(400, 'Bài chưa nộp, chưa sửa điểm được.');
    const score = Number(body.score10);
    if (body.score10 === undefined || body.score10 === null || body.score10 === '' || !Number.isFinite(score) || score < 0 || score > 10) fail(400, 'Điểm phải từ 0 đến 10.');
    const score10 = Math.round(score * 100) / 100;
    const points = Math.round((score10 / 10) * (att.max_points ?? 0) * 100) / 100;
    db.run('UPDATE attempts SET score10 = ?, points = ?, score_override = ? WHERE id = ?', score10, points, score10, att.id);
    audit(user, 'score_edit', `bài làm #${att.id}`, ip, { target: `attempt:${att.id}`, old: { score10: att.score10, points: att.points }, new: { score10, points }, reason });
    return { ok: true, score10 };
  });

  route('POST', '/api/attempts/:id/extend', STAFF, ({ user, params, body, ip }) => {
    const { att } = staffAttempt(user, params.id, 'attempt_extend', ip);
    if (att.status !== 'in_progress') fail(400, 'Chỉ gia hạn được bài đang làm. Với bài đã nộp hãy mở lại.');
    if (!Number(body.minutes)) fail(400, 'Nhập số phút gia hạn.');
    const minutes = Math.min(120, Math.max(1, Number(body.minutes)));
    const requestedDeadline = (att.deadline_at ?? now()) + minutes * 60000;
    const assignment = db.get('SELECT max_attempts, close_at, shared_exam_id FROM assignments WHERE id = ?', att.assignment_id);
    const deadline = (assignment?.max_attempts > 1 || assignment?.shared_exam_id) ? Math.min(requestedDeadline, assignment.close_at) : requestedDeadline;
    if ((assignment?.max_attempts > 1 || assignment?.shared_exam_id) && (deadline <= now() || deadline <= att.deadline_at)) fail(409, 'Hạn lượt làm không được vượt quá giờ đóng bài nhiều lượt.');
    db.run('UPDATE attempts SET deadline_at = ? WHERE id = ?', deadline, att.id);
    audit(user, 'attempt_extend', `bài làm #${att.id} +${minutes} phút`, ip, { target: `attempt:${att.id}`, old: { deadline_at: att.deadline_at }, new: { deadline_at: deadline }, reason: body.reason });
    return { ok: true, deadlineAt: deadline };
  });

  route('POST', '/api/assignments/:id/extend', STAFF, ({ user, params, body, ip }) => {
    const a = db.get('SELECT * FROM assignments WHERE id = ?', params.id);
    if (!a) fail(404, 'Không tìm thấy bài giao.');
    const target = `assignment:${a.id}`;
    if (a.school_id !== user.school_id) deny(user, 'assignment_extend', target, 'Bài giao không thuộc trường của bạn.', ip);
    if (!teacherClassIds(user).includes(a.class_id)) deny(user, 'assignment_extend', target, 'Bạn không phụ trách lớp này.', ip);
    requireActiveClass(a.class_id);
    const rows = a.shared_exam_id ? sharedExamAssignments(user, a.shared_exam_id) : [a];
    if (a.lifecycle === 'cancelled' || (a.lifecycle === 'published' && (a.shared_exam_id || a.max_attempts > 1) && now() > a.close_at)) {
      fail(409, 'Không thể gia hạn bài đã hủy hoặc kỳ thi đã công bố kết quả.');
    }
    const closeAt = Number(body.closeAt) || a.close_at + Math.min(14 * 1440, Math.max(0, Number(body.minutes) || 0)) * 60000;
    if (!Number.isSafeInteger(closeAt) || rows.some(item => closeAt <= item.close_at)) fail(400, 'Giờ đóng mới phải sau giờ đóng hiện tại.');
    db.tx(() => {
      for (const item of rows) {
        requireActiveClass(item.class_id);
        db.run('UPDATE assignments SET close_at = ? WHERE id = ?', closeAt, item.id);
        db.run("UPDATE attempts SET deadline_at = ? WHERE assignment_id = ? AND status = 'in_progress' AND deadline_at = ?", closeAt, item.id, item.close_at);
        audit(user, 'assignment_extend', `bài giao #${item.id}`, ip, { target: `assignment:${item.id}`, old: { close_at: item.close_at }, new: { close_at: closeAt }, reason: body.reason });
      }
    });
    return { ok: true, closeAt };
  });

  // Bảng điểm CSV / Excel
  const STATUS_VI = { in_progress: 'Đang làm', submitted: 'Đã nộp', auto_submitted: 'Tự nộp khi hết giờ' };
  const fmtVn = (ms) => new Date(ms + 7 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
  const SCORE_HEAD = ['Họ tên', 'Tên đăng nhập', 'Mã đề', 'Trạng thái', 'Điểm', 'Nộp lúc'];
  function exportableAssignment(user, id, ip) {
    const a = db.get('SELECT * FROM assignments WHERE id = ?', id);
    if (!a) fail(404, 'Không tìm thấy bài giao.');
    const target = `assignment:${a.id}`;
    if (a.school_id !== user.school_id) deny(user, 'data_export', target, 'Bài giao không thuộc trường của bạn.', ip);
    if (!teacherClassIds(user).includes(a.class_id)) deny(user, 'data_export', target, 'Bạn không phụ trách lớp này.', ip);
    sweepExpired('AND assignment_id = ?', a.id);
    const cls = db.get('SELECT name FROM classes WHERE id = ?', a.class_id);
    const rows = targeted(
      a,
      db.all(
        `SELECT DISTINCT u.id, u.display_name, u.username, t.variant_code, t.status, t.score10, t.submitted_at
         FROM users u
         LEFT JOIN assignment_latest_attempts t ON t.student_id = u.id AND t.assignment_id = ?
         WHERE u.role = 'student' AND u.active = 1
           AND (u.id IN (SELECT student_id FROM class_members WHERE class_id = ?) OR u.class_id = ?)
         ORDER BY u.display_name`,
        a.id,
        a.class_id,
        a.class_id,
      ),
    );
    const table = rows.map((r) => {
      const done = r.status && r.status !== 'in_progress';
      return [r.display_name, r.username, r.variant_code ?? '', STATUS_VI[r.status] ?? 'Chưa làm', done ? r.score10 : '', done && r.submitted_at ? fmtVn(r.submitted_at) : ''];
    });
    return { a, cls, target, table };
  }

  route('GET', '/api/assignments/:id/export.csv', STAFF, ({ user, params, ip }) => {
    const { a, table, target } = exportableAssignment(user, params.id, ip);
    const csv = '\uFEFF' + [SCORE_HEAD.join(','), ...table.map((r) => r.map(safeCsvCell).join(','))].join('\r\n');
    audit(user, 'data_export', `điểm bài giao #${a.id} (CSV): ${table.length} dòng`, ip, { target });
    return { __file: { name: `diem-bai-giao-${a.id}.csv`, type: 'text/csv; charset=utf-8', data: Buffer.from(csv, 'utf8') } };
  });

  route('GET', '/api/assignments/:id/export.xlsx', STAFF, async ({ user, params, ip }) => {
    const { a, cls, table, target } = exportableAssignment(user, params.id, ip);
    const data = await buildXlsx([{ name: `Điểm ${cls.name}`, columns: SCORE_HEAD.map((h, i) => ({ header: h, width: [26, 18, 8, 20, 8, 17][i] })), rows: table }]);
    audit(user, 'data_export', `điểm bài giao #${a.id} (Excel): ${table.length} dòng`, ip, { target });
    return { __file: { name: `diem-bai-giao-${a.id}.xlsx`, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', data } };
  });

  // ---- khiếu nại điểm (giáo viên) ----
  route('GET', '/api/appeals', STAFF, ({ user, query }) => {
    const ids = selectedClassIds(user, query.classId);
    if (!ids.length) return { appeals: [] };
    const rows = db.all(
      `SELECT a.id, a.attempt_id, a.qid, a.reason, a.status, a.note, a.created_at, a.resolved_at, u.display_name student, s.title, s.score10, c.name class_name
       FROM score_appeals a JOIN attempts s ON s.id = a.attempt_id JOIN assignments g ON g.id = s.assignment_id JOIN classes c ON c.id = g.class_id JOIN users u ON u.id = a.student_id
       WHERE a.school_id = ? AND g.class_id IN (${ids.map(() => '?').join(',')}) ${query.status ? 'AND a.status = ?' : ''} ORDER BY (a.status = 'open') DESC, a.id DESC LIMIT 200`,
      user.school_id,
      ...ids,
      ...(query.status ? [String(query.status)] : []),
    );
    return { appeals: rows.map((a) => ({ id: a.id, attemptId: a.attempt_id, qid: a.qid, student: a.student, className: a.class_name, title: a.title, score10: a.score10, reason: a.reason, status: a.status, note: a.note, createdAt: a.created_at, resolvedAt: a.resolved_at })) };
  });

  route('POST', '/api/appeals/:id/resolve', STAFF, ({ user, params, body, ip }) => {
    const ap = db.get('SELECT * FROM score_appeals WHERE id = ?', params.id);
    if (!ap) fail(404, 'Không tìm thấy khiếu nại.');
    const target = `appeal:${ap.id}`;
    if (ap.school_id !== user.school_id) deny(user, 'appeal_resolve', target, 'Khiếu nại không thuộc trường của bạn.', ip);
    const att = db.get('SELECT * FROM attempts WHERE id = ?', ap.attempt_id);
    const asg = db.get('SELECT class_id FROM assignments WHERE id = ?', att.assignment_id);
    if (!teacherClassIds(user).includes(asg.class_id)) deny(user, 'appeal_resolve', target, 'Bạn không phụ trách lớp này.', ip);
    if (ap.status !== 'open') fail(400, 'Khiếu nại này đã được xử lý.');
    const note = needReason({ reason: body.note });
    if (!['accept', 'reject'].includes(body.decision)) fail(400, 'Chọn chấp nhận hoặc từ chối.');
    let old = null;
    let next = null;
    if (body.decision === 'accept') {
      old = { score10: att.score10, points: att.points };
      let points;
      let score10;
      if (body.creditQuestion) {
        if (ap.qid === null) fail(400, 'Khiếu nại không gắn với câu nào để cho điểm câu.');
        const item = att.result?.items?.find((x) => x.qid === ap.qid);
        if (!item) fail(400, 'Không tìm thấy kết quả câu này.');
        points = Math.round((att.points + (item.max - item.points) / 1000) * 1000) / 1000;
        score10 = att.max_points ? Math.round((points / att.max_points) * 10 * 100) / 100 : att.score10;
        const patched = { ...att.result, items: att.result.items.map((x) => (x.qid === ap.qid ? { ...x, points: x.max, correct: true, appealCredit: true } : x)) };
        db.run('UPDATE attempts SET result_json = ? WHERE id = ?', JSON.stringify(patched), att.id);
        db.run('UPDATE evidence SET score = 1, correct = 1, error_type = NULL WHERE attempt_id = ? AND qid = ?', att.id, ap.qid);
      } else {
        const v = Number(body.newScore10);
        if (body.newScore10 === undefined || body.newScore10 === null || body.newScore10 === '' || !Number.isFinite(v) || v < 0 || v > 10) fail(400, 'Nhập điểm mới từ 0 đến 10, hoặc chọn cho điểm câu bị khiếu nại.');
        score10 = Math.round(v * 100) / 100;
        points = Math.round((score10 / 10) * (att.max_points ?? 0) * 100) / 100;
      }
      db.run('UPDATE attempts SET score10 = ?, points = ?, score_override = ? WHERE id = ?', score10, points, body.creditQuestion && att.score_override == null ? null : score10, att.id);
      next = { score10, points };
    }
    db.run('UPDATE score_appeals SET status = ?, note = ?, resolution_json = ?, resolved_by = ?, resolved_at = ? WHERE id = ?', body.decision === 'accept' ? 'accepted' : 'rejected', note, JSON.stringify({ old, new: next }), user.id, now(), ap.id);
    audit(user, 'appeal_resolve', `khiếu nại #${ap.id}: ${body.decision === 'accept' ? 'chấp nhận' : 'từ chối'}`, ip, { target, old: old ?? undefined, new: next ?? { decision: 'reject' }, reason: note });
    return { ok: true, status: body.decision === 'accept' ? 'accepted' : 'rejected', score10: next?.score10 ?? att.score10 };
  });

  route('POST', '/api/attempts/:id/accept-late', STAFF, ({ user, params, ip }) => {
    const att = db.get('SELECT * FROM attempts WHERE id = ? AND school_id = ?', params.id, user.school_id);
    if (!att || !att.late) fail(400, 'Bài này không có bản đồng bộ muộn chờ duyệt.');
    const asg = db.get('SELECT class_id FROM assignments WHERE id = ?', att.assignment_id);
    if (!teacherClassIds(user).includes(asg.class_id)) fail(403, 'Bạn không phụ trách lớp này.');
    if (att.late.accepted) return { ok: true };
    db.tx(() => {
      const result = finalize({ ...att, checked: {} }, att.late.responses, att.late.times, att.status, { rescore: true });
      saveFlaggedToNotebook(att, att.late.flagged);
      db.run('UPDATE attempts SET late_json = ?, version = ? WHERE id = ?', JSON.stringify({ ...att.late, accepted: true, acceptedBy: user.id }), att.late.version, att.id);
      audit(user, 'late_accept', `bài làm #${att.id}`, ip, { target: `attempt:${att.id}`, old: { score10: att.score10 }, new: { score10: result.score10 } });
    });
    return { ok: true };
  });

  function staffCanAccessAttempt(user, att) {
    if (!att || att.school_id !== user.school_id) return false;
    if (att.assignment_id) {
      const asg = db.get('SELECT class_id FROM assignments WHERE id = ? AND school_id = ?', att.assignment_id, user.school_id);
      return !!(asg && teacherClassIds(user).includes(asg.class_id));
    }
    return canSeeStudent(user, att.student_id);
  }

  route('GET', '/api/teacher/attempts/:id', STAFF, ({ user, params, ip }) => {
    const aid = posInt(params.id);
    const att = aid ? db.get('SELECT * FROM attempts WHERE id = ? AND school_id = ?', aid, user.school_id) : null;
    if (!staffCanAccessAttempt(user, att)) fail(404, 'Không tìm thấy bài làm.');
    audit(user, 'attempt_view', `bài làm #${att.id}`, ip);
    const view = attemptView(att);
    if (att.status !== 'in_progress') view.result = resultDetail(att, attemptQuestions(att));
    view.events = att.events;
    view.student = db.get('SELECT display_name FROM users WHERE id = ?', att.student_id).display_name;
    view.classId = att.assignment_id ? db.get('SELECT class_id FROM assignments WHERE id = ?', att.assignment_id)?.class_id : db.get('SELECT class_id FROM users WHERE id = ?', att.student_id)?.class_id;
    view.assignmentId = att.assignment_id;
    view.teacherFeedback = att.teacher_feedback || null;
    view.teacherStamp = att.teacher_stamp || null;
    view.feedbackAt = att.feedback_at || null;
    return view;
  });

  route('POST', '/api/teacher/attempts/:id/feedback', STAFF, ({ user, params, body, ip }) => {
    const aid = posInt(params.id);
    const att = aid ? db.get('SELECT * FROM attempts WHERE id = ? AND school_id = ?', aid, user.school_id) : null;
    if (!staffCanAccessAttempt(user, att)) fail(404, 'Không tìm thấy bài làm.');
    const feedback = String(body.feedback ?? '').trim().slice(0, 500);
    const stamp = String(body.stamp ?? '').trim().slice(0, 50);
    const t = now();
    db.run(
      'UPDATE attempts SET teacher_feedback = ?, teacher_stamp = ?, feedback_at = ? WHERE id = ?',
      feedback || null, stamp || null, feedback || stamp ? t : null, att.id,
    );
    audit(user, 'teacher_feedback', `bài làm #${att.id}`, ip);
    return { ok: true, feedback, stamp, teacherStamp: stamp, teacherFeedback: feedback, feedbackAt: t };
  });

  route('POST', '/api/teacher/classes/:id/remedial', STAFF, ({ user, params, body, ip }) => {
    const classId = Number(params.id);
    const mine = teacherClassIds(user);
    if (!mine.includes(classId)) fail(403, 'Bạn không phụ trách lớp này.');
    requireActiveClass(classId);
    const cls = db.get('SELECT * FROM classes WHERE id = ?', classId);
    if (!cls) fail(404, 'Không tìm thấy lớp.');
    const topic = body.topic ? String(body.topic) : null;
    const form = body.form && FORM_BY_CODE[body.form] ? String(body.form) : null;
    let pool = db.all("SELECT id, type, topic, form, level, status FROM questions WHERE school_id = ? AND status = 'approved' AND (scope IS NULL OR scope != 'private')", user.school_id);
    if (topic && topic !== 'all') {
      const filtered = pool.filter((q) => q.topic === topic);
      if (filtered.length >= 3) pool = filtered;
    }
    if (form) {
      const formFiltered = pool.filter((q) => q.form === form);
      if (formFiltered.length >= 3) pool = formFiltered;
    }
    const picked = shuffleArray(pool).slice(0, 5);
    if (!picked.length) fail(400, 'Không đủ câu hỏi trong ngân hàng để tạo bài củng cố.');
    const t = now();
    const topicName = form ? formName(form) : topic && TOPIC_BY_CODE[topic] ? TOPIC_BY_CODE[topic].name : 'Trọng Tâm Lớp';
    const title = body.title ? String(body.title).slice(0, 100) : `Bài Củng Cố: ${topicName} (5 câu)`;
    const rExam = db.run(
      'INSERT INTO exams (school_id, title, blueprint_json, items_json, duration_min, variants_json, snapshot_json, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      user.school_id, title, JSON.stringify([]), JSON.stringify(picked.map((q) => ({ qid: q.id, type: q.type, topic: q.topic, form: q.form ?? null, level: q.level }))), 20, JSON.stringify([{ code: '101' }]), JSON.stringify(questionsMap(user.school_id, picked.map((q) => q.id))), user.id, t,
    );
    const examId = Number(rExam.lastInsertRowid);
    const rAsg = db.run(
      'INSERT INTO assignments (school_id, exam_id, class_id, mode, title, open_at, close_at, duration_min, show_result, created_by, created_at, variant_mode, variant_map_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      user.school_id, examId, classId, 'homework', title, t, t + 7 * 86400000, 20, 'after_submit', user.id, t, 'random', '{}',
    );
    audit(user, 'remedial_assign', `Lớp ${cls.name}: #${examId}`, ip);
    return { ok: true, assignmentId: Number(rAsg.lastInsertRowid), examId, title, topicName, questionCount: picked.length };
  });

  route('GET', '/api/students/:id/profile', ['admin', 'teacher', 'student'], ({ user, params, ip }) => {
    const id = Number(params.id);
    if (!canSeeStudent(user, id)) fail(404, 'Không tìm thấy học sinh.');
    if (user.role !== 'student') audit(user, 'student_profile_view', `học sinh #${id}`, ip);
    return studentProfile(id, user.role !== 'student');
  });

  route('GET', '/api/teacher/review-stats', STAFF, ({ user, query }) => {
    const t = now();
    const today = dayKey(t);
    let classIds = teacherClassIds(user);
    if (query.classId) classIds = classIds.filter((c) => c === Number(query.classId));
    const classes = classIds.map((cid) => {
      const c = db.get('SELECT id, name FROM classes WHERE id = ?', cid);
      const students = classStudents(cid).map((s) => {
        const rows = db.all('SELECT due_day FROM review_items WHERE student_id = ?', s.id);
        const due = rows.filter((r) => isDue(r, t));
        const overdue = rows.filter((r) => r.due_day < today);
        return { id: s.id, name: s.display_name, total: rows.length, due: due.length, overdue: overdue.length, maxOverdueDays: Math.max(0, ...rows.map((r) => overdueDays(r, t))) };
      });
      return { id: c.id, name: c.name, students, studentsWithOverdue: students.filter((s) => s.overdue > 0).length, totalOverdue: students.reduce((n, s) => n + s.overdue, 0), totalDue: students.reduce((n, s) => n + s.due, 0) };
    });
    return { today, classes };
  });

  route('GET', '/api/teacher/notifications', STAFF, ({ user }) => {
    const t = now();
    const classIds = teacherClassIds(user);
    const items = [];

    if (classIds.length) {
      const ph = classIds.map(() => '?').join(',');
      const openAppeals = db.all(
        `SELECT ap.id, ap.created_at, ap.reason, u.display_name student_name, a.id assignment_id, a.title assignment_title, a.class_id, c.name class_name
         FROM score_appeals ap
         JOIN attempts att ON att.id = ap.attempt_id
         JOIN assignments a ON a.id = att.assignment_id
         JOIN classes c ON c.id = a.class_id
         JOIN users u ON u.id = ap.student_id
         WHERE a.class_id IN (${ph}) AND ap.status = 'open'
         ORDER BY ap.created_at DESC LIMIT 12`,
        ...classIds,
      );
      for (const ap of openAppeals) {
        items.push({
          id: `appeal-${ap.id}`,
          kind: 'appeal',
          priority: 'high',
          title: `Khiếu nại điểm: ${ap.student_name}`,
          subtitle: `${ap.class_name} · ${ap.assignment_title}`,
          detail: String(ap.reason || '').slice(0, 90),
          at: ap.created_at,
          href: `/lop/${ap.class_id}/ket-qua?view=appeals`,
        });
      }

      const lateRows = db.all(
        `SELECT att.id attempt_id, att.late_json, u.display_name student_name, a.id assignment_id, a.title assignment_title, a.class_id, c.name class_name
         FROM attempts att
         JOIN assignments a ON a.id = att.assignment_id
         JOIN classes c ON c.id = a.class_id
         JOIN users u ON u.id = att.student_id
         WHERE a.class_id IN (${ph}) AND att.late_json IS NOT NULL
         ORDER BY att.id DESC LIMIT 20`,
        ...classIds,
      );
      for (const lr of lateRows) {
        if (!lr.late || lr.late.accepted) continue;
        items.push({
          id: `late-${lr.attempt_id}`,
          kind: 'late',
          priority: 'high',
          title: `Bài nộp muộn chờ duyệt: ${lr.student_name}`,
          subtitle: `${lr.class_name} · ${lr.assignment_title}`,
          detail: 'Chờ giáo viên quyết định nhận bản gửi muộn',
          at: lr.late.at || t,
          href: `/lop/${lr.class_id}/ket-qua/${lr.assignment_id}`,
        });
      }

      const closingSoon = db.all(
        `SELECT a.id, a.title, a.class_id, a.close_at, a.mode, c.name class_name,
                (SELECT COUNT(*) FROM assignment_latest_attempts att WHERE att.assignment_id = a.id AND att.status != 'in_progress') submitted,
                (SELECT COUNT(DISTINCT s.id) FROM users s WHERE s.role = 'student' AND s.active = 1 AND (s.id IN (SELECT student_id FROM class_members WHERE class_id = a.class_id) OR s.class_id = a.class_id)) students
         FROM assignments a
         JOIN classes c ON c.id = a.class_id
         WHERE a.class_id IN (${ph}) AND a.open_at <= ? AND a.close_at > ? AND a.close_at <= ?
         ORDER BY a.close_at ASC LIMIT 8`,
        ...classIds,
        t,
        t,
        t + 86400000,
      );
      for (const cs of closingSoon) {
        items.push({
          id: `closing-${cs.id}`,
          kind: 'closing',
          priority: 'normal',
          title: `Sắp hết hạn: ${cs.title}`,
          subtitle: `${cs.class_name} · Đã nộp ${cs.submitted}/${cs.students}`,
          detail: cs.mode === 'exam' ? 'Ca kiểm tra sắp đóng trong 24 giờ tới' : 'Bài tập sắp hết hạn nộp',
          at: cs.close_at,
          href: `/lop/${cs.class_id}/ket-qua/${cs.id}`,
        });
      }
    }

    if (user.role === 'admin') {
      try {
        const jobs = ctx.importJobs.list(user).filter((j) => j.state === 'completed' && !j.savedIds);
        for (const j of jobs.slice(0, 6)) {
          items.push({
            id: `import-${j.id}`,
            kind: 'import',
            priority: 'medium',
            title: `Nhập đề hoàn tất: ${j.name}`,
            subtitle: 'Đang chờ duyệt và lưu vào ngân hàng',
            detail: 'Bấm để rà soát và đưa câu hỏi vào kho',
            at: j.updatedAt || j.createdAt || t,
            href: `/nhap-de?jobId=${j.id}`,
          });
        }
      } catch {
        // ignore if import jobs unavailable
      }
    }

    const order = { high: 0, medium: 1, normal: 2 };
    items.sort((a, b) => (order[a.priority] ?? 2) - (order[b.priority] ?? 2) || b.at - a.at);

    return {
      unreadCount: items.filter((i) => i.priority !== 'normal').length || items.length,
      totalCount: items.length,
      counts: {
        appeals: items.filter((i) => i.kind === 'appeal').length,
        late: items.filter((i) => i.kind === 'late').length,
        imports: items.filter((i) => i.kind === 'import').length,
        closing: items.filter((i) => i.kind === 'closing').length,
      },
      notifications: items,
    };
  });

  route('POST', '/api/teacher/classes/:id/remind-review', STAFF, ({ user, params, body, ip }) => {
    const classId = Number(params.id);
    if (!teacherClassIds(user).includes(classId)) fail(403, 'Bạn không phụ trách lớp này.');
    requireActiveClass(classId);
    const cls = db.get('SELECT * FROM classes WHERE id = ?', classId);
    if (!cls) fail(404, 'Không tìm thấy lớp.');
    const t = now();
    const today = dayKey(t);
    const mode = body.mode === 'assign' ? 'assign' : 'announce';
    const students = classStudents(classId);
    const overdueStudents = [];
    const overdueQidCounts = {};
    for (const s of students) {
      const rows = db.all('SELECT qid, due_day FROM review_items WHERE student_id = ?', s.id);
      const due = rows.filter((r) => isDue(r, t));
      const overdue = rows.filter((r) => r.due_day < today);
      if (overdue.length > 0 || due.length > 0) {
        overdueStudents.push({ id: s.id, name: s.display_name, due: due.length, overdue: overdue.length });
        for (const r of (overdue.length ? overdue : due)) {
          overdueQidCounts[r.qid] = (overdueQidCounts[r.qid] ?? 0) + 1;
        }
      }
    }

    if (mode === 'assign') {
      const targetIds = Array.isArray(body.studentIds) && body.studentIds.length
        ? body.studentIds.map(Number).filter((sid) => students.some((s) => s.id === sid))
        : overdueStudents.map((s) => s.id);
      if (!targetIds.length) fail(400, 'Hiện chưa có học sinh nào có câu đến hạn hoặc quá hạn ôn tập.');
      const rankedQids = Object.entries(overdueQidCounts)
        .sort((a, b) => b[1] - a[1])
        .map(([qid]) => Number(qid));
      const approvedRows = rankedQids.length
        ? db.all(
            `SELECT id, type FROM questions WHERE school_id = ? AND status = 'approved' AND (scope IS NULL OR scope != 'private') AND id IN (${rankedQids.map(() => '?').join(',')})`,
            user.school_id, ...rankedQids,
          )
        : [];
      let picked = approvedRows.slice(0, 8);
      if (picked.length < 5) {
        const extra = db.all("SELECT id, type FROM questions WHERE school_id = ? AND status = 'approved' AND (scope IS NULL OR scope != 'private') LIMIT 8", user.school_id);
        const seen = new Set(picked.map((x) => x.id));
        for (const q of extra) {
          if (!seen.has(q.id)) {
            picked.push(q);
            seen.add(q.id);
          }
          if (picked.length >= 6) break;
        }
      }
      if (!picked.length) fail(400, 'Ngân hàng chưa đủ câu hỏi đã duyệt để tạo phiếu ôn.');
      const title = `Phiếu ôn lỗ hổng định kỳ (${cls.name})`;
      const rExam = db.run(
        'INSERT INTO exams (school_id, title, blueprint_json, items_json, duration_min, variants_json, snapshot_json, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
        user.school_id, title, JSON.stringify([]), JSON.stringify(picked.map((q) => ({ qid: q.id, type: q.type }))), 20, JSON.stringify([{ code: '101' }]), JSON.stringify(questionsMap(user.school_id, picked.map((q) => q.id))), user.id, t,
      );
      const examId = Number(rExam.lastInsertRowid);
      const rAsg = db.run(
        'INSERT INTO assignments (school_id, exam_id, class_id, mode, title, open_at, close_at, duration_min, show_result, created_by, created_at, variant_mode, variant_map_json, target_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        user.school_id, examId, classId, 'homework', title, t, t + 5 * 86400000, 20, 'after_submit', user.id, t, 'random', '{}', JSON.stringify(targetIds),
      );
      audit(user, 'review_remedial_assign', `Lớp ${cls.name}: ${targetIds.length} HS`, ip, { target: `class:${classId}` });
      return { ok: true, mode: 'assign', assignmentId: Number(rAsg.lastInsertRowid), targetCount: targetIds.length, questionCount: picked.length, title };
    }

    const totalDue = overdueStudents.reduce((s, x) => s + x.due, 0);
    const annTitle = 'Nhắc lịch ôn tập Sổ tay lỗi sai';
    const annBody = overdueStudents.length
      ? `Hiện có ${overdueStudents.length} bạn đang có tổng cộng ${totalDue} câu đến hạn ôn lại. Các em mở mục "Ôn tập / Sổ tay lỗi sai" để hoàn thành trong hôm nay nhé.`
      : 'Các em nhớ kiểm tra mục "Ôn tập / Sổ tay lỗi sai" hằng ngày để giữ mạch ghi nhớ kiến thức nhé.';
    const ann = db.run(
      'INSERT INTO class_announcements (school_id, class_id, title, body, pinned, created_by, created_at) VALUES (?,?,?,?,?,?,?)',
      user.school_id, classId, annTitle, annBody, 1, user.id, t,
    );
    audit(user, 'review_remind_announce', `Lớp ${cls.name}`, ip, { target: `class:${classId}` });
    return { ok: true, mode: 'announce', announcementId: Number(ann.lastInsertRowid), remindedCount: overdueStudents.length };
  });

  route('GET', '/api/classes/:id/goals', STAFF, ({ user, params }) => {
    const cid = Number(params.id);
    if (!teacherClassIds(user).includes(cid)) fail(403, 'Bạn không phụ trách lớp này.');
    const students = classStudents(cid);
    const rows = students.map((s) => {
      const g = ctx.goalPlan({ id: s.id, school_id: user.school_id });
      const gap = g.target !== null && g.forecast ? Math.round((g.target - g.forecast.score) * 4) / 4 : null;
      return { id: s.id, name: s.display_name, target: g.target, forecast: g.forecast, gap, weakest: g.gainTopics[0]?.name ?? null };
    });
    rows.sort((x, y) => (y.gap ?? -99) - (x.gap ?? -99));
    return { students: rows, withTarget: rows.filter((r) => r.target !== null).length };
  });
}
