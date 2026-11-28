import { BookOpen, BookmarkCheck, Database, Grid3X3, Upload, Wrench, Zap } from 'lucide-react';

export function TeacherBankHubTabs({ active }: { active: 'questions' | 'import' | 'coverage' | 'quality' }) {
  return (
    <nav className="nx-underline-tabs" aria-label="Phân khu Ngân hàng câu hỏi">
      <a href="#/ngan-hang" className={`nx-underline-tab ${active === 'questions' ? 'is-active' : ''}`}>
        <Database size={14} aria-hidden="true" /> Câu hỏi
      </a>
      <a href="#/nhap-de" className={`nx-underline-tab ${active === 'import' ? 'is-active' : ''}`}>
        <Upload size={14} aria-hidden="true" /> Nhập đề
      </a>
      <a href="#/do-phu" className={`nx-underline-tab ${active === 'coverage' ? 'is-active' : ''}`}>
        <Grid3X3 size={14} aria-hidden="true" /> Độ phủ
      </a>
      <a href="#/can-sua" className={`nx-underline-tab ${active === 'quality' ? 'is-active' : ''}`}>
        <Wrench size={14} aria-hidden="true" /> Cần sửa
      </a>
    </nav>
  );
}

export function StudentLearnHubTabs({ active }: { active: 'study' | 'instant' | 'mistakes' }) {
  return (
    <nav className="nx-underline-tabs" aria-label="Phân khu Tự học">
      <a href="#/tu-hoc" className={`nx-underline-tab ${active === 'study' ? 'is-active' : ''}`}>
        <BookOpen size={14} aria-hidden="true" /> Chuyên đề
      </a>
      <a href="#/luyen-vo-han" className={`nx-underline-tab ${active === 'instant' ? 'is-active' : ''}`}>
        <Zap size={14} aria-hidden="true" /> Luyện nhanh
      </a>
      <a href="#/so-tay-loi-sai" className={`nx-underline-tab ${active === 'mistakes' ? 'is-active' : ''}`}>
        <BookmarkCheck size={14} aria-hidden="true" /> Sổ lỗi sai
      </a>
    </nav>
  );
}
