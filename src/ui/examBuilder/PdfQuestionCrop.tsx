import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { api, getSessionToken } from '../../api';

type Point = { x: number; y: number };
type Region = { left: number; top: number; width: number; height: number };
const EMPTY = { left: 0, top: 0, width: 0, height: 0 };

function encode(canvas: HTMLCanvasElement, type: string) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Không tạo được ảnh vùng chọn.')), type, 0.95);
  });
}

export function PdfQuestionCrop({ documentId, startPage, disabled = false, canInsert = false, onApply }: {
  documentId: number;
  startPage: number;
  disabled?: boolean;
  canInsert?: boolean;
  onApply?: (id: number, action: 'replace' | 'append' | 'insert', page: number) => void;
}) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(startPage);
  const [ready, setReady] = useState(false);
  const [region, setRegion] = useState<Region>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const start = useRef<Point | null>(null);
  const alive = useRef(false);

  useEffect(() => {
    let active = true;
    alive.current = true;
    const controller = new AbortController();
    let destroy: (() => Promise<void>) | undefined;
    async function open() {
      const token = getSessionToken();
      const [response, pdfjs] = await Promise.all([
        fetch('/api/documents/' + documentId, {
          credentials: 'same-origin',
          headers: token ? { Authorization: 'Bearer ' + token } : undefined,
          signal: controller.signal,
        }),
        import('pdfjs-dist'),
      ]);
      if (!response.ok || !response.headers.get('content-type')?.includes('application/pdf')) {
        throw new Error('Không mở được PDF gốc. Hãy tải lại đề hoặc đăng nhập lại.');
      }
      const bytes = await response.arrayBuffer();
      if (!active) return;
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      const loading = pdfjs.getDocument({
        data: new Uint8Array(bytes), isEvalSupported: false, enableXfa: false, maxImageSize: 25000000,
      });
      destroy = () => loading.destroy();
      const result = await loading.promise;
      if (!active) return;
      setPdf(result);
    }
    void open().catch(() => { if (active) setError('Không mở được PDF gốc. Hãy tải lại đề hoặc thử lại sau.'); });
    return () => {
      active = false;
      alive.current = false;
      controller.abort();
      void destroy?.().catch(() => {});
    };
  }, [documentId]);

  useEffect(() => {
    if (pdf) setPage(Math.max(1, Math.min(startPage, pdf.numPages)));
  }, [pdf, startPage]);

  useEffect(() => {
    if (!pdf) return;
    let active = true;
    let task: RenderTask | undefined;
    setReady(false);
    setRegion(EMPTY);
    setError('');
    async function render(document: PDFDocumentProxy) {
      const sheet = await document.getPage(page);
      const canvas = canvasRef.current;
      if (!active || !canvas) return;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Không mở được trang.');
      const base = sheet.getViewport({ scale: 1 });
      const viewport = sheet.getViewport({ scale: Math.min(1700 / base.width, 2400 / base.height) });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      task = sheet.render({ canvasContext: context, viewport });
      await task.promise;
      if (active) setReady(true);
    }
    void render(pdf).catch(() => { if (active) setError('Không dựng được trang PDF này.'); });
    return () => { active = false; task?.cancel(); };
  }, [pdf, page]);

  function point(event: PointerEvent<HTMLElement>): Point {
    const box = event.currentTarget.getBoundingClientRect();
    const percent = (value: number) => Math.min(100, Math.max(0, value));
    return { x: percent((event.clientX - box.left) / box.width * 100), y: percent((event.clientY - box.top) / box.height * 100) };
  }

  const width = Math.min(region.width, 100 - region.left);
  const height = Math.min(region.height, 100 - region.top);
  const validRegion = ready && width >= 1 && height >= 1;

  async function apply(action: 'replace' | 'append' | 'insert') {
    const source = canvasRef.current;
    if (!onApply || !source || !validRegion || saving || disabled) return;
    setSaving(true);
    setError('');
    try {
      const x = Math.floor(source.width * region.left / 100);
      const y = Math.floor(source.height * region.top / 100);
      const crop = document.createElement('canvas');
      crop.width = Math.max(1, Math.floor(source.width * width / 100));
      crop.height = Math.max(1, Math.floor(source.height * height / 100));
      const context = crop.getContext('2d');
      if (!context) throw new Error('Không tạo được ảnh vùng chọn.');
      context.drawImage(source, x, y, crop.width, crop.height, 0, 0, crop.width, crop.height);
      let blob = await encode(crop, 'image/png');
      if (blob.size > 5 * 1024 * 1024) blob = await encode(crop, 'image/jpeg');
      if (!alive.current) return;
      const url = '/api/images?width=' + crop.width + '&height=' + crop.height;
      const result = await api<{ id: number }>('POST', url, undefined, { raw: blob });
      if (alive.current) onApply(result.id, action, page);
    } catch (err) {
      if (alive.current) setError(err instanceof Error ? err.message : 'Không lưu được ảnh vùng chọn.');
    } finally {
      if (alive.current) setSaving(false);
    }
  }

  return <section className="card stack" aria-label="Trang PDF gốc">
    <div className="row wrap">
      <strong>Trang PDF gốc</strong>
      <button className="btn sm" type="button" disabled={!pdf || page <= 1 || saving || disabled} onClick={() => { setReady(false); setPage(page - 1); }}>Trang trước</button>
      <span role="status">{pdf ? page + ' / ' + pdf.numPages : error ? '' : 'Đang mở PDF…'}</span>
      <button className="btn sm" type="button" disabled={!pdf || page >= pdf.numPages || saving || disabled} onClick={() => { setReady(false); setPage(page + 1); }}>Trang sau</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {onApply && <p className="small muted">Kéo vùng trên trang để lấy đủ nội dung và hình vẽ. Cũng có thể nhập tọa độ theo phần trăm trang.</p>}
    <div style={{ position: 'relative', width: '100%', maxWidth: 760, touchAction: onApply ? 'none' : undefined, userSelect: 'none', cursor: onApply && ready && !saving && !disabled ? 'crosshair' : undefined, display: ready ? 'block' : 'none' }}
      onPointerDown={event => {
        if (!onApply || !ready || saving || disabled || event.button !== 0 || !event.isPrimary) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = point(event);
        setRegion(EMPTY);
      }}
      onPointerMove={event => {
        const origin = start.current;
        if (!origin || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const next = point(event);
        setRegion({ left: Math.min(origin.x, next.x), top: Math.min(origin.y, next.y), width: Math.abs(origin.x - next.x), height: Math.abs(origin.y - next.y) });
      }}
      onLostPointerCapture={() => { start.current = null; }}>
      <canvas ref={canvasRef} aria-label="Ảnh trang PDF" style={{ display: 'block', width: '100%', height: 'auto' }} />
      {validRegion && <span aria-hidden="true" style={{ position: 'absolute', pointerEvents: 'none', left: region.left + '%', top: region.top + '%', width: width + '%', height: height + '%', border: '2px solid #0c6cff', background: '#0c6cff26', boxSizing: 'border-box' }} />}
    </div>
    {onApply && ready && <div className="row wrap">
      {([['left', 'Trái (%)'], ['top', 'Trên (%)'], ['width', 'Rộng (%)'], ['height', 'Cao (%)']] as const).map(([key, label]) =>
        <label className="field small" key={key}>{label}<input className="input" type="number" min={0} max={100} style={{ width: 83 }} value={Math.round(region[key])} disabled={saving || disabled}
          onChange={event => setRegion(previous => ({ ...previous, [key]: Math.min(100, Math.max(0, Number(event.target.value) || 0)) }))} /></label>)}
    </div>}
    {onApply && <div className="row wrap">
      <button className="btn sm primary" type="button" disabled={!validRegion || saving || disabled} onClick={() => void apply('replace')}>Thay ảnh câu bằng vùng chọn</button>
      <button className="btn sm" type="button" disabled={!validRegion || saving || disabled} onClick={() => void apply('append')}>Nối vùng chọn vào câu</button>
      {canInsert && <button className="btn sm" type="button" disabled={!validRegion || saving || disabled} onClick={() => void apply('insert')}>Tạo câu mới từ vùng chọn</button>}
      {saving && <span role="status">Đang lưu ảnh vùng chọn…</span>}
    </div>}
  </section>;
}
