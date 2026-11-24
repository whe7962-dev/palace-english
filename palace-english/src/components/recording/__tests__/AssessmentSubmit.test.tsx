import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { expect, it, vi } from 'vitest';
import { frontVowelsUnit } from '../../../data/frontVowelsUnit';
import { useLearningSession } from '../../../hooks/useLearningSession';
import * as recorder from '../../../hooks/useRecorder';
import * as store from '../../../storage/recordingStore';
import type { AssessmentService } from '../../../types/assessment';
import { AssessmentSubmit } from '../AssessmentSubmit';

it('单词的正式提交只使用本课最新的正式录音', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('indexedDB', new IDBFactory());
  // fake-indexeddb uses the host structured clone; jsdom's Blob loses its contents there.
  const { Blob: TestBlob } = await vi.importActual<{ Blob: typeof Blob }>('node:buffer');
  const reads = vi.spyOn(store, 'listRecordings');
  vi.spyOn(recorder, 'measureQuality').mockResolvedValue({ ok: true, rms: .1, peak: .5, durationSeconds: 1 });
  const assess = vi.fn<AssessmentService['assess']>().mockResolvedValue({ status: 'unconfigured', message: '本地试验' });
  const itemId = frontVowelsUnit.words[0].id;
  const base = { itemId, unitId: frontVowelsUnit.id, mimeType: 'audio/webm' };
  function Exercise() {
    const session = useLearningSession(frontVowelsUnit);
    return <AssessmentSubmit manifest={frontVowelsUnit} itemId={itemId}
      session={{ ...session, assessmentService: { id: 'local-test', isConfigured: () => true, assess } }} />;
  }
  const host = document.createElement('div');
  const root = createRoot(host);
  async function submit() {
    await act(async () => {
      host.querySelector('button')!.click();
      await reads.mock.results.at(-1)!.value;
    });
  }
  try {
    await store.saveRecording({ ...base, scope: 'lesson-preview', createdAt: '2026-02-01', blob: new TestBlob(['preview']) });
    await store.saveRecording({ ...base, unitId: 'other-course', scope: 'formal', blob: new TestBlob(['other']) });
    await act(() => root.render(<Exercise />));
    await submit();
    expect(host.textContent).toContain('请先在正式学习中录下');
    expect(assess).not.toHaveBeenCalled();
    await store.saveRecording({ ...base, scope: 'formal', createdAt: '2026-01-01', blob: new TestBlob(['first formal']) });
    await store.saveRecording({ ...base, scope: 'formal', createdAt: '2026-01-02', blob: new TestBlob(['latest formal']) });
    await submit();
    expect(assess).toHaveBeenCalledOnce();
    expect(await assess.mock.calls[0][0].audioBlob.text()).toBe('latest formal');
  } finally {
    await act(() => root.unmount());
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  }
});
