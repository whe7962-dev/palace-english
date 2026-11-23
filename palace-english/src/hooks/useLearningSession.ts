import { useEffect, useMemo, useRef, useState } from 'react';
import { getAssessmentService } from '../assessment';
import { appConfig } from '../config/appConfig';
import {
  applyFormalAction,
  isStepCompleted,
  type FormalAction,
  type FormalApplyResult,
} from '../domain/learningMachine';
import { evaluateMediaReadiness } from '../domain/mediaReadiness';
import { openStepView, resumeView } from '../domain/previewGuard';
import {
  nextExperienceCursor,
  prevExperienceCursor,
} from '../domain/experienceTrail';
import { COURSE_RESET_EVENT, RESET_COURSE_DONE_MESSAGE } from '../domain/courseReset';
import { stopCourseMediaPlayback } from '../domain/mediaControl';
import { loadProgress, saveProgress, resetStoredProgress } from '../storage/progressPersistence';
import type { UnitManifest } from '../types/course';
import type { StepId, ViewMode, ViewState } from '../types/progress';

export function useLearningSession(manifest: UnitManifest) {
  const [progress, setProgress] = useState(() => loadProgress(manifest));
  const [view, setView] = useState<ViewState>(() => resumeView(loadProgress(manifest)));
  const [notice, setNotice] = useState<string | null>(null);
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const lastTrailMoveAt = useRef(0);
  const phonemeCount = manifest.phonemes.length;

  const mediaReadiness = useMemo(() => evaluateMediaReadiness(manifest), [manifest]);
  const assessmentService = useMemo(() => getAssessmentService(), []);

  useEffect(() => {
    try { saveProgress(progress); }
    catch { setNotice('当前浏览器未能保存学习进度。请保持页面打开，检查浏览器存储空间。'); }
  }, [progress]);

  const formalContext = {
    manifest,
    mode: view.mode,
    assessmentConfigured: assessmentService.isConfigured(),
    mediaReadiness,
    thresholds: appConfig.thresholds,
  };

  function dispatch(action: FormalAction): FormalApplyResult {
    const result = applyFormalAction(progress, action, {
      ...formalContext,
      mode: view.mode,
    });
    if (result.applied) {
      setProgress(result.progress);
      setView(resumeView(result.progress));
      setNotice(result.message ?? null);
    } else {
      setNotice(result.message);
    }
    return result;
  }

  function goTo(step: StepId, mode: ViewMode, phonemeIndex = view.phonemeIndex): boolean {
    const result = openStepView(progress, step, mode, phonemeIndex);
    if (result.ok) {
      setView(result.view);
      // 预览/回看条已由页面顶部统一展示，这里不再重复写一条相同提示。
      setNotice(null);
      return true;
    }
    setNotice(result.message);
    return false;
  }

  function continueLearning() {
    setView(resumeView(progress));
    setNotice(null);
  }

  function viewPhoneme(index: number, asReview = true) {
    const isFormalCurrent =
      progress.currentStep === 'sound-learning' &&
      index === progress.currentPhonemeIndex &&
      !isStepCompleted(progress, 'sound-learning');
    if (isFormalCurrent && view.mode !== 'preview') {
      setView({ step: 'sound-learning', mode: 'formal', phonemeIndex: index });
      setNotice(null);
      return;
    }
    if (!asReview && view.mode === 'formal') {
      setView({ ...view, phonemeIndex: index, mode: 'formal' });
      return;
    }
    setView({
      step: 'sound-learning',
      mode: view.mode === 'preview' ? 'preview' : 'review',
      phonemeIndex: index,
    });
  }

  function canMoveExperienceTrail(): boolean {
    const now = Date.now();
    if (now - lastTrailMoveAt.current < 280) {
      return false;
    }
    lastTrailMoveAt.current = now;
    return true;
  }

  function startExperience(step: StepId, phonemeIndex = step === 'sound-learning' ? 0 : view.phonemeIndex) {
    goTo(step, 'preview', phonemeIndex);
  }

  function experienceNext() {
    if (view.mode !== 'preview' || !canMoveExperienceTrail()) {
      return false;
    }
    const next = nextExperienceCursor({ step: view.step, phonemeIndex: view.phonemeIndex }, phonemeCount);
    if (next === 'complete') {
      return false;
    }
    return goTo(next.step, 'preview', next.phonemeIndex);
  }

  function experiencePrev() {
    if (view.mode !== 'preview' || !canMoveExperienceTrail()) {
      return false;
    }
    const prev = prevExperienceCursor({ step: view.step, phonemeIndex: view.phonemeIndex }, phonemeCount);
    if (prev === 'start') {
      return false;
    }
    return goTo(prev.step, 'preview', prev.phonemeIndex);
  }

  function restartExperience() {
    lastTrailMoveAt.current = 0;
    return goTo('meet-group', 'preview', 0);
  }

  function clearNotice() {
    setNotice(null);
  }

  function resetCourse() {
    stopCourseMediaPlayback();
    window.dispatchEvent(new Event(COURSE_RESET_EVENT));
    const initial = resetStoredProgress(manifest.id);
    setProgress(initial);
    setView(resumeView(initial));
    setNotice(RESET_COURSE_DONE_MESSAGE);
    setSessionEpoch((value) => value + 1);
    return initial;
  }

  return {
    progress,
    view,
    notice,
    sessionEpoch,
    phonemeCount,
    mediaReadiness,
    assessmentService,
    thresholds: appConfig.thresholds,
    dispatch,
    goTo,
    continueLearning,
    startExperience,
    experienceNext,
    experiencePrev,
    restartExperience,
    viewPhoneme,
    clearNotice,
    resetCourse,
    setView,
  };
}

export type LearningSession = ReturnType<typeof useLearningSession>;
