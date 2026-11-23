import { describe, expect, it } from 'vitest';
import {
  applyFormalAction,
  createInitialProgress,
  isFormalStepUnlocked,
  nextPhonemeActionLabel,
} from '../learningMachine';
import { loadProgress, saveProgress, type KeyValueStore } from '../../storage/progressPersistence';
import { formalContext, initial, makeManifest, passingAssessment, unconfiguredResult } from './fixtures';
import type { LearningProgress } from '../../types/progress';

function memoryStore(seed?: Record<string, string>): KeyValueStore {
  const data = new Map(Object.entries(seed ?? {}));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

function walkToListening(manifest = makeManifest({ readyPractice: true })) {
  const ctx = formalContext(manifest);
  let progress = initial(manifest.id);
  const meet = applyFormalAction(progress, { type: 'CONFIRM_MEET_GROUP' }, ctx);
  expect(meet.applied).toBe(true);
  progress = meet.progress;
  for (const phoneme of manifest.phonemes) {
    const result = applyFormalAction(progress, { type: 'CONFIRM_SOUND', phonemeId: phoneme.id }, ctx);
    expect(result.applied).toBe(true);
    progress = result.progress;
  }
  const review = applyFormalAction(progress, { type: 'CONFIRM_GROUP_REVIEW' }, ctx);
  expect(review.applied).toBe(true);
  return { progress: review.progress, ctx, manifest };
}

describe('学习状态机与续学', () => {
  it('初始停在认识本组，尚未完成任何步骤', () => {
    const progress = createInitialProgress('front-vowels-1');
    expect(progress.currentStep).toBe('meet-group');
    expect(progress.completedSteps).toEqual([]);
    expect(progress.currentPhonemeIndex).toBe(0);
  });

  it('确认认识本组后进入逐音学习', () => {
    const manifest = makeManifest();
    const result = applyFormalAction(initial(), { type: 'CONFIRM_MEET_GROUP' }, formalContext(manifest));
    expect(result.applied).toBe(true);
    expect(result.progress.completedSteps).toContain('meet-group');
    expect(result.progress.currentStep).toBe('sound-learning');
  });

  it('四个前元音按顺序确认，前三个后仍在逐音学习，最后一个进入整组回顾', () => {
    const manifest = makeManifest();
    const ctx = formalContext(manifest);
    let progress = applyFormalAction(initial(), { type: 'CONFIRM_MEET_GROUP' }, ctx).progress;
    expect(nextPhonemeActionLabel(0, 4)).toBe('下一个音');

    progress = applyFormalAction(progress, { type: 'CONFIRM_SOUND', phonemeId: 'i-long' }, ctx).progress;
    progress = applyFormalAction(progress, { type: 'CONFIRM_SOUND', phonemeId: 'i-short' }, ctx).progress;
    progress = applyFormalAction(progress, { type: 'CONFIRM_SOUND', phonemeId: 'e-mid' }, ctx).progress;
    expect(progress.currentStep).toBe('sound-learning');
    expect(progress.currentPhonemeIndex).toBe(3);
    expect(nextPhonemeActionLabel(3, 4)).toBe('进入整组回顾');

    const last = applyFormalAction(progress, { type: 'CONFIRM_SOUND', phonemeId: 'ae' }, ctx);
    expect(last.applied).toBe(true);
    expect(last.progress.currentStep).toBe('group-review');
    expect(last.progress.completedSteps).toContain('sound-learning');
    expect(last.progress.confirmedPhonemeIds).toEqual(['i-long', 'i-short', 'e-mid', 'ae']);
  });

  it('不能跳过顺序直接确认后面的音，也不能在整组回顾前写入听辨通关', () => {
    const manifest = makeManifest({ readyPractice: true });
    const ctx = formalContext(manifest);
    let progress = applyFormalAction(initial(), { type: 'CONFIRM_MEET_GROUP' }, ctx).progress;
    const skipped = applyFormalAction(progress, { type: 'CONFIRM_SOUND', phonemeId: 'i-short' }, ctx);
    expect(skipped.applied).toBe(false);
    if (!skipped.applied) {
      expect(skipped.reason).toBe('out-of-order-phoneme');
    }
    expect(skipped.progress.confirmedPhonemeIds).toEqual([]);

    const earlyListening = applyFormalAction(
      progress,
      {
        type: 'COMPLETE_LISTENING_ROUND',
        materialsReady: true,
        snapshot: {
          questionIds: ['q1', 'q2', 'q3', 'q4', 'q5'],
          firstCorrectCount: 5,
          passed: true,
          completedAt: '2026-11-23T00:00:00.000Z',
        },
      },
      ctx,
    );
    expect(earlyListening.applied).toBe(false);
    if (!earlyListening.applied) {
      expect(earlyListening.reason).toBe('locked-step');
    }
    expect(earlyListening.progress.listening.passed).toBe(false);
  });

  it('可以从本地存储恢复到逐音学习中途，回看或重播不重置进度', () => {
    const manifest = makeManifest();
    const ctx = formalContext(manifest);
    let progress = applyFormalAction(initial(), { type: 'CONFIRM_MEET_GROUP' }, ctx).progress;
    progress = applyFormalAction(progress, { type: 'CONFIRM_SOUND', phonemeId: 'i-long' }, ctx).progress;
    expect(progress.currentPhonemeIndex).toBe(1);

    const store = memoryStore();
    saveProgress(progress, store);
    const restored = loadProgress(manifest.id, store);
    expect(restored.currentStep).toBe('sound-learning');
    expect(restored.currentPhonemeIndex).toBe(1);
    expect(restored.confirmedPhonemeIds).toEqual(['i-long']);
    expect(restored.completedSteps).toEqual(['meet-group']);

    const replay = applyFormalAction(restored, { type: 'CONFIRM_MEET_GROUP' }, { ...ctx, mode: 'review' });
    expect(replay.applied).toBe(false);
    if (!replay.applied) {
      expect(replay.reason).toBe('review-isolated');
    }
    expect(replay.progress).toEqual(restored);
    expect(isFormalStepUnlocked(restored, 'sound-learning')).toBe(true);
  });

  it('听辨首次 4/5 且素材就绪后才进入跟读；失败则保留记录并仍停在听辨', () => {
    const { progress, ctx } = walkToListening();
    const failed = applyFormalAction(
      progress,
      {
        type: 'COMPLETE_LISTENING_ROUND',
        materialsReady: true,
        snapshot: {
          questionIds: ['q1', 'q2', 'q3', 'q4', 'q5'],
          firstCorrectCount: 3,
          passed: false,
          completedAt: '2026-11-23T00:00:00.000Z',
        },
      },
      ctx,
    );
    expect(failed.applied).toBe(true);
    expect(failed.progress.currentStep).toBe('listening');
    expect(failed.progress.listening.passed).toBe(false);
    expect(failed.progress.listening.usedQuestionIds).toEqual(['q1', 'q2', 'q3', 'q4', 'q5']);

    const passed = applyFormalAction(
      failed.progress,
      {
        type: 'COMPLETE_LISTENING_ROUND',
        materialsReady: true,
        snapshot: {
          questionIds: ['q6', 'q7', 'q8', 'q9', 'q10'],
          firstCorrectCount: 4,
          passed: true,
          completedAt: '2026-11-23T00:01:00.000Z',
        },
      },
      ctx,
    );
    expect(passed.applied).toBe(true);
    expect(passed.progress.listening.passed).toBe(true);
    expect(passed.progress.currentStep).toBe('shadowing');
    expect(passed.progress.completedSteps).toContain('listening');
  });
});

describe('评测未配置与预览隔离', () => {
  it('评测未配置时，即使传入看起来像通过的结果也不能正式通关', () => {
    const { progress, ctx } = walkToListening();
    const withListening: LearningProgress = {
      ...progress,
      currentStep: 'shadowing',
      completedSteps: [...progress.completedSteps, 'listening'],
      listening: { ...progress.listening, passed: true },
    };
    const unconfigured = applyFormalAction(
      withListening,
      { type: 'RECORD_SHADOWING_RESULT', itemId: 'word-see', result: unconfiguredResult },
      { ...ctx, assessmentConfigured: false },
    );
    expect(unconfigured.applied).toBe(false);
    if (!unconfigured.applied) {
      expect(unconfigured.reason).toBe('assessment-unconfigured');
    }
    expect(unconfigured.progress.shadowing.passedItemIds).toEqual([]);

    const fakeScore = applyFormalAction(
      withListening,
      { type: 'RECORD_SHADOWING_RESULT', itemId: 'word-see', result: passingAssessment() },
      { ...ctx, assessmentConfigured: false },
    );
    expect(fakeScore.applied).toBe(false);
    if (!fakeScore.applied) {
      expect(fakeScore.reason).toBe('assessment-unconfigured');
    }
    expect(fakeScore.progress.completedSteps).not.toContain('shadowing');
  });

  it('开发预览不会把听辨、跟读或步骤完成写入正式记录', () => {
    const manifest = makeManifest({ readyPractice: true });
    const previewCtx = formalContext(manifest, { mode: 'preview', assessmentConfigured: true });
    const meet = applyFormalAction(initial(), { type: 'CONFIRM_MEET_GROUP' }, previewCtx);
    expect(meet.applied).toBe(false);
    if (!meet.applied) {
      expect(meet.reason).toBe('preview-isolated');
    }
    expect(meet.progress.completedSteps).toEqual([]);
    expect(meet.progress.currentStep).toBe('meet-group');

    const { progress, ctx } = walkToListening(manifest);
    const previewPass = applyFormalAction(
      progress,
      {
        type: 'COMPLETE_LISTENING_ROUND',
        materialsReady: true,
        snapshot: {
          questionIds: ['q1', 'q2', 'q3', 'q4', 'q5'],
          firstCorrectCount: 5,
          passed: true,
          completedAt: '2026-11-23T00:00:00.000Z',
        },
      },
      { ...ctx, mode: 'preview' },
    );
    expect(previewPass.applied).toBe(false);
    expect(previewPass.progress.listening.passed).toBe(false);
    expect(previewPass.progress.listening.usedQuestionIds).toEqual([]);
    expect(previewPass.progress.currentStep).toBe('listening');

    const previewScore = applyFormalAction(
      { ...progress, currentStep: 'shadowing' },
      { type: 'RECORD_SHADOWING_RESULT', itemId: 'word-see', result: passingAssessment() },
      { ...ctx, mode: 'preview', assessmentConfigured: true },
    );
    expect(previewScore.applied).toBe(false);
    expect(previewScore.progress.shadowing.passedItemIds).toEqual([]);
  });
});

describe('正式材料、成绩保留与旧版迁移', () => {
  const valid = {
    questionIds: ['q1', 'q2', 'q3', 'q4', 'q5'], firstCorrectCount: 4,
    passed: true, completedAt: '2026-11-23T00:00:00.000Z',
  };
  const passListening = (manifest: ReturnType<typeof makeManifest>) => {
    const { progress, ctx } = walkToListening(manifest);
    return applyFormalAction(progress, { type: 'COMPLETE_LISTENING_ROUND', materialsReady: true, snapshot: valid }, ctx).progress;
  };

  it('听辨快照必须恰含五个不同可用的正式题目，首次计数和值须匹配', () => {
    const { progress, ctx, manifest } = walkToListening();
    const snapshots = [
      { ...valid, questionIds: ['q1'] },
      { ...valid, questionIds: ['q1', 'q2', 'q3', 'q4', 'q4'] },
      { ...valid, questionIds: ['q1', 'q2', 'q3', 'q4', 'missing'] },
      ...[-1, 3, 3.5, 6, NaN].map(firstCorrectCount => ({ ...valid, firstCorrectCount })),
      { ...valid, passed: false }, { ...valid, completedAt: '' },
    ];
    for (const snapshot of snapshots) {
      const result = applyFormalAction(progress, { type: 'COMPLETE_LISTENING_ROUND', materialsReady: true, snapshot }, ctx);
      expect(result.applied).toBe(false);
      expect(result.progress).toBe(progress);
    }
    for (const replacement of [{ ...manifest.listeningQuestions[0], official: false }, {
      ...manifest.listeningQuestions[0], audio: { ...manifest.listeningQuestions[0].audio, status: 'pending' as const },
    }]) {
      const changed = { ...manifest, listeningQuestions: [replacement, ...manifest.listeningQuestions.slice(1)] };
      expect(applyFormalAction(progress, {
        type: 'COMPLETE_LISTENING_ROUND', materialsReady: true, snapshot: valid,
      }, formalContext(changed)).applied).toBe(false);
    }
  });

  it('正式单词可在短句待确认时先记通过，每条练习、两个表达均完成后才可自由回顾', () => {
    const manifest = makeManifest({ readyPractice: true });
    const pending = { ...manifest, sentences: [{ ...manifest.sentences[0], official: false }] };
    const progress = passListening(manifest);
    const ctx = formalContext(pending, { assessmentConfigured: true });
    const word = applyFormalAction(progress, { type: 'RECORD_SHADOWING_RESULT', itemId: 'word-see', result: passingAssessment() }, ctx);
    expect(word.progress.shadowing.passedItemIds).toEqual(['word-see']);
    expect(word.progress.currentStep).toBe('shadowing');
    const sentence = manifest.sentences[0];
    const sentenceAction = {
      type: 'RECORD_SHADOWING_RESULT' as const, itemId: sentence.id,
      result: passingAssessment({ itemId: sentence.id, referenceText: sentence.text }),
    };
    expect(applyFormalAction(word.progress, sentenceAction, ctx).applied).toBe(false);
    const first = manifest.expressions[0];
    const both = { ...manifest, expressions: [first, { ...first, id: 'expr-2' }] };
    const ready = formalContext(both, { assessmentConfigured: true });
    let next = applyFormalAction(word.progress, sentenceAction, ready).progress;
    expect(next.currentStep).toBe('expression');
    for (const expression of both.expressions) {
      expect(isFormalStepUnlocked(next, 'free-review')).toBe(false);
      next = applyFormalAction(next, {
        type: 'RECORD_EXPRESSION_RESULT', itemId: expression.id,
        result: passingAssessment({ itemId: expression.id, referenceText: expression.referenceAnswer }),
      }, ready).progress;
    }
    expect(next.currentStep).toBe('free-review');
    expect(isFormalStepUnlocked(next, 'free-review')).toBe(true);
    const store = memoryStore();
    saveProgress(next, store);
    expect(loadProgress(both, store)).toEqual(next);
    const revised = { ...both, expressions: [{ ...first, referenceAnswer: 'A different answer.' }, both.expressions[1]] };
    const restored = loadProgress(revised, store);
    expect(restored.currentStep).toBe('expression');
    expect(restored.expression.passedItemIds).toEqual(['expr-2']);
  });

  it('v1 仅恢复连续逐音确认和可复核听辨，不沿用无逐音评分的跟读与表达', () => {
    const manifest = makeManifest({ readyPractice: true });
    const progress = passListening(manifest);
    const legacy = {
      ...progress, version: 1, currentStep: 'free-review',
      completedSteps: [...progress.completedSteps, 'shadowing', 'expression', 'free-review'],
      shadowing: { passedItemIds: ['word-see', 'sentence-1'] },
      expression: { passedItemIds: ['expr-1'] },
    };
    const key = 'palace-english.progress.v1';
    const store = memoryStore({ [key]: JSON.stringify(legacy), recording: 'keep' });
    const migrated = loadProgress(manifest, store);
    expect(migrated.version).toBe(2);
    expect(migrated.currentStep).toBe('shadowing');
    expect(migrated.listening.passed).toBe(true);
    expect(migrated.shadowing.passedItemIds).toEqual([]);
    expect(isFormalStepUnlocked(migrated, 'free-review')).toBe(false);
    expect(store.getItem('recording')).toBe('keep');
    store.setItem(key, JSON.stringify({ ...legacy, listening: { ...legacy.listening, lastFormalRound: { ...valid, questionIds: ['old-id'] } } }));
    expect(loadProgress(manifest, store).currentStep).toBe('listening');
    store.setItem(key, JSON.stringify({ ...legacy, confirmedPhonemeIds: ['i-long', 'bad', 'ae'] }));
    const partial = loadProgress(manifest, store);
    expect(partial.currentStep).toBe('sound-learning');
    expect(partial.currentPhonemeIndex).toBe(1);
    expect(partial.confirmedPhonemeIds).toEqual(['i-long']);
  });
});
