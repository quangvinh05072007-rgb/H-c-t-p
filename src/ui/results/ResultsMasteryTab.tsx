import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { go } from '../kit';
import { assessMastery, classifyEvidenceConfidence, MIN_EVIDENCE } from '../../utils/masteryModel';
import { summarizeTopicMastery } from '../../utils/studentProfileHelpers';
import { FormMasteryRow, ProfileData } from './types';

interface ResultsMasteryTabProps {
  topics: ProfileData['topics'];
  formMastery: FormMasteryRow[];
  defaultGrade: number;
  formsMeta?: { code: string; name: string }[];
  topicsMeta?: { code: string; name: string }[];
}

export function ResultsMasteryTab({
  topics,
  formMastery,
  defaultGrade,
  formsMeta,
  topicsMeta,
}: ResultsMasteryTabProps) {
  const [subView, setSubView] = useState<'topics' | 'forms'>('topics');
  const [topicGrade, setTopicGrade] = useState<number | 'all'>(defaultGrade);

  const topicStatsView = useMemo(
    () => summarizeTopicMastery(topics, topicGrade),
    [topics, topicGrade],
  );
  const gradesToShow = topicGrade === 'all' ? [12, 11, 10] : [topicGrade];

  const formRows = useMemo(() => {
    return formMastery.map((fm) => ({
      ...fm,
      formName: formsMeta?.find((f) => f.code === fm.form)?.name ?? fm.form,
      topicName: topicsMeta?.find((t) => t.code === fm.topic)?.name ?? fm.topic,
      assessment: assessMastery(fm.value, fm.n),
    }));
  }, [formMastery, formsMeta, topicsMeta]);

  return (
    <section className="pf2-panel pf2-mastery-panel" aria-label="Năng lực theo chuyên đề và dạng bài">
      <div className="pf2-mastery-head">
        <div className="seg" role="tablist" aria-label="Chọn góc nhìn năng lực">
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'topics'}
            className={subView === 'topics' ? 'on' : ''}
            onClick={() => setSubView('topics')}
          >
            Chuyên đề ({topicStatsView.total})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'forms'}
            className={subView === 'forms' ? 'on' : ''}
            onClick={() => setSubView('forms')}
          >
            Dạng bài ({formRows.length})
          </button>
        </div>

        {subView === 'topics' && (
          <div className="seg" role="group" aria-label="Chọn khối lớp">
            {([12, 11, 10, 'all'] as const).map((g) => (
              <button
                key={g}
                type="button"
                className={topicGrade === g ? 'on' : ''}
                onClick={() => setTopicGrade(g)}
              >
                {g === 'all' ? 'Tất cả' : `Lớp ${g}`}
              </button>
            ))}
          </div>
        )}
      </div>

      {subView === 'topics' && (
        <div className="pf2-mastery-body">
          <div className="pf2-summary-rail">
            <span className="pf2-legend-item">
              <i className="is-strong" />
              Thành thạo ≥75% <b className="mono-num">{topicStatsView.strong}</b>
            </span>
            <span className="pf2-legend-item">
              <i className="is-ok" />
              Đang lên 50–74% <b className="mono-num">{topicStatsView.ok}</b>
            </span>
            <span className="pf2-legend-item">
              <i className="is-weak" />
              Cần củng cố &lt;50% <b className="mono-num">{topicStatsView.weak}</b>
            </span>
            <span className="pf2-legend-item">
              <i className="is-none" />
              Chưa đủ minh chứng (&lt;{MIN_EVIDENCE} câu) <b className="mono-num">{topicStatsView.unassessed}</b>
            </span>
          </div>

          <div className="pf2-topic-groups">
            {gradesToShow.map((g) => {
              const list = topics.filter((t) => t.grade === g);
              if (!list.length) return null;
              return (
                <div key={g} className="pf2-grade-group">
                  {topicGrade === 'all' && <div className="pf2-grade-label">Khối lớp {g}</div>}
                  <div className="pf2-topic-grid">
                    {list.map((t) => {
                      const assessment = assessMastery(t.value, t.n);
                      const conf = classifyEvidenceConfidence(t.n);
                      const band = t.band ?? 'none';
                      return (
                        <div
                          key={t.code}
                          className={`pf2-topic-row is-${band}`}
                          title={`${t.name}: ${assessment.confidenceLabel}`}
                        >
                          <div className="pf2-topic-top">
                            <span className="pf2-topic-name">{t.name}</span>
                            <span className="pf2-topic-nums mono-num">
                              <strong className={`is-${band}`}>
                                {assessment.pct === null ? '—' : `${assessment.pct}%`}
                              </strong>
                            </span>
                          </div>
                          <div className="pf2-bar" aria-hidden="true">
                            <span className={`is-${band}`} style={{ width: `${assessment.pct ?? 0}%` }} />
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginTop: 6 }}>
                            <span className={`conf-pill is-${conf.level}`} title={conf.label}>
                              {t.n > 0 ? `${t.n} câu · ${conf.shortLabel}` : '0 câu'}
                            </span>
                            <button
                              type="button"
                              className="su-link"
                              style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 3 }}
                              onClick={() => go(`/chuyen-de?chuyen-de=${encodeURIComponent(t.code)}`)}
                            >
                              <span>Ôn tập</span>
                              <ArrowRight size={11} aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {subView === 'forms' && (
        <div className="pf2-mastery-body">
          {formRows.length === 0 ? (
            <div className="pf2-empty-inline">
              Chưa có đủ lượt làm bài để thống kê năng lực theo từng dạng toán.
            </div>
          ) : (
            <div className="pf2-form-grid">
              {formRows.map((fm) => {
                const conf = classifyEvidenceConfidence(fm.n);
                const pct = fm.assessment.pct ?? 0;
                const band =
                  fm.assessment.band === 'mastered'
                    ? 'strong'
                    : fm.assessment.band === 'weak'
                    ? 'weak'
                    : 'ok';
                return (
                  <div key={fm.form} className="pf2-topic-row">
                    <div className="pf2-topic-top">
                      <div className="pf2-form-title-col">
                        <span className="pf2-topic-name">{fm.formName}</span>
                        <span className="pf2-form-topic">{fm.topicName}</span>
                      </div>
                      <span className="pf2-topic-nums mono-num">
                        <strong className={`is-${band}`}>{pct}%</strong>
                      </span>
                    </div>
                    <div className="pf2-bar" aria-hidden="true">
                      <span className={`is-${band}`} style={{ width: `${pct}%` }} />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginTop: 6 }}>
                      <span className={`conf-pill is-${conf.level}`} title={conf.label}>
                        {fm.n} câu · {conf.shortLabel}
                      </span>
                      <button
                        type="button"
                        className="su-link"
                        style={{ fontSize: 12 }}
                        onClick={() => go(`/chuyen-de?chuyen-de=${encodeURIComponent(fm.topic)}`)}
                      >
                        Mở chuyên đề →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
