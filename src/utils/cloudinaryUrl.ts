import { env } from '../config/env';

/** Everything we upload lives under this folder prefix; we never delete or accept anything outside it. */
export const UPLOAD_FOLDER_ROOT = 'eturf/';

/** True only for image URLs served from OUR Cloudinary account (https://res.cloudinary.com/<our cloud>/image/upload/...). */
export function isOwnCloudinaryUrl(value: unknown, cloudName: string = env.CLOUDINARY_CLOUD_NAME): boolean {
  if (typeof value !== 'string') return false;
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && u.hostname === 'res.cloudinary.com' && u.pathname.startsWith(`/${cloudName}/image/upload/`);
  } catch {
    return false;
  }
}

/** "https://res.cloudinary.com/<cloud>/image/upload/v123/eturf/venues/abc.jpg" -> "eturf/venues/abc"; null if not ours / not ours to delete. */
export function publicIdFromUrl(value: string, cloudName: string = env.CLOUDINARY_CLOUD_NAME): string | null {
  if (!isOwnCloudinaryUrl(value, cloudName)) return null;
  const path = new URL(value).pathname.slice(`/${cloudName}/image/upload/`.length);
  const withoutVersion = path.replace(/^v\d+\//, '');
  const publicId = decodeURIComponent(withoutVersion.replace(/\.[A-Za-z0-9]+$/, ''));
  if (!publicId.startsWith(UPLOAD_FOLDER_ROOT) || publicId.includes('..')) return null;
  return publicId;
}
