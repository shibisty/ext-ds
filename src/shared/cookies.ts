import { browser, type Browser } from '#imports';
import { cookieUrl, validateDraft, type CookieDraft, type CookieLike } from './cookieLogic';
import type { TabContext } from './types';
import { t } from './i18n/core';

export type Cookie = Browser.cookies.Cookie;

/** Cookie store of the tab (respects Firefox containers and incognito). */
export async function getStoreId(tabId: number): Promise<string | undefined> {
  const stores = await browser.cookies.getAllCookieStores();
  return stores.find((s) => s.tabIds.includes(tabId))?.id;
}

export async function listCookies(tab: TabContext) {
  const storeId = await getStoreId(tab.tabId);
  const cookies = await browser.cookies.getAll({ url: tab.url, storeId });
  return { storeId, cookies };
}

export async function removeCookie(c: CookieLike, storeId?: string) {
  await browser.cookies.remove({ url: cookieUrl(c), name: c.name, storeId });
}

/** Creates or updates a cookie. If its identity changed (name/domain/path/hostOnly) the old one is removed. */
export async function saveCookie(draft: CookieDraft, storeId?: string, original?: CookieLike) {
  const err = validateDraft(draft);
  if (err) throw new Error(err);

  if (original) {
    const origHostOnly = original.hostOnly ?? !original.domain.startsWith('.');
    const identityChanged =
      original.name !== draft.name || original.domain !== draft.domain ||
      original.path !== draft.path || origHostOnly !== draft.hostOnly;
    if (identityChanged) await removeCookie(original, storeId);
  }

  const details: Record<string, unknown> = {
    url: cookieUrl(draft), name: draft.name, value: draft.value, path: draft.path,
    secure: draft.secure, httpOnly: draft.httpOnly, sameSite: draft.sameSite, storeId,
  };
  if (!draft.hostOnly) details.domain = draft.domain; // without domain the cookie becomes host-only
  if (!draft.session) details.expirationDate = draft.expirationDate;

  const res = await browser.cookies.set(details as any);
  if (!res) throw new Error(t('The browser rejected the cookie (check the domain, Path, Secure and SameSite)'));
}
