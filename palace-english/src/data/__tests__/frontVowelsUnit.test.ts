import credits from '../../../public/media/front-vowels/credits.html?raw';
import { describe, expect, it } from 'vitest';
import { evaluateMediaReadiness } from '../../domain/mediaReadiness';
import { isMediaReady } from '../../types/course';
import { frontVowelsUnit as unit, previewFrontVowelsUnit as preview } from '../frontVowelsUnit';
import catalog from '../frontVowelsCatalog.json';

describe('前元音素材接入', () => {
  it('四课顺序、逐音视频与舌位图都对应课程音标', () => {
    expect(unit.id).toBe('front-vowels-1');
    expect(unit.phonemes.map((phoneme) => phoneme.teachingIpa)).toEqual(['/iː/', '/ɪ/', '/e/', '/æ/']);
    expect(unit.phonemes[2].assessmentIpa).toBe('/ɛ/');
    expect(unit.phonemes.map((phoneme) => phoneme.id)).toEqual(['i-long', 'i-short', 'e-mid', 'ae']);
    for (const phoneme of unit.phonemes) {
      expect(phoneme.demoVideo.kind).toBe('video');
      expect(phoneme.mouthImage?.kind).toBe('image');
      expect(isMediaReady(phoneme.demoVideo) && isMediaReady(phoneme.mouthImage)).toBe(true);
      expect(unit.words.filter((word) => word.targetPhonemeId === phoneme.id)).toHaveLength(3);
    }
  });

  it('每个词有真实说话人，pan 仅用 B，练习与复测分别使用 A 和 B', () => {
    expect(unit.words).toHaveLength(12);
    for (const word of unit.words) {
      expect(word.official).toBe(true);
      expect(word.audios.map((audio) => audio.speakerId)).toEqual(
        word.text === 'pan' ? ['speaker_b'] : ['speaker_a', 'speaker_b'],
      );
      expect(word.audios.every((audio) => isMediaReady(audio) && audio.transcript === word.text)).toBe(true);
    }
    expect(unit.listeningQuestions.filter((item) => item.pool === 'practice')).toHaveLength(15);
    expect(unit.listeningQuestions.filter((item) => item.pool === 'retest')).toHaveLength(18);
    for (const item of unit.listeningQuestions) {
      const word = unit.words.find((entry) => entry.id === item.wordId);
      expect(item.official).toBe(true);
      expect(word?.audios.map((audio) => audio.id)).toContain(item.audio.id);
      expect(item.speakerId).toBe(item.pool === 'practice' ? 'speaker_a' : 'speaker_b');
      expect(item.options.map((option) => option.id)).toContain(item.correctOptionId);
    }
  });

  it('正式用稿待定，体验版的四句、两问两答可播放并按实际答案提供目标词', () => {
    expect(evaluateMediaReadiness(unit)).toEqual({ listening: true, shadowing: false, expression: false });
    expect(evaluateMediaReadiness(preview)).toEqual({ listening: true, shadowing: true, expression: true });
    expect([...unit.sentences, ...unit.expressions, ...preview.sentences, ...preview.expressions].every((item) => !item.official)).toBe(true);
    expect(unit.sentences.every((item) => !item.audio.src)).toBe(true);
    expect(unit.expressions[0].answerAudio.transcript).toBe('Yes, it is.');
    expect(unit.expressions[0].answerTargetPhonemeIds).toEqual(['e-mid', 'i-short']);
    expect(preview.expressions.map((item) => item.answerTargetWords)).toEqual([['pen'], ['black', 'cat']]);
    for (const item of preview.expressions) {
      expect(item.questionAudio.transcript).toBe(item.questionText);
      expect(item.answerAudio.transcript).toBe(item.referenceAnswer);
    }
  });

  it('导入的每份媒体随项目发布，逐项可查署名与授权', () => {
    const mediaFiles = import.meta.glob('/public/media/front-vowels/**/*', { query: '?url' });
    expect(Object.keys(catalog.assets)).toHaveLength(40);
    for (const [id, asset] of Object.entries(catalog.assets)) {
      expect('/public/media/front-vowels/' + asset.path in mediaFiles).toBe(true);
      expect(credits).toContain('id="' + id + '"');
      expect(asset.source.attribution).toBeTruthy();
      expect(asset.source.license_url).toMatch(/^https:\/\//);
    }
  });
});
