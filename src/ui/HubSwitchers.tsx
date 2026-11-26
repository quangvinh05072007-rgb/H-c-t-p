import { BookOpen, BookmarkCheck, Database, Grid3X3, Upload, Wrench, Zap } from 'lucide-react';

export function TeacherBankHubTabs({ active }: { active: 'questions' | 'import' | 'coverage' | 'quality' }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
      <nav className="nx-hub-tabs" aria-label="Phân khu Ngân hàng câu hỏi">
        <a href="#/ngan-hang" className={`nx-hub-tab ${active === 'questions' ? 'is-active' : ''}`}>
          <Database size={14} aria-hidden="true" /> Câu hỏi
        </a>
        <a href="#/nhap-de" className={`nx-hub-tab ${active === 'import' ? 'is-active' : ''}`}>
          <Upload size={14} aria-hidden="true" /> Nhập đề
        </a>
      </nav>
      <div className="row" style={{ gap: 12 }}>
        <a
          href="#/do-phu"
          className="su-link small"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontWeight: active === 'coverage' ? 700 : 500,
            color: active === 'coverage' ? 'var(--primary)' : 'var(--ink-3)',
          }}
        >
          <Grid3X3 size={13} aria-hidden="true" /> Độ phủ
        </a>
        <a
          href="#/can-sua"
          className="su-link small"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontWeight: active === 'quality' ? 700 : 500,
            color: active === 'quality' ? 'var(--primary)' : 'var(--ink-3)',
          }}
        >
          <Wrench size={13} aria-hidden="true" /> Cần sửa
        </a>
      </div>
    </div>
  );
}

export function StudentLearnHubTabs({ active }: { active: 'study' | 'instant' | 'mistakes' }) {
  return (
    <nav className="nx-hub-tabs" aria-label="Phân khu Tự học">
      <a href="#/tu-hoc" className={`nx-hub-tab ${active === 'study' ? 'is-active' : ''}`}>
        <BookOpen size={14} aria-hidden="true" /> Chuyên đề
      </a>
      <a href="#/luyen-vo-han" className={`nx-hub-tab ${active === 'instant' ? 'is-active' : ''}`}>
        <Zap size={14} aria-hidden="true" /> Luyện nhanh
      </a>
      <a href="#/so-tay-loi-sai" className={`nx-hub-tab ${active === 'mistakes' ? 'is-active' : ''}`}>
        <BookmarkCheck size={14} aria-hidden="true" /> Sổ lỗi sai
      </a>
    </nav>
  );
}
