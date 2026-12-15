import { v2 as cloudinary } from 'cloudinary';
import { env } from './env';
import { logger } from '../utils/logger';

cloudinary.config({
  cloud_name: env.CLOUDINARY_CLOUD_NAME,
  api_key: env.CLOUDINARY_API_KEY,
  api_secret: env.CLOUDINARY_API_SECRET,
});

export async function verifyCloudinaryConfig(): Promise<void> {
  try {
    await cloudinary.api.ping();
    logger.info('Cloudinary connected');
  } catch (err) {
    const cloudinaryErr = err as { message?: string; error?: { message?: string } };
    const message = cloudinaryErr?.error?.message ?? cloudinaryErr?.message ?? String(err);
    logger.error('Cloudinary config invalid', { reason: message });
  }
}

export { cloudinary };
