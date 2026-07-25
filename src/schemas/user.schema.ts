import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const UserRoleSchema = z.enum(['PLAYER', 'TURF_OWNER', 'SUPER_ADMIN']).openapi({
  description: 'User role in the system',
  example: 'PLAYER',
});

export const UserSchema = z.object({
  id: z.string().openapi({ description: 'MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e1' }),
  fullName: z.string().openapi({ example: 'Tanvir Ahmed' }),
  email: z.string().email().optional().openapi({ example: 'tanvir@example.com' }),
  phoneNumber: z.string().optional().openapi({ example: '+8801712345678' }),
  role: UserRoleSchema,
  avatar: z.string().url().optional().openapi({ example: 'https://res.cloudinary.com/eturf/image/upload/avatar.jpg' }),
  isEmailVerified: z.boolean().default(false),
  isPhoneVerified: z.boolean().default(false),
  fcmToken: z.string().optional().openapi({ example: 'fcm_token_xyz123' }),
  referralCode: z.string().optional().openapi({ example: 'ETURF100' }),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export const UserComponent = registry.register('User', UserSchema);

export type IUserRole = z.infer<typeof UserRoleSchema>;
export type IUserDto = z.infer<typeof UserSchema>;
