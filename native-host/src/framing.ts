/// <reference types="node" />

/** The browser accepts messages from the host of at most 1 MB. */
export const MAX_TO_BROWSER = 1024 * 1024;
/** Protection against garbage in stdin; the real browser→host limit is 4 GB. */
export const MAX_FROM_BROWSER = 64 * 1024 * 1024;

export function encodeMessage(obj: unknown): Buffer {
  const json = Buffer.from(JSON.stringify(obj), 'utf8');
  const head = Buffer.alloc(4);
  head.writeUInt32LE(json.length, 0);
  return Buffer.concat([head, json]);
}

/** Accumulates stdin chunks and emits complete messages (a chunk may hold a part of, one, or several messages). */
export class FrameDecoder {
  private buf: Buffer = Buffer.alloc(0);

  push(chunk: Buffer): unknown[] {
    this.buf = Buffer.concat([this.buf, chunk]);
    const out: unknown[] = [];
    for (;;) {
      if (this.buf.length < 4) break;
      const len = this.buf.readUInt32LE(0);
      if (len > MAX_FROM_BROWSER) throw new Error(`Message too large: ${len} bytes`);
      if (this.buf.length < 4 + len) break;
      const payload = this.buf.subarray(4, 4 + len);
      this.buf = this.buf.subarray(4 + len);
      out.push(JSON.parse(payload.toString('utf8')));
    }
    return out;
  }
}
