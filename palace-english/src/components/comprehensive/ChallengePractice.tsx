import { useRef, useState, type PointerEvent } from 'react';
import { frontVowelsUnit } from '../../data/frontVowelsUnit';
import { shuffled } from './challengeSampling';
import { PromptAudio } from './PromptAudio';
import { buildTransferItems, buildReadingItems, TransferPrompt, MethodPrompt, WordReadingPrompt } from './LaterChallenges';
import { isMediaReady, type ListeningQuestion, type Phoneme } from '../../types/course';
import { MediaSlot } from '../media/MediaSlot';
import { RecorderPanel } from '../recording/RecorderPanel';
import { CHALLENGE_PREVIEW_UNIT_ID } from '../../storage/recordingStore';
import { ChallengeRecordingsButton } from '../recording/RecordingLibrary';
import { QuestionNotebook } from '../notebook/QuestionNotebook';
import { ChallengeMentor } from './ChallengeMentor';
import type { NotebookOrigin } from '../../storage/questionNotebook';
import { COMPREHENSIVE_MODES } from '../../domain/comprehensive';
import { GhostButton, PrimaryButton, SecondaryButton } from '../shared/UiBits';
import './ChallengePractice.css';

const course = frontVowelsUnit;
const modes = ['按类提示朗读', '听词写音标', '易混音听选', '换人听选', '类别与发音方法', '读词与指认'] as const;

function playable(question: ListeningQuestion) {
  return question.official && isMediaReady(question.audio) &&
    question.audio.accent === 'american' && question.options.some(option => option.id === question.correctOptionId);
}

function sampleFour(kind: 'symbol' | 'word') {
  const bank = shuffled(course.listeningQuestions.filter(playable));
  const chosen = course.phonemes.flatMap(phoneme => {
    const item = bank.find(q => q.targetPhonemeId === phoneme.id &&
      (kind === 'symbol' ? q.pool === 'practice' && q.correctOptionId === phoneme.teachingIpa
        : course.words.some(w => w.text === q.correctOptionId)));
    return item ? [item] : [];
  });
  return shuffled(chosen);
}

interface InkPoint { x: number; y: number; }
function HandwritingPad({ disabled, onDraw, onClear }: { disabled: boolean; onDraw: () => void; onClear: () => void }) {
  const [strokes, setStrokes] = useState<InkPoint[][]>([]);
  const pointer = useRef<number | null>(null);
  function position(event: PointerEvent<SVGSVGElement>): InkPoint {
    const box = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(400, (event.clientX - box.left) * 400 / Math.max(1, box.width))),
      y: Math.max(0, Math.min(150, (event.clientY - box.top) * 150 / Math.max(1, box.height))),
    };
  }
  function start(event: PointerEvent<SVGSVGElement>) {
    if (disabled || event.button !== 0 || pointer.current !== null) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = event.pointerId;
    const point = position(event);
    setStrokes(old => [...old, [point]]);
    onDraw();
  }
  function move(event: PointerEvent<SVGSVGElement>) {
    if (disabled || pointer.current !== event.pointerId) return;
    const point = position(event);
    setStrokes(old => [...old.slice(0, -1), [...old[old.length - 1], point]]);
  }
  function finish(event: PointerEvent<SVGSVGElement>) {
    if (pointer.current === event.pointerId) pointer.current = null;
  }
  return <div>
    <svg className="challenge-ink" viewBox="0 0 400 150" preserveAspectRatio="none" role="img"
      aria-label="音标手写区，可用手指、触笔或鼠标书写" aria-disabled={disabled}
      onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
      {[36, 74, 112].map(y => <line key={y} x1="0" x2="400" y1={y} y2={y} stroke="#dccfbd" strokeDasharray="5 5" />)}
      {strokes.map((stroke, index) => <g key={index}>
        <circle cx={stroke[0].x} cy={stroke[0].y} r="1.8" fill="currentColor" />
        <polyline points={stroke.map(p => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' ')}
          fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
      </g>)}
    </svg>
    <GhostButton disabled={!strokes.length} onClick={() => { pointer.current = null; setStrokes([]); onClear(); }}>清除笔迹</GhostButton>
  </div>;
}

