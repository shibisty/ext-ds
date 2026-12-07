import { browser } from '#imports';
import type {
  ColorEntry, ElementStyles, StepExecResult, TestDraft, TestScenario, TestStep, TestTarget, FieldInfo, FillResult, FormsState, MockCall, ServerStatus, OverrideOp, OverridesState, RuleDetail, RuleSummary, SheetInfo,
  HeadersState, RedirectsState, RequestDetail, RequestSummary, IdbDatabaseInfo, IdbPage, IdbStoreInfo, TabContext, WebStorageArea, WebStorageEntry,
} from './types';

/* ---------- Protocol: the single place where every message is described ---------- */

/** Requests to the background (runtime.sendMessage). */
export interface BackgroundRequests {
  'tab:getActive': { payload: { windowId?: number } | undefined; response: TabContext | null };

  'requests:list': { payload: { tabId: number }; response: RequestSummary[] };
  'requests:get': { payload: { tabId: number; id: string }; response: RequestDetail | null };
  'requests:clear': { payload: { tabId: number }; response: true };

  'headers:get': { payload: undefined; response: { state: HeadersState; errors: Record<string, string> } };
  'headers:save': { payload: { state: HeadersState }; response: { errors: Record<string, string> } };

  'redirects:get': { payload: undefined; response: { state: RedirectsState; errors: Record<string, string> } };
  'redirects:save': { payload: { state: RedirectsState }; response: { errors: Record<string, string> } };

  'colors:list': { payload: undefined; response: ColorEntry[] };
  'colors:add': { payload: { hex: string }; response: ColorEntry[] };
  'colors:remove': { payload: { hex: string }; response: ColorEntry[] };
  'colors:clear': { payload: undefined; response: true };
  /** Eyedropper over a tab screenshot (works in both Chrome and Firefox). */
  'colors:pickOnPage': { payload: { tabId?: number } | undefined; response: { ok: boolean; error?: string } };

  'forms:get': { payload: undefined; response: FormsState };
  'forms:save': { payload: { state: FormsState }; response: true };

  'server:status': { payload: undefined; response: ServerStatus };
  /** Start through Native Messaging. Request the "nativeMessaging" permission in the side panel on a click before calling this. */
  'server:start': { payload: undefined; response: ServerStatus };
  'server:stop': { payload: undefined; response: ServerStatus };
  'server:calls': { payload: undefined; response: MockCall[] };
  'server:clearCalls': { payload: undefined; response: true };

  'tests:record:start': { payload: { tabId: number; name?: string }; response: TestDraft };
  /** Finishes the recording and saves the scenario. */
  'tests:record:stop': { payload: undefined; response: TestScenario | null };
  'tests:record:cancel': { payload: undefined; response: true };
  /** For the content script: is this very tab being recorded? The tab is taken from the sender. */
  'tests:record:state': { payload: undefined; response: { recording: boolean } };
  'tests:draft:get': { payload: undefined; response: TestDraft | null };
  /** A step from the recorder (the tab is taken from the sender) or one added by hand in the side panel. */
  'tests:step': { payload: { step: TestStep }; response: boolean };
}

/** Requests to the content script (tabs.sendMessage). */
export interface ContentRequests {
  'content:ping': { payload: undefined; response: { href: string; readyState: string } };

  'webstorage:getAll': { payload: { area: WebStorageArea }; response: WebStorageEntry[] };
  'webstorage:set': { payload: { area: WebStorageArea; key: string; value: string }; response: true };
  'webstorage:remove': { payload: { area: WebStorageArea; key: string }; response: true };
  'webstorage:clear': { payload: { area: WebStorageArea }; response: true };
  'webstorage:import': { payload: { area: WebStorageArea; entries: Record<string, string> }; response: number };

  'idb:databases': { payload: undefined; response: IdbDatabaseInfo[] };
  'idb:schema': { payload: { db: string }; response: IdbStoreInfo[] };
  'idb:records': {
    payload: { db: string; store: string; offset: number; limit: number; filter?: string };
    response: IdbPage;
  };
  'idb:put': { payload: { db: string; store: string; records: Array<{ key?: unknown; value: unknown }> }; response: number };
  'idb:delete': { payload: { db: string; store: string; key: unknown }; response: true };
  'idb:clear': { payload: { db: string; store: string }; response: true };
  'idb:deleteDb': { payload: { db: string }; response: { blocked: boolean } };

  /** Show the eyedropper overlay over a tab screenshot. Answers at once; the result goes to 'colors:add'. */
  'color:pick': { payload: { dataUrl: string }; response: true };

  /** Fill forms: with a profile (the active one by default), only the given mappings, with or without heuristics. */
  'forms:fill': {
    payload: { profileId?: string; mappingIds?: string[]; smart?: boolean; notify?: boolean };
    response: FillResult;
  };
  'forms:pick': { payload: { on: boolean }; response: true };
  /** How many elements each selector finds (-1: the selector is invalid). */
  'forms:check': { payload: { selectors: string[] }; response: number[] };
  /** Insert a template value into the field that was right-clicked. */
  'forms:insert': { payload: { template: string }; response: boolean };

