import { tabTo } from './helpers/keyboard.mjs';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { chromium } from 'playwright';
import { createApp, SAVE_GRACE_MS } from '../server/app.mjs';
import { seedSample, SAMPLE_PASSWORD } from '../server/seed.mjs';

let clock = Date.now();
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'smartexam-offline-'));
const config = { dbFile: path.join(temp, 'test.db'), distDir: path.resolve('dist'), clock: () => clock };
let app = createApp(config);
seedSample(app);
const server = http.createServer((req, res) => app.handle(req, res));
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  browser = await chromium.launch();
  const teacher = await browser.newContext();
  const student = await browser.newContext({ viewport: { width: 390, height: 844 } });
  async function post(context, url, data) {
    const res = await context.request.post(base + url, { data });
    assert.equal(res.status(), 200, await res.text());
    return res.json();
  }
  await post(teacher, '/api/login', { username: 'gv.lan', password: SAMPLE_PASSWORD });
  await post(student, '/api/login', { username: 'hs.an.nm', password: SAMPLE_PASSWORD });
  const classroom = app.db.get("SELECT class_id FROM users WHERE username = 'hs.an.nm'").class_id;
  const q = app.db.get("SELECT id FROM questions WHERE type = 'mcq' AND status = 'approved' AND scope IS NOT 'private'");
  const exam = await post(teacher, '/api/exams', { title: 'Kiểm tra đồng bộ', items: [{ qid: q.id }], durationMin: 5, variants: 1 });

  async function assign(settings = {}) {
    const { ids } = await post(teacher, '/api/assignments', {
      examId: exam.id, classId: classroom, mode: 'exam', openAt: clock - 1, closeAt: clock + 300000, ...settings,
    });
    return ids[0];
  }

  async function start() {
    const assignmentId = await assign();
    return { ...await post(student, '/api/attempts/start', { assignmentId }), assignmentId };
  }
  const page = await student.newPage();
  const option = page.getByRole('group', { name: 'Các phương án trả lời' }).locator('.q-opt-main').first();
  const attempt = await start();
  const syncPath = new RegExp('/api/attempts/' + attempt.id + '/(save|submit)$');
  await page.goto(base + '/#/thi/' + attempt.id);
  await option.waitFor();
  const firstFailure = page.waitForEvent('requestfailed', {
    predicate: request => syncPath.test(request.url()),
  });
  await page.route(syncPath, route => route.abort('internetdisconnected'));
  await tabTo(page, option);
  await page.keyboard.press('Space');
  await firstFailure;
  assert.equal(await option.getAttribute('aria-pressed'), 'true');
  assert.equal(app.db.get('SELECT version FROM attempts WHERE id = ?', attempt.id).version, 0);
  clock = attempt.deadlineAt + SAVE_GRACE_MS + 1000;
  const report = await teacher.request.get(base + '/api/assignments/' + attempt.assignmentId + '/report');
  assert.equal(report.status(), 200);
  assert.equal(app.db.get('SELECT status FROM attempts WHERE id = ?', attempt.id).status, 'auto_submitted');
  await app.importJobs.close();
  app.db.close();
  app = createApp(config);
  await page.unroute(syncPath);
  await page.reload();
  await page.getByText('Đã gửi bản đồng bộ muộn để giáo viên xem xét.', { exact: true }).waitFor();
  const pending = app.db.get('SELECT late_json, version FROM attempts WHERE id = ?', attempt.id);
  assert.deepEqual(pending.late.responses, { [q.id]: 0 });
  assert.equal(pending.version, 0);
  await post(teacher, '/api/attempts/' + attempt.id + '/accept-late', {});
  assert.equal(app.db.get('SELECT late_json FROM attempts WHERE id = ?', attempt.id).late.accepted, true);
  const beforeDeadline = await start();
  const submitPath = '/api/attempts/' + beforeDeadline.id + '/submit';
  await page.goto(base + '/#/thi/' + beforeDeadline.id);
  await option.waitFor();
  await page.route('**' + submitPath, route => route.abort('internetdisconnected'));
  const failedSubmit = page.waitForEvent('requestfailed', {
    predicate: request => request.url().endsWith(submitPath),
  });
  await tabTo(page, option);
  await page.keyboard.press('Space');
  await tabTo(page, page.getByRole('button', { name: 'Nộp bài', exact: true }).first());
  await page.keyboard.press('Enter');
  await tabTo(page, page.getByRole('button', { name: 'Xác nhận nộp bài', exact: true }));
  await page.keyboard.press('Enter');
  await failedSubmit;
  assert.equal(app.db.get('SELECT status FROM attempts WHERE id = ?', beforeDeadline.id).status, 'in_progress');
  await page.unroute('**' + submitPath);
  const submitted = page.waitForResponse(response => response.url().endsWith(submitPath) && response.ok());
  await page.reload();
  await submitted;
  assert.deepEqual(app.db.get('SELECT status, responses_json FROM attempts WHERE id = ?', beforeDeadline.id), {
    status: 'submitted', responses: { [q.id]: 0 },
  });
  console.log('Student mobile offline recovery after reload and restart: PASS');

  const linkedId = await assign();
  const { distributionToken } = await post(teacher, '/api/assignments/' + linkedId + '/distribution-link', {});
  const signedOut = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await signedOut.goto(base + '/#/vao-bai/' + distributionToken);
  await signedOut.getByLabel('Tên đăng nhập').fill('hs.an.nm');
  await signedOut.locator('#lg-password').fill(SAMPLE_PASSWORD);
  await tabTo(signedOut, signedOut.getByRole('button', { name: 'Đăng nhập', exact: true }));
  await signedOut.keyboard.press('Enter');
  await signedOut.getByRole('heading', { name: 'Vào bài được giao' }).waitFor();
  assert.equal(app.db.get('SELECT COUNT(*) n FROM attempts WHERE assignment_id = ?', linkedId).n, 0);
  await tabTo(signedOut, signedOut.getByRole('button', { name: 'Vào làm bài' }));
  await signedOut.keyboard.press('Enter');
  const answers = signedOut.getByRole('group', { name: 'Các phương án trả lời' });
  await answers.waitFor();
  assert.match(await answers.ariaSnapshot(), /Các phương án trả lời/);
  assert.match(await answers.ariaSnapshot(), /button "A(?: |")/);
  assert.equal(await signedOut.getByRole('main').count(), 1);
  assert.ok(await answers.locator('math').count() > 0, 'Math choices expose MathML');

  const linkedAttempt = app.db.get('SELECT id FROM attempts WHERE assignment_id = ?', linkedId);
  assert.ok(signedOut.url().endsWith('/#/thi/' + linkedAttempt.id));
  console.log('Student logged-out assignment link resumes after login: PASS');

  const multiId = await assign({ maxAttempts: 2, lifecycle: 'draft', title: 'Đề thử hai lượt' });
  await post(teacher, '/api/assignments/' + multiId + '/lifecycle', { action: 'publish' });
  const initial = await post(student, '/api/attempts/start', { assignmentId: multiId });
  await post(student, '/api/attempts/' + initial.id + '/submit', { responses: {}, version: 1 });
  await page.goto(base + '/#/lop/' + classroom + '/bai-giao');
  await page.getByRole('button', { name: 'Làm lượt 2/2', exact: true }).click();
  await option.waitFor();
  const retry = app.db.get('SELECT id FROM attempts WHERE assignment_id = ? AND attempt_no = 2', multiId);
  assert.ok(page.url().endsWith('/#/thi/' + retry.id));
  await app.importJobs.close();
  app.db.close();
  app = createApp(config);
  assert.equal(app.db.get('SELECT COUNT(*) n FROM attempts WHERE assignment_id = ?', multiId).n, 2);
  console.log('Published assignment supports explicit second attempt and database reopen: PASS');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  await app.importJobs.close();
  app.db.close();
  fs.rmSync(temp, { recursive: true, force: true });
}
