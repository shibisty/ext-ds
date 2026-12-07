import { REDIRECT_ID_BASE } from '@/shared/headerRules';
import { buildRedirectDnr } from '@/shared/redirectRules';
import type { RedirectsState } from '@/shared/types';
import { createRuleStore } from './ruleStore';

export const redirectStore = createRuleStore<RedirectsState>({
  key: 'local:redirects',
  errorsKey: 'session:redirectErrors',
  idMin: REDIRECT_ID_BASE,
  idMax: REDIRECT_ID_BASE * 2,
  build: (s) => buildRedirectDnr(s, REDIRECT_ID_BASE),
});
