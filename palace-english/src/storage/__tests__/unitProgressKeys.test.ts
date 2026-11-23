import { describe, expect, it } from 'vitest';
import { frontVowelsUnit } from '../../data/frontVowelsUnit';
import { createInitialProgress } from '../../domain/learningMachine';
import {
  loadProgress, PROGRESS_STORAGE_KEY, resetStoredProgress, saveProgress, unitProgressKey,
} from '../progressPersistence';

describe('分组进度存储', () => {
  it('不同类别分别保存，四音课程沿用原键，重置其他课程保留已学的四音步骤', () => {
    const map = new Map<string, string>();
    const store = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => { map.set(key, value); },
      removeItem: (key: string) => { map.delete(key); },
    };
    const front = createInitialProgress(frontVowelsUnit.id);
    front.completedSteps.push('meet-group');
    saveProgress(front, store);
    const second = { ...frontVowelsUnit, id: 'another-group' };
    saveProgress(createInitialProgress(second.id), store);
    resetStoredProgress(second.id, store);
    expect(unitProgressKey(front.unitId)).toBe(PROGRESS_STORAGE_KEY);
    expect(unitProgressKey(second.id)).not.toBe(PROGRESS_STORAGE_KEY);
    expect(loadProgress(frontVowelsUnit, store).currentStep).toBe('sound-learning');
    expect(loadProgress(second, store).currentStep).toBe('meet-group');
  });
});
