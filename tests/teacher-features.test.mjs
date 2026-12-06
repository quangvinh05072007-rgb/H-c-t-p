import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/app.mjs';
import { seedSample, SAMPLE_PASSWORD } from '../server/seed.mjs';

let app, server, base;
before(async () => {
  app = createApp();
  seedSample(app);
  server = http.createServer(app.handle);
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  app.db.close();
});

async function login(username) {
  const res = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password: SAMPLE_PASSWORD }) });
  const cookie = res.headers.get('set-cookie').split(';')[0];
  const call = async (method, path, body) => {
    const r = await fetch(base + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, data: await r.json() };
  };
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b ?? {}), put: (p, b) => call('PUT', p, b ?? {}) };
}
const classId = (name) => app.db.get('SELECT id FROM classes WHERE name = ?', name).id;

test('Việc cần xử lý: chỉ lớp mình phụ trách, có bài vừa đóng; học sinh bị chặn', async () => {
  const lan = await login('gv.lan');
  const r = await lan.get('/api/teacher/todo');
  assert.equal(r.status, 200);
  assert.ok(r.data.items.some((x) => x.kind === 'review' && /12A1/.test(x.meta)));
  assert.ok(r.data.items.every((x) => !/12A2|11B1/.test(x.meta)), 'không lẫn lớp người khác');
  const hs = await login('hs.an.nm');
  assert.equal((await hs.get('/api/teacher/todo')).status, 403);
});

