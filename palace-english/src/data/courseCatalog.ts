import { frontVowelsUnit } from './frontVowelsUnit';
import { phonemeChart } from './phonemeChart';
import type { UnitManifest } from '../types/course';
import { LATER_MODES, type ComprehensiveConfig } from '../domain/comprehensive';

// Only attach a group here when its lessons and media have been integrated.
export const publishedUnits: readonly UnitManifest[] = [frontVowelsUnit];

export const comprehensiveCourse: ComprehensiveConfig = {
  catalogVersion: 'course-chart-48-v1',
  laterOrder: LATER_MODES,
  categoryExemptIds: phonemeChart.filter(sound => sound.groupNavigationOnly).map(sound => sound.id),
  soundIds: phonemeChart.map(sound => sound.id),
};
