import { describe, expect, it } from 'vitest';
import { applyOverrideOp, EMPTY_OVERRIDES, exportCss, overrideContext, ruleToCss } from '../src/shared/styleOverrides';
import type { OverridesState } from '../src/shared/types';

const set = (s: OverridesState, selector: string, name: string, value: string, extra: object = {}) =>
  applyOverrideOp(s, { type: 'setProp', selector, context: [], name, value, ...extra });

describe('styleOverrides', () => {
  it('creates a rule, updates and removes properties', () => {
    let s = set(EMPTY_OVERRIDES, '.a', 'Color', 'red');
    expect(s.rules).toHaveLength(1);
    expect(s.rules[0].props).toEqual([{ name: 'color', value: 'red', important: false }]);
    s = set(s, '.a', 'color', 'blue');
    s = set(s, '.a', 'margin', '0');
    expect(s.rules[0].props.map((p) => `${p.name}:${p.value}`)).toEqual(['color:blue', 'margin:0']);
    s = set(s, '.a', 'padding', '1px', { oldName: 'margin' });
    expect(s.rules[0].props.map((p) => p.name)).toEqual(['color', 'padding']);
    s = applyOverrideOp(s, { type: 'removeProp', selector: '.a', context: [], name: 'color' });
    s = applyOverrideOp(s, { type: 'removeProp', selector: '.a', context: [], name: 'padding' });
    expect(s.rules).toHaveLength(0); // an empty rule disappears
  });

  it('an empty value removes the property; the source state is not mutated', () => {
    const s1 = set(EMPTY_OVERRIDES, '.a', 'color', 'red');
    const s2 = set(s1, '.a', 'color', '  ');
    expect(s2.rules).toHaveLength(0);
    expect(s1.rules).toHaveLength(1);
    expect(EMPTY_OVERRIDES.rules).toHaveLength(0);
  });

  it('tells rules apart by context (@media)', () => {
    let s = set(EMPTY_OVERRIDES, '.a', 'color', 'red');
    s = applyOverrideOp(s, { type: 'setProp', selector: '.a', context: ['@media (max-width: 600px)'], name: 'color', value: 'blue' });
    expect(s.rules).toHaveLength(2);
    s = applyOverrideOp(s, { type: 'toggleRule', selector: '.a', context: [], enabled: false });
    expect(s.rules[0].enabled).toBe(false);
    s = applyOverrideOp(s, { type: 'removeRule', selector: '.a', context: ['@media (max-width: 600px)'] });
    expect(s.rules).toHaveLength(1);
  });

  it('generates CSS: forced !important and wrappers, layers are dropped', () => {
    const rule = { selector: '.a', context: ['@layer base', '@media (max-width: 600px)'], enabled: true, props: [{ name: 'color', value: 'red', important: false }] };
    expect(overrideContext(rule.context)).toEqual(['@media (max-width: 600px)']);
    expect(ruleToCss(rule, true)).toBe('@media (max-width: 600px) { .a { color: red !important; } }');
    expect(ruleToCss(rule, false)).toBe('@media (max-width: 600px) { .a { color: red; } }');
  });

  it('exports readable CSS', () => {
    let s = set(EMPTY_OVERRIDES, '.a', 'color', 'red', { important: true });
    s = applyOverrideOp(s, { type: 'setProp', selector: '.b', context: ['@media print'], name: 'display', value: 'none' });
    expect(exportCss(s)).toBe('.a {\n  color: red !important;\n}\n\n@media print {\n  .b {\n    display: none;\n  }\n}\n');
  });
});
