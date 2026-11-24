import { frontVowelsUnit } from '../../data/frontVowelsUnit';
import type { Phoneme } from '../../types/course';

export interface MentorReply {
  kind: 'course' | 'clarify' | 'lookup';
  lines: string[];
  source?: string;
}

const { phonemes, words, listeningQuestions } = frontVowelsUnit;
const wordList = words.filter(word => word.official);
const findSound = (id?: string) => phonemes.find(sound => sound.id === id);
const lookup = (...lines: string[]): MentorReply => ({ kind: 'lookup', lines });
const clarify = (...lines: string[]): MentorReply => ({ kind: 'clarify', lines });
const course = (source: string, ...lines: string[]): MentorReply => ({ kind: 'course', source, lines });
const action = (sound: Phoneme) => sound.teachingIpa + '　' + sound.mouthNote + sound.tongueNote;
const examples = (sound: Phoneme) => wordList.filter(w => w.targetPhonemeId === sound.id);
const ipaToken = /\/([^/\s]{1,24})\/|\[([^\]\s]{1,24})\]|i[ː:]|[ɪɛæ]/gu;

// A selected lesson can resolve “嘴应该怎么张”, but cannot supply a subject for an unrelated question.
function refersToSelectedSound(text: string) {
  const remaining = text
    .replace(/这个音标|这个元音|这个音|这个|当前|刚才|这里|它|请问|一下|我想|知道|想问|应该|需要|怎样|怎么|如何|什么|哪些|哪里|哪儿|可以|为什么|到底|比较|是不是/g, '')
    .replace(/发音|读音|口形|口型|嘴形|嘴型|嘴唇|嘴角|嘴巴|双唇|开口|下巴|舌头|舌位|舌身|前部|音标|例词|例子|单词|举例|示范|视频|区别|区分|对比|分辨|容易混|易混|写法|标法|练习|抬高|放低|放松|张开|摆放|位置|动作|我的|几个|在哪|哪些|哪里/g, '')
    .replace(/[我想请问是的不一应要把有给看发读念说放摆张开大高低长短词嘴舌音练哪几秒点个在吗呢呀啊和更些，。！？、?!\s]/g, '');
  return !remaining;
}

function manualSearch(question: string) {
  const terms = question.replace(/[「」“”!?！？。]/g, '').replace(/\s+/g, ' ').slice(0, 48);
  return lookup('这份课程资料里还查不到这个问题的答案。你可以自己搜「' + terms + '」，对照教材或带着搜到的解释去问老师。');
}

function soundForToken(token: string) {
  const symbol = '/' + token.replace(':', 'ː') + '/';
  return phonemes.find(p => p.teachingIpa === symbol || p.assessmentIpa === symbol);
}

function findContrast(firstId: string, secondId?: string) {
  for (const q of listeningQuestions) {
    if (!q.official || q.options.length !== 2) continue;
    const pair = q.options.map(option => wordList.find(word => word.text === option.text));
    const first = pair.find(word => word?.targetPhonemeId === firstId);
    const other = pair.find(word => word && word.targetPhonemeId !== firstId && (!secondId || word.targetPhonemeId === secondId));
    if (first && other) return [first, other];
  }
}

