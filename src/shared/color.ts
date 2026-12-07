export interface RGBA { r: number; g: number; b: number; /** 0..1 */ a: number }
export type ColorFormat = 'hex' | 'rgb' | 'hsl';

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const round = (n: number, d = 0) => { const k = 10 ** d; return Math.round(n * k) / k; };

/** Parses #hex / rgb() / rgba() / hsl() / hsla() (legacy and modern syntax). Color names are not supported. */
export function parseColor(input: string): RGBA | null {
  const s = input.trim().toLowerCase();
  if (!s) return null;

  const hex = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(s);
  if (hex && (s.startsWith('#') || hex[1].length === 6 || hex[1].length === 8)) {
    let h = hex[1];
    if (h.length <= 4) h = [...h].map((c) => c + c).join('');
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? round(n(6) / 255, 3) : 1 };
  }

  const fn = /^(rgba?|hsla?)\(\s*([^)]+)\)$/.exec(s);
  if (!fn) return null;
  const parts = fn[2].split(/[\s,/]+/).filter(Boolean);
  if (parts.length !== 3 && parts.length !== 4) return null;

  const alpha = (t?: string) => {
    if (t === undefined) return 1;
    const v = t.endsWith('%') ? parseFloat(t) / 100 : parseFloat(t);
    return Number.isFinite(v) ? clamp(v, 0, 1) : NaN;
  };
  const a = alpha(parts[3]);
  if (Number.isNaN(a)) return null;

  if (fn[1].startsWith('rgb')) {
    const ch = parts.slice(0, 3).map((t) => (t.endsWith('%') ? (parseFloat(t) / 100) * 255 : parseFloat(t)));
    if (ch.some((v) => !Number.isFinite(v))) return null;
    const [r, g, b] = ch.map((v) => Math.round(clamp(v, 0, 255)));
    return { r, g, b, a };
  }
  const h = parseFloat(parts[0]);
  const sat = parseFloat(parts[1]);
  const lig = parseFloat(parts[2]);
  if (![h, sat, lig].every(Number.isFinite)) return null;
  return { ...hslToRgb(h, clamp(sat, 0, 100), clamp(lig, 0, 100)), a };
}

export function rgbToHsl(r: number, g: number, b: number) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0, s = 0;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: s * 100, l: l * 100 };
}

export function hslToRgb(h: number, s: number, l: number) {
  const sn = s / 100, ln = l / 100;
  const hh = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ln - c / 2;
  const [r1, g1, b1] =
    hh < 60 ? [c, x, 0] : hh < 120 ? [x, c, 0] : hh < 180 ? [0, c, x] : hh < 240 ? [0, x, c] : hh < 300 ? [x, 0, c] : [c, 0, x];
  return { r: Math.round((r1 + m) * 255), g: Math.round((g1 + m) * 255), b: Math.round((b1 + m) * 255) };
}

const h2 = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');

/** #rrggbb; with withAlpha and a<1: #rrggbbaa. */
export function toHex(c: RGBA, withAlpha = true): string {
  const base = `#${h2(c.r)}${h2(c.g)}${h2(c.b)}`;
  return withAlpha && c.a < 1 ? base + h2(c.a * 255) : base;
}

export function formatColor(c: RGBA, fmt: ColorFormat): string {
  const opaque = c.a >= 1;
  if (fmt === 'hex') return toHex(c);
  if (fmt === 'rgb') return opaque ? `rgb(${c.r}, ${c.g}, ${c.b})` : `rgba(${c.r}, ${c.g}, ${c.b}, ${round(c.a, 2)})`;
  const { h, s, l } = rgbToHsl(c.r, c.g, c.b);
  const body = `${Math.round(h)}, ${Math.round(s)}%, ${Math.round(l)}%`;
  return opaque ? `hsl(${body})` : `hsla(${body}, ${round(c.a, 2)})`;
}

/** A translucent color over an opaque background. */
export function composite(fg: RGBA, bg: RGBA): RGBA {
  const a = fg.a;
  return {
    r: Math.round(fg.r * a + bg.r * (1 - a)),
    g: Math.round(fg.g * a + bg.g * (1 - a)),
    b: Math.round(fg.b * a + bg.b * (1 - a)),
    a: 1,
  };
}

/** Relative luminance per WCAG 2.x. */
export function luminance(c: RGBA): number {
  const lin = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}

/** Contrast of the text fg on the background bg (fg transparency is taken into account). */
export function contrastRatio(fg: RGBA, bg: RGBA): number {
  const l1 = luminance(composite(fg, bg));
  const l2 = luminance(bg);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

export function wcag(ratio: number) {
  return { aaNormal: ratio >= 4.5, aaLarge: ratio >= 3, aaaNormal: ratio >= 7, aaaLarge: ratio >= 4.5 };
}

/** A readable text color (black/white) for a label on the background c. */
export const readableOn = (c: RGBA): '#000000' | '#ffffff' => (luminance(c) > 0.179 ? '#000000' : '#ffffff');
