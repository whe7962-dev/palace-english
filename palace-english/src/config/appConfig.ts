import { DEFAULT_THRESHOLDS, type Thresholds } from './thresholds';

export interface AppConfig {
  thresholds: Thresholds;
  /**
   * 预留的服务端评测地址。空字符串表示未配置。
   * 即使将来填写，也不应在前端存放密钥。
   */
  assessmentEndpoint: string;
  /** 硬默认关闭。在未完成服务政策核对与用户同意前不得打开上传。 */
  enableAssessmentUpload: boolean;
}

export const appConfig: AppConfig = {
  thresholds: DEFAULT_THRESHOLDS,
  assessmentEndpoint: '',
  enableAssessmentUpload: false,
};
