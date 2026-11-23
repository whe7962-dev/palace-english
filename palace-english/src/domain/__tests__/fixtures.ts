import type { ListeningQuestion, MediaRef, UnitManifest } from '../../types/course';
import type { AssessmentOk, AssessmentUnconfigured } from '../../types/assessment';
import { createInitialProgress } from '../learningMachine';
import { evaluateMediaReadiness, type MediaReadiness } from '../mediaReadiness';
import type { FormalContext } from '../learningMachine';

export function readyAudio(id: string): MediaRef {
  return {
    id,
    kind: 'audio',
    status: 'ready',
    src: `/media/test/${id}.wav`,
    speakerId: 'speaker_a',
    accent: 'american',
    source: 'test',
    license: 'test',
  };
}

export function pendingAudio(id: string): MediaRef {
  return {
    ...readyAudio(id),
    status: 'pending',
  };
}

export function makeQuestion(
  id: string,
  correct: string,
  options = ['a', 'b', 'c', 'd'],
  audio: MediaRef = readyAudio(`audio-${id}`),
): ListeningQuestion {
  return {
    id,
    instruction: '请选出你听到的单词',
    targetPhonemeId: 'i-long',
    official: true,
    audio,
    options: options.map((text) => ({ id: text, text })),
    correctOptionId: correct,
  };
}

export function makeBank(count: number, audio: MediaRef | 'ready' | 'pending' = 'ready'): ListeningQuestion[] {
  return Array.from({ length: count }, (_, index) => {
    const id = `q${index + 1}`;
    const media =
      audio === 'ready' ? readyAudio(`audio-${id}`) : audio === 'pending' ? pendingAudio(`audio-${id}`) : audio;
    return makeQuestion(id, 'a', ['a', 'b', 'c', 'd'], media);
  });
}

const demoPhonemes: UnitManifest['phonemes'] = [
  {
    id: 'i-long',
    teachingIpa: '/iː/',
    assessmentIpa: '/iː/',
    order: 1,
    courtyardPosition: { x: 20, y: 70 },
    mouthNote: 'm',
    tongueNote: 't',
    demoVideo: { id: 'v1', kind: 'video', status: 'pending', src: '/v1.mp4' },
  },
  {
    id: 'i-short',
    teachingIpa: '/ɪ/',
    assessmentIpa: '/ɪ/',
    order: 2,
    courtyardPosition: { x: 40, y: 40 },
    mouthNote: 'm',
    tongueNote: 't',
    demoVideo: { id: 'v2', kind: 'video', status: 'pending', src: '/v2.mp4' },
  },
  {
    id: 'e-mid',
    teachingIpa: '/e/',
    assessmentIpa: '/ɛ/',
    order: 3,
    courtyardPosition: { x: 60, y: 40 },
    mouthNote: 'm',
    tongueNote: 't',
    demoVideo: { id: 'v3', kind: 'video', status: 'pending', src: '/v3.mp4' },
  },
  {
    id: 'ae',
    teachingIpa: '/æ/',
    assessmentIpa: '/æ/',
    order: 4,
    courtyardPosition: { x: 80, y: 70 },
    mouthNote: 'm',
    tongueNote: 't',
    demoVideo: { id: 'v4', kind: 'video', status: 'pending', src: '/v4.mp4' },
  },
];

export function makeManifest(overrides?: Partial<UnitManifest> & { readyPractice?: boolean }): UnitManifest {
  const ready = overrides?.readyPractice ?? false;
  const audio = (id: string): MediaRef => (ready ? readyAudio(id) : pendingAudio(id));
  const base: UnitManifest = {
    id: 'front-vowels-1',
    title: '前元音',
    groupName: '前元音',
    storyTheme: '庭院',
    accent: 'american',
    phonemes: demoPhonemes,
    words: [
      {
        id: 'word-see',
        text: 'see',
        meaningZh: '看见',
        ipa: '/siː/',
        targetPhonemeId: 'i-long',
        targetLetters: 'ee',
        official: true,
        audios: [audio('word-see-a')],
      },
    ],
    sentences: [
      {
        id: 'sentence-1',
        text: 'See the sheep.',
        meaningZh: '看见那只羊。',
        targetPhonemeId: 'i-long',
        targetWordIds: ['word-see'],
        official: true,
        audio: audio('sentence-1'),
      },
    ],
    listeningQuestions: makeBank(12, ready ? 'ready' : 'pending'),
    expressions: [
      {
        id: 'expr-1',
        questionText: 'What do you see?',
        questionMeaningZh: '你看见了什么？',
        referenceAnswer: 'I see a sheep.',
        referenceMeaningZh: '我看见一只羊。',
        answerTargetPhonemeIds: ['i-long'],
        answerTargetWords: ['see', 'sheep'],
        official: true,
        questionAudio: audio('expr-q'),
        answerAudio: audio('expr-a'),
      },
    ],
    background: { id: 'bg', kind: 'image', status: 'pending', src: '/bg.svg' },
  };
  const { readyPractice, ...rest } = overrides ?? {};
  void readyPractice;
  return { ...base, ...rest };
}

export function formalContext(
  manifest: UnitManifest,
  extras?: Partial<FormalContext> & { readiness?: MediaReadiness },
): FormalContext {
  const { readiness, ...rest } = extras ?? {};
  return {
    manifest,
    mode: 'formal',
    assessmentConfigured: false,
    mediaReadiness: readiness ?? evaluateMediaReadiness(manifest),
    now: new Date('2026-11-23T00:00:00.000Z'),
    ...rest,
  };
}

export function initial(unitId = 'front-vowels-1') {
  return createInitialProgress(unitId, new Date('2026-11-23T00:00:00.000Z'));
}

export function passingAssessment(overrides?: Partial<AssessmentOk>): AssessmentOk {
  return {
    status: 'ok',
    overallScore: 90,
    completenessScore: 90,
    unitId: 'front-vowels-1',
    itemId: 'word-see',
    referenceText: 'see',
    targetScores: [{ phoneme: '/iː/', score: 90 }],
    suggestions: ['保持口形'],
    ...overrides,
  };
}

export const unconfiguredResult: AssessmentUnconfigured = {
  status: 'unconfigured',
  message: '打分功能还没准备好。现在不会给分数，这次录音也不能用来过关。',
};
