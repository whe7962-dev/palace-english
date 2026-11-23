import type { Thresholds } from '../config/thresholds';
import { DEFAULT_THRESHOLDS } from '../config/thresholds';
import { isMediaReady, type UnitManifest } from '../types/course';
import type { AssessmentResult } from '../types/assessment';
import type {
  LearningProgress,
  ListeningRoundSnapshot,
  StepId,
  ViewMode,
} from '../types/progress';
import { FORMAL_STEPS } from '../types/progress';
import { decideAssessmentPass, getAssessmentTargets, type PassDeniedReason } from './assessmentGate';
import type { MediaReadiness } from './mediaReadiness';

export function createInitialProgress(unitId: string, now = new Date()): LearningProgress {
  return {
    version: 2,
    unitId,
    currentStep: 'meet-group',
    currentPhonemeIndex: 0,
    confirmedPhonemeIds: [],
    completedSteps: [],
    listening: {
      passed: false,
      usedQuestionIds: [],
    },
    shadowing: {
      passedItemIds: [],
      results: {},
    },
    expression: {
      passedItemIds: [],
      results: {},
    },
    updatedAt: now.toISOString(),
  };
}

export function isStepCompleted(progress: LearningProgress, step: StepId): boolean {
  return progress.completedSteps.includes(step);
}

export function previousFormalStep(step: StepId): StepId | null {
  const index = FORMAL_STEPS.indexOf(step);
  if (index <= 0) {
    return index === 0 ? null : FORMAL_STEPS[FORMAL_STEPS.length - 1];
  }
  return FORMAL_STEPS[index - 1];
}

/** 是否已完成进入该正式步骤所需的前序步骤。 */
export function isFormalStepUnlocked(progress: LearningProgress, step: StepId): boolean {
  if (step === 'free-review') {
    return FORMAL_STEPS.every((item) => isStepCompleted(progress, item));
  }
  return FORMAL_STEPS.slice(0, FORMAL_STEPS.indexOf(step)).every(item => isStepCompleted(progress, item));
}

export function requiredShadowingItemIds(manifest: UnitManifest): string[] {
  return [...manifest.words.map((w) => w.id), ...manifest.sentences.map((s) => s.id)];
}

export function requiredExpressionItemIds(manifest: UnitManifest): string[] {
  return manifest.expressions.map((item) => item.id);
}

export function allRequiredPassed(requiredIds: string[], passedIds: string[]): boolean {
  return requiredIds.length > 0 && requiredIds.every((id) => passedIds.includes(id));
}

export function isValidListeningSnapshot(
  snapshot: ListeningRoundSnapshot | undefined,
  manifest: UnitManifest,
): snapshot is ListeningRoundSnapshot {
  if (!snapshot || !Array.isArray(snapshot.questionIds)) return false;
  const size = DEFAULT_THRESHOLDS.listeningQuestionsPerRound;
  if (snapshot.questionIds.length !== size || new Set(snapshot.questionIds).size !== size ||
      !Number.isInteger(snapshot.firstCorrectCount) || snapshot.firstCorrectCount < 0 ||
      snapshot.firstCorrectCount > size || typeof snapshot.completedAt !== 'string' ||
      !Number.isFinite(Date.parse(snapshot.completedAt)) ||
      snapshot.passed !== (snapshot.firstCorrectCount >= DEFAULT_THRESHOLDS.listeningMinFirstCorrect)) return false;
  const answers = snapshot.answers;
  if (answers !== undefined) {
    if (!Array.isArray(answers) || answers.length !== size) return false;
    let correct = 0;
    for (const [i, answer] of answers.entries()) {
      const question = manifest.listeningQuestions.find(q => q.id === snapshot.questionIds[i]);
      if (!question || answer?.questionId !== question.id ||
          ![answer.first, answer.last].every(id => question.options.some(option => option.id === id))) return false;
      if (answer.first === question.correctOptionId) correct++;
    }
    if (correct !== snapshot.firstCorrectCount) return false;
  }
  return snapshot.questionIds.every(id => {
    const matches = manifest.listeningQuestions.filter(question => question.id === id);
    if (matches.length !== 1) return false;
    const [question] = matches;
    const optionIds = new Set(question.options.map(option => option.id));
    return question.official && isMediaReady(question.audio) &&
      manifest.phonemes.some(phoneme => phoneme.id === question.targetPhonemeId) &&
      optionIds.size >= 2 && optionIds.size === question.options.length && optionIds.has(question.correctOptionId);
  });
}

export type FormalAction =
  | { type: 'CONFIRM_MEET_GROUP' }
  | { type: 'CONFIRM_SOUND'; phonemeId: string }
  | { type: 'CONFIRM_GROUP_REVIEW' }
  | {
      type: 'COMPLETE_LISTENING_ROUND';
      snapshot: ListeningRoundSnapshot;
      materialsReady: boolean;
    }
  | {
      type: 'RECORD_SHADOWING_RESULT';
      itemId: string;
      result: AssessmentResult;
    }
  | {
      type: 'RECORD_EXPRESSION_RESULT';
      itemId: string;
      result: AssessmentResult;
    };

