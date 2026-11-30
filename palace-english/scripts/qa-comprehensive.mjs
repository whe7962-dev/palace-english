#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isolatedBrowser, waitForCheck } from './isolated-browser.mjs';
import { seedSilentRecordings } from './qa-recording-fixtures.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = process.env.QA_BASE_URL ?? 'http://127.0.0.1:5183/';
const out = path.join(root, 'logs/qa-comprehensive', new Date().toISOString().replace(/[:.]/g, '-'));
const catalog = JSON.parse(await readFile(path.join(root, 'src/data/frontVowelsCatalog.json'), 'utf8'));
const checks = [];
const errors = [];
let browser, ws;
try {
  await mkdir(out, { recursive: true });
  browser = await isolatedBrowser(path.join(out, 'chrome-profile'), 900);
  ws = new WebSocket(browser.debuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  const requests = new Map();
  let seq = 0;
  ws.onmessage = event => {
    const m = JSON.parse(String(event.data));
    if (requests.has(m.id)) {
      const { resolve, reject } = requests.get(m.id);
      requests.delete(m.id);
      m.error ? reject(new Error(m.error.message)) : resolve(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && ['error','warning'].includes(m.params.type))
      errors.push(m.params.args.map(arg => arg.value ?? arg.description).join(' '));
  };
  function send(method, params = {}) {
    const id = ++seq;
    return new Promise((resolve, reject) => {
      requests.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async function page(expression) {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  const wait = (expression, label) => waitForCheck(() => page(expression), label);
  const q = selector => 'document.querySelector(' + JSON.stringify(selector) + ')';
  async function click(selector, label) {
    const target = label === undefined ? q(selector) :
      'Array.from(document.querySelectorAll(' + JSON.stringify(selector) + ')).find(el=>el.textContent.trim()===' + JSON.stringify(label) + ')';
    await wait(target + ' && !(' + target + ').disabled', 'Unavailable: ' + (label ?? selector));
    // Browser-native mouse input catches overlays, offscreen and hidden controls.
    const point = await page('(()=>{const el=' + target + ';el.scrollIntoView({block:"center"});const r=el.getBoundingClientRect();const x=r.x+r.width/2,y=r.y+r.height/2;if(!el.contains(document.elementFromPoint(x,y))) throw Error("Covered: "+el.textContent);return {x,y};})()');
    await send('Input.dispatchMouseEvent', { type:'mousePressed', button:'left', clickCount:1, ...point });
    await send('Input.dispatchMouseEvent', { type:'mouseReleased', button:'left', clickCount:1, ...point });
  }
  async function audioAnswer(index = 0) {
    const player = 'document.querySelectorAll(".challenge-audio")[' + index + ']';
    const src = await page(player + '.getAttribute("src")');
    const entry = Object.values(catalog.assets).find(asset => src.endsWith(asset.path));
    assert.ok(entry, 'No catalog audio for ' + src);
    await page(player + '.play()');
    await wait(player + '.ended', 'Media did not finish: ' + src);
    return { symbol:entry.course_symbols[0], word:entry.source.title_or_transcript, speaker:entry.speaker_id };
  }
  async function draw() {
    const {x,y} = await page('(()=>{const el=document.querySelector(".challenge-ink");el.scrollIntoView({block:"center"});const r=el.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    await send('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',buttons:1,clickCount:1,x,y});
    await send('Input.dispatchMouseEvent', {type:'mouseMoved',button:'left',buttons:1,x:x+12,y:y+18});
    await send('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',clickCount:1,x:x+12,y:y+18});
    await wait('!!document.querySelector(".challenge-ink polyline")', 'Handwriting stroke was not drawn');
  }
  const formalData = 'Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith("palace-english.progress")||k.includes("comprehensive")).map(k=>[k,JSON.parse(localStorage[k])]))';
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', {source:`if(navigator.mediaDevices){
    navigator.mediaDevices.getUserMedia=async()=>{throw Error('Real microphone disabled in QA')};
  }`});
  await send('Page.navigate', {url:new URL('#lesson', base).href});
  await click('[data-testid="confirm-meet-group"]');
  await click('[data-testid="confirm-sound"]');
  await wait('document.querySelector("main h2")?.textContent.includes("/ɪ/")', 'Formal second sound missing');
  const initial = await page(formalData);
  await click('a[href="#phonemes"]');
  await wait('document.querySelectorAll("[data-sound]").length===48','48 chart entries');
  await click('.chart-filters button','元音');
  assert.equal(await page('document.querySelectorAll("[data-sound]").length'),20);
  await click('[data-sound="chart-06"] summary');
  const note = await page('document.querySelector("[data-sound=chart-06]").innerText');
  assert.ok(note.includes('[ə:]') && note.includes('[ɜ:]'));
  await click('.chart-filters button','辅音');
  assert.equal(await page('document.querySelectorAll("[data-sound]").length'),28);
  await click('[data-sound="chart-44"] summary');
  assert.match(await page('document.querySelector("[data-sound=chart-44]").innerText'),/未提供独立字卡/);
  checks.push('目录48项，过滤20元音和28辅音；符号差异和缺卡项可展开');
  await click('a[href="#challenge"]');
  await wait('document.querySelector(".challenge-status")?.textContent.includes("0 / 48")','Formal gate 0/48');
  await page(`(${seedSilentRecordings})(${JSON.stringify([
    {id:'qa-old-challenge',unitId:'front-vowels-challenge-preview',itemId:'preview-read-i-long',createdAt:'2026-11-21T01:00:00Z'},
    {id:'qa-new-challenge',unitId:'front-vowels-challenge-preview',itemId:'preview-word-word-sheep',scope:'challenge-preview',createdAt:'2026-11-22T01:00:00Z'},
    {id:'qa-formal',unitId:'front-vowels-1',itemId:'word-sheep',scope:'formal',createdAt:'2026-11-23T01:00:00Z'}
  ])})`);
  const libraryRows = '[data-testid="recording-item"]';
  async function openChallengeLibrary() {
    await click('[data-testid="open-challenge-recordings"]');
    await wait('document.querySelectorAll(' + JSON.stringify(libraryRows) + ').length === 2', 'Challenge library must contain both preview recordings only');
    const titles = await page('Array.from(document.querySelectorAll(' + JSON.stringify(libraryRows+' strong') + '), el=>el.textContent)');
    assert.ok(titles.some(text => text.includes('/iː/')) && titles.some(text => text.includes('sheep')));
    assert.ok(titles.every(text => !text.includes('preview-') && !text.includes('word-')));
  }
  await openChallengeLibrary();
  const legacyAudio = 'Array.from(document.querySelectorAll(' + JSON.stringify(libraryRows) + ')).find(el=>el.innerText.includes("/iː/")).querySelector("audio")';
  await wait(legacyAudio + '?.src.startsWith("blob:") && ' + legacyAudio + '.readyState >= 1', 'Legacy recording player has no local audio');
  const playAt = await page(`(()=>{const el=${legacyAudio};el.scrollIntoView({block:'center'});
    const b=el.getBoundingClientRect(), x=b.left+22, y=b.top+b.height/2;
    if(!el.contains(document.elementFromPoint(x,y)))throw Error('Native audio control is covered');
    return {x,y}})()`);
  await send('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',clickCount:1,...playAt});
  await send('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',clickCount:1,...playAt});
  await wait(legacyAudio + '.ended', 'Legacy challenge audio did not finish');
  await click('[data-testid="close-recordings"]');
  checks.push('综合关首页可回听旧版按音录音，标题展示 /iː/ 和已学词；只列综合体验录音');
  await click('a[href="#challenge/practice"]');
  for (const [i, symbol] of ['/iː/','/ɪ/','/e/','/æ/'].entries()) {
    await wait('document.querySelector(".challenge-symbol")?.innerText === ' + JSON.stringify(symbol), 'Reading item ' + symbol);
    assert.ok(await page('!!document.querySelector("[data-testid=start-recording]")'));
    if (!i) {
      await click('.challenge-demo summary');
      const duration = await page('(async()=>{const v=document.querySelector("video");await v.play();v.pause();return v.duration;})()');
      assert.ok(duration>100);
    }
    await click('.challenge-actions button', i===3 ? '继续听词写音标' : '下一个音');
  }
  checks.push('正式关锁定；四个提示朗读项按序展现，可播放原片，录音入口存在');
  for (let i=0;i<4;i++) {
    assert.equal(await page('document.querySelector(".challenge-ink").getAttribute("aria-disabled")'),'true');
    const {symbol} = await audioAnswer();
    if (!i) {
      await draw();
      await click('button','清除笔迹');
      assert.ok(await page('!document.querySelector(".challenge-ink polyline")'));
      await draw();
      await click('button','对照标准字形');
      assert.match(await page('document.querySelector(".challenge-feedback").innerText'), /对照自己的笔迹/);
    } else {
      await click('button','选音标');
      if (i===1) {
        const other = await page('Array.from(document.querySelectorAll(".challenge-choices button")).map(e=>e.textContent).find(t=>t!==' + JSON.stringify(symbol) + ')');
        await click('.challenge-choices button',other);
        assert.match(await page('document.querySelector(".challenge-feedback").innerText'),/再听一遍/);
      }
      await click('.challenge-choices button',symbol);
      assert.match(await page('document.querySelector(".challenge-feedback").innerText'),/选对了/);
    }
    await click('.challenge-actions button',i===3?'继续易混音听选':'下一题');
  }
  checks.push('四题听词写音标：真实录音播放，鼠标手写、清除与对照；选择后错答、改对有反馈');
  for (let i=0;i<4;i++) {
    assert.ok(await page('Array.from(document.querySelectorAll(".challenge-choices button")).every(b=>b.disabled)'));
    const {word} = await audioAnswer();
    await click('.challenge-choices button',word);
    assert.match(await page('document.querySelector(".challenge-feedback").innerText'),/选对了/);
    await click('.challenge-actions button',i===3?'继续换人听选':'下一题');
  }
  checks.push('易混音四题完成；听完才能选择');
  for (let i=0;i<4;i++) {
    const references = [];
    for (const index of [0,1,2]) {
      assert.ok(await page('Array.from(document.querySelectorAll(".challenge-choices button")).every(b=>b.disabled)'));
      references.push(await audioAnswer(index));
    }
    assert.deepEqual(references.map(r=>r.speaker),['speaker_a','speaker_a','speaker_b']);
    assert.ok(references.slice(0,2).some(r=>r.word===references[2].word));
    await click('.challenge-choices button',references[2].word);
    assert.match(await page('document.querySelector(".challenge-feedback").innerText'),/选对了/);
    await click('.challenge-actions button',i===3?'继续类别与发音方法':'下一题');
  }
  checks.push('换人听选四题，必须先听完两个 A 声音和一个 B，B 的词在 A 的对照中');
  for (let i=0;i<4;i++) {
    const symbol = await page('document.querySelector(".challenge-practice h3 span").textContent');
    const lesson = catalog.lessons.find(l=>l.symbol===symbol);
    assert.ok(lesson);
    await click('.challenge-choices button','前元音');
    await click('.challenge-choices button',lesson.mouth_tip_zh+lesson.tongue_tip_zh);
    await click('button','核对两项选择');
    assert.match(await page('document.querySelector(".challenge-feedback").innerText'),/两项都选对/);
    await click('.challenge-actions button',i===3?'继续读词与指认':'下一题');
  }
  checks.push('前元音的四个类别与动作组合，经核对逐项正确');
  for (let i=0;i<4;i++) {
    const text=await page('document.querySelector(".challenge-practice h3 span").textContent');
    const word=catalog.lessons.flatMap(l=>l.words).find(w=>w.text===text);
    assert.ok(word);
    assert.ok(await page('!!document.querySelector("[data-testid=start-recording]")'));
    await click('button','开始指认');
    const options=await page('Array.from(document.querySelectorAll(".challenge-choices button")).map(b=>b.textContent)');
    const frame = ipa => ipa.replace(/[iɪɛæ]ː?/g, '_');
    const valid = catalog.lessons.flatMap(lesson => lesson.words)
      .filter(candidate => candidate.target_symbol !== word.target_symbol && frame(candidate.ipa_us) === frame(word.ipa_us));
    const contrastOption = options.find(option => valid.some(candidate => candidate.text === option));
    assert.ok(contrastOption);
    await click('.challenge-choices button',word.target_symbol);
    await click('.challenge-choices button',contrastOption);
    await click('button','核对指认');
    assert.match(await page('document.querySelector(".challenge-feedback").innerText'),/两项都选对/);
    await click('.challenge-actions button',i===3?'完成体验':'下一题');
  }
  checks.push('四个已学词朗读入口、目标音与易混词匹配完整');
  await wait('document.querySelector("main h1")?.textContent==="四音体验结束"','Experience completion');
  await openChallengeLibrary();
  await click('[data-testid="close-recordings"]');
  assert.equal(await page('document.querySelector("main h1").textContent'), '四音体验结束');
  checks.push('六关结束页能查回同一批录音，关闭后仍在结束页');
  await click('button','返回综合关');
  await wait('document.querySelector(".challenge-status")?.textContent.includes("0 / 48")','Formal gate preserved');
  await click('a[href="#lesson"]','返回前元音课');
  await wait('document.querySelector("main h2")?.textContent.includes("/ɪ/")','Resume second sound');
  assert.deepEqual(await page(formalData), initial);
  assert.deepEqual(errors, []);
  checks.push('六项体验结束后返回第二个前元音；正式档完全相同且正式关仍然锁定');
} catch (error) {
  errors.push(error.stack ?? String(error));
  process.exitCode = 1;
} finally {
  ws?.close();
  await browser?.close();
  await writeFile(path.join(out,'report.json'), JSON.stringify({base, checks, errors},null,2));
  console.log(path.join(out,'report.json'), {checks:checks.length,errors});
}
