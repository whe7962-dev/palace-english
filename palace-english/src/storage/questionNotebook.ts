export type NotebookScope = 'preview' | 'formal';

export interface NotebookOrigin {
  unitId: string;
  modeId: string;
  itemId: string;
  label: string;
}

export interface NotebookPoint { x: number; y: number; }
export interface NotebookContent {
  text: string;
  strokes: NotebookPoint[][];
  /** Unconfirmed on-device dictation belongs only to an editable draft. */
  speechCandidate?: string;
}
export interface NotebookEditTarget { id: string; revision: string; }

export interface NotebookNote {
  id: string;
  scope: NotebookScope;
  origin: NotebookOrigin;
  content: NotebookContent;
  revision: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotebookDraft extends NotebookNote {
  editing: NotebookEditTarget | null;
}

export class NotebookConflictError extends Error {
  constructor() {
    super('这条疑问已在其他页面更改，请先查看最新内容。');
    this.name = 'NotebookConflictError';
  }
}

const databaseName = 'palace-english-question-notebook';

function openNotebook(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      for (const name of ['drafts', 'notes']) {
        const store = request.result.createObjectStore(name, { keyPath: ['scope', 'id'] });
        store.createIndex('by-scope', 'scope');
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('无法打开本机疑问本。'));
  });
}

function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('疑问本读写失败。'));
  });
}

async function withStores<T>(
  mode: IDBTransactionMode,
  work: (drafts: IDBObjectStore, notes: IDBObjectStore) => Promise<T>,
): Promise<T> {
  const db = await openNotebook();
  try {
    const tx = db.transaction(['drafts', 'notes'], mode);
    const committed = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('疑问本操作未保存，请重试。'));
    });
    try {
      const [result] = await Promise.all([work(tx.objectStore('drafts'), tx.objectStore('notes')), committed]);
      return result;
    } catch (error) {
      if (!tx.error) {
        // The request may already have aborted or the transaction may have finished.
        try { tx.abort(); } catch { /* Inactive transaction. */ }
      }
      throw error;
    }
  } finally {
    db.close();
  }
}

export function notebookDraftId(origin: NotebookOrigin, editing: NotebookEditTarget | null = null): string {
  return JSON.stringify(editing ? ['edit', editing.id] : ['new', origin.unitId, origin.modeId, origin.itemId]);
}

function newestFirst(a: NotebookNote, b: NotebookNote): number {
  return b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id);
}

export async function listNotebook(scope: NotebookScope): Promise<{ drafts: NotebookDraft[]; notes: NotebookNote[] }> {
  return withStores('readonly', async (drafts, notes) => {
    const [draftRows, noteRows] = await Promise.all([
      requestValue<NotebookDraft[]>(drafts.index('by-scope').getAll(scope)),
      requestValue<NotebookNote[]>(notes.index('by-scope').getAll(scope)),
    ]);
    return { drafts: draftRows.sort(newestFirst), notes: noteRows.sort(newestFirst) };
  });
}

function requireRevision(row: NotebookNote | undefined, expected: string | null) {
  if ((row?.revision ?? null) !== expected) throw new NotebookConflictError();
}

function sameOrigin(a: NotebookOrigin, b: NotebookOrigin): boolean {
  return a.unitId === b.unitId && a.modeId === b.modeId && a.itemId === b.itemId;
}

function makeNote(
  scope: NotebookScope, origin: NotebookOrigin, content: NotebookContent, previous?: NotebookNote,
): NotebookNote {
  if (content.speechCandidate?.trim()) throw new Error('请先确认或舍弃待核对的转写文字。');
  if (!content.text.trim() && !content.strokes.some(stroke => stroke.length > 0)) {
    throw new Error('先写下疑问或留下笔迹。');
  }
  const now = new Date().toISOString();
  return {
    id: previous?.id ?? crypto.randomUUID(), scope, origin, content: { text: content.text, strokes: content.strokes },
    revision: crypto.randomUUID(),
    createdAt: previous?.createdAt ?? now, updatedAt: now,
  };
}

export async function saveNotebookCopy(
  scope: NotebookScope, origin: NotebookOrigin, content: NotebookContent,
): Promise<NotebookNote> {
  const note = makeNote(scope, origin, content);
  return withStores('readwrite', async (_drafts, notes) => {
    await requestValue(notes.add(note));
    return note;
  });
}

export async function saveNotebookDraft(
  scope: NotebookScope,
  origin: NotebookOrigin,
  content: NotebookContent,
  expectedRevision: string | null,
  editing: NotebookEditTarget | null = null,
): Promise<NotebookDraft> {
  const id = notebookDraftId(origin, editing);
  return withStores('readwrite', async (drafts, notes) => {
    const existing = await requestValue<NotebookDraft | undefined>(drafts.get([scope, id]));
    requireRevision(existing, expectedRevision);
    if (editing) {
      const note = await requestValue<NotebookNote | undefined>(notes.get([scope, editing.id]));
      if (!note || !sameOrigin(note.origin, origin)) throw new NotebookConflictError();
    }
    const now = new Date().toISOString();
    const draft: NotebookDraft = {
      id, scope, origin, content, revision: crypto.randomUUID(),
      editing: editing ? { id: editing.id, revision: editing.revision } : null,
      createdAt: existing?.createdAt ?? now, updatedAt: now,
    };
    await requestValue(drafts.put(draft));
    return draft;
  });
}

export async function submitNotebookDraft(
  scope: NotebookScope, draftId: string, expectedRevision: string,
): Promise<NotebookNote> {
  return withStores('readwrite', async (drafts, notes) => {
    const draft = await requestValue<NotebookDraft | undefined>(drafts.get([scope, draftId]));
    requireRevision(draft, expectedRevision);
    if (!draft) throw new NotebookConflictError();
    const editing = draft.editing;
    let previous: NotebookNote | undefined;
    if (editing) {
      previous = await requestValue<NotebookNote | undefined>(notes.get([scope, editing.id]));
      requireRevision(previous, editing.revision);
    }
    const note = makeNote(scope, draft.origin, draft.content, previous);
    await requestValue(notes.put(note));
    await requestValue(drafts.delete([scope, draftId]));
    return note;
  });
}

export async function discardNotebookDraft(
  scope: NotebookScope, draftId: string, expectedRevision: string,
): Promise<void> {
  return withStores('readwrite', async drafts => {
    const draft = await requestValue<NotebookDraft | undefined>(drafts.get([scope, draftId]));
    requireRevision(draft, expectedRevision);
    await requestValue(drafts.delete([scope, draftId]));
  });
}
