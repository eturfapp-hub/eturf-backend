import { v2 as cloudinary } from 'cloudinary';
import { env } from './env';

cloudinary.config({
  cloud_name: env.CLOUDINARY_CLOUD_NAME,
  api_key: env.CLOUDINARY_API_KEY,
  api_secret: env.CLOUDINARY_API_SECRET,
});

export async function verifyCloudinaryConfig(): Promise<void> {
  try {
    await cloudinary.api.ping();
    console.log('✅ Cloudinary connected');
  } catch (err) {
    const cloudinaryErr = err as { message?: string; error?: { message?: string } };
    const message = cloudinaryErr?.error?.message ?? cloudinaryErr?.message ?? String(err);
    console.error(`❌ Cloudinary config invalid: ${message}`);
  }
}

export { cloudinary };
