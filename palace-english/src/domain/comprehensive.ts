import type { LearningProgress, ViewMode } from '../types/progress';
import type { UnitManifest } from '../types/course';
import { isMediaReady } from '../types/course';
import { decideAssessmentPass, getAssessmentTargets } from './assessmentGate';
import { isFormalStepUnlocked, isValidListeningSnapshot } from './learningMachine';
import { evaluateMediaReadiness } from './mediaReadiness';

export const FIRST_MODES = ['guided-reading', 'symbol-dictation', 'sound-contrast'] as const;
export const LATER_MODES = ['speaker-transfer', 'sound-method', 'word-reading'] as const;
export type LaterMode = typeof LATER_MODES[number];
export type ComprehensiveMode = typeof FIRST_MODES[number] | LaterMode;
export const COMPREHENSIVE_MODES: readonly ComprehensiveMode[] = [...FIRST_MODES, ...LATER_MODES];

export const MODE_LABELS: Record<ComprehensiveMode, string> = {
  'guided-reading': '按类提示朗读', 'symbol-dictation': '听音写音标', 'sound-contrast': '听辨易混音',
  'speaker-transfer': '换说话人听选', 'sound-method': '选择类别与发音方法', 'word-reading': '已学词朗读与指认',
};

type AnswerInput = 'choice' | 'handwriting';
type PromptKind = 'category' | 'articulation' | 'target' | 'confusable';
interface Prompt { id: string; accepted: readonly string[]; kind?: PromptKind; }
interface SpeakerClip { id: string; soundId: string; speakerId: string; sha256: string; }
export interface ComprehensiveExercise {
  id: string;
  ready: boolean;
  /** 实际使用的示范或试题录音。需要先听的玩法须有此项。 */
  audioId?: string;
  /** 换人关的基准声音与待听声音，均来自已核对的真人素材。 */
  speakerPair?: readonly [SpeakerClip, SpeakerClip];
  word?: { id: string; text: string; hasConfusableTask?: boolean };
  /** 对应朗读提示/已学词中需要独立评分的课程音标 ID。 */
  targetIds?: readonly string[];
  prompts?: readonly Prompt[];
}

export interface ComprehensiveConfig {
  /** 正式题目、别名或判分标准更新时递增本课程版本。 */
  catalogVersion: string;
  soundIds: readonly string[];
  laterOrder?: readonly LaterMode[];
  categoryExemptIds?: readonly string[];
  learnedWordIds?: readonly string[];
  exercises?: Partial<Record<ComprehensiveMode, Readonly<Record<string, ComprehensiveExercise>>>>;
  /** 针对每个音配置的题组正确率门槛。未配置的输入途径只供练习。 */
  standards?: Partial<Record<ComprehensiveMode, Partial<Record<AnswerInput, number>>>>;
  /** 只有可信评测实现准备好时，才可提交新的正式发音成绩。 */
  assessmentConfigured?: boolean;
}
export interface ComprehensiveEvidence {
  /** 故障、无声、识别不确定均应提交 retry，保留原位置。 */
  status: 'ok' | 'retry';
  heardAudioId?: string;
  /** 此声音可在先前的示范中听过。 */
  referenceHeardAudioId?: string;
  pronunciation?: { recordingId: string; exerciseId: string; referenceText?: string; scores: Record<string, number> };
  /** handwriting 的值来自已验证的识别结果；不确定时使用 retry。 */
  response?: { input: AnswerInput; answers: Record<string, string> };
}
export interface ComprehensiveAttempt {
  mode: ComprehensiveMode;
  soundId: string;
  exerciseId: string;
  run: number;
  evidence: ComprehensiveEvidence;
}
export interface ModeProgress { run: number; passed: ComprehensiveAttempt[]; }
export interface ComprehensiveProgress {
  version: 1;
  catalogVersion: string;
  revision: number;
  modes: Partial<Record<ComprehensiveMode, ModeProgress>>;
}
export function newComprehensiveProgress(config: ComprehensiveConfig): ComprehensiveProgress {
  return { version: 1, catalogVersion: config.catalogVersion, revision: 0, modes: {} };
}

