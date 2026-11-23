import { spawn } from 'node:child_process';
import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// Chrome writes the operating system's chosen port into this run's private
// directory. Connecting through that file keeps parallel runs independent.
export async function isolatedBrowser(profile, height) {
  await mkdir(profile, { recursive: true });
  const chrome = spawn(CHROME, [
    '--headless=new', '--mute-audio', '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0',
    '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--disable-sync', '--disable-background-networking', '--disable-popup-blocking',
    '--disable-features=Translate,MediaRouter',
    `--window-size=1280,${height}`, `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: 'ignore' });
  let launchError;
  chrome.once('error', (error) => { launchError = error; });
  const closed = new Promise(resolve => chrome.once('close', resolve));

  async function close() {
    if (chrome.exitCode === null && chrome.signalCode === null) chrome.kill('SIGTERM');
    await Promise.race([closed, delay(1500)]);
    if (chrome.exitCode === null && chrome.signalCode === null && chrome.pid) {
      chrome.kill('SIGKILL');
      await closed;
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }

  try {
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      if (launchError) throw launchError;
      if (chrome.exitCode !== null || chrome.signalCode !== null) throw new Error('Isolated Chrome stopped before startup');
      const info = await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8').catch(error => {
        if (error.code !== 'ENOENT') throw error;
        return '';
      });
      const port = Number(info.split('\n')[0]);
      if (port > 0) {
        const response = await fetch(`http://127.0.0.1:${port}/json/list`);
        const tabs = await response.json();
        const page = tabs.find(tab => tab.type === 'page' && tab.url === 'about:blank');
        if (page?.webSocketDebuggerUrl) return { debuggerUrl: page.webSocketDebuggerUrl, close };
      }
      await delay(100);
    }
    throw new Error('Timed out waiting for the isolated browser');
  } catch (error) {
    await close();
    throw error;
  }
}

export async function waitForCheck(check, message, timeout = 7000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await check()) return;
    await delay(80);
  }
  throw new Error(message);
}
