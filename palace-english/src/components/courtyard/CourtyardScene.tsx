import { useEffect, useId, useRef, useState } from 'react';
import basketballBear from '../../assets/courtyard/basketball-bear.webp';
import fanWolf from '../../assets/courtyard/fan-wolf.webp';
import lanternLamb from '../../assets/courtyard/lantern-lamb.webp';
import umbrellaSquirrel from '../../assets/courtyard/umbrella-squirrel.webp';
import type { Phoneme } from '../../types/course';
import {
  LENS_KEYBOARD_STEP,
  LENS_RADIUS,
  LENS_ZOOM,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  clampLensPosition,
  mapClientToScene,
  moveLensBy,
  percentToScene,
  type Point,
} from '../../domain/sceneGeometry';
import type { SceneHotspot } from '../../domain/sceneHotspots';

interface PhonemeIllustration {
  src: string;
  x: number;
  y: number;
  width: number;
  height: number;
  feetX: number;
}

// Keep each prop's IPA inside the focused lens and the character above the lower scene edge.
const phonemeIllustrations: Partial<Record<string, PhonemeIllustration>> = {
  'i-long': { src: lanternLamb, x: -76, y: -87, width: 108, height: 112, feetX: -44 },
  'i-short': { src: fanWolf, x: -29, y: -50, width: 88, height: 116, feetX: 11 },
  'e-mid': { src: basketballBear, x: -32, y: -68, width: 110, height: 118, feetX: 18 },
  ae: { src: umbrellaSquirrel, x: -42, y: -63, width: 79, height: 86, feetX: 0 },
};

interface Props {
  phonemes: Phoneme[];
  hotspots?: SceneHotspot[];
  /** 正式学习当前应聚焦的音；教学推进时放大镜会回到这里。 */
  anchorPhonemeId?: string | null;
  /** 当前探索预览的热点，仅用于高亮，不代表正式进度。 */
  previewHotspotId?: string | null;
  /** 递增后把放大镜送回当前音并结束自由探索位移。 */
  resetToken?: number;
  /** 是否绘制放大镜。锁定阶段仍显示，只由系统定位。 */
  showLens?: boolean;
  allowMove?: boolean;
  allowHotspotActivate?: boolean;
  onLensMove?: (point: Point) => void;
  onHotspotActivate?: (hotspot: SceneHotspot) => void;
  onRequestReturn?: () => void;
}

function ease(progress: number) {
  return progress < 0.5 ? 2 * progress * progress : 1 - (2 - 2 * progress) ** 2 / 2;
}

function anchorPoint(phonemes: Phoneme[], anchorPhonemeId?: string | null): Point {
  const focused = phonemes.find((item) => item.id === anchorPhonemeId);
  return focused ? percentToScene(focused.courtyardPosition) : { x: SCENE_WIDTH / 2, y: SCENE_HEIGHT / 2 };
}

