// Phòng thi / luyện tập. Đáng tin cậy: lưu ngay vào máy (localStorage) mỗi lần chọn, đồng bộ lên máy chủ khi có mạng,
// đồng hồ theo giờ máy chủ, nộp bài thử lại tới khi thành công; hết giờ máy chủ tự chốt bằng bản lưu cuối.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Flag, ShieldAlert } from 'lucide-react';
import { api, get, post } from '../../api';
import { ErrorBox, go, Loading, Modal, useApp, Mascot, Icon } from '../../ui/kit';
import { isAnswered, Item, QuestionView, Review } from '../../ui/Question';
import { ImageZoomModal } from '../../ui/ImageZoomModal';
import { ResultPage } from './Result';
import { AnswerReviewRoom } from './AnswerReviewRoom';

type Attempt = {
  id: number;
  kind: 'assignment' | 'practice';
  title: string;
  status: string;
  deadlineAt: number | null;
  serverNow: number;
  version: number;
  lateVersion?: number | null;
  responses: Record<string, any>;
  times: Record<string, number>;
  checked: Record<string, any>;
  items: Item[];
  mode?: string | null;
};

function clientId() {
  try {
    let id = localStorage.getItem('se-client');
    if (!id) {
      id = Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem('se-client', id);
    }
    return id;
  } catch {
    return 'no-storage';
  }
}
const LS = (id: number) => `se-attempt-${id}`;
function readLocal(id: number) {
  try {
    return JSON.parse(localStorage.getItem(LS(id)) ?? 'null');
  } catch {
    return null;
  }
}
function writeLocal(id: number, v: unknown) {
  try {
    localStorage.setItem(LS(id), JSON.stringify(v));
  } catch {
    /* bộ nhớ đầy: vẫn còn bản trên máy chủ */
  }
}

