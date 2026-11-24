import { useId, useState, type FormEvent } from 'react';
import { frontVowelsUnit } from '../../data/frontVowelsUnit';
import { GhostButton, PrimaryButton } from '../shared/UiBits';
import { answerCourseQuestion, type MentorReply } from './courseAnswer';
import './mentor.css';

export function MentorPanel({ phonemeId, onClose }: { phonemeId?: string; onClose?: () => void }) {
  const headingId = useId();
  const [question, setQuestion] = useState('');
  const [sound, setSound] = useState(phonemeId ?? '');
  const [reply, setReply] = useState<MentorReply>();

  function ask(event: FormEvent) {
    event.preventDefault();
    if (question.trim()) setReply(answerCourseQuestion(question, sound));
  }

  return <section className="mentor-panel" data-testid="mentor-panel" aria-labelledby={headingId}>
    <header className="mentor-header">
      <h3 id={headingId}>问导师</h3>
      {onClose && <GhostButton data-testid="mentor-close" onClick={onClose} aria-label="关闭导师">关闭</GhostButton>}
    </header>
    <form onSubmit={ask}>
      <label>你想问什么？
        <textarea data-testid="mentor-question" rows={2} value={question}
          placeholder="例如，sheep 和 ship 的发音怎么区分？"
          onChange={event => { setQuestion(event.target.value); setReply(undefined); }} />
      </label>
      <div className="mentor-actions">
        <label>相关音标（可选）
          <select data-testid="mentor-sound" value={sound} onChange={event => {
            setSound(event.target.value); setReply(undefined);
          }}>
            <option value="">自行提问</option>
            {frontVowelsUnit.phonemes.map(p => <option key={p.id} value={p.id}>{p.teachingIpa}</option>)}
          </select>
        </label>
        <PrimaryButton type="submit" data-testid="mentor-submit" disabled={!question.trim()}>问导师</PrimaryButton>
      </div>
    </form>
    <div aria-live="polite" aria-atomic="true">
      {reply && <div className="mentor-reply" data-testid="mentor-reply">
        {reply.lines.map((line, i) => <p key={i}>{line}</p>)}
        {reply.source && <small>依据 · {reply.source}</small>}
      </div>}
    </div>
  </section>;
}
