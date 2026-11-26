// Kiểm định tự động ma trận đề thi chuẩn Tốt nghiệp THPT 2025 (GDPT 2018)
// Cấu trúc chuẩn Bộ GD&ĐT: 12 câu Phần I (MCQ) · 4 câu Phần II (Đúng/Sai) · 6 câu Phần III (Trả lời ngắn) = 22 câu / 90 phút.

export type MatrixItemInput = {
  qid?: number;
  type: 'mcq' | 'tf' | 'short' | string;
  topic?: string | null;
  form?: string | null;
  level?: number;
};

export type TopicMetaLike = {
  code: string;
  strand?: 'DS' | 'HH' | 'TK' | string;
  grade?: number;
  name?: string;
};

export type MatrixCheckStatus = 'pass' | 'warn' | 'fail';

export type MatrixCheckItem = {
  id: string;
  label: string;
  status: MatrixCheckStatus;
  detail: string;
};

export type Thpt2025ValidationReport = {
  score: number;
  status: 'ready' | 'warn' | 'incomplete';
  headline: string;
  counts: { mcq: number; tf: number; short: number; total: number };
  levelPct: { 1: number; 2: number; 3: number };
  strandCounts: { DS: number; HH: number; TK: number };
  checks: MatrixCheckItem[];
};

const OFFICIAL_COUNTS = { mcq: 12, tf: 4, short: 6, total: 22 };

