import { useCallback, useEffect, useRef, useState } from 'react';
import { onEvent, sendRequest, sendToTab } from '@/shared/messaging';
import { getMocks, mocksItem } from '@/shared/storage';
import type { MockCall, MockRule, MocksState, TabContext } from '@/shared/types';
import { useLoader } from '@/ui/hooks';
import { MockLog } from './MockLog';
import { MockRules } from './MockRules';
import { ServerPanel } from './ServerPanel';
import { t } from '@/shared/i18n';

export interface MockCtl {
  state: MocksState;
  update: (fn: (s: MocksState) => MocksState) => void;
  calls: MockCall[];
}

type Sub = 'rules' | 'log' | 'server';

export function MockSection({ tab }: { tab: TabContext | null }) {
  const [state, setState] = useState<MocksState | null>(null);
  const ref = useRef<MocksState | null>(null);
  const [sub, setSub] = useState<Sub>('rules');
  const [draft, setDraft] = useState<MockRule | null>(null);

  useEffect(() => {
    let alive = true;
    getMocks().then((s) => { if (alive) { ref.current = s; setState(s); } });
    const off = mocksItem.watch(async () => {
      const s = await getMocks();
      if (alive && JSON.stringify(s) !== JSON.stringify(ref.current)) { ref.current = s; setState(s); }
    });
    return () => { alive = false; off(); };
  }, []);

  const update = useCallback((fn: (s: MocksState) => MocksState) => {
    if (!ref.current) return;
    const next = fn(ref.current);
    ref.current = next;
    setState(next);
    mocksItem.setValue(next).catch(() => {}); // the content script and the server pick it up through watch
  }, []);

  // Log of page requests (the interceptor inside the page).
  const calls = useLoader(
    () => (tab?.injectable ? sendToTab(tab.tabId, 'mock:calls') : Promise.resolve([] as MockCall[])),
    [tab?.tabId, tab?.url],
  );
  useEffect(() => onEvent('mock:activity', () => calls.reload()), [tab?.tabId]);

  // The real server (mode B): its log and status live in the background.
  const server = useLoader(() => sendRequest('server:status'), []);
  const serverCalls = useLoader(() => sendRequest('server:calls'), []);
  useEffect(() => onEvent('server:changed', () => server.reload()), []);
  useEffect(() => onEvent('server:activity', () => serverCalls.reload()), []);

  if (!tab) return <div className="empty">{t('No active tab')}</div>;
  if (!state) return <div className="empty">{t('Loading…')}</div>;

  const pageOk = tab.injectable;
  const ctl: MockCtl = { state, update, calls: calls.data ?? [] };
  const status = server.data ?? { state: 'stopped' as const };

  return (
    <div>
      <div className="subnav">
        <button className={sub === 'rules' ? 'active' : ''} onClick={() => setSub('rules')}>{t('Rules')} ({state.rules.length})</button>
        <button className={sub === 'log' ? 'active' : ''} onClick={() => setSub('log')}>{t('Log')} ({ctl.calls.length})</button>
        <button className={sub === 'server' ? 'active' : ''} onClick={() => setSub('server')}>
          {t('Server')}{status.state === 'running' ? ` :${status.port}` : ''}
        </button>
      </div>
      {sub !== 'server' && !pageOk && <div className="empty">{t('In-page interception is not available here ({url}). Rules can still be edited and the server started.', { url: tab.url || t('empty') })}</div>}
      {calls.error && sub !== 'server' && pageOk && <div className="error">{calls.error}. {t('If the extension was installed recently, reload the page.')}</div>}

      {sub === 'rules' && <MockRules tab={tab} mocks={ctl} draft={draft} onDraftUsed={() => setDraft(null)} />}
      {sub === 'log' && pageOk && (
        <MockLog
          calls={ctl.calls}
          host={tab.hostname ?? ''}
          hint={!state.recording && t('The log now shows mocked requests only. Turn "Record requests" on in the "Rules" tab to see every fetch/XHR with its response.')}
          onClear={async () => { await sendToTab(tab.tabId, 'mock:clearCalls'); calls.reload(); }}
          onMakeRule={(r) => { setDraft(r); setSub('rules'); }}
        />
      )}
      {sub === 'server' && (
        <ServerPanel
          status={status}
          calls={serverCalls.data ?? []}
          onClearCalls={async () => { await sendRequest('server:clearCalls'); serverCalls.reload(); }}
          onMakeRule={(r) => { setDraft(r); setSub('rules'); }}
        />
      )}
    </div>
  );
}
