import { useEffect, useState } from 'react';
import { deleteRecording, listRecordingsByUnit, type StoredRecording } from '../../storage/recordingStore';
import { GhostButton, SecondaryButton } from '../shared/UiBits';

interface Props {
  unitId: string;
  onClose: () => void;
}

export function RecordingLibrary({ unitId, onClose }: Props) {
  const [records, setRecords] = useState<StoredRecording[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    try {
      setRecords(await listRecordingsByUnit(unitId));
      setError(null);
    } catch {
      setError('无法读取已保存的录音。这不会影响学习进度。');
    }
  }

  useEffect(() => {
    void refresh();
  }, [unitId]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recording-library-title"
      data-testid="recordings-library"
    >
      <div className="modal">
        <h2 id="recording-library-title">已保存的录音</h2>
        <p className="lede">这些录音只在这个浏览器里。从头开始学习不会删除它们，也可以在这里回听或删除。</p>
        {error ? <p className="banner danger">{error}</p> : null}
        {records.length === 0 && !error ? <p className="muted">还没有保存在本浏览器中的录音。</p> : null}
        <div className="item-list">
          {records.map((record) => (
            <div key={record.id} className="item-card" data-testid="recording-item">
              <header>
                <span>
                  {record.itemId} · {formatTime(record.createdAt)}
                </span>
                <GhostButton
                  className="btn-danger"
                  data-testid="delete-library-recording"
                  onClick={() => void remove(record.id)}
                >
                  删除
                </GhostButton>
              </header>
              <LibraryAudio blob={record.blob} />
            </div>
          ))}
        </div>
        <div className="actions" style={{ padding: 0 }}>
          <SecondaryButton data-testid="close-recordings" onClick={onClose}>
            关闭
          </SecondaryButton>
        </div>
      </div>
    </div>
  );

  async function remove(id: string) {
    try {
      await deleteRecording(id);
      await refresh();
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

function LibraryAudio({ blob }: { blob: Blob }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  if (!url) {
    return null;
  }
  return <audio data-testid="library-audio" src={url} controls />;
}
