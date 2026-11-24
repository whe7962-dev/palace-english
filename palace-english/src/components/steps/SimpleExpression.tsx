import { useState } from 'react';
import { AssessmentSubmit } from '../recording/AssessmentSubmit';
import type { LearningSession } from '../../hooks/useLearningSession';
import { isFreeExplorationUnlocked, lensInteractionMode } from '../../domain/lensPolicy';
import type { UnitManifest } from '../../types/course';
import { SecondaryButton } from '../shared/UiBits';
import { MediaSlot } from '../media/MediaSlot';
import { RecorderPanel } from '../recording/RecorderPanel';
import { frontVowelHotspots } from '../../data/frontVowelsUnit';
import { SceneStage } from '../layout/SceneStage';
import { ExperienceTrailFooter, FormalExperienceEntry } from '../layout/ExperienceTrailNav';
import { isFormalAdvanceBlocked } from '../../domain/experienceTrail';

interface Props {
  manifest: UnitManifest;
  session: LearningSession;
}

export function SimpleExpression({ manifest, session }: Props) {
  const [currentId, setCurrentId] = useState(manifest.expressions[0]?.id);
  const current = manifest.expressions.find((item) => item.id === currentId) ?? manifest.expressions[0];
  const lensMode = lensInteractionMode({
    explorationUnlocked: isFreeExplorationUnlocked(session.progress),
      experienceMode: session.view.mode === 'preview',
    step: 'expression',
  });

  if (!current) {
    return <p className="banner danger">没有表达练习。</p>;
  }

  return (
    <SceneStage
      lesson={{ unitId: manifest.id, view: session.view, itemId: current.id, itemLabel: current.questionText }}
      phonemes={manifest.phonemes}
      hotspots={frontVowelHotspots()}
      lensMode={lensMode}
      overview
      overlayLabel="简单表达"
      overlayFooter={
        session.view.mode === 'preview' ? (
          <ExperienceTrailFooter session={session} />
        ) : isFormalAdvanceBlocked({
            step: 'expression',
            mediaReadiness: session.mediaReadiness,
            assessmentConfigured: session.assessmentService.isConfigured(),
          }) ? (
          <FormalExperienceEntry session={session} formalStep="expression" />
        ) : null
      }
    >
      <h2>简单表达</h2>
      <p className="lede">
        先听问题，试着自己回答。需要帮助时，展开参考答案，再录下你的回答。
      </p>
      {session.view.mode !== 'preview' && !session.mediaReadiness.expression ? (
        <p className="banner warn">原稿部分问答尚缺录音，已到位的可以播放。</p>
      ) : null}
      {session.view.mode !== 'preview' && manifest.expressions.some(item => !item.official) &&
        <SecondaryButton onClick={() => session.startExperience('expression')}>试听备选问答</SecondaryButton>}
      <div className="phoneme-legend">
        {manifest.expressions.map((item) => (
          <button
            key={item.id}
            type="button"
            data-testid={`expression-item-${item.id}`}
            className={item.id === current.id ? 'active' : ''}
            onClick={() => setCurrentId(item.id)}
          >
            {session.progress.expression.passedItemIds.includes(item.id) ? '已通过 · ' : ''}
            {item.questionText}
          </button>
        ))}
      </div>
      <div className="item-card" style={{ marginTop: 16 }}>
        <header>
          <strong>问题</strong>
          <span>{current.questionMeaningZh}</span>
        </header>
        <p lang="en">{current.questionText}</p>
        {!current.official && <p className="note">{session.view.mode === 'preview' ? '备选问答，供试读' : '原稿待定'}</p>}
        <MediaSlot
          media={current.questionAudio}
          kind="audio"
          title="问题声音还没准备好"
          pendingHint="请先看问题文字。"
        />
        <details key={'answer-' + current.id} className="sound-guide"><summary>查看并试听参考答案</summary>
        <p>{current.referenceMeaningZh}</p>
        <p>{current.referenceAnswer}</p>
        <MediaSlot
          media={current.answerAudio}
          kind="audio"
          title="参考答案声音还没准备好"
          pendingHint="请先看参考答案，再录音。"
        />
        </details>
        <RecorderPanel unitId={manifest.id} itemId={current.id} scope={session.view.mode === 'preview' ? 'lesson-preview' : 'formal'} />
        <div className="actions" style={{ padding: 0 }}>
          <AssessmentSubmit key={current.id} session={session} manifest={manifest} itemId={current.id} />
          {session.view.mode === 'review' ? (
            <SecondaryButton data-testid="continue-learning" onClick={session.continueLearning}>
              回到正在学的地方
            </SecondaryButton>
          ) : null}
        </div>

      </div>
    </SceneStage>
  );
}
