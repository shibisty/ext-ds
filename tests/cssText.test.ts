import { describe, expect, it } from 'vitest';
import { parseDeclarations, splitTopLevel } from '../src/shared/cssText';

describe('cssText', () => {
  it('splits by ; outside parentheses and quotes', () => {
    expect(splitTopLevel('a:1;b:url(data:image/png;base64,AAA);c:"x;y"', ';')).toEqual(['a:1', 'b:url(data:image/png;base64,AAA)', 'c:"x;y"']);
  });
  it('parses properties, !important and comments', () => {
    expect(parseDeclarations('Color: red; margin: 0 auto !important; /* x: y */ --My-Var: calc(1px + 2px);')).toEqual([
      { name: 'color', value: 'red', important: false },
      { name: 'margin', value: '0 auto', important: true },
      { name: '--My-Var', value: 'calc(1px + 2px)', important: false },
    ]);
  });
  it('skips garbage without a colon', () => {
    expect(parseDeclarations('foo; ; a: 1')).toEqual([{ name: 'a', value: '1', important: false }]);
  });
});
