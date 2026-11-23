import {
  allMediaReady,
  isMediaReady,
  type UnitManifest,
} from '../types/course';

export interface MediaReadiness {
  listening: boolean;
  shadowing: boolean;
  expression: boolean;
}

export function evaluateMediaReadiness(manifest: UnitManifest): MediaReadiness {
  const listeningAudios = manifest.listeningQuestions.map((q) => q.audio);
  const expressionAudios = manifest.expressions.flatMap((item) => [
    item.questionAudio,
    item.answerAudio,
  ]);

  return {
    listening:
      manifest.listeningQuestions.length > 0 && allMediaReady(listeningAudios),
    shadowing:
      manifest.words.length + manifest.sentences.length > 0 &&
      manifest.words.every((word) => word.audios.some(isMediaReady)) &&
      manifest.sentences.every((sentence) => isMediaReady(sentence.audio)),
    expression:
      manifest.expressions.length > 0 && allMediaReady(expressionAudios),
  };
}

export function countReadyMedia(manifest: UnitManifest): {
  ready: number;
  total: number;
} {
  const all = [
    ...manifest.phonemes.map((p) => p.demoVideo),
    ...manifest.phonemes.map((p) => p.mouthImage),
    ...manifest.words.flatMap((w) => w.audios),
    ...manifest.sentences.map((s) => s.audio),
    ...manifest.listeningQuestions.map((q) => q.audio),
    ...manifest.expressions.flatMap((e) => [e.questionAudio, e.answerAudio]),
  ].filter((item): item is NonNullable<typeof item> => Boolean(item));

  const uniqueMedia = [...new Map(all.map((item) => [item.id, item])).values()];
  return {
    ready: uniqueMedia.filter(isMediaReady).length,
    total: uniqueMedia.length,
  };
}
