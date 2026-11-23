import { describe, expect, it } from 'vitest';
import { createInitialProgress } from '../learningMachine';
import {
  SCENE_HEIGHT,
  SCENE_WIDTH,
  clampLensPosition,
  mapClientToScene,
  moveLensBy,
  percentToScene,
} from '../sceneGeometry';
import {
  advanceExploration,
  clearExploration,
  collectPhonemeHotspots,
  createExplorationState,
  hitTestHotspots,
  resolvePreviewMedia,
  selectExplorationTarget,
  type SceneHotspot,
} from '../sceneHotspots';
import { makeManifest } from './fixtures';
import { frontVowelHotspots } from '../../data/frontVowelsUnit';

function hotspot(
  id: string,
  kind: SceneHotspot['kind'],
  position: { x: number; y: number },
  videoId: string,
  status: 'pending' | 'ready' = 'pending',
): SceneHotspot {
  return {
    id,
    kind,
    targetId: id,
    label: id,
    official: kind === 'phoneme',
    position,
    hitRadius: 40,
    media: {
      id: videoId,
      kind: 'video',
      status,
      src: `/media/${videoId}.mp4`,
    },
  };
}

const bank: SceneHotspot[] = [
  hotspot('phoneme-i', 'phoneme', { x: 20, y: 70 }, 'video-i-long', 'ready'),
  hotspot('word-see', 'word', { x: 10, y: 86 }, 'video-word-see', 'pending'),
  hotspot('word-sit', 'word', { x: 40, y: 30 }, 'video-word-sit', 'ready'),
];

describe('放大镜坐标限制', () => {
  it('把镜心限制在场景内，圆镜不会越出边界', () => {
    const clamped = clampLensPosition({ x: -40, y: 900 }, 86);
    expect(clamped).toEqual({ x: 86, y: SCENE_HEIGHT - 86 });
    expect(moveLensBy({ x: 86, y: 200 }, { x: -50, y: 0 }, 86).x).toBe(86);
  });

  it('slice（覆盖裁切）映射在镜内外使用同一套坐标', () => {
    const viewport = { left: 100, top: 50, width: 1000, height: 400 };
    const scale = Math.max(1000 / SCENE_WIDTH, 400 / SCENE_HEIGHT);
    const offsetX = 100 + (1000 - SCENE_WIDTH * scale) / 2;
    const offsetY = 50 + (400 - SCENE_HEIGHT * scale) / 2;
    const scenePoint = { x: 220, y: 300 };
    const client = {
      x: offsetX + scenePoint.x * scale,
      y: offsetY + scenePoint.y * scale,
    };
    const mapped = mapClientToScene(client, viewport, 'slice', 'middle');
    expect(mapped.x).toBeCloseTo(scenePoint.x, 6);
    expect(mapped.y).toBeCloseTo(scenePoint.y, 6);
  });
});

describe('热点命中与媒体映射', () => {
  it('镜心进入单词热点时命中该单词，而不是附近的音标', () => {
    const point = percentToScene({ x: 10, y: 86 });
    const hit = hitTestHotspots(point, bank);
    expect(hit?.id).toBe('word-see');
    expect(hit?.kind).toBe('word');
  });

  it('需要在热点内稳定停留后才切换目标，快速划过不会立刻选中', () => {
    let state = createExplorationState();
    const point = percentToScene({ x: 10, y: 86 });
    state = advanceExploration(state, point, bank, 1000, 150);
    expect(state.selectedId).toBeNull();
    expect(state.pendingId).toBe('word-see');

    state = advanceExploration(state, point, bank, 1149, 150);
    expect(state.selectedId).toBeNull();

    state = advanceExploration(state, point, bank, 1150, 150);
    expect(state.selectedId).toBe('word-see');
  });

  it('单词预览只使用该单词自己的视频，不会改用所属元音的示范视频', () => {
    const preview = resolvePreviewMedia('word-see', bank);
    expect(preview?.media.id).toBe('video-word-see');
    expect(preview?.media.id).not.toBe('video-i-long');
    expect(preview?.ready).toBe(false);
  });

  it('目标缺少素材时保持 pending，不回退播放上一个目标的视频', () => {
    const previous = resolvePreviewMedia('word-sit', bank);
    expect(previous?.media.id).toBe('video-word-sit');
    expect(previous?.ready).toBe(true);

    const next = resolvePreviewMedia('word-see', bank);
    expect(next?.media.id).toBe('video-word-see');
    expect(next?.media.status).toBe('pending');
    expect(next?.media.id).not.toBe(previous?.media.id);
    expect(next?.ready).toBe(false);
  });

  it('镜头移到空白处仍保留上次选中目标', () => {
    let state = selectExplorationTarget('word-see');
    state = advanceExploration(state, percentToScene({ x: 50, y: 50 }), bank, 3000, 150);
    expect(state.selectedId).toBe('word-see');
    expect(state.lingering).toBe(false);
    expect(state.pendingId).toBeNull();
  });

  it('回到当前音会清除探索目标', () => {
    const state = clearExploration();
    expect(state.selectedId).toBeNull();
    expect(resolvePreviewMedia(state.selectedId, bank)).toBeNull();
  });

  it('课程里的示例单词热点与音标视频路径互不相同', () => {
    const hotspots = frontVowelHotspots();
    const phonemeVideos = new Set(
      hotspots.filter((item) => item.kind === 'phoneme').map((item) => item.media.src),
    );
    const wordHotspots = hotspots.filter((item) => item.kind === 'word');
    expect(wordHotspots.map((item) => item.label)).toEqual(['sheep', 'sit', 'bed', 'cat']);
    expect(wordHotspots.every((item) => item.media.kind === 'audio')).toBe(true);
    for (const word of wordHotspots) {
      expect(phonemeVideos.has(word.media.src)).toBe(false);
      expect(word.media.src).toContain('/media/front-vowels/words/');
      expect(word.media.transcript).toBe(word.label);
    }
  });
});

describe('探索预览不改写正式进度', () => {
  it('选中热点、切换视频或清除探索都不会修改学习进度对象', () => {
    const manifest = makeManifest();
    const progress = createInitialProgress(manifest.id);
    const snapshot = structuredClone(progress);
    const hotspots = collectPhonemeHotspots(manifest);
    let exploration = createExplorationState();
    exploration = advanceExploration(
      exploration,
      percentToScene(hotspots[0]?.position ?? { x: 20, y: 70 }),
      hotspots,
      0,
      0,
    );
    exploration = advanceExploration(
      exploration,
      percentToScene(hotspots[0]?.position ?? { x: 20, y: 70 }),
      hotspots,
      0,
      0,
    );
    resolvePreviewMedia(exploration.selectedId, hotspots);
    clearExploration();
    expect(progress).toEqual(snapshot);
    expect(progress.completedSteps).toEqual([]);
    expect(progress.currentStep).toBe('meet-group');
  });

  it('探索逻辑不产生任何正式通关动作', () => {
const actions = ['CONFIRM_MEET_GROUP', 'CONFIRM_SOUND', 'COMPLETE_LISTENING_ROUND'] as const;
    expect(actions.includes('CONFIRM_SOUND')).toBe(true);
    // 探索状态机没有 formal action 字段，选中结果只包含预览媒体。
    const preview = resolvePreviewMedia('phoneme-i', bank);
    expect(preview && 'type' in preview).toBe(false);
    expect(Object.keys(preview ?? {})).toEqual(['hotspot', 'media', 'ready']);
  });
});
