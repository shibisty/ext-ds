import { browser, storage } from '#imports';
import { broadcast, sendToTab } from '@/shared/messaging';
import { testsItem } from '@/shared/storage';
import { mergeRecordedStep, newStep } from '@/shared/testModel';
import type { TestDraft, TestScenario, TestStep } from '@/shared/types';
import { getLang, t } from '@/shared/i18n';

/**
 * A recording in progress is kept in storage.session: the service worker may be unloaded mid-recording
 * while pages (after a navigation) keep sending steps.
 */
const draftItem = storage.defineItem<TestDraft | null>('session:testDraft', { fallback: null });
let cache: TestDraft | null | undefined;

async function load(): Promise<TestDraft | null> {
  if (cache === undefined) cache = await draftItem.getValue();
  return cache;
}
async function save(d: TestDraft | null) {
  cache = d;
  await draftItem.setValue(d);
}

async function setBadge(tabId: number, on: boolean) {
  try {
    await browser.action.setBadgeText({ text: on ? 'REC' : '', tabId });
    if (on) await browser.action.setBadgeBackgroundColor({ color: '#dc2626', tabId });
  } catch { /* the tab is already gone */ }
}

export const getDraft = () => load();

export async function startRecording(tabId: number, name?: string): Promise<TestDraft> {
  const existing = await load();
  if (existing) {
    const alive = await browser.tabs.get(existing.tabId).then(() => true, () => false);
    if (alive) throw new Error(t('A recording is already in progress: finish it first'));
  }
  const tab = await browser.tabs.get(tabId);
  if (!/^https?:/.test(tab.url ?? '')) throw new Error(t('Recording is available on http(s) pages only'));
  const draft: TestDraft = {
    tabId,
    name: name?.trim() || `${t('Test')} ${new Date().toLocaleString(getLang())}`,
    startUrl: tab.url!,
    startedAt: Date.now(),
    viewport: tab.width && tab.height ? { width: tab.width, height: tab.height } : undefined,
    steps: [newStep({ type: 'goto', url: tab.url! })],
  };
  await save(draft);
  await sendToTab(tabId, 'tests:rec', { on: true }).catch(() => {}); // the page may have been opened before the extension was installed
  await setBadge(tabId, true);
  broadcast('tests:draft', { steps: draft.steps.length });
  return draft;
}

/** A step from the recorder (fromTabId is the sender tab) or one added by hand (no fromTabId). */
export async function addRecordedStep(step: TestStep, fromTabId?: number): Promise<boolean> {
  const d = await load();
  if (!d || (fromTabId !== undefined && fromTabId !== d.tabId)) return false;
  const next = { ...d, steps: mergeRecordedStep(d.steps, step) };
  await save(next);
  broadcast('tests:draft', { steps: next.steps.length });
  return true;
}

async function finish(): Promise<TestDraft | null> {
  const d = await load();
  if (!d) return null;
  await save(null);
  await sendToTab(d.tabId, 'tests:rec', { on: false }).catch(() => {});
  await setBadge(d.tabId, false);
  broadcast('tests:draft', { steps: 0 });
  return d;
}

export async function stopRecording(): Promise<TestScenario | null> {
  const d = await finish();
  if (!d) return null;
  const scenario: TestScenario = { id: crypto.randomUUID(), name: d.name, startUrl: d.startUrl, createdAt: Date.now(), viewport: d.viewport, steps: d.steps };
  await testsItem.setValue([...(await testsItem.getValue()), scenario]);
  return scenario;
}

export async function cancelRecording() {
  await finish();
  return true as const;
}

export async function isRecordingTab(tabId: number | undefined): Promise<boolean> {
  const d = await load();
  return !!d && tabId !== undefined && d.tabId === tabId;
}

/** The tab was closed while recording: save what has been recorded so far. */
export async function onTabClosed(tabId: number) {
  if ((await load())?.tabId === tabId) await stopRecording();
}
