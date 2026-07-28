import { z } from 'zod';
import { registry } from '../docs/openapi/registry';
import { UserSchema } from './user.schema';

// 1. Send Email OTP
export const SendEmailOtpRequestSchema = z.object({
  email: z.string().email().openapi({ example: 'tanvir@example.com', description: 'User registered or target email address' }),
});

export const SendEmailOtpResponseSchema = z.object({
  message: z.string().openapi({ example: 'Verification code sent to your email' }),
  cooldownSeconds: z.number().openapi({ example: 60 }),
});

// 2. Verify Email OTP
export const VerifyEmailOtpRequestSchema = z.object({
  email: z.string().email().openapi({ example: 'tanvir@example.com' }),
  otp: z.string().length(6).openapi({ example: '584920' }),
  fcmToken: z.string().optional().openapi({ example: 'fcm_token_sample123' }),
  deviceName: z.string().optional().openapi({ example: 'iPhone 15 Pro' }),
  deviceType: z.enum(['ios', 'android', 'web']).optional().openapi({ example: 'ios' }),
  referralCode: z.string().optional().openapi({ example: 'ETURF100' }),
});

export const AuthTokenResponseSchema = z.object({
  accessToken: z.string().openapi({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' }),
  refreshToken: z.string().openapi({ example: 'def456_refresh_token_string' }),
  user: UserSchema,
});

// 3. Send Phone OTP
export const SendPhoneOtpRequestSchema = z.object({
  countryCode: z.string().default('+880').openapi({ example: '+880' }),
  phoneNumber: z.string().min(6).openapi({ example: '01712345678' }),
});

// 4. Verify Phone OTP
export const VerifyPhoneOtpRequestSchema = z.object({
  countryCode: z.string().default('+880').openapi({ example: '+880' }),
  phoneNumber: z.string().min(6).openapi({ example: '01712345678' }),
  otp: z.string().length(6).openapi({ example: '584920' }),
  fcmToken: z.string().optional(),
  deviceName: z.string().optional(),
  deviceType: z.enum(['ios', 'android', 'web']).optional(),
  referralCode: z.string().optional(),
});

// 5. Update FCM Token
export const UpdateFcmTokenRequestSchema = z.object({
  fcmToken: z.string().min(1).openapi({ example: 'new_fcm_push_token_xyz' }),
});

// Inferred TypeScript Types
export type ISendEmailOtpRequest = z.infer<typeof SendEmailOtpRequestSchema>;
export type IVerifyEmailOtpRequest = z.infer<typeof VerifyEmailOtpRequestSchema>;
export type ISendPhoneOtpRequest = z.infer<typeof SendPhoneOtpRequestSchema>;
export type IVerifyPhoneOtpRequest = z.infer<typeof VerifyPhoneOtpRequestSchema>;
export type IAuthTokenResponse = z.infer<typeof AuthTokenResponseSchema>;
export type IUpdateFcmTokenRequest = z.infer<typeof UpdateFcmTokenRequestSchema>;
