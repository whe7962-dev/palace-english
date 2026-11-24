import { useState } from 'react';
import { phonemeChart } from '../../data/phonemeChart';
import { comprehensiveCourse, publishedUnits } from '../../data/courseCatalog';
import { loadProgress } from '../../storage/progressPersistence';
import { COMPREHENSIVE_MODES, MODE_LABELS, getComprehensiveGate, passedUnitSoundIds } from '../../domain/comprehensive';
import { loadComprehensiveProgress } from '../../storage/comprehensiveProgress';
import { ChallengePractice } from './ChallengePractice';
import { QuestionNotebook } from '../notebook/QuestionNotebook';
import { ChallengeRecordingsButton } from '../recording/RecordingLibrary';
import './curriculum.css';

export function CurriculumPage({ route }: { route: string }) {
  const chart = route === '#phonemes';
  const practice = route === '#challenge/practice';
  return <div className="curriculum">
    <header className="curriculum-top">
      <a href="#lesson" className="curriculum-brand">宫殿式英语</a>
      <nav aria-label="课程导航">
        <a href="#lesson">返回前元音课</a>
        <a href="#phonemes" aria-current={chart ? 'page' : undefined}>48 音标表</a>
        <a href="#challenge" aria-current={!chart ? 'page' : undefined}>综合关</a>
      </nav>
    </header>
    <main className="curriculum-body">
      {chart ? <ChartPage /> : practice ? <ChallengePractice onExit={() => { window.location.hash = 'challenge'; }} />
        : <Challenges />}
    </main>
  </div>;
}

function ChartPage() {
  const [family, setFamily] = useState('全部');
  const categories = ['元音', '辅音'] as const;
  const origins = { 'confirmed-front': '已确认的前元音写法', card: '按字卡排印', chart: '按总表排印' };
  return <>
    <h1>48 音标表</h1>
    <p className="curriculum-intro">20 个元音，28 个辅音。按总表分组查找，点开一个音可查看图中字形和对应字卡。</p>
    <div className="chart-filters" role="group" aria-label="筛选音标">
      {['全部', ...categories].map(f => <button key={f} aria-pressed={family === f} onClick={() => setFamily(f)}>{f}</button>)}
    </div>
    <div className="chart-sections">
    {categories.filter(cat => family === '全部' || family === cat).map(cat => {
      const sounds = phonemeChart.filter(sound => sound.family === cat);
      const groups = [...new Set(sounds.map(sound => sound.group))];
      return <section key={cat} className="chart-family">
        <h2>{cat}<span>{sounds.length} 项</span></h2>
        {groups.map(group => {
          const items = sounds.filter(sound => sound.group === group);
          return <section className="chart-group" key={group}><h3>{group}</h3>
            {[...new Set(items.map(sound => sound.row))].map(row => <div className="chart-row" key={row}>
              <h4>{row}</h4><div className="chart-symbols">
                {items.filter(sound => sound.row === row).map(sound => <details key={sound.id} data-sound={sound.id}>
                  <summary aria-label={`${sound.ordinal}，${sound.courseSymbol}，查看对照`}>
                    {sound.courseSymbol}
                  </summary>
                  <dl>
                    <dt>总表</dt><dd>[{sound.chartSymbol}]</dd>
                    <dt>字卡</dt><dd>{sound.cardSymbol ? '[' + sound.cardSymbol + '] · 第 ' + sound.cardPage + ' 页' : '本批未提供独立字卡'}</dd>
                    <dt>课程</dt><dd>{sound.courseSymbol} · {origins[sound.courseSource]}</dd>
                    {sound.groupNavigationOnly && <><dt>出题</dt><dd>保留图中分组供查找，练习考具体口舌动作。</dd></>}
                  </dl>
                </details>)}
              </div>
            </div>)}
          </section>;
        })}
      </section>;
    })}
    </div>
  </>;
}

function Challenges() {
  const record = loadComprehensiveProgress(comprehensiveCourse);
  const passedIds = publishedUnits.flatMap(unit => passedUnitSoundIds(unit, loadProgress(unit)));
  const gate = getComprehensiveGate(comprehensiveCourse, passedIds, record);
  return <>
    <h1>音标综合关</h1>
    <p className="curriculum-intro">学完各组并通过阶段练习后，依次用朗读、听写和听辨检查 48 个音。</p>
    <section className="challenge-status">
      <h2>正式挑战</h2>
      <p>阶段达标 <strong>{gate.coveredCount} / 48 音</strong></p>
      <p>{gate.reason}</p>
      <p>目前已接入前元音课程。正式挑战要等其余音组具备练习和达标记录，客观题标准将在试课后确定。</p>
      <a href="#lesson">继续前元音课</a>
    </section>
    <section className="challenge-preview-card">
      <h2>用四个前元音体验六关</h2>
      <p>依次练 /iː/、/ɪ/、/e/、/æ/。体验提供回听和答案反馈，录音留在本机。</p>
      <ol className="challenge-mode-list">{COMPREHENSIVE_MODES.map(mode => <li key={mode}>{MODE_LABELS[mode]}</li>)}</ol>
      <div className="challenge-actions">
        <a className="curriculum-cta" href="#challenge/practice">进入体验</a>
        <ChallengeRecordingsButton />
      </div>
      <QuestionNotebook scope="preview" />
    </section>
  </>;
}
