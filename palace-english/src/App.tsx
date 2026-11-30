import { useMemo, useState, useSyncExternalStore } from 'react';
import { FRONT_VOWEL_CREDITS_URL, frontVowelsUnit, previewFrontVowelsUnit, sortedPhonemes } from './data/frontVowelsUnit';
import { countReadyMedia } from './domain/mediaReadiness';
import { isStepCompleted } from './domain/learningMachine';
import { useLearningSession } from './hooks/useLearningSession';
import { CourseActionsProvider } from './context/CourseActions';
import { IpaStaff } from './components/layout/IpaStaff';
import { ProgressHeader } from './components/layout/ProgressHeader';
import { RestartCourseDialog } from './components/layout/RestartCourseDialog';
import { Banner, GhostButton, SecondaryButton } from './components/shared/UiBits';
import { RecordingLibrary } from './components/recording/RecordingLibrary';
import { MeetGroup } from './components/steps/MeetGroup';
import { SoundLearning } from './components/steps/SoundLearning';
import { GroupReview } from './components/steps/GroupReview';
import { ListeningPractice } from './components/steps/ListeningPractice';
import { ShadowingPractice } from './components/steps/ShadowingPractice';
import { SimpleExpression } from './components/steps/SimpleExpression';
import { FreeReview } from './components/steps/FreeReview';
import { CurriculumPage } from './components/comprehensive/CurriculumPage';
import { PalaceEntrance } from './components/entrance/PalaceEntrance';
import type { StepId } from './types/progress';

function subscribeLocation(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function App() {
  const route = useSyncExternalStore(subscribeLocation, () => window.location.hash);
  if (['#phonemes', '#challenge', '#challenge/practice'].includes(route))
    return <CurriculumPage key={route} route={route} />;
  if (!route || route === '#entrance') return <PalaceEntrance />;
  return <FrontVowelLesson />;
}

function FrontVowelLesson() {
  const session = useLearningSession(frontVowelsUnit);
  const manifest = session.view.mode === 'preview' ? previewFrontVowelsUnit : frontVowelsUnit;
  const phonemes = sortedPhonemes(manifest);
  const mediaCount = countReadyMedia(manifest);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [recordingsOpen, setRecordingsOpen] = useState(false);
  const courseActions = useMemo(
    () => ({
      requestRestart: () => setConfirmRestart(true),
      openRecordings: () => setRecordingsOpen(true),
    }),
    [],
  );
  const activePhoneme =
    session.view.step === 'sound-learning' || session.view.step === 'group-review'
      ? phonemes[session.view.phonemeIndex]?.id
      : undefined;

  function openStep(step: StepId, preview: boolean) {
    if (preview) {
      session.goTo(step, 'preview');
      return;
    }
    if (isStepCompleted(session.progress, step) && session.progress.currentStep !== step) {
      session.goTo(step, 'review');
      return;
    }
    session.goTo(step, 'formal');
  }

  return (
    <CourseActionsProvider value={courseActions}>
      <div className="page">
        <div className="book">
          <header className="book-header">
            <div className="brand">
              <p className="brand-kicker">PALACE ENGLISH</p>
              <h1>宫殿式英语</h1>
            </div>
            <nav className="course-nav" aria-label="课程导航">
              <a href="#phonemes">48 音标表</a>
              <a href="#challenge">综合关</a>
              <span className="group-chip">{manifest.groupName}</span>
            </nav>
          </header>

          <ProgressHeader progress={session.progress} view={session.view} onOpen={openStep} />
          <IpaStaff
            phonemes={phonemes}
            activeId={activePhoneme}
            showAll={session.view.step === 'meet-group' || session.view.step === 'free-review'}
          />

          <div className="banners">
            {mediaCount.ready === 0 ? (
              <Banner kind="warn">
                声音和视频还没准备好。你可以先学，但现在还不能认真听、跟读和打分。
              </Banner>
            ) : (
              <Banner kind="info">
                <a href={FRONT_VOWEL_CREDITS_URL} target="_blank" rel="noreferrer">查看视频、舌位图和录音来源</a>
              </Banner>
            )}
            {session.view.mode === 'preview' ? (
              <Banner kind="preview">
                体验不会写入正式成绩。
              </Banner>
            ) : null}
            {session.view.mode === 'review' ? (
              <Banner kind="info">正在看学过的内容。再看一遍，不会取消已经学会的进度。</Banner>
            ) : null}
            {session.notice ? <Banner kind="warn">{session.notice}</Banner> : null}
          </div>

          <main className="stage" key={session.sessionEpoch + session.view.mode}>
            {session.view.step === 'meet-group' ? <MeetGroup manifest={manifest} session={session} /> : null}
            {session.view.step === 'sound-learning' ? <SoundLearning manifest={manifest} session={session} /> : null}
            {session.view.step === 'group-review' ? <GroupReview manifest={manifest} session={session} /> : null}
            {session.view.step === 'listening' ? <ListeningPractice manifest={manifest} session={session} /> : null}
            {session.view.step === 'shadowing' ? <ShadowingPractice manifest={manifest} session={session} /> : null}
            {session.view.step === 'expression' ? <SimpleExpression manifest={manifest} session={session} /> : null}
            {session.view.step === 'free-review' ? <FreeReview manifest={manifest} session={session} /> : null}
          </main>

          <div className="actions">
            <GhostButton
              data-testid="preview-free-review"
              onClick={() => session.goTo('free-review', session.progress.completedSteps.includes('expression') ? 'review' : 'preview')}
            >
              {session.progress.completedSteps.includes('expression') ? '回顾学过的音' : '看看回顾怎么玩'}
            </GhostButton>
            {session.view.mode === 'review' ? (
              <SecondaryButton data-testid="continue-learning" onClick={session.continueLearning}>
                回到正在学的地方
              </SecondaryButton>
            ) : null}
            <div id="lesson-notebook-slot" />
          </div>
          <p className="footer-note">
            不用登录。学习和录音都只保存在这个浏览器里。如果清除浏览数据，可能会丢失。打分功能还没准备好，这里不会出现假分数。
          </p>
        </div>
        {confirmRestart ? (
          <RestartCourseDialog
            onCancel={() => setConfirmRestart(false)}
            onConfirm={() => {
              session.resetCourse();
              setConfirmRestart(false);
            }}
          />
        ) : null}
        {recordingsOpen ? (
          <RecordingLibrary unitId={manifest.id} scope={session.view.mode === 'preview' ? 'lesson-preview' : 'formal'}
            onClose={() => setRecordingsOpen(false)} />
        ) : null}
      </div>
    </CourseActionsProvider>
  );
}
