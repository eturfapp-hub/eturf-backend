import { z } from 'zod';
import { registry } from '../docs/openapi/registry';

export const OwnerApplicationReviewSchema = z.object({
  applicationId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0ea' }),
  status: z.enum(['APPROVED', 'REJECTED']).openapi({ example: 'APPROVED' }),
  rejectionReason: z.string().optional().openapi({ example: 'Invalid trade license document provided.' }),
});

export const OwnerApplicationReviewComponent = registry.register('OwnerApplicationReview', OwnerApplicationReviewSchema);
export type IOwnerApplicationReviewDto = z.infer<typeof OwnerApplicationReviewSchema>;

// Refund Action Schemas
export const ApproveRefundSchema = z.object({
  adminNote: z.string().optional().openapi({ example: 'Verified venue power outage log. Full refund granted.' }),
});

export const RejectRefundSchema = z.object({
  adminNote: z.string({ error: (issue) => (issue.input === undefined ? 'adminNote is required when rejecting a refund' : undefined) }).min(1, 'adminNote is required when rejecting a refund').openapi({ example: 'Player arrived 30 minutes after reserved match time.' }),
});

// Payout Calculation Schema
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
export const CalculatePayoutSchema = z
  .object({
    startDate: isoDate.openapi({ example: '2026-07-01' }),
    endDate: isoDate.openapi({ example: '2026-07-31' }),
  })
  .refine((v) => v.startDate <= v.endDate, { message: 'startDate must not be after endDate' });

// Disbursement Schema
export const ExecuteDisbursementSchema = z
  .object({
    payments: z
      .array(
        z.object({
          payoutId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid payout id').openapi({ example: '66a8c9d0e1f2a3b4c5d6e7f8' }),
          // The real reference from the transfer you made outside the platform.
          transactionRef: z.string().trim().min(4).max(64).openapi({ example: 'BKASH-9A7X21Q' }),
        })
      )
      .min(1, 'payments cannot be empty')
      .max(200),
    disbursementGateway: z.enum(['manual', 'bkash_merchant', 'nagad_b2c', 'beftn_bank']).default('manual').openapi({ example: 'manual' }),
    note: z.string().max(500).optional().openapi({ example: 'July 2026 Monthly Settlement' }),
  })
  .refine((v) => new Set(v.payments.map((p) => p.payoutId)).size === v.payments.length, { message: 'Duplicate payoutId in request' })
  .refine((v) => new Set(v.payments.map((p) => p.transactionRef)).size === v.payments.length, { message: 'Duplicate transactionRef in request' });

// Ad Campaign Schemas
export const CreateAdSchema = z.object({
  title: z.string().min(2).openapi({ example: 'Monsoon Football Carnival 2026' }),
  imageUrl: z.string().url().refine((u) => u.startsWith('https://'), 'must be an https link').openapi({ example: 'https://res.cloudinary.com/eturf/image/upload/v1234/carnival_banner.jpg' }),
  targetType: z.enum(['venue', 'external_link', 'pitch']).openapi({ example: 'venue' }),
  targetId: z.string().regex(/^[a-f0-9]{24}$/i, 'must be a venue id').optional().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0eb' }),
  targetUrl: z.string().url().refine((u) => u.startsWith('https://'), 'must be an https link').optional().openapi({ example: 'https://eturf.com/promo/weekend' }),
  position: z.string().default('home_hero').openapi({ example: 'home_hero' }),
  displayOrder: z.number().default(1).openapi({ example: 1 }),
  startDate: z.string().openapi({ example: '2026-08-01T00:00:00.000Z' }),
  endDate: z.string().openapi({ example: '2026-08-31T23:59:59.000Z' }),
  isActive: z.boolean().default(true).openapi({ example: true }),
});

export const UpdateAdSchema = CreateAdSchema.partial();

// Broadcast Notification Schema
export const BroadcastNotificationSchema = z.object({
  title: z.string().min(2, 'title must be at least 2 characters').openapi({ example: 'Flash Turf Offer!' }),
  body: z.string().min(5, 'body must be at least 5 characters').openapi({ example: 'Get 20% flat discount on all Dhanmondi turfs tonight.' }),
  targetAudience: z.enum(['all', 'players', 'owners']).openapi({ example: 'players' }),
  city: z.string().optional().openapi({ example: 'Dhaka' }),
});

// Dispute Schemas
export const ResolveDisputeSchema = z.object({
  resolutionAction: z.enum(['refund_player', 'release_payout_to_owner', 'split_settlement']).openapi({ example: 'refund_player' }),
  resolutionNote: z.string().min(1, 'resolutionNote is required').openapi({ example: 'Partial refund of 500 BDT issued to player due to early light failure.' }),
});

export const PostDisputeMessageSchema = z.object({
  message: z.string().min(1, 'message is required').openapi({ example: 'Admin has requested proof of lighting log from venue management.' }),
});
