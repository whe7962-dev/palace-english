import { act } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory, IDBIndex, IDBObjectStore } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSE_RESET_EVENT } from '../../../domain/courseReset';
import * as recordings from '../../../storage/recordingStore';
import { RecorderPanel } from '../RecorderPanel';
import { RecordingLibrary } from '../RecordingLibrary';
import { RECORDING_NOTICE_KEY } from '../RecordingConsent';

async function performAndSettle(action: () => void) {
  await act(async () => {
    flushSync(action);
    const writes = [...vi.mocked(recordings.saveRecording).mock.results, ...vi.mocked(recordings.deleteRecording).mock.results];
    await Promise.allSettled(writes.map((call) => call.value));
    // 保存和删除完成后组件还会刷新列表。等候这第二笔事务后再检查界面。
    const reads = [...vi.mocked(recordings.listRecordings).mock.results, ...vi.mocked(recordings.listRecordingsByUnit).mock.results];
    await Promise.allSettled(reads.map(call => call.value));
  });
}

class SimulatedRecorder {
  static instances: SimulatedRecorder[] = [];
  static isTypeSupported() { return true; }
  mimeType = 'audio/webm';
  state = 'inactive';
  ondataavailable: ((event: {data: Blob}) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() { SimulatedRecorder.instances.push(this); }
  start() { this.state = 'recording'; }
  stop() { this.state = 'inactive'; }
  finish() {
    this.ondataavailable?.({ data: new Blob(['simulated audio'], { type: this.mimeType }) });
    this.onstop?.();
  }
}

function microphone() {
  const stop = vi.fn();
  const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
  return { stream, stop };
}

describe('录音操作与条目隔离', () => {
  let host: HTMLDivElement;
  let root: Root;
  let getUserMedia: ReturnType<typeof vi.fn<() => Promise<MediaStream>>>;
  const testButton = (id: string) => host.querySelector<HTMLButtonElement>('[data-testid="' + id + '"]');
  const render = async (itemId: string, scope: recordings.RecordingScope = 'formal') => {
    await performAndSettle(() => root.render(<RecorderPanel unitId="isolated-course" itemId={itemId} scope={scope} />));
  };
  const click = async (id: string) => {
    expect(testButton(id)).toBeTruthy();
    await performAndSettle(() => testButton(id)!.click());
  };
  beforeEach(() => {
    // 保留真实存储实现，跟踪每次操作触发的写入与刷新。
    vi.spyOn(recordings, 'saveRecording');
    vi.spyOn(recordings, 'deleteRecording');
    vi.spyOn(recordings, 'listRecordings');
    vi.spyOn(recordings, 'listRecordingsByUnit');
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('MediaRecorder', SimulatedRecorder);
    getUserMedia = vi.fn();
    vi.stubGlobal('navigator', Object.create(navigator, {
      mediaDevices: { value: { getUserMedia } },
    }));
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL() { return 'blob:simulated'; }
      static revokeObjectURL() {}
    });
    SimulatedRecorder.instances = [];
    localStorage.setItem(RECORDING_NOTICE_KEY, 'yes');
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('麦克风被拒可以重试，停止后可回听、保存，课程重置保留，删除后消失', async () => {
    const mic = microphone();
    getUserMedia.mockRejectedValueOnce(new DOMException('permission', 'NotAllowedError')).mockResolvedValueOnce(mic.stream);
    await render('word-sheep');
    await click('start-recording');
    expect(host.textContent).toContain('没有麦克风权限');
    await click('start-recording');
    await click('stop-recording');
    expect(testButton('start-recording')?.disabled).toBe(true);
    await act(async () => SimulatedRecorder.instances[0].finish());
    expect(mic.stop).toHaveBeenCalledOnce();
    expect(host.querySelector('audio')?.getAttribute('src')).toBe('blob:simulated');
    await click('save-recording');
    expect(testButton('delete-recording')).toBeTruthy();
    expect(await recordings.listRecordings('word-sheep', 'isolated-course')).toHaveLength(1);
    await act(async () => { window.dispatchEvent(new Event(COURSE_RESET_EVENT)); });
    expect(testButton('delete-recording')).toBeTruthy();
    await click('delete-recording');
    expect(testButton('delete-recording')).toBeNull();
    expect(await recordings.listRecordings('word-sheep', 'isolated-course')).toHaveLength(0);
  });

  it('切换条目时立即关闭旧麦克风，旧停止事件不会生成新条目的录音', async () => {
    const first = microphone();
    const second = microphone();
    getUserMedia.mockResolvedValueOnce(first.stream).mockResolvedValueOnce(second.stream);
    await render('word-sheep');
    await click('start-recording');
    const staleStop = SimulatedRecorder.instances[0].onstop!;
    await render('word-ship');
    expect(first.stop).toHaveBeenCalledOnce();
    await click('start-recording');
    await act(async () => staleStop());
    expect(testButton('stop-recording')).toBeTruthy();
    expect(second.stop).not.toHaveBeenCalled();
    expect(testButton('save-recording')).toBeNull();
    await click('stop-recording');
    await act(async () => SimulatedRecorder.instances[1].finish());
    await click('save-recording');
    expect(testButton('delete-recording')).toBeTruthy();
    expect(await recordings.listRecordings('word-sheep')).toHaveLength(0);
    expect(await recordings.listRecordings('word-ship')).toHaveLength(1);
  });

  it('体验录音仅在体验里显示和删除，回到正式课只显示正式录音', async () => {
    const itemId = 'word-pen';
    const formal = await recordings.saveRecording({
      unitId: 'isolated-course', itemId, scope: 'formal', blob: new Blob(['formal']), mimeType: 'audio/webm',
    });
    await render(itemId);
    expect(testButton('delete-recording')).toBeTruthy();
    await render(itemId, 'lesson-preview');
    expect(testButton('delete-recording')).toBeNull();
    getUserMedia.mockResolvedValueOnce(microphone().stream);
    await click('start-recording');
    await click('stop-recording');
    await act(async () => SimulatedRecorder.instances[0].finish());
    await click('save-recording');
    expect((await recordings.listRecordings(itemId, 'isolated-course', 'lesson-preview'))).toHaveLength(1);
    await click('delete-recording');
    expect(testButton('delete-recording')).toBeNull();
    await render(itemId);
    expect(testButton('delete-recording')).toBeTruthy();
    expect((await recordings.listRecordings(itemId)).map(row => row.id)).toEqual([formal.id]);
  });

  it('切换条目后迟到的麦克风许可会释放音轨，空录音不可保存', async () => {
    const first = microphone();
    let grant!: (stream: MediaStream) => void;
    getUserMedia.mockImplementationOnce(() => new Promise((resolve) => { grant = resolve; }));
    await render('word-sheep');
    await click('start-recording');
    await render('word-ship');
    await act(async () => grant(first.stream));
    expect(first.stop).toHaveBeenCalledOnce();
    expect(SimulatedRecorder.instances).toHaveLength(0);
    getUserMedia.mockResolvedValueOnce(microphone().stream);
    await click('start-recording');
    await click('stop-recording');
    await act(async () => SimulatedRecorder.instances[0].onstop?.());
    expect(host.textContent).toContain('没有声音数据');
    expect(testButton('save-recording')).toBeNull();
  });

  it('读取失败给出反馈，同时保留录音入口，换到新条目可以重新读取', async () => {
    vi.spyOn(IDBIndex.prototype, 'getAll').mockImplementationOnce(() => { throw new Error('read'); });
    await render('word-bed');
    expect(host.textContent).toContain('无法读取本地录音');
    expect(host.textContent).not.toContain('还没有保存在本浏览器中的录音');
    expect(testButton('start-recording')?.disabled).toBe(false);
    await render('word-pen');
    expect(host.textContent).not.toContain('无法读取本地录音');
  });

  it('录音册删除后题内同步收起该条播放器，同时保留未保存的新录音', async () => {
    const unitId = 'isolated-course';
    const itemId = 'word-ship';
    await performAndSettle(() => root.render(<>
      <RecorderPanel unitId={unitId} itemId={itemId} scope="formal" />
      <RecordingLibrary unitId={unitId} scope="formal" onClose={() => {}} />
    </>));
    getUserMedia.mockResolvedValueOnce(microphone().stream);
    await click('start-recording');
    await click('stop-recording');
    await act(async () => SimulatedRecorder.instances[0].finish());
    await performAndSettle(() => {
      void recordings.saveRecording({ unitId, itemId, scope: 'formal', blob: new Blob(['previous']), mimeType: 'audio/webm' });
    });
    expect(host.querySelector('[data-testid="recorder-panel"] .item-list audio')).toBeTruthy();
    expect(testButton('delete-library-recording')).toBeTruthy();
    await click('delete-library-recording');
    expect(host.querySelector('[data-testid="recorder-panel"] .item-list audio')).toBeNull();
    expect(testButton('delete-library-recording')).toBeNull();
    expect(testButton('save-recording')).toBeTruthy();
    expect(host.querySelector('.recorder audio')).toBeTruthy();
  });

  it('保存失败保留可重试的草稿，删除失败保留已存录音', async () => {
    getUserMedia.mockResolvedValueOnce(microphone().stream);
    await render('word-sit');
    await click('start-recording');
    await click('stop-recording');
    await act(async () => SimulatedRecorder.instances[0].finish());
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new Error('quota'); });
    await click('save-recording');
    expect(host.textContent).toContain('没保存成功');
    expect(testButton('save-recording')).toBeTruthy();
    await click('save-recording');
    expect(testButton('delete-recording')).toBeTruthy();
    vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementationOnce(() => { throw new Error('read only'); });
    await click('delete-recording');
    expect(host.textContent).toContain('删除失败');
    expect(testButton('delete-recording')).toBeTruthy();
    expect(await recordings.listRecordings('word-sit', 'isolated-course')).toHaveLength(1);
  });
});
