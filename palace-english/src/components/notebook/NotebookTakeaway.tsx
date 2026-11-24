import { useEffect, useRef, useState } from 'react';
import type { NotebookContent, NotebookPoint } from '../../storage/questionNotebook';
import { GhostButton } from '../shared/UiBits';

function downloadInk(location: string, strokes: NotebookPoint[][]) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 440;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  ctx.scale(2, 2);
  ctx.fillStyle = '#fffcf5';
  ctx.fillRect(0, 0, 512, 220);
  ctx.fillStyle = '#243c32';
  ctx.font = '16px sans-serif';
  ctx.fillText(location, 16, 28, 480);
  ctx.translate(16, 44);
  ctx.strokeStyle = ctx.fillStyle;
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [first, ...rest] of strokes) {
    if (!first) continue;
    ctx.beginPath();
    if (rest.length) {
      ctx.moveTo(first.x, first.y);
      for (const p of rest) ctx.lineTo(p.x, p.y);
      ctx.stroke();
    } else {
      ctx.arc(first.x, first.y, 1.7, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = '随手记-手写.png';
  document.body.append(link);
  link.click();
  link.remove();
}

export function NotebookTakeaway({ location, content }: { location: string; content: NotebookContent }) {
  const [feedback, setFeedback] = useState('');
  const [manual, setManual] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const text = location + '\n' + content.text;
  useEffect(() => {
    if (manual) {
      field.current?.focus({ preventScroll: true });
      field.current?.select();
    }
  }, [manual]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setManual(false);
      setFeedback('已复制文字和学习位置。');
    } catch {
      setManual(true);
      setFeedback('');
      field.current?.select();
    }
  }
  return <div className="notebook-takeaway">
    <div className="notebook-actions">
      {content.text.trim() && <GhostButton data-testid="notebook-copy" onClick={() => void copy()}>复制文字和位置</GhostButton>}
      {content.strokes.some(stroke => stroke.length > 0) && <GhostButton data-testid="notebook-export-ink" onClick={() => {
        try { downloadInk(location, content.strokes); setFeedback('已生成手写图片。'); }
        catch { setFeedback('当前浏览器未能导出图片，可稍后重试。'); }
      }}>下载手写图</GhostButton>}
    </div>
    {manual && content.text.trim() && <label className="notebook-field">请手动复制文字和位置
      <textarea data-testid="notebook-copy-fallback" ref={field} rows={3} value={text} readOnly />
    </label>}
    {feedback && <p className="notebook-status" role="status">{feedback}</p>}
  </div>;
}
