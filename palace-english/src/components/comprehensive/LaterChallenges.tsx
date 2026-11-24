import { useState } from 'react';
import { frontVowelsUnit } from '../../data/frontVowelsUnit';
import { isMediaReady, type ExampleWord, type MediaRef, type Phoneme } from '../../types/course';
import { RecorderPanel } from '../recording/RecorderPanel';
import { CHALLENGE_PREVIEW_UNIT_ID } from '../../storage/recordingStore';
import { GhostButton, PrimaryButton, SecondaryButton } from '../shared/UiBits';
import { shuffled } from './challengeSampling';
import { PromptAudio } from './PromptAudio';

const course = frontVowelsUnit;
const words = course.words.filter(word => word.official);
const wordByText = new Map(words.map(w => [w.text, w]));
const phonemeById = new Map(course.phonemes.map(p => [p.id, p]));

interface Pair { word: ExampleWord; contrast: ExampleWord; }
interface SpeakerExample { word: ExampleWord; sample: MediaRef; }
interface TransferItem { references: SpeakerExample[]; prompt: SpeakerExample; }
interface Navigation { onNext: () => void; nextLabel: string; }

function sampleFor(word: ExampleWord, speaker: string) {
  return word.audios.find(a => isMediaReady(a) && a.accent === 'american' && a.speakerId === speaker);
}

function wordSymbol(word: ExampleWord) {
  return phonemeById.get(word.targetPhonemeId)!.teachingIpa;
}

export function buildReadingItems(): Pair[] {
  // These contrasts were chosen in the course's listening bank. Each word is part of this unit.
  const pairs: Pair[] = [];
  for (const question of course.listeningQuestions) {
    if (!question.official || !isMediaReady(question.audio) || question.options.length !== 2) continue;
    const word = wordByText.get(question.correctOptionId);
    const contrast = wordByText.get(question.options.find(o => o.id !== question.correctOptionId)?.text ?? '');
    if (word && contrast && word.targetPhonemeId !== contrast.targetPhonemeId &&
        !pairs.some(p => p.word.id === word.id && p.contrast.id === contrast.id)) pairs.push({word, contrast});
  }
  const candidates = shuffled(pairs);
  return shuffled(course.phonemes.flatMap(p => candidates.filter(pair => pair.word.targetPhonemeId === p.id).slice(0, 1)));
}

export function buildTransferItems(): TransferItem[] {
  const ready = shuffled(words.filter(w => sampleFor(w, 'speaker_a') && sampleFor(w, 'speaker_b')));
  // Both reference options have two verified speakers. The test clip gives no clue through a missing A or B.
  const partner: Record<string, string> = {'i-long': 'i-short', 'i-short': 'i-long', 'e-mid': 'ae', 'ae': 'e-mid'};
  return shuffled(course.phonemes.flatMap(sound => {
    const target = ready.find(w => w.targetPhonemeId === sound.id);
    const other = ready.find(w => w.targetPhonemeId === partner[sound.id]);
    if (!target || !other) return [];
    return [{
      references: shuffled([target, other]).map(word => ({word, sample: sampleFor(word, 'speaker_a')!})),
      prompt: {word: target, sample: sampleFor(target, 'speaker_b')!},
    }];
  }));
}

function ExerciseFooter({ ready, onNext, nextLabel }: Navigation & { ready: boolean }) {
  return <div className="challenge-actions">{ready ? <PrimaryButton onClick={onNext}>{nextLabel}</PrimaryButton> :
    <GhostButton onClick={onNext}>跳过这题</GhostButton>}</div>;
}

function Choices({ label, values, selected, onChange, disabled = false }: {
  label: string; values: string[]; selected?: string; onChange: (value: string) => void; disabled?: boolean;
}) {
  return <fieldset className="challenge-set"><legend>{label}</legend>
    <div className="challenge-choices">{values.map(value => <SecondaryButton key={value} aria-pressed={selected === value}
      disabled={disabled} onClick={() => onChange(value)}>{value}</SecondaryButton>)}</div>
  </fieldset>;
}

