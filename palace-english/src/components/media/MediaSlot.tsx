import { markHeardExample } from '../../domain/heardExamples';
import { useRef, useState } from 'react';
import { isMediaReady, type MediaRef } from '../../types/course';
import { SecondaryButton } from '../shared/UiBits';

interface Props {
  media?: MediaRef;
  kind: 'video' | 'audio';
  title: string;
  pendingHint: string;
  compact?: boolean;
}

export function MediaSlot({ media, kind, title, pendingHint, compact = false }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [error, setError] = useState<string | null>(null);

  if (!isMediaReady(media)) {
    return (
      <div className={compact ? 'video-frame is-compact is-pending' : 'video-frame'}>
        <strong>{title}</strong>
        <p className="muted">{pendingHint}</p>
      </div>
    );
  }

  const replay = () => {
    const node = kind === 'video' ? videoRef.current : audioRef.current;
    if (!node) {
      return;
    }
    node.currentTime = 0;
    void node.play().catch(() => {
      setError(kind === 'video' ? '视频打不开，请再试一次。' : '声音打不开，请再试一次。');
    });
  };

  const reload = () => {
    setError(null);
    const node = kind === 'video' ? videoRef.current : audioRef.current;
    node?.load();
  };

  return (
    <div className={compact ? 'video-frame is-compact' : 'video-frame'}>
      {kind === 'video' ? (
        <video
          ref={videoRef}
          src={media.src}
          controls
          preload="metadata"
          onError={() => setError('视频打不开，请再试一次。')}
          onLoadedData={() => setError(null)}
        />
      ) : (
        <audio
          ref={audioRef}
          onPlay={() => markHeardExample(media.id)}
          src={media.src}
          controls
          preload="metadata"
          onError={() => setError('声音打不开，请再试一次。')}
          onLoadedData={() => setError(null)}
        />
      )}
      <SecondaryButton onClick={replay}>再播一次</SecondaryButton>
      {error ? (
        <div>
          <p className="banner danger">{error}</p>
          <SecondaryButton onClick={reload}>再试一次</SecondaryButton>
        </div>
      ) : null}
    </div>
  );
}
