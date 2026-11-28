import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
import { post } from '../../api';
import { Item, QuestionView, Review } from '../Question';
import { VerifySummary } from '../../utils/studySession';

const TOTAL_VERIFY_QUESTIONS = 3;

interface TopicVerifyStepProps {
  topicCode: string;
  topicName: string;
  grade: number;
  lastResult: VerifySummary | null;
  onCompleted: (summary: VerifySummary) => void;
  onEvidenceUpdated?: () => void;
  onBackToPractice: () => void;
}

type VerifyQuestion = Item & { genId?: string | null };

export function TopicVerifyStep({
  topicCode,
  topicName,
  grade,
  lastResult,
  onCompleted,
  onEvidenceUpdated,
  onBackToPractice,
}: TopicVerifyStepProps) {
  const [started, setStarted] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [outcomes, setOutcomes] = useState<boolean[]>([]);
  const [excludeIds, setExcludeIds] = useState<number[]>([]);
  const [item, setItem] = useState<VerifyQuestion | null>(null);
  const [resp, setResp] = useState<any>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [finished, setFinished] = useState<VerifySummary | null>(null);

  const loadQuestion = useCallback(
    async (idx: number, nextExclude: number[]) => {
      setLoading(true);
      setError(null);
      setResp(null);
      setReview(null);
      try {
        const res = await post<{ question: any }>('/api/practice/instant/next', {
          mode: 'topic',
          topic: topicCode,
          grade,
          excludeIds: nextExclude,
        });
        const q = res.question;
        setItem({
          qid: q.id,
          genId: q.genId ?? null,
          type: q.type,
          stem: q.stem,
          options: q.options ?? [],
          no: idx + 1,
          topic: q.topicName || topicName,
          level: q.level,
        });
        if (q.id && q.id > 0) {
          setExcludeIds((prev) => (prev.includes(q.id) ? prev : [...prev, q.id]));
        }
      } catch (e: any) {
        setError(e?.message || 'Chưa tải được câu hỏi kiểm chứng cho chuyên đề này.');
      } finally {
        setLoading(false);
      }
    },
    [grade, topicCode, topicName],
  );

  useEffect(() => {
    setStarted(false);
    setStepIdx(0);
    setOutcomes([]);
    setExcludeIds([]);
    setItem(null);
    setResp(null);
    setReview(null);
    setError(null);
    setFinished(null);
  }, [topicCode]);

  const startVerify = () => {
    setStarted(true);
    setFinished(null);
    setStepIdx(0);
    setOutcomes([]);
    setExcludeIds([]);
    loadQuestion(0, []);
  };

  const handleCheck = async () => {
    if (!item || checking) return;
    setChecking(true);
    setError(null);
    try {
      const res = await post<any>('/api/practice/instant/check', {
        qid: item.genId ? undefined : item.qid,
        genId: item.genId || undefined,
        response: resp,
        seconds: 25,
      });
      setReview({
        correctAnswer: res.correctAnswer,
        explanation: res.explanation,
        grade: {
          points: res.points,
          max: res.max,
          correct: res.correct,
          parts: res.parts ?? undefined,
        },
        diagnosis: res.diagnosis,
      });
      const nextOutcomes = [...outcomes, Boolean(res.correct)];
      setOutcomes(nextOutcomes);
      onEvidenceUpdated?.();

      if (nextOutcomes.length >= TOTAL_VERIFY_QUESTIONS) {
        const correct = nextOutcomes.filter(Boolean).length;
        const summary: VerifySummary = {
          correct,
          total: TOTAL_VERIFY_QUESTIONS,
          passed: correct >= 2,
          at: Date.now(),
        };
        setFinished(summary);
        onCompleted(summary);
      }
    } catch (e: any) {
      setError(e?.message || 'Không thể chấm câu kiểm chứng này.');
    } finally {
      setChecking(false);
    }
  };

  const handleNext = () => {
    const next = stepIdx + 1;
    setStepIdx(next);
    loadQuestion(next, excludeIds);
  };

  if (!started) {
    return (
      <section className="tv-card" aria-label="Bước 4: Kiểm chứng nắm vững chuyên đề">
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <span className="slh-eyebrow">
              <ShieldCheck size={13} aria-hidden="true" />
              Bước 4 · Kiểm chứng nhanh
            </span>
            <h2 style={{ margin: '6px 0 4px', fontSize: 18 }}>
              Kiểm chứng kiến thức: {topicName}
            </h2>
            <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>
              Hoàn thành {TOTAL_VERIFY_QUESTIONS} câu hỏi chọn lọc để xác nhận em đã nắm vững chuyên đề. Đạt từ 2/{TOTAL_VERIFY_QUESTIONS} câu đúng để hoàn tất phiên học.
            </p>
          </div>
          {lastResult && (
            <span className={`conf-pill ${lastResult.passed ? 'is-high' : 'is-warn'}`}>
              Lần gần nhất: {lastResult.correct}/{lastResult.total} câu ({lastResult.passed ? 'Đạt' : 'Cần ôn thêm'})
            </span>
          )}
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn primary" onClick={startVerify}>
            <ShieldCheck size={15} aria-hidden="true" />
            <span>{lastResult ? 'Kiểm chứng lại (3 câu)' : 'Bắt đầu kiểm chứng (3 câu)'}</span>
            <ArrowRight size={14} aria-hidden="true" />
          </button>
          <button type="button" className="btn" onClick={onBackToPractice}>
            Quay lại luyện tập thêm
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="tv-card" aria-label="Phiên kiểm chứng 3 câu">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <span className="slh-eyebrow">
            <ShieldCheck size={13} aria-hidden="true" />
            Kiểm chứng · Câu {Math.min(stepIdx + 1, TOTAL_VERIFY_QUESTIONS)}/{TOTAL_VERIFY_QUESTIONS}
          </span>
        </div>
        <div className="tv-dots" aria-label="Tiến độ 3 câu kiểm chứng">
          {Array.from({ length: TOTAL_VERIFY_QUESTIONS }).map((_, i) => {
            const done = i < outcomes.length;
            const cls = done
              ? outcomes[i]
                ? 'is-ok'
                : 'is-bad'
              : i === stepIdx
              ? 'is-current'
              : '';
            return <span key={i} className={`tv-dot ${cls}`} />;
          })}
        </div>
      </div>

      {error && (
        <div className="ss-callout-box" role="alert">
          {error}{' '}
          <button type="button" className="su-link" onClick={() => loadQuestion(stepIdx, excludeIds)}>
            Thử tải lại
          </button>
        </div>
      )}

      {loading && <div className="muted">Đang tải câu hỏi kiểm chứng…</div>}

      {!loading && item && (
        <>
          <QuestionView
            item={item}
            response={resp}
            onChange={review ? undefined : setResp}
            review={review}
          />

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            {!review ? (
              <button
                type="button"
                className="btn primary"
                disabled={checking || resp === null || resp === undefined || resp === ''}
                onClick={handleCheck}
              >
                {checking ? 'Đang chấm…' : 'Kiểm tra đáp án'}
              </button>
            ) : !finished ? (
              <button type="button" className="btn primary" onClick={handleNext}>
                <span>Câu kiểm chứng tiếp theo</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </>
      )}

      {finished && (
        <div
          className="slh-continue-box"
          style={{
            borderColor: finished.passed ? 'var(--good)' : 'var(--warn)',
            background: finished.passed ? 'var(--good-soft)' : 'var(--warn-soft)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {finished.passed ? (
              <CheckCircle2 size={20} style={{ color: 'var(--good)', flexShrink: 0 }} aria-hidden="true" />
            ) : (
              <XCircle size={20} style={{ color: 'var(--warn)', flexShrink: 0 }} aria-hidden="true" />
            )}
            <div>
              <strong style={{ display: 'block', fontSize: 14.5 }}>
                {finished.passed
                  ? `Đạt kiểm chứng (${finished.correct}/${finished.total} câu đúng)`
                  : `Chưa đạt kiểm chứng (${finished.correct}/${finished.total} câu đúng)`}
              </strong>
              <span className="tiny muted">
                {finished.passed
                  ? 'Kết quả đã được ghi nhận vào hồ sơ năng lực và lưu tiến độ phiên học.'
                  : 'Em nên xem lại ví dụ và luyện thêm vài câu rồi kiểm chứng lại nhé.'}
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn sm" onClick={startVerify}>
              <RefreshCw size={13} aria-hidden="true" />
              <span>Làm bộ 3 câu mới</span>
            </button>
            {!finished.passed && (
              <button type="button" className="btn primary sm" onClick={onBackToPractice}>
                Luyện thêm
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
