import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.mjs';
import { seedSample } from '../server/seed.mjs';
import {
  generateParametricQuestion,
  gradeShortEquivalent,
  supportedParametricForms,
  assessPace,
} from '../server/parametric-gen.mjs';

let server;
let app;
let baseUrl;
let tmpDb;

async function req(method, urlPath, body, cookie) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const setCookie = res.headers.get('set-cookie');
  const data = await res.json().catch(() => null);
  return { status: res.status, data, cookie: setCookie ? setCookie.split(';')[0] : cookie };
}

before(async () => {
  tmpDb = path.join(os.tmpdir(), `smartexam-bt-${Date.now()}.sqlite`);
  app = createApp({ dbFile: tmpDb });
  seedSample(app);
  server = http.createServer(app.handle);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  app?.db?.close();
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.unlinkSync(`${tmpDb}${suffix}`);
    } catch {}
  }
});

describe('Breakthrough Pillar 1 — Parametric Generator, Symbolic Grading & Instant Practice API', () => {
  it('generates valid, mathematically well-formed questions with 3 hints across all supported forms', () => {
    const forms = supportedParametricForms();
    assert.ok(forms.length >= 10, `Expected >= 10 parametric forms, got ${forms.length}`);
    for (const form of forms) {
      const q = generateParametricQuestion({ form, seed: `seed-${form}` });
      assert.equal(q.form, form);
      assert.ok(q.stem && q.stem.length > 15);
      assert.ok(Array.isArray(q.hints) && q.hints.length === 3);
      assert.ok(q.explanation && q.explanation.length > 10);
      if (q.type === 'mcq') {
        assert.equal(q.options.length, 4);
        assert.equal(new Set(q.options).size, 4, `Distinct options required for ${form}`);
        assert.ok(q.answer >= 0 && q.answer <= 3);
      } else {
        assert.equal(q.type, 'short');
        assert.ok(String(q.answer).length > 0);
      }
    }
  });

  it('grades mathematically equivalent short answers (fractions, VN decimals, LaTeX, sqrt)', () => {
    assert.equal(gradeShortEquivalent('3/2', '1.5').equivalent, true);
    assert.equal(gradeShortEquivalent('1,5', '\\frac{3}{2}').equivalent, true);
    assert.equal(gradeShortEquivalent('\\frac{3}{2}', '1,5').equivalent, true);
    assert.equal(gradeShortEquivalent('sqrt(2)/2', '\\frac{\\sqrt{2}}{2}').equivalent, true);
    assert.equal(gradeShortEquivalent('2\\sqrt{2}', '\\sqrt{8}').equivalent, true);
    assert.equal(gradeShortEquivalent('99', '1.5').equivalent, false);
  });

  it('assesses per-question pace accurately against THPT 90-min benchmarks', () => {
    assert.equal(assessPace(20, 1, 'mcq').status, 'fast');
    assert.equal(assessPace(50, 1, 'mcq').status, 'good');
    assert.equal(assessPace(120, 1, 'mcq').status, 'slow');
  });

  it('serves parametric variants with hints and grades via genId on /api/practice/instant/*', async () => {
    const login = await req('POST', '/api/login', { username: 'hs.an.nm', password: 'demo1234' });
    assert.equal(login.status, 200);
    const cookie = login.cookie;

    const nextRes = await req(
      'POST',
      '/api/practice/instant/next',
      { mode: 'topic', topic: 'T12.KHAOSAT', form: 'T12.KHAOSAT.F1', generate: true },
      cookie,
    );
    assert.equal(nextRes.status, 200);
    const q = nextRes.data.question;
    assert.equal(q.isGenerated, true);
    assert.ok(q.genId && q.genId.startsWith('gen_'));
    assert.equal(q.form, 'T12.KHAOSAT.F1');
    assert.equal(q.hints.length, 3);

    const checkRes = await req(
      'POST',
      '/api/practice/instant/check',
      { qid: 0, genId: q.genId, response: 0, seconds: 28 },
      cookie,
    );
    assert.equal(checkRes.status, 200);
    assert.equal(checkRes.data.isGenerated, true);
    assert.ok(checkRes.data.pace && checkRes.data.pace.seconds === 28);
    assert.ok(checkRes.data.explanation);
    assert.ok(checkRes.data.formMastery);
  });
});

describe('Breakthrough Pillar 3 — Teacher 2D Form Heatmap & 1-Click Gap Remediation', () => {
  it('returns 2D Student x Tier-4 Form heatmap and creates personalized remediation assignments', async () => {
    const login = await req('POST', '/api/login', { username: 'gv.lan', password: 'demo1234' });
    assert.equal(login.status, 200);
    const cookie = login.cookie;

    const hm = await req('GET', '/api/classes/1/form-heatmap', undefined, cookie);
    assert.equal(hm.status, 200);
    assert.ok(Array.isArray(hm.data.forms) && hm.data.forms.length >= 4);
    assert.ok(Array.isArray(hm.data.students) && hm.data.students.length >= 1);

    const firstStudent = hm.data.students[0];
    const rem = await req(
      'POST',
      '/api/classes/1/assign-remediation',
      { count: 4, days: 5, studentIds: [firstStudent.id] },
      cookie,
    );
    assert.equal(rem.status, 200);
    assert.equal(rem.data.createdCount, 1);
    assert.equal(rem.data.plans[0].studentId, firstStudent.id);
    assert.equal(rem.data.plans[0].questionCount, 4);
    assert.ok(rem.data.plans[0].assignmentId > 0);
  });
});
