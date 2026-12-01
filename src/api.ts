import { apiErrorMessage, readApiPayload } from './utils/apiResponse';

// Gọi API máy chủ. Lỗi trả về luôn có câu tiếng Việt nói cách sửa.
export class ApiError extends Error {
  status: number;
  data: any;
  constructor(status: number, message: string, data: any) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

let memoryToken: string | null = null;
let sessionVersion = 0;

try {
  // Dọn khóa phiên cũ trong localStorage (hiện dùng cookie HttpOnly từ máy chủ).
  localStorage.removeItem('se_session_token');
} catch {}

export function setSessionToken(token: string | null) {
  sessionVersion++;
  memoryToken = token || null;
  try {
    localStorage.removeItem('se_session_token');
  } catch {}
}

export function getSessionToken(): string | null {
  return memoryToken;
}

export async function api<T = any>(method: string, path: string, body?: unknown, opts: { raw?: Blob | ArrayBuffer; timeoutMs?: number } = {}): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' };
  const requestSession = sessionVersion;
  const token = getSessionToken();
  if (token) {
    headers['authorization'] = `Bearer ${token}`;
  }
  let payload: BodyInit | undefined;
  if (opts.raw) {
    payload = opts.raw as BodyInit;
    headers['content-type'] = 'application/octet-stream';
    headers['x-smartexam'] = '1';
  } else if (body !== undefined) {
    payload = JSON.stringify(body);
    headers['content-type'] = 'application/json';
  } else if (method !== 'GET') {
    headers['content-type'] = 'application/json';
  }
  if (method !== 'GET') headers['x-smartexam'] = '1';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 60000);
  let res: Response;
  try {
    res = await fetch(path, { method, headers, body: payload, credentials: 'include', signal: ctrl.signal });
  } catch {
    throw new ApiError(0, 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.', null);
  } finally {
    clearTimeout(timer);
  }
  const { data, isJson } = await readApiPayload(res);
  if (!res.ok) {
    if (res.status === 401 && requestSession === sessionVersion && path !== '/api/login' && path !== '/api/register') {
      setSessionToken(null);
      if (onUnauthorized) onUnauthorized();
    }
    throw new ApiError(res.status, apiErrorMessage(res.status, data), data);
  }
  if (!isJson && res.status !== 204) {
    throw new ApiError(502, 'Máy chủ trả về trang web thay vì dữ liệu API. Hãy chạy máy chủ SmartExam và mở app bằng địa chỉ chính.', null);
  }
  if (data?.token) {
    setSessionToken(data.token);
  }
  return data as T;
}

export const get = <T = any>(p: string) => api<T>('GET', p);
export const post = <T = any>(p: string, b?: unknown) => api<T>('POST', p, b ?? {});
export const put = <T = any>(p: string, b?: unknown) => api<T>('PUT', p, b ?? {});
export const patch = <T = any>(p: string, b?: unknown) => api<T>('PATCH', p, b ?? {});
export const del = <T = any>(p: string, b?: unknown) => api<T>('DELETE', p, b);

/** Tải file (Word, CSV) qua trình duyệt. */
export async function download(path: string, fallbackName: string) {
  const headers: Record<string, string> = {};
  const requestSession = sessionVersion;
  const token = getSessionToken();
  if (token) headers['authorization'] = `Bearer ${token}`;
  const res = await fetch(path, { headers, credentials: 'include' });
  if (!res.ok) {
    const { data: d } = await readApiPayload(res);
    if (res.status === 401 && requestSession === sessionVersion) {
      setSessionToken(null);
      if (onUnauthorized) onUnauthorized();
    }
    throw new ApiError(res.status, apiErrorMessage(res.status, d), d);
  }
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') ?? '';
  const encodedName = cd.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  let name = cd.match(/filename="([^"]+)"/)?.[1] ?? fallbackName;
  if (encodedName) {
    try { name = decodeURIComponent(encodedName); } catch { /* Keep the ASCII filename. */ }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
