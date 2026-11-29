import { FolderPlus, Trash2 } from 'lucide-react';
import { Meta } from '../kit';
import { DetailedMatrix, type MatrixCell } from './DetailedMatrix';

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
  cells?: MatrixCell[];
  strictFresh?: boolean;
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
  const total = Object.values(bp.counts).reduce((sum, count) => sum + count, 0);
  const validCounts = total > 0 && (['mcq', 'tf', 'short'] as const).every((type, i) => Number.isInteger(bp.counts[type] ?? 0) && (bp.counts[type] ?? 0) >= 0 && (bp.counts[type] ?? 0) <= [60, 20, 20][i]);
  const levelTotal = [1, 2, 3].reduce((sum, lv) => sum + (bp.levels[lv] ?? 0), 0);
  const validLevels = levelTotal === 100 && [1, 2, 3].every(lv => Number.isFinite(bp.levels[lv] ?? 0) && (bp.levels[lv] ?? 0) >= 0 && (bp.levels[lv] ?? 0) <= 100);
  const valid = validCounts && validLevels && Number.isInteger(bp.durationMin) && bp.durationMin >= 5 && bp.durationMin <= 300 && Number.isInteger(variants) && variants >= 1 && variants <= 12;
  return (
    <div className="inspector-body stack" style={{ gap: 14 }}>
      <div className="row wrap"><button className={`btn sm ${bp.cells===undefined?'primary':''}`} onClick={()=>{const {cells,strictFresh,...rest}=bp;onChangeBp(rest);}}>Tạo đề nhanh</button><button className={`btn sm ${bp.cells!==undefined?'primary':''}`} onClick={()=>onChangeBp({...bp,cells:bp.cells??[]})}>Ma trận chi tiết</button></div>
      {bp.cells !== undefined ? <>
        <div className="grid-2"><label className="field">Thời gian (phút)<input className="input" type="number" min={5} max={300} value={bp.durationMin} onChange={e=>onChangeBp({...bp,durationMin:Number(e.target.value)})}/></label><label className="field">Số mã đề<input className="input" type="number" min={1} max={12} value={variants} onChange={e=>onChangeVariants(Number(e.target.value))}/></label></div>
        <DetailedMatrix meta={meta} cells={bp.cells} strictFresh={!!bp.strictFresh} onChange={cells=>{const counts={mcq:0,tf:0,short:0};cells.forEach(c=>counts[c.type]+=c.count);onChangeBp({...bp,cells,counts});}} onStrict={strictFresh=>onChangeBp({...bp,strictFresh})} busy={busy} duration={bp.durationMin} variants={variants} onGenerate={()=>onGenerate()}/>
        <div className="row wrap"><input className="input" placeholder="Tên mẫu ma trận mới…" value={templateName} onChange={e=>onChangeTemplateName(e.target.value)}/><button className="btn sm" disabled={busy||!templateName.trim()||!bp.cells.length} onClick={onSaveTemplate}>Lưu mẫu chi tiết</button></div>
        {(templates??[]).map(b=><div className="row between" key={b.id}><span>{b.name}</span><button className="btn sm" onClick={()=>onApplySavedBlueprint(b.blueprint)}>Dùng mẫu</button></div>)}
      </> : <>

      <div className="composer-generate row between wrap">
        <span>{total} câu · {bp.durationMin} phút</span>
        <button type="button" className="btn primary" disabled={busy || !valid} onClick={() => onGenerate()}>
          {busy ? 'Đang sinh đề…' : 'Sinh đề từ cấu trúc này'}
        </button>
      </div>
      {!valid && <p className="small" role="status" style={{ color: 'var(--warn)' }}>Kiểm tra cấu trúc: ít nhất 1 câu, tổng tỷ lệ mức độ 100%, thời gian 5–300 phút và 1–12 mã đề.</p>}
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
              aria-pressed={preset === k}
              onClick={() => onApplyPreset(k)}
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
        <div className="row wrap" aria-label="Chọn nhanh phạm vi lớp">
          {[10, 11, 12].map(grade => {
            const codes = meta.topics.filter(t => Number(t.grade) === grade).map(t => t.code);
            const active = codes.length > 0 && codes.length === bp.topics.length && codes.every(code => bp.topics.includes(code));
            return <button key={grade} type="button" className={`btn sm ${active ? 'primary' : ''}`} aria-pressed={active} disabled={!codes.length} onClick={() => onChangeBp({ ...bp, topics: codes })}>Lớp {grade}</button>;
          })}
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
            max={300}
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
            disabled={busy || !valid || !templateName.trim()}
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
      </>}
    </div>
  );
}
