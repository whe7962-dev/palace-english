import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Phoneme } from '../../types/course';
import { STEP_LABELS, type ViewState } from '../../types/progress';
import { QuestionNotebook } from '../notebook/QuestionNotebook';
import { HOTSPOT_DWELL_MS, SCENE_WIDTH, type Point } from '../../domain/sceneGeometry';
import {
  advanceExploration,
  clearExploration,
  createExplorationState,
  resolvePreviewMedia,
  selectExplorationTarget,
  type ExplorationState,
  type PreviewMedia,
  type SceneHotspot,
} from '../../domain/sceneHotspots';
import {
  canActivateHotspot,
  canDragLens,
  canRevealHotspotPreview,
  type LensInteractionMode,
} from '../../domain/lensPolicy';
import { CourtyardScene } from '../courtyard/CourtyardScene';
import { GhostButton } from '../shared/UiBits';
import { SceneCompanions } from './SceneCompanions';

export interface ScenePreviewApi {
  exploration: ExplorationState;
  preview: PreviewMedia | null;
  isExploring: boolean;
  lingering: boolean;
  returnToAnchor: () => void;
  selectTarget: (hotspotId: string) => void;
  canPreview: boolean;
}

interface Props {
  lesson: {
    unitId: string;
    view: ViewState;
    itemId?: string;
    itemLabel?: string;
    mentorPhonemeId?: string;
  };
  phonemes: Phoneme[];
  hotspots: SceneHotspot[];
  anchorPhonemeId?: string | null;
  overlayLabel?: string;
  overview?: boolean;
  lensMode?: LensInteractionMode;
  overlayFooter?: ReactNode | ((api: ScenePreviewApi) => ReactNode);
  children: ReactNode | ((api: ScenePreviewApi) => ReactNode);
}

export function overlaySideForPhoneme(phoneme: Phoneme | undefined): 'left' | 'right' {
  if (phoneme && phoneme.courtyardPosition.x >= 50) {
    return 'left';
  }
  return 'right';
}

export function overlaySideForPoint(xPercent: number, current: 'left' | 'right'): 'left' | 'right' {
  if (xPercent >= 58) {
    return 'left';
  }
  if (xPercent <= 42) {
    return 'right';
  }
  return current;
}

