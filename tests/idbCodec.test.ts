import { describe, expect, it } from 'vitest';
import { decode, encode } from '../src/shared/idbCodec';

const roundtrip = (v: unknown) => decode(JSON.parse(JSON.stringify(encode(v))));

describe('idbCodec', () => {
  it('leaves plain JSON as it is', () => {
    const v = { a: 1, b: ['x', null, true], c: { d: 'e' } };
    expect(encode(v)).toEqual(v);
    expect(decode(v)).toEqual(v);
  });

  it('survives a JSON round trip for special types', () => {
    const v = {
      date: new Date('2024-05-01T10:00:00.000Z'),
      map: new Map<unknown, unknown>([['k', { x: 1 }], [2, new Date(0)]]),
      set: new Set([1, 'a']),
      bytes: new Uint8Array([1, 2, 255]),
      buf: new Uint8Array([9, 8]).buffer,
      big: 12345678901234567890n,
      nan: NaN, inf: Infinity, undef: undefined,
      re: /ab+c/gi,
    };
    const out = roundtrip(v) as typeof v;
    expect(out.date).toEqual(v.date);
    expect(out.map).toEqual(v.map);
    expect(out.set).toEqual(v.set);
    expect(Array.from(out.bytes)).toEqual([1, 2, 255]);
    expect(Array.from(new Uint8Array(out.buf))).toEqual([9, 8]);
    expect(out.big).toBe(v.big);
    expect(out.nan).toBeNaN();
    expect(out.inf).toBe(Infinity);
    expect('undef' in out && out.undef === undefined).toBe(true);
    expect(out.re.source).toBe('ab+c');
  });

  it('escapes a user "$t" field', () => {
    const v = { $t: 'Date', v: 'not a date' };
    expect(roundtrip(v)).toEqual(v);
  });

  it('marks circular references and does not crash', () => {
    const a: any = { name: 'a' };
    a.self = a;
    expect(encode(a)).toEqual({ name: 'a', self: { $t: 'Circular' } });
  });

  it('does not allow saving a Blob', () => {
    expect(() => decode({ $t: 'Blob', size: 1, type: '' })).toThrow();
  });
});
