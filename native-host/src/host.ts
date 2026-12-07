/// <reference types="node" />
import fs from 'node:fs';
import { normalizeMocks } from '../../src/shared/mocksDefaults';
import type { MockCall, MockRule } from '../../src/shared/types';
import { encodeMessage, FrameDecoder, MAX_TO_BROWSER } from './framing';
import { MockHttpServer, type ServerOptions } from './server';

const VERSION = '0.1.0';
const major = Number(process.versions.node.split('.')[0]);
if (major < 20) {
  process.stderr.write(`Dev Studio host requires Node.js 20 or newer (current: ${process.version})\n`);
  process.exit(1);
}

function explain(e: any, port?: number): string {
  if (e?.code === 'EADDRINUSE') return `Port ${port} is already in use by another process`;
  if (e?.code === 'EACCES') return `No permission for port ${port} (ports below 1024 require privileges)`;
  if (e?.code === 'EADDRNOTAVAIL') return 'The listen address is not available on this machine';
  return String(e?.message ?? e);
}

/* ---------------- extension mode (Native Messaging) ---------------- */

function runNative() {
  // stdout belongs to the protocol: no stray console.log may corrupt it.
  console.log = (...a: unknown[]) => console.error(...a);

  const send = (msg: any) => {
    let buf = encodeMessage(msg);
    if (buf.length > MAX_TO_BROWSER && msg.type === 'call') {
      const call = { ...msg.call, resBody: null, reqBody: null, error: [msg.call.error, 'body not sent: too large'].filter(Boolean).join(' ') };
      buf = encodeMessage({ ...msg, call });
    }
    if (buf.length <= MAX_TO_BROWSER) process.stdout.write(buf);
  };

  const server = new MockHttpServer((call: MockCall) => send({ type: 'call', call }), (text) => send({ type: 'log', text }));
  let current: ServerOptions | null = null;

  async function start(config: ServerOptions, rules: MockRule[]) {
    try {
      await server.stop();
      server.setRules(rules);
      const addr = await server.start(config);
      current = config;
      send({ type: 'status', running: true, port: addr.port, host: addr.address });
    } catch (e) {
      current = null;
      // `code` lets the extension show its own translated text for well-known failures.
      send({ type: 'status', running: false, error: explain(e, config.port), code: (e as any)?.code, port: config.port });
    }
  }

  async function onMessage(m: any) {
    switch (m?.type) {
      case 'start': return start(m.config, m.rules ?? []);
      case 'rules': return server.setRules(m.rules ?? []);
      case 'config': return server.updateOptions({ cors: m.config?.cors, proxyTarget: m.config?.proxyTarget });
      case 'stop': current = null; await server.stop(); return send({ type: 'status', running: false });
      case 'ping': return send({ type: 'pong', running: server.running, port: current?.port });
    }
  }

  const shutdown = async () => { await server.stop(); process.exit(0); };
  const decoder = new FrameDecoder();
  process.stdin.on('data', (chunk: Buffer) => {
    try { for (const m of decoder.push(chunk)) void onMessage(m); }
    catch (e: any) { send({ type: 'log', text: `Protocol error: ${e.message}` }); }
  });
  process.stdin.on('end', shutdown); // the browser closed the port: exit
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  send({ type: 'hello', version: VERSION, pid: process.pid, node: process.version });
}

/* ---------------- standalone mode (no browser: CI, terminal) ---------------- */

function runStandalone(args: string[]) {
  const val = (name: string, d?: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : d; };
  if (args.includes('--help')) {
    console.log(`Dev Studio mock server (standalone mode)

  node host.cjs --standalone --rules rules.json [--port 8081] [--host 127.0.0.1] [--cors] [--proxy https://api.real.com] [--watch]

  --rules   rules file: an array or an object {rules: [...]}, exported from the extension (Mock → Export)
  --cors    automatic CORS headers and preflight responses
  --proxy   where to send requests that match no rule
  --watch   re-read the rules file when it changes`);
    process.exit(0);
  }

  const rulesFile = val('--rules');
  const port = Number(val('--port', '8081'));
  const hostName = val('--host', '127.0.0.1')!;
  const load = (): MockRule[] => {
    if (!rulesFile) return [];
    const json = JSON.parse(fs.readFileSync(rulesFile, 'utf8'));
    return normalizeMocks({ rules: Array.isArray(json) ? json : json.rules }).rules;
  };

  const server = new MockHttpServer((c) => {
    const tag = c.mocked ? `mock: ${c.ruleName ?? 'auto'}` : c.ruleName ? `pass: ${c.ruleName}` : 'no rule';
    console.log(`${c.method.padEnd(6)} ${c.url.replace(/^http:\/\//, '')} → ${c.status || 'ERR'} (${tag}) ${c.ms}ms`);
  }, (t) => console.error(t));

  try { server.setRules(load()); } catch (e: any) { console.error(`Could not read the rules: ${e.message}`); process.exit(1); }
  server.start({ port, host: hostName, cors: args.includes('--cors'), proxyTarget: val('--proxy', '')! })
    .then((a) => console.log(`Dev Studio mock → http://${a.address}:${a.port}/  (Ctrl+C to stop)`))
    .catch((e) => { console.error(explain(e, port)); process.exit(1); });

  if (args.includes('--watch') && rulesFile) {
    let t: ReturnType<typeof setTimeout> | undefined;
    fs.watch(rulesFile, () => {
      clearTimeout(t);
      t = setTimeout(() => {
        try { server.setRules(load()); console.log('Rules reloaded'); } catch (e: any) { console.error(`Error in the rules file: ${e.message}`); }
      }, 150);
    });
  }
  const stop = async () => { await server.stop(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

const args = process.argv.slice(2);
if (args.includes('--standalone') || args.includes('--help')) runStandalone(args);
else runNative();
