import { splitTopLevel } from './cssText';
import type { Spec } from './types';

export const splitSelectorList = (sel: string): string[] => splitTopLevel(sel, ',').map((s) => s.trim()).filter(Boolean);

const add = (a: Spec, b: Spec): Spec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const compareSpec = (a: Spec, b: Spec) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

const IDENT = /^(?:[\w\u00A0-\uFFFF-]|\\.)+/;
const MAX_OF = new Set(['not', 'is', 'matches', 'has', '-webkit-any', '-moz-any']);
const LEGACY_PSEUDO_ELEMENTS = new Set(['before', 'after', 'first-line', 'first-letter']);

/** Specificity of a single selector (not a list): [id, class/attr/pseudo-class, type/pseudo-element]. */
export function specificity(selector: string): Spec {
  const str = selector;
  let s: Spec = [0, 0, 0];
  let i = 0;

  const readIdent = () => {
    const m = IDENT.exec(str.slice(i));
    if (m) i += m[0].length;
    return m ? m[0] : '';
  };
  /** Positioned at '(': returns the contents of the parentheses and moves past ')'. */
  const readParens = () => {
    const start = i;
    let depth = 0;
    let quote = '';
    for (; i < str.length; i++) {
      const c = str[i];
      if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; continue; }
      if (c === '"' || c === "'") quote = c;
      else if (c === '(') depth++;
      else if (c === ')' && --depth === 0) { i++; return str.slice(start + 1, i - 1); }
    }
    return str.slice(start + 1);
  };

  while (i < str.length) {
    const c = str[i];
    if (c === '#') { i++; readIdent(); s[0]++; }
    else if (c === '.') { i++; readIdent(); s[1]++; }
    else if (c === '[') {
      let quote = '';
      for (i++; i < str.length; i++) {
        const ch = str[i];
        if (quote) { if (ch === '\\') i++; else if (ch === quote) quote = ''; continue; }
        if (ch === '"' || ch === "'") quote = ch;
        else if (ch === ']') { i++; break; }
      }
      s[1]++;
    } else if (c === ':') {
      i++;
      if (str[i] === ':') {
        i++; readIdent();
        if (str[i] === '(') readParens();
        s[2]++;
      } else {
        const name = readIdent().toLowerCase();
        const arg = str[i] === '(' ? readParens() : '';
        if (LEGACY_PSEUDO_ELEMENTS.has(name)) s[2]++;
        else if (name === 'where') { /* always 0 */ }
        else if (MAX_OF.has(name)) {
          const best = splitSelectorList(arg).map(specificity).reduce<Spec>((m, x) => (compareSpec(x, m) > 0 ? x : m), [0, 0, 0]);
          s = add(s, best);
        } else s[1]++;
      }
    } else if (/[\w\u00A0-\uFFFF\\-]/.test(c)) {
      if (!readIdent()) i++;
      s[2]++;
    } else i++; // *, combinators, whitespace, |
  }
  return s;
}