function fmtClock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return (h ? `${h}:` : '') + `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export function ExamRoom({ attemptId }: { attemptId: number }) {
  const { toast } = useApp();
  const [att, setAtt] = useState<Attempt | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cur, setCur] = useState(0);
  const [responses, setResponses] = useState<Record<string, any>>({});
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  // Bản sao để hàm nộp bài luôn đọc được danh sách đánh dấu mới nhất
  const flagsRef = useRef<Record<string, boolean>>({});
  flagsRef.current = flags;
  const [now, setNow] = useState(Date.now());
  const [confirm, setConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [checks, setChecks] = useState<Record<string, Review & { points?: number }>>({});
  const [checking, setChecking] = useState(false);
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);
  const [eliminations, setEliminations] = useState<Record<number, number[]>>({});
  const [tabSwitchCount, setTabSwitchCount] = useState<number>(0);
  const [submittedView, setSubmittedView] = useState<'summary' | 'answers' | null>(null);
  const [submittedKind, setSubmittedKind] = useState<'assignment' | 'practice'>('practice');

  const offset = useRef(0); // giờ máy chủ - giờ máy
  const version = useRef(0);
  const serverVersion = useRef(0);
  const times = useRef<Record<string, number>>({});
  const events = useRef<{ type: string; at: number }[]>([]);
  const enterAt = useRef(Date.now());
  const saveTimer = useRef<number | null>(null);
  const finished = useRef(false);
  const saveInFlight = useRef<Promise<void> | null>(null);
  const submitInFlight = useRef(false);
  const pendingSubmit = useRef(false);
  const syncBlocked = useRef(false);
  const respRef = useRef<Record<string, any>>({});
  const cid = useMemo(clientId, []);

  // ---- tải bài ----
  useEffect(() => {
    get<Attempt>(`/api/attempts/${attemptId}`)
      .then((a) => {
        const local = readLocal(a.id);
        pendingSubmit.current = local?.pendingSubmit === true;
        if (a.status !== 'in_progress' && !(a.kind === 'assignment' && a.status === 'auto_submitted' && local?.version > (local.baseVersion ?? a.version))) {
          finished.current = true;
          setSubmittedKind(a.kind);
          setSubmittedView('summary');
          return;
        }
        offset.current = a.serverNow - Date.now();
        let resp = a.responses ?? {};
        version.current = a.version;
        serverVersion.current = a.version;
        times.current = { ...(a.times ?? {}) };
        if (local && (local.version > a.version || local.version > local.baseVersion)) {
          resp = local.responses;
          serverVersion.current = local.baseVersion ?? a.version;
          // A write may have succeeded with its acknowledgement lost.
          if (local.version === a.version && JSON.stringify(resp) === JSON.stringify(a.responses)) {
            serverVersion.current = a.version;
          }
          version.current = local.version;
          times.current = local.times ?? times.current;
        }
        setResponses(resp);
        respRef.current = resp;
        setFlags(local?.flags ?? {});
        setEliminations(local?.eliminations ?? {});
        const ch: Record<string, Review> = {};
        for (const [qid, c] of Object.entries(a.checked ?? {})) ch[qid] = { ...(c as any) };
        setChecks(ch);
        setAtt(a);
      })
      .catch((e) => setError(e.message));
  }, [attemptId]);

  // ---- đồng bộ ----
  const flush = useCallback(() => {
    if (!att || finished.current || pendingSubmit.current || submitInFlight.current || saveInFlight.current || syncBlocked.current) return;
    if (version.current <= serverVersion.current && !events.current.length) return;
    const sending = events.current.splice(0);
    const v = version.current;
    const baseVersion = serverVersion.current;
    const dirty = v > baseVersion;
    saveInFlight.current = (async () => {
      try {
        const r = await api('PUT', `/api/attempts/${att.id}/save`, {
          ...(dirty ? { responses: respRef.current, times: times.current,
            flagged: Object.keys(flagsRef.current).filter((key) => flagsRef.current[key]).map(Number) } : {}),
          version: v, baseVersion, events: sending, clientId: cid,
        }, { timeoutMs: 15000 });
        offset.current = r.serverNow - Date.now();
        if (r.closed) {
          if (version.current > v) {
            if (r.late) {
              serverVersion.current = v;
              const local = readLocal(att.id);
              if (local) writeLocal(att.id, { ...local, baseVersion: v });
            }
            return;
          }
          if (!r.late && dirty && v > r.version) {
            syncBlocked.current = true;
            setSyncError('Bản làm trên máy chưa được máy chủ nhận. Bản này vẫn được giữ trên thiết bị.');
            return;
          }
          finished.current = true;
          if (r.late) writeLocal(att.id, null);
          toast(r.late ? 'Đã gửi bản đồng bộ muộn để giáo viên xem xét.' : 'Bài đã được chốt bằng bản lưu trên máy chủ.');
          setSubmittedKind(att.kind);
          setSubmittedView('summary');
          return;
        }
        serverVersion.current = r.version;
        const local = readLocal(att.id);
        if (local) writeLocal(att.id, { ...local, baseVersion: r.version });
      } catch (e: any) {
        events.current.unshift(...sending);
        if (e.status === 409) {
          syncBlocked.current = true;
          setSyncError(e.message);
        }
      } finally {
        saveInFlight.current = null;
      }
    })();
  }, [att, cid, toast]);

  async function resolveSyncConflict(useLocal: boolean) {
    if (!att) return;
    try {
      const current = await get<Attempt>(`/api/attempts/${att.id}`);
      const baseVersion = useLocal ? current.lateVersion ?? current.version : current.version;
      serverVersion.current = baseVersion;
      version.current = baseVersion + (useLocal ? 1 : 0);
      if (!useLocal) {
        respRef.current = current.responses;
        times.current = current.times ?? {};
        setResponses(current.responses);
      }
      if (!useLocal) pendingSubmit.current = false;
      writeLocal(att.id, { ...readLocal(att.id), pendingSubmit: pendingSubmit.current, responses: respRef.current, times: times.current, version: version.current, baseVersion });
      syncBlocked.current = false;
      setSyncError(null);
      if (useLocal) flush();
      else if (current.status !== 'in_progress') {
        finished.current = true;
        setSubmittedKind(current.kind);
        setSubmittedView('summary');
      }
    } catch (e: any) {
      setSyncError(e.message);
    }
  }

  const scheduleSave = useCallback(
    (delay = 1200) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(flush, delay);
    },
    [flush],
  );

  // thử lại khi mất mạng; gửi ngay khi có mạng
  useEffect(() => {
    if (!att) return;
    const retry = window.setInterval(() => {
      if (version.current > serverVersion.current || events.current.length) flush();
    }, 8000);
    const online = () => {
      events.current.push({ type: 'online', at: Date.now() + offset.current });
      flush();
    };
    const offline = () => {
      events.current.push({ type: 'offline', at: Date.now() + offset.current });
    };
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => {
      clearInterval(retry);
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    };
  }, [att, flush]);

  // tín hiệu chống gian lận & giám sát phòng thi thực chiến: rời tab, dán chữ, toàn màn hình
  useEffect(() => {
    if (!att) return;
    const vis = () => {
      if (document.visibilityState === 'hidden') {
        setTabSwitchCount((c) => c + 1);
        events.current.push({ type: 'hidden', at: Date.now() + offset.current });
        toast('Cảnh báo giám sát phòng thi: Hệ thống vừa ghi nhận thao tác rời khỏi màn hình làm bài.');
        if (att.kind === 'assignment') flush();
      }
    };
    const paste = () => events.current.push({ type: 'paste', at: Date.now() + offset.current });
    document.addEventListener('visibilitychange', vis);
    document.addEventListener('paste', paste);
    const before = (e: BeforeUnloadEvent) => {
      if (version.current > serverVersion.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', before);
    return () => {
      document.removeEventListener('visibilitychange', vis);
      document.removeEventListener('paste', paste);
      window.removeEventListener('beforeunload', before);
    };
  }, [att, flush, toast]);

  // đồng hồ
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  // thời gian làm từng câu
  const trackTime = useCallback(() => {
    if (!att) return;
    const it = att.items[cur];
    if (!it) return;
    const sec = (Date.now() - enterAt.current) / 1000;
    if (sec > 0 && sec < 3600) times.current[it.qid] = Math.round((times.current[it.qid] ?? 0) + sec);
    enterAt.current = Date.now();
  }, [att, cur]);

  const goTo = (i: number) => {
    trackTime();
    setCur(i);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const setAnswer = (qid: number, v: any) => {
    if (!att || submitInFlight.current || pendingSubmit.current || finished.current) return;
    trackTime();
    const next = { ...respRef.current, [qid]: v };
    respRef.current = next;
    setResponses(next);
    version.current += 1;
    writeLocal(att.id, { ...readLocal(att.id), responses: next, times: times.current, version: version.current, baseVersion: serverVersion.current, flags });
    scheduleSave();
  };

  const toggleFlag = (qid: number) => {
    if (submitInFlight.current || pendingSubmit.current || finished.current) return;
    const f = { ...flags, [qid]: !flags[qid] };
    setFlags(f);
    if (att) writeLocal(att.id, { ...(readLocal(att.id) ?? { responses, version: version.current }), flags: f });
  };

  const toggleEliminate = (qid: number, optIdx: number) => {
    setEliminations((prev) => {
      const list = prev[qid] ?? [];
      const nextList = list.includes(optIdx) ? list.filter((x) => x !== optIdx) : [...list, optIdx];
      const next = { ...prev, [qid]: nextList };
      if (att) writeLocal(att.id, { ...(readLocal(att.id) ?? { responses, version: version.current, flags }), eliminations: next });
      return next;
    });
  };

  const submit = useCallback(
    async (auto = false) => {
      if (!att || finished.current || submitInFlight.current || syncBlocked.current) return;
      submitInFlight.current = true;
      setSubmitting(true);
      pendingSubmit.current = true;
      writeLocal(att.id, { ...readLocal(att.id), responses: respRef.current, times: times.current,
        version: version.current, baseVersion: serverVersion.current, flags: flagsRef.current, pendingSubmit: true });
      await saveInFlight.current;
      if (finished.current || syncBlocked.current) {
        submitInFlight.current = false;
        setSubmitting(false);
        return;
      }
      trackTime();
      const flagged = Object.keys(flagsRef.current).filter((k) => flagsRef.current[k]).map(Number);
      version.current = Math.max(version.current, serverVersion.current + 1);
      const body = { responses: respRef.current, times: times.current, version: version.current, baseVersion: serverVersion.current, events: events.current.splice(0), clientId: cid, flagged };
      writeLocal(att.id, { ...readLocal(att.id), ...body, pendingSubmit: true, flags: flagsRef.current });
      const url = att.kind === 'practice' ? `/api/practice/${att.id}/finish` : `/api/attempts/${att.id}/submit`;
      for (let i = 0; i < 6; i++) {
        try {
          const result = await api('POST', url, body, { timeoutMs: 15000 });
          if (att.kind === 'assignment' && !result.late && (body.version > result.version || JSON.stringify(body.responses) !== JSON.stringify(result.responses))) {
            syncBlocked.current = true;
            setSyncError('Bản làm trên máy chưa được máy chủ nhận. Bản này vẫn được giữ trên thiết bị.');
            break;
          }
          if (result.late) toast('Đã gửi bản đồng bộ muộn để giáo viên xem xét.');
          finished.current = true;
          pendingSubmit.current = false;
          submitInFlight.current = false;
          try {
            localStorage.removeItem(LS(att.id));
          } catch {
            /* bỏ qua */
          }
          setSubmitting(false);
          setConfirm(false);
          setSubmittedKind(att.kind);
          setSubmittedView('summary');
          window.scrollTo(0, 0);
          return;
        } catch (e: any) {
          if (e.status && e.status !== 0 && e.status < 500) {
            syncBlocked.current = true;
            setSyncError(e.message);
            break;
          }
          toast(auto ? 'Hết giờ — đang nộp bài, chờ có mạng…' : 'Mất mạng — đang thử nộp lại. Bài làm vẫn lưu trên máy.');
          await new Promise((r) => setTimeout(r, 3000 + i * 2000));
        }
      }
      submitInFlight.current = false;
      setSubmitting(false);
    },
    [att, cid, responses, toast, trackTime],
  );

  const remaining = att?.deadlineAt ? att.deadlineAt - (now + offset.current) : null;
  useEffect(() => {
    const expired = remaining !== null && remaining <= 0 && (att?.kind === 'assignment' || att?.mode === 'mock' || att?.mode === 'timed');
    if ((expired || pendingSubmit.current) && !finished.current && !submitting && !syncBlocked.current) submit(true);
  }, [remaining, att, submit, submitting]);

  const check = async () => {
    if (!att) return;
    const it = att.items[cur];
    trackTime();
    setChecking(true);
    try {
      const r = await post(`/api/practice/${att.id}/check`, { qid: it.qid, response: responses[it.qid], seconds: times.current[it.qid] });
      setChecks((c) => ({ ...c, [it.qid]: { correctAnswer: r.correctAnswer, explanation: r.explanation, source: r.source, grade: { points: r.points, max: r.max, correct: r.correct, parts: r.parts }, diagnosis: r.diagnosis } }));
    } catch (e: any) {
      toast(e.message);
    } finally {
      setChecking(false);
    }
  };

  // Keyboard navigation
  useEffect(() => {
    if (!att) return;
    const currentItem = att.items[cur];
    if (!currentItem) return;
    const isPracticeMode = att.kind === 'practice' && att.mode !== 'mock' && att.mode !== 'timed';
    const hasReview = Boolean(checks[currentItem.qid]);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.key === 'ArrowLeft') {
        if (cur > 0) goTo(cur - 1);
      } else if (e.key === 'ArrowRight') {
        if (cur < att.items.length - 1) goTo(cur + 1);
      } else if (e.key.toLowerCase() === 'f') {
        toggleFlag(currentItem.qid);
      } else if (e.key.toLowerCase() === 'z') {
        const imgMatches = [...(currentItem.stem?.matchAll(/\[\[img:(\d+)\]\]/g) ?? [])];
        if (imgMatches.length > 0) {
          setZoomImageUrl(`/api/images/${imgMatches[0][1]}`);
        }
      } else if (e.key.toLowerCase() === 'x' && currentItem.type === 'mcq' && !hasReview) {
        const currentAns = responses[currentItem.qid];
        if (typeof currentAns === 'number') {
          toggleEliminate(currentItem.qid, currentAns);
        }
      } else if (currentItem.type === 'mcq' && !hasReview) {
        const keyMap: Record<string, number> = { '1': 0, '2': 1, '3': 2, '4': 3, 'a': 0, 'b': 1, 'c': 2, 'd': 3 };
        const idx = keyMap[e.key.toLowerCase()];
        if (idx !== undefined && idx < (currentItem.options?.length ?? 4)) {
          setAnswer(currentItem.qid, idx);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cur, att, checks, responses]);

  if (submittedView === 'answers') {
    return <AnswerReviewRoom attemptId={attemptId} onBack={() => setSubmittedView('summary')} />;
  }
  if (submittedView === 'summary') {
    const backTarget = submittedKind === 'assignment' ? '/lop-hoc' : '/luyen-tap';
    const backText = submittedKind === 'assignment' ? 'Quay lại Lớp học' : 'Quay lại Luyện đề';
    return (
      <ResultPage
        attemptId={attemptId}
        embedded
        backLabel={backText}
        onBack={() => go(backTarget)}
        onViewAnswers={() => setSubmittedView('answers')}
      />
    );
  }
  if (error) return <ErrorBox error={error} />;
  if (syncError) return (
    <section className="panel" aria-label="Đồng bộ bài làm">
      <ErrorBox error={syncError} />
      <button type="button" className="btn" onClick={() => resolveSyncConflict(false)}>Dùng bản trên máy chủ</button>
      <button type="button" className="btn" onClick={() => resolveSyncConflict(true)}>Gửi bản trên máy này</button>
    </section>
  );
  if (!att) return <Loading text="Đang mở bài…" />;
  const it = att.items[cur];
  const answered = att.items.filter((x) => isAnswered(x.type, responses[x.qid])).length;
  // Thi thử THPT là bài luyện cá nhân nhưng làm như thi thật: tính giờ, không xem đáp án giữa chừng
  // Thi thật (đề trong kho, chọn chế độ thi thật) cũng vậy
  const isMock = att.mode === 'mock';
  const isTimed = isMock || att.mode === 'timed';
  const isPractice = att.kind === 'practice' && !isTimed;
  const checkInfo = checks[it.qid];
  const review: Review | null = checkInfo ? { ...checkInfo } : null;
  const unanswered = att.items.length - answered;

  return (
    <div className="exam-session exam-zen-mode palette-open">
      {/* 1. Minimal Single-Row Sticky Exam Header */}
      <header className="exam-top-bar is-minimal" aria-label="Thanh trạng thái phòng thi">
        <div className="exam-top-left">
          <button
            type="button"
            className="exam-exit-btn"
            onClick={() => setConfirm(true)}
            aria-label="Rời phòng thi"
            title="Rời phòng thi"
          >
            <Icon name="arrow-left" />
            <span>Rời phòng</span>
          </button>

          <div className="exam-title-inline">
            <span className="exam-mode-tag">
              {isMock ? 'Thi thử' : att.mode === 'timed' ? 'Thi thật' : isPractice ? 'Luyện tập' : 'Chính thức'}
            </span>
            <span className="academic-sep" aria-hidden="true">·</span>
            <h1 className="exam-main-title" title={att.title}>
              {att.title}
            </h1>
          </div>
        </div>

        <div className="exam-top-right">
          {tabSwitchCount > 0 && att.kind === 'assignment' && (
            <span
              className="exam-tab-alert tabular-nums"
              title="Cảnh báo: Bạn đã rời khỏi cửa sổ thi"
            >
              <ShieldAlert size={13} aria-hidden="true" /> {tabSwitchCount}
            </span>
          )}

          {remaining !== null && !isPractice ? (
            <div
              className={`exam-countdown-timer ${remaining < 5 * 60000 ? 'is-urgent' : ''}`}
              title="Thời gian làm bài còn lại"
            >
              <Clock size={14} aria-hidden="true" />
              <span className="timer-digits tabular-nums">{fmtClock(remaining)}</span>
            </div>
          ) : (
            <div className="exam-countdown-timer is-free">
              <Clock size={13} aria-hidden="true" />
              <span>Luyện tập tự do</span>
            </div>
          )}

          <button
            type="button"
            className="btn primary sm exam-submit-top-btn"
            onClick={() => setConfirm(true)}
          >
            {isPractice ? 'Kết thúc' : 'Nộp bài'}
          </button>
        </div>

        {/* Seamless 2px progress hairline along bottom of header */}
        <div className="exam-top-progress" aria-hidden="true">
          <span style={{ width: `${Math.round((answered / Math.max(1, att.items.length)) * 100)}%` }} />
        </div>
      </header>

      {/* 2. Main Focus Exam Workspace */}
      <div className="exam-focus-workspace">
        {/* Left / Center Viewport: Question Card */}
        <section className="exam-question-viewport" aria-labelledby="exam-current-question">
          <div className="card exam-question-card is-clean">
            {/* Minimal Question Header: Only Câu N + Flag */}
            <div className="exam-card-nav-row">
              <h2 id="exam-current-question" className="exam-q-title tabular-nums">Câu {it.no}</h2>

              <button
                type="button"
                title="Đánh dấu câu cần xem lại (Phím F)"
                className={`exam-flag-btn ${flags[it.qid] ? 'is-flagged' : ''}`}
                onClick={() => toggleFlag(it.qid)}
                aria-pressed={Boolean(flags[it.qid])}
              >
                <Flag size={13} aria-hidden="true" />
                <span>{flags[it.qid] ? 'Đã đánh dấu' : 'Xem lại'}</span>
              </button>
            </div>

            {/* Question Body Rendering */}
            <div className="exam-question-content">
              <QuestionView
                item={it}
                response={responses[it.qid]}
                onChange={review || submitting ? undefined : (v) => setAnswer(it.qid, v)}
                review={review}
                compact
                eliminatedOptions={eliminations[it.qid]}
                onToggleEliminate={(idx) => toggleEliminate(it.qid, idx)}
                onZoomImage={(url) => setZoomImageUrl(url)}
              />
            </div>

            {/* Navigation & Action Bottom Row */}
            <div className="exam-card-action-bar">
              <button
                type="button"
                className="btn secondary-btn exam-nav-btn"
                disabled={cur === 0}
                onClick={() => goTo(cur - 1)}
              >
                ← Câu trước
              </button>

              <span className="exam-card-progress-count tabular-nums" aria-label={`Câu ${cur + 1} trên ${att.items.length}`}>
                {cur + 1} / {att.items.length}
              </span>

              {isPractice && !review ? (
                <button
                  type="button"
                  className="btn primary"
                  disabled={!isAnswered(it.type, responses[it.qid]) || checking}
                  onClick={check}
                >
                  {checking ? 'Đang chấm…' : 'Kiểm tra ngay'}
                </button>
              ) : cur < att.items.length - 1 ? (
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => goTo(cur + 1)}
                >
                  Câu tiếp →
                </button>
              ) : (
                <button
                  type="button"
                  className="btn good"
                  onClick={() => setConfirm(true)}
                >
                  {isPractice ? 'Hoàn thành' : 'Nộp bài'}
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Right Docked Question Palette */}
        <aside className="exam-floating-palette" aria-label="Bảng câu hỏi">
          <div className="palette-header">
            <div className="palette-title-group">
              <h3>Bảng câu hỏi</h3>
              <span className="palette-count-pill tabular-nums">{answered}/{att.items.length} câu</span>
            </div>
          </div>

            {/* Progress Bar */}
            <div className="palette-progress-wrap">
              <div className="palette-progress-bar" aria-hidden="true">
                <span style={{ width: `${(answered / att.items.length) * 100}%` }} />
              </div>
              <span className="palette-progress-text tabular-nums">
                {Math.round((answered / att.items.length) * 100)}% hoàn thành
              </span>
            </div>

            {/* Questions Grouped by Standard Ministry Format */}
            <div className="palette-parts-container">
              {(['mcq', 'tf', 'short'] as const).map((type) => {
                const list = att.items.map((x, i) => ({ x, i })).filter(({ x }) => x.type === type);
                if (!list.length) return null;
                const partLabel = {
                  mcq: 'Phần I: Trắc nghiệm 4 lựa chọn',
                  tf: 'Phần II: Đúng / Sai',
                  short: 'Phần III: Trả lời ngắn',
                }[type];

                return (
                  <div key={type} className="palette-part-section">
                    <div className="palette-part-title">{partLabel}</div>
                    <div className="palette-grid">
                      {list.map(({ x, i }) => {
                        const c = checks[x.qid];
                        const st = c
                          ? (c.grade?.correct ? 'right' : (c.grade?.points ?? 0) > 0 ? 'half' : 'wrong')
                          : isAnswered(x.type, responses[x.qid])
                          ? 'done'
                          : '';
                        return (
                          <button
                            key={x.qid}
                            type="button"
                            className={`palette-num-btn ${st} ${i === cur ? 'cur' : ''} ${flags[x.qid] ? 'flag' : ''}`}
                            onClick={() => goTo(i)}
                            aria-current={i === cur ? 'step' : undefined}
                            aria-label={`Câu ${x.no}${isAnswered(x.type, responses[x.qid]) ? ', đã làm' : ', chưa làm'}${flags[x.qid] ? ', đã đánh dấu' : ''}`}
                          >
                            <span className="num-text tabular-nums">{x.no}</span>
                            {flags[x.qid] && <span className="flag-star" aria-hidden="true">★</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Palette Legend */}
            <div className="palette-legend">
              <div className="legend-item">
                <span className="legend-box done" />
                <span>Đã làm ({answered})</span>
              </div>
              <div className="legend-item">
                <span className="legend-box unattempted" />
                <span>Chưa làm ({unanswered})</span>
              </div>
              {!isPractice && (
                <div className="legend-item">
                  <span className="legend-box flag" />
                  <span>Xem lại ({Object.values(flags).filter(Boolean).length})</span>
                </div>
              )}
            </div>

            {/* Submit CTA */}
            <button
              type="button"
              className="btn primary palette-submit-btn"
              onClick={() => setConfirm(true)}
              disabled={submitting}
            >
              {isPractice ? 'Kết thúc bài luyện tập' : 'Nộp bài thi'}
            </button>
          </aside>
      </div>

      {/* Confirmation Modal */}
      {confirm && (
        <Modal title={isPractice ? 'Kết thúc luyện tập?' : 'Xác nhận nộp bài thi?'} onClose={() => setConfirm(false)}>
          <div className="exam-modal-body">
            <Mascot size={64} mood="think" />
            <div className="exam-modal-text">
              {unanswered > 0 ? (
                <p>
                  Bạn vẫn còn <strong className="text-warn">{unanswered} câu</strong> chưa làm.
                  {isPractice ? ' Câu chưa làm sẽ không tính điểm.' : ' Câu bỏ trống sẽ tính 0 điểm.'}
                </p>
              ) : (
                <p>Bạn đã hoàn thành toàn bộ <strong>{att.items.length}/{att.items.length} câu</strong>.</p>
              )}
              {Object.values(flags).some(Boolean) && (
                <p className="modal-flag-note">
                  Có <strong>{Object.values(flags).filter(Boolean).length} câu</strong> bạn đang đánh dấu xem lại.
                </p>
              )}
            </div>
          </div>
          <div className="row end" style={{ gap: 10, marginTop: 16 }}>
            <button type="button" className="btn secondary-btn" onClick={() => setConfirm(false)}>
              Làm tiếp
            </button>
            <button type="button" className="btn primary" disabled={submitting} onClick={() => submit(false)}>
              {submitting ? 'Đang nộp bài…' : isPractice ? 'Xác nhận kết thúc' : 'Xác nhận nộp bài'}
            </button>
          </div>
        </Modal>
      )}

      {/* Image Zoom Modal */}
      <ImageZoomModal
        isOpen={Boolean(zoomImageUrl)}
        onClose={() => setZoomImageUrl(null)}
        imageUrl={zoomImageUrl ?? ''}
        title={`Đồ thị / Hình vẽ minh họa - Câu ${it.no}`}
      />
    </div>
  );
}
