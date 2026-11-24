import { useRef, type PointerEvent } from 'react';
import type { NotebookPoint } from '../../storage/questionNotebook';
import { GhostButton } from '../shared/UiBits';

export function NotebookInk({ strokes, disabled, onChange }: {
  strokes: NotebookPoint[][]; disabled: boolean; onChange: (value: NotebookPoint[][]) => void;
}) {
  const pointer = useRef<number | null>(null);
  const drawing = useRef<NotebookPoint[][]>(strokes);
  if (pointer.current === null) drawing.current = strokes;
  function point(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(480, (e.clientX - box.left) * 480 / Math.max(1, box.width))),
      y: Math.max(0, Math.min(160, (e.clientY - box.top) * 160 / Math.max(1, box.height))),
    };
  }
  function update(value: NotebookPoint[][]) { drawing.current = value; onChange(value); }
  function start(e: PointerEvent<SVGSVGElement>) {
    if (disabled || e.button !== 0 || pointer.current !== null) return;
    e.preventDefault();
    pointer.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    update([...drawing.current, [point(e)]]);
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    if (disabled || pointer.current !== e.pointerId) return;
    const all = drawing.current;
    const line = all[all.length - 1];
    const last = line[line.length - 1];
    const next = point(e);
    if (Math.hypot(last.x - next.x, last.y - next.y) >= 1.25) update([...all.slice(0, -1), [...line, next]]);
  }
  function end(e: PointerEvent<SVGSVGElement>) { if (pointer.current === e.pointerId) pointer.current = null; }
  return <div className="notebook-hand">
    <svg role="img" data-testid="notebook-ink" aria-label="笔记手写区" aria-disabled={disabled} viewBox="0 0 480 160"
      preserveAspectRatio="none" onPointerDown={start} onPointerMove={move}
      onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
      {strokes.map((line, i) => line.length > 0 && <g key={i}>
        <circle cx={line[0].x} cy={line[0].y} r="1.7" fill="currentColor" />
        <polyline fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"
          points={line.map(p => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' ')} />
      </g>)}
    </svg>
    <GhostButton disabled={disabled || !strokes.length} onClick={() => onChange([])}>清除笔迹</GhostButton>
  </div>;
}
