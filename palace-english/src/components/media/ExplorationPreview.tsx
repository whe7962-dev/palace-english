import type { Phoneme } from '../../types/course';
import type { PreviewMedia } from '../../domain/sceneHotspots';
import { MediaSlot } from './MediaSlot';
import { SecondaryButton } from '../shared/UiBits';

interface Props {
  preview: PreviewMedia;
  lingering: boolean;
  phonemes: Phoneme[];
  onReturn: () => void;
}

export function ExplorationPreview({ preview, lingering, phonemes, onReturn }: Props) {
  const { hotspot, media } = preview;
  const phoneme = hotspot.kind === 'phoneme' ? phonemes.find((item) => item.id === hotspot.targetId) : undefined;
  const status = lingering ? '正在预览' : '上次预览';

  return (
    <div className="exploration-preview" data-preview-target={hotspot.id}>
      <p className="selection-hint">
        {status}：{hotspot.kind === 'word' ? `单词 ${hotspot.label}` : hotspot.label}

      </p>

      {hotspot.caption ? <p className="note">{hotspot.caption}</p> : null}
      <MediaSlot
        key={hotspot.id}
        media={media}
        kind={hotspot.kind === 'word' ? 'audio' : 'video'}
        compact
        title={hotspot.label}
        pendingHint="对应的示范尚待补齐。"
      />
      {phoneme ? (
        <dl className="notes compact">
          <dt>口形</dt>
          <dd>{phoneme.mouthNote}</dd>
          <dt>舌位</dt>
          <dd>{phoneme.tongueNote}</dd>
        </dl>
      ) : null}
      <p className="muted">看看这些不会改学习进度，也不会记为通过。</p>
      <div className="overlay-actions">
        <SecondaryButton onClick={onReturn}>回到当前音</SecondaryButton>
      </div>
    </div>
  );
}

export function LensHint() {
  return (
    <p className="lens-hint">
      把放大镜放到音标或单词上，可以看发音视频或听单词录音。按 Home 或 Esc 可以回到当前音。
    </p>
  );
}
