import { describe, expect, it } from 'vitest';
import { buildContext, checkConditions, decide, makeLookup, matchUrl, siteMatches, validateMockRule } from '../src/shared/mockMatch';
import { newMockRule } from '../src/shared/mocksDefaults';
import { createResolver, seededRng } from '../src/shared/template';

const rule = (p: object) => newMockRule({ url: 'http://localhost:8081/api/users/:id', ...p });
const req = (url: string, o: Partial<{ method: string; headers: Record<string, string>; body: string | null }> = {}) =>
  ({ method: 'GET', headers: {}, body: null, url, ...o });

describe('matchUrl', () => {
  it('full URL with path parameters', () => {
    expect(matchUrl('http://localhost:8081/api/users/:id', false, 'http://localhost:8081/api/users/42')).toEqual({ id: '42' });
    expect(matchUrl('http://localhost:8081/api/users/:id', false, 'http://localhost:8081/api/users/42/')).toEqual({ id: '42' });
    expect(matchUrl('http://localhost:8081/api/users/:id', false, 'http://localhost:8081/api/users')).toBeNull();
    expect(matchUrl('http://localhost:8081/api/users/:id', false, 'https://localhost:8081/api/users/1')).toBeNull();
    expect(matchUrl('http://localhost:8081/api/users/:id', false, 'http://localhost:9000/api/users/1')).toBeNull();
  });
  it('no scheme, no host, no path', () => {
    expect(matchUrl('localhost:8081/api/*', false, 'https://localhost:8081/api/x')).toEqual({});
    expect(matchUrl('localhost:8081/api/*', false, 'https://localhost:8081/api/x/y')).toBeNull(); // * does not cross "/"
    expect(matchUrl('localhost:8081/api/**', false, 'https://localhost:8081/api/x/y')).toEqual({});
    expect(matchUrl('/api/ping', false, 'https://any.host/api/ping')).toEqual({});
    expect(matchUrl('localhost', false, 'http://localhost:3000/whatever/path')).toEqual({});
    expect(matchUrl('localhost:3000', false, 'http://localhost:4000/x')).toBeNull();
    expect(matchUrl('*.example.com/v1/**', false, 'https://api.example.com/v1/a/b')).toEqual({});
    expect(matchUrl('*.example.com/v1/**', false, 'https://example.org/v1/a')).toBeNull();
  });
  it('query in the pattern and a regex with named groups', () => {
    expect(matchUrl('/search?type=user&q=*', false, 'http://x.io/search?q=a&type=user')).toEqual({});
    expect(matchUrl('/search?type=user', false, 'http://x.io/search?type=post')).toBeNull();
    expect(matchUrl('/api/(?<ver>v\\d+)/items', true, 'http://x.io/api/v2/items')).toEqual({ ver: 'v2' });
    expect(matchUrl('(', true, 'http://x.io/')).toBeNull();
    expect(matchUrl('', false, 'http://x.io/')).toBeNull();
  });
  it('decodes parameters', () => {
    expect(matchUrl('/files/:name', false, 'http://x.io/files/a%20b')).toEqual({ name: 'a b' });
  });
});

describe('conditions', () => {
  const ctx = buildContext(req('http://x.io/a?mode=full&n=5', { method: 'POST', headers: { 'X-Token': 'abc' }, body: '{"user":{"name":"Ann","tags":["a","b"]},"n":3}' }), {});
  it('query / header / body (by JSON path)', () => {
    expect(checkConditions([{ kind: 'query', key: 'mode', op: 'equals', value: 'full' }], ctx)).toBe(true);
    expect(checkConditions([{ kind: 'header', key: 'x-token', op: 'contains', value: 'b' }], ctx)).toBe(true);
    expect(checkConditions([{ kind: 'body', key: 'user.name', op: 'equals', value: 'Ann' }], ctx)).toBe(true);
    expect(checkConditions([{ kind: 'body', key: 'user.tags.1', op: 'equals', value: 'b' }], ctx)).toBe(true);
    expect(checkConditions([{ kind: 'body', key: 'n', op: 'regex', value: '^3$' }], ctx)).toBe(true);
    expect(checkConditions([{ kind: 'body', key: 'user.age', op: 'exists', value: '' }], ctx)).toBe(false);
    expect(checkConditions([{ kind: 'query', key: 'mode', op: 'equals', value: 'x' }, { kind: 'query', key: 'n', op: 'exists', value: '' }], ctx)).toBe(false);
    expect(checkConditions([], ctx)).toBe(true);
  });
  it('an urlencoded form is parsed as an object', () => {
    const c = buildContext(req('http://x.io/', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'a=1&b=2' }), {});
    expect(checkConditions([{ kind: 'body', key: 'b', op: 'equals', value: '2' }], c)).toBe(true);
  });
});

