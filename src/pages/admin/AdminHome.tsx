import { ArrowRight, BarChart3, BookOpen, ClipboardList, Database, FolderOpen, ListChecks, RefreshCw, ShieldCheck, Upload, FilePlus2 } from 'lucide-react';
import { get } from '../../api';
import { useApp, useAsync } from '../../ui/kit';
import './admin-home.css';

type Coverage = { byType: { mcq: number; tf: number; short: number }; mockExams: number; thin: string[]; topics: { code: string; grade: number; total: number }[] };
type Materials = { topics: { code: string; grade: number; material: unknown | null }[] };
const actions = [
  { path: '/ngan-hang', title: 'Ngân hàng câu hỏi', desc: 'Quản lý, phân loại và duyệt câu hỏi.', icon: Database },
  { path: '/nhap-de', title: 'Nhập đề & học liệu', desc: 'Nhập tài liệu vào hệ thống.', icon: Upload },
  { path: '/thu-vien', title: 'Kho đề có sẵn', desc: 'Quản lý đề dùng chung và đề chính thức.', icon: FolderOpen },
  { path: '/bai-tu-hoc', title: 'Học liệu chuyên đề', desc: 'Cập nhật tài liệu theo từng khối lớp.', icon: BookOpen },
  { path: '/chuong-trinh', title: 'Chương trình & YCCĐ', desc: 'Quản lý cấu trúc kiến thức và yêu cầu cần đạt.', icon: ListChecks },
  { path: '/can-sua', title: 'Rà soát chất lượng', desc: 'Kiểm tra các câu hỏi cần xem lại.', icon: ShieldCheck },
];
const number = (n: number) => n.toLocaleString('vi-VN');

export function AdminHome() {
  const { user } = useApp();
  const coverage = useAsync(() => get<Coverage>('/api/bank/coverage'), []);
  const materials = useAsync(() => get<Materials>('/api/lessons/manage'), []);
  const c = coverage.data;
  const m = materials.data;
  const count = m?.topics.filter(t => Boolean(t.material)).length;
  const metric = (value: number | undefined, loading: boolean, error: string | null) =>
    loading ? '…' : error || value === undefined ? '—' : number(value);
  const reload = () => { coverage.reload(); materials.reload(); };
  return (
    <div className="se-admin">
      <header className="se-admin-header">
        <div><span className="se-admin-eyebrow">SMARTEXAM / QUẢN TRỊ NỘI DUNG</span><h1>Xin chào, {user.displayName}</h1><p>Quản lý ngân hàng, đề thi và học liệu từ một không gian làm việc.</p></div>
        <button type="button" className="btn" disabled={coverage.loading || materials.loading} onClick={reload}><RefreshCw size={16} /> Làm mới</button>
      </header>
      <section className="se-admin-hero" aria-label="Thao tác nhanh">
        <div><span className="se-admin-kicker"><ShieldCheck size={17} /> Không gian quản trị</span><h2>Sẵn sàng xây dựng kho học liệu?</h2><p>Nhập nội dung, kiểm tra chất lượng và biên soạn đề từ ngân hàng chung.</p></div>
        <div className="se-admin-hero-actions"><a href="#/nhap-de"><Upload size={18} /> Nhập học liệu <ArrowRight size={16} /></a><a href="#/tao-de"><FilePlus2 size={18} /> Tạo đề từ ngân hàng</a><a href="#/tai-de"><ClipboardList size={18} /> Tạo đề từ tệp</a></div>
      </section>
      <section aria-label="Thống kê nội dung" className="se-admin-metrics">
        <a href="#/ngan-hang"><Database size={20} /><small>Câu hỏi đã duyệt</small><strong>{metric(c ? c.byType.mcq + c.byType.tf + c.byType.short : undefined, coverage.loading, coverage.error)}</strong><span>Trong phạm vi ngân hàng được phép xem</span></a>
        <a href="#/do-phu"><ClipboardList size={20} /><small>Đề có thể ghép</small><strong>{metric(c?.mockExams, coverage.loading, coverage.error)}</strong><span>Ước tính theo số lượng từng loại câu</span></a>
        <a href="#/bai-tu-hoc"><BookOpen size={20} /><small>Chuyên đề có học liệu</small><strong>{metric(count, materials.loading, materials.error)}{!materials.loading && m && !materials.error && <em> / {m.topics.length}</em>}</strong><span>Tài liệu đã tải lên</span></a>
        <a href="#/do-phu"><BarChart3 size={20} /><small>Chuyên đề còn mỏng</small><strong>{metric(c?.thin.length, coverage.loading, coverage.error)}</strong><span>Dưới 6 câu đã duyệt</span></a>
      </section>
      {(coverage.error || materials.error) && <div className="se-admin-error" role="alert"><span>Không tải được {coverage.error && materials.error ? 'thống kê ngân hàng và học liệu' : coverage.error ? 'thống kê ngân hàng' : 'thống kê học liệu'}. Các chức năng quản trị vẫn có thể mở trực tiếp.</span><button type="button" className="btn" onClick={reload}>Thử lại</button></div>}
      <div className="se-admin-grid">
        <section className="se-admin-panel"><div className="se-admin-section-title"><div><h2>Không gian làm việc</h2><p>Truy cập nhanh các nghiệp vụ chính.</p></div></div>
          <div className="se-admin-actions">{actions.map(({ path, title, desc, icon: Icon }) => <a key={path} href={'#' + path}><span className="se-admin-action-icon"><Icon size={21} /></span><div><strong>{title}</strong><small>{desc}</small></div><ArrowRight size={16} aria-hidden="true" /></a>)}</div>
        </section>
        <section className="se-admin-panel"><div className="se-admin-section-title"><div><h2>Độ phủ theo khối</h2><p>Tiến độ tài liệu và số câu đã duyệt.</p></div></div>
          {[10, 11, 12].map(grade => {
            const topics = m?.topics.filter(t => t.grade === grade);
            const uploaded = topics?.filter(t => Boolean(t.material)).length;
            const percent = topics?.length ? Math.round((uploaded ?? 0) / topics.length * 100) : 0;
            const total = c?.topics.filter(t => t.grade === grade).reduce((sum, t) => sum + t.total, 0);
            return <div className="se-admin-grade" key={grade}><div><strong>Lớp {grade}</strong><span>{metric(total, coverage.loading, coverage.error)} câu</span></div><div className="se-admin-progress" role="progressbar" aria-label={'Học liệu lớp ' + grade} aria-valuemin={0} aria-valuemax={100} aria-valuenow={topics && !materials.loading ? percent : undefined}><span style={{ width: topics && !materials.loading ? percent + '%' : '0%' }} /></div><small>{materials.loading ? 'Đang tải học liệu…' : topics ? number(uploaded ?? 0) + '/' + topics.length + ' chuyên đề có tài liệu' : 'Chưa có dữ liệu học liệu'}</small></div>;
          })}
          <a className="se-admin-textlink" href="#/do-phu">Xem ma trận độ phủ <ArrowRight size={16} /></a>
        </section>
      </div>
    </div>
  );
}
