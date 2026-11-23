import catalog from './frontVowelsCatalog.json';
import { collectPhonemeHotspots, type SceneHotspot } from '../domain/sceneHotspots';
import type { ExampleSentence, ExpressionPrompt, ListeningQuestion, MediaRef, Phoneme, UnitManifest } from '../types/course';

export const FRONT_VOWELS_UNIT_ID = 'front-vowels-1';
const mediaBase = import.meta.env.BASE_URL + 'media/front-vowels/';
export const FRONT_VOWEL_CREDITS_URL = mediaBase + 'credits.html';

interface Asset {
  type: string;
  path: string;
  course_symbols: string[];
  use: string;
  speaker_id?: string;
  source: {
    page: string;
    title_or_transcript: string;
    attribution: string;
    attribution_url?: string;
    license: string;
    license_url: string;
    changes_zh: string;
  };
}
interface TextClip {
  text: string;
  meaning_zh: string;
  target_symbols: string[];
  target_words: string[];
  audio_asset_id: string | null;
  preteach_zh: string;
}
type TextPair = { question: TextClip; answer: TextClip };
type Variant = 'original' | 'alternative';
interface Slot<T> {
  id: string;
  selected_variant: Variant | null;
  demo_variant: Variant;
  original: T;
  alternative: T;
}

const assets: Record<string, Asset> = catalog.assets;
const placements: Record<string, { id: string; x: number; y: number; assessmentIpa: string }> = {
  '/iː/': { id: 'i-long', x: 22, y: 68, assessmentIpa: '/iː/' },
  '/ɪ/': { id: 'i-short', x: 38, y: 42, assessmentIpa: '/ɪ/' },
  '/e/': { id: 'e-mid', x: 62, y: 42, assessmentIpa: '/ɛ/' },
  '/æ/': { id: 'ae', x: 78, y: 68, assessmentIpa: '/æ/' },
};
const phonemeIds = (symbols: string[]) => symbols.map((symbol) => placements[symbol].id);

function media(assetId: string): MediaRef {
  const asset = assets[assetId];
  const kind = asset.type === 'lesson_video' ? 'video' : asset.type === 'articulation_diagram' ? 'image' : 'audio';
  return {
    id: assetId,
    kind,
    src: mediaBase + asset.path,
    status: 'ready',
    accent: 'american',
    speakerId: asset.speaker_id,
    source: asset.source.page,
    attribution: asset.source.attribution,
    attributionUrl: asset.source.attribution_url,
    license: asset.source.license,
    licenseUrl: asset.source.license_url,
    changes: asset.source.changes_zh,
    transcript: asset.source.title_or_transcript,
  };
}

const phonemes: Phoneme[] = catalog.lessons.map((lesson) => {
  const { id, x, y, assessmentIpa } = placements[lesson.symbol];
  return {
    id, order: lesson.order, teachingIpa: lesson.symbol, assessmentIpa,
    courtyardPosition: { x, y },
    mouthNote: lesson.mouth_tip_zh, tongueNote: lesson.tongue_tip_zh,
    sourceSymbol: lesson.source_video_symbol,
    videoReferencePointsZh: lesson.video_reference_points_zh,
    demoVideo: media(lesson.video_asset_id), mouthImage: media(lesson.diagram_asset_id),
  };
});

const words = catalog.lessons.flatMap((lesson) => lesson.words.map((word) => ({
  id: 'word-' + word.text,
  text: word.text,
  meaningZh: word.meaning_zh,
  ipa: word.ipa_us,
  targetPhonemeId: placements[lesson.symbol].id,
  targetLetters: word.target_grapheme,
  official: true,
  audios: Object.values(word.audio_by_speaker).filter((id): id is string => Boolean(id)).map(media),
})));

const listeningQuestions: ListeningQuestion[] = catalog.listening_items.map((item) => {
  const asset = assets[item.audio_asset_id];
  return {
    id: item.id,
    instruction: item.prompt_zh,
    targetPhonemeId: placements[asset.course_symbols[0]].id,
    wordId: 'word-' + asset.source.title_or_transcript,
    pool: item.stage === 'practice' ? 'practice' : 'retest',
    official: true,
    speakerId: asset.speaker_id,
    audio: media(item.audio_asset_id),
    options: item.options.map((text) => ({ id: text, text })),
    correctOptionId: item.answer,
  };
});

