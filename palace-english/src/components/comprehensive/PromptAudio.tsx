import { useRef, useState } from 'react';
import { markHeardExample } from '../../domain/heardExamples';
import type { MediaRef } from '../../types/course';
import { GhostButton } from '../shared/UiBits';

export function PromptAudio({ media, label = '本题真人录音', onHeard, onFailure }: {
  media: MediaRef; label?: string; onHeard: () => void; onFailure: () => void;
}) {
  const player = useRef<HTMLAudioElement>(null);
  const [failed, setFailed] = useState(false);
  return <>
    <audio className="challenge-audio" aria-label={label} ref={player} controls preload="metadata" src={media.src}
      onPlay={event => {
        const current = event.currentTarget;
        current.closest('.challenge-practice')?.querySelectorAll<HTMLMediaElement>('audio,video').forEach(other => {
          if (other !== current && !other.paused) other.pause();
        });
        markHeardExample(media.id);
        setFailed(false);
      }}
      onEnded={onHeard} onError={() => { setFailed(true); onFailure(); }} />
    {failed && <p role="alert">录音暂时无法播放。
      <GhostButton onClick={() => { setFailed(false); player.current?.load(); }}>重新加载录音</GhostButton></p>}
  </>;
}

