import { ComponentType, lazy } from 'react';
import {
  BarChart3,
  BookOpen,
  BookmarkCheck,
  ClipboardList,
  Database,
  FilePlus2,
  FolderOpen,
  GraduationCap,
  Home,
  LineChart,
  ListChecks,
  Shuffle,
  Upload,
  User as UserIcon,
} from 'lucide-react';
import type { User } from './ui/kit';

function lazyNamed<T extends Record<string, any>, K extends keyof T>(
  loader: () => Promise<T>,
  key: K,
) {
  return lazy(() =>
    loader().then((m) => ({ default: m[key] as ComponentType<any> })),
  );
}

export const Login = lazyNamed(() => import('./pages/Login'), 'Login');
export const Account = lazyNamed(() => import('./pages/Account'), 'Account');

// Student pages
export const StudentHome = lazyNamed(() => import('./pages/student/StudentHome'), 'StudentHome');
export const StudentClass = lazyNamed(() => import('./pages/student/StudentClass'), 'StudentClass');
export const SelfStudy = lazyNamed(() => import('./pages/student/SelfStudy'), 'SelfStudy');
export const MathLabStudio = lazyNamed(() => import('./pages/student/MathLabStudio'), 'MathLabStudio');
export const PracticeHub = lazyNamed(() => import('./pages/student/Practice'), 'PracticeHub');
export const ExamRoom = lazyNamed(() => import('./pages/student/ExamRoom'), 'ExamRoom');
export const ResultPage = lazyNamed(() => import('./pages/student/Result'), 'ResultPage');
export const AnswerReviewRoom = lazyNamed(() => import('./pages/student/AnswerReviewRoom'), 'AnswerReviewRoom');
export const StudentProfile = lazyNamed(() => import('./pages/student/StudentProfile'), 'StudentProfile');
export const StudentResults = lazyNamed(() => import('./pages/student/StudentResults'), 'StudentResults');
export const MistakeNotebook = lazyNamed(() => import('./pages/student/MistakeNotebook'), 'MistakeNotebook');
export const EndlessPracticeStream = lazyNamed(
  () => import('./pages/student/EndlessPracticeStream'),
  'EndlessPracticeStream',
);

// Teacher pages
export const TeacherHome = lazyNamed(() => import('./pages/teacher/TeacherHome'), 'TeacherHome');
export const AssessmentHub = lazyNamed(() => import('./pages/teacher/AssessmentHub'), 'AssessmentHub');
export const TeacherAppeals = lazyNamed(() => import('./pages/teacher/Appeals'), 'Appeals');
export const Exams = lazyNamed(() => import('./pages/teacher/Exams'), 'Exams');
export const ExamDetail = lazyNamed(() => import('./pages/teacher/Exams'), 'ExamDetail');
export const ExamBuilder = lazyNamed(() => import('./pages/teacher/ExamBuilder'), 'ExamBuilder');
export const ImportPage = lazyNamed(() => import('./pages/teacher/Import'), 'ImportPage');
export const Bank = lazyNamed(() => import('./pages/teacher/Bank'), 'Bank');
export const BankCoverage = lazyNamed(() => import('./pages/teacher/BankInsights'), 'BankCoverage');
export const BankQuality = lazyNamed(() => import('./pages/teacher/BankInsights'), 'BankQuality');
export const VariantShuffler = lazyNamed(() => import('./pages/teacher/VariantShuffler'), 'VariantShuffler');
export const OmrPage = lazyNamed(() => import('./pages/teacher/OmrPage'), 'OmrPage');
export const Classes = lazyNamed(() => import('./pages/teacher/Classes'), 'Classes');
export const ClassWorkspace = lazyNamed(() => import('./pages/teacher/ClassWorkspace'), 'ClassWorkspace');
export const Report = lazyNamed(() => import('./pages/teacher/Report'), 'Report');
export const StudentProfilePage = lazyNamed(() => import('./pages/teacher/ClassView'), 'StudentProfilePage');
export const TeacherAttemptView = lazyNamed(() => import('./pages/teacher/ClassView'), 'TeacherAttemptView');
export const PeriodicReports = lazyNamed(() => import('./pages/teacher/PeriodicReports'), 'PeriodicReports');
export const LessonAdmin = lazyNamed(() => import('./pages/admin/Lessons'), 'LessonAdmin');
export const CurriculumAdmin = lazyNamed(() => import('./pages/admin/Curriculum'), 'CurriculumAdmin');

export type RouteEntry = [string, (params: string[]) => JSX.Element];

