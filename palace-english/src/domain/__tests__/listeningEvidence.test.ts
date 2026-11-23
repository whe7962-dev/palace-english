import { describe, expect, it } from 'vitest';
import { createInitialProgress, isValidListeningSnapshot } from '../learningMachine';
import { PROGRESS_STORAGE_KEY, saveProgress } from '../../storage/progressPersistence';
import { makeManifest } from './fixtures';

describe('听辨答题明细与历史档案', () => {
  it('按首选复核分数，已改对不能抬高正式成绩', () => {
    const course = makeManifest({ readyPractice: true });
    course.listeningQuestions.forEach(q => { q.official = true; });
    const qs = course.listeningQuestions.slice(0, 5);
    const snap = {
      questionIds: qs.map(q => q.id), completedAt: new Date().toISOString(), firstCorrectCount: 4, passed: true,
      answers: qs.map((q, i) => ({ questionId: q.id, first: i === 0 ? 'b' : q.correctOptionId, last: q.correctOptionId })),
    };
    expect(isValidListeningSnapshot(snap, course)).toBe(true);
    expect(isValidListeningSnapshot({ ...snap, firstCorrectCount: 5 }, course)).toBe(false);
    expect(isValidListeningSnapshot({ ...snap, answers: snap.answers.slice(1) }, course)).toBe(false);
  });
  it('第一次迁移保留原学习档，后续写入只更新新档', () => {
    const progress = createInitialProgress('front-vowels-1');
    const original = JSON.stringify({ ...progress, version: 1 });
    const map = new Map([[PROGRESS_STORAGE_KEY, original]]);
    const store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k,v); }, removeItem: (k: string) => { map.delete(k); } };
    saveProgress(progress, store);
    saveProgress(progress, store);
    expect([...map.values()]).toContain(original);
    expect(JSON.parse(store.getItem(PROGRESS_STORAGE_KEY)!).version).toBe(2);
  });
});