function ReadPrompt({ phoneme, onNext, last }: { phoneme: Phoneme; onNext: () => void; last: boolean }) {
  return <>
    <h3 className="challenge-symbol">{phoneme.teachingIpa}</h3>
    <p>{phoneme.mouthNote}{phoneme.tongueNote}</p>
    <details className="challenge-demo"><summary>看这个音的真人示范</summary>
      <p>{phoneme.videoReferencePointsZh}</p>
      <MediaSlot media={phoneme.demoVideo} kind="video" title="本音视频待补" pendingHint="可先按口形和舌位提示练习。" compact />
    </details>
    <p>跟着提示读一次，录下后可在本机回听。</p>
    <RecorderPanel unitId={CHALLENGE_PREVIEW_UNIT_ID} itemId={'preview-read-' + phoneme.id} scope="challenge-preview" />
    <div className="challenge-actions">
      <PrimaryButton onClick={onNext}>{last ? '继续听词写音标' : '下一个音'}</PrimaryButton>
      <span className="muted">可以跳过录音，本次体验不计分。</span>
    </div>
  </>;
}

function ListenPrompt({ question, kind, onNext, nextLabel }: {
  question: ListeningQuestion; kind: 'symbol' | 'word'; onNext: (checked: boolean) => void; nextLabel: string;
}) {
  const [heard, setHeard] = useState(false);
  const [method, setMethod] = useState<'ink' | 'choice'>('ink');
  const [drawn, setDrawn] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [chosen, setChosen] = useState<string>();
  const [choices] = useState(() => shuffled(kind === 'symbol'
    ? course.phonemes.map(p => p.teachingIpa) : question.options.map(o => o.text)));
  const target = course.phonemes.find(p => p.id === question.targetPhonemeId)!;
  const word = course.words.find(w => w.id === question.wordId)!;
  const writing = kind === 'symbol' && method === 'ink';
  const answered = heard && (writing ? revealed : chosen !== undefined);
  return <>
    <h3>{kind === 'symbol' ? '听单词，写出重读元音' : '听录音，选出听到的词'}</h3>
    <p>{kind === 'symbol' ? '本组用真人单词录音练习。听完后可手写音标，也可以选择音标。' : '完整听一遍再选。需要时可重听。'}</p>
    <PromptAudio media={question.audio} onHeard={() => setHeard(true)} onFailure={() => { setHeard(false); setChosen(undefined); setRevealed(false); }} />
    {kind === 'symbol' && <div className="challenge-actions" role="group" aria-label="答题方式">
      <SecondaryButton aria-pressed={writing} onClick={() => setMethod('ink')}>手写</SecondaryButton>
      <SecondaryButton aria-pressed={!writing} onClick={() => setMethod('choice')}>选音标</SecondaryButton>
    </div>}
    {kind === 'symbol' && <div hidden={!writing}>
      <HandwritingPad disabled={!heard} onDraw={() => { setDrawn(true); setRevealed(false); }} onClear={() => { setDrawn(false); setRevealed(false); }} />
      <SecondaryButton disabled={!drawn || !heard} onClick={() => setRevealed(true)}>对照标准字形</SecondaryButton>
    </div>}
    {!writing && <div className="challenge-choices" role="group" aria-label="作答选项">
      {choices.map(choice => <SecondaryButton key={choice} disabled={!heard} aria-pressed={chosen === choice}
        onClick={() => setChosen(choice)}>{choice}</SecondaryButton>)}
    </div>}
    {answered && <div className="challenge-feedback" role="status">
      {writing ? '请对照自己的笔迹。' : chosen === question.correctOptionId ? '选对了。' : '再听一遍，留意元音。'}
      真人读的是 <strong lang="en">{word.text}</strong>，重读元音是 <strong>{target.teachingIpa}</strong>。
      {writing && target.teachingIpa === '/e/' ? '本课的 /e/ 也常写作 /ɛ/。' : ''}
    </div>}
    <div className="challenge-actions">
      {answered ? <PrimaryButton onClick={() => onNext(true)}>{nextLabel}</PrimaryButton>
        : <GhostButton onClick={() => onNext(false)}>跳过这题</GhostButton>}
    </div>
  </>;
}

