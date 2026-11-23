import type { StepId, ViewMode, ViewState, LearningProgress } from '../types/progress';
import { isFormalStepUnlocked, isStepCompleted } from './learningMachine';

export type ViewRequestResult =
  | { ok: true; view: ViewState }
  | { ok: false; message: string };

/**
 * 回看已完成步骤使用 review；尚未解锁的后续步骤只能以 preview 查看。
 * 两种模式都不得改写正式进度，由 applyFormalAction 再次拦截。
 */
export function openStepView(
  progress: LearningProgress,
  step: StepId,
  requestedMode: ViewMode,
  phonemeIndex = progress.currentPhonemeIndex,
): ViewRequestResult {
  if (requestedMode === 'review') {
    if (!isStepCompleted(progress, step) && step !== progress.currentStep) {
      return {
        ok: false,
        message: '这一步还没学完，现在不能回看。',
      };
    }
    return {
      ok: true,
      view: {
        step,
        mode: step === progress.currentStep && !isStepCompleted(progress, step) ? 'formal' : 'review',
        phonemeIndex,
      },
    };
  }

  if (requestedMode === 'preview') {
    // 明确请求预览时始终进入 preview，即使该步已是当前正式步骤。
    // 否则「开发预览」在素材未就绪的当前步会被改回 formal，按钮看起来像没反应。
    return {
      ok: true,
      view: { step, mode: 'preview', phonemeIndex },
    };
  }

  // formal
  if (!isFormalStepUnlocked(progress, step)) {
    return {
      ok: false,
      message: '这一步还不能正式练习。可以先看看，不计成绩。',
    };
  }
  return {
    ok: true,
    view: { step, mode: 'formal', phonemeIndex },
  };
}

export function resumeView(progress: LearningProgress): ViewState {
  return {
    step: progress.currentStep,
    mode: 'formal',
    phonemeIndex: progress.currentPhonemeIndex,
  };
}
