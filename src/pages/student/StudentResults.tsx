import { ArrowLeft } from 'lucide-react';
import { go } from '../../ui/kit';
import { Progress } from './Progress';
import { MyAppeals } from './MyAppeals';
import { StudentProfile } from './StudentProfile';

export function StudentResults({ initial = 'results' }: { initial?: string }) {
  if (initial === 'results') {
    return <StudentProfile />;
  }
  if (initial === 'appeals') {
    return (
      <div className="su-page hs3-page">
        <MyAppeals />
      </div>
    );
  }
  return (
    <div className="su-page">
      <header className="hs3-header">
        <div className="hs3-header-copy">
          <button
            type="button"
            className="su-link"
            onClick={() => go('/lich-su')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginBottom: 6 }}
          >
            <ArrowLeft size={14} aria-hidden="true" /> Lịch sử
          </button>
          <h1>Tiến bộ</h1>
          <p className="hs3-subtitle">Theo dõi độ thành thạo theo chuyên đề.</p>
        </div>
      </header>
      <Progress />
    </div>
  );
}
