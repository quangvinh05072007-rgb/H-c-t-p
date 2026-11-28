import { AtlasPageKicker } from '../../ui/AtlasWorkflows';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, Clock, Lightbulb, RotateCcw, Sparkles, XCircle } from 'lucide-react';
import { post } from '../../api';
import { MathText } from '../../ui/MathText';
import { ErrorBox, Loading, useApp, useRoute } from '../../ui/kit';

interface StreamQuestion {
  id: number;
  genId?: string | null;
  isGenerated?: boolean;
  type: 'mcq' | 'tf' | 'short';
  stem: string;
  options: string[];
  topic: string;
  topicName: string;
  form?: string | null;
  formName?: string | null;
  level: number;
  grade: number;
  strand?: string | null;
  hints?: string[];
}

interface StreamResult {
  correct: boolean;
  points: number;
  max: number;
  parts?: boolean[];
  correctAnswer: any;
  explanation: string;
  diagnosis?: { error?: string; hint?: string };
  pace?: { status: 'fast' | 'good' | 'slow'; label: string; targetSec: number; seconds: number };
  mastery?: { value: number; n: number } | null;
  formMastery?: { form: string; value: number; n: number } | null;
  isGenerated?: boolean;
  stats: {
    xp: number;
    streak: number;
    todayQuestions: number;
    todayCorrect: number;
  };
}

interface StreamHistoryItem {
  question: StreamQuestion;
  response: any;
  result: StreamResult;
  timeSpentSec: number;
}

function fmtElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

const TYPE_LABEL: Record<string, string> = {
  mcq: 'Trắc nghiệm',
  tf: 'Đúng / Sai',
  short: 'Trả lời ngắn',
};

const LEVEL_LABEL: Record<number, string> = {
  1: 'Nhận biết',
  2: 'Thông hiểu',
  3: 'Vận dụng',
};

