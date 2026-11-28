/**
 * Dữ liệu thuần cho Bản đồ câu trả lời (Answer Map) và Luyện khắc phục trực tiếp sau bài thi.
 * Chỉ sử dụng khi answersVisible === true.
 */

export type AnswerTileStatus = 'right' | 'half' | 'wrong' | 'blank';

export interface AnswerMapTile {
  qid: number;
  no: number;
  index: number;
  type: 'mcq' | 'tf' | 'short';
  topic?: string | null;
  status: AnswerTileStatus;
  points: number;
  max: number;
}

export interface AnswerMapPartGroup {
  type: 'mcq' | 'tf' | 'short';
  partCode: 'I' | 'II' | 'III';
  title: string;
  tiles: AnswerMapTile[];
  right: number;
  half: number;
  wrong: number;
  blank: number;
}

export interface RemediationPlan {
  missedQids: number[];
  weakTopics: { topic: string; name: string; ratio: number; wrong: number; total: number }[];
  hasRemediation: boolean;
}

const PART_META: Record<'mcq' | 'tf' | 'short', { partCode: 'I' | 'II' | 'III'; title: string }> = {
  mcq: { partCode: 'I', title: 'Phần I · Trắc nghiệm 4 lựa chọn' },
  tf: { partCode: 'II', title: 'Phần II · Đúng / Sai' },
  short: { partCode: 'III', title: 'Phần III · Trả lời ngắn' },
};

export function resolveAnswerStatus(resultItem: any): AnswerTileStatus {
  if (!resultItem) return 'blank';
  if (resultItem.grade?.correct) return 'right';
  if (resultItem.diagnosis?.kind === 'blank') return 'blank';
  if ((resultItem.grade?.points ?? 0) > 0) return 'half';
  return 'wrong';
}

export function buildAnswerMapGroups(
  items: { qid: number; no?: number; type: string; topic?: string | null }[],
  resultItems: any[],
): AnswerMapPartGroup[] {
  const byQ = new Map<number, any>();
  for (const r of resultItems ?? []) {
    byQ.set(r.qid, r);
  }

  const buckets: Record<'mcq' | 'tf' | 'short', AnswerMapTile[]> = {
    mcq: [],
    tf: [],
    short: [],
  };

  items.forEach((it, index) => {
    const type: 'mcq' | 'tf' | 'short' =
      it.type === 'tf' ? 'tf' : it.type === 'short' ? 'short' : 'mcq';
    const entry = byQ.get(it.qid);
    const status = resolveAnswerStatus(entry);
    buckets[type].push({
      qid: it.qid,
      no: it.no ?? buckets[type].length + 1,
      index,
      type,
      topic: it.topic ?? null,
      status,
      points: Number(entry?.grade?.points ?? 0),
      max: Number(entry?.grade?.max ?? 0),
    });
  });

  const out: AnswerMapPartGroup[] = [];
  for (const type of ['mcq', 'tf', 'short'] as const) {
    const tiles = buckets[type];
    if (!tiles.length) continue;
    let right = 0;
    let half = 0;
    let wrong = 0;
    let blank = 0;
    for (const tile of tiles) {
      if (tile.status === 'right') right++;
      else if (tile.status === 'half') half++;
      else if (tile.status === 'wrong') wrong++;
      else blank++;
    }
    out.push({
      type,
      partCode: PART_META[type].partCode,
      title: PART_META[type].title,
      tiles,
      right,
      half,
      wrong,
      blank,
    });
  }

  return out;
}

export function buildRemediationPlan(
  items: { qid: number; type: string; topic?: string | null }[],
  result: {
    items?: any[];
    topics?: { topic: string; name: string; ratio: number; wrong?: number; total?: number }[];
  } | null | undefined,
): RemediationPlan {
  if (!result || !Array.isArray(result.items) || result.items.length === 0) {
    return { missedQids: [], weakTopics: [], hasRemediation: false };
  }

  const byQ = new Map<number, any>();
  for (const r of result.items) byQ.set(r.qid, r);

  const missedQids: number[] = [];
  for (const it of items ?? []) {
    const status = resolveAnswerStatus(byQ.get(it.qid));
    if (status !== 'right') missedQids.push(it.qid);
  }

  const weakTopics = (result.topics ?? [])
    .filter((t) => Number(t.ratio) < 0.75)
    .sort((a, b) => a.ratio - b.ratio)
    .slice(0, 3)
    .map((t) => ({
      topic: t.topic,
      name: t.name,
      ratio: t.ratio,
      wrong: Number(t.wrong ?? 0),
      total: Number(t.total ?? 0),
    }));

  return {
    missedQids,
    weakTopics,
    hasRemediation: missedQids.length > 0 || weakTopics.length > 0,
  };
}
