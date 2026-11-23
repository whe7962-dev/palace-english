import { describe, expect, it } from 'vitest';
import { applyFormalAction } from '../learningMachine';
import { applyCourseResetRequest } from '../courseReset';
import { isFreeExplorationUnlocked } from '../lensPolicy';
import { PROGRESS_STORAGE_KEY, saveProgress, type KeyValueStore } from '../../storage/progressPersistence';
import { RECORDING_NOTICE_KEY } from '../../components/recording/RecordingConsent';
import { frontVowelsUnit } from '../../data/frontVowelsUnit';
import { formalContext, initial } from './fixtures';

function memoryStore(seed: Record<string, string> = {}): KeyValueStore & { clearCalls: number; keys: () => string[]; clear: () => void } {
  const data = new Map(Object.entries(seed));
  return {
    clearCalls: 0,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
    keys: () => [...data.keys()],
    clear() {
      this.clearCalls += 1;
      data.clear();
    },
  };
}

function completedThroughSounds() {
  const manifest = frontVowelsUnit;
  const ctx = formalContext(manifest);
  let progress = applyFormalAction(initial(), { type: 'CONFIRM_MEET_GROUP' }, ctx).progress;
  for (const phoneme of manifest.phonemes) {
    progress = applyFormalAction(progress, { type: 'CONFIRM_SOUND', phonemeId: phoneme.id }, ctx).progress;
  }
  progress = applyFormalAction(progress, { type: 'CONFIRM_GROUP_REVIEW' }, ctx).progress;
  progress = applyFormalAction(progress, {
    type: 'COMPLETE_LISTENING_ROUND', materialsReady: true,
    snapshot: {
      questionIds: manifest.listeningQuestions.slice(0, 5).map(question => question.id),
      firstCorrectCount: 4, passed: true, completedAt: '2026-11-23T00:00:00.000Z',
    },
  }, ctx).progress;
  return { manifest, progress };
}

describe('整课从头开始', () => {
  it('确认后只清课程进度和成绩，保留无关键，且不会调用 clear', () => {
    const { manifest, progress } = completedThroughSounds();
    const store = memoryStore({
      [RECORDING_NOTICE_KEY]: 'yes',
      'unrelated-app-key': 'keep-me',
    });
    saveProgress(progress, store);
    expect(isFreeExplorationUnlocked(progress)).toBe(false);

    const result = applyCourseResetRequest({ confirmed: true, unitId: manifest.id, store });
    expect(result.changed).toBe(true);
    expect(result.progress.currentStep).toBe('meet-group');
    expect(result.progress.completedSteps).toEqual([]);
    expect(result.progress.confirmedPhonemeIds).toEqual([]);
    expect(result.progress.listening.passed).toBe(false);
    expect(result.progress.listening.usedQuestionIds).toEqual([]);
    expect(result.progress.listening.lastFormalRound).toBeUndefined();
    expect(result.progress.shadowing.passedItemIds).toEqual([]);
    expect(result.progress.expression.passedItemIds).toEqual([]);
    expect(result.view).toEqual({ step: 'meet-group', mode: 'formal', phonemeIndex: 0 });
    expect(result.lensUnlocked).toBe(false);
    expect(isFreeExplorationUnlocked(result.progress)).toBe(false);
    expect(store.getItem(RECORDING_NOTICE_KEY)).toBe('yes');
    expect(store.getItem('unrelated-app-key')).toBe('keep-me');
    expect(store.getItem(PROGRESS_STORAGE_KEY)).toContain('"currentStep":"meet-group"');
    expect(store.clearCalls).toBe(0);
  });

  it('取消时进度、成绩和存储都不变', () => {
    const { manifest, progress } = completedThroughSounds();
    const store = memoryStore();
    saveProgress(progress, store);
    const before = store.getItem(PROGRESS_STORAGE_KEY);
    const result = applyCourseResetRequest({ confirmed: false, unitId: manifest.id, store });
    expect(result.changed).toBe(false);
    expect(result.progress).toEqual(progress);
    expect(result.progress.currentStep).toBe('shadowing');
    expect(result.progress.listening.passed).toBe(true);
    expect(result.lensUnlocked).toBe(false);
    expect(store.getItem(PROGRESS_STORAGE_KEY)).toBe(before);
    expect(store.clearCalls).toBe(0);
  });
});