// Only the learner's question and an already disclosed, optional sound supply context.
// Quiz options, recordings, progress and notebook entries never enter this function.
export function answerCourseQuestion(input: string, contextId?: string): MentorReply {
  const text = input.normalize('NFKC').trim();
  const tokens = [...text.matchAll(ipaToken)].map(match => match[1] ?? match[2] ?? match[0]);
  const wordsAsked: string[] = text.replace(ipaToken, ' ').toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) ?? [];
  const mentioned = wordList.filter(word => wordsAsked.includes(word.text));
  const sounds = new Set<Phoneme>();
  for (const token of tokens) {
    const sound = soundForToken(token);
    if (sound) sounds.add(sound);
  }
  for (const word of mentioned) sounds.add(findSound(word.targetPhonemeId)!);
  const explicit = [...sounds];
  const selectedApplies = refersToSelectedSound(text);
  const target = explicit[0] ?? (selectedApplies ? findSound(contextId) : undefined);
  const unknownSound = tokens.find(token => !soundForToken(token));
  const compare = /区别|区分|差别|怎么分|不同|一样|易混|混淆|分不清|听不出|容易混|对比|分辨|辨别|difference|compare|\bvs\b/i.test(text);
  const meaning = /意思|释义|词义|中文|怎么翻译|meaning|mean\b/i.test(text);
  const wantsExamples = /例词|举.*例|哪些[词单]|举例|例子/.test(text);
  const pronunciation = /发音|读音|读法|怎么发|如何发|怎样发|怎么读|如何读|念|怎么练|嘴|口[形型]|开口|唇|舌|下巴|pronounc/i.test(text);
  const unsupportedWord = wordsAsked.find(word => !wordList.some(w => w.text === word) &&
    !/^(and|or|us|ipa|vs|versus|the|what|is|are|how|to|do|does|i|pronounce|pronunciation|meaning|mean|difference|between|compare|of|word|in|english)$/.test(word));

  if (!text) return clarify('写下你想问的事，再点「问导师」。');
  if (/这[道个]题.*(?:答案|选哪|选什么|选几)|告诉我.*正确选项|刚才.*(?:读了什么|读的是哪个)/.test(text))
    return clarify('先听一遍并选出自己的答案。想练某一对音，可以把两个词写给我。');
  if (/(我的|我读|我发|我念|我刚才|我说|帮我听|听听我|给我).*(?:几分|多少分|打分|评分|对[了不吗]|标准|准确|准不准|地道|跑调|错在哪)|我的录音|帮我打分|帮我纠音|听听我(?:的)?发音/.test(text))
    return lookup('我无法从这个文字问题判断你的实际发音。到跟读页把自己的读音和真人示范交替回听，再请老师听同一个词，指出是哪个元音需要调整。');
  if (unknownSound) {
    if (unknownSound === 'i') return clarify('总表第二格的 [i] 在本课写作 /ɪ/，长音示范片里的 /i/ 则对应 /iː/。你想问 pig 里的短音，还是 sheep 里的长音？请补上例词。');
    return lookup('本课还没有 /' + unknownSound + '/ 的发音讲解。可以在学习词典找到带这个音的例词，选美音试听。',
      '想看口形时，可以在抖音搜「美式英语 /' + unknownSound + '/ 口形 舌位」，并请老师核对视频使用的音标体系。');
  }
  if (/疼|医学|嗓子痛/.test(text))
    return lookup('这份发音课无法判断身体不适的原因。有疼痛时，可以向医务人员说明部位和持续时间。');
  if (/词源|语法|过去时|造句|方言|英式|英音|历史|共振峰|赫兹|频率|舌尖|上牙|下牙|牙龈|牙齿/.test(text)) {
    const name = mentioned[0]?.text ?? target?.teachingIpa ?? '这个词';
    return lookup('现有课程资料无法确认这个细节。把「' + name + '」和你的完整问题一起给英语老师看；如果问的是口舌动作，可以请老师先示范，再观察你读同一个词。');
  }
  if (unsupportedWord && (meaning || pronunciation || compare))
    return lookup('本课词表里没有 ' + unsupportedWord + '。可以在剑桥学习词典查「' + unsupportedWord + '」，选择 US 听美音，再看整词音标和对应释义。');
  if (explicit.length < 2 && /(?:这|那)?两[个种]?音|这俩音|它们/.test(text) && (compare || pronunciation))
    return clarify('你指的是哪两个音？把两个音标或两个例词一起写出来，我再帮你比较。');
  if (wantsExamples && !explicit.length && /前元音|本组|这一组/.test(text))
    return course('前元音单元 · 例词表', ...phonemes.map(p => p.teachingIpa + '　' + examples(p).map(w => w.text).join('、') + '。'));
  if (!wantsExamples && /前元音.*(?:哪[些几]|几[个种])|哪[些几].*前元音|几个前元音/.test(text))
    return course('前元音单元 · 认识本组', '这一组依次学 ' + phonemes.map(p => p.teachingIpa).join('、') + '。');
  if (!explicit.length && !selectedApplies && (pronunciation || compare)) return manualSearch(text);
  if (meaning && mentioned.length)
    return course('前元音单元 · 例词表', ...mentioned.map(w => w.text + ' ' + w.ipa + '　' + w.meaningZh + '。'));
  if (target?.id === 'e-mid' && explicit.length <= 1 &&
      (tokens.includes('ɛ') && tokens.includes('e') || /标法|记法|写法|另.*写|为什么.*写/.test(text)))
    return course('前元音单元 · 第三张教学卡', '本课把 pen 里的元音写作 /e/，美式示范片把同一个音写作 /ɛ/。pen 的整词音标是 /pɛn/。');
  if (target && target.videoReferencePointsZh && /视频|示范片|哪几秒/.test(text) && /哪|看|秒|示范/.test(text))
    return course('前元音单元 · 真人示范视频', '打开 ' + target.teachingIpa + ' 教学卡里的示范视频。' + target.videoReferencePointsZh);
  if (wantsExamples) {
    if (!target) return clarify('想看哪个音的例词？选一个音，再点「问导师」。');
    return course('前元音单元 · 例词表', ...examples(target).map(w => w.text + ' ' + w.ipa + '　' + w.meaningZh + '（' + w.targetLetters + ' 对应 ' + target.teachingIpa + '）。'));
  }
  if (compare) {
    if (!target) return clarify('你分不清哪两个音或词？可以把它们都写上，例如「sheep 和 ship 怎么区分？」');
    if (explicit.length > 2) return clarify('先选最容易混的两个音或词，我可以带你逐一比较口形和舌位。');
    if (mentioned.length > 1 && explicit.length === 1)
      return course('前元音单元 · 例词表', mentioned.map(w => w.text + ' ' + w.ipa).join('、') + ' 的目标元音都是 ' + target.teachingIpa + '。');
    const pair = findContrast(target.id, explicit[1]?.id);
    const other = explicit[1] ?? (pair && findSound(pair[1].targetPhonemeId));
    if (!other) return clarify('你想把 ' + target.teachingIpa + ' 和哪个音放在一起比较？请再写一个音或例词。');
    const drill = pair ? ['回到听辨练习，把 ' + pair.map(w => w.text).join(' 和 ') + ' 连着听，再分别模仿两个词的元音。'] : [];
    return course('前元音单元 · 逐音教学卡', action(target), action(other), ...drill);
  }
  if (pronunciation) {
    if (!target) return clarify('你想练哪个音？选一个音，或在问题里写上例词，再点「问导师」。');
    const word = mentioned.find(w => w.targetPhonemeId === target.id) ?? examples(target)[0];
    return course('前元音单元 · 逐音教学卡与例词表', action(target), word.text + ' ' + word.ipa + ' 里的 ' + word.targetLetters + ' 对应这个音。');
  }
  if (target && mentioned.length && /字母|拼[读写]|哪个音标|目标音|对应.*音/.test(text))
    return course('前元音单元 · 例词表', ...mentioned.map(w => w.text + ' ' + w.ipa + ' 中，' + w.targetLetters + ' 对应 ' + findSound(w.targetPhonemeId)!.teachingIpa + '。'));
  return manualSearch(text);
}
