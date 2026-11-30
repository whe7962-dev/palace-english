#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isolatedBrowser, waitForCheck } from './isolated-browser.mjs';

const base = process.env.QA_BASE_URL ?? 'http://127.0.0.1:5183/';
const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(project, 'logs/qa-study-tools', new Date().toISOString().replace(/[:.]/g, '-'));
const report = { checks: [], errors: [] };
const selector = id => '[data-testid="' + id + '"]';
const find = id => 'document.querySelector(' + JSON.stringify(selector(id)) + ')';
const formalQuestion = '两个元音，嘴角要展开多少？';
const formalReflection = '心得：我先放松嘴角，再读这个短音。';
const previewNote = '先听完这道题再比较。';
const progress = 'localStorage.getItem("palace-english.progress.v1")';
let browser, ws, page;

try {
  await mkdir(out, {recursive: true});
  browser = await isolatedBrowser(path.join(out, 'isolated-profile'), 900);
  ws = new WebSocket(browser.debuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  const requests = new Map();
  let sequence = 0;
  ws.onmessage = ({data}) => {
    const event = JSON.parse(String(data));
    const request = requests.get(event.id);
    if (request) {
      requests.delete(event.id);
      if (event.error) request.reject(new Error(event.error.message));
      else request.resolve(event.result);
    } else if (event.method === 'Runtime.exceptionThrown') {
      const detail = event.params.exceptionDetails;
      report.errors.push(detail.exception?.description ?? detail.text);
    }
  };
  function send(method, params = {}) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      requests.set(id, {resolve, reject});
      ws.send(JSON.stringify({id, method, params}));
    });
  }
  page = async expression => {
    const reply = await send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true, userGesture: true});
    if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text);
    return reply.result.value;
  };
  const wait = (expression, label) => waitForCheck(() => page('Boolean(' + expression + ')'), label);
  async function clickSelector(css) {
    const el = 'document.querySelector(' + JSON.stringify(css) + ')';
    const point = `(()=>{const el=${el}; if(!el || el.disabled) return null;
      el.scrollIntoView({block:'center'}); const r=el.getBoundingClientRect(), x=r.left+r.width/2,y=r.top+r.height/2;
      return el.contains(document.elementFromPoint(x,y)) ? {x,y} : null;})()`;
    await waitForCheck(() => page(point), 'Missing, disabled or covered: ' + css);
    // waitForCheck only indicates readiness; get the coordinates after scrolling settles.
    const coords = await page(point);
    await send('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',clickCount:1,...coords});
    await send('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',clickCount:1,...coords});
  }
  const click = id => clickSelector(selector(id));
  async function edit(id, value) {
    await click(id);
    await page(find(id) + '.select()');
    await send('Input.insertText', {text:value});
    await wait(find(id) + '.value===' + JSON.stringify(value), id + ' input lost');
  }
  async function openNotes() {
    if (await page(find('notebook-toggle') + '?.getAttribute("aria-expanded")') !== 'true') await click('notebook-toggle');
    await wait(find('notebook-entries'), 'Notebook failed to load');
  }
  async function saveNote(text) {
    await edit('notebook-text', text);
    await click('notebook-save');
    await wait('Array.from(document.querySelectorAll("[data-entry-kind=note]")).some(n=>n.innerText.includes(' + JSON.stringify(text) + '))', 'Note did not persist');
  }
  async function ask(question) {
    await edit('mentor-question', question);
    await click('mentor-submit');
    await wait(find('mentor-reply'), 'Mentor reply missing');
    return page(find('mentor-reply') + '.innerText');
  }
  async function closeMentor() {
    if (await page('Boolean(' + find('mentor-close') + ')')) await click('mentor-close');
    else await click('close-companion-bubble');
  }
  const selectedSound = () => page(find('mentor-sound') + '.selectedOptions[0].textContent');
  async function assertWithinViewport(id) {
    const [left,top,right,bottom,w,h] = await page('(()=>{const r=' + find(id) + '.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom,innerWidth,innerHeight]})()');
    assert.ok(left>=-1 && right<=w+1 && top>=-1 && bottom<=h+1, id + ' escapes viewport ' + JSON.stringify([left,top,right,bottom,w,h]));
  }
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Browser.setDownloadBehavior', {behavior:'allow', downloadPath:out});
  // This QA covers UI and saved records; it must never acquire a real capture device.
  await send('Page.addScriptToEvaluateOnNewDocument', {source:`if (navigator.mediaDevices) {
    navigator.mediaDevices.getUserMedia=async()=>{ throw Error('QA must not acquire a microphone'); };
  }`});
  await send('Page.navigate', {url:new URL('#lesson', base).href});
  await click('confirm-meet-group');
  await openNotes();
  await edit('notebook-text', formalQuestion);
  // Use an isolated clipboard sink. Never read or overwrite the user's system clipboard.
  await page('Object.defineProperty(navigator, "clipboard", {configurable:true,value:{writeText:async text=>{window.qaNoteClipboard=text}}});true');
  await click('notebook-copy');
  const noteLocation = await page(find('notebook-origin') + '.innerText');
  await wait('window.qaNoteClipboard === ' + JSON.stringify(noteLocation + '\n' + formalQuestion), 'Copied text lacks its exact learning position');
  const inkPoint = await page('(()=>{const pad=' + find('notebook-ink') + ';pad.scrollIntoView({block:"center"});const b=pad.getBoundingClientRect();return {x:b.left+b.width*.32,y:b.top+b.height*.6}})()');
  await send('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',buttons:1,clickCount:1,...inkPoint});
  await send('Input.dispatchMouseEvent', {type:'mouseMoved',buttons:1,x:inkPoint.x+28,y:inkPoint.y+12});
  await send('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',clickCount:1,x:inkPoint.x+28,y:inkPoint.y+12});
  await click('notebook-export-ink');
  let png;
  await waitForCheck(async () => {
    try { png = await readFile(path.join(out,'随手记-手写.png')); return png.length > 24; }
    catch (error) { if (error.code === 'ENOENT') return false; throw error; }
  }, 'No exported PNG in the isolated downloads directory');
  assert.equal(png.toString('hex',0,8), '89504e470d0a1a0a');
  const inkAndTitle = await page(`(async()=>{const response=await fetch("data:image/png;base64,${png.toString('base64')}");
    const bitmap=await createImageBitmap(await response.blob()); const c=new OffscreenCanvas(bitmap.width,bitmap.height);
    const ctx=c.getContext("2d");ctx.drawImage(bitmap,0,0);const px=ctx.getImageData(0,0,c.width,c.height).data;
    const counts=[0,0];for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const i=4*(y*c.width+x);
      if(px[i]<150 && px[i+1]<160 && px[i+2]<150)counts[y<c.height/5?0:1]++}return counts})()`);
  assert.ok(inkAndTitle.every(n => n > 20), 'Export must contain visible header and handwriting');
  report.checks.push('在隔离剪贴板核对文字和学习位置，鼠标书写后导出 PNG 并解码核对标题、笔迹');
  await click('notebook-close');
  assert.equal(await page(find('notebook-toggle') + '.getAttribute("aria-expanded")'), 'false');
  await openNotes();
  assert.equal(await page(find('notebook-text') + '.value'), formalQuestion);
  await click('notebook-save');
  await wait('document.querySelector("[data-entry-kind=note]")', 'Formal question missing');
  await click('notebook-close');
  await click('companion-guide');
  await wait(find('mentor-panel'), 'Guide did not open mentor');
  assert.equal(await selectedSound(), '/iː/');
  assert.match(await ask('这个音的舌位怎样？'), /舌/);
  assert.match(await ask('火星的地质年龄是多少？'), /查不到|词典|老师|未收录/);
  await closeMentor();
  await click('companion-restart');
  await click('request-restart-course');
  await click('cancel-restart-course');
  report.checks.push('桌面正式逐音课可记问题、折叠后续写；导师能结合当前音、指引未知问题，伙伴保留重置确认');

  await click('confirm-sound');
  await openNotes();
  assert.equal(await page(find('notebook-text') + '.value'), '');
  assert.ok((await page(find('notebook-entries') + '.innerText')).includes(formalQuestion));
  await saveNote(formalReflection);
  await click('notebook-close');
  const savedProgress = await page(progress);
  await click('step-tab-listening');
  await wait(find('listening-choice-grid'), 'Preview listening question missing');
  await openNotes();
  assert.ok(!(await page(find('notebook-entries') + '.innerText')).includes(formalQuestion));
  const origin = await page(find('notebook-origin') + '.innerText');
  assert.doesNotMatch(origin, /\/(?:e|ɪ|æ|iː)\/|\b(?:sheep|ship|hat|pan|pen|seat|sit|cat|she|bed|bit|said)\b/i);
  await saveNote(previewNote);
  await click('notebook-close');
  await click('companion-guide');
  assert.equal(await page(find('mentor-sound') + '.value'), '');
  assert.doesNotMatch(await ask('这道题应该选哪个答案？'), /\/(?:e|ɪ|æ|iː)\//);
  await page('(()=>{const s=' + find('mentor-sound') + ';s.value="ae";s.dispatchEvent(new Event("change",{bubbles:true}))})()');
  assert.match(await ask('怎么发音？'), /æ/);
  await closeMentor();
  assert.equal(await page(progress), savedProgress);
  report.checks.push('跨步骤可回看正式心得；体验独立存储，听题时不预选目标音，导师能回答学员主动选的音');

  await send('Emulation.setDeviceMetricsOverride', {width:390,height:844,deviceScaleFactor:1,mobile:true});
  await clickSelector('a[href="#challenge"]');
  await clickSelector('a[href="#challenge/practice"]');
  await wait(find('challenge-practice'), 'Challenge exercise did not open');
  await openNotes();
  await assertWithinViewport('notebook-panel');
  const previous = await page(find('notebook-entries') + '.innerText');
  assert.ok(previous.includes(previewNote) && !previous.includes(formalReflection));
  await click('notebook-close');
  for(let i=0;i<4;i++) await clickSelector('.challenge-actions button');
  await openNotes();
  assert.doesNotMatch(await page(find('notebook-origin') + '.innerText'), /\/(?:e|ɪ|æ|iː)\//);
  await click('notebook-close');
  await click('challenge-mentor-toggle');
  await assertWithinViewport('mentor-panel');
  assert.equal(await page(find('mentor-sound') + '.value'), '');
  assert.doesNotMatch(await ask('刚才读的是哪个？'), /\/(?:e|ɪ|æ|iː)\//);
  await closeMentor();
  await clickSelector('a[href="#lesson"]');
  await wait(find('confirm-sound'), 'Lesson did not resume at the saved sound');
  await openNotes();
  const returned = await page(find('notebook-entries') + '.innerText');
  assert.ok(returned.includes(formalReflection) && !returned.includes(previewNote));
  assert.equal(await page(progress), savedProgress);
  report.checks.push('390px 综合体验可打开记事和导师；综合听写不泄题，返回基础课恢复正式笔记和进度');
  await click('notebook-close');
  await send('Emulation.setDeviceMetricsOverride', {width:390,height:640,deviceScaleFactor:1,mobile:true});
  await click('companion-guide');
  assert.equal(await selectedSound(), '/ɪ/');
  assert.match(await ask('这个音的舌位怎样？'), /舌/);
  await click('mentor-reply');
  await closeMentor();
  await wait('!'+find('companion-bubble'), 'Mentor panel remained open');
  assert.ok(await page('document.querySelector("main h2").textContent.includes("/ɪ/")'));
  assert.equal(await page(progress), savedProgress);
  report.checks.push('390×640 基础课直接打开导师，实际点到回复和关闭按钮，回到原 /ɪ/，进度完整');
  assert.deepEqual(report.errors, []);
} catch (error) {
  process.exitCode=1;
  report.errors.push(String(error.stack ?? error));
  if (page) {
    try {report.screen = (await page('document.body.innerText')).slice(-2500);} catch {}
  }
} finally {
  ws?.close();
  if (browser) await browser.close();
  await mkdir(out, {recursive:true});
  await writeFile(path.join(out,'report.json'), JSON.stringify(report,null,2));
  console.log(path.join(out,'report.json'), {checks:report.checks.length, errors:report.errors});
}
