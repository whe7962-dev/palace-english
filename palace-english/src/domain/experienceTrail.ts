import { STEP_LABELS, type StepId, type ViewState } from '../types/progress';
import type { MediaReadiness } from './mediaReadiness';

/** 体验路径包含全部学习步骤，最后停在回顾页作为体验终点。 */
export const EXPERIENCE_STEPS: StepId[] = [
  'meet-group',
  'sound-learning',
  'group-review',
  'listening',
  'shadowing',
  'expression',
  'free-review',
];

export interface ExperienceCursor {
  step: StepId;
  phonemeIndex: number;
}

const STEP_FORWARD_NAMES: Record<StepId, string> = {
  'meet-group': '认识本组',
  'sound-learning': '逐音学习',
  'group-review': '整组回顾',
  listening: '听辨练习',
  shadowing: '录音跟读',
  expression: '简单表达',
  'free-review': '看看回顾怎么玩',
};

export function experienceStepName(step: StepId): string {
  return STEP_FORWARD_NAMES[step] ?? STEP_LABELS[step];
}

export function nextExperienceCursor(
  cursor: ExperienceCursor,
  phonemeCount: number,
): ExperienceCursor | 'complete' {
  const safeCount = Math.max(1, phonemeCount);
  if (cursor.step === 'sound-learning') {
    if (cursor.phonemeIndex < safeCount - 1) {
      return { step: 'sound-learning', phonemeIndex: cursor.phonemeIndex + 1 };
    }
    return { step: 'group-review', phonemeIndex: safeCount - 1 };
  }
  const index = EXPERIENCE_STEPS.indexOf(cursor.step);
  if (index < 0 || index >= EXPERIENCE_STEPS.length - 1) {
    return 'complete';
  }
  const step = EXPERIENCE_STEPS[index + 1];
  return {
    step,
    phonemeIndex: step === 'sound-learning' ? 0 : cursor.phonemeIndex,
  };
}

export function prevExperienceCursor(
  cursor: ExperienceCursor,
  phonemeCount: number,
): ExperienceCursor | 'start' {
  const safeCount = Math.max(1, phonemeCount);
  if (cursor.step === 'sound-learning') {
    if (cursor.phonemeIndex > 0) {
      return { step: 'sound-learning', phonemeIndex: cursor.phonemeIndex - 1 };
    }
    return { step: 'meet-group', phonemeIndex: 0 };
  }
  const index = EXPERIENCE_STEPS.indexOf(cursor.step);
  if (index <= 0) {
    return 'start';
  }
  const step = EXPERIENCE_STEPS[index - 1];
  return {
    step,
    phonemeIndex: step === 'sound-learning' ? safeCount - 1 : cursor.phonemeIndex,
  };
}

export function nextExperienceActionLabel(cursor: ExperienceCursor, phonemeCount: number): string {
  if (cursor.step === 'free-review') {
    return '体验完成';
  }
  if (cursor.step === 'sound-learning' && cursor.phonemeIndex < Math.max(1, phonemeCount) - 1) {
    return '下一步：下一个音';
  }
  const next = nextExperienceCursor(cursor, phonemeCount);
  if (next === 'complete') {
    return '体验完成';
  }
  return `下一步：${experienceStepName(next.step)}`;
}

/** 正式学习被挡住时，体验入口指向“下一关”，而不是再看当前关。 */
export function experienceEntryCursor(
  formalStep: StepId,
  phonemeCount: number,
  phonemeIndex = 0,
): ExperienceCursor | 'complete' {
  return nextExperienceCursor({ step: formalStep, phonemeIndex }, phonemeCount);
}

export function experienceEntryLabel(
  formalStep: StepId,
  phonemeCount: number,
  phonemeIndex = 0,
): string {
  const target = experienceEntryCursor(formalStep, phonemeCount, phonemeIndex);
  if (target === 'complete') {
    return '体验完成';
  }
  return `下一步：${experienceStepName(target.step)}`;
}

export function isFormalAdvanceBlocked(input: {
  step: StepId;
  mediaReadiness: MediaReadiness;
  assessmentConfigured: boolean;
  lastListeningFailed?: boolean;
}): boolean {
  switch (input.step) {
    case 'listening':
      return !input.mediaReadiness.listening || input.lastListeningFailed === true;
    case 'shadowing':
      return !input.mediaReadiness.shadowing || !input.assessmentConfigured;
    case 'expression':
      return !input.mediaReadiness.expression || !input.assessmentConfigured;
    default:
      return false;
  }
}

export function cursorFromView(view: Pick<ViewState, 'step' | 'phonemeIndex'>): ExperienceCursor {
  return { step: view.step, phonemeIndex: view.phonemeIndex };
}

export const EXPERIENCE_NOTE = '先体验，不计成绩。';
export const EXPERIENCE_COMPLETE_TITLE = '体验完成';
export const EXPERIENCE_COMPLETE_NOTE = '先体验，不计成绩。这不是正式过关。';
export const EXPERIENCE_RESTART_LABEL = '从头体验';
export const EXPERIENCE_EXIT_LABEL = '回到正在学的地方';
export const EXPERIENCE_PREV_LABEL = '返回上一步';
