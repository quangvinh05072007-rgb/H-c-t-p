import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  LibraryBig,
  MessageSquareText,
} from 'lucide-react';
import { fmtDateTime, fmtScore, go, scoreColor } from '../../ui/kit';
import { getAssignmentStatusMeta } from './classroomState';
import type { ClassAssignment } from './types';

interface GradesTabProps {
  assignments: ClassAssignment[];
  onStartExam: (assignmentId: number) => void;
  busy?: boolean;
}

export function GradesTab({ assignments, onStartExam, busy }: GradesTabProps) {
  const done = assignments.filter((a) => a.state === 'done');
  const graded = done.filter((a) => a.resultVisible && a.score10 !== null && a.score10 !== undefined);
  const avg = graded.length
    ? graded.reduce((sum, a) => sum + Number(a.score10 || 0), 0) / graded.length
    : null;
  const best = graded.length ? Math.max(...graded.map(a => Number(a.score10))) : null;

  return (
    <div className="cls-grades-wrap">
      <div className="cc-metrics cc-metrics-three" aria-label="Kết quả học tập">
        <div><strong>{avg === null ? '—' : fmtScore(avg)}</strong><span>Điểm trung bình</span></div>
        <div><strong>{best === null ? '—' : fmtScore(best)}</strong><span>Cao nhất</span></div>
        <div><strong>{graded.length}/{done.length}</strong><span>Bài đã có điểm</span></div>
      </div>

      {assignments.length === 0 ? (
        <div className="cls-empty-card">
          <div className="cls-empty-icon">
            <ClipboardCheck size={22} />
          </div>
          <h3>Chưa có đầu điểm nào</h3>
          <p>Các bài kiểm tra và bài tập của lớp sẽ hiển thị điểm tại đây sau khi được giao và hoàn thành.</p>
        </div>
      ) : (
        <div className="cls-table-surface">
          <table className="cls-table">
            <thead>
              <tr>
                <th>Bài kiểm tra / Bài tập</th>
                <th>Hạn nộp</th>
                <th>Trạng thái</th>
                <th>Điểm số</th>
                <th>Nhận xét giáo viên</th>
                <th className="text-right">Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {assignments.map((a) => {
                const st = getAssignmentStatusMeta(a);
                return (
                  <tr key={a.id}>
                    <td>
                      <div className="cls-table-primary">{a.title}</div>
                      <div className="cls-table-sub">
                        {a.mode === 'exam' ? 'Kiểm tra tính giờ' : 'Bài tập về nhà'} · {a.duration_min} phút
                      </div>
                    </td>
                    <td className="tabular-nums cls-muted-text">{fmtDateTime(a.close_at)}</td>
                    <td>
                      <span className={`cls-status-tag is-${st.tone}`}>
                        {st.code === 'done' || st.code === 'graded' ? (
                          <CheckCircle2 size={13} />
                        ) : st.code === 'doing' || st.code === 'open' ? (
                          <Clock size={13} />
                        ) : null}
                        <span>{a.state === 'done' && !a.resultVisible ? 'Chờ công bố điểm' : st.label}</span>
                      </span>
                    </td>
                    <td className="tabular-nums">
                      {a.resultVisible && a.score10 !== null && a.score10 !== undefined ? (
                        <strong style={{ color: scoreColor(a.score10), fontSize: 15 }}>
                          {fmtScore(a.score10)} / 10
                        </strong>
                      ) : (
                        <span className="cls-muted-text">—</span>
                      )}
                    </td>
                    <td>
                      {a.teacher_stamp || a.teacher_feedback ? (
                        <div className="cls-table-feedback">
                          {a.teacher_stamp && <strong>{a.teacher_stamp}</strong>}
                          {a.teacher_feedback && <span>{a.teacher_feedback}</span>}
                        </div>
                      ) : (
                        <span className="cls-muted-text">—</span>
                      )}
                    </td>
                    <td className="text-right">
                      {a.attempt_id && a.state === 'done' ? (
                        <a className="cls-btn cls-btn-sm cls-btn-ghost" href={`#/ket-qua/${a.attempt_id}`}>
                          Xem bài làm <ArrowRight size={14} />
                        </a>
                      ) : a.state === 'doing' && a.attempt_id ? (
                        <button
                          type="button"
                          className="cls-btn cls-btn-sm cls-btn-primary"
                          onClick={() => go(`/thi/${a.attempt_id}`)}
                        >
                          Làm tiếp
                        </button>
                      ) : a.state === 'open' ? (
                        <button
                          type="button"
                          className="cls-btn cls-btn-sm cls-btn-primary"
                          disabled={busy}
                          onClick={() => onStartExam(a.id)}
                        >
                          Làm bài
                        </button>
                      ) : (
                        <span className="cls-muted-text">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
