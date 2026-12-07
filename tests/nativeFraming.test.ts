import { describe, expect, it } from 'vitest';
import { encodeMessage, FrameDecoder, MAX_FROM_BROWSER } from '../native-host/src/framing';

describe('Native Messaging framing', () => {
  it('encodes the length little-endian and reads it back, Cyrillic included', () => {
    const buf = encodeMessage({ text: 'Привет, мир' });
    expect(buf.readUInt32LE(0)).toBe(buf.length - 4);
    expect(new FrameDecoder().push(buf)).toEqual([{ text: 'Привет, мир' }]);
  });

  it('assembles a message from one-byte chunks', () => {
    const buf = encodeMessage({ a: 1, s: 'Тест' });
    const dec = new FrameDecoder();
    const out: unknown[] = [];
    for (let i = 0; i < buf.length; i++) out.push(...dec.push(buf.subarray(i, i + 1)));
    expect(out).toEqual([{ a: 1, s: 'Тест' }]);
  });

  it('several messages in one chunk and the "tail" of the next one', () => {
    const a = encodeMessage({ n: 1 });
    const b = encodeMessage({ n: 2 });
    const c = encodeMessage({ n: 3 });
    const dec = new FrameDecoder();
    expect(dec.push(Buffer.concat([a, b, c.subarray(0, 3)]))).toEqual([{ n: 1 }, { n: 2 }]);
    expect(dec.push(c.subarray(3))).toEqual([{ n: 3 }]);
  });

  it('rejects an obviously huge length', () => {
    const head = Buffer.alloc(4);
    head.writeUInt32LE(MAX_FROM_BROWSER + 1, 0);
    expect(() => new FrameDecoder().push(head)).toThrow();
  });
});
