import { isFreeExplorationUnlocked } from './lensPolicy';
import { createInitialProgress } from './learningMachine';
import { loadProgress, resetStoredProgress, type KeyValueStore } from '../storage/progressPersistence';
import { resumeView } from './previewGuard';
import type { LearningProgress, ViewState } from '../types/progress';

export const RESET_COURSE_ACTION_LABEL = '从头开始学习';

export const RESET_COURSE_CONFIRM_TITLE = '确定要从头开始学习吗？';

export const RESET_COURSE_CONFIRM_BODY =
  '会清空本课的学习进度和成绩，从「认识本组」重新开始。放大镜会重新锁定，直到再次完成整组练习和评测。已经保存的录音会留下，以后还能回听和删除。如果正在录音还没保存，这次没保存的录音会丢失。';

export const RESET_COURSE_DONE_MESSAGE =
  '已从头开始学习。进度和成绩已清空，已保存的录音还能回听和删除。';

export const COURSE_RESET_EVENT = 'palace-english:course-reset';

export interface CourseResetRequest {
  confirmed: boolean;
  unitId: string;
  store?: KeyValueStore;
}

export interface CourseResetResult {
  changed: boolean;
  progress: LearningProgress;
  view: ViewState;
  lensUnlocked: boolean;
}

/**
 * 取消时不改任何存储。确认时只重写本课程进度键，从不调用 localStorage.clear()。
 */
export function applyCourseResetRequest(request: CourseResetRequest): CourseResetResult {
  if (!request.confirmed) {
    const progress = loadProgress(request.unitId, request.store);
    return {
      changed: false,
      progress,
      view: resumeView(progress),
      lensUnlocked: isFreeExplorationUnlocked(progress),
    };
  }
  const progress = request.store
    ? resetStoredProgress(request.unitId, request.store)
    : resetStoredProgress(request.unitId);
  return {
    changed: true,
    progress,
    view: resumeView(progress),
    lensUnlocked: isFreeExplorationUnlocked(progress),
  };
}

export function freshCourseProgress(unitId: string): LearningProgress {
  return createInitialProgress(unitId);
}