export function SceneStage({
  lesson,
  phonemes,
  hotspots,
  anchorPhonemeId,
  overlayLabel = '学习说明',
  overview,
  lensMode = 'free-preview',
  overlayFooter,
  children,
}: Props) {
  const [exploration, setExploration] = useState(createExplorationState);
  const [resetToken, setResetToken] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const [side, setSide] = useState<'left' | 'right'>(() =>
    overlaySideForPhoneme(phonemes.find((item) => item.id === anchorPhonemeId)),
  );
  const lensPointRef = useRef<Point | null>(null);
  const canMove = canDragLens(lensMode);
  const canPreview = canRevealHotspotPreview(lensMode);
  const canHotspot = canActivateHotspot(lensMode);
  const preview = useMemo(
    () => (canPreview ? resolvePreviewMedia(exploration.selectedId, hotspots) : null),
    [canPreview, exploration.selectedId, hotspots],
  );
  const isOverview = overview ?? !anchorPhonemeId;
  const isExploring =
    canPreview &&
    Boolean(exploration.selectedId) &&
    exploration.selectedId !== `hotspot-phoneme-${anchorPhonemeId ?? ''}`;
  const exploringItem = isExploring && ['sound-learning', 'group-review', 'free-review'].includes(lesson.view.step)
    ? preview?.hotspot : undefined;
  const mentorSound = exploringItem
    ? (exploringItem.kind === 'phoneme' ? exploringItem.targetId : undefined)
    : lesson.mentorPhonemeId ?? anchorPhonemeId ?? undefined;
  const itemLabel = exploringItem?.label ?? lesson.itemLabel;
  const stepLabel = STEP_LABELS[lesson.view.step];

  useEffect(() => {
    setExploration(clearExploration());
    setResetToken((value) => value + 1);
    setSide(overlaySideForPhoneme(phonemes.find((item) => item.id === anchorPhonemeId)));
  }, [anchorPhonemeId]);

  useEffect(() => {
    if (!canPreview) {
      setExploration(clearExploration());
    }
  }, [canPreview]);

  useEffect(() => {
    if (!canPreview || !exploration.pendingId || exploration.pendingSince === null || !lensPointRef.current) {
      return;
    }
    const remaining = HOTSPOT_DWELL_MS - (Date.now() - exploration.pendingSince);
    const timer = window.setTimeout(() => {
      const point = lensPointRef.current;
      if (!point) {
        return;
      }
      setExploration((current) => advanceExploration(current, point, hotspots, Date.now()));
    }, Math.max(0, remaining));
    return () => window.clearTimeout(timer);
  }, [canPreview, exploration.pendingId, exploration.pendingSince, hotspots]);

  const returnToAnchor = () => {
    setExploration(clearExploration());
    setResetToken((value) => value + 1);
    setSide(overlaySideForPhoneme(phonemes.find((item) => item.id === anchorPhonemeId)));
  };

  const onLensMove = (point: Point) => {
    lensPointRef.current = point;
    const xPercent = (point.x / SCENE_WIDTH) * 100;
    setSide((current) => overlaySideForPoint(xPercent, current));
    if (canPreview) {
      setExploration((current) => advanceExploration(current, point, hotspots, Date.now()));
    }
  };

  const api: ScenePreviewApi = {
    exploration,
    preview,
    isExploring,
    lingering: exploration.lingering,
    returnToAnchor,
    selectTarget: (hotspotId: string) => {
      if (canPreview) {
        setExploration(selectExplorationTarget(hotspotId));
      }
    },
    canPreview,
  };

  return (
    <div
      className={`scene-stage overlay-${side}${isOverview ? ' is-overview' : ''}${collapsed ? ' is-collapsed' : ''}`}
      data-scene-stage="true"
      data-overlay-side={side}
      data-lens-mode={lensMode}
    >
      <CourtyardScene
        phonemes={phonemes}
        hotspots={hotspots}
        anchorPhonemeId={anchorPhonemeId}
        previewHotspotId={canPreview ? exploration.selectedId : null}
        resetToken={resetToken}
        showLens
        allowMove={canMove}
        allowHotspotActivate={canHotspot}
        onLensMove={onLensMove}
        onHotspotActivate={
          canHotspot ? (hotspot) => setExploration(selectExplorationTarget(hotspot.id)) : undefined
        }
        onRequestReturn={returnToAnchor}
      />
      <SceneCompanions lensMode={lensMode} canMove={canMove} onReturnToAnchor={returnToAnchor} mentorPhonemeId={mentorSound} />
      <QuestionNotebook floating scope={lesson.view.mode === 'preview' ? 'preview' : 'formal'} origin={{
        unitId: lesson.unitId,
        modeId: 'lesson-' + lesson.view.step,
        itemId: exploringItem?.targetId ?? lesson.itemId ?? lesson.view.step,
        label: itemLabel ? stepLabel + ' · ' + itemLabel : stepLabel,
      }} />
      <section
        className={`scene-overlay${collapsed ? ' is-collapsed' : ''}`}
        data-scene-overlay="true"
        aria-label={overlayLabel}
      >
        <div className="overlay-chrome">
          <GhostButton data-testid="toggle-overlay" onClick={() => setCollapsed((value) => !value)}>
            {collapsed ? '展开说明和操作' : '收起说明'}
          </GhostButton>
        </div>
        <div className="overlay-body">{typeof children === 'function' ? children(api) : children}</div>
        {overlayFooter ? (
          <div className="overlay-footer" data-testid="overlay-footer">
            {typeof overlayFooter === 'function' ? overlayFooter(api) : overlayFooter}
          </div>
        ) : null}
      </section>
    </div>
  );
}
