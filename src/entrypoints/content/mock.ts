import { broadcast } from '@/shared/messaging';
import { siteMatches } from '@/shared/mockMatch';
import { MOCK_CHANNEL, type ToMain } from '@/shared/mockProtocol';
import { defaultMocksState } from '@/shared/mocksDefaults';
import { getMocks, mocksItem, normalizeMocks } from '@/shared/storage';
import type { MockCall, MocksState } from '@/shared/types';

const MAX_CALLS = 150;
let calls: MockCall[] = [];
let state: MocksState = defaultMocksState();
let timer: ReturnType<typeof setTimeout> | undefined;

/** Gives the interceptor (MAIN world) the current rules of this site. */
function sendConfig() {
  const msg: ToMain = {
    __ds: MOCK_CHANNEL, dir: 'to-main', type: 'config', enabled: state.enabled, recording: state.recording,
    rules: state.rules.filter((r) => r.enabled && siteMatches(r.sites, location.hostname)),
  };
  window.postMessage(msg, '*');
}

function notify() {
  if (timer) return;
  timer = setTimeout(() => { timer = undefined; broadcast('mock:activity', { count: calls.length }); }, 250);
}

/** The data comes from the page window, so its shape is not trusted. */
const isCall = (c: any): c is MockCall =>
  !!c && typeof c.id === 'string' && typeof c.url === 'string' && typeof c.method === 'string' && typeof c.status === 'number';

export function initMock() {
  window.addEventListener('message', (e) => {
    if (e.source !== window) return;
    const d = e.data;
    if (!d || d.__ds !== MOCK_CHANNEL || d.dir !== 'to-iso') return;
    if (d.type === 'ready') sendConfig();
    else if (d.type === 'call' && isCall(d.call)) {
      calls.unshift(d.call);
      if (calls.length > MAX_CALLS) calls.length = MAX_CALLS;
      notify();
    }
  });
  getMocks().then((s) => { state = s; sendConfig(); }).catch(() => {});
  mocksItem.watch((v) => { state = normalizeMocks(v); sendConfig(); });
}

export const getCalls = () => calls;
export function clearCalls() {
  calls = [];
  notify();
  return true as const;
}
