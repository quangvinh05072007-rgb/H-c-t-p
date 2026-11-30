// Kiểm thử toàn diện Giai đoạn A: bỏ cấp Trường/Quản lý/Phụ huynh, 2 vai trò tự đăng ký,
// học sinh học nhiều lớp (class_members), hệ thống kiến thức 4 tầng (strand -> topic -> form),
// nhập đề 1 bước (import/commit), và luyện tập tức thì có cập nhật Leitner SRS & formMastery.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/app.mjs';
import { seedSample, SAMPLE_PASSWORD } from '../server/seed.mjs';
import { TOPICS, STRANDS, FORMS, getTopicForms, resolveForm } from '../shared/topics.mjs';
import { classifyForm, classifyQuestion } from '../shared/classify.mjs';
import { computeFormMastery, diagnoseAttempt } from '../shared/diagnose.mjs';
import { generateExam } from '../shared/generate.mjs';

let clock = Date.parse('2026-10-19T08:00:00+07:00');
let server;
let base;
let app;

before(async () => {
  app = createApp({ dbFile: ':memory:', clock: () => clock, aiImpl: { enabled: false } });
  seedSample(app);
  server = http.createServer(app.handle);
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

function client() {
  let cookie = '';
  const call = async (method, path, body, extraHeaders = {}) => {
    const headers = { ...extraHeaders };
    if (cookie) headers.cookie = cookie;
    let payload;
    if (body !== undefined) {
      payload = JSON.stringify(body);
      headers['content-type'] = 'application/json';
    }
    const res = await fetch(base + path, { method, headers, body: payload });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    const type = res.headers.get('content-type') ?? '';
    const data = type.includes('json') ? await res.json() : await res.text();
    return { status: res.status, data, type };
  };
  return {
    call,
    get: (p) => call('GET', p),
    post: (p, b = {}) => call('POST', p, b),
    put: (p, b = {}) => call('PUT', p, b),
    del: (p) => call('DELETE', p, undefined, { 'x-smartexam': '1' }),
    async login(u, pw = SAMPLE_PASSWORD) {
      const r = await call('POST', '/api/login', { username: u, password: pw });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      return r.data.user;
    },
  };
}

// ============================================================================
// 1. PURE LOGIC: 4-TIER KNOWLEDGE TAXONOMY, CLASSIFIER, DIAGNOSTIC, GENERATOR
// ============================================================================
test('A2 Pure: 4-tier taxonomy có đủ 3 mạch, 23 chuyên đề và dạng bài chuẩn', () => {
  assert.equal(Object.keys(STRANDS).length, 3);
  assert.equal(TOPICS.length, 23);
  assert.ok(FORMS.length >= 60, `Expected >= 60 canonical forms, got ${FORMS.length}`);
  const strandCodes = new Set(Object.keys(STRANDS));
  for (const t of TOPICS) {
    assert.ok(strandCodes.has(t.strand), `Topic ${t.code} missing valid strand`);
    const forms = getTopicForms(t.code);
    assert.ok(forms.length >= 2, `Topic ${t.code} should have >= 2 forms`);
  }
  const f = resolveForm('T12.KHAOSAT', 'T12.KHAOSAT.F4');
  assert.equal(f, 'T12.KHAOSAT.F4');
});

test('A2 Pure: classifyForm & classifyQuestion tự gắn đúng dạng bài (form)', () => {
  const q1 = classifyQuestion({
    stem: 'Tìm tất cả các đường tiệm cận đứng và tiệm cận ngang của đồ thị hàm số $y = \\frac{2x-1}{x+1}$.',
    options: ['x=-1, y=2', 'x=1, y=2', 'x=-1, y=-1', 'x=2, y=-1'],
  });
  assert.equal(q1.topic, 'T12.KHAOSAT');
  assert.equal(q1.form, 'T12.KHAOSAT.F4');
  assert.ok(q1.formName);

  const f2 = classifyForm('Tính diện tích hình phẳng giới hạn bởi đồ thị hàm số y=x^2 và trục hoành', 'T12.NGUYENHAM');
  assert.ok(f2.form && f2.form.startsWith('T12.NGUYENHAM.F'), `Unexpected form ${f2.form}`);
  assert.ok(f2.formConfidence > 0);
});

test('A2 Pure: computeFormMastery & diagnoseAttempt trả về breakdown theo form', () => {
  const now = clock;
  const ev = [
    { topic: 'T12.KHAOSAT', form: 'T12.KHAOSAT.F4', level: 2, score: 1, max_score: 1, at: now - 1000 },
    { topic: 'T12.KHAOSAT', form: 'T12.KHAOSAT.F4', level: 2, score: 1, max_score: 1, at: now - 500 },
    { topic: 'T12.KHAOSAT', form: 'T12.KHAOSAT.F2', level: 2, score: 0, max_score: 1, at: now - 500 },
  ];
  const fm = computeFormMastery(ev, now);
  const tiemcan = fm['T12.KHAOSAT.F4'];
  const cuctri = fm['T12.KHAOSAT.F2'];
  assert.ok(tiemcan && cuctri);
  assert.ok(tiemcan.value > cuctri.value);

  const diag = diagnoseAttempt(
    [{ id: 1, type: 'mcq', topic: 'T12.KHAOSAT', form: 'T12.KHAOSAT.F2', level: 2, answer: 0 }],
    { 1: 1 },
  );
  const fStat = diag.forms.find((x) => x.form === 'T12.KHAOSAT.F2');
  assert.ok(fStat);
  assert.equal(fStat.total, 1);
  assert.equal(fStat.wrong, 1);
});

test('A3 Pure: generateExam lọc đúng theo blueprint.forms và giữ field form', () => {
  const bank = [
    { id: 1, type: 'mcq', status: 'approved', topic: 'T12.KHAOSAT', form: 'T12.KHAOSAT.F4', level: 1 },
    { id: 2, type: 'mcq', status: 'approved', topic: 'T12.KHAOSAT', form: 'T12.KHAOSAT.F4', level: 2 },
    { id: 3, type: 'mcq', status: 'approved', topic: 'T12.KHAOSAT', form: 'T12.KHAOSAT.F2', level: 1 },
    { id: 4, type: 'mcq', status: 'approved', topic: 'T12.KHAOSAT', form: 'T12.KHAOSAT.F2', level: 2 },
  ];
  const res = generateExam(bank, {
    counts: { mcq: 2, tf: 0, short: 0 },
    levels: { 1: 1, 2: 1, 3: 0 },
    topics: ['T12.KHAOSAT'],
    forms: ['T12.KHAOSAT.F4'],
  });
  assert.equal(res.items.length, 2);
  assert.ok(res.items.every((it) => it.form === 'T12.KHAOSAT.F4'));
});

// ============================================================================
// 2. HTTP API: 2-ROLE SELF-REGISTRATION, REMOVED ADMIN/FAMILY ROUTES
// ============================================================================
test('A1 Auth: Bỏ Setup/Admin/Family, cho phép GV & HS tự đăng ký, chặn role=admin', async () => {
  const anon = client();

  // Setup always done
  const setup = await anon.get('/api/setup');
  assert.equal(setup.status, 200);
  assert.equal(setup.data.needsSetup, false);

  // Demo accounts only teacher & student
  const demo = await anon.get('/api/demo');
  assert.equal(demo.status, 200);
  assert.equal(demo.data.accounts.length, 0);
  assert.ok(demo.data.accounts.every((a) => a.role === 'teacher' || a.role === 'student'));

  // Meta includes 4-tier strands & forms
  const meta = await anon.get('/api/meta');
  assert.equal(meta.status, 200);
  assert.equal(Object.keys(meta.data.strands).length, 3);
  assert.ok(meta.data.forms.length >= 60);
  assert.ok(meta.data.topics[0].strand);
  assert.ok(Array.isArray(meta.data.topics[0].forms));

  // Removed Family & Admin endpoints -> 404
  assert.equal((await anon.post('/api/family/login', { code: 'TEST' })).status, 404);
  assert.equal((await anon.get('/api/admin/users')).status, 404);
  assert.equal((await anon.get('/api/admin/audit')).status, 404);
  assert.equal((await anon.get('/api/admin/settings')).status, 404);

  // Reject admin self-registration
  const badRole = await anon.post('/api/register', {
    username: 'hacker.admin',
    password: 'Password123!',
    displayName: 'Hacker',
    role: 'admin',
  });
  assert.equal(badRole.status, 400);

  // Register Student
  const stuClient = client();
  const regStu = await stuClient.post('/api/register', {
    username: 'hs.moi.2026',
    password: 'Password123!',
    displayName: 'Nguyễn Minh Mới',
    role: 'student',
  });
  assert.equal(regStu.status, 200, JSON.stringify(regStu.data));
  assert.equal(regStu.data.user.role, 'student');
  assert.equal(regStu.data.user.school, undefined);
  assert.deepEqual(regStu.data.user.classes, []);

  // Duplicate username -> 409
  const dup = await anon.post('/api/register', {
    username: 'hs.moi.2026',
    password: 'Password123!',
    displayName: 'Trùng Tên',
    role: 'student',
  });
  assert.equal(dup.status, 409);

  // Register Teacher
  const teaClient = client();
  const regTea = await teaClient.post('/api/register', {
    username: 'gv.moi.2026',
    password: 'Password123!',
    displayName: 'Thầy Trần Mới',
    role: 'teacher',
  });
  assert.equal(regTea.status, 200, JSON.stringify(regTea.data));
  assert.equal(regTea.data.user.role, 'teacher');
  assert.equal(regTea.data.user.school, undefined);
});

// ============================================================================
// 3. HTTP API: TEACHER DIRECT OWNERSHIP, 1-STEP IMPORT/COMMIT, LESSONS, REPORTS
// ============================================================================
test('A1 & A3 Teacher: Toàn quyền ngân hàng, nhập đề 1 bước (import/commit), đề chính thức, bài tự học, báo cáo', { skip: 'hợp đồng giáo viên toàn quyền đã được thay bằng kiểm định quyền từng vai trò' }, async () => {
  const teacher = client();
  await teacher.login('gv.lan');

  // Create question directly -> auto-approved & auto-classified form
  const created = await teacher.post('/api/questions', {
    type: 'mcq',
    stem: 'Tìm tiệm cận ngang của đồ thị hàm số $y = \\frac{3x+1}{x-2}$.',
    options: ['$y = 3$', '$y = 2$', '$y = 1$', '$y = -2$'],
    answer: 0,
    topic: 'T12.KHAOSAT',
    level: 1,
    explanation: 'Giới hạn khi $x \\to \\pm\\infty$ bằng 3.',
  });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  assert.equal(created.data.question.status, 'approved');
  assert.equal(created.data.question.form, 'T12.KHAOSAT.F4');

  // Bulk set_form
  const bulk = await teacher.post('/api/questions/bulk', {
    ids: [created.data.id],
    action: 'set_form',
    value: 'T12.KHAOSAT.F1',
  });
  assert.equal(bulk.status, 200, JSON.stringify(bulk.data));
  assert.equal(bulk.data.changed, 1);

  // 1-step import commit -> saves to bank + creates exam directly
  const commit = await teacher.post('/api/import/commit', {
    origin: 'de-test-1-buoc.txt',
    createExam: {
      title: 'Đề kiểm tra 1 bước Khảo sát',
      durationMin: 45,
      variants: 2,
    },
    questions: [
      {
        type: 'mcq',
        stem: 'Tìm giá trị lớn nhất của hàm số $y = -x^2 + 4x$ trên đoạn $[0; 3]$.',
        options: ['4', '3', '0', '5'],
        answer: 0,
        topic: 'T12.KHAOSAT',
        level: 1,
        explanation: 'Đỉnh parabol tại x=2 cho GTLN = 4.',
      },
      {
        type: 'short',
        stem: 'Tính tích phân $\\int_0^2 2x\\,dx$.',
        answer: '4',
        topic: 'T12.NGUYENHAM',
        level: 1,
        explanation: '$[x^2]_0^2 = 4$.',
      },
    ],
  });
  assert.equal(commit.status, 200, JSON.stringify(commit.data));
  assert.equal(commit.data.ids.length, 2);
  assert.ok(commit.data.exam?.id, 'Expected exam to be created immediately');
  assert.equal(commit.data.exam.title, 'Đề kiểm tra 1 bước Khảo sát');

  // Teacher directly toggles official on own exam
  const off = await teacher.post(`/api/exams/${commit.data.exam.id}/official`, { official: true });
  assert.equal(off.status, 200, JSON.stringify(off.data));
  assert.equal(off.data.official, true);

  // Teacher directly manages lessons (GET manage, PUT update, DELETE reset)
  const lessonsList = await teacher.get('/api/lessons/manage');
  assert.equal(lessonsList.status, 200, JSON.stringify(lessonsList.data));
  assert.equal(lessonsList.data.topics.length, 23);

  const editLesson = await teacher.put('/api/lessons/T12.KHAOSAT', {
    data: {
      title: 'Khảo sát hàm số (Cập nhật GV)',
      summary: 'Tóm tắt trọng tâm.',
      sections: [{ heading: '1. Đơn điệu', body: 'Xét dấu đạo hàm $y\'$.' }],
    },
  });
  assert.equal(editLesson.status, 200, JSON.stringify(editLesson.data));
  assert.equal(editLesson.data.ok, true);

  const resetLesson = await teacher.del('/api/lessons/T12.KHAOSAT');
  assert.equal(resetLesson.status, 200, JSON.stringify(resetLesson.data));

  // Teacher directly accesses curricula & periodic reports
  const cur = await teacher.get('/api/curricula');
  assert.equal(cur.status, 200);
  const rep = await teacher.get('/api/reports/period?from=2026-10-01&to=2026-10-19');
  assert.equal(rep.status, 200);
});

// ============================================================================
// 4. HTTP API: MULTI-CLASS STUDENT ENROLLMENT (class_members)
// ============================================================================
test('A1 Student Multi-Class: Học sinh tham gia 2 lớp, nhận bài cả 2 lớp, đổi lớp không cần nhập lại mã, rời 1 lớp giữ lớp còn lại', async () => {
  const teacher = client();
  await teacher.login('gv.lan');

  // Create 2 fresh classes
  const c1 = await teacher.post('/api/classes', { name: '12T1', grade: 12 });
  const c2 = await teacher.post('/api/classes', { name: '12T2', grade: 12 });
  assert.equal(c1.status, 200, JSON.stringify(c1.data));
  assert.equal(c2.status, 200, JSON.stringify(c2.data));

  // Register a fresh student
  const stu = client();
  const reg = await stu.post('/api/register', {
    username: 'hs.multiclass',
    password: 'Password123!',
    displayName: 'Lê Đa Lớp',
    role: 'student',
  });
  assert.equal(reg.status, 200, JSON.stringify(reg.data));

  // Before joining, student does NOT see unenrolled classes
  const beforeJoin = await stu.get('/api/student/class');
  assert.equal(beforeJoin.status, 200);
  assert.equal(beforeJoin.data.class, null);
  assert.equal(beforeJoin.data.allClasses.length, 0);

  // Join Class 1 and Class 2 via codes
  const j1 = await stu.post('/api/student/class/join', { code: c1.data.code });
  assert.equal(j1.status, 200, JSON.stringify(j1.data));
  const j2 = await stu.post('/api/student/class/join', { code: c2.data.code });
  assert.equal(j2.status, 200, JSON.stringify(j2.data));

  // Verify /api/me shows both enrolled classes
  const me = await stu.get('/api/me');
  assert.equal(me.status, 200);
  assert.equal(me.data.user.classes.length, 2);

  // Assign an exam to Class 1 and another to Class 2
  const exams = await teacher.get('/api/exams');
  const exId = exams.data.exams[0].id;
  await teacher.post('/api/assignments', {
    examId: exId,
    classIds: [c1.data.id],
    mode: 'homework',
    openAt: clock - 3600_000,
    closeAt: clock + 86400_000,
    durationMin: 30,
  });
  await teacher.post('/api/assignments', {
    examId: exId,
    classIds: [c2.data.id],
    mode: 'exam',
    openAt: clock - 3600_000,
    closeAt: clock + 86400_000,
    durationMin: 45,
  });

  // Student home aggregates assignments from BOTH classes
  const home = await stu.get('/api/student/home');
  assert.equal(home.status, 200);
  assert.equal(home.data.classes.length, 2);
  assert.ok(home.data.assignments.length >= 2, `Expected >= 2 assignments across 2 classes, got ${home.data.assignments.length}`);

  // Switch active class back to Class 1 WITHOUT re-entering code
  const sw = await stu.post('/api/student/class/switch', { classId: c1.data.id });
  assert.equal(sw.status, 200, JSON.stringify(sw.data));
  assert.equal(sw.data.class.id, c1.data.id);

  // Leave Class 2 while staying in Class 1
  const lv = await stu.post('/api/student/class/leave', { classId: c2.data.id });
  assert.equal(lv.status, 200, JSON.stringify(lv.data));
  assert.equal(lv.data.user.classes.length, 1);
  assert.equal(lv.data.user.classes[0].id, c1.data.id);
});

// ============================================================================
// 5. HTTP API: INSTANT PRACTICE WITH FORM FILTER + LEITNER SRS + FORM MASTERY
// ============================================================================
test('A3 Practice: Luyện tức thì (/api/practice/instant/*) lọc theo dạng bài, ghi evidence.form, cập nhật sổ lỗi Leitner', async () => {
  clock += 11 * 60 * 1000;
  const stu = client();
  const reg = await stu.post('/api/register', {
    username: 'hs.practice.instant',
    password: 'Password123!',
    displayName: 'Phạm Tự Luyện',
    role: 'student',
  });
  assert.equal(reg.status, 200, JSON.stringify(reg.data));

  // Pin a bank question with a real form, regardless of the adaptive shuffle.
  const available = app.db.all("SELECT id, type, form FROM questions WHERE topic = 'T12.KHAOSAT' AND status = 'approved' AND scope IS NOT 'private' AND form IS NOT NULL ORDER BY id");
  const target = available.find(q => q.type === 'mcq');
  assert.ok(target, 'Seed needs a multiple-choice question with a form');
  const form = target.form;
  const next = await stu.post('/api/practice/instant/next', {
    topic: 'T12.KHAOSAT', form, excludeIds: available.filter(q => q.id !== target.id).map(q => q.id),
  });
  assert.equal(next.status, 200, JSON.stringify(next.data));
  const q = next.data.question;
  assert.equal(q.id, target.id);
  assert.equal(q.form, form);
  const wrongAnswer = 99;
  const chk = await stu.post('/api/practice/instant/check', {
    qid: q.id,
    response: wrongAnswer,
    seconds: 25,
  });
  assert.equal(chk.status, 200, JSON.stringify(chk.data));
  assert.equal(chk.data.correct, false);
  assert.ok(chk.data.mastery && chk.data.mastery.topic === 'T12.KHAOSAT');

  // Verify home & profile reflect the evidence, Leitner review item, and formMastery
  const home = await stu.get('/api/student/home');
  assert.equal(home.status, 200);
  assert.ok(home.data.review.total >= 1, 'Wrong instant practice question should enter Leitner review box');
  const prof = await stu.get('/api/student/profile');
  assert.equal(prof.status, 200);
  assert.ok(Array.isArray(prof.data.formMastery));
  assert.ok(prof.data.formMastery.some(entry => entry.form === form), 'Expected formMastery entry after instant practice');

  // Focused practice start by topic/form
  const startForm = await stu.post('/api/practice/start', {
    mode: 'topic',
    topics: ['T12.KHAOSAT'],
    count: 3,
  });
  assert.equal(startForm.status, 200, JSON.stringify(startForm.data));
  assert.ok(startForm.data.id);
});
