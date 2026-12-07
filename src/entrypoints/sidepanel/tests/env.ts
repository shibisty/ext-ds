import { browser } from '#imports';
import { sendRequest, sendToTab } from '@/shared/messaging';
import type { RunEnv } from '@/shared/testRunner';
import type { TabContext } from '@/shared/types';
import { t } from '@/shared/i18n';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function withTimeout<T>(p: Promise<T>, ms: number, msg: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(msg)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/**
 * Environment for runScenario: drives the tab through the tabs API and talks to the content script.
 * The run lives in the side panel on purpose: a service worker falls asleep after 30 s of idling, the side panel does not.
 */
export function createRunEnv(tab: TabContext, abort: { aborted: boolean }): RunEnv & { dispose(): void } {
  const tabId = tab.tabId;
  let navFlag = false;
  const waiters: Array<(info: any) => void> = [];

  const onUpdated = (id: number, info: any) => {
    if (id !== tabId) return;
    if (info.status === 'loading' || info.url) navFlag = true;
    waiters.slice().forEach((w) => w(info));
  };
  browser.tabs.onUpdated.addListener(onUpdated);

  /** Waits until the tab starts loading (or the timeout passes, e.g. on a #hash-only navigation). */
  const waitLoadingStart = (ms: number) => new Promise<void>((resolve) => {
    const done = () => { clearTimeout(t); waiters.splice(waiters.indexOf(w), 1); resolve(); };
    const w = (info: any) => { if (info.status === 'loading') done(); };
    const t = setTimeout(done, ms);
    waiters.push(w);
  });

  async function waitComplete(timeout = 30_000) {
    const end = Date.now() + timeout;
    for (;;) {
      const info = await browser.tabs.get(tabId);
      if (info.status === 'complete') return;
      if (Date.now() > end) throw new Error(t('The page did not load within 30 seconds'));
      await sleep(100);
    }
  }

  async function waitContent(timeout = 10_000) {
    const end = Date.now() + timeout;
    for (;;) {
      try { await sendToTab(tabId, 'content:ping'); return; }
      catch {
        if (Date.now() > end) throw new Error(t('The content script does not respond: the page is not accessible to the extension or did not load'));
        await sleep(150);
      }
    }
  }

  const waitPageReady = async () => { await sleep(50); await waitComplete(); await waitContent(); };

  return {
    now: () => Date.now(),
    sleep,
    aborted: () => abort.aborted,

    async goto(url) {
      navFlag = false;
      const started = waitLoadingStart(3000);
      await browser.tabs.update(tabId, { url });
      await started;
      await waitPageReady();
      navFlag = false;
    },

    async nav(action) {
      navFlag = false;
      const started = waitLoadingStart(3000);
      const tabs = browser.tabs as any;
      if (action === 'reload') await browser.tabs.reload(tabId);
      else if (action === 'back') await tabs.goBack(tabId);
      else await tabs.goForward(tabId);
      await started;
      await waitPageReady();
      navFlag = false;
    },

    async exec(step, timeout) {
      await waitContent();
      return withTimeout(sendToTab(tabId, 'tests:run', { step, timeout }), timeout + 10_000, t('The step did not finish (the page did not answer)'));
    },

    waitPageReady,
    navigationStarted: () => { const f = navFlag; navFlag = false; return f; },
    requests: () => sendRequest('requests:list', { tabId }),

    async screenshot() {
      try { return await browser.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 60 }); } catch { return null; }
    },

    dispose() { browser.tabs.onUpdated.removeListener(onUpdated); },
  };
}
