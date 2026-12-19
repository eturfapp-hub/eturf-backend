import { z } from 'zod';
import { registry } from '../docs/openapi/registry';
import { UserSchema } from './user.schema';

// Target App Context — 'owner' enforces existing owner/staff role check
export const TargetAppSchema = z.enum(['player', 'owner', 'admin']).optional().openapi({
  description: "Target application context. If 'owner', enforces existing owner/staff account requirement. If 'admin' (admin panel), only an existing admin gets a code and no account is ever created.",
  example: 'owner',
});

// 1. Send Email OTP
export const SendEmailOtpRequestSchema = z.object({
  email: z.string().email().openapi({ example: 'tanvir@example.com', description: 'User registered or target email address' }),
  targetApp: TargetAppSchema,
});

export const SendEmailOtpResponseSchema = z.object({
  message: z.string().openapi({ example: 'Verification code sent to your email' }),
  cooldownSeconds: z.number().openapi({ example: 60 }),
});

// 2. Verify Email OTP
export const VerifyEmailOtpRequestSchema = z.object({
  email: z.string().email().openapi({ example: 'tanvir@example.com' }),
  otp: z.string().length(6).openapi({ example: '584920' }),
  targetApp: TargetAppSchema,
  // Device registration fields — replaces fcmToken/deviceName/deviceType
  deviceId: z.string().optional().openapi({ example: 'device_uuid_abc123', description: 'Client-generated unique device identifier' }),
  platform: z.enum(['ios', 'android', 'web']).optional().openapi({ example: 'ios' }),
  pushToken: z.string().optional().openapi({ example: 'fcm_or_apns_push_token_xyz', description: 'FCM/APNs push token for this device' }),
  appVersion: z.string().optional().openapi({ example: '1.2.3' }),
  referralCode: z.string().optional().openapi({ example: 'PITCH-ABCD-XY' }),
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
  targetApp: TargetAppSchema,
});

// 4. Verify Phone OTP
export const VerifyPhoneOtpRequestSchema = z.object({
  countryCode: z.string().default('+880').openapi({ example: '+880' }),
  phoneNumber: z.string().min(6).openapi({ example: '01712345678' }),
  otp: z.string().length(6).openapi({ example: '584920' }),
  targetApp: TargetAppSchema,
  deviceId: z.string().optional().openapi({ example: 'device_uuid_abc123' }),
  platform: z.enum(['ios', 'android', 'web']).optional(),
  pushToken: z.string().optional(),
  appVersion: z.string().optional(),
  referralCode: z.string().optional(),
});

// 5. Update Push Token (replaces UpdateFcmTokenRequestSchema)
export const UpdatePushTokenRequestSchema = z.object({
  deviceId: z.string().min(1).openapi({ example: 'device_uuid_abc123' }),
  platform: z.enum(['ios', 'android', 'web']).openapi({ example: 'android' }),
  pushToken: z.string().min(1).openapi({ example: 'new_fcm_push_token_xyz' }),
  appVersion: z.string().optional().openapi({ example: '1.2.3' }),
});

/**
 * @deprecated Use UpdatePushTokenRequestSchema instead.
 * Kept for backward compatibility.
 */
export const UpdateFcmTokenRequestSchema = UpdatePushTokenRequestSchema;

// Inferred TypeScript Types
export type ISendEmailOtpRequest = z.infer<typeof SendEmailOtpRequestSchema>;
export type IVerifyEmailOtpRequest = z.infer<typeof VerifyEmailOtpRequestSchema>;
export type ISendPhoneOtpRequest = z.infer<typeof SendPhoneOtpRequestSchema>;
export type IVerifyPhoneOtpRequest = z.infer<typeof VerifyPhoneOtpRequestSchema>;
export type IAuthTokenResponse = z.infer<typeof AuthTokenResponseSchema>;
export type IUpdatePushTokenRequest = z.infer<typeof UpdatePushTokenRequestSchema>;