test('Giao phân hóa 3 mức: mỗi học sinh vào đúng một nhóm, phiếu chỉ giao cho nhóm đó', async () => {
  const lan = await login('gv.lan');
  const cid = classId('12A1');
  const r = await lan.post(`/api/classes/${cid}/differentiated`, { topic: 'T12.XSDK', count: 6 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(r.data.created.length >= 1);
  const students = app.db.all("SELECT id FROM users WHERE class_id = ? AND role = 'student' AND active = 1", cid).map((x) => x.id);
  const covered = [];
  for (const c of [...r.data.created]) {
    const a = app.db.get('SELECT target_json FROM assignments WHERE id = ?', c.assignmentId);
    covered.push(...a.target);
  }
  const skippedCount = r.data.skipped.reduce((s, x) => s + x.students, 0);
  assert.equal(new Set(covered).size, covered.length, 'không em nào nhận hai phiếu');
  assert.equal(covered.length + skippedCount, students.length);
  const minh = await login('gv.minh');
  assert.equal((await minh.post(`/api/classes/${cid}/differentiated`, { topic: 'T12.XSDK' })).status, 403);
});

test('Mục tiêu học sinh: giáo viên thấy mục tiêu và khoảng cách; lớp không phụ trách bị chặn', async () => {
  const hs = await login('hs.an.nm');
  assert.equal((await hs.put('/api/student/goal', { target: 9 })).status, 200);
  const lan = await login('gv.lan');
  const r = await lan.get(`/api/classes/${classId('12A1')}/goals`);
  assert.equal(r.status, 200);
  const an = r.data.students.find((s) => s.name === 'Nguyễn Minh An');
  assert.equal(an.target, 9);
  assert.ok(r.data.withTarget >= 1);
  assert.equal((await lan.get(`/api/classes/${classId('12A2')}/goals`)).status, 403);
});

test('Phân tích câu: có thời gian trung vị và số em đánh dấu phân vân', async () => {
  const lan = await login('gv.lan');
  const asg = app.db.get("SELECT a.id FROM assignments a JOIN classes c ON c.id = a.class_id WHERE c.name = '12A1' AND a.title LIKE 'Kiểm tra 15 phút%'");
  // Đánh dấu giả lập: 3 em đánh dấu câu đầu
  const atts = app.db.all("SELECT id, layout_json FROM attempts WHERE assignment_id = ? AND status != 'in_progress' LIMIT 3", asg.id);
  const firstQ = atts[0].layout[0].qid;
  for (const t of atts) app.db.run('UPDATE attempts SET flagged_json = ? WHERE id = ?', JSON.stringify([firstQ]), t.id);
  const r = await lan.get(`/api/assignments/${asg.id}/report`);
  assert.equal(r.status, 200);
  const item = r.data.items.find((x) => x.qid === firstQ);
  assert.equal(item.flaggedBy, 3);
  assert.ok(item.medianSec > 0);
  assert.ok(item.flags.some((f) => /phân vân/.test(f)));
});

test('Độ phủ ngân hàng: bảng đủ 23 chuyên đề × 3 mức × 3 loại, số đề thi thử ghép được khớp số câu', async () => {
  const lan = await login('gv.lan');
  const admin = await login('admin');
  assert.equal((await lan.get('/api/bank/coverage')).status, 403);
  const r = await admin.get('/api/bank/coverage');
  assert.equal(r.status, 200);
  assert.equal(r.data.topics.length, 23);
  const sum = r.data.topics.reduce((s, t) => s + t.total, 0);
  assert.equal(sum, r.data.byType.mcq + r.data.byType.tf + r.data.byType.short);
  assert.equal(r.data.mockExams, Math.min(Math.floor(r.data.byType.mcq / 12), Math.floor(r.data.byType.tf / 4), Math.floor(r.data.byType.short / 6)));
  const hs = await login('hs.an.nm');
  assert.equal((await hs.get('/api/bank/coverage')).status, 403);
});

test('Câu cần sửa: gắn nhãn từ bài làm, phát hiện câu trùng; mở câu theo id', async () => {
  const lan = await login('gv.lan');
  const q = app.db.get("SELECT * FROM questions WHERE status = 'approved' AND type = 'mcq' LIMIT 1");
  const admin = await login('admin');
  // Tạo bản trùng hệt trong kho chung.
  await admin.post('/api/questions', { type: 'mcq', stem: q.stem, options: q.options, answer: q.answer, topic: q.topic, level: q.level });
  assert.equal((await lan.get('/api/bank/quality')).status, 403);
  const r = await admin.get('/api/bank/quality');
  assert.equal(r.status, 200);
  assert.ok(r.data.analysedAttempts > 0);
  const dup = r.data.questions.find((x) => x.id === q.id);
  assert.ok(dup && dup.issues.some((i) => i.code === 'duplicate'));
  const one = await lan.get(`/api/questions/${q.id}`);
  assert.equal(one.status, 200);
  assert.equal(one.data.question.id, q.id);
});

test('Ghi điểm phiếu tô vào bảng điểm: đúng mã đề, không ghi đè bài đã có, chặn lớp khác', async () => {
  const lan = await login('gv.lan');
  const asg = app.db.get("SELECT a.* FROM assignments a JOIN classes c ON c.id = a.class_id WHERE c.name = '12A1' AND a.title LIKE 'Đề Khảo Sát%'");
  const exam = app.db.get('SELECT variants_json FROM exams WHERE id = ?', asg.exam_id);
  const code = exam.variants[0].code;
  const st = app.db.get("SELECT u.id FROM users u WHERE u.class_id = ? AND u.role = 'student' AND NOT EXISTS (SELECT 1 FROM attempts t WHERE t.assignment_id = ? AND t.student_id = u.id)", asg.class_id, asg.id);
  const answers = { partI: Array.from({ length: 12 }, () => ({ selected: 0 })), partII: Array.from({ length: 4 }, () => ({ selected: [true, false, true, false] })), partIII: Array.from({ length: 6 }, () => ({ value: '1' })) };
  const bad = await lan.post('/api/omr/record', { assignmentId: asg.id, studentId: st.id, variantCode: 'XYZ', answers });
  assert.equal(bad.status, 400);
  const ok = await lan.post('/api/omr/record', { assignmentId: asg.id, studentId: st.id, variantCode: code, answers });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(typeof ok.data.score10, 'number');
  const att = app.db.get('SELECT status, variant_code FROM attempts WHERE assignment_id = ? AND student_id = ?', asg.id, st.id);
  assert.equal(att.status, 'submitted');
  assert.equal(att.variant_code, code);
  assert.equal((await lan.post('/api/omr/record', { assignmentId: asg.id, studentId: st.id, variantCode: code, answers })).status, 409);
  const minh = await login('gv.minh');
  assert.equal((await minh.post('/api/omr/record', { assignmentId: asg.id, studentId: st.id, variantCode: code, answers })).status, 404);
});

test('Đề cấu trúc Bộ bằng 1 nút: đúng 12/4/6, 90 phút; đề tương đương cùng ma trận khác câu', async () => {
  const lan = await login('gv.lan');
  const admin = await login('admin');
  assert.equal((await lan.post('/api/exams/official', {})).status, 403);
  const off = await admin.post('/api/exams/official', {});
  assert.equal(off.status, 200, JSON.stringify(off.data));
  const e = app.db.get('SELECT items_json, duration_min FROM exams WHERE id = ?', off.data.id);
  const c = { mcq: 0, tf: 0, short: 0 };
  for (const it of e.items) c[it.type]++;
  assert.deepEqual(c, { mcq: 12, tf: 4, short: 6 });
  assert.equal(e.duration_min, 90);

  const eq = await admin.post(`/api/exams/${off.data.id}/equivalent`, {});
  assert.equal(eq.status, 200, JSON.stringify(eq.data));
  const e2 = app.db.get('SELECT items_json, parent_id FROM exams WHERE id = ?', eq.data.id);
  assert.equal(e2.parent_id, off.data.id);
  assert.equal(e2.items.length, 22);
  for (let i = 0; i < 22; i++) assert.equal(e2.items[i].type, e.items[i].type, 'cùng loại câu từng vị trí');
  const same = e2.items.filter((x, i) => x.qid === e.items[i].qid).length;
  assert.equal(same, eq.data.kept, 'chỉ giữ câu khi không có câu thay');
  assert.ok(eq.data.exact + eq.data.relaxed > 0);
});

test('Ma trận & bản đặc tả: đếm đúng câu theo phần × mức; gói in có thêm ma trận và phiếu trả lời', async () => {
  const { matrixData } = await import('../shared/exportMatrixDocx.mjs');
  const items = [
    { qid: 1, type: 'mcq', topic: 'T12.XSDK', level: 1 },
    { qid: 2, type: 'mcq', topic: 'T12.XSDK', level: 2 },
    { qid: 3, type: 'tf', topic: 'T12.NGUYENHAM', level: 2 },
    { qid: 4, type: 'short', topic: 'T12.XSDK', level: 3 },
  ];
  const m = matrixData(items);
  const xs = m.topics.find((t) => t.topic === 'T12.XSDK');
  assert.deepEqual(xs.cells['I|1'], [1]);
  assert.deepEqual(xs.cells['I|2'], [2]);
  assert.deepEqual(xs.cells['III|3'], [1], 'đánh số riêng từng phần');
  assert.equal(m.totalPoints, 0.25 + 0.25 + 1 + 0.5);
  assert.equal(Math.round(m.topics.reduce((s, t) => s + t.pct, 0)), 100);

  const lan = await login('gv.lan');
  const exam = app.db.get("SELECT id FROM exams WHERE title LIKE 'Kiểm tra 15 phút%'");
  const r = await fetch(`${base}/api/exams/${exam.id}/variants-zip`, { headers: { cookie: (await (async () => { const res = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'gv.lan', password: SAMPLE_PASSWORD }) }); return res.headers.get('set-cookie').split(';')[0]; })()) } });
  assert.equal(r.status, 200);
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(Buffer.from(await r.arrayBuffer()));
  const names = Object.keys(zip.files);
  assert.ok(names.includes('Ma-tran-va-Ban-dac-ta.docx'));
  assert.ok(names.includes('Phieu-tra-loi.html'));
  const doc = await JSZip.loadAsync(await zip.file('Ma-tran-va-Ban-dac-ta.docx').async('nodebuffer'));
  const xml = await doc.file('word/document.xml').async('string');
  assert.match(xml, /MA TRẬN ĐỀ KIỂM TRA/);
  assert.match(xml, /BẢN ĐẶC TẢ/);
  assert.equal((await lan.get(`/api/exams/${exam.id}`)).status, 200);
});

