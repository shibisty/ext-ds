import { useEffect, useMemo, useState } from 'react';
import { onEvent, sendRequest } from '@/shared/messaging';
import { ALL_RESOURCE_TYPES } from '@/shared/headerRules';
import {
  countHits, newRedirectRule, ruleWarnings, simulateChain, validateRedirectRule,
} from '@/shared/redirectRules';
import type { MatchMode, RedirectRule, RedirectsState, TabContext } from '@/shared/types';
import { useLoader } from '@/ui/hooks';
import { downloadJson, pickJson } from '@/ui/files';
import { t } from '@/shared/i18n';

const MODE_LABEL: Record<MatchMode, string> = { exact: t('Exact URL'), contains: t('Contains / urlFilter'), regex: 'Regex' };

export function RedirectsSection({ tab }: { tab: TabContext | null }) {
  const q = useLoader(() => sendRequest('redirects:get'), []);
  const log = useLoader(() => (tab ? sendRequest('requests:list', { tabId: tab.tabId }) : Promise.resolve([])), [tab?.tabId]);
  const [editing, setEditing] = useState<RedirectRule | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [testUrl, setTestUrl] = useState('');
  const [msg, setMsg] = useState<{ type: 'error' | 'info'; text: string } | null>(null);

  useEffect(() => onEvent('requests:updated', (e) => { if (e.tabId === tab?.tabId) log.reload(); }), [tab?.tabId]);

  const state = q.data?.state;
  const errors = q.data?.errors ?? {};
  const requests = log.data ?? [];

  const save = async (next: RedirectsState) => {
    try {
      const res = await sendRequest('redirects:save', { state: next });
      const n = Object.keys(res.errors).length;
      setMsg(n ? { type: 'error', text: t('Rules not applied: {n}', { n }) } : null);
    } catch (e: any) { setMsg({ type: 'error', text: e.message }); }
    q.reload();
  };

  const update = (id: string, patch: Partial<RedirectRule>) =>
    state && save({ ...state, rules: state.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)) });

  const move = (i: number, d: -1 | 1) => {
    if (!state) return;
    const rules = [...state.rules];
    const j = i + d;
    if (j < 0 || j >= rules.length) return;
    [rules[i], rules[j]] = [rules[j], rules[i]];
    save({ ...state, rules });
  };

  const commit = (rule: RedirectRule) => {
    if (!state) return;
    const err = validateRedirectRule(rule);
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
        .map((r) => newRedirectRule({ ...r, id: crypto.randomUUID(), scope: 'global', tabId: undefined }))
        .filter((r) => !validateRedirectRule(r));
      await save({ ...state, rules: [...state.rules, ...rules] });
      setMsg({ type: 'info', text: t('Rules imported: {n} (as global)', { n: rules.length }) });
    } catch (e: any) { setMsg({ type: 'error', text: e.message }); }
  };

  // Which rules are in effect in this tab: for the URL tester.
  const applicable = useMemo(
    () => (state?.rules ?? []).filter((r) => r.enabled && (r.scope === 'global' || r.tabId === tab?.tabId)),
    [state, tab?.tabId],
  );
  const chain = useMemo(() => (testUrl.trim() ? simulateChain(applicable, testUrl.trim()) : null), [applicable, testUrl]);

  const urlSuggestions = useMemo(() => [...new Set(requests.map((r) => r.url))].slice(-200), [requests]);

  if (!tab) return <div className="empty">{t('No active tab')}</div>;

  return (
    <div>
      {state && (
        <div className="toolbar">
          <label className="field inline">
            <input type="checkbox" checked={state.enabled} onChange={(e) => save({ ...state, enabled: e.target.checked })} />
            {t('Redirects enabled')}
          </label>
          <span className="grow" />
          <button onClick={() => { setEditing(newRedirectRule({ tabId: tab.tabId })); setIsNew(true); }}>{t('+ Rule')}</button>
        </div>
      )}
      <div className="toolbar">
        <button onClick={() => state && downloadJson('redirect-rules.json', state.rules)}>{t('Export')}</button>
        <button onClick={importRules}>{t('Import')}</button>
        <span className="muted">{t('Rules higher in the list win')}</span>
      </div>

      {q.error && <div className="error">{q.error}</div>}
      {msg && <div className={msg.type}>{msg.text}</div>}

      {state?.rules.map((r, i) => {
        const hits = countHits(r, requests);
        const warn = ruleWarnings(r);
        return (
          <div key={r.id} className="rule" style={{ opacity: state.enabled && r.enabled ? 1 : 0.55 }}>
            <input type="checkbox" checked={r.enabled} onChange={(e) => update(r.id, { enabled: e.target.checked })} />
            <div className="grow" style={{ minWidth: 0, cursor: 'pointer' }} onClick={() => { setEditing(r); setIsNew(false); }}>
              <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {r.name ? <strong>{r.name} </strong> : null}<code>{r.pattern}</code>
              </div>
              <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <span className="muted">→</span> <code>{r.target}</code>
              </div>
              <div className="muted">
                <span className="badge">{r.scope === 'tab' ? t('tab #{id}', { id: r.tabId ?? '' }) : t('all tabs')}</span>{' '}
                <span className="badge">{MODE_LABEL[r.mode]}</span>{' '}
                {hits > 0 && <span className="badge ok" title={t('Matches in the request log of this tab')}>{t('fired: {n}', { n: hits })}</span>}
              </div>
              {errors[r.id] && <div className="error">{errors[r.id]}</div>}
              {warn.map((w) => <div key={w} style={{ color: 'var(--warn)' }}>{w}</div>)}
            </div>
            <button aria-label={t('Move up')} style={{ padding: '0 6px' }} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
            <button aria-label={t('Move down')} style={{ padding: '0 6px' }} disabled={i === state.rules.length - 1} onClick={() => move(i, 1)}>↓</button>
            <button aria-label={t('Delete')} className="danger" style={{ padding: '0 6px' }} onClick={() => save({ ...state, rules: state.rules.filter((x) => x.id !== r.id) })}>✕</button>
          </div>
        );
      })}
      {state && !state.rules.length && <div className="empty">{t('No rules yet')}</div>}

      {editing && (
        <RuleEditor key={editing.id} initial={editing} isNew={isNew} tab={tab} suggestions={urlSuggestions}
                    onSave={commit} onCancel={() => setEditing(null)} />
      )}

      <div className="panel">
        <div className="field">
          <span>{t('Test a URL: what happens to it under the current rules (the resource type is ignored)')}</span>
          <input list="req-urls" value={testUrl} placeholder="https://example1.com/styles.css" onChange={(e) => setTestUrl(e.target.value)} />
          <datalist id="req-urls">{urlSuggestions.map((u) => <option key={u} value={u} />)}</datalist>
        </div>
        {chain && (chain.chain.length === 1
          ? <div className="muted">{t('No rule applies: the request goes out as it is.')}</div>
          : (
            <div>
              {chain.chain.map((u, i) => (
                <div key={i} style={{ wordBreak: 'break-all' }}><span className="muted">{i === 0 ? `${t('request')} ` : '→ '}</span><code>{u}</code></div>
              ))}
              {chain.loop && <div className="error">{t('A loop was detected: the browser will break the chain.')}</div>}
            </div>
          ))}
      </div>
    </div>
  );
}

