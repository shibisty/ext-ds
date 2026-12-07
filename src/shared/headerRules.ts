import type { HeaderRule, HeadersState } from './types';
import { t } from './i18n/core';

/** Ranges of DNR session rule ids: every subsystem owns its own. */
export const HEADER_ID_BASE = 1;
export const REDIRECT_ID_BASE = 10000;

/** Without an explicit list DNR does not apply a rule to main_frame. */
export const ALL_RESOURCE_TYPES = [
  'main_frame', 'sub_frame', 'stylesheet', 'script', 'image', 'font', 'object',
  'xmlhttprequest', 'ping', 'csp_report', 'media', 'websocket', 'other',
];

const TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

export function validateRule(r: HeaderRule): string | null {
  if (!r.header.trim()) return t('Enter the header name');
  if (!TOKEN.test(r.header.trim())) return t('Invalid header name');
  if (r.op !== 'remove' && r.value === undefined) return t('Enter the value');
  if (r.scope === 'tab' && r.tabId === undefined) return t('A tab rule needs a tabId');
  if (r.isRegex) {
    if (!r.urlFilter.trim()) return t('Enter the regular expression');
    try { new RegExp(r.urlFilter); } catch { return t('Invalid regular expression'); }
  }
  return null;
}

export interface DnrRule { id: number; priority: number; action: any; condition: any }
export interface BuiltRule { sourceId: string; rule: DnrRule }

/**
 * Turns our rules into DNR rules. Rules higher in the list get a higher priority.
 * Invalid rules are skipped and reported in errors.
 */
export function buildDnrRules(state: HeadersState, idBase = HEADER_ID_BASE) {
  const items: BuiltRule[] = [];
  const errors: Record<string, string> = {};
  if (!state.enabled) return { items, errors };

  state.rules.forEach((r, i) => {
    if (!r.enabled) return;
    const err = validateRule(r);
    if (err) { errors[r.id] = err; return; }

    const op: any = { header: r.header.trim(), operation: r.op };
    if (r.op !== 'remove') op.value = r.value;

    const condition: any = { resourceTypes: r.resourceTypes.length ? r.resourceTypes : ALL_RESOURCE_TYPES };
    if (r.urlFilter.trim()) condition[r.isRegex ? 'regexFilter' : 'urlFilter'] = r.urlFilter.trim();
    if (r.scope === 'tab') condition.tabIds = [r.tabId];

    items.push({
      sourceId: r.id,
      rule: {
        id: idBase + items.length,
        priority: state.rules.length - i,
        action: { type: 'modifyHeaders', [r.kind === 'request' ? 'requestHeaders' : 'responseHeaders']: [op] },
        condition,
      },
    });
  });
  return { items, errors };
}

export function newRule(partial: Partial<HeaderRule> = {}): HeaderRule {
  return {
    id: crypto.randomUUID(), enabled: true, name: '', scope: 'tab', urlFilter: '', isRegex: false,
    resourceTypes: [], kind: 'request', op: 'set', header: '', value: '', ...partial,
  };
}
