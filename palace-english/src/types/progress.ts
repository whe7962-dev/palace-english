import type { AssessmentOk } from './assessment';

export const STEP_IDS = [
  'meet-group',
  'sound-learning',
  'group-review',
  'listening',
  'shadowing',
  'expression',
  'free-review',
] as const;

export type StepId = (typeof STEP_IDS)[number];

/** 顶部六步进度条对应的正式学习步骤（不含开放回顾）。 */
export const FORMAL_STEPS: StepId[] = [
  'meet-group',
  'sound-learning',
  'group-review',
  'listening',
  'shadowing',
  'expression',
];

export const STEP_LABELS: Record<StepId, string> = {
  'meet-group': '认识本组',
  'sound-learning': '逐音学习',
  'group-review': '整组回顾',
  listening: '听辨',
  shadowing: '录音跟读',
  expression: '简单表达',
  'free-review': '自由回顾',
};

/** formal：计入通关；review：回看已学，不重置；preview：只看后续界面，不写正式记录。 */
export type ViewMode = 'formal' | 'review' | 'preview';

export interface ListeningRoundSnapshot {
  questionIds: string[];
  answers?: { questionId: string; first: string; last: string }[];
  firstCorrectCount: number;
  passed: boolean;
  completedAt: string;
}

export interface AssessedItems {
  passedItemIds: string[];
  /** 已通过条目的评分依据，续学时与当前原文和目标音再次核对。 */
  results: Record<string, AssessmentOk>;
}

export interface LearningProgress {
  version: 2;
  unitId: string;
  /** 当前正式学习停留的步骤（不是正在回看/预览的步骤）。 */
  currentStep: StepId;
  currentPhonemeIndex: number;
  confirmedPhonemeIds: string[];
  completedSteps: StepId[];
  listening: {
    passed: boolean;
    lastFormalRound?: ListeningRoundSnapshot;
    /** 已经在正式轮次中用过的题目，换题时尽量避开。 */
    usedQuestionIds: string[];
  };
  shadowing: AssessedItems;
  expression: AssessedItems;
  updatedAt: string;
}

export interface ViewState {
  step: StepId;
  mode: ViewMode;
  phonemeIndex: number;
}
