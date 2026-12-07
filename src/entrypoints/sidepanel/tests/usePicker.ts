import { useCallback, useEffect, useRef, useState } from 'react';
import { onEvent, sendToTab } from '@/shared/messaging';
import type { TabContext, TestTarget } from '@/shared/types';

export interface PickInfo { tag: string; text: string; value: string | null }
export type PickCallback = (target: TestTarget, info: PickInfo) => void;

/** Picking an element by a click on the page; the result arrives as the 'tests:picked' event. */
export function usePicker(tab: TabContext | null) {
  const cb = useRef<PickCallback | null>(null);
  const [active, setActive] = useState(false);

  useEffect(() => onEvent('tests:picked', (e) => {
    setActive(false);
    const fn = cb.current;
    cb.current = null;
    if (!e.cancelled && e.target && fn) fn(e.target, e.info ?? { tag: e.target.tag, text: '', value: null });
  }), []);

  const pick = useCallback(async (fn: PickCallback) => {
    if (!tab) return;
    cb.current = fn;
    setActive(true);
    try { await sendToTab(tab.tabId, 'tests:pick', { on: true }); } catch { setActive(false); cb.current = null; }
  }, [tab?.tabId]);

  const cancel = useCallback(async () => {
    cb.current = null;
    setActive(false);
    if (tab) await sendToTab(tab.tabId, 'tests:pick', { on: false }).catch(() => {});
  }, [tab?.tabId]);

  return { pick, active, cancel };
}
export type Picker = ReturnType<typeof usePicker>;
