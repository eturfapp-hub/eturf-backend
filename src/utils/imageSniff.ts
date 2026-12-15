import fs from 'fs/promises';

/** Image formats we accept, identified by their leading bytes ("magic numbers"), never by the client-supplied MIME/extension. */
export type ImageKind = 'jpeg' | 'png' | 'webp' | 'heic';

const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1', 'heif']);

export function sniffImage(head: Buffer): ImageKind | null {
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpeg';
  if (head.length >= 8 && head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (head.length >= 12 && head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (head.length >= 12 && head.toString('ascii', 4, 8) === 'ftyp' && HEIC_BRANDS.has(head.toString('ascii', 8, 12))) return 'heic';
  return null;
}

const KIND_FOR_MIME: Record<string, ImageKind> = {
  'image/jpeg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heic',
};

/** True when the content really is the kind of image the client claimed it was. */
export function mimeMatchesContent(mimetype: string, kind: ImageKind | null): boolean {
  return kind !== null && KIND_FOR_MIME[mimetype] === kind;
}

export async function readHead(filePath: string, bytes = 32): Promise<Buffer> {
  const fh = await fs.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(bytes);
    const { bytesRead } = await fh.read(buf, 0, bytes, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}
