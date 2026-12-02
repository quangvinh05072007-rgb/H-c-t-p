import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  BookOpenCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Layers,
  Plus,
  Sparkles,
  Users,
} from 'lucide-react';
import { get, post } from '../../api';
import { ErrorBox, fmtDateTime, fmtScore, go, Loading, scoreColor, topicName, useApp, useAsync, useRoute } from '../../ui/kit';
import { ClassView } from './ClassView';
import { ClassHeatmapPanel } from '../../ui/teacher/ClassHeatmapPanel';
import { Assignments, Report } from './Report';
import { Appeals } from './Appeals';
import { ClassroomHeaderAndTabs } from '../classroom/ClassroomHeaderAndTabs';
import { AssessmentTab } from '../classroom/AssessmentTab';
import { AnnouncementsView, ClassInfoView, MembersView } from '../classroom/ClassExtraViews';
import { formatDeadlineShort } from '../classroom/classroomState';
import '../../ui/examBuilder/teacher-workflows.css';
import type { ClassroomSummary, ClassroomTab, TeacherClassPayload } from '../classroom/types';

type LegacyTab = ClassroomTab | 'students' | 'work' | 'results' | 'settings';

function normalizeTab(tab?: LegacyTab): ClassroomTab {
  if (!tab) return 'people';
  if (tab === 'modules') return 'quizzes';
  if (tab === 'students') return 'people';
  if (tab === 'work') return 'quizzes';
  if (tab === 'results') return 'grades';
  if (tab === 'settings') return 'info';
  return tab;
}

