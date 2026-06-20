import multer from 'multer';
import { Request, Response, NextFunction, RequestHandler } from 'express';
import { cloudinary } from '../config/cloudinary';
import { UploadApiResponse } from 'cloudinary';

const memStorage = multer.memoryStorage();
export const memUpload = multer({ storage: memStorage, limits: { fileSize: 5 * 1024 * 1024 } });

export function uploadToCloudinary(
  folder: string
): (req: Request, res: Response, next: NextFunction) => void {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.file) { next(); return; }

    const uploadStream = cloudinary.uploader.upload_stream(
      { folder: `pitchperfect/${folder}`, resource_type: 'image' },
      (err: Error | undefined, result: UploadApiResponse | undefined) => {
        if (err) { next(err); return; }
        (req as any).cloudinaryUrl = result?.secure_url;
        next();
      }
    );
    uploadStream.end(req.file.buffer);
  };
}

export function uploadManyToCloudinary(
  folder: string,
  field: string,
  maxCount: number
): RequestHandler[] {
  return [
    memUpload.array(field, maxCount),
    (req: Request, res: Response, next: NextFunction): void => {
      const files = req.files as Express.Multer.File[] | undefined;
      if (!files?.length) { next(); return; }

      const uploads = files.map(
        (file) =>
          new Promise<string>((resolve, reject) => {
            const stream = cloudinary.uploader.upload_stream(
              { folder: `pitchperfect/${folder}`, resource_type: 'image' },
              (err: Error | undefined, result: UploadApiResponse | undefined) => {
                if (err) reject(err);
                else resolve(result!.secure_url);
              }
            );
            stream.end(file.buffer);
          })
      );

      Promise.all(uploads)
        .then((urls) => { (req as any).cloudinaryUrls = urls; next(); })
        .catch(next);
    },
  ];
}
