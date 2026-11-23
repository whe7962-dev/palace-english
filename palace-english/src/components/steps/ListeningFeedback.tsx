import type { ListeningQuestion } from '../../types/course';
import type { ListeningRoundSnapshot } from '../../types/progress';

export function ListeningFeedback({ questions, answers }: {
  questions: ListeningQuestion[];
  answers: NonNullable<ListeningRoundSnapshot['answers']>;
}) {
  return <details className="sound-guide"><summary>回看本轮听辨答案</summary>
    <ol>{answers.map(answer => {
      const q = questions.find(q => q.id === answer.questionId);
      if (!q) return null;
      return <li key={q.id}>
        <p>首选 {answer.first} · 正确答案 {q.correctOptionId}
          {answer.first !== q.correctOptionId && answer.last === q.correctOptionId ? ' · 后来已改对' : ''}</p>
        <audio controls preload="none" src={q.audio.src} aria-label="重听本题录音" />
      </li>;
    })}</ol>
  </details>;
}
