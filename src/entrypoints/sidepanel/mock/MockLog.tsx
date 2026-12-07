import { useMemo, useState, type ReactNode } from 'react';
import { newMockRule } from '@/shared/mocksDefaults';
import type { MockCall, MockRule } from '@/shared/types';
import { t } from '@/shared/i18n';

const pretty = (s: string | null | undefined) => {
  if (!s) return '';
  try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return s; }
};

/** A mock from a real request: the same method and path, status, Content-Type and response body. */
export function ruleFromCall(c: MockCall, host: string): MockRule {
  const u = new URL(c.url);
  const ct = c.resHeaders?.['content-type'];
  return newMockRule({
    name: `${c.method} ${u.pathname}`, sites: host ? [host] : [], method: c.method, url: `${u.origin}${u.pathname}`,
    status: c.status || 200, body: pretty(c.resBody) || '', headers: ct ? [{ name: 'Content-Type', value: ct }] : [],
  });
}

export function MockLog({ calls, hint, host, onClear, onMakeRule }: {
  calls: MockCall[];
  /** A note above the log (e.g. about turning recording on). */
  hint?: ReactNode;
  /** The site that goes into "Sites" of a new rule (empty for the server log). */
  host: string;
  onClear: () => void;
  onMakeRule: (r: MockRule) => void;
}) {
  const [filter, setFilter] = useState('');
  const [onlyMocked, setOnlyMocked] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return calls.filter((c) => (!onlyMocked || c.mocked) && (!q || c.url.toLowerCase().includes(q) || c.method.toLowerCase() === q));
  }, [calls, filter, onlyMocked]);
  const sel = calls.find((c) => c.id === selected) ?? null;

  return (
    <div>
      {hint && <div className="muted" style={{ marginBottom: 6 }}>{hint}</div>}
      <div className="toolbar">
        <input className="grow" placeholder={t('Filter: URL or method…')} aria-label={t('Filter: URL or method…')} value={filter} onChange={(e) => setFilter(e.target.value)} />
        <label className="field inline"><input type="checkbox" checked={onlyMocked} onChange={(e) => setOnlyMocked(e.target.checked)} />{t('mocked only')}</label>
        <button onClick={onClear}>{t('Clear')}</button>
      </div>

      <table className="grid">
        <colgroup><col style={{ width: '13%' }} /><col style={{ width: '57%' }} /><col style={{ width: '14%' }} /><col style={{ width: '16%' }} /></colgroup>
        <thead><tr><th>{t('Method')}</th><th>URL</th><th>{t('Status')}</th><th>{t('ms')}</th></tr></thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id} className={c.id === selected ? 'sel' : ''} onClick={() => setSelected(c.id)} title={c.url}>
              <td>{c.method}</td>
              <td>{c.mocked && <span className="badge ok">mock</span>} {c.url.replace(/^https?:\/\//, '')}</td>
              <td className={c.status === 0 || c.status >= 400 ? 'bad' : ''}>{c.status || 'ERR'}</td>
              <td className="muted">{c.ms}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <div className="empty">{t('No requests yet.')}</div>}

      {sel && (
        <div className="panel">
          <div style={{ wordBreak: 'break-all' }}><strong>{sel.method}</strong> {sel.url}</div>
          <div className="muted" style={{ margin: '4px 0' }}>
            {sel.mocked ? t('mocked by the rule "{name}"', { name: sel.ruleName ?? '—' }) : sel.ruleName ? t('passed through by the rule "{name}"', { name: sel.ruleName }) : t('a real request')}
            {sel.error ? ` · ${sel.error}` : ''}
          </div>
          {sel.reqBody && <><div className="muted">{t('Request body')}</div><pre className="calls">{pretty(sel.reqBody)}</pre></>}
          {sel.resBody != null && <><div className="muted">{t('Response ({status})', { status: sel.status })}</div><pre className="calls">{pretty(sel.resBody) || `(${t('empty')})`}</pre></>}
          {sel.resBody == null && !sel.mocked && <div className="muted">{t('The response body was not recorded (binary content, or recording was off).')}</div>}
          <div className="toolbar" style={{ marginTop: 6 }}>
            <button className="primary" onClick={() => onMakeRule(ruleFromCall(sel, host))}>{t('Create a mock from the request')}</button>
            <button onClick={() => navigator.clipboard.writeText(sel.url)}>{t('Copy URL')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
