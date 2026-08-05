import { registry } from './registry';
import {
  SendEmailOtpRequestSchema,
  VerifyEmailOtpRequestSchema,
  SendPhoneOtpRequestSchema,
  VerifyPhoneOtpRequestSchema,
  UpdateFcmTokenRequestSchema,
} from '../../schemas/auth.schema';

// 1. POST /api/v1/auth/send-otp
registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/send-otp',
  summary: 'Send Email Verification OTP',
  description: 'Dispatches a 6-digit verification code to the target email address with resend cooldown limits.',
  tags: ['Authentication'],
  request: {
    body: {
      content: {
        'application/x-www-form-urlencoded': {
          schema: SendEmailOtpRequestSchema,
        },
        'application/json': {
          schema: SendEmailOtpRequestSchema,
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    400: { $ref: '#/components/responses/400_BadRequest' },
    429: { $ref: '#/components/responses/429_TooManyRequests' },
    500: { $ref: '#/components/responses/500_InternalServerError' },
  },
});

// 2. POST /api/v1/auth/verify-otp
registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/verify-otp',
  summary: 'Verify Email OTP & Authenticate',
  description: 'Validates the 6-digit email OTP. Creates user if new, updates device session, and issues JWT access & refresh tokens.',
  tags: ['Authentication'],
  request: {
    body: {
      content: {
        'application/x-www-form-urlencoded': {
          schema: VerifyEmailOtpRequestSchema,
        },
        'application/json': {
          schema: VerifyEmailOtpRequestSchema,
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    400: { $ref: '#/components/responses/400_BadRequest' },
    500: { $ref: '#/components/responses/500_InternalServerError' },
  },
});

// 3. POST /api/v1/auth/phone/send-otp
registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/phone/send-otp',
  summary: 'Send SMS Phone Verification OTP',
  description: 'Dispatches an SMS verification code to the given mobile phone number.',
  tags: ['Authentication'],
  request: {
    body: {
      content: {
        'application/x-www-form-urlencoded': {
          schema: SendPhoneOtpRequestSchema,
        },
        'application/json': {
          schema: SendPhoneOtpRequestSchema,
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    400: { $ref: '#/components/responses/400_BadRequest' },
    429: { $ref: '#/components/responses/429_TooManyRequests' },
  },
});

// 4. POST /api/v1/auth/phone/verify-otp
registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/phone/verify-otp',
  summary: 'Verify Phone OTP & Authenticate',
  description: 'Validates SMS OTP code and returns authenticated session tokens.',
  tags: ['Authentication'],
  request: {
    body: {
      content: {
        'application/x-www-form-urlencoded': {
          schema: VerifyPhoneOtpRequestSchema,
        },
        'application/json': {
          schema: VerifyPhoneOtpRequestSchema,
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    400: { $ref: '#/components/responses/400_BadRequest' },
  },
});

// 5. POST /api/v1/auth/logout
registry.registerPath({
  method: 'post',
  path: '/api/v1/auth/logout',
  summary: 'User Session Logout',
  description: 'Invalidates active session token and clears registered device push token.',
  tags: ['Authentication'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
  },
});

// 6. PUT /api/v1/auth/push-token
registry.registerPath({
  method: 'put',
  path: '/api/v1/auth/push-token',
  summary: 'Register or Update Device Push Token',
  description: 'Registers or updates active device platform push token (FCM/APNs) for multi-device push notification delivery.',
  tags: ['Authentication'],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/x-www-form-urlencoded': {
          schema: UpdateFcmTokenRequestSchema,
        },
        'application/json': {
          schema: UpdateFcmTokenRequestSchema,
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
  },
});

// 7. PUT /api/v1/auth/fcm-token (Deprecated)
registry.registerPath({
  method: 'put',
  path: '/api/v1/auth/fcm-token',
  summary: 'Update Device Firebase FCM Push Token (Deprecated)',
  description: 'Legacy endpoint. Use PUT /api/v1/auth/push-token instead.',
  tags: ['Authentication'],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/x-www-form-urlencoded': {
          schema: UpdateFcmTokenRequestSchema,
        },
        'application/json': {
          schema: UpdateFcmTokenRequestSchema,
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
  },
});