test('Assignment audience uses selected active members in each class and rejects an invalid batch atomically', async () => {
  const teacher = await login('gv.lan');
  const cid = classId('12A1');
  const exam = app.db.get("SELECT exam_id AS id FROM assignments WHERE class_id = ? ORDER BY id LIMIT 1", cid);
  const selected = app.db.get("SELECT id FROM users WHERE username = 'hs.an.nm'").id;
  const outsider = app.db.get("SELECT id FROM users WHERE username = 'hs.dang.nh'").id;
  const before = app.db.get('SELECT COUNT(*) n FROM assignments').n;
  const invalid = await teacher.post('/api/assignments', { examId: exam.id, classId: cid, studentIds: [selected, outsider] });
  assert.equal(invalid.status, 400);
  assert.equal(app.db.get('SELECT COUNT(*) n FROM assignments').n, before);
  assert.equal((await teacher.post('/api/assignments', { examId: exam.id, classId: cid, studentIds: [] })).status, 400);

  const valid = await teacher.post('/api/assignments', { examId: exam.id, classId: cid, studentIds: [selected, selected] });
  assert.equal(valid.status, 200, JSON.stringify(valid.data));
  const id = valid.data.ids[0];
  assert.deepEqual(app.db.get('SELECT target_json FROM assignments WHERE id = ?', id).target, [selected]);
  const listing = await teacher.get('/api/assignments?classId=' + cid);
  assert.equal(listing.data.assignments.find(a => a.id === id).students, 1);
  const member = await login('hs.an.nm');
  assert.equal((await member.post('/api/attempts/start', { assignmentId: id })).status, 200);
  const other = app.db.get("SELECT username FROM users WHERE role = 'student' AND class_id = ? AND id != ?", cid, selected);
  assert.equal((await (await login(other.username)).post('/api/attempts/start', { assignmentId: id })).status, 404);
});

