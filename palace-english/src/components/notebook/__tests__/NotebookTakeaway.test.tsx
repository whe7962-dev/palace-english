import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NotebookTakeaway } from '../NotebookTakeaway';
import { QuestionNotebook } from '../QuestionNotebook';

const content = {
  text: '我想再比较一下嘴形。',
  speechCandidate: '还没确认的一句话',
  strokes: [[{ x: 20, y: 30 }]],
};
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
function button(testId: string) {
  return document.querySelector<HTMLButtonElement>('[data-testid="' + testId + '"]')!;
}

it('浮动窗口支持 Escape 收起并将焦点送回原按钮', async () => {
  await act(() => root.render(<QuestionNotebook scope="preview" floating />));
  const trigger = button('notebook-toggle');
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  await act(() => trigger.click());
  button('notebook-close').focus();
  await act(() => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(trigger);
  await act(() => trigger.click());
  await act(() => button('notebook-close').click());
  expect(document.activeElement).toBe(trigger);
});

it('使用者点击后仅复制笔记正文及位置，拒绝剪贴板权限时提供可选文本', async () => {
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('denied'));
  vi.stubGlobal('navigator', Object.create(navigator, { clipboard: { value: { writeText } } }));
  await act(() => root.render(<NotebookTakeaway location="听辨 · 第 2 题" content={content} />));
  expect(writeText).not.toHaveBeenCalled();
  await act(async () => button('notebook-copy').click());
  const expected = '听辨 · 第 2 题\n' + content.text;
  expect(writeText).toHaveBeenCalledWith(expected);
  await act(async () => button('notebook-copy').click());
  const manual = host.querySelector<HTMLTextAreaElement>('[data-testid="notebook-copy-fallback"]')!;
  expect(manual.value).toBe(expected);
  expect(manual.selectionEnd - manual.selectionStart).toBe(expected.length);
});

it('仅有手写笔记时可导出含学习位置和单点笔画的本机 PNG', async () => {
  const ctx = { scale: vi.fn(), fillRect: vi.fn(), fillText: vi.fn(), translate: vi.fn(),
    beginPath: vi.fn(), arc: vi.fn(), fill: vi.fn() };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,cG5n');
  let download = '';
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    download = this.download;
    expect(this.href.startsWith('data:image/png;')).toBe(true);
  });
  await act(() => root.render(<NotebookTakeaway location="整组回顾" content={{ text: '', strokes: content.strokes }} />));
  expect(button('notebook-copy')).toBeNull();
  expect(click).not.toHaveBeenCalled();
  await act(() => button('notebook-export-ink').click());
  expect(download).toBe('随手记-手写.png');
  expect(ctx.fillText).toHaveBeenCalledWith('整组回顾', 16, 28, 480);
  expect(ctx.arc).toHaveBeenCalled();
});
