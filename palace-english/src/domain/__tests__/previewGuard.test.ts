import { describe, expect, it } from 'vitest';
import { openStepView, resumeView } from '../previewGuard';
import { applyFormalAction } from '../learningMachine';
import { formalContext, initial, makeManifest } from './fixtures';

describe('预览与回看导航', () => {
  it('尚未解锁的步骤不能按正式模式进入，但可以打开开发预览', () => {
    const progress = initial();
    const formal = openStepView(progress, 'listening', 'formal');
    expect(formal.ok).toBe(false);

    const preview = openStepView(progress, 'listening', 'preview');
    expect(preview.ok).toBe(true);
    if (preview.ok) {
      expect(preview.view.mode).toBe('preview');
      expect(preview.view.step).toBe('listening');
    }

    const review = openStepView(progress, 'listening', 'review');
    expect(review.ok).toBe(false);
  });

  it('续学时回到正式停留步骤，而不是预览步骤', () => {
    const manifest = makeManifest();
    const ctx = formalContext(manifest);
    const progress = applyFormalAction(initial(), { type: 'CONFIRM_MEET_GROUP' }, ctx).progress;
    const view = resumeView(progress);
    expect(view).toEqual({
      step: 'sound-learning',
      mode: 'formal',
      phonemeIndex: 0,
    });
  });

  it('回看已完成步骤不会把视图当成新的正式通关入口', () => {
    const manifest = makeManifest();
    const ctx = formalContext(manifest);
    const progress = applyFormalAction(initial(), { type: 'CONFIRM_MEET_GROUP' }, ctx).progress;
    const view = openStepView(progress, 'meet-group', 'review');
    expect(view.ok).toBe(true);
    if (view.ok) {
      expect(view.view.mode).toBe('review');
      expect(progress.currentStep).toBe('sound-learning');
    }
  });

  it('明确请求开发预览时，即使该步已是当前正式步骤也保持预览，不改回正式模式', () => {
    const manifest = makeManifest();
    const ctx = formalContext(manifest);
    let progress = applyFormalAction(initial(), { type: 'CONFIRM_MEET_GROUP' }, ctx).progress;
    for (const phoneme of manifest.phonemes) {
      progress = applyFormalAction(progress, { type: 'CONFIRM_SOUND', phonemeId: phoneme.id }, ctx).progress;
    }
    progress = applyFormalAction(progress, { type: 'CONFIRM_GROUP_REVIEW' }, ctx).progress;
    expect(progress.currentStep).toBe('listening');

    const preview = openStepView(progress, 'listening', 'preview');
    expect(preview.ok).toBe(true);
    if (preview.ok) {
      expect(preview.view.mode).toBe('preview');
      expect(preview.view.step).toBe('listening');
    }

    const later = openStepView(progress, 'shadowing', 'preview');
    expect(later.ok).toBe(true);
    if (later.ok) {
      expect(later.view.mode).toBe('preview');
      expect(later.view.step).toBe('shadowing');
    }
  });

  it('回看当前尚未完成的步骤时仍停留在正式学习，避免误把通关入口改成回看', () => {
    const manifest = makeManifest();
    const ctx = formalContext(manifest);
    const progress = applyFormalAction(initial(), { type: 'CONFIRM_MEET_GROUP' }, ctx).progress;
    const view = openStepView(progress, 'sound-learning', 'review');
    expect(view.ok).toBe(true);
    if (view.ok) {
      expect(view.view.mode).toBe('formal');
      expect(view.view.step).toBe('sound-learning');
    }
  });
});
