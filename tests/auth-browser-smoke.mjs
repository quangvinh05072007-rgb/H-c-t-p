import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';
import { createApp } from '../server/app.mjs';
import { seedSample } from '../server/seed.mjs';

const app = createApp({ dbFile: ':memory:', distDir: path.resolve('dist') });
seedSample(app);
const backend = http.createServer(app.handle);
await new Promise(r => backend.listen(0, '127.0.0.1', r));
const proxy = http.createServer((req, res) => {
  const upstream = http.request({ hostname: '127.0.0.1', port: backend.address().port, path: req.url,
    method: req.method, headers: { ...req.headers, host: 'internal.smartexam:4700' } }, reply => {
    res.writeHead(reply.statusCode, reply.headers); reply.pipe(res);
  });
  upstream.on('error', () => { res.writeHead(502); res.end('Upstream unavailable'); });
  req.pipe(upstream);
});
await new Promise(r => proxy.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${proxy.address().port}`;
let browser;
try {
  browser = await chromium.launch({ headless: true });
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const context = await browser.newContext({ viewport: { width, height } });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', err => errors.push(err.message));
      await page.goto(base);
      await page.getByRole('tab', { name: 'Đăng ký tài khoản', exact: true }).click();
      await page.getByLabel('Bạn là', { exact: true }).selectOption('teacher');
      assert.equal(await page.getByText(/Mã mời Giáo viên/).count(), 0);
      await page.getByLabel('Họ và tên', { exact: true }).fill('Giáo viên kiểm thử');
      const username = `gv.browser.${width}`;
      await page.getByLabel('Tên đăng nhập', { exact: true }).fill(username);
      await page.getByLabel('Mật khẩu (tối thiểu 8 ký tự)', { exact: true }).fill('TeacherBrowser123');
      await page.getByRole('button', { name: 'Tạo tài khoản Giáo viên', exact: true }).click();
      await page.getByRole('heading', { name: /Chào buổi.*Giáo viên kiểm thử/ }).waitFor();
      await page.reload();
      await page.getByRole('heading', { name: /Chào buổi.*Giáo viên kiểm thử/ }).waitFor();
      assert.equal((await context.request.get(base + '/api/me')).status(), 200);
      assert.equal((await context.request.post(base + '/api/logout', { data: {} })).status(), 200);
      await page.reload();
      await page.getByLabel('Tên đăng nhập', { exact: true }).fill(username);
      await page.getByLabel('Mật khẩu', { exact: true }).fill('WrongPassword123');
      await page.getByRole('button', { name: 'Đăng nhập vào hệ thống →', exact: true }).click();
      await page.getByRole('alert').getByText('Sai tên đăng nhập hoặc mật khẩu.', { exact: true }).waitFor();
      await page.getByLabel('Mật khẩu', { exact: true }).fill('TeacherBrowser123');
      await page.getByRole('button', { name: 'Đăng nhập vào hệ thống →', exact: true }).click();
      await page.getByRole('heading', { name: /Chào buổi.*Giáo viên kiểm thử/ }).waitFor();
      await page.reload();
      await page.getByRole('heading', { name: /Chào buổi.*Giáo viên kiểm thử/ }).waitFor();
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
  console.log('Auth signup/login/reload via host-rewriting proxy: desktop + mobile PASS');
} finally {
  await browser?.close();
  await new Promise(r => proxy.close(r));
  await new Promise(r => backend.close(r));
  await app.importJobs.close(); app.db.close();
}
