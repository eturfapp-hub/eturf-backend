import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const UserAddressSchema = z.object({
  street: z.string().optional().openapi({ example: 'House 12, Road 5' }),
  area: z.string().optional().openapi({ example: 'Banani' }),
  city: z.string().optional().openapi({ example: 'Dhaka' }),
  landmark: z.string().optional().openapi({ example: 'Near Banani Lake' }),
});

export const UserRoleSchema = z.enum(['player', 'owner', 'staff', 'admin']).openapi({
  description: 'User role in the system',
  example: 'player',
});

export const UserSchema = z.object({
  _id: z.string().openapi({ description: 'MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e1' }),
  firebaseUid: z.string().optional().openapi({ example: 'firebase_uid_12345' }),
  phone: z.string().optional().openapi({ example: '+8801712345678' }),
  phoneVerified: z.boolean().default(false),
  name: z.string().openapi({ example: 'Tanvir Ahmed' }),
  username: z.string().optional().openapi({ example: 'tanvir' }),
  profilePhoto: z.string().optional().openapi({ example: 'https://res.cloudinary.com/eturf/image/upload/avatar.jpg' }),
  email: z.string().email().optional().openapi({ example: 'tanvir@example.com' }),
  role: UserRoleSchema,
  city: z.string().optional().openapi({ example: 'Dhaka' }),
  address: UserAddressSchema.optional(),
  location: z.object({
    type: z.literal('Point').default('Point'),
    coordinates: z.tuple([z.number(), z.number()]).openapi({
      description: '[longitude, latitude]',
      example: [90.412518, 23.810332],
    }),
  }).optional(),
  isVerified: z.boolean().default(false),
  isBlocked: z.boolean().default(false),
  fcmToken: z.string().optional().openapi({ example: 'fcm_token_xyz123' }),
  referralCode: z.string().openapi({ example: 'ETURF100' }),
  referredBy: z.string().optional().openapi({ description: 'Referrer MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e0' }),
  totalPoints: z.number().default(0),
  totalBookings: z.number().default(0),
  lastSeen: z.string().datetime().optional(),
  currentMatchId: z.string().optional().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e9' }),
  hasOwnerAccount: z.boolean().default(false),
  favorites: z.array(z.string()).default([]),
  twoFaEnabled: z.boolean().default(false),
  biometricEnabled: z.boolean().default(false),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export const UserComponent = registry.register('User', UserSchema);

export type IUserRole = z.infer<typeof UserRoleSchema>;
export type IUserDto = z.infer<typeof UserSchema>;
