/** Minimal ZIP support: stored entries out, stored or deflated entries in, with hard limits on what is read. */
export interface ZipEntry {
  path: string;
  data: Uint8Array;
}

export class ZipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ZipError";
  }
}

export const ZIP_LIMITS = { entries: 200, entryBytes: 5_000_000, totalBytes: 10_000_000 };

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of data) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Rejects absolute paths, drive letters, backslashes and any "..", for both reading and writing. */
export function isSafePath(path: string): boolean {
  return path.length > 0 && path.length <= 240 && !/^[/~]|^[a-z]:|[\\\0]/i.test(path) && !path.split("/").some((p) => p === ".." || p === ".");
}

const UTF8 = 0x0800;

export function createZip(files: readonly ZipEntry[], date = new Date(0)): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const year = Math.min(2107, Math.max(1980, date.getUTCFullYear()));
  const day = date.getUTCFullYear() < 1980 ? 0x21 : ((year - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate();
  const time = date.getUTCFullYear() < 1980 ? 0 : (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | (date.getUTCSeconds() >> 1);
  const seen = new Set<string>();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    if (!isSafePath(f.path)) throw new ZipError(`Unsafe path: ${f.path}`);
    if (seen.has(f.path)) throw new ZipError(`Duplicate path: ${f.path}`);
    seen.add(f.path);
    const name = enc.encode(f.path);
    const crc = crc32(f.data);
    const local = new DataView(new ArrayBuffer(30));
    const entry = new DataView(new ArrayBuffer(46));
    local.setUint32(0, 0x04034b50, true);
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    // Both headers share these fields, two bytes apart.
    for (const [v, at] of [[local, 4], [entry, 6]] as const) {
      v.setUint16(at, 20, true);
      v.setUint16(at + 2, UTF8, true);
      v.setUint16(at + 6, time, true);
      v.setUint16(at + 8, day, true);
      v.setUint32(at + 10, crc, true);
      v.setUint32(at + 14, f.data.length, true);
      v.setUint32(at + 18, f.data.length, true);
      v.setUint16(at + 22, name.length, true);
    }
    entry.setUint32(42, offset, true);
    parts.push(new Uint8Array(local.buffer), name, f.data);
    central.push(new Uint8Array(entry.buffer), name);
    offset += 30 + name.length + f.data.length;
  }
  const size = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  const out = new Uint8Array(offset + size + 22);
  let at = 0;
  for (const p of [...parts, ...central, new Uint8Array(end.buffer)]) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

async function inflate(data: Uint8Array<ArrayBuffer>, expected: number): Promise<Uint8Array> {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const out = new Uint8Array(expected);
  let at = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      // The declared size was checked against the limits, so a zip bomb stops here.
      if (at + value.length > expected) throw new ZipError("An entry is larger than it declares");
      out.set(value, at);
      at += value.length;
    }
  } catch (e) {
    await reader.cancel().catch(() => {});
    throw e instanceof ZipError ? e : new ZipError("Corrupt compressed data");
  }
  if (at !== expected) throw new ZipError("An entry is shorter than it declares");
  return out;
}

export async function readZip(bytes: Uint8Array, limits = ZIP_LIMITS): Promise<ZipEntry[]> {
  const data = new Uint8Array(bytes);
  const v = new DataView(data.buffer);
  if (data.length > limits.totalBytes) throw new ZipError("The file is too large");
  let end = data.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new ZipError("Not a ZIP file");
  const count = v.getUint16(end + 10, true);
  if (count > limits.entries) throw new ZipError(`More than ${limits.entries} entries`);
  let at = v.getUint32(end + 16, true);
  let total = 0;
  const seen = new Set<string>();
  const out: ZipEntry[] = [];
  try {
    for (let i = 0; i < count; i++) {
      if (v.getUint32(at, true) !== 0x02014b50) throw new ZipError("Corrupt directory");
      const flags = v.getUint16(at + 8, true);
      const method = v.getUint16(at + 10, true);
      const crc = v.getUint32(at + 16, true);
      const packed = v.getUint32(at + 20, true);
      const size = v.getUint32(at + 24, true);
      const nameLength = v.getUint16(at + 28, true);
      const local = v.getUint32(at + 42, true);
      const path = new TextDecoder().decode(data.subarray(at + 46, at + 46 + nameLength));
      at += 46 + nameLength + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
      if (path.endsWith("/")) continue;
      if (!isSafePath(path)) throw new ZipError(`Unsafe path: ${path.slice(0, 80)}`);
      if (seen.has(path)) throw new ZipError(`Duplicate path: ${path}`);
      seen.add(path);
      if (flags & 1) throw new ZipError("Encrypted files are not supported");
      total += size;
      if (size > limits.entryBytes || total > limits.totalBytes) throw new ZipError("The content is too large");
      if (v.getUint32(local, true) !== 0x04034b50) throw new ZipError("Corrupt entry");
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      if (start + packed > data.length) throw new ZipError("Truncated entry");
      const raw = data.slice(start, start + packed);
      if (method !== 0 && method !== 8) throw new ZipError("Unsupported compression");
      const content = method === 0 ? raw : await inflate(raw, size);
      if (content.length !== size || crc32(content) !== crc) throw new ZipError(`Checksum mismatch: ${path}`);
      out.push({ path, data: content });
    }
  } catch (e) {
    if (e instanceof RangeError) throw new ZipError("Truncated file");
    throw e;
  }
  return out;
}
