import { afterEach, describe, expect, it, vi } from 'vitest';
import * as storage from '../../../storage/questionNotebook';
import { getNotebookSession, targetId, type EditorTarget } from '../notebookSession';

const session = getNotebookSession('preview');
const target = (): EditorTarget => ({
  origin: { unitId: 'test', modeId: 'read', itemId: crypto.randomUUID(), label: '按类提示朗读' }, editing: null,
});
const content = (text: string): storage.NotebookContent => ({ text, strokes: [] });
afterEach(() => { vi.restoreAllMocks(); });

describe('疑问窗的本机草稿', () => {
  it('在换题和快速连续输入时各留最后一版，擦空新草稿后移除该项', async () => {
    const a = target(), b = target();
    session.change(a, content('开口'));
    session.change(b, content('舌位'));
    session.change(a, content('开口多大？'));
    await session.refresh();
    const draft = (t: EditorTarget) => session.drafts.find(row => row.id === targetId(t));
    expect(draft(a)?.content.text).toBe('开口多大？');
    expect(draft(b)?.content.text).toBe('舌位');
    session.change(a, content(''));
    await session.refresh();
    expect(draft(a)).toBeUndefined();
    expect(draft(b)?.content.text).toBe('舌位');
  });

  it('提交失败保留文字和笔迹，重试后只记一条', async () => {
    const item = target();
    const ink = { text: '这个符号', strokes: [[{ x: 10, y: 5 }]] };
    session.change(item, ink);
    await session.refresh();
    vi.spyOn(storage, 'submitNotebookDraft').mockRejectedValueOnce(new Error('disk full'));
    expect(await session.submit(item, false)).toBe(false);
    expect(session.unsaved.get(targetId(item))?.error).toBe('write');
    expect(session.content(item)).toEqual(ink);
    session.change(item, session.content(item));
    expect(await session.submit(item, false)).toBe(true);
    const result = await storage.listNotebook('preview');
    expect(result.notes.filter(row => row.origin.itemId === item.origin.itemId)).toHaveLength(1);
    expect(result.notes.find(row => row.origin.itemId === item.origin.itemId)?.content).toEqual(ink);
    expect(result.drafts.find(row => row.id === targetId(item))).toBeUndefined();
  });

  it('跨标签页冲突时可以另存，保留另一页的草稿和本页的手写', async () => {
    const item = target();
    session.change(item, content('初稿'));
    await session.refresh();
    const draft = session.drafts.find(row => row.id === targetId(item))!;
    await storage.saveNotebookDraft('preview', item.origin, content('另一页的修改'), draft.revision);
    const ink = { text: '本页要留下的字', strokes: [[{ x: 6, y: 3 }]] };
    session.change(item, ink);
    await session.refresh();
    expect(session.unsaved.get(targetId(item))?.error).toBe('conflict');
    expect(await session.submit(item, true)).toBe(true);
    const result = await storage.listNotebook('preview');
    expect(result.drafts.find(row => row.id === draft.id)?.content.text).toBe('另一页的修改');
    expect(result.notes.find(row => row.origin.itemId === item.origin.itemId)?.content).toEqual(ink);
  });

  it('只说了尚待确认的文字也能在换题后恢复，取消后移除空白草稿', async () => {
    const item = target();
    session.change(item, { ...content(''), speechCandidate: '嘴角要放松吗' });
    await session.refresh();
    const draft = session.drafts.find(row => row.id === targetId(item))!;
    expect(draft.content.text).toBe('');
    expect(draft.content.speechCandidate).toBe('嘴角要放松吗');
    session.change(item, content(''));
    await session.refresh();
    expect(session.drafts.some(row => row.id === targetId(item))).toBe(false);
  });
});
