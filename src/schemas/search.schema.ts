import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const SearchQuerySchema = z.object({
  city: z.string().optional().openapi({ description: 'Search venue by city', example: 'Dhaka' }),
  minRating: z.coerce.number().optional().openapi({ description: 'Filter venues by minimum rating', example: 4 }),
  sort: z.string().optional().openapi({ description: 'Sort criteria', example: 'rating_desc' }),
  lat: z.coerce.number().optional().openapi({ description: 'User latitude for location search', example: 23.8103 }),
  lng: z.coerce.number().optional().openapi({ description: 'User longitude for location search', example: 90.4125 }),
  radius: z.coerce.number().optional().openapi({ description: 'Search radius in km', example: 5 }),
  amenities: z.string().optional().openapi({ description: 'Filter by amenities (comma-separated)', example: 'Night Lights,Parking' }),
  date: z.string().optional().openapi({ description: 'Availability date', example: '2026-08-01' }),
  time: z.string().optional().openapi({ description: 'Availability start time', example: '18:00' }),
  format: z.string().optional().openapi({ description: 'Pitch type format (e.g. 7-a-side)', example: '7-a-side' }),
  page: z.coerce.number().default(1).openapi({ example: 1 }),
  limit: z.coerce.number().default(20).openapi({ example: 20 }),
});

export const SearchQueryComponent = registry.register('SearchQuery', SearchQuerySchema);
export type ISearchQueryDto = z.infer<typeof SearchQuerySchema>;
