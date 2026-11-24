import { useEffect, useId, useRef, useState } from 'react';
import type { LensInteractionMode } from '../../domain/lensPolicy';
import { RESET_COURSE_ACTION_LABEL } from '../../domain/courseReset';
import { useCourseActions } from '../../context/CourseActions';
import { GhostButton, SecondaryButton } from '../shared/UiBits';
import { MentorPanel } from '../mentor/MentorPanel';

interface Props {
  mentorPhonemeId?: string;
  lensMode: LensInteractionMode;
  canMove: boolean;
  onReturnToAnchor: () => void;
}

type OpenPanel = 'guide' | 'restart' | null;

function guideHint(lensMode: LensInteractionMode): string {
  if (lensMode === 'locked-follow') {
    return '放大镜会跟着当前学习位置。完成整组练习和评测后，可以自己拖动。';
  }
  if (lensMode === 'free-neutral') {
    return '答题时可以拖放大镜看庭院，但不会预览单词，以免漏题。';
  }
  return '把放大镜放到音标上可以看示范，放到例词上可以听录音。';
}

export function SceneCompanions({ lensMode, canMove, onReturnToAnchor, mentorPhonemeId }: Props) {
  const actions = useCourseActions();
  const [open, setOpen] = useState<OpenPanel>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const guideRef = useRef<HTMLButtonElement>(null);
  const partnerRef = useRef<HTMLButtonElement>(null);
  const bubbleId = useId();
  function closePanel() {
    (open === 'guide' ? guideRef : partnerRef).current?.focus({ preventScroll: true });
    setOpen(null);
  }

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.isComposing && rootRef.current?.contains(event.target as Node)) {
        closePanel();
      }
    };
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(null);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onPointer);
    };
  }, [open]);

  return (
    <div className="scene-companions" data-testid="scene-companions" ref={rootRef}>
      <button
        type="button"
        className={`companion-btn${open === 'guide' ? ' is-open' : ''}`}
        data-testid="companion-guide"
        ref={guideRef}
        aria-expanded={open === 'guide'}
        aria-controls={open === 'guide' ? bubbleId : undefined}
        aria-label="导师，提问或查看已保存的录音"
        onClick={() => setOpen((current) => (current === 'guide' ? null : 'guide'))}
      >
        <GuideFigure />
        <span className="companion-name">导师</span>
      </button>
      <button
        type="button"
        className={`companion-btn${open === 'restart' ? ' is-open' : ''}`}
        data-testid="companion-restart"
        ref={partnerRef}
        aria-expanded={open === 'restart'}
        aria-controls={open === 'restart' ? bubbleId : undefined}
        aria-label="学习伙伴，打开从头开始学习"
        onClick={() => setOpen((current) => (current === 'restart' ? null : 'restart'))}
      >
        <PartnerFigure />
        <span className="companion-name">伙伴</span>
      </button>

      {open ? (
        <div
          className={`speech-bubble speech-bubble-${open}`}
          id={bubbleId}
          role="dialog"
          data-testid="companion-bubble"
          aria-label={open === 'guide' ? '学习导师' : '从头开始学习'}
        >
          <div className="speech-bubble-chrome">
            <GhostButton
              data-testid="close-companion-bubble"
              onClick={closePanel}
              aria-label="关闭对话"
            >
              关闭
            </GhostButton>
          </div>
          {open === 'guide' ? (
            <>
              <MentorPanel key={mentorPhonemeId ?? 'choose'} phonemeId={mentorPhonemeId} />
              <div className="speech-actions">
                <SecondaryButton
                  data-testid="return-to-current-sound"
                  onClick={() => {
                    onReturnToAnchor();
                    setOpen(null);
                  }}
                  disabled={!canMove}
                  title={canMove ? '回到当前要学的音' : '完成本组练习和评测后可自由探索'}
                >
                  回到当前音
                </SecondaryButton>
                <SecondaryButton
                  data-testid="open-recordings"
                  onClick={() => {
                    actions.openRecordings();
                    setOpen(null);
                  }}
                >
                  已保存的录音
                </SecondaryButton>
              </div>
              <p className="speech-text">{guideHint(lensMode)}</p>
            </>
          ) : (
            <>
              <p className="speech-text">想从「认识本组」重新走一遍吗？</p>
              <div className="speech-actions">
                <SecondaryButton
                  data-testid="request-restart-course"
                  onClick={() => {
                    actions.requestRestart();
                    setOpen(null);
                  }}
                >
                  {RESET_COURSE_ACTION_LABEL}
                </SecondaryButton>
              </div>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

function GuideFigure() {
  return (
    <svg viewBox="0 0 64 80" width="52" height="64" aria-hidden="true">
      <ellipse cx="32" cy="74" rx="16" ry="4" fill="#c9decd" />
      <path d="M22 46c0 12 4 20 10 20s10-8 10-20H22z" fill="#3e7a5b" />
      <path d="M24 47c2 8 4 16 8 16s6-8 8-16H24z" fill="#f3ead6" />
      <circle cx="32" cy="28" r="12" fill="#f4d6b8" />
      <path d="M20 28c2-12 22-12 24 0-2-7-22-7-24 0z" fill="#2f6b4f" />
      <circle cx="27" cy="29" r="1.4" fill="#2c2a26" />
      <circle cx="37" cy="29" r="1.4" fill="#2c2a26" />
      <path d="M28 34c2 2 6 2 8 0" fill="none" stroke="#b56a4a" strokeWidth="1.2" strokeLinecap="round" />
      <circle cx="48" cy="46" r="8" fill="none" stroke="#c9a227" strokeWidth="2.4" />
      <path d="M43 52 36 60" stroke="#8a6a22" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function PartnerFigure() {
  return (
    <svg viewBox="0 0 64 80" width="52" height="64" aria-hidden="true">
      <ellipse cx="32" cy="74" rx="16" ry="4" fill="#e6d9be" />
      <path d="M21 47c0 12 5 20 11 20s11-8 11-20H21z" fill="#c9843a" />
      <path d="M24 48c2 8 4 15 8 15s6-7 8-15H24z" fill="#fbf7ee" />
      <circle cx="32" cy="28" r="12" fill="#f4d6b8" />
      <path d="M21 26c4-10 22-8 24 2-6-8-22-9-24-2z" fill="#6d4c32" />
      <circle cx="28" cy="29" r="1.4" fill="#2c2a26" />
      <circle cx="38" cy="29" r="1.4" fill="#2c2a26" />
      <path d="M29 34c2 2 5 2 7 0" fill="none" stroke="#b56a4a" strokeWidth="1.2" strokeLinecap="round" />
      <rect x="40" y="50" width="14" height="11" rx="1.5" fill="#f3ead6" stroke="#2f6b4f" strokeWidth="1.4" />
      <path d="M47 50v11" stroke="#2f6b4f" strokeWidth="1.2" />
    </svg>
  );
}
