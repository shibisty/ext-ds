import { describe, expect, it } from 'vitest';
import { compareSpec, specificity, splitSelectorList } from '../src/shared/specificity';

describe('specificity', () => {
  it('counts id / class / type', () => {
    expect(specificity('*')).toEqual([0, 0, 0]);
    expect(specificity('li')).toEqual([0, 0, 1]);
    expect(specificity('ul li')).toEqual([0, 0, 2]);
    expect(specificity('#a .b.c d > e')).toEqual([1, 2, 2]);
    expect(specificity('a[href="x y"]:hover')).toEqual([0, 2, 1]);
    expect(specificity('p::before')).toEqual([0, 0, 2]);
    expect(specificity('p:after')).toEqual([0, 0, 2]);
  });
  it('handles :not/:is/:where', () => {
    expect(specificity(':not(#a)')).toEqual([1, 0, 0]);
    expect(specificity(':is(.a, #b) p')).toEqual([1, 0, 1]);
    expect(specificity(':where(#a) p')).toEqual([0, 0, 1]);
    expect(specificity('a:nth-child(2n+1)')).toEqual([0, 1, 1]);
  });
  it('compares and splits a selector list', () => {
    expect(compareSpec([1, 0, 0], [0, 9, 9])).toBeGreaterThan(0);
    expect(splitSelectorList('a, b:is(.x, .y), c[d="1,2"]')).toEqual(['a', 'b:is(.x, .y)', 'c[d="1,2"]']);
  });
});
