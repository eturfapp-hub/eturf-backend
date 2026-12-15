import fs from 'fs/promises';
import { UploadApiResponse } from 'cloudinary';
import { cloudinary } from '../config/cloudinary';
import { ApiError } from './ApiError';
import { logger } from './logger';

// Cap the stored image at 1920x1920 (never upscales smaller images) and let
// Cloudinary pick the best compression/format for the requesting client, so
// a 20MB phone photo doesn't get stored/served at full size.
const IMAGE_UPLOAD_OPTIONS = {
  resource_type: 'image' as const,
  transformation: [{ width: 1920, height: 1920, crop: 'limit' }],
  quality: 'auto',
  fetch_format: 'auto',
};

export async function uploadOnCloudinary(localFilePath: string, folder = 'eturf'): Promise<UploadApiResponse | null> {
  if (!localFilePath) return null;

  try {
    const response = await cloudinary.uploader.upload(localFilePath, {
      folder,
      ...IMAGE_UPLOAD_OPTIONS,
    });
    await fs.unlink(localFilePath);
    return response;
  } catch (error) {
    await fs.unlink(localFilePath).catch(() => {
      logger.warn('Failed to delete local temp file after upload error');
    });
    logger.error('Cloudinary upload failed', { err: error });
    return null;
  }
}

/**
 * Uploads several local files to Cloudinary concurrently. All-or-nothing:
 * if any file fails, the ones that did succeed are deleted from Cloudinary
 * so a partial batch never leaves orphaned assets behind.
 */
export async function uploadMultipleOnCloudinary(
  localFilePaths: string[],
  folder = 'eturf'
): Promise<UploadApiResponse[]> {
  if (!localFilePaths.length) return [];

  const results = await Promise.all(
    localFilePaths.map((filePath) => uploadOnCloudinary(filePath, folder))
  );

  const succeeded = results.filter((r): r is UploadApiResponse => r !== null);
  const failedCount = results.length - succeeded.length;

  if (failedCount > 0) {
    await Promise.all(succeeded.map((r) => deleteCloudinaryImage(r.public_id)));
    throw new ApiError(502, `${failedCount} of ${localFilePaths.length} image upload(s) failed`);
  }

  return succeeded;
}

export async function deleteCloudinaryImage(publicId: string): Promise<UploadApiResponse | null> {
  if (!publicId) return null;

  try {
    return await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
  } catch (error) {
    logger.error('Cloudinary resource deletion failed', { err: error });
    return null;
  }
}
