/*
 * Runs in the page's MAIN world (where its own fetch/XHR live).
 * There are NO extension APIs (browser.*) here: rules come from the isolated content script via postMessage.
 * No error inside the interceptor may break the page: on a failure the request goes out as usual.
 */
import { bodyForbidden, decide, type MockDecision, type MockRequest } from '@/shared/mockMatch';
import { MOCK_CHANNEL, type ToIso, type ToMain } from '@/shared/mockProtocol';
import type { MockCall, MockRule } from '@/shared/types';

const MAX_BODY = 100_000;
const BINARY = /^(image|audio|video|font)\/|octet-stream|zip|pdf|wasm/i;

const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const abortError = () => new DOMException('The operation was aborted.', 'AbortError');

function sleep(ms: number, signal?: AbortSignal | null): Promise<void> {
  if (ms <= 0) return signal?.aborted ? Promise.reject(abortError()) : Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const onAbort = () => { clearTimeout(t); reject(abortError()); };
    const t = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

const headersToObject = (h: Headers) => { const o: Record<string, string> = {}; h.forEach((v, k) => { o[k] = v; }); return o; };

function formDataToText(fd: FormData): string {
  const o: Record<string, string> = {};
  fd.forEach((v, k) => { o[k] = typeof v === 'string' ? v : `[file ${v.name}]`; });
  return JSON.stringify(o);
}

/** Synchronous body conversion (for XHR). Streams and Document are not read. */
function bodyToTextSync(b: unknown): string | null {
  if (b == null) return null;
  if (typeof b === 'string') return b;
  if (b instanceof URLSearchParams) return b.toString();
  if (typeof FormData !== 'undefined' && b instanceof FormData) return formDataToText(b);
  if (b instanceof ArrayBuffer || ArrayBuffer.isView(b)) return new TextDecoder().decode(b as ArrayBuffer);
  return null;
}
async function bodyToText(b: unknown): Promise<string | null> {
  if (typeof Blob !== 'undefined' && b instanceof Blob) return b.size <= 1_000_000 ? b.text() : null;
  return bodyToTextSync(b);
}

export function installMock() {
  const w = window as any;
  if (w.__devStudioMock) return;
  Object.defineProperty(w, '__devStudioMock', { value: true, enumerable: false });

  let rules: MockRule[] = [];
  let enabled = true;
  let recording = false;
  let configured = false;
  const hits: Record<string, number> = {};

  let resolveReady!: () => void;
  const ready = new Promise<void>((r) => { resolveReady = r; });
  const markReady = () => { configured = true; resolveReady(); };
  setTimeout(markReady, 400); // no config arrived (the extension is unavailable): do not hold the page any longer

  const post = (m: ToIso) => { try { window.postMessage(m, '*'); } catch { /* not critical */ } };
  const active = () => enabled && (rules.length > 0 || recording);

  window.addEventListener('message', (e) => {
    if (e.source !== window) return;
    const d = e.data as ToMain | undefined;
    if (!d || d.__ds !== MOCK_CHANNEL || d.dir !== 'to-main' || d.type !== 'config') return;
    rules = Array.isArray(d.rules) ? d.rules : [];
    enabled = !!d.enabled;
    recording = !!d.recording;
    markReady();
  });
  post({ __ds: MOCK_CHANNEL, dir: 'to-iso', type: 'ready' });

  const safeDecide = (req: MockRequest): MockDecision => {
    try { return decide(rules, req, hits, Math.random); } catch { return { kind: 'none' }; }
  };

  function emit(req: MockRequest, p: {
    status: number; start: number; rule?: MockRule; mocked: boolean;
    resHeaders?: Record<string, string>; resBody?: string | null; error?: string;
  }) {
    const call: MockCall = {
      id: uid(), ts: Date.now(), method: req.method, url: req.url, status: p.status, mocked: p.mocked,
      ruleId: p.rule?.id, ruleName: p.rule ? p.rule.name || p.rule.url : undefined, action: p.rule?.action,
      ms: Math.round(performance.now() - p.start), reqHeaders: req.headers,
      reqBody: req.body && req.body.length > 20_000 ? req.body.slice(0, 20_000) : req.body,
      resHeaders: p.resHeaders, resBody: p.resBody, error: p.error,
    };
    post({ __ds: MOCK_CHANNEL, dir: 'to-iso', type: 'call', call });
  }

  /* ---------------- fetch ---------------- */

  const nativeFetch = window.fetch;

  async function describeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<MockRequest> {
    const isReq = typeof Request !== 'undefined' && input instanceof Request;
    const url = new URL(isReq ? (input as Request).url : String(input instanceof URL ? input.href : input), location.href).href;
    const method = (init?.method ?? (isReq ? (input as Request).method : 'GET')).toUpperCase();
    const headers = headersToObject(new Headers(init?.headers ?? (isReq ? (input as Request).headers : undefined)));
    let body: string | null = null;
    if (init?.body != null) body = await bodyToText(init.body);
    else if (isReq && method !== 'GET' && method !== 'HEAD') { try { body = await (input as Request).clone().text(); } catch { /* the body is unavailable */ } }
    return { method, url, headers, body };
  }

  /** Reads a copy of the response for the log without touching the response itself (clone() is called synchronously, before it is handed to the page). */
  function recordFetch(req: MockRequest, res: Response, start: number, rule?: MockRule) {
    const resHeaders = headersToObject(res.headers);
    const ct = res.headers.get('content-type') ?? '';
    const copy = BINARY.test(ct) ? null : res.clone();
    void (async () => {
      let resBody: string | null = null;
      try { if (copy) { const t = await copy.text(); resBody = t.length > MAX_BODY ? t.slice(0, MAX_BODY) : t; } } catch { /* could not read */ }
      emit(req, { status: res.status, start, rule, mocked: false, resHeaders, resBody });
    })();
  }

  async function handleFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    await ready;
    if (!active()) return nativeFetch.call(window, input, init);

    let req: MockRequest;
    try { req = await describeFetch(input, init); } catch { return nativeFetch.call(window, input, init); }
    const start = performance.now();
    const d = safeDecide(req);
    const signal = init?.signal ?? (typeof Request !== 'undefined' && input instanceof Request ? input.signal : undefined);

    if (d.kind === 'none') {
      const res = await nativeFetch.call(window, input, init);
      if (recording) recordFetch(req, res, start);
      return res;
    }
    if (d.kind === 'passthrough') {
      await sleep(d.delayMs, signal);
      const res = await nativeFetch.call(window, input, init);
      recordFetch(req, res, start, d.rule);
      return res;
    }
    if (d.kind === 'error') {
      await sleep(d.delayMs, signal);
      emit(req, { status: 0, start, rule: d.rule, mocked: true, error: 'Network error (simulated)' });
      throw new TypeError('Failed to fetch');
    }

    await sleep(d.delayMs, signal);
    let res: Response;
    try {
      const headers = new Headers();
      for (const [n, v] of d.headers) { try { headers.append(n, v); } catch { /* invalid header */ } }
      res = new Response(bodyForbidden(d.status) ? null : d.body, { status: d.status, statusText: d.statusText, headers });
      Object.defineProperty(res, 'url', { value: req.url });
    } catch {
      return nativeFetch.call(window, input, init);
    }
    emit(req, { status: d.status, start, rule: d.rule, mocked: true, resHeaders: Object.fromEntries(d.headers.map(([n, v]) => [n.toLowerCase(), v])), resBody: d.body });
    return res;
  }

  window.fetch = function fetch(this: unknown, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    if (configured && !active()) return nativeFetch.call(window, input, init); // fast path when there are no rules
    return handleFetch(input, init);
  } as typeof window.fetch;

  /* ---------------- XMLHttpRequest ---------------- */

  interface XState { method: string; url: string; async: boolean; headers: Record<string, string> }
  const states = new WeakMap<XMLHttpRequest, XState>();
  const proto = XMLHttpRequest.prototype;
  const nOpen = proto.open;
  const nSend = proto.send;
  const nSetHeader = proto.setRequestHeader;
  /** Properties replaced on a specific instance when simulating a response; removed on the next open(). */
  const OVERRIDDEN = ['readyState', 'status', 'statusText', 'responseURL', 'responseText', 'response', 'getResponseHeader', 'getAllResponseHeaders', 'abort'];

  proto.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    for (const k of OVERRIDDEN) delete (this as any)[k];
    let abs = String(url);
    try { abs = new URL(abs, location.href).href; } catch { /* leave as it is */ }
    states.set(this, { method: String(method).toUpperCase(), url: abs, async: rest[0] !== false, headers: {} });
    return (nOpen as any).call(this, method, url, ...rest);
  } as typeof proto.open;

  proto.setRequestHeader = function (this: XMLHttpRequest, name: string, value: string) {
    const st = states.get(this);
    if (st) st.headers[String(name).toLowerCase()] = st.headers[String(name).toLowerCase()] ? `${st.headers[String(name).toLowerCase()]}, ${value}` : String(value);
    return nSetHeader.call(this, name, value);
  };

  function parseHeaders(raw: string): Record<string, string> {
    const o: Record<string, string> = {};
    for (const line of raw.trim().split(/[\r\n]+/)) { const i = line.indexOf(':'); if (i > 0) o[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim(); }
    return o;
  }

  /** Logging of a real XHR (while recording or when a rule passes the request through). */
  function watchXhr(xhr: XMLHttpRequest, req: MockRequest, start: number, rule?: MockRule) {
    xhr.addEventListener('loadend', () => {
      let resBody: string | null = null;
      const resHeaders = parseHeaders(xhr.getAllResponseHeaders());
      try {
        if (!BINARY.test(resHeaders['content-type'] ?? '')) {
          const t = xhr.responseType === '' || xhr.responseType === 'text' ? xhr.responseText : xhr.responseType === 'json' ? JSON.stringify(xhr.response) : null;
          resBody = t && t.length > MAX_BODY ? t.slice(0, MAX_BODY) : t;
        }
      } catch { /* unreadable */ }
      emit(req, { status: xhr.status, start, rule, mocked: false, resHeaders, resBody });
    }, { once: true });
  }

  function fakeXhr(xhr: XMLHttpRequest, st: XState, req: MockRequest, d: Extract<MockDecision, { kind: 'respond' | 'error' }>, start: number) {
    let readyState = 1;
    let finished = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const data = { status: 0, statusText: '', text: '', response: null as unknown, headers: new Map<string, string>() };
    const len = () => data.text.length;
    const fire = (type: string, progress = false) =>
      xhr.dispatchEvent(progress ? new ProgressEvent(type, { lengthComputable: true, loaded: len(), total: len() }) : new Event(type));
    const getter = (name: string, fn: () => unknown) => Object.defineProperty(xhr, name, { configurable: true, get: fn });
    const value = (name: string, v: unknown) => Object.defineProperty(xhr, name, { configurable: true, value: v });
    const textual = () => xhr.responseType === '' || xhr.responseType === 'text';

    getter('readyState', () => readyState);
    getter('status', () => data.status);
    getter('statusText', () => data.statusText);
    getter('responseURL', () => (readyState >= 2 ? st.url : ''));
    getter('responseText', () => (textual() ? data.text : ''));
    getter('response', () => (readyState < 4 ? (textual() ? '' : null) : data.response));
    value('getResponseHeader', (n: string) => (readyState >= 2 ? data.headers.get(String(n).toLowerCase()) ?? null : null));
    value('getAllResponseHeaders', () => (readyState >= 2 ? [...data.headers].map(([k, v]) => `${k}: ${v}\r\n`).join('') : ''));
    value('abort', () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      readyState = 4; fire('readystatechange'); fire('abort', true); fire('loadend', true);
      readyState = 0;
    });

    const complete = () => {
      if (finished) return;
      finished = true;
      if (d.kind === 'error') {
        readyState = 4; fire('readystatechange'); fire('error', true); fire('loadend', true);
        emit(req, { status: 0, start, rule: d.rule, mocked: true, error: 'Network error (simulated)' });
        return;
      }
      data.status = d.status;
      data.statusText = d.statusText;
      for (const [n, v] of d.headers) data.headers.set(n.toLowerCase(), v);
      data.text = d.body;
      const rt = xhr.responseType;
      if (rt === 'json') { try { data.response = JSON.parse(d.body); } catch { data.response = null; } }
      else if (rt === 'arraybuffer') data.response = new TextEncoder().encode(d.body).buffer;
      else if (rt === 'blob') data.response = new Blob([d.body], { type: data.headers.get('content-type') ?? '' });
      else data.response = d.body;
      readyState = 2; fire('readystatechange');
      readyState = 3; fire('readystatechange'); fire('progress', true);
      readyState = 4; fire('readystatechange'); fire('load', true); fire('loadend', true);
      emit(req, { status: d.status, start, rule: d.rule, mocked: true, resHeaders: Object.fromEntries(data.headers), resBody: d.body });
    };

    if (st.async) {
      xhr.dispatchEvent(new ProgressEvent('loadstart'));
      timer = setTimeout(complete, d.delayMs);
    } else complete(); // a synchronous XHR cannot be delayed
  }

  function sendXhr(xhr: XMLHttpRequest, st: XState, body: unknown) {
    if (!active()) return nSend.call(xhr, body as XMLHttpRequestBodyInit);
    const req: MockRequest = { method: st.method, url: st.url, headers: st.headers, body: bodyToTextSync(body) };
    const start = performance.now();
    const d = safeDecide(req);
    if (d.kind === 'none') {
      if (recording) watchXhr(xhr, req, start);
      return nSend.call(xhr, body as XMLHttpRequestBodyInit);
    }
    if (d.kind === 'passthrough') {
      watchXhr(xhr, req, start, d.rule);
      if (st.async && d.delayMs > 0) setTimeout(() => nSend.call(xhr, body as XMLHttpRequestBodyInit), d.delayMs);
      else nSend.call(xhr, body as XMLHttpRequestBodyInit);
      return;
    }
    fakeXhr(xhr, st, req, d, start);
  }

  proto.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    const st = states.get(this);
    if (!st) return nSend.call(this, body);
    const run = () => {
      try { sendXhr(this, st, body); }
      catch (e) {
        // A failure of the interceptor itself must not break the page's request.
        if (this.readyState === 1) return nSend.call(this, body);
        throw e;
      }
    };
    if (!configured && st.async) { ready.then(run); return; } // until the rules arrive only asynchronous requests are deferred
    run();
  };
}
