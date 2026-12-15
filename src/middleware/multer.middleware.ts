import fs from 'fs';
import os from 'os';
import path from 'path';
import multer, { FileFilterCallback } from 'multer';
import { Request, Response, NextFunction, RequestHandler } from 'express';
import { ApiError } from '../utils/ApiError';
import { uploadOnCloudinary, uploadMultipleOnCloudinary, deleteCloudinaryImage } from '../utils/cloudinary';
import { sniffImage, mimeMatchesContent, readHead } from '../utils/imageSniff';

const TEMP_DIR = path.join(os.tmpdir(), 'eturf-temp');
if (!fs.existsSync(TEMP_DIR)) {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

/** Temp files left behind by crashes / aborted requests are swept once at startup (best effort). */
const STALE_TEMP_FILE_MS = 60 * 60 * 1000;
void fs.promises
  .readdir(TEMP_DIR)
  .then((names) =>
    Promise.all(
      names.map(async (n) => {
        const p = path.join(TEMP_DIR, n);
        const st = await fs.promises.stat(p).catch(() => null);
        if (st?.isFile() && Date.now() - st.mtimeMs > STALE_TEMP_FILE_MS) await fs.promises.unlink(p).catch(() => {});
      })
    )
  )
  .catch(() => {});

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10MB
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
// The stored extension comes from the (validated) MIME type, never from the client's file name.
const EXTENSION_FOR_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/heif': '.heif',
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, TEMP_DIR);
  },
  filename: (_req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${uniqueSuffix}${EXTENSION_FOR_MIME[file.mimetype] ?? ''}`);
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

const uploadedFiles = (req: Request): Express.Multer.File[] => {
  const many = req.files;
  if (Array.isArray(many)) return many;
  return req.file ? [req.file] : [];
};

const removeTempFiles = (files: Express.Multer.File[]): Promise<unknown> =>
  Promise.all(files.map((f) => fs.promises.unlink(f.path).catch(() => {})));

/**
 * Temp-file hygiene: whatever happens to the request (validation failure, error, client abort), any file
 * multer wrote is removed once the response is done. Files already uploaded are removed by the uploader.
 */
function cleanupTempFilesOnClose(req: Request, res: Response, next: NextFunction): void {
  res.once('close', () => {
    void removeTempFiles(uploadedFiles(req));
  });
  next();
}

/**
 * The declared MIME type is just a request header. Check the bytes: a file must really be a JPEG, PNG, WEBP
 * or HEIC image, and the kind must match what the client claimed. Anything else (HTML, SVG, scripts, a renamed
 * executable...) is rejected before it reaches Cloudinary or disk storage beyond this point.
 */
async function verifyImageContent(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const files = uploadedFiles(req);
  try {
    for (const f of files) {
      const kind = sniffImage(await readHead(f.path));
      if (!mimeMatchesContent(f.mimetype, kind)) {
        await removeTempFiles(files);
        next(new ApiError(400, 'The uploaded file is not a valid JPEG, PNG, WEBP or HEIC image.', [], 'INVALID_IMAGE'));
        return;
      }
    }
    next();
  } catch (err) {
    await removeTempFiles(files);
    next(err);
  }
}

/**
 * Uploads that did succeed are an asset the database may never reference if the request ends up failing
 * (validation error, permission error, ...). When the response turns out to be an error, delete them.
 */
function deleteUploadsIfRequestFails(req: Request, res: Response, publicIds: string[]): void {
  const all: string[] = ((req as any).cloudinaryPublicIds ??= []);
  const first = all.length === 0;
  all.push(...publicIds);
  if (!first) return;
  res.once('finish', () => {
    if (res.statusCode >= 400) void Promise.all(all.map((id) => deleteCloudinaryImage(id)));
  });
}

/** Chain after `upload.single(field)`; verifies the file, uploads it to Cloudinary and sets req.cloudinaryUrl / cloudinaryPublicId. */
export function uploadToCloudinary(folder: string): RequestHandler[] {
  return [
    cleanupTempFilesOnClose,
    verifyImageContent,
    (req: Request, res: Response, next: NextFunction): void => {
      if (!req.file) { next(); return; }

      uploadOnCloudinary(req.file.path, `eturf/${folder}`)
        .then((result) => {
          if (!result) { next(new ApiError(502, 'Image upload failed')); return; }
          (req as any).cloudinaryUrl = result.secure_url;
          (req as any).cloudinaryPublicId = result.public_id;
          deleteUploadsIfRequestFails(req, res, [result.public_id]);
          next();
        })
        .catch(next);
    },
  ];
}

/** Combined multer + verification + Cloudinary middleware for multi-file fields; sets req.cloudinaryUrls. */
export function uploadManyToCloudinary(folder: string, field: string, maxCount: number): RequestHandler[] {
  return [
    cleanupTempFilesOnClose,
    upload.array(field, maxCount),
    verifyImageContent,
    (req: Request, res: Response, next: NextFunction): void => {
      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      if (!files.length) { next(); return; }

      uploadMultipleOnCloudinary(files.map((f) => f.path), `eturf/${folder}`)
        .then((results) => {
          (req as any).cloudinaryUrls = results.map((r) => r.secure_url);
          deleteUploadsIfRequestFails(req, res, results.map((r) => r.public_id));
          next();
        })
        .catch(next);
    },
  ];
}
