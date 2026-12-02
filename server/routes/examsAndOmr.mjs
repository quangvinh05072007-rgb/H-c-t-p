import JSZip from 'jszip';
import { posInt, safeCsvCell } from '../security.mjs';
import { sameAnswer } from '../../shared/parse.mjs';
import { makeRng } from '../../shared/rng.mjs';
import { generateExam, imageOptions, makeVariants, variantLayout, OFFICIAL_BLUEPRINT, toOriginalResponse } from '../../shared/generate.mjs';
import { gradeAttempt } from '../../shared/grading.mjs';
import { diagnoseAttempt } from '../../shared/diagnose.mjs';
import { examToDocx, crossAnswerKey } from '../../shared/exportExam.mjs';
import { examToPdf } from '../../shared/exportExamPdf.mjs';
import { exportAnswerSheetDocx } from '../../shared/exportAnswerSheetDocx.mjs';
import { exportMatrixDocx } from '../../shared/exportMatrixDocx.mjs';
import { cleanCategory, examCategory } from '../../shared/examCategory.mjs';
import { cleanExamMeta, examMetaView } from '../../shared/examMeta.mjs';
import { TOPICS, TOPIC_BY_CODE } from '../../shared/topics.mjs';
import { processOmrImage, generateOmrTemplateHtml } from '../omr.mjs';

