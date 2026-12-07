import { describe, expect, it } from 'vitest';
import {
  applyRedirect, buildRedirectDnr, countHits, newRedirectRule, ruleWarnings, simulateChain,
  urlFilterToRegExp, validateRedirectRule,
} from '../src/shared/redirectRules';
import { REDIRECT_ID_BASE } from '../src/shared/headerRules';

const rule = (p: object) => newRedirectRule({ scope: 'global', ...p });

describe('urlFilterToRegExp', () => {
  it('substring, asterisk and anchors', () => {
    expect(urlFilterToRegExp('example.com/a').test('https://x.example.com/a/b')).toBe(true);
    expect(urlFilterToRegExp('a*c').test('xxabbbcx')).toBe(true);
    expect(urlFilterToRegExp('|https://x.com/s.css|').test('https://x.com/s.css')).toBe(true);
    expect(urlFilterToRegExp('|https://x.com/s.css|').test('https://x.com/s.css?v=1')).toBe(false);
  });
  it('|| is the start of a domain or subdomain', () => {
    const re = urlFilterToRegExp('||example.com/a');
    expect(re.test('https://example.com/a')).toBe(true);
    expect(re.test('http://sub.example.com/a/b')).toBe(true);
    expect(re.test('https://notexample.com/a')).toBe(false);
  });
});

describe('applyRedirect', () => {
  it('exact: replacing a specific URL', () => {
    const r = rule({ mode: 'exact', pattern: 'https://example1.com/styles.css', target: 'https://example1.com/base.css' });
    expect(applyRedirect(r, 'https://example1.com/styles.css')).toBe('https://example1.com/base.css');
    expect(applyRedirect(r, 'https://example1.com/styles.css?v=2')).toBeNull();
  });
  it('contains: any requests with the substring', () => {
    const r = rule({ mode: 'contains', pattern: '/api/v1/', target: 'http://localhost:8081/mock' });
    expect(applyRedirect(r, 'https://site.com/api/v1/users')).toBe('http://localhost:8081/mock');
  });
  it('regex: group substitution, replacing the whole URL and only a fragment', () => {
    const full = rule({ mode: 'regex', pattern: '^https://api\\.site\\.com/(.*)$', target: 'http://localhost:8081/\\1' });
    expect(applyRedirect(full, 'https://api.site.com/users?id=1')).toBe('http://localhost:8081/users?id=1');
    const part = rule({ mode: 'regex', pattern: 'cdn\\.site\\.com', target: 'localhost:3000' });
    expect(applyRedirect(part, 'https://cdn.site.com/a.js')).toBe('https://localhost:3000/a.js');
  });
  it('an invalid rule replaces nothing', () => {
    expect(applyRedirect(rule({ pattern: '', target: 'https://a.b' }), 'https://x')).toBeNull();
  });
});

describe('validate / warnings', () => {
  it('validates the fields', () => {
    expect(validateRedirectRule(rule({ pattern: '', target: 'https://a.b' }))).toMatch(/which requests/);
    expect(validateRedirectRule(rule({ pattern: 'x', target: 'not a url' }))).toMatch(/absolute/);
    expect(validateRedirectRule(rule({ mode: 'regex', pattern: '(', target: 'x' }))).toMatch(/regular/i);
    expect(validateRedirectRule(rule({ scope: 'tab', pattern: 'x', target: 'https://a.b' }))).toMatch(/tabId/);
    expect(validateRedirectRule(rule({ mode: 'regex', pattern: '^a(.*)', target: '\\1' }))).toBeNull();
  });
  it('warns about loops', () => {
    expect(ruleWarnings(rule({ mode: 'contains', pattern: 'example.com', target: 'https://example.com/x' }))).toHaveLength(1);
    expect(ruleWarnings(rule({ mode: 'exact', pattern: 'https://a.b/1', target: 'https://a.b/2' }))).toHaveLength(0);
  });
});

describe('buildRedirectDnr', () => {
  it('builds url / regexSubstitution actions and conditions', () => {
    const a = newRedirectRule({ tabId: 5, mode: 'exact', pattern: 'https://a.b/s.css', target: 'https://a.b/base.css' });
    const b = rule({ mode: 'regex', pattern: '^https://x/(.*)$', target: 'http://l/\\1', resourceTypes: ['xmlhttprequest'] });
    const { items } = buildRedirectDnr({ enabled: true, rules: [a, b] });
    expect(items[0].rule.id).toBe(REDIRECT_ID_BASE);
    expect(items[0].rule.action).toEqual({ type: 'redirect', redirect: { url: 'https://a.b/base.css' } });
    expect(items[0].rule.condition.urlFilter).toBe('|https://a.b/s.css|');
    expect(items[0].rule.condition.tabIds).toEqual([5]);
    expect(items[1].rule.action.redirect).toEqual({ regexSubstitution: 'http://l/\\1' });
    expect(items[1].rule.condition.regexFilter).toBe('^https://x/(.*)$');
    expect(items[1].rule.condition.resourceTypes).toEqual(['xmlhttprequest']);
    expect(items[0].rule.priority).toBeGreaterThan(items[1].rule.priority);
  });
  it('disabled and invalid rules are skipped', () => {
    const off = rule({ enabled: false, pattern: 'a', target: 'https://a.b' });
    const bad = rule({ pattern: '', target: '' });
    const r = buildRedirectDnr({ enabled: true, rules: [off, bad] });
    expect(r.items).toHaveLength(0);
    expect(r.errors[bad.id]).toBeDefined();
    expect(buildRedirectDnr({ enabled: false, rules: [rule({ pattern: 'a', target: 'https://a.b' })] }).items).toHaveLength(0);
  });
});

describe('simulateChain / countHits', () => {
  it('follows the chain and finds a loop', () => {
    const a = rule({ pattern: 'https://a.b/1', target: 'https://a.b/2' });
    const b = rule({ pattern: 'https://a.b/2', target: 'https://a.b/3' });
    expect(simulateChain([a, b], 'https://a.b/1')).toEqual({ chain: ['https://a.b/1', 'https://a.b/2', 'https://a.b/3'], loop: false });
    const c = rule({ pattern: 'https://a.b/3', target: 'https://a.b/1' });
    expect(simulateChain([a, b, c], 'https://a.b/1').loop).toBe(true);
  });
  it('counts hits by the log', () => {
    const r = rule({ pattern: 'https://a.b/s.css', target: 'https://a.b/base.css' });
    const log = [
      { url: 'https://a.b/s.css', redirectUrl: 'https://a.b/base.css' },
      { url: 'https://a.b/base.css' },
      { url: 'https://a.b/other.css' },
    ];
    expect(countHits(r, log)).toBe(1);
  });
});