describe('decide', () => {
  const rng = seededRng(5);
  it('nothing matches → none; disabled rules and another method are skipped', () => {
    expect(decide([], req('http://localhost:8081/api/users/1'), {}, rng).kind).toBe('none');
    expect(decide([rule({ enabled: false })], req('http://localhost:8081/api/users/1'), {}, rng).kind).toBe('none');
    expect(decide([rule({ method: 'POST' })], req('http://localhost:8081/api/users/1'), {}, rng).kind).toBe('none');
  });
  it('respond: req.* substitutions, hit, default content-type', () => {
    const r = rule({ body: '{"id":"{{req.params.id}}","q":"{{req.query.q|json}}","n":{{hit}},"x":"{{req.body.name}}"}', status: 201 });
    const hits: Record<string, number> = {};
    const d1 = decide([r], req('http://localhost:8081/api/users/7?q=say%20%22hi%22', { method: 'POST', body: '{"name":"Ann"}' }), hits, rng);
    expect(d1.kind).toBe('respond');
    if (d1.kind !== 'respond') return;
    expect(d1.status).toBe(201);
    expect(d1.statusText).toBe('Created');
    expect(JSON.parse(d1.body)).toEqual({ id: '7', q: 'say "hi"', n: 1, x: 'Ann' });
    expect(d1.headers).toContainEqual(['Content-Type', 'application/json; charset=utf-8']);
    const d2 = decide([r], req('http://localhost:8081/api/users/7'), hits, rng);
    expect(d2.kind === 'respond' && JSON.parse(d2.body).n).toBe(2);
  });
  it('an explicit Content-Type is kept; a text body gets text/plain', () => {
    const d = decide([rule({ body: 'hello', headers: [{ name: 'content-type', value: 'text/html' }] })], req('http://localhost:8081/api/users/1'), {}, rng);
    expect(d.kind === 'respond' && d.headers.filter(([n]) => n.toLowerCase() === 'content-type')).toEqual([['content-type', 'text/html']]);
    const t = decide([rule({ body: 'hello' })], req('http://localhost:8081/api/users/1'), {}, rng);
    expect(t.kind === 'respond' && t.headers[0]).toEqual(['Content-Type', 'text/plain; charset=utf-8']);
  });
  it('204 without a body; the status is clamped to 200..599', () => {
    const d = decide([rule({ status: 204, body: 'ignored' })], req('http://localhost:8081/api/users/1'), {}, rng);
    expect(d.kind === 'respond' && d.body).toBe('');
    const e = decide([rule({ status: 100 })], req('http://localhost:8081/api/users/1'), {}, rng);
    expect(e.kind === 'respond' && e.status).toBe(200);
  });
  it('error / passthrough and a delay with jitter', () => {
    expect(decide([rule({ action: 'error' })], req('http://localhost:8081/api/users/1'), {}, rng).kind).toBe('error');
    const p = decide([rule({ action: 'passthrough', delayMs: 500, jitterMs: 100 })], req('http://localhost:8081/api/users/1'), {}, seededRng(1));
    expect(p.kind).toBe('passthrough');
    if (p.kind === 'passthrough') { expect(p.delayMs).toBeGreaterThanOrEqual(400); expect(p.delayMs).toBeLessThanOrEqual(600); }
    const z = decide([rule({ action: 'error', delayMs: 10, jitterMs: 1000 })], req('http://localhost:8081/api/users/1'), {}, seededRng(2));
    expect(z.kind === 'error' && z.delayMs).toBeGreaterThanOrEqual(0);
  });
  it('the first matching rule wins; conditions tell responses apart', () => {
    const a = rule({ name: 'a', conditions: [{ kind: 'query', key: 'admin', op: 'exists', value: '' }], body: 'admin' });
    const b = rule({ name: 'b', body: 'user' });
    const get = (u: string) => { const d = decide([a, b], req(u), {}, rng); return d.kind === 'respond' ? d.body : d.kind; };
    expect(get('http://localhost:8081/api/users/1?admin=1')).toBe('admin');
    expect(get('http://localhost:8081/api/users/1')).toBe('user');
  });
  it('generators work in the body; unknown req.* give an empty string', () => {
    const d = decide([rule({ body: '{{random.uuid}}|{{req.query.none}}|{{req.header.x-a}}' })], req('http://localhost:8081/api/users/1'), {}, rng);
    expect(d.kind === 'respond' && d.body).toMatch(/^[0-9a-f-]{36}\|\|$/);
  });
});

describe('misc', () => {
  it('makeLookup and the json filter in templates', () => {
    const ctx = buildContext(req('http://x.io/p?a=1'), { id: '5' });
    const r = createResolver({ vars: {}, rng: seededRng(1), lookup: makeLookup(ctx, 3) });
    expect(r.render('{{req.method}} {{req.path}} {{req.params.id}} {{hit}} {{"x"}}')).toBe('GET /p 5 3 {{"x"}}');
    expect(createResolver({ vars: { v: 'a"b\n' }, rng: seededRng(1) }).render('{{v|json}}')).toBe('a\\"b\\n');
  });
  it('siteMatches', () => {
    expect(siteMatches([], 'a.io')).toBe(true);
    expect(siteMatches(['a.io'], 'a.io')).toBe(true);
    expect(siteMatches(['a.io'], 'b.io')).toBe(false);
    expect(siteMatches(['*.a.io'], 'x.a.io')).toBe(true);
    expect(siteMatches(['*.a.io'], 'a.io')).toBe(true);
    expect(siteMatches(['*.a.io'], 'evila.io')).toBe(false);
  });
  it('validateMockRule', () => {
    expect(validateMockRule(rule({ url: '' }))).toMatch(/URL/);
    expect(validateMockRule(rule({ isRegex: true, url: '(' }))).toMatch(/regular/i);
    expect(validateMockRule(rule({ status: 700 }))).toMatch(/status/i);
    expect(validateMockRule(rule({ conditions: [{ kind: 'query', key: 'a', op: 'regex', value: '(' }] }))).toMatch(/regex/);
    expect(validateMockRule(rule({}))).toBeNull();
  });
});
