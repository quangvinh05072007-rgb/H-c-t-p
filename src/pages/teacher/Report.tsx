import { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { download, get, post } from '../../api';
import { MathText } from '../../ui/MathText';
import { AssignmentDistributionLink } from '../../ui/AssignmentDistributionLink';
import { TeacherWrittenWork } from '../../ui/WrittenWork';
import { AssignmentExtension, AttemptActions } from '../../ui/StaffActions';
import { Icon, Bar, ErrorBox, ErrorTypeBadge, fmtDateTime, fmtScore, Loading, pct, scoreColor, topicName, useApp, useAsync } from '../../ui/kit';

export function Assignments({ classId, results = true }: { classId?: number; results?: boolean }) {
  const { data, error, loading, reload } = useAsync(() => get(`/api/assignments${classId ? `?classId=${classId}` : ''}`), [classId]);
  const now = Date.now();
  return (
    <div className="stack">
      <div className="row between">
        <h2>{results ? 'Điểm các bài đã giao' : 'Bài đã giao cho lớp'}</h2>
        <a className="btn primary" href={classId ? `#/thu-vien?classId=${classId}` : '#/thu-vien'}>
          Giao đề
        </a>
      </div>
      {loading && <Loading />}
      {error && <ErrorBox error={error} onRetry={reload} />}
      {data && data.assignments.length === 0 && <div className="card empty">Chưa giao bài nào. Vào Đề thi để giao.</div>}
      {data && data.assignments.length > 0 && (
        <div className="card table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>Bài</th>
                <th>Lớp</th>
                <th>Trạng thái</th>
                <th>Đã nộp</th>
                {results && <th className="right">TB</th>}
              </tr>
            </thead>
            <tbody>
              {data.assignments.map((a: any) => (
                <tr key={a.id} className="click" onClick={() => (location.hash = classId ? `/lop/${classId}/ket-qua/${a.id}` : `/lop/${a.class_id}/ket-qua/${a.id}`)}>
                  <td>
                    <a href={`#/lop/${classId ?? a.class_id}/ket-qua/${a.id}`}>{a.title}</a>
                    <div className="tiny muted">{a.mode === 'exam' ? `Thi ${a.duration_min} phút` : 'Bài tập'}</div>
                  </td>
                  <td>{a.class_name}</td>
                  <td className="small">{now < a.open_at ? `Mở ${fmtDateTime(a.open_at)}` : now > a.close_at ? 'Đã đóng' : `Đang mở · đóng ${fmtDateTime(a.close_at)}`}</td>
                  <td className="tabular-nums">
                    {a.submitted}/{a.students}
                    {a.doing ? <span className="tiny muted"> · {a.doing} đang làm</span> : null}
                  </td>
                  {results && <td className="right strong tabular-nums" style={{ color: scoreColor(a.avg) }}>
                    {fmtScore(a.avg)}
                  </td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const STATUS: Record<string, string> = { not_started: 'Chưa làm', in_progress: 'Đang làm', submitted: 'Đã nộp', auto_submitted: 'Tự nộp khi hết giờ' };

type StudentFilter = 'all' | 'doing' | 'signals' | 'late' | 'not_started';

export function Report({ id, classId }: { id: number; classId?: number }) {
  const { meta, toast, user } = useApp();
  const { data, error, loading, reload, setData } = useAsync(() => get(`/api/assignments/${id}/report`), [id]);
  const [tab, setTab] = useState<'students' | 'items' | 'topics' | 'written'>('students');
  const [liveOn, setLiveOn] = useState<boolean>(false);
  const [liveUserToggled, setLiveUserToggled] = useState<boolean>(false);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [lastSyncAt, setLastSyncAt] = useState<number>(() => Date.now());
  const [studentFilter, setStudentFilter] = useState<StudentFilter>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [releasing, setReleasing] = useState<boolean>(false);
  const sharedExamId = data?.assignment.sharedExamId as number | undefined;
  const shared = useAsync(() => sharedExamId
    ? get<{ classes: { id: number; class_id: number; className: string }[] }>(`/api/shared-exams/${sharedExamId}`)
    : Promise.resolve(null), [sharedExamId]);
  const [changingLifecycle, setChangingLifecycle] = useState(false);
  async function changeLifecycle(action: 'publish' | 'cancel') {
    if (action === 'cancel' && !window.confirm('Hủy bài giao này? Hành động này không thể hoàn tác.')) return;
    setChangingLifecycle(true);
    try {
      await post(`/api/assignments/${id}/lifecycle`, { action });
      reload();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Không đổi được trạng thái.');
    } finally {
      setChangingLifecycle(false);
    }
  }

  const assignmentOpenAt = data?.assignment?.openAt ?? 0;
  const assignmentCloseAt = data?.assignment?.closeAt ?? 0;
  const isCurrentlyOpen = Boolean(data?.assignment && Date.now() >= assignmentOpenAt && Date.now() <= assignmentCloseAt);

  useEffect(() => {
    setLiveUserToggled(false);
  }, [id]);

  useEffect(() => {
    if (!liveUserToggled && data?.assignment) {
      setLiveOn(Date.now() >= data.assignment.openAt && Date.now() <= data.assignment.closeAt);
      setLastSyncAt(Date.now());
    }
  }, [data?.assignment?.id, liveUserToggled]);

  const silentRefresh = async () => {
    setSyncing(true);
    try {
      const fresh = await get(`/api/assignments/${id}/report`);
      setData(fresh);
      setLastSyncAt(Date.now());
    } catch {
      // ignore transient silent poll failure
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    if (!liveOn) return;
    const timer = setInterval(() => {
      silentRefresh();
    }, 8000);
    return () => clearInterval(timer);
  }, [liveOn, id]);

  const rows = data?.rows ?? [];
  const liveStats = useMemo(() => {
    let notStarted = 0;
    let doing = 0;
    let submitted = 0;
    let withSignals = 0;
    let latePending = 0;
    for (const r of rows) {
      if (r.status === 'not_started') notStarted++;
      else if (r.status === 'in_progress') doing++;
      else submitted++;
      const hasSig = (r.signals?.hidden || 0) + (r.signals?.fullscreenExit || 0) + (r.signals?.secondDevice || 0) + (r.signals?.paste || 0) + (r.signals?.offline || 0) > 0;
      if (hasSig) withSignals++;
      if (r.late && !r.late.accepted) latePending++;
    }
    return { notStarted, doing, submitted, withSignals, latePending };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rows.filter((r: any) => {
      if (q && !String(r.name || '').toLowerCase().includes(q)) return false;
      if (studentFilter === 'doing') return r.status === 'in_progress';
      if (studentFilter === 'not_started') return r.status === 'not_started';
      if (studentFilter === 'late') return Boolean(r.late && !r.late.accepted);
      if (studentFilter === 'signals') {
        return (r.signals?.hidden || 0) + (r.signals?.fullscreenExit || 0) + (r.signals?.secondDevice || 0) + (r.signals?.paste || 0) + (r.signals?.offline || 0) > 0;
      }
      return true;
    });
  }, [rows, studentFilter, searchTerm]);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (classId && data.assignment.classId !== classId) return <ErrorBox error="Bài này không thuộc lớp đang mở. Hãy chọn bài trong danh sách của lớp." />;
  const s = data.summary;
  const maxH = Math.max(1, ...s.hist);
  const errTotal = Object.values(data.errorCount as Record<string, number>).reduce((a, b) => a + b, 0);
  const acceptLate = async (attemptId: number) => {
    if (!confirm('Chấp nhận phần bài làm gửi muộn (do mất mạng) và chấm lại?')) return;
    try {
      await post(`/api/attempts/${attemptId}/accept-late`);
      toast('Đã chấm lại theo bản gửi muộn.');
      silentRefresh();
    } catch (e: any) {
      toast(e.message);
    }
  };
  const flagged = data.items.filter((i: any) => i.flags.length);
  const showPolicy = data.assignment.showResult || 'after_submit';
  const answersLocked = showPolicy !== 'after_submit' && Date.now() <= data.assignment.closeAt;
  const releaseResultsNow = async () => {
    setReleasing(true);
    try {
      await post(`/api/assignments/${id}/release-results`, {});
      toast('Đã mở công bố điểm và đáp án cho học sinh.');
      await silentRefresh();
    } catch (e: any) {
      toast(e.message || 'Không thể công bố đáp án.');
    } finally {
      setReleasing(false);
    }
  };

  return (
    <div className="stack">
      <div>
        <a className="small" href={sharedExamId ? '#/ky-thi' : user?.role === 'admin' ? '#/thu-vien' : `#/lop/${data.assignment.classId}/ket-qua`}>{sharedExamId ? 'Về danh sách kỳ thi' : user?.role === 'admin' ? 'Về kho đề' : `Về kết quả lớp ${data.assignment.className}`}</a>
        <div className="row between" style={{ flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <div>
            <h2 style={{ marginBottom: 2 }}>{data.assignment.title}</h2>
            <div className="small muted">
              Lớp {data.assignment.className} · {data.assignment.mode === 'exam' ? `thi ${data.assignment.durationMin} phút` : 'bài tập'} · đóng {fmtDateTime(data.assignment.closeAt)} ·{' '}
              <span style={{ color: answersLocked ? '#b45309' : '#15803d', fontWeight: 600 }}>
                {answersLocked
                  ? showPolicy === 'after_close'
                    ? 'Đang ẩn điểm & đáp án'
                    : 'Đang ẩn đáp án chi tiết'
                  : 'Đã công bố đáp án'}
              </span>
            </div>
          </div>

          {/* Live Monitor Controls */}
          <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className={`btn sm ${liveOn ? 'primary' : 'ghost'}`}
              onClick={() => {
                setLiveUserToggled(true);
                setLiveOn((v) => !v);
              }}
              title="Tự động cập nhật tiến độ làm bài và tín hiệu mỗi 8 giây"
            >
              {liveOn ? 'Đang theo dõi trực tiếp (8s)' : isCurrentlyOpen ? 'Bật theo dõi trực tiếp' : 'Theo dõi trực tiếp: Tắt'}
            </button>
            <button
              type="button"
              className="btn sm ghost"
              disabled={syncing}
              onClick={silentRefresh}
              title="Cập nhật dữ liệu mới nhất"
            >
              <RefreshCw size={14} /> {syncing ? 'Đang đồng bộ…' : 'Làm mới'}
            </button>
            <span className="tiny muted tabular-nums">
              Cập nhật {new Date(lastSyncAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          </div>
        </div>

        {shared.data && (
          <section className="card stack" aria-label="Các lớp trong kỳ thi chung">
            <strong>Kỳ thi chung · {shared.data.classes.length} lớp</strong>
            <div className="row wrap">{shared.data.classes.map(room => (
              <a key={room.id} href={user?.role === 'admin' ? `#/bai-giao/${room.id}` : `#/lop/${room.class_id}/ket-qua/${room.id}`}>{room.className}</a>
            ))}</div>
          </section>
        )}
        {data.assignment.lifecycle === 'published' && <AssignmentDistributionLink key={id} assignmentId={id} />}
        {data.assignment.lifecycle === 'draft' && <p className="small muted">Bản nháp. Học sinh sẽ thấy bài sau khi phát hành.</p>}
        {data.assignment.lifecycle === 'cancelled' && <p className="small muted">Bài giao đã hủy.</p>}
        <div className="row wrap mt">
          {data.assignment.lifecycle === 'draft' && (!sharedExamId || shared.data) && <button type="button" className="btn sm primary" disabled={changingLifecycle} onClick={() => changeLifecycle('publish')}>{sharedExamId ? 'Phát hành kỳ thi' : 'Phát hành bài'}</button>}
          {data.assignment.lifecycle !== 'cancelled' && (!sharedExamId || shared.data) && <button type="button" className="btn sm" disabled={changingLifecycle} onClick={() => changeLifecycle('cancel')}>{sharedExamId ? 'Hủy kỳ thi' : 'Hủy bài giao'}</button>}
          <span className="small muted">Tối đa {data.assignment.maxAttempts ?? 1} lượt</span>
        </div>
        <div className="row mt" style={{ flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {(!sharedExamId || shared.data) && <AssignmentExtension id={id} onDone={silentRefresh} />}
          {answersLocked && !sharedExamId && data.assignment.lifecycle === 'published' && (data.assignment.maxAttempts ?? 1) === 1 && (
            <button
              type="button"
              className="btn sm primary"
              disabled={releasing}
              onClick={releaseResultsNow}
            >
              {releasing ? 'Đang mở…' : 'Công bố đáp án ngay'}
            </button>
          )}
          <button className="btn sm" onClick={() => download(`/api/assignments/${id}/export.xlsx`, `diem-bai-giao-${id}.xlsx`).catch((e) => toast(e.message))}>
            Xuất bảng điểm Excel
          </button>
          <button className="btn ghost sm" onClick={() => download(`/api/assignments/${id}/export.csv`, `diem-bai-giao-${id}.csv`).catch((e) => toast(e.message))}>
            CSV
          </button>
        </div>
      </div>

      {/* Live Proctoring Status Strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
          gap: 10,
          padding: 12,
          borderRadius: 12,
          border: '1px solid var(--line)',
          background: '#f8fafc',
        }}
      >
        <div>
          <div className="tiny muted">Chưa vào làm</div>
          <div className="tabular-nums" style={{ fontSize: 18, fontWeight: 800, color: '#475569' }}>{liveStats.notStarted}</div>
        </div>
        <div>
          <div className="tiny muted">Đang làm bài</div>
          <div className="tabular-nums" style={{ fontSize: 18, fontWeight: 800, color: '#2563eb' }}>{liveStats.doing}</div>
        </div>
        <div>
          <div className="tiny muted">Đã nộp</div>
          <div className="tabular-nums" style={{ fontSize: 18, fontWeight: 800, color: '#16a34a' }}>{liveStats.submitted}</div>
        </div>
        <div>
          <div className="tiny muted">Có tín hiệu cần xem</div>
          <div className="tabular-nums" style={{ fontSize: 18, fontWeight: 800, color: liveStats.withSignals > 0 ? '#d97706' : '#64748b' }}>{liveStats.withSignals}</div>
        </div>
        <div>
          <div className="tiny muted">Nộp muộn chờ duyệt</div>
          <div className="tabular-nums" style={{ fontSize: 18, fontWeight: 800, color: liveStats.latePending > 0 ? '#dc2626' : '#64748b' }}>{liveStats.latePending}</div>
        </div>
      </div>

      <div className="stat-widget-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
        <div className="stat-widget">
          <div className="stat-widget-icon blue">
            <Icon name="chart" />
          </div>
          <div className="stat-widget-info">
            <span className="stat-widget-num tabular-nums" style={{ color: scoreColor(s.avg) }}>{fmtScore(s.avg)}</span>
            <span className="stat-widget-label">Điểm trung bình</span>
          </div>
        </div>
        <div className="stat-widget">
          <div className="stat-widget-icon green">
            <Icon name="exam" />
          </div>
          <div className="stat-widget-info">
            <span className="stat-widget-num tabular-nums">{s.submitted}/{s.students}</span>
            <span className="stat-widget-label">Đã nộp{s.doing ? ` · ${s.doing} đang làm` : ''}</span>
          </div>
        </div>
        <div className="widget-card" style={{ padding: 14 }}>
          <div className="widget-title" style={{ fontSize: 13, marginBottom: 8 }}>Phổ điểm</div>
          <div className="hist">
            {s.hist.map((n: number, i: number) => (
              <div key={i} style={{ height: `${(n / maxH) * 100}%`, background: i < 5 ? 'var(--bad)' : i < 7 ? 'var(--accent)' : 'var(--good)' }} title={`${i} điểm: ${n} em`} />
            ))}
          </div>
          <div className="hist-labels">
            {s.hist.map((_: number, i: number) => (
              <span key={i}>{i}</span>
            ))}
          </div>
        </div>
        <div className="widget-card" style={{ padding: 14 }}>
          <div className="widget-title" style={{ fontSize: 13, marginBottom: 8 }}>Kiểu lỗi phổ biến</div>
          {Object.entries(data.errorCount as Record<string, number>)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .map(([k, n]) => (
              <div key={k} className="row between tiny tabular-nums" style={{ marginBottom: 4 }}>
                <ErrorTypeBadge type={k} />
                <span>{errTotal ? pct(n / errTotal) : '—'}</span>
              </div>
            ))}
        </div>
      </div>
      {s.submitted > 0 && <div className="card row wrap" style={{ gap: 18 }}>
        <span className="small">Hoàn thành: <b>{s.students ? pct(s.submitted / s.students) : '—'}</b></span>
        <span className="small">Đạt từ 5: <b>{s.hist.slice(5).reduce((a: number, b: number) => a + b, 0)}</b></span>
        <span className="small">Từ 8: <b>{s.hist.slice(8).reduce((a: number, b: number) => a + b, 0)}</b></span>
        <span className="small">Dưới 5: <b>{s.hist.slice(0, 5).reduce((a: number, b: number) => a + b, 0)}</b></span>
      </div>}
      {flagged.length > 0 && (
        <div className="alert warn small">
          {flagged.length} câu có dấu hiệu bất thường (quá khó, quá dễ hoặc nghi sai đáp án). Xem thẻ "Phân tích câu hỏi".
        </div>
      )}
      <div className="seg">
        <button className={tab === 'students' ? 'on' : ''} onClick={() => setTab('students')}>
          Học sinh
        </button>
        <button className={tab === 'items' ? 'on' : ''} onClick={() => setTab('items')}>
          Phân tích câu hỏi
        </button>
        {data.assignment.writtenWork && <button className={tab === 'written' ? 'on' : ''} onClick={() => setTab('written')}>Chấm tự luận</button>}
        <button className={tab === 'topics' ? 'on' : ''} onClick={() => setTab('topics')}>
          Chuyên đề
        </button>
      </div>
      {tab === 'written' && data.assignment.writtenWork && <TeacherWrittenWork assignmentId={id} />}
      {tab === 'students' && (
        <div className="card stack" style={{ gap: 12 }}>
          <div className="row between" style={{ flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <div className="seg" role="group" aria-label="Lọc trạng thái học sinh">
              <button type="button" className={studentFilter === 'all' ? 'on' : ''} onClick={() => setStudentFilter('all')}>
                Tất cả ({rows.length})
              </button>
              <button type="button" className={studentFilter === 'doing' ? 'on' : ''} onClick={() => setStudentFilter('doing')}>
                Đang làm ({liveStats.doing})
              </button>
              <button type="button" className={studentFilter === 'signals' ? 'on' : ''} onClick={() => setStudentFilter('signals')}>
                Cần chú ý ({liveStats.withSignals})
              </button>
              <button type="button" className={studentFilter === 'late' ? 'on' : ''} onClick={() => setStudentFilter('late')}>
                Nộp muộn ({liveStats.latePending})
              </button>
              <button type="button" className={studentFilter === 'not_started' ? 'on' : ''} onClick={() => setStudentFilter('not_started')}>
                Chưa vào ({liveStats.notStarted})
              </button>
            </div>
            <input
              type="search"
              className="input sm"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tìm tên học sinh…"
              style={{ maxWidth: 220 }}
            />
          </div>

          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>Học sinh</th>
                  <th>Trạng thái / Tiến độ</th>
                  <th className="right">Điểm</th>
                  <th>I / II / III</th>
                  <th>Lỗi chính</th>
                  <th>Tín hiệu</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="small muted" style={{ textAlign: 'center', padding: 20 }}>
                      Không có học sinh nào khớp bộ lọc đang chọn.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((r: any) => {
                    const sig = [
                      r.signals?.hidden && `rời tab ${r.signals.hidden}`,
                      r.signals?.fullscreenExit && `thoát toàn màn ${r.signals.fullscreenExit}`,
                      r.signals?.secondDevice && 'máy khác',
                      r.signals?.paste && `dán ${r.signals.paste}`,
                      r.signals?.offline && `mất mạng ${r.signals.offline}`,
                    ].filter(Boolean);
                    return (
                      <tr key={r.studentId} className={r.attemptId && r.score10 !== null ? 'click' : ''} onClick={() => r.attemptId && r.score10 !== null && (location.hash = `/bai-lam/${r.attemptId}`)}>
                        <td>
                          <a href={`#/hoc-sinh/${r.studentId}`} onClick={(e) => e.stopPropagation()}>
                            {r.name}
                          </a>
                          {r.variantCode && (
                            <div className="tiny muted tabular-nums">Mã đề {r.variantCode}</div>
                          )}
                        </td>
                        <td className="small">
                          <div>{STATUS[r.status]}</div>
                          {r.status === 'in_progress' && typeof r.answeredCount === 'number' && (
                            <div className="tiny muted tabular-nums">
                              Đã chọn {r.answeredCount}/{r.totalItems} câu
                            </div>
                          )}
                        </td>
                        <td className="right strong tabular-nums" style={{ color: scoreColor(r.score10) }}>
                          {fmtScore(r.score10)}
                        </td>
                        <td className="small muted tabular-nums">{r.byPart ? `${fmtScore(r.byPart.I.points)} / ${fmtScore(r.byPart.II.points)} / ${fmtScore(r.byPart.III.points)}` : ''}</td>
                        <td>{r.dominantError && <ErrorTypeBadge type={r.dominantError} />}</td>
                        <td className="tiny">
                          {sig.length ? <span className="badge amber">{sig.join(' · ')}</span> : <span className="muted">—</span>}
                          {r.late && !r.late.accepted && (
                            <button
                              className="btn sm"
                              style={{ marginLeft: 6 }}
                              onClick={(e) => {
                                e.stopPropagation();
                                acceptLate(r.attemptId);
                              }}
                            >
                              Nhận bản gửi muộn
                            </button>
                          )}
                          {r.late?.accepted && <span className="badge">Đã nhận bản muộn</span>}
                        </td>
                        <td>{r.attemptId && <AttemptActions attemptId={r.attemptId} status={r.status} onDone={silentRefresh} />}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <p className="tiny muted mt">Tín hiệu (rời tab, thoát toàn màn hình, mở trên máy khác, dán chữ, mất mạng) chỉ để giáo viên xem xét, không tự kết luận gian lận. Bấm một dòng để xem bài làm.</p>
        </div>
      )}
      {tab === 'items' && (
        <div className="stack">
          {data.items.map((it: any, i: number) => (
            <div key={it.qid} className="card flat">
              <div className="row mb" style={{ gap: 6 }}>
                <b>Câu {i + 1}</b>
                <span className="tiny muted">{topicName(meta, it.topic)}</span>
                <span style={{ flex: 1 }} />
                <span className="small tabular-nums">
                  Tỉ lệ điểm <b>{pct(it.p)}</b>
                </span>
                <span className="small tabular-nums" title="Độ phân biệt: nhóm 27% điểm cao trừ nhóm 27% điểm thấp. Trên 0,3 là tốt.">
                  Phân biệt <b>{it.disc === null ? '—' : it.disc.toFixed(2)}</b>
                </span>
                {it.medianSec ? (
                  <span className="small tabular-nums" title="Thời gian làm câu này: trung vị của cả lớp">
                    Thời gian <b>{it.medianSec >= 60 ? `${Math.floor(it.medianSec / 60)}′${String(Math.round(it.medianSec % 60)).padStart(2, '0')}″` : `${Math.round(it.medianSec)}″`}</b>
                  </span>
                ) : null}
                {it.flaggedBy > 0 && (
                  <span className="su-chip is-warn" title="Số em đánh dấu câu này là còn phân vân khi làm bài">{it.flaggedBy} em phân vân</span>
                )}
              </div>
              <MathText as="div" className="small" text={it.stem} />
              {it.choices && (
                <div className="grid-4 mt" style={{ gap: 6 }}>
                  {it.options.map((o: string, k: number) => {
                    const n = it.choices[k];
                    const tot = it.choices.reduce((a: number, b: number) => a + b, 0) || 1;
                    return (
                      <div key={k} className="small">
                        <div className="row between">
                          <span style={{ color: k === it.answer ? 'var(--good)' : undefined, fontWeight: k === it.answer ? 700 : 400 }}>
                            {'ABCD'[k]}. <MathText text={o} />
                          </span>
                          <span className="muted tabular-nums">{n}</span>
                        </div>
                        <Bar value={n / tot} color={k === it.answer ? 'var(--good)' : 'var(--ink-3)'} />
                      </div>
                    );
                  })}
                </div>
              )}
              {it.choices && <div className="tiny muted mt">Phương án theo đề gốc (trước khi đảo). Bỏ trống: {it.choices[4]}.</div>}
              {it.flags.map((f: string, k: number) => (
                <div key={k} className="alert warn small mt">
                  {f}
                </div>
              ))}
              {it.type === 'mcq' && it.flags.length > 0 && (
                <button
                  className="btn sm mt"
                  onClick={async () => {
                    const letter = prompt('Đáp án ĐÚNG của câu này theo đề gốc là phương án nào? (A, B, C hoặc D)\nHệ thống sẽ chấm lại mọi bài đã nộp và giữ điểm đã chỉnh thủ công.');
                    const selected = String(letter ?? '').trim().toUpperCase();
                    if (!/^[ABCD]$/.test(selected)) return;
                    const idx = 'ABCD'.indexOf(selected);
                    const reason = prompt('Lý do sửa đáp án (bắt buộc, được ghi vào nhật ký):');
                    if (!reason) return;
                    try {
                      const url = `/api/exams/${data.assignment.examId}/fix-answer`;
                      const requestId = globalThis.crypto?.randomUUID?.() ?? Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
                      const correction = { qid: it.qid, answer: idx, expectedAnswer: it.answer, reason, requestId };
                      const r = await post(url, correction).catch((error) => {
                        if (error.status === 0) return post(url, correction);
                        throw error;
                      });
                      toast(`Đã chấm lại ${r.regraded} bài, ${r.changed} bài đổi điểm.`);
                      silentRefresh();
                    } catch (e: any) {
                      toast(e.message);
                    }
                  }}
                >
                  Sửa đáp án đề và chấm lại
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {tab === 'topics' && (
        <div className="card">
          <h2>Cả lớp theo chuyên đề</h2>
          {data.topics.map((t: any) => (
            <div key={t.topic} className="mb">
              <div className="row between small tabular-nums">
                <span>{t.name}</span>
                <b>{pct(t.ratio)}</b>
              </div>
              <Bar value={t.ratio} />
            </div>
          ))}
          {data.topics.filter((t: any) => t.ratio < 0.5).length > 0 && (
            <div className="alert info small mt">
              Nên dạy lại: {data.topics.filter((t: any) => t.ratio < 0.5).map((t: any) => t.name).join('; ')}.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
