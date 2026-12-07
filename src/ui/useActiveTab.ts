import { useEffect, useState } from 'react';
import { browser } from '#imports';
import { onEvent, sendRequest } from '@/shared/messaging';
import { toTabContext } from '@/shared/tab';
import type { TabContext } from '@/shared/types';

/** `?tab=<id>` pins the page to one tab: used when the panel is opened as a regular tab (screenshots, debugging). */
function pinnedTabId(): number | null {
  const raw = new URLSearchParams(location.search).get('tab');
  const id = raw === null ? NaN : Number(raw);
  return Number.isInteger(id) ? id : null;
}

/** The active tab of the current window; updated on tab switches and navigation. */
export function useActiveTab() {
  const [tab, setTab] = useState<TabContext | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let disposed = false;
    const pinned = pinnedTabId();

    if (pinned !== null) {
      const read = () => browser.tabs.get(pinned).then(
        (info) => { if (!disposed) { setTab(toTabContext(info)); setLoading(false); } },
        () => { if (!disposed) { setTab(null); setLoading(false); } },
      );
      void read();
      const onUpdated = (id: number) => { if (id === pinned) void read(); };
      browser.tabs.onUpdated.addListener(onUpdated);
      return () => { disposed = true; browser.tabs.onUpdated.removeListener(onUpdated); };
    }

    let windowId: number | undefined;
    (async () => {
      const win = await browser.windows.getCurrent();
      windowId = win.id;
      const ctx = await sendRequest('tab:getActive', { windowId });
      if (!disposed) {
        setTab(ctx);
        setLoading(false);
      }
    })().catch(() => !disposed && setLoading(false));

    const off = onEvent('tab:changed', (e) => {
      if (windowId === undefined || e.windowId === windowId) setTab(e.context);
    });
    return () => {
      disposed = true;
      off();
    };
  }, []);

  return { tab, loading };
}
