import type { ExampleWord, Phoneme } from '../../types/course';
import { isMediaReady } from '../../types/course';
import { markHeardExample } from '../../domain/heardExamples';

export function PhonemeGuide({ phoneme, words }: { phoneme: Phoneme; words: ExampleWord[] }) {
  return <>
    {phoneme.videoReferencePointsZh && <p className="note">{phoneme.videoReferencePointsZh}
      {phoneme.sourceSymbol && phoneme.sourceSymbol !== phoneme.teachingIpa ? ' 片中标作 ' + phoneme.sourceSymbol + '，对应本课 ' + phoneme.teachingIpa + '。' : ''}
    </p>}
    <dl className="notes compact">
      <dt>口形</dt><dd>{phoneme.mouthNote}</dd>
      <dt>舌位</dt><dd>{phoneme.tongueNote}</dd>
    </dl>
    {isMediaReady(phoneme.mouthImage) && <details className="sound-guide">
      <summary>查看 {phoneme.teachingIpa} 舌位图</summary>
      <img src={phoneme.mouthImage.src} alt={phoneme.teachingIpa + ' 舌位示意图'} />
    </details>}
    <details className="sound-guide">
      <summary>听本音的三个例词</summary>
      {words.filter(word => word.targetPhonemeId === phoneme.id).map(word => {
        const audio = word.audios[0];
        return <div key={word.id} className="guide-word">
          <p><b lang="en">{word.text}</b> {word.ipa} · {word.meaningZh} · 对应字母 <b>{word.targetLetters}</b></p>
          {isMediaReady(audio) && <audio controls preload="none" src={audio.src}
            onPlay={() => markHeardExample(audio.id)} aria-label={word.text + ' 真人示范'} />}
        </div>;
      })}
    </details>
  </>;
}
