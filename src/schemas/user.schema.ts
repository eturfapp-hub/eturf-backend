import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const UserAddressSchema = z.object({
  street: z.string().optional().openapi({ example: 'House 12, Road 5' }),
  area: z.string().optional().openapi({ example: 'Banani' }),
  city: z.string().optional().openapi({ example: 'Dhaka' }),
  landmark: z.string().optional().openapi({ example: 'Near Banani Lake' }),
  country: z.string().optional().openapi({ example: 'Bangladesh' }),
});

export const UserRoleSchema = z.enum(['player', 'owner', 'staff', 'admin']).openapi({
  description: 'User role in the system',
  example: 'player',
});

export const UserStatusSchema = z.enum(['active', 'blocked', 'suspended', 'pending', 'deleted']).openapi({
  description: 'Account status — replaces the old isBlocked boolean',
  example: 'active',
});

export const UserAvatarSchema = z.object({
  publicId: z.string().openapi({ example: 'eturf/users/avatar_abc123' }),
  url: z.string().url().openapi({ example: 'https://res.cloudinary.com/eturf/image/upload/v1/avatar_abc123.jpg' }),
}).openapi({ description: 'Avatar image with Cloudinary/S3 reference' });

export const UserSchema = z.object({
  _id: z.string().openapi({ description: 'MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e1' }),
  firebaseUid: z.string().optional().openapi({ example: 'firebase_uid_12345' }),
  // Phone in E.164 format
  phone: z.string().optional().openapi({ example: '+8801712345678', description: 'Phone number in E.164 format' }),
  phoneVerified: z.boolean().default(false),
  name: z.string().min(2).max(100).openapi({ example: 'Tanvir Ahmed' }),
  username: z.string().min(3).max(30).optional().openapi({ example: 'tanvir_ahmed' }),
  // avatar replaces profilePhoto
  avatar: UserAvatarSchema.optional(),
  email: z.string().email().optional().openapi({ example: 'tanvir@example.com' }),
  role: UserRoleSchema,
  // status replaces isBlocked
  status: UserStatusSchema,
  isVerified: z.boolean().default(false),
  deletedAt: z.string().datetime().optional().openapi({ description: 'Soft-delete timestamp' }),
  city: z.string().optional().openapi({ example: 'Dhaka' }),
  address: UserAddressSchema.optional(),
  location: z.object({
    type: z.literal('Point').default('Point'),
    coordinates: z.tuple([z.number(), z.number()]).openapi({
      description: '[longitude, latitude]',
      example: [90.412518, 23.810332],
    }),
  }).optional(),
  referralCode: z.string().openapi({ example: 'PITCH-ABCD-XY' }),
  referredBy: z.string().optional().openapi({ description: 'Referrer MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e0' }),
  totalPoints: z.number().default(0).openapi({ description: 'Cached points total — source of truth is PointHistory' }),
  totalBookings: z.number().default(0).openapi({ description: 'Cached booking count — source of truth is Booking collection' }),
  lastSeen: z.string().datetime().optional(),
  lastLoginAt: z.string().datetime().optional().openapi({ description: 'Timestamp of last successful login' }),
  loginCount: z.number().default(0).openapi({ description: 'Number of times the user has logged in' }),
  favorites: z.array(z.string()).default([]),
  twoFaEnabled: z.boolean().default(false),
  biometricEnabled: z.boolean().default(false),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export const UserComponent = registry.register('User', UserSchema);

export type IUserRole = z.infer<typeof UserRoleSchema>;
export type IUserStatus = z.infer<typeof UserStatusSchema>;
export type IUserDto = z.infer<typeof UserSchema>;
