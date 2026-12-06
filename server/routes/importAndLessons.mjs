import { replayQuickExam, recordQuickExam } from '../quick-exam-idempotency.mjs';
import crypto from 'node:crypto';
import JSZip from 'jszip';
import { ImportJobs } from '../import-jobs.mjs';
import { runImportFile } from '../import-runner.mjs';
import { importProblems } from '../../shared/importQuality.mjs';
import { importText, answerFileToText, answerEntriesFromText, tagDrafts } from '../importers.mjs';
import { applyAnswerEntries } from '../../shared/parse.mjs';
import { imageOptions, makeVariants } from '../../shared/generate.mjs';
import { sniffImage, readDocx, assertSafeZip } from '../../shared/docx.mjs';
import { mapDocxImages } from '../../shared/docxImageMap.mjs';
import { buildAiPrompt } from '../../shared/aiPrompt.mjs';
import { repairPackageText } from '../../shared/packageRepair.mjs';
import { PDFDocument } from 'pdf-lib';
import { TOPICS, TOPIC_BY_CODE } from '../../shared/topics.mjs';
import { normalizeViText } from '../../shared/history.mjs';
import { cleanCategory } from '../../shared/examCategory.mjs';
import { CSV_TEMPLATE } from '../../shared/sheet.mjs';
import { parsePackage, bindImages, samplePackage } from '../../shared/package.mjs';

