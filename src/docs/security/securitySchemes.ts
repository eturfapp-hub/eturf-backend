import { registry } from '../openapi/registry';

// Register Bearer JWT Access Token scheme
export const bearerAuth = registry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
  description: 'Enter your JWT Access Token (obtained via `/api/v1/auth/verify-otp` or `/api/v1/auth/phone/verify-otp`).',
});

// Register Refresh Token scheme
export const refreshTokenAuth = registry.registerComponent('securitySchemes', 'refreshTokenAuth', {
  type: 'apiKey',
  in: 'header',
  name: 'x-refresh-token',
  description: 'Refresh token provided during authentication for token rotation (`/api/v1/auth/refresh`).',
});
