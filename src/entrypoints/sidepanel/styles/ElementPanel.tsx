import { useCallback, useEffect, useMemo, useState } from 'react';
import { onEvent, sendToTab } from '@/shared/messaging';
import { buildBlocks } from '@/shared/cascade';
import type { ElementStyles, TabContext } from '@/shared/types';
import { StyleBlock, ValueInput, type BlockHandlers } from './StyleBlock';
import type { StyleOps } from './useStyleOps';
import { t } from '@/shared/i18n';

export function ElementPanel({ tab, ops }: { tab: TabContext; ops: StyleOps }) {
  const [data, setData] = useState<ElementStyles | null>(null);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectorInput, setSelectorInput] = useState('');
  const [compSearch, setCompSearch] = useState('');

  const refresh = useCallback(async () => {
    try { setData(await sendToTab(tab.tabId, 'styles:element')); setError(null); }
    catch (e: any) { setError(`${e.message}. ${t('If the extension was installed recently, reload the page.')}`); }
  }, [tab.tabId]);

  useEffect(() => { refresh(); }, [refresh, ops.rev]);
  useEffect(() => onEvent('styles:picked', (e) => { setPicking(false); if (!e.cancelled) refresh(); }), [refresh]);

  const call = async (fn: () => Promise<ElementStyles | null>) => {
    try { setData(await fn()); setError(null); } catch (e: any) { setError(e.message); }
  };
  const togglePick = async () => {
    const on = !picking;
    setPicking(on);
    try { await sendToTab(tab.tabId, 'styles:pick', { on }); } catch (e: any) { setPicking(false); setError(e.message); }
  };
  const select = (p: { selector?: string; rel?: 'parent' | 'child' | 'prev' | 'next' }) =>
    call(() => sendToTab(tab.tabId, 'styles:select', p));

  const blocks = useMemo(() => (data ? buildBlocks(data) : []), [data]);

  const h: BlockHandlers = {
    onSet: (t, name, value, oldName) => ops.apply({ type: 'setProp', selector: t.selector, context: t.context, name, value, oldName }),
    onRemove: (t, name) => ops.apply({ type: 'removeProp', selector: t.selector, context: t.context, name }),
    onHover: ops.highlight,
  };

  const computed = useMemo(() => {
    const q = compSearch.trim().toLowerCase();
    return (data?.computed ?? []).filter((c) => !q || c.name.includes(q) || c.value.toLowerCase().includes(q)).slice(0, 200);
  }, [data, compSearch]);

  return (
    <div>
      <div className="toolbar">
        <button className={picking ? 'primary' : ''} onClick={togglePick}>{picking ? t('Click an element… (Esc to cancel)') : t('⌖ Pick on the page')}</button>
        <button disabled={!data?.hasParent} onClick={() => select({ rel: 'parent' })} title={t('Parent')} aria-label={t('Parent')}>↑</button>
        <button disabled={!data?.hasChild} onClick={() => select({ rel: 'child' })} title={t('First child')} aria-label={t('First child')}>↓</button>
        <button disabled={!data} onClick={() => select({ rel: 'prev' })} title={t('Previous sibling')} aria-label={t('Previous sibling')}>←</button>
        <button disabled={!data} onClick={() => select({ rel: 'next' })} title={t('Next sibling')} aria-label={t('Next sibling')}>→</button>
      </div>
      <form className="toolbar" onSubmit={(e) => { e.preventDefault(); if (selectorInput.trim()) select({ selector: selectorInput.trim() }); }}>
        <input className="grow" placeholder={t('Or a CSS selector: .btn, #app > header…')} aria-label={t('Or a CSS selector: .btn, #app > header…')} value={selectorInput} onChange={(e) => setSelectorInput(e.target.value)} />
        <button type="submit">{t('Select')}</button>
      </form>

      {error && <div className="error">{error}</div>}

      {!data && !error && <div className="empty">{t('Pick an element on the page to see and change its styles.')}</div>}

      {data && (
        <>
          <div className="elhead">
            <strong>{data.tag}{data.id ? `#${data.id}` : ''}{data.classes.slice(0, 3).map((c) => `.${c}`).join('')}</strong>
            <span className="muted"> {data.width}×{data.height}</span>
            <div className="muted" style={{ wordBreak: 'break-all' }}>
              <code>{data.key}</code>{' '}
              <a href="#" onClick={(e) => { e.preventDefault(); navigator.clipboard.writeText(data.key); }}>{t('copy')}</a>
            </div>
          </div>

          <div className="muted" style={{ margin: '4px 0' }}>{t('The order is an approximate cascade: higher wins. Struck-through declarations are overridden.')}</div>
          {blocks.map((b) => <StyleBlock key={b.key} block={b} h={h} collapsed={b.kind === 'rule' && b.props.length > 12} />)}

          <details className="panel">
            <summary>Computed ({data.computed.length})</summary>
            <input style={{ width: '100%', margin: '6px 0' }} placeholder={t('Search by property or value…')} aria-label={t('Search by property or value…')} value={compSearch} onChange={(e) => setCompSearch(e.target.value)} />
            <table className="props"><tbody>
              {computed.map((c) => (
                <tr key={c.name}>
                  <td className="pname" title={c.name}>{c.name}</td><td className="peq">=</td>
                  <td><ValueInput prop={c.name} value={c.value} onCommit={(v) => ops.apply({ type: 'setProp', selector: data.key, context: [], name: c.name, value: v })} /></td>
                </tr>
              ))}
            </tbody></table>
            <div className="muted">{t('Editing a computed value creates a property on this element. The first 200 rows are shown.')}</div>
          </details>
        </>
      )}
    </div>
  );
}
