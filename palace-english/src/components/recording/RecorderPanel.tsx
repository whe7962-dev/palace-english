import { useEffect, useRef, useState } from 'react';
import { useRecorder } from '../../hooks/useRecorder';
import {
  deleteRecording, listRecordings, saveRecording, subscribeRecordingChanges, type RecordingScope, type StoredRecording,
} from '../../storage/recordingStore';
import { GhostButton, PrimaryButton, SecondaryButton } from '../shared/UiBits';
import { RecordingConsent, RECORDING_NOTICE_KEY } from './RecordingConsent';

interface Props {
  unitId: string;
  itemId: string;
  scope: RecordingScope;
  disabledReason?: string;
}

export function RecorderPanel(props: Props) {
  return <ItemRecorder key={JSON.stringify([props.unitId, props.itemId, props.scope])} {...props} />;
}

function ItemRecorder({ unitId, itemId, scope, disabledReason }: Props) {
  const recorder = useRecorder();
  const [records, setRecords] = useState<StoredRecording[]>([]);
  const [showNotice, setShowNotice] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [storeError, setStoreError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const reads = useRef(0);
  const consented = useRef(false);

  useEffect(() => {
    const unsubscribe = subscribeRecordingChanges(refresh);
    void refresh();
    return () => { unsubscribe(); reads.current++; };
  }, [unitId, itemId, scope]);

  async function refresh() {
    const request = ++reads.current;
    try {
      const rows = await listRecordings(itemId, unitId, scope);
      if (request !== reads.current) return;
      setRecords(rows);
      setReadError(null);
    } catch {
      if (request !== reads.current) return;
      setReadError('无法读取本地录音。这不会影响已学进度。');
    }
  }

  function requestStart() {
    if (disabledReason) {
      return;
    }
    try {
      consented.current ||= localStorage.getItem(RECORDING_NOTICE_KEY) === 'yes';
    } catch {
      // 隐私模式可能只允许在本次页面内记住选择。
    }
    if (!consented.current) {
      setShowNotice(true);
      return;
    }
    void recorder.start();
  }

  async function persistCurrent() {
    if (!recorder.blob || savingRef.current) {
      return;
    }
    setStoreError(null);
    savingRef.current = true;
    setSaving(true);
    try {
      await saveRecording({
        unitId,
        itemId,
        scope,
        mimeType: recorder.blob.type || 'audio/webm',
        blob: recorder.blob,
      });
      recorder.reset();
    } catch {
      setStoreError('录音没保存成功，请再试一次。录音只会保存在这个浏览器里。');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function remove(id: string) {
    setStoreError(null);
    try {
      await deleteRecording(id);
    } catch {
      setStoreError('录音删除失败，请重试。');
    }
  }

  return (
    <div data-testid="recorder-panel">
      {disabledReason ? <p className="note">{disabledReason}</p> : (
        <p className="muted">保存后可在本浏览器回听或删除这条录音。</p>
      )}
      <div className="recorder">
        {recorder.status === 'recording' ? <span className="pulse" aria-hidden="true" /> : null}
        {recorder.status === 'recording' ? (
          <PrimaryButton data-testid="stop-recording" onClick={recorder.stop}>停止录音</PrimaryButton>
        ) : (
          <PrimaryButton data-testid="start-recording" onClick={requestStart} disabled={Boolean(disabledReason) || saving || recorder.status === 'requesting' || recorder.status === 'processing'} title={disabledReason}>
            {recorder.status === 'requesting' ? '等待麦克风权限' : recorder.status === 'processing' ? '正在处理录音' : '开始录音'}
          </PrimaryButton>
        )}
        {recorder.previewUrl && recorder.status !== 'requesting' ? (
          <>
            <audio src={recorder.previewUrl} controls />
            <SecondaryButton data-testid="save-recording" disabled={saving} onClick={() => void persistCurrent()}>保存录音</SecondaryButton>
            <GhostButton data-testid="discard-recording" disabled={saving} onClick={recorder.reset}>放弃这次录音</GhostButton>
          </>
        ) : null}
      </div>
      {recorder.error ? <p className="banner danger">{recorder.error}</p> : null}
      {recorder.quality && !recorder.quality.ok ? (
        <p className="banner warn">{recorder.quality.message}</p>
      ) : null}
      {storeError || readError ? <p className="banner danger">{storeError ?? readError}</p> : null}
      {records.length > 0 ? (
        <div className="item-list" style={{ marginTop: 12 }}>
          {records.map((record) => (
            <div key={record.id} className="item-card">
              <header>
                <span>本地录音 · {formatTime(record.createdAt)}</span>
                <GhostButton data-testid="delete-recording" className="btn-danger" onClick={() => void remove(record.id)}>
                  删除
                </GhostButton>
              </header>
              <StoredAudio blob={record.blob} />
            </div>
          ))}
        </div>
      ) : (
        readError ? null : <p className="muted">还没有保存在本浏览器中的录音。</p>
      )}
      {showNotice ? (
        <RecordingConsent
          onCancel={() => setShowNotice(false)}
          onAgree={() => {
            consented.current = true;
            try {
              localStorage.setItem(RECORDING_NOTICE_KEY, 'yes');
            } catch {
              // 已在本页确认，即使浏览器禁止持久化也能开始录音。
            }
            setShowNotice(false);
            void recorder.start();
          }}
        />
      ) : null}
    </div>
  );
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

function StoredAudio({ blob }: { blob: Blob }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  if (!url) {
    return null;
  }
  return <audio src={url} controls />;
}
