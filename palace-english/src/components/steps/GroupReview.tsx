import { PhonemeGuide } from '../media/PhonemeGuide';
import { useState } from 'react';
import type { UnitManifest } from '../../types/course';
import type { LearningSession } from '../../hooks/useLearningSession';
import { isFreeExplorationUnlocked, lensInteractionMode } from '../../domain/lensPolicy';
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

export function GroupReview({ manifest, session }: Props) {
  const phonemes = [...manifest.phonemes].sort((a, b) => a.order - b.order);
  const [currentId, setCurrentId] = useState(phonemes[0]?.id);
  const phoneme = phonemes.find((item) => item.id === currentId) ?? phonemes[0];
  const formal = session.view.mode === 'formal';
  const lensMode = lensInteractionMode({
    explorationUnlocked: isFreeExplorationUnlocked(session.progress),
      experienceMode: session.view.mode === 'preview',
    step: 'group-review',
  });

  if (!phoneme) {
    return <p className="banner danger">没有可回顾的音。</p>;
  }

  return (
    <SceneStage
      lesson={{ unitId: manifest.id, view: session.view, itemId: phoneme.id, itemLabel: phoneme.teachingIpa }}
      phonemes={phonemes}
      hotspots={frontVowelHotspots()}
      anchorPhonemeId={phoneme.id}
      lensMode={lensMode}
      overlayLabel="整组回顾"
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
              data-testid="confirm-group-review"
              disabled={!formal}
              title={!formal ? '现在只是看看，不会记下进度。要继续学，请先点「回到正在学的地方」。' : undefined}
              onClick={() => session.dispatch({ type: 'CONFIRM_GROUP_REVIEW' })}
            >
              我已回顾完成本组
            </PrimaryButton>
          </>
        )
      }
    >
      {({ preview, isExploring, lingering, returnToAnchor, selectTarget }) => (
        <>
          <h2>整组回顾</h2>
          <p className="lede">可以再看四个音的位置和示范。看完后点确认，才能开始听辨练习。</p>
          <div className="phoneme-legend">
            {phonemes.map((item) => (
              <button
                key={item.id}
                type="button"
                className={item.id === phoneme.id && !isExploring ? 'active' : ''}
                onClick={() => {
                  setCurrentId(item.id);
                  selectTarget(`hotspot-phoneme-${item.id}`);
                }}
              >
                {item.teachingIpa}
              </button>
            ))}
          </div>
          {isExploring && preview && preview.hotspot.targetId !== phoneme.id ? (
            <ExplorationPreview
              preview={preview}
              lingering={lingering}
              phonemes={phonemes}
              onReturn={returnToAnchor}
            />
          ) : (
            <MediaSlot
              key={phoneme.id}
              media={phoneme.demoVideo}
              kind="video"
              compact
              title={`${phoneme.teachingIpa} 示范视频还没准备好`}
              pendingHint="视频还没准备好。准备好以后，点播放才会出声。"
            />
          )}
          {!isExploring || preview?.hotspot.targetId === phoneme.id ? (
            <PhonemeGuide phoneme={phoneme} words={manifest.words} />
          ) : null}
          {!formal ? <p className="muted">现在只是看看，不会改已经学会的进度。</p> : null}
        </>
      )}
    </SceneStage>
  );
}
