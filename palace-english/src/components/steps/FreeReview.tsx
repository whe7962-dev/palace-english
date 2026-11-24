import { useState } from 'react';
import type { LearningSession } from '../../hooks/useLearningSession';
import { isFreeExplorationUnlocked, lensInteractionMode } from '../../domain/lensPolicy';
import type { UnitManifest } from '../../types/course';
import { frontVowelHotspots } from '../../data/frontVowelsUnit';
import { SceneStage } from '../layout/SceneStage';
import { ExperienceTrailFooter } from '../layout/ExperienceTrailNav';
import { EXPERIENCE_COMPLETE_TITLE } from '../../domain/experienceTrail';
import { ExplorationPreview, LensHint } from '../media/ExplorationPreview';
import { MediaSlot } from '../media/MediaSlot';
import { RecorderPanel } from '../recording/RecorderPanel';
import { SecondaryButton } from '../shared/UiBits';

interface Props {
  manifest: UnitManifest;
  session: LearningSession;
}

export function FreeReview({ manifest, session }: Props) {
  const phonemes = [...manifest.phonemes].sort((a, b) => a.order - b.order);
  const [currentId, setCurrentId] = useState(phonemes[0]?.id);
  const phoneme = phonemes.find((item) => item.id === currentId) ?? phonemes[0];
  const unlocked = session.progress.completedSteps.includes('expression');
  const lensMode = lensInteractionMode({
    explorationUnlocked: isFreeExplorationUnlocked(session.progress),
      experienceMode: session.view.mode === 'preview',
    step: 'free-review',
  });

  if (!phoneme) {
    return <p className="banner danger">没有可回顾的内容。</p>;
  }

  return (
    <SceneStage
      lesson={{ unitId: manifest.id, view: session.view, itemId: phoneme.id, itemLabel: phoneme.teachingIpa }}
      phonemes={phonemes}
      hotspots={frontVowelHotspots()}
      anchorPhonemeId={phoneme.id}
      lensMode={lensMode}
      overlayLabel={session.view.mode === 'preview' ? EXPERIENCE_COMPLETE_TITLE : '自由回顾'}
      overlayFooter={session.view.mode === 'preview' ? <ExperienceTrailFooter session={session} /> : (
        <SecondaryButton data-testid="continue-learning" onClick={session.continueLearning}>
          回到正在学的地方
        </SecondaryButton>
      )}
    >
      {({ preview, isExploring, lingering, returnToAnchor, selectTarget, canPreview }) => (
        <>
          <h2 data-testid="free-review-title">
            {session.view.mode === 'preview' ? EXPERIENCE_COMPLETE_TITLE : unlocked ? '回顾学过的音' : '看看回顾怎么玩'}
          </h2>
          {canPreview ? <LensHint /> : null}
          {session.view.mode === 'preview' ? (
            <p className="lede">可以再看示范和录音。这不是正式过关。</p>
          ) : !unlocked ? (
            <p className="banner preview">先体验，不计成绩。这一组还没正式学完，不会提前过关。</p>
          ) : (
            <p className="lede">可以再看四个音的位置、示范，和保存在这个浏览器里的录音。再看一遍不会取消进度。</p>
          )}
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
          <RecorderPanel unitId={manifest.id} itemId={`review-${phoneme.id}`} scope={session.view.mode === 'preview' ? 'lesson-preview' : 'formal'} />
        </>
      )}
    </SceneStage>
  );
}
