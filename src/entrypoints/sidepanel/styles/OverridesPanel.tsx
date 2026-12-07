import { useState } from 'react';
import type { Block } from '@/shared/cascade';
import { exportCss } from '@/shared/styleOverrides';
import type { OverridesState, TabContext } from '@/shared/types';
import { downloadJson, downloadText, pickJson } from '@/ui/files';
import { StyleBlock, type BlockHandlers } from './StyleBlock';
import type { StyleOps } from './useStyleOps';
import { t } from '@/shared/i18n';

export function OverridesPanel({ tab, ops }: { tab: TabContext; ops: StyleOps }) {
  const { state, apply } = ops;
  const [msg, setMsg] = useState<{ type: 'error' | 'info'; text: string } | null>(null);
  const [newSel, setNewSel] = useState('');
  const css = exportCss(state);

  const h: BlockHandlers = {
    onSet: (t, name, value, oldName) => apply({ type: 'setProp', selector: t.selector, context: t.context, name, value, oldName }),
    onRemove: (t, name) => apply({ type: 'removeProp', selector: t.selector, context: t.context, name }),
    onRemoveRule: (t) => apply({ type: 'removeRule', selector: t.selector, context: t.context }),
    onHover: ops.highlight,
  };

  const importJson = async () => {
    try {
      const json = (await pickJson()) as OverridesState | null;
      if (json === null) return;
      if (!json || !Array.isArray(json.rules)) throw new Error(t('A file exported from this tab is expected'));
      await apply({ type: 'replace', state: json });
      setMsg({ type: 'info', text: t('Rules imported: {n}', { n: json.rules.length }) });
    } catch (e: any) { setMsg({ type: 'error', text: e.message }); }
  };

  return (
    <div>
      <div className="muted" style={{ marginBottom: 6 }}>{t('Overrides are saved for the domain')} <code>{tab.hostname}</code> {t('and applied on every page load.')}</div>
      <div className="toolbar">
        <label className="field inline"><input type="checkbox" checked={state.enabled} onChange={(e) => apply({ type: 'setEnabled', enabled: e.target.checked })} />{t('Overrides enabled')}</label>
        <label className="field inline" title={t('Add !important to every override property to beat page and inline styles')}>
          <input type="checkbox" checked={state.forceImportant} onChange={(e) => apply({ type: 'setForceImportant', force: e.target.checked })} />!important
        </label>
      </div>
      <div className="toolbar">
        <button disabled={!css} onClick={() => downloadText(`${tab.hostname}-overrides.css`, css, 'text/css')}>{t('Export CSS')}</button>
        <button disabled={!css} onClick={() => navigator.clipboard.writeText(css).then(() => setMsg({ type: 'info', text: t('CSS copied') }))}>{t('Copy CSS')}</button>
        <button onClick={() => downloadJson(`${tab.hostname}-overrides.json`, state)}>{t('Export JSON')}</button>
        <button onClick={importJson}>{t('Import JSON')}</button>
        <button className="danger" disabled={!state.rules.length} onClick={() => confirm(t('Delete all overrides of this domain?')) && apply({ type: 'clear' })}>{t('Reset all')}</button>
      </div>

      <form className="toolbar" onSubmit={(e) => { e.preventDefault(); /* the rule is created by its first property */ }}>
        <input className="grow" placeholder={t('New rule: a selector, e.g. .btn:hover')} aria-label={t('New rule: a selector, e.g. .btn:hover')} value={newSel} onChange={(e) => setNewSel(e.target.value)} />
      </form>
      {newSel.trim() && (
        <StyleBlock
          key={newSel}
          block={{ key: 'new', kind: 'override', title: newSel.trim(), context: [], source: t('new'), target: { selector: newSel.trim(), context: [] }, props: [] }}
          h={{ ...h, onSet: (t, n, v, o) => { h.onSet(t, n, v, o); setNewSel(''); } }}
        />
      )}

      {msg && <div className={msg.type}>{msg.text}</div>}
      {ops.error && <div className="error">{ops.error}</div>}

      {state.rules.map((r) => {
        const block: Block = {
          key: `${r.selector}|${r.context.join('>')}`, kind: 'override', title: r.selector, context: r.context,
          source: r.enabled ? undefined : t('disabled'), target: { selector: r.selector, context: r.context },
          props: r.props.map((p) => ({ name: p.name, value: p.value, important: p.important, overridden: false, added: false, lost: false })),
        };
        return (
          <div key={block.key} style={{ opacity: r.enabled && state.enabled ? 1 : 0.55 }}>
            <label className="field inline" style={{ margin: '6px 0 0' }}>
              <input type="checkbox" checked={r.enabled} onChange={(e) => apply({ type: 'toggleRule', selector: r.selector, context: r.context, enabled: e.target.checked })} />
              <span className="muted">{t('enabled')}</span>
            </label>
            <StyleBlock block={block} h={h} collapsed />
          </div>
        );
      })}
      {!state.rules.length && <div className="empty">{t('No overrides yet. Pick an element and change any value.')}</div>}
    </div>
  );
}
