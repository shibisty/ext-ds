import { describe, expect, it } from 'vitest';
import { ALL_RESOURCE_TYPES, buildDnrRules, newRule, validateRule } from '../src/shared/headerRules';

describe('headerRules', () => {
  it('validates rules', () => {
    expect(validateRule(newRule({ header: '' }))).toMatch(/header name/);
    expect(validateRule(newRule({ header: 'Bad Name', tabId: 1 }))).toMatch(/Invalid header/);
    expect(validateRule(newRule({ header: 'X-A', scope: 'tab' }))).toMatch(/tabId/);
    expect(validateRule(newRule({ header: 'X-A', tabId: 1, isRegex: true, urlFilter: '(' }))).toMatch(/regular/i);
    expect(validateRule(newRule({ header: 'X-A', tabId: 1 }))).toBeNull();
  });

  it('builds a DNR rule for a tab with explicit resource types', () => {
    const rule = newRule({ header: 'X-Test', value: '1', tabId: 7, urlFilter: 'api.example.com' });
    const { items } = buildDnrRules({ enabled: true, rules: [rule] });
    expect(items).toHaveLength(1);
    const r = items[0].rule;
    expect(r.id).toBe(1);
    expect(r.action).toEqual({ type: 'modifyHeaders', requestHeaders: [{ header: 'X-Test', operation: 'set', value: '1' }] });
    expect(r.condition.tabIds).toEqual([7]);
    expect(r.condition.urlFilter).toBe('api.example.com');
    expect(r.condition.resourceTypes).toEqual(ALL_RESOURCE_TYPES); // otherwise main_frame is not covered
  });

  it('remove without value, response headers, regex, global without tabIds', () => {
    const rule = newRule({ header: 'Content-Security-Policy', kind: 'response', op: 'remove', scope: 'global', isRegex: true, urlFilter: '^https://a\\.b/' });
    const { items } = buildDnrRules({ enabled: true, rules: [rule] });
    const r = items[0].rule;
    expect(r.action.responseHeaders).toEqual([{ header: 'Content-Security-Policy', operation: 'remove' }]);
    expect(r.condition.regexFilter).toBe('^https://a\\.b/');
    expect(r.condition.tabIds).toBeUndefined();
  });

  it('rules higher in the list win; disabled and invalid ones are skipped', () => {
    const a = newRule({ header: 'A', tabId: 1 });
    const off = newRule({ header: 'B', tabId: 1, enabled: false });
    const bad = newRule({ header: '', tabId: 1 });
    const c = newRule({ header: 'C', tabId: 1 });
    const { items, errors } = buildDnrRules({ enabled: true, rules: [a, off, bad, c] });
    expect(items.map((i) => i.sourceId)).toEqual([a.id, c.id]);
    expect(items[0].rule.priority).toBeGreaterThan(items[1].rule.priority);
    expect(items.map((i) => i.rule.id)).toEqual([1, 2]);
    expect(errors[bad.id]).toBeDefined();
  });

  it('builds nothing when the rules switch is off', () => {
    expect(buildDnrRules({ enabled: false, rules: [newRule({ header: 'A', tabId: 1 })] }).items).toHaveLength(0);
  });
});