function clipAudio(clip: TextClip, id: string): MediaRef {
  return clip.audio_asset_id ? media(clip.audio_asset_id) : { id, kind: 'audio', status: 'pending' };
}

function selectedVersion<T>(slot: Slot<T>, preview: boolean): Variant {
  return slot.selected_variant ?? (preview ? slot.demo_variant : 'original');
}

function sentence(slot: Slot<TextClip>, preview: boolean): ExampleSentence {
  const version = selectedVersion(slot, preview);
  const clip = slot[version];
  const targets = phonemeIds(clip.target_symbols);
  const id = 'sentence-' + slot.id.replace('sentence_', '') + '-' + version;
  return {
    id, text: clip.text, meaningZh: clip.meaning_zh, targetPhonemeId: targets[0],
    targetPhonemeIds: targets, targetWords: clip.target_words,
    targetWordIds: clip.target_words.filter((target) => words.some((word) => word.text === target)).map((word) => 'word-' + word),
    preteachZh: clip.preteach_zh, official: slot.selected_variant === version,
    audio: clipAudio(clip, id + '-audio'),
  };
}

function expression(slot: Slot<TextPair>, preview: boolean): ExpressionPrompt {
  const version = selectedVersion(slot, preview);
  const { question, answer } = slot[version];
  const id = 'expr-' + slot.id.replace('qa_', '') + '-' + version;
  return {
    id, questionText: question.text, questionMeaningZh: question.meaning_zh,
    referenceAnswer: answer.text, referenceMeaningZh: answer.meaning_zh,
    official: slot.selected_variant === version,
    questionTargetPhonemeIds: phonemeIds(question.target_symbols),
    questionTargetWords: question.target_words,
    answerTargetPhonemeIds: phonemeIds(answer.target_symbols),
    answerTargetWords: answer.target_words,
    preteachZh: [question.preteach_zh, answer.preteach_zh].join(' / '),
    questionAudio: clipAudio(question, id + '-question'), answerAudio: clipAudio(answer, id + '-answer'),
  };
}

function makeUnit(preview: boolean): UnitManifest {
  return {
    id: FRONT_VOWELS_UNIT_ID, title: '前元音', groupName: '前元音', storyTheme: '童话庭院', accent: 'american',
    background: { id: 'bg-courtyard', kind: 'image', status: 'pending', source: '应用内绘制的庭院', license: '项目自制' },
    phonemes, words, listeningQuestions,
    sentences: (catalog.sentences as Slot<TextClip>[]).map((slot) => sentence(slot, preview)),
    expressions: (catalog.qa_pairs as Slot<TextPair>[]).map((slot) => expression(slot, preview)),
  };
}

export const frontVowelsUnit = makeUnit(false);
export const previewFrontVowelsUnit = makeUnit(true);

export function sortedPhonemes(manifest: UnitManifest = frontVowelsUnit) {
  return [...manifest.phonemes].sort((a, b) => a.order - b.order);
}

const wordPositions = [
  { text: 'sheep', x: 10, y: 84 }, { text: 'sit', x: 22, y: 28 },
  { text: 'bed', x: 78, y: 28 }, { text: 'cat', x: 90, y: 84 },
];

export const exampleWordHotspots: SceneHotspot[] = wordPositions.map(({ text, x, y }) => {
  const word = words.find((item) => item.text === text)!;
  return {
    id: 'hotspot-' + word.id, targetId: word.id, kind: 'word', label: text,
    official: word.official, position: { x, y }, hitRadius: 36, media: word.audios[0],
    caption: [word.text, word.ipa, word.meaningZh].join('　'),
  };
});

export function frontVowelHotspots(): SceneHotspot[] {
  return [...collectPhonemeHotspots(frontVowelsUnit), ...exampleWordHotspots];
}
