#!/usr/bin/env node
/**
 * Isolated Chrome experience-trail review for 宫殿式英语.
 * Uses a project-local profile only. Does not read or write the user's
 * personal Chrome profile or their formal localStorage.
 */
import { isolatedBrowser, waitForCheck } from './isolated-browser.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.QA_BASE_URL ?? 'http://127.0.0.1:5183/';
const STAMP = new Date().toISOString().replace(/[:.]/g, '-');
const OUT = path.join(ROOT, 'logs/qa-experience', STAMP);
const PROFILE = path.join(OUT, 'chrome-profile');

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 0;
    this.pending = new Map();
    this.console = [];
    this.exceptions = [];
    this.ws.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) {
          reject(new Error(message.error.message ?? JSON.stringify(message.error)));
        } else {
          resolve(message.result);
        }
        return;
      }
      if (message.method === 'Runtime.consoleAPICalled') {
        const args = (message.params.args ?? []).map((item) => item.value ?? item.description ?? '').join(' ');
        this.console.push({ type: message.params.type, text: args });
      }
      if (message.method === 'Runtime.exceptionThrown') {
        const detail = message.params.exceptionDetails ?? {};
        this.exceptions.push(detail.text ?? detail.exception?.description ?? JSON.stringify(detail));
      }
    });
  }

  send(method, params = {}) {
    const id = ++this.nextId;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
    });
  }

  async evaluate(expression, awaitPromise = false) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise,
    });
    if (result.exceptionDetails) {
      const detail = result.exceptionDetails;
      throw new Error(detail.text ?? detail.exception?.description ?? 'evaluate failed');
    }
    return result.result?.value;
  }
}

const INSPECT_FN = `function inspectSelector(selector) {
  const matches = [...document.querySelectorAll(selector)];
  const el = matches[0];
  if (!el) {
    return { found: false, selector, count: 0 };
  }
  const rect = el.getBoundingClientRect();
  const style = getComputedStyle(el);
  const visible = rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
  const x = rect.left + Math.min(Math.max(rect.width / 2, 2), Math.max(rect.width - 2, 2));
  const y = rect.top + Math.min(Math.max(rect.height / 2, 2), Math.max(rect.height - 2, 2));
  const top = document.elementFromPoint(x, y);
  const hitOk = Boolean(top && (top === el || el.contains(top)));
  const describe = (node) => {
    if (!node || node === document.documentElement || node === document.body) {
      return node ? node.tagName : null;
    }
    const testid = node.getAttribute?.('data-testid');
    const text = (node.innerText || node.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
    return [node.tagName.toLowerCase(), testid ? '#' + testid : '', node.className ? '.' + String(node.className).split(' ')[0] : '', text ? ' "' + text + '"' : ''].join('');
  };
  return {
    found: true,
    selector,
    count: matches.length,
    tag: el.tagName.toLowerCase(),
    text: (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 120),
    disabled: Boolean(el.disabled),
    disabledReason: el.getAttribute('title') || el.getAttribute('aria-label') || null,
    visible,
    x,
    y,
    rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    top: describe(top),
    hitOk,
    coveredBy: hitOk ? null : describe(top),
  };
}`;


const PROGRESS_KEY = 'palace-english.progress.v1';
const SEED_PROGRESS = {
  version: 1,
  unitId: 'front-vowels-1',
  currentStep: 'listening',
  currentPhonemeIndex: 3,
  confirmedPhonemeIds: ['i-long', 'i-short', 'e-mid', 'ae'],
  completedSteps: ['meet-group', 'sound-learning', 'group-review'],
  listening: {
    passed: false,
    usedQuestionIds: ['v01a', 'v04a', 'v07a', 'v10a', 'v02a'],
    lastFormalRound: {
      questionIds: ['v01a', 'v04a', 'v07a', 'v10a', 'v02a'], firstCorrectCount: 2,
      passed: false, completedAt: '2026-11-23T00:00:00.000Z',
    },
  },
  shadowing: { passedItemIds: [] },
  expression: { passedItemIds: [] },
  updatedAt: '2026-11-23T00:00:00.000Z',
};

