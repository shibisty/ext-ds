import { browser } from '#imports';
import { sendToTab } from '@/shared/messaging';
import { formsItem, getForms } from '@/shared/storage';
import type { FormsState } from '@/shared/types';
import { initI18n, t } from '@/shared/i18n';

const QUICK_INSERT = ['random.firstName', 'random.lastName', 'random.email', 'random.phone', 'random.uuid', 'today'];
const PAGE_CTX = ['page', 'editable'] as const;

export async function saveForms(state: FormsState) {
  await formsItem.setValue(state);
  await rebuildMenus();
  return true as const;
}

/** The context menu depends on profiles and variables, so it is rebuilt on every save (and on a language change). */
let menuQueue: Promise<void> = Promise.resolve();
/** Rebuilds are serialized: two overlapping ones would create items with duplicate ids. */
export function rebuildMenus(): Promise<void> {
  const run = menuQueue.then(buildMenus);
  menuQueue = run.catch(() => {});
  return run;
}

async function buildMenus() {
  const cm = browser.contextMenus;
  await initI18n();
  await cm.removeAll();
  const state = await getForms();
  const active = state.profiles.find((p) => p.id === state.activeProfileId) ?? state.profiles[0];

  cm.create({ id: 'ds-fill', title: t('Dev Studio: fill forms'), contexts: [...PAGE_CTX] });
  if (state.profiles.length > 1) {
    cm.create({ id: 'ds-profiles', title: t('Dev Studio: fill with profile'), contexts: [...PAGE_CTX] });
    for (const p of state.profiles) {
      cm.create({ id: `ds-profile:${p.id}`, parentId: 'ds-profiles', title: p.name + (p.id === active.id ? ' ✓' : ''), contexts: [...PAGE_CTX] });
    }
  }

  cm.create({ id: 'ds-insert', title: t('Dev Studio: insert value'), contexts: ['editable'] });
  const exprs = [...new Set([...active.variables.map((v) => v.name.trim()).filter(Boolean), ...QUICK_INSERT])].slice(0, 25);
  for (const e of exprs) {
    cm.create({ id: `ds-ins:${encodeURIComponent(e)}`, parentId: 'ds-insert', title: `{{${e}}}`, contexts: ['editable'] });
  }
}

export function fillTab(tabId: number, extra: { profileId?: string } = {}) {
  return sendToTab(tabId, 'forms:fill', { notify: true, ...extra }).catch(() => {});
}

export async function fillActiveTab() {
  const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab?.id !== undefined && /^https?:/.test(tab.url ?? '')) await fillTab(tab.id);
}

export async function onMenuClick(menuItemId: string | number, tabId?: number) {
  if (tabId === undefined) return;
  const id = String(menuItemId);
  if (id === 'ds-fill') await fillTab(tabId);
  else if (id.startsWith('ds-profile:')) await fillTab(tabId, { profileId: id.slice('ds-profile:'.length) });
  else if (id.startsWith('ds-ins:')) {
    await sendToTab(tabId, 'forms:insert', { template: `{{${decodeURIComponent(id.slice('ds-ins:'.length))}}}` }).catch(() => {});
  }
}
