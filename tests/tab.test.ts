import { describe, expect, it } from 'vitest';
import { toTabContext } from '../src/shared/tab';

describe('toTabContext', () => {
  it('parses a regular http(s) tab', () => {
    const ctx = toTabContext({ id: 1, windowId: 2, url: 'https://example.com:8081/a?b=1', title: 'T' });
    expect(ctx).toMatchObject({
      tabId: 1, windowId: 2, origin: 'https://example.com:8081', hostname: 'example.com', injectable: true,
    });
  });

  it('marks browser pages as not injectable', () => {
    for (const url of ['chrome://extensions', 'about:blank', 'moz-extension://x/a.html', '']) {
      const ctx = toTabContext({ id: 1, windowId: 1, url });
      expect(ctx?.injectable).toBe(false);
      expect(ctx?.hostname).toBeNull();
    }
  });

  it('returns null without a tab id', () => {
    expect(toTabContext({ windowId: 1, url: 'https://a.b' })).toBeNull();
  });
});
