import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChallengePractice } from '../ChallengePractice';
import { frontVowelsUnit } from '../../../data/frontVowelsUnit';
import { PROGRESS_STORAGE_KEY } from '../../../storage/progressPersistence';

vi.mock('../../recording/RecorderPanel', () => ({
  RecorderPanel: ({ unitId, itemId }: { unitId: string; itemId: string }) =>
    <div data-recording-unit={unitId} data-recording-item={itemId} />,
}));

describe('综合关四音体验', () => {
  let root: Root;
  let host: HTMLDivElement;
  const exit = vi.fn();
  const button = (text: string) => [...host.querySelectorAll('button')].find(b => b.textContent === text)!;
  async function click(text: string) { await act(() => button(text).click()); }
  const player = () => host.querySelector<HTMLAudioElement>('audio')!;
  async function soundEvent(name: string) {
    await act(() => { player().dispatchEvent(new Event(name, { bubbles: true })); });
  }
  async function startListening() {
    for (let i = 0; i < 3; i++) await click('下一个音');
    await click('继续听词写音标');
  }
  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    localStorage.setItem(PROGRESS_STORAGE_KEY, 'formal checkpoint');
    exit.mockClear();
    await act(() => root.render(<ChallengePractice onExit={exit} />));
  });
  afterEach(async () => {
    await act(() => root.unmount());
    host.remove();
    localStorage.removeItem(PROGRESS_STORAGE_KEY);
    vi.unstubAllGlobals();
  });

  it('每个录音关联其体验条目，可在没有麦克风时按顺序体验六项', async () => {
    for (const [i, phoneme] of frontVowelsUnit.phonemes.entries()) {
      const recorder = host.querySelector<HTMLElement>('[data-recording-item]')!;
      expect(recorder.dataset.recordingUnit).not.toBe(frontVowelsUnit.id);
      expect(recorder.dataset.recordingItem).toBe('preview-read-' + phoneme.id);
      expect(button('继续易混音听选')).toBeUndefined();
      await click(i === 3 ? '继续听词写音标' : '下一个音');
    }
    for (const stage of [2, 3, 4, 5, 6]) {
      for (let i = 0; i < 4; i++) {
        expect(host.querySelector('.challenge-step')?.textContent).toContain('第 ' + stage + ' / 6 项');
        expect(host.querySelector('[role="status"]')).toBeNull();
        await click('跳过这题');
      }
    }
    expect(host.querySelector('h1')?.textContent).toBe('四音体验结束');
    const summary = host.querySelector('[data-testid="challenge-summary"]')!;
    expect(summary.querySelectorAll('li')).toHaveLength(6);
    expect(summary.textContent).toContain('已浏览 4/4 项');
    expect(summary.textContent).toContain('已核对 0 题，跳过 4 题');
    await click('返回综合关');
    expect(exit).toHaveBeenCalledOnce();
    expect(localStorage.getItem(PROGRESS_STORAGE_KEY)).toBe('formal checkpoint');
  });

  it('两项听力逐项覆盖四音，未播禁答，发生错误不产生反馈', async () => {
    await startListening();
    const covered = [new Set<string>(), new Set<string>()];
    for (let stage = 0; stage < 2; stage++) {
      for (let i = 0; i < 4; i++) {
        if (stage === 0) await click('选音标');
        const options = [...host.querySelectorAll<HTMLButtonElement>('.challenge-choices button')];
        expect(options.every(o => o.disabled)).toBe(true);
        expect(host.querySelector('.challenge-feedback')).toBeNull();
        const word = frontVowelsUnit.words.find(w => w.audios.some(a => a.src === player().getAttribute('src')))!;
        covered[stage].add(word.targetPhonemeId);
        const target = frontVowelsUnit.phonemes.find(p => p.id === word.targetPhonemeId)!;
        await soundEvent('ended');
        await soundEvent('error');
        expect(options.every(o => o.disabled)).toBe(true);
        expect(host.querySelector('.challenge-feedback')).toBeNull();
        await soundEvent('play');
        await soundEvent('ended');
        expect(options.every(o => !o.disabled)).toBe(true);
        await click(stage === 0 ? target.teachingIpa : word.text);
        expect(host.querySelector('.challenge-feedback')?.textContent).toContain('选对了');
        await click(i !== 3 ? '下一题' : stage === 0 ? '继续易混音听选' : '继续换人听选');
      }
    }
    expect(covered.map(set => set.size)).toEqual([4, 4]);
    expect(host.querySelector('.challenge-step')?.textContent).toContain('第 4 / 6 项');
    expect(localStorage.getItem(PROGRESS_STORAGE_KEY)).toBe('formal checkpoint');
  });

  it('可画、可清除、可自核字形；无手写识别时不生成对错或分数', async () => {
    await startListening();
    await soundEvent('ended');
    expect(button('对照标准字形').disabled).toBe(true);
    const drawing = host.querySelector<SVGSVGElement>('.challenge-ink')!;
    drawing.setPointerCapture = vi.fn();
    await act(() => {
      const draw = new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 60, clientY: 30 });
      Object.defineProperty(draw, 'pointerId', { value: 1 });
      drawing.dispatchEvent(draw);
    });
    expect(drawing.querySelector('polyline')).toBeTruthy();
    await click('对照标准字形');
    expect(host.querySelector('.challenge-feedback')?.textContent).toContain('请对照自己的笔迹');
    expect(host.querySelector('.challenge-feedback')?.textContent).not.toMatch(/选对|得分|不正确/);
    await click('清除笔迹');
    expect(drawing.querySelector('polyline')).toBeNull();
    expect(button('对照标准字形').disabled).toBe(true);
    expect(host.querySelector('.challenge-feedback')).toBeNull();
  });
  it('后续三项可实答，每项覆盖四音；A/B 同词、发音动作和已学易混对均取自课文', async () => {
    await startListening();
    for (let i = 0; i < 8; i++) await click('跳过这题');
    const covered = [new Set<string>(), new Set<string>(), new Set<string>()];
    const course = frontVowelsUnit;
    const fromAudio = (audio: HTMLAudioElement) =>
      course.words.find(w => w.audios.some(media => media.src === audio.getAttribute('src')))!;
    function pastedAudioEvent(target: HTMLAudioElement, name: string) {
      return act(() => { target.dispatchEvent(new Event(name, { bubbles: true })); });
    }
    for (let i = 0; i < 4; i++) {
      const speakers = [...host.querySelectorAll('audio')];
      expect(speakers).toHaveLength(3);
      const [ref1, ref2, prompt] = speakers;
      const answer = fromAudio(prompt);
      covered[0].add(answer.targetPhonemeId);
      expect(prompt.getAttribute('src')).toBe(answer.audios.find(a => a.speakerId === 'speaker_b')?.src);
      expect([fromAudio(ref1).text, fromAudio(ref2).text]).toContain(answer.text);
      expect(fromAudio(ref1).targetPhonemeId).not.toBe(fromAudio(ref2).targetPhonemeId);
      for (const ref of [ref1, ref2]) {
        expect(ref.getAttribute('src')).toBe(fromAudio(ref).audios.find(a => a.speakerId === 'speaker_a')?.src);
        await pastedAudioEvent(ref, 'ended');
      }
      expect(button(answer.text).disabled).toBe(true);
      await pastedAudioEvent(prompt, 'ended');
      await click(answer.text);
      expect(host.querySelector('.challenge-feedback')?.textContent).toContain('选对了');
      await pastedAudioEvent(ref1, 'error');
      expect(button(answer.text).disabled).toBe(true);
      expect(host.querySelector('.challenge-feedback')).toBeNull();
      await pastedAudioEvent(ref1, 'ended');
      await click(answer.text);
      await click(i === 3 ? '继续类别与发音方法' : '下一题');
    }
    for (let i = 0; i < 4; i++) {
      const phoneme = course.phonemes.find(p => p.teachingIpa === host.querySelector('h3 .ipa')?.textContent)!;
      covered[1].add(phoneme.id);
      await click('前元音');
      expect(button('核对两项选择').disabled).toBe(true);
      await click(phoneme.mouthNote + phoneme.tongueNote);
      await click('核对两项选择');
      expect(host.querySelector('.challenge-feedback')?.textContent).toContain('两项都选对了');
      await click(i === 3 ? '继续读词与指认' : '下一题');
    }
    for (let i = 0; i < 4; i++) {
      const word = course.words.find(w => w.text === host.querySelector('h3 [lang="en"]')?.textContent)!;
      const recorder = host.querySelector('[data-recording-item]')!;
      expect(recorder.getAttribute('data-recording-unit')).toBe('front-vowels-challenge-preview');
      expect(recorder.getAttribute('data-recording-item')).toBe('preview-word-' + word.id);
      expect(host.querySelector('.challenge-set')).toBeNull();
      covered[2].add(word.targetPhonemeId);
      const frame = (ipa: string) => ipa.replace(/[iɪɛæ]ː?/g, '_');
      const other = course.words.find(w => w.targetPhonemeId !== word.targetPhonemeId && frame(w.ipa) === frame(word.ipa))!;
      const symbol = (id: string) => course.phonemes.find(p => p.id === id)!.teachingIpa;
      await click('开始指认');
      await click(symbol(word.targetPhonemeId));
      expect(button('核对指认').disabled).toBe(true);
      await click(other.text);
      await click('核对指认');
      expect(host.querySelector('.challenge-feedback')?.textContent).toContain('两项都选对了');
      expect(host.querySelector('.challenge-feedback')?.textContent).not.toMatch(/发音通过|发音达标/);
      await click(i === 3 ? '完成体验' : '下一题');
    }
    expect(covered.map(set => set.size)).toEqual([4, 4, 4]);
    expect(host.querySelector('h1')?.textContent).toBe('四音体验结束');
    expect(localStorage.getItem(PROGRESS_STORAGE_KEY)).toBe('formal checkpoint');
  });

});
