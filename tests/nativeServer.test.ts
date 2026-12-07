import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { MockHttpServer, type ServerOptions } from '../native-host/src/server';
import { newMockRule } from '../src/shared/mocksDefaults';
import type { MockCall, MockRule } from '../src/shared/types';

const rule = (p: Partial<MockRule>) => newMockRule({ url: '/api/users/:id', ...p });

async function withServer<T>(rules: MockRule[], opts: Partial<ServerOptions>, fn: (base: string, calls: MockCall[], srv: MockHttpServer) => Promise<T>): Promise<T> {
  const calls: MockCall[] = [];
  const srv = new MockHttpServer((c) => calls.push(c));
  srv.setRules(rules);
  const addr = await srv.start({ port: 0, host: '127.0.0.1', cors: true, proxyTarget: '', ...opts });
  try { return await fn(`http://127.0.0.1:${addr.port}`, calls, srv); } finally { await srv.stop(); }
}

/** A real "backend" for the proxy test: returns what it received. */
async function withUpstream<T>(fn: (base: string) => Promise<T>): Promise<T> {
  const up = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      res.writeHead(201, { 'Content-Type': 'application/json', 'X-Up': 'yes', 'Access-Control-Allow-Origin': 'https://upstream.example' });
      res.end(JSON.stringify({ method: req.method, url: req.url, host: req.headers.host, body: Buffer.concat(chunks).toString() }));
    });
  });
  await new Promise<void>((r) => up.listen(0, '127.0.0.1', r));
  try { return await fn(`http://127.0.0.1:${(up.address() as AddressInfo).port}`); }
  finally { up.closeAllConnections?.(); await new Promise((r) => up.close(r)); }
}

