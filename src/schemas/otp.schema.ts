import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const OtpChannelSchema = z.enum(['EMAIL', 'PHONE']).openapi({ example: 'EMAIL' });

export const OtpSchema = z.object({
  id: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e7' }),
  identifier: z.string().openapi({ example: 'tanvir@example.com' }),
  channel: OtpChannelSchema,
  otp: z.string().length(6).openapi({ example: '584920' }),
  expiresAt: z.string().datetime(),
});

export const OtpComponent = registry.register('OTP', OtpSchema);
export type IOtpDto = z.infer<typeof OtpSchema>;