/** 目录里的音只有在本组各环节都有正式达标证据后才计入跨组覆盖。 */
export function passedUnitSoundIds(manifest: UnitManifest, progress: LearningProgress): string[] {
  const ids = manifest.phonemes.map(p => p.id);
  const scores = [
    ...manifest.words.map(w => ({ item: w, progress: progress.shadowing })),
    ...manifest.sentences.map(s => ({ item: s, progress: progress.shadowing })),
    ...manifest.expressions.map(e => ({ item: e, progress: progress.expression })),
  ];
  const ready = evaluateMediaReadiness(manifest);
  const round = progress.listening.lastFormalRound;
  if (manifest.id !== progress.unitId || progress.version !== 2 || !ids.length ||
      !isFormalStepUnlocked(progress, 'free-review') || !progress.listening.passed || !round?.passed ||
      !isValidListeningSnapshot(round, manifest) || new Set(ids).size !== ids.length ||
      !manifest.phonemes.every(p => isMediaReady(p.demoVideo) && progress.confirmedPhonemeIds.includes(p.id)) ||
      !manifest.words.length || !manifest.sentences.length || !manifest.expressions.length ||
      !ready.listening || !ready.shadowing || !ready.expression) return [];
  const assessedSoundIds = new Set<string>();
  const verified = scores.every(({ item, progress: stage }) => {
    const result = stage.results[item.id];
    const expectedItem = getAssessmentTargets(manifest, item.id);
    if (!item.official || !stage.passedItemIds.includes(item.id) || !result || !expectedItem) return false;
    const passed = decideAssessmentPass(result, {
      mode: 'formal', assessmentConfigured: true, expectedItem,
    }).ok;
    if (passed) expectedItem.targetPhonemes.forEach(target => assessedSoundIds.add(target.id));
    return passed;
  });
  return verified && ids.every(id => assessedSoundIds.has(id)) ? ids : [];
}

function validNumbers(value: unknown, minimum: number, maximum = Infinity): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum;
}
function laterOrderApproved(order: readonly LaterMode[] | undefined): order is readonly LaterMode[] {
  return !!order && order.length === LATER_MODES.length && LATER_MODES.every(m => order.includes(m));
}
function needsPronunciation(mode: ComprehensiveMode) {
  return mode === 'guided-reading' || mode === 'word-reading';
}
function needsAudio(mode: ComprehensiveMode) {
  return mode === 'symbol-dictation' || mode === 'sound-contrast' || mode === 'speaker-transfer';
}