export function ChallengePractice({ onExit }: { onExit: () => void }) {
  const [stage, setStage] = useState(0);
  const [index, setIndex] = useState(0);
  const [outcomes, setOutcomes] = useState<Record<string, boolean>>({});
  const [dictation] = useState(() => sampleFour('symbol'));
  const [contrast] = useState(() => sampleFour('word'));
  const [transfer] = useState(buildTransferItems);
  const [methods] = useState(() => shuffled(course.phonemes));
  const [reading] = useState(buildReadingItems);
  const phonemes = course.phonemes;
  const questions = stage === 1 ? dictation : contrast;
  const counts = [phonemes.length, dictation.length, contrast.length, transfer.length, methods.length, reading.length];
  const count = counts[stage] ?? 0;
  const nextLabel = index + 1 < count ? '下一题' : stage < modes.length - 1 ? '继续' + modes[stage + 1] : '完成体验';
  function notebookOrigin(): NotebookOrigin | undefined {
    if (stage >= modes.length) return {
      unitId: course.id, modeId: 'comprehensive-summary', itemId: 'after-six', label: '前元音 · 六关小结',
    };
    if (!count) return;
    // A new run shuffles its questions. Attach writing to the actual prompt, not its screen index.
    let itemId: string;
    let visiblePrompt = '';
    switch (COMPREHENSIVE_MODES[stage]) {
      case 'guided-reading':
        itemId = phonemes[index].id;
        visiblePrompt = phonemes[index].teachingIpa;
        break;
      case 'symbol-dictation':
      case 'sound-contrast':
        itemId = questions[index].id;
        break;
      case 'speaker-transfer': {
        const { references, prompt } = transfer[index];
        itemId = [...references.map(reference => reference.sample.id), prompt.sample.id].join('/');
        break;
      }
      case 'sound-method':
        itemId = methods[index].id;
        visiblePrompt = methods[index].teachingIpa;
        break;
      case 'word-reading':
        itemId = [reading[index].word.id, reading[index].contrast.id].join('/');
        visiblePrompt = reading[index].word.text;
        break;
      default:
        return;
    }
    const label = `第 ${stage + 1} 关 · ${modes[stage]} · 本轮第 ${index + 1} 题`;
    return { unitId: course.id, modeId: COMPREHENSIVE_MODES[stage], itemId, label: visiblePrompt ? label + ' · ' + visiblePrompt : label };
  }
  function advance(checked: boolean) {
    if (count > 0) setOutcomes(previous => ({...previous, [stage + ':' + index]: checked}));
    if (index + 1 < count) { setIndex(index + 1); return; }
    setStage(stage + 1);
    setIndex(0);
  }
  return <section className="challenge-practice" aria-label="四音综合体验" data-testid="challenge-practice">
    <header className="challenge-heading"><h1>{stage < modes.length ? '前元音综合体验' : '四音体验结束'}</h1>
      <SecondaryButton onClick={onExit}>返回综合关</SecondaryButton></header>
    {stage < modes.length ? <>
      <p className="challenge-step">第 {stage + 1} / {modes.length} 项 · {modes[stage]}{count > 0 && <> · {index + 1} / {count}</>}</p>
      {count === 0 && <p role="status">本项缺少可用题目。<GhostButton onClick={() => advance(false)}>跳过此项</GhostButton></p>}
      {stage === 0 && phonemes[index] && <ReadPrompt key={phonemes[index].id} phoneme={phonemes[index]} onNext={() => advance(true)} last={index + 1 === count} />}
      {(stage === 1 || stage === 2) && questions[index] && <ListenPrompt key={stage + ':' + questions[index].id}
        question={questions[index]} kind={stage === 1 ? 'symbol' : 'word'} onNext={advance} nextLabel={nextLabel} />}
      {stage === 3 && transfer[index] && <TransferPrompt key={index} item={transfer[index]} onNext={advance} nextLabel={nextLabel} />}
      {stage === 4 && methods[index] && <MethodPrompt key={index} phoneme={methods[index]} onNext={advance} nextLabel={nextLabel} />}
      {stage === 5 && reading[index] && <WordReadingPrompt key={index} item={reading[index]} onNext={advance} nextLabel={nextLabel} />}
    </> : <>
      <p>本轮六项体验已结束。返回课程可以接着正式学习。</p>
      <section aria-labelledby="challenge-summary-title" data-testid="challenge-summary">
        <h2 id="challenge-summary-title">本轮练习小结</h2>
        <p>这里记录练习情况。第一关只记录浏览过的发音提示，跳过的题可以留到下次练习。</p>
        <ol>
          {modes.map((mode, stageIndex) => {
            const total = counts[stageIndex];
            const checked = Array.from({length: total}, (_, itemIndex) => outcomes[stageIndex + ':' + itemIndex])
              .filter(Boolean).length;
            return <li key={mode}>{mode} · {total === 0 ? '暂无题目'
              : stageIndex === 0 ? `已浏览 ${checked}/${total} 项`
              : `已核对 ${checked} 题，跳过 ${total - checked} 题`}</li>;
          })}
        </ol>
      </section>
      <ChallengeRecordingsButton />
    </>}
    <ChallengeMentor phonemeId={stage === 0 ? phonemes[index]?.id : undefined} />
    <QuestionNotebook floating scope="preview" origin={notebookOrigin()} />
  </section>;
}
