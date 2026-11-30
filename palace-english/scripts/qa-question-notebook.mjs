#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isolatedBrowser, waitForCheck } from './isolated-browser.mjs';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = process.env.QA_BASE_URL ?? 'http://127.0.0.1:5183/';
const speech = process.argv.includes('--speech');
const out = path.join(project, speech ? 'logs/qa-notebook-speech' : 'logs/qa-question-notebook', new Date().toISOString().replace(/[:.]/g, '-'));
const checks = [], errors = [], uploads = [];
const testId = id => '[data-testid="' + id + '"]';
const element = selector => 'document.querySelector(' + JSON.stringify(selector) + ')';
const toggle = testId('notebook-toggle'), field = testId('notebook-text'), pad = testId('notebook-ink');
const origin = testId('notebook-origin'), panel = testId('notebook-panel');
const saved = testId('notebook-entries') + ' [data-entry-kind="note"]';
const beforeEditing = '两个元音的嘴角有什么不同？';
const afterEditing = '读完后，怎样听出舌位的差别？';
const secondDraft = '第二个音需要再听一遍。';
const listeningDraft = '我分不清刚才听见的音。';
const formalText = '正式疑问，仅用来验证隔离。';
let browser, ws, snapshot;
try {
  await mkdir(out, { recursive: true });
  browser = await isolatedBrowser(path.join(out, 'chrome-profile'), 900);
  ws = new WebSocket(browser.debuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  const pending = new Map();
  let sequence = 0;
  ws.onmessage = ({data}) => {
    const message = JSON.parse(String(data));
    if (pending.has(message.id)) {
      const {resolve, reject} = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    } else if (message.method === 'Runtime.exceptionThrown') {
      const detail = message.params.exceptionDetails;
      errors.push(detail.exception?.description ?? detail.text);
    } else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      errors.push(message.params.args.map(a => a.value ?? a.description).join(' '));
    } else if (message.method === 'Network.requestWillBeSent') {
      const {method, url} = message.params.request;
      if (!['GET','HEAD','OPTIONS'].includes(method)) uploads.push({method, url});
    }
  };
  function send(method, params = {}) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      pending.set(id, {resolve, reject});
      ws.send(JSON.stringify({id, method, params}));
    });
  }
  async function page(expression) {
    const result = await send('Runtime.evaluate', {expression, awaitPromise:true, returnByValue:true, userGesture:true});
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  }
  snapshot = () => page('({route:location.hash,text:document.querySelector("main")?.innerText,toggle:document.querySelector("[data-testid=notebook-toggle]")?.getAttribute("aria-expanded")})');
  const wait = (expression, message) => waitForCheck(() => page('(async()=>Boolean(await (' + expression + ')))()'), message);
  async function hit(target) {
    await wait('Boolean(' + target + ') && !(' + target + ').disabled', 'Inactive control: ' + target);
    const point = await page('(()=>{const el=' + target + ';el.scrollIntoView({block:"center"});const b=el.getBoundingClientRect();const x=b.x+b.width/2,y=b.y+b.height/2;if(!el.contains(document.elementFromPoint(x,y)))throw Error("Control is covered: "+el.textContent);return {x,y};})()');
    await send('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',clickCount:1,...point});
    await send('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',clickCount:1,...point});
  }
  const click = selector => hit(element(selector));
  const waitText = expected => wait(element(field) + '?.value===' + JSON.stringify(expected), 'Text was not recovered: ' + expected);
  async function openNotebook() {
    await wait(element(toggle), 'Notebook entry is missing');
    if (await page(element(toggle) + '.getAttribute("aria-expanded")') !== 'true') await click(toggle);
    await wait(element(testId('notebook-entries')), 'Notebook did not expand and read its records');
  }
  async function closeNotebook() {
    await click(testId('notebook-close'));
    await wait(element(toggle) + '?.getAttribute("aria-expanded")==="false"', 'Notebook did not fold');
  }
  async function typeNote(value) {
    await click(field);
    await page(element(field) + '.select()');
    await send('Input.insertText', {text:value});
    await waitText(value);
  }
  async function draw() {
    const start = await page('(()=>{const el=' + element(pad) + ';el.scrollIntoView({block:"center"});const b=el.getBoundingClientRect();return {x:b.x+b.width*.4,y:b.y+b.height*.4};})()');
    await send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[start]});
    await send('Input.dispatchTouchEvent', {type:'touchMove',touchPoints:[{x:start.x+28,y:start.y+12}]});
    await send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
    await wait(element(pad + ' polyline'), 'No handwriting stroke after touch input');
    return page(element(pad + ' polyline') + '.getAttribute("points")');
  }
  async function reload() {
    await send('Page.reload', {ignoreCache:true});
    await wait('document.readyState==="complete" && ' + element(toggle) + '?.getAttribute("aria-expanded")==="false"', 'Reload did not restore collapsed notebook');
  }
  const stored = `(async () => {
    const db = await new Promise((resolve,reject) => {
      const r=indexedDB.open('palace-english-question-notebook');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
    });
    try {
      const stores=['notes','drafts'];
      const tx=db.transaction(stores);
      return Object.fromEntries(await Promise.all(stores.map(name => new Promise((resolve,reject) => {
        const r=tx.objectStore(name).getAll();r.onsuccess=()=>resolve([name,r.result]);r.onerror=()=>reject(r.error);
      }))));
    } finally {db.close();}
  })()`;
  function entry(kind, text) {
    return 'Array.from(document.querySelectorAll(' + JSON.stringify(testId('notebook-entries') + ' [data-entry-kind="' + kind + '"]') + ')).find(el=>el.innerText.includes(' + JSON.stringify(text) + '))';
  }
  const progress = 'Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith("palace-english.progress")||k.includes("comprehensive")).sort().map(k=>[k,localStorage.getItem(k)]))';
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');
  async function verifyMobileNotebook() {
    await send('Emulation.setDeviceMetricsOverride', {width:390,height:844,deviceScaleFactor:1,mobile:true});
    await send('Emulation.setTouchEmulationEnabled', {enabled:true,maxTouchPoints:2});
    // This counter observes any attempted microphone use in this temporary profile. It never opens a device.
    await send('Page.addScriptToEvaluateOnNewDocument', {source:`if(navigator.mediaDevices){window.qaMicRequests=0; navigator.mediaDevices.getUserMedia=async()=>{window.qaMicRequests++;throw new Error('unexpected microphone request');};}`});
    await send('Page.navigate', {url:new URL('#lesson', base).href});
    await click(testId('confirm-meet-group'));
    await click(testId('confirm-sound'));
    await wait('document.querySelector("main h2")?.textContent.includes("/ɪ/")','Formal course did not reach /ɪ/');
    const originalProgress = await page(progress);
    await click('a[href="#challenge"]');
    await wait(element('.challenge-status'), 'Challenge overview did not open');
    await click('a[href="#challenge/practice"]');
    await wait(element(testId('challenge-practice')), 'Practice route did not open');
    await wait(element(toggle) + '?.getAttribute("aria-expanded")==="false"','New session notebook should be folded');
    await openNotebook();
    const firstOrigin = await page(element(origin) + '.innerText');
    assert.ok(firstOrigin);
    const width = await page('(()=>{const b=' + element(panel) + '.getBoundingClientRect();return [b.left,b.right,innerWidth];})()');
    assert.ok(width[0]>=0 && width[1]<=width[2]+1, 'Notebook overflows the phone viewport');
    await typeNote(beforeEditing);
    const points = await draw();
    assert.ok(points.split(' ').length>=2, 'Touch stroke has no length');
    await click(toggle);
    await openNotebook();
    await waitText(beforeEditing);
    assert.equal(await page(element(pad+' polyline') + '.getAttribute("points")'),points);
    checks.push('390px 手机视口默认折叠，文字和真实触摸笔迹折叠后可回读');
    await closeNotebook();
    await click('.challenge-actions button');
    await openNotebook();
    await waitText('');
    const secondOrigin = await page(element(origin) + '.innerText');
    assert.notEqual(firstOrigin,secondOrigin);
    await typeNote(secondDraft);
    await closeNotebook();
    await click('a[href="#challenge"]');
    await wait(element('.challenge-status'), 'Challenge overview did not open');
    await click('a[href="#challenge/practice"]');
    await wait(element(testId('challenge-practice')), 'Practice route did not open');
    await openNotebook();
    await waitText(beforeEditing);
    assert.equal(await page(element(pad+' polyline') + '.getAttribute("points")'),points);
    await reload();
    await openNotebook();
    await waitText(beforeEditing);
    assert.equal(await page(element(pad+' polyline') + '.getAttribute("points")'),points);
    checks.push('切题后草稿独立，退出体验与刷新后首题文字、笔迹和位置一致');
    await click(testId('notebook-save'));
    await wait(element(saved), 'Saved notebook entry missing');
    const preview = await page(stored);
    assert.equal(preview.notes.length, 1);
    assert.equal(preview.notes[0].scope,'preview');
    assert.equal(preview.drafts.filter(d=>d.scope==='formal').length,0);
    // Plant an otherwise valid formal note in the isolated fixture to test isolation in both directions.
    await page(`(async()=>{const data=await ${stored};
      const template=data.notes[0];
      const note={...template,scope:'formal',content:{...template.content,text:${JSON.stringify(formalText)}}};
      const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('palace-english-question-notebook');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
      try {await new Promise((resolve,reject)=>{const tx=db.transaction('notes','readwrite');tx.objectStore('notes').put(note);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}
      finally {db.close();}
    })()`);
    const seededFormal = (await page(stored)).notes.find(n=>n.scope==='formal');
    assert.equal(seededFormal.content.text,formalText);
    await reload();
    await openNotebook();
    assert.equal(await page('document.querySelectorAll('+JSON.stringify(saved)+').length'),1);
    assert.ok(!(await page(element(panel) + '.innerText')).includes(formalText));
    await click(saved);
    await waitText(beforeEditing);
    await typeNote(afterEditing);
    await click(testId('notebook-save'));
    await wait('(async()=>{const {notes}=await '+stored+';const preview=notes.filter(n=>n.scope==="preview");return preview.length===1 && preview[0].content.text==='+JSON.stringify(afterEditing)+';})()', 'Edited note did not replace the original');
    assert.deepEqual((await page(stored)).notes.find(n=>n.scope==='formal'),seededFormal);
    checks.push('可修改已记疑问；修改原条目，已有正式疑问在体验中不可见且原文完整');
    await closeNotebook();
    for (let i=0;i<4;i++) await click('.challenge-actions button');
    await wait('document.querySelector(".challenge-practice h3")?.innerText.includes("重读元音")','Expected listening-writing item');
    await openNotebook();
    await waitText('');
    const listeningOrigin = await page(element(origin) + '.innerText');
    assert.ok(listeningOrigin.includes('听词写音标') && listeningOrigin.includes('1'), listeningOrigin);
    assert.doesNotMatch(listeningOrigin, /\/(?:iː|ɪ|e|æ)\/|\b(?:sheep|ship|seat|sit|bit|bed|pen|said|cat|hat|pan|she)\b/i);
    assert.equal(await page(element('.challenge-ink') + '.getAttribute("aria-disabled")'),'true');
    await typeNote(listeningDraft);
    await closeNotebook();
    await hit('Array.from(document.querySelectorAll(".challenge-actions button")).find(el=>el.textContent==="跳过这题")');
    await openNotebook();
    await waitText('');
    const nextListeningOrigin=await page(element(origin) + '.innerText');
    assert.notEqual(listeningOrigin,nextListeningOrigin);
    await hit(entry('draft','听词写音标'));
    await waitText(listeningDraft);
    assert.equal(await page(element(origin) + '.innerText'),listeningOrigin);
    assert.equal(await page(element('.challenge-ink') + '.getAttribute("aria-disabled")'),'true');
    checks.push('未播放的听写题可记疑问，题目位置中无标准答案；下一题可从草稿列表找回原题，答题条件仍生效');
    await closeNotebook();
    await click('a[href="#challenge"]');
    await wait(element('.challenge-status'), 'Challenge overview did not open');
    await openNotebook();
    await hit(entry('draft',secondOrigin));
    await waitText(secondDraft);
    await hit(entry('note',firstOrigin));
    await waitText(afterEditing);
    assert.equal(await page(element(pad+' polyline') + '.getAttribute("points")'),points);
    assert.equal(await page('window.qaMicRequests'),0);
    assert.deepEqual(uploads,[]);
    await closeNotebook();
    await click('a[href="#lesson"]');
    await wait('document.querySelector("main h2")?.textContent.includes("/ɪ/")','Course did not resume at prior position');
    assert.deepEqual(await page(progress),originalProgress);
    assert.deepEqual((await page(stored)).notes.find(n=>n.scope==='formal'),seededFormal);
    checks.push('体验总览可重开旧草稿和已记疑问；全程无上传或麦克风调用，回课后仍在 /ɪ/，正式档完整一致');
    for (const [width, height] of [[390,844], [320,568], [1280,700]]) {
      await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
      for (const end of [false,true]) {
        await page('window.scrollTo(0,' + (end ? 'document.documentElement.scrollHeight' : '0') + ')');
        const reachable = await page(`['preview-free-review','notebook-toggle'].map(id=>{
          const button=document.querySelector('[data-testid="'+id+'"]');
          const rect=button.getBoundingClientRect();
          return button.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2));
        })`);
        assert.deepEqual(reachable,[true,true], 'Review and notebook should both be reachable at ' + width + '×' + height);
      }
      await openNotebook();
      const fits = await page('(()=>{const r='+element(panel)+'.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth+1 && r.top>=0 && r.bottom<=innerHeight+1;})()');
      assert.ok(fits, 'Open lesson notebook should fit at ' + width + '×' + height);
      await closeNotebook();
    }
    checks.push('基础课回顾与随手记在 320、390、1280 像素宽度各有独立入口，页首页尾都可点，笔记展开后在视口内');
  }
  if (speech) {
    const { verifyNotebookSpeech } = await import('./qa-notebook-speech-flow.mjs');
    await verifyNotebookSpeech({base,send,page,click,hit,openNotebook,typeNote,waitText,wait,checks,uploads,element,testId});
  } else {
    await verifyMobileNotebook();
  }
  assert.deepEqual(errors,[]);
} catch (error) {
  if (snapshot) await writeFile(path.join(out,'failure-state.json'),JSON.stringify(await snapshot(),null,2));
  errors.push(error.stack ?? String(error));
  process.exitCode=1;
} finally {
  ws?.close();
  await browser?.close();
  await writeFile(path.join(out,'report.json'), JSON.stringify({base,mode:speech ? 'desktop-mocked-local-speech' : 'mobile-text-and-ink',checks,errors},null,2));
  console.log(path.join(out,'report.json'), {checks:checks.length, errors});
}
