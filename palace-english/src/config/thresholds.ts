/**
 * 正式听辨每轮五题、首次四题正确。总分、每项目标音和表达完整度均采用至少 80 分的试用门槛。
 */
export interface Thresholds {
  listeningQuestionsPerRound: number;
  listeningMinFirstCorrect: number;
  /** 服务校准可提高阈值；正式模式保留最低门槛。 */
  pronunciationPassScore: number;
  completenessPassScore: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = {
  listeningQuestionsPerRound: 5,
  listeningMinFirstCorrect: 4,
  pronunciationPassScore: 80,
  completenessPassScore: 80,
};
