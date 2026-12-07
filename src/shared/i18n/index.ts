import { browser } from '#imports';
import { getSettings, settingsItem } from '@/shared/storage';
import { getLang, resolveLang, setLang, type Lang } from './core';

export * from './core';

const uiLanguage = (): string | undefined => {
  try { return browser.i18n.getUILanguage(); } catch { return globalThis.navigator?.language; }
};

let ready: Promise<Lang> | null = null;

/**
 * Loads the language from settings (once per context) and keeps it in sync with later changes.
 * Background and content scripts await this before producing any user-visible text.
 */
export function initI18n(onChange?: (lang: Lang) => void): Promise<Lang> {
  ready ??= (async () => {
    try {
      setLang(resolveLang((await getSettings()).lang, uiLanguage()));
    } catch { /* storage is unavailable: stay with English */ }
    settingsItem.watch((v) => {
      const next = resolveLang(v?.lang, uiLanguage());
      if (next === getLang()) return;
      setLang(next);
      onChange?.(next);
    });
    return getLang();
  })();
  return ready;
}