test('Teacher overview scopes statistics and previews to classes the teacher manages', async () => {
  const lan = await login('gv.lan');
  const result = await lan.get('/api/teacher/overview');
  assert.equal(result.status, 200);
  const active = classId('12A1');
  assert.deepEqual(result.data.classes.map(room => room.id), [active]);
  assert.equal(result.data.metrics.classCount, 1);
  assert.equal(result.data.metrics.studentCount, app.db.get("SELECT COUNT(*) n FROM users WHERE role = 'student' AND class_id = ? AND active = 1", active).n);
  assert.ok(result.data.assignments.every(item => item.class_id === active));
  assert.equal((await (await login('hs.an.nm')).get('/api/teacher/overview')).status, 403);
});

test('Assignment link is revocable, expires by policy and never grants membership or an additional attempt', async () => {
  const teacher = await login('gv.lan');
  const otherTeacher = await login('gv.minh');
  const cid = classId('12A1');
  const exam = app.db.get("SELECT exam_id AS id FROM assignments WHERE class_id = ? ORDER BY id LIMIT 1", cid);
  const selected = app.db.get("SELECT id FROM users WHERE username = 'hs.an.nm'").id;
  const { data } = await teacher.post('/api/assignments', { examId: exam.id, classId: cid, studentIds: [selected] });
  const id = data.ids[0];
  const path = '/api/assignments/' + id + '/distribution-link';
  const issued = await teacher.post(path);
  assert.equal(issued.status, 200);
  assert.match(issued.data.distributionToken, /^[A-Za-z0-9_-]{43}$/);
  assert.equal((await otherTeacher.get(path)).status, 404);
  assert.equal((await otherTeacher.post(path)).status, 404);
  const member = await login('hs.an.nm');
  const otherMember = app.db.get("SELECT username FROM users WHERE role = 'student' AND class_id = ? AND id != ?", cid, selected);
  const notInvited = await login(otherMember.username);
  const viaLink = (c, token) => c.post('/api/attempts/start', { distributionToken: token });
  assert.equal((await notInvited.post('/api/attempts/start', { distributionToken: issued.data.distributionToken })).status, 404);
  const a = await viaLink(member, issued.data.distributionToken);
  assert.equal(a.status, 200, JSON.stringify(a.data));
  assert.equal((await viaLink(member, issued.data.distributionToken)).data.id, a.data.id);
  const status = await teacher.get(path);
  assert.equal(status.data.active, true);
  assert.equal(status.data.distributionToken, undefined);
  const rotated = await teacher.post(path);
  assert.notEqual(rotated.data.distributionToken, issued.data.distributionToken);
  assert.equal((await viaLink(member, issued.data.distributionToken)).status, 404);
  assert.equal((await teacher.put(path, { revoke: true })).status, 200);
  assert.equal((await viaLink(member, rotated.data.distributionToken)).status, 404);
  const expiring = await teacher.post(path);
  app.db.run('UPDATE assignment_links SET expires_at = 1 WHERE assignment_id = ?', id);
  assert.equal((await viaLink(member, expiring.data.distributionToken)).status, 404);
  assert.equal((await member.post('/api/attempts/start', { assignmentId: id })).data.id, a.data.id);
});

