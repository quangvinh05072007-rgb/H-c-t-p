import { AtlasPageKicker } from '../../ui/AtlasWorkflows';
import { matchesSearch } from '../../../shared/search.mjs';
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ClipboardCheck, Clock, Search } from 'lucide-react';
import { get } from '../../api';
import { ErrorBox, Loading, fmtDateTime, useAsync } from '../../ui/kit';
import { assignmentAudience, assignmentState, type AssignmentFilter } from '../../utils/assessmentHubHelpers';

type Assignment = { id: number; class_id: number; title: string; class_name: string; open_at: number; close_at: number; students: number; submitted: number; doing: number; mode: string; target?: number[] | null };
type Filter = AssignmentFilter;
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Tất cả' }, { value: 'open', label: 'Đang mở' }, { value: 'upcoming', label: 'Sắp mở' }, { value: 'closed', label: 'Đã đóng' },
];
const STATE_LABEL = { open: 'Đang mở', upcoming: 'Sắp mở', closed: 'Đã đóng' };

export function AssessmentHub() {
  const { data, loading, error, reload } = useAsync(() => get<{assignments: Assignment[]}>('/api/assignments'), []);
  const [filter, setFilter] = useState<Filter>('all');
  const [classId, setClassId] = useState('');
  const [search, setSearch] = useState('');
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 30000); return () => window.clearInterval(timer); }, []);
  const all = data?.assignments ?? [];
  const classes = [...new Map(all.map(a => [a.class_id, a.class_name])).entries()].sort((a,b)=>a[1].localeCompare(b[1], 'vi'));
  const rows = useMemo(() => (data?.assignments ?? []).filter(a =>
    (filter === 'all' || assignmentState(a, now) === filter) &&
    (!classId || String(a.class_id) === classId) &&
    (!search.trim() || matchesSearch(a.title+' '+a.class_name,search.trim()))
  ), [data, filter, classId, search, now]);
  if (loading && !data) return <Loading text="Đang tải trung tâm đánh giá…" />;
  if (error || !data) return <ErrorBox error={error ?? 'Không tải được bài giao.'} onRetry={reload} />;
  const counts = FILTERS.map(f => ({ ...f, count: f.value === 'all' ? all.length : all.filter(a => assignmentState(a, now) === f.value).length }));
  return <div className="su-page se-assessment-page atlas-domain">
    <header className="nx-header"><div className="nx-header-main"><AtlasPageKicker text="ASSESSMENT / TRUNG TÂM ĐÁNH GIÁ"/><h1>Trung tâm đánh giá</h1><p className="nx-header-sub">Theo dõi tiến độ nộp bài, mở bảng điểm và xử lý kết quả của mọi lớp phụ trách.</p></div><div className="nx-header-actions"><a className="btn primary" href="#/thu-vien">Giao đề từ thư viện <ArrowRight size={15} /></a></div></header>
    <div className="se-assessment-kpis">{counts.map(f => <button type="button" key={f.value} aria-pressed={filter === f.value} className={'se-assessment-kpi'+(filter === f.value ? ' is-current':'')} onClick={() => setFilter(f.value)}><span>{f.label}</span><strong className="mono-num">{f.count}</strong></button>)}</div>
    <section className="nx-panel se-assessment-panel" aria-label="Danh sách bài đã giao">
      <div className="se-assessment-toolbar"><label className="se-assessment-search"><Search size={16} aria-hidden="true" /><input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Tìm bài giao hoặc lớp…" aria-label="Tìm bài giao" /></label>
        <select className="input" value={classId} aria-label="Lọc theo lớp" onChange={e=>setClassId(e.target.value)}><option value="">Tất cả lớp</option>{classes.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>
        <button type="button" className="btn sm" onClick={reload}>Làm mới</button><span className="tiny muted" aria-live="polite">{rows.length} bài</span>
      </div>
      {rows.length === 0 ? <div className="se-assessment-empty"><ClipboardCheck size={34} aria-hidden="true" /><h2>{all.length ? 'Không có bài phù hợp' : 'Chưa có bài giao'}</h2><p>{all.length ? 'Thử đổi bộ lọc hoặc từ khóa.' : 'Giao bài từ thư viện để theo dõi kết quả tại đây.'}</p></div> :
      <div className="se-assessment-rows">{rows.map(a=>{
        const status = assignmentState(a, now);
        const { submitted, students, percent, targeted } = assignmentAudience(a);
        return <article key={a.id} className="se-assessment-row"><div className="se-assessment-title"><div><span className={'se-assessment-status is-'+status}>{STATE_LABEL[status]}</span><span className="tiny muted"> · {a.class_name}</span></div><strong>{a.title}</strong><small><Clock size={12} aria-hidden="true" /> Hạn: {fmtDateTime(a.close_at)}</small></div>
          <div className="se-assessment-progress"><div><span>{targeted ? 'Đã nộp / được giao' : 'Đã nộp / sĩ số'}</span><strong className="mono-num">{submitted}/{students}</strong></div><progress max={100} value={percent} aria-label={'Tỷ lệ nộp bài '+a.title} /><small>{Number(a.doing ?? 0)} đang làm</small></div>
          <a className="btn sm" href={'#/lop/'+a.class_id+'/ket-qua/'+a.id}>Bảng điểm <ArrowRight size={14} /></a></article>;
      })}</div>}
    </section>
  </div>;
}
