import { useEffect, useRef, useState } from 'react';
import '../../topic-studio-compact.css';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Image as ImageIcon,
  Minus,
  Plus,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { download, getSessionToken } from '../../api';
import {
  clampReaderPage,
  clampReaderZoom,
  detectMaterialKind,
  formatFileSize,
  materialKindLabel,
  TopicMaterialMeta,
  ZOOM_STEP,
} from '../../utils/topicMaterialHelpers';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface TopicMaterialReaderProps {
  material: TopicMaterialMeta | null;
  loading?: boolean;
  topicName: string;
  onGoPractice?: () => void;
  canUpload?: boolean;
  onTriggerUpload?: () => void;
  uploading?: boolean;
}

export function TopicMaterialReader({
  material,
  loading = false,
  topicName,
  onGoPractice,
  canUpload = false,
  onTriggerUpload,
  uploading = false,
}: TopicMaterialReaderProps) {
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [numPages, setNumPages] = useState<number>(material?.pageCount ?? 1);
  const [pageNum, setPageNum] = useState<number>(1);
  const [zoom, setZoom] = useState<number>(100);
  const [docLoading, setDocLoading] = useState<boolean>(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [imageObjectUrl, setImageObjectUrl] = useState<string | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(780);
  const [reloadTick, setReloadTick] = useState<number>(0);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<any>(null);

  const kind = material ? detectMaterialKind(material.mime, material.fileName) : 'other';

  // Track stage width so 100% zoom always fits the paper comfortably inside the viewport
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width;
      if (w && w > 0) {
        setContainerWidth(Math.min(1000, Math.max(1, Math.floor(w))));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [material?.url, loading]);

  // Reset pagination/zoom when switching topic or file
  useEffect(() => {
    setPageNum(1);
    setZoom(100);
    setDocError(null);
  }, [material?.url]);

  // Fetch authenticated PDF / image bytes
  useEffect(() => {
    if (!material) {
      setPdfDoc(null);
      setImageObjectUrl(null);
      setDocLoading(false);
      setDocError(null);
      return;
    }

    let cancelled = false;
    let activePdf: any = null;
    let createdObjUrl: string | null = null;
    const ctrl = new AbortController();

    async function loadDocument() {
      if (!material) return;
      setDocLoading(true);
      setDocError(null);
      setPdfDoc(null);
      setImageObjectUrl(null);
      try {
        const headers: Record<string, string> = {};
        const token = getSessionToken();
        if (token) headers['authorization'] = `Bearer ${token}`;

        const res = await fetch(material.url, {
          headers,
          credentials: 'include',
          signal: ctrl.signal,
        });
        if (!res.ok) {
          throw new Error('Không thể tải tài liệu học tập. Vui lòng thử lại.');
        }

        if (kind === 'pdf') {
          const buf = await res.arrayBuffer();
          if (cancelled) return;
          const loadingTask = pdfjsLib.getDocument({
            data: new Uint8Array(buf),
            isEvalSupported: false,
            useSystemFonts: true,
          });
          const doc = await loadingTask.promise;
          if (cancelled) {
            doc.destroy().catch(() => {});
            return;
          }
          activePdf = doc;
          setPdfDoc(doc);
          setNumPages(doc.numPages || 1);
          setPageNum(1);
        } else if (kind === 'image') {
          const blob = await res.blob();
          if (cancelled) return;
          createdObjUrl = URL.createObjectURL(blob);
          setImageObjectUrl(createdObjUrl);
          setNumPages(1);
          setPageNum(1);
        } else {
          throw new Error('Định dạng tệp chưa hỗ trợ xem trực tiếp.');
        }
      } catch (err: any) {
        if (cancelled || err?.name === 'AbortError') return;
        setDocError(err?.message || 'Không thể hiển thị tài liệu.');
      } finally {
        if (!cancelled) setDocLoading(false);
      }
    }

    loadDocument();
    return () => {
      cancelled = true;
      ctrl.abort();
      if (activePdf) activePdf.destroy().catch(() => {});
      if (createdObjUrl) URL.revokeObjectURL(createdObjUrl);
    };
  }, [material?.url, kind, reloadTick]);

  // Render active PDF page sharply onto Hi-DPI canvas
  useEffect(() => {
    if (!pdfDoc || kind !== 'pdf' || docLoading || loading) return;
    let cancelled = false;

    async function renderPage() {
      const canvas = canvasRef.current;
      if (!canvas || !pdfDoc) return;
      try {
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
          renderTaskRef.current = null;
        }
        const safePage = clampReaderPage(pageNum, pdfDoc.numPages);
        const page = await pdfDoc.getPage(safePage);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const fitScale = containerWidth / Math.max(1, baseViewport.width);
        const scale = fitScale * (zoom / 100);
        const viewport = page.getViewport({ scale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, viewport.width, viewport.height);

        const task = page.render({ canvasContext: ctx, viewport });
        renderTaskRef.current = task;
        await task.promise;
        renderTaskRef.current = null;
      } catch (err: any) {
        if (err?.name === 'RenderingCancelledException' || cancelled) return;
        setDocError('Không thể hiển thị trang này. Hãy thử tải lại.');
      }
    }

    renderPage();
    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
    };
  }, [pdfDoc, pageNum, zoom, containerWidth, kind, docLoading, loading]);

  const handleDownload = async () => {
    if (!material) return;
    const sep = material.url.includes('?') ? '&' : '?';
    try {
      await download(`${material.url}${sep}download=1`, material.fileName);
    } catch {
      /* api helper handles feedback */
    }
  };

  if (loading) {
    return (
      <section className="tdoc-shell" aria-label="Đang tải tài liệu học tập">
        <div className="tdoc-empty">
          <div className="tdoc-spinner" aria-hidden="true" />
          <p className="tdoc-empty-sub">Đang tải tài liệu chuyên đề…</p>
        </div>
      </section>
    );
  }

  if (!material) {
    return (
      <section className="tdoc-shell" aria-label="Tài liệu kiến thức chuyên đề">
        <div className="tdoc-empty">
          <div className="tdoc-empty-icon" aria-hidden="true">
            <FileText size={26} />
          </div>
          <h2 className="tdoc-empty-title">Chưa có tài liệu kiến thức</h2>
          <p className="tdoc-empty-sub">
            Tài liệu học tập cho chuyên đề <strong>{topicName}</strong> sẽ hiển thị trực tiếp tại đây ngay khi quản trị viên tải lên.
          </p>
          <div className="tdoc-empty-actions">
            {canUpload && onTriggerUpload && (
              <button
                type="button"
                className="btn primary sm"
                onClick={onTriggerUpload}
                disabled={uploading}
              >
                <Upload size={14} aria-hidden="true" />
                <span>{uploading ? 'Đang tải lên…' : 'Tải lên tài liệu PDF'}</span>
              </button>
            )}
            {onGoPractice && (
              <button type="button" className="btn sm" onClick={onGoPractice}>
                Chuyển sang Luyện tập
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  const totalPages = kind === 'pdf' ? Math.max(1, numPages || material.pageCount || 1) : 1;

  return (
    <section className="tdoc-shell" aria-label={`Tài liệu: ${material.fileName}`}>
      {/* Document Reader Toolbar */}
      <div className="tdoc-toolbar">
        <div className="tdoc-file-meta">
          <span className={`tdoc-file-ico is-${kind}`} aria-hidden="true">
            {kind === 'image' ? <ImageIcon size={17} /> : <FileText size={17} />}
          </span>
          <div className="tdoc-file-copy">
            <div className="tdoc-file-name" title={material.fileName}>
              {material.fileName}
            </div>
            <div className="tdoc-file-sub tabular-nums">
              <span>Tài liệu học tập</span>
              <span aria-hidden="true">·</span>
              <span>{materialKindLabel(material.mime, material.fileName)}</span>
              {material.size > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{formatFileSize(material.size)}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="tdoc-controls">
          {kind === 'pdf' && (
            <div className="tdoc-ctrl-group" role="group" aria-label="Chuyển trang tài liệu">
              <button
                type="button"
                className="tdoc-icon-btn"
                disabled={pageNum <= 1 || docLoading}
                onClick={() => setPageNum((p) => clampReaderPage(p - 1, totalPages))}
                aria-label="Trang trước"
                title="Trang trước"
              >
                <ChevronLeft size={15} aria-hidden="true" />
              </button>
              <span className="tdoc-page-counter tabular-nums" aria-live="polite">
                {pageNum} / {totalPages}
              </span>
              <button
                type="button"
                className="tdoc-icon-btn"
                disabled={pageNum >= totalPages || docLoading}
                onClick={() => setPageNum((p) => clampReaderPage(p + 1, totalPages))}
                aria-label="Trang sau"
                title="Trang sau"
              >
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="tdoc-ctrl-group" role="group" aria-label="Phóng to thu nhỏ tài liệu">
            <button
              type="button"
              className="tdoc-icon-btn"
              disabled={zoom <= 70 || docLoading}
              onClick={() => setZoom((z) => clampReaderZoom(z - ZOOM_STEP))}
              aria-label="Thu nhỏ"
              title="Thu nhỏ"
            >
              <Minus size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="tdoc-zoom-label tabular-nums"
              onClick={() => setZoom(100)}
              title="Đặt lại tỉ lệ 100%"
              aria-label={`Tỉ lệ hiển thị ${zoom} phần trăm, nhấn để đặt lại 100%`}
            >
              {zoom}%
            </button>
            <button
              type="button"
              className="tdoc-icon-btn"
              disabled={zoom >= 180 || docLoading}
              onClick={() => setZoom((z) => clampReaderZoom(z + ZOOM_STEP))}
              aria-label="Phóng to"
              title="Phóng to"
            >
              <Plus size={14} aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            className="tdoc-download-btn"
            onClick={handleDownload}
            title="Tải xuống tài liệu"
            aria-label="Tải xuống tài liệu"
          >
            <Download size={14} aria-hidden="true" />
            <span>Tải về</span>
          </button>
        </div>
      </div>

      {/* Document Reading Stage */}
      <div className="tdoc-stage" ref={stageRef}>
        {docError ? (
          <div className="tdoc-empty is-compact">
            <p className="tdoc-empty-sub">{docError}</p>
            <button
              type="button"
              className="btn sm"
              onClick={() => setReloadTick((t) => t + 1)}
            >
              <RotateCcw size={13} aria-hidden="true" />
              <span>Tải lại tài liệu</span>
            </button>
          </div>
        ) : docLoading ? (
          <div className="tdoc-empty is-compact">
            <div className="tdoc-spinner" aria-hidden="true" />
            <p className="tdoc-empty-sub">Đang mở tài liệu…</p>
          </div>
        ) : kind === 'pdf' ? (
          <div className="tdoc-paper-wrap">
            <div className="tdoc-paper">
              <canvas
                ref={canvasRef}
                className="tdoc-pdf-canvas"
                aria-label={`Nội dung trang ${pageNum} của ${material.fileName}`}
              />
            </div>
            <div className="tdoc-page-foot tabular-nums">
              <span>Trang {pageNum} / {totalPages}</span>
            </div>
          </div>
        ) : imageObjectUrl ? (
          <div className="tdoc-paper-wrap">
            <div className="tdoc-paper is-image">
              <img
                src={imageObjectUrl}
                alt={material.title || material.fileName}
                className="tdoc-image-view"
                style={{ width: `${Math.round(containerWidth * (zoom / 100))}px` }}
                referrerPolicy="no-referrer"
              />
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
