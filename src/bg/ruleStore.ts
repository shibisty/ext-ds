import { browser, storage } from '#imports';
import type { BuiltRule } from '@/shared/headerRules';
import { t } from '@/shared/i18n';

type StateLike = { enabled: boolean; rules: Array<{ id: string; scope: 'tab' | 'global'; tabId?: number }> };

interface Options<S extends StateLike> {
  key: `local:${string}`;
  errorsKey: `session:${string}`;
  /** The range of DNR session rule ids owned by this store: [idMin, idMax). */
  idMin: number;
  idMax: number;
  build: (state: S) => { items: BuiltRule[]; errors: Record<string, string> };
}

const msg = (e: any) => String(e?.message ?? e);

/** Rule store + synchronization with DNR session rules. Shared by headers and redirects. */
export function createRuleStore<S extends StateLike>(opts: Options<S>) {
  const stateItem = storage.defineItem<S>(opts.key, { fallback: { enabled: true, rules: [] } as unknown as S });
  const errorsItem = storage.defineItem<Record<string, string>>(opts.errorsKey, { fallback: {} });

  /** Fully rewrites our session rules. Returns errors by rule id. */
  async function sync(): Promise<Record<string, string>> {
    const dnr = browser.declarativeNetRequest;
    const state = await stateItem.getValue();
    const { items, errors } = opts.build(state);

    // A regex that DNR does not support (RE2) is detected in advance.
    const ready: BuiltRule[] = [];
    for (const it of items) {
      const rx = it.rule.condition.regexFilter;
      if (rx) {
        try {
          const r = await dnr.isRegexSupported({ regex: rx });
          if (!r.isSupported) { errors[it.sourceId] = t('The regex is not supported ({reason})', { reason: r.reason ?? 'RE2' }); continue; }
        } catch { /* will be checked when adding */ }
      }
      ready.push(it);
    }

    const existing = await dnr.getSessionRules();
    const removeRuleIds = existing.filter((r) => r.id >= opts.idMin && r.id < opts.idMax).map((r) => r.id);

    try {
      await dnr.updateSessionRules({ removeRuleIds, addRules: ready.map((i) => i.rule) as any });
    } catch {
      // Something was rejected: find out which rule by adding them one by one.
      await dnr.updateSessionRules({ removeRuleIds });
      for (const it of ready) {
        try { await dnr.updateSessionRules({ addRules: [it.rule] as any }); }
        catch (e) { errors[it.sourceId] = msg(e); }
      }
    }
    await errorsItem.setValue(errors);
    return errors;
  }

  return {
    sync,
    async get() {
      return { state: await stateItem.getValue(), errors: await errorsItem.getValue() };
    },
    async save(state: S) {
      await stateItem.setValue(state);
      return { errors: await sync() };
    },
    /** Tab rules live as long as the tab. No tabId: remove all such rules (browser start). */
    async purgeTabRules(tabId?: number) {
      const state = await stateItem.getValue();
      const rules = state.rules.filter((r) => !(r.scope === 'tab' && (tabId === undefined || r.tabId === tabId)));
      if (rules.length === state.rules.length) return;
      await stateItem.setValue({ ...state, rules });
      await sync();
    },
  };
}
