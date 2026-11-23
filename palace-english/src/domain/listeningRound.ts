import type { Thresholds } from '../config/thresholds';
import { DEFAULT_THRESHOLDS } from '../config/thresholds';
import type { ListeningQuestion, MediaStatus } from '../types/course';
import { isMediaReady } from '../types/course';

export type ListeningRoundStatus =
  | 'in-progress'
  | 'passed'
  | 'failed'
  | 'blocked-insufficient-bank'
  | 'blocked-materials-pending';

export interface ListeningAttempt {
  questionId: string;
  /** 首次作答后锁定，用于首次正确计数；之后改选不改写此字段。 */
  firstAnswerId: string | null;
  firstCorrect: boolean | null;
  currentAnswerId: string | null;
  replayCount: number;
}

export interface ListeningRound {
  questionIds: string[];
  attempts: ListeningAttempt[];
  status: ListeningRoundStatus;
  firstCorrectCount: number;
}

export type StartRoundResult =
  | { ok: true; round: ListeningRound }
  | {
      ok: false;
      reason: 'insufficient-bank' | 'materials-pending';
      availableNewCount: number;
      needed: number;
    };

export function questionsAreReady(questions: ListeningQuestion[]): boolean {
  return questions.length > 0 && questions.every((q) => isMediaReady(q.audio));
}

export function selectNewQuestionIds(
  bank: ListeningQuestion[],
  excludeIds: readonly string[],
  needed: number,
): string[] | null {
  const exclude = new Set(excludeIds);
  const fresh = bank.filter((q) => !exclude.has(q.id));
  if (fresh.length < needed) {
    return null;
  }
  // Spread each round across the four vowels and prefer different recordings.
  const mixed = [...fresh];
  for (let i = mixed.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [mixed[i], mixed[j]] = [mixed[j], mixed[i]];
  }
  const chosen: ListeningQuestion[] = [];
  const represented = new Set<string>();
  const audioIds = new Set<string>();
  for (const question of mixed) {
    if (chosen.length === needed) break;
    if (!represented.has(question.targetPhonemeId)) {
      chosen.push(question);
      represented.add(question.targetPhonemeId);
      audioIds.add(question.audio.id);
    }
  }
  for (const question of mixed) {
    if (chosen.length === needed) break;
    if (!audioIds.has(question.audio.id)) {
      chosen.push(question);
      audioIds.add(question.audio.id);
    }
  }
  return [...chosen, ...mixed.filter((q) => !chosen.includes(q))].slice(0, needed).map((q) => q.id);
}

export function startListeningRound(
  bank: ListeningQuestion[],
  options?: {
    excludeIds?: readonly string[];
    thresholds?: Thresholds;
    /** 测试或开发预览可忽略素材未就绪；正式学习不得用此开关通关。 */
    allowPendingMaterials?: boolean;
  },
): StartRoundResult {
  const needed =
    options?.thresholds?.listeningQuestionsPerRound ??
    DEFAULT_THRESHOLDS.listeningQuestionsPerRound;
  const excludeIds = options?.excludeIds ?? [];
  const ids = selectNewQuestionIds(bank, excludeIds, needed);
  if (!ids) {
    const exclude = new Set(excludeIds);
    return {
      ok: false,
      reason: 'insufficient-bank',
      availableNewCount: bank.filter((q) => !exclude.has(q.id)).length,
      needed,
    };
  }

  const selected = ids.map((id) => {
    const question = bank.find((q) => q.id === id);
    if (!question) {
      throw new Error(`题目不存在：${id}`);
    }
    return question;
  });

  if (!options?.allowPendingMaterials && !questionsAreReady(selected)) {
    return {
      ok: false,
      reason: 'materials-pending',
      availableNewCount: ids.length,
      needed,
    };
  }

  return {
    ok: true,
    round: {
      questionIds: ids,
      attempts: ids.map((questionId) => ({
        questionId,
        firstAnswerId: null,
        firstCorrect: null,
        currentAnswerId: null,
        replayCount: 0,
      })),
      status: 'in-progress',
      firstCorrectCount: 0,
    },
  };
}

export function recordReplay(round: ListeningRound, questionId: string): ListeningRound {
  return {
    ...round,
    attempts: round.attempts.map((attempt) =>
      attempt.questionId === questionId
        ? { ...attempt, replayCount: attempt.replayCount + 1 }
        : attempt,
    ),
  };
}

export function answerQuestion(
  round: ListeningRound,
  bank: ListeningQuestion[],
  questionId: string,
  optionId: string,
): ListeningRound {
  if (round.status !== 'in-progress') {
    return round;
  }

  const question = bank.find((q) => q.id === questionId);
  if (!question || !round.questionIds.includes(questionId) || !question.options.some((option) => option.id === optionId)) {
    return round;
  }

  const attempts = round.attempts.map((attempt) => {
    if (attempt.questionId !== questionId) {
      return attempt;
    }
    if (attempt.firstAnswerId === null) {
      return {
        ...attempt,
        firstAnswerId: optionId,
        firstCorrect: optionId === question.correctOptionId,
        currentAnswerId: optionId,
      };
    }
    return {
      ...attempt,
      currentAnswerId: optionId,
    };
  });

  return { ...round, attempts, firstCorrectCount: countFirstCorrect(attempts) };
}

