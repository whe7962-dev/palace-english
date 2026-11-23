import { describe, expect, it, vi } from 'vitest';
import { IDBObjectStore } from 'fake-indexeddb';
import { deleteRecording, listRecordings, listRecordingsByUnit, saveRecording } from '../recordingStore';
import { analyzeRecordingQuality } from '../../domain/recordingQuality';

describe('本地录音存储与音量检查', () => {
  it('可以保存、列出和删除浏览器内的录音', async () => {
    const saved = await saveRecording({
      unitId: 'front-vowels-1',
      itemId: 'word-see',
      mimeType: 'audio/webm',
      blob: new Blob(['hello'], { type: 'audio/webm' }),
    });
    const listed = await listRecordings('word-see');
    expect(listed.map((item) => item.id)).toContain(saved.id);
    await deleteRecording(saved.id);
    const after = await listRecordings('word-see');
    expect(after.map((item) => item.id)).not.toContain(saved.id);
  });

  it('按课程列出录音，重置进度的测试数据仍可被读取', async () => {
    const kept = await saveRecording({
      unitId: 'front-vowels-1',
      itemId: 'qa-test-tone',
      mimeType: 'audio/wav',
      blob: new Blob(['tone'], { type: 'audio/wav' }),
    });
    const other = await saveRecording({
      unitId: 'another-unit',
      itemId: 'other',
      mimeType: 'audio/wav',
      blob: new Blob(['other'], { type: 'audio/wav' }),
    });
    const listed = await listRecordingsByUnit('front-vowels-1');
    const ids = listed.map((item) => item.id);
    expect(ids).toContain(kept.id);
    expect(ids).not.toContain(other.id);
    await deleteRecording(kept.id);
    await deleteRecording(other.id);
  });

  it('写请求成功后事务被取消，会报告失败并保留原状态', async () => {
    const record = {
      unitId: 'abort-test', itemId: 'rollback', mimeType: 'audio/webm',
      blob: new Blob(['synthetic']),
    };
    const proto = IDBObjectStore.prototype;
    const originalPut = proto.put;
    const put = vi.spyOn(proto, 'put').mockImplementationOnce(function (this: IDBObjectStore, ...args) {
      const request = originalPut.apply(this, args);
      request.addEventListener('success', () => this.transaction.abort());
      return request;
    });
    try {
      await expect(saveRecording(record)).rejects.toThrow();
      expect(await listRecordings(record.itemId, record.unitId)).toHaveLength(0);
    } finally { put.mockRestore(); }

    const saved = await saveRecording(record);
    const originalDelete = proto.delete;
    const remove = vi.spyOn(proto, 'delete').mockImplementationOnce(function (this: IDBObjectStore, ...args) {
      const request = originalDelete.apply(this, args);
      request.addEventListener('success', () => this.transaction.abort());
      return request;
    });
    try {
      await expect(deleteRecording(saved.id)).rejects.toThrow();
      expect(await listRecordings(record.itemId, record.unitId)).toHaveLength(1);
    } finally { remove.mockRestore(); }
    await deleteRecording(saved.id);
  });

  it('相同条目编号分属不同课程时按课程返回，旧调用仍能列出两份', async () => {
    const input = { itemId: 'shared-word', mimeType: 'audio/webm', blob: new Blob(['sample']) };
    const a = await saveRecording({ ...input, unitId: 'course-a' });
    const b = await saveRecording({ ...input, unitId: 'course-b' });
    expect((await listRecordings(input.itemId, 'course-a')).map((entry) => entry.id)).toEqual([a.id]);
    expect(await listRecordings(input.itemId)).toHaveLength(2);
    await deleteRecording(a.id);
    await deleteRecording(b.id);
  });

  it('过轻或过短只提示重录，不给出发音分数', () => {
    const quiet = analyzeRecordingQuality(new Float32Array(16000).fill(0.0001), 16000);
    expect(quiet.ok).toBe(false);
    expect(quiet.issue).toBe('too-quiet');
    expect(quiet.message).toMatch(/不算分数低/);

    const short = analyzeRecordingQuality(new Float32Array(100).fill(0.2), 16000);
    expect(short.ok).toBe(false);
    expect(short.issue).toBe('too-short');
  });
});
