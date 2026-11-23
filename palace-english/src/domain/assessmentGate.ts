import { DEFAULT_THRESHOLDS, type Thresholds } from '../config/thresholds';
import type { AssessmentRequestContract, AssessmentResult } from '../types/assessment';
import type { UnitManifest } from '../types/course';
import type { ViewMode } from '../types/progress';

export type PassDeniedReason =
  | 'preview-isolated'
  | 'review-isolated'
  | 'assessment-unconfigured'
  | 'quality-retry'
  | 'service-error'
  | 'target-sound-failed'
  | 'score-below-threshold'
  | 'completeness-below-threshold'
  | 'unexpected-result';

export type PassDecision =
  | { ok: true }
  | { ok: false; reason: PassDeniedReason; message: string };

export interface PassContext {
  mode: ViewMode;
  assessmentConfigured: boolean;
  expectedItem?: AssessmentRequestContract;
  thresholds?: Thresholds;
}

/** 请求和结果校验共同使用当前稿件的目标。表达环节评测学员所读的回答。 */
export function getAssessmentTargets(
  manifest: UnitManifest,
  itemId: string,
): AssessmentRequestContract | undefined {
  const word = manifest.words.find(item => item.id === itemId);
  const sentence = manifest.sentences.find(item => item.id === itemId);
  const expression = manifest.expressions.find(item => item.id === itemId);
  if ([word, sentence, expression].filter(Boolean).length !== 1) return undefined;

  const targetIds = word ? [word.targetPhonemeId]
    : sentence ? (sentence.targetPhonemeIds ?? [sentence.targetPhonemeId])
    : expression?.answerTargetPhonemeIds;
  const referenceText = word?.text ?? sentence?.text ?? expression?.referenceAnswer;
  if (!targetIds?.length || !referenceText?.trim()) return undefined;

  const targetPhonemes = [];
  for (const id of new Set(targetIds)) {
    const phoneme = manifest.phonemes.find(item => item.id === id);
    if (!phoneme?.teachingIpa || !phoneme.assessmentIpa) return undefined;
    targetPhonemes.push({ id, teachingIpa: phoneme.teachingIpa, assessmentIpa: phoneme.assessmentIpa });
  }
  const targetWords = word ? [word.text] : sentence
    ? (sentence.targetWords ?? manifest.words.filter(item => sentence.targetWordIds.includes(item.id)).map(item => item.text))
    : (expression?.answerTargetWords ?? []);
  return {
    unitId: manifest.id, itemId,
    targetType: word ? 'word' : sentence ? 'sentence' : 'expression',
    referenceText, targetWords, targetPhonemes, accent: manifest.accent,
  };
}

function passingScore(score: unknown, threshold: number): boolean {
  return typeof score === 'number' && Number.isFinite(score) && score >= threshold && score <= 100;
}

function bareIpa(value: string): string {
  return value.trim().replace(/^\/(.*)\/$/u, '$1');
}

export function decideAssessmentPass(result: AssessmentResult, context: PassContext): PassDecision {
  if (context.mode === 'preview') {
    return { ok: false, reason: 'preview-isolated', message: '体验练习已完成。' };
  }
  if (context.mode === 'review') {
    return { ok: false, reason: 'review-isolated', message: '本次回顾保留原成绩。' };
  }
  if (!context.assessmentConfigured || result?.status === 'unconfigured') {
    return { ok: false, reason: 'assessment-unconfigured', message: result?.status === 'unconfigured'
      ? result.message : '打分功能还没准备好，可以先录音回听。' };
  }
  if (result?.status === 'quality-retry' || result?.status === 'service-error') {
    return { ok: false, reason: result.status, message: result.message };
  }
  const expected = context.expectedItem;
  if (result?.status !== 'ok' || !expected?.targetPhonemes.length ||
      result.unitId !== expected.unitId || result.itemId !== expected.itemId ||
      result.referenceText !== expected.referenceText) {
    return { ok: false, reason: 'unexpected-result', message: '本次结果缺少对应条目或原文，请重新评测。' };
  }
  const thresholds = context.thresholds ?? DEFAULT_THRESHOLDS;
  const passScore = Math.max(DEFAULT_THRESHOLDS.pronunciationPassScore, thresholds.pronunciationPassScore);
  if (!passingScore(result.overallScore, passScore)) {
    return { ok: false, reason: 'score-below-threshold', message: `本次朗读需要有效总分，至少 ${passScore} 分。` };
  }
  for (const target of expected.targetPhonemes) {
    const scores = Array.isArray(result.targetScores)
      ? result.targetScores.filter(entry => typeof entry?.phoneme === 'string' &&
        [bareIpa(target.teachingIpa), bareIpa(target.assessmentIpa)].includes(bareIpa(entry.phoneme)))
      : [];
    if (scores.length !== 1 || !passingScore(scores[0].score, passScore)) {
      return { ok: false, reason: 'target-sound-failed', message: `${target.teachingIpa} 需要有效的独立评分，至少 ${passScore} 分。` };
    }
  }
  const completeness = Math.max(DEFAULT_THRESHOLDS.completenessPassScore, thresholds.completenessPassScore);
  if (expected.targetType === 'expression' && !passingScore(result.completenessScore, completeness)) {
    return { ok: false, reason: 'completeness-below-threshold', message: `本次回答需要有效完整度评分，至少 ${completeness} 分。` };
  }
  return { ok: true };
}

export function isRetryableAssessment(result: AssessmentResult): boolean {
  return result.status === 'quality-retry' || result.status === 'service-error';
}