export function matchRoute(pattern: string, path: string) {
  const normPath = (path.startsWith('/') ? path : '/' + path).replace(/\/+$/, '') || '/';
  const normPat = (pattern.startsWith('/') ? pattern : '/' + pattern).replace(/\/+$/, '') || '/';
  const re = new RegExp('^' + normPat.replace(/:(\w+)/g, '([^/]+)') + '$');
  const m = normPath.match(re);
  return m ? m.slice(1) : null;
}

export function pathMatchesAny(path: string, prefixes: string[]) {
  const clean = (path.startsWith('/') ? path : '/' + path).replace(/\/+$/, '') || '/';
  return prefixes.some((p) => clean === p || clean.startsWith(p + '/'));
}

export function buildRoutes(role: User['role'], logout: () => void): RouteEntry[] {
  if (role === 'student') {
    return [
      ['/', () => <StudentHome />],
      ['/so-tay-loi-sai', () => <MistakeNotebook />],
      ['/loi-sai', () => <MistakeNotebook />],
      ['/ghi-chu', () => <MistakeNotebook />],
      ['/luyen-vo-han', () => <EndlessPracticeStream />],
      ['/nhiem-vu', () => <EndlessPracticeStream />],
      ['/ban-do-tri-thuc', () => <SelfStudy />],
      ['/tu-hoc', () => <SelfStudy />],
      ['/math-lab', () => <MathLabStudio />],
      ['/mon-hoc', () => <SelfStudy />],
      ['/hoc-phan', () => <SelfStudy />],
      ['/on-tap', () => <SelfStudy />],
      ['/chuyen-de', () => <SelfStudy />],
      ['/lop', () => <StudentClass initialView="directory" />],
      ['/lop-hoc', () => <StudentClass initialView="directory" />],
      ['/danh-sach-lop', () => <StudentClass initialView="directory" />],
      ['/tat-ca-lop', () => <StudentClass initialView="directory" />],
      ['/lop/:id', ([id]) => <StudentClass initialClassId={id} initialView="class" initialTab="overview" />],
      ['/lop-hoc/:id', ([id]) => <StudentClass initialClassId={id} initialView="class" initialTab="overview" />],
      ['/lop/:id/hoc-phan', ([id]) => <StudentClass initialClassId={id} initialView="class" initialTab="modules" />],
      ['/lop/:id/bai-giao', ([id]) => <StudentClass initialClassId={id} initialView="class" initialTab="quizzes" />],
      ['/lop/:id/bai-tap', ([id]) => <StudentClass initialClassId={id} initialView="class" initialTab="assignments" />],
      ['/lop/:id/ket-qua', ([id]) => <StudentClass initialClassId={id} initialView="class" initialTab="grades" />],
      ['/lop/:id/ket-qua/:aid', ([id]) => <StudentClass initialClassId={id} initialView="class" initialTab="grades" />],
      ['/bai-giao', () => <StudentClass initialView="class" initialTab="quizzes" />],
      ['/bai-giao/:id', () => <StudentClass initialView="class" initialTab="quizzes" />],
      ['/bai-tap', () => <StudentClass initialView="class" initialTab="assignments" />],
      ['/lich-thi', () => <StudentClass initialView="class" initialTab="quizzes" />],
      ['/thong-bao', () => <StudentClass initialView="class" initialTab="announcements" />],
      ['/luyen-tap', () => <PracticeHub />],
      ['/de-thi', () => <PracticeHub />],
      ['/de-thi/:id', () => <PracticeHub />],
      ['/kho-de', () => <PracticeHub />],
      ['/thu-vien', () => <PracticeHub />],
      ['/phong-thi', () => <PracticeHub />],
      ['/ngan-hang', () => <SelfStudy />],
      ['/thi/:id', ([id]) => <ExamRoom key={id} attemptId={Number(id)} />],
      ['/ket-qua/:id/dap-an', ([id]) => <AnswerReviewRoom key={id} attemptId={Number(id)} />],
      ['/ket-qua/:id', ([id]) => <ResultPage key={id} attemptId={Number(id)} />],
      ['/ho-so', () => <StudentProfile key="profile" />],
      ['/ket-qua', () => <StudentProfile key="profile" />],
      ['/tien-bo', () => <StudentResults key="progress" initial="progress" />],
      ['/khieu-nai', () => <StudentResults key="appeals" initial="appeals" />],
      ['/tai-khoan', () => <Account onLogout={logout} />],
    ];
  }

  if (role === 'admin') {
    return [
      ['/', () => <Bank />],
      ['/ngan-hang', () => <Bank />],
      ['/nhap-de', () => <ImportPage />],
      ['/do-phu', () => <BankCoverage />],
      ['/can-sua', () => <BankQuality />],
      ['/bai-tu-hoc', () => <LessonAdmin />],
      ['/chuong-trinh', () => <CurriculumAdmin />],
      ['/thu-vien', () => <Exams />],
      ['/kho-de', () => <Exams />],
      ['/tai-lieu', () => <Exams />],
      ['/de-thi', () => <Exams />],
      ['/de-thi/:id', ([id]) => <ExamDetail key={id} id={Number(id)} />],
      ['/ra-de', () => <ExamBuilder />],
      ['/soan-de', () => <ExamBuilder />],
      ['/de-thi-moi', () => <ExamBuilder />],
      ['/dao-de', () => <VariantShuffler />],
      ['/tron-de', () => <VariantShuffler />],
      ['/tai-khoan', () => <Account onLogout={logout} />],
    ];
  }

  return [
    ['/', () => <TeacherHome />],
    ['/dao-de', () => <VariantShuffler />],
    ['/cham-phieu', () => <OmrPage />],
    ['/tron-de', () => <VariantShuffler />],
    ['/thu-vien', () => <Exams />],
    ['/kho-de', () => <Exams />],
    ['/tai-lieu', () => <Exams />],
    ['/ra-de', () => <ExamBuilder />],
    ['/soan-de', () => <ExamBuilder />],
    ['/de-thi-moi', () => <ExamBuilder />],
    ['/de-thi', () => <Exams />],
    ['/de-thi/:id', ([id]) => <ExamDetail key={id} id={Number(id)} />],
    ['/danh-gia', () => <AssessmentHub />],
    ['/bai-giao', () => <AssessmentHub />],
    ['/khieu-nai', () => <TeacherAppeals />],
    ['/bao-cao', () => <PeriodicReports />],
    ['/lop', () => <Classes />],
    ['/lop-hoc', () => <Classes />],
    ['/danh-sach-lop', () => <Classes />],
    ['/tat-ca-lop', () => <Classes />],
    ['/bai-giao/:id', ([id]) => <Report key={id} id={Number(id)} />],
    ['/lop/:id', ([id]) => <ClassWorkspace key={id} id={Number(id)} tab="overview" />],
    ['/lop-hoc/:id', ([id]) => <ClassWorkspace key={id} id={Number(id)} tab="overview" />],
    ['/lop/:id/hoc-phan', ([id]) => <ClassWorkspace key={id} id={Number(id)} tab="modules" />],
    ['/lop/:id/bai-giao', ([id]) => <ClassWorkspace key={id} id={Number(id)} tab="quizzes" />],
    ['/lop/:id/bai-tap', ([id]) => <ClassWorkspace key={id} id={Number(id)} tab="assignments" />],
    ['/lop/:id/ket-qua', ([id]) => <ClassWorkspace key={id} id={Number(id)} tab="grades" />],
    ['/lop/:id/ket-qua/:assignmentId', ([id, aid]) => <ClassWorkspace key={id} id={Number(id)} tab="grades" assignmentId={Number(aid)} />],
    ['/lop/:id/cai-dat', ([id]) => <ClassWorkspace key={id} id={Number(id)} tab="info" />],
    ['/hoc-sinh/:id', ([id]) => <StudentProfilePage key={id} id={Number(id)} />],
    ['/bai-lam/:id', ([id]) => <TeacherAttemptView key={id} id={Number(id)} />],
    ['/tien-bo', () => <Classes />],
    ['/tai-khoan', () => <Account onLogout={logout} />],
  ];
}

