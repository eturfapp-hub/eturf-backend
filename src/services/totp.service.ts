import crypto from 'crypto';
import { env } from '../config/env';

/**
 * RFC 6238 TOTP (SHA-1, 6 digits, 30 s step), the algorithm every authenticator app uses,
 * implemented with Node's crypto only. Secrets are stored AES-256-GCM encrypted with
 * TOTP_ENCRYPTION_KEY (kept separate from JWT_SECRET so rotating the JWT secret does not
 * lock admins out).
 */
export const TOTP_STEP_SECONDS = 30;
export const TOTP_DIGITS = 6;
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(input: string): Buffer {
  const clean = input.replace(/=+$/, '').replace(/\s+/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx === -1) throw new Error('Invalid base32 character');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20)); // 160 bits, as recommended by RFC 4226
}

export function totpStep(atMs: number = Date.now()): number {
  return Math.floor(atMs / 1000 / TOTP_STEP_SECONDS);
}

export function totpCode(secretBase32: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = crypto.createHmac('sha1', base32Decode(secretBase32)).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const bin =
    ((hmac[offset] & 0x7f) << 24) | (hmac[offset + 1] << 16) | (hmac[offset + 2] << 8) | hmac[offset + 3];
  return String(bin % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0');
}

/**
 * Returns the matched time-step (so the caller can store it and refuse replays), or null.
 * Accepts the current step and one step either side to tolerate clock drift.
 */
export function verifyTotp(secretBase32: string, submitted: string, atMs: number = Date.now()): number | null {
  if (!/^\d{6}$/.test(submitted)) return null;
  const now = totpStep(atMs);
  let match: number | null = null;
  for (const step of [now - 1, now, now + 1]) {
    const expected = Buffer.from(totpCode(secretBase32, step));
    const got = Buffer.from(submitted);
    // evaluate every candidate so timing does not reveal which step matched
    if (crypto.timingSafeEqual(expected, got) && match === null) match = step;
  }
  return match;
}

export function otpauthUri(accountEmail: string, secretBase32: string, issuer = 'eTurf'): string {
  const label = encodeURIComponent(`${issuer}:${accountEmail}`);
  return `otpauth://totp/${label}?secret=${secretBase32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${TOTP_DIGITS}&period=${TOTP_STEP_SECONDS}`;
}

// ─── Secret encryption at rest ──────────────────────────────────────────────

function encryptionKey(): Buffer {
  const hex = env.TOTP_ENCRYPTION_KEY;
  if (!hex) throw new Error('TOTP_ENCRYPTION_KEY is not configured');
  return Buffer.from(hex, 'hex');
}

export function isTotpConfigured(): boolean {
  return Boolean(env.TOTP_ENCRYPTION_KEY);
}

export function encryptTotpSecret(secretBase32: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const ct = Buffer.concat([cipher.update(secretBase32, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), ct.toString('base64')].join(':');
}

export function decryptTotpSecret(stored: string): string {
  const [v, iv, tag, ct] = stored.split(':');
  if (v !== 'v1' || !iv || !tag || !ct) throw new Error('Unsupported TOTP secret format');
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(ct, 'base64')), decipher.final()]).toString('utf8');
}
