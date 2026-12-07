import type { Rng } from './generators';
import { createResolver } from './template';
import type { MockCondition, MockRule } from './types';
import { t } from './i18n/core';

export interface MockRequest {
  method: string;
  /** Absolute URL. */
  url: string;
  headers: Record<string, string>;
  body: string | null;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* ---------- URL ---------- */

export function parsePattern(pattern: string) {
  let s = pattern.trim();
  let query = '';
  const qi = s.indexOf('?');
  if (qi >= 0) { query = s.slice(qi + 1); s = s.slice(0, qi); }

  let scheme: string | undefined;
  let host: string | undefined;
  let path: string;
  const sm = /^([a-z][a-z0-9+.-]*):\/\/(.*)$/i.exec(s);
  const rest = sm ? sm[2] : s;
  if (sm) scheme = sm[1].toLowerCase();

  if (!sm && rest.startsWith('/')) path = rest; // path only: any host
  else {
    const i = rest.indexOf('/');
    host = i < 0 ? rest : rest.slice(0, i);
    path = i < 0 ? '/**' : rest.slice(i);       // no path: any path on the host
  }
  return { scheme, host, path: path.replace(/\/+$/, ''), query: new URLSearchParams(query) };
}

export function compilePath(path: string): { re: RegExp; names: string[] } {
  const names: string[] = [];
  let out = '';
  let last = 0;
  const tok = /:([A-Za-z_]\w*)|\*\*|\*/g;
  for (let m = tok.exec(path); m; m = tok.exec(path)) {
    out += escapeRe(path.slice(last, m.index));
    if (m[1]) { names.push(m[1]); out += '([^/]+)'; } else if (m[0] === '**') out += '.*'; else out += '[^/]*';
    last = m.index + m[0].length;
  }
  out += escapeRe(path.slice(last));
  return { re: new RegExp(`^${out}/?$`), names };
}

/** Does the URL match the pattern? Returns path parameters (`:id`) or null. */
export function matchUrl(pattern: string, isRegex: boolean, urlStr: string): Record<string, string> | null {
  let url: URL;
  try { url = new URL(urlStr); } catch { return null; }

  if (isRegex) {
    let re: RegExp;
    try { re = new RegExp(pattern); } catch { return null; }
    const m = re.exec(url.href);
    return m ? { ...(m.groups ?? {}) } : null;
  }

  if (!pattern.trim()) return null;
  const p = parsePattern(pattern);
  if (p.scheme && p.scheme !== url.protocol.replace(':', '')) return null;
  if (p.host !== undefined) {
    const hostRe = new RegExp(`^${p.host.split('*').map(escapeRe).join('.*')}$`, 'i'); // * in the host: any characters
    if (!hostRe.test(p.host.includes(':') ? url.host : url.hostname)) return null;
  }
  const { re, names } = compilePath(p.path);
  const m = re.exec(url.pathname);
  if (!m) return null;
  for (const [k, v] of p.query) {
    const actual = url.searchParams.get(k);
    if (actual === null || (v !== '*' && actual !== v)) return null;
  }
  const params: Record<string, string> = {};
  names.forEach((n, i) => { try { params[n] = decodeURIComponent(m[i + 1]); } catch { params[n] = m[i + 1]; } });
  return params;
}

/* ---------- request context ---------- */

export interface RequestContext {
  method: string; url: string; path: string; host: string; origin: string;
  query: Record<string, string>;
  params: Record<string, string>;
  headers: Record<string, string>;
  bodyText: string | null;
  bodyJson: unknown;
}

export function buildContext(req: MockRequest, params: Record<string, string>): RequestContext {
  const u = new URL(req.url);
  const query: Record<string, string> = {};
  u.searchParams.forEach((v, k) => { if (!(k in query)) query[k] = v; });
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(req.headers)) headers[k.toLowerCase()] = v;

  let bodyJson: unknown;
  if (req.body) {
    const ct = headers['content-type'] ?? '';
    try {
      if (/json/i.test(ct) || /^\s*[[{]/.test(req.body)) bodyJson = JSON.parse(req.body);
      else if (/x-www-form-urlencoded/i.test(ct)) bodyJson = Object.fromEntries(new URLSearchParams(req.body));
    } catch { /* the body is not JSON: it stays as text */ }
  }
  return { method: req.method.toUpperCase(), url: u.href, path: u.pathname, host: u.host, origin: u.origin, query, params, headers, bodyText: req.body, bodyJson };
}

const stringify = (v: unknown): string | undefined =>
  v === undefined ? undefined : typeof v === 'string' ? v : v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v);

export function getPath(obj: unknown, path: string): unknown {
  let cur: any = obj;
  for (const k of path.split('.').filter(Boolean)) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = cur[k];
  }
  return cur;
}

/* ---------- conditions ---------- */

export function conditionValue(c: MockCondition, ctx: RequestContext): string | undefined {
  if (c.kind === 'query') return ctx.query[c.key];
  if (c.kind === 'header') return ctx.headers[c.key.toLowerCase()];
  return c.key.trim() ? stringify(getPath(ctx.bodyJson, c.key.trim())) : ctx.bodyText ?? undefined;
}

