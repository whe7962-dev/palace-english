import { PhonemeGuide } from '../media/PhonemeGuide';
import type { UnitManifest } from '../../types/course';
import type { LearningSession } from '../../hooks/useLearningSession';
import { isFreeExplorationUnlocked, lensInteractionMode } from '../../domain/lensPolicy';
import { isStepCompleted, nextPhonemeActionLabel } from '../../domain/learningMachine';
import { frontVowelHotspots } from '../../data/frontVowelsUnit';
import { SceneStage } from '../layout/SceneStage';
import { ExplorationPreview } from '../media/ExplorationPreview';
import { MediaSlot } from '../media/MediaSlot';
import { PrimaryButton, SecondaryButton } from '../shared/UiBits';
import { ExperienceTrailFooter } from '../layout/ExperienceTrailNav';

interface Props {
  manifest: UnitManifest;
  session: LearningSession;
}

export function SoundLearning({ manifest, session }: Props) {
  const phonemes = [...manifest.phonemes].sort((a, b) => a.order - b.order);
  const index = session.view.phonemeIndex;
  const phoneme = phonemes[index];
  if (!phoneme) {
    return <p className="banner danger">没有找到当前音的课程数据。</p>;
  }
  const formalCurrent =
    session.view.mode === 'formal' &&
    session.progress.currentStep === 'sound-learning' &&
    index === session.progress.currentPhonemeIndex;
  const isLast = index === phonemes.length - 1;
  const soundLearningDone = isStepCompleted(session.progress, 'sound-learning');
  const canOpenPhoneme = (itemIndex: number) => {
    if (session.view.mode !== 'formal') {
      return true;
    }
    if (soundLearningDone) {
      return true;
    }
    return itemIndex <= session.progress.currentPhonemeIndex;
  };
  const lensMode = lensInteractionMode({
    explorationUnlocked: isFreeExplorationUnlocked(session.progress),
      experienceMode: session.view.mode === 'preview',
    step: 'sound-learning',
  });

  return (
    <SceneStage
      lesson={{ unitId: manifest.id, view: session.view, itemId: phoneme.id, itemLabel: phoneme.teachingIpa }}
      phonemes={phonemes}
      hotspots={frontVowelHotspots()}
      anchorPhonemeId={phoneme.id}
      lensMode={lensMode}
      overlayLabel={`学习 ${phoneme.teachingIpa}`}
      overlayFooter={
        session.view.mode === 'preview' ? (
          <ExperienceTrailFooter session={session} />
        ) : (
          <>
            {session.view.mode === 'review' ? (
              <SecondaryButton data-testid="continue-learning" onClick={session.continueLearning}>
                回到正在学的地方
              </SecondaryButton>
            ) : null}
            <PrimaryButton
              data-testid="confirm-sound"
              disabled={!formalCurrent}
              title={
                formalCurrent
                  ? undefined
                  : '现在只是看看，不会记下进度。要继续学，请先回到正在学的音。'
              }
              onClick={() => session.dispatch({ type: 'CONFIRM_SOUND', phonemeId: phoneme.id })}
            >
              {nextPhonemeActionLabel(index, phonemes.length)}
            </PrimaryButton>
          </>
        )
      }
    >
      {({ preview, isExploring, lingering, returnToAnchor, selectTarget, canPreview }) => (
        <>
          <h2>学习 {phoneme.teachingIpa}</h2>
          <div className="phoneme-legend">
            {phonemes.map((item, itemIndex) => {
              const openable = canOpenPhoneme(itemIndex);
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`sound-legend-${item.id}`}
                  className={item.id === phoneme.id && !isExploring ? 'active' : ''}
                  disabled={!openable}
                  title={
                    openable
                      ? itemIndex === index
                        ? '当前正在学习的音'
                        : '查看这个音的示范'
                      : '请先按顺序学完前面的音'
                  }
                  onClick={() => {
                    if (!openable) {
                      return;
                    }
                    session.viewPhoneme(itemIndex);
                    if (canPreview) {
                      selectTarget(`hotspot-phoneme-${item.id}`);
                    }
                  }}
                >
                  {item.teachingIpa}
                </button>
              );
            })}
          </div>
          {isExploring && preview ? (
            <ExplorationPreview
              preview={preview}
              lingering={lingering}
              phonemes={phonemes}
              onReturn={returnToAnchor}
            />
          ) : (
            <>
              <MediaSlot
                key={phoneme.id}
                media={phoneme.demoVideo}
                kind="video"
                compact
                title={`${phoneme.teachingIpa} 示范视频还没准备好`}
                pendingHint="示范视频还没准备好。准备好以后，点播放才会出声。不会显示假画面。"
              />
              <PhonemeGuide phoneme={phoneme} words={manifest.words} />
            </>
          )}
          {!formalCurrent ? (
            <p className="muted">
              {isLast ? '现在只是看看，不会进入整组回顾。' : '再看一遍，不会取消已经学会的进度。'}
            </p>
          ) : null}
        </>
      )}
    </SceneStage>
  );
}