export function countFirstCorrect(attempts: readonly ListeningAttempt[]): number {
  return attempts.filter((attempt) => attempt.firstCorrect === true).length;
}

export function allAnsweredOnce(round: ListeningRound): boolean {
  return round.attempts.every((attempt) => attempt.firstAnswerId !== null);
}

export function scoreListeningRound(
  round: ListeningRound,
  options?: {
    thresholds?: Thresholds;
    materialsReady?: boolean;
    formal?: boolean;
  },
): ListeningRound {
  if (!allAnsweredOnce(round)) {
    return { ...round, firstCorrectCount: countFirstCorrect(round.attempts) };
  }

  const thresholds = options?.thresholds ?? DEFAULT_THRESHOLDS;
  const firstCorrectCount = countFirstCorrect(round.attempts);
  const meetsCount = firstCorrectCount >= thresholds.listeningMinFirstCorrect;
  const materialsReady = options?.materialsReady ?? true;
  const formal = options?.formal ?? true;

  let status: ListeningRoundStatus;
  if (!materialsReady) {
    status = 'blocked-materials-pending';
  } else if (formal && meetsCount) {
    status = 'passed';
  } else if (!formal && meetsCount) {
    // 预览只报告计数结果，调用方不得把 passed 写入正式进度。
    status = 'passed';
  } else {
    status = 'failed';
  }

  return { ...round, firstCorrectCount, status };
}

export function describeMaterialStatus(
  questions: ListeningQuestion[],
): MediaStatus | 'mixed' {
  const statuses = new Set(questions.map((q) => q.audio.status));
  if (statuses.size === 1) {
    return [...statuses][0];
  }
  return 'mixed';
}


export type RestartListeningResult =
  | {
      ok: true;
      round: ListeningRound;
      reusedPreviousQuestions: boolean;
      message?: string;
    }
  | {
      ok: false;
      reason: 'materials-pending' | 'insufficient-bank' | 'empty-bank';
      availableNewCount: number;
      needed: number;
      totalInBank: number;
      message: string;
    };

/**
 * 重新开始当前听辨轮：清空本轮题序、选项作答和结果，再尝试组一卷。
 * 不改写正式进度。优先换新题；新题不足时可以重练旧题，但必须标明，不得冒充新题。
 */
export function restartListeningRound(
  bank: ListeningQuestion[],
  options?: {
    excludeIds?: readonly string[];
    thresholds?: Thresholds;
    allowPendingMaterials?: boolean;
  },
): RestartListeningResult {
  const needed =
    options?.thresholds?.listeningQuestionsPerRound ??
    DEFAULT_THRESHOLDS.listeningQuestionsPerRound;
  const excludeIds = options?.excludeIds ?? [];
  const totalInBank = bank.length;
  const exclude = new Set(excludeIds);
  const availableNewCount = bank.filter((q) => !exclude.has(q.id)).length;

  if (totalInBank === 0) {
    return {
      ok: false,
      reason: 'empty-bank',
      availableNewCount: 0,
      needed,
      totalInBank: 0,
      message: '现在还没有听辨题，不能开始。这不算作过。',
    };
  }

  const fresh = startListeningRound(bank, options);
  if (fresh.ok) {
    return {
      ok: true,
      round: fresh.round,
      reusedPreviousQuestions: false,
    };
  }
  if (fresh.reason === 'materials-pending') {
    return {
      ok: false,
      reason: 'materials-pending',
      availableNewCount,
      needed,
      totalInBank,
      message:
        '再试了一次，声音还是没准备好。这不是你的问题，已经学会的进度还在。可以先看看怎么玩。',
    };
  }

  const reused = startListeningRound(bank, {
    ...options,
    excludeIds: [],
  });
  if (reused.ok) {
    return {
      ok: true,
      round: reused.round,
      reusedPreviousQuestions: true,
      message:
        `新题还不够一轮（新题 ${availableNewCount} / 需要 ${needed}）。现在会再练做过的题，不会假装是新题，也不会改掉上次的成绩。`,
    };
  }
  if (reused.reason === 'materials-pending') {
    return {
      ok: false,
      reason: 'materials-pending',
      availableNewCount,
      needed,
      totalInBank,
      message:
        '再试了一次，声音还是没准备好。已经学会的进度还在。可以先看看怎么玩。',
    };
  }
  return {
    ok: false,
    reason: 'insufficient-bank',
    availableNewCount,
    needed,
    totalInBank,
    message: `题目不够一轮（现有 ${totalInBank} 题，本轮需要 ${needed} 题）。不会假装已经换题。`,
  };
}
