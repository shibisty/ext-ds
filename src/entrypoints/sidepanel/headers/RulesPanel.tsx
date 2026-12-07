import { useEffect, useState } from 'react';
import { sendRequest } from '@/shared/messaging';
import { ALL_RESOURCE_TYPES, newRule, validateRule } from '@/shared/headerRules';
import type { HeaderOp, HeaderRule, HeadersState, TabContext } from '@/shared/types';
import { useLoader } from '@/ui/hooks';
import { downloadJson, pickJson } from '@/ui/files';
import { t } from '@/shared/i18n';

const COMMON = [
  'User-Agent', 'Accept', 'Accept-Language', 'Authorization', 'Cache-Control', 'Content-Type', 'Cookie', 'Origin',
  'Referer', 'X-Requested-With', 'Access-Control-Allow-Origin', 'Access-Control-Allow-Headers', 'Content-Security-Policy',
  'X-Frame-Options', 'Set-Cookie', 'Cache-Control',
];

const describe = (r: HeaderRule) =>
  `${r.kind === 'request' ? '→' : '←'} ${r.op} ${r.header}${r.op === 'remove' ? '' : ` = ${r.value}`}`;

export function RulesPanel({ tab, draft, onDraftConsumed }: {
  tab: TabContext; draft: Partial<HeaderRule> | null; onDraftConsumed: () => void;
}) {
  const q = useLoader(() => sendRequest('headers:get'), []);
  const [editing, setEditing] = useState<HeaderRule | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [msg, setMsg] = useState<{ type: 'error' | 'info'; text: string } | null>(null);

  // A rule created from the request list ("⚙").
  useEffect(() => {
    if (!draft) return;
    setEditing(newRule({ scope: 'tab', tabId: tab.tabId, ...draft }));
    setIsNew(true);
    onDraftConsumed();
  }, [draft]);

  const state = q.data?.state;
  const errors = q.data?.errors ?? {};

  const save = async (next: HeadersState) => {
    try {
      const res = await sendRequest('headers:save', { state: next });
      const n = Object.keys(res.errors).length;
      setMsg(n ? { type: 'error', text: t('Rules not applied: {n}', { n }) } : null);
    } catch (e: any) { setMsg({ type: 'error', text: e.message }); }
    q.reload();
  };

  const update = (id: string, patch: Partial<HeaderRule>) =>
    state && save({ ...state, rules: state.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)) });

  const move = (i: number, d: -1 | 1) => {
    if (!state) return;
    const rules = [...state.rules];
    const j = i + d;
    if (j < 0 || j >= rules.length) return;
    [rules[i], rules[j]] = [rules[j], rules[i]];
    save({ ...state, rules });
  };

  const commit = (rule: HeaderRule) => {
    if (!state) return;
    const err = validateRule(rule);
    if (err) return setMsg({ type: 'error', text: err });
    const exists = state.rules.some((r) => r.id === rule.id);
    save({ ...state, rules: exists ? state.rules.map((r) => (r.id === rule.id ? rule : r)) : [...state.rules, rule] });
    setEditing(null);
  };

  const importRules = async () => {
    try {
      const json = await pickJson();
      if (json === null || !state) return;
      if (!Array.isArray(json)) throw new Error(t('An array of rules is expected'));
      const rules = json
        .map((r) => newRule({ ...r, id: crypto.randomUUID(), scope: 'global', tabId: undefined }))
        .filter((r) => !validateRule(r));
      await save({ ...state, rules: [...state.rules, ...rules] });
      setMsg({ type: 'info', text: t('Rules imported: {n} (as global)', { n: rules.length }) });
    } catch (e: any) { setMsg({ type: 'error', text: e.message }); }
  };

  return (
    <div>
      {state && (
        <div className="toolbar">
          <label className="field inline">
            <input type="checkbox" checked={state.enabled} onChange={(e) => save({ ...state, enabled: e.target.checked })} />
            {t('Rules enabled')}
          </label>
          <span className="grow" />
          <button onClick={() => { setEditing(newRule({ tabId: tab.tabId })); setIsNew(true); }}>{t('+ Rule')}</button>
        </div>
      )}
      <div className="toolbar">
        <button onClick={() => state && downloadJson('header-rules.json', state.rules)}>{t('Export')}</button>
        <button onClick={importRules}>{t('Import')}</button>
        <span className="muted">{t('Rules higher in the list win')}</span>
      </div>

      {q.error && <div className="error">{q.error}</div>}
      {msg && <div className={msg.type}>{msg.text}</div>}

      {state?.rules.map((r, i) => (
        <div key={r.id} className="rule" style={{ opacity: state.enabled && r.enabled ? 1 : 0.55 }}>
          <input type="checkbox" checked={r.enabled} onChange={(e) => update(r.id, { enabled: e.target.checked })} />
          <div className="grow" style={{ minWidth: 0, cursor: 'pointer' }} onClick={() => { setEditing(r); setIsNew(false); }}>
            <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {r.name ? <strong>{r.name} </strong> : null}<code>{describe(r)}</code>
            </div>
            <div className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <span className="badge">{r.scope === 'tab' ? t('tab #{id}', { id: r.tabId ?? '' }) : t('all tabs')}</span>{' '}
              {r.urlFilter ? `${r.isRegex ? 'regex ' : ''}${r.urlFilter}` : t('any URL')}
            </div>
            {errors[r.id] && <div className="error">{errors[r.id]}</div>}
          </div>
          <button aria-label={t('Move up')} style={{ padding: '0 6px' }} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
          <button aria-label={t('Move down')} style={{ padding: '0 6px' }} disabled={i === state.rules.length - 1} onClick={() => move(i, 1)}>↓</button>
          <button aria-label={t('Delete')} className="danger" style={{ padding: '0 6px' }} onClick={() => save({ ...state, rules: state.rules.filter((x) => x.id !== r.id) })}>✕</button>
        </div>
      ))}
      {state && !state.rules.length && <div className="empty">{t('No rules yet')}</div>}

      {editing && <RuleEditor key={editing.id} initial={editing} isNew={isNew} tab={tab} onSave={commit} onCancel={() => setEditing(null)} />}
    </div>
  );
}

