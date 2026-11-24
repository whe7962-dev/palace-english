import { ListeningFeedback } from './ListeningFeedback';
import { useState } from 'react';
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
import { AssessmentSubmit } from '../recording/AssessmentSubmit';

interface Props {
  manifest: UnitManifest;
  session: LearningSession;
}

export function ShadowingPractice({ manifest, session }: Props) {
  const items = [
    ...manifest.words.map((word) => ({
      id: word.id,
      kind: '单词' as const,
      title: word.text,
      meaning: word.meaningZh,
      ipa: word.ipa,
      official: word.official,
      audios: word.audios,
      targets: word.text,
      phonemeId: word.targetPhonemeId,
      target: manifest.phonemes.find((item) => item.id === word.targetPhonemeId)?.teachingIpa,
      letters: word.targetLetters,
    })),
    ...manifest.sentences.map((sentence) => ({
      id: sentence.id,
      kind: '短句' as const,
      title: sentence.text,
      meaning: sentence.meaningZh,
      ipa: '',
      official: sentence.official,
      audios: [sentence.audio],
      targets: sentence.targetWords?.join('、'),
      phonemeId: sentence.targetPhonemeId,
      target: manifest.phonemes.find((item) => item.id === sentence.targetPhonemeId)?.teachingIpa,
      letters: '',
    })),
  ];
  const pendingIds = items
    .filter((item) => !session.progress.shadowing.passedItemIds.includes(item.id))
    .map((item) => item.id);
  const [currentId, setCurrentId] = useState(session.view.mode === 'preview' ? manifest.sentences[0]?.id : pendingIds[0] ?? items[0]?.id);
  const current = items.find((item) => item.id === currentId) ?? items[0];
  const lensMode = lensInteractionMode({
    explorationUnlocked: isFreeExplorationUnlocked(session.progress),
      experienceMode: session.view.mode === 'preview',
    step: 'shadowing',
  });

  if (!current) {
    return <p className="banner danger">没有跟读条目。</p>;
  }

  return (
    <SceneStage
      lesson={{
        unitId: manifest.id, view: session.view, itemId: current.id, itemLabel: current.title,
        mentorPhonemeId: current.phonemeId,
      }}
      phonemes={manifest.phonemes}
      hotspots={frontVowelHotspots()}
      lensMode={lensMode}
      overview
      overlayLabel="录音跟读"
      overlayFooter={
        session.view.mode === 'preview' ? (
          <ExperienceTrailFooter session={session} />
        ) : isFormalAdvanceBlocked({
            step: 'shadowing',
            mediaReadiness: session.mediaReadiness,
            assessmentConfigured: session.assessmentService.isConfigured(),
          }) ? (
          <FormalExperienceEntry session={session} formalStep="shadowing" />
        ) : null
      }
    >
      <h2>录音跟读：从词到句</h2>
      <p className="lede">
        每条都要练过。已经过关的会留下，只需重练还没过的。打分功能还没准备好，现在不能用来过关。
      </p>
      {session.view.mode !== 'preview' && !session.mediaReadiness.shadowing ? (
        <p className="banner warn">部分原稿尚缺示范。带播放器的条目可以听、录和回听。</p>
      ) : null}
      {session.view.mode !== 'preview' && manifest.sentences.some(item => !item.official) &&
        <SecondaryButton onClick={() => session.startExperience('shadowing')}>试听备选短句</SecondaryButton>}
      {session.view.mode === 'formal' && session.progress.listening.lastFormalRound?.answers &&
        <ListeningFeedback questions={manifest.listeningQuestions} answers={session.progress.listening.lastFormalRound.answers} />}
      <div className="item-list">
        {items.map((item) => {
          const passed = session.progress.shadowing.passedItemIds.includes(item.id);
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`shadowing-item-${item.id}`}
              className={`item-card ${passed ? 'passed' : ''} ${item.id === current.id ? 'selected' : ''}`}
              onClick={() => setCurrentId(item.id)}
            >
              <header>
                <strong>
                  {item.kind} · {item.title}
                </strong>
                <span>{passed ? '已通过' : '待练习'}</span>
              </header>
            </button>
          );
        })}
      </div>
      <div className="item-card" style={{ marginTop: 16 }}>
        <header>
          <h3>
            {current.title} <span className="ipa">{current.ipa}</span>
          </h3>
          <span>{current.meaning}</span>
        </header>
        <p className="note">
          目标音 {current.target}
          {current.letters ? ` · 对应字母 ${current.letters}` : ''}
        </p>
        {current.kind === '短句' && <p className="note">目标词 {current.targets} · {current.official ? '正式课文' : session.view.mode === 'preview' ? '备选试读' : '原稿待定'}</p>}
        {current.audios.map(audio => <div key={audio.id}>
          {audio.speakerId && <p className="note">示范说话人 {audio.speakerId}</p>}
          <MediaSlot media={audio} kind="audio" title="本条示范待录" pendingHint="可以先看文字、在本地练习。" />
        </div>)}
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
