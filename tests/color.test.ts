import { describe, expect, it } from 'vitest';
import {
  composite, contrastRatio, formatColor, hslToRgb, parseColor, readableOn, rgbToHsl, toHex, wcag,
} from '../src/shared/color';

describe('parseColor', () => {
  it('hex: 3/4/6/8 digits, with and without #', () => {
    expect(parseColor('#f80')).toEqual({ r: 255, g: 136, b: 0, a: 1 });
    expect(parseColor('#F80A')).toMatchObject({ r: 255, g: 136, b: 0, a: 0.667 });
    expect(parseColor('4f46e5')).toEqual({ r: 79, g: 70, b: 229, a: 1 });
    expect(parseColor('#00000080')?.a).toBeCloseTo(0.502, 2);
    expect(parseColor('abc')).toBeNull(); // 3 digits without # is a word, not a color
  });
  it('rgb/rgba: commas, spaces, percentages, slash', () => {
    expect(parseColor('rgb(10, 20, 30)')).toEqual({ r: 10, g: 20, b: 30, a: 1 });
    expect(parseColor('rgba(10 20 30 / 50%)')).toEqual({ r: 10, g: 20, b: 30, a: 0.5 });
    expect(parseColor('rgb(100%, 0%, 0%)')).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(parseColor('rgb(300, -5, 0)')).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(parseColor('rgb(1, 2)')).toBeNull();
  });
  it('hsl/hsla', () => {
    expect(parseColor('hsl(0, 100%, 50%)')).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(parseColor('hsla(120deg 100% 25% / 0.5)')).toEqual({ r: 0, g: 128, b: 0, a: 0.5 });
    expect(parseColor('hsl(x, 1%, 1%)')).toBeNull();
  });
  it('garbage gives null', () => {
    for (const s of ['', 'red', '#12', '#ggg', 'rgb()', 'hello']) expect(parseColor(s)).toBeNull();
  });
});

describe('conversion and formatting', () => {
  it('rgb <-> hsl', () => {
    const { h, s, l } = rgbToHsl(79, 70, 229);
    expect(Math.round(h)).toBe(243);
    expect(Math.round(s)).toBe(75);
    expect(Math.round(l)).toBe(59);
    expect(hslToRgb(240, 100, 50)).toEqual({ r: 0, g: 0, b: 255 });
    expect(rgbToHsl(128, 128, 128)).toMatchObject({ h: 0, s: 0 });
  });
  it('formatColor and toHex', () => {
    const c = { r: 79, g: 70, b: 229, a: 1 };
    expect(formatColor(c, 'hex')).toBe('#4f46e5');
    expect(formatColor(c, 'rgb')).toBe('rgb(79, 70, 229)');
    expect(formatColor(c, 'hsl')).toBe('hsl(243, 75%, 59%)');
    const t = { ...c, a: 0.5 };
    expect(formatColor(t, 'hex')).toBe('#4f46e580');
    expect(formatColor(t, 'rgb')).toBe('rgba(79, 70, 229, 0.5)');
    expect(formatColor(t, 'hsl')).toBe('hsla(243, 75%, 59%, 0.5)');
    expect(toHex(t, false)).toBe('#4f46e5');
  });
  it('round trip: hex → parse → hex', () => {
    for (const h of ['#000000', '#ffffff', '#1a2b3c', '#ff00aa']) expect(toHex(parseColor(h)!)).toBe(h);
  });
});

describe('contrast (WCAG)', () => {
  const black = { r: 0, g: 0, b: 0, a: 1 };
  const white = { r: 255, g: 255, b: 255, a: 1 };
  it('black on white = 21, identical = 1', () => {
    expect(contrastRatio(black, white)).toBeCloseTo(21, 5);
    expect(contrastRatio(white, white)).toBeCloseTo(1, 5);
  });
  it('a known value: #767676 on white ≈ 4.54 (AA)', () => {
    const r = contrastRatio(parseColor('#767676')!, white);
    expect(r).toBeGreaterThan(4.5);
    expect(r).toBeLessThan(4.6);
    expect(wcag(r)).toEqual({ aaNormal: true, aaLarge: true, aaaNormal: false, aaaLarge: true });
  });
  it('transparency is blended with the background', () => {
    expect(composite({ ...black, a: 0.5 }, white)).toEqual({ r: 128, g: 128, b: 128, a: 1 });
    expect(contrastRatio({ ...black, a: 0 }, white)).toBeCloseTo(1, 5);
  });
  it('readableOn', () => {
    expect(readableOn(white)).toBe('#000000');
    expect(readableOn(black)).toBe('#ffffff');
  });
});