describe('MockHttpServer', () => {
  it('answers by a rule: path parameters, content-type, the {{hit}} counter', async () => {
    await withServer([rule({ body: '{"id":"{{req.params.id}}","n":{{hit}}}' })], {}, async (base, calls) => {
      const r1 = await fetch(`${base}/api/users/7`);
      expect(r1.status).toBe(200);
      expect(r1.headers.get('content-type')).toContain('application/json');
      expect(await r1.json()).toEqual({ id: '7', n: 1 });
      expect(await (await fetch(`${base}/api/users/8`)).json()).toEqual({ id: '8', n: 2 });
      expect(calls).toHaveLength(2);
      expect(calls[0]).toMatchObject({ method: 'GET', status: 200, mocked: true });
    });
  });

  it('reads the request body and conditions', async () => {
    const echo = rule({ url: '/api/echo', method: 'POST', body: '{"name":"{{req.body.name|json}}"}', status: 201 });
    const deny = rule({ url: '/api/echo', method: 'POST', status: 403, body: '{}', conditions: [{ kind: 'header', key: 'x-deny', op: 'exists', value: '' }] });
    await withServer([deny, echo], {}, async (base) => {
      const ok = await fetch(`${base}/api/echo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'А "кавычки"' }) });
      expect(ok.status).toBe(201);
      expect(await ok.json()).toEqual({ name: 'А "кавычки"' });
      const no = await fetch(`${base}/api/echo`, { method: 'POST', headers: { 'x-deny': '1' }, body: '{}' });
      expect(no.status).toBe(403);
    });
  });

  it('CORS: Origin echo, preflight without a rule, Private Network Access; rule headers are not overwritten', async () => {
    await withServer([rule({ body: 'x' })], {}, async (base) => {
      const r = await fetch(`${base}/api/users/1`, { headers: { Origin: 'https://app.example' } });
      expect(r.headers.get('access-control-allow-origin')).toBe('https://app.example');
      expect(r.headers.get('access-control-allow-credentials')).toBe('true');

      const pre = await fetch(`${base}/api/anything`, {
        method: 'OPTIONS',
        headers: { Origin: 'https://app.example', 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'x-a, content-type', 'Access-Control-Request-Private-Network': 'true' },
      });
      expect(pre.status).toBe(204);
      expect(pre.headers.get('access-control-allow-methods')).toBe('PUT');
      expect(pre.headers.get('access-control-allow-headers')).toBe('x-a, content-type');
      expect(pre.headers.get('access-control-allow-private-network')).toBe('true');
    });
    await withServer([rule({ headers: [{ name: 'Access-Control-Allow-Origin', value: 'https://fixed.example' }] })], {}, async (base) => {
      const r = await fetch(`${base}/api/users/1`, { headers: { Origin: 'https://other.example' } });
      expect(r.headers.get('access-control-allow-origin')).toBe('https://fixed.example');
    });
    await withServer([rule({})], { cors: false }, async (base) => {
      const r = await fetch(`${base}/api/users/1`, { headers: { Origin: 'https://app.example' } });
      expect(r.headers.get('access-control-allow-origin')).toBeNull();
    });
  });

  it('no rule → 404 with an explanation; the request is logged as "no rule"', async () => {
    await withServer([], {}, async (base, calls) => {
      const r = await fetch(`${base}/nope`);
      expect(r.status).toBe(404);
      expect(await r.json()).toMatchObject({ error: 'no mock rule', method: 'GET' });
      expect(calls[0]).toMatchObject({ status: 404, mocked: false });
    });
  });

  it('simulated connection reset and delay', async () => {
    await withServer([rule({ url: '/boom', action: 'error' }), rule({ url: '/slow', delayMs: 180, body: 'ok' })], {}, async (base, calls) => {
      await expect(fetch(`${base}/boom`)).rejects.toThrow();
      expect(calls.find((c) => c.url.endsWith('/boom'))).toMatchObject({ status: 0, mocked: true });
      const t = Date.now();
      expect(await (await fetch(`${base}/slow`)).text()).toBe('ok');
      expect(Date.now() - t).toBeGreaterThanOrEqual(170);
    });
  });

  it('204 without a body, HEAD without a body', async () => {
    await withServer([rule({ url: '/empty', status: 204, body: 'ignored' }), rule({ url: '/doc', body: 'hello' })], {}, async (base) => {
      const r = await fetch(`${base}/empty`);
      expect(r.status).toBe(204);
      expect(await r.text()).toBe('');
      const h = await fetch(`${base}/doc`, { method: 'HEAD' });
      expect(h.status).toBe(200);
      expect(h.headers.get('content-length')).toBe('5');
      expect(await h.text()).toBe('');
    });
  });

  it('proxy: requests without a rule go to the backend with path, query and body; CORS is replaced with ours', async () => {
    await withUpstream(async (upstream) => {
      await withServer([], { proxyTarget: `${upstream}/base` }, async (base, calls) => {
        const r = await fetch(`${base}/x?y=1`, { method: 'POST', body: 'payload', headers: { Origin: 'https://app.example' } });
        expect(r.status).toBe(201);
        expect(r.headers.get('x-up')).toBe('yes');
        expect(r.headers.get('access-control-allow-origin')).toBe('https://app.example');
        const j = await r.json();
        expect(j).toMatchObject({ method: 'POST', url: '/base/x?y=1', body: 'payload' });
        expect(j.host).toBe(new URL(upstream).host);
        expect(calls[0]).toMatchObject({ status: 201, mocked: false });
        expect(calls[0].resBody).toContain('/base/x?y=1');
      });
    });
  });

  it('passthrough goes to the proxy; without a proxy: 502', async () => {
    await withUpstream(async (upstream) => {
      await withServer([rule({ url: '/p', action: 'passthrough' })], { proxyTarget: upstream }, async (base, calls) => {
        expect((await fetch(`${base}/p`)).status).toBe(201);
        expect(calls[0].ruleName).toBe('/p');
      });
    });
    await withServer([rule({ url: '/p', action: 'passthrough' })], {}, async (base) => {
      expect((await fetch(`${base}/p`)).status).toBe(502);
    });
  });

  it('the service address /__devstudio, rules updated on the fly', async () => {
    await withServer([], {}, async (base, _calls, srv) => {
      expect(await (await fetch(`${base}/__devstudio`)).json()).toEqual({ ok: true, rules: 0 });
      expect((await fetch(`${base}/api/users/1`)).status).toBe(404);
      srv.setRules([rule({ body: 'hi' }), rule({ enabled: false, url: '/off' })]);
      expect(await (await fetch(`${base}/api/users/1`)).text()).toBe('hi');
      expect((await fetch(`${base}/off`)).status).toBe(404); // disabled rules are not loaded
    });
  });

  it('a busy port gives EADDRINUSE; after stop() the port is free', async () => {
    const a = new MockHttpServer(() => {});
    const addr = await a.start({ port: 0, host: '127.0.0.1', cors: true, proxyTarget: '' });
    const b = new MockHttpServer(() => {});
    await expect(b.start({ port: addr.port, host: '127.0.0.1', cors: true, proxyTarget: '' })).rejects.toThrow();
    await a.stop();
    const c = new MockHttpServer(() => {});
    await c.start({ port: addr.port, host: '127.0.0.1', cors: true, proxyTarget: '' });
    await c.stop();
    expect(a.running).toBe(false);
  });
});
