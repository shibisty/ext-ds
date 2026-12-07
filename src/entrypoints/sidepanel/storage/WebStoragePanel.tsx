import { useMemo, useState } from 'react';
import { sendToTab } from '@/shared/messaging';
import type { TabContext, WebStorageArea } from '@/shared/types';
import { useLoader } from '@/ui/hooks';
import { downloadJson, pickJson } from '@/ui/files';
import { t } from '@/shared/i18n';

/** If the value is JSON, returns a pretty-printed version, otherwise null. */
function prettyJson(s: string): string | null {
  try {
    const v = JSON.parse(s);
    return typeof v === 'object' && v !== null ? JSON.stringify(v, null, 2) : null;
  } catch { return null; }
}

export function WebStoragePanel({ tab, area }: { tab: TabContext; area: WebStorageArea }) {
  const { data, error, reload } = useLoader(() => sendToTab(tab.tabId, 'webstorage:getAll', { area }), [tab.tabId, area]);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<{ originalKey?: string; key: string; value: string } | null>(null);
  const [msg, setMsg] = useState<{ type: 'error' | 'info'; text: string } | null>(null);

  const entries = useMemo(() => {
    const q = search.toLowerCase();
    return (data ?? []).filter((e) => !q || e.key.toLowerCase().includes(q) || e.value.toLowerCase().includes(q));
  }, [data, search]);

  const run = async (fn: () => Promise<void>, ok?: string) => {
    try { await fn(); setMsg(ok ? { type: 'info', text: ok } : null); reload(); }
    catch (e: any) { setMsg({ type: 'error', text: e.message ?? String(e) }); }
  };

  const save = () => run(async () => {
    if (!editing || !editing.key) throw new Error(t('Enter the key'));
    if (editing.originalKey !== undefined && editing.originalKey !== editing.key) {
      await sendToTab(tab.tabId, 'webstorage:remove', { area, key: editing.originalKey });
    }
    await sendToTab(tab.tabId, 'webstorage:set', { area, key: editing.key, value: editing.value });
    setEditing({ ...editing, originalKey: editing.key });
  }, t('Saved'));

  const remove = () => run(async () => {
    if (editing?.originalKey === undefined) return setEditing(null);
    await sendToTab(tab.tabId, 'webstorage:remove', { area, key: editing.originalKey });
    setEditing(null);
  });

  const clear = () => {
    if (!confirm(t('Clear {area}Storage ({n} keys)?', { area, n: data?.length ?? 0 }))) return;
    run(async () => { await sendToTab(tab.tabId, 'webstorage:clear', { area }); setEditing(null); });
  };

  const exportAll = () => downloadJson(`${area}Storage-${tab.hostname}.json`, Object.fromEntries((data ?? []).map((e) => [e.key, e.value])));

  const importAll = () => run(async () => {
    const json = await pickJson();
    if (json === null) return;
    if (typeof json !== 'object' || Array.isArray(json)) throw new Error(t('An object {key: value} is expected'));
    const n = await sendToTab(tab.tabId, 'webstorage:import', { area, entries: json as Record<string, string> });
    setMsg({ type: 'info', text: t('Keys imported: {n}', { n }) });
  });

  return (
    <div>
      <div className="toolbar">
        <input className="grow" placeholder={t('Search…')} aria-label={t('Search…')} value={search} onChange={(e) => setSearch(e.target.value)} />
        <button onClick={() => setEditing({ key: '', value: '' })}>{t('+ Add')}</button>
        <button onClick={reload} title={t('Refresh')} aria-label={t('Refresh')}>↻</button>
      </div>
      <div className="toolbar">
        <button onClick={exportAll}>{t('Export')}</button>
        <button onClick={importAll}>{t('Import')}</button>
        <button className="danger" onClick={clear}>{t('Clear')}</button>
        <span className="muted">{data ? `${entries.length} / ${data.length}` : ''}</span>
      </div>

      {error && <div className="error">{error}{'\n'}{t('If the extension was installed recently, reload the page.')}</div>}
      {msg && <div className={msg.type}>{msg.text}</div>}

      <table className="grid">
        <colgroup><col style={{ width: '35%' }} /><col style={{ width: '65%' }} /></colgroup>
        <thead><tr><th>{t('Key')}</th><th>{t('Value')}</th></tr></thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.key} className={editing?.originalKey === e.key ? 'sel' : ''}
                onClick={() => setEditing({ originalKey: e.key, key: e.key, value: e.value })}>
              <td>{e.key}</td><td className="muted">{e.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {data && !entries.length && <div className="empty">{t('Empty')}</div>}

      {editing && (
        <div className="panel">
          <div className="field"><span>{t('Key')}</span><input value={editing.key} onChange={(e) => setEditing({ ...editing, key: e.target.value })} /></div>
          <div className="field">
            <span>{t('Value')}</span>
            <textarea value={editing.value} onChange={(e) => setEditing({ ...editing, value: e.target.value })} />
          </div>
          <div className="toolbar">
            <button className="primary" onClick={save}>{t('Save')}</button>
            <button onClick={() => { const p = prettyJson(editing.value); if (p) setEditing({ ...editing, value: p }); else setMsg({ type: 'error', text: t('The value is not a JSON object or array') }); }}>
              {t('Format JSON')}
            </button>
            <button onClick={() => setEditing(null)}>{t('Close')}</button>
            {editing.originalKey !== undefined && <button className="danger" onClick={remove}>{t('Delete')}</button>}
          </div>
        </div>
      )}
    </div>
  );
}
