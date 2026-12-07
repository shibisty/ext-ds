import { useEffect, useRef, useState } from 'react';
import { browser } from '#imports';
import { normalizeServerConfig } from '@/shared/mocksDefaults';
import { sendRequest } from '@/shared/messaging';
import { getServerConfig, mockServerItem } from '@/shared/storage';
import type { MockCall, MockRule, MockServerConfig, ServerStatus } from '@/shared/types';
import { MockLog } from './MockLog';
import { t } from '@/shared/i18n';

const STATE_LABEL = { stopped: t('stopped'), starting: t('starting…'), running: t('running'), error: t('error') } as const;

function Cmd({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="row" style={{ gap: 6, margin: '4px 0' }}>
      <code style={{ flex: 1, wordBreak: 'break-all', userSelect: 'all' }}>{text}</code>
      <button onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1000); } catch { /* the clipboard is unavailable */ } }}>{done ? '✓' : t('copy')}</button>
    </div>
  );
}

export function ServerPanel({ status, calls, onClearCalls, onMakeRule }: {
  status: ServerStatus; calls: MockCall[]; onClearCalls: () => void; onMakeRule: (r: MockRule) => void;
}) {
  const [cfg, setCfg] = useState<MockServerConfig | null>(null);
  const ref = useRef<MockServerConfig | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    getServerConfig().then((c) => { if (alive) { ref.current = c; setCfg(c); } });
    return () => { alive = false; };
  }, []);

  const update = (p: Partial<MockServerConfig>) => {
    if (!ref.current) return;
    const next = normalizeServerConfig({ ...ref.current, ...p });
    ref.current = next;
    setCfg(next);
    mockServerItem.setValue(next).catch(() => {}); // a running server picks the changes up by itself
  };

  const start = async () => {
    setMsg(null);
    setBusy(true);
    try {
      // The permission must be requested right in the click handler.
      const ok = await browser.permissions.request({ permissions: ['nativeMessaging'] });
      if (!ok) { setMsg(t('The host cannot be started without the "communicate with native applications" permission.')); return; }
      await sendRequest('server:start');
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  };
  const stop = async () => { setBusy(true); try { await sendRequest('server:stop'); } finally { setBusy(false); } };

  const url = status.port ? `http://${status.host === '0.0.0.0' ? 'localhost' : status.host}:${status.port}` : '';
  const running = status.state === 'running';
  const extId = browser.runtime.id;
  const firefox = !!import.meta.env.FIREFOX;
  const showHelp = status.hint === 'install' || status.hint === 'id';

  if (!cfg) return <div className="empty">{t('Loading…')}</div>;

  return (
    <div>
      <div className="panel" style={{ marginTop: 0 }}>
        <div className="row" style={{ gap: 8 }}>
          <span className={`badge ${running ? 'ok' : status.state === 'error' ? 'warn' : ''}`}>● {STATE_LABEL[status.state]}</span>
          {running && <code>{url}</code>}
          {running && <button onClick={() => navigator.clipboard.writeText(url)}>{t('copy')}</button>}
          <span className="grow" />
          {running || status.state === 'starting'
            ? <button disabled={busy} onClick={stop}>{t('Stop')}</button>
            : <button className="primary" disabled={busy} onClick={start}>{t('Start')}</button>}
        </div>
        {running && <div className="muted" style={{ marginTop: 4 }}>{t('host')} v{status.version} · pid {status.pid} · {t('check:')} <code>{url}/__devstudio</code></div>}
        {status.state === 'error' && <div className="error">{status.error}</div>}
        {status.hint === 'port' && <div className="muted">{t('Choose another port below: the server restarts by itself.')}</div>}
        {msg && <div className="error">{msg}</div>}
      </div>

      {(showHelp || status.state === 'stopped') && (
        <details className="panel" open={showHelp}>
          <summary><strong>{t('Installing the host')}</strong> {t('(once; Node.js 20+ is required)')}</summary>
          <div className="muted" style={{ margin: '6px 0' }}>
            {t('An extension cannot open a port itself, so the server runs in a small Node process started by the browser. Run this in the project folder:')}
          </div>
          {firefox
            ? <Cmd text="npm run install:host -- --browser firefox" />
            : <Cmd text={`npm run install:host -- --browser chrome --chrome-id ${extId}`} />}
          <div className="muted">
            {firefox ? `${t('Extension ID:')} dev-studio@local.dev. ` : <>{t('ID of this extension:')} <code>{extId}</code>. {t('For Edge/Brave/Chromium replace')} <code>chrome</code> {t('with')} <code>edge</code> / <code>brave</code> / <code>chromium</code>. {t('If the ID changed (the extension was loaded from another folder), run the command again.')}{' '}</>}
            {t('No browser restart is needed. To remove:')} <code>npm run uninstall:host</code>.
          </div>
        </details>
      )}

      <h4 style={{ margin: '12px 0 6px' }}>{t('Settings')}</h4>
      <div className="fields2">
        <div className="field"><span>{t('Port')}</span><input type="number" min={0} max={65535} value={cfg.port} onChange={(e) => update({ port: Number(e.target.value) })} /></div>
        <div className="field">
          <span>{t('Listen on')}</span>
          <select value={cfg.host} onChange={(e) => update({ host: e.target.value })}>
            <option value="127.0.0.1">{t('127.0.0.1: this computer only')}</option>
            <option value="localhost">localhost</option>
            <option value="0.0.0.0">{t('0.0.0.0: the whole network')}</option>
          </select>
        </div>
      </div>
      {cfg.host === '0.0.0.0' && <div style={{ color: 'var(--warn)', marginBottom: 6 }}>{t('The server will be reachable by other devices on your network without a password.')}</div>}
      <label className="field inline"><input type="checkbox" checked={cfg.cors} onChange={(e) => update({ cors: e.target.checked })} />{t('Automatic CORS (including preflight and Private Network Access)')}</label>
      <div className="field">
        <span>{t('Send requests without a rule to (optional; otherwise 404)')}</span>
        <input value={cfg.proxyTarget} placeholder="https://api.example.com" spellCheck={false} onChange={(e) => update({ proxyTarget: e.target.value })} />
      </div>
      {cfg.proxyTarget.trim() && cfg.cors && (
        <div style={{ color: 'var(--warn)', marginBottom: 6 }}>
          {t('Careful: while the server is running, any site in the browser can call its port and, with CORS on, also read the response.')}{' '}
          {t('With a proxy this gives a foreign page access to a backend only you can reach (VPN, internal network). Do not leave such a server running needlessly.')}
        </div>
      )}
      <label className="field inline"><input type="checkbox" checked={cfg.autoStart} onChange={(e) => update({ autoStart: e.target.checked })} />{t('Start together with the browser')}</label>

      <div className="muted" style={{ margin: '6px 0' }}>
        {t('The server answers by all enabled rules of the "Rules" tab (the "Sites" field is ignored). Rules without a host suit the server better,')}{' '}
        {t('for example')} <code>/api/users/:id</code>: {t('a rule with')} <code>localhost:8081</code> {t('will not fire for a request to')} <code>127.0.0.1:8081</code>.{' '}
        {t('For page requests to really reach the server, turn "In-page interception" off: otherwise the page answers by itself.')}
      </div>

      <h4 style={{ margin: '12px 0 6px' }}>{t('Server log ({n})', { n: calls.length })}</h4>
      <MockLog calls={calls} host="" onClear={onClearCalls} onMakeRule={onMakeRule} />
    </div>
  );
}