export function registerExamAndOmrRoutes(ctx) {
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
    validateQuestion,
    visibleExam,
    canSeeQuestion,
    examLocked,
    lockReason,
    writeExamMeta,
    examStats,
    documentInfo,
    questionsMap,
    finalize,
  } = ctx;

  function bankPool(user) {
    return db.all("SELECT id, type, topic, form, level, status FROM questions WHERE school_id = ? AND status = 'approved' AND (scope IS NULL OR scope != 'private')", user.school_id);
  }
  function recentIds(user) {
    return new Set(db.all('SELECT items_json FROM exams WHERE school_id = ? AND created_by = ? AND trashed_at IS NULL ORDER BY created_at DESC LIMIT 5', user.school_id, user.id).flatMap(e => e.items.map(x => x.qid)));
  }
  function cleanCells(raw) {
    if (!Array.isArray(raw) || !raw.length || raw.length > 300) fail(400, 'Ma trận chi tiết cần từ 1 đến 300 ô.');
    const keys = new Set(), counts = { mcq: 0, tf: 0, short: 0 };
    const cells = raw.map(c => {
      if (!c || !Object.hasOwn(counts, c.type) || !Object.hasOwn(TOPIC_BY_CODE, c.topic) ||
          ![1,2,3].includes(c.level) || !Number.isInteger(c.count) || c.count < 1 || c.count > 100) fail(400, 'Ô ma trận không hợp lệ.');
      const key = c.topic + ':' + c.type + ':' + c.level;
      if (keys.has(key)) fail(400, 'Ô ma trận bị trùng.');
      keys.add(key); counts[c.type] += c.count;
      return { topic: c.topic, type: c.type, level: c.level, count: c.count };
    });
    if (counts.mcq > 60 || counts.tf > 20 || counts.short > 20) fail(400, 'Ma trận tối đa 60 TN, 20 Đ/S, 20 trả lời ngắn.');
    return { cells, counts };
  }
  function assertExactMatrix(blueprint, items) {
    if (blueprint?.cells == null) return;
    const { cells } = cleanCells(blueprint.cells);
    const expected = new Map(cells.map(c => [c.topic + ':' + c.type + ':' + c.level, c.count]));
    const actual = new Map();
    if (new Set(items.map(i => i.qid)).size !== items.length) fail(400, 'Đề theo ma trận không được trùng câu.');
    for (const i of items) { const key = i.topic + ':' + i.type + ':' + i.level; actual.set(key, (actual.get(key) ?? 0) + 1); }
    if (actual.size !== expected.size || [...expected].some(([k,v]) => actual.get(k) !== v)) fail(409, 'Đề không còn khớp ma trận chi tiết. Điều chỉnh ma trận hoặc sinh lại đề trước khi lưu.');
  }
  route('GET', '/api/exams/bank-coverage', STAFF, ({ user }) => {
    const recent = recentIds(user);
    const cells = new Map();
    for (const q of bankPool(user)) {
      const key = q.topic + ':' + q.type + ':' + q.level;
      const c = cells.get(key) ?? { topic: q.topic, type: q.type, level: q.level, available: 0, fresh: 0 };
      c.available++; if (!recent.has(q.id)) c.fresh++;
      cells.set(key, c);
    }
    return { cells: [...cells.values()] };
  });
  route('POST', '/api/exams/generate', STAFF, ({ user, body }) => {
    if (body.cells != null) {
      const { cells, counts } = cleanCells(body.cells);
      const recent = recentIds(user);
      const rng = makeRng(String(body.seed ?? user.id + '-' + now()));
      const pool = bankPool(user);
      const lockedIds = body.lockedIds ?? [];
      if (!Array.isArray(lockedIds) || lockedIds.length > 100 || lockedIds.some(id => !Number.isSafeInteger(id) || id <= 0) || new Set(lockedIds).size !== lockedIds.length) fail(400, 'Danh sách câu giữ lại không hợp lệ.');
      const lockSet = new Set(lockedIds);
      const locked = pool.filter(q=>lockSet.has(q.id));
      const cellFor = q=>cells.find(c=>c.topic===q.topic&&c.type===q.type&&c.level===q.level);
      if (locked.length!==lockedIds.length || locked.some(q=>!cellFor(q) || (body.strictFresh===true&&recent.has(q.id)))) fail(409,'Có câu giữ lại không còn phù hợp hoặc đã xuất hiện trong đề gần đây. Bỏ giữ câu đó trước khi sinh.');
      if (cells.some(c=>locked.filter(q=>cellFor(q)===c).length>c.count)) fail(409,'Số câu giữ lại vượt chỉ tiêu của một ô ma trận.');
      const items = [], matrix = {}, shortages = [], warnings = [];
      for (const c of cells) {
        const candidates = pool.filter(q => q.topic === c.topic && q.type === c.type && q.level === c.level && (body.strictFresh !== true || !recent.has(q.id)));
        const ranked = candidates.map(q => ({ q, random: rng() })).sort((a,b) => Number(lockSet.has(b.q.id)) - Number(lockSet.has(a.q.id)) || Number(recent.has(a.q.id)) - Number(recent.has(b.q.id)) || a.random - b.random);
        if (ranked.length < c.count) shortages.push({ ...c, need: c.count, got: ranked.length });
        for (const { q } of ranked.slice(0, c.count)) {
          items.push({ qid: q.id, type: q.type, topic: q.topic, level: q.level, ...(q.form ? { form: q.form } : {}) });
          matrix[q.topic] ??= { 1: 0, 2: 0, 3: 0, total: 0 };
          matrix[q.topic][q.level]++; matrix[q.topic].total++;
        }
      }
      if (shortages.length) fail(409, 'Ngân hàng thiếu câu cho ' + shortages.length + ' ô ma trận. Không sinh đề thiếu hoặc bù sai mức độ.');
      const reused = items.filter(i => recent.has(i.qid)).length;
      if (reused) warnings.push(reused + ' câu đã dùng trong 5 đề gần đây.');
      const qmap = questionsMap(user.school_id, items.map(i => i.qid));
      for (const item of items) if (imageOptions(qmap[item.qid])) item.fixedOptions = true;
      return { items, shortages, warnings, matrix, questions: qmap, blueprint: { cells, counts, strictFresh: body.strictFresh === true }, poolSize: pool.length };
    }
    const pool = db.all("SELECT id, type, topic, form, level, status FROM questions WHERE school_id = ? AND status = 'approved' AND (scope IS NULL OR scope != 'private')", user.school_id);
    const recent = [...recentIds(user)];
    const bp = { ...OFFICIAL_BLUEPRINT, ...body, avoidIds: recent, seed: body.seed ?? `${user.id}-${now()}` };
    const res = generateExam(pool, bp);
    const qmap = questionsMap(user.school_id, res.items.map((x) => x.qid));
    return { ...res, blueprint: bp, questions: qmap, poolSize: pool.length };
  });

  // ---- mẫu ma trận đề ----
  const cleanBlueprint = (bp) => {
    const counts = {};
    for (const t of ['mcq', 'tf', 'short']) counts[t] = Math.max(0, Math.min(100, Math.floor(Number(bp?.counts?.[t]) || 0)));
    if (!counts.mcq && !counts.tf && !counts.short) fail(400, 'Mẫu cần có ít nhất một câu.');
    const levels = {};
    for (const l of [1, 2, 3]) levels[l] = Math.max(0, Math.min(100, Number(bp?.levels?.[l]) || 0));
    if (levels[1] + levels[2] + levels[3] <= 0) fail(400, 'Tỉ lệ mức độ không được bằng 0.');
    const topics = (Array.isArray(bp?.topics) ? bp.topics : []).filter((t) => TOPIC_BY_CODE[t]);
    const detailed = bp?.cells != null ? cleanCells(bp.cells) : null;
    return { counts: detailed?.counts ?? counts, levels, topics, ...(detailed ? { cells: detailed.cells, strictFresh: bp.strictFresh === true } : {}), durationMin: Math.max(5, Math.min(300, Math.floor(Number(bp?.durationMin) || 90))) };
  };

  route('GET', '/api/blueprints', STAFF, ({ user }) => ({
    blueprints: db
      .all('SELECT b.id, b.name, b.blueprint_json, b.shared, b.owner_id, b.created_at, u.display_name owner FROM blueprint_templates b JOIN users u ON u.id = b.owner_id WHERE b.school_id = ? AND (b.shared = 1 OR b.owner_id = ?) ORDER BY b.created_at DESC', user.school_id, user.id)
      .map((b) => ({ id: b.id, name: b.name, blueprint: b.blueprint, shared: !!b.shared, owner: b.owner, mine: b.owner_id === user.id })),
  }));

  route('POST', '/api/blueprints', STAFF, ({ user, body, ip }) => {
    const name = String(body.name ?? '').trim().slice(0, 80);
    if (!name) fail(400, 'Đặt tên cho mẫu.');
    const blueprint = cleanBlueprint(body.blueprint);
    const id = Number(db.run('INSERT INTO blueprint_templates (school_id, owner_id, name, blueprint_json, shared, created_at) VALUES (?,?,?,?,?,?)', user.school_id, user.id, name, JSON.stringify(blueprint), body.shared ? 1 : 0, now()).lastInsertRowid);
    audit(user, 'blueprint_create', name, ip, { target: `blueprint:${id}` });
    return { id };
  });

  route('DELETE', '/api/blueprints/:id', STAFF, ({ user, params, ip }) => {
    const b = db.get('SELECT * FROM blueprint_templates WHERE id = ? AND school_id = ?', params.id, user.school_id);
    if (!b) fail(404, 'Không tìm thấy mẫu.');
    const target = `blueprint:${b.id}`;
    if (b.owner_id !== user.id) deny(user, 'blueprint_delete', target, 'Chỉ giáo viên tạo mẫu mới xóa được.', ip);
    db.run('DELETE FROM blueprint_templates WHERE id = ? AND school_id = ?', b.id, user.school_id);
    audit(user, 'blueprint_delete', b.name, ip, { target, old: b.blueprint });
    return { ok: true };
  });

  // ---- nhân bản & tạo đề ----
  function saveNewExam(user, { title, qids, durationMin, variantCount, blueprint, parentId = null, sourceSnapshot = {} }) {
    const qmap = questionsMap(user.school_id, qids);
    for (const qid of qids) {
      if (sourceSnapshot[qid]) qmap[qid] = sourceSnapshot[qid];
      else if (!qmap[qid] || !canSeeQuestion(user, qmap[qid])) fail(400, 'Câu hỏi không thuộc nguồn được phép sử dụng.');
    }
    const items = qids.map((qid) => ({ qid, type: qmap[qid].type, topic: qmap[qid].topic, form: qmap[qid].form ?? null, level: qmap[qid].level, group: qmap[qid].group_id ?? null, fixedOptions: imageOptions(qmap[qid]) }));
    const variants = makeVariants(items, variantCount, `${user.id}-${now()}-${title}`);
    return Number(
      db.run(
        'INSERT INTO exams (school_id, title, blueprint_json, items_json, duration_min, variants_json, snapshot_json, created_by, created_at, visibility, parent_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        user.school_id, title, JSON.stringify(blueprint ?? {}), JSON.stringify(items), durationMin, JSON.stringify(variants), JSON.stringify(qmap), user.id, now(), 'private', parentId,
      ).lastInsertRowid,
    );
  }

  route('POST', '/api/exams/:id/equivalent', STAFF, ({ user, params, ip }) => {
    const e = visibleExam(user, params.id);
    const used = new Set(e.items.map((x) => x.qid));
    const pool = db.all("SELECT id, type, topic, form, level, group_id FROM questions WHERE school_id = ? AND status = 'approved' AND (scope IS NULL OR scope != 'private')", user.school_id)
      .filter((q) => !used.has(q.id) && !q.group_id);
    const rng = makeRng(`eq-${e.id}-${now()}`);
    const take = (pred) => {
      const cand = pool.filter((q) => !used.has(q.id) && pred(q));
      if (!cand.length) return null;
      const q = cand[Math.floor(rng() * cand.length)];
      used.add(q.id);
      return q.id;
    };
    const qids = [];
    let exact = 0, relaxed = 0, kept = 0;
    for (const it of e.items) {
      if (it.group) { qids.push(it.qid); kept++; continue; }
      const itemForm = it.form ?? e.snapshot?.[it.qid]?.form ?? null;
      // Ưu tiên khớp đúng cả Dạng bài (Tầng 4) + Chuyên đề + Mức độ, rồi mới nới về Chuyên đề + Mức độ
      let id = itemForm ? take((q) => q.type === it.type && q.topic === it.topic && q.form === itemForm && q.level === it.level) : null;
      if (!id) id = take((q) => q.type === it.type && q.topic === it.topic && q.level === it.level);
      if (id) exact++;
      else {
        id = (itemForm ? take((q) => q.type === it.type && q.topic === it.topic && q.form === itemForm) : null)
          ?? take((q) => q.type === it.type && q.topic === it.topic)
          ?? take((q) => q.type === it.type && q.level === it.level && TOPIC_BY_CODE[q.topic]?.grade === TOPIC_BY_CODE[it.topic]?.grade);
        if (id) relaxed++;
      }
      if (!id) { id = it.qid; kept++; }
      qids.push(id);
    }
    if (kept === e.items.length) fail(400, 'Ngân hàng chưa có câu thay thế nào phù hợp. Bổ sung câu cùng chuyên đề và mức độ (xem tab Độ phủ).');
    const id = saveNewExam(user, { title: `${e.title} – đề tương đương`, qids, durationMin: e.duration_min, variantCount: e.variants.length || 4, blueprint: e.blueprint, parentId: e.id, sourceSnapshot: e.snapshot });
    const warnings = [];
    if (relaxed) warnings.push(`${relaxed} câu không có câu cùng chuyên đề và mức độ, đã lấy câu gần nhất (cùng chuyên đề hoặc cùng mức độ).`);
    if (kept) warnings.push(`${kept} câu giữ nguyên vì không có câu thay thế${e.items.some((x) => x.group) ? ' hoặc là câu chùm' : ''}.`);
    audit(user, 'exam_equivalent', `#${e.id} → #${id}: ${exact} khớp, ${relaxed} gần, ${kept} giữ`, ip, { target: `exam:${id}` });
    return { id, exact, relaxed, kept, warnings };
  });

  route('POST', '/api/exams/official', ADMIN, ({ user, body, ip }) => {
    const pool = db.all("SELECT id, type, topic, level, status FROM questions WHERE school_id = ? AND status = 'approved' AND (scope IS NULL OR scope != 'private')", user.school_id);
    const grade = [10, 11, 12].includes(Number(body.grade)) ? Number(body.grade) : null;
    const topics = grade ? TOPICS.filter((t) => t.grade === grade).map((t) => t.code) : [];
    const g = generateExam(pool, { ...OFFICIAL_BLUEPRINT, topics, seed: `official-${user.id}-${now()}` });
    const need = OFFICIAL_BLUEPRINT.counts;
    const got = { mcq: 0, tf: 0, short: 0 };
    for (const it of g.items) got[it.type]++;
    if (got.mcq < need.mcq || got.tf < need.tf || got.short < need.short) {
      fail(400, `Ngân hàng chưa đủ câu đã duyệt (có ${got.mcq}/${need.mcq} trắc nghiệm, ${got.tf}/${need.tf} đúng/sai, ${got.short}/${need.short} trả lời ngắn). Xem tab Độ phủ để biết cần bổ sung gì.`);
    }
    const title = String(body.title ?? '').trim() || `Đề thi thử tốt nghiệp THPT – ${new Date(now()).toLocaleDateString('vi-VN')}`;
    const id = saveNewExam(user, { title, qids: g.items.map((x) => x.qid), durationMin: OFFICIAL_BLUEPRINT.durationMin, variantCount: 4, blueprint: { ...OFFICIAL_BLUEPRINT, topics } });
    db.run("UPDATE exams SET visibility = 'school', official = 1 WHERE id = ?", id);
    audit(user, 'exam_official', `#${id} ${title}`, ip, { target: `exam:${id}` });
    return { id, title, warnings: g.warnings ?? [] };
  });

  route('POST', '/api/exams/:id/clone', STAFF, ({ user, params, body, ip }) => {
    const e = visibleExam(user, params.id);
    const fresh = questionsMap(user.school_id, e.items.map((x) => x.qid));
    const snapshot = {};
    for (const it of e.items) snapshot[it.qid] = fresh[it.qid] && fresh[it.qid].status === 'approved' && canSeeQuestion(user, fresh[it.qid]) ? fresh[it.qid] : e.snapshot[it.qid];
    const items = e.items.map((x) => ({ ...x, group: snapshot[x.qid]?.group_id ?? x.group ?? null, fixedOptions: imageOptions(snapshot[x.qid]) }));
    const variants = makeVariants(items, e.variants.length, `${user.id}-${now()}`);
    const title = String(body.title ?? '').trim() || `${e.title} (bản sao)`;
    const id = Number(
      db
        .run('INSERT INTO exams (school_id, title, blueprint_json, items_json, duration_min, variants_json, snapshot_json, created_by, created_at, visibility, parent_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)', user.school_id, title, JSON.stringify(e.blueprint ?? {}), JSON.stringify(items), e.duration_min, JSON.stringify(variants), JSON.stringify(snapshot), user.id, now(), 'private', e.id)
        .lastInsertRowid,
    );
    audit(user, 'exam_clone', `#${e.id} → #${id}`, ip, { target: `exam:${id}`, old: { from: e.id } });
    return { id };
  });

  route('POST', '/api/exams', STAFF, ({ user, body, ip }) => {
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) fail(400, 'Đề chưa có câu nào.');
    if (!String(body.title ?? '').trim()) fail(400, 'Đặt tên đề.');
    const qmap = questionsMap(user.school_id, items.map((x) => Number(x.qid)));
    for (const it of items) {
      const q = qmap[it.qid];
      if (!q || !canSeeQuestion(user, q)) fail(400, `Câu #${it.qid} không có trong ngân hàng.`);
      if (q.status !== 'approved') fail(400, `Câu #${it.qid} chưa được duyệt. Chỉ câu đã duyệt mới vào đề.`);
    }
    const norm = items.map((x) => ({ qid: Number(x.qid), type: qmap[x.qid].type, topic: qmap[x.qid].topic, form: qmap[x.qid].form ?? null, level: qmap[x.qid].level, group: qmap[x.qid].group_id ?? null, fixedOptions: imageOptions(qmap[x.qid]) }));
    assertExactMatrix(body.blueprint, norm);
    const variants = makeVariants(norm, Number(body.variants) || 4, body.seed ?? `${user.id}-${now()}`);
    const isAdmin = user.role === 'admin';
    const publicPractice = isAdmin && (body.publicPractice !== undefined || body.official !== undefined ? Boolean(body.publicPractice || body.official) : true);
    const vis = isAdmin ? (publicPractice || body.visibility === 'school' ? 'school' : 'private') : (body.visibility === 'school' ? 'school' : 'private');
    const r = db.run(
      'INSERT INTO exams (school_id, title, blueprint_json, items_json, duration_min, variants_json, snapshot_json, created_by, created_at, visibility, dept, category, official) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      user.school_id,
      String(body.title).trim(),
      JSON.stringify(body.blueprint ?? {}),
      JSON.stringify(norm),
      Math.max(5, Number(body.durationMin) || 90),
      JSON.stringify(variants),
      JSON.stringify(qmap),
      user.id,
      now(),
      vis,
      body.dept ? String(body.dept).trim().slice(0, 40) : null,
      cleanCategory(body.category),
      publicPractice ? 1 : 0,
    );
    const meta = cleanExamMeta(body.meta ?? {});
    if (!meta.errors.length) writeExamMeta(Number(r.lastInsertRowid), meta.value);
    audit(user, 'exam_create', `#${r.lastInsertRowid} ${body.title}`, ip);
    return { id: Number(r.lastInsertRowid) };
  });

  route('POST', '/api/exams/:id/official', ADMIN, ({ user, params, body, ip }) => {
    const e = db.get('SELECT id, school_id, created_by, visibility, superseded_by, trashed_at FROM exams WHERE id = ?', params.id);
    if (!e || e.school_id !== user.school_id || e.trashed_at) fail(404, 'Không tìm thấy đề.');
    const on = Boolean(body.official ?? body.publicPractice);
    db.run("UPDATE exams SET official = ?, visibility = CASE WHEN ? = 1 THEN 'school' ELSE visibility END WHERE id = ?", on ? 1 : 0, on ? 1 : 0, e.id);
    audit(user, 'exam_official', `#${e.id} → ${on ? 'mở tự luyện' : 'ẩn tự luyện'}`, ip, { target: `exam:${e.id}` });
    return { ok: true, official: on, publicPractice: on };
  });

  route('PUT', '/api/exams/:id/meta', STAFF, ({ user, params, body, ip }) => {
    const e = db.get('SELECT id, school_id, created_by, title, trashed_at FROM exams WHERE id = ?', params.id);
    if (!e || e.school_id !== user.school_id || e.trashed_at) fail(404, 'Không tìm thấy đề.');
    if (user.role !== 'admin' && e.created_by !== user.id) deny(user, 'exam_meta', `exam:${e.id}`, 'Chỉ tác giả đề hoặc quản trị nội dung mới sửa thông tin đề.', ip);
    const { value, errors } = cleanExamMeta(body ?? {});
    if (errors.length) fail(400, errors.join(' '));
    if (Object.prototype.hasOwnProperty.call(body ?? {}, 'category')) {
      const c = cleanCategory(body.category);
      if (body.category && !c) fail(400, 'Loại đề không hợp lệ.');
      db.run('UPDATE exams SET category = ? WHERE id = ?', c, e.id);
    }
    if (body?.title !== undefined) {
      const t = String(body.title).trim().slice(0, 200);
      if (!t) fail(400, 'Đặt tên đề.');
      db.run('UPDATE exams SET title = ? WHERE id = ?', t, e.id);
    }
    writeExamMeta(e.id, value);
    audit(user, 'exam_meta', `#${e.id}`, ip, { target: `exam:${e.id}`, new: { ...value, category: body?.category, title: body?.title } });
    const row = db.get('SELECT * FROM exams WHERE id = ?', e.id);
    return { ok: true, meta: examMetaView(row), category: examCategory(row.category, row.title, row.duration_min), title: row.title };
  });

  route('GET', '/api/documents/:id', STAFF, ({ user, params }) => {
    const d = db.get('SELECT * FROM documents WHERE id = ? AND school_id = ?', params.id, user.school_id);
    if (!d || (user.role !== 'admin' && d.uploaded_by !== user.id)) fail(404, 'Không tìm thấy file đề gốc.');
    return { __file: { name: d.name, type: d.mime, data: Buffer.from(d.data) } };
  });

  // Only unused private exams may enter the trash; retain all data and links.
  route('POST', '/api/exams/:id/trash', STAFF, ({ user, params, ip }) => {
    const e = visibleExam(user, params.id);
    if (e.created_by !== user.id || e.official || e.visibility !== 'private' || examLocked(e)) fail(409, 'Chỉ chuyển đề riêng chưa sử dụng của mình vào thùng rác.');
    db.run('UPDATE exams SET trashed_at = ? WHERE id = ?', now(), e.id);
    audit(user, 'exam_trash', `#${e.id}`, ip);
    return { ok: true };
  });
  route('POST', '/api/exams/:id/restore', STAFF, ({ user, params, ip }) => {
    const e = db.get('SELECT id FROM exams WHERE id = ? AND school_id = ? AND created_by = ? AND trashed_at IS NOT NULL', params.id, user.school_id, user.id);
    if (!e) fail(404, 'Không tìm thấy đề trong thùng rác.');
    db.run('UPDATE exams SET trashed_at = NULL WHERE id = ?', e.id);
    audit(user, 'exam_restore', `#${e.id}`, ip);
    return { ok: true };
  });
  route('GET', '/api/teacher/exam-trash', STAFF, ({ user }) => ({
    exams: db.all('SELECT id, title, trashed_at FROM exams WHERE school_id = ? AND created_by = ? AND trashed_at IS NOT NULL ORDER BY trashed_at DESC', user.school_id, user.id),
  }));
  const draftKey = (raw) => {
    const key = String(raw ?? '');
    if (!/^(word|bank|bank-\d+)$/.test(key)) fail(400, 'Mã bản nháp không hợp lệ.');
    return key;
  };
  route('GET', '/api/teacher/exam-drafts/:key', STAFF, ({ user, params }) => {
    const row = db.get('SELECT body_json, updated_at FROM teacher_exam_drafts WHERE user_id = ? AND draft_key = ?', user.id, draftKey(params.key));
    return { draft: row?.body ?? null, updatedAt: row?.updated_at ?? null };
  });
  route('PUT', '/api/teacher/exam-drafts/:key', STAFF, ({ user, params, body }) => {
    const key = draftKey(params.key);
    if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'Bản nháp không hợp lệ.');
    const json = JSON.stringify(body);
    if (Buffer.byteLength(json) > 1024 * 1024) fail(413, 'Bản nháp vượt quá 1 MB.');
    if (!db.get('SELECT 1 n FROM teacher_exam_drafts WHERE user_id = ? AND draft_key = ?', user.id, key) &&
        db.get('SELECT COUNT(*) n FROM teacher_exam_drafts WHERE user_id = ?', user.id).n >= 50) fail(409, 'Tối đa 50 bản nháp.');
    db.run('INSERT INTO teacher_exam_drafts (user_id, draft_key, body_json, updated_at) VALUES (?,?,?,?) ON CONFLICT(user_id,draft_key) DO UPDATE SET body_json=excluded.body_json, updated_at=excluded.updated_at', user.id, key, json, now());
    return { ok: true };
  });
  route('DELETE', '/api/teacher/exam-drafts/:key', STAFF, ({ user, params }) => {
    db.run('DELETE FROM teacher_exam_drafts WHERE user_id = ? AND draft_key = ?', user.id, draftKey(params.key));
    return { ok: true };
  });

  // Thư mục riêng của giáo viên
  route('GET', '/api/exam-folders', STAFF, ({ user }) => ({
    folders: db.all(
      'SELECT f.id, f.name, f.parent_id, (SELECT COUNT(*) FROM exam_folder_items i JOIN exams e ON e.id = i.exam_id WHERE i.folder_id = f.id AND e.superseded_by IS NULL AND e.trashed_at IS NULL) n FROM exam_folders f WHERE f.owner_id = ? ORDER BY f.name',
      user.id,
    ),
  }));

  route('POST', '/api/exam-folders', STAFF, ({ user, body }) => {
    const name = String(body?.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name) fail(400, 'Đặt tên thư mục.');
    if (db.get('SELECT COUNT(*) n FROM exam_folders WHERE owner_id = ?', user.id).n >= 100) fail(400, 'Tối đa 100 thư mục.');
    const parentId = body.parentId == null ? null : ownFolder(user, Number(body.parentId)).id;
    const r = db.run('INSERT INTO exam_folders (school_id, owner_id, name, created_at, parent_id) VALUES (?,?,?,?,?)', user.school_id, user.id, name, now(), parentId);
    return { id: Number(r.lastInsertRowid), name };
  });

  const ownFolder = (user, id) => {
    const f = db.get('SELECT * FROM exam_folders WHERE id = ? AND owner_id = ? AND school_id = ?', id, user.id, user.school_id);
    if (!f) fail(404, 'Không tìm thấy thư mục.');
    return f;
  };

  route('PUT', '/api/exam-folders/:id', STAFF, ({ user, params, body }) => {
    const f = ownFolder(user, params.id);
    const name = String(body?.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name) fail(400, 'Đặt tên thư mục.');
    db.run('UPDATE exam_folders SET name = ? WHERE id = ?', name, f.id);
    return { ok: true };
  });

  route('DELETE', '/api/exam-folders/:id', STAFF, ({ user, params }) => {
    const f = ownFolder(user, params.id);
    db.tx(() => {
      db.run('UPDATE exam_folders SET parent_id = ? WHERE parent_id = ? AND owner_id = ?', f.parent_id ?? null, f.id, user.id);
      db.run('DELETE FROM exam_folder_items WHERE folder_id = ?', f.id);
      db.run('DELETE FROM exam_folders WHERE id = ?', f.id);
    });
    return { ok: true };
  });

  route('POST', '/api/exam-folders/:id/items', STAFF, ({ user, params, body }) => {
    const f = ownFolder(user, params.id);
    const e = visibleExam(user, Number(body?.examId));
    if (body?.add === false) db.run('DELETE FROM exam_folder_items WHERE folder_id = ? AND exam_id = ?', f.id, e.id);
    else db.run('INSERT OR IGNORE INTO exam_folder_items (folder_id, exam_id, added_at) VALUES (?,?,?)', f.id, e.id, now());
    return { ok: true };
  });

  route('PUT', '/api/exams/:id/category', STAFF, ({ user, params, body, ip }) => {
    const e = db.get('SELECT id, school_id, created_by, title, trashed_at FROM exams WHERE id = ?', params.id);
    if (!e || e.school_id !== user.school_id || e.trashed_at) fail(404, 'Không tìm thấy đề.');
    if (user.role !== 'admin' && e.created_by !== user.id) deny(user, 'exam_edit', `exam:${e.id}`, 'Chỉ tác giả đề hoặc quản trị nội dung mới đổi được loại đề.', ip);
    const category = cleanCategory(body.category);
    if (body.category && !category) fail(400, 'Loại đề không hợp lệ.');
    db.run('UPDATE exams SET category = ? WHERE id = ?', category, e.id);
    audit(user, 'exam_category', `#${e.id} → ${category ?? 'tự đoán'}`, ip);
    return { ok: true, category: examCategory(category, e.title, 90) };
  });

  route('PUT', '/api/exams/:id', STAFF, ({ user, params, body, ip }) => {
    const e = db.get('SELECT * FROM exams WHERE id = ?', params.id);
    if (!e || e.school_id !== user.school_id || e.trashed_at) fail(404, 'Không tìm thấy đề.');
    if (user.role !== 'admin' && e.created_by !== user.id) deny(user, 'exam_edit', `exam:${e.id}`, 'Chỉ tác giả đề hoặc quản trị nội dung mới chỉnh sửa được đề này.', ip);
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) fail(400, 'Đề chưa có câu nào.');
    if (!String(body.title ?? '').trim()) fail(400, 'Đặt tên đề.');
    const qmap = questionsMap(user.school_id, items.map((x) => Number(x.qid)));
    for (const it of items) {
      const q = qmap[it.qid];
      if (!q || !canSeeQuestion(user, q)) fail(400, `Câu #${it.qid} không có trong ngân hàng.`);
      if (q.status !== 'approved') fail(400, `Câu #${it.qid} chưa được duyệt. Chỉ câu đã duyệt mới vào đề.`);
    }
    const norm = items.map((x) => ({
      qid: Number(x.qid),
      type: qmap[x.qid].type,
      topic: qmap[x.qid].topic,
      form: qmap[x.qid].form ?? null,
      level: qmap[x.qid].level,
      group: qmap[x.qid].group_id ?? null,
      fixedOptions: imageOptions(qmap[x.qid]),
    }));
    assertExactMatrix(body.blueprint ?? e.blueprint, norm);
    const varCount = Math.min(24, Math.max(1, Number(body.variants) || e.variants?.length || 4));
    const variants = makeVariants(norm, varCount, body.seed ?? `${e.id}-${now()}`);
    if (e.superseded_by) fail(409, 'Đây là phiên bản cũ của đề. Hãy mở phiên bản mới nhất để sửa.');
    if (examLocked(e)) {
      const r = db.run(
        `INSERT INTO exams (school_id, title, blueprint_json, items_json, duration_min, variants_json, snapshot_json, created_by, created_at, visibility, dept, category, official, version, root_id, parent_id)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        e.school_id, String(body.title).trim(), JSON.stringify(body.blueprint ?? e.blueprint ?? {}), JSON.stringify(norm),
        Math.max(5, Number(body.durationMin) || e.duration_min || 90), JSON.stringify(makeVariants(norm, varCount, `${e.id}-v${(e.version ?? 1) + 1}-${now()}`)),
        JSON.stringify(qmap), e.created_by, now(), e.visibility, e.dept, e.category, e.official ?? 0, (e.version ?? 1) + 1, e.root_id ?? e.id, e.parent_id,
      );
      const newId = Number(r.lastInsertRowid);
      db.run('UPDATE exams SET superseded_by = ? WHERE id = ?', newId, e.id);
      db.run('UPDATE exams SET school_year = ?, grade = ?, term = ?, session = ?, source = ?, exam_date = ?, tags_json = ?, document_id = ? WHERE id = ?',
        e.school_year, e.grade, e.term, e.session, e.source, e.exam_date, e.tags ? JSON.stringify(e.tags) : null, e.document_id ?? null, newId);
      db.run('UPDATE OR IGNORE exam_folder_items SET exam_id = ? WHERE exam_id = ?', newId, e.id);
      audit(user, 'exam_new_version', `#${e.id} → #${newId} (v${(e.version ?? 1) + 1})`, ip, { target: `exam:${newId}`, old: { from: e.id, reason: lockReason(e) } });
      return { id: newId, ok: true, newVersion: true, version: (e.version ?? 1) + 1, previousId: e.id, reason: lockReason(e) };
    }
    db.run(
      'UPDATE exams SET title = ?, blueprint_json = ?, items_json = ?, duration_min = ?, variants_json = ?, snapshot_json = ? WHERE id = ?',
      String(body.title).trim(),
      JSON.stringify(body.blueprint ?? e.blueprint ?? {}),
      JSON.stringify(norm),
      Math.max(5, Number(body.durationMin) || e.duration_min || 90),
      JSON.stringify(variants),
      JSON.stringify(qmap),
      e.id,
    );
    audit(user, 'exam_edit', `#${e.id} ${body.title}`, ip, { target: `exam:${e.id}` });
    return { id: e.id, ok: true };
  });

  route('GET', '/api/exams', STAFF, ({ user, query }) => {
    const rows = db.all(
      `SELECT e.id, e.title, e.items_json, e.duration_min, e.created_at, e.visibility, e.dept, e.category, e.created_by, e.locked_at, e.version, e.official, e.superseded_by, e.root_id,
         e.school_year, e.grade, e.term, e.session, e.source, e.exam_date, e.tags_json, e.variants_json, u.display_name author, u.role author_role,
         (SELECT COUNT(*) FROM attempts t WHERE t.exam_id = e.id) attempted,
         (SELECT COUNT(*) FROM assignments a WHERE a.exam_id = e.id) assigned,
         (SELECT COUNT(*) FROM exams c WHERE c.parent_id = e.id) clones,
         (SELECT AVG(stars) FROM exam_ratings r WHERE r.exam_id = e.id) stars,
         (SELECT COUNT(*) FROM exam_ratings r WHERE r.exam_id = e.id) rated
       FROM exams e JOIN users u ON u.id = e.created_by
       WHERE e.school_id = ? AND e.superseded_by IS NULL AND e.trashed_at IS NULL AND (? = 1 OR e.visibility != 'private' OR e.created_by = ?) ORDER BY e.created_at DESC`,
      user.school_id,
      user.role === 'admin' ? 1 : 0,
      user.id,
    );
    const folderMap = {};
    for (const r of db.all('SELECT i.exam_id, i.folder_id FROM exam_folder_items i JOIN exam_folders f ON f.id = i.folder_id WHERE f.owner_id = ?', user.id)) (folderMap[r.exam_id] ??= []).push(r.folder_id);
    let list = rows.map((e) => ({
      ...examMetaView(e),
      ...examStats(e),
      folderIds: folderMap[e.id] ?? [],
      questionCount: e.items.length,
      variantCount: e.variants?.length ?? 0,
      id: e.id,
      title: e.title,
      durationMin: e.duration_min,
      createdAt: e.created_at,
      author: e.author,
      isSystem: e.author_role === 'admin' || Boolean(e.official),
      mine: e.created_by === user.id,
      canEdit: user.role === 'admin' || e.created_by === user.id,
      visibility: e.visibility,
      dept: e.dept,
      category: examCategory(e.category, e.title, e.duration_min),
      categorySet: Boolean(cleanCategory(e.category)),
      version: e.version ?? 1,
      official: Boolean(e.official),
      publicPractice: Boolean(e.official),
      locked: Boolean(e.locked_at) || e.assigned > 0 || e.attempted > 0,
      status: e.assigned > 0 || e.attempted > 0 ? 'used' : e.locked_at ? 'printed' : 'ready',
      uses: e.assigned + e.clones,
      ratingAvg: e.stars === null ? null : Math.round(e.stars * 10) / 10,
      ratingCount: e.rated,
      hot: e.assigned + e.clones + (e.stars === null ? 0 : e.stars * Math.sqrt(e.rated)),
      counts: { mcq: e.items.filter((x) => x.type === 'mcq').length, tf: e.items.filter((x) => x.type === 'tf').length, short: e.items.filter((x) => x.type === 'short').length },
    }));
    if (query.scope === 'mine') list = list.filter((e) => e.mine);
    else if (query.scope === 'shared' || query.scope === 'hot') list = list.filter((e) => e.visibility === 'school');
    if (query.dept) list = list.filter((e) => e.dept === query.dept);
    if (query.scope === 'hot') list = list.sort((x, y) => y.hot - x.hot || y.createdAt - x.createdAt).slice(0, 20);
    return { exams: list };
  });

  route('POST', '/api/exams/:id/share', STAFF, ({ user, params, body, ip }) => {
    const e = db.get('SELECT * FROM exams WHERE id = ?', params.id);
    if (!e || e.school_id !== user.school_id || e.trashed_at) fail(404, 'Không tìm thấy đề.');
    const target = `exam:${e.id}`;
    if (user.role !== 'admin' && e.created_by !== user.id) deny(user, 'exam_share', target, 'Chỉ tác giả đề hoặc quản trị nội dung mới đổi phạm vi chia sẻ.', ip);
    const visibility = body.visibility === 'school' ? 'school' : 'private';
    const dept = body.dept ? String(body.dept).trim().slice(0, 40) : null;
    db.run('UPDATE exams SET visibility = ?, dept = ? WHERE id = ?', visibility, dept, e.id);
    audit(user, 'exam_share', `#${e.id} → ${visibility === 'school' ? 'chia sẻ' : 'riêng tư'}`, ip, { target, old: { visibility: e.visibility, dept: e.dept }, new: { visibility, dept } });
    return { ok: true, visibility, dept };
  });

  route('POST', '/api/exams/:id/rate', STAFF, ({ user, params, body }) => {
    const e = visibleExam(user, params.id);
    if (e.visibility !== 'school') fail(400, 'Chỉ đánh giá được đề đang dùng chung.');
    if (e.created_by === user.id) fail(400, 'Không tự đánh giá đề của mình.');
    const stars = Math.floor(Number(body.stars));
    if (!(stars >= 1 && stars <= 5)) fail(400, 'Chấm từ 1 đến 5 sao.');
    db.run('INSERT INTO exam_ratings (exam_id, user_id, stars, comment, at) VALUES (?,?,?,?,?) ON CONFLICT(exam_id, user_id) DO UPDATE SET stars = excluded.stars, comment = excluded.comment, at = excluded.at', e.id, user.id, stars, body.comment ? String(body.comment).slice(0, 500) : null, now());
    const agg = db.get('SELECT AVG(stars) avg, COUNT(*) n FROM exam_ratings WHERE exam_id = ?', e.id);
    return { ratingAvg: Math.round(agg.avg * 10) / 10, ratingCount: agg.n };
  });

  // ---- bình luận trên câu hỏi / đề (chỉ thêm) ----
  function commentRoutes(kind, table) {
    const find = (user, id) => {
      if (kind === 'exam') return visibleExam(user, id);
      const q = db.get(`SELECT id, school_id FROM ${table} WHERE id = ?`, id);
      if (!q || q.school_id !== user.school_id) fail(404, 'Không tìm thấy câu hỏi.');
      return q;
    };
    route('GET', `/api/${kind}s/:id/comments`, STAFF, ({ user, params }) => {
      const t = find(user, params.id);
      return { comments: db.all('SELECT c.id, c.body, c.at, c.user_id, u.display_name author FROM comments c JOIN users u ON u.id = c.user_id WHERE c.target_type = ? AND c.target_id = ? ORDER BY c.id', kind, t.id).map((c) => ({ id: c.id, body: c.body, at: c.at, author: c.author, mine: c.user_id === user.id })) };
    });
    route('POST', `/api/${kind}s/:id/comments`, STAFF, ({ user, params, body, ip }) => {
      const t = find(user, params.id);
      const text = String(body.body ?? '').trim();
      if (!text) fail(400, 'Nhập nội dung bình luận.');
      const id = Number(db.run('INSERT INTO comments (school_id, target_type, target_id, user_id, body, at) VALUES (?,?,?,?,?,?)', user.school_id, kind, t.id, user.id, text.slice(0, 1000), now()).lastInsertRowid);
      audit(user, 'comment_add', `${kind} #${t.id}`, ip, { target: `${kind}:${t.id}` });
      return { id };
    });
  }
  commentRoutes('question', 'questions');
  commentRoutes('exam', 'exams');

  route('GET', '/api/exams/:id', STAFF, ({ user, params }) => {
    const e = visibleExam(user, params.id);
    const rating = db.get('SELECT AVG(stars) avg, COUNT(*) n FROM exam_ratings WHERE exam_id = ?', e.id);
    const authorRow = db.get('SELECT display_name, role FROM users WHERE id = ?', e.created_by);
    const canEdit = user.role === 'admin' || e.created_by === user.id;
    return { exam: { id: e.id, title: e.title, durationMin: e.duration_min, items: e.items, variants: e.variants.map((v) => v.code), blueprint: e.blueprint,
      mine: e.created_by === user.id, canEdit, isSystem: authorRow?.role === 'admin' || Boolean(e.official), visibility: e.visibility, dept: e.dept, category: examCategory(e.category, e.title, e.duration_min), categorySet: Boolean(cleanCategory(e.category)),
      version: e.version ?? 1, official: Boolean(e.official), locked: examLocked(e), lockReason: lockReason(e), supersededBy: e.superseded_by ?? null,
      meta: examMetaView(e), stats: examStats(e), canEditMeta: canEdit, document: e.document_id && (user.role === 'admin' || db.get('SELECT id FROM documents WHERE id = ? AND school_id = ? AND uploaded_by = ?', e.document_id, user.school_id, user.id)) ? documentInfo(e.document_id) : null,
      versions: db.all('SELECT id, version, created_at, superseded_by FROM exams WHERE school_id = ? AND (id = ? OR root_id = ?) ORDER BY version', e.school_id, e.root_id ?? e.id, e.root_id ?? e.id)
        .map((v) => ({ id: v.id, version: v.version ?? 1, createdAt: v.created_at, current: !v.superseded_by, assigned: db.get('SELECT COUNT(*) n FROM assignments WHERE exam_id = ?', v.id).n })),
      author: authorRow?.display_name,
      ratingAvg: rating.avg === null ? null : Math.round(rating.avg * 10) / 10, ratingCount: rating.n,
      myRating: db.get('SELECT stars FROM exam_ratings WHERE exam_id = ? AND user_id = ?', e.id, user.id)?.stars ?? null,
    }, questions: e.snapshot };
  });

  route('GET', '/api/exams/:id/answer-key', STAFF, ({ user, params }) => {
    const e = visibleExam(user, params.id);
    return crossAnswerKey(e.items, e.variants.map((v) => ({ code: v.code, layout: variantLayout(e.id, e.items, v) })), e.snapshot);
  });

  route('POST', '/api/exams/:id/regenerate-variants', STAFF, ({ user, params, body, ip }) => {
    const e = visibleExam(user, params.id);
    if (user.role !== 'admin' && e.created_by !== user.id) deny(user, 'exam_shuffle_variants', `exam:${e.id}`, 'Chỉ tác giả đề hoặc quản trị nội dung mới tạo lại mã đề.', ip);
    if (examLocked(e)) fail(409, `Đề ${lockReason(e)}: không trộn lại mã đề để phiếu đã in và bài đã làm vẫn khớp. Muốn đổi, hãy sửa đề để tạo phiên bản mới.`);
    const count = Math.min(24, Math.max(1, Number(body.count) || 4));
    const startCode = Math.max(100, Number(body.startCode) || 101);
    const seedPrefix = String(body.seed || `${e.id}-${now()}`);
    const variants = Array.from({ length: count }, (_, i) => ({
      code: String(startCode + i),
      seed: `${seedPrefix}-v${i}`,
    }));
    db.run('UPDATE exams SET variants_json = ? WHERE id = ?', JSON.stringify(variants), e.id);
    audit(user, 'exam_shuffle_variants', `Đề #${e.id}: Tạo ${count} mã đề từ ${startCode}`, ip, { target: `exam:${e.id}` });
    const fullVariants = variants.map((v) => ({
      code: v.code,
      layout: variantLayout(e.id, e.items, v),
    }));
    const keyMatrix = crossAnswerKey(e.items, fullVariants, e.snapshot);
    return {
      ok: true,
      variants: variants.map((v) => v.code),
      fullVariants,
      keyMatrix,
    };
  });

  route('GET', '/api/exams/:id/variant-preview', STAFF, ({ user, params, query }) => {
    const e = visibleExam(user, params.id);
    const code = query.code ? String(query.code) : (e.variants[0]?.code ?? '101');
    const v = e.variants.find((x) => String(x.code) === code) ?? { code, seed: `${e.id}-${code}` };
    const layout = variantLayout(e.id, e.items, v);
    const fullVariants = e.variants.map((vr) => ({
      code: vr.code,
      layout: variantLayout(e.id, e.items, vr),
    }));
    const keyMatrix = crossAnswerKey(e.items, fullVariants, e.snapshot);
    return {
      exam: {
        id: e.id,
        title: e.title,
        durationMin: e.duration_min,
        dept: e.dept || 'Toán',
        variants: e.variants.map((x) => x.code),
      },
      activeCode: v.code,
      layout,
      questions: e.snapshot,
      keyMatrix,
    };
  });

  route('GET', '/api/exams/:id/docx', STAFF, async ({ user, params, query, ip }) => {
    const e = visibleExam(user, params.id);
    const school = db.get('SELECT name FROM schools WHERE id = ?', user.school_id);
    const variants = e.variants.map((v) => ({ code: v.code, layout: variantLayout(e.id, e.items, v) }));
    const buf = await examToDocx({ title: e.title, school: school.name, durationMin: e.duration_min }, variants, e.snapshot, { withSolutions: query.solutions === '1', baseItems: e.items, imageResolver: ctx.imageResolver(user.school_id) });
    audit(user, 'exam_export_docx', `#${e.id}`, ip, { target: `exam:${e.id}` });
    const safe = e.title.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^\w-]+/g, '-').slice(0, 60);
    return { __file: { name: `${safe || 'de-thi'}.docx`, type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', data: buf } };
  });

  route('GET', '/api/exams/:id/pdf', STAFF, async ({ user, params, query, ip }) => {
    const e = visibleExam(user, params.id);
    const school = db.get('SELECT name FROM schools WHERE id = ?', user.school_id);
    const allVariants = (e.variants?.length ? e.variants : [{ code: '101', seed: `${e.id}-101` }]).map((v) => ({
      code: v.code,
      layout: variantLayout(e.id, e.items, v),
    }));
    const reqCode = query.code ? String(query.code).trim() : null;
    const selected = reqCode ? allVariants.filter((v) => v.code === reqCode) : allVariants;
    const variants = selected.length ? selected : [allVariants[0]];
    const buf = await examToPdf(
      { title: e.title, school: school.name, durationMin: e.duration_min },
      variants,
      e.snapshot,
      { withSolutions: query.solutions === '1', baseItems: e.items, imageResolver: ctx.imageResolver(user.school_id) },
    );
    audit(user, 'exam_export_pdf', `#${e.id}`, ip, { target: `exam:${e.id}` });
    const safe = e.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^\w-]+/g, '-').slice(0, 60);
    return { __file: { name: `${safe || 'de-thi'}${reqCode ? `-ma-${reqCode}` : ''}.pdf`, type: 'application/pdf', data: buf } };
  });

  route('GET', '/api/exams/:id/matrix.docx', STAFF, async ({ user, params, ip }) => {
    const e = visibleExam(user, params.id);
    const school = db.get('SELECT name FROM schools WHERE id = ?', user.school_id);
    const data = await exportMatrixDocx({ title: e.title, school: school.name, durationMin: e.duration_min }, e.items, ctx.lessonObjectives(user.school_id));
    audit(user, 'exam_export', `#${e.id} ma trận & bản đặc tả`, ip);
    return { __file: { name: `ma-tran-dac-ta-${e.id}.docx`, type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', data } };
  });

  route('GET', '/api/exams/:id/variants-zip', STAFF, async ({ user, params, ip }) => {
    const e = visibleExam(user, params.id);
    if (!e.locked_at) db.run('UPDATE exams SET locked_at = ? WHERE id = ?', now(), e.id);
    const school = db.get('SELECT name FROM schools WHERE id = ?', user.school_id);
    const imgRes = ctx.imageResolver(user.school_id);
    const variants = (e.variants?.length ? e.variants : [{ code: '101', seed: `${e.id}-101` }]).map((v) => ({
      code: v.code,
      layout: variantLayout(e.id, e.items, v),
    }));
    const zip = new JSZip();
    const examFolder = zip.folder('De-thi-Word');
    const pdfFolder = zip.folder('De-thi-PDF');
    for (const v of variants) {
      const buf = await examToDocx(
        { title: e.title, school: school.name, durationMin: e.duration_min },
        [v],
        e.snapshot,
        { withSolutions: false, baseItems: e.items, imageResolver: imgRes },
      );
      examFolder.file(`Ma-de-${v.code}.docx`, buf);
      const pdfBuf = await examToPdf(
        { title: e.title, school: school.name, durationMin: e.duration_min },
        [v],
        e.snapshot,
        { withSolutions: false, baseItems: e.items, imageResolver: imgRes },
      );
      pdfFolder.file(`Ma-de-${v.code}.pdf`, pdfBuf);
    }
    const solutionsDoc = await examToDocx(
      { title: e.title, school: school.name, durationMin: e.duration_min },
      variants,
      e.snapshot,
      { withSolutions: true, baseItems: e.items, imageResolver: imgRes },
    );
    zip.file('Dap-an-va-Loi-giai-tong-hop.docx', solutionsDoc);

    const answerSheetDoc = await exportAnswerSheetDocx(
      { title: e.title, school: school.name, durationMin: e.duration_min },
      variants,
      e.snapshot,
      e.items,
    );
    zip.file('Bang-dap-an-va-Ma-tran.docx', answerSheetDoc);
    zip.file('Ma-tran-va-Ban-dac-ta.docx', await exportMatrixDocx({ title: e.title, school: school.name, durationMin: e.duration_min }, e.items, ctx.lessonObjectives(user.school_id)));
    zip.file('Phieu-tra-loi.html', generateOmrTemplateHtml({ schoolName: school.name, examTitle: e.title, durationMin: e.duration_min }));

    const matrix = crossAnswerKey(e.items, variants, e.snapshot);
    const csvCell = safeCsvCell;
    const csvHeader = ['STT goc', 'Phan', ...matrix.codes.map((c) => `Ma ${c}`)].map(csvCell).join(',');
    const csvRows = matrix.rows.map((r, idx) =>
      [
        idx + 1,
        r.type === 'mcq' ? 'I' : r.type === 'tf' ? 'II' : 'III',
        ...matrix.codes.map((c) => {
          const cell = r.cells[c];
          return cell ? `Cau ${cell.no}: ${cell.answer}` : '';
        }),
      ]
        .map(csvCell)
        .join(','),
    );
    zip.file('Ma-tran-dap-an-cheo.csv', `\ufeff${[csvHeader, ...csvRows].join('\r\n')}`);

    const zipBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    audit(user, 'exam_export_zip', `#${e.id} (${variants.length} mã đề)`, ip, { target: `exam:${e.id}` });
    const safe = e.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^\w-]+/g, '-').slice(0, 60);
    return { __file: { name: `${safe || 'de-thi'}-tron-bo-ma-de.zip`, type: 'application/zip', data: zipBuf } };
  });

  // ---- sửa đáp án của đề đã giao + chấm lại ----
  route('POST', '/api/exams/:id/fix-answer', STAFF, ({ user, params, body, ip }) => {
    const e = db.get('SELECT * FROM exams WHERE id = ?', params.id);
    if (!e || e.school_id !== user.school_id || e.trashed_at) fail(404, 'Không tìm thấy đề.');
    const target = `exam:${e.id}`;
    if (user.role !== 'admin' && e.created_by !== user.id) deny(user, 'exam_answer_fix', target, 'Chỉ tác giả đề hoặc quản trị nội dung mới sửa đáp án đề đã giao.', ip);
    const qid = Number(body.qid);
    const q = e.snapshot[qid];
    if (!q) fail(400, 'Câu này không có trong đề.');
    const reason = needReason(body).slice(0, 500);
    const requestId = body.requestId ?? null;
    if (requestId !== null && (typeof requestId !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(requestId))) {
      fail(400, 'Mã yêu cầu chấm lại không hợp lệ.');
    }
    const previous = requestId && db.get('SELECT * FROM exam_answer_revisions WHERE exam_id = ? AND request_id = ?', e.id, requestId);
    if (previous) {
      if (previous.user_id !== user.id || previous.qid !== qid || JSON.stringify(previous.new_answer) !== JSON.stringify(body.answer) || previous.reason !== reason) {
        fail(409, 'Mã yêu cầu này đã dùng cho một lần sửa đáp án khác.');
      }
      return { ok: true, regraded: previous.regraded, changed: previous.changed, revision: previous.revision };
    }
    if (body.expectedAnswer !== undefined && !sameAnswer(q.type, q.answer, body.expectedAnswer)) {
      fail(409, 'Đáp án đã thay đổi. Hãy tải lại báo cáo trước khi chấm lại.');
    }
    const revision = (db.get('SELECT MAX(revision) AS n FROM exam_answer_revisions WHERE exam_id = ?', e.id).n ?? 0) + 1;
    const candidate = { ...q, answer: body.answer };
    const errs = validateQuestion({ ...candidate, topic: q.topic ?? 'T10.MENHDE', level: q.level ?? 1 }).filter((m) => /đáp án|Chọn/i.test(m));
    if (errs.length) fail(400, errs.join(' '));
    if (sameAnswer(q.type, q.answer, body.answer)) fail(400, 'Đáp án mới giống đáp án hiện tại.');
    const snapshot = { ...e.snapshot, [qid]: { ...q, answer: body.answer } };
    const attempts = db.all("SELECT t.* FROM attempts t JOIN assignments a ON a.id = t.assignment_id WHERE a.exam_id = ? AND t.status IN ('submitted', 'auto_submitted')", e.id);
    let changed = 0;
    db.tx(() => {
      db.run('UPDATE exams SET snapshot_json = ? WHERE id = ?', JSON.stringify(snapshot), e.id);
      for (const t of attempts) {
        const after = finalize({ ...t, checked: {} }, t.responses, t.times, t.status, { rescore: true });
        if (after.score10 !== t.score10) changed++;
      }
      db.run('INSERT INTO exam_answer_revisions (exam_id, revision, request_id, qid, old_answer_json, new_answer_json, reason, user_id, at, regraded, changed) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        e.id, revision, requestId, qid, JSON.stringify(q.answer), JSON.stringify(body.answer), reason, user.id, now(), attempts.length, changed);
      audit(user, 'exam_answer_fix', `đề #${e.id} câu #${qid}: chấm lại ${attempts.length} bài, ${changed} bài đổi điểm`, ip, { target, old: { qid, answer: q.answer }, new: { qid, answer: body.answer, regraded: attempts.length, changed, revision }, reason });
    });
    return { ok: true, regraded: attempts.length, changed, revision };
  });

  // ---- thi trên giấy (OMR) ----
  route('GET', '/api/omr/template', null, ({ user, query, ip }) => {
    let schoolName = String(query.schoolName ?? 'TRƯỜNG THPT').trim().slice(0, 120) || 'TRƯỜNG THPT';
    let examTitle = String(query.examTitle ?? 'BÀI KIỂM TRA ĐỊNH KỲ').trim().slice(0, 150) || 'BÀI KIỂM TRA ĐỊNH KỲ';
    let durationMin = Math.min(600, Math.max(1, Math.floor(Number(query.durationMin) || 90)));
    if (query.examId !== undefined && String(query.examId).trim() !== '') {
      if (!user) fail(401, 'Cần đăng nhập để in phiếu theo đề thi.');
      if (!STAFF.includes(user.role)) deny(user, 'omr_template', `exam:${query.examId}`, 'Chỉ giáo viên hoặc quản lý mới in phiếu theo đề thi.', ip);
      const examId = posInt(query.examId);
      if (!examId) fail(400, 'Mã đề thi không hợp lệ.');
      const exam = visibleExam(user, examId);
      examTitle = exam.title;
      durationMin = exam.duration_min;
      const school = db.get('SELECT name FROM schools WHERE id = ?', exam.school_id);
      if (school) schoolName = school.name;
    }
    const html = generateOmrTemplateHtml({ schoolName, examTitle, durationMin });
    return {
      __file: {
        name: 'phieu-tra-loi-trac-nghiem-2025.html',
        type: 'text/html; charset=utf-8',
        data: Buffer.from(html, 'utf8'),
        inline: true,
      },
    };
  });

  route('POST', '/api/omr/scan', STAFF, async ({ raw, body }) => {
    let buf = raw;
    if (typeof body?.imageBase64 === 'string') {
      const cleanB64 = body.imageBase64.replace(/^data:image\/\w+;base64,/, '');
      if (cleanB64.length > 8 * 1024 * 1024) fail(413, 'Ảnh phiếu quá lớn (tối đa 6 MB).');
      buf = Buffer.from(cleanB64, 'base64');
    }
    if (!buf || !buf.length) fail(400, 'Chưa tải lên file ảnh phiếu trả lời.');
    if (buf.length > 6 * 1024 * 1024) fail(413, 'Ảnh phiếu quá lớn (tối đa 6 MB).');
    const isPng = buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const isJpg = buf.length >= 3 && buf[0] === 255 && buf[1] === 216 && buf[2] === 255;
    const isWebp = buf.length >= 12 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP';
    if (!isPng && !isJpg && !isWebp) fail(400, 'Chỉ nhận ảnh phiếu định dạng PNG, JPG hoặc WebP hợp lệ.');
    const result = await processOmrImage(buf);
    if (!result.success) fail(result.code === 'OMR_BUSY' || result.code === 'OMR_UNAVAILABLE' ? 503 : 422, result.error || 'Không thể nhận diện phiếu trả lời.', { code: result.code ?? 'OMR_FAILED' });
    return result;
  });

  route('POST', '/api/omr/grade', STAFF, ({ user, body }) => {
    const examId = Number(body.examId);
    if (!examId) fail(400, 'Thiếu examId.');
    const e = visibleExam(user, examId);
    const v = body.variantCode ? (e.variants ?? []).find((x) => String(x.code) === String(body.variantCode)) : null;
    const layout = v ? variantLayout(e.id, e.items, v) : e.items;
    const p1 = Array.isArray(body.answers?.partI) ? body.answers.partI : [];
    const p2 = Array.isArray(body.answers?.partII) ? body.answers.partII : [];
    const p3 = Array.isArray(body.answers?.partIII) ? body.answers.partIII : [];
    const displayedResponses = {};
    let mcqIdx = 0;
    let tfIdx = 0;
    let shortIdx = 0;
    for (const it of layout) {
      const q = e.snapshot[it.qid];
      if (!q) continue;
      if (it.part === 'I' || q.type === 'mcq') {
        const item = p1[mcqIdx++];
        displayedResponses[it.qid] = typeof item?.selected === 'number' ? item.selected : null;
      } else if (it.part === 'II' || q.type === 'tf') {
        const item = p2[tfIdx++];
        displayedResponses[it.qid] = Array.isArray(item?.selected) ? item.selected : [null, null, null, null];
      } else if (it.part === 'III' || q.type === 'short') {
        const item = p3[shortIdx++];
        displayedResponses[it.qid] = item?.value ? String(item.value) : '';
      }
    }
    const orig = {};
    const questions = [];
    for (const it of layout) {
      const q = e.snapshot[it.qid];
      if (!q) continue;
      questions.push(q);
      orig[q.id] = toOriginalResponse(it, displayedResponses[it.qid]);
    }
    const grade = gradeAttempt(questions, orig);
    const diag = diagnoseAttempt(questions, orig);
    return {
      examId,
      studentCode: body.studentCode ?? null,
      variantCode: body.variantCode ?? (v ? v.code : null),
      grade,
      diagnosis: diag,
      responses: orig,
      displayedResponses,
    };
  });

  route('POST', '/api/omr/record', STAFF, ({ user, body, ip }) => {
    const asg = db.get('SELECT * FROM assignments WHERE id = ? AND school_id = ?', posInt(body.assignmentId), user.school_id);
    if (!asg || asg.lifecycle !== 'published' || !ctx.teacherClassIds(user).includes(asg.class_id)) fail(404, 'Không tìm thấy bài đã giao trong lớp bạn phụ trách.');
    const sid = posInt(body.studentId);
    const st = db.get(
      `SELECT id, display_name FROM users
       WHERE id = ? AND role = 'student' AND active = 1
         AND (id IN (SELECT student_id FROM class_members WHERE class_id = ?) OR class_id = ?)`,
      sid, asg.class_id, asg.class_id,
    );
    if (!st || (Array.isArray(asg.target) && !asg.target.includes(st.id))) fail(400, 'Học sinh không thuộc bài giao này.');
    const exam = db.get('SELECT * FROM exams WHERE id = ?', asg.exam_id);
    const v = (exam.variants ?? []).find((x) => String(x.code) === String(body.variantCode ?? '')) ?? null;
    if (!v) fail(400, `Mã đề "${body.variantCode ?? ''}" không có trong đề này.`);
    const layout = variantLayout(exam.id, exam.items, v);
    const p1 = Array.isArray(body.answers?.partI) ? body.answers.partI : [];
    const p2 = Array.isArray(body.answers?.partII) ? body.answers.partII : [];
    const p3 = Array.isArray(body.answers?.partIII) ? body.answers.partIII : [];
    const responses = {};
    let i1 = 0, i2 = 0, i3 = 0;
    for (const it of layout) {
      const q = exam.snapshot[it.qid];
      if (!q) continue;
      if (q.type === 'mcq') { const x = p1[i1++]; responses[it.qid] = typeof x?.selected === 'number' ? x.selected : null; }
      else if (q.type === 'tf') { const x = p2[i2++]; responses[it.qid] = Array.isArray(x?.selected) ? x.selected : [null, null, null, null]; }
      else { const x = p3[i3++]; responses[it.qid] = x?.value ? String(x.value) : ''; }
    }
    const t = now();
    const old = db.get('SELECT id, score10, status FROM attempts WHERE assignment_id = ? AND student_id = ?', asg.id, st.id);
    if (old) fail(409, `${st.display_name} đã có bài làm cho bài giao này${old.score10 !== null ? ` (${String(old.score10).replace('.', ',')} điểm)` : ''}. Nếu cần, sửa điểm trong bảng điểm (có ghi lý do).`);
    const done = db.tx(() => {
      const r = db.run(
        'INSERT INTO attempts (school_id, assignment_id, student_id, kind, title, layout_json, started_at, deadline_at, variant_code) VALUES (?,?,?,?,?,?,?,?,?)',
        user.school_id, asg.id, st.id, 'assignment', asg.title, JSON.stringify(layout), t, null, v.code,
      );
      return finalize(ctx.getAttempt(Number(r.lastInsertRowid)), responses, {}, 'submitted');
    });
    audit(user, 'omr_record', `${st.display_name} · bài giao #${asg.id} · mã ${v.code}`, ip, { target: `assignment:${asg.id}`, new: { score10: done.score10 } });
    return { attemptId: done.id, score10: done.score10, student: st.display_name };
  });
}