const SEED_AND_RECORD_JS = `async function seedQaRecording() {
  function makeToneWav() {
    const sampleRate = 16000;
    const n = Math.floor(sampleRate * 0.4);
    const buffer = new ArrayBuffer(44 + n * 2);
    const view = new DataView(buffer);
    const write = (offset, str) => {
      for (let i = 0; i < str.length; i += 1) view.setUint8(offset + i, str.charCodeAt(i));
    };
    write(0, 'RIFF');
    view.setUint32(4, 36 + n * 2, true);
    write(8, 'WAVE');
    write(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    write(36, 'data');
    view.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i += 1) {
      const s = Math.sin((2 * Math.PI * 440 * i) / sampleRate);
      view.setInt16(44 + i * 2, s * 0.35 * 32767, true);
    }
    return new Blob([buffer], { type: 'audio/wav' });
  }
  const blob = makeToneWav();
  await new Promise((resolve, reject) => {
    const request = indexedDB.open('palace-english-recordings', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('recordings')) {
        const store = db.createObjectStore('recordings', { keyPath: 'id' });
        store.createIndex('by-item', 'itemId', { unique: false });
        store.createIndex('by-unit', 'unitId', { unique: false });
      }
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('recordings', 'readwrite');
      tx.objectStore('recordings').put({
        id: 'qa-experience-tone-1',
        unitId: 'front-vowels-1',
        itemId: 'qa-test-tone',
        createdAt: '2026-11-23T00:00:00.000Z',
        mimeType: 'audio/wav',
        blob,
      });
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => reject(tx.error);
    };
  });
  return true;
}`;