export function validateThpt2025Matrix(
  items: MatrixItemInput[],
  durationMin: number,
  topics: TopicMetaLike[] = [],
): Thpt2025ValidationReport {
  const list = Array.isArray(items) ? items : [];
  const counts = { mcq: 0, tf: 0, short: 0, total: list.length };
  const lv = { 1: 0, 2: 0, 3: 0 };
  const strandCounts = { DS: 0, HH: 0, TK: 0 };
  const formFreq: Record<string, number> = {};
  const topicByCode = new Map(topics.map((t) => [t.code, t]));

  for (const it of list) {
    if (it.type === 'mcq') counts.mcq++;
    else if (it.type === 'tf') counts.tf++;
    else if (it.type === 'short') counts.short++;

    const l = Number(it.level);
    if (l === 1 || l === 2 || l === 3) lv[l]++;

    const tMeta = it.topic ? topicByCode.get(it.topic) : undefined;
    const strand = tMeta?.strand;
    if (strand === 'DS' || strand === 'HH' || strand === 'TK') {
      strandCounts[strand]++;
    }

    if (it.form) {
      formFreq[it.form] = (formFreq[it.form] ?? 0) + 1;
    }
  }

  const total = list.length;
  const levelPct = {
    1: total ? Math.round((lv[1] / total) * 100) : 0,
    2: total ? Math.round((lv[2] / total) * 100) : 0,
    3: total ? Math.round((lv[3] / total) * 100) : 0,
  };

  const checks: MatrixCheckItem[] = [];

  // 1. Cấu trúc 3 phần chuẩn 2025 (12 / 4 / 6)
  const exactStructure =
    counts.mcq === OFFICIAL_COUNTS.mcq &&
    counts.tf === OFFICIAL_COUNTS.tf &&
    counts.short === OFFICIAL_COUNTS.short;
  const hasAllParts = counts.mcq > 0 && counts.tf > 0 && counts.short > 0;
  checks.push({
    id: 'structure_3parts',
    label: 'Cấu trúc 3 phần THPT 2025 (12 · 4 · 6)',
    status: exactStructure ? 'pass' : hasAllParts ? 'warn' : 'fail',
    detail: exactStructure
      ? 'Đạt chuẩn 12 TN · 4 Đúng/Sai · 6 Trả lời ngắn (10,0 điểm).'
      : `Hiện có ${counts.mcq} TN · ${counts.tf} Đ/S · ${counts.short} TLN (chuẩn: 12 · 4 · 6).`,
  });

  // 2. Thời lượng làm bài
  const isOfficialLen = total === 22;
  const durOk = isOfficialLen ? durationMin === 90 : durationMin >= Math.max(15, total * 2) && durationMin <= Math.max(45, total * 6);
  checks.push({
    id: 'duration',
    label: 'Thời lượng & nhịp thi',
    status: durOk ? 'pass' : 'warn',
    detail: isOfficialLen
      ? durationMin === 90
        ? 'Chuẩn 90 phút cho đề 22 câu.'
        : `Đề 22 câu đang đặt ${durationMin} phút (khuyến nghị 90 phút).`
      : `${durationMin} phút cho ${total} câu (~${total ? (durationMin / total).toFixed(1) : '0'} phút/câu).`,
  });

  // 3. Phân bổ nhận thức (NB ~40%, TH ~30%, VD ~30%)
  const nbDiff = Math.abs(levelPct[1] - 40);
  const thDiff = Math.abs(levelPct[2] - 30);
  const vdDiff = Math.abs(levelPct[3] - 30);
  const levelBalanced = total >= 6 && nbDiff <= 15 && thDiff <= 15 && vdDiff <= 15;
  const levelHasAll = lv[1] > 0 && lv[2] > 0 && lv[3] > 0;
  checks.push({
    id: 'cognitive_balance',
    label: 'Phân bổ Biết / Hiểu / Vận dụng (40·30·30)',
    status: levelBalanced ? 'pass' : levelHasAll ? 'warn' : 'fail',
    detail: `Thực tế ${levelPct[1]}% NB · ${levelPct[2]}% TH · ${levelPct[3]}% VD.`,
  });

  // 4. Độ phủ 3 mạch kiến thức GDPT 2018 (DS / HH / TK)
  const coveredStrands = [strandCounts.DS > 0, strandCounts.HH > 0, strandCounts.TK > 0].filter(Boolean).length;
  const hasTopicsMeta = topics.length > 0;
  checks.push({
    id: 'strand_coverage',
    label: 'Độ phủ 3 mạch kiến thức (ĐS · HH · TK)',
    status: !hasTopicsMeta ? 'warn' : coveredStrands === 3 ? 'pass' : coveredStrands === 2 ? 'warn' : 'fail',
    detail: hasTopicsMeta
      ? `ĐS & GT: ${strandCounts.DS} · Hình học: ${strandCounts.HH} · TK & XS: ${strandCounts.TK}.`
      : 'Chưa đủ siêu dữ liệu mạch kiến thức.',
  });

  // 5. Đa dạng Dạng bài Tầng 4
  const maxSameForm = Object.values(formFreq).reduce((m, n) => Math.max(m, n), 0);
  const repeatedForms = Object.entries(formFreq)
    .filter(([, n]) => n >= 4)
    .map(([code, n]) => `${code} (${n} câu)`);
  checks.push({
    id: 'form_diversity',
    label: 'Độ phủ Dạng bài Tầng 4',
    status: total === 0 ? 'fail' : maxSameForm <= 3 ? 'pass' : 'warn',
    detail:
      total === 0
        ? 'Chưa có câu hỏi nào trong đề.'
        : repeatedForms.length === 0
          ? `Phân bổ đồng đều (tối đa ${maxSameForm || 1} câu/dạng bài).`
          : `Lặp nhiều ở dạng: ${repeatedForms.slice(0, 2).join(', ')}.`,
  });

  const weights = { pass: 20, warn: 11, fail: 0 };
  const score = checks.reduce((acc, c) => acc + weights[c.status], 0);
  const hasFail = checks.some((c) => c.status === 'fail');
  const status: 'ready' | 'warn' | 'incomplete' =
    score >= 85 && !hasFail ? 'ready' : score >= 50 ? 'warn' : 'incomplete';
  const headline =
    status === 'ready'
      ? 'Đạt chuẩn ma trận Tốt nghiệp THPT 2025'
      : status === 'warn'
        ? 'Cơ bản ổn — nên tinh chỉnh thêm để khớp chuẩn 2025'
        : 'Chưa đạt cấu trúc đề chuẩn 2025';

  return {
    score,
    status,
    headline,
    counts,
    levelPct,
    strandCounts,
    checks,
  };
}
