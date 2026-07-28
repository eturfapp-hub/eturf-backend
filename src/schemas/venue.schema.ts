import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const VenueAddressSchema = z.object({
  street: z.string().optional().openapi({ example: 'House 12, Road 5' }),
  area: z.string().optional().openapi({ example: 'Banani' }),
  city: z.string().optional().openapi({ example: 'Dhaka' }),
  landmark: z.string().optional().openapi({ example: 'Near Banani Lake' }),
});

export const LocationSchema = z.object({
  type: z.literal('Point').default('Point'),
  coordinates: z.tuple([z.number(), z.number()]).openapi({
    description: '[longitude, latitude]',
    example: [90.412518, 23.810332],
  }),
});

export const VenueSchema = z.object({
  _id: z.string().openapi({ description: 'MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
  ownerId: z.string().openapi({ description: 'User MongoDB ObjectId', example: '66a1b2c3d4e5f6a7b8c9d0e1' }),
  name: z.string().openapi({ example: 'Dhaka Arena Turf & Sports Complex' }),
  description: z.string().openapi({ example: 'Premier FIFA quality 3G turf fields with night lighting.' }),
  address: z.string().openapi({ example: 'House 12, Road 5, Block C, Banani, Dhaka' }),
  addressDetails: VenueAddressSchema.optional(),
  location: LocationSchema,
  city: z.string().openapi({ example: 'Dhaka' }),
  coverImage: z.string().openapi({ example: 'https://res.cloudinary.com/eturf/image/upload/venue_cover.jpg' }),
  images: z.array(z.string()).default([]),
  amenities: z.array(z.string()).default([]),
  dayRate: z.number().default(0),
  nightRate: z.number().default(0),
  avgRating: z.number().min(0).max(5).default(0).openapi({ example: 4.8 }),
  avgAuthenticityRating: z.number().min(0).max(5).default(0),
  avgVisibilityRating: z.number().min(0).max(5).default(0),
  avgHygieneRating: z.number().min(0).max(5).default(0),
  avgFacilityRating: z.number().min(0).max(5).default(0),
  avgServiceRating: z.number().min(0).max(5).default(0),
  totalReviews: z.number().default(0).openapi({ example: 42 }),
  status: z.enum(['pending', 'active', 'suspended', 'rejected']).default('pending'),
  isApproved: z.boolean().default(false),
  pitchCount: z.number().default(0),
  occupancyRate: z.number().default(0),
  totalRevenue: z.number().default(0),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export const VenueComponent = registry.register('Venue', VenueSchema);

export type IVenueDto = z.infer<typeof VenueSchema>;
