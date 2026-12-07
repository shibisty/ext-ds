import { describe, expect, it } from 'vitest';
import { buildBlocks, buildRuleBlock, mergeProps } from '../src/shared/cascade';
import type { ElementStyles } from '../src/shared/types';

const p = (name: string, value: string, important = false) => ({ name, value, important });
const base = (over: Partial<ElementStyles>): ElementStyles => ({
  key: '#box', tag: 'div', id: 'box', classes: [], width: 10, height: 10, hasParent: true, hasChild: false, forceImportant: true,
  rules: [], inline: [], overrides: [], computed: [], ...over,
});
const rule = (id: string, selector: string, props: ReturnType<typeof p>[], context: string[] = []) =>
  ({ id, selector, matchedSelector: selector, context, source: 'a.css', specificity: [0, 1, 0] as [number, number, number], props });

describe('cascade', () => {
  it('mergeProps: changed and added properties', () => {
    const merged = mergeProps([p('color', 'red'), p('margin', '0')], { selector: '.a', context: [], enabled: true, props: [p('color', 'blue'), p('padding', '1px')] });
    expect(merged.map((x) => [x.name, x.value, x.overridden, x.added, x.original])).toEqual([
      ['color', 'blue', true, false, 'red'], ['margin', '0', false, false, undefined], ['padding', '1px', false, true, undefined],
    ]);
  });

  it('buildBlocks: block order and overridden properties', () => {
    const el = base({
      inline: [p('color', 'green')],
      rules: [rule('1:0', '.a', [p('color', 'red'), p('margin', '0')]), rule('1:1', 'div', [p('color', 'black'), p('margin', '5px')])],
    });
    const blocks = buildBlocks(el);
    expect(blocks.map((b) => b.kind)).toEqual(['inline', 'rule', 'rule']);
    const lost = (bi: number, name: string) => blocks[bi].props.find((x) => x.name === name)!.lost;
    expect(lost(0, 'color')).toBe(false); // inline beats rules
    expect(lost(1, 'color')).toBe(true);
    expect(lost(1, 'margin')).toBe(false);
    expect(lost(2, 'margin')).toBe(true);
  });

  it('!important on the page beats inline; a Dev Studio override (force) beats everything except its own priority', () => {
    const el = base({ inline: [p('color', 'green')], rules: [rule('1:0', '.a', [p('color', 'red', true)])] });
    let blocks = buildBlocks(el);
    expect(blocks[0].props[0].lost).toBe(true);
    expect(blocks[1].props[0].lost).toBe(false);

    const withOvr = base({
      ...el,
      overrides: [{ selector: '.a', context: [], enabled: true, props: [p('color', 'blue')] }],
    });
    blocks = buildBlocks(withOvr);
    const ruleBlock = blocks.find((b) => b.kind === 'rule')!;
    expect(ruleBlock.props[0]).toMatchObject({ value: 'blue', overridden: true, original: 'red', lost: false });
    expect(blocks.find((b) => b.kind === 'inline')!.props[0].lost).toBe(true);
  });

  it('overrides without a source rule on the page are shown as a separate block; inline overrides go inside inline', () => {
    const el = base({
      overrides: [
        { selector: '#box', context: [], enabled: true, props: [p('outline', '1px solid red')] },
        { selector: 'body', context: [], enabled: true, props: [p('margin', '0')] },
      ],
    });
    const blocks = buildBlocks(el);
    expect(blocks.map((b) => [b.kind, b.title])).toEqual([['override', 'body'], ['inline', 'element.style']]);
    expect(blocks[1].props[0]).toMatchObject({ name: 'outline', added: true });
  });

  it('buildRuleBlock: an @layer context does not prevent finding the override', () => {
    const block = buildRuleBlock(
      { id: '0:1', selector: '.a', context: ['@layer x', '@media print'], props: [p('color', 'red')] },
      [{ selector: '.a', context: ['@media print'], enabled: true, props: [p('color', 'blue')] }],
    );
    expect(block.props[0]).toMatchObject({ value: 'blue', overridden: true });
    expect(block.target.context).toEqual(['@media print']);
  });
});