function RuleEditor({ initial, isNew, tab, onSave, onCancel }: {
  initial: HeaderRule; isNew: boolean; tab: TabContext; onSave: (r: HeaderRule) => void; onCancel: () => void;
}) {
  const [r, setR] = useState(initial);
  const set = <K extends keyof HeaderRule>(k: K, v: HeaderRule[K]) => setR((p) => ({ ...p, [k]: v }));
  const toggleType = (t: string) =>
    set('resourceTypes', r.resourceTypes.includes(t) ? r.resourceTypes.filter((x) => x !== t) : [...r.resourceTypes, t]);

  return (
    <div className="panel">
      <div className="field"><span>{t('Name (optional)')}</span><input value={r.name} onChange={(e) => set('name', e.target.value)} /></div>
      <div className="fields2">
        <div className="field">
          <span>{t('Scope')}</span>
          <select value={r.scope} onChange={(e) => setR((p) => ({ ...p, scope: e.target.value as 'tab' | 'global', tabId: e.target.value === 'tab' ? p.tabId ?? tab.tabId : undefined }))}>
            <option value="tab">{t('Only tab #{id}', { id: r.tabId ?? tab.tabId })}</option>
            <option value="global">{t('All tabs')}</option>
          </select>
        </div>
        <div className="field">
          <span>{t('Header of')}</span>
          <select value={r.kind} onChange={(e) => set('kind', e.target.value as 'request' | 'response')}>
            <option value="request">{t('the request')}</option><option value="response">{t('the response')}</option>
          </select>
        </div>
      </div>
      <div className="field">
        <span>{t('URL pattern')} {r.isRegex ? '(regex, RE2)' : t('(substring; * is any characters, || is the domain start, | marks the ends)')}</span>
        <input value={r.urlFilter} placeholder={t('empty = any URL')} onChange={(e) => set('urlFilter', e.target.value)} />
      </div>
      <label className="field inline"><input type="checkbox" checked={r.isRegex} onChange={(e) => set('isRegex', e.target.checked)} />{t('Regular expression')}</label>
      <div className="fields2">
        <div className="field">
          <span>{t('Operation')}</span>
          <select value={r.op} onChange={(e) => set('op', e.target.value as HeaderOp)}>
            <option value="set">{t('set: set/replace')}</option><option value="append">{t('append: add')}</option><option value="remove">{t('remove: delete')}</option>
          </select>
        </div>
        <div className="field">
          <span>{t('Header name')}</span>
          <input list="common-headers" value={r.header} onChange={(e) => set('header', e.target.value)} />
          <datalist id="common-headers">{[...new Set(COMMON)].map((h) => <option key={h} value={h} />)}</datalist>
        </div>
      </div>
      {r.op !== 'remove' && (
        <div className="field"><span>{t('Value')}</span><input value={r.value} onChange={(e) => set('value', e.target.value)} /></div>
      )}
      <details>
        <summary className="muted">{t('Resource types')}: {r.resourceTypes.length ? r.resourceTypes.join(', ') : t('all')}</summary>
        <div className="toolbar" style={{ marginTop: 6 }}>
          {ALL_RESOURCE_TYPES.map((t) => (
            <label key={t} className="field inline"><input type="checkbox" checked={r.resourceTypes.includes(t)} onChange={() => toggleType(t)} />{t}</label>
          ))}
        </div>
      </details>
      <div className="toolbar" style={{ marginTop: 8 }}>
        <button className="primary" onClick={() => onSave(r)}>{isNew ? t('Create') : t('Save')}</button>
        <button onClick={onCancel}>{t('Cancel')}</button>
      </div>
    </div>
  );
}
