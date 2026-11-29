import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readApiPayload, apiErrorMessage } from './apiResponse';

test('Proxy HTML 403 explains the access block without exposing HTML or blaming credentials', async () => {
  const result = await readApiPayload(new Response('<html>secret gateway diagnostics</html>', { status: 403, headers: { 'content-type': 'text/html' } }));
  assert.equal(result.isJson, false);
  assert.equal(result.data, null);
  const message = apiErrorMessage(403, result.data);
  assert.match(message, /cổng truy cập chặn \(403\)/);
  assert.doesNotMatch(message, /secret|Sai.*mật khẩu|<html>/);
});
test('JSON errors keep exact credential, conflict and origin explanations', async () => {
  for (const [status, error] of [[401, 'Sai tên đăng nhập hoặc mật khẩu.'], [409, 'Tên đăng nhập này đã được sử dụng.'], [403, 'Nguồn gửi yêu cầu không hợp lệ.']] as const) {
    const result = await readApiPayload(new Response(JSON.stringify({ error }), { status, headers: { 'content-type': 'application/json; charset=utf-8' } }));
    assert.equal(result.isJson, true);
    assert.equal(apiErrorMessage(status, result.data), error);
  }
});
test('Malformed JSON produces a controlled error message', async () => {
  const result = await readApiPayload(new Response('{invalid', { status: 502, headers: { 'content-type': 'application/json' } }));
  assert.equal(result.isJson, false);
  assert.match(apiErrorMessage(502, result.data), /Máy chủ.*502/);
});
test('HTML success is distinguishable from JSON API success', async () => {
  assert.equal((await readApiPayload(new Response('<html>SPA fallback</html>', { headers: { 'content-type': 'text/html' } }))).isJson, false);
  const result = await readApiPayload(new Response(JSON.stringify({ user: { role: 'teacher' } }), { headers: { 'content-type': 'Application/JSON' } }));
  assert.equal(result.isJson, true);
  assert.equal(result.data.user.role, 'teacher');
});

test('API caller rejects upstream HTML 200 instead of reporting a successful login', async () => {
  const { api, ApiError } = await import('../api');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('<html>SPA fallback</html>', { headers: { 'content-type': 'text/html' } });
  try {
    await assert.rejects(api('POST', '/api/login', { username: 'test', password: 'test' }), (err: unknown) => err instanceof ApiError && err.status === 502 && /thay vì dữ liệu API/.test(err.message));
  } finally { globalThis.fetch = originalFetch; }
});

test('API caller explains a plain-text 403 and requests JSON with the application header', async () => {
  const { api, ApiError } = await import('../api');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    const headers = new Headers(options?.headers);
    assert.equal(headers.get('accept'), 'application/json');
    assert.equal(headers.get('x-smartexam'), '1');
    return new Response('Forbidden by gateway', { status: 403, headers: { 'content-type': 'text/plain' } });
  };
  try {
    await assert.rejects(api('POST', '/api/register', {}), (err: unknown) => err instanceof ApiError && err.status === 403 && /cổng truy cập chặn/.test(err.message));
  } finally { globalThis.fetch = originalFetch; }
});

test('a delayed 401 cannot clear a session established after the request began', async () => {
  const { api, ApiError, getSessionToken, setSessionToken, setUnauthorizedHandler } = await import('../api');
  const originalFetch = globalThis.fetch;
  let respond!: (response: Response) => void;
  let unauthorizedCalls = 0;
  globalThis.fetch = () => new Promise<Response>(resolve => { respond = resolve; });
  setUnauthorizedHandler(() => { unauthorizedCalls++; });
  try {
    setSessionToken(null);
    const pending = api('GET', '/api/me');
    setSessionToken('new-test-session');
    respond(Response.json({ error: 'Phiên đăng nhập đã hết.' }, { status: 401 }));
    await assert.rejects(pending, (error: unknown) => error instanceof ApiError && error.status === 401);
    assert.equal(getSessionToken(), 'new-test-session');
    assert.equal(unauthorizedCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    setSessionToken(null);
    setUnauthorizedHandler(() => {});
  }
});
