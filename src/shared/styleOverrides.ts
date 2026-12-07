import type { OverrideOp, OverridesState, StyleOverride, StyleProp } from './types';

export const EMPTY_OVERRIDES: OverridesState = { enabled: true, forceImportant: true, rules: [] };

/** Only wrappers that do not change cascade layers are kept for an override: media/supports/container. */
export const overrideContext = (ctx: string[]) => ctx.filter((h) => /^@(media|supports|container)\b/i.test(h));

export const ruleKey = (selector: string, context: string[]) => `${selector}\u0000${context.join('\u0001')}`;
const sameRule = (r: StyleOverride, selector: string, context: string[]) => ruleKey(r.selector, r.context) === ruleKey(selector, context);

const normName = (n: string) => (n.startsWith('--') ? n.trim() : n.trim().toLowerCase());

/** Applies an operation to the state (pure function, the source object is not modified). */
export function applyOverrideOp(state: OverridesState, op: OverrideOp): OverridesState {
  switch (op.type) {
    case 'setEnabled': return { ...state, enabled: op.enabled };
    case 'setForceImportant': return { ...state, forceImportant: op.force };
    case 'clear': return { ...state, rules: [] };
    case 'replace': return { ...EMPTY_OVERRIDES, ...op.state };
    case 'removeRule': return { ...state, rules: state.rules.filter((r) => !sameRule(r, op.selector, op.context)) };
    case 'toggleRule':
      return { ...state, rules: state.rules.map((r) => (sameRule(r, op.selector, op.context) ? { ...r, enabled: op.enabled } : r)) };

    case 'removeProp': {
      const name = normName(op.name);
      const rules = state.rules
        .map((r) => (sameRule(r, op.selector, op.context) ? { ...r, props: r.props.filter((p) => p.name !== name) } : r))
        .filter((r) => r.props.length > 0);
      return { ...state, rules };
    }

    case 'setProp': {
      const name = normName(op.name);
      const value = op.value.trim();
      if (!name) return state;
      if (!value) return applyOverrideOp(state, { type: 'removeProp', selector: op.selector, context: op.context, name });

      const prop: StyleProp = { name, value, important: !!op.important };
      const oldName = op.oldName ? normName(op.oldName) : undefined;
      const idx = state.rules.findIndex((r) => sameRule(r, op.selector, op.context));
      if (idx < 0) {
        const rule: StyleOverride = { selector: op.selector, context: [...op.context], enabled: true, props: [prop] };
        return { ...state, rules: [...state.rules, rule] };
      }
      const rule = state.rules[idx];
      let props = oldName && oldName !== name ? rule.props.filter((p) => p.name !== oldName) : rule.props;
      props = props.some((p) => p.name === name) ? props.map((p) => (p.name === name ? prop : p)) : [...props, prop];
      return { ...state, rules: state.rules.map((r, i) => (i === idx ? { ...rule, props } : r)) };
    }
  }
}

/** CSS of one override for injection into the page. */
export function ruleToCss(r: StyleOverride, forceImportant: boolean): string {
  const decls = r.props.map((p) => `${p.name}: ${p.value}${forceImportant || p.important ? ' !important' : ''};`).join(' ');
  const body = `${r.selector} { ${decls} }`;
  return overrideContext(r.context).reduceRight((inner, head) => `${head} { ${inner} }`, body);
}

/** Readable CSS for export: no forced !important, only what the user set. */
export function exportCss(state: OverridesState): string {
  const blocks: string[] = [];
  for (const r of state.rules) {
    if (!r.props.length) continue;
    const ctx = overrideContext(r.context);
    const pad = '  '.repeat(ctx.length);
    const lines: string[] = [];
    ctx.forEach((head, i) => lines.push(`${'  '.repeat(i)}${head} {`));
    lines.push(`${pad}${r.selector} {`);
    for (const p of r.props) lines.push(`${pad}  ${p.name}: ${p.value}${p.important ? ' !important' : ''};`);
    lines.push(`${pad}}`);
    for (let i = ctx.length - 1; i >= 0; i--) lines.push(`${'  '.repeat(i)}}`);
    blocks.push((r.enabled ? '' : '/* disabled */\n') + lines.join('\n'));
  }
  return blocks.join('\n\n') + (blocks.length ? '\n' : '');
}
