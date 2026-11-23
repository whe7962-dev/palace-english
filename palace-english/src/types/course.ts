/** 媒体就绪状态：pending 表示文件尚未提供，ready 表示路径已配置且应可播放。 */
export type MediaStatus = 'pending' | 'ready';

export type MediaKind = 'video' | 'audio' | 'image';

export type Accent = 'american';

export interface MediaRef {
  id: string;
  kind: MediaKind;
  status: MediaStatus;
  /** 站点内路径（如 /media/...）或完整 URL。pending 时可先写预计路径。 */
  src?: string;
  speakerId?: string;
  accent?: Accent;
  source?: string;
  license?: string;
  licenseUrl?: string;
  attribution?: string;
  attributionUrl?: string;
  changes?: string;
  transcript?: string;
}

export interface CourtyardPosition {
  /** 0–100，相对庭院图宽度 */
  x: number;
  /** 0–100，相对庭院图高度 */
  y: number;
}

export interface Phoneme {
  id: string;
  /** 课堂上展示的音标，如 /e/。不得擅自改成另一种教材写法。 */
  teachingIpa: string;
  /**
   * 评测或对照用的音标。美式资料常把教学符号 /e/ 写作 /ɛ/。
   * 显示层只用 teachingIpa；评测层可读取本字段。
   */
  assessmentIpa: string;
  order: number;
  courtyardPosition: CourtyardPosition;
  mouthNote: string;
  tongueNote: string;
  demoVideo: MediaRef;
  mouthImage?: MediaRef;
  sourceSymbol?: string;
  videoReferencePointsZh?: string;
}

export interface ExampleWord {
  id: string;
  text: string;
  meaningZh: string;
  ipa: string;
  targetPhonemeId: string;
  targetLetters: string;
  /** false 表示仅用于界面演示，非正式课程定稿内容。 */
  official: boolean;
  audios: MediaRef[];
}

export interface ExampleSentence {
  id: string;
  text: string;
  meaningZh: string;
  targetPhonemeId: string;
  targetWordIds: string[];
  targetPhonemeIds?: string[];
  targetWords?: string[];
  preteachZh?: string;
  official: boolean;
  audio: MediaRef;
}

export interface ListeningOption {
  id: string;
  text: string;
  ipa?: string;
}

export interface ListeningQuestion {
  id: string;
  instruction: string;
  targetPhonemeId: string;
  official: boolean;
  /** 未标注题池的历史题目仍可通过旧调用入口组卷。 */
  pool?: 'practice' | 'retest';
  speakerId?: string;
  wordId?: string;
  audio: MediaRef;
  options: ListeningOption[];
  correctOptionId: string;
}

export interface ExpressionPrompt {
  id: string;
  questionText: string;
  questionMeaningZh: string;
  referenceAnswer: string;
  referenceMeaningZh: string;
  official: boolean;
  questionTargetPhonemeIds?: string[];
  questionTargetWords?: string[];
  answerTargetPhonemeIds?: string[];
  answerTargetWords?: string[];
  preteachZh?: string;
  questionAudio: MediaRef;
  answerAudio: MediaRef;
}

export interface UnitManifest {
  id: string;
  title: string;
  groupName: string;
  storyTheme: string;
  accent: Accent;
  phonemes: Phoneme[];
  words: ExampleWord[];
  sentences: ExampleSentence[];
  listeningQuestions: ListeningQuestion[];
  expressions: ExpressionPrompt[];
  background: MediaRef;
}

export function isMediaReady(media: MediaRef | undefined): media is MediaRef & { src: string } {
  return Boolean(media && media.status === 'ready' && media.src);
}

export function allMediaReady(items: Array<MediaRef | undefined>): boolean {
  return items.every((item) => isMediaReady(item));
}
