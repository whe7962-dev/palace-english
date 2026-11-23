import { describe, expect, it } from 'vitest';
import { decideAssessmentPass, getAssessmentTargets, isRetryableAssessment } from '../assessmentGate';
import { makeManifest, passingAssessment } from './fixtures';
import { unconfiguredAssessmentService } from '../../assessment';
import type { AssessmentOk } from '../../types/assessment';

const manifest = makeManifest();
const expectedItem = getAssessmentTargets(manifest, 'word-see')!;
const formal = { mode: 'formal' as const, assessmentConfigured: true, expectedItem };

describe('评测请求与逐目标音验分', () => {
  it('给词传实际字母对应的音，给句传所选原文的全部目标', () => {
    const sentence = { ...manifest.sentences[0], targetPhonemeIds: ['e-mid', 'i-short'], targetWords: ['red', 'sit'] };
    const request = getAssessmentTargets({ ...manifest, sentences: [sentence] }, sentence.id);
    expect(expectedItem).toMatchObject({ itemId: 'word-see', referenceText: 'see', targetWords: ['see'] });
    expect(request?.targetPhonemes.map(p => p.assessmentIpa)).toEqual(['/ɛ/', '/ɪ/']);
    expect(request?.targetWords).toEqual(['red', 'sit']);
    expect(getAssessmentTargets({ ...manifest, sentences: [{ ...sentence, targetPhonemeIds: ['bogus'] }] }, sentence.id)).toBeUndefined();
  });

  it('未配置、录音质量重试及服务异常都不能写正式成绩', async () => {
    expect(unconfiguredAssessmentService.isConfigured()).toBe(false);
    const result = await unconfiguredAssessmentService.assess({
      ...expectedItem, audioBlob: new Blob(['x'], { type: 'audio/webm' }),
    });
    expect(decideAssessmentPass(result, formal)).toMatchObject({ ok: false, reason: 'assessment-unconfigured' });
    expect(decideAssessmentPass(passingAssessment(), { ...formal, assessmentConfigured: false }).ok).toBe(false);
    const quiet = { status: 'quality-retry', reason: 'too-quiet', message: '请重录' } as const;
    expect(decideAssessmentPass(quiet, formal)).toMatchObject({ ok: false, reason: 'quality-retry' });
    const error = { status: 'service-error', message: '请稍后重试' } as const;
    expect(isRetryableAssessment(error)).toBe(true);
    expect(decideAssessmentPass(error, formal)).toMatchObject({ ok: false, reason: 'service-error' });
  });

  it.each([79.9, NaN, Infinity, -1, 101, '95', undefined])('拒绝未达标或非法分数 %s', score => {
    expect(decideAssessmentPass(passingAssessment({ overallScore: score as number }), formal).ok).toBe(false);
    expect(decideAssessmentPass(passingAssessment({ targetScores: [{ phoneme: '/iː/', score: score as number }] }), formal).ok).toBe(false);
  });

  it('恰好80通过，降低配置不能放行79分', () => {
    const thresholds = { pronunciationPassScore: 75, completenessPassScore: 75, listeningQuestionsPerRound: 5, listeningMinFirstCorrect: 4 };
    expect(decideAssessmentPass(passingAssessment({ overallScore: 80, targetScores: [{ phoneme: '/iː/', score: 80 }] }), formal).ok).toBe(true);
    expect(decideAssessmentPass(passingAssessment({ overallScore: 79 }), { ...formal, thresholds }).ok).toBe(false);
    expect(decideAssessmentPass(passingAssessment({ overallScore: 85 }), { ...formal, thresholds: { ...thresholds, pronunciationPassScore: 90 } }).ok).toBe(false);
  });

  it('多音回答根据参考答验音，接受课程 /e/ 和评测 /ɛ/，逐音缺失、重复、低分或完整度缺失均失败', () => {
    const expression = { ...manifest.expressions[0], questionTargetPhonemeIds: ['ae'], answerTargetPhonemeIds: ['e-mid', 'i-short'] };
    const expected = getAssessmentTargets({ ...manifest, expressions: [expression] }, expression.id)!;
    expect(expected.targetPhonemes.map(t => t.teachingIpa)).toEqual(['/e/', '/ɪ/']);
    const context = { ...formal, expectedItem: expected };
    const grade = passingAssessment({
      itemId: expression.id, referenceText: expression.referenceAnswer,
      targetScores: [{ phoneme: '/ɛ/', score: 81 }, { phoneme: 'ɪ', score: 80 }], completenessScore: 80,
    });
    expect(decideAssessmentPass(grade, context).ok).toBe(true);
    expect(decideAssessmentPass({ ...grade, targetScores: [{ phoneme: '/e/', score: 80 }, grade.targetScores[1]] }, context).ok).toBe(true);
    for (const targetScores of [grade.targetScores.slice(0, 1), [...grade.targetScores, grade.targetScores[0]],
      [grade.targetScores[0], { phoneme: '/ɪ/', score: 79 }], [{ phoneme: '/æ/', score: 99 }]]) {
      expect(decideAssessmentPass({ ...grade, targetScores }, context)).toMatchObject({ ok: false, reason: 'target-sound-failed' });
    }
    for (const completenessScore of [undefined, 79, NaN, Infinity, 101]) {
      expect(decideAssessmentPass({ ...grade, completenessScore }, context)).toMatchObject({ ok: false, reason: 'completeness-below-threshold' });
    }
  });

  it('拒绝旧布尔检查、无目标请求和跨条目、跨原文、跨单元的结果', () => {
    const legacy = { ...passingAssessment(), targetScores: undefined, targetSound: { phoneme: '/iː/', passed: true } };
    expect(decideAssessmentPass(legacy as unknown as AssessmentOk, formal).ok).toBe(false);
    expect(decideAssessmentPass(passingAssessment(), { ...formal, expectedItem: undefined }).ok).toBe(false);
    for (const overrides of [{ itemId: 'word-sheep' }, { referenceText: 'sheep' }, { unitId: 'other' }]) {
      expect(decideAssessmentPass(passingAssessment(overrides), formal)).toMatchObject({ ok: false, reason: 'unexpected-result' });
    }
  });
});
