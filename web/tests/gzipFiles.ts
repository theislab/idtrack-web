// gzip files as the tools of genomics write them, made for the tests: `bgzip`'s blocks, each a member that names its
// own length in the extra field `BC`, and an empty one at the end.
import { crc32, deflateRawSync } from "node:zlib";

function block(text: string): Buffer {
  const packed = deflateRawSync(text);
  const head = Buffer.from([0x1f, 0x8b, 8, 4, 0, 0, 0, 0, 0, 0xff, 6, 0, 0x42, 0x43, 2, 0, 0, 0]);
  head.writeUInt16LE(head.length + packed.length + 8 - 1, 16);
  const tail = Buffer.alloc(8);
  tail.writeUInt32LE(crc32(text), 0);
  tail.writeUInt32LE(Buffer.byteLength(text), 4);
  return Buffer.concat([head, packed, tail]);
}

export const bgzip = (...texts: string[]) => Buffer.concat([...texts, ""].map(block));