function RuleEditor({ initial, isNew, tab, suggestions, onSave, onCancel }: {
  initial: RedirectRule; isNew: boolean; tab: TabContext; suggestions: string[];
  onSave: (r: RedirectRule) => void; onCancel: () => void;
}) {
  const [r, setR] = useState(initial);
  const set = <K extends keyof RedirectRule>(k: K, v: RedirectRule[K]) => setR((p) => ({ ...p, [k]: v }));
  const toggleType = (t: string) =>
    set('resourceTypes', r.resourceTypes.includes(t) ? r.resourceTypes.filter((x) => x !== t) : [...r.resourceTypes, t]);
  const warn = ruleWarnings(r);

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
          <span>{t('Match')}</span>
          <select value={r.mode} onChange={(e) => set('mode', e.target.value as MatchMode)}>
            {(Object.keys(MODE_LABEL) as MatchMode[]).map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}
          </select>
        </div>
      </div>
      <div className="field">
        <span>
          {r.mode === 'exact' && t('If the page requests the URL')}
          {r.mode === 'contains' && t('If the URL contains (* is any characters, || is the domain start, | marks an end)')}
          {r.mode === 'regex' && t('Regex (RE2); the matched part of the URL is replaced: use ^…$ to replace the whole URL')}
        </span>
        <input list="rule-urls" value={r.pattern} placeholder="https://example1.com/styles.css" onChange={(e) => set('pattern', e.target.value)} />
        <datalist id="rule-urls">{suggestions.map((u) => <option key={u} value={u} />)}</datalist>
      </div>
      <div className="field">
        <span>{r.mode === 'regex' ? t('Substitute (\\0 is the whole match, \\1…\\9 are groups)') : t('Load instead')}</span>
        <input value={r.target} placeholder={r.mode === 'regex' ? 'https://localhost:8081/\\1' : 'https://example1.com/base.css'}
               onChange={(e) => set('target', e.target.value)} />
      </div>
      <details>
        <summary className="muted">{t('Resource types')}: {r.resourceTypes.length ? r.resourceTypes.join(', ') : t('all')}</summary>
        <div className="toolbar" style={{ marginTop: 6 }}>
          {ALL_RESOURCE_TYPES.map((t) => (
            <label key={t} className="field inline"><input type="checkbox" checked={r.resourceTypes.includes(t)} onChange={() => toggleType(t)} />{t}</label>
          ))}
        </div>
      </details>
      {warn.map((w) => <div key={w} style={{ color: 'var(--warn)' }}>{w}</div>)}
      <div className="toolbar" style={{ marginTop: 8 }}>
        <button className="primary" onClick={() => onSave(r)}>{isNew ? t('Create') : t('Save')}</button>
        <button onClick={onCancel}>{t('Cancel')}</button>
      </div>
    </div>
  );
}
