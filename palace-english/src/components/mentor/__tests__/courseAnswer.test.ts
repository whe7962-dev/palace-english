import { describe, expect, it } from 'vitest';
import { frontVowelsUnit } from '../../../data/frontVowelsUnit';
import { answerCourseQuestion } from '../courseAnswer';

describe('主动询问课程导师', () => {
  it('学员明确问的音优先于所在教学卡', () => {
    const reply = answerCourseQuestion('/æ/ 的口形是什么？', 'i-short');
    const sound = frontVowelsUnit.phonemes.find(p => p.id === 'ae')!;
    expect(reply.lines).toContain('/æ/　' + sound.mouthNote + sound.tongueNote);
    expect(reply.source).toContain('教学卡');
  });

  it('解释两种标记与原片 /i/ 的歧义', () => {
    expect(answerCourseQuestion('/e/ 和 /ɛ/ 一样吗？').lines.join('')).toContain('/pɛn/');
    expect(answerCourseQuestion('怎么读 /i/？').kind).toBe('clarify');
    expect(answerCourseQuestion('［i:］怎么读').lines.join('')).toContain('/iː/');
  });

  it('两个已学词能对照动作，并给出真实练过的词对', () => {
    const reply = answerCourseQuestion('sheep 和 ship 怎么区分？');
    expect(reply.kind).toBe('course');
    for (const word of ['/iː/', '/ɪ/', 'sheep', 'ship']) expect(reply.lines.join('')).toContain(word);
    expect(answerCourseQuestion('舌位怎样放？').kind).toBe('clarify');
    expect(answerCourseQuestion('舌位怎样放？', 'i-long').kind).toBe('course');
  });

  it('用课程现有例词和词义回答', () => {
    const reply = answerCourseQuestion('/e/ 有哪些例词？');
    for (const word of ['bed', 'pen', 'said']) expect(reply.lines.join('')).toContain(word);
    expect(answerCourseQuestion('本组前元音有哪些例词？').lines.join('')).toContain('sheep');
    expect(answerCourseQuestion('sheep 是什么意思？').lines.join('')).toContain('绵羊');
  });

  it('资料未覆盖时给查找方向，不用附近的已知音代答', () => {
    for (const question of ['/ʊ/ 和 /ɪ/ 怎么区分？', 'ship 和 cheap 发音怎么区分？', '/æ/ 的历史是什么？', '/æ/ 的发音需要碰到牙龈吗？']) {
      const answer = answerCourseQuestion(question, 'ae');
      expect(answer.kind).toBe('lookup');
      expect(answer.lines.join('')).toMatch(/老师|词典/);
    }
    expect(answerCourseQuestion('请给我的录音打分', 'ae').kind).toBe('lookup');
    expect(answerCourseQuestion('这道题选哪个？', 'i-long').lines.join('')).not.toContain('/iː/');
    expect(answerCourseQuestion('模仿猫叫时舌位怎么摆？', 'ae').kind).toBe('lookup');
    expect(answerCourseQuestion('这两个音的舌位怎么了？', 'ae').kind).toBe('clarify');
  });
});
