import { Check, Maximize2, Minimize2 } from 'lucide-react';
import { computeSessionProgressPct, STUDY_STEPS, StudyStep, TopicStudySession } from '../../utils/studySession';

interface TopicProgressStepperProps {
  activeStep: StudyStep;
  session: TopicStudySession;
  focusMode: boolean;
  onSelectStep: (step: StudyStep) => void;
  onToggleFocus: () => void;
}

export function TopicProgressStepper({
  activeStep,
  session,
  focusMode,
  onSelectStep,
  onToggleFocus,
}: TopicProgressStepperProps) {
  const pct = computeSessionProgressPct(session);

  return (
    <div className="tw-stepper" role="region" aria-label="Tiến trình học 4 bước">
      <div className="tw-step-list" role="tablist" aria-label="Các bước học chuyên đề">
        {STUDY_STEPS.map((s) => {
          const isActive = activeStep === s.id;
          const isDone = session.completedSteps.includes(s.id);
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`tw-step-btn ${isActive ? 'is-active' : ''} ${isDone ? 'is-done' : ''}`}
              onClick={() => onSelectStep(s.id)}
            >
              <span className="tw-step-num" aria-hidden="true">
                {isDone && !isActive ? <Check size={11} /> : s.index}
              </span>
              <span>{s.label}</span>
            </button>
          );
        })}
      </div>

      <div className="tw-step-tools">
        <span className="tw-session-pct" title="Tiến độ hoàn thành phiên học chuyên đề này">
          Phiên học {pct}%
        </span>
        <button
          type="button"
          className={`btn sm ${focusMode ? 'primary' : ''}`}
          aria-pressed={focusMode}
          onClick={onToggleFocus}
          title={focusMode ? 'Thoát chế độ tập trung (Esc)' : 'Bật chế độ tập trung (ẩn thanh bên)'}
        >
          {focusMode ? <Minimize2 size={14} aria-hidden="true" /> : <Maximize2 size={14} aria-hidden="true" />}
          <span>{focusMode ? 'Thoát tập trung' : 'Chế độ tập trung'}</span>
        </button>
      </div>
    </div>
  );
}
