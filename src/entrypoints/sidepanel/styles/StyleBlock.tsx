import { useEffect, useId, useState } from 'react';
import type { Block, BlockProp } from '@/shared/cascade';
import { cssSupports, isColorProp, valueSuggestions } from '@/ui/cssComplete';
import { t } from '@/shared/i18n';

export interface BlockHandlers {
  onSet: (target: Block['target'], name: string, value: string, oldName?: string) => void;
  onRemove: (target: Block['target'], name: string) => void;
  onHover?: (selector: string | null) => void;
  onRemoveRule?: (target: Block['target']) => void;
}

/** Value field: autocomplete (datalist), validation via CSS.supports, color preview, applied on Enter/blur. */
export function ValueInput({ prop, value, onCommit, placeholder }: {
  prop: string; value: string; onCommit: (v: string) => void; placeholder?: string;
}) {
  const [v, setV] = useState(value);
  const listId = `dl-${useId()}`;
  useEffect(() => setV(value), [value]);
  const valid = cssSupports(prop, v);
  const commit = () => { if (v !== value) onCommit(v); };

  return (
    <span className="valwrap">
      {isColorProp(prop) && v && valid && <span className="swatch" style={{ background: v }} />}
      <input
        className={valid ? '' : 'invalid'}
        list={listId}
        value={v}
        placeholder={placeholder}
        spellCheck={false}
        title={valid ? undefined : t('The browser does not consider this value valid for the property')}
        onChange={(e) => setV(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.currentTarget.blur(); }
          if (e.key === 'Escape') { setV(value); e.currentTarget.blur(); }
        }}
      />
      <datalist id={listId}>{valueSuggestions(prop).map((s) => <option key={s} value={s} />)}</datalist>
    </span>
  );
}

function PropRow({ block, prop, h }: { block: Block; prop: BlockProp; h: BlockHandlers }) {
  const changed = prop.overridden || prop.added;
  return (
    <tr className={prop.lost ? 'lost' : ''}>
      <td className="pname" title={prop.name}>{prop.name}</td>
      <td className="peq">=</td>
      <td>
        <ValueInput prop={prop.name} value={prop.value} onCommit={(v) => h.onSet(block.target, prop.name, v)} />
        {prop.important && <span className="badge" style={{ marginLeft: 4 }}>!</span>}
        {prop.overridden && <span className="muted" title={t('Was: {value}', { value: prop.original ?? '' })}> ← {prop.original}</span>}
      </td>
      <td className="pact">
        {changed && (
          <button title={prop.added ? t('Remove the added property') : t('Restore the page value')} aria-label={prop.added ? t('Remove the added property') : t('Restore the page value')} onClick={() => h.onRemove(block.target, prop.name)}>
            {prop.added ? '✕' : '↺'}
          </button>
        )}
      </td>
    </tr>
  );
}

function AddProp({ block, h }: { block: Block; h: BlockHandlers }) {
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const add = () => {
    if (!name.trim() || !value.trim()) return;
    h.onSet(block.target, name, value);
    setName(''); setValue('');
  };
  return (
    <div className="addprop">
      <input list="css-props" value={name} placeholder={t('property')} aria-label={t('property')} spellCheck={false} onChange={(e) => setName(e.target.value)} />
      <span className="peq">=</span>
      <input value={value} placeholder={t('value')} aria-label={t('value')} spellCheck={false} list={`dl-add-${block.key}`}
             onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
      <datalist id={`dl-add-${block.key}`}>{valueSuggestions(name.trim().toLowerCase()).map((s) => <option key={s} value={s} />)}</datalist>
      <button onClick={add} disabled={!name.trim() || !value.trim()}>+</button>
    </div>
  );
}

export function StyleBlock({ block, h, collapsed }: { block: Block; h: BlockHandlers; collapsed?: boolean }) {
  const [open, setOpen] = useState(!collapsed);
  const hasChanges = block.props.some((p) => p.overridden || p.added);
  return (
    <div className={`sblock ${block.kind}`}>
      <div className="shead" onMouseEnter={() => h.onHover?.(block.kind === 'inline' ? block.target.selector : block.title)} onMouseLeave={() => h.onHover?.(null)}
           onClick={() => setOpen(!open)}>
        <span className="caret">{open ? '▾' : '▸'}</span>
        <code className="stitle" title={block.title}>{block.title}</code>
        {block.context.map((c) => <span key={c} className="badge" title={c}>{c.length > 28 ? `${c.slice(0, 27)}…` : c}</span>)}
        {hasChanges && <span className="badge ok">{t('changed')}</span>}
        {block.source && <span className="muted ssrc">{block.source}</span>}
        {h.onRemoveRule && (
          <button className="danger" style={{ padding: '0 6px' }} title={t('Delete the whole override')} aria-label={t('Delete the whole override')}
                  onClick={(e) => { e.stopPropagation(); h.onRemoveRule!(block.target); }}>✕</button>
        )}
      </div>
      {open && (
        <div className="sbody">
          <table className="props"><tbody>
            {block.props.map((p) => <PropRow key={p.name} block={block} prop={p} h={h} />)}
          </tbody></table>
          <AddProp block={block} h={h} />
        </div>
      )}
    </div>
  );
}
