#!/usr/bin/env node
/**
 * Isolated Chrome click-path review for 宫殿式英语.
 * Uses a project-local profile only. Does not read or write the user's
 * personal Chrome profile or their formal localStorage.
 */
import { isolatedBrowser, waitForCheck } from './isolated-browser.mjs';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.QA_BASE_URL ?? 'http://127.0.0.1:5183/';
const STAMP = new Date().toISOString().replace(/[:.]/g, '-');
const OUT = path.join(ROOT, 'logs/qa-clicks', STAMP);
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
    await cdp.send('Page.navigate', { url: new URL('#lesson', BASE).href });
    await delay(800);

    const inspect = (selector) => cdp.evaluate(`(${INSPECT_FN})(${JSON.stringify(selector)})`);

    const screenshot = async (name) => {
      const result = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const file = path.join(OUT, `${name}.png`);
      await writeFile(file, Buffer.from(result.data, 'base64'));
      report.screenshots.push(file);
      return file;
    };

    const snapshot = async (label) =>
      cdp.evaluate(`({
        label: ${JSON.stringify(label)},
        title: document.title,
        banner: (document.querySelector('.banners')?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 400),
        overlay: (document.querySelector('[data-scene-overlay]')?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 400),
        lensMode: document.querySelector('[data-scene-stage]')?.getAttribute('data-lens-mode'),
        restartButtons: [...document.querySelectorAll('button')].filter((btn) => (btn.innerText || '').trim() === '重新开始本轮').length,
        previewBanner: Boolean([...document.querySelectorAll('.banner.preview')].length),
        choiceGrid: Boolean(document.querySelector('[data-testid="listening-choice-grid"]')),
        recorder: Boolean(document.querySelector('[data-testid="recorder-panel"]')),
        stepStates: Object.fromEntries([...document.querySelectorAll('[data-testid^="step-tab-"]')].map((el) => [el.getAttribute('data-testid'), el.getAttribute('data-step-state')])),
      })`);

    const scrollIntoViewIfNeeded = async (selector) => {
      await cdp.evaluate(
        `(function (selector) {
          const el = document.querySelector(selector);
          if (!el) return false;
          el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
        })(${JSON.stringify(selector)})`,
      );
      await delay(200);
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
      if (!info.visible) {
        record.error = 'not visible';
      }
      if (!info.hitOk) {
        record.error = record.error ? `${record.error}; covered by ${info.coveredBy}` : `covered by ${info.coveredBy}`;
      }
      if (info.disabled) {
        record.note = `disabled: ${info.disabledReason ?? '(no title)'}`;
      } else if (info.hitOk && info.visible) {
        await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.x, y: info.y, button: 'left', clickCount: 1 });
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.x, y: info.y, button: 'left', clickCount: 1 });
        await delay(350);
        record.clicked = true;
      }
      report.steps.push(record);
      if (record.error) {
        report.failed.push(record);
      }
      return record;
    };

    const forbiddenTerms = [
      '重新检查素材',
      '开发预览',
      '预览自由回顾界面',
      '开发预览听辨界面',
      '可预览',
      '演示示例，非正式课程定稿',
      '评测接入',
      '正式记录',
      '验收',
    ];

    const collectCopy = () =>
      cdp.evaluate(`(() => {
        const text = (document.body?.innerText || '').replace(/\s+/g, ' ').trim();
        const forbidden = ${JSON.stringify(forbiddenTerms)}.filter((term) => text.includes(term));
        const buttonText = (selector) => {
          const el = document.querySelector(selector);
          return el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : null;
        };
        const minis = [...document.querySelectorAll('.step-tab .mini')].map((el) => (el.innerText || '').trim());
        return {
          forbidden,
          minis,
          retry: buttonText('[data-testid="recheck-listening-materials"]'),
          previewListening: buttonText('[data-testid="preview-listening"]'),
          startExperience: buttonText('[data-testid="start-experience-next"]'),
          experienceNext: buttonText('[data-testid="experience-next"]'),
          previewFreeReview: buttonText('[data-testid="preview-free-review"]'),
          startRound: buttonText('[data-testid="start-listening-round"]'),
          heading: (document.querySelector('h2')?.innerText || '').trim(),
          lede: (document.querySelector('.lede')?.innerText || '').replace(/\s+/g, ' ').trim(),
          banner: (document.querySelector('.banners')?.innerText || '').replace(/\s+/g, ' ').trim(),
          overlayBanner: ([...document.querySelectorAll('[data-scene-overlay] .banner')].map((el) => el.innerText).join(' | ')),
        };
      })()`);

    const expectCleanCopy = async (label, extras = {}) => {
      const copy = await collectCopy();
      const record = { label, copy };
      if (copy.forbidden.length) {
        record.error = `learner-facing jargon still visible: ${copy.forbidden.join(', ')}`;
        report.failed.push(record);
      }
      for (const [key, expected] of Object.entries(extras)) {
        if (copy[key] !== expected) {
          record.error = `${record.error ? record.error + '; ' : ''}${key} expected ${JSON.stringify(expected)}, got ${JSON.stringify(copy[key])}`;
          if (!report.failed.includes(record)) report.failed.push(record);
        }
      }
      report.steps.push(record);
      return record;
    };

    const expectOldRoundRestartGone = async (label) => {
      const count = await cdp.evaluate(
        `[...document.querySelectorAll('button')].filter((btn) => (btn.innerText || '').trim() === '重新开始本轮').length`,
      );
      const record = { label, restartButtons: count };
      if (count !== 0) {
        record.error = `expected the old「重新开始本轮」label to be gone, found ${count}`;
        report.failed.push(record);
      }
      report.steps.push(record);
      return record;
    };

    await screenshot('01-initial-1280x800');
    report.steps.push({ label: 'initial', snapshot: await snapshot('initial') });

    await click('[data-testid="confirm-meet-group"]', '开始逐音学习');
    await screenshot('02-after-start-sound');

    const catalog = JSON.parse(await readFile(path.join(ROOT, 'src/data/frontVowelsCatalog.json'), 'utf8'));
    const progress = () => cdp.evaluate("JSON.parse(localStorage.getItem('palace-english.progress.v1'))");
    for (const lesson of catalog.lessons) {
      const before = await snapshot(lesson.symbol);
      if (before.lensMode !== 'locked-follow') throw new Error('Lens unlocked during ' + lesson.symbol);
      const src = catalog.assets[lesson.video_asset_id].path;
      const diagram = catalog.assets[lesson.diagram_asset_id].path;
      await waitForCheck(() => cdp.evaluate(`[...document.querySelectorAll('video')].some(el =>
        el.currentSrc.endsWith(${JSON.stringify(src)}) && !el.error && el.readyState >= 1 && el.duration > 0)`),
        'Missing video metadata for ' + lesson.symbol);
      await click('.video-frame button', '播放 ' + lesson.symbol + ' 真人示范');
      await waitForCheck(() => cdp.evaluate("document.querySelector('video')?.currentTime > 0.05"),
        'The demonstration did not play for ' + lesson.symbol);
      await cdp.evaluate("document.querySelector('video').pause()");
      const diagramReady = await cdp.evaluate(`[...document.images].some(el =>
        el.currentSrc.endsWith(${JSON.stringify(diagram)}) && el.complete && el.naturalWidth > 0)`);
      if (!diagramReady) throw new Error('Missing tongue diagram for ' + lesson.symbol);
      await click('[data-testid="confirm-sound"]', '确认学过 ' + lesson.symbol);
    }
    await screenshot('03-group-review');
    const groupReview = await snapshot('after-four-sounds');
    if (groupReview.lensMode !== 'locked-follow') throw new Error('Confirming four symbols unlocked the stage lens');
    await click('[data-testid="confirm-group-review"]', '我已回顾完成本组');
    await screenshot('04-listening-ready');
    await expectOldRoundRestartGone('formal listening old round-restart label gone');
    await expectCleanCopy('formal listening copy', { startRound: '开始听一听' });

    // Drive the round with real audio. Resolve the published answer by the
    // audio filename and offered choices, independently of their display order.
    const playRound = async (pool, pass) => {
      await click('[data-testid="start-listening-round"]', '开始听辨 ' + pool);
      for (let index = 0; index < 5; index++) {
        const selector = '[data-testid="listening-choice-grid"] button';
        const state = await cdp.evaluate(`({
          src: document.querySelector('audio[aria-label="本题真人录音"]')?.getAttribute('src') ?? '',
          options: [...document.querySelectorAll('${selector}')].map(button => button.textContent.trim()),
          allLocked: [...document.querySelectorAll('${selector}')].every(button => button.disabled)
        })`);
        const item = catalog.listening_items.find(entry => entry.stage === pool &&
          state.src.endsWith(catalog.assets[entry.audio_asset_id].path) &&
          entry.options.length === state.options.length && entry.options.every(option => state.options.includes(option)));
        if (!item || !state.allLocked) {
          throw new Error('Unexpected ' + pool + ' question ' + (index + 1) + ': ' + JSON.stringify(state));
        }
        await click('[data-testid="replay-question"]', '听完整的真人示范');
        await waitForCheck(() => cdp.evaluate(`Boolean(document.querySelector('${selector}:not(:disabled)'))`),
          'Real audio playback did not unlock answers');
        const answerSelector = answer => '[data-testid="listening-choice-' + answer + '"]';
        const answer = pass ? item.answer : item.options.find(option => option !== item.answer);
        await click(answerSelector(answer), '作答第 ' + (index + 1) + ' 题');
        if (!pass && index === 0) await click(answerSelector(item.answer), '改对第一题，保留首次作答');
        await click(index === 4 ? '[data-testid="submit-listening-round"]' : '[data-testid="next-question"]',
          index === 4 ? '提交听辨轮' : '下一题');
      }
      const lastRound = (await progress()).listening.lastFormalRound;
      if (lastRound?.firstCorrectCount !== (pass ? 5 : 0) || lastRound.passed !== pass) {
        throw new Error('Incorrect first-answer score for ' + pool);
      }
      report.steps.push({ label: pool + ' completed using actual media', firstCorrectCount: lastRound.firstCorrectCount });
    };
    await playRound('practice', false);
    await expectOldRoundRestartGone('after failed formal listening');
    await click('[data-testid="back-to-group-review"]', '返回整组回顾');
    await delay(300);
    await screenshot('05-back-to-review');
    const reviewConfirm = await inspect('[data-testid="confirm-group-review"]');
    report.steps.push({ label: 'review confirm is disabled with explanation', inspect: reviewConfirm });
    if (!reviewConfirm.disabled) {
      report.failed.push({ label: 'group-review confirm should stay disabled in review mode', inspect: reviewConfirm });
    }
    await click('[data-testid="continue-learning"]', '从回顾回到正在学的听辨');
    await delay(300);

    const startExp = await inspect('[data-testid="start-experience-next"]');
    report.steps.push({ label: '下一步：录音跟读 hit-test', inspect: startExp });
    if (!startExp.found || !startExp.visible || !startExp.hitOk || startExp.text !== '下一步：录音跟读') {
      report.failed.push({ label: '下一步：录音跟读 should open practice after a failed formal round', inspect: startExp });
    }
    await click('[data-testid="start-experience-next"]', '下一步：录音跟读');
    await delay(500);
    await screenshot('06-experience-shadowing');
    const previewSnap = await snapshot('experience-shadowing');
    report.steps.push({ label: 'experience shadowing', snapshot: previewSnap });
    if (!previewSnap.previewBanner) {
      report.failed.push({ label: 'preview banner missing after opening experience' });
    }
    if (!previewSnap.recorder) {
      report.failed.push({ label: 'recorder missing after 下一步：录音跟读' });
    }
    const previewCopy = await collectCopy();
    report.steps.push({ label: 'experience shadowing copy', copy: previewCopy });
    if (previewCopy.experienceNext !== '下一步：简单表达') {
      report.failed.push({ label: 'shadowing experience should offer 下一步：简单表达', copy: previewCopy });
    }
    const practiceDisclosure = await cdp.evaluate(
      "document.querySelector('.banner.preview')?.innerText + ' ' + document.querySelector('.overlay-footer-note')?.innerText",
    );
    if (!/不计成绩|不会写入正式成绩/.test(practiceDisclosure)) {
      report.failed.push({ label: 'preview must tell the learner this practice is unscored', practiceDisclosure });
    }
    if (previewCopy.minis.includes('开发预览') || previewCopy.minis.includes('可预览')) {
      report.failed.push({ label: 'progress mini label still uses old preview wording', copy: previewCopy });
    }
    await expectCleanCopy('experience shadowing jargon scan');
    await expectOldRoundRestartGone('experience shadowing old round-restart label gone');

    await click('[data-testid="toggle-overlay"]', '收起说明');
    await delay(200);
    const collapsedToggle = await inspect('[data-testid="toggle-overlay"]');
    report.steps.push({ label: '收起后仍可展开说明', inspect: collapsedToggle });
    if (!collapsedToggle.found || !collapsedToggle.visible || !collapsedToggle.hitOk) {
      report.failed.push({ label: '收起说明后无法再展开', inspect: collapsedToggle });
    }
    await screenshot('07-overlay-collapsed');
    await click('[data-testid="toggle-overlay"]', '展开说明和操作');
    await delay(200);
    const expandedNext = await inspect('[data-testid="experience-next"]');
    report.steps.push({ label: '展开后下一步可点', inspect: expandedNext });
    if (!expandedNext.found || !expandedNext.visible || !expandedNext.hitOk) {
      report.failed.push({ label: '展开说明后下一步不可点', inspect: expandedNext });
    }

    await click('[data-testid="step-tab-meet-group"]', '回看认识本组');
    await delay(300);
    await screenshot('08-review-meet-group');
    const meetReview = await snapshot('review-meet-group');
    report.steps.push({ label: 'review meet-group', snapshot: meetReview });

    await click('[data-testid="step-tab-shadowing"]', '预览录音跟读');
    await delay(400);
    await screenshot('09-preview-shadowing');
    const shadowing = await snapshot('preview-shadowing');
    report.steps.push({ label: 'preview shadowing', snapshot: shadowing });
    if (!shadowing.previewBanner) {
      report.failed.push({ label: 'preview banner missing on shadowing' });
    }
    if (!shadowing.recorder) {
      report.failed.push({ label: 'recorder missing on shadowing preview' });
    }
    const startRec = await inspect('[data-testid="start-recording"]');
    report.steps.push({ label: 'shadowing start-recording', inspect: startRec });
    if (!startRec.found || startRec.disabled) {
      report.failed.push({ label: 'start recording should be available in preview', inspect: startRec });
    }
    const submitShadow = await inspect('[data-testid="submit-assessment"]');
    report.steps.push({ label: 'shadowing submit disabled in preview', inspect: submitShadow });
    if (submitShadow.found && !submitShadow.disabled) {
      report.failed.push({ label: 'preview must not enable formal assessment submit' });
    }

    await click('[data-testid="step-tab-expression"]', '预览简单表达');
    await delay(400);
    await screenshot('10-preview-expression');
    const expression = await snapshot('preview-expression');
    report.steps.push({ label: 'preview expression', snapshot: expression });
    if (!expression.recorder) {
      report.failed.push({ label: 'recorder missing on expression preview' });
    }

    for (const pair of catalog.qa_pairs) {
      const version = pair.selected_variant ?? pair.demo_variant;
      const id = 'expr-' + pair.id.replace('qa_', '') + '-' + version;
      await click('[data-testid="expression-item-' + id + '"]', '打开问答 ' + pair.id);
      const pairState = await cdp.evaluate(`({
        selected: document.querySelector('button[data-testid^="expression-item-"].active')?.dataset.testid,
        open: document.querySelector('.item-card details')?.open,
        prompt: document.querySelector('.item-card [lang="en"]')?.textContent
      })`);
      if (pairState.selected !== 'expression-item-' + id || pairState.open !== false) {
        throw new Error('Question selection or collapsed answer failed: ' + JSON.stringify(pairState));
      }
      for (const role of ['question', 'answer']) {
        if (role === 'answer') await click('.item-card details summary', '按需展开参考答案');
        const filename = catalog.assets[pair[version][role].audio_asset_id].path;
        const audioSelector = '.item-card audio[src$="' + filename + '"]';
        await click(audioSelector + ' + button', '播放 ' + pair.id + ' ' + role);
        await waitForCheck(() => cdp.evaluate(`document.querySelector(${JSON.stringify(audioSelector)})?.currentTime > 0.02`),
          'Incorrect or unplayable ' + pair.id + ' ' + role);
        await cdp.evaluate(`document.querySelector(${JSON.stringify(audioSelector)}).pause()`);
      }
    }

    await click('[data-testid="preview-free-review"]', '看看回顾怎么玩');
    await delay(300);
    await screenshot('11-preview-free-review');
    const freeCopy = await collectCopy();
    report.steps.push({ label: 'free review preview copy', copy: freeCopy });
    if (freeCopy.heading !== '体验完成' && freeCopy.heading !== '看看回顾怎么玩' && !`${freeCopy.heading} ${freeCopy.lede} ${freeCopy.banner}`.includes('还没正式学完') && !`${freeCopy.banner}`.includes('这不是正式过关')) {
      report.failed.push({ label: 'free-review preview should not look like an unlocked review', copy: freeCopy });
    }
    if (`${freeCopy.heading} ${freeCopy.banner}`.includes('已通关')) {
      report.failed.push({ label: 'experience end must not say 已通关', copy: freeCopy });
    }
    if (freeCopy.previewFreeReview && freeCopy.previewFreeReview !== '看看回顾怎么玩') {
      report.failed.push({ label: 'free-review button should stay 看看回顾怎么玩 until expression is completed', copy: freeCopy });
    }
    await expectCleanCopy('free review preview jargon scan');

    await click('[data-testid="continue-learning"]', '回到正在学的地方');
    await delay(400);
    const backFormal = await snapshot('back-to-formal-listening');
    report.steps.push({ label: 'continue back to formal listening', snapshot: backFormal });
    if (backFormal.choiceGrid) {
      report.failed.push({ label: 'returning to formal listening should not keep a preview round that could be scored' });
    }

    // locked step explanation: click shadowing from formal listening
    const lockedTab = await inspect('[data-testid="step-tab-shadowing"]');
    report.steps.push({ label: 'locked shadowing tab still clickable', inspect: lockedTab });
    if (lockedTab.disabled) {
      report.failed.push({ label: 'locked step tab should stay clickable for preview' });
    }

    // short / zoomed viewport
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 700,
      deviceScaleFactor: 1.25,
      mobile: false,
    });
    await delay(400);
    await screenshot('12-short-zoomed-1280x700');
    const shortInspects = {};
    for (const selector of [
      '[data-testid="start-listening-round"]',
      '[data-testid="toggle-overlay"]',
      '[data-testid="start-experience-next"]',
      '[data-testid="step-tab-listening"]',
      '[data-testid="preview-free-review"]',
    ]) {
      shortInspects[selector] = await inspect(selector);
      if (shortInspects[selector].found && shortInspects[selector].visible && !shortInspects[selector].hitOk) {
        report.failed.push({ label: `short viewport covered: ${selector}`, inspect: shortInspects[selector] });
      }
    }
    report.steps.push({ label: 'short zoomed viewport hit-tests', inspects: shortInspects });
    await expectOldRoundRestartGone('short viewport restart uniqueness');

    await playRound('retest', true);
    const passed = await progress();
    if (passed.currentStep !== 'shadowing' || !passed.listening.passed) {
      throw new Error('A successful retest did not unlock formal shadowing');
    }
    await screenshot('13-formal-shadowing-after-passed-retest');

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
      `# Click path report ${STAMP}`,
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
    try {
      ws?.close();
    } catch {
      // ignore
    }
    await browser?.close();
    console.log(JSON.stringify({ out: OUT, failed: report.failed.length, screenshots: report.screenshots.length }, null, 2));
    if (report.failed.length) {
      process.exitCode = 1;
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
