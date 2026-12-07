import { useCallback, useEffect, useState } from 'react';
import { sendToTab } from '@/shared/messaging';
import { EMPTY_OVERRIDES } from '@/shared/styleOverrides';
import type { OverrideOp, OverridesState, TabContext } from '@/shared/types';

/** Overrides state of the tab + applying operations. `rev` grows after every edit: panels re-read their data by it. */
export function useStyleOps(tab: TabContext) {
  const [state, setState] = useState<OverridesState>(EMPTY_OVERRIDES);
  const [error, setError] = useState<string | null>(null);
  const [rev, setRev] = useState(0);

  useEffect(() => {
    let stale = false;
    sendToTab(tab.tabId, 'styles:overrides:get')
      .then((s) => { if (!stale) { setState(s); setError(null); } })
      .catch((e) => !stale && setError(e.message));
    return () => { stale = true; };
  }, [tab.tabId, tab.url]);

  const apply = useCallback(async (op: OverrideOp) => {
    try {
      setState(await sendToTab(tab.tabId, 'styles:overrides:op', { op }));
      setError(null);
    } catch (e: any) { setError(e.message); }
    setRev((r) => r + 1);
  }, [tab.tabId]);

  const highlight = useCallback((selector: string | null) => {
    sendToTab(tab.tabId, 'styles:highlight', { selector }).catch(() => {});
  }, [tab.tabId]);

  return { state, apply, rev, error, highlight };
}
export type StyleOps = ReturnType<typeof useStyleOps>;
