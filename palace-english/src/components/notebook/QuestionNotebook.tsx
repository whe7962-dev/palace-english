import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { notebookDraftId, type NotebookOrigin, type NotebookScope } from '../../storage/questionNotebook';
import { GhostButton, PrimaryButton, SecondaryButton } from '../shared/UiBits';
import { getNotebookSession, hasContent, hasDraftContent, targetId, type EditorTarget } from './notebookSession';
import { NotebookInk } from './NotebookInk';
import { NotebookDictation } from './NotebookDictation';
import { NotebookTakeaway } from './NotebookTakeaway';
import './notebook.css';

interface Props { scope: NotebookScope; origin?: NotebookOrigin; floating?: boolean; }

function Notebook({ scope, origin, floating }: Props) {
  const session = getNotebookSession(scope);
  useSyncExternalStore(session.subscribe, session.snapshot);
  const [lessonSlot, setLessonSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (floating) setLessonSlot(document.getElementById('lesson-notebook-slot'));
  }, [floating]);
  const [open, setOpen] = useState(false);
  const [voicePending, setVoicePending] = useState(false);
  const panelId = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLElement>(null);
  const page = origin ? notebookDraftId(origin) : 'overview';
  const [selection, setSelection] = useState<{ page: string; target: EditorTarget }>();
  const [notice, setNotice] = useState<{ page: string; text: string }>();
  const current = origin ? { origin, editing: null } : undefined;
  const target = selection?.page === page ? selection.target : current;
  const id = target && targetId(target);
  const content = target && session.content(target);
  const local = id ? session.unsaved.get(id) : undefined;
  const savedDraft = session.drafts.find(draft => draft.id === id);
  const originalNote = session.notes.find(note => target?.editing?.id === note.id);
  const submitting = id ? session.submitting.has(id) : false;
  const needsVoiceReview = voicePending || Boolean(content?.speechCandidate?.trim());
  const activeNotice = notice?.page === page ? notice.text : '';
  const editorKey = JSON.stringify([page, id]);
  const activeEditor = useRef(editorKey);
  activeEditor.current = editorKey;

  useEffect(() => {
    setSelection(undefined);
    setNotice(undefined);
  }, [page]);

  useEffect(() => {
    if (!open) return;
    void session.refresh();
    const refresh = () => { void session.refresh(); };
    function onEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented ||
          document.querySelector('[aria-modal="true"]')) return;
      setOpen(false);
      if (root.current?.contains(document.activeElement)) toggle.current?.focus({ preventScroll: true });
    }
    window.addEventListener('focus', refresh);
    window.addEventListener('keydown', onEscape);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('keydown', onEscape);
    };
  }, [open, session]);

  function select(value: EditorTarget) {
    setSelection({ page, target: value });
    setNotice(undefined);
  }
  function update(value: NonNullable<typeof content>) {
    if (!target) return;
    setNotice(undefined);
    session.change(target, value);
  }
  async function save(copy = false) {
    if (!target) return;
    const saved = await session.submit(target, copy);
    if (saved && activeEditor.current === editorKey) {
      setNotice({ page, text: copy ? '已将这个版本另存为一条笔记。' : target.editing ? '修改已保存在本机。' : '笔记已保存在本机。' });
      setSelection(undefined);
    }
  }
  const draftTargets = new Map<string, EditorTarget>();
  for (const [key, pending] of session.unsaved) draftTargets.set(key, pending);
  for (const draft of session.drafts) if (!draftTargets.has(draft.id)) draftTargets.set(draft.id, draft);
  const drafts = [...draftTargets].filter(([, value]) => hasDraftContent(session.content(value)));

  const widget = <aside ref={root} className={'question-notebook' + (floating ? ' notebook-floating' : '')} aria-label={scope === 'preview' ? '体验随手记' : '学习随手记'}>
    <button type="button" ref={toggle} className="notebook-toggle" data-testid="notebook-toggle" aria-expanded={open}
      aria-controls={panelId} onClick={() => setOpen(!open)}>
      <span>随手记</span><span className="notebook-chevron" aria-hidden="true">{open ? '−' : '+'}</span>
    </button>
    {open && <div id={panelId} className="notebook-panel" data-testid="notebook-panel">
      <div className="notebook-heading">
        <strong>{scope === 'preview' ? '体验随手记' : '学习随手记'}</strong>
        <GhostButton data-testid="notebook-close" onClick={() => { setOpen(false); toggle.current?.focus({ preventScroll: true }); }}>收起</GhostButton>
      </div>
      {session.readError && <p role="alert">无法读取本机笔记。 <SecondaryButton onClick={() => void session.refresh()}>重新读取</SecondaryButton></p>}
      {!session.loaded && !session.readError && <p role="status">正在读取本机笔记…</p>}
      {session.loaded && <>
        {target && content && <div className="notebook-editor" key={id}>
          <p className="notebook-origin" data-testid="notebook-origin">{target.origin.label}</p>
          <label className="notebook-field">记下问题或心得
            <textarea data-testid="notebook-text" value={content.text} disabled={submitting}
              onChange={e => update({ ...session.content(target), text: e.target.value })} rows={3} />
          </label>
          <NotebookDictation key={editorKey} disabled={submitting} candidate={content.speechCandidate ?? ''}
            onPendingChange={setVoicePending}
            onCandidateChange={text => update({ ...session.content(target), speechCandidate: text || undefined })}
            onInsert={text => {
            const latest = session.content(target);
            update({ ...latest, text: latest.text ? latest.text + '\n' + text : text, speechCandidate: undefined });
          }} />
          <span className="notebook-ink-label">手写</span>
          <NotebookInk strokes={content.strokes} disabled={submitting} onChange={strokes => update({ ...session.content(target), strokes })} />
          <div className="notebook-actions">
            {local?.error === 'conflict'
              ? <PrimaryButton disabled={submitting || needsVoiceReview || !hasContent(content)} onClick={() => void save(true)}>另存这条笔记</PrimaryButton>
              : <PrimaryButton data-testid="notebook-save" disabled={!hasContent(content) || submitting || needsVoiceReview || Boolean(local?.error) || !(savedDraft || local)}
                  onClick={() => void save()}>{target.editing ? '保存修改' : '保存笔记'}</PrimaryButton>}
            {local?.error === 'write' && <SecondaryButton onClick={() => update(content)}>重试保存草稿</SecondaryButton>}
            {originalNote && (savedDraft || local) && !local?.error && <GhostButton disabled={submitting || needsVoiceReview}
              onClick={() => { setNotice(undefined); session.change(target, originalNote.content, true); }}>恢复已记内容</GhostButton>}
            {selection?.page === page && <GhostButton onClick={() => { setSelection(undefined); setNotice(undefined); }}>
              {origin ? '回到当前位置' : '返回笔记列表'}
            </GhostButton>}
          </div>
          {hasContent(content) && <NotebookTakeaway key={'takeaway-' + editorKey} location={target.origin.label} content={content} />}
        </div>}
        {local?.error ? <p className="notebook-status" data-testid="notebook-feedback" role="alert">
          {local.error === 'conflict' ? '另一页已更改这条记录。可将当前内容另存为一条笔记。' : '本机保存失败。当前文字和笔迹仍在本页，请重试。'}
        </p> : <p className="notebook-status" data-testid="notebook-feedback" role="status">
          {activeNotice || (submitting ? '正在保存笔记…' : local ? '正在保存草稿…' : savedDraft ? '草稿已保存在本机。' : '')}
        </p>}
        <div className="notebook-entries" data-testid="notebook-entries">
          {drafts.length > 0 && <><h3>草稿</h3><ul>{drafts.map(([key, value]) => <li key={key}>
            <button type="button" data-entry-kind="draft" onClick={() => select(value)}><strong>{value.origin.label}</strong>
              <span>{session.content(value).text.trim() || (session.content(value).speechCandidate?.trim() ? '待确认的转写' : '手写笔记')}</span></button>
          </li>)}</ul></>}
          <h3>已存笔记{session.notes.length > 0 && '（' + session.notes.length + '）'}</h3>
          {session.notes.length ? <ul>{session.notes.map(note => <li key={note.id}>
            <button type="button" data-entry-kind="note" onClick={() => {
              const editing = { id: note.id, revision: note.revision };
              select(draftTargets.get(notebookDraftId(note.origin, editing)) ?? { origin: note.origin, editing });
            }}><strong>{note.origin.label}</strong><span>{note.content.text.trim() || '手写笔记'}</span></button>
          </li>)}</ul> : <p>还没有保存的笔记。</p>}
        </div>
      </>}
    </div>}
  </aside>;
  return floating ? createPortal(widget, lessonSlot ?? document.body) : widget;
}

export function QuestionNotebook(props: Props) {
  return <Notebook key={props.scope} {...props} />;
}
