import { useRef, useState } from 'react';
import { download, get, put } from '../../api';
import { ErrorBox, fmtDateTime, useAsync } from '../../ui/kit';

type Asset = {
  kind: 'document' | 'image';
  id: number;
  name: string;
  mime: string;
  size: number;
  sha: string;
  createdAt: number;
};
type References = { exams: { id: number; title: string }[]; questions: { id: number }[]; truncated: boolean };
const assetPath = (item: Asset) => '/api/assets/' + item.kind + '/' + item.id;

function AssetReferences({ asset }: { asset: Asset }) {
  const { data, error, loading, reload } = useAsync(() => get<{ references: References }>(assetPath(asset)), [asset.kind, asset.id]);
  if (loading) return <p role="status">Đang tải liên kết…</p>;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return null;
  const { exams, questions, truncated } = data.references;
  return (
    <div className="stack">
      {exams.length > 0 && <ul>{exams.map(exam => <li key={exam.id}><a href={'#/de-thi/' + exam.id}>{exam.title}</a></li>)}</ul>}
      {questions.length > 0 && <p>Câu hỏi {questions.map(question => '#' + question.id).join(', ')}</p>}
      {!exams.length && !questions.length && <p>Chưa có đề hoặc câu hỏi liên kết trong phạm vi của bạn.</p>}
      {truncated && <p>Hiển thị tối đa 50 kết quả mỗi loại.</p>}
    </div>
  );
}

function AssetDetails({ asset }: { asset: Asset }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Thông tin và liên kết của {asset.name}</summary>
      <p style={{ overflowWrap: 'anywhere' }}>SHA-256 {asset.sha}</p>
      {open && <AssetReferences asset={asset} />}
    </details>
  );
}

export function AssetLibrary() {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('');
  const [archived, setArchived] = useState(false);
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const params = new URLSearchParams({ q: query, kind, state: archived ? 'archived' : 'active', offset: String(offset) });
  const { data, error, loading, reload } = useAsync(() => get<{ items: Asset[]; nextOffset: number | null }>('/api/assets?' + params), [query, kind, archived, offset]);

  async function changeArchive(item: Asset) {
    setBusy(true);
    setActionError('');
    setNotice('');
    try {
      await put(assetPath(item), { archived: !archived });
      resultsHeading.current?.focus();
      setNotice((archived ? 'Đã khôi phục ' : 'Đã lưu trữ ') + item.name + '.');
      if (offset > 0 && data?.items.length === 1) setOffset(offset - 25);
      else reload();
    } catch (error) {
      setActionError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="su-page stack">
      <header className="row between">
        <h1>Kho tài sản</h1>
        <a className="btn" href="#/thu-vien">Về kho đề</a>
      </header>
      <form className="card row wrap" role="search" aria-label="Tìm tài sản" onSubmit={event => {
        event.preventDefault();
        setOffset(0);
        setQuery(search.trim());
      }}>
        <div className="stack"><label htmlFor="asset-query">Tên tệp, định dạng hoặc mã SHA-256</label>
          <input id="asset-query" className="input" type="search" value={search} maxLength={100} onChange={event => setSearch(event.target.value)} />
        </div>
        <button className="btn" type="submit">Tìm</button>
        <div className="stack"><label htmlFor="asset-kind">Loại tài sản</label>
          <select id="asset-kind" className="input" value={kind} onChange={event => { setKind(event.target.value); setOffset(0); }}>
            <option value="">Tất cả</option>
            <option value="document">Tệp gốc</option>
            <option value="image">Ảnh</option>
          </select>
        </div>
        <div className="stack"><label htmlFor="asset-state">Trạng thái</label>
          <select id="asset-state" className="input" value={archived ? 'archived' : 'active'} disabled={busy}
            onChange={event => { setArchived(event.target.value === 'archived'); setOffset(0); }}>
            <option value="active">Đang dùng</option>
            <option value="archived">Đã lưu trữ</option>
          </select>
        </div>
      </form>
      <h2 ref={resultsHeading} tabIndex={-1} id="asset-results">Tài sản tìm thấy</h2>
      <p role="status" aria-atomic="true">{notice || (loading ? 'Đang tải tài sản…' : '')}</p>
      {actionError && <p role="alert">{actionError}</p>}
      {error && <ErrorBox error={error} onRetry={reload} />}
      <section aria-labelledby="asset-results" aria-busy={loading}>
        {!loading && data?.items.length === 0 && <p>Không có tài sản phù hợp.</p>}
        {!loading && !!data?.items.length && (
          <ul className="stack">
            {data.items.map(item => (
              <li key={item.kind + ':' + item.id} className="card stack">
                <h3 style={{ overflowWrap: 'anywhere' }}>{item.name}</h3>
                <p className="small muted">{item.mime} · {(item.size / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} KiB · {fmtDateTime(item.createdAt)}</p>
                <div className="row wrap">
                  <button className="btn" aria-label={'Tải ' + item.name} onClick={() => {
                    setActionError('');
                    download(item.kind === 'image' ? '/api/images/' + item.id : '/api/documents/' + item.id,
                      item.kind === 'image' ? 'anh-' + item.id + '.' + item.mime.split('/').at(-1) : item.name)
                      .catch(error => setActionError(error.message));
                  }}>Tải xuống</button>
                  <button className="btn" disabled={busy} aria-label={(archived ? 'Khôi phục ' : 'Lưu trữ ') + item.name}
                    onClick={() => void changeArchive(item)}>{archived ? 'Khôi phục' : 'Lưu trữ'}</button>
                </div>
                <AssetDetails asset={item} />
              </li>
            ))}
          </ul>
        )}
      </section>
      {(offset > 0 || data?.nextOffset != null) && <nav className="row wrap" aria-label="Trang kết quả">
        <button className="btn" disabled={loading || offset === 0} onClick={() => { setOffset(offset - 25); resultsHeading.current?.focus(); }}>Trang trước</button>
        <span>Trang {Math.floor(offset / 25) + 1}</span>
        <button className="btn" disabled={loading || data?.nextOffset == null}
          onClick={() => { if (data?.nextOffset != null) setOffset(data.nextOffset); resultsHeading.current?.focus(); }}>Trang sau</button>
      </nav>}
    </div>
  );
}