test('Assignment lifecycle and explicit retries preserve one-attempt defaults', async () => {
  const teacher = await login('gv.lan');
  const otherTeacher = await login('gv.minh');
  const student = await login('hs.an.nm');
  const cid = classId('12A1');
  const examId = app.db.get('SELECT exam_id FROM assignments WHERE class_id = ? ORDER BY id LIMIT 1', cid).exam_id;
  const create = body => teacher.post('/api/assignments', { examId, classId: cid, ...body });
  const createDraft = await create({ lifecycle: 'draft', maxAttempts: 2, showResult: 'after_submit' });
  assert.equal(createDraft.status, 200, JSON.stringify(createDraft.data));
  const id = createDraft.data.ids[0];
  const state = '/api/assignments/' + id + '/lifecycle';
  const start = (body = {}) => student.post('/api/attempts/start', { assignmentId: id, ...body });
  assert.equal((await start()).status, 404);
  const hidden = await student.get('/api/student/class?classId=' + cid);
  assert.ok(hidden.data.assignments.every(a => a.id !== id));
  assert.equal((await teacher.post('/api/assignments/' + id + '/distribution-link')).status, 409);
  assert.equal((await otherTeacher.post(state, { action: 'publish' })).status, 404);
  assert.equal((await teacher.post(state, { action: 'publish' })).status, 200);
  const first = (await start()).data;
  assert.equal(first.attemptNumber, 1);
  assert.equal((await start()).data.id, first.id);
  assert.equal((await teacher.post(state, { action: 'cancel' })).status, 409);
  assert.equal((await teacher.post('/api/assignments/' + id + '/release-results')).status, 409);
  const submit = attempt => student.post('/api/attempts/' + attempt.id + '/submit', { version: 1, responses: {} });
  const result = await submit(first);
  assert.equal(result.data.answersVisible, false);
  assert.equal((await start()).data.id, first.id);
  const retries = await Promise.all([start({ retryAfterAttemptId: first.id }), start({ retryAfterAttemptId: first.id })]);
  assert.ok(retries.every(r => r.status === 200));
  const second = retries[0].data;
  assert.equal(second.attemptNumber, 2);
  assert.notEqual(second.id, first.id);
  assert.equal(retries[1].data.id, second.id);
  const { layout } = app.db.get('SELECT layout_json FROM attempts WHERE id = ?', second.id);
  const { snapshot } = app.db.get('SELECT snapshot_json FROM exams WHERE id = ?', examId);
  const responses = Object.fromEntries(layout.map(item => [item.qid,
    item.perm ? item.perm.indexOf(snapshot[item.qid].answer) : snapshot[item.qid].answer]));
  assert.equal((await student.post('/api/attempts/' + second.id + '/submit', { version: 1, responses })).status, 200);
  assert.equal((await start({ retryAfterAttemptId: second.id })).status, 409);
  const report = await teacher.get('/api/assignments/' + id + '/report');
  assert.equal(report.data.summary.submitted, 1);
  assert.equal(report.data.rows.find(row => row.attemptId === second.id).score10, 10);
  assert.ok(report.data.rows.every(row => row.attemptId !== first.id));
  app.db.run('UPDATE assignments SET close_at = ? WHERE id = ?', Date.now() - 1000, id);
  assert.equal((await student.get('/api/attempts/' + first.id + '/result')).data.answersVisible, false);
  assert.equal((await teacher.post('/api/assignments/' + id + '/release-results')).status, 409);
  app.db.run('UPDATE assignments SET close_at = ? WHERE id = ?', Date.now() - 60000, id);
  assert.equal((await student.get('/api/attempts/' + first.id + '/result')).data.answersVisible, true);

  const singleId = (await create({})).data.ids[0];
  const single = (await student.post('/api/attempts/start', { assignmentId: singleId })).data;
  assert.equal(single.attemptNumber, 1);
  await submit(single);
  assert.equal((await student.post('/api/attempts/start', { assignmentId: singleId })).data.id, single.id);
  assert.equal((await student.post('/api/attempts/start', { assignmentId: singleId, retryAfterAttemptId: single.id })).status, 409);

  const cancelled = (await create({ lifecycle: 'draft' })).data.ids[0];
  assert.equal((await teacher.post('/api/assignments/' + cancelled + '/lifecycle', { action: 'cancel' })).status, 200);
  assert.equal((await teacher.post('/api/assignments/' + cancelled + '/lifecycle', { action: 'publish' })).status, 409);
  const unstarted = (await create({})).data.ids[0];
  const linkPath = '/api/assignments/' + unstarted + '/distribution-link';
  const issued = await teacher.post(linkPath);
  assert.ok(issued.data.distributionToken);
  assert.equal((await teacher.post('/api/assignments/' + unstarted + '/lifecycle', { action: 'cancel' })).status, 200);
  assert.equal((await teacher.get(linkPath)).data.active, false);
  assert.equal((await student.post('/api/attempts/start', { distributionToken: issued.data.distributionToken })).status, 404);
});

