import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { MentorPanel } from '../MentorPanel';

it('打开导师、输入问题和选音均不会自动作答，提交后才给出回复', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const reply = () => host.querySelector('[data-testid="mentor-reply"]');

  try {
    await act(() => root.render(<MentorPanel />));
    const input = host.querySelector('textarea')!;
    const select = host.querySelector('select')!;
    const submit = host.querySelector<HTMLButtonElement>('[data-testid="mentor-submit"]')!;
    expect(input.value).toBe('');
    expect(select.value).toBe('');
    expect(submit.disabled).toBe(true);
    await act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, '舌位怎样放？');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      select.value = 'ae';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(reply()).toBeNull();
    await act(() => submit.click());
    expect(reply()?.textContent).toContain('/æ/');
    await act(() => {
      select.value = 'i-long';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(reply()).toBeNull();
  } finally {
    await act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
