import { describe, expect, it } from 'vitest';
import {
  EXPERIENCE_STEPS,
  cursorFromView,
  experienceEntryCursor,
  experienceEntryLabel,
  isFormalAdvanceBlocked,
  nextExperienceActionLabel,
  nextExperienceCursor,
  prevExperienceCursor,
} from '../experienceTrail';
import { applyFormalAction } from '../learningMachine';
import { isFreeExplorationUnlocked, lensInteractionMode, canDragLens } from '../lensPolicy';
import { formalContext, initial, makeManifest } from './fixtures';

const COUNT = 4;

function walk(start: { step: (typeof EXPERIENCE_STEPS)[number]; phonemeIndex: number }) {
  const seen: string[] = [];
  let cursor: ReturnType<typeof nextExperienceCursor> | typeof start = start;
  const guard = 20;
  for (let i = 0; i < guard; i += 1) {
    if (cursor === 'complete') {
      break;
    }
    seen.push(`${cursor.step}:${cursor.phonemeIndex}`);
    cursor = nextExperienceCursor(cursor, COUNT);
  }
  return seen;
}

describe('体验路径', () => {
  it('可以从认识本组一关一关走到体验终点，不会一次跨多步', () => {
    const seen = walk({ step: 'meet-group', phonemeIndex: 0 });
    expect(seen).toEqual([
      'meet-group:0',
      'sound-learning:0',
      'sound-learning:1',
      'sound-learning:2',
      'sound-learning:3',
      'group-review:3',
      'listening:3',
      'shadowing:3',
      'expression:3',
      'free-review:3',
    ]);
    expect(nextExperienceCursor({ step: 'free-review', phonemeIndex: 3 }, COUNT)).toBe('complete');
    expect(nextExperienceActionLabel({ step: 'listening', phonemeIndex: 0 }, COUNT)).toBe(
      '下一步：录音跟读',
    );
    expect(nextExperienceActionLabel({ step: 'sound-learning', phonemeIndex: 0 }, COUNT)).toBe(
      '下一步：下一个音',
    );
    expect(nextExperienceActionLabel({ step: 'sound-learning', phonemeIndex: 3 }, COUNT)).toBe(
      '下一步：整组回顾',
    );
    expect(nextExperienceActionLabel({ step: 'expression', phonemeIndex: 0 }, COUNT)).toBe(
      '下一步：看看回顾怎么玩',
    );
    expect(nextExperienceActionLabel({ step: 'free-review', phonemeIndex: 0 }, COUNT)).toBe('体验完成');
  });

  it('返回上一步沿原路退回，起点没有上一步', () => {
    expect(prevExperienceCursor({ step: 'meet-group', phonemeIndex: 0 }, COUNT)).toBe('start');
    expect(prevExperienceCursor({ step: 'shadowing', phonemeIndex: 3 }, COUNT)).toEqual({
      step: 'listening',
      phonemeIndex: 3,
    });
    expect(prevExperienceCursor({ step: 'sound-learning', phonemeIndex: 2 }, COUNT)).toEqual({
      step: 'sound-learning',
      phonemeIndex: 1,
    });
    expect(prevExperienceCursor({ step: 'group-review', phonemeIndex: 3 }, COUNT)).toEqual({
      step: 'sound-learning',
      phonemeIndex: 3,
    });
  });

  it('听辨被卡住时，体验入口指向下一关录音跟读，而不是再看当前关', () => {
    expect(experienceEntryCursor('listening', COUNT, 3)).toEqual({
      step: 'shadowing',
      phonemeIndex: 3,
    });
    expect(experienceEntryLabel('listening', COUNT, 3)).toBe('下一步：录音跟读');
    expect(
      isFormalAdvanceBlocked({
        step: 'listening',
        mediaReadiness: { listening: false, shadowing: false, expression: false },
        assessmentConfigured: false,
      }),
    ).toBe(true);
    expect(
      isFormalAdvanceBlocked({
        step: 'listening',
        mediaReadiness: { listening: true, shadowing: true, expression: true },
        assessmentConfigured: true,
        lastListeningFailed: true,
      }),
    ).toBe(true);
    expect(
      isFormalAdvanceBlocked({
        step: 'group-review',
        mediaReadiness: { listening: false, shadowing: false, expression: false },
        assessmentConfigured: false,
      }),
    ).toBe(false);
  });

  it('走完体验路径不会改写正式进度，也不会靠体验解锁放大镜', () => {
    const progress = initial();
    const before = structuredClone(progress);
    const seen = walk({ step: 'meet-group', phonemeIndex: 0 });
    expect(seen[seen.length - 1]).toBe('free-review:3');
    expect(progress).toEqual(before);
    expect(isFreeExplorationUnlocked(progress)).toBe(false);
    const experienceMode = lensInteractionMode({
      explorationUnlocked: isFreeExplorationUnlocked(progress),
      step: 'sound-learning',
      experienceMode: true,
    });
    expect(canDragLens(experienceMode)).toBe(true);
    expect(isFreeExplorationUnlocked(progress)).toBe(false);
    const formalLocked = lensInteractionMode({
      explorationUnlocked: isFreeExplorationUnlocked(progress),
      step: 'sound-learning',
      experienceMode: false,
    });
    expect(canDragLens(formalLocked)).toBe(false);
  });

  it('正式确认四音仍需完成听辨、跟读和表达，预览体验不能写入确认', () => {
    const manifest = makeManifest();
    const formal = formalContext(manifest);
    let progress = applyFormalAction(initial(), { type: 'CONFIRM_MEET_GROUP' }, formal).progress;
    for (const phoneme of manifest.phonemes) {
      const blocked = applyFormalAction(
        progress,
        { type: 'CONFIRM_SOUND', phonemeId: phoneme.id },
        { ...formal, mode: 'preview' },
      );
      expect(blocked.applied).toBe(false);
      expect(isFreeExplorationUnlocked(blocked.progress)).toBe(false);
      progress = applyFormalAction(progress, { type: 'CONFIRM_SOUND', phonemeId: phoneme.id }, formal).progress;
    }
    expect(isFreeExplorationUnlocked(progress)).toBe(false);
    expect(progress.completedSteps).toContain('sound-learning');
    expect(cursorFromView({ step: 'listening', phonemeIndex: 0 }).step).toBe('listening');
  });
});