type Grade = 'pass' | 'fail' | 'retry' | 'blocked';
function grade(config: ComprehensiveConfig, attempt: ComprehensiveAttempt): Grade {
  const { mode, soundId, evidence } = attempt;
  const exercise = config.exercises?.[mode]?.[soundId];
  if (!exercise?.ready || exercise.id !== attempt.exerciseId) return 'blocked';
  if (!evidence || evidence.status !== 'ok') return 'retry';
  if (needsAudio(mode)) {
    if (!exercise.audioId) return 'blocked';
    if (evidence.heardAudioId !== exercise.audioId) return 'retry';
  }
  if (mode === 'speaker-transfer') {
    const pair = exercise.speakerPair;
    if (!pair || pair.length !== 2 || pair.some(clip => !clip?.id?.trim() || !clip.speakerId?.trim() ||
        clip.soundId !== soundId || !/^[a-f0-9]{64}$/i.test(clip.sha256))) return 'blocked';
    const [first, second] = pair;
    if (second.id !== exercise.audioId || first.id === second.id || first.speakerId === second.speakerId ||
        first.sha256.toLowerCase() === second.sha256.toLowerCase()) return 'blocked';
    if (evidence.referenceHeardAudioId !== first.id) return 'retry';
  }
  if (mode === 'word-reading' && (!exercise.word?.text.trim() ||
      !config.learnedWordIds?.includes(exercise.word.id))) return 'blocked';
  let earned = true;
  if (needsPronunciation(mode)) {
    const targets = exercise.targetIds;
    if (!targets?.length || !targets.includes(soundId) || !targets.every(id => config.soundIds.includes(id))) return 'blocked';
    const result = evidence.pronunciation;
    if (!result || typeof result.recordingId !== 'string' || !result.recordingId.trim() ||
        result.exerciseId !== exercise.id || !targets.every(id => validNumbers(result.scores?.[id], 0, 100))) return 'retry';
    if (mode === 'word-reading' && result.referenceText !== exercise.word?.text) return 'retry';
    earned = targets.every(id => result.scores[id] >= 80);
  }
  if (mode !== 'guided-reading') {
    const prompts = exercise.prompts;
    if (!prompts?.length || new Set(prompts.map(p => p.id)).size !== prompts.length ||
        !prompts.every(p => p.id && p.accepted.length && p.accepted.every(v => typeof v === 'string' && v.trim()))) return 'blocked';
    let requiredKinds: readonly PromptKind[] = [];
    if (mode === 'sound-method') {
      requiredKinds = config.categoryExemptIds?.includes(soundId) ? ['articulation'] : ['category', 'articulation'];
    } else if (mode === 'word-reading') {
      requiredKinds = exercise.word?.hasConfusableTask ? ['target', 'confusable'] : ['target'];
    }
    if (requiredKinds.length && (!requiredKinds.every(kind => prompts.some(p => p.kind === kind)) ||
        prompts.some(p => !p.kind || !requiredKinds.includes(p.kind)))) return 'blocked';
    const response = evidence.response;
    if (!response || !['choice', 'handwriting'].includes(response.input) ||
        (response.input === 'handwriting' && mode !== 'symbol-dictation')) return 'retry';
    const minimum = config.standards?.[mode]?.[response.input];
    if (!validNumbers(minimum, 0, 100) || minimum === 0) return 'blocked';
    if (!prompts.every(p => typeof response.answers?.[p.id] === 'string' && response.answers[p.id].trim())) return 'retry';
    const groups = requiredKinds.length ? requiredKinds.map(kind => prompts.filter(p => p.kind === kind)) : [prompts];
    earned = earned && groups.every(items => {
      const matched = items.filter(p => p.accepted.includes(response.answers[p.id])).length;
      return matched * 100 >= minimum * items.length;
    });
  }
  return earned ? 'pass' : 'fail';
}

/** 读取档案时逐音核对题目与证据。新课程或无效记录不会继承通过。 */
export function restoreComprehensiveProgress(config: ComprehensiveConfig, raw: unknown): ComprehensiveProgress {
  const restored = newComprehensiveProgress(config);
  if (!raw || typeof raw !== 'object') return restored;
  const data = raw as Partial<ComprehensiveProgress>;
  if (data.version !== 1 || data.catalogVersion !== config.catalogVersion ||
      !Number.isSafeInteger(data.revision) || data.revision! < 0 || !data.modes || typeof data.modes !== 'object' || Array.isArray(data.modes)) return restored;
  restored.revision = data.revision!;
  const order = laterOrderApproved(config.laterOrder) ? [...FIRST_MODES, ...config.laterOrder] : FIRST_MODES;
  for (const mode of order) {
    const slot = data.modes[mode];
    if (!slot || !Number.isSafeInteger(slot.run) || slot.run < 1 || !Array.isArray(slot.passed)) break;
    const passed = [];
    for (const [i, attempt] of slot.passed.entries()) {
      if (!attempt || i >= config.soundIds.length || attempt.mode !== mode || attempt.run !== slot.run ||
          attempt.soundId !== config.soundIds[i] || grade(config, attempt) !== 'pass') break;
      passed.push(attempt);
    }
    restored.modes[mode] = { run: slot.run, passed };
    if (passed.length !== 48) break;
  }
  return restored;
}

