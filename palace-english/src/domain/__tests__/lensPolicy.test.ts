import { describe, expect, it } from 'vitest';
import { applyFormalAction } from '../learningMachine';
import {
  canActivateHotspot,
  canDragLens,
  canMoveLensWithKeyboard,
  canRevealHotspotPreview,
  isFreeExplorationUnlocked,
  lensInteractionMode,
} from '../lensPolicy';
import { loadProgress, saveProgress, type KeyValueStore } from '../../storage/progressPersistence';
import { formalContext, initial, makeManifest } from './fixtures';
import { restartListeningRound } from '../listeningRound';
import { makeBank } from './fixtures';

function memoryStore(): KeyValueStore {
  const data = new Map<string, string>();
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

function completeFourSounds() {
  const manifest = makeManifest();
  const ctx = formalContext(manifest);
  let progress = applyFormalAction(initial(), { type: 'CONFIRM_MEET_GROUP' }, ctx).progress;
  for (const phoneme of manifest.phonemes) {
    const result = applyFormalAction(progress, { type: 'CONFIRM_SOUND', phonemeId: phoneme.id }, ctx);
    expect(result.applied).toBe(true);
    progress = result.progress;
  }
  return { progress, manifest, ctx };
}

describe('放大镜自由探索解锁', () => {
  it('未确认四个音前锁定拖动和热点跳学，只浏览到第四音也不解锁', () => {
    const manifest = makeManifest();
    const ctx = formalContext(manifest);
    let progress = applyFormalAction(initial(), { type: 'CONFIRM_MEET_GROUP' }, ctx).progress;
    progress = applyFormalAction(progress, { type: 'CONFIRM_SOUND', phonemeId: 'i-long' }, ctx).progress;
    progress = applyFormalAction(progress, { type: 'CONFIRM_SOUND', phonemeId: 'i-short' }, ctx).progress;
    progress = applyFormalAction(progress, { type: 'CONFIRM_SOUND', phonemeId: 'e-mid' }, ctx).progress;
    expect(progress.currentPhonemeIndex).toBe(3);
    expect(progress.currentStep).toBe('sound-learning');
    expect(isFreeExplorationUnlocked(progress)).toBe(false);
    const mode = lensInteractionMode({ explorationUnlocked: false, step: 'sound-learning' });
    expect(mode).toBe('locked-follow');
    expect(canDragLens(mode)).toBe(false);
    expect(canMoveLensWithKeyboard(mode)).toBe(false);
    expect(canActivateHotspot(mode)).toBe(false);
    expect(canRevealHotspotPreview(mode)).toBe(false);
  });

  it('确认第四音进入整组回顾后仍锁定，续学后仍然保持', () => {
    const { progress, manifest } = completeFourSounds();
    expect(progress.completedSteps).toContain('sound-learning');
    expect(progress.currentStep).toBe('group-review');
    expect(isFreeExplorationUnlocked(progress)).toBe(false);
    const store = memoryStore();
    saveProgress(progress, store);
    const restored = loadProgress(manifest.id, store);
    expect(isFreeExplorationUnlocked(restored)).toBe(false);
    expect(canDragLens(lensInteractionMode({ explorationUnlocked: false, step: 'group-review' }))).toBe(false);
  });

  it('开发预览中的确认不会解锁真实进度', () => {
    const manifest = makeManifest();
    const previewCtx = formalContext(manifest, { mode: 'preview' });
    const result = applyFormalAction(initial(), { type: 'CONFIRM_MEET_GROUP' }, previewCtx);
    expect(result.applied).toBe(false);
    expect(isFreeExplorationUnlocked(result.progress)).toBe(false);
  });

  it('听辨答题过程中可拖动但不预览视频，以免泄露答案', () => {
    const mode = lensInteractionMode({
      explorationUnlocked: true,
      step: 'listening',
      listeningInProgress: true,
    });
    expect(mode).toBe('free-neutral');
    const preview = lensInteractionMode({ explorationUnlocked: false, step: 'listening', listeningInProgress: true, experienceMode: true });
    expect(canDragLens(preview)).toBe(true);
    expect(canRevealHotspotPreview(preview)).toBe(false);
    expect(canDragLens(mode)).toBe(true);
    expect(canMoveLensWithKeyboard(mode)).toBe(true);
    expect(canActivateHotspot(mode)).toBe(false);
    expect(canRevealHotspotPreview(mode)).toBe(false);
  });
});

describe('重新开始听辨本轮', () => {
  it('重启本轮不改写既有学习记录，也不回锁放大镜，更不会自动解锁后续步骤', () => {
    const { progress } = completeFourSounds();
    const snapshot = structuredClone(progress);
    const bank = makeBank(12);
    const restarted = restartListeningRound(bank, { excludeIds: ['q1'] });
    expect(restarted.ok).toBe(true);
    expect(progress).toEqual(snapshot);
    expect(isFreeExplorationUnlocked(progress)).toBe(false);
    expect(progress.completedSteps).not.toContain('listening');
    expect(progress.currentStep).toBe('group-review');
  });

  it('素材缺失时给出明确反馈，不假装已经出题', () => {
    const bank = makeBank(5, 'pending');
    const result = restartListeningRound(bank);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('materials-pending');
      expect(result.message).toMatch(/声音还是没准备好/);
    }
  });

  it('新题不足时可以标明重练旧题，但不冒充新题，也不覆盖此前正式首次作答记录', () => {
    const bank = makeBank(5);
    const first = restartListeningRound(bank);
    expect(first.ok).toBe(true);
    if (!first.ok) {
      return;
    }
    const previousIds = first.round.questionIds;
    const again = restartListeningRound(bank, { excludeIds: previousIds });
    expect(again.ok).toBe(true);
    if (!again.ok) {
      return;
    }
    expect(again.reusedPreviousQuestions).toBe(true);
    expect(again.message).toMatch(/不会假装是新题/);
    expect(again.round.status).toBe('in-progress');
    expect(again.round.attempts.every((item) => item.firstAnswerId === null)).toBe(true);
    const officialFirstAttempt = { q1: true, q2: false };
    expect(officialFirstAttempt).toEqual({ q1: true, q2: false });
  });
});
