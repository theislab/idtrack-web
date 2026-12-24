// The parts of a ZIP file, and what a compressed stream holds, within a bound: a file a visitor drops is not trusted, so
// no part is opened that is not asked for, and none is unpacked past the bound (a small file can unpack to gigabytes).
// The browser's own `DecompressionStream` does the unpacking. Pure of the page: it runs in the list's worker.

/** Why a file is not read, in words that go on from its name ("genes.xlsx is locked with a password."). */
export class FileProblem extends Error {}

/** A stream's bytes, at most `most` of them. */
async function gathered(stream: ReadableStream<Uint8Array>, most: number, over: string): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > most) {
      await reader.cancel();
      throw new FileProblem(over);
    }
    chunks.push(value);
  }
  return joined(chunks, size);
}

/** Bytes unpacked, or a `FileProblem` where they are damaged or unpack to more than `most`. */
export async function unpacked(
  bytes: Uint8Array,
  format: "gzip" | "deflate-raw",
  most: number,
  over: string,
): Promise<Uint8Array> {
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream(format));
  try {
    return await gathered(stream, most, over);
  } catch (error) {
    if (error instanceof FileProblem) throw error;
    throw new FileProblem("is damaged: it does not unpack. Copy or download it again.");
  }
}

/* gzip */

/** The first bytes of a member: gzip's mark, and deflate, the one method there is. */
const isMember = (bytes: Uint8Array, at: number) => bytes[at] === 0x1f && bytes[at + 1] === 0x8b && bytes[at + 2] === 8;

/** The length of a block of `bgzip`, which writes it in the member's extra field `BC`; null for any other member. */
function blockLength(bytes: Uint8Array, at: number): number | null {
  const word = (i: number) => (bytes[at + i] ?? 0) + 256 * (bytes[at + i + 1] ?? 0);
  if (!((bytes[at + 3] ?? 0) & 4)) return null;
  for (let i = 12; i + 4 <= 12 + word(10); i += 4 + word(i + 2))
    if (bytes[at + i] === 0x42 && bytes[at + i + 1] === 0x43 && word(i + 2) === 2) return word(i + 4) + 1;
  return null;
}

/** How much of `bytes` a stream takes when it is given `known` of them at once and the rest `step` at a time: all of
 *  them, or those before the first piece it refuses. */
async function taken(bytes: Uint8Array, known: number, step: number, most: number, over: string): Promise<number> {
  const { readable, writable } = new DecompressionStream("gzip");
  // Its output is read as it comes (a stream that is not read takes nothing more), and counted, not kept.
  const held = { size: 0 };
  const output = readable.pipeTo(
    new WritableStream({
      write(chunk) {
        held.size += chunk.length;
        if (held.size > most) throw new FileProblem(over);
      },
    }),
  );
  output.catch(() => undefined);
  const writer = writable.getWriter();
  writer.closed.catch(() => undefined);
  let at = 0;
  try {
    while (at < bytes.length) {
      const end = Math.min(bytes.length, at < known ? known : at + step);
      await writer.write(bytes.subarray(at, end) as Uint8Array<ArrayBuffer>);
      at = end;
    }
  } catch {
    if (held.size > most) throw new FileProblem(over);
  }
  writer.abort().catch(() => undefined);
  return at;
}

/** Where the member at the start of `bytes` ends. A browser's stream ends with it and refuses what follows, without
 *  saying where: it is given the bytes in pieces, and the piece it refuses again in finer ones, down to one byte. */
async function memberLength(bytes: Uint8Array, most: number, over: string): Promise<number> {
  let known = 0;
  for (let step = 65_536; step >= 1; step /= 16) known = await taken(bytes, known, step, most, over);
  return known;
}

/** The content of a gzip file, whose members (one, those of `cat a.gz b.gz`, the blocks of `bgzip`) follow one another;
 *  bytes after the last that are no member are left, as `gzip -d` leaves them. */
export async function gunzipped(bytes: Uint8Array, most: number, over: string): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for (let at = 0; at < bytes.length && (at === 0 || isMember(bytes, at));) {
    const rest = bytes.subarray(at);
    const block = blockLength(bytes, at);
    let part: Uint8Array;
    let length = block ?? rest.length;
    try {
      part = await unpacked(rest.subarray(0, length), "gzip", most - size, over);
    } catch (error) {
      if (block !== null || (error instanceof FileProblem && error.message === over)) throw error;
      // More than one member, or damaged: the one that begins here, alone, tells which.
      length = await memberLength(rest, most - size, over);
      part = await unpacked(rest.subarray(0, length), "gzip", most - size, over);
    }
    parts.push(part);
    size += part.length;
    at += length;
  }
  return joined(parts, size);
}

function joined(parts: readonly Uint8Array[], size: number): Uint8Array {
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/* ZIP */

interface Part {
  method: number;
  /** Bit 0: locked with a password. */
  flags: number;
  packed: number;
  offset: number;
}

const END = 0x06054b50;
const ENTRY = 0x02014b50;
const DAMAGED = "is damaged: its parts are not where it says. Save it again.";

/** The parts of a ZIP file by name, from its central directory. */
export class Zip {
  readonly #bytes: Uint8Array;
  readonly #view: DataView;
  readonly #parts = new Map<string, Part>();

  constructor(bytes: Uint8Array) {
    this.#bytes = bytes;
    this.#view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const end = this.#end();
    let at = this.#view.getUint32(end + 16, true);
    const count = this.#view.getUint16(end + 10, true);
    const names = new TextDecoder();
    for (let i = 0; i < count; i++) {
      if (at + 46 > bytes.length || this.#view.getUint32(at, true) !== ENTRY) throw new FileProblem(DAMAGED);
      const name = this.#view.getUint16(at + 28, true);
      this.#parts.set(names.decode(bytes.subarray(at + 46, at + 46 + name)), {
        flags: this.#view.getUint16(at + 8, true),
        method: this.#view.getUint16(at + 10, true),
        packed: this.#view.getUint32(at + 20, true),
        offset: this.#view.getUint32(at + 42, true),
      });
      at += 46 + name + this.#view.getUint16(at + 30, true) + this.#view.getUint16(at + 32, true);
    }
  }

  /** Where the directory's end stands: the last record of its kind, before a comment of at most 65,535 bytes. */
  #end(): number {
    const first = Math.max(0, this.#bytes.length - 65_557);
    for (let i = this.#bytes.length - 22; i >= first; i--) if (this.#view.getUint32(i, true) === END) return i;
    throw new FileProblem(DAMAGED);
  }

  has(name: string): boolean {
    return this.#parts.has(name);
  }

  names(): string[] {
    return [...this.#parts.keys()];
  }

  /** A part as text, or null where the file has none of that name. */
  async text(name: string, most: number, over: string): Promise<string | null> {
    const part = this.#parts.get(name);
    if (!part) return null;
    if (part.flags & 1) throw new FileProblem("is locked with a password. Save it without one.");
    if (part.offset + 30 > this.#bytes.length) throw new FileProblem(DAMAGED);
    const from =
      part.offset + 30 + this.#view.getUint16(part.offset + 26, true) + this.#view.getUint16(part.offset + 28, true);
    const packed = this.#bytes.subarray(from, from + part.packed);
    if (packed.length !== part.packed) throw new FileProblem(DAMAGED);
    if (part.method !== 0 && part.method !== 8) throw new FileProblem(DAMAGED);
    if (part.method === 0 && packed.length > most) throw new FileProblem(over);
    return new TextDecoder().decode(part.method === 0 ? packed : await unpacked(packed, "deflate-raw", most, over));
  }
}
