import { ArrowUpRight, BookOpen, ClipboardList, FilePlus2, FolderOpen, GraduationCap, RotateCcw, ScanLine, TrendingUp, Zap } from 'lucide-react';

export type WorkspaceLink = { href: string; label: string; aliases?: string[] };

export function RoleSectionNav({ path, links }: { path: string; links: WorkspaceLink[] }) {
  return <nav className="se-section-nav" aria-label="Chức năng trong phân hệ">
    {links.map(link => {
      const active = [link.href, ...(link.aliases ?? [])].some(p => path === p || path.startsWith(p + '/'));
      return <a key={link.href} href={'#' + link.href} aria-current={active ? 'page' : undefined} className={active ? 'is-current' : ''}>{link.label}</a>;
    })}
  </nav>;
}

const studentActions = [
  { href: '/tu-hoc', title: 'Hiểu bản chất', desc: 'Chuyên đề & Math Lab', icon: BookOpen },
  { href: '/luyen-vo-han', title: 'Luyện nhanh', desc: 'Từng câu, có gợi ý', icon: Zap },
  { href: '/so-tay-loi-sai', title: 'Ôn lỗi sai', desc: 'Củng cố đúng chỗ', icon: RotateCcw },
  { href: '/luyen-tap', title: 'Thi thử', desc: 'Kho đề & tính giờ', icon: ClipboardList },
];
const teacherActions = [
  { href: '/ra-de', title: 'Soạn đề', desc: 'Ma trận & xưởng A4', icon: FilePlus2 },
  { href: '/thu-vien', title: 'Giao đề', desc: 'Chọn từ thư viện', icon: FolderOpen },
  { href: '/danh-gia', title: 'Theo dõi bài', desc: 'Tiến độ & bảng điểm', icon: GraduationCap },
  { href: '/cham-phieu', title: 'Chấm phiếu', desc: 'OMR & thi trên giấy', icon: ScanLine },
];
export function RoleActionStrip({ role }: { role: 'student' | 'teacher' }) {
  const actions = role === 'student' ? studentActions : teacherActions;
  return <nav className="se-action-grid" aria-label={role === 'student' ? 'Bắt đầu học' : 'Công cụ giảng dạy'}>
    {actions.map(({href, title, desc, icon: Icon}) => <a className="se-action-tile" key={href} href={'#' + href}>
      <span className="se-action-icon"><Icon size={20} aria-hidden="true" /></span>
      <span className="se-action-copy"><strong>{title}</strong><small>{desc}</small></span>
      <ArrowUpRight size={14} className="se-action-arrow" aria-hidden="true" />
    </a>)}
  </nav>;
}

// Decorative mathematical signature, never presented as measured student data.
export function MathSignature() {
  return <svg className="se-math-signature" viewBox="0 0 320 160" fill="none" aria-hidden="true" focusable="false">
    {Array.from({length: 11}, (_, i) => <path key={'v'+i} d={'M'+(i*32)+' 0v160'} stroke="currentColor" opacity=".13" />)}
    {Array.from({length: 6}, (_, i) => <path key={'h'+i} d={'M0 '+(i*32)+'h320'} stroke="currentColor" opacity=".13" />)}
    <path d="M0 112H320M160 0V160" stroke="currentColor" opacity=".36" />
    <path d="M0 20Q80 180 160 100T320 20" stroke="#77e4dc" strokeWidth="2.5" />
    <path d="M0 144L320 16" stroke="#a5b4fc" strokeDasharray="5 7" strokeWidth="1.5" />
    <circle cx="160" cy="100" r="5" fill="#e0fdfa" />
    <circle cx="160" cy="100" r="13" stroke="#77e4dc" opacity=".5" />
  </svg>;
}