export function CourtyardScene({
  phonemes,
  hotspots = [],
  anchorPhonemeId,
  previewHotspotId,
  resetToken = 0,
  showLens = true,
  allowMove = true,
  allowHotspotActivate = true,
  onLensMove,
  onHotspotActivate,
  onRequestReturn,
}: Props) {
  const clipId = useId().replace(/:/g, '');
  const svgRef = useRef<SVGSVGElement>(null);
  const lensRef = useRef<Point>(anchorPoint(phonemes, anchorPhonemeId));
  const [lens, setLens] = useState<Point>(lensRef.current);
  const [dragging, setDragging] = useState(false);
  const dragMoved = useRef(false);
  const pointerIdRef = useRef<number | null>(null);
  const skipClickRef = useRef(false);
  const animationGen = useRef(0);

  const updateLens = (point: Point, report: boolean) => {
    const next = clampLensPosition(point);
    lensRef.current = next;
    setLens(next);
    if (report) {
      onLensMove?.(next);
    }
  };

  useEffect(() => {
    const target = anchorPoint(phonemes, anchorPhonemeId);
    const start = lensRef.current;
    const startedAt = performance.now();
    const duration = 700;
    const gen = animationGen.current + 1;
    animationGen.current = gen;
    let frame = 0;
    const tick = (now: number) => {
      if (animationGen.current !== gen) {
        return;
      }
      const progress = Math.min(1, (now - startedAt) / duration);
      const value = ease(progress);
      updateLens(
        {
          x: start.x + (target.x - start.x) * value,
          y: start.y + (target.y - start.y) * value,
        },
        false,
      );
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        onLensMove?.(lensRef.current);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => {
      animationGen.current += 1;
      cancelAnimationFrame(frame);
    };
  }, [anchorPhonemeId, resetToken]);

  const clientToLens = (clientX: number, clientY: number): Point | null => {
    const svg = svgRef.current;
    if (!svg) {
      return null;
    }
    const rect = svg.getBoundingClientRect();
    return clampLensPosition(
      mapClientToScene({ x: clientX, y: clientY }, rect, 'slice'),
    );
  };

  const endDrag = (element: Element | null) => {
    const pointerId = pointerIdRef.current;
    if (pointerId !== null && element instanceof Element && element.hasPointerCapture(pointerId)) {
      element.releasePointerCapture(pointerId);
    }
    pointerIdRef.current = null;
    setDragging(false);
    if (dragMoved.current) {
      skipClickRef.current = true;
      window.setTimeout(() => {
        skipClickRef.current = false;
      }, 0);
    }
    dragMoved.current = false;
  };

  const onLensPointerDown = (event: React.PointerEvent<SVGGElement>) => {
    if (!allowMove || event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    pointerIdRef.current = event.pointerId;
    dragMoved.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
    animationGen.current += 1;
    setDragging(true);
    const point = clientToLens(event.clientX, event.clientY);
    if (point) {
      updateLens(point, true);
    }
  };

  const onLensPointerMove = (event: React.PointerEvent<SVGGElement>) => {
    if (!dragging || pointerIdRef.current !== event.pointerId) {
      return;
    }
    event.preventDefault();
    const point = clientToLens(event.clientX, event.clientY);
    if (!point) {
      return;
    }
    if (Math.hypot(point.x - lensRef.current.x, point.y - lensRef.current.y) > 2) {
      dragMoved.current = true;
    }
    updateLens(point, true);
  };

  const onLensPointerEnd = (event: React.PointerEvent<SVGGElement>) => {
    if (pointerIdRef.current !== event.pointerId) {
      return;
    }
    endDrag(event.currentTarget);
  };

  const onLensKeyDown = (event: React.KeyboardEvent<SVGGElement>) => {
    if (!allowMove) {
      return;
    }
    const steps: Record<string, Point> = {
      ArrowLeft: { x: -LENS_KEYBOARD_STEP, y: 0 },
      ArrowRight: { x: LENS_KEYBOARD_STEP, y: 0 },
      ArrowUp: { x: 0, y: -LENS_KEYBOARD_STEP },
      ArrowDown: { x: 0, y: LENS_KEYBOARD_STEP },
    };
    const delta = steps[event.key];
    if (delta) {
      event.preventDefault();
      updateLens(moveLensBy(lensRef.current, delta), true);
      return;
    }
    if (event.key === 'Home' || event.key === 'Escape') {
      event.preventDefault();
      onRequestReturn?.();
    }
  };

  const wordHotspots = hotspots.filter((item) => item.kind === 'word');
  const activateFromClick = (hotspot: SceneHotspot) => {
    if (skipClickRef.current) {
      return;
    }
    onHotspotActivate?.(hotspot);
  };

  return (
    <div className={`courtyard${dragging ? ' is-dragging' : ''}`} aria-label="前元音庭院总览">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}`}
        preserveAspectRatio="xMidYMid slice"
        role="img"
      >
        <title>童话庭院中四个前元音和示例单词的位置</title>
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f8f4e8" />
            <stop offset="100%" stopColor="#dcead8" />
          </linearGradient>
          <linearGradient id="roof" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8d3f36" />
            <stop offset="100%" stopColor="#6c2f2a" />
          </linearGradient>
          <clipPath id={clipId}>
            <circle cx={lens.x} cy={lens.y} r={LENS_RADIUS} />
          </clipPath>
        </defs>
        <Scene
          phonemes={phonemes}
          hotspots={wordHotspots}
          anchorPhonemeId={anchorPhonemeId}
          previewHotspotId={previewHotspotId}
          onActivate={allowHotspotActivate ? activateFromClick : undefined}
        />
        {showLens ? (
          <>
            <g clipPath={`url(#${clipId})`} style={{ pointerEvents: 'none' }} aria-hidden="true">
              <g transform={`translate(${lens.x} ${lens.y}) scale(${LENS_ZOOM}) translate(${-lens.x} ${-lens.y})`}>
                <Scene
                  phonemes={phonemes}
                  hotspots={wordHotspots}
                  anchorPhonemeId={anchorPhonemeId}
                  previewHotspotId={previewHotspotId}
                />
              </g>
            </g>
            <g
              className="lens-control"
              style={{ cursor: allowMove ? (dragging ? 'grabbing' : 'grab') : 'default' }}
              tabIndex={allowMove ? 0 : -1}
              role="img"
              aria-label={
                allowMove
                  ? '可拖动的放大镜，在庭院里探索。方向键移动，Home 或 Escape 回到当前音。'
                  : '放大镜由系统定位到当前教学音。完成本组练习和评测后可自由探索。'
              }
              onPointerDown={onLensPointerDown}
              onPointerMove={onLensPointerMove}
              onPointerUp={onLensPointerEnd}
              onPointerCancel={onLensPointerEnd}
              onLostPointerCapture={() => endDrag(null)}
              onKeyDown={onLensKeyDown}
            >
              <circle cx={lens.x} cy={lens.y} r={LENS_RADIUS + 10} fill="transparent" />
              <circle className="lens-ring" cx={lens.x} cy={lens.y} r={LENS_RADIUS} />
              <circle className="lens-shine" cx={lens.x - 24} cy={lens.y - 24} r="58" />
              <path
                d={`M ${lens.x + 62} ${lens.y + 62} L ${lens.x + 108} ${lens.y + 118}`}
                stroke="#8d6b32"
                strokeWidth="14"
                strokeLinecap="round"
              />
              <circle cx={lens.x + 112} cy={lens.y + 124} r="8" fill="#c4a05a" stroke="#8d6b32" strokeWidth="2" />
            </g>
          </>
        ) : null}
      </svg>
    </div>
  );
}