async function main() {
  await mkdir(OUT, { recursive: true });
  const report = {
    startedAt: new Date().toISOString(),
    base: BASE,
    profile: PROFILE,
    steps: [],
    screenshots: [],
    consoleErrors: [],
    exceptions: [],
    failed: [],
  };

  let browser, ws;
  try {
    browser = await isolatedBrowser(PROFILE, 800);
    ws = new WebSocket(browser.debuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve);
      ws.addEventListener('error', () => reject(new Error('cdp websocket failed')));
    });
    const cdp = new Cdp(ws);
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('DOM.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });

    const inspect = (selector) => cdp.evaluate(`(${INSPECT_FN})(${JSON.stringify(selector)})`);
    const screenshot = async (name) => {
      const result = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const file = path.join(OUT, `${name}.png`);
      await writeFile(file, Buffer.from(result.data, 'base64'));
      report.screenshots.push(file);
      return file;
    };
    const scrollIntoViewIfNeeded = async (selector) => {
      await cdp.evaluate(
        `(function (selector) {
          const el = document.querySelector(selector);
          if (!el) return false;
          const scope = el.closest('.overlay-body') || el.closest('[data-scene-overlay]') || el.closest('.overlay-footer') || el;
          if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          return true;
        })(${JSON.stringify(selector)})`,
      );
      await delay(160);
    };
    const click = async (selector, label) => {
      let info = await inspect(selector);
      if (info?.found && (!info.hitOk || info.y < 0 || info.y > 800)) {
        await scrollIntoViewIfNeeded(selector);
        info = await inspect(selector);
        info.scrolledIntoView = true;
      }
      const record = { label, selector, inspect: info };
      if (!info?.found) {
        record.error = 'not found';
        report.failed.push(record);
        report.steps.push(record);
        return record;
      }
      if (!info.visible) record.error = 'not visible';
      if (!info.hitOk) {
        record.error = record.error ? `${record.error}; covered by ${info.coveredBy}` : `covered by ${info.coveredBy}`;
      }
      if (info.disabled) {
        record.note = `disabled: ${info.disabledReason ?? '(no title)'}`;
      } else if (info.hitOk && info.visible) {
        await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x, y: info.y, button: 'left', clickCount: 1 });
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x, y: info.y, button: 'left', clickCount: 1 });
        await delay(400);
        record.clicked = true;
      }
      report.steps.push(record);
      if (record.error) report.failed.push(record);
      return record;
    };
    const heading = () => cdp.evaluate(`(document.querySelector('h2')?.innerText || '').trim()`);
    const buttonText = (selector) =>
      cdp.evaluate(`(document.querySelector(${JSON.stringify(selector)})?.innerText || '').replace(/\\s+/g, ' ').trim()`);
    const readProgress = () =>
      cdp.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(PROGRESS_KEY)}) || 'null')`);
    const pageText = () => cdp.evaluate(`(document.body?.innerText || '').replace(/\\s+/g, ' ').trim()`);
    const countRecordings = () =>
      cdp.evaluate(
        `new Promise((resolve, reject) => {
          const request = indexedDB.open('palace-english-recordings', 1);
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains('recordings')) {
              db.close();
              resolve(0);
              return;
            }
            const tx = db.transaction('recordings', 'readonly');
            const req = tx.objectStore('recordings').count();
            req.onsuccess = () => {
              const n = req.result;
              db.close();
              resolve(n);
            };
            req.onerror = () => reject(req.error);
          };
        })`,
        true,
      );

    const expectProgressUnchanged = (label, before, after) => {
      const record = { label, before, after };
      const keys = ['currentStep', 'completedSteps', 'confirmedPhonemeIds', 'listening', 'shadowing', 'expression'];
      const same = keys.every((key) => JSON.stringify(before?.[key]) === JSON.stringify(after?.[key]));
      if (!same) {
        record.error = 'formal progress changed during experience';
        report.failed.push(record);
      }
      report.steps.push(record);
    };

    const reloadFormalListening = async () => {
      // Page.reload can resolve before the old document is replaced. Wait for the
      // new React view and its v1 -> v2 migration before taking a progress snapshot.
      await cdp.evaluate('window.__qaExperienceBeforeReload = true');
      await cdp.send('Page.reload');
      await waitForCheck(async () => {
        try {
          return await cdp.evaluate(`!window.__qaExperienceBeforeReload &&
            document.querySelector('[data-testid="start-experience-next"]') !== null &&
            JSON.parse(localStorage.getItem(${JSON.stringify(PROGRESS_KEY)}) || 'null')?.version === 2`);
        } catch (error) {
          if (/context was destroyed|cannot find context/i.test(error.message)) return false;
          throw error;
        }
      }, 'Reloaded formal listening did not finish migration and show its experience entry', 15000);
    };

    await cdp.send('Page.navigate', { url: new URL('#lesson', BASE).href });
    await waitForCheck(() => cdp.evaluate('document.querySelector("main.stage h2") !== null'),
      'The initial lesson did not render', 15000);
    await cdp.evaluate(
      `(async () => {
        ${SEED_AND_RECORD_JS}
        localStorage.setItem(${JSON.stringify(PROGRESS_KEY)}, ${JSON.stringify(JSON.stringify(SEED_PROGRESS))});
        localStorage.setItem('palace-english.recording-notice-acked.v1', 'yes');
        await seedQaRecording();
      })()`,
      true,
    );
    await reloadFormalListening();

    const seeded = await readProgress();
    report.steps.push({ label: 'seeded formal listening', progress: seeded });
    if (seeded?.currentStep !== 'listening' || seeded?.listening?.passed) {
      report.failed.push({ label: 'seed should stay on formal listening, not passed', progress: seeded });
    }
    const recordingsBefore = await countRecordings();
    if (recordingsBefore < 1) {
      report.failed.push({ label: 'seed recording missing', recordingsBefore });
    }
    await screenshot('01-formal-listening-after-failed-round');

    const startBtn = await inspect('[data-testid="start-experience-next"]');
    report.steps.push({ label: 'entry hit-test', inspect: startBtn });
    if (!startBtn.found || !startBtn.visible || !startBtn.hitOk || startBtn.text !== '下一步：录音跟读') {
      report.failed.push({ label: 'after an unsuccessful formal round, listening should show clickable 下一步：录音跟读', inspect: startBtn });
    }

    await click('[data-testid="start-experience-next"]', '下一步：录音跟读');
    await delay(400);
    await screenshot('02-experience-shadowing');
    let nowHead = await heading();
    let nextLabel = await buttonText('[data-testid="experience-next"]');
    report.steps.push({ label: 'after entry', heading: nowHead, nextLabel });
    if (!nowHead.includes('跟读')) {
      report.failed.push({ label: 'entry should open 录音跟读 experience', heading: nowHead });
    }
    if (nextLabel !== '下一步：简单表达') {
      report.failed.push({ label: 'shadowing should offer 下一步：简单表达', nextLabel });
    }
    expectProgressUnchanged('progress after entering experience', seeded, await readProgress());

    // Double-click should not skip past 简单表达
    const nextInfo = await inspect('[data-testid="experience-next"]');
    if (nextInfo.found && nextInfo.visible && nextInfo.hitOk) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: nextInfo.x, y: nextInfo.y, button: 'left', clickCount: 1 });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: nextInfo.x, y: nextInfo.y, button: 'left', clickCount: 1 });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: nextInfo.x, y: nextInfo.y, button: 'left', clickCount: 2 });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: nextInfo.x, y: nextInfo.y, button: 'left', clickCount: 2 });
    }
    await delay(500);
    nowHead = await heading();
    report.steps.push({ label: 'after double-click next', heading: nowHead });
    if (nowHead.includes('体验完成')) {
      report.failed.push({ label: 'double-click next skipped too far to the end', heading: nowHead });
    }

    // If debounce kept us on shadowing, click once more to 简单表达
    if ((await heading()).includes('跟读')) {
      await click('[data-testid="experience-next"]', '下一步：简单表达（补点）');
      await delay(300);
    }
    nowHead = await heading();
    nextLabel = await buttonText('[data-testid="experience-next"]');
    await screenshot('03-experience-expression');
    report.steps.push({ label: 'expression step', heading: nowHead, nextLabel });
    if (!nowHead.includes('简单表达') && !nowHead.includes('表达')) {
      report.failed.push({ label: 'should be on 简单表达 after next', heading: nowHead });
    }
    if (nextLabel !== '下一步：看看回顾怎么玩') {
      report.failed.push({ label: 'expression should offer 下一步：看看回顾怎么玩', nextLabel });
    }

    await click('[data-testid="experience-next"]', '下一步：看看回顾怎么玩');
    await delay(400);
    await screenshot('04-experience-complete');
    nowHead = await heading();
    const endText = await pageText();
    report.steps.push({ label: 'experience complete', heading: nowHead });
    if (nowHead !== '体验完成') {
      report.failed.push({ label: 'end should be titled 体验完成', heading: nowHead });
    }
    if (endText.includes('已通关')) {
      report.failed.push({ label: 'end must not say 已通关' });
    }
    const restartInfo = await inspect('[data-testid="restart-experience"]');
    const exitInfo = await inspect('[data-testid="continue-learning"]');
    if (!restartInfo.found || !restartInfo.hitOk || restartInfo.text !== '从头体验') {
      report.failed.push({ label: '体验完成 should offer 从头体验', inspect: restartInfo });
    }
    if (!exitInfo.found || !exitInfo.hitOk) {
      report.failed.push({ label: '体验完成 should offer 回到正在学的地方', inspect: exitInfo });
    }

    await click('[data-testid="experience-prev"]', '返回上一步');
    await delay(300);
    nowHead = await heading();
    report.steps.push({ label: 'back from end', heading: nowHead });
    if (!nowHead.includes('表达')) {
      report.failed.push({ label: '返回上一步 should go back one step to 简单表达', heading: nowHead });
    }
    await click('[data-testid="experience-next"]', '再前进到体验完成');
    await delay(300);

    // Full walk from the start of the experience
    await click('[data-testid="restart-experience"]', '从头体验');
    await delay(400);
    await screenshot('05-restart-experience-meet-group');
    nowHead = await heading();
    if (!nowHead.includes('前元音') && !nowHead.includes('认识')) {
      report.failed.push({ label: '从头体验 should open 认识本组', heading: nowHead });
    }
    const restartWalk = [
      ['下一步：逐音学习', 'sound'],
      ['下一步：下一个音', 'sound-2'],
      ['下一步：下一个音', 'sound-3'],
      ['下一步：下一个音', 'sound-4'],
      ['下一步：整组回顾', 'group-review'],
      ['下一步：听辨练习', 'listening'],
      ['下一步：录音跟读', 'shadowing'],
      ['下一步：简单表达', 'expression'],
      ['下一步：看看回顾怎么玩', 'end'],
    ];
    let walkIndex = 0;
    for (const [expected, slug] of restartWalk) {
      const label = await buttonText('[data-testid="experience-next"]');
      if (label !== expected) {
        report.failed.push({ label: `walk step ${slug} label`, expected, label, heading: await heading() });
      }
      const nextHit = await inspect('[data-testid="experience-next"]');
      if (!nextHit.found || !nextHit.visible || !nextHit.hitOk) {
        report.failed.push({ label: `walk step ${slug} next not clickable`, inspect: nextHit });
        break;
      }
      await click('[data-testid="experience-next"]', expected);
      await delay(280);
      walkIndex += 1;
      if (slug === 'listening') {
        await screenshot('06-experience-listening-on-full-walk');
        const choice = '[data-testid="listening-choice-grid"] button';
        const beforeAudio = await inspect(choice);
        if (!beforeAudio.found || !beforeAudio.disabled) {
          report.failed.push({ label: 'listening experience should wait for real audio before choosing' });
        }
        await click('[data-testid="replay-question"]', '体验听辨，播放本题录音');
        await waitForCheck(async () => (await inspect(choice)).disabled === false, 'experience audio did not finish');
        await click(choice, '体验听辨，选一个选项');
        const text = await pageText();
        if (!text.includes('先体验，不计成绩')) {
          report.failed.push({ label: 'listening experience should identify unscored practice' });
        }
        if (text.includes('可以过关') && !text.includes('不计成绩')) {
          report.failed.push({ label: 'listening experience must not look like a formal pass' });
        }
      }
      if (slug === 'end') {
        await screenshot('07-experience-complete-after-full-walk');
      }
    }
    report.steps.push({ label: 'full restart walk clicks', walkIndex });
    if ((await heading()) !== '体验完成') {
      report.failed.push({ label: 'full experience walk should end at 体验完成', heading: await heading() });
    }
    expectProgressUnchanged('progress after full experience walk', seeded, await readProgress());

    await click('[data-testid="continue-learning"]', '回到正在学的地方');
    await delay(500);
    await screenshot('08-back-to-formal-listening');
    nowHead = await heading();
    const afterExit = await readProgress();
    expectProgressUnchanged('progress after exiting experience', seeded, afterExit);
    if (afterExit?.currentStep !== 'listening' || afterExit?.listening?.passed) {
      report.failed.push({ label: 'exit should return to formal listening, still not passed', progress: afterExit });
    }
    if ((afterExit?.completedSteps || []).includes('listening') || (afterExit?.completedSteps || []).includes('shadowing')) {
      report.failed.push({ label: 'experience must not complete later formal steps', progress: afterExit });
    }
    const backEntry = await inspect('[data-testid="start-experience-next"]');
    if (!backEntry.found || backEntry.text !== '下一步：录音跟读') {
      report.failed.push({ label: 'after exit, formal listening should again offer 下一步：录音跟读', inspect: backEntry });
    }
    const recordingsAfter = await countRecordings();
    if (recordingsAfter < recordingsBefore) {
      report.failed.push({ label: 'recordings were lost', recordingsBefore, recordingsAfter });
    }

    await reloadFormalListening();
    const afterReload = await readProgress();
    expectProgressUnchanged('progress after refresh', seeded, afterReload);
    await screenshot('09-after-refresh-formal-listening');
    if (!(await heading()).includes('听辨') || afterReload.currentStep !== 'listening') {
        report.failed.push({ label: 'refresh should return to formal listening, not stay mid-experience', heading: await heading(), progress: afterReload });
    }

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 700,
      deviceScaleFactor: 1.25,
      mobile: false,
    });
    await delay(400);
    await screenshot('10-short-1280x700');
    const shortNext = await inspect('[data-testid="start-experience-next"]');
    report.steps.push({ label: 'short viewport next entry', inspect: shortNext });
    if (!shortNext.found || !shortNext.visible || !shortNext.hitOk) {
      report.failed.push({ label: '1280x700 下一步 should stay visible and clickable', inspect: shortNext });
    }

    report.consoleErrors = cdp.console.filter((item) => item.type === 'error' || item.type === 'warning');
    if (report.consoleErrors.length) {
      report.failed.push({ label: 'browser console warnings or errors', messages: report.consoleErrors });
    }
    report.exceptions = cdp.exceptions;
    if (cdp.exceptions.length) {
      report.failed.push({ label: 'page exceptions', exceptions: cdp.exceptions });
    }
  } catch (error) {
    report.failed.push({ label: 'runner error', error: String(error?.stack ?? error) });
  } finally {
    report.finishedAt = new Date().toISOString();
    report.failedCount = report.failed.length;
    await writeFile(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
    const lines = [
      `# Experience trail report ${STAMP}`,
      '',
      `- Base: ${BASE}`,
      `- Failed checks: ${report.failed.length}`,
      `- Screenshots: ${report.screenshots.length}`,
      '',
      '## Failures',
      report.failed.length ? report.failed.map((item) => `- ${item.label}: ${item.error ?? JSON.stringify(item)}`).join('\n') : 'None',
      '',
      '## Steps',
      ...report.steps.map((item) => `- ${item.label}${item.error ? ' ERROR ' + item.error : item.clicked ? ' clicked' : ''}`),
    ];
    await writeFile(path.join(OUT, 'report.md'), lines.join('\n'));
    try { ws?.close(); } catch {}
    await browser?.close();
    console.log(JSON.stringify({ out: OUT, failed: report.failed.length, screenshots: report.screenshots.length }, null, 2));
    if (report.failed.length) process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
