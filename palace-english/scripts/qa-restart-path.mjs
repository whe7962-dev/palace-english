#!/usr/bin/env node
/**
 * Isolated Chrome review for companion bubbles and full-course reset.
 * Project-local profile only. Does not read or write the user's Chrome
 * profile or their formal learning progress.
 */
import assert from 'node:assert/strict';
import { seedSilentRecordings } from './qa-recording-fixtures.mjs';
import { isolatedBrowser, waitForCheck } from './isolated-browser.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.QA_BASE_URL ?? 'http://127.0.0.1:5183/';
const STAMP = new Date().toISOString().replace(/[:.]/g, '-');
const OUT = path.join(ROOT, 'logs/qa-restart', STAMP);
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
      throw new Error(detail.text ?? detail.exception?.description ?? JSON.stringify(detail));
    }
    return result.result?.value;
  }
}

const INSPECT_FN = `function inspectSelector(selector) {
  const matches = [...document.querySelectorAll(selector)];
  const el = matches[0];
  if (!el) return { found: false, selector, count: 0 };
  const rect = el.getBoundingClientRect();
  const style = getComputedStyle(el);
  const visible = rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
  const x = rect.left + Math.min(Math.max(rect.width / 2, 2), Math.max(rect.width - 2, 2));
  const y = rect.top + Math.min(Math.max(rect.height / 2, 2), Math.max(rect.height - 2, 2));
  const top = document.elementFromPoint(x, y);
  const hitOk = Boolean(top && (top === el || el.contains(top)));
  const stack = (node) => {
    if (!node || !node.getBoundingClientRect) return null;
    const s = getComputedStyle(node);
    const testid = node.getAttribute?.('data-testid');
    const text = (node.innerText || node.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    return {
      tag: node.tagName?.toLowerCase(),
      testid,
      text,
      pointerEvents: s.pointerEvents,
      zIndex: s.zIndex,
      overflow: s.overflow,
    };
  };
  const describe = (node) => {
    if (!node) return null;
    const testid = node.getAttribute?.('data-testid');
    const text = (node.innerText || node.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    return [node.tagName?.toLowerCase(), testid ? '#' + testid : '', text ? ' "' + text + '"' : ''].join('');
  };
  return {
    found: true,
    selector,
    count: matches.length,
    text: (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 160),
    disabled: Boolean(el.disabled),
    visible,
    pointerEvents: style.pointerEvents,
    zIndex: style.zIndex,
    overflow: style.overflow,
    x,
    y,
    rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height, top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right },
    inViewport: rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth,
    top: describe(top),
    topStyle: stack(top),
    hitOk,
    coveredBy: hitOk ? null : describe(top),
  };
}`;

const SEED_PROGRESS = {
  version: 1,
  unitId: 'front-vowels-1',
  currentStep: 'shadowing',
  currentPhonemeIndex: 3,
  confirmedPhonemeIds: ['i-long', 'i-short', 'e-mid', 'ae'],
  completedSteps: ['meet-group', 'sound-learning', 'group-review', 'listening'],
  listening: {
    passed: true,
    usedQuestionIds: ['v01a', 'v04a', 'v07a', 'v10a', 'v02a'],
    lastFormalRound: {
      questionIds: ['v01a', 'v04a', 'v07a', 'v10a', 'v02a'],
      firstCorrectCount: 4,
      passed: true,
      completedAt: '2026-11-23T00:00:00.000Z',
    },
  },
  shadowing: { passedItemIds: ['word-see'] },
  expression: { passedItemIds: [] },
  updatedAt: '2026-11-23T00:00:00.000Z',
};

