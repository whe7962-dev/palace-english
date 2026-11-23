import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import {
  discardNotebookDraft, listNotebook, NotebookConflictError, notebookDraftId,
  saveNotebookCopy, saveNotebookDraft, submitNotebookDraft,
  type NotebookContent, type NotebookOrigin,
} from '../questionNotebook';

const origin: NotebookOrigin = { unitId: 'front-vowels', modeId: 'listen', itemId: 'clip-7', label: '听辨练习' };
const content: NotebookContent = { text: '这个音的舌头放在哪里？', strokes: [[{ x: 2, y: 4 }]] };

describe('本机疑问本', () => {
  beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('实际题号决定草稿归属；保存后可以另记一条、也可以只画一个点', async () => {
    const first = await saveNotebookDraft('preview', origin, content, null);
    const secondOrigin = { ...origin, itemId: 'clip-8' };
    const other = await saveNotebookDraft('preview', secondOrigin, content, null);
    expect(first.id).toBe(notebookDraftId({ ...origin, label: '刷新后的新题号显示' }));
    expect(other.id).not.toBe(first.id);
    const note = await submitNotebookDraft('preview', first.id, first.revision);
    expect(note.content).toEqual(content);
    expect((await listNotebook('preview')).drafts).toEqual([other]);
    const sketch = await saveNotebookDraft('preview', origin, { text: '', strokes: content.strokes }, null);
    const savedSketch = await submitNotebookDraft('preview', sketch.id, sketch.revision);
    expect(savedSketch.id).not.toBe(note.id);
    expect((await listNotebook('preview')).notes).toHaveLength(2);
  });

  it('同一题目的正式与体验草稿、条目和修改目标均隔离', async () => {
    const formal = await saveNotebookDraft('formal', origin, content, null);
    const preview = await saveNotebookDraft('preview', origin, content, null);
    expect((await listNotebook('formal')).drafts).toEqual([formal]);
    expect((await listNotebook('preview')).drafts).toEqual([preview]);
    await expect(submitNotebookDraft('formal', preview.id, preview.revision)).rejects.toBeInstanceOf(NotebookConflictError);
    const saved = await submitNotebookDraft('preview', preview.id, preview.revision);
    await expect(saveNotebookDraft('formal', origin, content, null, saved)).rejects.toBeInstanceOf(NotebookConflictError);
    await expect(saveNotebookDraft('preview', { ...origin, itemId: 'different' }, content, null, saved)).rejects.toBeInstanceOf(NotebookConflictError);
    expect(await listNotebook('formal')).toEqual({ notes: [], drafts: [formal] });
  });

  it('并发初次写同一个草稿只接纳一次，重复提交或过期的撤回都不会改写新内容', async () => {
    const attempts = await Promise.allSettled([
      saveNotebookDraft('preview', origin, content, null),
      saveNotebookDraft('preview', origin, { text: '另外一个页面', strokes: [] }, null),
    ]);
    expect(attempts.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.filter(result => result.status === 'rejected' && result.reason instanceof NotebookConflictError)).toHaveLength(1);
    const { drafts: [winner] } = await listNotebook('preview');
    const latest = await saveNotebookDraft('preview', origin, content, winner.revision);
    await expect(discardNotebookDraft('preview', winner.id, winner.revision)).rejects.toBeInstanceOf(NotebookConflictError);
    const submits = await Promise.allSettled([
      submitNotebookDraft('preview', latest.id, latest.revision),
      submitNotebookDraft('preview', latest.id, latest.revision),
    ]);
    expect(submits.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect((await listNotebook('preview')).notes).toHaveLength(1);
    await expect(saveNotebookDraft('preview', origin, content, latest.revision)).rejects.toBeInstanceOf(NotebookConflictError);
  });

  it('编辑草稿保留原始条目；过期编辑可以另存且不会丢文字和手写', async () => {
    const original = await saveNotebookCopy('preview', origin, content);
    const changed: NotebookContent = { text: '补充的说明', strokes: [] };
    const draft = await saveNotebookDraft('preview', origin, changed, null, original);
    expect((await listNotebook('preview')).notes).toEqual([original]);
    const revised = await submitNotebookDraft('preview', draft.id, draft.revision);
    expect(revised).toMatchObject({ id: original.id, createdAt: original.createdAt, content: changed });
    expect(revised.revision).not.toBe(original.revision);
    const stale = await saveNotebookDraft('preview', origin, content, null, original);
    await expect(submitNotebookDraft('preview', stale.id, stale.revision)).rejects.toBeInstanceOf(NotebookConflictError);
    const copy = await saveNotebookCopy('preview', origin, stale.content);
    expect(copy.id).not.toBe(revised.id);
    expect(copy.content).toEqual(content);
    const afterCopy = await listNotebook('preview');
    expect(afterCopy.notes).toEqual(expect.arrayContaining([copy, revised]));
    expect(afterCopy.drafts).toEqual([stale]);
    await discardNotebookDraft('preview', stale.id, stale.revision);
    expect((await listNotebook('preview')).drafts).toEqual([]);
  });

  it('事务在最后一次写请求后取消时，原条目和待提交草稿原样保留', async () => {
    const original = await saveNotebookCopy('preview', origin, content);
    const editing = await saveNotebookDraft('preview', origin, { text: '修改内容', strokes: [] }, null, original);
    const deleteRecord = IDBObjectStore.prototype.delete;
    vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementationOnce(function (this: IDBObjectStore, ...args) {
      const request = deleteRecord.apply(this, args);
      request.addEventListener('success', () => this.transaction.abort());
      return request;
    });
    await expect(submitNotebookDraft('preview', editing.id, editing.revision)).rejects.toThrow();
    expect(await listNotebook('preview')).toEqual({ drafts: [editing], notes: [original] });
    expect((await submitNotebookDraft('preview', editing.id, editing.revision)).content).toEqual(editing.content);
  });

  it('空白草稿可暂存，正式收进本子前需具有文字或笔迹，存储不可用会反馈失败', async () => {
    const blank = await saveNotebookDraft('preview', origin, { text: '   ', strokes: [[]] }, null);
    await expect(submitNotebookDraft('preview', blank.id, blank.revision)).rejects.toThrow('先写下疑问');
    expect(await listNotebook('preview')).toEqual({ drafts: [blank], notes: [] });
    const blocked = new Error('设备禁止访问 IndexedDB');
    vi.spyOn(indexedDB, 'open').mockImplementation(() => { throw blocked; });
    await expect(saveNotebookDraft('preview', origin, content, blank.revision)).rejects.toBe(blocked);
  });

  it('待确认转写跨刷新留在草稿；确认前的记入或另存都保留原稿，确认后只存正文与手写', async () => {
    const original = await saveNotebookCopy('preview', origin, content);
    const pending = { text: '', strokes: [], speechCandidate: '我想问这个音' };
    const draft = await saveNotebookDraft('preview', origin, pending, null, original);
    await expect(submitNotebookDraft('preview', draft.id, draft.revision)).rejects.toThrow('确认');
    await expect(saveNotebookCopy('preview', origin, pending)).rejects.toThrow('确认');
    expect(await listNotebook('preview')).toEqual({ drafts: [draft], notes: [original] });
    const accepted = { text: '我想问这个元音', strokes: content.strokes, speechCandidate: '' };
    const edited = await saveNotebookDraft('preview', origin, accepted, draft.revision, original);
    const saved = await submitNotebookDraft('preview', edited.id, edited.revision);
    expect(saved.content).toEqual({ text: accepted.text, strokes: content.strokes });
    expect((await listNotebook('preview')).notes).toEqual([saved]);
  });
});
