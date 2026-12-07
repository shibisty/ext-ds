import { parseDeclarations } from '@/shared/cssText';
import { compareSpec, specificity, splitSelectorList } from '@/shared/specificity';
import { overrideContext } from '@/shared/styleOverrides';
import type {
  ElementStyles, MatchedRule, RuleDetail, RuleSummary, SheetInfo, StyleOverride,
} from '@/shared/types';
import { getOverrides, STYLE_ID } from './overrides';
import { cssPath } from './selector';

interface Ctx { header: string; kind: 'media' | 'supports' | 'container' | 'other'; cond: string }

/* Duck-typing checks: in Firefox a content script sees objects through Xray wrappers, so instanceof is unreliable. */
const isStyleRule = (r: any): r is CSSStyleRule => typeof r.selectorText === 'string' && !!r.style;

function ctxOf(rule: any): Ctx | null {
  const name: string = rule.constructor?.name ?? '';
  if (rule.styleSheet) return null; // @import adds no context by itself
  if (name === 'CSSMediaRule' || (rule.media && rule.cssRules)) {
    return { header: `@media ${rule.media.mediaText}`, kind: 'media', cond: rule.media.mediaText };
  }
  if (name === 'CSSSupportsRule') return { header: `@supports ${rule.conditionText}`, kind: 'supports', cond: rule.conditionText };
  if (name === 'CSSContainerRule') return { header: `@container ${rule.conditionText}`, kind: 'container', cond: rule.conditionText };
  if (name === 'CSSLayerBlockRule') return { header: `@layer ${rule.name || ''}`.trim(), kind: 'other', cond: '' };
  const cssText: string = rule.cssText ?? '';
  const i = cssText.indexOf('{');
  return { header: (i > 0 ? cssText.slice(0, i) : name).trim(), kind: 'other', cond: '' };
}

function ctxApplies(c: Ctx): boolean {
  try {
    if (c.kind === 'media') return matchMedia(c.cond).matches;
    if (c.kind === 'supports') return CSS.supports(c.cond);
  } catch { /* treat as applicable */ }
  return true; // container and the rest cannot be evaluated: do not hide
}

const safeRules = (sheet: CSSStyleSheet): CSSRuleList | null => {
  try { return sheet.cssRules; } catch { return null; }
};

function pageSheets(): CSSStyleSheet[] {
  const list: CSSStyleSheet[] = [];
  for (const s of Array.from(document.styleSheets)) {
    if ((s.ownerNode as Element | null)?.id !== STYLE_ID) list.push(s);
  }
  try { list.push(...(document.adoptedStyleSheets as CSSStyleSheet[])); } catch { /* not supported */ }
  return list;
}

function sheetLabel(s: CSSStyleSheet, i: number): string {
  if (s.href) {
    try { return new URL(s.href).pathname.split('/').filter(Boolean).pop() ?? s.href; } catch { return s.href; }
  }
  const owner = s.ownerNode as Element | null;
  return owner ? '<style>' : `adopted #${i}`;
}

type Visit = (rule: CSSStyleRule, path: number[], ctx: Ctx[]) => void;

function walk(rules: CSSRuleList, path: number[], ctx: Ctx[], visit: Visit) {
  for (let i = 0; i < rules.length; i++) {
    const r = rules[i] as any;
    const p = [...path, i];
    if (isStyleRule(r)) { visit(r, p, ctx); continue; }
    if (r.styleSheet) {
      const inner = safeRules(r.styleSheet);
      if (inner) walk(inner, p, ctx, visit);
    } else if (r.cssRules) {
      const c = ctxOf(r);
      walk(r.cssRules, p, c ? [...ctx, c] : ctx, visit);
    }
  }
}

/** Finds a rule by an id like "sheetIndex:i.j.k" and rebuilds the chain of contexts. */
function resolveRule(id: string): { rule: CSSStyleRule; sheet: number; ctx: Ctx[] } | null {
  const [sheetStr, pathStr] = id.split(':');
  const sheetIdx = Number(sheetStr);
  const sheet = pageSheets()[sheetIdx];
  if (!sheet || !pathStr) return null;
  let rules = safeRules(sheet);
  const ctx: Ctx[] = [];
  let rule: any = null;
  for (const idx of pathStr.split('.').map(Number)) {
    rule = rules?.[idx];
    if (!rule) return null;
    if (rule.styleSheet) rules = safeRules(rule.styleSheet);
    else if (rule.cssRules) {
      const c = ctxOf(rule);
      if (c) ctx.push(c);
      rules = rule.cssRules;
    }
  }
  return rule && isStyleRule(rule) ? { rule, sheet: sheetIdx, ctx } : null;
}

