import {
  applyComprehensiveAttempt, newComprehensiveProgress, restoreComprehensiveProgress,
  type ComprehensiveAttempt, type ComprehensiveConfig, type ComprehensiveProgress,
} from '../domain/comprehensive';
import type { ViewMode } from '../types/progress';
import type { KeyValueStore } from './progressPersistence';

export function comprehensiveStorageKey(config: ComprehensiveConfig) {
  return 'palace-english.comprehensive.v1.' + encodeURIComponent(config.catalogVersion);
}

export function loadComprehensiveProgress(config: ComprehensiveConfig, store: KeyValueStore = localStorage) {
  try {
    const raw = store.getItem(comprehensiveStorageKey(config));
    return raw ? restoreComprehensiveProgress(config, JSON.parse(raw)) : newComprehensiveProgress(config);
  } catch {
    return newComprehensiveProgress(config);
  }
}

/** 仅接受同一版本的下一个写入，过期页面不得覆盖其他页面的更新。 */
export function saveComprehensiveProgress(config: ComprehensiveConfig, next: ComprehensiveProgress,
    store: KeyValueStore = localStorage): boolean {
  if (next.version !== 1 || next.catalogVersion !== config.catalogVersion) return false;
  const key = comprehensiveStorageKey(config);
  const raw = store.getItem(key);
  let revision = 0;
  if (raw) {
    let current: Partial<ComprehensiveProgress> | null = null;
    try { current = JSON.parse(raw); } catch { /* The invalid original is archived before repair. */ }
    if (current?.version && (current.version !== 1 || current.catalogVersion !== config.catalogVersion)) {
      throw new Error('课程档案版本不符，已保留原档。');
    }
    if (current?.version === 1 && Number.isSafeInteger(current.revision) && current.revision! >= 0 &&
        current.modes && typeof current.modes === 'object' && !Array.isArray(current.modes)) {
      revision = current.revision!;
    } else {
      if (next.revision !== 1) return false;
      const base = key + '.before-repair';
      let backup = base;
      let suffix = 1;
      while (store.getItem(backup) !== null && store.getItem(backup) !== raw) {
        backup = base + '.' + (++suffix);
      }
      if (store.getItem(backup) === null) store.setItem(backup, raw);
    }
  }
  if (revision !== next.revision - 1) return false;
  store.setItem(key, JSON.stringify(next));
  return true;
}

/** 没有 Web Locks 的浏览器以独立的 IndexedDB 读写事务串行化本机提交。 */
function withDatabaseLock<T>(work: () => T): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('palace-english-comprehensive-lock', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('lock');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('lock', 'readwrite');
      let result: T;
      let failure: unknown;
      tx.objectStore('lock').get('progress').onsuccess = () => {
        try { result = work(); }
        catch (error) { failure = error; tx.abort(); }
      };
      tx.oncomplete = () => { db.close(); resolve(result); };
      tx.onabort = () => { db.close(); reject(failure ?? tx.error); };
    };
  });
}

/** 正式练习页面通过本入口提交。存储失败时保持旧位置，保留可重试的作答。 */
export async function commitComprehensiveAttempt(config: ComprehensiveConfig, passedSoundIds: readonly string[],
    attempt: ComprehensiveAttempt, viewMode: ViewMode, store: KeyValueStore = localStorage) {
  const commit = () => {
    const previous = loadComprehensiveProgress(config, store);
    const result = applyComprehensiveAttempt(config, passedSoundIds, previous, attempt, viewMode);
    if (result.progress === previous) return result;
    try {
      if (saveComprehensiveProgress(config, result.progress, store)) return result;
      return { status: 'blocked' as const, progress: loadComprehensiveProgress(config, store), reason: '本机成绩已更新，请重新查看当前任务。' };
    } catch {
      return { status: 'retry' as const, progress: previous, reason: '未能保存本次成绩，请检查本机存储后重试。' };
    }
  };
  // Read-only preview must not initialize a database or write a lock.
  if (viewMode !== 'formal') return commit();
  try {
    if (typeof navigator !== 'undefined' && navigator.locks) {
      return await navigator.locks.request(comprehensiveStorageKey(config), commit);
    }
    return await withDatabaseLock(commit);
  } catch {
    return { status: 'retry' as const, progress: loadComprehensiveProgress(config, store),
      reason: '暂时无法安全保存本机成绩，请检查浏览器存储后重试。' };
  }
}
