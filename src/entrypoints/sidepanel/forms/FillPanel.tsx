import { useEffect, useMemo, useState } from 'react';
import { onEvent, sendToTab } from '@/shared/messaging';
import { DEFAULT_TEMPLATES, guessVariable } from '@/shared/formGuess';
import { createResolver, seededRng } from '@/shared/template';
import type { FieldInfo, FieldMapping, FillResult, TabContext } from '@/shared/types';
import { CommitInput } from '@/ui/CommitInput';
import { downloadJson, pickJson } from '@/ui/files';
import type { FormsCtl } from './FormsSection';
import { t } from '@/shared/i18n';

const newId = () => crypto.randomUUID();
const ICON = { filled: '✓', missing: '∅', unsupported: '–', error: '✗' } as const;

/** Default value for a freshly picked field: profile variable → generator template → a suitable placeholder. */
function suggestValue(f: FieldInfo, vars: Set<string>): string {
  if (f.type === 'checkbox') return 'true';
  if (f.type === 'radio' || f.tag === 'select') return '@random';
  const key = guessVariable(f);
  if (key) return vars.has(key) ? `{{${key}}}` : DEFAULT_TEMPLATES[key];
  if (f.type === 'number') return '{{random.int(1,100)}}';
  if (f.type === 'date') return '{{today}}';
  return '';
}

