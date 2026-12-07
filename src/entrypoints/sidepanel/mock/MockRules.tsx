import { useEffect, useMemo, useState } from 'react';
import { decide, matchUrl, siteMatches, validateMockRule, buildContext, checkConditions } from '@/shared/mockMatch';
import { MOCK_PRESETS, newMockRule, normalizeMocks } from '@/shared/mocksDefaults';
import type { MockAction, MockCondition, MockRule, TabContext } from '@/shared/types';
import { downloadJson, pickJson } from '@/ui/files';
import type { MockCtl } from './MockSection';
import { t } from '@/shared/i18n';

const METHODS = ['ANY', 'GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
const ACTION_LABEL: Record<MockAction, string> = { respond: t('respond'), error: t('network error'), passthrough: t('pass through') };

export function MockRules({ tab, mocks, draft, onDraftUsed }: { tab: TabContext; mocks: MockCtl; draft: MockRule | null; onDraftUsed: () => void }) {
  const { state, update, calls } = mocks;
  const host = tab.hostname ?? '';
  const [editing, setEditing] = useState<MockRule | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [msg, setMsg] = useState<{ type: 'error' | 'info'; text: string } | null>(null);

  useEffect(() => {
    if (!draft) return;
    setEditing(draft);
    setIsNew(true);
    onDraftUsed();
  }, [draft]);

  const hitsOf = (id: string) => calls.filter((c) => c.ruleId === id).length;
  const move = (i: number, d: -1 | 1) => update((s) => {
    const rules = [...s.rules];
    const j = i + d;
    if (j < 0 || j >= rules.length) return s;
    [rules[i], rules[j]] = [rules[j], rules[i]];
    return { ...s, rules };
  });
  const patch = (id: string, p: Partial<MockRule>) => update((s) => ({ ...s, rules: s.rules.map((r) => (r.id === id ? { ...r, ...p } : r)) }));

  const commit = (rule: MockRule) => {
    const err = validateMockRule(rule);
    if (err) return setMsg({ type: 'error', text: err });
    update((s) => ({ ...s, rules: s.rules.some((r) => r.id === rule.id) ? s.rules.map((r) => (r.id === rule.id ? rule : r)) : [...s.rules, rule] }));
    setEditing(null);
    setMsg(null);
  };

  const importRules = async () => {
    try {
      const json = await pickJson();
      if (json === null) return;
      const imported = normalizeMocks({ rules: (Array.isArray(json) ? json : (json as any)?.rules) ?? [] }).rules
        .map((r) => ({ ...r, id: crypto.randomUUID() })).filter((r) => !validateMockRule(r));
      update((s) => ({ ...s, rules: [...s.rules, ...imported] }));
      setMsg({ type: 'info', text: t('Rules imported: {n}', { n: imported.length }) });
    } catch (e: any) { setMsg({ type: 'error', text: e.message }); }
  };

  return (
    <div>
      <div className="toolbar">
        <label className="field inline"><input type="checkbox" checked={state.enabled} onChange={(e) => update((s) => ({ ...s, enabled: e.target.checked }))} />{t('In-page interception')}</label>
        <label className="field inline" title={t('Also log regular page requests together with their responses: a mock can be made from them in one click')}>
          <input type="checkbox" checked={state.recording} onChange={(e) => update((s) => ({ ...s, recording: e.target.checked }))} />{t('Record requests')}
        </label>
        <span className="grow" />
        <button onClick={() => { setEditing(newMockRule({ sites: host ? [host] : [] })); setIsNew(true); }}>{t('+ Rule')}</button>
      </div>
      <div className="toolbar">
        <button disabled={!state.rules.length} onClick={() => downloadJson('mock-rules.json', state.rules)}>{t('Export')}</button>
        <button onClick={importRules}>{t('Import')}</button>
        <span className="muted">{t('The first matching rule wins. fetch and XHR are intercepted.')}</span>
      </div>
      {msg && <div className={msg.type}>{msg.text}</div>}

      {state.rules.map((r, i) => {
        const here = siteMatches(r.sites, host);
        const hits = hitsOf(r.id);
        return (
          <div key={r.id} className="rule" style={{ opacity: state.enabled && r.enabled && here ? 1 : 0.5 }}>
            <input type="checkbox" checked={r.enabled} onChange={(e) => patch(r.id, { enabled: e.target.checked })} />
            <div className="grow" style={{ minWidth: 0, cursor: 'pointer' }} onClick={() => { setEditing(r); setIsNew(false); }}>
              <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <span className="badge">{r.method}</span> <code title={r.url}>{r.url}</code>
              </div>
              <div className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {r.name && <strong>{r.name} · </strong>}
                {r.action === 'respond' ? `→ ${r.status}` : ACTION_LABEL[r.action]}
                {r.delayMs > 0 && ` · ${r.delayMs} ${t('ms')}`}
                {r.conditions.length > 0 && ` · ${t('conditions: {n}', { n: r.conditions.length })}`}{' '}
                <span className="badge">{r.sites.length ? r.sites.join(', ') : t('all sites')}</span>{' '}
                {!here && <span className="badge warn">{t('not for this site')}</span>}
                {hits > 0 && <span className="badge ok" title={t('Hits in the log of this page')}>{hits}×</span>}
              </div>
            </div>
            <button aria-label={t('Move up')} style={{ padding: '0 6px' }} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
            <button aria-label={t('Move down')} style={{ padding: '0 6px' }} disabled={i === state.rules.length - 1} onClick={() => move(i, 1)}>↓</button>
            <button aria-label={t('Delete')} className="danger" style={{ padding: '0 6px' }} onClick={() => update((s) => ({ ...s, rules: s.rules.filter((x) => x.id !== r.id) }))}>✕</button>
          </div>
        );
      })}
      {!state.rules.length && <div className="empty">{t('No rules. Create a rule, or turn "Record requests" on and make a mock from the log.')}</div>}

      {editing && <RuleEditor key={editing.id} initial={editing} isNew={isNew} host={host} onSave={commit} onCancel={() => { setEditing(null); setMsg(null); }} onDuplicate={(r) => { setEditing({ ...r, id: crypto.randomUUID(), name: r.name ? `${r.name} ${t('(copy)')}` : '' }); setIsNew(true); }} />}

      <div className="muted" style={{ marginTop: 10 }}>
        {t('Mocks do not work for requests made by page elements themselves')} (<code>&lt;script&gt;</code>, <code>&lt;img&gt;</code>, CSS): {t('use the Redirects section for those.')}{' '}
        {t('iframes, WebSocket and EventSource are not intercepted.')}
      </div>
    </div>
  );
}

function RuleEditor({ initial, isNew, host, onSave, onCancel, onDuplicate }: {
  initial: MockRule; isNew: boolean; host: string;
  onSave: (r: MockRule) => void; onCancel: () => void; onDuplicate: (r: MockRule) => void;
}) {
  const [r, setR] = useState(initial);
  const set = <K extends keyof MockRule>(k: K, v: MockRule[K]) => setR((p) => ({ ...p, [k]: v }));
  const [testUrl, setTestUrl] = useState(() => (/^https?:\/\//.test(initial.url) && !initial.url.includes(':') ? initial.url : ''));
  const [testBody, setTestBody] = useState('');

  const setCond = (i: number, p: Partial<MockCondition>) => set('conditions', r.conditions.map((c, j) => (j === i ? { ...c, ...p } : c)));

  const sample = testUrl.trim() || `http://${host || 'localhost'}/`;
  const preview = useMemo(() => {
    const method = r.method === 'ANY' ? 'GET' : r.method;
    const req = { method, url: sample, headers: (testBody.trim() ? { 'content-type': 'application/json' } : {}) as Record<string, string>, body: testBody.trim() || null };
    let valid = true;
    try { new URL(sample); } catch { valid = false; }
    if (!valid) return { urlOk: false as const };
    const params = matchUrl(r.url, r.isRegex, sample);
    const condOk = params ? checkConditions(r.conditions, buildContext(req, params)) : false;
    // For the response preview the rule is "opened" to any request, so that the body can be checked even without a URL match.
    const open = { ...r, enabled: true, url: '**', isRegex: false, method: 'ANY', conditions: [] as MockCondition[] };
    const d = decide([open], req, {}, Math.random);
    return { urlOk: true as const, matched: !!params, condOk, decision: d };
  }, [r, sample, testBody]);

  const bodyLooksJson = /^\s*[[{]/.test(r.body);
  let jsonState: 'ok' | 'bad' | null = null;
  if (preview.urlOk && preview.decision.kind === 'respond' && bodyLooksJson) {
    try { JSON.parse(preview.decision.body); jsonState = 'ok'; } catch { jsonState = 'bad'; }
  }

  return (
    <div className="panel">
      <div className="field"><span>{t('Name (optional)')}</span><input value={r.name} onChange={(e) => set('name', e.target.value)} /></div>

      <div className="fields2">
        <div className="field">
          <span>{t('Method')}</span>
          <select value={r.method} onChange={(e) => set('method', e.target.value)}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select>
        </div>
        <div className="field">
          <span>{t('Action')}</span>
          <select value={r.action} onChange={(e) => set('action', e.target.value as MockAction)}>
            <option value="respond">{t('respond from the rule')}</option>
            <option value="error">{t('simulate a network failure')}</option>
            <option value="passthrough">{t('pass through (with a delay)')}</option>
          </select>
        </div>
      </div>

      <div className="field">
        <span>{r.isRegex ? t('Regex over the full URL (named groups are available as {{req.params.name}})') : t('URL: [scheme://][host[:port]]/path with :param, * (segment), ** (tail)')}</span>
        <input value={r.url} spellCheck={false} placeholder="localhost:8081/api/users/:id" onChange={(e) => set('url', e.target.value)} />
      </div>
      <label className="field inline"><input type="checkbox" checked={r.isRegex} onChange={(e) => set('isRegex', e.target.checked)} />{t('Regular expression')}</label>
      <div className="field">
        <span>{t('Sites where the rule works (comma-separated; empty = everywhere; "*.example.com")')}</span>
        <div className="row" style={{ gap: 6 }}>
          <input className="grow" value={r.sites.join(', ')} placeholder={t('all sites')} onChange={(e) => set('sites', e.target.value.split(',').map((s) => s.trim()).filter(Boolean))} />
          <button onClick={() => set('sites', host ? [host] : [])}>{t('this one')}</button>
          <button onClick={() => set('sites', [])}>{t('all')}</button>
        </div>
      </div>

      <div className="toolbar" style={{ marginBottom: 4 }}>
        <strong className="grow">{t('Conditions (all must hold)')}</strong>
        <button onClick={() => set('conditions', [...r.conditions, { kind: 'query', key: '', op: 'equals', value: '' }])}>{t('+ Condition')}</button>
      </div>
      {r.conditions.map((c, i) => (
        <div key={i} className="row" style={{ gap: 4, marginBottom: 4 }}>
          <select value={c.kind} onChange={(e) => setCond(i, { kind: e.target.value as MockCondition['kind'] })}>
            <option value="query">query</option><option value="header">header</option><option value="body">body</option>
          </select>
          <input style={{ width: 90 }} value={c.key} placeholder={c.kind === 'body' ? 'user.name' : t('name')} onChange={(e) => setCond(i, { key: e.target.value })} />
          <select value={c.op} onChange={(e) => setCond(i, { op: e.target.value as MockCondition['op'] })}>
            <option value="equals">=</option><option value="contains">{t('contains')}</option><option value="regex">regex</option><option value="exists">{t('exists')}</option>
          </select>
          <input className="grow" style={{ minWidth: 0 }} disabled={c.op === 'exists'} value={c.value} onChange={(e) => setCond(i, { value: e.target.value })} />
          <button aria-label={t('Delete')} className="danger" style={{ padding: '0 6px' }} onClick={() => set('conditions', r.conditions.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}

      {r.action === 'respond' && (
        <>
          <div className="fields2">
            <div className="field"><span>{t('Status')}</span><input type="number" min={100} max={599} value={r.status} onChange={(e) => set('status', Number(e.target.value))} /></div>
            <div className="field">
              <span>{t('Response template')}</span>
              <select value="" onChange={(e) => {
                const p = MOCK_PRESETS[Number(e.target.value)];
                if (p) setR((x) => ({ ...x, status: p.status, body: p.body, headers: p.headers ?? [] }));
              }}>
                <option value="">{t('— choose —')}</option>
                {MOCK_PRESETS.map((p, i) => <option key={p.label} value={i}>{t(p.label)}</option>)}
              </select>
            </div>
          </div>

          <div className="toolbar" style={{ marginBottom: 4 }}>
            <strong className="grow">{t('Response headers')}</strong>
            <button onClick={() => set('headers', [...r.headers, { name: '', value: '' }])}>{t('+ Header')}</button>
          </div>
          {r.headers.map((h, i) => (
            <div key={i} className="row" style={{ gap: 4, marginBottom: 4 }}>
              <input style={{ width: 120 }} value={h.name} placeholder="Name" onChange={(e) => set('headers', r.headers.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <input className="grow" style={{ minWidth: 0 }} value={h.value} placeholder="value" onChange={(e) => set('headers', r.headers.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
              <button aria-label={t('Delete')} className="danger" style={{ padding: '0 6px' }} onClick={() => set('headers', r.headers.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
          <div className="muted" style={{ margin: '2px 0 6px' }}>{t('Content-Type is set automatically (JSON or text) unless given.')}</div>

          <div className="field">
            <span>
              {t('Body (template):')} {'{{req.params.id}}'} {'{{req.query.q}}'} {'{{req.body.name}}'} {'{{req.header.x}}'} {'{{hit}}'} {'{{random.uuid}}'} · {t('the |json filter inside strings')}
            </span>
            <textarea value={r.body} spellCheck={false} style={{ minHeight: 140 }} onChange={(e) => set('body', e.target.value)} />
          </div>
          {jsonState === 'ok' && <div className="info">{t('✓ Valid JSON after substitution')}</div>}
          {jsonState === 'bad' && <div className="error">{t('✗ Invalid JSON after substitution (check quotes and commas; pass values with quotes through |json)')}</div>}
        </>
      )}

      <div className="fields2">
        <div className="field"><span>{t('Delay, ms')}</span><input type="number" min={0} value={r.delayMs} onChange={(e) => set('delayMs', Math.max(0, Number(e.target.value)))} /></div>
        <div className="field"><span>{t('± jitter, ms')}</span><input type="number" min={0} value={r.jitterMs} onChange={(e) => set('jitterMs', Math.max(0, Number(e.target.value)))} /></div>
      </div>

      <details className="panel" style={{ background: 'var(--bg)' }} open>
        <summary><strong>{t('Test')}</strong></summary>
        <div className="field" style={{ marginTop: 6 }}>
          <span>{t('Test request ({method})', { method: r.method === 'ANY' ? 'GET' : r.method })}</span>
          <input value={testUrl} spellCheck={false} placeholder="http://localhost:8081/api/users/42?x=1" onChange={(e) => setTestUrl(e.target.value)} />
        </div>
        <div className="field"><span>{t('Request body (JSON, optional)')}</span><textarea style={{ minHeight: 44 }} value={testBody} spellCheck={false} onChange={(e) => setTestBody(e.target.value)} /></div>
        {!preview.urlOk && <div className="error">{t('Enter an absolute URL')}</div>}
        {preview.urlOk && testUrl.trim() && (
          preview.matched
            ? (preview.condOk ? <div className="info">{t('✓ The rule will fire')}</div> : <div style={{ color: 'var(--warn)' }}>{t('The URL matches, but the conditions do not hold')}</div>)
            : <div style={{ color: 'var(--warn)' }}>{t('The URL does not match the pattern')}</div>
        )}
        {preview.urlOk && preview.decision.kind === 'respond' && (
          <div style={{ marginTop: 6 }}>
            <div><strong>{preview.decision.status}</strong> {preview.decision.statusText} · {t('delay {ms} ms', { ms: preview.decision.delayMs })}</div>
            {preview.decision.headers.map(([n, v]) => <div key={n} className="muted"><code>{n}: {v}</code></div>)}
            <pre style={{ margin: '4px 0 0', maxHeight: 160, overflow: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>{preview.decision.body || t('(empty body)')}</pre>
          </div>
        )}
      </details>

      <div className="toolbar" style={{ marginTop: 8 }}>
        <button className="primary" onClick={() => onSave(r)}>{isNew ? t('Create') : t('Save')}</button>
        <button onClick={onCancel}>{t('Cancel')}</button>
        {!isNew && <button onClick={() => onDuplicate(r)}>{t('Duplicate')}</button>}
      </div>
    </div>
  );
}
