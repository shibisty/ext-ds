import { buildDnrRules, HEADER_ID_BASE, REDIRECT_ID_BASE } from '@/shared/headerRules';
import type { HeadersState } from '@/shared/types';
import { createRuleStore } from './ruleStore';

export const headerStore = createRuleStore<HeadersState>({
  key: 'local:headers',
  errorsKey: 'session:headerErrors',
  idMin: HEADER_ID_BASE,
  idMax: REDIRECT_ID_BASE,
  build: (s) => buildDnrRules(s, HEADER_ID_BASE),
});
