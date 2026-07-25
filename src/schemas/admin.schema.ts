import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const OwnerApplicationReviewSchema = z.object({
  applicationId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0ea' }),
  status: z.enum(['APPROVED', 'REJECTED']).openapi({ example: 'APPROVED' }),
  rejectionReason: z.string().optional().openapi({ example: 'Invalid trade license document provided.' }),
});

export const OwnerApplicationReviewComponent = registry.register('OwnerApplicationReview', OwnerApplicationReviewSchema);
export type IOwnerApplicationReviewDto = z.infer<typeof OwnerApplicationReviewSchema>;
