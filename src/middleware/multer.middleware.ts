import fs from 'fs';
import os from 'os';
import path from 'path';
import multer, { FileFilterCallback } from 'multer';
import { Request, Response, NextFunction, RequestHandler } from 'express';
import { ApiError } from '../utils/ApiError';
import { uploadOnCloudinary, uploadMultipleOnCloudinary } from '../utils/cloudinary';

const TEMP_DIR = path.join(os.tmpdir(), 'eturf-temp');
if (!fs.existsSync(TEMP_DIR)) {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10MB
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, TEMP_DIR);
  },
  filename: (_req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${uniqueSuffix}${path.extname(file.originalname)}`);
  },
});

function imageFileFilter(_req: Request, file: Express.Multer.File, cb: FileFilterCallback): void {
  if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
    cb(new ApiError(400, `Unsupported file type: ${file.mimetype}. Only JPEG, PNG, WEBP or HEIC images are allowed.`));
    return;
  }
  cb(null, true);
}

// Multer errors (oversized/too many/wrong-field files) and the ApiError thrown by
// imageFileFilter above both propagate via next(err) straight to the app's
// central errorHandler — see MulterError handling there.
export const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
  fileFilter: imageFileFilter,
});

/** Chain after `upload.single(field)`; uploads the buffered temp file to Cloudinary and sets req.cloudinaryUrl. */
export function uploadToCloudinary(folder: string): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.file) { next(); return; }

    uploadOnCloudinary(req.file.path, `eturf/${folder}`)
      .then((result) => {
        if (!result) { next(new ApiError(502, 'Image upload failed')); return; }
        (req as any).cloudinaryUrl = result.secure_url;
        next();
      })
      .catch(next);
  };
}

/** Combined multer + Cloudinary middleware for multi-file fields; sets req.cloudinaryUrls. */
export function uploadManyToCloudinary(folder: string, field: string, maxCount: number): RequestHandler[] {
  return [
    upload.array(field, maxCount),
    (req: Request, _res: Response, next: NextFunction): void => {
      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      if (!files.length) { next(); return; }

      uploadMultipleOnCloudinary(files.map((f) => f.path), `eturf/${folder}`)
        .then((results) => {
          (req as any).cloudinaryUrls = results.map((r) => r.secure_url);
          next();
        })
        .catch(next);
    },
  ];
}