export function EndlessPracticeStream({ initialTopic }: { initialTopic?: string }) {
  const { user, meta, toast } = useApp();
  const { query } = useRoute();
  const qTopic = query.get('topic') || initialTopic || 'all';
  const qForm = query.get('form') || '';

  const [mode, setMode] = useState<'adaptive' | 'weak' | 'review' | 'topic'>(() =>
    qTopic !== 'all' || qForm ? 'topic' : 'adaptive',
  );
  const [selectedGrade, setSelectedGrade] = useState<number | 'all'>('all');
  const [selectedTopic, setSelectedTopic] = useState<string>(qTopic);
  const [selectedForm, setSelectedForm] = useState<string>(qForm);

  const [currentQuestion, setCurrentQuestion] = useState<StreamQuestion | null>(null);
  const [history, setHistory] = useState<StreamHistoryItem[]>([]);
  const [answeredIds, setAnsweredIds] = useState<number[]>([]);

  const [response, setResponse] = useState<any>(null);
  const [startTime, setStartTime] = useState<number>(Date.now());
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [hintsRevealed, setHintsRevealed] = useState<number>(0);
  const [loadingNext, setLoadingNext] = useState<boolean>(false);
  const [checking, setChecking] = useState<boolean>(false);
  const [currentResult, setCurrentResult] = useState<StreamResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [sessionCorrect, setSessionCorrect] = useState<number>(0);
  const [sessionTotal, setSessionTotal] = useState<number>(0);
  const [userStreak, setUserStreak] = useState<number>(user.streak || 0);

  const activeCardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (loadingNext || currentResult || !currentQuestion) return;
    const id = window.setInterval(() => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - startTime) / 1000)));
    }, 1000);
    return () => window.clearInterval(id);
  }, [loadingNext, currentResult, currentQuestion, startTime]);

  const availableTopics = useMemo(() => {
    const all = meta?.topics ?? [];
    if (selectedGrade === 'all') return all;
    return all.filter((t) => t.grade === selectedGrade);
  }, [meta?.topics, selectedGrade]);

  const availableForms = useMemo(() => {
    if (selectedTopic === 'all') return [];
    const t = (meta?.topics ?? []).find((x) => x.code === selectedTopic);
    return t?.forms ?? [];
  }, [meta?.topics, selectedTopic]);

  const fetchNextQuestion = async (overrideExcludeIds?: number[], generateFresh = false) => {
    setLoadingNext(true);
    setError(null);
    setResponse(null);
    setCurrentResult(null);
    setHintsRevealed(0);
    setElapsedSec(0);
    setStartTime(Date.now());

    try {
      const exclude = overrideExcludeIds ?? answeredIds;
      const res = await post<{ question: StreamQuestion }>('/api/practice/instant/next', {
        mode,
        grade: selectedGrade === 'all' ? null : selectedGrade,
        topic: selectedTopic === 'all' ? null : selectedTopic,
        form: selectedForm || null,
        excludeIds: exclude,
        generate: generateFresh,
      });
      setCurrentQuestion(res.question);
      if (res.question.type === 'tf') {
        setResponse([null, null, null, null]);
      } else if (res.question.type === 'short') {
        setResponse('');
      } else {
        setResponse(null);
      }
      setTimeout(() => {
        activeCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 60);
    } catch (err: any) {
      setError(err.message || 'Không thể tải câu hỏi tiếp theo.');
    } finally {
      setLoadingNext(false);
    }
  };

  useEffect(() => {
    fetchNextQuestion([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, selectedGrade, selectedTopic, selectedForm]);

  const handleCheck = async () => {
    if (!currentQuestion) return;

    if (currentQuestion.type === 'mcq' && (response === null || response === undefined)) {
      toast('Vui lòng chọn 1 phương án trước khi chấm.');
      return;
    }
    if (currentQuestion.type === 'tf' && Array.isArray(response) && response.some((x) => x === null)) {
      toast('Vui lòng chọn Đúng hoặc Sai cho cả 4 ý.');
      return;
    }
    if (currentQuestion.type === 'short' && !String(response ?? '').trim()) {
      toast('Vui lòng nhập đáp án của bạn.');
      return;
    }

    setChecking(true);
    const timeSpentSec = Math.max(1, Math.round((Date.now() - startTime) / 1000));
    setElapsedSec(timeSpentSec);

    try {
      const res = await post<StreamResult>('/api/practice/instant/check', {
        qid: currentQuestion.id,
        genId: currentQuestion.genId ?? undefined,
        response,
        seconds: timeSpentSec,
      });

      setCurrentResult(res);
      setUserStreak(res.stats.streak);
      setSessionTotal((prev) => prev + 1);

      if (res.correct) {
        setSessionCorrect((prev) => {
          const next = prev + 1;
          if (next % 5 === 0) toast(`Đúng ${next} câu trong phiên luyện này!`);
          return next;
        });
      }

      if (currentQuestion.id > 0) {
        setAnsweredIds((prev) => [...prev, currentQuestion.id]);
      }
      setHistory((prev) => [
        { question: currentQuestion, response, result: res, timeSpentSec },
        ...prev,
      ]);
    } catch (err: any) {
      toast(err.message || 'Lỗi khi chấm câu trả lời.');
    } finally {
      setChecking(false);
    }
  };

  const accuracyPct = sessionTotal > 0 ? Math.round((sessionCorrect / sessionTotal) * 100) : null;

  return (
    <div className="ip-stage su-page atlas-domain">
      <header className="nx-header">
        <div className="nx-header-main">
          <AtlasPageKicker text="LEARNING / RÈN KỸ NĂNG"/><h1>Luyện nhanh</h1>
          <p className="nx-header-sub tabular-nums">
            {sessionTotal === 0
              ? 'Chấm ngay từng câu · Sinh biến thể mới và tự động lưu câu sai vào Sổ lỗi sai.'
              : `Đã làm ${sessionTotal} câu · Đúng ${sessionCorrect}${accuracyPct !== null ? ` (${accuracyPct}%)` : ''} · Chuỗi ${userStreak} ngày`}
          </p>
        </div>
      </header>

      {/* 4-Tier Targeting Toolbar */}
      <div className="ip-filter-row" role="region" aria-label="Bộ lọc luyện tức thì">
        <div className="seg" role="group" aria-label="Chế độ chọn câu">
          {(
            [
              ['adaptive', 'Theo năng lực'],
              ['weak', 'Chữa điểm yếu'],
              ['review', 'Ôn câu đến hạn'],
              ['topic', 'Theo chuyên đề'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={mode === key ? 'on' : ''}
              onClick={() => {
                setMode(key);
                if (key !== 'topic') {
                  setSelectedTopic('all');
                  setSelectedForm('');
                }
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <select
          className="ex-select"
          value={selectedGrade}
          onChange={(e) => {
            const next = e.target.value === 'all' ? 'all' : Number(e.target.value);
            setSelectedGrade(next);
            setSelectedTopic('all');
            setSelectedForm('');
          }}
          aria-label="Chọn khối lớp"
        >
          <option value="all">Mọi khối</option>
          <option value="12">Lớp 12</option>
          <option value="11">Lớp 11</option>
          <option value="10">Lớp 10</option>
        </select>

        <select
          className="ex-select"
          value={selectedTopic}
          onChange={(e) => {
            const next = e.target.value;
            setSelectedTopic(next);
            setSelectedForm('');
            if (next !== 'all') setMode('topic');
          }}
          aria-label="Chọn chuyên đề"
          style={{ maxWidth: 230 }}
        >
          <option value="all">Mọi chuyên đề</option>
          {availableTopics.map((t) => (
            <option key={t.code} value={t.code}>
              Lớp {t.grade} · {t.name}
            </option>
          ))}
        </select>

        {availableForms.length > 0 && (
          <select
            className="ex-select"
            value={selectedForm}
            onChange={(e) => setSelectedForm(e.target.value)}
            aria-label="Chọn dạng bài chuẩn"
            style={{ maxWidth: 240 }}
          >
            <option value="">Tất cả dạng bài</option>
            {availableForms.map((f) => (
              <option key={f.code} value={f.code}>
                {f.name}
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          className="btn sm"
          disabled={loadingNext || checking}
          onClick={() => fetchNextQuestion(undefined, true)}
          title="Sinh câu hỏi mới với số liệu khác theo đúng chuyên đề/dạng bài đang chọn"
        >
          <Sparkles size={14} aria-hidden="true" /> Sinh biến thể mới (∞)
        </button>
      </div>

      {/* Active Question Stage */}
      {error && <ErrorBox error={error} onRetry={() => fetchNextQuestion()} />}

      {loadingNext ? (
        <div className="ip-question-card" style={{ alignItems: 'center', padding: 48 }}>
          <Loading text="Đang chọn câu phù hợp với năng lực…" />
        </div>
      ) : currentQuestion ? (
        <article ref={activeCardRef} className="ip-question-card" aria-label={`Câu ${history.length + 1}`}>
          {/* Unboxed Clean Metadata Header (Zero-Pill) */}
          <div className="ip-meta-bar">
            <div className="ip-meta-line tabular-nums">
              <strong>Câu {sessionTotal + (currentResult ? 0 : 1)}</strong>
              <span aria-hidden="true">·</span>
              <span>{TYPE_LABEL[currentQuestion.type] ?? currentQuestion.type}</span>
              <span aria-hidden="true">·</span>
              <span>{LEVEL_LABEL[currentQuestion.level] ?? `Mức ${currentQuestion.level}`}</span>
              <span aria-hidden="true">·</span>
              <span>Lớp {currentQuestion.grade}</span>
              {currentQuestion.isGenerated && (
                <>
                  <span aria-hidden="true">·</span>
                  <strong style={{ color: 'var(--primary)' }}>Biến thể sinh động</strong>
                </>
              )}
            </div>
            <div className="ip-meta-line tabular-nums">
              <span>{currentQuestion.topicName}</span>
              {currentQuestion.formName && (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="ip-form-label">{currentQuestion.formName}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="ip-timer" title="Thời gian làm câu hiện tại">
                <Clock size={13} aria-hidden="true" /> {fmtElapsed(elapsedSec)}
              </span>
            </div>
          </div>

          <div className="ip-stem">
            <MathText as="div" className="q-stem" text={currentQuestion.stem} />
          </div>

          {/* MCQ Options */}
          {currentQuestion.type === 'mcq' && (
            <div className="ip-options-grid">
              {currentQuestion.options.map((opt, optIdx) => {
                const isSelected = response === optIdx;
                const isChecked = !!currentResult;
                const isCorrect = isChecked && currentResult.correctAnswer === optIdx;
                const isWrong = isChecked && isSelected && !currentResult.correct;

                const cls = [
                  'ip-opt',
                  isSelected ? 'is-selected' : '',
                  isCorrect ? 'is-correct' : '',
                  isWrong ? 'is-wrong' : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <button
                    key={optIdx}
                    type="button"
                    className={cls}
                    disabled={checking || isChecked}
                    onClick={() => setResponse(optIdx)}
                  >
                    <span className="ip-opt-key">{String.fromCharCode(65 + optIdx)}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <MathText text={opt} />
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* True / False 4 Statements */}
          {currentQuestion.type === 'tf' && (
            <div className="stack" style={{ gap: 8 }}>
              {currentQuestion.options.map((opt, optIdx) => {
                const curVal = Array.isArray(response) ? response[optIdx] : null;
                const isChecked = !!currentResult;
                const partCorrect = isChecked && currentResult.parts ? currentResult.parts[optIdx] : null;

                return (
                  <div
                    key={optIdx}
                    className="row between"
                    style={{
                      padding: '10px 14px',
                      background:
                        partCorrect === true
                          ? 'var(--good-soft)'
                          : partCorrect === false
                            ? 'var(--bad-soft)'
                            : 'var(--surface-2)',
                      border: '1px solid var(--line)',
                      borderRadius: 9,
                      alignItems: 'center',
                      gap: 12,
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <strong style={{ marginRight: 6 }}>{String.fromCharCode(97 + optIdx)})</strong>
                      <MathText text={opt} />
                    </div>

                    <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                      <button
                        type="button"
                        className={`btn sm ${curVal === true ? 'primary' : ''}`}
                        disabled={checking || isChecked}
                        onClick={() => {
                          const next = Array.isArray(response) ? [...response] : [null, null, null, null];
                          next[optIdx] = true;
                          setResponse(next);
                        }}
                      >
                        Đúng
                      </button>
                      <button
                        type="button"
                        className={`btn sm ${curVal === false ? 'danger' : ''}`}
                        disabled={checking || isChecked}
                        onClick={() => {
                          const next = Array.isArray(response) ? [...response] : [null, null, null, null];
                          next[optIdx] = false;
                          setResponse(next);
                        }}
                      >
                        Sai
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Short Answer */}
          {currentQuestion.type === 'short' && (
            <div style={{ maxWidth: 360 }}>
              <label className="field">
                <span>Nhập kết quả (số nguyên, thập phân hoặc phân số):</span>
                <input
                  type="text"
                  className="input mono-code"
                  placeholder="Ví dụ: -2,5 hoặc 4/3 hoặc 12"
                  value={response ?? ''}
                  disabled={checking || !!currentResult}
                  onChange={(e) => setResponse(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !currentResult && !checking) {
                      e.preventDefault();
                      handleCheck();
                    }
                  }}
                  style={{ fontSize: 16, fontWeight: 600 }}
                />
              </label>
            </div>
          )}

          {/* Progressive 3-Step Hints (Revealed on demand without spoiling answer) */}
          {!currentResult && Array.isArray(currentQuestion.hints) && currentQuestion.hints.length > 0 && (
            <div className="ip-hints">
              <div className="ip-hints-bar">
                <button
                  type="button"
                  className="btn ghost sm"
                  disabled={hintsRevealed >= currentQuestion.hints.length}
                  onClick={() => setHintsRevealed((n) => Math.min(currentQuestion.hints!.length, n + 1))}
                >
                  <Lightbulb size={14} aria-hidden="true" />
                  {hintsRevealed === 0
                    ? `Mở gợi ý bước 1/${currentQuestion.hints.length}`
                    : hintsRevealed < currentQuestion.hints.length
                      ? `Mở tiếp gợi ý bước ${hintsRevealed + 1}/${currentQuestion.hints.length}`
                      : `Đã mở đủ ${currentQuestion.hints.length} bước gợi ý`}
                </button>
                {hintsRevealed > 0 && (
                  <span className="tiny muted tabular-nums">
                    Gợi ý từng bước (không làm lộ đáp án cuối)
                  </span>
                )}
              </div>
              {hintsRevealed > 0 && (
                <ol className="ip-hints-list">
                  {currentQuestion.hints.slice(0, hintsRevealed).map((h, i) => (
                    <li key={i} className="ip-hint-step">
                      <span className="ip-hint-idx">Bước {i + 1}</span>
                      <div className="ip-hint-text">
                        <MathText text={h} />
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}

          {/* Grading Verdict & Primary Action */}
          <div className="ip-result-bar">
            <div className="ip-verdict tabular-nums">
              {currentResult ? (
                <>
                  {currentResult.correct ? (
                    <CheckCircle2 size={18} style={{ color: 'var(--good)' }} aria-hidden="true" />
                  ) : (
                    <XCircle size={18} style={{ color: 'var(--bad)' }} aria-hidden="true" />
                  )}
                  <span className={`ip-verdict-state ${currentResult.correct ? 'is-good' : 'is-bad'}`}>
                    {currentResult.correct ? 'Chính xác' : 'Chưa đúng — đã lưu vào Sổ lỗi sai'}
                  </span>
                  {currentResult.pace && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span
                        className="ip-pace-note"
                        style={{
                          color:
                            currentResult.pace.status === 'slow'
                              ? 'var(--warn)'
                              : 'var(--good)',
                        }}
                      >
                        {currentResult.pace.label}
                      </span>
                    </>
                  )}
                  {currentResult.formMastery && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="muted">
                        Thành thạo dạng này: <strong>{Math.round(currentResult.formMastery.value * 100)}%</strong>
                      </span>
                    </>
                  )}
                  {currentResult.diagnosis?.error && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="muted">Chẩn đoán: {currentResult.diagnosis.error}</span>
                    </>
                  )}
                </>
              ) : (
                <span className="tiny muted">Chọn đáp án rồi bấm Kiểm tra (hỗ trợ chấm tương đương phân số, căn thức, số thập phân)</span>
              )}
            </div>

            <div className="row" style={{ gap: 8 }}>
              {!currentResult ? (
                <>
                  <button
                    type="button"
                    className="btn sm"
                    disabled={checking}
                    onClick={() => fetchNextQuestion()}
                  >
                    <RotateCcw size={14} aria-hidden="true" /> Đổi câu
                  </button>
                  <button
                    type="button"
                    className="btn primary"
                    disabled={checking}
                    onClick={handleCheck}
                  >
                    {checking ? 'Đang chấm…' : 'Kiểm tra đáp án'}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => fetchNextQuestion(undefined, true)}
                  >
                    <Sparkles size={14} aria-hidden="true" /> Biến thể tương tự
                  </button>
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => fetchNextQuestion()}
                  >
                    <span>Câu tiếp theo</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Explanation Panel */}
          {currentResult?.explanation && (
            <div className="ip-explain">
              <div className="ip-explain-title">Hướng dẫn giải chi tiết</div>
              <MathText as="div" text={currentResult.explanation} />
              {currentResult.diagnosis?.hint && (
                <div className="small muted" style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--line)' }}>
                  <strong>Gợi ý khắc phục:</strong> {currentResult.diagnosis.hint}
                </div>
              )}
            </div>
          )}
        </article>
      ) : null}

      {/* Compact Recent History in This Session */}
      {history.length > 0 && (
        <section className="stack" style={{ gap: 8 }} aria-label="Câu đã làm trong phiên">
          <div className="row between" style={{ alignItems: 'baseline' }}>
            <h2 style={{ margin: 0, fontSize: 14.5 }}>Vừa làm trong phiên ({history.length})</h2>
          </div>
          {history.slice(0, 8).map((item, idx) => (
            <div key={`${item.question.id}-${idx}`} className="ip-history-item">
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="tiny muted tabular-nums" style={{ marginBottom: 2 }}>
                  <span>{item.question.topicName}</span>
                  {item.question.formName ? ` / ${item.question.formName}` : ''}
                  {' · '}
                  <span>{item.timeSpentSec}s</span>
                </div>
                <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  <MathText text={item.question.stem.slice(0, 120)} />
                </div>
              </div>
              <strong
                className="tabular-nums"
                style={{
                  color: item.result.correct ? 'var(--good)' : 'var(--bad)',
                  fontSize: 12.5,
                  flexShrink: 0,
                }}
              >
                {item.result.correct ? 'Đúng' : 'Chưa đúng'}
              </strong>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
