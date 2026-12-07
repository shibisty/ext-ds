/// <reference types="node" />
import http from 'node:http';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import { bodyForbidden, decide, type MockRequest } from '../../src/shared/mockMatch';
import type { MockCall, MockRule } from '../../src/shared/types';

export interface ServerOptions {
  port: number;
  host: string;
  /** Automatic CORS headers and preflight responses. */
  cors: boolean;
  /** Where to send requests that match no rule (and "passed through" ones). Empty: 404. */
  proxyTarget: string;
}
export type OnCall = (c: MockCall) => void;

const MAX_REQ_BODY = 5 * 1024 * 1024;
const MAX_LOG_BODY = 100_000;
const BINARY = /^(image|audio|video|font)\/|octet-stream|zip|pdf|wasm/i;
const sleep = (ms: number) => (ms > 0 ? new Promise<void>((r) => setTimeout(r, ms)) : Promise.resolve());
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const now = () => Number(process.hrtime.bigint() / 1_000_000n);

type Pairs = Array<[string, string]>;

/** CORS headers for a request (including Private Network Access: public page → localhost). */
export function corsHeaders(h: Record<string, string>, preflight: boolean): Pairs {
  const out: Pairs = [];
  if (h.origin) out.push(['Access-Control-Allow-Origin', h.origin], ['Access-Control-Allow-Credentials', 'true'], ['Vary', 'Origin']);
  else out.push(['Access-Control-Allow-Origin', '*']);
  out.push(['Access-Control-Expose-Headers', '*']);
  if (preflight) {
    out.push(
      ['Access-Control-Allow-Methods', h['access-control-request-method'] || 'GET,POST,PUT,PATCH,DELETE,OPTIONS'],
      ['Access-Control-Allow-Headers', h['access-control-request-headers'] || '*'],
      ['Access-Control-Max-Age', '600'],
    );
    if (h['access-control-request-private-network']) out.push(['Access-Control-Allow-Private-Network', 'true']);
  }
  return out;
}

