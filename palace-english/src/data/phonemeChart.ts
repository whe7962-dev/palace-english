export type CardPage = 1 | 2 | 3 | 4 | 5;
type VowelRow = '前元音' | '中元音' | '后元音' | '开合双元音' | '集中双元音';
type ConsonantGroup = '爆破音' | '摩擦音' | '破擦音' | '鼻音' | '舌侧音' | '半元音';

type ChartGrouping =
  | { family: '元音'; group: '单元音' | '双元音'; row: VowelRow }
  | { family: '辅音'; group: ConsonantGroup; row: '清辅音' | '浊辅音' };

export type ChartEntry = ChartGrouping & {
  readonly id: string;
  readonly ordinal: number;
  /** 总表和字卡的字形转录均省去外层方括号，普通冒号按图保留。 */
  readonly chartSymbol: string;
  readonly cardSymbol: string | null;
  /** 取首次出现的字卡页码。后五个附件为相同文件。 */
  readonly cardPage: CardPage | null;
  /** 用户确认的教学主标记，已排印长音符。 */
  readonly courseSymbol: string;
  readonly courseSource: 'confirmed-front' | 'card' | 'chart';
  /** 这些音保留图上分组供导航；试题使用实际口舌、气流动作。 */
  readonly groupNavigationOnly: boolean;
};

// 每个位置有独立编号。调整符号写法或新增字卡不会改变课程条目的 ID。
type Cell = readonly [
  ordinal: number, chartSymbol: string, cardSymbol: string | null, cardPage: CardPage | null,
];

const frontVowels = [
  { id: 'i-long', courseSymbol: '/iː/' },
  { id: 'i-short', courseSymbol: '/ɪ/' },
  { id: 'e-mid', courseSymbol: '/e/' },
  { id: 'ae', courseSymbol: '/æ/' },
] as const;

const navigationOnlySymbols = new Set(['tr', 'dr', 'ts', 'dz', 'l', 'r']);

function chartRow(grouping: ChartGrouping, cells: readonly Cell[]): ChartEntry[] {
  return cells.map(([ordinal, chartSymbol, cardSymbol, cardPage]) => {
    const front = ordinal <= 4 ? frontVowels[ordinal - 1] : undefined;
    return {
      ...grouping, ordinal, chartSymbol, cardSymbol, cardPage,
      id: front?.id ?? 'chart-' + String(ordinal).padStart(2, '0'),
      courseSymbol: front?.courseSymbol ?? '/' + (cardSymbol ?? chartSymbol).replaceAll(':', 'ː') + '/',
      courseSource: front ? 'confirmed-front' : cardSymbol !== null ? 'card' : 'chart',
      groupNavigationOnly: grouping.family === '辅音' && navigationOnlySymbols.has(chartSymbol),
    };
  });
}

export const phonemeChart: readonly ChartEntry[] = [
  ...chartRow({ family: '元音', group: '单元音', row: '前元音' }, [
    [1, 'i:', 'i:', 5], [2, 'i', 'ɪ', 4], [3, 'e', 'e', 4], [4, 'æ', 'æ', 4],
  ]),
  ...chartRow({ family: '元音', group: '单元音', row: '中元音' }, [
    [5, 'ʌ', 'ʌ', 5], [6, 'ə:', 'ɜ:', 5], [7, 'ə', 'ə', 5],
  ]),
  ...chartRow({ family: '元音', group: '单元音', row: '后元音' }, [
    [8, 'u:', 'u:', 5], [9, 'u', 'ʊ', 4], [10, 'ɔ:', 'ɔ:', 5], [11, 'ɔ', 'ɒ', 5],
    [12, 'a:', 'a:', 5],
  ]),
  ...chartRow({ family: '元音', group: '双元音', row: '开合双元音' }, [
    [13, 'ei', 'eɪ', 4], [14, 'ai', 'aɪ', 4], [15, 'ɔi', 'ɔɪ', 4],
    [16, 'əu', 'əʊ', 3], [17, 'au', 'aʊ', 3],
  ]),
  ...chartRow({ family: '元音', group: '双元音', row: '集中双元音' }, [
    [18, 'iə', 'ɪə', 4], [19, 'εə', 'eə', 3], [20, 'uə', 'ʊə', 3],
  ]),
  ...chartRow({ family: '辅音', group: '爆破音', row: '清辅音' }, [
    [21, 'p', 'p', 3], [22, 't', 't', 3], [23, 'k', 'k', 2],
  ]),
  ...chartRow({ family: '辅音', group: '爆破音', row: '浊辅音' }, [
    [24, 'b', 'b', 3], [25, 'd', 'd', 3], [26, 'g', 'g', 2],
  ]),
  ...chartRow({ family: '辅音', group: '摩擦音', row: '清辅音' }, [
    [27, 'f', 'f', 2], [28, 's', 's', 2], [29, 'ʃ', 'ʃ', 2],
    [30, 'θ', null, null], [31, 'h', null, null],
  ]),
  ...chartRow({ family: '辅音', group: '摩擦音', row: '浊辅音' }, [
    [32, 'v', 'v', 2], [33, 'z', 'z', 2], [34, 'ʒ', 'ʒ', 2], [35, 'ð', null, null],
  ]),
  ...chartRow({ family: '辅音', group: '破擦音', row: '清辅音' }, [
    [36, 'tʃ', null, null], [37, 'tr', 'tr', 1], [38, 'ts', 'ts', 1],
  ]),
  ...chartRow({ family: '辅音', group: '破擦音', row: '浊辅音' }, [
    [39, 'dʒ', 'dʒ', 1], [40, 'dr', 'dr', 1], [41, 'dz', 'dz', 1],
  ]),
  ...chartRow({ family: '辅音', group: '鼻音', row: '浊辅音' }, [
    [42, 'm', 'm', 1], [43, 'n', 'n', 1], [44, 'ŋ', null, null],
  ]),
  ...chartRow({ family: '辅音', group: '舌侧音', row: '浊辅音' }, [
    [45, 'l', 'l', 1], [46, 'r', null, null],
  ]),
  ...chartRow({ family: '辅音', group: '半元音', row: '浊辅音' }, [
    [47, 'w', null, null], [48, 'j', null, null],
  ]),
];
