import { createContext, useContext, type ReactNode } from 'react';

export interface CourseActions {
  requestRestart: () => void;
  openRecordings: () => void;
}

const CourseActionsContext = createContext<CourseActions | null>(null);

export function CourseActionsProvider({
  value,
  children,
}: {
  value: CourseActions;
  children: ReactNode;
}) {
  return <CourseActionsContext.Provider value={value}>{children}</CourseActionsContext.Provider>;
}

export function useCourseActions(): CourseActions {
  return (
    useContext(CourseActionsContext) ?? {
      requestRestart: () => {},
      openRecordings: () => {},
    }
  );
}