export function listSheets(): { sheets: SheetInfo[]; rules: RuleSummary[] } {
  const sheets: SheetInfo[] = [];
  const out: RuleSummary[] = [];
  pageSheets().forEach((s, index) => {
    const rules = safeRules(s);
    const info: SheetInfo = { index, href: s.href, label: sheetLabel(s, index), accessible: !!rules, ruleCount: 0 };
    if (rules) {
      walk(rules, [], [], (rule, path, ctx) => {
        info.ruleCount++;
        out.push({ id: `${index}:${path.join('.')}`, sheet: index, selector: rule.selectorText, context: ctx.map((c) => c.header) });
      });
    }
    sheets.push(info);
  });
  return { sheets, rules: out };
}

export function getRule(id: string): RuleDetail | null {
  const found = resolveRule(id);
  if (!found) return null;
  return {
    id, sheet: found.sheet, selector: found.rule.selectorText, context: found.ctx.map((c) => c.header),
    props: parseDeclarations(found.rule.style.cssText),
  };
}

const matchesAny = (el: Element, sel: string) => {
  try { return el.matches(sel); } catch { return false; }
};

function matchedRules(el: Element): MatchedRule[] {
  const found: Array<MatchedRule & { order: number }> = [];
  let order = 0;
  pageSheets().forEach((s, sheetIdx) => {
    const rules = safeRules(s);
    if (!rules) return;
    const label = sheetLabel(s, sheetIdx);
    walk(rules, [], [], (rule, path, ctx) => {
      order++;
      if (!ctx.every(ctxApplies)) return;
      let best: { sel: string; spec: [number, number, number] } | null = null;
      for (const part of splitSelectorList(rule.selectorText)) {
        if (!matchesAny(el, part)) continue;
        const spec = specificity(part);
        if (!best || compareSpec(spec, best.spec) > 0) best = { sel: part, spec };
      }
      if (!best) return;
      found.push({
        id: `${sheetIdx}:${path.join('.')}`, selector: rule.selectorText, matchedSelector: best.sel,
        context: ctx.map((c) => c.header), source: label, specificity: best.spec,
        props: parseDeclarations(rule.style.cssText), order,
      });
    });
  });
  // Highest priority first: specificity, then later declaration.
  found.sort((a, b) => compareSpec(b.specificity, a.specificity) || b.order - a.order);
  return found.map((f) => {
    const r: MatchedRule & { order?: number } = { ...f };
    delete r.order;
    return r;
  });
}

function matchedOverrides(el: Element): StyleOverride[] {
  const st = getOverrides();
  if (!st.enabled) return [];
  return st.rules.filter((r) => r.enabled && splitSelectorList(r.selector).some((p) => matchesAny(el, p)));
}

export function describeElement(el: Element): ElementStyles {
  const cs = getComputedStyle(el);
  const computed: ElementStyles['computed'] = [];
  for (let i = 0; i < cs.length; i++) computed.push({ name: cs[i], value: cs.getPropertyValue(cs[i]) });
  computed.sort((a, b) => a.name.localeCompare(b.name));

  const box = el.getBoundingClientRect();
  return {
    key: cssPath(el),
    tag: el.tagName.toLowerCase(),
    id: el.id || null,
    classes: Array.from(el.classList),
    width: Math.round(box.width),
    height: Math.round(box.height),
    hasParent: !!el.parentElement && el !== document.documentElement,
    hasChild: el.children.length > 0,
    forceImportant: getOverrides().forceImportant,
    rules: matchedRules(el),
    inline: parseDeclarations(el.getAttribute('style') ?? ''),
    overrides: matchedOverrides(el),
    computed,
  };
}

/** Context (@media etc.) of a page rule → context for an override. */
export const contextForOverride = (headers: string[]) => overrideContext(headers);

export function queryAll(selector: string, limit = 50): Element[] {
  try { return Array.from(document.querySelectorAll(selector)).slice(0, limit); } catch { return []; }
}