export function FillPanel({ tab, forms }: { tab: TabContext | null; forms: FormsCtl }) {
  const { state, update } = forms;
  const host = tab?.hostname ?? '';
  const mappings = state.mappings[host] ?? [];
  const profile = state.profiles.find((p) => p.id === state.activeProfileId) ?? state.profiles[0];

  const [result, setResult] = useState<FillResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [counts, setCounts] = useState<number[]>([]);
  const [seed, setSeed] = useState(1);

  const setMappings = (fn: (m: FieldMapping[]) => FieldMapping[]) =>
    update((s) => ({ ...s, mappings: { ...s.mappings, [host]: fn(s.mappings[host] ?? []) } }));
  const patch = (id: string, p: Partial<FieldMapping>) => setMappings((ms) => ms.map((m) => (m.id === id ? { ...m, ...p } : m)));

  // Adding a mapping by a click on the page.
  useEffect(() => onEvent('forms:picked', (e) => {
    setPicking(false);
    if (e.cancelled || !e.field) return;
    const f = e.field;
    update((s) => {
      const prof = s.profiles.find((p) => p.id === s.activeProfileId) ?? s.profiles[0];
      const list = s.mappings[host] ?? [];
      if (list.some((m) => m.selector === f.selector)) return s;
      const m: FieldMapping = {
        id: newId(), enabled: true, selector: f.selector,
        label: f.label || f.placeholder || f.name || f.id || f.tag,
        value: suggestValue(f, new Set(prof.variables.map((v) => v.name))),
      };
      return { ...s, mappings: { ...s.mappings, [host]: [...list, m] } };
    });
  }), [host, update]);

  // How many elements each selector finds.
  const selectorsKey = mappings.map((m) => m.selector).join('\n');
  useEffect(() => {
    if (!tab?.injectable || !mappings.length) { setCounts([]); return; }
    let stale = false;
    sendToTab(tab.tabId, 'forms:check', { selectors: mappings.map((m) => m.selector) })
      .then((c) => !stale && setCounts(c))
      .catch(() => !stale && setCounts([]));
    return () => { stale = true; };
  }, [tab?.tabId, tab?.url, selectorsKey, result]);

  // When leaving the section, turn the pick mode off.
  useEffect(() => () => { if (tab) sendToTab(tab.tabId, 'forms:pick', { on: false }).catch(() => {}); }, [tab?.tabId]);

  // Value preview using the selected profile.
  const preview = useMemo(() => {
    const vars = Object.fromEntries(profile.variables.filter((v) => v.name.trim()).map((v) => [v.name.trim(), v.value]));
    const r = createResolver({ vars, rng: seededRng(seed) });
    return (tpl: string) => r.render(tpl);
  }, [profile, seed]);

  if (!tab) return <div className="empty">{t('No active tab')}</div>;
  if (!tab.injectable) return <div className="empty">{t('Not available on this page ({url})', { url: tab.url || t('empty') })}</div>;

  const run = async (ids?: string[]) => {
    setError(null);
    try { setResult(await sendToTab(tab.tabId, 'forms:fill', { mappingIds: ids })); }
    catch (e: any) { setError(`${e.message}. ${t('If the extension was installed recently, reload the page.')}`); }
  };
  const togglePick = async () => {
    const on = !picking;
    setPicking(on);
    try { await sendToTab(tab.tabId, 'forms:pick', { on }); } catch (e: any) { setPicking(false); setError(e.message); }
  };
  const highlight = (sel: string | null) => sendToTab(tab.tabId, 'styles:highlight', { selector: sel }).catch(() => {});

  const exportMappings = () => downloadJson(`${host}-form-mappings.json`, mappings);
  const importMappings = async () => {
    try {
      const json = await pickJson();
      if (json === null) return;
      if (!Array.isArray(json)) throw new Error(t('An array of mappings is expected'));
      const items: FieldMapping[] = json
        .filter((m) => m && typeof m.selector === 'string')
        .map((m) => ({ id: newId(), enabled: m.enabled !== false, selector: m.selector, value: String(m.value ?? ''), label: String(m.label ?? '') }));
      setMappings((ms) => [...ms, ...items]);
    } catch (e: any) { setError(e.message); }
  };

  return (
    <div>
      <div className="toolbar">
        <select className="grow" value={state.activeProfileId} onChange={(e) => update((s) => ({ ...s, activeProfileId: e.target.value }))}>
          {state.profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button className="primary" onClick={() => run()}>{t('▶ Fill')}</button>
      </div>
      <label className="field inline">
        <input type="checkbox" checked={state.smartFill} onChange={(e) => update((s) => ({ ...s, smartFill: e.target.checked }))} />
        {t('Also fill the other empty fields using heuristics (name, placeholder, autocomplete)')}
      </label>
      <div className="muted" style={{ marginBottom: 6 }}>{t('Shortcut: Alt+Shift+F · also in the page context menu.')}</div>

      {error && <div className="error">{error}</div>}
      {result && (
        <div className="panel" style={{ marginTop: 6 }}>
          <div>
            {t('Filled:')} <strong>{result.filled + result.smartFilled}</strong>
            {result.smartFilled > 0 && <span className="muted"> ({t('auto: {key}', { key: result.smartFilled })})</span>}
            {result.missing > 0 && <span style={{ color: 'var(--warn)' }}> · {t('not found: {n}', { n: result.missing })}</span>}
          </div>
          {result.unresolved.length > 0 && <div style={{ color: 'var(--warn)' }}>{t('Unresolved in templates:')} {result.unresolved.map((u) => `{{${u}}}`).join(', ')}</div>}
          <details>
            <summary className="muted">{t('Details ({n})', { n: result.details.length })}</summary>
            {result.details.map((d, i) => (
              <div key={i} className="muted" style={{ wordBreak: 'break-all' }}>
                {ICON[d.status]} <code>{d.selector}</code>{d.note ? ` — ${d.note}` : ''}
              </div>
            ))}
          </details>
        </div>
      )}

      <h4 style={{ margin: '14px 0 6px' }}>{t('Mappings for')} <code>{host}</code></h4>
      <div className="toolbar">
        <button className={picking ? 'primary' : ''} onClick={togglePick}>{picking ? t('Click a field… (Esc to cancel)') : t('⌖ Pick a field on the page')}</button>
        <button onClick={() => setMappings((ms) => [...ms, { id: newId(), enabled: true, selector: '', value: '', label: '' }])}>{t('+ By hand')}</button>
        <button onClick={() => setSeed((n) => n + 1)} title={t('New sample values')} aria-label={t('New sample values')}>↻</button>
      </div>

      {mappings.map((m, i) => {
        const c = counts[i];
        return (
          <div key={m.id} className="maprow" style={{ opacity: m.enabled ? 1 : 0.55 }}>
            <div className="row" style={{ gap: 6 }}>
              <input type="checkbox" checked={m.enabled} onChange={(e) => patch(m.id, { enabled: e.target.checked })} />
              <CommitInput className="grow" value={m.label} placeholder={t('label (optional)')} onCommit={(v) => patch(m.id, { label: v })} />
              <button style={{ padding: '0 6px' }} title={t('Fill only this field')} aria-label={t('Fill only this field')} disabled={!m.selector || !m.value} onClick={() => run([m.id])}>▶</button>
              <button aria-label={t('Delete')} className="danger" style={{ padding: '0 6px' }} onClick={() => setMappings((ms) => ms.filter((x) => x.id !== m.id))}>✕</button>
            </div>
            <div className="row" style={{ gap: 6 }} onMouseEnter={() => m.selector && highlight(m.selector)} onMouseLeave={() => highlight(null)}>
              <span className="muted" style={{ width: 52 }}>{t('selector')}</span>
              <CommitInput className="grow" mono value={m.selector} placeholder="input[name=email]" onCommit={(v) => patch(m.id, { selector: v.trim() })} />
              {m.selector && c !== undefined && (
                <span className={`badge ${c === 1 ? 'ok' : 'warn'}`} title={c === -1 ? t('Invalid selector') : c === 0 ? t('Not found on the page') : t('Elements found: {n}', { n: c })}>
                  {c === -1 ? t('error') : c}
                </span>
              )}
            </div>
            <div className="row" style={{ gap: 6 }}>
              <span className="muted" style={{ width: 52 }}>{t('value')}</span>
              <CommitInput className="grow" mono value={m.value} placeholder="{{email}}" onCommit={(v) => patch(m.id, { value: v })} />
            </div>
            {m.value && <div className="muted" style={{ marginLeft: 58, wordBreak: 'break-all' }}>→ {preview(m.value) || `(${t('empty')})`}</div>}
          </div>
        );
      })}
      {!mappings.length && <div className="empty">{t('No mappings for this site. Pick a field on the page or add one by hand.')}</div>}

      <div className="toolbar" style={{ marginTop: 8 }}>
        <button disabled={!mappings.length} onClick={exportMappings}>{t('Export')}</button>
        <button onClick={importMappings}>{t('Import')}</button>
        <button className="danger" disabled={!mappings.length} onClick={() => confirm(t('Delete all mappings of this site?')) && setMappings(() => [])}>{t('Delete all')}</button>
      </div>
      <div className="muted">
        {t('Values:')} <code>{'{{email}}'}</code> {t('is a profile variable,')} <code>{'{{random.int(1,10)}}'}</code> {t('is a generator,')}
        <code>@random</code> {t('is a random option of a list or radio group,')} <code>true</code>/<code>false</code> {t('is a checkbox.')}
        {' '}{t('A selector may find several fields: all of them are filled.')}
      </div>
    </div>
  );
}
