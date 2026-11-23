export const SCENE_WIDTH = 800;
export const SCENE_HEIGHT = 540;
export const LENS_RADIUS = 86;
export const LENS_ZOOM = 1.55;
export const LENS_KEYBOARD_STEP = 18;
export const HOTSPOT_DWELL_MS = 150;

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  width: number;
  height: number;
}

export interface ViewportRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** 把 0–100 的课程坐标转到场景 viewBox。 */
export function percentToScene(position: Point): Point {
  return {
    x: (position.x / 100) * SCENE_WIDTH,
    y: (position.y / 100) * SCENE_HEIGHT,
  };
}

/** 把放大镜中心限制在场景内，圆镜不会越出画面。 */
export function clampLensPosition(point: Point, radius = LENS_RADIUS): Point {
  return {
    x: clamp(point.x, radius, SCENE_WIDTH - radius),
    y: clamp(point.y, radius, SCENE_HEIGHT - radius),
  };
}

export function moveLensBy(point: Point, delta: Point, radius = LENS_RADIUS): Point {
  return clampLensPosition({ x: point.x + delta.x, y: point.y + delta.y }, radius);
}

/**
 * 将浏览器坐标映射到 viewBox。
 * 场景使用 preserveAspectRatio="xMidYMid slice"（覆盖裁切），镜内镜外必须用同一套算法。
 */
export function mapClientToScene(
  client: Point,
  viewport: ViewportRect,
  mode: 'slice' | 'meet' = 'slice',
  yAlign: 'middle' | 'max' = 'middle',
): Point {
  if (viewport.width <= 0 || viewport.height <= 0) {
    return { x: SCENE_WIDTH / 2, y: SCENE_HEIGHT / 2 };
  }
  const scale =
    mode === 'slice'
      ? Math.max(viewport.width / SCENE_WIDTH, viewport.height / SCENE_HEIGHT)
      : Math.min(viewport.width / SCENE_WIDTH, viewport.height / SCENE_HEIGHT);
  const displayWidth = SCENE_WIDTH * scale;
  const displayHeight = SCENE_HEIGHT * scale;
  const offsetX = viewport.left + (viewport.width - displayWidth) / 2;
  const offsetY =
    yAlign === 'max'
      ? viewport.top + viewport.height - displayHeight
      : viewport.top + (viewport.height - displayHeight) / 2;
  return {
    x: (client.x - offsetX) / scale,
    y: (client.y - offsetY) / scale,
  };
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
