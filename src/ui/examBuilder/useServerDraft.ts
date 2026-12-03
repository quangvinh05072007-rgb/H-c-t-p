import { useEffect, useRef, useState } from 'react';
import { del, get, put } from '../../api';

/** Keep drafts on the authenticated server, never in browser localStorage. */
export function useServerDraft<T>(key: string, snapshot: T, enabled: boolean) {
  const path = '/api/teacher/exam-drafts/' + key;
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const clearing = useRef(false);
  const [ready, setReady] = useState(false);
  const [recovered, setRecovered] = useState<T | null>(null);
  const [status, setStatus] = useState('Đang kiểm tra bản nháp…');
  const last = useRef('');
  const activePath = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const serialized = JSON.stringify(snapshot);
  useEffect(() => {
    let alive = true;
    activePath.current = path;
    last.current = '';
    setReady(false);
    setLoadFailed(false);
    setStatus('Đang kiểm tra bản nháp…');
    setRecovered(null);
    get<{ draft: T | null }>(path).then(r => {
      if (!alive) return;
      setRecovered(r.draft);
      setReady(!r.draft);
      setStatus(r.draft ? 'Có bản nháp đã lưu' : '');
    }).catch(() => { if (alive) { setLoadFailed(true); setStatus('Không tải được bản nháp.'); } });
    return () => { alive = false; if (activePath.current === path) activePath.current = null; };
  }, [path, loadAttempt]);
  useEffect(() => {
    if (clearing.current || !ready || !enabled || serialized === last.current) return;
    setStatus('Chưa lưu bản nháp');
    timer.current = setTimeout(() => {
      timer.current = null;
      const body = JSON.parse(serialized);
      queue.current = queue.current.catch(() => {}).then(async () => {
        if (activePath.current !== path || clearing.current) return;
        try {
          await put(path, body);
          last.current = serialized;
          setStatus('Đã lưu bản nháp');
        } catch { setStatus('Chưa lưu được bản nháp. Hãy lưu đề hoặc sửa lại để thử lại.'); }
      });
    }, 800);
    return () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  }, [ready, enabled, serialized, path]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (ready && enabled && serialized !== last.current) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [ready, enabled, serialized]);
  async function flush() {
    if (clearing.current || !ready || !enabled) return false;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const pending = queue.current.catch(() => {}).then(async () => {
      if (activePath.current !== path) return false;
      try {
        await put(path, JSON.parse(serialized));
        last.current = serialized; setStatus('Đã lưu bản nháp'); return true;
      } catch { setStatus('Chưa lưu được bản nháp. Kiểm tra kết nối rồi bấm lưu lại.'); return false; }
    });
    queue.current = pending;
    return pending;
  }
  function restore(apply: (draft: T) => void) {
    if (!recovered || clearing.current) return;
    apply(recovered); last.current = JSON.stringify(recovered);
    setRecovered(null); setReady(true); setStatus('Đã khôi phục bản nháp');
  }
  function acceptReplacement() {
    if (!recovered) return;
    setRecovered(null);
    setReady(true);
  }
  async function clear() {
    if (clearing.current) return false;
    clearing.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    try {
      await queue.current.catch(() => {});
      if (activePath.current !== path) return false;
      await del(path);
      last.current = serialized;
      setRecovered(null);
      setReady(true);
      setStatus('');
      return true;
    } catch {
      setStatus('Không xóa được bản nháp cũ.');
      return false;
    } finally {
      clearing.current = false;
    }
  }

  return {
    recovered, restore, acceptReplacement, clear, flush, status,
    loaded: ready || Boolean(recovered),
    loadFailed,
    retryLoad: () => setLoadAttempt(value => value + 1),
  };
}
