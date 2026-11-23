import { RESET_COURSE_CONFIRM_BODY, RESET_COURSE_CONFIRM_TITLE, RESET_COURSE_ACTION_LABEL } from '../../domain/courseReset';
import { GhostButton, PrimaryButton } from '../shared/UiBits';

interface Props {
  onCancel: () => void;
  onConfirm: () => void;
}

export function RestartCourseDialog({ onCancel, onConfirm }: Props) {
  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="restart-course-title"
      data-testid="restart-course-dialog"
    >
      <div className="modal">
        <h2 id="restart-course-title">{RESET_COURSE_CONFIRM_TITLE}</h2>
        <p className="lede">{RESET_COURSE_CONFIRM_BODY}</p>
        <div className="actions" style={{ padding: 0 }}>
          <GhostButton data-testid="cancel-restart-course" onClick={onCancel}>
            取消
          </GhostButton>
          <PrimaryButton data-testid="confirm-restart-course" onClick={onConfirm}>
            确认{RESET_COURSE_ACTION_LABEL}
          </PrimaryButton>
        </div>
      </div>
    </div>
  );
}
