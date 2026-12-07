import path from 'node:path';

export const HOST_NAME = 'dev.studio.mock';
export type BrowserId = 'chrome' | 'chromium' | 'edge' | 'brave' | 'firefox';
export const BROWSERS: BrowserId[] = ['chrome', 'chromium', 'edge', 'brave', 'firefox'];
export const isFirefox = (b: BrowserId) => b === 'firefox';
export type Platform = 'linux' | 'darwin' | 'win32';

/** Browser data root (tells us the browser is installed) and the NativeMessagingHosts directory. Windows uses the registry: null. */
export function browserPaths(b: BrowserId, platform: Platform, home: string): { root: string; manifestDir: string } | null {
  if (platform === 'win32') return null;
  const j = (...p: string[]) => path.posix.join(home, ...p);
  const table: Record<Platform, Record<BrowserId, { root: string; dir: string }>> = {
    linux: {
      chrome: { root: j('.config/google-chrome'), dir: j('.config/google-chrome/NativeMessagingHosts') },
      chromium: { root: j('.config/chromium'), dir: j('.config/chromium/NativeMessagingHosts') },
      edge: { root: j('.config/microsoft-edge'), dir: j('.config/microsoft-edge/NativeMessagingHosts') },
      brave: { root: j('.config/BraveSoftware/Brave-Browser'), dir: j('.config/BraveSoftware/Brave-Browser/NativeMessagingHosts') },
      firefox: { root: j('.mozilla'), dir: j('.mozilla/native-messaging-hosts') },
    },
    darwin: {
      chrome: { root: j('Library/Application Support/Google/Chrome'), dir: j('Library/Application Support/Google/Chrome/NativeMessagingHosts') },
      chromium: { root: j('Library/Application Support/Chromium'), dir: j('Library/Application Support/Chromium/NativeMessagingHosts') },
      edge: { root: j('Library/Application Support/Microsoft Edge'), dir: j('Library/Application Support/Microsoft Edge/NativeMessagingHosts') },
      brave: { root: j('Library/Application Support/BraveSoftware/Brave-Browser'), dir: j('Library/Application Support/BraveSoftware/Brave-Browser/NativeMessagingHosts') },
      firefox: { root: j('Library/Application Support/Mozilla'), dir: j('Library/Application Support/Mozilla/NativeMessagingHosts') },
    },
    win32: {} as Record<BrowserId, { root: string; dir: string }>,
  };
  const e = table[platform][b];
  return { root: e.root, manifestDir: e.dir };
}

/** Windows registry key (HKCU) whose default value holds the path to the manifest. */
export function registryKey(b: BrowserId): string {
  const base: Record<BrowserId, string> = {
    chrome: 'Software\\Google\\Chrome\\NativeMessagingHosts',
    chromium: 'Software\\Chromium\\NativeMessagingHosts',
    edge: 'Software\\Microsoft\\Edge\\NativeMessagingHosts',
    brave: 'Software\\BraveSoftware\\Brave-Browser\\NativeMessagingHosts',
    firefox: 'Software\\Mozilla\\NativeMessagingHosts',
  };
  return `HKCU\\${base[b]}\\${HOST_NAME}`;
}

export function buildManifest(b: BrowserId, hostPath: string, chromeIds: string[], firefoxId: string) {
  const common = { name: HOST_NAME, description: 'Dev Studio: mock server on a real port', path: hostPath, type: 'stdio' };
  return isFirefox(b)
    ? { ...common, allowed_extensions: [firefoxId] }
    : { ...common, allowed_origins: chromeIds.map((id) => `chrome-extension://${id}/`) };
}

export const wrapperName = (platform: Platform) => (platform === 'win32' ? 'dev-studio-host.bat' : 'dev-studio-host');

/** The browser starts the host without the user's PATH, so the wrapper holds the absolute path to node found at install time. */
export function wrapperContent(platform: Platform, nodePath: string, hostJs: string): string {
  return platform === 'win32'
    ? `@echo off\r\n"${nodePath}" "${hostJs}" %*\r\n`
    : `#!/bin/sh\nexec "${nodePath}" "${hostJs}" "$@"\n`;
}

export const manifestFileName = (b: BrowserId) => `${HOST_NAME}.${b}.json`;

/** Chrome extension id: 32 characters a–p. */
export const isChromeId = (s: string) => /^[a-p]{32}$/.test(s);
