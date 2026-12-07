import { describe, expect, it } from 'vitest';
import { browserPaths, buildManifest, HOST_NAME, isChromeId, registryKey, wrapperContent, wrapperName } from '../native-host/src/install-lib';

describe('native host installer', () => {
  it('manifest paths per OS', () => {
    expect(browserPaths('chrome', 'linux', '/home/u')?.manifestDir).toBe('/home/u/.config/google-chrome/NativeMessagingHosts');
    expect(browserPaths('firefox', 'linux', '/home/u')?.manifestDir).toBe('/home/u/.mozilla/native-messaging-hosts');
    expect(browserPaths('chrome', 'darwin', '/Users/u')?.manifestDir).toBe('/Users/u/Library/Application Support/Google/Chrome/NativeMessagingHosts');
    expect(browserPaths('firefox', 'darwin', '/Users/u')?.manifestDir).toBe('/Users/u/Library/Application Support/Mozilla/NativeMessagingHosts');
    expect(browserPaths('chrome', 'win32', 'C:\\Users\\u')).toBeNull(); // Windows uses the registry
  });

  it('Windows registry keys', () => {
    expect(registryKey('chrome')).toBe(`HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${HOST_NAME}`);
    expect(registryKey('edge')).toContain('Microsoft\\Edge');
    expect(registryKey('firefox')).toBe(`HKCU\\Software\\Mozilla\\NativeMessagingHosts\\${HOST_NAME}`);
  });

  it('Chrome manifest: allowed_origins with a slash; Firefox: allowed_extensions', () => {
    const id = 'a'.repeat(32);
    const chrome = buildManifest('chrome', '/h/host', [id, 'b'.repeat(32)], 'x@y');
    expect(chrome).toMatchObject({ name: 'dev.studio.mock', type: 'stdio', path: '/h/host' });
    expect((chrome as any).allowed_origins).toEqual([`chrome-extension://${id}/`, `chrome-extension://${'b'.repeat(32)}/`]);
    expect((chrome as any).allowed_extensions).toBeUndefined();
    const ff = buildManifest('firefox', '/h/host', [], 'dev-studio@local.dev');
    expect((ff as any).allowed_extensions).toEqual(['dev-studio@local.dev']);
    expect((ff as any).allowed_origins).toBeUndefined();
  });

  it('the wrapper starts node by an absolute path', () => {
    expect(wrapperContent('linux', '/opt/node/bin/node', '/h/host.cjs')).toBe('#!/bin/sh\nexec "/opt/node/bin/node" "/h/host.cjs" "$@"\n');
    expect(wrapperContent('win32', 'C:\\n\\node.exe', 'C:\\h\\host.cjs')).toBe('@echo off\r\n"C:\\n\\node.exe" "C:\\h\\host.cjs" %*\r\n');
    expect(wrapperName('win32')).toBe('dev-studio-host.bat');
    expect(wrapperName('darwin')).toBe('dev-studio-host');
  });

  it('Chrome extension ID check', () => {
    expect(isChromeId('abcdefghijklmnopabcdefghijklmnop')).toBe(true);
    expect(isChromeId('abc')).toBe(false);
    expect(isChromeId('ABCDEFGHIJKLMNOPABCDEFGHIJKLMNOP')).toBe(false);
    expect(isChromeId('qbcdefghijklmnopabcdefghijklmnop')).toBe(false);
  });
});
