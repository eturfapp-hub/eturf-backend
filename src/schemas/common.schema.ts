import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

// Generic Success Envelope Generator
export function createApiResponseSchema<T extends z.ZodTypeAny>(dataSchema: T) {
  return z.object({
    statusCode: z.number().openapi({ example: 200 }),
    success: z.literal(true),
    message: z.string().openapi({ example: 'Operation completed successfully' }),
    data: dataSchema,
  });
}

// Standard Error Envelope Schema
export const ApiErrorSchema = z.object({
  statusCode: z.number().openapi({ example: 400 }),
  success: z.literal(false),
  message: z.string().openapi({ example: 'Validation failed or resource error' }),
  code: z.string().optional().openapi({ example: 'VALIDATION_ERROR' }),
  errors: z.array(z.unknown()).optional(),
  data: z.null().default(null),
});

export const ApiErrorComponent = registry.register('ApiError', ApiErrorSchema);

// Pagination Envelope Schema Generator
export function createPaginatedResponseSchema<T extends z.ZodTypeAny>(itemSchema: T) {
  return createApiResponseSchema(
    z.object({
      items: z.array(itemSchema),
      pagination: z.object({
        totalItems: z.number().openapi({ example: 100 }),
        totalPages: z.number().openapi({ example: 10 }),
        currentPage: z.number().openapi({ example: 1 }),
        limit: z.number().openapi({ example: 10 }),
        hasNextPage: z.boolean(),
        hasPrevPage: z.boolean(),
      }),
    })
  );
}

export type IApiErrorEnvelope = z.infer<typeof ApiErrorSchema>;
