import { decode, encode } from '@/shared/idbCodec';
import type { IdbDatabaseInfo, IdbPage, IdbRecord, IdbStoreInfo } from '@/shared/types';
import { t } from '@/shared/i18n/core';

const reqP = <T>(r: IDBRequest<T>) =>
  new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

const txDone = (tx: IDBTransaction) =>
  new Promise<void>((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error ?? new Error(t('The transaction was aborted')));
  });

function openDb(name: string) {
  return new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(name); // no version: opens the current one and does not change the schema
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error(t('Opening the database is blocked by the page')));
  });
}

async function withDb<T>(name: string, fn: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const db = await openDb(name);
  try { return await fn(db); } finally { db.close(); }
}

export async function listDatabases(): Promise<IdbDatabaseInfo[]> {
  if (typeof indexedDB.databases !== 'function') throw new Error(t('indexedDB.databases() is not supported by this browser'));
  const list = await indexedDB.databases();
  return list.filter((d) => d.name).map((d) => ({ name: d.name!, version: d.version ?? 0 }));
}

export function getSchema(db: string): Promise<IdbStoreInfo[]> {
  return withDb(db, async (d) => {
    const names = Array.from(d.objectStoreNames);
    if (!names.length) return [];
    const tx = d.transaction(names, 'readonly');
    return Promise.all(names.map(async (name) => {
      const os = tx.objectStore(name);
      return {
        name,
        keyPath: os.keyPath as string | string[] | null,
        autoIncrement: os.autoIncrement,
        indexes: Array.from(os.indexNames).map((i) => {
          const ix = os.index(i);
          return { name: ix.name, keyPath: ix.keyPath as string | string[], unique: ix.unique, multiEntry: ix.multiEntry };
        }),
        count: await reqP(os.count()),
      };
    }));
  });
}

export function getRecords(p: { db: string; store: string; offset: number; limit: number; filter?: string }): Promise<IdbPage> {
  return withDb(p.db, (d) => new Promise<IdbPage>((res, rej) => {
    const os = d.transaction(p.store, 'readonly').objectStore(p.store);
    const filter = p.filter?.trim().toLowerCase() || '';
    const countReq = os.count(); // requested right away, while the transaction is active
    const cursorReq = os.openCursor();
    const records: IdbRecord[] = [];
    let needSkip = !filter && p.offset > 0;
    let matched = 0;

    cursorReq.onerror = () => rej(cursorReq.error);
    cursorReq.onsuccess = () => {
      const c = cursorReq.result;
      if (!c) return res({ total: filter ? matched : countReq.result, records });
      if (needSkip) { needSkip = false; c.advance(p.offset); return; }

      const rec = { key: encode(c.key), value: encode(c.value) };
      if (filter) {
        if (JSON.stringify([rec.key, rec.value]).toLowerCase().includes(filter)) {
          if (matched >= p.offset && records.length < p.limit) records.push(rec);
          matched++;
        }
      } else {
        records.push(rec);
        if (records.length >= p.limit) return res({ total: countReq.result, records });
      }
      c.continue();
    };
  }));
}

export function putRecords(p: { db: string; store: string; records: Array<{ key?: unknown; value: unknown }> }): Promise<number> {
  return withDb(p.db, async (d) => {
    const tx = d.transaction(p.store, 'readwrite');
    const os = tx.objectStore(p.store);
    const inline = os.keyPath !== null;
    for (const r of p.records) {
      const value = decode(r.value);
      if (!inline && r.key !== undefined && r.key !== null) os.put(value, decode(r.key) as IDBValidKey);
      else os.put(value); // inline keyPath or autoIncrement
    }
    await txDone(tx);
    return p.records.length;
  });
}

export function deleteRecord(db: string, store: string, key: unknown) {
  return withDb(db, async (d) => {
    const tx = d.transaction(store, 'readwrite');
    tx.objectStore(store).delete(decode(key) as IDBValidKey);
    await txDone(tx);
    return true as const;
  });
}

export function clearStore(db: string, store: string) {
  return withDb(db, async (d) => {
    const tx = d.transaction(store, 'readwrite');
    tx.objectStore(store).clear();
    await txDone(tx);
    return true as const;
  });
}

export function deleteDatabase(name: string): Promise<{ blocked: boolean }> {
  return new Promise((res, rej) => {
    const r = indexedDB.deleteDatabase(name);
    let blocked = false;
    r.onblocked = () => { blocked = true; }; // the page holds a connection; the deletion completes after it is closed
    r.onsuccess = () => res({ blocked });
    r.onerror = () => rej(r.error);
    setTimeout(() => res({ blocked: true }), 1500);
  });
}
