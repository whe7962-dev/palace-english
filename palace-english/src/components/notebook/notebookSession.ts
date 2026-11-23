import {
  discardNotebookDraft, listNotebook, notebookDraftId, NotebookConflictError, saveNotebookCopy, saveNotebookDraft, submitNotebookDraft,
  type NotebookContent, type NotebookDraft, type NotebookEditTarget, type NotebookNote, type NotebookOrigin, type NotebookScope,
} from '../../storage/questionNotebook';

export interface EditorTarget { origin: NotebookOrigin; editing: NotebookEditTarget | null; }
interface Unsaved extends EditorTarget {
  content: NotebookContent;
  revision: string | null;
  error?: 'conflict' | 'write';
}

const empty: NotebookContent = { text: '', strokes: [] };
export const hasContent = (content: NotebookContent) => Boolean(content.text.trim() || content.strokes.some(stroke => stroke.length));
export const hasDraftContent = (content: NotebookContent) => hasContent(content) || Boolean(content.speechCandidate?.trim());
export const targetId = ({ origin, editing }: EditorTarget) => notebookDraftId(origin, editing);

// A pending write belongs to the actual question even if React unmounts its editor.
// Keep unsaved text/ink in this tab across navigation when device storage fails.
class NotebookSession {
  private listeners = new Set<() => void>();
  private version = 0;
  private tail: Promise<void> = Promise.resolve();
  readonly unsaved = new Map<string, Unsaved>();
  drafts: NotebookDraft[] = [];
  notes: NotebookNote[] = [];
  loaded = false;
  readError = false;
  readonly submitting = new Set<string>();

  constructor(readonly scope: NotebookScope) {}
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  snapshot = () => this.version;
  private notify() {
    this.version++;
    this.listeners.forEach(listener => listener());
  }
  private queue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.tail.then(task);
    this.tail = run.then(() => {}, () => {});
    return run;
  }
  private async read() {
    try {
      const result = await listNotebook(this.scope);
      this.drafts = result.drafts;
      this.notes = result.notes;
      this.loaded = true;
      this.readError = false;
    } catch {
      this.readError = true;
    }
    this.notify();
  }
  refresh = () => this.queue(() => this.read());

  content(target: EditorTarget): NotebookContent {
    const id = targetId(target);
    return this.unsaved.get(id)?.content ?? this.drafts.find(draft => draft.id === id)?.content
      ?? this.notes.find(note => note.id === target.editing?.id)?.content ?? empty;
  }

  change(target: EditorTarget, content: NotebookContent, restoreSaved = false) {
    const id = targetId(target);
    if (this.submitting.has(id)) return;
    const draft = this.drafts.find(row => row.id === id);
    const pending = this.unsaved.get(id) ?? { ...target, content, revision: draft?.revision ?? null };
    pending.content = content;
    this.unsaved.set(id, pending);
    this.notify();
    if (pending.error === 'conflict') return;
    this.queue(async () => {
      if (this.unsaved.get(id) !== pending || pending.content !== content || pending.error === 'conflict') return;
      try {
        if (restoreSaved || (!pending.editing && !hasDraftContent(content))) {
          if (pending.revision) await discardNotebookDraft(this.scope, id, pending.revision);
          pending.revision = null;
          this.drafts = this.drafts.filter(row => row.id !== id);
        } else {
          const saved = await saveNotebookDraft(this.scope, pending.origin, content, pending.revision, pending.editing);
          pending.revision = saved.revision;
          this.drafts = [saved, ...this.drafts.filter(row => row.id !== id)];
        }
        pending.error = undefined;
        if (pending.content === content) this.unsaved.delete(id);
      } catch (error) {
        pending.error = error instanceof NotebookConflictError ? 'conflict' : 'write';
      }
      this.notify();
    });
  }

  async submit(target: EditorTarget, asCopy: boolean): Promise<boolean> {
    const id = targetId(target);
    if (this.submitting.has(id)) return false;
    this.submitting.add(id);
    this.notify();
    return this.queue(async () => {
      const draft = this.drafts.find(row => row.id === id);
      const pending = this.unsaved.get(id);
      const content = this.content(target);
      try {
        let saved: NotebookNote;
        if (asCopy) {
          saved = await saveNotebookCopy(this.scope, target.origin, content);
        } else {
          if (pending?.error || !draft) return false;
          saved = await submitNotebookDraft(this.scope, id, draft.revision);
          this.drafts = this.drafts.filter(row => row.id !== id);
        }
        this.notes = [saved, ...this.notes.filter(note => note.id !== saved.id)];
        this.unsaved.delete(id);
        if (asCopy) await this.read();
        return true;
      } catch (error) {
        this.unsaved.set(id, { ...target, content, revision: draft?.revision ?? null,
          error: error instanceof NotebookConflictError ? 'conflict' : 'write' });
        return false;
      } finally {
        this.submitting.delete(id);
        this.notify();
      }
    });
  }
}

const sessions = { preview: new NotebookSession('preview'), formal: new NotebookSession('formal') };
export const getNotebookSession = (scope: NotebookScope) => sessions[scope];
