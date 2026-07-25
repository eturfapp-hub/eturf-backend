import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const OwnerApplicationAddressDetailsSchema = z.object({
  street: z.string().optional().openapi({ example: 'House 12, Road 5' }),
  area: z.string().optional().openapi({ example: 'Banani' }),
  city: z.string().optional().openapi({ example: 'Dhaka' }),
  landmark: z.string().optional().openapi({ example: 'Near Banani Lake' }),
});

export const OwnerApplicationSchema = z.object({
  _id: z.string().openapi({ description: 'MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0ea' }),
  ownerId: z.string().openapi({ description: 'User MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e1' }),
  ownerName: z.string().openapi({ example: 'Tanvir Ahmed' }),
  ownerPhone: z.string().openapi({ example: '+8801712345678' }),
  nidName: z.string().openapi({ example: 'Tanvir Ahmed' }),
  nidNumber: z.string().openapi({ example: '1992269584739201' }),
  nidFrontPhoto: z.string().openapi({ example: 'https://res.cloudinary.com/eturf/image/upload/nid_front.jpg' }),
  nidBackPhoto: z.string().openapi({ example: 'https://res.cloudinary.com/eturf/image/upload/nid_back.jpg' }),
  groundName: z.string().openapi({ example: 'Banani Arena Turf' }),
  turfType: z.string().openapi({ example: '7-a-side' }),
  dimensions: z.string().openapi({ example: '120x80 ft' }),
  address: z.string().openapi({ example: 'House 12, Road 5, Block C, Banani, Dhaka' }),
  addressDetails: OwnerApplicationAddressDetailsSchema.optional(),
  location: z.object({
    type: z.literal('Point').default('Point'),
    coordinates: z.tuple([z.number(), z.number()]).openapi({
      description: '[longitude, latitude]',
      example: [90.412518, 23.810332],
    }),
  }).optional(),
  landmarks: z.string().optional().openapi({ example: 'Next to Banani Lake' }),
  status: z.enum(['pending', 'approved', 'rejected', 'modifications_requested']).default('pending'),
  adminNote: z.string().optional().openapi({ example: 'Documentation verified' }),
  reviewedBy: z.string().optional().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e0' }),
  reviewedAt: z.string().datetime().optional(),
  submittedAt: z.string().datetime().optional(),
  createdVenueId: z.string().optional().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
  businessName: z.string().optional().openapi({ example: 'Dhaka Sports Ltd.' }),
  tradeLicenseNumber: z.string().optional().openapi({ example: 'TRAD/DNCC/012938/2025' }),
  taxIdNumber: z.string().optional().openapi({ example: 'TIN-987654321' }),
  taxDocuments: z.array(z.string()).default([]),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export const OwnerOnboardingSchema = z.object({
  nidNumber: z.string().min(10).openapi({ example: '1992269584739201' }),
  tradeLicenseNumber: z.string().openapi({ example: 'TRAD/DNCC/012938/2025' }),
  businessName: z.string().openapi({ example: 'Dhaka Sports Management Ltd.' }),
  businessAddress: z.string().openapi({ example: 'House 4, Road 12, Banani, Dhaka' }),
  bankName: z.string().openapi({ example: 'Dutch-Bangla Bank PLC' }),
  accountNumber: z.string().openapi({ example: '1071200034928' }),
  accountHolderName: z.string().openapi({ example: 'Tanvir Ahmed' }),
});

export const PayoutMethodSchema = z.object({
  _id: z.string().openapi({ description: 'MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0eb' }),
  ownerId: z.string().openapi({ description: 'User MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e1' }),
  type: z.enum(['bank', 'bkash', 'nagad', 'upay']).openapi({ example: 'bank' }),
  isActive: z.boolean().default(true),
  isDefault: z.boolean().default(false),
  verificationStatus: z.enum(['pending', 'verified', 'rejected']).default('pending'),
  settlementCycle: z.string().default('Weekly'),
  bankName: z.string().optional().openapi({ example: 'Dutch-Bangla Bank PLC' }),
  accountHolderName: z.string().optional().openapi({ example: 'Tanvir Ahmed' }),
  accountNumber: z.string().optional().openapi({ example: '1071200034928' }),
  routingNumber: z.string().optional().openapi({ example: '125271829' }),
  branchName: z.string().optional().openapi({ example: 'Banani Branch' }),
  mfsPhone: z.string().optional().openapi({ example: '+8801712345678' }),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export const OwnerApplicationComponent = registry.register('OwnerApplication', OwnerApplicationSchema);
export const OwnerOnboardingComponent = registry.register('OwnerOnboarding', OwnerOnboardingSchema);
export const PayoutMethodComponent = registry.register('PayoutMethod', PayoutMethodSchema);

export type IOwnerApplicationDto = z.infer<typeof OwnerApplicationSchema>;
export type IOwnerOnboardingDto = z.infer<typeof OwnerOnboardingSchema>;
export type IPayoutMethodDto = z.infer<typeof PayoutMethodSchema>;
