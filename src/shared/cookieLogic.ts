import { t } from './i18n/core';
export type SameSite = 'unspecified' | 'no_restriction' | 'lax' | 'strict';

export interface CookieLike {
  name: string; value: string; domain: string; path: string;
  secure: boolean; httpOnly: boolean; sameSite?: string;
  session?: boolean; hostOnly?: boolean; expirationDate?: number;
}

export interface CookieDraft {
  name: string; value: string; domain: string; path: string;
  secure: boolean; httpOnly: boolean; sameSite: SameSite;
  session: boolean; hostOnly: boolean;
  /** unix seconds */
  expirationDate?: number;
}

/** The URL a cookie is "bound" to: needed by cookies.set / cookies.remove. */
export function cookieUrl(c: { domain: string; path: string; secure: boolean }): string {
  const host = c.domain.startsWith('.') ? c.domain.slice(1) : c.domain;
  return `${c.secure ? 'https' : 'http'}://${host}${c.path || '/'}`;
}

export function draftFromCookie(c: CookieLike): CookieDraft {
  const ss = (c.sameSite ?? 'unspecified') as SameSite;
  return {
    name: c.name, value: c.value, domain: c.domain, path: c.path,
    secure: c.secure, httpOnly: c.httpOnly,
    sameSite: ['unspecified', 'no_restriction', 'lax', 'strict'].includes(ss) ? ss : 'unspecified',
    session: c.session ?? c.expirationDate === undefined,
    hostOnly: c.hostOnly ?? !c.domain.startsWith('.'),
    expirationDate: c.expirationDate,
  };
}

export function emptyDraft(hostname: string): CookieDraft {
  return {
    name: '', value: '', domain: hostname, path: '/', secure: false, httpOnly: false,
    sameSite: 'unspecified', session: true, hostOnly: true,
  };
}

export function validateDraft(d: CookieDraft): string | null {
  if (!d.name.trim()) return t('Enter the cookie name');
  if (!d.domain.trim()) return t('Enter the domain');
  if (!d.path.startsWith('/')) return t('Path must start with "/"');
  if (d.sameSite === 'no_restriction' && !d.secure) return t('SameSite=None requires the Secure flag');
  if (!d.session && (d.expirationDate === undefined || Number.isNaN(d.expirationDate))) return t('Enter an expiration date or turn Session on');
  return null;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** unix seconds -> value for <input type="datetime-local"> (local time). */
export function toLocalInput(sec?: number): string {
  if (sec === undefined) return '';
  const d = new Date(sec * 1000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(s: string): number | undefined {
  if (!s) return undefined;
  const t = new Date(s).getTime();
  return Number.isNaN(t) ? undefined : Math.floor(t / 1000);
}
