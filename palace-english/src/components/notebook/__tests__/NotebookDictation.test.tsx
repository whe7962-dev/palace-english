import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { startLocalDictation } from '../../../speech/localDictation';
import { NotebookDictation } from '../NotebookDictation';

vi.mock('../../../speech/localDictation', () => ({
  probeLocalDictation: vi.fn().mockResolvedValue('available'),
  installLocalDictation: vi.fn(),
  startLocalDictation: vi.fn(),
}));

it('结束听写后无回调会释放锁定，旧会话的迟到结果不影响重试', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const first = { stop: vi.fn(), abort: vi.fn() };
  const second = { stop: vi.fn(), abort: vi.fn() };
  const start = vi.mocked(startLocalDictation).mockReturnValueOnce(first).mockReturnValueOnce(second);
  const onCandidate = vi.fn(), onInsert = vi.fn(), onPending = vi.fn();
  const host = document.createElement('div');
  const root = createRoot(host);
  const button = (name: string) => host.querySelector<HTMLButtonElement>(`[data-testid="notebook-voice-${name}"]`);

  try {
    await act(() => root.render(<NotebookDictation disabled={false} candidate="" onCandidateChange={onCandidate}
      onInsert={onInsert} onPendingChange={onPending} />));
    await act(async () => { button('toggle')!.click(); });
    await act(() => button('start')!.click());
    const old = start.mock.calls[0][0];
    await act(() => button('stop')!.click());
    expect(first.stop).toHaveBeenCalledOnce();
    await act(() => { vi.advanceTimersByTime(9999); });
    expect(first.abort).not.toHaveBeenCalled();
    expect(onPending).toHaveBeenLastCalledWith(true);

    await act(() => { vi.advanceTimersByTime(1); });
    expect(first.abort).toHaveBeenCalledOnce();
    expect(host.querySelector('[role="status"]')?.textContent).toContain('没有返回转写');
    expect(onPending).toHaveBeenLastCalledWith(false);
    const retry = Array.from(host.querySelectorAll('button')).find(el => el.textContent === '重新检查');
    expect(retry?.disabled).toBe(false);
    await act(async () => { retry!.click(); });
    await act(() => button('start')!.click());
    await act(() => {
      old.onFinal('前一次迟到的转写');
      old.onError('no-speech');
      old.onEnd();
    });
    expect(onPending).toHaveBeenLastCalledWith(true);
    expect(button('stop')?.disabled).toBe(false);
    expect(host.querySelector('[data-testid="notebook-voice-transcript"]')).toBeNull();
    expect(onCandidate).not.toHaveBeenCalled();
    expect(onInsert).not.toHaveBeenCalled();
    await act(() => button('cancel')!.click());
    expect(second.abort).toHaveBeenCalledOnce();
    expect(onPending).toHaveBeenLastCalledWith(false);
  } finally {
    await act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  }
});