interface SceneProps {
  phonemes: Phoneme[];
  hotspots: SceneHotspot[];
  anchorPhonemeId?: string | null;
  previewHotspotId?: string | null;
  onActivate?: (hotspot: SceneHotspot) => void;
}

function Scene({ phonemes, hotspots, anchorPhonemeId, previewHotspotId, onActivate }: SceneProps) {
  return (
    <g>
      <rect width={SCENE_WIDTH} height={SCENE_HEIGHT} fill="url(#sky)" />
      <path d="M0 250 C 140 210, 230 230, 320 200 C 430 164, 520 210, 800 180 L 800 540 L 0 540 Z" fill="#cfe0c6" />
      <path d="M0 310 C 180 270, 300 300, 430 260 C 560 220, 670 280, 800 250 L 800 540 L 0 540 Z" fill="#b7d0ad" />
      <ellipse cx="400" cy="355" rx="78" ry="28" fill="#9ec4c0" opacity="0.9" />
      <ellipse cx="400" cy="350" rx="54" ry="16" fill="#d5ebe8" opacity="0.55" />
      <path
        d="M400 540 C 370 500, 340 470, 330 420 C 320 360, 350 340, 400 338 C 450 340, 480 360, 470 420 C 460 470, 430 500, 400 540"
        fill="#e7d7b4"
        stroke="#d2c09a"
        strokeWidth="3"
      />
      <g transform="translate(336 96)">
        <path d="M12 86 L128 86 L118 70 L22 70 Z" fill="#f3e6c8" stroke="#cbb790" strokeWidth="2" />
        <path d="M0 70 L70 18 L140 70 Z" fill="url(#roof)" />
        <path d="M20 70 L70 28 L120 70" fill="none" stroke="#f1d2a6" strokeWidth="2" />
        <rect x="58" y="92" width="24" height="28" fill="#6d4b32" />
        <rect x="32" y="84" width="18" height="18" fill="#8fb8c8" />
        <rect x="92" y="84" width="18" height="18" fill="#8fb8c8" />
        <path d="M-6 70 L146 70" stroke="#6c2f2a" strokeWidth="5" strokeLinecap="round" />
      </g>
      <g fill="#5f8f5e">
        <ellipse cx="120" cy="300" rx="40" ry="54" />
        <ellipse cx="168" cy="320" rx="34" ry="46" />
        <ellipse cx="670" cy="290" rx="48" ry="62" />
        <ellipse cx="720" cy="320" rx="36" ry="50" />
      </g>
      <g stroke="#3e6a42" strokeWidth="8" strokeLinecap="round">
        <path d="M122 350 L122 410" />
        <path d="M670 350 L670 420" />
      </g>
      <g fill="#d37d7a">
        <circle cx="108" cy="268" r="5" />
        <circle cx="140" cy="250" r="4" />
        <circle cx="690" cy="250" r="5" />
        <circle cx="650" cy="236" r="4" />
      </g>
      <path d="M40 470 C 120 450, 180 500, 250 470" fill="none" stroke="#7fa37a" strokeWidth="7" />
      <path d="M560 480 C 620 450, 690 500, 770 460" fill="none" stroke="#7fa37a" strokeWidth="7" />
      {hotspots.map((item) => {
        const point = percentToScene(item.position);
        const active = previewHotspotId === item.id;
        return (
          <g
            key={item.id}
            transform={`translate(${point.x} ${point.y})`}
            role={onActivate ? 'button' : undefined}
            tabIndex={onActivate ? 0 : undefined}
            style={{ cursor: onActivate ? 'pointer' : 'default' }}
            onClick={() => onActivate?.(item)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onActivate?.(item);
              }
            }}
          >
            <rect
              x="-28"
              y="-16"
              width="56"
              height="28"
              rx="8"
              fill={active ? '#f4efe0' : '#fff8ea'}
              stroke={active ? '#2f6b4f' : '#c4a05a'}
              strokeWidth="2"
            />
            <text className="word-spot-label" textAnchor="middle" y="5">
              {item.label}
            </text>
          </g>
        );
      })}
      {phonemes.map((phoneme) => {
        const point = percentToScene(phoneme.courtyardPosition);
        const illustration = phonemeIllustrations[phoneme.id];
        const active = phoneme.id === anchorPhonemeId || previewHotspotId === `hotspot-phoneme-${phoneme.id}`;
        const selfHotspot: SceneHotspot = {
          id: `hotspot-phoneme-${phoneme.id}`,
          kind: 'phoneme',
          targetId: phoneme.id,
          label: phoneme.teachingIpa,
          official: true,
          position: phoneme.courtyardPosition,
          hitRadius: 52,
          media: phoneme.demoVideo,
        };
        return (
          <g
            key={phoneme.id}
            transform={`translate(${point.x} ${point.y})`}
            role={onActivate ? 'button' : undefined}
            aria-label={onActivate ? phoneme.teachingIpa : undefined}
            tabIndex={onActivate ? 0 : undefined}
            style={{ cursor: onActivate ? 'pointer' : 'default' }}
            onClick={() => onActivate?.(selfHotspot)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onActivate?.(selfHotspot);
              }
            }}
          >
            {illustration ? (
              <>
                <ellipse
                  cx={illustration.feetX}
                  cy={illustration.y + illustration.height - 5}
                  rx="28"
                  ry="6"
                  fill={active ? '#d2b579' : 'rgba(70, 60, 40, 0.15)'}
                />
                <image
                  href={illustration.src}
                  x={illustration.x}
                  y={illustration.y}
                  width={illustration.width}
                  height={illustration.height}
                />
              </>
            ) : (
              <>
                <ellipse cy="28" rx="36" ry="10" fill="rgba(70, 60, 40, 0.18)" />
                <path d="M-28 16 L-22 -30 L22 -30 L28 16 Z" fill={active ? '#f4efe0' : '#efe4c8'} stroke="#b79b68" strokeWidth="3" />
                <path d="M-22 -30 L0 -42 L22 -30" fill="#d7c398" stroke="#b79b68" strokeWidth="3" />
                <text className="spot-label" textAnchor="middle" y="2">
                  {phoneme.teachingIpa}
                </text>
              </>
            )}
          </g>
        );
      })}
    </g>
  );
}