export function getSearchItems(role: User['role']) {
  if (role === 'student') {
    return [
      { title: 'Trang chủ', desc: 'Bài cần làm hôm nay & gợi ý ôn tập', path: '/', icon: Home },
      { title: 'Tự học', desc: 'Chuyên đề lý thuyết và bài tập', path: '/tu-hoc', icon: BookOpen },
      { title: 'Math Lab', desc: 'Khám phá hàm số, đạo hàm, tích phân và lượng giác tương tác', path: '/math-lab', icon: LineChart },
      { title: 'Luyện nhanh', desc: 'Chấm ngay từng câu, gợi ý từng bước & sinh biến thể mới', path: '/luyen-vo-han', icon: ListChecks },
      { title: 'Luyện đề', desc: 'Kho đề kiểm tra, thi thử THPT & ôn tập tính giờ', path: '/luyen-tap', icon: ClipboardList },
      { title: 'Lớp học', desc: 'Lớp tham gia, học phần & bài thầy cô giao', path: '/lop-hoc', icon: GraduationCap },
      { title: 'Kết quả', desc: 'Điểm số, hồ sơ năng lực & lịch sử làm bài', path: '/ho-so', icon: LineChart },
      { title: 'Sổ lỗi sai', desc: 'Xem lại câu làm sai, ghi chú và ôn nhắc lại', path: '/so-tay-loi-sai', icon: BookmarkCheck },
      { title: 'Tài khoản cá nhân', desc: 'Thông tin cá nhân, mật khẩu & giao diện', path: '/tai-khoan', icon: UserIcon },
    ];
  }
  if (role === 'admin') {
    return [
      { title: 'Ngân hàng câu hỏi', desc: 'Kho câu hỏi chuẩn GDPT 2018 & duyệt hàng loạt', path: '/ngan-hang', icon: Database },
      { title: 'Nhập đề & gói học liệu', desc: 'Tách câu hỏi từ Word, PDF, Excel hoặc gói JSON', path: '/nhap-de', icon: Upload },
      { title: 'Đề thi có sẵn', desc: 'Quản lý đề chính thức cho giáo viên & học sinh', path: '/thu-vien', icon: FolderOpen },
      { title: 'Soạn đề có sẵn mới', desc: 'Xưởng đề A4 & kiểm định ma trận THPT 2025', path: '/ra-de', icon: FilePlus2 },
      { title: 'Bài tự học & Lộ trình', desc: 'Biên soạn lý thuyết tự học theo chuyên đề', path: '/bai-tu-hoc', icon: BookOpen },
      { title: 'Chương trình chuẩn (YCCĐ)', desc: 'Quản lý yêu cầu cần đạt và độ phủ ngân hàng', path: '/chuong-trinh', icon: ListChecks },
      { title: 'Độ phủ ngân hàng', desc: 'Ma trận độ phủ câu hỏi theo chuyên đề & mức độ', path: '/do-phu', icon: BarChart3 },
      { title: 'Câu hỏi cần sửa', desc: 'Tự động phát hiện câu nghi sai đáp án hoặc trùng lặp', path: '/can-sua', icon: BookmarkCheck },
      { title: 'Đảo đề & In A4', desc: 'Trộn mã đề, xuất Word/PDF & bảng đáp án chéo', path: '/dao-de', icon: Shuffle },
      { title: 'Hồ sơ & Tài khoản', desc: 'Thông tin quản trị, mật khẩu & giao diện', path: '/tai-khoan', icon: UserIcon },
    ];
  }
  return [
    { title: 'Tổng quan giảng dạy', desc: 'Lớp học đang mở, bài giao & việc cần xử lý', path: '/', icon: Home },
    { title: 'Lớp học của tôi', desc: 'Quản lý học phần, bài giao, bảng điểm & Heatmap', path: '/lop-hoc', icon: GraduationCap },
    { title: 'Trung tâm đánh giá', desc: 'Theo dõi bài giao, số bài nộp và kết quả các lớp', path: '/danh-gia', icon: ClipboardList },
    { title: 'Phản hồi điểm', desc: 'Xử lý khiếu nại điểm từ học sinh', path: '/khieu-nai', icon: BookmarkCheck },
    { title: 'Kho đề & Ra bài', desc: 'Tham khảo đề có sẵn, giao lớp & quản lý đề của tôi', path: '/thu-vien', icon: FolderOpen },
    { title: 'Soạn đề mới', desc: 'Ghép đề từ ngân hàng câu hỏi trong Xưởng A4', path: '/ra-de', icon: FilePlus2 },
    { title: 'Đảo đề & In A4', desc: 'Trộn mã đề, xuất Word/PDF & bảng đáp án chéo', path: '/dao-de', icon: Shuffle },
    { title: 'Chấm phiếu tô OMR', desc: 'In phiếu A4 & quét chấm phiếu tự động', path: '/cham-phieu', icon: ClipboardList },
    { title: 'Báo cáo định kỳ', desc: 'Thống kê tiến độ & kết quả các lớp phụ trách', path: '/bao-cao', icon: LineChart },
    { title: 'Hồ sơ & Tài khoản', desc: 'Thông tin giảng viên, mật khẩu & giao diện', path: '/tai-khoan', icon: UserIcon },
  ];
}
