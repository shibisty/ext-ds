import { overrideContext, ruleKey } from './styleOverrides';
import type { ElementStyles, StyleOverride, StyleProp } from './types';

export interface BlockProp {
  name: string;
  value: string;
  important: boolean;
  /** The original page value if the property was changed by an override. */
  original?: string;
  overridden: boolean;
  /** The property was added by an override (the page does not have it). */
  added: boolean;
  /** Not applied: overridden by a higher-priority declaration. */
  lost: boolean;
}
export interface Block {
  key: string;
  kind: 'override' | 'inline' | 'rule';
  title: string;
  context: string[];
  source?: string;
  /** Where to write edits of this block's properties. */
  target: { selector: string; context: string[] };
  props: BlockProp[];
}

/** Original properties + the override with the same key (changed and added ones). */
export function mergeProps(original: StyleProp[], ovr?: StyleOverride): BlockProp[] {
  const out: BlockProp[] = original.map((p) => {
    const o = ovr?.props.find((x) => x.name === p.name);
    return o
      ? { name: p.name, value: o.value, important: o.important, original: p.value, overridden: true, added: false, lost: false }
      : { name: p.name, value: p.value, important: p.important, overridden: false, added: false, lost: false };
  });
  for (const o of ovr?.props ?? []) {
    if (!original.some((p) => p.name === o.name)) {
      out.push({ name: o.name, value: o.value, important: o.important, overridden: false, added: true, lost: false });
    }
  }
  return out;
}

/** A block for one page rule (the "All rules" list). */
export function buildRuleBlock(rule: { id: string; selector: string; context: string[]; props: StyleProp[] }, overrides: StyleOverride[], source?: string): Block {
  const ctx = overrideContext(rule.context);
  const ovr = overrides.find((o) => ruleKey(o.selector, o.context) === ruleKey(rule.selector, ctx));
  return {
    key: rule.id, kind: 'rule', title: rule.selector, context: rule.context, source,
    target: { selector: rule.selector, context: ctx }, props: mergeProps(rule.props, ovr),
  };
}

/** Blocks for the element panel: orphan overrides, inline, then rules by descending priority; plus marks on overridden properties. */
export function buildBlocks(el: ElementStyles): Block[] {
  const byKey = new Map(el.overrides.map((o) => [ruleKey(o.selector, o.context), o]));
  const used = new Set<string>();

  const ruleBlocks: Block[] = el.rules.map((r) => {
    const ctx = overrideContext(r.context);
    const k = ruleKey(r.selector, ctx);
    if (byKey.has(k)) used.add(k);
    return {
      key: r.id, kind: 'rule', title: r.selector, context: r.context, source: r.source,
      target: { selector: r.selector, context: ctx }, props: mergeProps(r.props, byKey.get(k)),
    };
  });

  const inlineKey = ruleKey(el.key, []);
  used.add(inlineKey);
  const inline: Block = {
    key: 'inline', kind: 'inline', title: 'element.style', context: [], source: 'inline',
    target: { selector: el.key, context: [] }, props: mergeProps(el.inline, byKey.get(inlineKey)),
  };

  const orphans: Block[] = el.overrides
    .filter((o) => !used.has(ruleKey(o.selector, o.context)))
    .map((o) => ({
      key: `ovr:${ruleKey(o.selector, o.context)}`, kind: 'override' as const, title: o.selector, context: o.context, source: 'Dev Studio',
      target: { selector: o.selector, context: o.context }, props: mergeProps([], o),
    }));

  const blocks = [...orphans, inline, ...ruleBlocks];

  // The winner per property: !important first, then block order (Dev Studio overrides count as important in force mode).
  const rank = (p: BlockProp) => p.important || ((p.overridden || p.added) && el.forceImportant);
  const winner = new Map<string, number>();
  blocks.forEach((b, bi) => b.props.forEach((p) => { if (rank(p) && !winner.has(p.name)) winner.set(p.name, bi); }));
  blocks.forEach((b, bi) => b.props.forEach((p) => { if (!winner.has(p.name)) winner.set(p.name, bi); }));
  blocks.forEach((b, bi) => b.props.forEach((p) => { p.lost = winner.get(p.name) !== bi; }));
  return blocks;
}
