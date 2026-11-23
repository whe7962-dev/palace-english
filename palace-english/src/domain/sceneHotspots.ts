import type { MediaRef, UnitManifest } from '../types/course';
import { HOTSPOT_DWELL_MS, distance, percentToScene, type Point } from './sceneGeometry';

export type HotspotKind = 'phoneme' | 'word';

export interface SceneHotspot {
  id: string;
  kind: HotspotKind;
  /** 对应音标或单词条目的 id，用于取说明；播放本热点绑定的音频或视频。 */
  targetId: string;
  label: string;
  official: boolean;
  /** 0–100 场景相对坐标 */
  position: Point;
  /** 以场景 viewBox 计的命中半径 */
  hitRadius: number;
  media: MediaRef;
  caption?: string;
}

export interface ExplorationState {
  selectedId: string | null;
  /** 已进入但尚未稳定停留的热点 */
  pendingId: string | null;
  pendingSince: number | null;
  /** 镜心是否仍在当前选中热点内 */
  lingering: boolean;
}

export function createExplorationState(): ExplorationState {
  return {
    selectedId: null,
    pendingId: null,
    pendingSince: null,
    lingering: false,
  };
}

export function hitTestHotspot(point: Point, hotspot: SceneHotspot): boolean {
  const center = percentToScene(hotspot.position);
  return distance(point, center) <= hotspot.hitRadius;
}

/** 重叠时取离镜心更近的热点，不把单词热点并到音标上。 */
export function hitTestHotspots(point: Point, hotspots: readonly SceneHotspot[]): SceneHotspot | null {
  let best: SceneHotspot | null = null;
  let bestDistance = Infinity;
  for (const hotspot of hotspots) {
    if (!hitTestHotspot(point, hotspot)) {
      continue;
    }
    const d = distance(point, percentToScene(hotspot.position));
    if (d < bestDistance) {
      best = hotspot;
      bestDistance = d;
    }
  }
  return best;
}

/**
 * 镜心进入热点后需稳定停留才切换，避免快速拖过时连续重载。
 * 离开热点时保留上次选中目标，不自动清空。
 */
export function advanceExploration(
  state: ExplorationState,
  point: Point,
  hotspots: readonly SceneHotspot[],
  now: number,
  dwellMs = HOTSPOT_DWELL_MS,
): ExplorationState {
  const hit = hitTestHotspots(point, hotspots);
  if (!hit) {
    return {
      ...state,
      pendingId: null,
      pendingSince: null,
      lingering: false,
    };
  }
  if (hit.id === state.selectedId) {
    return {
      ...state,
      pendingId: null,
      pendingSince: null,
      lingering: true,
    };
  }
  if (state.pendingId === hit.id && state.pendingSince !== null) {
    if (now - state.pendingSince >= dwellMs) {
      return {
        selectedId: hit.id,
        pendingId: null,
        pendingSince: null,
        lingering: true,
      };
    }
    return { ...state, lingering: false };
  }
  return {
    ...state,
    pendingId: hit.id,
    pendingSince: now,
    lingering: false,
  };
}

export function selectExplorationTarget(hotspotId: string): ExplorationState {
  return {
    selectedId: hotspotId,
    pendingId: null,
    pendingSince: null,
    lingering: true,
  };
}

export function clearExploration(): ExplorationState {
  return createExplorationState();
}

export interface PreviewMedia {
  hotspot: SceneHotspot;
  media: MediaRef;
  ready: boolean;
}

/**
 * 只返回该目标绑定的媒体。没有配套素材时保持 pending，
 * 保留此目标的就绪状态。
 */
export function resolvePreviewMedia(
  selectedId: string | null,
  hotspots: readonly SceneHotspot[],
): PreviewMedia | null {
  if (!selectedId) {
    return null;
  }
  const hotspot = hotspots.find((item) => item.id === selectedId);
  if (!hotspot) {
    return null;
  }
  const ready = hotspot.media.status === 'ready' && Boolean(hotspot.media.src);
  return { hotspot, media: hotspot.media, ready };
}

export function collectPhonemeHotspots(manifest: UnitManifest): SceneHotspot[] {
  return [...manifest.phonemes]
    .sort((a, b) => a.order - b.order)
    .map((phoneme) => ({
      id: `hotspot-phoneme-${phoneme.id}`,
      kind: 'phoneme' as const,
      targetId: phoneme.id,
      label: phoneme.teachingIpa,
      official: true,
      position: phoneme.courtyardPosition,
      hitRadius: 52,
      media: phoneme.demoVideo,
      caption: `${phoneme.teachingIpa} 示范`,
    }));
}