export function registerImportAndLessonRoutes(ctx) {
  const {
    route,
    db,
    now,
    fail,
    audit,
    config,
    STAFF,
    ADMIN,
    curriculum,
    reviewPolicy,
    VISIBLE_Q_SQL,
    saveDocument,
    questionsMap,
    writeExamMeta,
  } = ctx;

  function saveImage(user, im) {
    const buf = Buffer.from(im.data);
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    const hit = db.get('SELECT id FROM images WHERE school_id = ? AND sha = ?', user.school_id, sha);
    if (hit) {
      db.run('INSERT OR IGNORE INTO image_owners (image_id, user_id) VALUES (?,?)', hit.id, user.id);
      return hit.id;
    }
    return Number(db.run('INSERT INTO images (school_id, sha, mime, data, cx, cy, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)', user.school_id, sha, im.mime, buf, im.cx ?? 0, im.cy ?? 0, user.id, now()).lastInsertRowid);
  }

  // The file's school is necessary but not sufficient. Grant access through an upload
  // or through an actual visible content reference. Do not expose a private draft by ID.
  function canReadImage(user, id) {
    const image = db.get('SELECT id, created_by FROM images WHERE id = ? AND school_id = ?', id, user.school_id);
    if (!image) return false;
    if (user.role === 'admin' || image.created_by === user.id ||
        db.get('SELECT 1 n FROM image_owners WHERE image_id = ? AND user_id = ?', id, user.id)) return true;
    const marker = `[[img:${id}]]`;
    const has = (value) => JSON.stringify(value ?? '').includes(marker);
    // Published self-study lessons and approved common bank questions are learning resources.
    if (db.get('SELECT 1 n FROM lessons WHERE school_id = ? AND instr(data_json, ?) > 0 LIMIT 1', user.school_id, marker)) return true;
    if (db.get(`SELECT 1 n FROM questions WHERE school_id = ?
      AND ((status = 'approved' AND (scope IS NULL OR scope != 'private')) OR (? = 1 AND created_by = ?))
      AND (instr(stem, ?) > 0 OR instr(options_json, ?) > 0 OR instr(explanation, ?) > 0)
      LIMIT 1`, user.school_id, user.role === 'teacher' ? 1 : 0, user.id, marker, marker, marker)) return true;
    if (user.role === 'teacher') {
      return Boolean(db.get(`SELECT 1 n FROM exam_items i
        JOIN question_contents q ON q.id = i.content_id JOIN exams e ON e.id = i.exam_id
        WHERE e.school_id = ? AND instr(q.body, ?) > 0
        AND (e.visibility = 'school' OR e.created_by = ? OR EXISTS (
          SELECT 1 FROM assignments a JOIN classes c ON c.id = a.class_id
          WHERE a.exam_id = e.id AND c.teacher_id = ?))
        LIMIT 1`, user.school_id, marker, user.id, user.id));
    }
    // Student access to private exam images comes from their own actual attempts,
    // not merely membership of the same school. Check answer release per attempt.
    const attempts = db.all(`SELECT t.* FROM attempts t
      LEFT JOIN assignments a ON a.id = t.assignment_id
      WHERE t.school_id = ? AND t.student_id = ? AND (
        instr(t.snapshot_json, ?) > 0 OR EXISTS (
          SELECT 1 FROM exam_items i JOIN question_contents q ON q.id = i.content_id
          WHERE i.exam_id = COALESCE(a.exam_id, t.exam_id) AND instr(q.body, ?) > 0))
      `, user.school_id, user.id, marker, marker);
    return attempts.some((attempt) => {
      const questions = ctx.attemptQuestions(attempt);
      const released = ctx.visibilityFor(attempt).answersVisible;
      return (attempt.layout ?? []).some(({ qid }) => {
        const q = questions?.[qid];
        return q && (has(q.stem) || has(q.options) || (released && has(q.explanation)));
      });
    });
  }

  ctx.assertImageReferences = (user, question) => {
    if (user.role === 'admin') return;
    const fields = JSON.stringify([question.stem, question.options, question.explanation, question.sourceStem]);
    const ids = new Set([...fields.matchAll(/\[\[img:(\d+)\]\]/g)].map((match) => Number(match[1])));
    for (const id of ids) if (!canReadImage(user, id)) fail(403, 'Hình ảnh không thuộc tài nguyên được phép sử dụng.');
  };

  // The workspace lists owned uploads. Content-based access still applies on the file endpoints.
  const assetCatalog = `
    SELECT 'document' kind, id, name, mime, size, sha, uploaded_by ownerId, created_at createdAt
      FROM documents WHERE school_id = ? AND (? = 1 OR uploaded_by = ?)
    UNION ALL
    SELECT 'image', i.id, 'Ảnh #' || i.id, i.mime, length(i.data), i.sha, i.created_by, i.created_at
      FROM images i WHERE i.school_id = ? AND (? = 1 OR i.created_by = ?
        OR EXISTS (SELECT 1 FROM image_owners o WHERE o.image_id = i.id AND o.user_id = ?))
  `;
  function catalogParams(user) {
    const scope = [user.school_id, Number(user.role === 'admin'), user.id];
    return [...scope, ...scope, user.id];
  }

  function catalogAsset(user, params) {
    if (!['document', 'image'].includes(params.kind) || !/^\d+$/.test(params.id)) fail(404, 'Không tìm thấy tài sản.');
    const item = db.get(`SELECT * FROM (${assetCatalog}) WHERE kind = ? AND id = ?`,
      ...catalogParams(user), params.kind, Number(params.id));
    if (!item) fail(404, 'Không tìm thấy tài sản.');
    return item;
  }

  route('GET', '/api/assets', STAFF, ({ user, query }) => {
    const kind = ['image', 'document'].includes(query.kind) ? query.kind : '';
    const archived = Number(query.state === 'archived');
    const search = normalizeViText(String(query.q ?? '').slice(0, 100));
    const offset = Math.min(1000000, Math.max(0, Math.trunc(Number(query.offset) || 0)));
    const items = db.all(`SELECT a.* FROM (${assetCatalog}) a
      LEFT JOIN asset_archive r ON r.user_id = ? AND r.kind = a.kind AND r.asset_id = a.id
      WHERE (? = '' OR a.kind = ?) AND (r.asset_id IS NOT NULL) = ?
        AND (instr(normalize_vi(a.name), ?) > 0 OR instr(a.sha, ?) > 0 OR instr(lower(a.mime), ?) > 0)
      ORDER BY a.createdAt DESC, a.kind, a.id DESC LIMIT 26 OFFSET ?`,
    ...catalogParams(user), user.id, kind, kind, archived, search, search, search, offset);
    return { items: items.slice(0, 25), nextOffset: items.length > 25 ? offset + 25 : null };
  });

  route('GET', '/api/assets/:kind/:id', STAFF, ({ user, params }) => {
    const item = catalogAsset(user, params);
    const marker = `[[img:${item.id}]]`;
    const admin = Number(user.role === 'admin');
    const document = item.kind === 'document';
    const exams = db.all(`SELECT e.id, e.title FROM exams e
      WHERE e.school_id = ? AND e.trashed_at IS NULL AND (? = 1 OR e.created_by = ? OR e.visibility = 'school')
      AND ${document ? 'e.document_id = ?' : `(instr(e.snapshot_json, ?) > 0 OR EXISTS (
        SELECT 1 FROM exam_items i JOIN question_contents c ON c.id = i.content_id WHERE i.exam_id = e.id AND instr(c.body, ?) > 0))`}
      ORDER BY e.id DESC LIMIT 51`, user.school_id, admin, user.id, ...(document ? [item.id] : [marker, marker]));
    const questions = db.all(`SELECT q.id FROM questions q
      WHERE q.school_id = ? AND (? = 1 OR q.created_by = ? OR (q.status = 'approved' AND (q.scope IS NULL OR q.scope != 'private')))
      AND ${document ? 'q.document_id = ?' : '(instr(q.stem, ?) > 0 OR instr(q.options_json, ?) > 0 OR instr(q.explanation, ?) > 0)'}
      ORDER BY q.id DESC LIMIT 51`, user.school_id, admin, user.id, ...(document ? [item.id] : [marker, marker, marker]));
    return { item, references: { exams: exams.slice(0, 50), questions: questions.slice(0, 50),
      truncated: exams.length > 50 || questions.length > 50 } };
  });

  route('PUT', '/api/assets/:kind/:id', STAFF, ({ user, params, body }) => {
    const item = catalogAsset(user, params);
    if (typeof body?.archived !== 'boolean') fail(400, 'Chọn lưu trữ hoặc khôi phục tài sản.');
    db.run(body.archived ? 'INSERT OR IGNORE INTO asset_archive (user_id, kind, asset_id) VALUES (?,?,?)'
      : 'DELETE FROM asset_archive WHERE user_id = ? AND kind = ? AND asset_id = ?', user.id, item.kind, item.id);
    return { archived: body.archived };
  });

  function imageResolver(schoolId) {
    return (id) => {
      const r = db.get('SELECT mime, data, cx, cy FROM images WHERE id = ? AND school_id = ?', id, schoolId);
      return r ? { mime: r.mime, data: Buffer.from(r.data), cx: r.cx || 3000000, cy: r.cy || 2000000 } : null;
    };
  }

  function storeImportedImages(user, res) {
    const idMap = {};
    for (const im of res.images ?? []) idMap[im.key] = saveImage(user, im);
    const fix = (t) => (typeof t === 'string' ? t.replace(/\[\[img:(\w+)\]\]/g, (m, k) => (idMap[k] !== undefined ? `[[img:${idMap[k]}]]` : m)) : t);
    for (const q of res.questions) {
      q.stem = fix(q.stem);
      q.options = (q.options ?? []).map(fix);
      q.explanation = fix(q.explanation);
      q.sourceStem = fix(q.sourceStem ?? (q.ocrText ? q.stem : ''));
      if (q.sharedStem) q.sharedStem = fix(q.sharedStem);
    }
    delete res.images;
    return res;
  }

  const importJobs = new ImportJobs(db, async (job, options) => {
    const owner = db.get('SELECT * FROM users WHERE id=? AND school_id=? AND active=1', job.owner_id, job.school_id);
    const teacherJob = job.meta?.kind === 'teacher';
    if (!owner || (owner.role !== 'admin' && !(teacherJob && owner.role === 'teacher'))) fail(403, 'Tài khoản tạo tác vụ không còn quyền nhập đề.');
    const result = await (config.importRunner ?? runImportFile)(job.name, Buffer.from(job.input), { ...options, scanOcr: Boolean(job.meta?.scanOcr), pdfImages: teacherJob });
    options.signal.throwIfAborted();
    if (teacherJob) {
      if (!result.questions?.length || result.questions.length > 100) fail(400, 'Mỗi đề cần từ 1 đến 100 câu.');
      result.documentId = saveDocument(owner, { name: job.name.split(/[\\/]/).pop().slice(0, 200), mime: mimeFor(job.name), data: Buffer.from(job.input) });
    }
    options.signal.throwIfAborted();
    audit(owner, 'import_parse', `${job.name}: ${result.questions.length} câu (tác vụ #${job.id})`);
    return storeImportedImages(owner, result);
  });

  function lessonObjectives(schoolId) {
    return Object.fromEntries(db.all('SELECT topic, data_json FROM lessons WHERE school_id = ?', schoolId).map((r) => [r.topic, r.data?.objectives ?? []]));
  }

  ctx.imageResolver = imageResolver;
  ctx.lessonObjectives = lessonObjectives;
  ctx.importJobs = importJobs;

  function mimeFor(name) {
    const types = ({ docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv', txt: 'text/plain' });
    const ext = String(name).split('.').pop().toLowerCase();
    return Object.hasOwn(types, ext) ? types[ext] : null;
  }
  route('POST', '/api/exams/import-jobs', STAFF, ({ user, query, raw }) => {
    const filename = String(query.filename ?? '');
    if (!mimeFor(filename)) fail(400, 'Chỉ hỗ trợ Word, PDF, Excel, CSV hoặc TXT.');
    return { id: importJobs.add(user, filename, raw, { kind: 'teacher', scanOcr: query.scan === '1' }) };
  });
  const teacherJob = (user, id) => {
    const row = importJobs.row(user, id);
    if (row.meta?.kind !== 'teacher') fail(404, 'Không tìm thấy tác vụ đọc đề.');
    return row;
  };
  route('GET', '/api/exams/import-jobs', STAFF, ({ user }) => ({ jobs: db.all(
    `SELECT id FROM import_jobs WHERE school_id=? AND owner_id=? AND json_extract(meta_json, '$.kind')='teacher'
     AND saved_ids_json IS NULL ORDER BY id DESC LIMIT 5`, user.school_id, user.id).map(row => {
      const job = importJobs.get(user, row.id);
      return { id: job.id, name: job.name, state: job.state, error: job.error, errorCode: job.errorCode };
    }) }));
  route('POST', '/api/exams/import-jobs/:id/retry', STAFF, ({ user, params, query }) => {
    const row = teacherJob(user, params.id);
    if (!['failed', 'cancelled'].includes(row.state)) fail(409, 'Chỉ thử lại tác vụ lỗi hoặc đã hủy.');
    if (query.scan === '1') db.run('UPDATE import_jobs SET meta_json=? WHERE id=?', JSON.stringify({ ...row.meta, scanOcr: true }), row.id);
    return { job: importJobs.retry(user, params.id) };
  });
  route('GET', '/api/exams/import-jobs/:id', STAFF, ({ user, params }) => { teacherJob(user, params.id); return { job: importJobs.get(user, params.id) }; });
  route('POST', '/api/exams/import-jobs/:id/cancel', STAFF, ({ user, params }) => { teacherJob(user, params.id); return { job: importJobs.cancel(user, params.id) }; });

  route('POST', '/api/import/jobs', ADMIN, ({ user, raw, query }) => { if (!query.filename) fail(400, 'Thiếu tên file.'); return { id: importJobs.add(user, query.filename, raw, { scanOcr: query.scan === '1' }) }; });
  route('GET', '/api/import/jobs', ADMIN, ({ user }) => ({ jobs: importJobs.list(user) }));
  route('GET', '/api/import/jobs/:id', ADMIN, ({ user, params }) => ({ job: importJobs.get(user, params.id) }));
  route('PUT', '/api/import/jobs/:id/draft', ADMIN, ({ user, params, body }) => ({ job: importJobs.saveDraft(user, params.id, body?.questions) }));
  route('DELETE', '/api/import/jobs/:id/draft', ADMIN, ({ user, params }) => ({ job: importJobs.clearDraft(user, params.id) }));
  route('POST', '/api/import/jobs/:id/cancel', ADMIN, ({ user, params }) => ({ job: importJobs.cancel(user, params.id) }));
  route('POST', '/api/import/jobs/:id/retry', ADMIN, ({ user, params }) => ({ job: importJobs.retry(user, params.id) }));

  route('POST', '/api/import', ADMIN, async ({ user, raw, query, body, ip }) => {
    let res;
    if (query.filename) res = await runImportFile(String(query.filename), raw);
    else if (typeof body?.text === 'string') res = importText(body.text);
    else fail(400, 'Gửi file hoặc dán văn bản đề.');
    audit(user, 'import_parse', `${query.filename ?? 'văn bản dán'}: ${res.questions.length} câu, ${(res.images ?? []).length} hình`, ip);
    return storeImportedImages(user, res);
  });

  async function teacherImport({ user, raw, query }, wordOnly = false) {
    const name = String(query.filename ?? '');
    const ext = name.split('.').pop()?.toLowerCase();
    const mimes = { docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv', txt: 'text/plain' };
    if (!Object.hasOwn(mimes, ext) || (wordOnly && ext !== 'docx') || !raw?.length || raw.length > 25 * 1024 * 1024) fail(400, 'Chọn file hợp lệ, tối đa 25 MB.');
    const result = await runImportFile(name, raw);
    if (!result.questions.length) fail(400, 'Không tìm thấy câu hỏi trong file.');
    if (result.questions.length > 100) fail(400, 'Mỗi đề hỗ trợ tối đa 100 câu.');
    const documentId = saveDocument(user, { name: name.split(/[\\/]/).pop().slice(0, 200), mime: mimes[ext], data: raw });
    return { ...storeImportedImages(user, result), documentId };
  }
  route('POST', '/api/exams/import-word', STAFF, request => teacherImport(request, true));
  route('POST', '/api/exams/import-file', STAFF, request => teacherImport(request));
  route('POST', '/api/exams/import-answers', STAFF, async ({ raw, query, body }) => {
    if (raw?.length > 5 * 1024 * 1024) fail(400, 'Bảng đáp án tối đa 5 MB.');
    const text = query.filename ? await answerFileToText(String(query.filename), raw) : body?.text;
    if (typeof text !== 'string' || text.length > 200000) fail(400, 'Bảng đáp án không hợp lệ.');
    const entries = answerEntriesFromText(text);
    if (!entries.length || entries.length > 300) fail(400, 'Không đọc được bảng đáp án hoặc quá 300 mục.');
    return { entries };
  });

  route('GET', '/api/images/:id', ['admin', 'teacher', 'student'], ({ user, params }) => {
    if (!canReadImage(user, Number(params.id))) fail(404, 'Không tìm thấy hình.');
    const r = db.get('SELECT mime, data FROM images WHERE id = ? AND school_id = ?', params.id, user.school_id);
    if (!r) fail(404, 'Không tìm thấy hình.');
    return { __file: { name: `hinh-${params.id}`, type: r.mime, data: Buffer.from(r.data), inline: true } };
  });

  route('POST', '/api/images', STAFF, ({ user, query, raw, ip }) => {
    if (!raw?.length || raw.length > 5 * 1024 * 1024) fail(400, 'Hình cần nhỏ hơn 5 MB.');
    const mime = raw.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'image/png' : raw[0] === 255 && raw[1] === 216 && raw[2] === 255 ? 'image/jpeg' : null;
    if (!mime) fail(400, 'Chỉ nhận hình PNG hoặc JPG. Hình WebP/GIF/HEIC hãy lưu lại dạng PNG hoặc JPG rồi tải lên.');
    const image = { data: raw, mime };
    if (query.width !== undefined || query.height !== undefined) {
      const width = Number(query.width);
      const height = Number(query.height);
      if (![width, height].every(n => Number.isInteger(n) && n > 0 && n <= 3000)) fail(400, 'Kích thước ảnh vùng chọn không hợp lệ.');
      // Keep the crop proportional in Word and fit tall crops on the printed page.
      const scale = Math.min(9525, 4500000 / width, 7200000 / height);
      image.cx = Math.round(width * scale);
      image.cy = Math.round(height * scale);
    }
    const id = saveImage(user, image);
    audit(user, 'image_upload', `#${id}`, ip);
    return { id };
  });

  route('POST', '/api/import/answers', ADMIN, async ({ user, raw, query, body, ip }) => {
    let text;
    if (query.filename) text = await answerFileToText(String(query.filename), raw);
    else if (typeof body?.text === 'string') text = body.text;
    else fail(400, 'Gửi file đáp án hoặc dán bảng đáp án.');
    const entries = answerEntriesFromText(text);
    if (!entries.length) fail(400, 'Không đọc được đáp án nào. Mỗi dòng cần dạng "1. A", "Câu 2: C" hoặc bảng Câu | Đáp án.');
    audit(user, 'import_answers', `${query.filename ?? 'văn bản dán'}: ${entries.length} đáp án`, ip);
    return { entries, count: entries.length };
  });

  route('POST', '/api/import/apply-key', ADMIN, ({ user, body, ip }) => {
    const qs = Array.isArray(body.questions) ? body.questions : [];
    const entries = Array.isArray(body.entries) ? body.entries : [];
    if (!qs.length || !entries.length) fail(400, 'Cần có câu hỏi và bảng đáp án.');
    const { applied, unmatched } = applyAnswerEntries(qs, entries, 'file');
    const out = tagDrafts(qs.map(({ suspicion, ...q }) => q), body.kind ?? null);
    audit(user, 'import_apply_key', `${applied}/${entries.length} đáp án khớp, ${out.filter((q) => q.answerConflict).length} câu mâu thuẫn`, ip);
    return { questions: out, applied, unmatched, conflicts: out.filter((q) => q.answerConflict).length };
  });

  route('POST', '/api/import/save', ADMIN, ({ user, body, ip }) => {
    const job = body.jobId ? importJobs.row(user, body.jobId) : null;
    if (job && job.state !== 'completed') fail(409, 'Tác vụ chưa hoàn tất.');
    if (job?.saved_ids) return { ids: job.saved_ids };
    const qs = Array.isArray(body.questions) ? body.questions : [];
    if (!qs.length) fail(400, 'Không có câu nào để lưu.');
    const autoApprove = body.autoApprove === true;
    const ids = db.tx(() => {
      const saved = qs.map((q) => {
        const st = autoApprove && ctx.validateQuestion(q).length === 0 && importProblems(q).length === 0 ? 'approved' : 'draft';
        return ctx.insertQuestion(user, q, q.fromAi ? 'ai_modified' : 'imported', st, { origin: String(body.origin ?? '').slice(0, 200) });
      });
      if (job) db.run('UPDATE import_jobs SET saved_ids_json=? WHERE id=?', JSON.stringify(saved), job.id);
      return saved;
    });
    audit(user, 'import_save', `${ids.length} câu từ ${body.origin ?? 'văn bản'}`, ip);
    return { ids };
  });

  // ---- NHẬP 1 BƯỚC: Lưu vào Ngân hàng + (tùy chọn) Tạo đề thi ngay ----
  function commitImport({ user, body, ip }, privateExam = false) {
    // A committed request remains recoverable even after its import job/source is cleaned up.
    // Revalidate ownership before returning the existing receipt; never recreate a deleted exam.
    if (privateExam && body.requestKey != null) {
      const receipt = replayQuickExam(db, user, 'import', body.requestKey, body, fail)?.result;
      if (receipt) {
        const exam = db.get('SELECT id, trashed_at FROM exams WHERE id=? AND school_id=? AND created_by=?', receipt.exam?.id ?? 0, user.school_id, user.id);
        if (!exam || exam.trashed_at) fail(409, 'Đề của lần lưu trước không còn hoạt động. Kiểm tra Kho đề hoặc Thùng rác.');
        return receipt;
      }
    }
    const job = body.jobId ? importJobs.row(user, body.jobId) : null;
    if (privateExam && job && job.meta?.kind !== 'teacher') fail(404, 'Không tìm thấy tác vụ đọc đề.');
    if (privateExam && job?.result?.documentId !== undefined && Number(body.documentId) !== job.result.documentId) fail(400, 'File gốc không khớp với tác vụ đọc đề.');
    if (job && job.state !== 'completed') fail(409, 'Tác vụ chưa hoàn tất.');
    const qs = Array.isArray(body.questions) ? body.questions : [];
    if (!qs.length) fail(400, 'Không có câu hỏi nào để lưu.');
    const autoApprove = privateExam || body.autoApprove !== false;
    const origin = String(body.origin ?? '').slice(0, 200);
    const ce = body.createExam && typeof body.createExam === 'object' ? body.createExam : null;
    const commitHash = crypto.createHash('sha256').update(JSON.stringify({ qs, ce, origin, privateExam, documentId: body.documentId ?? null, autoApprove })).digest('hex');
    if (job?.saved_ids) {
      if (job.meta?.commitHash === commitHash && job.meta?.commitResult) return job.meta.commitResult;
      fail(409, 'Tác vụ này đã được lưu. Hãy mở đề đã tạo hoặc nhân bản đề để chỉnh sửa.');
    }

    let documentId = null;
    if (privateExam && body.documentId != null) {
      const d = db.get('SELECT id FROM documents WHERE id = ? AND school_id = ? AND uploaded_by = ?', Number(body.documentId), user.school_id, user.id);
      if (!d) fail(404, 'Không tìm thấy file đề gốc thuộc tài khoản.');
      documentId = d.id;
    }
    if (privateExam) {
      if (!ce || !String(ce.title ?? '').trim()) fail(400, 'Nhập tên đề.');
      if (qs.length > 100) fail(400, 'Mỗi đề hỗ trợ tối đa 100 câu.');
      const duration = Number(ce.durationMin);
      if (!Number.isInteger(duration) || duration < 5 || duration > 300) fail(400, 'Thời gian làm bài từ 5 đến 300 phút.');
      for (const [index, question] of qs.entries()) {
        const errors = [...ctx.validateQuestion(question ?? {}), ...importProblems(question ?? {})];
        if (errors.length) fail(400, `Câu ${index + 1}. ${errors.join(' ')}`);
      }
    }
    const out = db.tx(() => {
      const replay = privateExam ? replayQuickExam(db, user, 'import', body.requestKey, body, fail) : null;
      if (replay?.result) return replay.result;
      let approved = 0;
      let drafts = 0;
      const ids = qs.map((q) => {
        const canApprove = autoApprove && ctx.validateQuestion(q).length === 0 && importProblems(q).length === 0;
        const st = canApprove ? 'approved' : 'draft';
        if (canApprove) approved++;
        else drafts++;
        const id = ctx.insertQuestion(user, q, q.fromAi ? 'ai_modified' : 'imported', st, { origin, private: privateExam });
        if (documentId) db.run('UPDATE questions SET document_id = ? WHERE id = ?', documentId, id);
        return id;
      });
      if (job) db.run('UPDATE import_jobs SET saved_ids_json=? WHERE id=?', JSON.stringify(ids), job.id);

      let exam = null;
      if (ce) {
        const title = String(ce.title ?? '').trim() || `Đề nhập (${origin || 'mới'})`;
        const qmap = questionsMap(user.school_id, ids);
        const readyIds = ids.filter((id) => qmap[id]?.status === 'approved');
        if (readyIds.length !== ids.length) fail(400, 'Còn câu chưa hoàn thiện trong đề. Hãy sửa hoặc lưu bản nháp; không tạo đề thiếu câu.');
        const norm = readyIds.map((qid) => ({
          qid,
          type: qmap[qid].type,
          topic: qmap[qid].topic,
          form: qmap[qid].form ?? null,
          level: qmap[qid].level,
          group: qmap[qid].group_id ?? null,
          fixedOptions: imageOptions(qmap[qid]),
        }));
        const durationMin = Math.max(5, Number(ce.durationMin) || 45);
        const variants = privateExam && ce.keepOrder === true
          ? [{ code: '101', layout: norm.map(({ qid, type }) => ({ qid, type, perm: type === 'mcq' ? [0, 1, 2, 3] : null })) }]
          : makeVariants(norm, Math.min(24, Math.max(1, Number(ce.variants) || 4)), `${user.id}-${now()}-${title}`);
        const counts = norm.reduce((acc, x) => ((acc[x.type] = (acc[x.type] ?? 0) + 1), acc), { mcq: 0, tf: 0, short: 0 });
        const publicPractice = !privateExam && Boolean(ce.publicPractice || ce.official);
        const snap = Object.fromEntries(readyIds.map((id) => [id, qmap[id]]));
        const r = db.run(
          'INSERT INTO exams (school_id, title, blueprint_json, items_json, duration_min, variants_json, snapshot_json, created_by, created_at, visibility, dept, category, official) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
          user.school_id,
          title,
          JSON.stringify({ counts, durationMin, origin }),
          JSON.stringify(norm),
          durationMin,
          JSON.stringify(variants),
          JSON.stringify(snap),
          user.id,
          now(),
          publicPractice ? 'school' : 'private',
          'Toán',
          cleanCategory(ce.category),
          publicPractice ? 1 : 0,
        );
        const examId = Number(r.lastInsertRowid);
        if (documentId) db.run('UPDATE exams SET document_id = ? WHERE id = ?', documentId, examId);
        exam = { id: examId, title, count: readyIds.length, official: publicPractice };
      }
      const result = { ids, approved, drafts, exam };
      if (job) db.run('UPDATE import_jobs SET meta_json=? WHERE id=?', JSON.stringify({ ...job.meta, commitHash, commitResult: result }), job.id);
      return recordQuickExam(db, user, 'import', body.requestKey, replay, result);
    });
    audit(user, 'import_commit', `${out.ids.length} câu (${out.approved} duyệt)${out.exam ? ` + đề #${out.exam.id}` : ''}`, ip);
    return out;
  }

  route('POST', '/api/import/commit', ADMIN, (request) => commitImport(request));
  route('POST', '/api/exams/import-word/save', STAFF, (request) => commitImport(request, true));

  // ---- GÓI NHẬP CHUẨN (.json / .zip) ----
  const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|heic|heif|svg|tiff?)$/i;
  async function readPackage(name, raw) {
    const ext = String(name).toLowerCase().split('.').pop();
    if (!raw?.length) fail(400, 'File gói trống.');
    if (raw.length > 50 * 1024 * 1024) fail(400, 'Gói tối đa 50 MB.');
    if (ext === 'json') return { json: raw.toString('utf8'), images: {}, rejected: {}, docx: null, original: null };
    if (ext !== 'zip') fail(400, 'Gói nhập phải là file .json hoặc .zip.');
    let zip;
    try {
      zip = await JSZip.loadAsync(raw);
    } catch {
      fail(400, 'File .zip bị hỏng hoặc không đọc được.');
    }
    try {
      assertSafeZip(zip, 80 * 1024 * 1024);
    } catch (err) {
      fail(400, err?.message || 'File .zip quá lớn sau khi giải nén.');
    }
    const files = Object.values(zip.files).filter((f) => !f.dir && !/(^|\/)(__MACOSX|\.)/.test(f.name));
    if (files.length > 500) fail(400, 'File .zip chứa quá nhiều tệp (tối đa 500 tệp).');
    const jsonFile = files.find((f) => /(^|\/)(goi|package)\.json$/i.test(f.name)) ?? files.find((f) => /\.json$/i.test(f.name));
    if (!jsonFile) fail(400, 'Trong .zip cần có một file .json (nên đặt tên goi.json).');
    const base = jsonFile.name.includes('/') ? jsonFile.name.slice(0, jsonFile.name.lastIndexOf('/') + 1) : '';
    const images = {};
    const rejected = {};
    for (const f of files) {
      if (!IMAGE_EXT.test(f.name)) continue;
      const rel = f.name.startsWith(base) ? f.name.slice(base.length) : f.name;
      const bare = rel.split('/').pop();
      const data = await f.async('nodebuffer');
      const sniffed = sniffImage(data);
      let reason = null;
      if (data.length > 5 * 1024 * 1024) reason = 'lớn hơn 5 MB';
      else if (sniffed !== 'image/png' && sniffed !== 'image/jpeg') reason = 'không phải PNG/JPG (hãy lưu lại dạng PNG hoặc JPG)';
      if (reason) {
        rejected[rel] = reason;
        if (!rejected[bare]) rejected[bare] = reason;
        continue;
      }
      images[rel] = { data, mime: sniffed };
      if (!images[bare]) images[bare] = images[rel];
    }
    let original = null;
    const origFile = files.find((f) => /(^|\/)_?goc\/[^/]+\.(docx|pdf)$/i.test(f.name)) ?? files.find((f) => /\.docx$/i.test(f.name));
    if (origFile) {
      const data = await origFile.async('nodebuffer');
      if (data.length > 30 * 1024 * 1024) fail(400, 'File đề gốc tối đa 30 MB.');
      const isPdf = /\.pdf$/i.test(origFile.name);
      original = { name: origFile.name.split('/').pop().slice(0, 150), data, mime: isPdf ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
    }
    let docx = null;
    const docxFile = files.find((f) => /\.docx$/i.test(f.name));
    if (docxFile) {
      try {
        docx = await readDocx(await docxFile.async('nodebuffer'));
      } catch {
        fail(400, 'File Word gốc đi kèm không đọc được. Hãy mở bằng Word và lưu lại dạng .docx.');
      }
    }
    return { json: await jsonFile.async('string'), images, rejected, docx, original };
  }

  function packageSummary(p) {
    return {
      source: p.source,
      questions: p.questions.length,
      byType: p.questions.reduce((acc, q) => ((acc[q.type] = (acc[q.type] ?? 0) + 1), acc), {}),
      exams: p.exams.map((e) => ({ title: e.title, count: e.keys.length, durationMin: e.durationMin })),
      lessons: p.lessons.map((l) => ({ topic: l.topic, name: TOPIC_BY_CODE[l.topic]?.name ?? l.topic })),
      curriculum: p.curriculum
        ? { name: p.curriculum.name, sourceDoc: p.curriculum.sourceDoc, outcomes: p.curriculum.outcomes.length, byGrade: p.curriculum.outcomes.reduce((acc, o) => ((acc[o.grade] = (acc[o.grade] ?? 0) + 1), acc), {}) }
        : null,
      errors: p.errors,
      warnings: p.warnings,
    };
  }

  route('GET', '/api/import/ai-prompt', ADMIN, ({ user, query }) => {
    const rows = db.all(
      "SELECT topic, form, COUNT(*) n FROM questions WHERE school_id = ? AND form IS NOT NULL AND form != '' AND status != 'archived' GROUP BY topic, form ORDER BY topic, n DESC",
      user.school_id,
    );
    const forms = {};
    for (const r of rows) if ((forms[r.topic] ??= []).length < 15) forms[r.topic].push(r.form);
    return { text: buildAiPrompt({ mode: query.mode === 'code' ? 'code' : 'text', forms, outcomes: curriculum.promptOutcomes(user.school_id) }) };
  });

  route('GET', '/api/import/package-sample.json', ADMIN, () => ({
    __file: { name: 'goi-nhap-mau.json', type: 'application/json; charset=utf-8', data: Buffer.from(JSON.stringify(samplePackage(), null, 2), 'utf8') },
  }));

  route('POST', '/api/import/package', ADMIN, async ({ user, raw, query, ip }) => {
    const filename = String(query.filename ?? 'goi.json');
    const { json, images, rejected, docx, original } = await readPackage(filename, raw);
    const notes = [];
    if (docx) {
      let rawQs = [];
      try {
        rawQs = JSON.parse(repairPackageText(json).text)?.questions ?? [];
      } catch {
        rawQs = [];
      }
      const m = mapDocxImages(rawQs, docx.text, new Set(Object.keys(images)));
      const byKey = Object.fromEntries(docx.images.map((im) => [im.key, im]));
      let got = 0;
      for (const [name, key] of Object.entries(m.assign)) {
        const im = byKey[key];
        if (!im) continue;
        if (im.mime !== 'image/png' && im.mime !== 'image/jpeg') {
          rejected[name] = 'lấy từ file Word nhưng là dạng không in được (GIF/WebP): hãy thay bằng PNG/JPG';
          continue;
        }
        images[name] = { data: Buffer.from(im.data), mime: im.mime };
        got++;
      }
      notes.push(got ? `Đã lấy ${got} hình từ file Word gốc.` : 'File Word gốc không có hình nào khớp với các câu cần hình.', ...m.warnings);
      if (docx.stats?.skippedImages || docx.stats?.unreadableImages) {
        notes.push(`File Word có ${(docx.stats.skippedImages ?? 0) + (docx.stats.unreadableImages ?? 0)} hình không lấy được (hình vẽ bằng công cụ Word, EMF/WMF): các câu đó cần dán hình chụp.`);
      }
    }
    const p = parsePackage(json, new Set(Object.keys(images)), rejected);
    p.curriculum ??= null;
    p.warnings.push(...curriculum.filterPackageOutcomes(user.school_id, p.questions, p.curriculum?.outcomes.map((o) => o.code) ?? []));
    p.warnings.unshift(...notes);
    const dryRun = query.dryRun === '1' || query.dryRun === 'true';
    if (dryRun) {
      const idx = ctx.getQuestionIndex(user.school_id);
      const duplicates = [];
      for (const q of p.questions) {
        const hit = idx.findDuplicates(q.stem, { threshold: 0.75, limit: 1 })[0];
        if (hit) duplicates.push({ key: q.key, id: hit.id, score: Math.round(hit.score * 100), exact: hit.score >= 0.99 });
      }
      const imageData = {};
      let bytes = 0;
      for (const q of p.questions.slice(0, 300)) {
        for (const f of [q.stem, ...q.options, q.explanation]) {
          for (const mm of String(f ?? '').matchAll(/\[\[image:([^\]\n]+)\]\]/g)) {
            const name = mm[1].trim();
            const im = images[name];
            if (!im || imageData[name] || bytes > 12 * 1024 * 1024) continue;
            bytes += im.data.length;
            imageData[name] = `data:${im.mime};base64,${Buffer.from(im.data).toString('base64')}`;
          }
        }
      }
      const missingImages = [...new Set(p.errors.flatMap((e) => [...String(e.message).matchAll(/thiếu hình ([^;]+?) trong gói/g)].map((x) => x[1].trim())))];
      const preview = p.questions.slice(0, 300).map((q) => ({
        key: q.key, type: q.type, stem: q.stem, options: q.options, answer: q.answer, explanation: q.explanation,
        topic: q.topic, topicName: TOPIC_BY_CODE[q.topic]?.name ?? q.topic, level: q.level, form: q.form, needsReview: q.needsReview,
      }));
      return { dryRun: true, ...packageSummary(p), duplicates, preview, imageData, missingImages, original: original ? { name: original.name, size: original.data.length } : null };
    }
    if (!p.questions.length && !p.lessons.length && !p.curriculum) {
      fail(400, p.errors[0]?.message ?? 'Gói không có mục hợp lệ để nhập.');
    }

    const wantApprove = query.approve === '1' || query.approve === 'true';
    const canApprove = wantApprove;
    const origin = `Gói nhập: ${p.source || filename}`.slice(0, 200);
    const warnings = [...p.warnings];

    const result = db.tx(() => {
      const documentId = original ? saveDocument(user, original) : null;
      const curriculumId = p.curriculum ? curriculum.importCurriculum(user, p.curriculum, origin) : null;
      const used = new Set();
      const collect = (s) => { for (const m of String(s ?? '').matchAll(/\[\[image:([^\]\n]+)\]\]/g)) used.add(m[1].trim()); };
      for (const q of p.questions) [q.stem, q.explanation, ...q.options].forEach(collect);
      for (const l of p.lessons) JSON.stringify(l.entry).replace(/\[\[image:([^\]\n]+)\]\]/g, (m, n) => (used.add(n.trim()), m));
      const idByName = {};
      for (const name of used) if (images[name]) idByName[name] = saveImage(user, images[name]);

      const idByKey = {};
      let skipped = 0, approved = 0, drafts = 0;
      for (const q of p.questions) {
        const stem = bindImages(q.stem, idByName);
        const dup = db.get(`SELECT id, status FROM questions WHERE school_id = ? AND type = ? AND stem = ? AND status != 'archived' AND ${VISIBLE_Q_SQL} LIMIT 1`, user.school_id, q.type, stem, user.id);
        if (dup) {
          idByKey[q.key] = dup.id;
          skipped++;
          continue;
        }
        const status = canApprove && !q.needsReview ? 'approved' : 'draft';
        const id = ctx.insertQuestion(user, {
          type: q.type,
          stem,
          options: q.options.map((o) => bindImages(o, idByName)),
          answer: q.answer,
          explanation: bindImages(q.explanation, idByName),
          topic: q.topic,
          level: q.level,
          group_id: q.group_id,
          form: q.form,
        }, 'imported', status, { origin });
        idByKey[q.key] = id;
        if (q.sourceNo) db.run('UPDATE questions SET source_no = ? WHERE id = ?', q.sourceNo, id);
        if (documentId) db.run('UPDATE questions SET document_id = ? WHERE id = ?', documentId, id);
        if (q.outcomes?.length) curriculum.setQuestionOutcomes(id, q.outcomes);
        if (status === 'approved') approved++; else drafts++;
      }

      const exams = [];
      for (const e of p.exams) {
        const qids = e.keys.map((k) => idByKey[k]);
        const qmap = questionsMap(user.school_id, qids);
        const notReady = qids.filter((id) => qmap[id]?.status !== 'approved');
        if (notReady.length) {
          warnings.push(`Đề "${e.title}" chưa tạo vì còn ${notReady.length} câu chưa duyệt. Duyệt câu trong Ngân hàng rồi ghép đề.`);
          continue;
        }
        const norm = qids.map((qid) => ({ qid, type: qmap[qid].type, topic: qmap[qid].topic, form: qmap[qid].form ?? null, level: qmap[qid].level, group: qmap[qid].group_id ?? null, fixedOptions: imageOptions(qmap[qid]) }));
        const variants = makeVariants(norm, e.variants, `${user.id}-${now()}-${e.title}`);
        const counts = norm.reduce((acc, x) => ((acc[x.type] = (acc[x.type] ?? 0) + 1), acc), { mcq: 0, tf: 0, short: 0 });
        const r = db.run(
          'INSERT INTO exams (school_id, title, blueprint_json, items_json, duration_min, variants_json, snapshot_json, created_by, created_at, visibility, dept, category, official) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
          user.school_id, e.title, JSON.stringify({ counts, durationMin: e.durationMin, origin }), JSON.stringify(norm), e.durationMin,
          JSON.stringify(variants), JSON.stringify(qmap), user.id, now(), e.shareWithSchool ? 'school' : 'private', 'Toán', e.category ?? null, e.shareWithSchool ? 1 : 0,
        );
        writeExamMeta(Number(r.lastInsertRowid), e.meta ?? {});
        if (documentId) db.run('UPDATE exams SET document_id = ? WHERE id = ?', documentId, r.lastInsertRowid);
        exams.push({ id: Number(r.lastInsertRowid), title: e.title });
      }

      for (const l of p.lessons) {
        const entry = JSON.parse(bindImages(JSON.stringify(l.entry), idByName));
        archiveLesson(user.school_id, l.topic);
        db.run(
          `INSERT INTO lessons (school_id, topic, data_json, source, updated_by, updated_at) VALUES (?,?,?,?,?,?)
           ON CONFLICT(school_id, topic) DO UPDATE SET data_json = excluded.data_json, source = excluded.source, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
          user.school_id, l.topic, JSON.stringify(entry), origin, user.id, now(),
        );
      }
      return { approved, drafts, skipped, exams, lessons: p.lessons.length, images: Object.keys(idByName).length, curriculum: curriculumId ? { id: curriculumId, outcomes: p.curriculum.outcomes.length } : null };
    });
    ctx.invalidateQuestionIndex(user.school_id);
    audit(user, 'import_package', `${origin}: ${result.approved + result.drafts} câu mới, ${result.skipped} trùng, ${result.exams.length} đề, ${result.lessons} bài học${result.curriculum ? `, chương trình ${result.curriculum.outcomes} YCCĐ (nháp)` : ''}`, ip);
    return { ...result, errors: p.errors, warnings };
  });

  route('GET', '/api/lessons', ['admin', 'teacher', 'student'], ({ user }) => ({
    lessons: Object.fromEntries(db.all('SELECT topic, data_json FROM lessons WHERE school_id = ?', user.school_id).map((r) => [r.topic, r.data])),
  }));

  function archiveLesson(schoolId, topic) {
    const cur = db.raw.prepare('SELECT * FROM lessons WHERE school_id = ? AND topic = ?').get(schoolId, topic);
    if (!cur) return;
    db.run('INSERT INTO lesson_versions (school_id, topic, data_json, source, updated_by, updated_at, replaced_at) VALUES (?,?,?,?,?,?,?)',
      schoolId, topic, cur.data_json, cur.source, cur.updated_by, cur.updated_at, now());
  }
  const userName = (id) => (id ? db.get('SELECT display_name FROM users WHERE id = ?', id)?.display_name ?? null : null);
  const lessonTitle = (data) => {
    try {
      const d = typeof data === 'string' ? JSON.parse(data) : data;
      return String(d?.title ?? d?.summary ?? '').slice(0, 120) || null;
    } catch {
      return null;
    }
  };

  function detectMaterialMime(buf) {
    if (!buf || buf.length < 5) return null;
    if (buf.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
    if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    return null;
  }

  function cleanMaterialFilename(rawName, mime) {
    const fallbackExt = mime === 'application/pdf' ? '.pdf' : mime === 'image/png' ? '.png' : '.jpg';
    const base = String(rawName ?? '')
      .replace(/[/\\:*?"<>|\r\n\0]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 150);
    if (!base) return `tai-lieu-chuyen-de${fallbackExt}`;
    const hasExt = /\.(pdf|png|jpe?g)$/i.test(base);
    return hasExt ? base : `${base}${fallbackExt}`;
  }

  function serializeMaterial(row) {
    if (!row) return null;
    return {
      id: row.id,
      topic: row.topic,
      documentId: row.document_id,
      title: row.title,
      fileName: row.file_name,
      mime: row.mime,
      size: row.size,
      pageCount: row.page_count ?? null,
      uploadedBy: userName(row.uploaded_by),
      updatedAt: row.updated_at,
      url: `/api/lessons/${encodeURIComponent(row.topic)}/material?v=${row.updated_at}`,
    };
  }

  const listLessonsHandler = ({ user }) => {
    const cur = Object.fromEntries(db.raw.prepare('SELECT topic, source, updated_by, updated_at FROM lessons WHERE school_id = ?').all(user.school_id).map((r) => [r.topic, r]));
    const counts = Object.fromEntries(db.raw.prepare('SELECT topic, COUNT(*) n FROM lesson_versions WHERE school_id = ? GROUP BY topic').all(user.school_id).map((r) => [r.topic, r.n]));
    const mats = Object.fromEntries(
      db.raw
        .prepare('SELECT id, topic, document_id, title, file_name, mime, size, page_count, uploaded_by, updated_at FROM topic_materials WHERE school_id = ?')
        .all(user.school_id)
        .map((r) => [r.topic, serializeMaterial(r)]),
    );
    return {
      topics: TOPICS.map((t) => {
        const c = cur[t.code];
        return {
          code: t.code, grade: t.grade, strand: t.strand, name: t.name,
          imported: c ? { source: c.source, updatedAt: c.updated_at, updatedBy: userName(c.updated_by) } : null,
          versions: counts[t.code] ?? 0,
          material: mats[t.code] ?? null,
        };
      }),
    };
  };
  const lessonVersionsHandler = ({ user, params }) => {
    if (!TOPIC_BY_CODE[params.topic]) fail(404, 'Không có chuyên đề này.');
    const rows = db.raw.prepare('SELECT id, data_json, source, updated_by, updated_at, replaced_at FROM lesson_versions WHERE school_id = ? AND topic = ? ORDER BY replaced_at DESC, id DESC').all(user.school_id, params.topic);
    return {
      versions: rows.map((r) => ({ id: r.id, source: r.source, title: lessonTitle(r.data_json), updatedAt: r.updated_at, updatedBy: userName(r.updated_by), replacedAt: r.replaced_at })),
    };
  };
  const lessonRestoreHandler = ({ user, params, body, ip }) => {
    const v = db.raw.prepare('SELECT * FROM lesson_versions WHERE id = ? AND school_id = ? AND topic = ?').get(Number(body?.versionId), user.school_id, params.topic);
    if (!v) fail(404, 'Không tìm thấy bản cũ này.');
    db.tx(() => {
      archiveLesson(user.school_id, params.topic);
      db.run(
        `INSERT INTO lessons (school_id, topic, data_json, source, updated_by, updated_at) VALUES (?,?,?,?,?,?)
         ON CONFLICT(school_id, topic) DO UPDATE SET data_json = excluded.data_json, source = excluded.source, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
        user.school_id, params.topic, v.data_json, v.source, user.id, now(),
      );
    });
    audit(user, 'lesson_restore', `${params.topic}: khôi phục bản ${new Date(v.updated_at).toLocaleDateString('vi-VN')}`, ip);
    return { ok: true };
  };
  const lessonDeleteHandler = ({ user, params, ip }) => {
    if (!TOPIC_BY_CODE[params.topic]) fail(404, 'Không có chuyên đề này.');
    db.tx(() => {
      archiveLesson(user.school_id, params.topic);
      db.run('DELETE FROM lessons WHERE school_id = ? AND topic = ?', user.school_id, params.topic);
    });
    audit(user, 'lesson_reset', `${params.topic}: về bài mặc định`, ip);
    return { ok: true };
  };

  route('PUT', '/api/lessons/:topic', ADMIN, ({ user, params, body, ip }) => {
    if (!TOPIC_BY_CODE[params.topic]) fail(404, 'Không có chuyên đề này.');
    const entry = body?.data && typeof body.data === 'object' ? body.data : null;
    if (!entry) fail(400, 'Thiếu nội dung bài tự học.');
    const source = String(body.source ?? `Quản trị biên soạn: ${user.display_name}`).slice(0, 200);
    db.tx(() => {
      archiveLesson(user.school_id, params.topic);
      db.run(
        `INSERT INTO lessons (school_id, topic, data_json, source, updated_by, updated_at) VALUES (?,?,?,?,?,?)
         ON CONFLICT(school_id, topic) DO UPDATE SET data_json = excluded.data_json, source = excluded.source, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
        user.school_id, params.topic, JSON.stringify(entry), source, user.id, now(),
      );
    });
    audit(user, 'lesson_update', `${params.topic}`, ip);
    return { ok: true };
  });

  route('GET', '/api/lessons/materials', ['admin', 'teacher', 'student'], ({ user }) => {
    const rows = db.raw
      .prepare('SELECT id, topic, document_id, title, file_name, mime, size, page_count, uploaded_by, updated_at FROM topic_materials WHERE school_id = ?')
      .all(user.school_id);
    return {
      materials: Object.fromEntries(rows.map((r) => [r.topic, serializeMaterial(r)])),
    };
  });

  route('GET', '/api/lessons/:topic/material', ['admin', 'teacher', 'student'], ({ user, params, query }) => {
    if (!TOPIC_BY_CODE[params.topic]) fail(404, 'Không có chuyên đề này.');
    const row = db.raw
      .prepare(
        `SELECT m.file_name, m.mime, d.data
         FROM topic_materials m
         JOIN documents d ON d.id = m.document_id
         WHERE m.school_id = ? AND m.topic = ?`,
      )
      .get(user.school_id, params.topic);
    if (!row) fail(404, 'Chuyên đề này chưa có tài liệu kiến thức.');
    return {
      __file: {
        name: row.file_name,
        type: row.mime,
        data: Buffer.from(row.data),
        inline: query.download !== '1',
      },
    };
  });

  const uploadTopicMaterialHandler = async ({ user, params, query, raw, ip }) => {
    const topicMeta = TOPIC_BY_CODE[params.topic];
    if (!topicMeta) fail(404, 'Không có chuyên đề này.');
    if (!raw?.length) fail(400, 'Vui lòng chọn file tài liệu để tải lên.');
    if (raw.length > 20 * 1024 * 1024) fail(400, 'Tài liệu vượt quá dung lượng tối đa 20 MB.');

    const mime = detectMaterialMime(raw);
    if (!mime) fail(400, 'Chỉ hỗ trợ tải lên tài liệu PDF hoặc hình ảnh PNG/JPG.');

    const fileName = cleanMaterialFilename(query.filename, mime);
    const titleRaw = String(query.title ?? '').trim().slice(0, 180);
    const title = titleRaw || fileName.replace(/\.(pdf|png|jpe?g)$/i, '') || topicMeta.name;

    let pageCount = mime === 'application/pdf' ? null : 1;
    if (mime === 'application/pdf') {
      try {
        const pdfDoc = await PDFDocument.load(raw, { ignoreEncryption: true });
        pageCount = pdfDoc.getPageCount();
      } catch {
        pageCount = null;
      }
    }

    const updatedAt = now();
    const docId = saveDocument(user, { name: fileName, mime, data: raw });
    db.run(
      `INSERT INTO topic_materials (school_id, topic, document_id, title, file_name, mime, size, page_count, uploaded_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(school_id, topic) DO UPDATE SET
         document_id = excluded.document_id,
         title = excluded.title,
         file_name = excluded.file_name,
         mime = excluded.mime,
         size = excluded.size,
         page_count = excluded.page_count,
         uploaded_by = excluded.uploaded_by,
         updated_at = excluded.updated_at`,
      user.school_id,
      params.topic,
      docId,
      title,
      fileName,
      mime,
      raw.length,
      pageCount,
      user.id,
      updatedAt,
    );
    const saved = db.raw
      .prepare('SELECT id, topic, document_id, title, file_name, mime, size, page_count, uploaded_by, updated_at FROM topic_materials WHERE school_id = ? AND topic = ?')
      .get(user.school_id, params.topic);
    audit(user, 'topic_material_upload', `${params.topic}: ${fileName} (${raw.length} B)`, ip, { target: `topic:${params.topic}` });
    return { ok: true, material: serializeMaterial(saved) };
  };

  const deleteTopicMaterialHandler = ({ user, params, ip }) => {
    if (!TOPIC_BY_CODE[params.topic]) fail(404, 'Không có chuyên đề này.');
    db.run('DELETE FROM topic_materials WHERE school_id = ? AND topic = ?', user.school_id, params.topic);
    audit(user, 'topic_material_delete', `${params.topic}`, ip, { target: `topic:${params.topic}` });
    return { ok: true };
  };

  route('POST', '/api/lessons/:topic/material', ADMIN, uploadTopicMaterialHandler);
  route('DELETE', '/api/lessons/:topic/material', ADMIN, deleteTopicMaterialHandler);
  route('POST', '/api/admin/lessons/:topic/material', ADMIN, uploadTopicMaterialHandler);
  route('DELETE', '/api/admin/lessons/:topic/material', ADMIN, deleteTopicMaterialHandler);

  route('GET', '/api/lessons/manage', ADMIN, listLessonsHandler);
  route('GET', '/api/lessons/:topic/versions', ADMIN, lessonVersionsHandler);
  route('POST', '/api/lessons/:topic/restore', ADMIN, lessonRestoreHandler);
  route('DELETE', '/api/lessons/:topic', ADMIN, lessonDeleteHandler);
  route('GET', '/api/admin/lessons', ADMIN, listLessonsHandler);
  route('GET', '/api/admin/lessons/:topic/versions', ADMIN, lessonVersionsHandler);
  route('POST', '/api/admin/lessons/:topic/restore', ADMIN, lessonRestoreHandler);
  route('DELETE', '/api/admin/lessons/:topic', ADMIN, lessonDeleteHandler);

  route('GET', '/api/import/template.csv', ADMIN, () => ({ __file: { name: 'mau-nhap-cau-hoi.csv', type: 'text/csv; charset=utf-8', data: Buffer.from(CSV_TEMPLATE, 'utf8') } }));

  return { importJobs };
}
