import { describe, expect, it } from 'vitest';
import { phonemeChart } from '../phonemeChart';
import { frontVowelsUnit } from '../frontVowelsUnit';

describe('48 音课程图核对', () => {
  it('按总表顺序保留 20 个元音、28 个辅音及每一行的列序', () => {
    expect(phonemeChart.map(p => p.ordinal)).toEqual(Array.from({ length: 48 }, (_, i) => i + 1));
    expect(new Set(phonemeChart.map(p => p.id)).size).toBe(48);
    const rows = new Map<string, string[]>();
    for (const p of phonemeChart) {
      const key = [p.family, p.group, p.row].join('/');
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key)!.push(p.chartSymbol);
    }
    expect([...rows].map(([key, symbols]) => key + ' ' + symbols.join(' '))).toEqual([
      '元音/单元音/前元音 i: i e æ', '元音/单元音/中元音 ʌ ə: ə', '元音/单元音/后元音 u: u ɔ: ɔ a:',
      '元音/双元音/开合双元音 ei ai ɔi əu au', '元音/双元音/集中双元音 iə εə uə',
      '辅音/爆破音/清辅音 p t k', '辅音/爆破音/浊辅音 b d g',
      '辅音/摩擦音/清辅音 f s ʃ θ h', '辅音/摩擦音/浊辅音 v z ʒ ð',
      '辅音/破擦音/清辅音 tʃ tr ts', '辅音/破擦音/浊辅音 dʒ dr dz',
      '辅音/鼻音/浊辅音 m n ŋ', '辅音/舌侧音/浊辅音 l r', '辅音/半元音/浊辅音 w j',
    ]);
  });

  it('前四项复用课程 ID，其余优先字卡，缺卡读总表，长音排印统一', () => {
    expect(phonemeChart.slice(0, 4).map(p => [p.id, p.courseSymbol]))
      .toEqual(frontVowelsUnit.phonemes.map(p => [p.id, p.teachingIpa]));
    expect(phonemeChart.filter(p => p.courseSource === 'confirmed-front')).toHaveLength(4);
    expect(phonemeChart.filter(p => p.courseSource === 'card')).toHaveLength(36);
    expect(phonemeChart.filter(p => p.courseSource === 'chart')).toHaveLength(8);
    expect(phonemeChart.map(p => p.courseSymbol)).toEqual([
      '/iː/', '/ɪ/', '/e/', '/æ/', '/ʌ/', '/ɜː/', '/ə/', '/uː/', '/ʊ/', '/ɔː/', '/ɒ/', '/aː/',
      '/eɪ/', '/aɪ/', '/ɔɪ/', '/əʊ/', '/aʊ/', '/ɪə/', '/eə/', '/ʊə/',
      '/p/', '/t/', '/k/', '/b/', '/d/', '/g/', '/f/', '/s/', '/ʃ/', '/θ/', '/h/', '/v/', '/z/', '/ʒ/', '/ð/',
      '/tʃ/', '/tr/', '/ts/', '/dʒ/', '/dr/', '/dz/', '/m/', '/n/', '/ŋ/', '/l/', '/r/', '/w/', '/j/',
    ]);
    expect(phonemeChart.filter(p => p.groupNavigationOnly).map(p => p.chartSymbol))
      .toEqual(['tr', 'ts', 'dr', 'dz', 'l', 'r']);
  });

  it('五张不同字卡各有八个音，并列保留有差异的字形', () => {
    for (const p of phonemeChart) expect(p.cardSymbol === null).toBe(p.cardPage === null);
    for (let page = 1; page <= 5; page++) {
      expect(phonemeChart.filter(p => p.cardPage === page)).toHaveLength(8);
    }
    expect(phonemeChart.filter(p => p.cardPage === null).map(p => p.chartSymbol))
      .toEqual(['θ', 'h', 'ð', 'tʃ', 'ŋ', 'r', 'w', 'j']);
    expect(phonemeChart.filter(p => p.cardSymbol !== null && p.chartSymbol !== p.cardSymbol)
      .map(p => [p.chartSymbol, p.cardSymbol])).toEqual([
      ['i', 'ɪ'], ['ə:', 'ɜ:'], ['u', 'ʊ'], ['ɔ', 'ɒ'],
      ['ei', 'eɪ'], ['ai', 'aɪ'], ['ɔi', 'ɔɪ'], ['əu', 'əʊ'], ['au', 'aʊ'],
      ['iə', 'ɪə'], ['εə', 'eə'], ['uə', 'ʊə'],
    ]);
  });
});
