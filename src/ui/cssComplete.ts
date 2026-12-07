import { COLOR_KEYWORDS, COLOR_PROPS, GLOBAL_KEYWORDS, SHORTHANDS, VALUE_KEYWORDS } from '@/shared/cssData';

let cached: string[] | null = null;

/** Property names: taken from the browser itself (getComputedStyle enumerates all longhands) + shorthands. */
export function cssPropertyNames(): string[] {
  if (cached) return cached;
  const names = new Set<string>(SHORTHANDS);
  const cs = getComputedStyle(document.documentElement);
  for (let i = 0; i < cs.length; i++) names.add(cs[i]);
  cached = [...names].filter((n) => !n.startsWith('-webkit-') || n === '-webkit-line-clamp' || n === '-webkit-text-fill-color').sort();
  return cached;
}

export const isColorProp = (prop: string) => COLOR_PROPS.has(prop) || prop.endsWith('-color');

export function valueSuggestions(prop: string): string[] {
  const p = prop.toLowerCase();
  const list = [...(VALUE_KEYWORDS[p] ?? []), ...(isColorProp(p) ? COLOR_KEYWORDS : []), ...GLOBAL_KEYWORDS];
  return [...new Set(list)];
}

/** Is the value valid for the property (according to the browser)? Empty and custom properties: yes. */
export function cssSupports(prop: string, value: string): boolean {
  if (!prop || !value.trim() || prop.startsWith('--')) return true;
  try { return CSS.supports(prop, value); } catch { return true; }
}
