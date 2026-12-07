import { useMemo, useState } from 'react';
import { sendToTab } from '@/shared/messaging';
import { buildRuleBlock } from '@/shared/cascade';
import type { RuleSummary, TabContext } from '@/shared/types';
import { useLoader } from '@/ui/hooks';
import { StyleBlock, type BlockHandlers } from './StyleBlock';
import type { StyleOps } from './useStyleOps';
import { t } from '@/shared/i18n';

const LIMIT = 300;

export function AllRulesPanel({ tab, ops }: { tab: TabContext; ops: StyleOps }) {
  const list = useLoader(() => sendToTab(tab.tabId, 'styles:sheets'), [tab.tabId, tab.url]);
  const [search, setSearch] = useState('');
  const [sheet, setSheet] = useState<number | ''>('');
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(LIMIT);

  const rules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (list.data?.rules ?? []).filter((r) => (sheet === '' || r.sheet === sheet) && (!q || r.selector.toLowerCase().includes(q)));
  }, [list.data, search, sheet]);

  const inaccessible = list.data?.sheets.filter((s) => !s.accessible) ?? [];

  return (
    <div>
      <div className="toolbar">
        <input className="grow" placeholder={t('Search by selector…')} aria-label={t('Search by selector…')} value={search} onChange={(e) => { setSearch(e.target.value); setLimit(LIMIT); }} />
        <select value={sheet} onChange={(e) => setSheet(e.target.value === '' ? '' : Number(e.target.value))}>
          <option value="">{t('all styles')}</option>
          {list.data?.sheets.filter((s) => s.accessible).map((s) => <option key={s.index} value={s.index}>{s.label} ({s.ruleCount})</option>)}
        </select>
        <button onClick={list.reload} title={t('Re-read')} aria-label={t('Re-read')}>↻</button>
      </div>
      <div className="muted" style={{ marginBottom: 6 }}>{list.data ? t('Rules: {n} of {total}', { n: rules.length, total: list.data.rules.length }) : t('Rules: {n}', { n: rules.length })}</div>

      {list.error && <div className="error">{list.error}</div>}
      {inaccessible.length > 0 && (
        <details style={{ marginBottom: 8, color: 'var(--warn)' }}>
          <summary>{t('Inaccessible style sheets: {n} (another origin, the browser does not expose their rules)', { n: inaccessible.length })}</summary>
          {inaccessible.map((s) => <div key={s.index} className="muted" style={{ wordBreak: 'break-all' }}>{s.href ?? s.label}</div>)}
        </details>
      )}

      {rules.slice(0, limit).map((r) => (
        <RuleRow key={r.id} rule={r} tab={tab} ops={ops} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} />
      ))}
      {rules.length > limit && <button style={{ width: '100%', marginTop: 8 }} onClick={() => setLimit(limit + LIMIT)}>{t('Show more ({n})', { n: rules.length - limit })}</button>}
      {list.data && !rules.length && <div className="empty">{t('Nothing found')}</div>}
    </div>
  );
}

function RuleRow({ rule, tab, ops, open, onToggle }: { rule: RuleSummary; tab: TabContext; ops: StyleOps; open: boolean; onToggle: () => void }) {
  return (
    <div className="rrow">
      <div className="rhead" onClick={onToggle} onMouseEnter={() => ops.highlight(rule.selector)} onMouseLeave={() => ops.highlight(null)}>
        <span className="caret">{open ? '▾' : '▸'}</span>
        <code className="stitle" title={rule.selector}>{rule.selector}</code>
        {rule.context.map((c) => <span key={c} className="badge" title={c}>{c.length > 22 ? `${c.slice(0, 21)}…` : c}</span>)}
      </div>
      {open && <RuleBody rule={rule} tab={tab} ops={ops} />}
    </div>
  );
}

function RuleBody({ rule, tab, ops }: { rule: RuleSummary; tab: TabContext; ops: StyleOps }) {
  const detail = useLoader(() => sendToTab(tab.tabId, 'styles:rule', { id: rule.id }), [rule.id, tab.tabId]);
  const block = useMemo(() => (detail.data ? buildRuleBlock(detail.data, ops.state.rules) : null), [detail.data, ops.state]);
  const h: BlockHandlers = {
    onSet: (t, name, value, oldName) => ops.apply({ type: 'setProp', selector: t.selector, context: t.context, name, value, oldName }),
    onRemove: (t, name) => ops.apply({ type: 'removeProp', selector: t.selector, context: t.context, name }),
  };
  if (detail.error) return <div className="error">{detail.error}</div>;
  if (!block) return <div className="muted">{detail.loading ? t('Loading…') : t('The rule was not found (the page changed): press ↻')}</div>;
  return <StyleBlock block={block} h={h} />;
}
