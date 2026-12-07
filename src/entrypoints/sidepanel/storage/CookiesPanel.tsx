import { useEffect, useMemo, useRef, useState } from 'react';
import { browser } from '#imports';
import type { TabContext } from '@/shared/types';
import { listCookies, removeCookie, saveCookie, type Cookie } from '@/shared/cookies';
import {
  draftFromCookie, emptyDraft, fromLocalInput, toLocalInput, type CookieDraft, type SameSite,
} from '@/shared/cookieLogic';
import { useLoader } from '@/ui/hooks';
import { downloadJson, pickJson } from '@/ui/files';
import { t } from '@/shared/i18n';

const idOf = (c: { name: string; domain: string; path: string }) => `${c.name}|${c.domain}|${c.path}`;

export function CookiesPanel({ tab }: { tab: TabContext }) {
  const { data, error, reload } = useLoader(() => listCookies(tab), [tab.tabId, tab.url]);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<{ original?: Cookie; draft: CookieDraft } | null>(null);
  const [msg, setMsg] = useState<{ type: 'error' | 'info'; text: string } | null>(null);

  // Live update when cookies change (including by the page itself).
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    const l = () => { clearTimeout(timer.current); timer.current = setTimeout(reload, 200); };
    browser.cookies.onChanged.addListener(l);
    return () => browser.cookies.onChanged.removeListener(l);
  }, []);

  const cookies = useMemo(() => {
    const q = search.toLowerCase();
    return (data?.cookies ?? [])
      .filter((c) => !q || c.name.toLowerCase().includes(q) || c.value.toLowerCase().includes(q) || c.domain.includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data, search]);

  const run = async (fn: () => Promise<void>, ok?: string) => {
    try { await fn(); setMsg(ok ? { type: 'info', text: ok } : null); reload(); }
    catch (e: any) { setMsg({ type: 'error', text: e.message ?? String(e) }); }
  };

  const onSave = (draft: CookieDraft) =>
    run(async () => { await saveCookie(draft, data?.storeId, editing?.original); setEditing(null); }, t('Saved'));

  const onDelete = (c: Cookie) =>
    run(async () => { await removeCookie(c, data?.storeId); setEditing(null); });

  const onClear = () => {
    if (!data || !confirm(t('Delete all cookies ({n}) of this page?', { n: data.cookies.length }))) return;
    run(async () => { for (const c of data.cookies) await removeCookie(c, data.storeId); setEditing(null); });
  };

  const onExport = () => downloadJson(`cookies-${tab.hostname}.json`, data?.cookies ?? []);

  const onImport = () => run(async () => {
    const json = await pickJson();
    if (json === null) return;
    if (!Array.isArray(json)) throw new Error(t('An array of cookie objects is expected'));
    let ok = 0, fail = 0;
    for (const item of json) {
      try { await saveCookie(draftFromCookie(item), data?.storeId); ok++; } catch { fail++; }
    }
    setMsg({ type: fail ? 'error' : 'info', text: t('Imported: {ok}, failed: {fail}', { ok, fail }) });
  });

  return (
    <div>
      <div className="toolbar">
        <input className="grow" placeholder={t('Search…')} aria-label={t('Search…')} value={search} onChange={(e) => setSearch(e.target.value)} />
        <button onClick={() => setEditing({ draft: emptyDraft(tab.hostname ?? '') })}>{t('+ Add')}</button>
        <button onClick={reload} title={t('Refresh')} aria-label={t('Refresh')}>↻</button>
      </div>
      <div className="toolbar">
        <button onClick={onExport}>{t('Export')}</button>
        <button onClick={onImport}>{t('Import')}</button>
        <button className="danger" onClick={onClear}>{t('Delete all')}</button>
        <span className="muted">{data ? `${cookies.length} / ${data.cookies.length}` : ''}</span>
      </div>

      {error && <div className="error">{error}</div>}
      {msg && <div className={msg.type}>{msg.text}</div>}

      <table className="grid">
        <colgroup><col style={{ width: '30%' }} /><col style={{ width: '40%' }} /><col style={{ width: '30%' }} /></colgroup>
        <thead><tr><th>{t('Name')}</th><th>{t('Value')}</th><th>{t('Flags')}</th></tr></thead>
        <tbody>
          {cookies.map((c) => (
            <tr key={idOf(c)} className={editing?.original && idOf(editing.original) === idOf(c) ? 'sel' : ''}
                onClick={() => setEditing({ original: c, draft: draftFromCookie(c) })} title={c.domain + c.path}>
              <td>{c.name}</td>
              <td className="muted">{c.value}</td>
              <td>
                {c.secure && <span className="badge">S</span>} {c.httpOnly && <span className="badge">H</span>}{' '}
                {c.sameSite && c.sameSite !== 'unspecified' && <span className="badge">{c.sameSite === 'no_restriction' ? 'none' : c.sameSite}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {data && !cookies.length && <div className="empty">{t('No cookies found')}</div>}

      {editing && (
        <CookieEditor
          key={editing.original ? idOf(editing.original) : 'new'}
          initial={editing.draft}
          isNew={!editing.original}
          onSave={onSave}
          onDelete={editing.original ? () => onDelete(editing.original!) : undefined}
          onCancel={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function CookieEditor(props: {
  initial: CookieDraft; isNew: boolean;
  onSave: (d: CookieDraft) => void; onDelete?: () => void; onCancel: () => void;
}) {
  const [d, setD] = useState(props.initial);
  const set = <K extends keyof CookieDraft>(k: K, v: CookieDraft[K]) => setD((p) => ({ ...p, [k]: v }));

  return (
    <div className="panel">
      <div className="field"><span>{t('Name')}</span><input value={d.name} onChange={(e) => set('name', e.target.value)} /></div>
      <div className="field"><span>{t('Value')}</span><textarea style={{ minHeight: 60 }} value={d.value} onChange={(e) => set('value', e.target.value)} /></div>
      <div className="fields2">
        <div className="field"><span>{t('Domain')}</span><input value={d.domain} onChange={(e) => set('domain', e.target.value)} /></div>
        <div className="field"><span>Path</span><input value={d.path} onChange={(e) => set('path', e.target.value)} /></div>
      </div>
      <div className="fields2">
        <div className="field">
          <span>SameSite</span>
          <select value={d.sameSite} onChange={(e) => set('sameSite', e.target.value as SameSite)}>
            <option value="unspecified">{t('not set')}</option><option value="no_restriction">None</option>
            <option value="lax">Lax</option><option value="strict">Strict</option>
          </select>
        </div>
        <div className="field">
          <span>{t('Expires')}</span>
          <input type="datetime-local" disabled={d.session} value={toLocalInput(d.expirationDate)}
                 onChange={(e) => set('expirationDate', fromLocalInput(e.target.value))} />
        </div>
      </div>
      <div className="toolbar">
        <label className="field inline"><input type="checkbox" checked={d.secure} onChange={(e) => set('secure', e.target.checked)} />Secure</label>
        <label className="field inline"><input type="checkbox" checked={d.httpOnly} onChange={(e) => set('httpOnly', e.target.checked)} />HttpOnly</label>
        <label className="field inline"><input type="checkbox" checked={d.hostOnly} onChange={(e) => set('hostOnly', e.target.checked)} />Host-only</label>
        <label className="field inline">
          <input type="checkbox" checked={d.session}
                 onChange={(e) => setD((p) => ({ ...p, session: e.target.checked, expirationDate: e.target.checked ? p.expirationDate : p.expirationDate ?? Math.floor(Date.now() / 1000) + 86400 }))} />
          Session
        </label>
      </div>
      <div className="toolbar">
        <button className="primary" onClick={() => props.onSave(d)}>{props.isNew ? t('Create') : t('Save')}</button>
        <button onClick={props.onCancel}>{t('Cancel')}</button>
        {props.onDelete && <button className="danger" onClick={props.onDelete}>{t('Delete')}</button>}
      </div>
    </div>
  );
}
