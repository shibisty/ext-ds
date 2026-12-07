import { ALL_RESOURCE_TYPES, REDIRECT_ID_BASE, type BuiltRule } from './headerRules';
import type { RedirectRule, RedirectsState } from './types';
import { t } from './i18n/core';

export function newRedirectRule(partial: Partial<RedirectRule> = {}): RedirectRule {
  return {
    id: crypto.randomUUID(), enabled: true, name: '', scope: 'tab', mode: 'exact',
    pattern: '', target: '', resourceTypes: [], ...partial,
  };
}

/** urlFilter value for DNR: in exact mode it is wrapped in `|…|` anchors. */
export const effectiveUrlFilter = (r: RedirectRule) => (r.mode === 'exact' ? `|${r.pattern.trim()}|` : r.pattern.trim());

export function validateRedirectRule(r: RedirectRule): string | null {
  if (!r.pattern.trim()) return t('Enter which requests to redirect');
  if (!r.target.trim()) return t('Enter the target URL');
  if (r.scope === 'tab' && r.tabId === undefined) return t('A tab rule needs a tabId');
  if (r.mode === 'regex') {
    try { new RegExp(r.pattern); } catch { return t('Invalid regular expression'); }
  } else {
    try { new URL(r.target.trim()); } catch { return t('The target URL must be absolute (https://…)'); }
  }
  return null;
}

/** Warnings that do not block saving (e.g. a possible loop). */
export function ruleWarnings(r: RedirectRule): string[] {
  const out: string[] = [];
  if (validateRedirectRule(r)) return out;
  if (r.mode === 'regex') {
    const sample = applyRedirect(r, r.pattern.replace(/[\\^$.*+?()[\]{}|]/g, ''));
    if (sample && applyRedirect(r, sample) !== null) out.push(t('The substitution result matches the pattern again: a loop is possible'));
  } else if (applyRedirect(r, r.target.trim()) !== null) {
    out.push(t('The target URL matches the pattern of this very rule: a loop is possible'));
  }
  return out;
}

/** Builds DNR rules; ids start at REDIRECT_ID_BASE. Rules higher in the list win. */
export function buildRedirectDnr(state: RedirectsState, idBase = REDIRECT_ID_BASE) {
  const items: BuiltRule[] = [];
  const errors: Record<string, string> = {};
  if (!state.enabled) return { items, errors };

  state.rules.forEach((r, i) => {
    if (!r.enabled) return;
    const err = validateRedirectRule(r);
    if (err) { errors[r.id] = err; return; }

    const condition: any = { resourceTypes: r.resourceTypes.length ? r.resourceTypes : ALL_RESOURCE_TYPES };
    if (r.mode === 'regex') condition.regexFilter = r.pattern.trim();
    else condition.urlFilter = effectiveUrlFilter(r);
    if (r.scope === 'tab') condition.tabIds = [r.tabId];

    items.push({
      sourceId: r.id,
      rule: {
        id: idBase + items.length,
        priority: state.rules.length - i,
        action: {
          type: 'redirect',
          redirect: r.mode === 'regex' ? { regexSubstitution: r.target.trim() } : { url: r.target.trim() },
        },
        condition,
      },
    });
  });
  return { items, errors };
}

/* ---------- Local emulation (for URL testing and the hit counter) ---------- */

const escapeRe = (c: string) => c.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');

/** An approximate implementation of the declarativeNetRequest urlFilter syntax. */
export function urlFilterToRegExp(filter: string): RegExp {
  let s = filter;
  let prefix = '';
  let suffix = '';
  if (s.startsWith('||')) { prefix = '^[a-z][a-z0-9+.-]*:\\/\\/([^/]*\\.)?'; s = s.slice(2); }
  else if (s.startsWith('|')) { prefix = '^'; s = s.slice(1); }
  if (s.endsWith('|')) { suffix = '$'; s = s.slice(0, -1); }
  const body = [...s].map((c) => (c === '*' ? '.*' : c === '^' ? '(?:[^a-zA-Z0-9_\\-.%]|$)' : escapeRe(c))).join('');
  return new RegExp(prefix + body + suffix, 'i');
}

/** The rule's result for a URL, or null if the rule does not match (resource type and scope are ignored). */
export function applyRedirect(r: RedirectRule, url: string): string | null {
  if (validateRedirectRule({ ...r, scope: 'global' })) return null;
  if (r.mode === 'regex') {
    const m = new RegExp(r.pattern.trim(), 'i').exec(url);
    if (!m) return null;
    // DNR replaces the first match inside the URL: \0 is the whole match, \1…\9 are groups, \\ is a backslash.
    const subst = r.target.trim().replace(/\\([0-9\\])/g, (_, c) => (c === '\\' ? '\\' : m[Number(c)] ?? ''));
    return url.slice(0, m.index) + subst + url.slice(m.index + m[0].length);
  }
  return urlFilterToRegExp(effectiveUrlFilter(r)).test(url) ? r.target.trim() : null;
}

/** The redirect chain for a URL (as the browser will see it). */
export function simulateChain(rules: RedirectRule[], url: string, maxHops = 10) {
  const chain = [url];
  let loop = false;
  for (let i = 0; i < maxHops; i++) {
    const cur = chain[chain.length - 1];
    let next: string | null = null;
    for (const r of rules) {
      const res = applyRedirect(r, cur);
      if (res !== null && res !== cur) { next = res; break; }
    }
    if (next === null) break;
    if (chain.includes(next)) { chain.push(next); loop = true; break; }
    chain.push(next);
  }
  return { chain, loop };
}

/** How many log entries confirm that the rule fired. */
export function countHits(r: RedirectRule, requests: Array<{ url: string; redirectUrl?: string }>): number {
  const urls = new Set(requests.map((q) => q.url));
  let n = 0;
  for (const q of requests) {
    const res = applyRedirect(r, q.url);
    if (res !== null && res !== q.url && (q.redirectUrl === res || urls.has(res))) n++;
  }
  return n;
}
