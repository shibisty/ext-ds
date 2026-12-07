import { describe, expect, it } from 'vitest';
import {
  cookieUrl, draftFromCookie, emptyDraft, fromLocalInput, toLocalInput, validateDraft,
} from '../src/shared/cookieLogic';

describe('cookieLogic', () => {
  it('builds the cookie URL', () => {
    expect(cookieUrl({ domain: '.example.com', path: '/a', secure: true })).toBe('https://example.com/a');
    expect(cookieUrl({ domain: 'localhost', path: '', secure: false })).toBe('http://localhost/');
  });

  it('detects session and hostOnly', () => {
    const d = draftFromCookie({ name: 'a', value: '1', domain: '.x.com', path: '/', secure: false, httpOnly: false });
    expect(d.session).toBe(true);
    expect(d.hostOnly).toBe(false);
  });

  it('validates a draft', () => {
    const base = emptyDraft('x.com');
    expect(validateDraft(base)).toMatch(/name/i);
    expect(validateDraft({ ...base, name: 'a' })).toBeNull();
    expect(validateDraft({ ...base, name: 'a', sameSite: 'no_restriction' })).toMatch(/Secure/);
    expect(validateDraft({ ...base, name: 'a', session: false })).toMatch(/expiration/);
  });

  it('converts a date there and back (to the minute)', () => {
    const sec = Math.floor(new Date(2030, 0, 2, 3, 4).getTime() / 1000);
    expect(fromLocalInput(toLocalInput(sec))).toBe(sec);
    expect(fromLocalInput('')).toBeUndefined();
  });
});
