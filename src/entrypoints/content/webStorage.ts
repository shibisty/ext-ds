import type { WebStorageArea, WebStorageEntry } from '@/shared/types';

const area = (a: WebStorageArea): Storage => (a === 'local' ? localStorage : sessionStorage);

export function getAll(a: WebStorageArea): WebStorageEntry[] {
  const s = area(a);
  const out: WebStorageEntry[] = [];
  for (let i = 0; i < s.length; i++) {
    const key = s.key(i)!;
    out.push({ key, value: s.getItem(key) ?? '' });
  }
  return out;
}
export const setItem = (a: WebStorageArea, key: string, value: string) => { area(a).setItem(key, value); return true as const; };
export const removeItem = (a: WebStorageArea, key: string) => { area(a).removeItem(key); return true as const; };
export const clear = (a: WebStorageArea) => { area(a).clear(); return true as const; };
export function importEntries(a: WebStorageArea, entries: Record<string, string>): number {
  let n = 0;
  for (const [k, v] of Object.entries(entries)) {
    area(a).setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    n++;
  }
  return n;
}
