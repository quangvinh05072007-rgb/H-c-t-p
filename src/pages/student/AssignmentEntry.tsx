import { useState } from 'react';
import { post } from '../../api';
import { ErrorBox, go } from '../../ui/kit';

export function AssignmentEntry({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enter() {
    setBusy(true);
    setError(null);
    try {
      const attempt = await post<{ id: number }>('/api/attempts/start', { distributionToken: token });
      go(`/thi/${attempt.id}`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Chưa thể mở bài.');
      setBusy(false);
    }
  }

  return (
    <section className="panel stack">
      <h1>Vào bài được giao</h1>
      <p>Đồng hồ của bài thi bắt đầu khi bạn vào bài lần đầu.</p>
      {error && <ErrorBox error={error} />}
      <button type="button" className="btn primary" onClick={enter} disabled={busy}>
        {busy ? 'Đang mở bài…' : 'Vào làm bài'}
      </button>
    </section>
  );
}
