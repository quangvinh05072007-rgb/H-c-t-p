import { FolderPlus, Trash2 } from 'lucide-react';
import { Meta } from '../kit';

export const EXAM_BUILDER_PRESETS = {
  official: {
    label: 'Đề tốt nghiệp chuẩn',
    counts: { mcq: 12, tf: 4, short: 6 },
    levels: { 1: 40, 2: 30, 3: 30 },
    durationMin: 90,
  },
  test45: {
    label: 'Kiểm tra 45 phút',
    counts: { mcq: 8, tf: 2, short: 3 },
    levels: { 1: 40, 2: 40, 3: 20 },
    durationMin: 45,
  },
  quiz15: {
    label: 'Kiểm tra 15 phút',
    counts: { mcq: 4, tf: 1, short: 2 },
    levels: { 1: 50, 2: 30, 3: 20 },
    durationMin: 15,
  },
} as const;

export type ExamBlueprintConfig = {
  counts: Record<string, number>;
  levels: Record<string, number>;
  durationMin: number;
  topics: string[];
};

interface ExamBuilderInspectorConfigProps {
  meta: Meta;
  preset: keyof typeof EXAM_BUILDER_PRESETS | 'custom';
  onApplyPreset: (key: keyof typeof EXAM_BUILDER_PRESETS) => void;
  onSetPreset: (preset: keyof typeof EXAM_BUILDER_PRESETS | 'custom') => void;
  bp: ExamBlueprintConfig;
  onChangeBp: (next: ExamBlueprintConfig) => void;
  variants: number;
  onChangeVariants: (v: number) => void;
  activeCodeVariant: string;
  onChangeActiveCodeVariant: (code: string) => void;
  busy: boolean;
  onGenerate: (overrideBp?: ExamBlueprintConfig) => void;
  templates: any[] | undefined;
  templateName: string;
  onChangeTemplateName: (name: string) => void;
  templateShared: boolean;
  onChangeTemplateShared: (shared: boolean) => void;
  onSaveTemplate: () => void;
  onApplySavedBlueprint: (bp: any) => void;
  onDeleteBlueprint: (id: number) => void;
}

