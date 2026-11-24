import { useEffect, useRef, useState } from 'react';
import { frontVowelsUnit, previewFrontVowelsUnit } from '../../data/frontVowelsUnit';
import {
  CHALLENGE_PREVIEW_UNIT_ID, deleteRecording, listRecordingsByUnit, recordingScope, subscribeRecordingChanges,
  type RecordingScope, type StoredRecording,
} from '../../storage/recordingStore';
import { GhostButton, SecondaryButton } from '../shared/UiBits';

interface Props {
  unitId: string;
  scope: RecordingScope;
  onClose: () => void;
}

const titles: Record<RecordingScope, string> = {
  formal: '正式学习录音',
  'lesson-preview': '基础课体验录音',
  'challenge-preview': '六关体验录音',
};

const recordingTitles = new Map<string, string>();
for (const unit of [frontVowelsUnit, previewFrontVowelsUnit]) {
  for (const sound of unit.phonemes) {
    recordingTitles.set('review-' + sound.id, '自由回顾 · ' + sound.teachingIpa);
    recordingTitles.set('preview-read-' + sound.id, '按类提示朗读 · ' + sound.teachingIpa);
  }
  for (const word of unit.words) {
    recordingTitles.set(word.id, '单词跟读 · ' + word.text);
    recordingTitles.set('preview-word-' + word.id, '读词与指认 · ' + word.text);
  }
  for (const sentence of unit.sentences) recordingTitles.set(sentence.id, '短句跟读 · ' + sentence.text);
  for (const prompt of unit.expressions) recordingTitles.set(prompt.id, '回答问题 · ' + prompt.questionText);
}

export function ChallengeRecordingsButton() {
  const [open, setOpen] = useState(false);
  return <>
    <SecondaryButton data-testid="open-challenge-recordings" onClick={() => setOpen(true)}>六关体验录音</SecondaryButton>
    {open && <RecordingLibrary unitId={CHALLENGE_PREVIEW_UNIT_ID} scope="challenge-preview" onClose={() => setOpen(false)} />}
  </>;
}

export function RecordingLibrary({ unitId, scope, onClose }: Props) {
  const [records, setRecords] = useState<StoredRecording[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const request = useRef(0);

  async function refresh() {
    const revision = ++request.current;
    try {
      const rows = await listRecordingsByUnit(unitId);
      if (revision !== request.current) return;
      setRecords(rows.reverse());
      setError(null);
    } catch {
      if (revision !== request.current) return;
      setError('无法读取已保存的录音。这不会影响学习进度。');
    } finally {
      if (revision === request.current) setLoading(false);
    }
  }

  useEffect(() => {
    const unsubscribe = subscribeRecordingChanges(refresh);
    void refresh();
    return () => { unsubscribe(); request.current++; };
  }, [unitId]);

  // Historical basic-course rows shared this library before there was a source field.
  // Keep that existing read path available while filtering new recordings by their origin.
  const visible = records.filter(row => {
    const origin = recordingScope(row);
    return origin === scope || (origin === 'legacy' && scope !== 'challenge-preview');
  });
  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recording-library-title"
      data-testid="recordings-library"
    >
      <div className="modal recording-library">
        <h2 id="recording-library-title">{titles[scope]}</h2>
        <p className="lede">录音存在这个浏览器里，可以回听或删除。重新开始学习会保留已保存的录音。</p>
        <div className="recording-library-list">
          {error && <p role="alert" className="banner danger">{error}</p>}
          {loading && <p role="status">正在读取录音…</p>}
          {visible.length === 0 && !loading && !error && <p className="muted">这里还没有保存的录音。</p>}
          <div className="item-list">{visible.map(renderRow)}</div>
        </div>
        <div className="actions" style={{ padding: 0 }}>
          <SecondaryButton data-testid="close-recordings" onClick={onClose}>
            关闭
          </SecondaryButton>
        </div>
      </div>
    </div>
  );

  function renderRow(record: StoredRecording) {
    const label = recordingTitles.get(record.itemId) ?? ('练习录音 · ' + record.itemId);
    return <div key={record.id} className="item-card" data-testid="recording-item">
      <header>
        <span><strong>{label}</strong><br />
          {recordingScope(record) === 'legacy' && '旧版录音 · '}
          {formatTime(record.createdAt)}
        </span>
        <GhostButton className="btn-danger" data-testid="delete-library-recording"
          aria-label={'删除录音，' + label} onClick={() => void remove(record.id)}>删除</GhostButton>
      </header>
      <LibraryAudio blob={record.blob} label={label} />
    </div>;
  }

  async function remove(id: string) {
    try {
      await deleteRecording(id);
    } catch {
      setError('删除未完成。请重新尝试。');
    }
  }
}

function formatTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function LibraryAudio({ blob, label }: { blob: Blob; label: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  if (!url) {
    return null;
  }
  return <audio data-testid="library-audio" aria-label={label} src={url} controls preload="metadata" />;
}