export interface ComprehensiveGate {
  status: 'locked' | 'active' | 'order-pending' | 'complete';
  coveredCount: number;
  reason: string;
  mode?: ComprehensiveMode;
  /** 从 0 开始。 */
  soundIndex?: number;
  soundId?: string;
  run?: number;
}
export function getComprehensiveGate(config: ComprehensiveConfig, passedSoundIds: readonly string[],
    state: ComprehensiveProgress): ComprehensiveGate {
  const catalog = new Set(config.soundIds);
  const learned = new Set(passedSoundIds.filter(id => catalog.has(id)));
  const coveredCount = learned.size;
  if (catalog.size !== 48 || config.soundIds.length !== 48 || config.soundIds.some(id => typeof id !== 'string' || !id.trim())) {
    return { status: 'locked', coveredCount, reason: '正式目录需要包含 48 个不同的课程音标。' };
  }
  if (coveredCount !== 48) {
    return { status: 'locked', coveredCount, reason: '各组正式练习和评测都达标后，开启综合第一关。' };
  }
  const approved = laterOrderApproved(config.laterOrder);
  const order = approved ? [...FIRST_MODES, ...config.laterOrder!] : FIRST_MODES;
  const verified = restoreComprehensiveProgress(config, state);
  for (const mode of order) {
    const slot = verified.modes[mode];
    const index = slot?.passed.length ?? 0;
    if (index < 48) {
      return { status: 'active', coveredCount, mode, soundIndex: index,
        soundId: config.soundIds[index], run: slot?.run ?? 1, reason: MODE_LABELS[mode] };
    }
  }
  return approved
    ? { status: 'complete', coveredCount, reason: '六项必修综合挑战均已完成。' }
    : { status: 'order-pending', coveredCount, reason: '前三关已通过。后三项必修玩法等待课程顺序确认。' };
}

interface Transition { status: 'accepted' | 'restarted' | 'retry' | 'blocked'; progress: ComprehensiveProgress; reason: string; }
export function applyComprehensiveAttempt(config: ComprehensiveConfig, passedSoundIds: readonly string[],
    state: ComprehensiveProgress, attempt: ComprehensiveAttempt, viewMode: ViewMode): Transition {
  const gate = getComprehensiveGate(config, passedSoundIds, state);
  const blocked = (reason: string): Transition => ({ status: 'blocked', progress: state, reason });
  if (viewMode !== 'formal') return blocked('体验和回顾不会写入正式成绩。');
  if (gate.status !== 'active') return blocked(gate.reason);
  if (attempt.mode !== gate.mode || attempt.soundId !== gate.soundId || attempt.run !== gate.run) {
    return blocked('这次提交与当前关卡、音标或轮次不符。');
  }
  if (needsPronunciation(attempt.mode) && !config.assessmentConfigured) return blocked('正式发音评测尚未配置。');
  const result = grade(config, attempt);
  if (result === 'blocked') return blocked('本题的正式素材或判定标准尚未就绪。');
  if (result === 'retry') return { status: 'retry', progress: state, reason: '这次缺少有效作答或评测证据，请在本题重试。' };
  const verified = restoreComprehensiveProgress(config, state);
  const prev = verified.modes[attempt.mode]?.passed ?? [];
  verified.modes[attempt.mode] = result === 'pass'
    ? { run: attempt.run, passed: [...prev, attempt] }
    : { run: attempt.run + 1, passed: [] };
  verified.revision++;
  return { status: result === 'pass' ? 'accepted' : 'restarted', progress: verified,
    reason: result === 'pass' ? '已记录本音的达标证据。' : '本项未达标，从当前玩法的第一个音重新开始。' };
}
