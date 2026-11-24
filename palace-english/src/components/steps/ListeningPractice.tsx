import { useEffect, useMemo, useRef, useState } from 'react';
import { hasHeardExample } from '../../domain/heardExamples';
import { ListeningFeedback } from './ListeningFeedback';
import { appConfig } from '../../config/appConfig';
import {
  allAnsweredOnce,
  answerQuestion,
  recordReplay,
  restartListeningRound,
  scoreListeningRound,
  startListeningRound,
  type ListeningRound,
} from '../../domain/listeningRound';
import { isFreeExplorationUnlocked, lensInteractionMode } from '../../domain/lensPolicy';
import type { LearningSession } from '../../hooks/useLearningSession';
import type { UnitManifest } from '../../types/course';
import { PrimaryButton, SecondaryButton } from '../shared/UiBits';
import { ExplorationPreview } from '../media/ExplorationPreview';
import { frontVowelHotspots } from '../../data/frontVowelsUnit';
import { SceneStage } from '../layout/SceneStage';
import { isFormalAdvanceBlocked } from '../../domain/experienceTrail';
import { ExperienceTrailFooter, FormalExperienceEntry } from '../layout/ExperienceTrailNav';

interface Props {
  manifest: UnitManifest;
  session: LearningSession;
}

export function ListeningPractice({ manifest, session }: Props) {
  const formal = session.view.mode === 'formal';
  const materialsReady = session.mediaReadiness.listening;
  const allQuestions = manifest.listeningQuestions;
  const pool = formal && session.progress.listening.lastFormalRound ? 'retest' : 'practice';
  const bank = useMemo(() => allQuestions.filter((q) => q.pool === pool), [allQuestions, pool]);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [heard, setHeard] = useState<string[]>([]);
  const [playError, setPlayError] = useState(false);
  const [practiceOnly, setPracticeOnly] = useState(false);
  const [freshExhausted, setFreshExhausted] = useState(false);
  const usedIds = formal ? session.progress.listening.usedQuestionIds : [];
  const usedAudio = new Set(allQuestions.filter(q => usedIds.includes(q.id)).map(q => q.audio.id));
  const excludeIds = bank.filter(q => usedIds.includes(q.id) ||
    (pool === 'retest' && (usedAudio.has(q.audio.id) || hasHeardExample(q.audio.id)))).map(q => q.id);
  const [round, setRound] = useState<ListeningRound | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [startError, setStartError] = useState<string | null>(null);
  const [reuseNote, setReuseNote] = useState<string | null>(null);
  const unlocked = isFreeExplorationUnlocked(session.progress);
  const lensMode = lensInteractionMode({
    explorationUnlocked: unlocked,
    step: 'listening',
    experienceMode: session.view.mode === 'preview',
    listeningInProgress: Boolean(round && round.status === 'in-progress'),
  });

  useEffect(() => {
    setRound(null);
    setHeard([]);
    setPlayError(false);
    setPracticeOnly(false);
    setCurrentIndex(0);
    setStartError(null);
    setReuseNote(null);
    if (formal) {
      return;
    }
    const result = restartListeningRound(bank, {
      excludeIds: [],
      thresholds: session.thresholds,
      allowPendingMaterials: true,
    });
    if (!result.ok) {
      setStartError(result.message);
      return;
    }
    setPracticeOnly(result.reusedPreviousQuestions);
    setReuseNote(result.reusedPreviousQuestions ? (result.message ?? null) : null);
    setHeard([]);
    setPlayError(false);
    setRound(result.round);
    setCurrentIndex(0);
  }, [formal, allQuestions, session.thresholds]);

  const startNewQuestions = () => {
    setFreshExhausted(false);
    const result = startListeningRound(bank, {
      excludeIds,
      thresholds: session.thresholds,
      allowPendingMaterials: !formal,
    });
    if (!result.ok) {
      if (result.reason === 'insufficient-bank') {
        setFreshExhausted(true);
        setStartError(
          `题目还不够换一整轮新题（还剩 ${result.availableNewCount} 题，本轮需要 ${result.needed} 题）。不会拿刚做过的题来假装换题。也可以点「再练一次」重练这一组。`,
        );
      } else {
        setStartError(
          '声音还没准备好，现在还不能正式听。已经学会的进度还在。可以点「下一步：录音跟读」，先体验，不计成绩。',
        );
      }
      setReuseNote(null);
      return;
    }
    setStartError(null);
    setPracticeOnly(false);
    setReuseNote(null);
    setHeard([]);
    setPlayError(false);
    setRound(result.round);
    setCurrentIndex(0);
  };

  const restartCurrentRound = (scoreFamiliar = false) => {
    setFreshExhausted(false);
    setPracticeOnly(false);
    const result = restartListeningRound(bank, {
      excludeIds,
      thresholds: session.thresholds,
      allowPendingMaterials: !formal,
    });
    if (!result.ok) {
      setRound(null);
      setReuseNote(null);
      setStartError(result.message);
      return;
    }
    setStartError(null);
    setPracticeOnly(result.reusedPreviousQuestions && !scoreFamiliar);
    setReuseNote(scoreFamiliar ? '本轮含已听过的声音，按本轮首次作答计分。' : result.reusedPreviousQuestions ? (result.message ?? null) : null);
    setHeard([]);
    setPlayError(false);
    setRound(result.round);
    setCurrentIndex(0);
  };

  const currentQuestion = useMemo(() => {
    if (!round) {
      return undefined;
    }
    const id = round.questionIds[currentIndex];
    return allQuestions.find((item) => item.id === id);
  }, [allQuestions, currentIndex, round]);

  const choices = useMemo(() => {
    const options = [...(currentQuestion?.options ?? [])];
    for (let i = options.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [options[i], options[j]] = [options[j], options[i]];
    }
    return options;
  }, [currentQuestion, round?.questionIds]);

  const submitRound = (finished: ListeningRound) => {
    if (formal && finished.questionIds.some((id) => !heard.includes(id))) return;
    const scored = scoreListeningRound(finished, {
      thresholds: session.thresholds,
      materialsReady,
      formal,
    });
    setRound(scored);
    if (formal && !practiceOnly) {
      session.dispatch({
        type: 'COMPLETE_LISTENING_ROUND',
        materialsReady,
        snapshot: {
          questionIds: scored.questionIds,
          answers: scored.attempts.map(a => ({questionId: a.questionId, first: a.firstAnswerId!, last: a.currentAnswerId!})),
          firstCorrectCount: scored.firstCorrectCount,
          passed: scored.status === 'passed',
          completedAt: new Date().toISOString(),
        },
      });
    }
  };

  const formalBlocked = formal && isFormalAdvanceBlocked({
    step: 'listening',
    mediaReadiness: session.mediaReadiness,
    assessmentConfigured: session.assessmentService.isConfigured(),
    lastListeningFailed:
      session.progress.listening.lastFormalRound?.passed === false ||
      round?.status === 'failed' ||
      round?.status === 'blocked-materials-pending',
  });
  const trail = session.view.mode === 'preview' ? <ExperienceTrailFooter session={session} /> : formalBlocked && round?.status !== 'in-progress' ? <FormalExperienceEntry session={session} formalStep="listening" /> : null;

  const overlayFooter = !round ? (

    <>
      {formal && !materialsReady ? (
        <p className="overlay-footer-note">
          {startError ?? '声音还没准备好，可以先看看怎么玩。'}
        </p>
      ) : startError ? (
        <p className="overlay-footer-note">{startError}</p>
      ) : null}
      <SecondaryButton
        data-testid="back-to-group-review"
        onClick={() => session.goTo('group-review', formal ? 'review' : 'preview')}
      >
        返回整组回顾
      </SecondaryButton>
      {formal && !formalBlocked ? (
        <PrimaryButton
          data-testid={materialsReady ? 'start-listening-round' : 'recheck-listening-materials'}
          onClick={startNewQuestions}
        >
          {materialsReady ? '开始听一听' : '再试一次'}
        </PrimaryButton>
      ) : formal ? (
        <SecondaryButton
          data-testid={materialsReady ? 'start-listening-round' : 'recheck-listening-materials'}
          onClick={startNewQuestions}
        >
          {materialsReady ? '开始听一听' : '再试一次'}
        </SecondaryButton>
      ) : null}
      {startError && <SecondaryButton data-testid="retry-listening-round" onClick={() => restartCurrentRound()}>再练一次</SecondaryButton>}
      {formal && freshExhausted && <SecondaryButton onClick={() => restartCurrentRound(true)}>用已听过的声音重新测</SecondaryButton>}
      {trail}
    </>
  ) : round.status === 'in-progress' ? (
    <>
      <SecondaryButton
        data-testid="replay-question"
        onClick={() => {
          if (!currentQuestion || !audioRef.current) return;
          setRound(recordReplay(round, currentQuestion.id));
          audioRef.current.currentTime = 0;
          void audioRef.current.play().catch(() => setPlayError(true));
        }}
        disabled={!currentQuestion}
      >
        重听本题
      </SecondaryButton>
      <SecondaryButton
        data-testid="prev-question"
        disabled={currentIndex === 0}
        title={currentIndex === 0 ? '已经是第一题' : undefined}
        onClick={() => setCurrentIndex((value) => Math.max(0, value - 1))}
      >
        上一题
      </SecondaryButton>
      {currentIndex < round.questionIds.length - 1 ? (
        formal ? (
          <PrimaryButton data-testid="next-question" onClick={() => setCurrentIndex((value) => value + 1)}>
            下一题
          </PrimaryButton>
        ) : (
          <SecondaryButton data-testid="next-question" onClick={() => setCurrentIndex((value) => value + 1)}>
            下一题
          </SecondaryButton>
        )
      ) : (
        <SecondaryButton
          data-testid="submit-listening-round"
          disabled={!allAnsweredOnce(round)}
          title={!allAnsweredOnce(round) ? '请先为每一题选择一个答案，再提交本轮' : undefined}
          onClick={() => submitRound(round)}
        >
          提交本轮
        </SecondaryButton>
      )}
      {trail}
    </>
  ) : (
    <>
      <SecondaryButton
        data-testid="back-to-group-review"
        onClick={() => session.goTo('group-review', formal ? 'review' : 'preview')}
      >
        返回整组回顾
      </SecondaryButton>
      <SecondaryButton
        data-testid="review-sound-demo"
        onClick={() => session.goTo('sound-learning', formal ? 'review' : 'preview')}
      >
        回去复习示范
      </SecondaryButton>
      <SecondaryButton data-testid="retry-listening-round" onClick={() => restartCurrentRound()}>
        再练一次
      </SecondaryButton>
      <SecondaryButton
        data-testid="start-listening-round"
        onClick={startNewQuestions}
        title={formal && !materialsReady ? '声音还没准备好，现在还不能换新题。' : undefined}
      >
        换题重测
      </SecondaryButton>
      {formal && freshExhausted && <SecondaryButton onClick={() => restartCurrentRound(true)}>用已听过的声音重新测</SecondaryButton>}
      {trail}
    </>
  );

  return (
    <SceneStage
      lesson={{
        unitId: manifest.id, view: session.view,
        itemId: round?.status === 'in-progress' ? currentQuestion?.id : round ? 'round-result' : 'start',
        itemLabel: round?.status === 'in-progress' ? `第 ${currentIndex + 1} 题` : round ? '本轮小结' : undefined,
      }}
      phonemes={manifest.phonemes}
      hotspots={frontVowelHotspots()}
      lensMode={lensMode}
      overview
      overlayLabel="听辨练习"
      overlayFooter={overlayFooter}
    >
      {({ preview, isExploring, lingering, returnToAnchor, canPreview }) => (
        <>
          <h2>听辨练习</h2>
          <p className="lede">听一听，选一选</p>

          {!round ? (
            <p className="lede">
              每轮 {session.thresholds.listeningQuestionsPerRound} 题，第一次答对 {session.thresholds.listeningMinFirstCorrect}{' '}
              题就能过关。可以再听一遍。答错后再改对，不算第一次答对。
            </p>
          ) : null}
          {reuseNote ? <p className="banner warn">{reuseNote}</p> : null}
          {round && startError ? <p className="banner warn">{startError}</p> : null}

          {isExploring && preview && canPreview ? (
            <ExplorationPreview
              preview={preview}
              lingering={lingering}
              phonemes={manifest.phonemes}
              onReturn={returnToAnchor}
            />
          ) : null}

          {round && currentQuestion && round.status === 'in-progress' ? (
            <div>
              <p className="note">
                第 {currentIndex + 1} / {round.questionIds.length} 题 · {currentQuestion.instruction}
              </p>
              <audio key={currentQuestion.id} ref={audioRef} src={currentQuestion.audio.src} controls preload="auto"
                aria-label="本题真人录音" onEnded={() => setHeard((ids) => ids.includes(currentQuestion.id) ? ids : [...ids, currentQuestion.id])}
                onLoadedData={() => setPlayError(false)} onError={() => setPlayError(true)} />
              {playError ? <p role="alert">本题录音暂时无法播放。重听成功后可以作答。</p> : null}
              {!heard.includes(currentQuestion.id) ? <p className="note">先完整听一遍录音，再选择答案。</p> : null}
              <div className="choice-grid" data-testid="listening-choice-grid">
                {choices.map((option) => {
                  const attempt = round.attempts.find((item) => item.questionId === currentQuestion.id);
                  const selected = attempt?.currentAnswerId === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      data-testid={`listening-choice-${option.id}`}
                      className={`choice ${selected ? 'selected' : ''}`}
                      disabled={!heard.includes(currentQuestion.id)}
                      onClick={() => setRound(answerQuestion(round, allQuestions, currentQuestion.id, option.id))}
                    >
                      {option.text}
                      {option.ipa ? <span className="ipa"> {option.ipa}</span> : null}
                    </button>
                  );
                })}
              </div>

            </div>
          ) : null}

          {round && round.status !== 'in-progress' ? (
            <div>
              <p className="lede" data-testid="listening-round-result">
                本轮首次答对 {round.firstCorrectCount} / {round.questionIds.length} 题。
                {round.status === 'passed' && formal && !practiceOnly ? '第一次答对的题数已经够了，可以过关。' : null}
                {round.status === 'passed' && (!formal || practiceOnly) ? '先体验，不计成绩。' : null}
                {round.status === 'failed' ? '还没过关。可以先回去看看这些音，再换题重测。' : null}
                {round.status === 'blocked-materials-pending' ? '声音还没准备好，这一轮不能算过关。' : null}
              </p>
              <ListeningFeedback questions={allQuestions} answers={round.attempts.map(a => ({questionId: a.questionId, first: a.firstAnswerId!, last: a.currentAnswerId!}))} />
            </div>
          ) : null}

          {session.progress.listening.lastFormalRound ? (
            <p className="muted">
              上次第一次答对 {session.progress.listening.lastFormalRound.firstCorrectCount} 题，过关要 {
                appConfig.thresholds.listeningMinFirstCorrect
              }
              题。「再练一次」或「换题重测」只练这一轮，不会清除整课进度。
            </p>
          ) : null}
        </>
      )}
    </SceneStage>
  );
}
