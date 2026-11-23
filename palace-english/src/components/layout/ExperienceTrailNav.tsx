import {
  EXPERIENCE_COMPLETE_NOTE,
  EXPERIENCE_EXIT_LABEL,
  EXPERIENCE_NOTE,
  EXPERIENCE_PREV_LABEL,
  EXPERIENCE_RESTART_LABEL,
  experienceEntryCursor,
  experienceEntryLabel,
  nextExperienceActionLabel,
  prevExperienceCursor,
} from '../../domain/experienceTrail';
import type { LearningSession } from '../../hooks/useLearningSession';
import type { StepId } from '../../types/progress';
import { PrimaryButton, SecondaryButton } from '../shared/UiBits';

interface TrailProps {
  session: LearningSession;
}

export function ExperienceTrailFooter({ session }: TrailProps) {
  if (session.view.mode !== 'preview') {
    return null;
  }
  const count = session.phonemeCount;
  const cursor = { step: session.view.step, phonemeIndex: session.view.phonemeIndex };
  const prev = prevExperienceCursor(cursor, count);
  const atEnd = session.view.step === 'free-review';

  return (
    <>
      <p className="overlay-footer-note">{atEnd ? EXPERIENCE_COMPLETE_NOTE : EXPERIENCE_NOTE}</p>
      {prev !== 'start' ? (
        <SecondaryButton data-testid="experience-prev" onClick={() => session.experiencePrev()}>
          {EXPERIENCE_PREV_LABEL}
        </SecondaryButton>
      ) : null}
      {atEnd ? (
        <SecondaryButton data-testid="restart-experience" onClick={() => session.restartExperience()}>
          {EXPERIENCE_RESTART_LABEL}
        </SecondaryButton>
      ) : (
        <PrimaryButton data-testid="experience-next" onClick={() => session.experienceNext()}>
          {nextExperienceActionLabel(cursor, count)}
        </PrimaryButton>
      )}
      <SecondaryButton data-testid="continue-learning" onClick={session.continueLearning}>
        {EXPERIENCE_EXIT_LABEL}
      </SecondaryButton>
    </>
  );
}

interface EntryProps {
  session: LearningSession;
  formalStep: StepId;
}

export function FormalExperienceEntry({ session, formalStep }: EntryProps) {
  const count = session.phonemeCount;
  const phonemeIndex = session.view.phonemeIndex;
  const label = experienceEntryLabel(formalStep, count, phonemeIndex);
  const target = experienceEntryCursor(formalStep, count, phonemeIndex);
  if (target === 'complete') {
    return null;
  }

  return (
    <>
      <p className="overlay-footer-note">{EXPERIENCE_NOTE}</p>
      <PrimaryButton
        data-testid="start-experience-next"
        onClick={() => session.startExperience(target.step, target.phonemeIndex)}
      >
        {label}
      </PrimaryButton>
    </>
  );
}
