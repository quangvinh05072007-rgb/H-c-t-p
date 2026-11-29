import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';
import { createApp } from '../server/app.mjs';
import { seedSample, SAMPLE_PASSWORD } from '../server/seed.mjs';

const app = createApp({ dbFile: ':memory:', distDir: path.resolve('dist') });
seedSample(app);
const server = http.createServer(app.handle);
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  browser = await chromium.launch({ headless: true });
  for (const [username, home] of [['admin', '.se-admin'], ['gv.lan', '.teacher-start-grid'], ['hs.an.nm', '.hm2-page']]) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(base);
      await page.getByRole('heading', {name: 'Chào mừng trở lại!'}).waitFor();
      await page.getByRole('button', { name: 'Đăng ký', exact: true }).click();
      await page.getByRole('button', { name: 'Giáo viên', exact: true }).click();
      await page.getByLabel('Mã mời giáo viên').waitFor();
      await page.getByRole('button', { name: 'Học sinh', exact: true }).click();
      assert.equal(await page.getByLabel('Mã mời giáo viên').count(), 0);
      await page.locator('.se-auth-switch').getByRole('button', {name:'Đăng nhập',exact:true}).click();
      await page.getByLabel('Tên đăng nhập').fill(username);
      await page.getByLabel('Mật khẩu', {exact:true}).fill('not-the-password');
      await page.getByRole('button', {name:'Hiện mật khẩu'}).click();
      assert.equal(await page.locator('#se-auth-password').getAttribute('type'),'text');
      await page.getByRole('button', {name:'Ẩn mật khẩu'}).click();
      await page.locator('.se-auth-submit').click();
      await page.getByRole('alert').getByText('Sai tên đăng nhập hoặc mật khẩu.').waitFor();
      await page.locator('#se-auth-password').fill(SAMPLE_PASSWORD);
      await page.locator('.se-auth-submit').click();
      await page.locator(home).waitFor();
      if (username === 'admin') {
        await page.locator('.se-admin-metrics a strong').first().waitFor();
        await page.waitForFunction(() => Array.from(document.querySelectorAll('.se-admin-metrics strong')).every(e => !['…','—'].includes(e.textContent.trim())));
        assert.equal(await page.locator('.se-admin-error').count(), 0);
        await page.locator('.se-admin-actions').getByRole('link',{name:/Ngân hàng câu hỏi/}).click();
        await page.waitForURL('**/#/ngan-hang');
        await page.goto(base + '/#/');
        await page.locator(home).waitFor();
      } else {
        await page.goto(base + '/#/can-sua');
        await page.getByRole('heading',{name:'Không tìm thấy trang yêu cầu'}).waitFor();
        await page.goto(base + '/#/');
        await page.locator(home).waitFor();
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(150);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), username + ' mobile horizontal overflow');
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.getByRole('button', {name:'Tài khoản và tiện ích',exact:true}).click();
      await page.route('**/api/logout', route => route.abort());
      await page.getByRole('menuitem', {name:'Đăng xuất',exact:true}).filter({visible:true}).click();
      await page.getByRole('status').getByText(/Chưa đăng xuất được/).waitFor();
      await page.locator(home).waitFor();
      await page.unroute('**/api/logout');
      await page.getByRole('button', {name:'Tài khoản và tiện ích',exact:true}).click();
      await page.getByRole('menuitem', {name:'Đăng xuất',exact:true}).filter({visible:true}).click();
      await page.getByRole('heading', {name:'Chào mừng trở lại!'}).waitFor();
      await page.reload();
      await page.getByRole('heading', {name:'Chào mừng trở lại!'}).waitFor();
      await page.setViewportSize({width:390,height:844});
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), 'login mobile horizontal overflow');
      assert.deepEqual(errors, [], username + ' uncaught JS errors');
    } finally { await ctx.close(); }
  }
  console.log('Login, three roles, authorization, logout failure, desktop/mobile: PASS');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  await app.importJobs.close();
  app.db.close();
}