export type FormalRejectReason =
  | PassDeniedReason
  | 'wrong-step'
  | 'locked-step'
  | 'unknown-phoneme'
  | 'out-of-order-phoneme'
  | 'invalid-listening-round'
  | 'materials-pending'
  | 'items-incomplete'
  | 'unknown-item';

export type FormalApplyResult =
  | { applied: true; progress: LearningProgress; message?: string }
  | {
      applied: false;
      progress: LearningProgress;
      reason: FormalRejectReason;
      message: string;
    };

export interface FormalContext {
  manifest: UnitManifest;
  mode: ViewMode;
  assessmentConfigured: boolean;
  mediaReadiness: MediaReadiness;
  thresholds?: Thresholds;
  now?: Date;
}

function touch(progress: LearningProgress, now: Date): LearningProgress {
  return { ...progress, updatedAt: now.toISOString() };
}

function completeStep(progress: LearningProgress, step: StepId, next: StepId, now: Date): LearningProgress {
  const completedSteps = isStepCompleted(progress, step)
    ? progress.completedSteps
    : [...progress.completedSteps, step];
  return touch(
    {
      ...progress,
      completedSteps,
      currentStep: next,
    },
    now,
  );
}

export function applyFormalAction(
  progress: LearningProgress,
  action: FormalAction,
  context: FormalContext,
): FormalApplyResult {
  const now = context.now ?? new Date();
  if (context.mode === 'preview') {
    return {
      applied: false,
      progress,
      reason: 'preview-isolated',
      message: '先体验，不计成绩。',
    };
  }
  if (context.mode === 'review') {
    return {
      applied: false,
      progress,
      reason: 'review-isolated',
      message: '再看一遍，不会取消已经学会的进度。',
    };
  }

  if (progress.unitId !== context.manifest.id || !isFormalStepUnlocked(progress, progress.currentStep)) {
    return reject(progress, 'locked-step', '请从本课程已完成的步骤继续。');
  }

  switch (action.type) {
    case 'CONFIRM_MEET_GROUP':
      if (progress.currentStep !== 'meet-group' && !isStepCompleted(progress, 'meet-group')) {
        return reject(progress, 'locked-step', '请先从认识本组开始。');
      }
      if (progress.currentStep !== 'meet-group' && isStepCompleted(progress, 'meet-group')) {
        return reject(progress, 'wrong-step', '认识本组已完成，回看不会改写进度。');
      }
      return {
        applied: true,
        progress: completeStep(progress, 'meet-group', 'sound-learning', now),
      };

    case 'CONFIRM_SOUND': {
      if (!isFormalStepUnlocked(progress, 'sound-learning') && progress.currentStep !== 'sound-learning') {
        return reject(progress, 'locked-step', '请先完成认识本组。');
      }
      if (progress.currentStep !== 'sound-learning') {
        return reject(progress, 'wrong-step', '当前不在逐音学习步骤，确认不会改写进度。');
      }
      const phonemes = [...context.manifest.phonemes].sort((a, b) => a.order - b.order);
      const index = phonemes.findIndex((p) => p.id === action.phonemeId);
      if (index < 0) {
        return reject(progress, 'unknown-phoneme', '未知音标，未改写进度。');
      }
      if (index !== progress.currentPhonemeIndex) {
        return reject(progress, 'out-of-order-phoneme', '请按顺序完成本音练习后再进入下一个音。');
      }
      const confirmedPhonemeIds = progress.confirmedPhonemeIds.includes(action.phonemeId)
        ? progress.confirmedPhonemeIds
        : [...progress.confirmedPhonemeIds, action.phonemeId];
      const isLast = index === phonemes.length - 1;
      let next: LearningProgress = {
        ...progress,
        confirmedPhonemeIds,
        currentPhonemeIndex: isLast ? index : index + 1,
      };
      if (isLast) {
        next = completeStep(next, 'sound-learning', 'group-review', now);
      } else {
        next = touch(next, now);
      }
      return { applied: true, progress: next };
    }

    case 'CONFIRM_GROUP_REVIEW':
      if (progress.currentStep !== 'group-review') {
        return reject(
          progress,
          isFormalStepUnlocked(progress, 'group-review') ? 'wrong-step' : 'locked-step',
          '请先完成逐音学习，再确认整组回顾。',
        );
      }
      return {
        applied: true,
        progress: completeStep(progress, 'group-review', 'listening', now),
      };

    case 'COMPLETE_LISTENING_ROUND': {
      if (progress.currentStep !== 'listening') {
        return reject(
          progress,
          isFormalStepUnlocked(progress, 'listening') ? 'wrong-step' : 'locked-step',
          '现在还不能把听辨成绩记下来。',
        );
      }
      if (!action.materialsReady) {
        return reject(
          progress,
          'materials-pending',
          '声音还没准备好，这一轮不能算过关。',
        );
      }
      if (!isValidListeningSnapshot(action.snapshot, context.manifest)) {
        return reject(progress, 'invalid-listening-round', '本轮需要五道不同的正式听辨题及有效的首次作答成绩。');
      }
      const usedQuestionIds = unique([
        ...progress.listening.usedQuestionIds,
        ...action.snapshot.questionIds,
      ]);
      if (!action.snapshot.passed) {
        return {
          applied: true,
          progress: touch(
            {
              ...progress,
              listening: {
                ...progress.listening,
                lastFormalRound: action.snapshot,
                usedQuestionIds,
              },
            },
            now,
          ),
          message: '这一轮还没过关。记录已经保存，可以先复习，再换题重测。',
        };
      }
      return {
        applied: true,
        progress: completeStep(
          {
            ...progress,
            listening: {
              passed: true,
              lastFormalRound: action.snapshot,
              usedQuestionIds,
            },
          },
          'listening',
          'shadowing',
          now,
        ),
      };
    }

    case 'RECORD_SHADOWING_RESULT': {
      if (progress.currentStep !== 'shadowing') {
        return reject(
          progress,
          isFormalStepUnlocked(progress, 'shadowing') ? 'wrong-step' : 'locked-step',
          '现在还不能记下跟读成绩。',
        );
      }
      const known = requiredShadowingItemIds(context.manifest);
      const word = context.manifest.words.find(item => item.id === action.itemId);
      const sentence = context.manifest.sentences.find(item => item.id === action.itemId);
      if (!word && !sentence) return reject(progress, 'unknown-item', '未知跟读条目。');
      const ready = word
        ? word.official && word.audios.some(isMediaReady)
        : sentence?.official && isMediaReady(sentence.audio);
      if (!ready) return reject(progress, 'materials-pending', '本条跟读还需确认正式原文和示范录音。');
      const decision = decideAssessmentPass(action.result, {
        mode: 'formal',
        assessmentConfigured: context.assessmentConfigured,
        expectedItem: getAssessmentTargets(context.manifest, action.itemId),
        thresholds: context.thresholds,
      });
      if (!decision.ok) {
        return { applied: false, progress, reason: decision.reason, message: decision.message };
      }
      if (action.result.status !== 'ok') return reject(progress, 'unexpected-result', '缺少正式评测结果。');
      const passedItemIds = unique([...progress.shadowing.passedItemIds, action.itemId]);
      let next: LearningProgress = {
        ...progress,
        shadowing: { passedItemIds, results: { ...progress.shadowing.results, [action.itemId]: action.result } },
      };
      if (allRequiredPassed(known, passedItemIds)) {
        next = completeStep(next, 'shadowing', 'expression', now);
      } else {
        next = touch(next, now);
      }
      return { applied: true, progress: next };
    }

    case 'RECORD_EXPRESSION_RESULT': {
      if (progress.currentStep !== 'expression') {
        return reject(
          progress,
          isFormalStepUnlocked(progress, 'expression') ? 'wrong-step' : 'locked-step',
          '现在还不能记下表达成绩。',
        );
      }
      const known = requiredExpressionItemIds(context.manifest);
      const prompt = context.manifest.expressions.find(item => item.id === action.itemId);
      if (!prompt) return reject(progress, 'unknown-item', '未知表达条目。');
      if (!prompt.official || !isMediaReady(prompt.questionAudio) || !isMediaReady(prompt.answerAudio)) {
        return reject(progress, 'materials-pending', '本组问答还需确认正式原文和两条示范录音。');
      }
      const decision = decideAssessmentPass(action.result, {
        mode: 'formal',
        assessmentConfigured: context.assessmentConfigured,
        expectedItem: getAssessmentTargets(context.manifest, action.itemId),
        thresholds: context.thresholds,
      });
      if (!decision.ok) {
        return { applied: false, progress, reason: decision.reason, message: decision.message };
      }
      if (action.result.status !== 'ok') return reject(progress, 'unexpected-result', '缺少正式评测结果。');
      const passedItemIds = unique([...progress.expression.passedItemIds, action.itemId]);
      let next: LearningProgress = {
        ...progress,
        expression: { passedItemIds, results: { ...progress.expression.results, [action.itemId]: action.result } },
      };
      if (allRequiredPassed(known, passedItemIds)) {
        next = completeStep(next, 'expression', 'free-review', now);
        if (!next.completedSteps.includes('free-review')) {
          next = {
            ...next,
            completedSteps: [...next.completedSteps, 'free-review'],
          };
        }
      } else {
        next = touch(next, now);
      }
      return { applied: true, progress: next };
    }

    default:
      return reject(progress, 'wrong-step', '未知操作。');
  }
}

function reject(
  progress: LearningProgress,
  reason: FormalRejectReason,
  message: string,
): FormalApplyResult {
  return { applied: false, progress, reason, message };
}

function unique(ids: string[]): string[] {
  return [...new Set(ids)];
}

export function nextPhonemeActionLabel(
  phonemeIndex: number,
  phonemeCount: number,
): '下一个音' | '进入整组回顾' {
  return phonemeIndex >= phonemeCount - 1 ? '进入整组回顾' : '下一个音';
}
