import { useEffect, useRef, useState } from 'react';
import { browser } from '#imports';
import { openSidePanel } from '@/ui/panel';
import { sendRequest, sendToTab } from '@/shared/messaging';
import { useActiveTab } from '@/ui/useActiveTab';
import { useLoader } from '@/ui/hooks';
import { siteMatches } from '@/shared/mockMatch';
import { getMocks, mocksItem } from '@/shared/storage';
import { t } from '@/shared/i18n';


export function App() {
  const { tab } = useActiveTab();
  // The window id is fetched in advance: sidePanel.open() must be called right in the click handler,
  // any await before it may "lose" the user gesture.
  const windowIdRef = useRef<number>();
  const headers = useLoader(() => sendRequest('headers:get'), []);
  const redirects = useLoader(() => sendRequest('redirects:get'), []);
  const colors = useLoader(() => sendRequest('colors:list'), []);
  const forms = useLoader(() => sendRequest('forms:get'), []);
  const mocks = useLoader(() => getMocks(), []);
  const server = useLoader(() => sendRequest('server:status'), []);
  const rec = useLoader(() => sendRequest('tests:draft:get'), []);
  const [recError, setRecError] = useState<string | null>(null);
  const [fillMsg, setFillMsg] = useState<string | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (tab) windowIdRef.current = tab.windowId;
  }, [tab]);

  function openSidebar() {
    openSidePanel(windowIdRef.current).catch(() => {}).finally(() => window.close());
  }

  const state = headers.data?.state;
  const active = state?.rules.filter((r) => r.enabled && (r.scope === 'global' || r.tabId === tab?.tabId)).length ?? 0;
  const toggleHeaders = async (enabled: boolean) => {
    if (!state) return;
    await sendRequest('headers:save', { state: { ...state, enabled } });
    headers.reload();
  };

  // Eyedropper from the popup: the popup closes when it loses focus, so the pick happens on the page itself (over a tab screenshot).
  const pick = async () => {
    const res = await sendRequest('colors:pickOnPage', { tabId: tab?.tabId });
    if (res.ok) window.close(); else setPickError(res.error ?? t('Could not start the eyedropper'));
  };
  const copyColor = async (hex: string) => {
    try { await navigator.clipboard.writeText(hex); setCopied(hex); setTimeout(() => setCopied(null), 1000); } catch { /* the clipboard is unavailable */ }
  };

  const fillForms = async () => {
    if (!tab) return;
    try {
      const r = await sendToTab(tab.tabId, 'forms:fill', {});
      const n = r.filled + r.smartFilled;
      setFillMsg(n || r.missing ? `${t('Filled:')} ${n}${r.missing ? `, ${t('not found: {n}', { n: r.missing })}` : ''}` : t('No mappings for this site: set them up in the side panel → Forms'));
    } catch { setFillMsg(t('The page does not respond: reload it')); }
  };
  const setProfile = async (id: string) => {
    if (!forms.data) return;
    await sendRequest('forms:save', { state: { ...forms.data, activeProfileId: id } });
    forms.reload();
  };

  const mState = mocks.data;
  const mActive = mState?.rules.filter((r) => r.enabled && siteMatches(r.sites, tab?.hostname ?? '')).length ?? 0;
  const toggleMocks = async (enabled: boolean) => {
    if (!mState) return;
    await mocksItem.setValue({ ...mState, enabled });
    mocks.reload();
  };

  const toggleRecord = async () => {
    setRecError(null);
    try {
      if (rec.data) await sendRequest('tests:record:stop');
      else if (tab) await sendRequest('tests:record:start', { tabId: tab.tabId });
      rec.reload();
    } catch (e: any) { setRecError(e.message); }
  };

  const srv = server.data;
  const stopServer = async () => { await sendRequest('server:stop'); server.reload(); };

  const rState = redirects.data?.state;
  const rActive = rState?.rules.filter((r) => r.enabled && (r.scope === 'global' || r.tabId === tab?.tabId)).length ?? 0;
  const toggleRedirects = async (enabled: boolean) => {
    if (!rState) return;
    await sendRequest('redirects:save', { state: { ...rState, enabled } });
    redirects.reload();
  };

  return (
    <div style={{ width: 300, padding: 12 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <strong>Dev Studio</strong>
        <button className="icon-btn" style={{ marginLeft: 'auto' }} title={t('Settings: language, theme, accessibility')} aria-label={t('Settings: language, theme, accessibility')} onClick={() => { browser.runtime.openOptionsPage(); window.close(); }}>⚙</button>
        <span className={`badge ${tab?.injectable ? 'ok' : 'warn'}`}>{tab?.injectable ? t('page available') : t('page unavailable')}</span>
      </div>
      <div className="muted" style={{ margin: '4px 0 10px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {tab?.hostname ?? tab?.url ?? '—'}
      </div>

      <button className="primary" style={{ width: '100%' }} onClick={openSidebar}>{t('Open the side panel')}</button>

      <div className="row" style={{ justifyContent: 'space-between', margin: '12px 0 6px' }}>
        <label className="row">
          <input type="checkbox" checked={state?.enabled ?? false} disabled={!state} onChange={(e) => toggleHeaders(e.target.checked)} />
          {t('Header rules')}
        </label>
        <span className="badge">{t('active: {n}', { n: active })}</span>
      </div>

      <div className="row" style={{ justifyContent: 'space-between', margin: '6px 0' }}>
        <label className="row">
          <input type="checkbox" checked={rState?.enabled ?? false} disabled={!rState} onChange={(e) => toggleRedirects(e.target.checked)} />
          {t('Redirects')}
        </label>
        <span className="badge">{t('active: {n}', { n: rActive })}</span>
      </div>

      <div className="row" style={{ justifyContent: 'space-between', margin: '6px 0' }}>
        <label className="row">
          <input type="checkbox" checked={mState?.enabled ?? false} disabled={!mState} onChange={(e) => toggleMocks(e.target.checked)} />
          Mock API
        </label>
        <span className="badge">{t('active: {n}', { n: mActive })}</span>
      </div>

      {srv && srv.state !== 'stopped' && (
        <div className="row" style={{ justifyContent: 'space-between', margin: '6px 0' }}>
          <span className="row" style={{ gap: 6 }}>
            <span className={`badge ${srv.state === 'running' ? 'ok' : 'warn'}`}>●</span>
            {srv.state === 'running' ? `${t('Server')} :${srv.port}` : srv.state === 'starting' ? t('The server is starting…') : t('Server error')}
          </span>
          {srv.state === 'running' && <button onClick={stopServer}>{t('Stop')}</button>}
        </div>
      )}

      <div className="row" style={{ margin: '10px 0 4px' }}>
        <button style={{ flex: 1 }} disabled={!tab?.injectable} onClick={pick}>{t('⌖ Eyedropper')}</button>
      </div>
      {pickError && <div style={{ color: 'var(--err)', fontSize: 12 }}>{pickError}</div>}
      {!!colors.data?.length && (
        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', margin: '6px 0' }}>
          {colors.data.slice(0, 8).map((c) => (
            <button key={c.hex} title={copied === c.hex ? t('Copied') : t('{hex}: copy', { hex: c.hex })} aria-label={t('{hex}: copy', { hex: c.hex })} onClick={() => copyColor(c.hex)}
                    style={{ width: 24, height: 24, padding: 0, background: c.hex, outline: copied === c.hex ? '2px solid var(--ok)' : undefined }} />
          ))}
        </div>
      )}

      <div className="row" style={{ margin: '8px 0 2px', gap: 6 }}>
        <select style={{ flex: 1, minWidth: 0 }} value={forms.data?.activeProfileId ?? ''} disabled={!forms.data} onChange={(e) => setProfile(e.target.value)}>
          {forms.data?.profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button disabled={!tab?.injectable} onClick={fillForms}>{t('Fill in')}</button>
      </div>
      {fillMsg && <div className="muted" style={{ fontSize: 12 }}>{fillMsg}</div>}

      <div className="row" style={{ margin: '8px 0 2px', gap: 6 }}>
        <button style={{ flex: 1 }} className={rec.data ? 'danger' : ''} disabled={!rec.data && !tab?.injectable} onClick={toggleRecord}>
          {rec.data ? t('⏹ Finish recording ({n})', { n: rec.data.steps.length }) : t('● Record a test')}
        </button>
      </div>
      {recError && <div style={{ color: 'var(--err)', fontSize: 12 }}>{recError}</div>}
    </div>
  );
}
