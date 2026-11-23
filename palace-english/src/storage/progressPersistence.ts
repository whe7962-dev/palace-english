import { frontVowelsUnit } from '../data/frontVowelsUnit';
import { applyFormalAction, createInitialProgress, isValidListeningSnapshot, type FormalAction } from '../domain/learningMachine';
import { evaluateMediaReadiness } from '../domain/mediaReadiness';
import { isMediaReady, type UnitManifest } from '../types/course';
import type { AssessmentOk } from '../types/assessment';
import type { LearningProgress, ListeningRoundSnapshot } from '../types/progress';

/** 继续使用原存储位置，以便读取旧版本。版本号在记录内。 */
export const PROGRESS_STORAGE_KEY = 'palace-english.progress.v1';

export function unitProgressKey(unitId: string) {
  return unitId === frontVowelsUnit.id ? PROGRESS_STORAGE_KEY : PROGRESS_STORAGE_KEY + '.unit.' + encodeURIComponent(unitId);
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function loadProgress(
  course: UnitManifest | string,
  store: KeyValueStore = defaultStore(),
): LearningProgress {
  const unitId = typeof course === 'string' ? course : course.id;
  const manifest = typeof course !== 'string' ? course : unitId === frontVowelsUnit.id ? frontVowelsUnit : undefined;
  const initial = createInitialProgress(unitId);
  try {
    const raw = store.getItem(unitProgressKey(unitId));
    if (!raw || !manifest) return initial;
    const data: unknown = JSON.parse(raw);
    if (!isObject(data) || (data.version !== 1 && data.version !== 2) || data.unitId !== unitId ||
        !Array.isArray(data.completedSteps) || !Array.isArray(data.confirmedPhonemeIds)) return initial;
    const now = typeof data.updatedAt === 'string' && Number.isFinite(Date.parse(data.updatedAt))
      ? new Date(data.updatedAt) : new Date();
    let progress = createInitialProgress(unitId, now);
    const context = {
      manifest, mode: 'formal' as const, assessmentConfigured: true,
      mediaReadiness: evaluateMediaReadiness(manifest), now,
    };
    const restore = (action: FormalAction) => {
      progress = applyFormalAction(progress, action, context).progress;
    };

    if (!data.completedSteps.includes('meet-group')) return progress;
    restore({ type: 'CONFIRM_MEET_GROUP' });
    const ordered = [...manifest.phonemes].sort((a, b) => a.order - b.order);
    for (const [index, phoneme] of ordered.entries()) {
      if (data.confirmedPhonemeIds[index] !== phoneme.id) return progress;
      restore({ type: 'CONFIRM_SOUND', phonemeId: phoneme.id });
    }
    if (!data.completedSteps.includes('group-review')) return progress;
    restore({ type: 'CONFIRM_GROUP_REVIEW' });
    if (!isObject(data.listening)) return progress;
    const usedIds = data.listening.usedQuestionIds;
    const knownIds = new Set(manifest.listeningQuestions.filter(q => q.official && isMediaReady(q.audio)).map(q => q.id));
    if (Array.isArray(usedIds)) {
      progress.listening.usedQuestionIds = [...new Set(usedIds.filter((id): id is string => knownIds.has(id)))];
    }
    const snapshot = data.listening.lastFormalRound as ListeningRoundSnapshot | undefined;
    if (!isValidListeningSnapshot(snapshot, manifest)) return progress;
    if (snapshot.passed && (!data.completedSteps.includes('listening') || data.listening.passed !== true)) return progress;
    restore({ type: 'COMPLETE_LISTENING_ROUND', snapshot, materialsReady: true });

    // v1 只保存了通过标志，无法核对逐音评分。保留前面可验证的学习记录。
    if (!snapshot.passed || data.version === 1) return progress;
    for (const step of ['shadowing', 'expression'] as const) {
      const stored = data[step];
      if (!isObject(stored) || !isObject(stored.results) || !Array.isArray(stored.passedItemIds)) continue;
      for (const itemId of stored.passedItemIds) {
        if (typeof itemId !== 'string') continue;
        const grade = stored.results[itemId];
        if (!isObject(grade) || grade.status !== 'ok') continue;
        restore({
          type: step === 'shadowing' ? 'RECORD_SHADOWING_RESULT' : 'RECORD_EXPRESSION_RESULT',
          itemId, result: grade as unknown as AssessmentOk,
        });
      }
    }
    return progress;
  } catch {
    return initial;
  }
}

export function saveProgress(
  progress: LearningProgress,
  store: KeyValueStore = defaultStore(),
): void {
  const key = unitProgressKey(progress.unitId);
  const old = store.getItem(key);
  if (old) {
    let parsed: unknown;
    try { parsed = JSON.parse(old); } catch { /* The new record can replace malformed JSON. */ }
    if (isObject(parsed) && parsed.version === 1 && parsed.unitId === progress.unitId) {
      const archive = PROGRESS_STORAGE_KEY + '.before-migration.' + progress.unitId;
      if (!store.getItem(archive)) store.setItem(archive, old);
    }
  }
  store.setItem(key, JSON.stringify(progress));
}

export function clearProgress(store: KeyValueStore = defaultStore()): void {
  store.removeItem(PROGRESS_STORAGE_KEY);
}

export function resetStoredProgress(
  unitId: string,
  store: KeyValueStore = defaultStore(),
): LearningProgress {
  const initial = createInitialProgress(unitId);
  saveProgress(initial, store);
  return initial;
}

function defaultStore(): KeyValueStore {
  if (typeof localStorage === 'undefined') {
    const memory = new Map<string, string>();
    return {
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => { memory.set(key, value); },
      removeItem: (key) => { memory.delete(key); },
    };
  }
  return localStorage;
}
