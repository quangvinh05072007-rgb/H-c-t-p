import { useState } from 'react';
import { CheckCircle2, Layers, Send, Sparkles, X } from 'lucide-react';
import { get, post } from '../../api';
import { useApp, useAsync } from '../kit';

type FormCol = {
  code: string;
  name: string;
  topic: string;
  topicName: string;
  grade: number;
  avgMastery: number | null;
  attemptedStudents: number;
  weakCount: number;
};

type CellData = {
  mastery: number | null;
  n: number;
  band: string;
};

type StudentRow = {
  id: number;
  displayName: string;
  username: string;
  weakCount: number;
  topWeakForms: { code: string; name: string; mastery: number }[];
  cells: Record<string, CellData>;
};

type HeatmapPayload = {
  classId: number;
  className: string;
  grade: number;
  forms: FormCol[];
  students: StudentRow[];
  summary: {
    totalStudents: number;
    studentsWithGaps: number;
    totalWeakCells: number;
  };
};

type RemediationResult = {
  createdCount: number;
  totalStudents: number;
  plans: {
    studentId: number;
    studentName: string;
    assignmentId: number;
    title: string;
    formSummary: string;
    questionCount: number;
  }[];
};

function cellTone(mastery: number | null): string {
  if (mastery === null) return 'hm-empty';
  if (mastery >= 80) return 'hm-strong';
  if (mastery >= 65) return 'hm-mid';
  if (mastery >= 45) return 'hm-warn';
  return 'hm-weak';
}

function shortFormCode(code: string): string {
  const parts = code.split('.');
  return parts.length >= 3 ? `${parts[1]}·${parts[2]}` : code;
}