function readBody(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_REQ_BODY) { reject(Object.assign(new Error('Request body too large'), { code: 'E2BIG' })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const flatten = (h: http.IncomingHttpHeaders | http.OutgoingHttpHeaders): Record<string, string> => {
  const o: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) if (v !== undefined) o[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : String(v);
  return o;
};

export class MockHttpServer {
  private server: http.Server | null = null;
  private rules: MockRule[] = [];
  private hits: Record<string, number> = {};
  private opts: ServerOptions | null = null;

  constructor(private onCall: OnCall, private log: (s: string) => void = () => {}) {}

  get running() { return !!this.server; }

  setRules(rules: MockRule[]) { this.rules = rules.filter((r) => r.enabled); }

  /** Update without a restart: CORS and proxy. */
  updateOptions(o: Partial<Pick<ServerOptions, 'cors' | 'proxyTarget'>>) { if (this.opts) this.opts = { ...this.opts, ...o }; }

  start(opts: ServerOptions): Promise<AddressInfo> {
    return new Promise((resolve, reject) => {
      const s = http.createServer((q, r) => {
        this.handle(q, r).catch((e) => {
          this.log(`Request handling error: ${e?.message ?? e}`);
          if (!r.headersSent) { r.statusCode = e?.code === 'E2BIG' ? 413 : 500; r.end(JSON.stringify({ error: String(e?.message ?? e) })); } else r.destroy();
        });
      });
      s.once('error', reject);
      s.listen(opts.port, opts.host, () => {
        s.off('error', reject);
        s.on('error', (e) => this.log(`Server error: ${e.message}`));
        this.server = s;
        this.opts = opts;
        this.hits = {};
        resolve(s.address() as AddressInfo);
      });
    });
  }

  stop(): Promise<void> {
    const s = this.server;
    this.server = null;
    if (!s) return Promise.resolve();
    return new Promise((resolve) => {
      s.close(() => resolve());
      (s as any).closeAllConnections?.();
    });
  }

  private record(mreq: MockRequest, p: {
    status: number; started: number; mocked: boolean; rule?: MockRule;
    resHeaders?: Record<string, string>; resBody?: string | null; error?: string;
  }) {
    this.onCall({
      id: uid(), ts: Date.now(), method: mreq.method, url: mreq.url, status: p.status, mocked: p.mocked,
      ruleId: p.rule?.id, ruleName: p.rule ? p.rule.name || p.rule.url : undefined, action: p.rule?.action,
      ms: now() - p.started, reqHeaders: mreq.headers,
      reqBody: mreq.body && mreq.body.length > 20_000 ? mreq.body.slice(0, 20_000) : mreq.body,
      resHeaders: p.resHeaders, resBody: p.resBody, error: p.error,
    });
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse) {
    const started = now();
    const opts = this.opts!;
    const body = await readBody(req);
    const method = (req.method ?? 'GET').toUpperCase();
    const url = `http://${req.headers.host ?? `${opts.host}:${opts.port}`}${req.url ?? '/'}`;
    const headers = flatten(req.headers);
    const mreq: MockRequest = { method, url, headers, body: body.length ? body.toString('utf8') : null };

    if (new URL(url).pathname === '/__devstudio') {
      return this.send(res, method, 200, '', [['Content-Type', 'application/json']], JSON.stringify({ ok: true, rules: this.rules.length }), headers);
    }

    const d = decide(this.rules, mreq, this.hits, Math.random);

    if (d.kind === 'none' && opts.cors && method === 'OPTIONS' && headers['access-control-request-method']) {
      this.send(res, method, 204, '', [], '', headers, true);
      this.record(mreq, { status: 204, started, mocked: true, rule: undefined, resHeaders: {}, resBody: '' });
      return;
    }

    if (d.kind === 'none') return this.fallback(req, res, body, mreq, started);
    await sleep(d.delayMs);

    if (d.kind === 'passthrough') return this.fallback(req, res, body, mreq, started, d.rule);
    if (d.kind === 'error') {
      this.record(mreq, { status: 0, started, mocked: true, rule: d.rule, error: 'Connection reset (simulated)' });
      req.socket.destroy();
      return;
    }

    this.send(res, method, d.status, d.statusText, d.headers, d.body, headers);
    this.record(mreq, {
      status: d.status, started, mocked: true, rule: d.rule,
      resHeaders: Object.fromEntries(d.headers.map(([n, v]) => [n.toLowerCase(), v])), resBody: d.body,
    });
  }

  /** No rule (or a "pass through" rule): proxy to the real backend or 404. */
  private fallback(req: http.IncomingMessage, res: http.ServerResponse, body: Buffer, mreq: MockRequest, started: number, rule?: MockRule) {
    if (this.opts?.proxyTarget) return this.proxy(req, res, body, mreq, started, rule);
    const status = rule ? 502 : 404;
    const text = JSON.stringify(rule
      ? { error: 'passthrough: no proxy target is set', method: mreq.method, url: mreq.url }
      : { error: 'no mock rule', method: mreq.method, url: mreq.url });
    this.send(res, mreq.method, status, '', [['Content-Type', 'application/json']], text, mreq.headers);
    this.record(mreq, { status, started, mocked: false, rule, resHeaders: { 'content-type': 'application/json' }, resBody: text });
  }

  private send(res: http.ServerResponse, method: string, status: number, statusText: string, headers: Pairs, body: string, reqHeaders: Record<string, string>, preflight = false) {
    const out = new Map<string, string[]>();
    for (const [n, v] of headers) { const k = n.toLowerCase(); out.set(k, [...(out.get(k) ?? []), v]); }
    if (this.opts?.cors) {
      for (const [n, v] of corsHeaders(reqHeaders, preflight)) if (!out.has(n.toLowerCase())) out.set(n.toLowerCase(), [v]);
    }
    for (const [k, v] of out) res.setHeader(k, v.length === 1 ? v[0] : v);
    res.statusCode = status;
    if (statusText) res.statusMessage = statusText;
    if (bodyForbidden(status)) return void res.end();
    res.setHeader('Content-Length', Buffer.byteLength(body));
    res.end(method === 'HEAD' ? undefined : body);
  }

  private proxy(req: http.IncomingMessage, res: http.ServerResponse, body: Buffer, mreq: MockRequest, started: number, rule?: MockRule): Promise<void> {
    const opts = this.opts!;
    let target: URL;
    try { target = new URL(opts.proxyTarget); } catch {
      this.send(res, mreq.method, 502, '', [['Content-Type', 'application/json']], JSON.stringify({ error: 'invalid proxy target' }), mreq.headers);
      this.record(mreq, { status: 502, started, mocked: false, rule, error: 'invalid proxy target' });
      return Promise.resolve();
    }
    const incoming = new URL(mreq.url);
    const lib = target.protocol === 'https:' ? https : http;
    const outHeaders: http.OutgoingHttpHeaders = { ...req.headers, host: target.host, 'accept-encoding': 'identity' };
    delete outHeaders['content-length'];
    if (body.length) outHeaders['content-length'] = body.length;

    return new Promise((resolve) => {
      const preq = lib.request({
        protocol: target.protocol, hostname: target.hostname, port: target.port || undefined,
        method: req.method, path: target.pathname.replace(/\/$/, '') + incoming.pathname + incoming.search, headers: outHeaders,
      }, (pres) => {
        const up = flatten(pres.headers);
        const hdrs: http.OutgoingHttpHeaders = {};
        for (const [k, v] of Object.entries(pres.headers)) {
          if (opts.cors && k.toLowerCase().startsWith('access-control-')) continue; // we send our own CORS
          hdrs[k] = v;
        }
        if (opts.cors) for (const [n, v] of corsHeaders(mreq.headers, false)) hdrs[n] = v;
        res.writeHead(pres.statusCode ?? 502, pres.statusMessage, hdrs);

        const chunks: Buffer[] = [];
        let size = 0;
        pres.on('data', (c: Buffer) => { res.write(c); if (size < MAX_LOG_BODY) { chunks.push(c); size += c.length; } });
        pres.on('end', () => {
          res.end();
          const text = BINARY.test(up['content-type'] ?? '') ? null : Buffer.concat(chunks).toString('utf8').slice(0, MAX_LOG_BODY);
          this.record(mreq, { status: pres.statusCode ?? 0, started, mocked: false, rule, resHeaders: up, resBody: text });
          resolve();
        });
        pres.on('error', () => { res.destroy(); resolve(); });
      });
      preq.on('error', (e) => {
        const msg = `Proxy: ${e.message}`;
        if (!res.headersSent) this.send(res, mreq.method, 502, '', [['Content-Type', 'application/json']], JSON.stringify({ error: msg }), mreq.headers);
        else res.destroy();
        this.record(mreq, { status: 502, started, mocked: false, rule, error: msg });
        resolve();
      });
      preq.setTimeout(30_000, () => preq.destroy(new Error('backend response timeout')));
      if (body.length) preq.write(body);
      preq.end();
    });
  }
}
