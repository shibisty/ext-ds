import { browser, storage } from '#imports';
import { parseColor, toHex } from '@/shared/color';
import { broadcast, sendToTab } from '@/shared/messaging';
import type { ColorEntry } from '@/shared/types';
import { t } from '@/shared/i18n';

const MAX = 60;
const historyItem = storage.defineItem<ColorEntry[]>('local:colorHistory', { fallback: [] });

export const listColors = () => historyItem.getValue();

async function save(list: ColorEntry[]) {
  await historyItem.setValue(list);
  broadcast('colors:changed', { count: list.length });
  return list;
}

export async function addColor(input: string): Promise<ColorEntry[]> {
  const c = parseColor(input);
  if (!c) throw new Error(t('Could not parse the color: {input}', { input }));
  const hex = toHex(c, false);
  const list = (await historyItem.getValue()).filter((e) => e.hex !== hex);
  list.unshift({ hex, ts: Date.now() });
  return save(list.slice(0, MAX));
}

export async function removeColor(hex: string) {
  return save((await historyItem.getValue()).filter((e) => e.hex !== hex.toLowerCase()));
}

export async function clearColors() {
  await save([]);
  return true as const;
}

/**
 * Eyedropper over a screenshot: capture the visible part of the tab and ask the content script to show a magnifier over it.
 * Works wherever a screenshot can be taken and needs no EyeDropper API (Firefox has none).
 */
export async function pickOnPage(tabId?: number): Promise<{ ok: boolean; error?: string }> {
  try {
    const tab = tabId !== undefined
      ? await browser.tabs.get(tabId)
      : (await browser.tabs.query({ active: true, lastFocusedWindow: true }))[0];
    if (!tab?.id || !/^https?:/.test(tab.url ?? '')) return { ok: false, error: t('The eyedropper is not available on this page') };
    if (!tab.active) return { ok: false, error: t('The tab must be active') };

    const dataUrl = await browser.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    await sendToTab(tab.id, 'color:pick', { dataUrl });
    return { ok: true };
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    return {
      ok: false,
      error: /host|permission|activeTab/i.test(msg)
        ? t('No access to the page: allow access to sites (Storage tab) and try again')
        : /Receiving end|Could not establish/i.test(msg)
          ? t('The page does not respond: reload it (the extension was installed after the page was opened)')
          : msg,
    };
  }
}
