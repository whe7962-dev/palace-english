import type { LearningProgress, StepId } from '../types/progress';
import { isFormalStepUnlocked } from './learningMachine';

/** 正式自由探索随整个单元通关解锁；体验状态独立。 */
export function isFreeExplorationUnlocked(progress: LearningProgress): boolean {
  return isFormalStepUnlocked(progress, 'free-review');
}

export type LensInteractionMode = 'locked-follow' | 'free-neutral' | 'free-preview';

export interface LensPolicyInput {
  explorationUnlocked: boolean;
  step: StepId;
  /** 当前听辨轮是否正在作答（尚未提交）。 */
  listeningInProgress?: boolean;
  /** 体验模式可移动放大镜做测试，但不等于正式解锁。 */
  experienceMode?: boolean;
}

export function lensInteractionMode(input: LensPolicyInput): LensInteractionMode {
  if (!input.experienceMode && !input.explorationUnlocked) {
    return 'locked-follow';
  }
  if (input.step === 'listening' && input.listeningInProgress) {
    return 'free-neutral';
  }
  return 'free-preview';
}

export function canDragLens(mode: LensInteractionMode): boolean {
  return mode !== 'locked-follow';
}

export function canMoveLensWithKeyboard(mode: LensInteractionMode): boolean {
  return mode !== 'locked-follow';
}

export function canActivateHotspot(mode: LensInteractionMode): boolean {
  return mode === 'free-preview';
}

export function canRevealHotspotPreview(mode: LensInteractionMode): boolean {
  return mode === 'free-preview';
}

export const LENS_LOCKED_HINT = '完成本组听辨、跟读和表达后，就可以自己拖动放大镜了';

export const LENS_NEUTRAL_HINT =
  '答题时可以拖放大镜看庭院，但不会预览单词或音标视频，以免漏题。';
