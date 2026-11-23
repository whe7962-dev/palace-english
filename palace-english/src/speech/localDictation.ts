export type LocalDictationAvailability = 'unsupported' | 'unavailable' | 'downloadable' | 'downloading' | 'available';

export interface LocalDictationCallbacks {
  onFinal(text: string): void;
  onError(code: string): void;
  onEnd(): void;
}

export interface LocalDictationSession { stop(): void; abort(): void; }

interface RecognitionResult extends ArrayLike<{ transcript: string }> { isFinal: boolean; }

interface NativeRecognition {
  processLocally: boolean;
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

interface LocalOptions { langs: string[]; processLocally: true; }
interface RecognitionConstructor {
  new (): NativeRecognition;
  prototype: NativeRecognition;
  available(options: LocalOptions): Promise<string>;
  install?(options: LocalOptions): Promise<boolean>;
}

function localConstructor(): RecognitionConstructor | undefined {
  if (typeof window === 'undefined' || !window.isSecureContext) return;
  const browser = window as Window & {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  // Older implementations silently accept arbitrary JS properties. Require the native
  // prototype feature before creating a recognizer or assigning processLocally.
  return [browser.SpeechRecognition, browser.webkitSpeechRecognition].find(candidate =>
    typeof candidate === 'function' && candidate.prototype && 'processLocally' in candidate.prototype &&
    typeof candidate.available === 'function');
}

function localOptions(lang: string): LocalOptions { return { langs: [lang], processLocally: true }; }

export async function probeLocalDictation(lang = 'zh-CN'): Promise<LocalDictationAvailability> {
  const Native = localConstructor();
  if (!Native) return 'unsupported';
  const status = await Native.available(localOptions(lang));
  if (status === 'available') return status;
  if ((status === 'downloadable' || status === 'downloading') && typeof Native.install === 'function') return status;
  return 'unavailable';
}

export async function installLocalDictation(lang = 'zh-CN'): Promise<boolean> {
  const Native = localConstructor();
  if (!Native || typeof Native.install !== 'function') return false;
  // Invoke from the user's click, retaining the browser's transient activation.
  return Native.install(localOptions(lang));
}

export function startLocalDictation(callbacks: LocalDictationCallbacks, lang = 'zh-CN'): LocalDictationSession {
  const Native = localConstructor();
  if (!Native) throw new Error('此页面无法使用设备端语音识别。');
  const recognition = new Native();
  recognition.processLocally = true;
  if (recognition.processLocally !== true) throw new Error('浏览器无法启用设备端语音识别。');
  recognition.lang = lang;
  recognition.continuous = false;
  recognition.interimResults = false;

  let active = true;
  let stopping = false;
  let finalText = '';
  function detach() {
    active = false;
    recognition.onresult = null;
    recognition.onerror = null;
    recognition.onend = null;
  }
  function abortNative() {
    try { recognition.abort(); } catch { /* Already stopped. */ }
  }
  function finish(error?: string) {
    if (!active) return;
    detach();
    if (error) abortNative();
    try {
      if (error || !finalText) callbacks.onError(error || 'no-speech');
      else callbacks.onFinal(finalText);
    } finally {
      callbacks.onEnd();
    }
  }
  recognition.onresult = event => {
    if (!active) return;
    // Each event includes all results so far. Replacing avoids duplicating results
    // when a browser re-emits an earlier result alongside a new final segment.
    finalText = Array.from(event.results).filter(result => result.isFinal)
      .map(result => result[0]?.transcript ?? '').join('').trim();
  };
  recognition.onerror = event => finish(event.error || 'recognition-failed');
  recognition.onend = () => finish();
  try {
    recognition.start();
  } catch (error) {
    detach();
    abortNative();
    throw error;
  }
  return {
    stop() {
      if (!active || stopping) return;
      stopping = true;
      try { recognition.stop(); } catch { finish('recognition-failed'); }
    },
    abort() {
      if (!active) return;
      detach();
      abortNative();
    },
  };
}