export function ExamBuilderInspectorConfig({
  meta,
  preset,
  onApplyPreset,
  onSetPreset,
  bp,
  onChangeBp,
  variants,
  onChangeVariants,
  activeCodeVariant,
  onChangeActiveCodeVariant,
  busy,
  onGenerate,
  templates,
  templateName,
  onChangeTemplateName,
  templateShared,
  onChangeTemplateShared,
  onSaveTemplate,
  onApplySavedBlueprint,
  onDeleteBlueprint,
}: ExamBuilderInspectorConfigProps) {
  return (
    <div className="inspector-body stack" style={{ gap: 14 }}>
      <div>
        <h3 style={{ margin: '0 0 8px', fontSize: 13.5, fontWeight: 700 }}>
          Mẫu cấu trúc nhanh
        </h3>
        <div className="config-presets-column">
          {(Object.keys(EXAM_BUILDER_PRESETS) as (keyof typeof EXAM_BUILDER_PRESETS)[]).map((k) => (
            <button
              type="button"
              key={k}
              className={`config-preset-btn ${preset === k ? 'active' : ''}`}
              onClick={() => {
                onApplyPreset(k);
                onGenerate({
                  counts: { ...EXAM_BUILDER_PRESETS[k].counts },
                  levels: { ...EXAM_BUILDER_PRESETS[k].levels },
                  durationMin: EXAM_BUILDER_PRESETS[k].durationMin,
                  topics: bp.topics,
                });
              }}
            >
              <strong>{EXAM_BUILDER_PRESETS[k].label}</strong>
              <small className="tabular-nums">
                {EXAM_BUILDER_PRESETS[k].durationMin}p ·{' '}
                {Object.values(EXAM_BUILDER_PRESETS[k].counts).reduce((a, b) => a + b, 0)} câu
              </small>
            </button>
          ))}
        </div>
      </div>

      <div className="stack" style={{ gap: 6 }}>
        <label className="small strong">Số câu mỗi phần</label>
        <div className="grid-3" style={{ gap: 6 }}>
          <div>
            <span className="tiny muted">Phần I (TN)</span>
            <input
              className="input sm tabular-nums"
              type="number"
              min={0}
              max={60}
              value={bp.counts.mcq ?? 0}
              onChange={(e) => {
                onSetPreset('custom');
                onChangeBp({ ...bp, counts: { ...bp.counts, mcq: Number(e.target.value) } });
              }}
            />
          </div>
          <div>
            <span className="tiny muted">Phần II (Đ/S)</span>
            <input
              className="input sm tabular-nums"
              type="number"
              min={0}
              max={20}
              value={bp.counts.tf ?? 0}
              onChange={(e) => {
                onSetPreset('custom');
                onChangeBp({ ...bp, counts: { ...bp.counts, tf: Number(e.target.value) } });
              }}
            />
          </div>
          <div>
            <span className="tiny muted">Phần III (Ngắn)</span>
            <input
              className="input sm tabular-nums"
              type="number"
              min={0}
              max={20}
              value={bp.counts.short ?? 0}
              onChange={(e) => {
                onSetPreset('custom');
                onChangeBp({ ...bp, counts: { ...bp.counts, short: Number(e.target.value) } });
              }}
            />
          </div>
        </div>
      </div>

      <div className="stack" style={{ gap: 6 }}>
        <label className="small strong">Tỷ lệ mức độ (%) — NB / TH / VD</label>
        <div className="grid-3" style={{ gap: 6 }}>
          {[1, 2, 3].map((lv) => (
            <div key={lv}>
              <span className="tiny muted">{lv === 1 ? 'Biết' : lv === 2 ? 'Hiểu' : 'Vận dụng'}</span>
              <input
                className="input sm tabular-nums"
                type="number"
                min={0}
                max={100}
                value={bp.levels[lv] ?? 0}
                onChange={(e) => {
                  onSetPreset('custom');
                  onChangeBp({
                    ...bp,
                    levels: { ...bp.levels, [lv]: Number(e.target.value) },
                  });
                }}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="stack" style={{ gap: 6 }}>
        <div className="row between" style={{ alignItems: 'center' }}>
          <label className="small strong">
            Chuyên đề ({bp.topics.length === 0 ? 'Tất cả' : `${bp.topics.length} đã chọn`})
          </label>
          {bp.topics.length > 0 && (
            <button
              type="button"
              className="btn ghost sm"
              style={{ fontSize: 11.5 }}
              onClick={() => onChangeBp({ ...bp, topics: [] })}
            >
              Chọn tất cả
            </button>
          )}
        </div>
        <div className="topic-chip-scroll">
          {meta.topics.map((t) => {
            const checked = bp.topics.includes(t.code);
            return (
              <label key={t.code} className="topic-check-row">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    onChangeBp({
                      ...bp,
                      topics: checked
                        ? bp.topics.filter((x) => x !== t.code)
                        : [...bp.topics, t.code],
                    })
                  }
                />
                <span>
                  <b>L{t.grade}</b> · {t.name}
                </span>
              </label>
            );
          })}
        </div>
      </div>

      <div className="grid-2" style={{ gap: 8 }}>
        <div className="field">
          <label>Thời gian (phút)</label>
          <input
            className="input sm tabular-nums"
            type="number"
            min={5}
            value={bp.durationMin}
            onChange={(e) => onChangeBp({ ...bp, durationMin: Number(e.target.value) })}
          />
        </div>
        <div className="field">
          <label>Số mã đề trộn</label>
          <input
            className="input sm tabular-nums"
            type="number"
            min={1}
            max={12}
            value={variants}
            onChange={(e) => onChangeVariants(Number(e.target.value))}
          />
        </div>
      </div>

      <div className="field">
        <label>Mã đề xem trước trên giấy A4:</label>
        <div className="row" style={{ gap: 6 }}>
          {['101', '102', '103', '104'].map((code) => (
            <button
              key={code}
              type="button"
              className={`btn sm ${activeCodeVariant === code ? 'primary' : 'ghost'}`}
              onClick={() => onChangeActiveCodeVariant(code)}
            >
              {code}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        className="btn primary block"
        disabled={busy}
        onClick={() => onGenerate()}
      >
        {busy ? 'Đang tạo ma trận…' : 'Áp dụng & Sinh đề mới'}
      </button>

      <div className="stack" style={{ gap: 8, paddingTop: 10, borderTop: '1px solid var(--line)' }}>
        <h4 style={{ margin: 0, fontSize: 12.5, fontWeight: 700 }}>
          Thư viện mẫu ma trận ({templates?.length ?? 0})
        </h4>
        <div className="row" style={{ gap: 6 }}>
          <input
            className="input sm"
            style={{ flex: 1 }}
            value={templateName}
            onChange={(e) => onChangeTemplateName(e.target.value)}
            placeholder="Tên mẫu ma trận mới…"
          />
          <button
            type="button"
            className="btn sm"
            disabled={busy || !templateName.trim()}
            onClick={onSaveTemplate}
            title="Lưu cấu hình hiện tại thành mẫu"
          >
            <FolderPlus size={13} /> Lưu
          </button>
        </div>
        <label className="tiny row" style={{ gap: 6, color: 'var(--ink-3)' }}>
          <input
            type="checkbox"
            checked={templateShared}
            onChange={(e) => onChangeTemplateShared(e.target.checked)}
          />
          Chia sẻ mẫu này cho toàn trường
        </label>

        {(templates?.length ?? 0) > 0 && (
          <div className="stack" style={{ gap: 6 }}>
            {(templates ?? []).map((b: any) => (
              <div
                key={b.id}
                className="row between"
                style={{
                  padding: '7px 10px',
                  borderRadius: 8,
                  border: '1px solid var(--line)',
                  background: 'var(--surface-subtle)',
                  gap: 6,
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="tiny strong" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {b.name}
                  </div>
                  <div className="tiny muted">
                    {b.blueprint?.durationMin ?? 90}p ·{' '}
                    {Object.values(b.blueprint?.counts || {}).reduce((s: number, n: any) => s + Number(n || 0), 0)} câu
                    {b.shared ? ' · Chung trường' : ''}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn sm ghost"
                  onClick={() => onApplySavedBlueprint(b.blueprint)}
                >
                  Dùng
                </button>
                {b.mine && (
                  <button
                    type="button"
                    className="btn sm ghost"
                    onClick={() => onDeleteBlueprint(b.id)}
                    aria-label="Xóa mẫu"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
