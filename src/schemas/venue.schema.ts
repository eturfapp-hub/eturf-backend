import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const LocationSchema = z.object({
  type: z.literal('Point').default('Point'),
  coordinates: z.tuple([z.number(), z.number()]).openapi({
    description: '[longitude, latitude]',
    example: [90.412518, 23.810332],
  }),
  address: z.string().openapi({ example: 'House 12, Road 5, Block C, Banani, Dhaka' }),
  city: z.string().openapi({ example: 'Dhaka' }),
  area: z.string().optional().openapi({ example: 'Banani' }),
});

export const VenueSchema = z.object({
  id: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
  name: z.string().openapi({ example: 'Dhaka Arena Turf & Sports Complex' }),
  description: z.string().openapi({ example: 'Premier FIFA quality 3G turf fields with night lighting.' }),
  images: z.array(z.string().url()).openapi({ example: ['https://res.cloudinary.com/eturf/image/upload/venue1.jpg'] }),
  location: LocationSchema,
  ownerId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e1' }),
  amenities: z.array(z.string()).openapi({ example: ['Night Lights', 'Parking', 'Changing Room', 'Cafeteria'] }),
  rating: z.number().min(0).max(5).default(0).openapi({ example: 4.8 }),
  totalReviews: z.number().default(0).openapi({ example: 42 }),
  isApproved: z.boolean().default(false),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export const VenueComponent = registry.register('Venue', VenueSchema);

export type IVenueDto = z.infer<typeof VenueSchema>;
