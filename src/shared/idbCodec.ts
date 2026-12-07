import { t } from './i18n/core';
/**
 * Codec: IndexedDB values <-> a JSON-safe form.
 * Needed because IndexedDB holds Date, Map, Set, ArrayBuffer etc., while
 * runtime messages (in Chrome especially) carry JSON only.
 * Non-JSON values are encoded as {"$t": "<type>", ...}. Plain JSON without "$t" stays as it is.
 */
const T = '$t';
const TYPED = [
  'Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array',
  'Uint32Array', 'Float32Array', 'Float64Array', 'BigInt64Array', 'BigUint64Array',
];

const tagOf = (v: unknown) => Object.prototype.toString.call(v).slice(8, -1);

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function encode(value: unknown, path: object[] = []): unknown {
  switch (typeof value) {
    case 'undefined': return { [T]: 'undefined' };
    case 'string': case 'boolean': return value;
    case 'number': return Number.isFinite(value) ? value : { [T]: 'number', v: String(value) };
    case 'bigint': return { [T]: 'bigint', v: value.toString() };
    case 'function': case 'symbol': return { [T]: 'unsupported', v: String(value) };
  }
  if (value === null) return null;

  const obj = value as object;
  if (path.includes(obj)) return { [T]: 'Circular' };
  const next = [...path, obj];
  const tag = tagOf(obj);

  if (tag === 'Date') {
    const t = (obj as Date).getTime();
    return { [T]: 'Date', v: Number.isNaN(t) ? null : new Date(t).toISOString() };
  }
  if (tag === 'RegExp') return { [T]: 'RegExp', source: (obj as RegExp).source, flags: (obj as RegExp).flags };
  if (tag === 'Map') {
    return { [T]: 'Map', v: [...(obj as Map<unknown, unknown>)].map(([k, v]) => [encode(k, next), encode(v, next)]) };
  }
  if (tag === 'Set') return { [T]: 'Set', v: [...(obj as Set<unknown>)].map((x) => encode(x, next)) };
  if (tag === 'ArrayBuffer') return { [T]: 'ArrayBuffer', v: toBase64(new Uint8Array(obj as ArrayBuffer)) };
  if (TYPED.includes(tag)) {
    const a = obj as ArrayBufferView;
    return { [T]: 'TypedArray', kind: tag, v: toBase64(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)) };
  }
  if (tag === 'Blob' || tag === 'File') {
    const b = obj as Blob;
    return { [T]: 'Blob', size: b.size, type: b.type, readonly: true };
  }
  if (Array.isArray(obj)) return obj.map((x) => encode(x, next));

  const entries = Object.entries(obj).map(([k, v]) => [k, encode(v, next)] as const);
  const out = Object.fromEntries(entries);
  // If a user object has its own "$t" field, escape it.
  return T in (obj as Record<string, unknown>) ? { [T]: 'Object', v: out } : out;
}

export function decode(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decode);
  if (value === null || typeof value !== 'object') return value;

  const o = value as Record<string, any>;
  if (!(T in o)) return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, decode(v)]));

  switch (o[T]) {
    case 'undefined': return undefined;
    case 'number': return Number(o.v);
    case 'bigint': return BigInt(o.v);
    case 'Date': return o.v === null ? new Date(NaN) : new Date(o.v);
    case 'RegExp': return new RegExp(o.source, o.flags);
    case 'Map': return new Map((o.v as unknown[][]).map(([k, v]) => [decode(k), decode(v)]));
    case 'Set': return new Set((o.v as unknown[]).map(decode));
    case 'ArrayBuffer': return fromBase64(o.v).buffer;
    case 'TypedArray': {
      if (!TYPED.includes(o.kind)) throw new Error(t('Unknown type {name}', { name: String(o.kind) }));
      const Ctor = (globalThis as any)[o.kind];
      return new Ctor(fromBase64(o.v).buffer);
    }
    case 'Object': return Object.fromEntries(Object.entries(o.v).map(([k, v]) => [k, decode(v)]));
    case 'Blob': throw new Error(t('A Blob/File cannot be saved from the editor: remove this field from the JSON'));
    case 'Circular': throw new Error(t('A circular reference cannot be saved from the editor'));
    case 'unsupported': throw new Error(t('Functions and symbols cannot be saved from the editor'));
    default: throw new Error(t('Unknown tag "{name}"', { name: String(o[T]) }));
  }
}
