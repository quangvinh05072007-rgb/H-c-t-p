import { useState } from 'react';
import { get, post, put } from '../api';
import { ErrorBox, fmtDateTime, useApp, useAsync } from './kit';

type DistributionLink = { active: boolean; expiresAt: number | null };

export function AssignmentDistributionLink({ assignmentId }: { assignmentId: number }) {
  const path = `/api/assignments/${assignmentId}/distribution-link`;
  const { data, error, loading, reload, setData } = useAsync(() => get<DistributionLink>(path), [assignmentId]);
  const { toast } = useApp();
  const [url, setUrl] = useState('');
  const [qrImage, setQrImage] = useState<{ forUrl: string; src: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function change(revoke: boolean) {
    if (data?.active && !window.confirm(revoke ? 'Thu hồi liên kết đang dùng?' : 'Tạo liên kết mới và vô hiệu liên kết cũ?')) return;
    setBusy(true);
    try {
      if (revoke) {
        setData(await put<DistributionLink>(path, { revoke: true }));
        setUrl('');
      } else {
        const { distributionToken, ...status } = await post<DistributionLink & { distributionToken: string }>(path);
        setData(status);
        setUrl(`${location.origin}${location.pathname}#/vao-bai/${distributionToken}`);
      }
    } catch (failure) {
      toast(failure instanceof Error ? failure.message : 'Không cập nhật được liên kết.');
    } finally {
      setBusy(false);
    }
  }

  async function showQr() {
    try {
      const { default: createQr } = await import('qrcode-generator');
      const qr = createQr(0, 'M');
      qr.addData(url);
      qr.make();
      setQrImage({ forUrl: url, src: qr.createDataURL(5) });
    } catch {
      toast('Không tạo được mã QR. Bạn vẫn có thể sao chép liên kết.');
    }
  }

  return (
    <details className="card">
      <summary>Liên kết vào bài</summary>
      {error && <ErrorBox error={error} onRetry={reload} />}
      {data && (
        <div className="stack mt">
          <p className="small muted">{data.active && data.expiresAt ? `Đang hiệu lực đến ${fmtDateTime(data.expiresAt)}.` : 'Chưa có liên kết hiệu lực.'} Học sinh cần đăng nhập và được giao bài. Địa chỉ để sao chép chỉ hiện ngay sau khi tạo.</p>
          <div className="row wrap">
            <button type="button" className="btn sm" disabled={busy || loading} onClick={() => change(false)}>{data.active ? 'Đổi liên kết' : 'Tạo liên kết'}</button>
            {data.active && <button type="button" className="btn sm" disabled={busy} onClick={() => change(true)}>Thu hồi liên kết</button>}
          </div>
          {url && <div className="field">
            <label htmlFor="assignment-share-url">Địa chỉ gửi học sinh</label>
            <input id="assignment-share-url" className="input" readOnly value={url} onFocus={event => event.target.select()} />
            <button type="button" className="btn sm" onClick={async () => {
              try { await navigator.clipboard.writeText(url); toast('Đã sao chép liên kết.'); }
              catch { document.getElementById('assignment-share-url')?.focus(); }
            }}>Sao chép liên kết</button>
            <button type="button" className="btn sm" onClick={showQr}>Hiện mã QR</button>
            {qrImage?.forUrl === url && <img src={qrImage.src} alt="Mã QR vào bài được giao" style={{ maxWidth: '100%', width: 240, height: 'auto' }} />}

          </div>}
        </div>
      )}
    </details>
  );
}
