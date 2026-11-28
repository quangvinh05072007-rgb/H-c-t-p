import { useState } from 'react';
import { FileSpreadsheet, Plus, KeyRound, Download, Trash2 } from 'lucide-react';
import { api, download, post } from '../../api';
import { Modal, ErrorBox } from '../../ui/kit';
import type { ClassMember } from './types';

type InputRow = { name: string; username: string };
type PreviewRow = InputRow & { line: number; errors: string[]; warnings: string[] };
type Preview = { rows: PreviewRow[]; batchToken: string | null; valid: boolean };
type Account = InputRow & { id: number; password: string };
type Result = { accounts: Account[]; className: string };

async function exportRows(filename: string, headers: string[], rows: (string | number)[][]) {
  const { buildXlsx } = await import('../../../shared/xlsxWrite.mjs');
  const data = await buildXlsx([{ name: 'Hoc sinh', columns: headers.map((header) => ({ header, width: 28 })), rows }], 'uint8array');
  if (!(data instanceof Uint8Array)) throw new Error('Không tạo được file Excel.');
  const url = URL.createObjectURL(new Blob([new Uint8Array(data)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function StudentAccounts({ classId, className, members, onChanged }: {
  classId: number; className: string; members: ClassMember[]; onChanged: () => void;
}) {
  const [mode, setMode] = useState<'manual' | 'excel' | 'reset' | null>(null);
  const [rows, setRows] = useState<InputRow[]>([{ name: '', username: '' }]);
  const [loaded, setLoaded] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [reason, setReason] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [exported, setExported] = useState(false);
  const prefix = `/api/classes/${classId}/students`;

  function open(next: typeof mode) {
    setMode(next);
    setRows([{ name: '', username: '' }]);
    setPreview(null);
    setLoaded(false);
    setResetToken(null);
    setSelected([]);
    setReason('');
    setResult(null);
    setError('');
    setExported(false);
  }

  function close() {
    if (busy) return;
    if (result && !exported && !window.confirm('Đóng thông tin tài khoản mới? Hãy tải Excel nếu cần lưu mật khẩu để cấp cho học sinh.')) return;
    open(null);
  }

  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (error) { setError(error instanceof Error ? error.message : 'Thao tác chưa hoàn tất.'); }
    finally { setBusy(false); }
  }

  async function inspect(file?: File) {
    await perform(async () => {
      setPreview(null);
      const response = file
        ? await api<Preview>('POST', `${prefix}/preview?filename=${encodeURIComponent(file.name)}`, undefined, { raw: await file.arrayBuffer() })
        : await post<Preview>(`${prefix}/preview`, { rows });
      setLoaded(true);
      setRows(response.rows.map(({ name, username }) => ({ name, username })));
      setPreview(response);
    });
  }

  async function commit() {
    await perform(async () => {
      const response = await post<Result>(`${prefix}/${mode === 'reset' ? 'reset-commit' : 'commit'}`, {
        batchToken: mode === 'reset' ? resetToken : preview?.batchToken,
      });
      setResult(response);
      onChanged();
    });
  }

  return (
    <>
      <div className="row wrap student-account-actions" style={{ gap: 8 }}>
        <button type="button" className="btn primary" onClick={() => open('manual')}><Plus size={15} /> Thêm học sinh</button>
        <button type="button" className="btn" onClick={() => open('excel')}><FileSpreadsheet size={15} /> Nhập Excel</button>
        <button type="button" className="btn" disabled={!members.length} onClick={() => open('reset')}><KeyRound size={15} /> Cấp lại mật khẩu</button>
        <button type="button" className="btn" disabled={!members.length || busy} onClick={() => perform(async () => {
          await exportRows('danh-sach-hoc-sinh.xlsx', ['STT', 'Họ và tên', 'Tên đăng nhập'],
            members.map((member, index) => [index + 1, member.display_name, member.username]));
        })}><Download size={15} /> Xuất danh sách</button>
      </div>
      {!mode && error && <ErrorBox error={error} />}
      {mode && <Modal title={result ? 'Tài khoản học sinh' : mode === 'reset' ? 'Cấp lại mật khẩu' : 'Thêm học sinh vào lớp'} onClose={close} width={880}>
        <div className="stack" style={{ gap: 14 }}>
          <p className="small muted">Lớp {className}</p>
          {error && <ErrorBox error={error} />}
          {result ? <>
            <p className="small">Đã {mode === 'reset' ? 'cấp lại mật khẩu cho' : 'tạo'} {result.accounts.length} tài khoản.
              Gửi thông tin đăng nhập riêng cho từng học sinh và học sinh phải đổi mật khẩu tạm khi đăng nhập lần đầu.</p>
            <div className="table-wrap">
              <table className="t"><thead><tr><th>Họ và tên</th><th>Tên đăng nhập</th><th>Mật khẩu mới</th></tr></thead>
                <tbody>{result.accounts.map((account) => <tr key={account.id}><td>{account.name}</td><td>{account.username}</td><td><code>{account.password}</code></td></tr>)}</tbody>
              </table>
            </div>
            <div className="row end wrap" style={{ gap: 8 }}>
              <button className="btn" type="button" disabled={busy} onClick={close}>Hoàn tất</button>
              <button className="btn primary" type="button" disabled={busy} onClick={() => perform(async () => {
                await exportRows('tai-khoan-hoc-sinh.xlsx', ['Họ và tên', 'Tên đăng nhập', 'Mật khẩu mới'],
                  result.accounts.map((account) => [account.name, account.username, account.password]));
                setExported(true);
              })}><Download size={15} /> Tải Excel tài khoản</button>
            </div>
          </> : mode === 'reset' ? <>
            <p className="small muted">Mật khẩu mới sẽ thay thế mật khẩu hiện tại và kết thúc các phiên đăng nhập của học sinh được chọn.</p>
            <label className="row small" style={{ gap: 8 }}>
              <input type="checkbox" disabled={busy || !!resetToken}
                checked={selected.length === Math.min(members.length, 100) && members.length > 0}
                onChange={(event) => setSelected(event.target.checked ? members.slice(0, 100).map((member) => member.id) : [])} />
              Chọn tối đa 100 học sinh
            </label>
            <div className="student-account-selection">
              {members.map((member) => <label key={member.id} className="row small" style={{ gap: 8 }}>
                <input type="checkbox" disabled={busy || !!resetToken || (selected.length >= 100 && !selected.includes(member.id))} checked={selected.includes(member.id)}
                  onChange={(event) => setSelected((current) => event.target.checked ? [...current, member.id] : current.filter((id) => id !== member.id))} />
                <span>{member.display_name} · {member.username}</span>
              </label>)}
            </div>
            <label className="field">Lý do cấp lại mật khẩu<textarea className="input" value={reason} minLength={5} maxLength={300}
              disabled={busy || !!resetToken} onChange={(event) => setReason(event.target.value)} /></label>
            {resetToken && <p role="status">Xác nhận cấp mật khẩu mới cho {selected.length} học sinh đã chọn.</p>}
            <div className="row end wrap" style={{ gap: 8 }}>
              {resetToken && <button type="button" className="btn" disabled={busy} onClick={() => setResetToken(null)}>Sửa lựa chọn</button>}
              <button type="button" className="btn primary" disabled={busy || !selected.length || selected.length > 100 || reason.trim().length < 5}
                onClick={() => resetToken ? commit() : perform(async () => {
                  const response = await post<{ batchToken: string }>(`${prefix}/reset-preview`, { ids: selected, reason });
                  setResetToken(response.batchToken);
                })}>{busy ? 'Đang xử lý…' : resetToken ? 'Xác nhận cấp mật khẩu mới' : 'Kiểm tra danh sách'}</button>
            </div>
          </> : <>
            {mode === 'excel' && <div className="row wrap" style={{ gap: 10 }}>
              <button type="button" className="btn" disabled={busy} onClick={() => perform(async () => {
                await download(`${prefix}/template.xlsx`, 'mau-hoc-sinh.xlsx');
              })}>Tải file mẫu Excel</button>
              <label className="field">Chọn Excel .xlsx<input type="file" accept=".xlsx" disabled={busy} onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void inspect(file);
              }} /></label>
            </div>}
            <p className="small muted">Mỗi lần tối đa 100 học sinh. Có thể để trống tên đăng nhập để hệ thống tạo tự động.
              Học sinh đã có tài khoản dùng mã lớp để tham gia.</p>
            {(mode === 'manual' || loaded) && <>
              <div className="table-wrap">
                <table className="t student-account-inputs"><thead><tr><th>Họ và tên</th><th>Tên đăng nhập</th><th>Kiểm tra</th><th /></tr></thead>
                  <tbody>{rows.map((row, index) => <tr key={index}>
                    <td><input className="input" aria-label={`Họ tên dòng ${index + 1}`} value={row.name} maxLength={80} disabled={busy}
                      onChange={(event) => { setPreview(null); setRows(rows.map((item, i) => i === index ? { ...item, name: event.target.value } : item)); }} /></td>
                    <td><input className="input" aria-label={`Tài khoản dòng ${index + 1}`} value={row.username} maxLength={32} disabled={busy}
                      placeholder="Tự động" onChange={(event) => { setPreview(null); setRows(rows.map((item, i) => i === index ? { ...item, username: event.target.value } : item)); }} /></td>
                    <td className="small">{preview?.rows[index]?.errors.map((message) => <div key={message} role="alert" className="text-bad">{message}</div>)}
                      {preview?.rows[index]?.warnings.map((message) => <div key={message}>{message}</div>)}
                      {preview && !preview.rows[index].errors.length && !preview.rows[index].warnings.length && 'Hợp lệ'}</td>
                    <td><button type="button" className="btn sm ghost" disabled={busy || rows.length === 1} aria-label={`Bỏ dòng ${index + 1}`}
                      onClick={() => { setPreview(null); setRows(rows.filter((_, i) => i !== index)); }}><Trash2 size={14} /></button></td>
                  </tr>)}</tbody>
                </table>
              </div>
              <div className="row between wrap" style={{ gap: 8 }}>
                <button className="btn sm" type="button" disabled={busy || rows.length >= 100}
                  onClick={() => { setPreview(null); setRows([...rows, { name: '', username: '' }]); }}>Thêm dòng</button>
                <div className="row wrap" style={{ gap: 8 }}>
                  <button className="btn" type="button" disabled={busy} onClick={() => inspect()}>Kiểm tra danh sách</button>
                  <button className="btn primary" type="button" disabled={busy || !preview?.valid}
                    onClick={commit}>{busy ? 'Đang xử lý…' : `Xác nhận tạo ${rows.length} tài khoản`}</button>
                </div>
              </div>
            </>}
          </>}
        </div>
      </Modal>}
    </>
  );
}
