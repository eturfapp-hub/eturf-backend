import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const FileUploadResponseSchema = z.object({
  url: z.string().url().openapi({ example: 'https://res.cloudinary.com/eturf/image/upload/v1/grounds/pitch-a.jpg' }),
  publicId: z.string().openapi({ example: 'eturf/grounds/pitch-a' }),
  format: z.string().openapi({ example: 'jpg' }),
  bytes: z.number().openapi({ example: 1048576 }),
});

export const FileUploadComponent = registry.register('FileUploadResponse', FileUploadResponseSchema);
export type IFileUploadResponseDto = z.infer<typeof FileUploadResponseSchema>;
