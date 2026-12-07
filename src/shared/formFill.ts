import { parseColor, toHex } from './color';
import type { Rng } from './generators';

/** Converts a value to the format accepted by <input type=…>. */
export function normalizeForType(type: string, value: string): string {
  const v = value.trim();
  switch (type) {
    case 'date': { const m = /^(\d{4}-\d{2}-\d{2})/.exec(v); return m ? m[1] : v; }
    case 'time': { const m = /(?:^|T|\s)(\d{2}:\d{2})/.exec(v); return m ? m[1] : v; }
    case 'datetime-local': {
      const m = /^(\d{4}-\d{2}-\d{2})[T\s](\d{2}:\d{2})/.exec(v);
      if (m) return `${m[1]}T${m[2]}`;
      const d = /^(\d{4}-\d{2}-\d{2})$/.exec(v);
      return d ? `${d[1]}T00:00` : v;
    }
    case 'month': { const m = /^(\d{4}-\d{2})/.exec(v); return m ? m[1] : v; }
    case 'number': case 'range': { const n = parseFloat(v.replace(',', '.')); return Number.isNaN(n) ? '' : String(n); }
    case 'color': { const c = parseColor(v); return c ? toHex(c, false) : '#000000'; }
    default: return value;
  }
}

/** Checkbox value: yes/no. */
export function isTruthy(value: string): boolean {
  return /^(@checked|1|true|yes|y|on|checked|да|вкл|так|увімк)$/i.test(value.trim());
}

export interface OptionLike { value: string; text: string; disabled?: boolean }

/** Index of the matching <select>/radio option or -1. '@random' picks a random non-empty one. */
export function pickOption(options: OptionLike[], wanted: string, rng: Rng): number {
  const w = wanted.trim();
  if (w === '@random') {
    const idx = options.map((o, i) => (!o.disabled && o.value !== '' ? i : -1)).filter((i) => i >= 0);
    return idx.length ? idx[Math.floor(rng() * idx.length)] : -1;
  }
  const lw = w.toLowerCase();
  const tests: Array<(o: OptionLike) => boolean> = [
    (o) => o.value === w,
    (o) => o.value.toLowerCase() === lw,
    (o) => o.text.trim().toLowerCase() === lw,
    (o) => !!lw && o.text.trim().toLowerCase().startsWith(lw),
    (o) => !!lw && o.text.toLowerCase().includes(lw),
  ];
  for (const t of tests) {
    const i = options.findIndex((o) => !o.disabled && t(o));
    if (i >= 0) return i;
  }
  return -1;
}
