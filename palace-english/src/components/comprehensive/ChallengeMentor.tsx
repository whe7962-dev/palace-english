import { useId, useRef, useState } from 'react';
import { MentorPanel } from '../mentor/MentorPanel';

export function ChallengeMentor({ phonemeId }: { phonemeId?: string }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }
  return <aside className="challenge-mentor" aria-label="学习导师" onKeyDown={event => {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing && open) {
      event.stopPropagation();
      close();
    }
  }}>
    <button type="button" ref={trigger} data-testid="challenge-mentor-toggle" className="btn btn-secondary"
      aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpen(!open)}>导师</button>
    {open && <div id={panelId} className="challenge-mentor-window" role="dialog" aria-label="问导师">
      <MentorPanel key={phonemeId ?? 'choose'} phonemeId={phonemeId} onClose={close} />
    </div>}
  </aside>;
}
