/** 自有服务端与浏览器之间的评测约定。 */
export type AssessmentStatus = 'ok' | 'unconfigured' | 'quality-retry' | 'service-error';
export type AssessmentTargetType = 'word' | 'sentence' | 'expression';

export interface AssessmentTarget {
  id: string;
  teachingIpa: string;
  assessmentIpa: string;
}

export interface AssessmentRequestContract {
  unitId: string;
  itemId: string;
  targetType: AssessmentTargetType;
  referenceText: string;
  targetPhonemes: AssessmentTarget[];
  targetWords: string[];
  accent: 'american';
  audioMimeType?: string;
}

export interface AssessmentOk {
  status: 'ok';
  /** 由适配器绑定到本次实际提交的课程、条目及原文。 */
  unitId: string;
  itemId: string;
  referenceText: string;
  overallScore: number;
  completenessScore?: number;
  /** 适配器按请求的目标音返回百分制分数。 */
  targetScores: Array<{ phoneme: string; score: number }>;
  suggestions: string[];
}

export interface AssessmentUnconfigured {
  status: 'unconfigured';
  message: string;
}

export interface AssessmentQualityRetry {
  status: 'quality-retry';
  reason: 'too-quiet' | 'too-short' | 'clipping' | 'noisy' | 'low-confidence';
  message: string;
}

export interface AssessmentServiceError {
  status: 'service-error';
  message: string;
}

export type AssessmentResult =
  | AssessmentOk
  | AssessmentUnconfigured
  | AssessmentQualityRetry
  | AssessmentServiceError;

export interface AssessmentInput extends AssessmentRequestContract {
  audioBlob: Blob;
}

export interface AssessmentService {
  readonly id: string;
  isConfigured(): boolean;
  assess(input: AssessmentInput): Promise<AssessmentResult>;
}
