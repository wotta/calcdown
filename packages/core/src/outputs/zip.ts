const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const bytes = (...fields: [value: number, size: 2 | 4][]) => fields.flatMap(([value, size]) => Array.from({ length: size }, (_, i) => (value >>> (8 * i)) & 0xff));

/** UTF-8 bytes, written out because TextEncoder is not part of JavaScript itself. */
function encode(s: string): Uint8Array {
  const out: number[] = [];
  for (const char of s) {
    const point = char.codePointAt(0)!, c = point >= 0xd800 && point <= 0xdfff ? 0xfffd : point;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}

/** A zip file without compression. */
export function zip(files: Record<string, string>): Uint8Array {
  const parts: (Uint8Array | number[])[] = [], directory: (Uint8Array | number[])[] = [], DATE = (46 << 9) | (1 << 5) | 1;
  let offset = 0, directorySize = 0, count = 0;
  for (const [path, content] of Object.entries(files)) {
    const name = encode(path), data = encode(content), size = data.length;
    const shared = bytes([20, 2], [0x800, 2], [0, 2], [0, 2], [DATE, 2], [crc32(data), 4], [size, 4], [size, 4], [name.length, 2], [0, 2]);
    parts.push(bytes([0x04034b50, 4]), shared, name, data);
    directory.push(bytes([0x02014b50, 4], [20, 2]), shared, bytes([0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]), name);
    offset += 30 + name.length + size;
    directorySize += 46 + name.length;
    count++;
  }
  const end = bytes([0x06054b50, 4], [0, 2], [0, 2], [count, 2], [count, 2], [directorySize, 4], [offset, 4], [0, 2]);
  const file = new Uint8Array(offset + directorySize + end.length);
  let at = 0;
  for (const part of [...parts, ...directory, end]) {
    file.set(part, at);
    at += part.length;
  }
  return file;
}
