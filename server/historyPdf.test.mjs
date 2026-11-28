import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';
import { createApp } from './app.mjs';
import { hashPassword } from './security.mjs';

function startTestServer() {
  const app = createApp({ dbFile: ':memory:' });
  const server = http.createServer((req, res) => app.handle(req, res));
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ app, server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

async function login(baseUrl, username, password) {
  const res = await fetch(`${baseUrl}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(res.status, 200, `login failed for ${username}`);
  const cookie = res.headers.get('set-cookie');
  assert.ok(cookie, 'session cookie expected');
  return cookie.split(';')[0];
}

/** Extract all readable ASCII/UTF-8 text from raw PDF buffer including FlateDecode streams. */
function extractPdfInspectableText(buf) {
  const raw = buf.toString('latin1');
  let out = raw;
  const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let m;
  while ((m = re.exec(raw))) {
    const chunk = Buffer.from(m[1], 'latin1');
    try {
      const inflated = zlib.inflateSync(chunk);
      out += '\n' + inflated.toString('utf8');
    } catch {
      // Non-flate or image stream; skip
    }
  }
  return out;
}

function seedHistoryFixture(dbWrap) {
  const db = dbWrap.raw;
  const now = Date.now();
  const schoolId = db.prepare("INSERT INTO schools(name) VALUES ('THPT Kiểm thử')").run().lastInsertRowid;
  const passHash = hashPassword('MatKhau123!');

  const teacherId = db
    .prepare(
      "INSERT INTO users(school_id,role,username,display_name,pass_hash,created_at) VALUES (?,?,?,?,?,?)",
    )
    .run(schoolId, 'teacher', 'gv_hist', 'Cô Thảo', passHash, now).lastInsertRowid;

  const classId = db
    .prepare("INSERT INTO classes(school_id,name,grade,teacher_id,code) VALUES (?,?,?,?,?)")
    .run(schoolId, '12A1', 12, teacherId, '12A1-TEST').lastInsertRowid;

  const hs1 = db
    .prepare(
      "INSERT INTO users(school_id,role,username,display_name,pass_hash,class_id,created_at) VALUES (?,?,?,?,?,?,?)",
    )
    .run(schoolId, 'student', 'hs_hist_1', 'Nguyễn Minh Anh', passHash, classId, now).lastInsertRowid;

  const hs2 = db
    .prepare(
      "INSERT INTO users(school_id,role,username,display_name,pass_hash,class_id,created_at) VALUES (?,?,?,?,?,?,?)",
    )
    .run(schoolId, 'student', 'hs_hist_2', 'Trần Quốc Bảo', passHash, classId, now).lastInsertRowid;

  const hsEmpty = db
    .prepare(
      "INSERT INTO users(school_id,role,username,display_name,pass_hash,class_id,created_at) VALUES (?,?,?,?,?,?,?)",
    )
    .run(schoolId, 'student', 'hs_empty', 'Học sinh mới', passHash, classId, now).lastInsertRowid;

  const SECRET_EXPLANATION = 'SECRET_EXPLANATION_DO_NOT_LEAK_99123';
  const SECRET_SHORT_ANSWER = 'SECRET_SHORT_ANS_7741';

  const q1 = db
    .prepare(
      `INSERT INTO questions(school_id,type,stem,options_json,answer_json,explanation,topic,level,source,status,created_by,approved_by,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      schoolId,
      'mcq',
      'Tính đạo hàm của hàm số y = x^3 - 3x.',
      JSON.stringify(['3x^2 - 3', '3x^2 + 3', 'x^2 - 3', '3x - 3']),
      JSON.stringify(0),
      SECRET_EXPLANATION,
      '12-hamso',
      1,
      'teacher',
      'approved',
      teacherId,
      teacherId,
      now,
      now,
    ).lastInsertRowid;

  const q2 = db
    .prepare(
      `INSERT INTO questions(school_id,type,stem,options_json,answer_json,explanation,topic,level,source,status,created_by,approved_by,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      schoolId,
      'short',
      'Tìm giá trị nhỏ nhất của hàm số y = x^2 + 2x + 5.',
      JSON.stringify([]),
      JSON.stringify(SECRET_SHORT_ANSWER),
      SECRET_EXPLANATION,
      '12-hamso',
      2,
      'teacher',
      'approved',
      teacherId,
      teacherId,
      now,
      now,
    ).lastInsertRowid;

  const qSnap = {
    [Number(q1)]: {
      id: Number(q1),
      type: 'mcq',
      stem: 'Tính đạo hàm của hàm số y = x^3 - 3x.',
      options: ['3x^2 - 3', '3x^2 + 3', 'x^2 - 3', '3x - 3'],
      answer: 0,
      explanation: SECRET_EXPLANATION,
      topic: '12-hamso',
      level: 1,
    },
    [Number(q2)]: {
      id: Number(q2),
      type: 'short',
      stem: 'Tìm giá trị nhỏ nhất của hàm số y = x^2 + 2x + 5.',
      options: [],
      answer: SECRET_SHORT_ANSWER,
      explanation: SECRET_EXPLANATION,
      topic: '12-hamso',
      level: 2,
    },
  };

  const layout = [
    { no: 1, qid: Number(q1), type: 'mcq', perm: [0, 1, 2, 3] },
    { no: 2, qid: Number(q2), type: 'short', perm: null },
  ];

  const examId = db
    .prepare(
      `INSERT INTO exams(school_id,title,blueprint_json,items_json,duration_min,variants_json,snapshot_json,created_by,created_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      schoolId,
      'Đề kiểm tra Giữa kỳ I – Toán 12',
      JSON.stringify({ mcq: 1, tf: 0, short: 1 }),
      JSON.stringify([Number(q1), Number(q2)]),
      45,
      JSON.stringify([{ code: '101', layout }]),
      JSON.stringify(qSnap),
      teacherId,
      now,
    ).lastInsertRowid;

  // Released assignment (after_submit)
  const assignReleased = db
    .prepare(
      `INSERT INTO assignments(school_id,exam_id,class_id,mode,title,open_at,close_at,duration_min,show_result,created_by,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      schoolId,
      examId,
      classId,
      'exam',
      'Kiểm tra Giữa kỳ I (Đã công bố)',
      now - 86400000,
      now + 86400000,
      45,
      'after_submit',
      teacherId,
      now,
    ).lastInsertRowid;

  // Unreleased assignment (after_close with future close_at)
  const assignUnreleased = db
    .prepare(
      `INSERT INTO assignments(school_id,exam_id,class_id,mode,title,open_at,close_at,duration_min,show_result,created_by,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      schoolId,
      examId,
      classId,
      'exam',
      'Kiểm tra Học kỳ I (Chưa công bố)',
      now - 3600000,
      now + 7 * 86400000,
      60,
      'after_close',
      teacherId,
      now,
    ).lastInsertRowid;

  const baseResult = JSON.stringify({
    score10: 8.5,
    points: 8.5,
    max: 10,
    byPart: {
      I: { points: 5, max: 5 },
      II: { points: 0, max: 0 },
      III: { points: 3.5, max: 5 },
    },
    items: [
      { qid: Number(q1), grade: { correct: true, score: 1 }, correctAnswer: 0, explanation: SECRET_EXPLANATION },
      { qid: Number(q2), grade: { correct: false, score: 0 }, correctAnswer: SECRET_SHORT_ANSWER, explanation: SECRET_EXPLANATION },
    ],
  });

  // Insert 18 attempts for hs1 across all categories + legacy + unreleased
  const insertAtt = db.prepare(
    `INSERT INTO attempts(school_id,assignment_id,exam_id,mode,student_id,kind,title,layout_json,snapshot_json,started_at,submitted_at,responses_json,times_json,status,score10,points,max_points,result_json)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  );

  // 1. Released class assignment
  const attReleasedId = Number(
    insertAtt.run(
      schoolId,
      assignReleased,
      examId,
      null,
      hs1,
      'assignment',
      'Kiểm tra Giữa kỳ I (Đã công bố)',
      JSON.stringify(layout),
      JSON.stringify(qSnap),
      now - 2 * 3600000,
      now - 1 * 3600000 - 15 * 60000,
      JSON.stringify({ [q1]: 0 }),
      JSON.stringify({ [q1]: 600, [q2]: 900 }),
      'submitted',
      8.5,
      8.5,
      10,
      baseResult,
    ).lastInsertRowid,
  );

  // 2. Unreleased class assignment (must block PDF & hide score)
  const attUnreleasedId = Number(
    insertAtt.run(
      schoolId,
      assignUnreleased,
      examId,
      null,
      hs1,
      'assignment',
      'Kiểm tra Học kỳ I (Chưa công bố)',
      JSON.stringify(layout),
      JSON.stringify(qSnap),
      now - 50 * 60000,
      now - 10 * 60000,
      JSON.stringify({ [q1]: 0 }),
      JSON.stringify({}),
      'submitted',
      9.5,
      9.5,
      10,
      baseResult,
    ).lastInsertRowid,
  );

  // 3. Practice mock exam (exam_id set)
  const attMockId = Number(
    insertAtt.run(
      schoolId,
      null,
      examId,
      'mock',
      hs1,
      'practice',
      'Đề thi thử THPT Quốc gia số 01',
      JSON.stringify(layout),
      JSON.stringify(qSnap),
      now - 3 * 86400000 - 40 * 60000,
      now - 3 * 86400000,
      JSON.stringify({ [q1]: 0 }),
      JSON.stringify({}),
      'submitted',
      9.25,
      9.25,
      10,
      baseResult,
    ).lastInsertRowid,
  );

  // 4. Legacy attempt from removed Speed Drill feature -> 'other' (visible in 'all')
  insertAtt.run(
    schoolId,
    null,
    null,
    'speed_drill',
    hs1,
    'practice',
    'Phản xạ tốc độ - Đạo hàm',
    JSON.stringify(layout),
    JSON.stringify(qSnap),
    now - 40 * 86400000 - 10 * 60000,
    now - 40 * 86400000,
    JSON.stringify({}),
    JSON.stringify({}),
    'submitted',
    6.0,
    6.0,
    10,
    baseResult,
  );

  // 5..18. 14 Chuyên đề attempts to trigger pagination (total = 18 -> 2 pages at pageSize=15)
  for (let i = 1; i <= 14; i++) {
    insertAtt.run(
      schoolId,
      null,
      null,
      'topic',
      hs1,
      'practice',
      `Chuyên đề Hàm số buổi ${i}`,
      JSON.stringify(layout),
      JSON.stringify(qSnap),
      now - (i + 1) * 86400000 - 20 * 60000,
      now - (i + 1) * 86400000,
      JSON.stringify({}),
      JSON.stringify({}),
      'submitted',
      Math.round((5 + (i % 5) * 0.75) * 100) / 100,
      7,
      10,
      baseResult,
    );
  }

  // In-progress attempt (must NOT appear in completed history or allow PDF)
  const attInProgressId = Number(
    insertAtt.run(
      schoolId,
      null,
      examId,
      'mock',
      hs1,
      'practice',
      'Bài đang làm dở',
      JSON.stringify(layout),
      JSON.stringify(qSnap),
      now - 5 * 60000,
      null,
      JSON.stringify({}),
      JSON.stringify({}),
      'in_progress',
      null,
      null,
      null,
      null,
    ).lastInsertRowid,
  );

  // Appeal on attReleasedId
  db.prepare(
    `INSERT INTO score_appeals(school_id,attempt_id,student_id,qid,reason,status,created_at) VALUES (?,?,?,?,?,?,?)`,
  ).run(schoolId, attReleasedId, hs1, q2, 'Em xin xem lại đáp án câu trả lời ngắn.', 'open', now);

  return {
    attReleasedId,
    attUnreleasedId,
    attMockId,
    attInProgressId,
    SECRET_EXPLANATION,
    SECRET_SHORT_ANSWER,
    hs1,
    hs2,
    hsEmpty,
  };
}

test('PA03 History API filtering, search, null-safe sort, pagination & empty state', async () => {
  const { app, server, baseUrl } = await startTestServer();
  try {
    const fx = seedHistoryFixture(app.db);
    const cookie1 = await login(baseUrl, 'hs_hist_1', 'MatKhau123!');
    const cookieEmpty = await login(baseUrl, 'hs_empty', 'MatKhau123!');

    // 1. Default page 1 (pageSize=15) of 18 completed attempts
    const r1 = await fetch(`${baseUrl}/api/student/history?page=1&pageSize=15`, {
      headers: { Cookie: cookie1 },
    });
    assert.equal(r1.status, 200);
    const d1 = await r1.json();
    assert.equal(d1.totalAll, 18);
    assert.equal(d1.total, 18);
    assert.equal(d1.items.length, 15);
    assert.equal(d1.totalPages, 2);
    assert.equal(d1.fromIndex, 1);
    assert.equal(d1.toIndex, 15);
    assert.equal(d1.appealsOpen, 1);
    assert.deepEqual(d1.counts, { all: 18, topic: 14, exam: 1, class: 2 });

    // Unreleased assignment must hide score & disallow PDF
    const unreleasedItem = d1.items.find((x) => x.id === fx.attUnreleasedId);
    assert.ok(unreleasedItem);
    assert.equal(unreleasedItem.scoreState, 'unreleased');
    assert.equal(unreleasedItem.score10, null);
    assert.equal(unreleasedItem.canDownloadPdf, false);

    // Released assignment must show score & allow PDF
    const releasedItem = d1.items.find((x) => x.id === fx.attReleasedId);
    assert.ok(releasedItem);
    assert.equal(releasedItem.scoreState, 'published');
    assert.equal(releasedItem.score10, 8.5);
    assert.equal(releasedItem.canDownloadPdf, true);
    assert.equal(releasedItem.className, '12A1');

    // 2. Page 2 returns remaining 3 items
    const r2 = await fetch(`${baseUrl}/api/student/history?page=2&pageSize=15`, {
      headers: { Cookie: cookie1 },
    });
    const d2 = await r2.json();
    assert.equal(d2.page, 2);
    assert.equal(d2.items.length, 3);
    assert.equal(d2.fromIndex, 16);
    assert.equal(d2.toIndex, 18);

    // 3. Category filter: 'class' returns exactly 2 class assignments
    const rClass = await fetch(`${baseUrl}/api/student/history?category=class`, {
      headers: { Cookie: cookie1 },
    });
    const dClass = await rClass.json();
    assert.equal(dClass.total, 2);
    assert.ok(dClass.items.every((x) => x.category === 'class'));

    // 4. Accent-insensitive Vietnamese search
    const rSearch = await fetch(`${baseUrl}/api/student/history?q=${encodeURIComponent('giua ky 12a1')}`, {
      headers: { Cookie: cookie1 },
    });
    const dSearch = await rSearch.json();
    assert.equal(dSearch.total, 1);
    assert.equal(dSearch.items[0].id, fx.attReleasedId);

    // 5. Sort by score_asc places unreleased (null) LAST, never treated as 0
    const rAsc = await fetch(`${baseUrl}/api/student/history?sort=score_asc&page=1&pageSize=20`, {
      headers: { Cookie: cookie1 },
    });
    const dAsc = await rAsc.json();
    assert.equal(dAsc.items[dAsc.items.length - 1].id, fx.attUnreleasedId);
    assert.equal(dAsc.items[0].scoreState, 'published');

    // 6. Empty new student
    const rEmpty = await fetch(`${baseUrl}/api/student/history`, {
      headers: { Cookie: cookieEmpty },
    });
    const dEmpty = await rEmpty.json();
    assert.equal(dEmpty.totalAll, 0);
    assert.equal(dEmpty.items.length, 0);
  } finally {
    server.close();
  }
});

test('PA03 Direct Clean A4 PDF endpoint enforces strict authorization and never leaks answer keys or solutions', async () => {
  const { app, server, baseUrl } = await startTestServer();
  try {
    const fx = seedHistoryFixture(app.db);
    const cookie1 = await login(baseUrl, 'hs_hist_1', 'MatKhau123!');
    const cookie2 = await login(baseUrl, 'hs_hist_2', 'MatKhau123!');

    // 1. Practice mock attempt -> 200 valid PDF with ZERO leaked answers/explanations
    const resMock = await fetch(`${baseUrl}/api/attempts/${fx.attMockId}/pdf`, {
      headers: { Cookie: cookie1 },
    });
    assert.equal(resMock.status, 200);
    assert.equal(resMock.headers.get('content-type'), 'application/pdf');
    assert.match(resMock.headers.get('content-disposition') || '', /attachment;.*\.pdf/);
    const mockBuf = Buffer.from(await resMock.arrayBuffer());
    assert.equal(mockBuf.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.ok(mockBuf.length > 1000, 'PDF should have real content');

    const inspected = extractPdfInspectableText(mockBuf);
    assert.equal(inspected.includes('BẢNG ĐÁP ÁN'), false, 'Student PDF must never contain Official Answer Key');
    assert.equal(inspected.includes(fx.SECRET_EXPLANATION), false, 'Student PDF must never leak question explanations');
    assert.equal(inspected.includes(fx.SECRET_SHORT_ANSWER), false, 'Student PDF must never leak short answers');

    // 2. Released class assignment -> 200 valid clean PDF
    const resRel = await fetch(`${baseUrl}/api/attempts/${fx.attReleasedId}/pdf`, {
      headers: { Cookie: cookie1 },
    });
    assert.equal(resRel.status, 200);
    const relBuf = Buffer.from(await resRel.arrayBuffer());
    assert.equal(relBuf.subarray(0, 5).toString('ascii'), '%PDF-');
    const relInspected = extractPdfInspectableText(relBuf);
    assert.equal(relInspected.includes(fx.SECRET_EXPLANATION), false);
    assert.equal(relInspected.includes(fx.SECRET_SHORT_ANSWER), false);

    // 3. Unreleased class assignment -> 403 Forbidden
    const resUnrel = await fetch(`${baseUrl}/api/attempts/${fx.attUnreleasedId}/pdf`, {
      headers: { Cookie: cookie1 },
    });
    assert.equal(resUnrel.status, 403);

    // 4. Cross-student attempt -> 404 Not Found
    const resOther = await fetch(`${baseUrl}/api/attempts/${fx.attMockId}/pdf`, {
      headers: { Cookie: cookie2 },
    });
    assert.equal(resOther.status, 404);

    // 5. In-progress attempt -> 403 Forbidden
    const resInProg = await fetch(`${baseUrl}/api/attempts/${fx.attInProgressId}/pdf`, {
      headers: { Cookie: cookie1 },
    });
    assert.equal(resInProg.status, 403);

    // 6. Enriched Result Detail endpoint includes PA03 fields
    const resDetail = await fetch(`${baseUrl}/api/attempts/${fx.attReleasedId}/result`, {
      headers: { Cookie: cookie1 },
    });
    assert.equal(resDetail.status, 200);
    const detail = await resDetail.json();
    assert.equal(detail.category, 'class');
    assert.equal(detail.categoryLabel, 'Bài trên lớp');
    assert.equal(detail.className, '12A1');
    assert.equal(detail.canDownloadPdf, true);
    assert.equal(detail.canAppeal, true);
    assert.equal(detail.appeals.length, 1);
  } finally {
    server.close();
  }
});