  /** Page requests seen by the mock interceptor (newest first). */
  'mock:calls': { payload: undefined; response: MockCall[] };
  'mock:clearCalls': { payload: undefined; response: true };

  'tests:rec': { payload: { on: boolean }; response: true };
  /** Run one scenario step on the page. */
  'tests:run': { payload: { step: TestStep; timeout: number }; response: StepExecResult };
  /** Pick an element for an assertion; the result arrives as the 'tests:picked' event. */
  'tests:pick': { payload: { on: boolean }; response: true };

  'styles:sheets': { payload: undefined; response: { sheets: SheetInfo[]; rules: RuleSummary[] } };
  'styles:rule': { payload: { id: string }; response: RuleDetail | null };
  'styles:element': { payload: undefined; response: ElementStyles | null };
  'styles:pick': { payload: { on: boolean }; response: true };
  'styles:select': {
    payload: { selector?: string; rel?: 'parent' | 'child' | 'prev' | 'next'; clear?: boolean };
    response: ElementStyles | null;
  };
  'styles:highlight': { payload: { selector: string | null }; response: number };
  'styles:overrides:get': { payload: undefined; response: OverridesState };
  'styles:overrides:op': { payload: { op: OverrideOp }; response: OverridesState };
}

/** Broadcast events from the background and content scripts. */
export interface Events {
  'tab:changed': { windowId: number; context: TabContext | null };
  'requests:updated': { tabId: number };
  /** The user picked an element on the page (or cancelled with Esc). */
  'styles:picked': { cancelled: boolean };
  'colors:changed': { count: number };
  'forms:picked': { cancelled: boolean; field?: FieldInfo };
  'mock:activity': { count: number };
  'server:changed': { status: ServerStatus };
  'server:activity': { count: number };
  'tests:draft': { steps: number };
  'tests:picked': { cancelled: boolean; target?: TestTarget; info?: { tag: string; text: string; value: string | null } };
}

type RequestMap<M> = { [K in keyof M]: { payload: unknown; response: unknown } };

const REQ = '__ds_req';
const EVT = '__ds_evt';

interface Envelope<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

function unwrap<T>(res: Envelope<T> | undefined, type: string): T {
  if (!res) throw new Error(`No response for "${type}" (is the receiver listening?)`);
  if (!res.ok) throw new Error(res.error ?? `Request "${type}" failed`);
  return res.data as T;
}

/* ---------- Sending ---------- */

export async function sendRequest<K extends keyof BackgroundRequests>(
  type: K,
  payload?: BackgroundRequests[K]['payload'],
): Promise<BackgroundRequests[K]['response']> {
  const res = await browser.runtime.sendMessage({ channel: REQ, type, payload });
  return unwrap(res, type);
}

export async function sendToTab<K extends keyof ContentRequests>(
  tabId: number,
  type: K,
  payload?: ContentRequests[K]['payload'],
): Promise<ContentRequests[K]['response']> {
  const res = await browser.tabs.sendMessage(tabId, { channel: REQ, type, payload });
  return unwrap(res, type);
}

export function broadcast<K extends keyof Events>(type: K, payload: Events[K]): void {
  // Neither the side panel nor the popup is open: there is no receiver, and that is fine.
  browser.runtime.sendMessage({ channel: EVT, type, payload }).catch(() => {});
}

/* ---------- Receiving ---------- */

type Handlers<M extends RequestMap<M>> = {
  [K in keyof M]: (payload: M[K]['payload'], sender: any) => M[K]['response'] | Promise<M[K]['response']>;
};

/** Registers typed request handlers (background or content script). */
export function listenRequests<M extends RequestMap<M>>(handlers: Handlers<M>, ready?: Promise<unknown>): void {
  browser.runtime.onMessage.addListener((msg: any, sender: any, sendResponse: (r: any) => void) => {
    if (msg?.channel !== REQ) return;
    const handler = (handlers as Record<string, (p: unknown, s: unknown) => unknown>)[msg.type];
    if (!handler) return;
    // `ready` (e.g. the language being loaded) is awaited first, so that error texts come out in the right language.
    Promise.resolve(ready).catch(() => {}).then(() => handler(msg.payload, sender)).then(
      (data) => sendResponse({ ok: true, data }),
      (e) => sendResponse({ ok: false, error: String(e?.message ?? e) }),
    );
    return true; // the response is asynchronous
  });
}

export function onEvent<K extends keyof Events>(type: K, cb: (payload: Events[K]) => void): () => void {
  const listener = (msg: any) => {
    if (msg?.channel === EVT && msg.type === type) cb(msg.payload);
  };
  browser.runtime.onMessage.addListener(listener);
  return () => browser.runtime.onMessage.removeListener(listener);
}
