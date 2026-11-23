import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installLocalDictation, probeLocalDictation, startLocalDictation } from '../localDictation';

function nativeDouble(status = 'available') {
  class Recognition {
    static available = vi.fn(async () => status);
    static install = vi.fn(async () => true);
    static instances: Recognition[] = [];
    private local = false;
    get processLocally() { return this.local; }
    set processLocally(value: boolean) { this.local = value; }
    lang = '';
    continuous = true;
    interimResults = true;
    onresult: ((event: { results: ReturnType<typeof result>[] }) => void) | null = null;
    onerror: ((event: { error: string }) => void) | null = null;
    onend: (() => void) | null = null;
    start = vi.fn();
    stop = vi.fn();
    abort = vi.fn();
    constructor() { Recognition.instances.push(this); }
  }
  return Recognition;
}

function result(text: string, isFinal = true) {
  return { 0: { transcript: text }, length: 1, isFinal };
}
function callbacks() { return { onFinal: vi.fn(), onError: vi.fn(), onEnd: vi.fn() }; }

describe('浏览器端侧中文疑问听写', () => {
  beforeEach(() => {
    vi.stubGlobal('isSecureContext', true);
    vi.stubGlobal('SpeechRecognition', undefined);
    vi.stubGlobal('webkitSpeechRecognition', undefined);
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('只识别真正支持本机处理的安全上下文；旧式或伪写入的实例不能启动', async () => {
    expect(await probeLocalDictation()).toBe('unsupported');
    class CloudOnly {
      static available = vi.fn(async () => 'available');
      constructor() { throw new Error('不应实例化云识别器'); }
    }
    vi.stubGlobal('SpeechRecognition', CloudOnly);
    expect(await probeLocalDictation()).toBe('unsupported');
    expect(await installLocalDictation()).toBe(false);
    expect(() => startLocalDictation(callbacks())).toThrow('无法使用设备端');
    expect(CloudOnly.available).not.toHaveBeenCalled();
    const RefusesLocal = nativeDouble();
    Object.defineProperty(RefusesLocal.prototype, 'processLocally', { get: () => false, set: () => {} });
    vi.stubGlobal('webkitSpeechRecognition', RefusesLocal);
    expect(await probeLocalDictation()).toBe('available');
    expect(() => startLocalDictation(callbacks())).toThrow('无法启用设备端');
    expect(RefusesLocal.instances[0].start).not.toHaveBeenCalled();
    vi.stubGlobal('isSecureContext', false);
    expect(await probeLocalDictation()).toBe('unsupported');
    expect(await installLocalDictation()).toBe(false);
    expect(() => startLocalDictation(callbacks())).toThrow();
  });

  it('探测只查询中文本地包；显式安装随点击同步发起，且不启动麦克风', async () => {
    const Native = nativeDouble('downloadable');
    vi.stubGlobal('webkitSpeechRecognition', Native);
    const local = { langs: ['zh-CN'], processLocally: true };
    expect(await probeLocalDictation()).toBe('downloadable');
    expect(Native.available).toHaveBeenCalledWith(local);
    expect(Native.install).not.toHaveBeenCalled();
    const pending = installLocalDictation();
    expect(Native.install).toHaveBeenCalledWith(local);
    expect(await pending).toBe(true);
    Native.available.mockResolvedValue('downloading');
    expect(await probeLocalDictation()).toBe('downloading');
    Native.install.mockResolvedValue(false);
    expect(await installLocalDictation()).toBe(false);
    Native.available.mockResolvedValue('unavailable');
    expect(await probeLocalDictation()).toBe('unavailable');
    Native.available.mockResolvedValue('new-value');
    expect(await probeLocalDictation()).toBe('unavailable');
    expect(Native.instances).toEqual([]);
  });

  it('设定 processLocally、单次中文会话和最终结果，只提交一次候选文字', () => {
    const Native = nativeDouble();
    vi.stubGlobal('SpeechRecognition', Native);
    const handlers = callbacks();
    const session = startLocalDictation(handlers);
    const instance = Native.instances[0];
    expect(instance).toMatchObject({ processLocally: true, lang: 'zh-CN', continuous: false, interimResults: false });
    expect(instance.start).toHaveBeenCalledOnce();
    const send = instance.onresult!;
    const end = instance.onend!;
    send({ results: [result('我要问'), result('错字', false)] });
    send({ results: [result('我要问'), result('舌位。')] });
    expect(handlers.onFinal).not.toHaveBeenCalled();
    session.stop();
    session.stop();
    expect(instance.stop).toHaveBeenCalledOnce();
    end();
    send({ results: [result('过期的文字')] });
    end();
    expect(handlers.onFinal).toHaveBeenCalledExactlyOnceWith('我要问舌位。');
    expect(handlers.onError).not.toHaveBeenCalled();
    expect(handlers.onEnd).toHaveBeenCalledOnce();
  });

  it('取消、卸载或切换练习后，已经排队的文字、错误及结束事件全部失效', () => {
    const Native = nativeDouble();
    vi.stubGlobal('SpeechRecognition', Native);
    const handlers = callbacks();
    const session = startLocalDictation(handlers);
    const instance = Native.instances[0];
    const { onresult, onerror, onend } = instance;
    session.abort();
    session.stop();
    session.abort();
    onresult!({ results: [result('退回前的笔记')] });
    onerror!({ error: 'aborted' });
    onend!();
    expect(instance.abort).toHaveBeenCalledOnce();
    expect(instance.stop).not.toHaveBeenCalled();
    expect(handlers.onFinal).not.toHaveBeenCalled();
    expect(handlers.onError).not.toHaveBeenCalled();
    expect(handlers.onEnd).not.toHaveBeenCalled();
  });

  it('无最终文字、系统报错和语音包权限失败都保留为失败，不回落到在线识别', async () => {
    const Native = nativeDouble();
    vi.stubGlobal('webkitSpeechRecognition', Native);
    Native.available.mockRejectedValue(new Error('policy'));
    await expect(probeLocalDictation()).rejects.toThrow('policy');
    Native.install.mockRejectedValue(new Error('blocked'));
    await expect(installLocalDictation()).rejects.toThrow('blocked');
    for (const reason of ['network', 'not-allowed', 'language-not-supported', 'no-speech']) {
      const handlers = callbacks();
      startLocalDictation(handlers);
      const instance = Native.instances.at(-1)!;
      const end = instance.onend!;
      if (reason === 'no-speech') {
        instance.onresult!({ results: [result('待识别', false)] });
      } else {
        instance.onresult!({ results: [result('候选未完成')] });
        instance.onerror!({ error: reason });
      }
      end();
      expect(handlers.onFinal).not.toHaveBeenCalled();
      expect(handlers.onError).toHaveBeenCalledExactlyOnceWith(reason);
      expect(handlers.onEnd).toHaveBeenCalledOnce();
      expect(instance.processLocally).toBe(true);
      expect(instance.start).toHaveBeenCalledOnce();
    }
    expect(Native.instances.length).toBe(4);
  });
});