async function main() {
  await mkdir(OUT, { recursive: true });
  const report = {
    startedAt: new Date().toISOString(),
    base: BASE,
    profile: PROFILE,
    steps: [],
    screenshots: [],
    failed: [],
    consoleErrors: [],
    exceptions: [],
  };

  let browser, ws;
  try {
    browser = await isolatedBrowser(PROFILE, 700);
    ws = new WebSocket(browser.debuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve);
      ws.addEventListener('error', () => reject(new Error('cdp websocket failed')));
    });
    const cdp = new Cdp(ws);
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {source:`if(navigator.mediaDevices){
      navigator.mediaDevices.getUserMedia=async()=>{throw Error('Real microphone disabled in QA')};
    }`});
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 700,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send('Page.navigate', { url: new URL('#lesson', BASE).href });
    await waitForCheck(() => cdp.evaluate('Boolean(document.querySelector("[data-scene-stage]"))'), 'Initial lesson did not mount');
    async function reloadLesson(selector) {
      const previousDocument = await cdp.evaluate('performance.timeOrigin');
      await cdp.send('Page.reload');
      await waitForCheck(() => cdp.evaluate(`performance.timeOrigin !== ${previousDocument} &&
        Boolean(document.querySelector(${JSON.stringify(selector)}))`), 'Reloaded lesson did not reach ' + selector);
    }

    const inspect = (selector) => cdp.evaluate(`(${INSPECT_FN})(${JSON.stringify(selector)})`);
    const screenshot = async (name) => {
      const result = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const file = path.join(OUT, `${name}.png`);
      await writeFile(file, Buffer.from(result.data, 'base64'));
      report.screenshots.push(file);
      return file;
    };
    const snapshot = () =>
      cdp.evaluate(`({
        title: document.title,
        heading: (document.querySelector('h2')?.innerText || '').trim(),
        lensMode: document.querySelector('[data-scene-stage]')?.getAttribute('data-lens-mode'),
        restartRoundButtons: [...document.querySelectorAll('button')].filter((btn) => (btn.innerText || '').trim() === '重新开始本轮').length,
        startOverButtons: [...document.querySelectorAll('button')].filter((btn) => (btn.innerText || '').includes('从头开始学习')).length,
        progress: JSON.parse(localStorage.getItem('palace-english.progress.v1') || 'null'),
        unrelated: localStorage.getItem('unrelated-app-key'),
        notice: localStorage.getItem('palace-english.recording-notice-acked.v1'),
        meetButton: Boolean(document.querySelector('[data-testid="confirm-meet-group"]')),
      })`);
    const click = async (selector, label) => {
      const info = await inspect(selector);
      const record = { label, selector, inspect: info };
      if (!info?.found) {
        record.error = 'not found';
      } else if (!info.visible) {
        record.error = 'not visible';
      } else if (!info.hitOk) {
        record.error = `covered by ${info.coveredBy}`;
      } else if (info.disabled) {
        record.note = 'disabled';
      } else {
        await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x, y: info.y, button: 'left', clickCount: 1 });
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x, y: info.y, button: 'left', clickCount: 1 });
        await delay(350);
        record.clicked = true;
      }
      report.steps.push(record);
      if (record.error) report.failed.push(record);
      return record;
    };

    await cdp.evaluate(
      `(async () => {
        localStorage.setItem('palace-english.progress.v1', JSON.stringify(${JSON.stringify(SEED_PROGRESS)}));
        localStorage.setItem('unrelated-app-key', 'keep-me');
        localStorage.setItem('palace-english.recording-notice-acked.v1', 'yes');
        await (${seedSilentRecordings})([{
          id:'qa-test-tone-1', unitId:'front-vowels-1', itemId:'qa-test-tone',
          createdAt:'2026-11-23T00:00:00.000Z'
        }]);
        return true;
      })()`,
      true,
    );
    await reloadLesson('[data-testid^="shadowing-item-"]');

    await screenshot('01-seeded-shadowing-1280x700');
    let snap = await snapshot();
    report.steps.push({ label: 'seeded state', snapshot: snap });
    if (snap.lensMode !== 'locked-follow') {
      report.failed.push({ label: 'passing listening alone must keep the stage lens locked' });
    }
    if (snap.progress?.currentStep !== 'shadowing') {
      report.failed.push({ label: 'valid legacy listening success should restore formal shadowing', snapshot: snap });
    }
    if (snap.restartRoundButtons !== 0) {
      report.failed.push({ label: 'old 重新开始本轮 should not appear in main UI', count: snap.restartRoundButtons });
    }
    if (snap.unrelated !== 'keep-me') {
      report.failed.push({ label: 'unrelated key missing after seed' });
    }

    const meetBefore = await inspect('[data-testid="confirm-meet-group"]');
    const companions = await inspect('[data-testid="scene-companions"]');
    report.steps.push({ label: 'companions visible on short window', inspect: companions });
    if (!companions.found || !companions.visible) {
      report.failed.push({ label: 'companions missing', inspect: companions });
    }

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await delay(300);
    await click('[data-testid="companion-restart"]', '1280x800 打开伙伴对话');
    await delay(200);
    await screenshot('00-restart-bubble-1280x800');
    const desktopRestart = await inspect('[data-testid="request-restart-course"]');
    report.steps.push({ label: '1280x800 从头开始学习 hit-test', inspect: desktopRestart });
    if (!desktopRestart.found || !desktopRestart.hitOk) {
      report.failed.push({ label: '1280x800 从头开始学习 not clickable', inspect: desktopRestart });
    }
    await click('[data-testid="close-companion-bubble"]', '1280x800 关闭伙伴对话');
    await delay(200);

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 700,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await delay(300);

    await click('[data-testid="toggle-overlay"]', '收起浮层后再测重置入口');
    await delay(200);
    await click('[data-testid="companion-restart"]', '浮层收起后打开伙伴对话');
    await delay(200);
    const collapsedRestart = await inspect('[data-testid="request-restart-course"]');
    report.steps.push({ label: 'overlay collapsed 从头开始学习 hit-test', inspect: collapsedRestart });
    if (!collapsedRestart.found || !collapsedRestart.hitOk) {
      report.failed.push({ label: '收起浮层后 从头开始学习 not clickable', inspect: collapsedRestart });
    }
    await screenshot('00b-restart-bubble-overlay-collapsed-1280x700');
    await click('[data-testid="close-companion-bubble"]', '关闭伙伴对话并展开浮层');
    await delay(150);
    await click('[data-testid="toggle-overlay"]', '展开浮层');
    await delay(200);

    await click('[data-testid="step-tab-expression"]', '先看看简单表达');
    await delay(300);
    const previewSnap = await snapshot();
    report.steps.push({ label: 'preview expression before reset path', snapshot: previewSnap });
    await click('[data-testid="companion-restart"]', '预览状态下打开伙伴对话');
    await delay(200);
    const previewRestart = await inspect('[data-testid="request-restart-course"]');
    report.steps.push({ label: 'preview 从头开始学习 hit-test', inspect: previewRestart });
    if (!previewRestart.found || !previewRestart.hitOk) {
      report.failed.push({ label: '预览状态下 从头开始学习 not clickable', inspect: previewRestart });
    }
    await screenshot('00c-restart-bubble-preview-1280x700');
    await click('[data-testid="close-companion-bubble"]', '关闭预览中的伙伴对话');
    await delay(150);
    await click('[data-testid="step-tab-shadowing"]', '回到跟读正式步骤');
    await delay(300);

    await click('[data-testid="companion-guide"]', '打开向导对话');
    await delay(200);
    await screenshot('02-guide-bubble-1280x700');
    const guideBubble = await inspect('[data-testid="companion-bubble"]');
    report.steps.push({ label: 'guide bubble', inspect: guideBubble });
    if (!guideBubble.found) report.failed.push({ label: 'guide bubble did not open' });
    const returnBtn = await inspect('[data-testid="return-to-current-sound"]');
    report.steps.push({ label: 'return-to-current-sound in guide bubble', inspect: returnBtn });
    if (!returnBtn.found) report.failed.push({ label: '回到当前音 missing' });

    const overlayToggle = await inspect('[data-testid="toggle-overlay"]');
    const previewFree = await inspect('[data-testid="preview-free-review"]');
    report.steps.push({ label: 'bubble vs main controls', overlayToggle, previewFree, bubble: guideBubble });
    if (overlayToggle.found && overlayToggle.hitOk === false) {
      report.failed.push({ label: 'guide bubble covers 收起浮层', inspect: overlayToggle });
    }
    if (previewFree.found && previewFree.hitOk === false) {
      report.failed.push({ label: 'guide bubble covers 看看回顾怎么玩', inspect: previewFree });
    }

    await click('[data-testid="close-companion-bubble"]', '关闭向导对话');
    await delay(200);
    const closed = await inspect('[data-testid="companion-bubble"]');
    if (closed.found) report.failed.push({ label: 'bubble should close' });

    await click('[data-testid="companion-restart"]', '打开伙伴对话');
    await delay(200);
    await screenshot('03-restart-bubble-1280x700');
    const restartBtn = await inspect('[data-testid="request-restart-course"]');
    report.steps.push({ label: '从头开始学习 in bubble', inspect: restartBtn });
    if (!restartBtn.found || restartBtn.count !== 1) {
      report.failed.push({ label: 'expected a single 从头开始学习 entry', inspect: restartBtn });
    }

    await click('[data-testid="request-restart-course"]', '打开确认框');
    await delay(250);
    await screenshot('04-confirm-dialog-1280x700');
    const dialog = await inspect('[data-testid="restart-course-dialog"]');
    if (!dialog.found) report.failed.push({ label: 'confirm dialog missing' });

    const beforeCancel = await snapshot();
    await click('[data-testid="cancel-restart-course"]', '取消重置');
    await delay(250);
    const afterCancel = await snapshot();
    report.steps.push({ label: 'after cancel', snapshot: afterCancel });
    if (afterCancel.progress?.currentStep !== beforeCancel.progress?.currentStep) {
      report.failed.push({ label: 'cancel changed progress' });
    }
    if (afterCancel.progress?.listening?.passed !== true) {
      report.failed.push({ label: 'cancel cleared scores' });
    }

    await click('[data-testid="companion-restart"]', '再次打开伙伴对话');
    await delay(200);
    await click('[data-testid="request-restart-course"]', '再次打开确认框');
    await delay(200);
    const mediaBefore = await cdp.evaluate(
      `(async () => {
        const sampleRate = 16000;
        const n = Math.floor(sampleRate * 0.4);
        const buffer = new ArrayBuffer(44 + n * 2);
        const view = new DataView(buffer);
        const write = (offset, str) => { for (let i = 0; i < str.length; i += 1) view.setUint8(offset + i, str.charCodeAt(i)); };
        write(0, 'RIFF'); view.setUint32(4, 36 + n * 2, true); write(8, 'WAVE'); write(12, 'fmt ');
        view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
        view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true);
        view.setUint16(34, 16, true); write(36, 'data'); view.setUint32(40, n * 2, true);
        for (let i = 0; i < n; i += 1) view.setInt16(44 + i * 2, Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.2 * 32767, true);
        const audio = document.createElement('audio');
        audio.id = 'qa-media-probe';
        audio.loop = true;
        audio.src = URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
        document.body.appendChild(audio);
        try { await audio.play(); } catch (error) { return { playError: String(error), paused: audio.paused }; }
        return { playError: null, paused: audio.paused };
      })()`,
      true,
    );
    report.steps.push({ label: 'qa media probe before confirm', mediaBefore });

    await click('[data-testid="confirm-restart-course"]', '确认从头开始');
    await delay(500);
    await screenshot('05-after-confirm-reset-1280x700');
    snap = await snapshot();
    report.steps.push({ label: 'after confirm reset', snapshot: snap });
    if (snap.progress?.currentStep !== 'meet-group') {
      report.failed.push({ label: 'reset should return to 认识本组', snapshot: snap });
    }
    if (snap.progress?.completedSteps?.length) {
      report.failed.push({ label: 'reset should clear completed steps', snapshot: snap });
    }
    if (snap.progress?.listening?.passed || snap.progress?.listening?.lastFormalRound) {
      report.failed.push({ label: 'reset should clear listening scores', snapshot: snap });
    }
    if (snap.lensMode !== 'locked-follow') {
      report.failed.push({ label: 'lens should re-lock after reset', snapshot: snap });
    }
    if (snap.unrelated !== 'keep-me' || snap.notice !== 'yes') {
      report.failed.push({ label: 'reset must not clear unrelated or consent keys', snapshot: snap });
    }
    if (!snap.meetButton) {
      report.failed.push({ label: '认识本组 start button missing after reset' });
    }
    if (snap.heading && !snap.heading.includes('前元音') && !snap.heading.includes('认识')) {
      // heading may be 先来认识这一组前元音
    }
    const startAfter = await inspect('[data-testid="confirm-meet-group"]');
    report.steps.push({ label: 'start button after reset not covered', inspect: startAfter });
    if (startAfter.found && !startAfter.hitOk) {
      report.failed.push({ label: 'companions cover 开始逐音学习', inspect: startAfter });
    }

    const mediaAfter = await cdp.evaluate(`(() => {
      const audio = document.getElementById('qa-media-probe');
      if (!audio) return { found: false };
      return { found: true, paused: audio.paused, currentTime: audio.currentTime };
    })()`);
    report.steps.push({ label: 'qa media probe after confirm', mediaAfter });
    if (mediaAfter?.found && mediaAfter.paused === false) {
      report.failed.push({ label: 'reset should pause in-page media', mediaAfter });
    }

    await click('[data-testid="companion-guide"]', '重置后打开向导');
    await delay(200);
    await click('[data-testid="open-recordings"]', '打开已保存的录音');
    await delay(400);
    await screenshot('06-recordings-after-reset-1280x700');
    const library = await inspect('[data-testid="recordings-library"]');
    const audio = await inspect('[data-testid="library-audio"]');
    const item = await inspect('[data-testid="recording-item"]');
    report.steps.push({ label: 'recordings after reset', library, audio, item });
    if (!library.found) report.failed.push({ label: 'recording library missing after reset' });
    if (!item.found || !audio.found) {
      report.failed.push({ label: 'seeded test recording not visible after reset', item, audio });
    } else if (!item.text.includes('旧版录音')) {
      report.failed.push({ label: 'reset legacy take lacks its source label', item });
    }

    const deleteBtn = await inspect('[data-testid="delete-library-recording"]');
    if (deleteBtn.found && deleteBtn.hitOk && !deleteBtn.disabled) {
      await click('[data-testid="delete-library-recording"]', '删除测试录音以验证入口可用');
      await delay(300);
      const afterDelete = await inspect('[data-testid="recording-item"]');
      report.steps.push({ label: 'after deleting test recording', inspect: afterDelete });
      if (afterDelete.found) {
        report.failed.push({ label: 'test recording should be gone after delete' });
      }
    } else {
      report.failed.push({ label: 'delete recording control not clickable', inspect: deleteBtn });
    }

    await click('[data-testid="close-recordings"]', '关闭录音库');
    await delay(200);
    await reloadLesson('[data-testid="confirm-meet-group"]');
    const afterReload = await snapshot();
    report.steps.push({ label: 'after refresh following reset', snapshot: afterReload });
    await screenshot('07-after-refresh-reset-persists-1280x700');
    if (afterReload.progress?.currentStep !== 'meet-group') {
      report.failed.push({ label: 'refresh should keep reset to 认识本组', snapshot: afterReload });
    }
    if (afterReload.lensMode !== 'locked-follow') {
      report.failed.push({ label: 'refresh should keep lens locked', snapshot: afterReload });
    }
    if (afterReload.unrelated !== 'keep-me' || afterReload.notice !== 'yes') {
      report.failed.push({ label: 'refresh must not drop unrelated keys', snapshot: afterReload });
    }
    if (afterReload.progress?.listening?.passed || afterReload.progress?.completedSteps?.length) {
      report.failed.push({ label: 'refresh restored old scores', snapshot: afterReload });
    }

    // Give each learning mode its own saved take of the very same word.
    const scopedRows = ['formal', 'lesson-preview'].map((scope, index) => ({
      id: 'qa-sheep-' + scope, scope, unitId: 'front-vowels-1', itemId: 'word-sheep',
      createdAt: index ? '2026-11-22T03:41:00.000Z' : '2026-11-22T01:31:00.000Z',
    }));
    await cdp.evaluate(`(async () => {
      await (${seedSilentRecordings})(${JSON.stringify(scopedRows)});
      localStorage.setItem('palace-english.progress.v1', JSON.stringify(${JSON.stringify(SEED_PROGRESS)}));
    })()`, true);
    await reloadLesson('[data-testid="shadowing-item-word-sheep"]');
    async function reachAndClick(selector) {
      await waitForCheck(async () => {
        await cdp.evaluate(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({block:'center'})`);
        const b = await inspect(selector);
        return b.found && b.hitOk && !b.disabled;
      }, 'Control is not reachable: ' + selector);
      const result = await click(selector, selector);
      assert.ok(result.clicked, selector);
    }
    const card = '[data-testid="recorder-panel"] .item-card';
    async function checkOnlyRecording(selector, expected, excluded) {
      await waitForCheck(() => cdp.evaluate(`document.querySelector(${JSON.stringify(selector)})?.innerText.includes(${JSON.stringify(expected)})`), 'Missing recording ' + expected);
      const text = await cdp.evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(selector)}), el=>el.innerText)`);
      assert.equal(text.length, 1, text.join(' / '));
      assert.ok(!text[0].includes(excluded), 'Recording from other mode appeared');
    }
    await reachAndClick('[data-testid="shadowing-item-word-sheep"]');
    await checkOnlyRecording(card, '09:31', '11:41');
    await reachAndClick('[data-testid="companion-guide"]');
    await reachAndClick('[data-testid="open-recordings"]');
    await checkOnlyRecording('[data-testid="recording-item"]', '09:31', '11:41');
    await reachAndClick('[data-testid="close-recordings"]');
    await reachAndClick('[data-testid="start-experience-next"]'); // expression
    await reachAndClick('[data-testid="experience-prev"]'); // shadowing, preview mode
    await reachAndClick('[data-testid="shadowing-item-word-sheep"]');
    await checkOnlyRecording(card, '11:41', '09:31');
    await reachAndClick('[data-testid="companion-guide"]');
    await reachAndClick('[data-testid="open-recordings"]');
    await checkOnlyRecording('[data-testid="recording-item"]', '11:41', '09:31');
    await reachAndClick('[data-testid="delete-library-recording"]');
    await waitForCheck(() => cdp.evaluate('!document.querySelector("[data-testid=recording-item]")'), 'Deleted preview take stayed in library');
    await reachAndClick('[data-testid="close-recordings"]');
    await waitForCheck(() => cdp.evaluate(`!document.querySelector(${JSON.stringify(card)})`), 'Deleted preview take still playable on the word behind the library');
    await reachAndClick('[data-testid="continue-learning"]');
    await reachAndClick('[data-testid="shadowing-item-word-sheep"]');
    await checkOnlyRecording(card, '09:31', '11:41');
    report.steps.push({ label: '同词正式与基础体验录音在题内及录音册隔离，删除体验声音后正式录音保留' });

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
    await writeFile(
      path.join(OUT, 'report.md'),
      [`# Restart QA ${STAMP}`, '', `Failed: ${report.failed.length}`, '', ...report.failed.map((item) => `- ${item.label}: ${item.error ?? ''}`)].join('\n'),
    );
    try {
      ws?.close();
    } catch {
      // ignore
    }
    await browser?.close();
    console.log(JSON.stringify({ out: OUT, failed: report.failed.length, screenshots: report.screenshots.length }, null, 2));
    if (report.failed.length) process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