export function checkConditions(conds: MockCondition[], ctx: RequestContext): boolean {
  return conds.every((c) => {
    const v = conditionValue(c, ctx);
    if (c.op === 'exists') return v !== undefined;
    if (v === undefined) return false;
    if (c.op === 'equals') return v === c.value;
    if (c.op === 'contains') return v.includes(c.value);
    try { return new RegExp(c.value).test(v); } catch { return false; }
  });
}

/* ---------- {{req.*}} substitutions ---------- */

export function makeLookup(ctx: RequestContext, hit: number) {
  return (name: string): string | undefined => {
    if (name === 'hit') return String(hit);
    if (!name.startsWith('req.')) return undefined;
    const [, kind, ...rest] = name.split('.');
    const key = rest.join('.');
    switch (kind) {
      case 'method': return ctx.method;
      case 'url': return ctx.url;
      case 'path': return ctx.path;
      case 'host': return ctx.host;
      case 'origin': return ctx.origin;
      case 'query': return ctx.query[key] ?? '';
      case 'params': return ctx.params[key] ?? '';
      case 'header': return ctx.headers[key.toLowerCase()] ?? '';
      case 'body': return key ? stringify(getPath(ctx.bodyJson, key)) ?? '' : ctx.bodyText ?? '';
      default: return '';
    }
  };
}

/* ---------- decision ---------- */

const STATUS_TEXT: Record<number, string> = {
  200: 'OK', 201: 'Created', 202: 'Accepted', 204: 'No Content', 301: 'Moved Permanently', 302: 'Found', 304: 'Not Modified',
  400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed', 409: 'Conflict',
  422: 'Unprocessable Entity', 429: 'Too Many Requests', 500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout',
};
export const statusText = (s: number) => STATUS_TEXT[s] ?? '';

export type MockDecision =
  | { kind: 'none' }
  | { kind: 'passthrough'; rule: MockRule; delayMs: number }
  | { kind: 'error'; rule: MockRule; delayMs: number }
  | { kind: 'respond'; rule: MockRule; delayMs: number; status: number; statusText: string; headers: Array<[string, string]>; body: string };

export const bodyForbidden = (status: number) => status === 204 || status === 205 || status === 304;

export function validateMockRule(r: MockRule): string | null {
  if (!r.url.trim()) return t('Enter the URL');
  if (r.isRegex) { try { new RegExp(r.url); } catch { return t('Invalid regular expression'); } }
  for (const c of r.conditions) {
    if (c.op === 'regex') { try { new RegExp(c.value); } catch { return t('Invalid regex in the condition "{key}"', { key: c.key }); } }
  }
  if (r.action === 'respond' && !(r.status >= 100 && r.status <= 599)) return t('The status must be between 100 and 599');
  return null;
}

/**
 * The first matching enabled rule → what to do with the request.
 * hits is the per-rule hit counter (mutated: needed for {{hit}}).
 */
export function decide(rules: MockRule[], req: MockRequest, hits: Record<string, number>, rng: Rng): MockDecision {
  const method = req.method.toUpperCase();
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.method !== 'ANY' && rule.method.toUpperCase() !== method) continue;
    const params = matchUrl(rule.url, rule.isRegex, req.url);
    if (!params) continue;
    const ctx = buildContext(req, params);
    if (!checkConditions(rule.conditions, ctx)) continue;

    const hit = (hits[rule.id] = (hits[rule.id] ?? 0) + 1);
    const jitter = rule.jitterMs ? Math.round((rng() * 2 - 1) * rule.jitterMs) : 0;
    const delayMs = Math.max(0, Math.round(rule.delayMs + jitter));
    if (rule.action === 'passthrough') return { kind: 'passthrough', rule, delayMs };
    if (rule.action === 'error') return { kind: 'error', rule, delayMs };

    const resolver = createResolver({ vars: {}, rng, lookup: makeLookup(ctx, hit) });
    const status = Math.min(599, Math.max(200, Math.round(rule.status) || 200));
    const body = bodyForbidden(status) ? '' : resolver.render(rule.body);
    const headers: Array<[string, string]> = rule.headers.filter((h) => h.name.trim()).map((h) => [h.name.trim(), resolver.render(h.value)]);
    if (!headers.some(([n]) => n.toLowerCase() === 'content-type') && body !== '') {
      let json = false;
      try { JSON.parse(body); json = true; } catch { /* not JSON */ }
      headers.push(['Content-Type', json ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8']);
    }
    return { kind: 'respond', rule, delayMs, status, statusText: statusText(status), headers, body };
  }
  return { kind: 'none' };
}

export function siteMatches(sites: string[], hostname: string): boolean {
  if (!sites.length) return true;
  return sites.some((s) => {
    const t = s.trim().toLowerCase();
    if (!t) return false;
    if (t.startsWith('*.')) return hostname === t.slice(2) || hostname.endsWith(t.slice(1));
    return hostname === t;
  });
}
