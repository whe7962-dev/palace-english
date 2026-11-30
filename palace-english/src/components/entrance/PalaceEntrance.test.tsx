import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { PalaceEntrance } from './PalaceEntrance';

it.each([1, 3])('从宫门进入课程（点击 %i 次）', async (presses) => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const oldHash = window.location.hash;
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    window.location.hash = 'entrance';
    await act(() => root.render(<PalaceEntrance />));
    const button = host.querySelector('button')!;
    await act(() => button.click());
    expect(host.querySelector('.palace-door.is-opening')).toBeTruthy();
    expect(window.location.hash).toBe('#entrance');
    await act(() => {
      if (presses === 3) {
        button.click();
        button.click();
      } else {
        vi.advanceTimersByTime(900);
      }
    });
    expect(window.location.hash).toBe('#lesson');
  } finally {
    await act(() => root.unmount());
    window.location.hash = oldHash;
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
