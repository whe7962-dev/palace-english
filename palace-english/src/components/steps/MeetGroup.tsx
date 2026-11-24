import type { UnitManifest } from '../../types/course';
import type { LearningSession } from '../../hooks/useLearningSession';
import { isFreeExplorationUnlocked, lensInteractionMode } from '../../domain/lensPolicy';
import { frontVowelHotspots } from '../../data/frontVowelsUnit';
import { SceneStage } from '../layout/SceneStage';
import { ExplorationPreview } from '../media/ExplorationPreview';
import { PrimaryButton, SecondaryButton } from '../shared/UiBits';
import { ExperienceTrailFooter } from '../layout/ExperienceTrailNav';

interface Props {
  manifest: UnitManifest;
  session: LearningSession;
}

export function MeetGroup({ manifest, session }: Props) {
  const formal = session.view.mode === 'formal';
  const lensMode = lensInteractionMode({
    explorationUnlocked: isFreeExplorationUnlocked(session.progress),
      experienceMode: session.view.mode === 'preview',
    step: 'meet-group',
  });
  return (
    <SceneStage
      lesson={{ unitId: manifest.id, view: session.view }}
      phonemes={manifest.phonemes}
      hotspots={frontVowelHotspots()}
      lensMode={lensMode}
      overview
      overlayLabel="认识本组"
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
              data-testid="confirm-meet-group"
              onClick={() => session.dispatch({ type: 'CONFIRM_MEET_GROUP' })}
              disabled={!formal}
              title={!formal ? '现在只是看看，不会记下进度。要继续学，请先点「回到正在学的地方」。' : undefined}
            >
              开始逐音学习
            </PrimaryButton>
          </>
        )
      }
    >
      {({ preview, isExploring, lingering, returnToAnchor }) => (
        <>
          <h2>先来认识这一组前元音</h2>
          {isExploring && preview ? (
            <ExplorationPreview
              preview={preview}
              lingering={lingering}
              phonemes={manifest.phonemes}
              onReturn={returnToAnchor}
            />
          ) : (
            <>
              <p className="lede">
                这一组有四个音，按学习顺序是 {manifest.phonemes.map((item) => item.teachingIpa).join('、')}
                。它们在庭院里各有固定位置。先看整座庭院。完成本组听辨、跟读和表达考核后，可以自由拖动放大镜探索。
              </p>
              <p className="note">
                示范口音是美式英语。课上的音标按课程表来。如果资料里把 /e/ 写成 /ɛ/，这里仍显示 /e/。
              </p>
              <div className="phoneme-legend">
                {manifest.phonemes.map((item) => (
                  <span key={item.id} className="ipa">
                    {item.teachingIpa}
                  </span>
                ))}
              </div>
              <p className="lede">
                点「开始逐音学习」，跟着示范看口形、听例词。
              </p>
            </>
          )}
          {!formal ? <p className="muted">现在只是看看，不会改已经学会的进度。</p> : null}
        </>
      )}
    </SceneStage>
  );
}
