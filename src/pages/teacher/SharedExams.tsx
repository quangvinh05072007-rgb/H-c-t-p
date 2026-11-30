import { get } from '../../api';
import { ErrorBox, fmtDateTime, Loading, useApp, useAsync } from '../../ui/kit';

type SharedExam = {
  id: number;
  assignmentId: number;
  classId: number;
  title: string;
  lifecycle: 'draft' | 'published' | 'cancelled';
  openAt: number;
  closeAt: number;
  classCount: number;
};

const labels = { draft: 'Bản nháp', published: 'Đã phát hành', cancelled: 'Đã hủy' };

export function SharedExams() {
  const { user } = useApp();
  const { data, error, loading, reload } = useAsync(() => get<{ exams: SharedExam[] }>('/api/shared-exams'), []);
  return (
    <div className="su-page stack">
      <header className="row between">
        <h1>Kỳ thi chung</h1>
        <a className="btn" href="#/thu-vien">Về kho đề</a>
      </header>
      {loading && <Loading />}
      {error && <ErrorBox error={error} onRetry={reload} />}
      {data && !data.exams.length && <p className="card muted">Chưa có kỳ thi chung. Khi giao đề, chọn ít nhất hai lớp và bật tổ chức kỳ thi chung.</p>}
      {data && data.exams.length > 0 && (
        <ul className="stack">
          {data.exams.map(exam => (
            <li key={exam.id} className="card">
              <a className="strong" href={user?.role === 'admin' ? `#/bai-giao/${exam.assignmentId}` : `#/lop/${exam.classId}/ket-qua/${exam.assignmentId}`}>
                {exam.title}
              </a>
              <div className="small muted">{labels[exam.lifecycle]} · {exam.classCount} lớp · đóng {fmtDateTime(exam.closeAt)}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
