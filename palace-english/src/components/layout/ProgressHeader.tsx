import { FORMAL_STEPS, STEP_LABELS, type StepId, type ViewState, type LearningProgress } from '../../types/progress';
import { isFormalStepUnlocked, isStepCompleted } from '../../domain/learningMachine';

interface Props {
  progress: LearningProgress;
  view: ViewState;
  onOpen: (step: StepId, preview: boolean) => void;
}

function tabTitle(done: boolean, unlocked: boolean, current: boolean): string {
  if (done) {
    return '已经学完，点一下可以再看一遍。';
  }
  if (current) {
    return '现在正在学这一步。';
  }
  if (unlocked) {
    return '可以开始学这一步。';
  }
  return '这一步还不能正式练习。点一下可以先看看，不计成绩。';
}

export function ProgressHeader({ progress, view, onOpen }: Props) {
  return (
    <nav className="progress-row" aria-label="六步学习进度">
      {FORMAL_STEPS.map((step, index) => {
        const done = isStepCompleted(progress, step);
        const unlocked = isFormalStepUnlocked(progress, step);
        const current = progress.currentStep === step && !done;
        const viewing = view.step === step;
        const locked = !unlocked && !done;
        const classes = [
          'step-tab',
          done ? 'done' : '',
          current ? 'current' : '',
          locked ? 'locked' : '',
          viewing && view.mode === 'preview' ? 'preview-on' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <button
            key={step}
            type="button"
            className={classes}
            data-testid={`step-tab-${step}`}
            data-step-state={done ? 'done' : current ? 'current' : unlocked ? 'unlocked' : 'locked'}
            title={tabTitle(done, unlocked, current)}
            onClick={() => onOpen(step, locked && !current)}
          >
            <span className="index">{done ? '✓' : index + 1}</span>
            <div>{STEP_LABELS[step]}</div>
            {viewing && view.mode === 'preview' ? <span className="mini">先看看</span> : null}
            {viewing && view.mode === 'review' ? <span className="mini">回看</span> : null}
            {locked && !viewing ? <span className="mini">可先看看</span> : null}
          </button>
        );
      })}
    </nav>
  );
}