test('Shared exam publishes all classes together and cannot be partly cancelled', async () => {
  const admin = await login('admin');
  const lan = await login('gv.lan');
  const student = await login('hs.an.nm');
  const classes = [classId('12A1'), classId('12A2')];
  const examId = app.db.get('SELECT exam_id FROM assignments WHERE class_id = ? LIMIT 1', classes[0]).exam_id;
  const created = await admin.post('/api/assignments', { examId, classIds: classes, sharedExam: true, lifecycle: 'draft', maxAttempts: 2 });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  const [a, b] = created.data.ids;
  assert.ok(created.data.sharedExamId > 0);
  const lifecycle = id => '/api/assignments/' + id + '/lifecycle';
  assert.equal((await lan.post(lifecycle(a), { action: 'publish' })).status, 404);
  assert.equal((await admin.post(lifecycle(a), { action: 'publish' })).status, 200);
  assert.equal(app.db.get('SELECT lifecycle FROM assignments WHERE id = ?', b).lifecycle, 'published');
  assert.equal((await lan.post('/api/assignments/' + a + '/extend', { minutes: 10 })).status, 404);
  const extension = await admin.post('/api/assignments/' + a + '/extend', { minutes: 10 });
  assert.equal(extension.status, 200);
  assert.equal(app.db.get('SELECT close_at FROM assignments WHERE id = ?', b).close_at, extension.data.closeAt);
  const started = await student.post('/api/attempts/start', { assignmentId: a });
  assert.equal(started.status, 200);
  const attemptId = started.data.id;
  assert.equal((await student.post('/api/attempts/' + attemptId + '/submit', { version: 1, responses: {} })).status, 200);
  assert.equal((await admin.post(lifecycle(b), { action: 'cancel' })).status, 409);
  assert.equal(app.db.get('SELECT lifecycle FROM assignments WHERE id = ?', a).lifecycle, 'published');
  const overview = await admin.get('/api/shared-exams/' + created.data.sharedExamId);
  assert.deepEqual(overview.data.classes.map(row => row.id), [a, b]);
  assert.equal((await lan.get('/api/shared-exams/' + created.data.sharedExamId)).status, 404);

  const list = await admin.get('/api/shared-exams');
  assert.ok(list.data.exams.some(row => row.id === created.data.sharedExamId && row.classCount === 2));
  assert.ok((await lan.get('/api/shared-exams')).data.exams.every(row => row.id !== created.data.sharedExamId));
  assert.equal(app.db.get('SELECT show_result FROM assignments WHERE id = ?', a).show_result, 'after_close');

  const checkRelease = async (visible) => {
    const home = await student.get('/api/student/home');
    const classroom = await student.get('/api/student/class?classId=' + classes[0]);
    const history = await student.get('/api/student/history');
    const result = await student.get('/api/attempts/' + attemptId + '/result');
    for (const item of [home.data.assignments.find(row => row.id === a),
      classroom.data.assignments.find(row => row.id === a), result.data]) {
      assert.equal(item.answersVisible, visible);
    }
    assert.equal(history.data.items.find(row => row.id === attemptId).canRetake, visible);
  };
  app.db.run('UPDATE assignments SET close_at = ? WHERE shared_exam_id = ?', Date.now() - 1000, created.data.sharedExamId);
  await checkRelease(false);
  app.db.run('UPDATE assignments SET close_at = ? WHERE shared_exam_id = ?', Date.now() - 60000, created.data.sharedExamId);
  await checkRelease(true);

  const cancellable = await admin.post('/api/assignments', { examId, classIds: classes, sharedExam: true });
  const otherIds = cancellable.data.ids;
  for (const id of otherIds) {
    assert.ok((await admin.post('/api/assignments/' + id + '/distribution-link')).data.distributionToken);
  }
  assert.equal((await admin.post(lifecycle(otherIds[1]), { action: 'cancel' })).status, 200);
  for (const id of otherIds) {
    assert.equal(app.db.get('SELECT lifecycle FROM assignments WHERE id = ?', id).lifecycle, 'cancelled');
    assert.equal(app.db.get('SELECT COUNT(*) n FROM assignment_links WHERE assignment_id = ?', id).n, 0);
  }

});

