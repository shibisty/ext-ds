import { useEffect, useState } from 'react';
import { sendToTab } from '@/shared/messaging';
import type { IdbRecord, IdbStoreInfo, TabContext } from '@/shared/types';
import { useLoader } from '@/ui/hooks';
import { downloadJson, pickJson } from '@/ui/files';
import { t } from '@/shared/i18n';

const PAGE = 50;
const show = (v: unknown) => JSON.stringify(v);
/** A key/value typed by the user: valid JSON or, for a key, just a string. */
const parseLoose = (s: string) => { try { return JSON.parse(s); } catch { return s; } };

export function IdbPanel({ tab }: { tab: TabContext }) {
  const dbs = useLoader(() => sendToTab(tab.tabId, 'idb:databases'), [tab.tabId, tab.url]);
  const [db, setDb] = useState('');
  const [store, setStore] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (dbs.data && !dbs.data.some((d) => d.name === db)) { setDb(dbs.data[0]?.name ?? ''); setStore(''); }
  }, [dbs.data]);

  const schema = useLoader(
    () => (db ? sendToTab(tab.tabId, 'idb:schema', { db }) : Promise.resolve([] as IdbStoreInfo[])),
    [tab.tabId, db],
  );
  const info = schema.data?.find((s) => s.name === store);

  const deleteDb = async () => {
    if (!confirm(t('Delete the whole database "{db}"?', { db }))) return;
    try {
      const r = await sendToTab(tab.tabId, 'idb:deleteDb', { db });
      setMsg(r.blocked ? t('The deletion is pending: the page holds a connection to the database. Reload the page.') : t('The database was deleted'));
      setStore(''); dbs.reload();
    } catch (e: any) { setMsg(e.message); }
  };

  return (
    <div>
      <div className="toolbar">
        <select className="grow" value={db} onChange={(e) => { setDb(e.target.value); setStore(''); }}>
          {!dbs.data?.length && <option value="">{t('— no databases —')}</option>}
          {dbs.data?.map((d) => <option key={d.name} value={d.name}>{d.name} (v{d.version})</option>)}
        </select>
        <button onClick={() => { dbs.reload(); schema.reload(); }} title={t('Refresh')} aria-label={t('Refresh')}>↻</button>
        <button className="danger" disabled={!db} onClick={deleteDb}>{t('Delete DB')}</button>
      </div>

      {(dbs.error || schema.error) && <div className="error">{dbs.error ?? schema.error}{'\n'}{t('If the extension was installed recently, reload the page.')}</div>}
      {msg && <div className="info">{msg}</div>}
      {dbs.data && !dbs.data.length && <div className="empty">{t('The page has no IndexedDB')}</div>}

      {schema.data && schema.data.length > 0 && (
        <table className="grid">
          <colgroup><col style={{ width: '40%' }} /><col style={{ width: '20%' }} /><col style={{ width: '40%' }} /></colgroup>
          <thead><tr><th>{t('Store')}</th><th>{t('Records')}</th><th>{t('keyPath / indexes')}</th></tr></thead>
          <tbody>
            {schema.data.map((s) => (
              <tr key={s.name} className={s.name === store ? 'sel' : ''} onClick={() => setStore(s.name)}
                  title={s.indexes.map((i) => i.name).join(', ')}>
                <td>{s.name}</td><td>{s.count}</td>
                <td className="muted">{s.keyPath === null ? (s.autoIncrement ? 'auto' : 'out-of-line') : show(s.keyPath)}{s.indexes.length ? ` · ${s.indexes.length} idx` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {info && <StoreView key={db + store} tab={tab} db={db} info={info} onChanged={schema.reload} />}
    </div>
  );
}

function StoreView({ tab, db, info, onChanged }: { tab: TabContext; db: string; info: IdbStoreInfo; onChanged: () => void }) {
  const [offset, setOffset] = useState(0);
  const [filterInput, setFilterInput] = useState('');
  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState<{ isNew: boolean; keyText: string; valueText: string } | null>(null);
  const [msg, setMsg] = useState<{ type: 'error' | 'info'; text: string } | null>(null);

  const page = useLoader(
    () => sendToTab(tab.tabId, 'idb:records', { db, store: info.name, offset, limit: PAGE, filter }),
    [tab.tabId, db, info.name, offset, filter],
  );
  const inline = info.keyPath !== null;
  const total = page.data?.total ?? 0;

  const after = () => { page.reload(); onChanged(); };
  const run = async (fn: () => Promise<void>, ok?: string) => {
    try { await fn(); setMsg(ok ? { type: 'info', text: ok } : null); after(); }
    catch (e: any) { setMsg({ type: 'error', text: e.message ?? String(e) }); }
  };

  const edit = (r: IdbRecord) => setEditing({ isNew: false, keyText: show(r.key), valueText: JSON.stringify(r.value, null, 2) });

  const save = () => run(async () => {
    if (!editing) return;
    let value: unknown;
    try { value = JSON.parse(editing.valueText); } catch { throw new Error(t('The value is not valid JSON')); }
    const key = editing.keyText.trim() ? parseLoose(editing.keyText) : undefined;
    if (!inline && !info.autoIncrement && key === undefined) throw new Error(t('This store requires a key'));
    await sendToTab(tab.tabId, 'idb:put', { db, store: info.name, records: [{ key, value }] });
    setEditing(null);
  }, t('Saved'));

  const remove = () => run(async () => {
    await sendToTab(tab.tabId, 'idb:delete', { db, store: info.name, key: parseLoose(editing!.keyText) });
    setEditing(null);
  });

  const clear = () => {
    if (!confirm(t('Clear "{name}" ({n} records)?', { name: info.name, n: info.count }))) return;
    run(async () => { await sendToTab(tab.tabId, 'idb:clear', { db, store: info.name }); setEditing(null); setOffset(0); });
  };

  const exportAll = () => run(async () => {
    const all = await sendToTab(tab.tabId, 'idb:records', { db, store: info.name, offset: 0, limit: 1_000_000 });
    downloadJson(`${db}.${info.name}.json`, { db, store: info.name, records: all.records });
  });

  const importAll = () => run(async () => {
    const json = (await pickJson()) as { records?: IdbRecord[] } | IdbRecord[] | null;
    if (json === null) return;
    const records = Array.isArray(json) ? json : json.records;
    if (!Array.isArray(records)) throw new Error(t('{records: [...]} or an array of records is expected'));
    const n = await sendToTab(tab.tabId, 'idb:put', { db, store: info.name, records });
    setMsg({ type: 'info', text: t('Records imported: {n}', { n }) });
  });

  return (
    <div className="panel">
      <div className="toolbar">
        <strong className="grow">{info.name}</strong>
        <button onClick={() => setEditing({ isNew: true, keyText: '', valueText: '{}' })}>{t('+ Record')}</button>
      </div>
      <form className="toolbar" onSubmit={(e) => { e.preventDefault(); setOffset(0); setFilter(filterInput); }}>
        <input className="grow" placeholder={t('Filter by key/value…')} aria-label={t('Filter by key/value…')} value={filterInput} onChange={(e) => setFilterInput(e.target.value)} />
        <button type="submit">{t('Find')}</button>
      </form>
      <div className="toolbar">
        <button onClick={exportAll}>{t('Export')}</button>
        <button onClick={importAll}>{t('Import')}</button>
        <button className="danger" onClick={clear}>{t('Clear')}</button>
      </div>

      {page.error && <div className="error">{page.error}</div>}
      {msg && <div className={msg.type}>{msg.text}</div>}

      <table className="grid">
        <colgroup><col style={{ width: '30%' }} /><col style={{ width: '70%' }} /></colgroup>
        <thead><tr><th>{t('Key')}</th><th>{t('Value')}</th></tr></thead>
        <tbody>
          {page.data?.records.map((r, i) => (
            <tr key={i} className={editing && !editing.isNew && editing.keyText === show(r.key) ? 'sel' : ''} onClick={() => edit(r)}>
              <td>{show(r.key)}</td><td className="muted">{show(r.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {page.data && !page.data.records.length && <div className="empty">{t('No records')}</div>}

      <div className="toolbar" style={{ marginTop: 8 }}>
        <button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>←</button>
        <span className="muted">{total ? t('{from}–{to} of {total}', { from: offset + 1, to: Math.min(offset + PAGE, total), total }) : '0'}</span>
        <button disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>→</button>
      </div>

      {editing && (
        <div className="panel" style={{ background: 'var(--bg)' }}>
          {(!inline || !editing.isNew) && (
            <div className="field">
              <span>{t('Key (JSON)')}{editing.isNew && info.autoIncrement ? ` ${t('(empty = auto-increment)')}` : ''}</span>
              <input value={editing.keyText} disabled={!editing.isNew || inline}
                     onChange={(e) => setEditing({ ...editing, keyText: e.target.value })} />
            </div>
          )}
          <div className="field">
            <span>{t('Value (JSON; Date, Map, Set, bytes as {"$t": …})')}</span>
            <textarea value={editing.valueText} onChange={(e) => setEditing({ ...editing, valueText: e.target.value })} />
          </div>
          <div className="toolbar">
            <button className="primary" onClick={save}>{t('Save')}</button>
            <button onClick={() => setEditing(null)}>{t('Close')}</button>
            {!editing.isNew && <button className="danger" onClick={remove}>{t('Delete')}</button>}
          </div>
        </div>
      )}
    </div>
  );
}
