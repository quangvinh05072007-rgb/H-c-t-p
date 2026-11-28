import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  KeyRound,
} from 'lucide-react';
import { get, post } from '../../api';
import { ErrorBox, go, Loading, Modal, useApp, useAsync } from '../../ui/kit';
import { ClassDirectoryGrid } from '../classroom/ClassDirectoryGrid';
import { ClassroomHeaderAndTabs } from '../classroom/ClassroomHeaderAndTabs';
import { ModuleTimeline } from '../classroom/ModuleTimeline';
import { AssessmentTab } from '../classroom/AssessmentTab';
import { GradesTab } from '../classroom/GradesTab';
import { AnnouncementsView, ClassInfoView, MembersView } from '../classroom/ClassExtraViews';
import type { ClassroomSummary, ClassroomTab, StudentClassPayload } from '../classroom/types';

export function StudentClass({
  initialClassId,
  initialView = 'directory',
  initialTab = 'overview',
}: {
  initialClassId?: number | string;
  initialView?: 'directory' | 'class' | 'all_classes';
  initialTab?: ClassroomTab;
}) {
  const { user, refreshUser, toast } = useApp();

  const parseSafeId = (val: unknown): number | null => {
    if (typeof val === 'number' && !isNaN(val) && val > 0) return val;
    if (typeof val === 'string' && /^\d+$/.test(val)) {
      const n = Number(val);
      if (!isNaN(n) && n > 0) return n;
    }
    return null;
  };

  const parsedInitialId = parseSafeId(initialClassId);
  const startInClass = parsedInitialId !== null || initialView === 'class';

  const [viewMode, setViewMode] = useState<'directory' | 'class'>(startInClass ? 'class' : 'directory');
  const [selectedClassId, setSelectedClassId] = useState<number | null>(parsedInitialId);
  const [activeTab, setActiveTab] = useState<ClassroomTab>(initialTab === 'overview' ? 'quizzes' : initialTab);
  const [busyExam, setBusyExam] = useState(false);

  // Join / Leave Modals for inside empty/header state
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [busyModal, setBusyModal] = useState(false);

  useEffect(() => {
    const safe = parseSafeId(initialClassId);
    if (safe !== null) {
      setSelectedClassId(safe);
      setViewMode('class');
    } else if (initialView === 'directory' || initialView === 'all_classes') {
      setViewMode('directory');
    } else if (initialView === 'class') {
      setViewMode('class');
    }
  }, [initialClassId, initialView]);

  useEffect(() => {
    setActiveTab(initialTab === 'overview' ? 'quizzes' : initialTab);
  }, [initialTab]);

  const fetchUrl = selectedClassId ? `/api/student/class?classId=${selectedClassId}` : '/api/student/class';
  const { data, error, loading, reload } = useAsync(() => get<StudentClassPayload>(fetchUrl), [fetchUrl]);

  const cls = data?.class ?? null;
  const assignments = data?.assignments ?? [];
  const allClasses = data?.allClasses ?? [];
  const classmates = data?.classmates ?? [];
  const modules = data?.modules ?? [];
  const announcements = data?.announcements ?? [];

  const counts = useMemo(() => {
    const openQuizzes = assignments.filter((a) => a.mode === 'exam' && (a.state === 'open' || a.state === 'doing')).length;
    const openHomework = assignments.filter((a) => a.mode === 'homework' && (a.state === 'open' || a.state === 'doing')).length;
    return {
      modules: modules.length,
      openQuizzes,
      openHomework,
      announcements: announcements.length,
      members: classmates.length,
      appeals: data?.appealsCount ?? 0,
    };
  }, [announcements.length, assignments, classmates.length, data?.appealsCount, modules.length]);

  const handleJoinByCode = async (codeToJoin: string) => {
    const code = codeToJoin.trim().toUpperCase();
    const res = await post<{ ok: boolean; class: { id: number; name: string } }>('/api/student/class/join', { code });
    refreshUser();
    toast(`Đã tham gia lớp ${res.class.name}!`);
    setSelectedClassId(res.class.id);
    setViewMode('class');
    setActiveTab('quizzes');
    go(`/lop/${res.class.id}`);
    reload();
  };

  const handleOpenClassFromDirectory = async (target: ClassroomSummary) => {
    if (!target.enrolled) {
      toast('Vui lòng nhập mã lớp do giáo viên cung cấp để tham gia lớp học này.');
      return;
    }
    setSelectedClassId(target.id);
    setViewMode('class');
    setActiveTab('quizzes');
    go(`/lop/${target.id}`);
  };

  const handleSwitchClass = async (targetClassId: number) => {
    if (cls?.id === targetClassId) return;
    const target = allClasses.find((c) => c.id === targetClassId);
    if (!target?.enrolled) {
      toast('Em chưa tham gia lớp học này. Hãy nhập mã lớp để tham gia.');
      return;
    }
    try {
      await post('/api/student/class/switch', { classId: targetClassId });
      refreshUser();
      setSelectedClassId(targetClassId);
      setActiveTab('quizzes');
      go(`/lop/${targetClassId}`);
      toast('Đã chuyển sang lớp học được chọn');
      reload();
    } catch (err: any) {
      toast(err.message || 'Không thể chuyển lớp.');
    }
  };

  const handleLeave = async () => {
    setBusyModal(true);
    try {
      await post('/api/student/class/leave', cls?.id ? { classId: cls.id } : {});
      refreshUser();
      toast('Đã rời khỏi lớp học.');
      setConfirmLeave(false);
      setSelectedClassId(null);
      setViewMode('directory');
      go('/lop-hoc');
      reload();
    } catch (err: any) {
      toast(err.message || 'Không thể rời lớp.');
    } finally {
      setBusyModal(false);
    }
  };

  const startExam = async (assignmentId: number) => {
    setBusyExam(true);
    try {
      const att = await post<{ id: number }>('/api/attempts/start', { assignmentId });
      go(`/thi/${att.id}`);
    } catch (err: any) {
      toast(err.message || 'Không thể bắt đầu bài làm.');
      setBusyExam(false);
    }
  };

  const copyCode = async () => {
    if (!cls?.code) return;
    try {
      await navigator.clipboard?.writeText(cls.code);
      toast(`Đã sao chép mã lớp ${cls.code}`);
    } catch {
      toast('Không sao chép được mã lớp.');
    }
  };

  // 1. OUTER DIRECTORY VIEW ("Lớp học của tôi")
  if (viewMode === 'directory') {
    return (
      <ClassDirectoryGrid
        role="student"
        classes={allClasses.filter((c: any) => c.enrolled)}
        loading={loading && !data}
        error={error}
        onRetry={reload}
        onOpenClass={handleOpenClassFromDirectory}
        onJoinByCode={handleJoinByCode}
      />
    );
  }

  if (loading && !data) return <Loading text="Đang mở không gian lớp học…" />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;

  // 2. NO ACTIVE CLASS FALLBACK
  if (!cls) {
    return (
      <div className="cls-scope cls-workspace">
        <div className="cls-breadcrumb-row">
          <button
            type="button"
            className="cls-back-link"
            onClick={() => {
              setViewMode('directory');
              go('/lop-hoc');
            }}
          >
            ← Lớp học của tôi
          </button>
        </div>

        <div className="cls-empty-card">
          <div className="cls-empty-icon">
            <BookOpen size={24} />
          </div>
          <h2>Bạn chưa tham gia lớp học nào</h2>
          <p>
            Nhập mã lớp do giáo viên cung cấp để tham gia vào lớp học của bạn. Bạn có thể tham gia nhiều lớp cùng lúc.
          </p>
          <div className="cls-empty-actions">
            <button
              type="button"
              className="cls-btn cls-btn-primary"
              onClick={() => {
                setJoinError(null);
                setShowJoinModal(true);
              }}
            >
              <KeyRound size={16} /> Tham gia bằng mã
            </button>
            <button
              type="button"
              className="cls-btn cls-btn-ghost"
              onClick={() => {
                setViewMode('directory');
                go('/lop-hoc');
              }}
            >
              Xem danh sách lớp ({allClasses.length})
            </button>
          </div>
        </div>

        {showJoinModal && (
          <Modal title="Tham gia lớp bằng mã" onClose={() => setShowJoinModal(false)} width={440}>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!joinCode.trim()) {
                  setJoinError('Vui lòng nhập mã lớp.');
                  return;
                }
                setBusyModal(true);
                setJoinError(null);
                try {
                  await handleJoinByCode(joinCode);
                  setShowJoinModal(false);
                  setJoinCode('');
                } catch (err: any) {
                  setJoinError(err.message || 'Mã lớp không hợp lệ.');
                } finally {
                  setBusyModal(false);
                }
              }}
              className="stack"
              style={{ gap: 14 }}
            >
              {joinError && <div className="cls-alert is-bad">{joinError}</div>}
              <label className="field">
                <span>Mã tham gia lớp</span>
                <input
                  className="input"
                  placeholder="VD: 12A1-8842"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  autoFocus
                  required
                />
              </label>
              <div className="row end" style={{ gap: 8 }}>
                <button type="button" className="cls-btn cls-btn-ghost" onClick={() => setShowJoinModal(false)}>
                  Hủy
                </button>
                <button type="submit" className="cls-btn cls-btn-primary" disabled={busyModal}>
                  {busyModal ? 'Đang kiểm tra…' : 'Tham gia lớp'}
                </button>
              </div>
            </form>
          </Modal>
        )}
      </div>
    );
  }

  // 3. INSIDE CLASS WORKSPACE (1 Main Workspace + Optional Rail on Overview)
  return (
    <div className="cls-scope cls-workspace">
      <ClassroomHeaderAndTabs
        cls={cls}
        role="student"
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onBackToDirectory={() => {
          setViewMode('directory');
          go('/lop-hoc');
        }}
        onCopyCode={copyCode}
        allClasses={allClasses}
        onSwitchClass={handleSwitchClass}
        onRequestLeave={() => setConfirmLeave(true)}
        counts={counts}
      />

      {/* MODULES TAB */}
      {activeTab === 'modules' && (
        <ModuleTimeline
          classId={cls.id}
          role="student"
          modules={modules}
          assignments={assignments}
          onReload={reload}
          onStartExam={startExam}
          busyExam={busyExam}
        />
      )}

      {(activeTab === 'quizzes' || activeTab === 'assignments' || activeTab === 'overview') && (
        <AssessmentTab key={`${cls.id}-${activeTab}`} mode="all" initialType={activeTab === 'assignments' ? 'homework' : 'all'}
          role="student" classId={cls.id} totalStudents={cls.students} assignments={assignments}
          modules={modules} onStartExam={startExam} busy={busyExam} />
      )}

      {/* GRADES TAB */}
      {activeTab === 'grades' && (
        <GradesTab assignments={assignments.filter(a => a.state === 'done')} onStartExam={startExam} busy={busyExam} />
      )}

      {/* ANNOUNCEMENTS TAB */}
      {activeTab === 'announcements' && (
        <AnnouncementsView classId={cls.id} role="student" announcements={announcements} onReload={reload} />
      )}

      {/* PEOPLE TAB */}
      {activeTab === 'people' && (
        <MembersView
          cls={cls}
          role="student"
          members={classmates}
          currentUsername={user.username}
          onCopyCode={copyCode}
        />
      )}

      {/* CLASS INFO TAB */}
      {activeTab === 'info' && (
        <ClassInfoView cls={cls} role="student" onCopyCode={copyCode} onLeaveClass={handleLeave} />
      )}

      {/* Safe Leave Class Modal (from header more menu) */}
      {confirmLeave && (
        <Modal title={`Rời khỏi lớp ${cls.name}?`} onClose={() => setConfirmLeave(false)} width={420}>
          <div className="stack" style={{ gap: 14 }}>
            <p className="cls-modal-desc">
              Bạn sẽ rời khỏi lớp <strong>{cls.name}</strong>. Các kết quả kiểm tra đã làm vẫn được lưu. Bạn có thể tham gia lại bằng mã <strong>{cls.code}</strong>.
            </p>
            <div className="row end" style={{ gap: 8 }}>
              <button type="button" className="cls-btn cls-btn-ghost" onClick={() => setConfirmLeave(false)} disabled={busyModal}>
                Ở lại lớp
              </button>
              <button type="button" className="cls-btn cls-btn-danger" onClick={handleLeave} disabled={busyModal}>
                {busyModal ? 'Đang xử lý…' : 'Xác nhận rời lớp'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default StudentClass;