export function ClassWorkspace({
  id,
  tab = 'people',
  assignmentId,
}: {
  id: number;
  tab?: LegacyTab;
  assignmentId?: number;
}) {
  const { meta, user, toast } = useApp();
  const { query } = useRoute();

  const [activeTab, setActiveTab] = useState<ClassroomTab>(() => normalizeTab(tab));
  const [rotatingCode, setRotatingCode] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const view = query.get('view');
  const [resultTab, setResultTab] = useState('scores');

  useEffect(() => {
    setActiveTab(normalizeTab(tab));
  }, [tab, id]);

  useEffect(() => {
    if (view === 'period') {
      window.location.replace(`#/bao-cao/lop/${id}`);
      return;
    }
    setResultTab(view === 'support' || view === 'analysis' ? 'analysis' : view === 'appeals' ? 'appeals' : 'scores');
  }, [view, id]);

  const { data, error, loading, reload, setData } = useAsync(() => get<TeacherClassPayload>(`/api/classes/${id}`), [id]);
  const { data: listData } = useAsync(() => get<{ classes: ClassroomSummary[] }>('/api/classes?limit=50'), []);
  const { data: weakData, reload: reloadWeak } = useAsync(
    () => get<{ weakGroups: { topic: string; topicName: string; count: number; avgMastery: number }[] }>(`/api/classes/${id}/weak-groups`).catch(() => ({ weakGroups: [] })),
    [id],
  );
  const { data: reviewData, reload: reloadReview } = useAsync(
    () =>
      get<{
        classes: {
          id: number;
          name: string;
          studentsWithOverdue: number;
          totalOverdue: number;
          totalDue: number;
          students: { id: number; name: string; total: number; due: number; overdue: number; maxOverdueDays: number }[];
        }[];
      }>(`/api/teacher/review-stats?classId=${id}`).catch(() => ({ classes: [] })),
    [id],
  );

  const cls = data?.class ?? null;
  const students = data?.students ?? [];
  const assignments = data?.assignments ?? [];
  const modules = data?.modules ?? [];
  const announcements = data?.announcements ?? [];
  const weakGroups = weakData?.weakGroups ?? [];
  const reviewSummary = reviewData?.classes?.[0] ?? null;
  const [showAllOverdue, setShowAllOverdue] = useState(false);
  const [showAllGoals, setShowAllGoals] = useState(false);
  const { data: goalData } = useAsync(() => get<{ students: any[]; withTarget: number }>(`/api/classes/${id}/goals`).catch(() => ({ students: [], withTarget: 0 })), [id]);
  const assignDifferentiated = async (topic: string) => {
    if (!confirm('Chia lớp theo mức thành thạo chuyên đề này và giao mỗi nhóm một phiếu luyện vừa sức (hạn 7 ngày)?')) return;
    try {
      const r = await post<any>(`/api/classes/${id}/differentiated`, { topic, count: 8 });
      toast(`Đã giao ${r.created.length} phiếu: ${r.created.map((c: any) => `${c.label} (${c.students} em)`).join(', ')}${r.skipped.length ? `. Bỏ qua ${r.skipped.map((c: any) => c.label).join(', ')}: không đủ câu.` : '.'}`);
      reload();
    } catch (e: any) {
      toast(e.message || 'Không giao được bài phân hóa.');
    }
  };
  const overdueStudents = useMemo(
    () =>
      (reviewSummary?.students ?? [])
        .filter((s) => s.overdue > 0 || s.due > 0)
        .sort((a, b) => b.overdue - a.overdue || b.due - a.due),
    [reviewSummary],
  );
  const allClasses = listData?.classes ?? [];

  const stats = useMemo(() => {
    const now = Date.now();
    const openExams = assignments.filter((a) => a.mode === 'exam' && a.open_at <= now && a.close_at >= now);
    const openHw = assignments.filter((a) => a.mode === 'homework' && a.open_at <= now && a.close_at >= now);
    const openAll = assignments.filter((a) => a.open_at <= now && a.close_at >= now);

    const totalPossibleSubs = assignments.length * Math.max(1, students.length);
    const totalSubs = assignments.reduce((s, a) => s + Number(a.submitted || 0), 0);
    const submitRate = assignments.length > 0 && students.length > 0
      ? Math.round((totalSubs / totalPossibleSubs) * 100)
      : null;

    const scored = assignments.filter((a) => a.avg !== null && a.avg !== undefined);
    const avgClassScore = scored.length
      ? scored.reduce((s, a) => s + Number(a.avg || 0), 0) / scored.length
      : null;

    return {
      openExamsCount: openExams.length,
      openHwCount: openHw.length,
      openAll,
      submitRate,
      avgClassScore,
    };
  }, [assignments, students.length]);

  if (loading && !data) return <Loading text="Đang mở không gian lớp học…" />;
  if (error || !cls) return <ErrorBox error={error ?? 'Không mở được lớp học.'} onRetry={reload} />;

  const copyClassCode = async () => {
    try {
      await navigator.clipboard.writeText(cls.code);
      toast('Đã sao chép mã tham gia.');
    } catch {
      toast('Chưa sao chép được mã lớp.');
    }
  };

  const assignRemedial5Q = async (topicCode?: string) => {
    setBusyAction(true);
    try {
      await post(`/api/teacher/classes/${id}/remedial`, topicCode ? { topic: topicCode } : {});
      toast('Đã giao bài củng cố 5 câu cho lớp!');
      reload();
      reloadWeak();
    } catch (err: any) {
      toast(err.message || 'Không thể tạo bài củng cố.');
    } finally {
      setBusyAction(false);
    }
  };

  const assignWeakPractice = async (topicCode: string) => {
    setBusyAction(true);
    try {
      await post(`/api/teacher/classes/${id}/practice-assignment`, { topic: topicCode });
      toast(`Đã giao phiếu luyện ${topicName(meta, topicCode)} cho nhóm cần củng cố!`);
      reload();
      reloadWeak();
    } catch (err: any) {
      toast(err.message || 'Không thể giao phiếu luyện.');
    } finally {
      setBusyAction(false);
    }
  };

  const remindReview = async (mode: 'announce' | 'assign', targetIds?: number[]) => {
    setBusyAction(true);
    try {
      const res = await post<any>(`/api/teacher/classes/${id}/remind-review`, {
        mode,
        ...(targetIds?.length ? { studentIds: targetIds } : {}),
      });
      if (mode === 'assign') {
        toast(`Đã giao "${res.title}" (${res.questionCount} câu) cho ${res.targetCount} học sinh đang nợ ôn!`);
      } else {
        toast(`Đã ghim thông báo nhắc ôn tập cho lớp (${res.remindedCount} bạn có câu đến hạn).`);
      }
      reload();
      reloadReview();
    } catch (err: any) {
      toast(err.message || 'Không thể thực hiện thao tác nhắc ôn tập.');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="cls-scope cls-workspace">
      <ClassroomHeaderAndTabs
        cls={cls}
        role={user.role}
        activeTab={activeTab}
        onSelectTab={(nextTab) => {
          setActiveTab(nextTab);
        }}
        onBackToDirectory={() => go('/lop-hoc')}
        onCopyCode={copyClassCode}
        allClasses={allClasses}
        onSwitchClass={(cid) => go(`/lop/${cid}`)}
        counts={{
          openQuizzes: stats.openExamsCount,
          openHomework: stats.openHwCount,
          announcements: announcements.length,
          members: students.length,
          appeals: data?.appealsCount ?? 0,
        }}
        primaryAction={{
          label: 'Giao đề',
          onClick: () => go(`/thu-vien?classId=${id}`),
        }}
      />

      <div className="cc-work-pane">
      {activeTab === 'overview' && (
        <div className="cc-overview">
          <section className="se-class-shortcuts" aria-label="Công việc trong lớp">
            <button type="button" onClick={() => setActiveTab('people')}>
              <Users size={19} aria-hidden="true" /><span><strong>Học sinh</strong><small>Xem danh sách, thêm học sinh hoặc nhập Excel</small></span><ArrowRight size={15} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => setActiveTab('quizzes')}>
              <ClipboardCheck size={19} aria-hidden="true" /><span><strong>Bài tập và đề thi</strong><small>Xem bài đã giao và tiến độ làm bài</small></span><ArrowRight size={15} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => setActiveTab('announcements')}>
              <Bell size={19} aria-hidden="true" /><span><strong>Bảng tin</strong><small>Thông báo và nhắc việc cho lớp</small></span><ArrowRight size={15} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => { setResultTab('scores'); setActiveTab('grades'); }}>
              <BarChart3 size={19} aria-hidden="true" /><span><strong>Bảng điểm</strong><small>Xem kết quả theo bài đã giao</small></span><ArrowRight size={15} aria-hidden="true" />
            </button>
          </section>
          {!cls.archived_at && <div className="se-class-start">
            <a className="btn" href={`#/tai-de?classId=${id}`}><Plus size={15} aria-hidden="true" /> Nhập đề cho lớp</a>
            <a className="btn" href={`#/ra-de?classId=${id}`}><Layers size={15} aria-hidden="true" /> Tạo đề cho lớp</a>
          </div>}
          <div className="cc-metrics" aria-label="Số liệu lớp">
            <button type="button" onClick={() => setActiveTab('people')}><strong>{students.length}</strong><span>Học sinh</span></button>
            <button type="button" onClick={() => setActiveTab('quizzes')}><strong>{stats.openAll.length}</strong><span>Bài đang mở</span></button>
            <button type="button" onClick={() => { setResultTab('scores'); setActiveTab('grades'); }}><strong>{assignments.reduce((sum, a) => sum + Number(a.submitted || 0), 0)}</strong><span>Lượt nộp bài</span></button>
            <button type="button" onClick={() => { setResultTab('scores'); setActiveTab('grades'); }}><strong>{stats.avgClassScore === null ? '—' : fmtScore(stats.avgClassScore)}</strong><span>TB các bài đã chấm</span></button>
          </div>
          <section className="cc-section">
            <div className="cc-section-head"><h2>Bài giao gần đây</h2><button type="button" className="cls-text-link" onClick={() => setActiveTab('quizzes')}>Xem tất cả <ArrowRight size={14} /></button></div>
            {!assignments.length ? <div className="cc-empty">Chưa có bài giao. <a href={`#/thu-vien?classId=${id}`}>Giao đề đầu tiên</a></div> :
              [...assignments].sort((a,b) => Number(stats.openAll.some(x => x.id === b.id)) - Number(stats.openAll.some(x => x.id === a.id)) || b.id - a.id).slice(0, 5).map(a => (
              <div className="cc-assignment-row" key={a.id}>
                <div className="cc-assignment-name"><strong>{a.title}</strong><small>{a.mode === 'exam' ? 'Kiểm tra' : 'Bài tập'} · {formatDeadlineShort(a.close_at).label}</small></div>
                <span className="cc-submissions">{a.submitted ?? 0} đã nộp</span>
                <span className="cc-average">{a.avg == null ? '—' : fmtScore(a.avg)}</span>
                <a className="cls-text-link" href={`#/lop/${id}/ket-qua/${a.id}`}>Kết quả <ArrowRight size={14} /></a>
              </div>))}
          </section>
          <section className="cc-section">
            <div className="cc-section-head"><h2>Cần theo dõi</h2></div>
            <button className="cc-follow-row" type="button" onClick={() => { setResultTab('analysis'); setActiveTab('grades'); }}><span>Chuyên đề cần củng cố</span><strong>{weakGroups.length}</strong><ArrowRight size={15} /></button>
            <button className="cc-follow-row" type="button" onClick={() => { setResultTab('analysis'); setActiveTab('grades'); }}><span>Học sinh đến hạn hoặc quá hạn ôn</span><strong>{overdueStudents.length}</strong><ArrowRight size={15} /></button>
            <button className="cc-follow-row" type="button" onClick={() => { setResultTab('appeals'); setActiveTab('grades'); }}><span>Khiếu nại cần xử lý</span><strong>{data?.appealsCount ?? 0}</strong><ArrowRight size={15} /></button>
          </section>
        </div>
      )}

      {(activeTab === 'quizzes' || activeTab === 'assignments') && (
        <AssessmentTab key={`${id}-${activeTab}`} mode="all" initialType={activeTab === 'assignments' ? 'homework' : 'all'} role={user.role}
          classId={id} totalStudents={students.length} assignments={assignments} modules={modules} />
      )}

      {/* GRADES & ANALYTICS TAB */}
      {activeTab === 'grades' &&
        (assignmentId ? (
          <Report id={assignmentId} classId={id} />
        ) : (
          <div className="cls-grades-wrap">
            <div className="cls-modules-toolbar">
              <div className="cls-segmented" role="group" aria-label="Loại thống kê điểm">
                {[
                  ['scores', 'Bảng điểm'],
                  ['analysis', 'Phân tích'],
                  ['appeals', `Khiếu nại${(data?.appealsCount ?? 0) > 0 ? ` (${data?.appealsCount})` : ''}`],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={resultTab === value ? 'is-active' : ''}
                    aria-pressed={resultTab === value}
                    onClick={() => setResultTab(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <a className="btn sm" href={`#/bao-cao/lop/${id}`}>Báo cáo định kỳ</a>
            </div>

            <div className="cls-surface-card">
              {resultTab === 'scores' && <Assignments classId={id} />}
              {resultTab === 'analysis' && (
                <div className="stack" style={{ gap: 20 }}>
                  <ClassHeatmapPanel classId={id} onAssigned={reload} />
                  <ClassView id={id} embedded />
                </div>
              )}
              {resultTab === 'analysis' && <div className="cc-support">
            {(weakGroups.length > 0 || (data?.actions?.length ?? 0) > 0) && (
              <section className="cls-surface-card">
                <div className="cls-card-head">
                  <h2>Nhóm chuyên đề cần hỗ trợ</h2>
                  <div className="row" style={{ gap: 10, alignItems: 'center' }}>
                    {weakGroups.length > 0 && (
                      <button
                        type="button"
                        className="cls-btn cls-btn-sm cls-btn-primary"
                        disabled={busyAction}
                        onClick={() => assignRemedial5Q(weakGroups[0]?.topic)}
                      >
                        <Plus size={13} /> Giao củng cố 5 câu
                      </button>
                    )}
                    {weakGroups.length > 0 && (
                      <a
                        className="cls-btn cls-btn-sm cls-btn-ghost"
                        href={`#/ra-de?classId=${id}&topics=${encodeURIComponent(weakGroups.slice(0, 3).map((w) => w.topic).join(','))}&title=${encodeURIComponent(`Đề ôn tập củng cố - ${cls.name}`)}`}
                      >
                        Soạn đề ôn
                      </a>
                    )}
                    <button
                      type="button"
                      className="cls-text-link"
                      onClick={() => {
                        setResultTab('analysis');
                        setActiveTab('grades');
                      }}
                    >
                      Xem Heatmap lớp <ArrowRight size={14} />
                    </button>
                  </div>
                </div>

                <div className="cls-todo-list">
                  {weakGroups.slice(0, 3).map((wg) => (
                    <div key={wg.topic} className="cls-todo-row">
                      <div className="cls-todo-left">
                        <div className="cls-todo-title">{wg.topicName}</div>
                        <div className="cls-todo-meta">
                          <span>{wg.count} học sinh cần ôn</span>
                          <span aria-hidden="true">·</span>
                          <span>Mức nắm vững TB: {Math.round(wg.avgMastery * 100)}%</span>
                        </div>
                      </div>
                      <div className="cls-todo-right">
                        <a
                          className="cls-btn cls-btn-sm cls-btn-ghost"
                          href={`#/ra-de?classId=${id}&topics=${encodeURIComponent(wg.topic)}&title=${encodeURIComponent(`Đề ôn ${wg.topicName} - ${cls.name}`)}`}
                        >
                          Soạn đề chuyên đề
                        </a>
                        <button
                          type="button"
                          className="cls-btn cls-btn-sm cls-btn-ghost"
                          disabled={busyAction}
                          onClick={() => assignWeakPractice(wg.topic)}
                        >
                          Giao phiếu luyện nhóm yếu
                        </button>
                        <button
                          type="button"
                          className="cls-btn cls-btn-sm cls-btn-primary"
                          disabled={busyAction}
                          onClick={() => assignDifferentiated(wg.topic)}
                          title="Chia lớp thành 3 nhóm theo mức thành thạo, mỗi nhóm một phiếu khó dễ khác nhau"
                        >
                          Giao phân hóa 3 mức
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Mục tiêu điểm của học sinh */}
            {goalData && goalData.students.length > 0 && (
              <section className="cls-surface-card" aria-label="Mục tiêu điểm của học sinh">
                <div className="cls-card-head">
                  <h2>Mục tiêu điểm</h2>
                  <span className="cls-muted-text">{goalData.withTarget}/{goalData.students.length} em đã đặt mục tiêu</span>
                </div>
                <div className="cls-todo-list">
                  {goalData.students.slice(0, showAllGoals ? goalData.students.length : 5).map((g: any) => (
                    <div key={g.id} className="cls-todo-row">
                      <div className="cls-todo-left">
                        <div className="cls-todo-title"><a href={`#/hoc-sinh/${g.id}`}>{g.name}</a></div>
                        <div className="cls-todo-meta tabular-nums">
                          <span>Mục tiêu {g.target !== null ? fmtScore(g.target) : '—'}</span>
                          <span aria-hidden="true">·</span>
                          <span>Dự báo {g.forecast ? `${fmtScore(g.forecast.score)} (${fmtScore(g.forecast.low)}–${fmtScore(g.forecast.high)})` : 'chưa đủ bài'}</span>
                          {g.weakest && (<><span aria-hidden="true">·</span><span>Gỡ điểm: {g.weakest}</span></>)}
                        </div>
                      </div>
                      <div className="cls-todo-right">
                        {g.gap !== null && (
                          <span className={`su-chip ${g.gap >= 1.5 ? 'is-bad' : g.gap > 0 ? 'is-warn' : 'is-good'}`}>
                            {g.gap > 0 ? `Thiếu ${fmtScore(g.gap)}` : 'Đạt mục tiêu'}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                  {goalData.students.length > 5 && (
                    <button type="button" className="cls-text-link" style={{ alignSelf: 'flex-start', marginTop: 4 }} onClick={() => setShowAllGoals((v) => !v)}>
                      {showAllGoals ? 'Thu gọn' : `Xem cả lớp (${goalData.students.length})`}
                    </button>
                  )}
                </div>
              </section>
            )}

            {/* Spaced-Repetition / Mistake Notebook Compliance */}
            <section className="cls-surface-card" aria-label="Theo dõi Sổ tay lỗi sai và nợ ôn tập">
              <div className="cls-card-head">
                <div>
                  <h2 style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <BookOpenCheck size={17} /> Sổ tay lỗi sai &amp; Nợ ôn tập
                  </h2>
                  <div className="cls-muted-text" style={{ marginTop: 2 }}>
                    {reviewSummary && (reviewSummary.totalDue > 0 || reviewSummary.totalOverdue > 0) ? (
                      <span className="tabular-nums">
                        {reviewSummary.studentsWithOverdue} học sinh quá hạn · {reviewSummary.totalOverdue} câu quá hạn · {reviewSummary.totalDue} câu đến hạn hôm nay
                      </span>
                    ) : (
                      'Theo dõi mức độ hoàn thành ôn lại các câu từng làm sai của học sinh trong lớp.'
                    )}
                  </div>
                </div>
                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="cls-btn cls-btn-sm cls-btn-ghost"
                    disabled={busyAction}
                    onClick={() => remindReview('announce')}
                  >
                    <Bell size={14} /> Nhắc ôn cả lớp
                  </button>
                  {overdueStudents.length > 0 && (
                    <button
                      type="button"
                      className="cls-btn cls-btn-sm cls-btn-primary"
                      disabled={busyAction}
                      onClick={() => remindReview('assign', overdueStudents.map((s) => s.id))}
                    >
                      <Plus size={14} /> Giao luyện bù ({overdueStudents.length} HS)
                    </button>
                  )}
                </div>
              </div>

              {overdueStudents.length === 0 ? (
                <div className="cls-muted-text">
                  Hiện chưa có học sinh nào quá hạn hoặc đến hạn ôn tập Sổ tay lỗi sai.
                </div>
              ) : (
                <div className="cls-todo-list">
                  {overdueStudents.slice(0, showAllOverdue ? overdueStudents.length : 3).map((st) => (
                    <div key={st.id} className="cls-todo-row">
                      <div className="cls-todo-left">
                        <div className="cls-todo-title">
                          <a href={`#/hoc-sinh/${st.id}`}>{st.name}</a>
                        </div>
                        <div className="cls-todo-meta tabular-nums">
                          <span>{st.overdue > 0 ? `${st.overdue} câu quá hạn` : `${st.due} câu đến hạn`}</span>
                          <span aria-hidden="true">·</span>
                          <span>Tổng sổ tay: {st.total} câu</span>
                          {st.maxOverdueDays > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="cls-text-warn">Trễ {st.maxOverdueDays} ngày</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="cls-todo-right">
                        <a className="cls-btn cls-btn-sm cls-btn-ghost" href={`#/hoc-sinh/${st.id}`}>
                          Xem hồ sơ
                        </a>
                      </div>
                    </div>
                  ))}
                  {overdueStudents.length > 3 && (
                    <button type="button" className="cls-text-link" style={{ alignSelf: 'flex-start', marginTop: 4 }} onClick={() => setShowAllOverdue((v) => !v)}>
                      {showAllOverdue ? 'Thu gọn' : `Xem thêm ${overdueStudents.length - 3} em`}
                    </button>
                  )}
                </div>
              )}
            </section>

</div>}
              {resultTab === 'appeals' && <Appeals classId={id} />}
            </div>
          </div>
        ))}

      {/* ANNOUNCEMENTS TAB */}
      {activeTab === 'announcements' && (
        <AnnouncementsView classId={id} role="teacher" announcements={announcements} onReload={reload} />
      )}

      {/* PEOPLE TAB */}
      {activeTab === 'people' && (
        <MembersView
          cls={cls}
          members={students}
          onChanged={reload}
          onCopyCode={copyClassCode}
        />
      )}

      {/* CLASS INFO TAB */}
      {activeTab === 'info' && (
        <div className="stack"><ClassInfoView cls={{ ...cls, students: students.length }} role="teacher" onCopyCode={copyClassCode}
          rotatingCode={rotatingCode} onRotateCode={async () => {
            if (rotatingCode || !window.confirm('Đổi mã tham gia? Mã cũ sẽ hết hiệu lực, học sinh trong lớp vẫn giữ nguyên.')) return;
            setRotatingCode(true);
            try {
              const { code } = await post<{ code: string }>(`/api/classes/${id}/join-code/rotate`, {});
              if (data) setData({ ...data, class: { ...cls, code } });
              toast('Đã đổi mã tham gia lớp.');
            } catch (error) {
              toast(error instanceof Error ? error.message : 'Không đổi được mã lớp.');
            } finally {
              setRotatingCode(false);
            }
          }} />
          <section className="card stack"><h2>Lưu trữ năm học</h2><p className="small muted">Giữ danh sách học sinh, đề và bảng điểm. Lớp lưu trữ không nhận bài giao hoặc học sinh mới.</p>
          <button className="btn" onClick={async () => {
            const archived = !cls.archived_at;
            const academicYear = window.prompt('Năm học (ví dụ 2026–2027)', cls.academicYear ?? '2026–2027');
            if (!academicYear || !window.confirm(archived ? 'Lưu trữ lớp này?' : 'Mở lại lớp này?')) return;
            try { await post(`/api/classes/${id}/archive`, { archived, academicYear }); toast(archived ? 'Đã lưu trữ lớp.' : 'Đã mở lại lớp.'); reload(); }
            catch (err: any) { toast(err.message); }
          }}>{cls.archived_at ? 'Mở lại lớp' : 'Lưu trữ lớp'}</button></section></div>
      )}
      </div>
    </div>
  );
}

export default ClassWorkspace;
