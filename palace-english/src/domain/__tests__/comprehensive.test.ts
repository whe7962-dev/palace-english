import { describe, expect, it } from 'vitest';
import { applyComprehensiveAttempt, COMPREHENSIVE_MODES, FIRST_MODES, LATER_MODES, getComprehensiveGate,
  newComprehensiveProgress, passedUnitSoundIds, restoreComprehensiveProgress, type ComprehensiveAttempt,
  type ComprehensiveConfig, type ComprehensiveMode, type ComprehensiveProgress } from '../comprehensive';
import { commitComprehensiveAttempt, comprehensiveStorageKey, loadComprehensiveProgress, saveComprehensiveProgress } from '../../storage/comprehensiveProgress';
import { frontVowelsUnit, previewFrontVowelsUnit } from '../../data/frontVowelsUnit';
import { getAssessmentTargets } from '../assessmentGate';
import { FORMAL_STEPS } from '../../types/progress';
import { createInitialProgress } from '../learningMachine';

const ids = Array.from({ length: 48 }, (_, i) => 'test-sound-' + (i + 1));
const config: ComprehensiveConfig = {
  soundIds: ids, catalogVersion: 'fixture-1', assessmentConfigured: true, learnedWordIds: ['test-word'],
  standards: Object.fromEntries(COMPREHENSIVE_MODES.map(mode => [mode, { choice: 100, handwriting: 100 }])),
  exercises: Object.fromEntries(COMPREHENSIVE_MODES.map(mode => [mode,
    Object.fromEntries(ids.map(id => [id, {
      id: mode + '-' + id, ready: true, audioId: 'audio-' + id, targetIds: [id],
      speakerPair: [
        { id:'prior-'+id, soundId:id, speakerId:'sample-a', sha256:'a'.repeat(64) },
        { id:'audio-'+id, soundId:id, speakerId:'sample-b', sha256:'b'.repeat(64) },
      ],
      word: { id:'test-word', text:'example' },
      prompts: mode === 'sound-method' ? [
        {id:'p',kind:'category',accepted:[id]}, {id:'motion',kind:'articulation',accepted:[id]}]
        : [{ id: 'p', kind:mode==='word-reading' ? 'target' : undefined, accepted: [id, 'alias-' + id] }],
    }])),
  ])),
};
function answer(mode: ComprehensiveMode, soundId: string, run = 1): ComprehensiveAttempt {
  const exerciseId = mode + '-' + soundId;
  return { mode, soundId, run, exerciseId, evidence: {
    status: 'ok', heardAudioId: 'audio-' + soundId, referenceHeardAudioId:'prior-'+soundId,
    pronunciation: { recordingId: 'take-' + soundId, exerciseId, referenceText:'example', scores: { [soundId]: 80 } },
    response: { input: 'choice', answers: { p: soundId, motion:soundId } },
  } };
}
function advance(rules: ComprehensiveConfig, state: ComprehensiveProgress, mode: ComprehensiveMode, sounds: string[] = ids) {
  for (const id of sounds) {
    const result = applyComprehensiveAttempt(rules, ids, state, answer(mode, id), 'formal');
    expect(result.status).toBe('accepted');
    state = result.progress;
  }
  return state;
}
const initial = newComprehensiveProgress(config);
const mode1 = 'guided-reading';
const mode2 = 'symbol-dictation';
describe('48 音正式综合任务', () => {
  it('实物四音目录、逐音确认或伪造通关标志均不构成分组达标', () => {
    const progress = createInitialProgress(frontVowelsUnit.id);
    expect(passedUnitSoundIds(frontVowelsUnit, progress)).toEqual([]);
    progress.completedSteps = ['meet-group', 'sound-learning', 'group-review', 'listening', 'shadowing', 'expression'];
    progress.confirmedPhonemeIds = frontVowelsUnit.phonemes.map(p => p.id);
    expect(passedUnitSoundIds(frontVowelsUnit, progress)).toEqual([]);
  });
  it('核过本组全部词句、表达和听辨，才能汇总到跨组覆盖', () => {
    const course = structuredClone(previewFrontVowelsUnit);
    const p = createInitialProgress(course.id);
    p.confirmedPhonemeIds = course.phonemes.map(sound => sound.id);
    p.completedSteps = [...FORMAL_STEPS];
    p.listening.passed = true;
    p.listening.lastFormalRound = {questionIds:course.listeningQuestions.slice(0,5).map(q => q.id),
      firstCorrectCount:5, passed:true, completedAt:'2026-11-24T00:00:00Z'};
    for (const item of [...course.words, ...course.sentences, ...course.expressions]) {
      item.official = true;
      const request = getAssessmentTargets(course, item.id)!;
      const stage = request.targetType === 'expression' ? p.expression : p.shadowing;
      stage.passedItemIds.push(item.id);
      stage.results[item.id] = { status:'ok', unitId:course.id, itemId:item.id, referenceText:request.referenceText,
        overallScore:85, completenessScore:85, suggestions:[],
        targetScores:request.targetPhonemes.map(sound => ({phoneme:sound.assessmentIpa,score:80})) };
    }
    expect(passedUnitSoundIds(course,p)).toEqual(p.confirmedPhonemeIds);
    p.expression.results[course.expressions[0].id].targetScores[0].score = 79;
    expect(passedUnitSoundIds(course,p)).toEqual([]);
  });
  it('必须覆盖目录的 48 个不同音；重复音、其他 ID、错误目录不能凑数', () => {
    for (const n of [0, 4, 47]) {
      const covered = [...ids.slice(0, n), ...ids.slice(0, n), 'elsewhere'];
      expect(getComprehensiveGate(config, covered, initial)).toMatchObject({ status: 'locked', coveredCount: n });
    }
    expect(getComprehensiveGate({ ...config, soundIds: [...ids.slice(1), ids[1]] }, ids, initial).status).toBe('locked');
    expect(getComprehensiveGate(config, ids, initial)).toMatchObject({ status: 'active', mode: mode1, soundIndex: 0 });
  });
  it('体验、回看、跳关、跳音和重复提交均不推进正式档案', () => {
    for (const view of ['preview','review'] as const) {
      expect(applyComprehensiveAttempt(config, ids, initial, answer(mode1, ids[0]), view).progress).toBe(initial);
    }
    for (const input of [answer(mode2,ids[0]),answer(mode1,ids[1])]) {
      expect(applyComprehensiveAttempt(config, ids, initial, input, 'formal').status).toBe('blocked');
    }
    const state = advance(config, initial, mode1, ids.slice(0,1));
    expect(applyComprehensiveAttempt(config, ids, state, answer(mode1, ids[0]), 'formal').progress).toBe(state);
  });
  it('79 分明确失败只重开本玩法；缺分、故障、错条目及未接入正式评测不计失败', () => {
    const state = advance(config, initial, mode1, ids.slice(0,40));
    const current = answer(mode1, ids[40]);
    current.evidence.status = 'retry';
    expect(applyComprehensiveAttempt(config, ids, state, current, 'formal').status).toBe('retry');
    current.evidence.status = 'ok';
    current.evidence.pronunciation!.scores = {};
    expect(applyComprehensiveAttempt(config, ids, state, current, 'formal').progress).toBe(state);
    current.evidence.pronunciation!.scores = { [ids[40]]: 79 };
    expect(applyComprehensiveAttempt({ ...config, assessmentConfigured: false }, ids, state, current, 'formal').progress).toBe(state);
    const failed = applyComprehensiveAttempt(config, ids, state, current, 'formal');
    expect(failed.status).toBe('restarted');
    expect(getComprehensiveGate(config, ids, failed.progress)).toMatchObject({mode:mode1,soundIndex:0,run:2});
    expect(applyComprehensiveAttempt(config, ids, failed.progress, answer(mode1,ids[0],1), 'formal').status).toBe('blocked');
  });
  it('正式选择和识别可靠的手写可各按配置达标，别名可接受，系统不确定留在当前音', () => {
    let state = advance(config, initial, mode1);
    let current = answer(mode2, ids[0]);
    delete current.evidence.heardAudioId;
    expect(applyComprehensiveAttempt(config, ids, state, current,'formal').status).toBe('retry');
    current = answer(mode2, ids[0]);
    expect(applyComprehensiveAttempt({...config,standards:{}}, ids, state, current,'formal').status).toBe('blocked');
    state = advance(config, state, mode2, ids.slice(0,1));
    current = answer(mode2, ids[1]);
    current.evidence.response = {input:'handwriting',answers:{p:'alias-'+ids[1]}};
    expect(applyComprehensiveAttempt(config, ids, state, current,'formal').status).toBe('accepted');
    current.evidence.status = 'retry';
    expect(applyComprehensiveAttempt(config, ids, state, current,'formal').progress).toBe(state);
    current.evidence.status = 'ok';
    current.evidence.response.answers.p='valid-wrong-answer';
    const reset = applyComprehensiveAttempt(config, ids, state, current, 'formal').progress;
    expect(getComprehensiveGate(config, ids, reset)).toMatchObject({mode:mode2,soundIndex:0,run:2});
    expect(reset.modes[mode1]!.passed).toEqual(state.modes[mode1]!.passed);
  });
  it('前三关依次完成，后三项次序必须配置；全部六关各 48 音才完成', () => {
    let state=initial;
    for(const mode of FIRST_MODES) state=advance(config,state,mode);
    expect(getComprehensiveGate(config,ids,state).status).toBe('order-pending');
    expect(getComprehensiveGate({...config,laterOrder:[LATER_MODES[0],LATER_MODES[0],LATER_MODES[1]]},ids,state).status).toBe('order-pending');
    const approved={...config,laterOrder:[LATER_MODES[2],LATER_MODES[0],LATER_MODES[1]]};
    for(const mode of approved.laterOrder) {
      expect(getComprehensiveGate(approved,ids,state).mode).toBe(mode);
      state=advance(approved,state,mode);
    }
    expect(getComprehensiveGate(approved,ids,state).status).toBe('complete');
  });
  it('换人关要求同音的两个真实说话人、两份不同内容及播放证据', () => {
    const rules = { ...config, laterOrder:LATER_MODES };
    let state=initial;
    for (const mode of FIRST_MODES) state=advance(rules,state,mode);
    const mode='speaker-transfer';
    const item=answer(mode,ids[0]);
    const original=rules.exercises![mode]![ids[0]];
    const [a,b]=original.speakerPair!;
    for (const clip of [{...b,id:a.id},{...b,sha256:a.sha256},{...b,speakerId:a.speakerId},{...b,soundId:ids[2]}]) {
      const changed={...rules,exercises:{...rules.exercises,[mode]:{[ids[0]]:{...original,speakerPair:[a,clip] as const}}}};
      expect(applyComprehensiveAttempt(changed,ids,state,item,'formal').status).toBe('blocked');
    }
    delete item.evidence.referenceHeardAudioId;
    expect(applyComprehensiveAttempt(rules,ids,state,item,'formal').status).toBe('retry');
  });
  it('争议类别只允许动作题，其他音两类题分别达标', () => {
    const rules={...config,laterOrder:['sound-method','speaker-transfer','word-reading'] as const,categoryExemptIds:[ids[0]]};
    let state=initial;
    for (const mode of FIRST_MODES) state=advance(rules,state,mode);
    const mode='sound-method';
    const q=answer(mode,ids[0]);
    expect(applyComprehensiveAttempt(rules,ids,state,q,'formal').status).toBe('blocked');
    const bank=rules.exercises![mode]!;
    const onlyAction={...bank[ids[0]],prompts:[{id:'motion',kind:'articulation' as const,accepted:[ids[0]]}]};
    const allowed={...rules,exercises:{...rules.exercises,[mode]:{...bank,[ids[0]]:onlyAction}}};
    const first=applyComprehensiveAttempt(allowed,ids,state,q,'formal');
    expect(first.status).toBe('accepted');
    const next=answer(mode,ids[1]);
    next.evidence.response!.answers.motion='incorrect';
    const criteria={...allowed,standards:{...allowed.standards,[mode]:{choice:50}}};
    expect(applyComprehensiveAttempt(criteria,ids,first.progress,next,'formal').status).toBe('restarted');
  });
  it('读已学词需绑定实际原文、目标音分数和指认，适用时另查易混对', () => {
    const rules={...config,laterOrder:['word-reading','sound-method','speaker-transfer'] as const};
    let state=initial;
    for (const mode of FIRST_MODES) state=advance(rules,state,mode);
    const mode='word-reading';
    const q=answer(mode,ids[0]);
    expect(applyComprehensiveAttempt({...rules,learnedWordIds:[]},ids,state,q,'formal').status).toBe('blocked');
    q.evidence.pronunciation!.referenceText='another word';
    expect(applyComprehensiveAttempt(rules,ids,state,q,'formal').status).toBe('retry');
    q.evidence.pronunciation!.referenceText='example';
    delete q.evidence.response;
    expect(applyComprehensiveAttempt(rules,ids,state,q,'formal').status).toBe('retry');
    const bank=rules.exercises![mode]!;
    const withPair={...bank[ids[0]],word:{id:'test-word',text:'example',hasConfusableTask:true}};
    const changed={...rules,exercises:{...rules.exercises,[mode]:{...bank,[ids[0]]:withPair}}};
    expect(applyComprehensiveAttempt(changed,ids,state,answer(mode,ids[0]),'formal').status).toBe('blocked');
  });
  it('续学保留可验证前缀，篡改题序或课程版本不能解锁', () => {
    const state = advance(config, initial, mode1, ids.slice(0,9));
    const damaged = structuredClone(state);
    damaged.modes[mode1]!.passed[3].soundId=ids[6];
    expect(restoreComprehensiveProgress(config,damaged).modes[mode1]!.passed).toHaveLength(3);
    expect(restoreComprehensiveProgress({...config,catalogVersion:'next'},state).modes).toEqual({});
    expect(restoreComprehensiveProgress(config,{version:1, catalogVersion:'fixture-1', revision:2, modes:{[mode1]:{run:1,passed:[null]}}}).modes[mode1]?.passed).toEqual([]);
  });
  it('首个未完成玩法之后的预置证据不予恢复，后来学完前置也不能跳关', () => {
    let state = advance(config, initial, mode1);
    state = advance(config, state, mode2);
    const damaged = structuredClone(state);
    damaged.modes[mode1]!.passed.pop();
    const restored = restoreComprehensiveProgress(config, damaged);
    expect(restored.modes[mode1]!.passed).toHaveLength(47);
    expect(restored.modes[mode2]).toBeUndefined();
    const repaired = advance(config, restored, mode1, [ids[47]]);
    expect(getComprehensiveGate(config, ids, repaired)).toMatchObject({mode:mode2,soundIndex:0});
    delete damaged.modes[mode1];
    expect(restoreComprehensiveProgress(config, damaged).modes).toEqual({});
  });
  it('损坏原文可存档后恢复；两个标签同时提交同一题只记一次', async () => {
    const key = comprehensiveStorageKey(config);
    const damaged = '{"revision":3';
    const mem = new Map([[key, damaged]]);
    const store = { getItem:(k:string) => mem.get(k) ?? null,
      setItem:(k:string,v:string) => {mem.set(k,v);}, removeItem:(k:string) => {mem.delete(k);} };
    const results = await Promise.all([1, 2].map(() =>
      commitComprehensiveAttempt(config, ids, answer(mode1, ids[0]), 'formal', store)));
    expect(results.map(r => r.status).sort()).toEqual(['accepted','blocked']);
    expect(mem.get(key + '.before-repair')).toBe(damaged);
    expect(loadComprehensiveProgress(config,store).modes[mode1]!.passed).toHaveLength(1);
  });
  it('提交并续学，过期写入被拒；体验和质量重试均不创建存档', async () => {
    const mem=new Map<string,string>();
    const store={getItem:(k:string)=>mem.get(k)??null,setItem:(k:string,v:string)=>{mem.set(k,v);},removeItem:(k:string)=>{mem.delete(k);}};
    const attempt=answer(mode1,ids[0]);
    await commitComprehensiveAttempt(config,ids,attempt,'preview',store);
    await commitComprehensiveAttempt(config,ids,{...attempt,evidence:{status:'retry'}},'formal',store);
    expect(mem.size).toBe(0);
    const step=await commitComprehensiveAttempt(config,ids,attempt,'formal',store);
    expect(step.status).toBe('accepted');
    expect(saveComprehensiveProgress(config,step.progress,store)).toBe(false);
    expect(getComprehensiveGate(config, ids, loadComprehensiveProgress(config,store)).soundIndex).toBe(1);
    const other={...config,catalogVersion:'other'};
    expect(comprehensiveStorageKey(config)).not.toBe(comprehensiveStorageKey(other));
    expect(loadComprehensiveProgress(other, store)).toEqual(newComprehensiveProgress(other));
    const writeDenied={...store,setItem:()=>{throw Error('full');}};
    const retry=await commitComprehensiveAttempt(config,ids,answer(mode1,ids[1]),'formal',writeDenied);
    expect(retry.status).toBe('retry');
    expect(getComprehensiveGate(config,ids,retry.progress).soundIndex).toBe(1);
  });
});
