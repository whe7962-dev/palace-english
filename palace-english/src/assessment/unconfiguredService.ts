import type { AssessmentInput, AssessmentResult, AssessmentService } from '../types/assessment';

export const UNCONFIGURED_MESSAGE =
  '打分功能还没准备好。现在不会给分数，这次录音也不能用来过关。';

export const unconfiguredAssessmentService: AssessmentService = {
  id: 'unconfigured',
  isConfigured() {
    return false;
  },
  async assess(_input: AssessmentInput): Promise<AssessmentResult> {
    return {
      status: 'unconfigured',
      message: UNCONFIGURED_MESSAGE,
    };
  },
};
