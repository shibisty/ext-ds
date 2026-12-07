import { browser } from '#imports';
import { broadcast } from '@/shared/messaging';
import { normalizeServerConfig } from '@/shared/mocksDefaults';
import { getMocks, getServerConfig, mocksItem, mockServerItem } from '@/shared/storage';
import type { MockCall, MockServerConfig, ServerStatus } from '@/shared/types';
import { t } from '@/shared/i18n';

/**
 * Native host client (mode B). The host is a Node process that opens a real port.
 * Rules are copied into the host and applied there without calling the extension, so the server
 * answers fast and does not depend on whether the service worker is asleep.
 * While the Native Messaging port is open the browser does not unload the background.
 */
const HOST = 'dev.studio.mock';
const MAX_CALLS = 200;

let port: any = null;
let status: ServerStatus = { state: 'stopped' };
let calls: MockCall[] = [];
let stopping = false;
let lastCfg: MockServerConfig | null = null;
let unwatch: Array<() => void> = [];
let waiter: ((s: ServerStatus) => void) | null = null;
let activityTimer: ReturnType<typeof setTimeout> | undefined;

export const getStatus = () => status;
export const getServerCalls = () => calls;

function setStatus(s: ServerStatus) {
  status = s;
  broadcast('server:changed', { status });
  if ((s.state === 'running' || s.state === 'error') && waiter) { const w = waiter; waiter = null; w(s); }
}

function notifyActivity() {
  if (activityTimer) return;
  activityTimer = setTimeout(() => { activityTimer = undefined; broadcast('server:activity', { count: calls.length }); }, 250);
}

export function clearServerCalls() {
  calls = [];
  notifyActivity();
  return true as const;
}

function translate(raw: string): { text: string; hint?: ServerStatus['hint'] } {
  if (/not found|no such native/i.test(raw)) return { text: t('The native host is not installed'), hint: 'install' };
  if (/forbidden|access to the specified native messaging host/i.test(raw)) return { text: t('The extension is not allowed to use the host: the extension ID differs from the installed one'), hint: 'id' };
  if (/exited|crash/i.test(raw) || !raw) return { text: t('The host process exited (Node.js 20+ is required; run the host by hand to see the error)'), hint: 'install' };
  return { text: raw };
}

function failWith(text: string, hint?: ServerStatus['hint']) {
  stopping = true; // we close the port ourselves: onDisconnect must not overwrite the reason
  try { port?.disconnect(); } catch { /* already closed */ }
  port = null;
  unwatchAll();
  setStatus({ state: 'error', error: text, hint });
}

function unwatchAll() { unwatch.forEach((f) => f()); unwatch = []; }

const post = (msg: unknown) => { try { port?.postMessage(msg); } catch { /* the port is closed */ } };
const runtimeConfig = (c: MockServerConfig) => ({ port: c.port, host: c.host, cors: c.cors, proxyTarget: c.proxyTarget });
const enabledRules = async () => (await getMocks()).rules.filter((r) => r.enabled);

async function sendStart() {
  const cfg = await getServerConfig();
  lastCfg = cfg;
  post({ type: 'start', config: runtimeConfig(cfg), rules: await enabledRules() });
}

function watchChanges() {
  unwatchAll();
  unwatch = [
    mocksItem.watch(async () => post({ type: 'rules', rules: await enabledRules() })),
    mockServerItem.watch(async (raw) => {
      const cfg = normalizeServerConfig(raw);
      const prev = lastCfg;
      lastCfg = cfg;
      if (!prev || prev.port !== cfg.port || prev.host !== cfg.host) {
        // The port or the address changed: the host restarts the server.
        post({ type: 'start', config: runtimeConfig(cfg), rules: await enabledRules() });
      } else if (prev.cors !== cfg.cors || prev.proxyTarget !== cfg.proxyTarget) {
        post({ type: 'config', config: { cors: cfg.cors, proxyTarget: cfg.proxyTarget } });
      }
    }),
  ];
}

function onHostMessage(m: any) {
  switch (m?.type) {
    case 'hello':
      status = { ...status, version: m.version, pid: m.pid };
      void sendStart();
      break;
    case 'status':
      if (m.running) {
        setStatus({ state: 'running', port: m.port, host: m.host, version: status.version, pid: status.pid });
        watchChanges();
      } else if (m.error) {
        // Hosts installed before `code` existed report a busy port only as text.
        const busy = m.code === 'EADDRINUSE' || /in use|занят/i.test(m.error);
        failWith(m.code === 'EADDRINUSE' ? t('Port {port} is in use by another program', { port: m.port ?? '' }) : m.error, busy ? 'port' : undefined);
      }
      break;
    case 'call':
      if (m.call && typeof m.call.url === 'string') {
        calls.unshift(m.call);
        if (calls.length > MAX_CALLS) calls.length = MAX_CALLS;
        notifyActivity();
      }
      break;
    case 'log':
      console.warn('[dev-studio host]', m.text);
      break;
  }
}

function onDisconnect(p: any) {
  const raw = String(p?.error?.message ?? browser.runtime.lastError?.message ?? '');
  const wasStopping = stopping;
  port = null;
  unwatchAll();
  if (wasStopping) return;
  const t = translate(raw);
  setStatus({ state: 'error', error: t.text, hint: t.hint });
}

export async function startServer(): Promise<ServerStatus> {
  if (port) await stopServer();
  const allowed = await browser.permissions.contains({ permissions: ['nativeMessaging'] }).catch(() => false);
  if (!allowed) {
    setStatus({ state: 'error', error: t('The "communicate with native applications" permission is required: press "Start" again and confirm'), hint: 'permission' });
    return status;
  }
  stopping = false;
  setStatus({ state: 'starting' });

  const done = new Promise<ServerStatus>((resolve) => {
    waiter = resolve;
    setTimeout(() => { if (waiter === resolve) { waiter = null; failWith(t('The host did not answer within 8 seconds'), 'install'); resolve(status); } }, 8000);
  });
  try {
    port = browser.runtime.connectNative(HOST);
    port.onMessage.addListener(onHostMessage);
    port.onDisconnect.addListener(onDisconnect);
  } catch (e: any) {
    const t = translate(String(e?.message ?? e));
    failWith(t.text, t.hint);
  }
  return done;
}

export async function stopServer(): Promise<ServerStatus> {
  if (port) {
    stopping = true;
    post({ type: 'stop' });
    try { port.disconnect(); } catch { /* already closed */ }
    port = null;
  }
  unwatchAll();
  setStatus({ state: 'stopped' });
  return status;
}

/** Start together with the browser if enabled in the settings and the permission is already granted. */
export async function autoStartServer() {
  if ((await getServerConfig()).autoStart) await startServer();
}
