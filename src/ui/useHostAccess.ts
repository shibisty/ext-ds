import { useEffect, useState } from 'react';
import { browser } from '#imports';

/** In Firefox MV3 access to sites may not be granted automatically: it is requested on a click. */
export function useHostAccess() {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    browser.permissions.contains({ origins: ['<all_urls>'] }).then(setOk, () => setOk(true));
  }, []);
  const request = async () => setOk(await browser.permissions.request({ origins: ['<all_urls>'] }));
  return { ok, request };
}
