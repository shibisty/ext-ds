import { browser, storage } from '#imports';
import { broadcast } from '@/shared/messaging';
import { settingsItem } from '@/shared/storage';
import type { HeaderKV, RequestDetail, RequestSummary } from '@/shared/types';

/**
 * Request log per tab. The service worker may be unloaded, so the log is
 * mirrored to storage.session (with a delay) and lazily restored on wake-up.
 */
const MAX_PER_TAB = 500;
const PERSIST_PER_TAB = 150;
const sessionItem = storage.defineItem<Record<number, RequestDetail[]>>('session:requestLog', { fallback: {} });

const logs = new Map<number, RequestDetail[]>();
const byRequestId = new Map<string, RequestDetail>();
let seq = Date.now();
let loading: Promise<void> | null = null;
// Cached so that onBeforeRequest never awaits storage between "request seen" and "entry registered":
// otherwise onBeforeSendHeaders of the same request can run first and lose its headers.
let preserveLog = false;

function ensureLoaded(): Promise<void> {
  loading ??= (async () => {
    try {
      preserveLog = !!(await settingsItem.getValue())?.preserveLog;
      settingsItem.watch((v) => { preserveLog = !!v?.preserveLog; });
    } catch { /* defaults */ }
    try {
      const saved = await sessionItem.getValue();
      for (const [tab, list] of Object.entries(saved)) {
        logs.set(Number(tab), list);
        for (const e of list) byRequestId.set(e.requestId, e);
      }
    } catch { /* no saved log: not a problem */ }
  })();
  return loading;
}

let persistTimer: ReturnType<typeof setTimeout> | undefined;
function schedulePersist() {
  if (persistTimer) return;
  persistTimer = setTimeout(async () => {
    persistTimer = undefined;
    const out: Record<number, RequestDetail[]> = {};
    for (const [t, l] of logs) out[t] = l.slice(-PERSIST_PER_TAB);
    try { await sessionItem.setValue(out); } catch { /* quota exceeded: skip */ }
  }, 1000);
}

const pendingNotify = new Set<number>();
function notify(tabId: number) {
  if (pendingNotify.has(tabId)) return;
  pendingNotify.add(tabId);
  setTimeout(() => { pendingNotify.delete(tabId); broadcast('requests:updated', { tabId }); }, 250);
}

const toKV = (h?: Array<{ name: string; value?: string }>): HeaderKV[] =>
  (h ?? []).map((x) => ({ name: x.name, value: x.value ?? '' }));

const summary = (e: RequestDetail): RequestSummary => ({
  id: e.id, tabId: e.tabId, method: e.method, url: e.url, type: e.type, startTime: e.startTime,
  status: e.status, error: e.error, durationMs: e.durationMs, fromCache: e.fromCache, redirectUrl: e.redirectUrl,
});

export async function listRequests(tabId: number): Promise<RequestSummary[]> {
  await ensureLoaded();
  return (logs.get(tabId) ?? []).map(summary);
}
export async function getRequest(tabId: number, id: string): Promise<RequestDetail | null> {
  await ensureLoaded();
  return logs.get(tabId)?.find((e) => e.id === id) ?? null;
}
export async function clearRequests(tabId: number) {
  await ensureLoaded();
  logs.set(tabId, []);
  schedulePersist();
  notify(tabId);
}

// In Chrome, Cookie/Set-Cookie and some other headers are visible only with extraHeaders; Firefox does not know this flag and throws.
const extra = (base: string[]) => (import.meta.env.FIREFOX ? base : [...base, 'extraHeaders']) as any;
const FILTER = { urls: ['<all_urls>'] };

export function registerRequestLog() {
  const wr = browser.webRequest;

  wr.onBeforeRequest.addListener((d: any) => void (async () => {
    if (d.tabId < 0) return;
    await ensureLoaded();
    const continuation = byRequestId.has(d.requestId); // the next step of a redirect chain
    if (d.type === 'main_frame' && !continuation && !preserveLog) logs.set(d.tabId, []);
    const entry: RequestDetail = {
      id: String(seq++), requestId: d.requestId, tabId: d.tabId, method: d.method, url: d.url,
      type: d.type, startTime: d.timeStamp, initiator: d.initiator ?? d.originUrl,
    };
    const list = logs.get(d.tabId) ?? [];
    list.push(entry);
    if (list.length > MAX_PER_TAB) list.splice(0, list.length - MAX_PER_TAB);
    logs.set(d.tabId, list);
    byRequestId.set(d.requestId, entry);
    schedulePersist(); notify(d.tabId);
  })(), FILTER);

  wr.onBeforeSendHeaders.addListener((d: any) => void (async () => {
    await ensureLoaded();
    const e = byRequestId.get(d.requestId);
    if (!e) return;
    e.requestHeaders = toKV(d.requestHeaders);
    notify(e.tabId);
  })(), FILTER, extra(['requestHeaders']));

  wr.onHeadersReceived.addListener((d: any) => void (async () => {
    await ensureLoaded();
    const e = byRequestId.get(d.requestId);
    if (!e) return;
    e.status = d.statusCode; e.statusLine = d.statusLine; e.ip = d.ip;
    e.responseHeaders = toKV(d.responseHeaders);
    notify(e.tabId);
  })(), FILTER, extra(['responseHeaders']));

  wr.onBeforeRedirect.addListener((d: any) => void (async () => {
    await ensureLoaded();
    const e = byRequestId.get(d.requestId);
    if (!e) return;
    e.status = d.statusCode; e.redirectUrl = d.redirectUrl; e.ip = d.ip;
    e.durationMs = Math.round(d.timeStamp - e.startTime);
    notify(e.tabId); schedulePersist();
  })(), FILTER);

  wr.onCompleted.addListener((d: any) => void (async () => {
    await ensureLoaded();
    const e = byRequestId.get(d.requestId);
    if (!e) return;
    e.status = d.statusCode; e.fromCache = d.fromCache; e.ip = d.ip;
    e.durationMs = Math.round(d.timeStamp - e.startTime);
    byRequestId.delete(d.requestId);
    notify(e.tabId); schedulePersist();
  })(), FILTER);

  wr.onErrorOccurred.addListener((d: any) => void (async () => {
    await ensureLoaded();
    const e = byRequestId.get(d.requestId);
    if (!e) return;
    e.error = d.error;
    e.durationMs = Math.round(d.timeStamp - e.startTime);
    byRequestId.delete(d.requestId);
    notify(e.tabId); schedulePersist();
  })(), FILTER);

  browser.tabs.onRemoved.addListener((tabId) => {
    logs.delete(tabId);
    schedulePersist();
  });
}
