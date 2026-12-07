import type { TabContext } from './types';

interface TabLike {
  id?: number;
  windowId?: number;
  url?: string;
  title?: string;
}

/** Pure function: turns a browser.tabs.Tab into a TabContext. */
export function toTabContext(tab: TabLike): TabContext | null {
  if (tab.id === undefined || tab.windowId === undefined) return null;
  const url = tab.url ?? '';
  let origin: string | null = null;
  let hostname: string | null = null;
  let injectable = false;
  try {
    const u = new URL(url);
    injectable = u.protocol === 'http:' || u.protocol === 'https:';
    if (injectable) {
      origin = u.origin;
      hostname = u.hostname;
    }
  } catch {
    /* empty or invalid URL */
  }
  return { tabId: tab.id, windowId: tab.windowId, url, title: tab.title ?? '', origin, hostname, injectable };
}
