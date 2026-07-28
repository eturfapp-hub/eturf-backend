import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const OtpSchema = z.object({
  _id: z.string().openapi({ description: 'MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e7' }),
  email: z.string().email().optional().openapi({ example: 'tanvir@example.com' }),
  phone: z.string().optional().openapi({ example: '+8801712345678' }),
  otp: z.string().length(6).openapi({ example: '584920' }),
  expiresAt: z.string().datetime(),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export const OtpComponent = registry.register('OTP', OtpSchema);
export type IOtpDto = z.infer<typeof OtpSchema>;