export function ClassHeatmapPanel({ classId, onAssigned }: { classId: number; onAssigned?: () => void }) {
  const { toast } = useApp();
  const { data, loading, reload } = useAsync<HeatmapPayload>(
    () => get<HeatmapPayload>(`/api/classes/${classId}/form-heatmap`),
    [classId],
  );

  const [showModal, setShowModal] = useState(false);
  const [count, setCount] = useState(6);
  const [days, setDays] = useState(5);
  const [onlyWeakStudents, setOnlyWeakStudents] = useState(true);
  const [studentFilter, setStudentFilter] = useState<'all' | 'weak'>('all');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<RemediationResult | null>(null);

  if (loading && !data) {
    return (
      <div className="hm-wrap">
        <div className="muted" style={{ fontSize: 13 }}>
          Đang tải ma trận năng lực theo dạng bài...
        </div>
      </div>
    );
  }

  if (!data || !data.students.length) {
    return null;
  }

  const weakStudentIds = data.students.filter((s) => s.weakCount > 0).map((s) => s.id);
  const visibleStudents = studentFilter === 'weak' ? data.students.filter((s) => s.weakCount > 0) : data.students;
  const targetStudentIds =
    onlyWeakStudents && weakStudentIds.length > 0 ? weakStudentIds : data.students.map((s) => s.id);

  const handleAssignRemediation = async () => {
    setSubmitting(true);
    try {
      const res = await post<RemediationResult>(`/api/classes/${classId}/assign-remediation`, {
        count,
        days,
        studentIds: targetStudentIds,
      });
      setResult(res);
      setShowModal(false);
      toast(`Đã giao ${res.createdCount} phiếu bù hổng cá nhân hóa cho lớp ${data.className}.`);
      onAssigned?.();
      reload();
    } catch (e: any) {
      toast(e?.message || 'Không thể giao phiếu bù hổng.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="hm-wrap" aria-label="Ma trận năng lực theo dạng bài">
      <div className="hm-head">
        <div>
          <div className="hm-kicker">
            <Layers size={14} aria-hidden="true" /> Ma trận năng lực theo dạng bài
          </div>
          <h3 className="hm-title">
            Học sinh × Dạng bài · {data.className}
          </h3>
          <p className="hm-sub tabular-nums">
            {data.summary.totalStudents} học sinh · {data.summary.studentsWithGaps} em có lỗ hổng dưới 65% ({data.summary.totalWeakCells} ô cần bù)
          </p>
        </div>

        <div className="hm-actions" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {weakStudentIds.length > 0 && (
            <div className="nx-seg" role="group" aria-label="Lọc học sinh trong ma trận">
              <button
                type="button"
                className={studentFilter === 'all' ? 'is-active' : ''}
                onClick={() => setStudentFilter('all')}
              >
                Tất cả ({data.students.length})
              </button>
              <button
                type="button"
                className={studentFilter === 'weak' ? 'is-active' : ''}
                onClick={() => setStudentFilter('weak')}
              >
                Cần hỗ trợ ({weakStudentIds.length})
              </button>
            </div>
          )}
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              setResult(null);
              setShowModal((v) => !v);
            }}
          >
            <Sparkles size={15} aria-hidden="true" /> Giao phiếu ôn bù
          </button>
        </div>
      </div>

      {showModal && (
        <div className="hm-remed-box">
          <div className="hm-remed-head">
            <strong>Thiết lập phiếu bù hổng tự động cho từng học sinh</strong>
            <button type="button" className="btn ghost sm" onClick={() => setShowModal(false)} aria-label="Đóng">
              <X size={14} />
            </button>
          </div>
          <p className="hm-remed-desc">
            Hệ thống tự chọn đúng 2–3 dạng bài yếu nhất của từng học sinh để ghép thành phiếu riêng (tự động sinh biến thể nếu ngân hàng thiếu câu chưa làm).
          </p>
          <div className="hm-remed-controls">
            <label className="hm-field">
              <span>Số câu / phiếu</span>
              <select className="in" value={count} onChange={(e) => setCount(Number(e.target.value))}>
                {[4, 6, 8, 10, 12].map((n) => (
                  <option key={n} value={n}>
                    {n} câu
                  </option>
                ))}
              </select>
            </label>
            <label className="hm-field">
              <span>Hạn nộp</span>
              <select className="in" value={days} onChange={(e) => setDays(Number(e.target.value))}>
                {[3, 5, 7, 14].map((d) => (
                  <option key={d} value={d}>
                    {d} ngày
                  </option>
                ))}
              </select>
            </label>
            <label className="hm-field">
              <span>Đối tượng giao</span>
              <select
                className="in"
                value={onlyWeakStudents ? 'weak' : 'all'}
                onChange={(e) => setOnlyWeakStudents(e.target.value === 'weak')}
              >
                <option value="weak">
                  Học sinh có lỗ hổng ({weakStudentIds.length || data.students.length} em)
                </option>
                <option value="all">Toàn bộ lớp ({data.students.length} em)</option>
              </select>
            </label>
            <button
              type="button"
              className="btn primary"
              disabled={submitting}
              onClick={handleAssignRemediation}
            >
              <Send size={14} aria-hidden="true" /> {submitting ? 'Đang tạo phiếu...' : `Giao ngay (${targetStudentIds.length} em)`}
            </button>
          </div>
        </div>
      )}

      {result && (
        <div className="hm-result-banner">
          <div className="hm-result-title">
            <CheckCircle2 size={16} aria-hidden="true" />
            <span>Đã giao {result.createdCount} phiếu bù hổng cá nhân hóa:</span>
          </div>
          <ul className="hm-result-list">
            {result.plans.slice(0, 6).map((p) => (
              <li key={p.assignmentId}>
                <strong>{p.studentName}</strong> — {p.questionCount} câu ({p.formSummary})
              </li>
            ))}
            {result.plans.length > 6 && (
              <li className="muted">...và {result.plans.length - 6} học sinh khác.</li>
            )}
          </ul>
        </div>
      )}

      <div className="hm-legend">
        <span className="hm-leg-item">
          <i className="hm-swatch hm-weak" /> &lt; 45% (Yếu)
        </span>
        <span className="hm-leg-item">
          <i className="hm-swatch hm-warn" /> 45–64% (Cần củng cố)
        </span>
        <span className="hm-leg-item">
          <i className="hm-swatch hm-mid" /> 65–79% (Khá)
        </span>
        <span className="hm-leg-item">
          <i className="hm-swatch hm-strong" /> ≥ 80% (Vững)
        </span>
        <span className="hm-leg-item">
          <i className="hm-swatch hm-empty" /> Chưa có dữ liệu
        </span>
      </div>

      <div className="hm-scroll">
        <table className="hm-table tabular-nums">
          <thead>
            <tr>
              <th className="hm-sticky-col">Học sinh</th>
              <th className="center" style={{ width: 62 }}>
                Lỗ hổng
              </th>
              {data.forms.map((f) => (
                <th key={f.code} title={`${f.code}: ${f.name} (${f.topicName})`}>
                  <div className="hm-col-code">{shortFormCode(f.code)}</div>
                  <div className="hm-col-name">{f.name}</div>
                  <div className="hm-col-avg">
                    {f.avgMastery !== null ? `TB ${f.avgMastery}%` : '—'}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleStudents.map((stu) => (
              <tr key={stu.id}>
                <td className="hm-sticky-col hm-stu-cell">
                  <div className="hm-stu-name">{stu.displayName}</div>
                  {stu.topWeakForms.length > 0 && (
                    <div className="hm-stu-hint">
                      Ưu tiên: {stu.topWeakForms[0].name}
                    </div>
                  )}
                </td>
                <td className="center">
                  <strong style={{ color: stu.weakCount > 0 ? 'var(--bad)' : 'var(--good)' }}>
                    {stu.weakCount}
                  </strong>
                </td>
                {data.forms.map((f) => {
                  const cell = stu.cells[f.code];
                  const val = cell?.mastery ?? null;
                  return (
                    <td
                      key={f.code}
                      className={`hm-cell ${cellTone(val)}`}
                      title={
                        val !== null
                          ? `${stu.displayName} · ${f.name}: ${val}% (${cell.n} lượt làm)`
                          : `${stu.displayName} · ${f.name}: Chưa làm`
                      }
                    >
                      {val !== null ? `${val}%` : '—'}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
