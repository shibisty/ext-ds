import { browser } from '#imports';
import { broadcast, listenRequests, type BackgroundRequests } from '@/shared/messaging';
import { toTabContext } from '@/shared/tab';
import { clearRequests, getRequest, listRequests, registerRequestLog } from '@/bg/requestLog';
import { headerStore } from '@/bg/headerRules';
import { redirectStore } from '@/bg/redirectRules';
import { addRecordedStep, cancelRecording, getDraft, isRecordingTab, onTabClosed, startRecording, stopRecording } from '@/bg/tests';
import { autoStartServer, clearServerCalls, getServerCalls, getStatus, startServer, stopServer } from '@/bg/mockHost';
import { fillActiveTab, onMenuClick, rebuildMenus, saveForms } from '@/bg/forms';
import { getForms, onboardingItem } from '@/shared/storage';
import { initI18n } from '@/shared/i18n';
import { addColor, clearColors, listColors, pickOnPage, removeColor } from '@/bg/colors';

const stores = [headerStore, redirectStore];
const ignore = () => {};

/**
 * The background keeps no important state in memory: Chrome may unload the service worker.
 * webRequest/tabs listeners are registered synchronously, otherwise events would not wake the worker.
 */
export default defineBackground(() => {
  registerRequestLog();
  // Context menu titles are translated, so the menu is rebuilt when the language changes.
  const i18nReady = initI18n(() => { rebuildMenus().catch(ignore); });

  listenRequests<BackgroundRequests>({
    'tab:getActive': async (payload) => {
      const query = payload?.windowId !== undefined
        ? { active: true, windowId: payload.windowId }
        : { active: true, lastFocusedWindow: true };
      const [tab] = await browser.tabs.query(query);
      return tab ? toTabContext(tab) : null;
    },

    'requests:list': ({ tabId }) => listRequests(tabId),
    'requests:get': ({ tabId, id }) => getRequest(tabId, id),
    'requests:clear': async ({ tabId }) => { await clearRequests(tabId); return true as const; },

    'headers:get': () => headerStore.get(),
    'headers:save': ({ state }) => headerStore.save(state),
    'redirects:get': () => redirectStore.get(),
    'redirects:save': ({ state }) => redirectStore.save(state),

    'colors:list': () => listColors(),
    'colors:add': ({ hex }) => addColor(hex),
    'colors:remove': ({ hex }) => removeColor(hex),
    'colors:clear': () => clearColors(),
    'colors:pickOnPage': (p) => pickOnPage(p?.tabId),

    'forms:get': () => getForms(),
    'forms:save': ({ state }) => saveForms(state),

    'server:status': () => getStatus(),
    'server:start': () => startServer(),
    'server:stop': () => stopServer(),
    'server:calls': () => getServerCalls(),
    'server:clearCalls': () => clearServerCalls(),

    'tests:record:start': ({ tabId, name }) => startRecording(tabId, name),
    'tests:record:stop': () => stopRecording(),
    'tests:record:cancel': () => cancelRecording(),
    'tests:record:state': async (_p, sender) => ({ recording: await isRecordingTab(sender?.tab?.id) }),
    'tests:draft:get': () => getDraft(),
    'tests:step': ({ step }, sender) => addRecordedStep(step, sender?.tab?.id),
  }, i18nReady);

  // Keyboard shortcuts (Alt+Shift+C / Alt+Shift+F by default, changed in the browser settings).
  browser.commands.onCommand.addListener((cmd) => {
    if (cmd === 'pick-color') pickOnPage().catch(ignore);
    if (cmd === 'fill-forms') fillActiveTab().catch(ignore);
  });

  browser.contextMenus.onClicked.addListener((info, tab) => { onMenuClick(info.menuItemId, tab?.id).catch(ignore); });

  const notify = (tab: Parameters<typeof toTabContext>[0]) => {
    const context = toTabContext(tab);
    if (context) broadcast('tab:changed', { windowId: context.windowId, context });
  };

  browser.tabs.onActivated.addListener(({ tabId }) => {
    browser.tabs.get(tabId).then(notify, ignore); // the tab may already be closed
  });

  browser.tabs.onUpdated.addListener((_id, info, tab) => {
    if (tab.active && (info.url || info.title || info.status === 'complete')) notify(tab);
  });

  browser.tabs.onRemoved.addListener((tabId) => {
    for (const s of stores) s.purgeTabRules(tabId).catch(ignore);
    onTabClosed(tabId).catch(ignore);
  });

  browser.runtime.onInstalled.addListener((details) => {
    for (const s of stores) s.sync().catch(ignore);
    rebuildMenus().catch(ignore);
    // First installation only: show the welcome page (language + accessibility) and arm the side panel tour.
    if (details.reason === 'install') {
      onboardingItem.setValue({ welcomed: false, tour: 'pending' })
        .then(() => browser.tabs.create({ url: browser.runtime.getURL('/options.html?welcome=1' as any) }))
        .catch(ignore);
    }
  });
  browser.runtime.onStartup.addListener(async () => {
    // Session rules are empty after a browser restart, and tab ids of the previous session are invalid.
    for (const s of stores) {
      await s.purgeTabRules().catch(ignore);
      await s.sync().catch(ignore);
    }
    await rebuildMenus().catch(ignore);
    await autoStartServer().catch(ignore);
  });
});
