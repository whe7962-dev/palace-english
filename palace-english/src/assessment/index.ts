import { appConfig } from '../config/appConfig';
import type { AssessmentService } from '../types/assessment';
import { unconfiguredAssessmentService } from './unconfiguredService';

/**
 * 运行时只返回未配置实现。
 * 服务端接口形状见 types/assessment.ts；在选定服务、核对数据保留政策，
 * 并由服务端持有密钥之前，不要在此接入实际上传。
 */
export function getAssessmentService(): AssessmentService {
  if (!appConfig.enableAssessmentUpload || !appConfig.assessmentEndpoint) {
    return unconfiguredAssessmentService;
  }
  // 即便配置被误改，客户端也不在此处发送录音，以免在政策核对前上传。
  return unconfiguredAssessmentService;
}

export { unconfiguredAssessmentService, UNCONFIGURED_MESSAGE } from './unconfiguredService';
