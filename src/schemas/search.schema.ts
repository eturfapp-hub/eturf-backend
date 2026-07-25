import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const SearchQuerySchema = z.object({
  query: z.string().optional().openapi({ description: 'Search keyword for venue or area', example: 'Banani' }),
  city: z.string().optional().openapi({ example: 'Dhaka' }),
  date: z.string().optional().openapi({ example: '2026-08-01' }),
  turfType: z.string().optional().openapi({ example: 'ARTIFICIAL_TURF' }),
  minPrice: z.coerce.number().optional().openapi({ example: 1000 }),
  maxPrice: z.coerce.number().optional().openapi({ example: 5000 }),
  page: z.coerce.number().default(1).openapi({ example: 1 }),
  limit: z.coerce.number().default(10).openapi({ example: 10 }),
});

export const SearchQueryComponent = registry.register('SearchQuery', SearchQuerySchema);
export type ISearchQueryDto = z.infer<typeof SearchQuerySchema>;