test('Strict blueprint preserves exact counts or rejects shortage in 1000 seeded cases', async () => {
  const teacher = await login('gv.lan');
  const available = app.db.all(`SELECT type, topic, level, COUNT(*) n FROM questions
    WHERE status = 'approved' AND (scope IS NULL OR scope != 'private')
      AND school_id = (SELECT school_id FROM users WHERE username = 'gv.lan')
    GROUP BY type, topic, level HAVING COUNT(*) BETWEEN 1 AND 10 ORDER BY topic, type, level`);
  assert.ok(available.length >= 2);
  for (let seed = 0; seed < 1000; seed++) {
    const enough = seed % 2 === 0;
    const { type, topic, level, n } = available[seed % available.length];
    const neighbor = available[(seed + 1) % available.length];
    const second = { type: neighbor.type, topic: neighbor.topic, level: neighbor.level, count: 1 };
    const response = await teacher.post('/api/exams/generate', { seed, cells: [{ type, topic, level, count: enough ? n : n + 1 }, second] });
    assert.equal(response.status, enough ? 200 : 409, `seed=${seed}`);
    if (enough) {
      assert.equal(response.data.items.length, n + 1);
      assert.equal(new Set(response.data.items.map(item => item.qid)).size, n + 1);
      const count = cell => response.data.items.filter(item => item.type === cell.type && item.topic === cell.topic && item.level === cell.level).length;
      assert.equal(count({ type, topic, level }), n);
      assert.equal(count(second), 1);
    }
  }
});


test('Tạo đề nhanh lưu và giao đúng một lần khi gửi lại cùng yêu cầu', async () => {
  const lan = await login('gv.lan');
  const requestKey = 'integration-quick-exam-key';
  const payload = {
    requestKey,
    questions: [
      { type: 'short', stem: 'Tính 2 + 2', answer: '4', level: 1, topic: 'T10.MENHDE' },
      { type: 'mcq', stem: 'Tính 1 + 2', options: ['1', '2', '3', '4'], answer: 2, level: 1, topic: 'T10.MENHDE' },
    ],
    createExam: { title: 'Kiểm thử tạo đề nhanh', durationMin: 15, keepOrder: true },
  };
  const savePath = '/api/exams/import-word/save';
  const [saved, retried] = await Promise.all([lan.post(savePath, payload), lan.post(savePath, payload)]);
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.deepEqual(retried, saved);
  assert.equal((await lan.post(savePath, { ...payload, createExam: { ...payload.createExam, durationMin: 20 } })).status, 409);
  const examId = saved.data.exam.id;
  const exam = app.db.get('SELECT * FROM exams WHERE id = ?', examId);
  assert.deepEqual(exam.variants[0].layout.map(item => item.type), ['short', 'mcq']);
  assert.deepEqual(exam.variants[0].layout[1].perm, [0, 1, 2, 3]);
  const assignmentPayload = { requestKey, examId, classIds: [classId('12A1')] };
  const [assigned, again] = await Promise.all([
    lan.post('/api/assignments', assignmentPayload), lan.post('/api/assignments', assignmentPayload),
  ]);
  assert.equal(assigned.status, 200, JSON.stringify(assigned.data));
  assert.deepEqual(again, assigned);
  assert.equal(app.db.get('SELECT COUNT(*) AS n FROM exams WHERE title = ?', payload.createExam.title).n, 1);
  assert.equal(app.db.get('SELECT COUNT(*) AS n FROM assignments WHERE exam_id = ?', examId).n, 1);
  assert.equal((await lan.post('/api/assignments', { ...assignmentPayload, mode: 'homework' })).status, 409);
  const link = await lan.post(`/api/assignments/${assigned.data.ids[0]}/distribution-link`);
  assert.equal(link.status, 200);
  assert.ok(link.data.distributionToken);
});