export function TransferPrompt({ item, onNext, nextLabel }: Navigation & { item: TransferItem }) {
  const [heard, setHeard] = useState<string[]>([]);
  const [response, setResponse] = useState<string>();
  const all = [...item.references.map(r => r.sample.id), item.prompt.sample.id];
  const ready = all.every(id => heard.includes(id));
  function remember(id: string) { setHeard(old => old.includes(id) ? old : [...old, id]); }
  function forget(id: string) { setHeard(old => old.filter(value => value !== id)); setResponse(undefined); }
  return <>
    <h3>同一个词，换一个人读</h3>
    <p>先听 A 的两个例词，再听 B。选出 B 读的词。</p>
    <div className="challenge-reference-pair">{item.references.map(({word, sample}) => <div key={word.id}>
      <p>A · <b lang="en">{word.text}</b> {wordSymbol(word)}</p>
      <PromptAudio label={'A 示范 ' + word.text} media={sample} onHeard={() => remember(sample.id)} onFailure={() => forget(sample.id)} />
    </div>)}</div>
    <p>B · 题目录音</p>
    <PromptAudio label="B 的题目录音" media={item.prompt.sample} onHeard={() => remember(item.prompt.sample.id)} onFailure={() => forget(item.prompt.sample.id)} />
    <Choices label="B 读的是哪个词？" values={item.references.map(r => r.word.text)} selected={response} onChange={setResponse} disabled={!ready} />
    {ready && response && <p role="status" className="challenge-feedback">
      {response === item.prompt.word.text ? '选对了。' : '再对照两个声音听一次。'}B 读的是 {item.prompt.word.text}，重读元音是 {wordSymbol(item.prompt.word)}。
    </p>}
    <ExerciseFooter ready={ready && Boolean(response)} nextLabel={nextLabel} onNext={onNext} />
  </>;
}

function feedbackLead(correct: boolean) { return correct ? '两项都选对了。' : '可以再对照一下。'; }
export function MethodPrompt({ phoneme, onNext, nextLabel }: Navigation & { phoneme: Phoneme }) {
  const [group, setGroup] = useState<string>();
  const [action, setAction] = useState<string>();
  const [checked, setChecked] = useState(false);
  const [actions] = useState(() => shuffled(course.phonemes.map(sound => sound.mouthNote + sound.tongueNote)));
  const correctAction = phoneme.mouthNote + phoneme.tongueNote;
  return <>
    <h3>给 <span className="ipa">{phoneme.teachingIpa}</span> 选类别和发音动作</h3>
    <Choices label="它属于哪类单元音？" values={['前元音', '中元音', '后元音']} selected={group} onChange={v => { setGroup(v); setChecked(false); }} />
    <Choices label="哪组口形和舌位适合这个音？" values={actions} selected={action} onChange={v => { setAction(v); setChecked(false); }} />
    <SecondaryButton disabled={!group || !action} onClick={() => setChecked(true)}>核对两项选择</SecondaryButton>
    {checked && <p role="status" className="challenge-feedback">{feedbackLead(group === '前元音' && action === correctAction)}
      {phoneme.teachingIpa} 属于前元音。{correctAction}</p>}
    <ExerciseFooter ready={checked} onNext={onNext} nextLabel={nextLabel} />
  </>;
}

function wordAndSound(w: ExampleWord) { return w.text + ' · ' + wordSymbol(w); }
export function WordReadingPrompt({ item, onNext, nextLabel }: Navigation & { item: Pair }) {
  const [identify, setIdentify] = useState(false);
  const [target, setTarget] = useState<string>();
  const [contrast, setContrast] = useState<string>();
  const [checked, setChecked] = useState(false);
  const [contrastOptions] = useState(() => shuffled([
    item.contrast, ...shuffled(words.filter(w => w !== item.word && w !== item.contrast)).slice(0, 2),
  ]).map(wordAndSound));
  const [symbols] = useState(() => shuffled(course.phonemes.map(p => p.teachingIpa)));
  return <>
    <h3>朗读 <span lang="en">{item.word.text}</span></h3>
    <p>{item.word.meaningZh}。读一遍这个词，留意中间的元音。</p>
    <RecorderPanel unitId={CHALLENGE_PREVIEW_UNIT_ID} itemId={'preview-word-' + item.word.id} scope="challenge-preview" />
    {!identify ? <div className="challenge-actions"><PrimaryButton onClick={() => setIdentify(true)}>开始指认</PrimaryButton>
      <span className="muted">可跳过录音，直接指认。朗读在本机回听。</span></div> : <>
      <Choices label="这个词里练的是哪个元音？" values={symbols} selected={target} onChange={v => { setTarget(v); setChecked(false); }} />
      <Choices label="哪个已学词和它只换了元音？" values={contrastOptions} selected={contrast} onChange={v => { setContrast(v); setChecked(false); }} />
      <SecondaryButton disabled={!target || !contrast} onClick={() => setChecked(true)}>核对指认</SecondaryButton>
      {checked && <p role="status" className="challenge-feedback">
        {feedbackLead(target === wordSymbol(item.word) && contrast === wordAndSound(item.contrast))}
        {item.word.text} 的元音是 {wordSymbol(item.word)}，换成 {wordSymbol(item.contrast)} 就是 {item.contrast.text}。
      </p>}
    </>}
    <ExerciseFooter ready={checked} onNext={onNext} nextLabel={nextLabel} />
  </>;
}
