import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { practiceMicBusy, subscribePracticeMic } from '../../domain/practiceMicrophone';
import {
  installLocalDictation, probeLocalDictation, startLocalDictation,
  type LocalDictationAvailability, type LocalDictationSession,
} from '../../speech/localDictation';
import { GhostButton, SecondaryButton } from '../shared/UiBits';

type Phase = LocalDictationAvailability | 'closed' | 'checking' | 'installing' | 'listening' | 'stopping' | 'review' | 'failed';
interface Props {
  disabled: boolean;
  candidate: string;
  onCandidateChange: (text: string) => void;
  onInsert: (text: string) => void;
  onPendingChange?: (pending: boolean) => void;
}

function errorHint(code: string) {
  switch (code) {
    case 'not-allowed':
    case 'NotAllowedError': return '请在 Chrome 的网站设置中允许使用麦克风，然后再试一次。';
    case 'audio-capture': return '请检查麦克风是否可用，然后重试。';
    case 'no-speech': return '这次没有听清。可以重说，也可以直接打字。';
    case 'language-not-supported':
    case 'language-unavailable': return '普通话语言包暂时不可用，请重新检查。';
    default: return '这次本机听写未完成。可以再试一次或直接打字。';
  }
}

export function NotebookDictation({ disabled, candidate, onCandidateChange, onInsert, onPendingChange }: Props) {
  const [phase, setPhase] = useState<Phase>('closed');
  const [hint, setHint] = useState('');
  const generation = useRef(0);
  const recording = useRef<LocalDictationSession | null>(null);
  // A final result can arrive after the learner has typed more in the same draft.
  const writeCandidate = useRef(onCandidateChange);
  writeCandidate.current = onCandidateChange;
  const micBusy = useSyncExternalStore(subscribePracticeMic, practiceMicBusy);
  const reviewing = Boolean(candidate) || phase === 'review';
  const active = phase === 'listening' || phase === 'stopping';
  useEffect(() => {
    onPendingChange?.(active || reviewing);
    return () => onPendingChange?.(false);
  }, [onPendingChange, active, reviewing]);

  // Some Chrome devices accept stop() without ever delivering a final result or end event.
  useEffect(() => {
    if (phase !== 'stopping') return;
    const token = generation.current;
    const timeout = window.setTimeout(() => {
      if (generation.current !== token || !recording.current) return;
      generation.current++;
      recording.current.abort();
      recording.current = null;
      setHint('Chrome 暂时没有返回转写。原来的笔记已保留，可以重新听写或打字。');
      setPhase('failed');
    }, 10000);
    return () => window.clearTimeout(timeout);
  }, [phase]);

  useEffect(() => {
    function release(hint: string) {
      if (!recording.current) return;
      generation.current++;
      recording.current.abort();
      recording.current = null;
      setHint(hint);
      setPhase('available');
    }
    const unsubscribe = subscribePracticeMic(() => {
      if (practiceMicBusy()) release('已停止听写，可以录制这道题的答案。');
    });
    const onHide = () => { if (document.hidden) release('回到本页后可以重新开始听写。'); };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      generation.current++;
      recording.current?.abort();
      recording.current = null;
      unsubscribe();
      document.removeEventListener('visibilitychange', onHide);
    };
  }, []);

  async function check(install: boolean) {
    const token = ++generation.current;
    setHint('');
    setPhase(install ? 'installing' : 'checking');
    try {
      if (install && !(await installLocalDictation())) throw new Error('install');
      const status = await probeLocalDictation();
      if (generation.current === token) setPhase(status);
    } catch {
      if (generation.current !== token) return;
      setHint(install ? '语言包尚未安装成功。可以重新检查，或继续打字、手写。' : '未能检查本机普通话语言包。');
      setPhase('failed');
    }
  }

  function start() {
    if (disabled || practiceMicBusy() || phase !== 'available' || recording.current || reviewing) return;
    const token = ++generation.current;
    setHint('');
    setPhase('listening');
    try {
      recording.current = startLocalDictation({
        onFinal: text => {
          if (generation.current !== token) return;
          writeCandidate.current(text);
          setPhase('review');
        },
        onError: code => {
          if (generation.current !== token) return;
          setHint(errorHint(code));
          setPhase('failed');
        },
        onEnd: () => { if (generation.current === token) recording.current = null; },
      });
    } catch (error) {
      setHint(errorHint(error instanceof Error ? error.name : ''));
      setPhase('failed');
    }
  }

  function cancel() {
    generation.current++;
    recording.current?.abort();
    recording.current = null;
    if (reviewing) onCandidateChange('');
    setHint('');
    setPhase('closed');
  }

  return <div className="notebook-dictation">
    {reviewing ? <>
      <label className="notebook-field">请核对转写，可以修改
        <textarea data-testid="notebook-voice-transcript" value={candidate} disabled={disabled} rows={2}
          onChange={event => { setPhase('review'); onCandidateChange(event.target.value); }} />
      </label>
      <SecondaryButton data-testid="notebook-voice-insert" disabled={disabled || !candidate.trim()} onClick={() => {
        onInsert(candidate.trim());
        setHint('');
        setPhase('closed');
      }}>确认加入笔记</SecondaryButton>
    </> : <>
      {phase === 'closed' && <GhostButton data-testid="notebook-voice-toggle" disabled={disabled} onClick={() => void check(false)}>语音输入</GhostButton>}
      {phase === 'checking' && <span role="status">正在检查本机听写…</span>}
      {phase === 'downloadable' && <>
        <p>首次使用需下载普通话语言包，之后由 Chrome 在本机听写。</p>
        <SecondaryButton data-testid="notebook-voice-install" onClick={() => void check(true)}>下载普通话语言包</SecondaryButton>
      </>}
      {phase === 'installing' && <span role="status">Chrome 正在准备普通话语言包…</span>}
      {phase === 'downloading' && <p>普通话语言包正在下载。</p>}
      {(phase === 'unsupported' || phase === 'unavailable') && <p>当前浏览器无法在本机听写普通话。可以继续打字或手写。</p>}
      {phase === 'available' && <>
        <p>{micBusy ? '正在录制习题答案，录完后可以听写笔记。' : '用普通话说出想记的内容。声音在本机处理，写入前可以修改。'}</p>
        <SecondaryButton data-testid="notebook-voice-start" disabled={disabled || micBusy} onClick={start}>开始听写</SecondaryButton>
      </>}
      {active && <>
        <p role="status">{phase === 'listening' ? '正在本机听写…' : '正在整理这次听写…'}</p>
        <SecondaryButton data-testid="notebook-voice-stop" disabled={phase === 'stopping'} onClick={() => {
          setPhase('stopping'); recording.current?.stop();
        }}>结束听写</SecondaryButton>
      </>}
      {hint && <p role="status">{hint}</p>}
      {(phase === 'failed' || phase === 'downloading') && <GhostButton onClick={() => void check(false)}>重新检查</GhostButton>}
    </>}
    {(phase !== 'closed' || reviewing) && <GhostButton data-testid="notebook-voice-cancel" onClick={cancel}>
      {reviewing ? '放弃这次转写' : active ? '取消听写' : '收起语音输入'}
    </GhostButton>}
  </div>;
}
