import { toQuestion } from '../db.mjs';
import { TOPICS, TOPIC_BY_CODE, QUESTION_TYPES, resolveForm, formName } from '../../shared/topics.mjs';
import { classifyForm } from '../../shared/classify.mjs';
import { SHEET_HEADERS } from '../../shared/sheet.mjs';
import { buildXlsx } from '../../shared/xlsxWrite.mjs';
import { OFFICIAL_BLUEPRINT, toOriginalResponse } from '../../shared/generate.mjs';
import { findDuplicates, QuestionSearchIndex } from '../../shared/duplicate-detector.mjs';

export function registerQuestionRoutes(ctx) {
  const {
    route,
    db,
    now,
    fail,
    audit,
    deny,
    needReason,
    STAFF,
    ADMIN,
    curriculum,
    validateQuestion,
    VERSION_FIELDS,
    questionSnapshot,
    recordVersion,
    writeQuestionFields,
    reviewPolicy,
    canSeeQuestion,
    canManageQuestion,
    VISIBLE_Q_SQL,
    questionUsed,
  } = ctx;

  const questionIndexes = new Map();
  function invalidateQuestionIndex(schoolId) {
    questionIndexes.delete(schoolId);
  }
  function getQuestionIndex(schoolId) {
    let idx = questionIndexes.get(schoolId);
    if (!idx) {
      const rows = db.all("SELECT id, type, stem, options_json, topic, level FROM questions WHERE school_id = ? AND status != 'archived'", schoolId)
        .map((r) => ({
          id: r.id,
          type: r.type,
          stem: r.stem,
          options: JSON.parse(r.options_json || '[]'),
          topic: r.topic,
          level: r.level,
        }));
      idx = new QuestionSearchIndex(rows);
      questionIndexes.set(schoolId, idx);
    }
    return idx;
  }

  /** Dạng toán (Tầng 4): chuẩn hóa theo mã dạng bài chuẩn hoặc tự phân loại từ nội dung câu. */
  function cleanForm(topic, v, fallbackText = '') {
    const raw = String(v ?? '').replace(/\s+/g, ' ').trim();
    if (raw) {
      const resolved = resolveForm(topic, raw);
      return resolved || raw.slice(0, 60);
    }
    if (topic && fallbackText) {
      const auto = classifyForm(fallbackText, topic);
      if (auto?.form) return auto.form;
    }
    return null;
  }

  function insertQuestion(user, q, source, status = 'draft', extra = {}) {
    ctx.assertImageReferences?.(user, q);
    const t = now();
    const form = cleanForm(q.topic, q.form, [q.stem, ...(Array.isArray(q.options) ? q.options : [])].join(' '));
    const scope = user.role === 'admin' && !extra.private ? null : 'private';
    const r = db.run(
      `INSERT INTO questions (school_id, type, stem, options_json, answer_json, explanation, topic, form, level, source, status, distractors_json, origin, parent_id, tag_confidence, created_by, approved_by, created_at, updated_at, group_id, ocr_text, source_stem, scope)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      user.school_id,
      q.type,
      String(q.stem ?? ''),
      JSON.stringify(q.options ?? []),
      JSON.stringify(q.answer ?? null),
      String(q.explanation ?? ''),
      q.topic ?? null,
      form,
      Number(q.level) || 2,
      source,
      status,
      JSON.stringify(q.distractors ?? {}),
      extra.origin ?? null,
      extra.parent_id ?? null,
      q.tagConfidence ?? null,
      user.id,
      status === 'approved' ? user.id : null,
      t,
      t,
      q.group_id ? String(q.group_id).slice(0, 40) : null,
      String(q.ocrText ?? ''),
      String(q.sourceStem ?? ''),
      scope,
    );
    const newId = Number(r.lastInsertRowid);
    invalidateQuestionIndex(user.school_id);
    return newId;
  }

  ctx.invalidateQuestionIndex = invalidateQuestionIndex;
  ctx.getQuestionIndex = getQuestionIndex;
  ctx.insertQuestion = insertQuestion;

  route('GET', '/api/questions', STAFF, ({ user, query }) => {
    const where = ['school_id = ?', VISIBLE_Q_SQL];
    const p = [user.school_id, user.id];
    if (query.scope === 'shared') where.push("(scope IS NULL OR scope != 'private')");
    if (query.scope === 'mine') (where.push('created_by = ?'), p.push(user.id));
    if (query.status && query.status !== 'all') (where.push('status = ?'), p.push(query.status));
    else where.push("status != 'archived'");
    if (query.type) (where.push('type = ?'), p.push(query.type));
    if (query.topic) (where.push('topic = ?'), p.push(query.topic));
    if (query.form) (where.push('form = ?'), p.push(String(query.form)));
    if (query.outcome) (where.push('id IN (SELECT qid FROM question_outcomes WHERE code = ?)'), p.push(String(query.outcome)));
    if (query.source) (where.push('source = ?'), p.push(query.source));
    if (query.level) (where.push('level = ?'), p.push(Number(query.level)));
    if (query.grade) {
      const g = Number(query.grade);
      const gradeTopics = Object.keys(TOPIC_BY_CODE).filter((k) => TOPIC_BY_CODE[k].grade === g);
      if (gradeTopics.length) {
        where.push(`topic IN (${gradeTopics.map(() => '?').join(',')})`);
        p.push(...gradeTopics);
      }
    }
    const qTerm = String(query.q ?? '').trim();
    if (qTerm) {
      const bm25Hits = getQuestionIndex(user.school_id).search(qTerm, { limit: 400 });
      if (bm25Hits.length > 0) {
        const hitIds = bm25Hits.map((h) => h.id);
        where.push(`(id IN (${hitIds.map(() => '?').join(',')}) OR stem LIKE ? OR ocr_text LIKE ?)`);
        p.push(...hitIds, `%${qTerm}%`, `%${qTerm}%`);
      } else {
        where.push('(stem LIKE ? OR ocr_text LIKE ?)');
        p.push(`%${qTerm}%`, `%${qTerm}%`);
      }
    }
    const countRow = db.get(`SELECT COUNT(*) total FROM questions WHERE ${where.join(' AND ')}`, ...p);
    const total = countRow ? countRow.total : 0;
    const limit = query.limit !== undefined ? Math.min(200, Math.max(1, Number(query.limit) || 20)) : 500;
    const offset = Math.max(0, Number(query.offset) || 0);
    const rows = db.all(`SELECT * FROM questions WHERE ${where.join(' AND ')} ORDER BY status = 'draft' DESC, updated_at DESC LIMIT ? OFFSET ?`, ...p, limit, offset).map((r) => ({ ...toQuestion(r), explanationDraft: r.explanation_draft ?? null, draftCheck: r.draft_check ?? null, approvals: r.approvals ?? [] }));
    const usage = db.all('SELECT qid, COUNT(*) n, AVG(score) p FROM evidence WHERE school_id = ? GROUP BY qid', user.school_id);
    const um = Object.fromEntries(usage.map((u) => [u.qid, u]));
    const counts = db.all("SELECT status, COUNT(*) n FROM questions WHERE school_id = ? AND status != 'archived' GROUP BY status", user.school_id);
    const usedIn = rows.length
      ? Object.fromEntries(db.all(
          `SELECT i.qid, COUNT(DISTINCT i.exam_id) n FROM exam_items i JOIN exams e ON e.id = i.exam_id WHERE e.superseded_by IS NULL AND i.qid IN (${rows.map(() => '?').join(',')}) GROUP BY i.qid`,
          ...rows.map((q) => q.id),
        ).map((r) => [r.qid, r.n]))
      : {};
    const outcomeCodes = curriculum.codesOfQuestions(rows.map((q) => q.id));
    return {
      questions: rows.map((q) => ({ ...q, outcomes: outcomeCodes[q.id] ?? [], usedIn: usedIn[q.id] ?? 0, stats: um[q.id] ? { n: um[q.id].n, p: Math.round(um[q.id].p * 100) / 100 } : null, problems: validateQuestion(q) })),
      counts: Object.fromEntries(counts.map((c) => [c.status, c.n])),
      total,
      hasMore: offset + rows.length < total,
      reviewPolicy: reviewPolicy(user.school_id),
    };
  });

  route('POST', '/api/questions', STAFF, ({ user, body, ip }) => {
    if (!QUESTION_TYPES[body.type]) fail(400, 'Chọn loại câu: trắc nghiệm, đúng/sai hoặc trả lời ngắn.');
    const canAutoApprove = body.autoApprove !== false && validateQuestion(body).length === 0;
    const status = canAutoApprove ? 'approved' : 'draft';
    const outcomeCodes = body.outcomes !== undefined ? curriculum.checkCodes(user.school_id, body.outcomes) : [];
    const id = insertQuestion(user, body, 'teacher', status);
    if (outcomeCodes.length) curriculum.setQuestionOutcomes(id, outcomeCodes);
    audit(user, 'question_create', `#${id}${canAutoApprove ? ' (duyệt ngay)' : ''}`, ip);
    const created = toQuestion(db.get('SELECT * FROM questions WHERE id = ?', id));
    return { id, question: created };
  });

  route('POST', '/api/questions/check-duplicate', STAFF, ({ user, body }) => {
    const stem = String(body.stem ?? '').trim();
    if (!stem) return { duplicates: [] };
    const currentId = body.currentId ? Number(body.currentId) : null;
    // Filter before ranking: private questions must never enter another teacher's results.
    const visible = db.all(`SELECT * FROM questions WHERE school_id = ? AND status != 'archived'`, user.school_id)
      .filter(q => canSeeQuestion(user, q)).map(toQuestion);
    const threshold = Number.isFinite(body.threshold) ? Math.min(1, Math.max(0.5, body.threshold)) : 0.65;
    const limit = Number.isFinite(body.limit) ? Math.min(20, Math.max(1, Math.floor(body.limit))) : 5;
    const duplicates = findDuplicates(stem, visible.filter(q => q.id !== currentId), { threshold, limit });
    return { duplicates };
  });

  route('POST', '/api/questions/check-duplicates-batch', ADMIN, ({ user, body }) => {
    const items = Array.isArray(body.items) ? body.items.slice(0, 120) : [];
    if (!items.length) return { matches: {} };
    const threshold = typeof body.threshold === 'number' ? body.threshold : 0.68;
    const idx = getQuestionIndex(user.school_id);
    const matches = {};
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const stem = String(it?.stem ?? '').trim();
      if (stem.length < 15) continue;
      const bankDups = idx.findDuplicates(stem, { threshold, limit: 3 });
      const batchPeers = items
        .filter((other, j) => j !== i && String(other?.stem ?? '').trim().length >= 15)
        .map((other) => ({ id: -(Number(other.index ?? 0) + 1), stem: other.stem, type: other.type, topic: other.topic, origIndex: other.index }));
      const intraDups = findDuplicates(stem, batchPeers, { threshold: Math.max(0.75, threshold), limit: 2 })
        .map((d) => ({ ...d, batchIndex: Math.abs(d.id) - 1 }));
      if (bankDups.length || intraDups.length) {
        matches[String(it.index ?? i)] = { bank: bankDups, batch: intraDups };
      }
    }
    return { matches };
  });

  route('PUT', '/api/questions/:id', STAFF, ({ user, params, body, ip }) => {
    const q = db.get('SELECT * FROM questions WHERE id = ? AND school_id = ?', params.id, user.school_id);
    if (!q || !canSeeQuestion(user, q)) fail(404, 'Không tìm thấy câu hỏi.');
    if (!canManageQuestion(user, q)) deny(user, 'question_edit', `question:${q.id}`, 'Chỉ giáo viên tạo câu mới sửa được câu hỏi này.', ip);
    const outcomeCodes = Object.prototype.hasOwnProperty.call(body ?? {}, 'outcomes') ? curriculum.checkCodes(user.school_id, body.outcomes, curriculum.codesOfQuestions([q.id])[q.id] ?? []) : null;
    const EDITABLE_FIELDS = ['type', 'stem', 'options', 'answer', 'explanation', 'topic', 'form', 'level', 'distractors', 'group_id', 'ocrText', 'sourceStem'];
    const patch = {};
    for (const k of EDITABLE_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(body ?? {}, k)) patch[k] = body[k];
    }
    const merged = { ...toQuestion(q), ...patch };
    ctx.assertImageReferences?.(user, merged);
    if (Object.prototype.hasOwnProperty.call(patch, 'form') || Object.prototype.hasOwnProperty.call(patch, 'topic')) {
      merged.form = cleanForm(merged.topic, Object.prototype.hasOwnProperty.call(patch, 'form') ? patch.form : merged.form, [merged.stem, ...(Array.isArray(merged.options) ? merged.options : [])].join(' '));
    }
    if (!QUESTION_TYPES[merged.type]) fail(400, 'Loại câu không hợp lệ.');
    if (patch.level !== undefined && ![1, 2, 3].includes(Number(merged.level))) fail(400, 'Mức độ phải là 1, 2 hoặc 3.');
    const answerChanged = JSON.stringify(merged.answer ?? null) !== JSON.stringify(toQuestion(q).answer ?? null);
    const sensitive = answerChanged && questionUsed(user.school_id, q.id);
    let reason = null;
    if (sensitive) {
      reason = needReason(body);
    }
    if (merged.status === 'approved') {
      const errs = validateQuestion(merged);
      if (errs.length) fail(400, `Câu đã duyệt phải hợp lệ: ${errs.join(' ')}`);
    }
    recordVersion(q, user, reason ?? body.versionNote ?? 'Sửa câu hỏi');
    db.run(
      'UPDATE questions SET type = ?, stem = ?, options_json = ?, answer_json = ?, explanation = ?, topic = ?, form = ?, level = ?, distractors_json = ?, group_id = ?, ocr_text = ?, source_stem = ?, tag_confidence = 1, updated_at = ? WHERE id = ?',
      merged.type,
      merged.stem,
      JSON.stringify(merged.options ?? []),
      JSON.stringify(merged.answer ?? null),
      merged.explanation ?? '',
      merged.topic,
      merged.form ?? null,
      Number(merged.level),
      JSON.stringify(merged.distractors ?? {}),
      merged.group_id ? String(merged.group_id).slice(0, 40) : null,
      String(merged.ocrText ?? ''),
      String(merged.sourceStem ?? ''),
      now(),
      q.id,
    );
    if (sensitive) audit(user, 'question_answer_change', `#${q.id}`, ip, { target: `question:${q.id}`, old: { answer: toQuestion(q).answer }, new: { answer: merged.answer }, reason });
    else audit(user, 'question_edit', `#${q.id}`, ip, { target: `question:${q.id}` });
    if (outcomeCodes) curriculum.setQuestionOutcomes(q.id, outcomeCodes);
    invalidateQuestionIndex(user.school_id);
    return { question: { ...toQuestion(db.get('SELECT * FROM questions WHERE id = ?', q.id)), outcomes: curriculum.codesOfQuestions([q.id])[q.id] ?? [] } };
  });

  route('POST', '/api/questions/approve', ADMIN, ({ user, body, ip }) => {
    const ids = (Array.isArray(body.ids) ? body.ids : []).map(Number);
    const approved = [];
    const pending = [];
    const rejected = [];
    db.tx(() => {
      for (const id of ids) {
        const q = db.get('SELECT * FROM questions WHERE id = ? AND school_id = ?', id, user.school_id);
        if (!q || !canSeeQuestion(user, q)) continue;
        if (!canManageQuestion(user, q)) {
          rejected.push({ id, errors: ['Chỉ quản trị nội dung mới duyệt được câu hỏi này.'] });
          continue;
        }
        const errs = validateQuestion(toQuestion(q));
        if (errs.length) {
          rejected.push({ id, errors: errs });
          continue;
        }
        db.run("UPDATE questions SET status = 'approved', approved_by = ?, updated_at = ? WHERE id = ?", user.id, now(), id);
        approved.push(id);
      }
    });
    if (approved.length) {
      invalidateQuestionIndex(user.school_id);
      audit(user, 'question_approve', approved.map((x) => `#${x}`).join(' '), ip);
    }
    return { approved, rejected, pending };
  });

  route('POST', '/api/questions/archive', ADMIN, ({ user, body, ip }) => {
    const ids = (Array.isArray(body.ids) ? body.ids : []).map(Number);
    const rows = ids.map((id) => db.get('SELECT id, status, created_by, sample FROM questions WHERE id = ? AND school_id = ?', id, user.school_id)).filter(Boolean);
    const foreign = rows.filter((q) => !canManageQuestion(user, q));
    if (foreign.length) deny(user, 'question_archive', foreign.map((q) => `question:${q.id}`).join(','), 'Chỉ người tạo câu mới ẩn được câu này.', ip);
    for (const q of rows) db.run("UPDATE questions SET status = 'archived', updated_at = ? WHERE id = ?", now(), q.id);
    invalidateQuestionIndex(user.school_id);
    audit(user, 'question_archive', ids.map((x) => `#${x}`).join(' '), ip, { target: rows.map((q) => `question:${q.id}`).join(','), old: rows.map((q) => ({ id: q.id, status: q.status })), new: { status: 'archived' } });
    return { ok: true };
  });

  // ---- NGÂN HÀNG: ĐỘ PHỦ & CHẤT LƯỢNG ----
  route('GET', '/api/bank/forms', STAFF, ({ user, query }) => {
    const rows = query.topic
      ? db.all(`SELECT form, COUNT(*) n FROM questions WHERE school_id = ? AND topic = ? AND form IS NOT NULL AND status != 'archived' AND ${VISIBLE_Q_SQL} GROUP BY form ORDER BY n DESC`, user.school_id, String(query.topic), user.id)
      : db.all(`SELECT form, COUNT(*) n FROM questions WHERE school_id = ? AND form IS NOT NULL AND status != 'archived' AND ${VISIBLE_Q_SQL} GROUP BY form ORDER BY n DESC LIMIT 200`, user.school_id, user.id);
    return { forms: rows.map((r) => ({ form: r.form, name: formName(r.form), n: r.n })) };
  });

  route('GET', '/api/bank/coverage', ADMIN, ({ user }) => {
    const rows = db.all(`SELECT topic, level, type, COUNT(*) n FROM questions WHERE school_id = ? AND status = 'approved' AND ${VISIBLE_Q_SQL} GROUP BY topic, level, type`, user.school_id, user.id);
    const formRows = db.all(`SELECT form, COUNT(*) n FROM questions WHERE school_id = ? AND status = 'approved' AND form IS NOT NULL AND ${VISIBLE_Q_SQL} GROUP BY form`, user.school_id, user.id);
    const cell = {};
    for (const r of rows) cell[`${r.topic}|${r.level}|${r.type}`] = r.n;
    const formCell = Object.fromEntries(formRows.map((r) => [r.form, r.n]));
    const topics = TOPICS.map((t) => {
      const levels = {};
      let total = 0;
      for (const lv of [1, 2, 3]) {
        levels[lv] = {};
        for (const ty of ['mcq', 'tf', 'short']) {
          const n = cell[`${t.code}|${lv}|${ty}`] ?? 0;
          levels[lv][ty] = n;
          total += n;
        }
      }
      const forms = (t.forms ?? []).map((f) => ({ code: f.code, name: f.name, n: formCell[f.code] ?? 0 }));
      return { code: t.code, name: t.name, grade: t.grade, strand: t.strand, total, levels, forms };
    });
    const byType = { mcq: 0, tf: 0, short: 0 };
    for (const r of rows) byType[r.type] += r.n;
    const need = OFFICIAL_BLUEPRINT.counts;
    const mockExams = Math.min(...Object.keys(need).map((ty) => Math.floor(byType[ty] / need[ty])));
    const g12 = topics.filter((t) => t.grade === 12);
    const thin = topics.filter((t) => t.total < 6).map((t) => t.code);
    return { topics, byType, mockExams, need, thin, grade12Total: g12.reduce((s, t) => s + t.total, 0) };
  });

  route('GET', '/api/bank/quality', ADMIN, ({ user }) => {
    const atts = db.all("SELECT id, assignment_id, score10, layout_json, responses_json, result_json, flagged_json FROM attempts WHERE school_id = ? AND status != 'in_progress' AND score10 IS NOT NULL", user.school_id);
    const stat = {};
    const byAsg = {};
    for (const t of atts) (byAsg[t.assignment_id ?? `p${t.id}`] ??= []).push(t);
    const S = (qid) => (stat[qid] ??= { n: 0, sum: 0, up: 0, upN: 0, low: 0, lowN: 0, choices: [0, 0, 0, 0, 0], flagged: 0 });
    for (const group of Object.values(byAsg)) {
      const sorted = group.slice().sort((x, y) => y.score10 - x.score10);
      const k = sorted.length >= 8 ? Math.max(1, Math.round(sorted.length * 0.27)) : 0;
      sorted.forEach((t, idx) => {
        for (const it of t.result?.items ?? []) {
          const s = S(it.qid);
          const sc = it.max ? it.points / it.max : 0;
          s.n++;
          s.sum += sc;
          if (k && idx < k) { s.up += sc; s.upN++; }
          if (k && idx >= sorted.length - k) { s.low += sc; s.lowN++; }
        }
        for (const q of t.flagged ?? []) S(q).flagged++;
        for (const li of t.layout ?? []) {
          const r = toOriginalResponse(li, t.responses?.[li.qid]);
          const s = S(li.qid);
          if (li.type === 'mcq' || Array.isArray(li.perm)) {
            if (Number.isInteger(r) && r >= 0 && r <= 3) s.choices[r]++;
            else s.choices[4]++;
          }
        }
      });
    }
    const qs = db.all(`SELECT * FROM questions WHERE school_id = ? AND status != 'archived' AND ${VISIBLE_Q_SQL}`, user.school_id, user.id).map(toQuestion);
    const out = [];
    const stemKey = {};
    for (const q of qs) {
      const key = `${q.type}|${String(q.stem).replace(/\s+/g, ' ').trim().toLowerCase()}`;
      (stemKey[key] ??= []).push(q.id);
    }
    for (const q of qs) {
      const s = stat[q.id];
      const issues = [];
      const p = s && s.n ? s.sum / s.n : null;
      const disc = s && s.upN >= 2 && s.lowN >= 2 ? s.up / s.upN - s.low / s.lowN : null;
      if (s && s.n >= 5) {
        if (p < 0.2) issues.push({ code: 'hard', label: 'Quá khó hoặc nghi sai đáp án' });
        if (p > 0.95) issues.push({ code: 'easy', label: 'Quá dễ' });
      }
      if (disc !== null && disc < 0) issues.push({ code: 'wrong-key', label: 'Học sinh giỏi sai nhiều hơn: nghi sai đáp án' });
      if (q.type === 'mcq' && s && s.n >= 8 && Number.isInteger(q.answer)) {
        const top = s.choices.slice(0, 4).map((n, i) => ({ n, i })).sort((x, y) => y.n - x.n)[0];
        if (top.i !== q.answer && top.n > s.choices[q.answer]) issues.push({ code: 'distractor-wins', label: `Phương án ${'ABCD'[top.i]} được chọn nhiều hơn đáp án` });
        const dead = s.choices.slice(0, 4).map((n, i) => ({ n, i })).filter((x) => x.i !== q.answer && x.n === 0);
        if (s.n >= 10 && dead.length) issues.push({ code: 'dead', label: `Phương án nhiễu ${dead.map((x) => 'ABCD'[x.i]).join(', ')} không ai chọn` });
      }
      if (s && s.n >= 5 && s.flagged / s.n >= 0.3) issues.push({ code: 'unsure', label: `${s.flagged}/${s.n} lượt đánh dấu còn phân vân` });
      const dup = stemKey[`${q.type}|${String(q.stem).replace(/\s+/g, ' ').trim().toLowerCase()}`];
      if (dup.length > 1) issues.push({ code: 'duplicate', label: `Trùng với câu #${dup.filter((x) => x !== q.id).join(', #')}` });
      if (q.status === 'draft' && validateQuestion(q).length) issues.push({ code: 'incomplete', label: `Thiếu thông tin: ${validateQuestion(q).join(' ')}` });
      if (issues.length) out.push({ id: q.id, type: q.type, topic: q.topic, form: q.form ?? null, level: q.level, status: q.status, stem: q.stem, uses: s?.n ?? 0, p, disc, issues });
    }
    const weight = { 'wrong-key': 0, hard: 1, 'distractor-wins': 2, incomplete: 3, duplicate: 4, unsure: 5, dead: 6, easy: 7 };
    out.sort((x, y) => Math.min(...x.issues.map((i) => weight[i.code])) - Math.min(...y.issues.map((i) => weight[i.code])) || y.uses - x.uses);
    const counts = {};
    for (const q of out) for (const i of q.issues) counts[i.code] = (counts[i.code] ?? 0) + 1;
    return { questions: out, counts, analysedAttempts: atts.length };
  });

  // ---- lịch sử phiên bản câu hỏi ----
  route('GET', '/api/questions/:id/versions', ADMIN, ({ user, params }) => {
    const q = db.get('SELECT id FROM questions WHERE id = ? AND school_id = ?', params.id, user.school_id);
    if (!q) fail(404, 'Không tìm thấy câu hỏi.');
    const rows = db.all('SELECT v.version, v.snapshot_json, v.reason, v.at, u.display_name FROM question_versions v LEFT JOIN users u ON u.id = v.changed_by WHERE v.qid = ? ORDER BY v.version DESC', q.id);
    return { versions: rows.map((r) => ({ version: r.version, at: r.at, by: r.display_name, reason: r.reason, snapshot: r.snapshot })) };
  });

  route('POST', '/api/questions/:id/restore', ADMIN, ({ user, params, body, ip }) => {
    const q = db.get('SELECT * FROM questions WHERE id = ? AND school_id = ?', params.id, user.school_id);
    if (!q) fail(404, 'Không tìm thấy câu hỏi.');
    const target = `question:${q.id}`;
    if (!canManageQuestion(user, q)) deny(user, 'question_restore', target, 'Chỉ giáo viên tạo câu mới khôi phục được câu này.', ip);
    const v = db.get('SELECT * FROM question_versions WHERE qid = ? AND version = ?', q.id, Number(body.version));
    if (!v) fail(404, 'Không có phiên bản này.');
    const snap = v.snapshot;
    if (snap?.status === 'approved') {
      const errs = validateQuestion(snap);
      if (errs.length) fail(400, `Phiên bản khôi phục không hợp lệ để duyệt: ${errs.join(' ')}`);
    }
    const answerChanged = JSON.stringify(snap.answer ?? null) !== JSON.stringify(q.answer ?? null);
    const sensitive = answerChanged && questionUsed(user.school_id, q.id);
    let reason = body.reason ? String(body.reason).trim() : null;
    if (sensitive) {
      reason = needReason(body);
    }
    db.tx(() => {
      recordVersion(q, user, `Trước khi khôi phục phiên bản ${v.version}`);
      writeQuestionFields(q.id, snap);
    });
    invalidateQuestionIndex(user.school_id);
    audit(user, sensitive ? 'question_answer_change' : 'question_restore', `#${q.id} ← phiên bản ${v.version}`, ip, { target, old: questionSnapshot(q), new: snap, reason });
    return { ok: true };
  });

  // ---- thao tác hàng loạt (có hoàn tác) ----
  const BULK_ACTIONS = ['set_topic', 'set_form', 'set_level', 'archive', 'unarchive'];
  route('POST', '/api/questions/bulk', ADMIN, ({ user, body, ip }) => {
    const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(Number).filter(Number.isInteger))];
    if (!ids.length) fail(400, 'Chọn ít nhất một câu.');
    if (ids.length > 500) fail(400, 'Mỗi lần tối đa 500 câu.');
    if (!BULK_ACTIONS.includes(body.action)) fail(400, 'Thao tác không hợp lệ.');
    if (body.action === 'set_topic' && !TOPIC_BY_CODE[body.value]) fail(400, 'Chuyên đề không hợp lệ.');
    if (body.action === 'set_level' && ![1, 2, 3].includes(Number(body.value))) fail(400, 'Mức độ phải là 1, 2 hoặc 3.');
    const rows = ids.map((id) => db.get('SELECT * FROM questions WHERE id = ? AND school_id = ?', id, user.school_id)).filter(Boolean);
    if (rows.length !== ids.length) fail(404, 'Có câu hỏi không tồn tại trong ngân hàng.');
    const foreign = rows.filter((q) => !canManageQuestion(user, q));
    if (foreign.length) deny(user, `bulk_${body.action}`, foreign.map((q) => `question:${q.id}`).join(','), 'Chỉ giáo viên tạo câu mới sửa hàng loạt được câu này.', ip);
    const before = [];
    db.tx(() => {
      for (const q of rows) {
        const next = { ...questionSnapshot(q) };
        if (body.action === 'set_topic') {
          next.topic = body.value;
          next.form = cleanForm(body.value, null, [q.stem, ...(Array.isArray(q.options) ? q.options : [])].join(' '));
        } else if (body.action === 'set_form') {
          next.form = cleanForm(q.topic, body.value);
        } else if (body.action === 'set_level') next.level = Number(body.value);
        else if (body.action === 'archive') next.status = 'archived';
        else if (body.action === 'unarchive') next.status = q.status === 'archived' ? 'draft' : q.status;
        if (JSON.stringify(next) === JSON.stringify(questionSnapshot(q))) continue;
        recordVersion(q, user, `Hàng loạt: ${body.action}`);
        writeQuestionFields(q.id, next);
        before.push({ id: q.id, snapshot: questionSnapshot(q), ver: db.get('SELECT MAX(version) v FROM question_versions WHERE qid = ?', q.id).v });
      }
    });
    if (before.length) invalidateQuestionIndex(user.school_id);
    const batchId = Number(db.run('INSERT INTO bulk_ops (school_id, user_id, action, value, before_json, at) VALUES (?,?,?,?,?,?)', user.school_id, user.id, body.action, body.value === undefined ? null : String(body.value), JSON.stringify(before), now()).lastInsertRowid);
    audit(user, `bulk_${body.action}`, `${before.length}/${ids.length} câu`, ip, { target: `bulk:${batchId}`, new: { action: body.action, value: body.value ?? null, ids: before.map((b) => b.id) } });
    return { batchId, changed: before.length, unchanged: ids.length - before.length };
  });

  route('POST', '/api/questions/bulk/:id/undo', ADMIN, ({ user, params, ip }) => {
    const op = db.get('SELECT * FROM bulk_ops WHERE id = ? AND school_id = ?', params.id, user.school_id);
    if (!op) fail(404, 'Không tìm thấy thao tác.');
    const target = `bulk:${op.id}`;
    if (op.user_id !== user.id) deny(user, 'bulk_undo', target, 'Chỉ người thực hiện mới hoàn tác được.', ip);
    if (op.undone_at) fail(400, 'Thao tác này đã được hoàn tác.');
    let restored = 0;
    const skipped = [];
    db.tx(() => {
      for (const b of op.before) {
        const cur = db.get('SELECT * FROM questions WHERE id = ? AND school_id = ?', b.id, user.school_id);
        if (!cur || (db.get('SELECT MAX(version) v FROM question_versions WHERE qid = ?', b.id).v ?? 0) !== b.ver) {
          skipped.push(b.id);
          continue;
        }
        recordVersion(cur, user, `Hoàn tác thao tác hàng loạt #${op.id}`);
        writeQuestionFields(b.id, b.snapshot);
        restored++;
      }
      db.run('UPDATE bulk_ops SET undone_at = ? WHERE id = ?', now(), op.id);
    });
    if (restored) invalidateQuestionIndex(user.school_id);
    audit(user, 'bulk_undo', `thao tác #${op.id}: khôi phục ${restored}, bỏ qua ${skipped.length}`, ip, { target, new: { restored, skipped } });
    return { restored, skipped };
  });

  route('GET', '/api/questions/:id/usage', ADMIN, ({ user, params }) => {
    const q = db.get('SELECT * FROM questions WHERE id = ? AND school_id = ?', params.id, user.school_id);
    if (!q || !canSeeQuestion(user, q)) fail(404, 'Không tìm thấy câu hỏi.');
    const cur = toQuestion(q);
    const sameContent = (body) => {
      try {
        const b = JSON.parse(body);
        return ['stem', 'options', 'answer', 'explanation'].every((k) => JSON.stringify(b[k] ?? null) === JSON.stringify(cur[k] ?? null));
      } catch {
        return false;
      }
    };
    const rows = db.all(
      `SELECT e.id, e.title, e.version, e.created_by, e.visibility, e.official, i.pos, i.part, c.body
       FROM exam_items i JOIN exams e ON e.id = i.exam_id LEFT JOIN question_contents c ON c.id = i.content_id
       WHERE i.qid = ? AND e.school_id = ? AND e.superseded_by IS NULL AND (e.visibility != 'private' OR e.created_by = ?)
       ORDER BY e.created_at DESC`,
      q.id, user.school_id, user.id,
    );
    return {
      exams: rows.map((r) => ({
        id: r.id, title: r.title, version: r.version ?? 1, official: Boolean(r.official), position: r.pos + 1, part: r.part,
        outdated: r.body ? !sameContent(r.body) : false,
        assigned: db.get('SELECT COUNT(*) n FROM assignments WHERE exam_id = ?', r.id).n,
      })),
    };
  });

  route('DELETE', '/api/questions/:id', ADMIN, ({ user, params, body, ip }) => {
    const q = db.get('SELECT * FROM questions WHERE id = ? AND school_id = ?', params.id, user.school_id);
    if (!q) fail(404, 'Không tìm thấy câu hỏi.');
    const target = `question:${q.id}`;
    if (!canManageQuestion(user, q)) deny(user, 'question_delete', target, 'Chỉ quản trị nội dung mới xóa được câu này.', ip);
    const reason = needReason(body);
    db.run("UPDATE questions SET status = 'archived', updated_at = ? WHERE id = ?", now(), q.id);
    invalidateQuestionIndex(user.school_id);
    audit(user, 'question_delete', `#${q.id}`, ip, { target, old: { status: q.status, stem: String(q.stem).slice(0, 120) }, new: { status: 'archived' }, reason });
    return { ok: true };
  });

  route('GET', '/api/questions/export.xlsx', ADMIN, async ({ user, query, ip }) => {
    const where = ['school_id = ?', "status != 'archived'"];
    const p = [user.school_id];
    if (query.status && query.status !== 'all') (where.push('status = ?'), p.push(query.status));
    if (query.topic) (where.push('topic = ?'), p.push(query.topic));
    if (query.type) (where.push('type = ?'), p.push(query.type));
    const qs = db.all(`SELECT * FROM questions WHERE ${where.join(' AND ')} ORDER BY id LIMIT 5000`, ...p).map(toQuestion);
    const kind = { mcq: 'TN', tf: 'DS', short: 'TLN' };
    const rows = qs.map((q) => [kind[q.type], q.stem, ...(q.type === 'short' ? ['', '', '', ''] : q.options), q.type === 'mcq' ? 'ABCD'[q.answer] : q.type === 'tf' ? q.answer.map((x) => (x ? 'Đ' : 'S')).join('') : String(q.answer ?? ''), q.topic ?? '', q.level, q.explanation ?? '']);
    const data = await buildXlsx([{ name: 'Câu hỏi', columns: SHEET_HEADERS.map((h, i) => ({ header: h, width: [8, 60, 24, 24, 24, 24, 10, 16, 8, 50][i] })), rows }]);
    audit(user, 'data_export', `ngân hàng câu hỏi (Excel): ${rows.length} câu`, ip, { target: 'questions' });
    return { __file: { name: 'ngan-hang-cau-hoi.xlsx', type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', data } };
  });

  // Đặt sau export.xlsx để đường dẫn tĩnh được khớp trước
  route('GET', '/api/questions/:id', STAFF, ({ user, params }) => {
    const row = db.get('SELECT * FROM questions WHERE id = ? AND school_id = ?', params.id, user.school_id);
    if (!row || !canSeeQuestion(user, row)) fail(404, 'Không tìm thấy câu hỏi.');
    return { question: { ...toQuestion(row), outcomes: curriculum.codesOfQuestions([row.id])[row.id] ?? [] } };
  });
}
