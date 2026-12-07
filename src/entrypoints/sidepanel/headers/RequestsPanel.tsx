import { useEffect, useMemo, useState } from 'react';
import { onEvent, sendRequest } from '@/shared/messaging';
import { getSettings, updateSettings } from '@/shared/storage';
import type { HeaderKV, HeaderRule, RequestSummary, TabContext } from '@/shared/types';
import { useLoader } from '@/ui/hooks';
import { t } from '@/shared/i18n';

const shortUrl = (u: string) => {
  try { const x = new URL(u); return x.host + x.pathname + x.search; } catch { return u; }
};

export function RequestsPanel({ tab, onCreateRule }: { tab: TabContext; onCreateRule: (d: Partial<HeaderRule>) => void }) {
  const list = useLoader(() => sendRequest('requests:list', { tabId: tab.tabId }), [tab.tabId]);
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [type, setType] = useState('');
  const [preserve, setPreserve] = useState(false);

  useEffect(() => onEvent('requests:updated', (e) => { if (e.tabId === tab.tabId) list.reload(); }), [tab.tabId]);
  useEffect(() => { getSettings().then((s) => setPreserve(s.preserveLog)); }, []);

  const detail = useLoader(
    () => (selected ? sendRequest('requests:get', { tabId: tab.tabId, id: selected }) : Promise.resolve(null)),
    [selected, list.data],
  );

  const types = useMemo(() => [...new Set((list.data ?? []).map((r) => r.type))].sort(), [list.data]);
  const rows = useMemo(() => {
    const q = filter.toLowerCase();
    return (list.data ?? []).filter(
      (r) => (!type || r.type === type) && (!q || r.url.toLowerCase().includes(q) || r.method.toLowerCase() === q || String(r.status ?? '') === q),
    );
  }, [list.data, filter, type]);

  const togglePreserve = async (v: boolean) => {
    setPreserve(v);
    await updateSettings({ preserveLog: v });
  };

  const statusClass = (r: RequestSummary) => (r.error || (r.status ?? 0) >= 400 ? 'warn' : 'ok');
  const d = detail.data;

  return (
    <div>
      <div className="toolbar">
        <input className="grow" placeholder={t('Filter: URL, method, status…')} aria-label={t('Filter: URL, method, status…')} value={filter} onChange={(e) => setFilter(e.target.value)} />
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">{t('all types')}</option>
          {types.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      <div className="toolbar">
        <button onClick={async () => { await sendRequest('requests:clear', { tabId: tab.tabId }); setSelected(null); }}>{t('Clear')}</button>
        <label className="field inline"><input type="checkbox" checked={preserve} onChange={(e) => togglePreserve(e.target.checked)} />{t('Preserve on navigation')}</label>
        <span className="muted">{rows.length} / {list.data?.length ?? 0}</span>
      </div>

      {list.error && <div className="error">{list.error}</div>}

      <table className="grid">
        <colgroup><col style={{ width: '14%' }} /><col style={{ width: '50%' }} /><col style={{ width: '12%' }} /><col style={{ width: '12%' }} /><col style={{ width: '12%' }} /></colgroup>
        <thead><tr><th>{t('Method')}</th><th>URL</th><th>{t('Status')}</th><th>{t('Type')}</th><th>{t('ms')}</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={r.id === selected ? 'sel' : ''} onClick={() => setSelected(r.id)} title={r.url}>
              <td>{r.method}</td>
              <td>{shortUrl(r.url)}</td>
              <td className={statusClass(r) === 'warn' ? 'bad' : ''}>{r.error ? 'ERR' : r.status ?? '…'}{r.fromCache ? ' ⚡' : ''}</td>
              <td className="muted">{r.type}</td>
              <td className="muted">{r.durationMs ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {list.data && !rows.length && (
        <div className="empty">{t('No requests. Reload the page: the log is written while the extension is running.')}</div>
      )}

      {d && (
        <div className="panel">
          <div style={{ wordBreak: 'break-all' }}><strong>{d.method}</strong> {d.url}</div>
          <div className="muted" style={{ margin: '4px 0 8px' }}>
            {d.statusLine ?? (d.status ? `HTTP ${d.status}` : '')}
            {d.error ? ` · ${t('error')}: ${d.error}` : ''}{d.ip ? ` · ${d.ip}` : ''}{d.initiator ? ` · ${t('from')} ${d.initiator}` : ''}
            {d.redirectUrl ? ` · ${t('redirect')} → ${d.redirectUrl}` : ''}
          </div>
          <HeadersTable title={t('Request headers')} headers={d.requestHeaders}
            onRule={(h) => onCreateRule({ kind: 'request', header: h.name, value: h.value, urlFilter: shortUrl(d.url).split('?')[0] })} />
          <HeadersTable title={t('Response headers')} headers={d.responseHeaders}
            onRule={(h) => onCreateRule({ kind: 'response', header: h.name, value: h.value, urlFilter: shortUrl(d.url).split('?')[0] })} />
          <div className="toolbar">
            <button onClick={() => navigator.clipboard.writeText(d.url)}>{t('Copy URL')}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function HeadersTable({ title, headers, onRule }: { title: string; headers?: HeaderKV[]; onRule: (h: HeaderKV) => void }) {
  return (
    <div style={{ marginBottom: 8 }}>
      <div className="muted" style={{ margin: '6px 0 2px' }}>{title}{headers ? ` (${headers.length})` : ''}</div>
      {!headers?.length ? <div className="muted">—</div> : (
        <table className="grid">
          <colgroup><col style={{ width: '34%' }} /><col style={{ width: '56%' }} /><col style={{ width: '10%' }} /></colgroup>
          <tbody>
            {headers.map((h, i) => (
              <tr key={i} style={{ cursor: 'default' }}>
                <td title={h.name}>{h.name}</td>
                <td className="muted" title={h.value}>{h.value}</td>
                <td><button style={{ padding: '0 6px' }} title={t('Create a rule for this header')} aria-label={t('Create a rule for this header')} onClick={() => onRule(h)}>⚙</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
