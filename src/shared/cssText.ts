import type { StyleProp } from './types';

/** Splits a string by a separator outside parentheses and quotes; comments are dropped. */
export function splitTopLevel(input: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = '';
  let cur = '';
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quote) {
      cur += c;
      if (c === '\\') cur += input[++i] ?? '';
      else if (c === quote) quote = '';
      continue;
    }
    if (c === '"' || c === "'") { quote = c; cur += c; continue; }
    if (c === '/' && input[i + 1] === '*') {
      const end = input.indexOf('*/', i + 2);
      i = end < 0 ? input.length : end + 1;
      continue;
    }
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth = Math.max(0, depth - 1);
    if (c === sep && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += c;
  }
  out.push(cur);
  return out;
}

/** Parses a rule body (`a: b; c: d !important`) into a property list; shorthands stay as they are. */
export function parseDeclarations(cssText: string): StyleProp[] {
  const props: StyleProp[] = [];
  for (const raw of splitTopLevel(cssText, ';')) {
    const d = raw.trim();
    const i = d.indexOf(':');
    if (i <= 0) continue;
    const name = d.slice(0, i).trim();
    let value = d.slice(i + 1).trim();
    let important = false;
    const m = /\s*!\s*important\s*$/i.exec(value);
    if (m) { important = true; value = value.slice(0, m.index).trim(); }
    props.push({ name: name.startsWith('--') ? name : name.toLowerCase(), value, important });
  }
  return props;
}
