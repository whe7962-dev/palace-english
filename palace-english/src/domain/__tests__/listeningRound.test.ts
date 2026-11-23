import { describe, expect, it } from 'vitest';
import {
  allAnsweredOnce,
  answerQuestion,
  recordReplay,
  scoreListeningRound,
  startListeningRound,
} from '../listeningRound';
import { makeBank, makeQuestion, readyAudio } from './fixtures';

describe('听辨轮次', () => {
  it('首次作答 4/5 正确且素材就绪时可判定通过', () => {
    const bank = makeBank(8);
    const started = startListeningRound(bank);
    expect(started.ok).toBe(true);
    if (!started.ok) {
      return;
    }
    let round = started.round;
    const answers = ['a', 'a', 'a', 'a', 'b'];
    started.round.questionIds.forEach((id, index) => {
      round = answerQuestion(round, bank, id, answers[index] ?? 'a');
    });
    round = scoreListeningRound(round, { materialsReady: true, formal: true });
    expect(round.firstCorrectCount).toBe(4);
    expect(round.status).toBe('passed');
  });

  it('答错后再改对，不计入首次正确数', () => {
    const bank = makeBank(5);
    const started = startListeningRound(bank);
    if (!started.ok) {
      throw new Error('应能组卷');
    }
    let round = started.round;
    const firstId = round.questionIds[0];
    round = answerQuestion(round, bank, firstId, 'b');
    round = answerQuestion(round, bank, firstId, 'a');
    expect(round.attempts[0]?.firstCorrect).toBe(false);
    expect(round.attempts[0]?.currentAnswerId).toBe('a');
    expect(round.firstCorrectCount).toBe(0);
  });

  it('允许重听，且重听不改变首次作答结果', () => {
    const bank = makeBank(5);
    const started = startListeningRound(bank);
    if (!started.ok) {
      throw new Error('应能组卷');
    }
    let round = recordReplay(started.round, started.round.questionIds[0]);
    round = answerQuestion(round, bank, started.round.questionIds[0], 'a');
    round = recordReplay(round, started.round.questionIds[0]);
    expect(round.attempts[0]?.replayCount).toBe(2);
    expect(round.attempts[0]?.firstCorrect).toBe(true);
  });

  it('首次仅对 3 题则本轮失败', () => {
    const bank = makeBank(5);
    const started = startListeningRound(bank);
    if (!started.ok) {
      throw new Error('应能组卷');
    }
    let round = started.round;
    const answers = ['a', 'a', 'a', 'b', 'c'];
    round.questionIds.forEach((id, index) => {
      round = answerQuestion(round, bank, id, answers[index] ?? 'b');
    });
    round = scoreListeningRound(round, { materialsReady: true, formal: true });
    expect(allAnsweredOnce(round)).toBe(true);
    expect(round.firstCorrectCount).toBe(3);
    expect(round.status).toBe('failed');
  });

  it('失败后换题重测，新一轮题目与上一轮完全不同', () => {
    const bank = makeBank(12);
    const first = startListeningRound(bank);
    if (!first.ok) {
      throw new Error('第一轮应能组卷');
    }
    const second = startListeningRound(bank, { excludeIds: first.round.questionIds });
    expect(second.ok).toBe(true);
    if (!second.ok) {
      return;
    }
    const overlap = second.round.questionIds.filter((id) => first.round.questionIds.includes(id));
    expect(overlap).toEqual([]);
    expect(second.round.questionIds).toHaveLength(5);
  });

  it('题库不足以换出一整轮新题时，如实报告不足，不复用旧题假装换题', () => {
    const bank = makeBank(8);
    const first = startListeningRound(bank);
    if (!first.ok) {
      throw new Error('第一轮应能组卷');
    }
    const second = startListeningRound(bank, { excludeIds: first.round.questionIds });
    expect(second.ok).toBe(false);
    if (second.ok) {
      return;
    }
    expect(second.reason).toBe('insufficient-bank');
    expect(second.availableNewCount).toBe(3);
    expect(second.needed).toBe(5);
  });

  it('素材未就绪时即使首次全对也不能作为正式通过', () => {
    const bank = makeBank(5, 'pending');
    const started = startListeningRound(bank);
    expect(started.ok).toBe(false);
    if (started.ok) {
      return;
    }
    expect(started.reason).toBe('materials-pending');

    const preview = startListeningRound(bank, { allowPendingMaterials: true });
    expect(preview.ok).toBe(true);
    if (!preview.ok) {
      return;
    }
    let round = preview.round;
    round.questionIds.forEach((id) => {
      round = answerQuestion(round, bank, id, 'a');
    });
    round = scoreListeningRound(round, { materialsReady: false, formal: true });
    expect(round.firstCorrectCount).toBe(5);
    expect(round.status).toBe('blocked-materials-pending');
  });

  it('不会把识别成功的音频占位当成已有真人听力题', () => {
    const question = makeQuestion('qx', 'a', ['a', 'b'], {
      ...readyAudio('missing-src'),
      src: undefined,
      status: 'ready',
    });
    const started = startListeningRound([question, ...makeBank(4)]);
    expect(started.ok).toBe(false);
    if (!started.ok) {
      expect(started.reason).toBe('materials-pending');
    }
  });
});
