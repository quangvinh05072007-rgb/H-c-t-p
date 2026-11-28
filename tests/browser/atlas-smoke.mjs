// Browser integration check on a new, temporary in-memory database. Never touches user data.
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { createApp } from '../../server/app.mjs';
import { seedSample, SAMPLE_PASSWORD } from '../../server/seed.mjs';

const app = createApp({ dbFile: ':memory:', distDir: path.resolve('dist') });
seedSample(app);
const server = http.createServer(app.handle);
await new Promise(r => server.listen(0,'127.0.0.1',r));
const base = 'http://127.0.0.1:'+server.address().port;
const out = path.resolve('tmp-out/atlas-screenshots');
await fs.mkdir(out,{recursive:true});
const browser = await chromium.launch({headless:true});
const sizes = [{name:'desktop',width:1440,height:960},{name:'tablet',width:768,height:1024},{name:'mobile',width:390,height:844}];
const roles = [{role:'student',username:'hs.an.nm'},{role:'teacher',username:'gv.lan'}];
try {
  for (const {role,username} of roles) for (const size of sizes) {
    const context = await browser.newContext({ viewport:{width:size.width,height:size.height}, locale:'vi-VN', timezoneId:'Asia/Ho_Chi_Minh', serviceWorkers:'block' });
    const page = await context.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    try {
      await page.goto(base+'/#/');
      await page.locator('input[autocomplete="username"]').fill(username);
      await page.locator('input[autocomplete="current-password"]').fill(SAMPLE_PASSWORD);
      if(role==='student'&&size.name==='desktop') await page.screenshot({path:path.join(out,'login-desktop.png'),fullPage:true});
      await page.locator('button[type="submit"]').click();
      await page.locator('.atlas-dashboard').waitFor({timeout:30000});
      for(const theme of ['light','dark']){
        if(theme==='dark'){
          const toggle=page.locator(size.name==='desktop'?'.nx-sidebar-theme-btn':'.nx-mobile-bar button[aria-label="Chế độ tối"]');
          await toggle.click();
          await page.waitForFunction(()=>document.documentElement.getAttribute('data-theme')==='dark');
        }
        await page.locator('[data-testid="atlas-metric"]').waitFor();
        assert.equal(await page.locator('.se-action-tile').count(),4);
        assert.ok(await page.locator('.atlas-dashboard').evaluate(el=>el.scrollWidth<=el.clientWidth+2),'dashboard horizontal overflow '+role+' '+size.name+' '+theme);
        await page.screenshot({path:path.join(out,role+'-'+size.name+'-'+theme+'.png'),fullPage:true});
      }
      if(role==='teacher'){
        await page.goto(base+'/#/thu-vien');
        await page.locator('.atlas-workflow-rail').waitFor();
        await page.screenshot({path:path.join(out,'exam-studio-'+size.name+'.png'),fullPage:true});
        await page.goto(base+'/#/lop-hoc');
        await page.locator('.atlas-classes').waitFor();
        await page.screenshot({path:path.join(out,'classes-'+size.name+'.png'),fullPage:true});
        await page.goto(base+'/#/danh-gia');
        await page.locator('.se-assessment-page').waitFor();
        await page.getByRole('button',{name:/Đang mở/}).first().click();
        assert.equal(await page.locator('.se-assessment-kpi.is-current').count(),1);
        await page.screenshot({path:path.join(out,'assessment-'+size.name+'.png'),fullPage:true});
      } else {
        await page.goto(base+'/#/tu-hoc');
        await page.locator('.atlas-study .atlas-filter-board').waitFor();
        await page.getByRole('button',{name:/Cần củng cố/}).first().click();
        assert.equal(await page.locator('.atlas-filter-cell[aria-pressed="true"]').count(),1);
        await page.screenshot({path:path.join(out,'study-'+size.name+'.png'),fullPage:true});
        await page.goto(base+'/#/math-lab');
        await page.locator('.atlas-math-lab').waitFor();
        await page.getByLabel('Dự đoán của em').fill('Dự đoán kiểm thử');
        await page.getByRole('button',{name:/Tích phân & diện tích/}).click();
        await page.locator('.atlas-math-lab').waitFor();
        await page.getByRole('button',{name:/Khảo sát hàm số/}).click();
        assert.equal(await page.getByLabel('Dự đoán của em').inputValue(),'Dự đoán kiểm thử');
        await page.screenshot({path:path.join(out,'math-lab-'+size.name+'.png'),fullPage:true});
        await page.goto(base+'/#/luyen-tap');
        await page.locator('.atlas-filter-board').waitFor();
        await page.screenshot({path:path.join(out,'practice-'+size.name+'.png'),fullPage:true});
        await page.goto(base+'/#/so-tay-loi-sai');
        await page.getByRole('heading',{name:'Sổ tay lỗi sai',exact:true}).waitFor();
        await page.locator('.se-section-nav a[aria-current="page"]').waitFor();
      }
      assert.deepEqual(errors,[],role+' '+size.name+' browser errors');
      console.log('PASS',role,size.name);
    } catch (e) {
      await page.screenshot({path:path.join(out,'FAIL-'+role+'-'+size.name+'.png'),fullPage:true}).catch(()=>{});
      throw e;
    } finally {await context.close();}
  }
} finally {
  await browser.close();
  await new Promise(r=>server.close(r));
  app.db.close();
}
