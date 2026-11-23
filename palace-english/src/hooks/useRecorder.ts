import { useEffect, useRef, useState } from 'react';
import { analyzeRecordingQuality, type RecordingQuality } from '../domain/recordingQuality';
import { COURSE_RESET_EVENT } from '../domain/courseReset';
import { claimPracticeMic } from '../domain/practiceMicrophone';

export type RecorderStatus = 'idle' | 'requesting' | 'recording' | 'processing' | 'ready' | 'error';

export interface RecorderState {
  status: RecorderStatus;
  error: string | null;
  blob: Blob | null;
  previewUrl: string | null;
  quality: RecordingQuality | null;
  supported: boolean;
}

const emptyState: Omit<RecorderState, 'supported'> = {
  status: 'idle',
  error: null,
  blob: null,
  previewUrl: null,
  quality: null,
};

export function useRecorder() {
  const supported =
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function';

  const [state, setState] = useState<RecorderState>({ ...emptyState, supported });
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const generation = useRef(0);
  const releasePracticeMic = useRef<(() => void) | null>(null);
  useEffect(() => {
    window.addEventListener(COURSE_RESET_EVENT, abandon);
    return () => {
      window.removeEventListener(COURSE_RESET_EVENT, abandon);
      invalidate();
    };
  }, []);

  function setPreview(blob: Blob | null) {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = blob ? URL.createObjectURL(blob) : null;
    return previewUrlRef.current;
  }

  function releaseCapture() {
    const recorder = recorderRef.current;
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onerror = null;
      recorder.onstop = null;
      if (recorder.state !== 'inactive') recorder.stop();
    }
    recorderRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    releasePracticeMic.current?.();
    releasePracticeMic.current = null;
  }

  function invalidate() {
    generation.current++;
    releaseCapture();
    setPreview(null);
  }

  async function start() {
    if (!supported) {
      setState({ ...emptyState, supported, status: 'error', error: '当前浏览器不支持录音。请检查浏览器和麦克风权限。' });
      return;
    }
    const token = ++generation.current;
    releaseCapture();
    releasePracticeMic.current = claimPracticeMic();
    setState((current) => ({ ...current, status: 'requesting', error: null }));
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (token !== generation.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      const mimeType = ['audio/webm', 'audio/mp4'].find((type) => MediaRecorder.isTypeSupported?.(type));
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => {
        if (token === generation.current && event.data.size) chunks.push(event.data);
      };
      recorder.onerror = () => {
        if (token !== generation.current) return;
        invalidate();
        setState({ ...emptyState, supported, status: 'error', error: '录音失败，请再试一次。' });
      };
      recorder.onstop = () => {
        if (token !== generation.current) return;
        releaseCapture();
        const blob = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type });
        if (!blob.size) {
          setState({ ...emptyState, supported, status: 'error', error: '这次录音没有声音数据，请重新录制。' });
          return;
        }
        setState({ ...emptyState, supported, status: 'processing' });
        void finalize(blob, token);
      };
      recorder.start();
      setPreview(null);
      setState({ ...emptyState, supported, status: 'recording' });
    } catch (error) {
      if (token !== generation.current) return;
      releaseCapture();
      releaseCapture();
      const denied = error instanceof DOMException && ['NotAllowedError', 'PermissionDeniedError'].includes(error.name);
      setState((current) => ({
        ...current, status: 'error',
        error: denied
          ? '没有麦克风权限。请在浏览器设置中允许本站点使用麦克风后重试。'
          : '没法开始录音，请检查麦克风后再试。',
      }));
    }
  }

  function stop() {
    const recorder = recorderRef.current;
    if (recorder?.state === 'recording') {
      setState((current) => ({ ...current, status: 'processing' }));
      recorder.stop();
    }
  }

  async function finalize(blob: Blob, token: number) {
    let quality: RecordingQuality | null = null;
    try {
      quality = await measureQuality(blob);
    } catch {
      // 本地无法解码时，仍可保存并回听原始录音。
    }
    if (token !== generation.current) return;
    const previewUrl = setPreview(blob);
    setState({ supported, status: 'ready', error: null, blob, previewUrl, quality });
  }

  function reset() {
    invalidate();
    setState({ ...emptyState, supported });
  }

  function abandon() {
    invalidate();
    setState({ ...emptyState, supported, error: '已清除本次录音草稿。已保存的录音仍可回听。' });
  }

  return { ...state, start, stop, reset, abandon };
}

export async function measureQuality(blob: Blob): Promise<RecordingQuality> {
  const buffer = await blob.arrayBuffer();
  const context = new AudioContext();
  try {
    const decoded = await context.decodeAudioData(buffer.slice(0));
    const samples = decoded.getChannelData(0);
    return analyzeRecordingQuality(samples, decoded.sampleRate);
  } finally {
    await context.close();
  }
}
