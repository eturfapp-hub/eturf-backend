import { z } from 'zod';
import { registry } from './registry';
import { OwnerApplicationReviewSchema } from '../../schemas/admin.schema';

// ==========================================
// ADMIN - DASHBOARD
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/dashboard',
  summary: 'Platform-wide Executive Metrics',
  description: 'Returns total platform revenues, venue count, player registrations, and system health status.',
  tags: ['Admin - Dashboard'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    403: { $ref: '#/components/responses/403_Forbidden' },
  },
});

// ==========================================
// ADMIN - OWNER APPLICATIONS
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/owner-applications',
  summary: 'List Pending Owner Verification Applications',
  description: 'Fetches list of pending turf owner onboarding verification requests.',
  tags: ['Admin - Owner Applications'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    403: { $ref: '#/components/responses/403_Forbidden' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/owner-applications/{applicationId}',
  summary: 'Get Owner Verification Application Details',
  description: 'Returns trade license, NID photos, and business registration details for review.',
  tags: ['Admin - Owner Applications'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      applicationId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0ea' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/owner-applications/{applicationId}/approve',
  summary: 'Approve Owner Application',
  description:
    'Approves a turf owner application in one transaction: marks it approved, creates its (pending) venue and promotes the user to owner. 409 ALREADY_APPROVED if it was already approved.',
  tags: ['Admin - Owner Applications'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      applicationId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0ea' }),
    }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            adminNote: z.string().trim().max(500).optional().openapi({ example: 'Documents look fine.' }),
          }),
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/owner-applications/{applicationId}/reject',
  summary: 'Reject Owner Application',
  description:
    'Rejects an owner application and notifies the applicant with the note (3 to 500 characters, required). 409 ALREADY_APPROVED once approved.',
  tags: ['Admin - Owner Applications'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      applicationId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0ea' }),
    }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            adminNote: z.string().trim().min(3).max(500).openapi({ example: 'Invalid trade license document.' }),
          }),
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/owner-applications/{applicationId}/request-modifications',
  summary: 'Request Application Modification',
  description:
    'Asks the applicant to fix something (note of 3 to 500 characters, required). 409 ALREADY_APPROVED once approved.',
  tags: ['Admin - Owner Applications'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      applicationId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0ea' }),
    }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            adminNote: z.string().trim().min(3).max(500).openapi({ example: 'The NID photo is blurry, please upload it again.' }),
          }),
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

// ==========================================
// ADMIN - VENUE MODERATION
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/venues',
  summary: 'List All Platform Venues (Admin Oversight)',
  description: 'Fetches system-wide venues including pending approval and suspended venues.',
  tags: ['Admin - User & Venue Management'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/venues/{venueId}',
  summary: 'Get Venue Admin Details',
  description: 'Fetches complete owner metadata, grounds, bookings history, and reports.',
  tags: ['Admin - User & Venue Management'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/venues/{venueId}/approve',
  summary: 'Approve Venue Listing',
  description: 'Approves turf venue for public player search and slot booking.',
  tags: ['Admin - User & Venue Management'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/venues/{venueId}/suspend',
  summary: 'Suspend Venue Listing',
  description: 'Temporarily suspends venue listing from player discovery due to policy compliance.',
  tags: ['Admin - User & Venue Management'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/venues/{venueId}/reject',
  summary: 'Reject Venue Listing',
  description: 'Rejects venue registration application.',
  tags: ['Admin - User & Venue Management'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/admin/venues/{venueId}',
  summary: 'Delete Venue Listing',
  description: 'Permanently removes venue listing.',
  tags: ['Admin - User & Venue Management'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

// ==========================================
// ADMIN - USER MANAGEMENT
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/users',
  summary: 'List All Registered Users',
  description: 'Fetches system-wide users with filter by role (PLAYER, TURF_OWNER, SUPER_ADMIN).',
  tags: ['Admin - User & Venue Management'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/users',
  summary: 'Create User Account (Admin Provisioning)',
  description: 'Manually provisions a new user or administrator account.',
  tags: ['Admin - User & Venue Management'],
  security: [{ bearerAuth: [] }],
  responses: {
    201: { $ref: '#/components/responses/201_Created' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/users/{userId}',
  summary: 'Get User Account Details',
  description: 'Fetches user profile, active devices, and transaction history.',
  tags: ['Admin - User & Venue Management'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      userId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e1' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/users/{userId}/block',
  summary: 'Block / Ban User Account',
  description: 'Blocks user from accessing platform.',
  tags: ['Admin - User & Venue Management'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      userId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e1' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/users/{userId}/unblock',
  summary: 'Unblock / Restore User Account',
  description: 'Restores access for a previously blocked user account.',
  tags: ['Admin - User & Venue Management'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      userId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e1' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

// ==========================================
// ADMIN - BOOKINGS & DISPUTES
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/bookings',
  summary: 'List All Platform Bookings',
  description: 'Fetches platform-wide player bookings across all turf venues.',
  tags: ['Admin - Bookings & Reports'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/bookings/{bookingId}/complete',
  summary: 'Force Complete Booking',
  description: 'Manually marks booking as completed.',
  tags: ['Admin - Bookings & Reports'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      bookingId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e5' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/bookings/{bookingId}/cancel',
  summary: 'Force Cancel Booking',
  description: 'Administrative override to cancel booking.',
  tags: ['Admin - Bookings & Reports'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      bookingId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e5' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/bookings/{bookingId}/refund',
  summary: 'Process Administrative Refund',
  description: 'Initiates financial refund for disputed booking.',
  tags: ['Admin - Bookings & Reports'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      bookingId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e5' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

// ==========================================
// ADMIN - REPORTS & PRICING
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/reports/revenue',
  summary: 'Platform Revenue Analytics & Financial Overview',
  description: 'Returns gross booking value, platform commission, and net owner payouts.',
  tags: ['Admin - Bookings & Reports'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/reports/transactions',
  summary: 'Export Financial Transactions CSV',
  description: 'Exports itemized transaction log for accounting.',
  tags: ['Admin - Bookings & Reports'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/pricing-requests',
  summary: 'List Owner Pricing Adjustment Requests',
  description: 'Fetches pending rate change requests submitted by turf owners.',
  tags: ['Admin - Bookings & Reports'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/pricing-requests/{requestId}/approve',
  summary: 'Approve Owner Pricing Adjustment Request',
  description: 'Approves new rates for turf venue pitches.',
  tags: ['Admin - Bookings & Reports'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      requestId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0ef' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/pricing-requests/{requestId}/reject',
  summary: 'Reject Owner Pricing Adjustment Request',
  description: 'Rejects pricing adjustment request.',
  tags: ['Admin - Bookings & Reports'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      requestId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0ef' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

// ==========================================
// ADMIN - GLOBAL COUPONS
// ==========================================

const adminCouponSchema = z.object({
  code: z.string().openapi({ example: 'WELCOME100' }),
  title: z.string().openapi({ example: 'Welcome Discount' }),
  subtitle: z.string().optional().openapi({ example: 'Flat 100 BDT off on your first turf booking' }),
  discount: z.number().openapi({ example: 100 }),
  type: z.enum(['percentage', 'fixed']).openapi({ example: 'fixed' }),
  maxUses: z.number().int().min(0).optional().openapi({ example: 1000 }),
  expiresAt: z.string().datetime().optional(),
  isPublic: z.boolean().optional().openapi({ example: true }),
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/coupons',
  summary: 'List Global Coupons',
  description: 'Fetches all platform-wide (scope: global) coupons.',
  tags: ['Admin - Coupons'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
    403: { $ref: '#/components/responses/403_Forbidden' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/coupons',
  summary: 'Create Global Coupon',
  description: 'Creates a platform-wide coupon usable on any booking.',
  tags: ['Admin - Coupons'],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/json': { schema: adminCouponSchema },
      },
    },
  },
  responses: {
    201: { $ref: '#/components/responses/201_Created' },
    400: { $ref: '#/components/responses/400_BadRequest' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
    403: { $ref: '#/components/responses/403_Forbidden' },
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/admin/coupons/{couponId}',
  summary: 'Update Global Coupon',
  description: 'Edits a platform-wide coupon.',
  tags: ['Admin - Coupons'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      couponId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0f1' }),
    }),
    body: {
      content: {
        'application/json': { schema: adminCouponSchema.partial().extend({ isActive: z.boolean().optional() }) },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
    403: { $ref: '#/components/responses/403_Forbidden' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/admin/coupons/{couponId}',
  summary: 'Delete Global Coupon',
  description: 'Deletes an unused global coupon. Coupons with usedCount > 0 must be deactivated instead (409).',
  tags: ['Admin - Coupons'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      couponId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0f1' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
    403: { $ref: '#/components/responses/403_Forbidden' },
    404: { $ref: '#/components/responses/404_NotFound' },
    409: { $ref: '#/components/responses/409_Conflict' },
  },
});

// ==========================================
// ADMIN - REFUNDS
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/refunds',
  summary: 'List Refund Claims',
  description: 'List player refund claim applications with search and status queue filtering.',
  tags: ['Admin - Refunds'],
  security: [{ bearerAuth: [] }],
  request: {
    query: z.object({
      status: z.enum(['pending', 'approved', 'rejected']).optional(),
      search: z.string().optional(),
      page: z.string().optional(),
      limit: z.string().optional(),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
    403: { $ref: '#/components/responses/403_Forbidden' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/refunds/{refundId}',
  summary: 'Get Refund Claim Details',
  description: 'Get detail view of a refund claim including original booking metadata and evidence.',
  tags: ['Admin - Refunds'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      refundId: z.string().openapi({ example: '66a7b8c9d0e1f2a3b4c5d6e7' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/refunds/{refundId}/approve',
  summary: 'Approve Refund Claim',
  description: 'Approve player refund claim. Automatically marks payment status as refunded.',
  tags: ['Admin - Refunds'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      refundId: z.string().openapi({ example: '66a7b8c9d0e1f2a3b4c5d6e7' }),
    }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            adminNote: z.string().optional().openapi({ example: 'Verified venue power outage log. Full refund granted.' }),
          }),
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    404: { $ref: '#/components/responses/404_NotFound' },
    409: { $ref: '#/components/responses/409_Conflict' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/refunds/{refundId}/reject',
  summary: 'Reject Refund Claim',
  description: 'Reject a player refund claim with mandatory administrative justification.',
  tags: ['Admin - Refunds'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      refundId: z.string().openapi({ example: '66a7b8c9d0e1f2a3b4c5d6e7' }),
    }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            adminNote: z.string().openapi({ example: 'Player arrived 30 minutes after reserved match time.' }),
          }),
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    400: { $ref: '#/components/responses/400_BadRequest' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

// ==========================================
// ADMIN - OWNER PAYOUTS
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/payouts',
  summary: 'List Owner Payouts',
  description: 'List venue owner settlement calculations, net earnings, and platform commission breakdown.',
  tags: ['Admin - Owner Payouts'],
  security: [{ bearerAuth: [] }],
  request: {
    query: z.object({
      status: z.enum(['unpaid', 'queued', 'disbursed']).optional(),
      ownerId: z.string().optional(),
      page: z.string().optional(),
      limit: z.string().optional(),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
    403: { $ref: '#/components/responses/403_Forbidden' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/payouts/calculate',
  summary: 'Calculate Owner Payouts',
  description: 'Trigger automated platform-wide settlement generation for a targeted date window.',
  tags: ['Admin - Owner Payouts'],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            startDate: z.string().openapi({ example: '2026-07-01' }),
            endDate: z.string().openapi({ example: '2026-07-31' }),
          }),
        },
      },
    },
  },
  responses: {
    201: { $ref: '#/components/responses/201_Created' },
    400: { $ref: '#/components/responses/400_BadRequest' },
  },
});

// ==========================================
// ADMIN - DISBURSEMENTS
// ==========================================

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/disbursements/execute',
  summary: 'Batch Execute Disbursements',
  description: 'Batch disburse queued owner payout vouchers via connected MFS or Bank API integrations.',
  tags: ['Admin - Disbursements'],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            payoutIds: z.array(z.string()).openapi({ example: ['66a8c9d0e1f2a3b4c5d6e7f8'] }),
            disbursementGateway: z.enum(['bkash_merchant', 'nagad_b2c', 'beftn_bank']).openapi({ example: 'bkash_merchant' }),
            note: z.string().optional().openapi({ example: 'July 2026 Monthly Settlement' }),
          }),
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    400: { $ref: '#/components/responses/400_BadRequest' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/disbursements',
  summary: 'List Disbursements',
  description: 'Retrieve disbursement execution log vouchers and accounting transaction records.',
  tags: ['Admin - Disbursements'],
  security: [{ bearerAuth: [] }],
  request: {
    query: z.object({
      page: z.string().optional(),
      limit: z.string().optional(),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

// ==========================================
// ADMIN - ADS & BANNERS
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/ads',
  summary: 'List Banner Ads',
  description: 'List player mobile app hero banners and sponsored turf advertisement campaigns.',
  tags: ['Admin - Ads'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/ads',
  summary: 'Create Banner Ad',
  description: 'Create a new in-app advertisement banner campaign.',
  tags: ['Admin - Ads'],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            title: z.string().openapi({ example: 'Weekend Off-Peak Discount' }),
            imageUrl: z.string().openapi({ example: 'https://res.cloudinary.com/eturf/image/upload/v1234/weekend_banner.jpg' }),
            targetType: z.enum(['venue', 'external_link', 'pitch']).openapi({ example: 'external_link' }),
            targetUrl: z.string().optional().openapi({ example: 'https://eturf.com/promo/weekend' }),
            position: z.string().openapi({ example: 'home_hero' }),
            displayOrder: z.number().openapi({ example: 2 }),
            startDate: z.string().openapi({ example: '2026-08-10T00:00:00.000Z' }),
            endDate: z.string().openapi({ example: '2026-08-20T23:59:59.000Z' }),
            isActive: z.boolean().openapi({ example: true }),
          }),
        },
      },
    },
  },
  responses: {
    201: { $ref: '#/components/responses/201_Created' },
    400: { $ref: '#/components/responses/400_BadRequest' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/ads/{adId}',
  summary: 'Update Banner Ad',
  description: 'Update banner campaign metadata, position, dates, or active status.',
  tags: ['Admin - Ads'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      adId: z.string().openapi({ example: '66a9d0e1f2a3b4c5d6e7f8a9' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/admin/ads/{adId}',
  summary: 'Delete Banner Ad',
  description: 'Delete or archive an advertisement campaign.',
  tags: ['Admin - Ads'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      adId: z.string().openapi({ example: '66a9d0e1f2a3b4c5d6e7f8a9' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

// ==========================================
// ADMIN - NOTIFICATIONS
// ==========================================

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/notifications/broadcast',
  summary: 'Broadcast Push Notification',
  description: 'Send real-time targeted FCM push notifications to players, owners, or specific regional cities.',
  tags: ['Admin - Notifications'],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            title: z.string().openapi({ example: 'Flash Turf Offer!' }),
            body: z.string().openapi({ example: 'Get 20% flat discount on all Dhanmondi turfs tonight.' }),
            targetAudience: z.enum(['all', 'players', 'owners']).openapi({ example: 'players' }),
            city: z.string().optional().openapi({ example: 'Dhaka' }),
          }),
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    400: { $ref: '#/components/responses/400_BadRequest' },
  },
});

// ==========================================
// ADMIN - DISPUTES & TICKETS
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/disputes',
  summary: 'List Support Disputes',
  description: 'List player vs owner dispute tickets with filtering parameters.',
  tags: ['Admin - Disputes'],
  security: [{ bearerAuth: [] }],
  request: {
    query: z.object({
      status: z.enum(['open', 'in_review', 'resolved']).optional(),
      severity: z.string().optional(),
      search: z.string().optional(),
      page: z.string().optional(),
      limit: z.string().optional(),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/disputes/{disputeId}',
  summary: 'Get Dispute Thread Details',
  description: 'Fetch full dispute thread, messages, and evidence files.',
  tags: ['Admin - Disputes'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      disputeId: z.string().openapi({ example: '66ab0e1f2a3b4c5d6e7f8a9b' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/disputes/{disputeId}/resolve',
  summary: 'Resolve Dispute Ticket',
  description: 'Resolve dispute with mandatory decision action and justification note.',
  tags: ['Admin - Disputes'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      disputeId: z.string().openapi({ example: '66ab0e1f2a3b4c5d6e7f8a9b' }),
    }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            resolutionAction: z.enum(['refund_player', 'release_payout_to_owner', 'split_settlement']).openapi({ example: 'refund_player' }),
            resolutionNote: z.string().openapi({ example: 'Partial refund of 500 BDT issued to player due to early light failure.' }),
          }),
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    400: { $ref: '#/components/responses/400_BadRequest' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/admin/disputes/{disputeId}/messages',
  summary: 'Post Dispute Message',
  description: 'Send an official admin response into the dispute conversation.',
  tags: ['Admin - Disputes'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      disputeId: z.string().openapi({ example: '66ab0e1f2a3b4c5d6e7f8a9b' }),
    }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            message: z.string().openapi({ example: 'Admin has requested proof of lighting log from venue management.' }),
          }),
        },
      },
    },
  },
  responses: {
    201: { $ref: '#/components/responses/201_Created' },
    400: { $ref: '#/components/responses/400_BadRequest' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

// ==========================================
// ADMIN - SECURITY AUDIT LOGS
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/audit-logs',
  summary: 'Search Audit Logs',
  description: 'Searchable administrative security audit trail log.',
  tags: ['Admin - Security Audit Logs'],
  security: [{ bearerAuth: [] }],
  request: {
    query: z.object({
      action: z.string().optional(),
      actorId: z.string().optional(),
      dateFrom: z.string().optional(),
      dateTo: z.string().optional(),
      page: z.string().optional(),
      limit: z.string().optional(),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

// ==========================================
// ADMIN - SYSTEMS HEALTH TELEMETRY
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/systems-status',
  summary: 'Get Systems Health Status',
  description: 'Real-time infrastructure performance, database connectivity, and gateway telemetry status.',
  tags: ['Admin - Systems Health'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

// ==========================================
// ADMIN - REVIEW PHOTO MODERATION
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/review-reports',
  summary: 'List Reported Review Photos',
  description: 'The moderation queue: reports about review photos, oldest open first. Filter with ?status=open|actioned|dismissed (default open). Paged with ?page and ?limit (max 100).',
  tags: ['Admin - Review Moderation'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    403: { $ref: '#/components/responses/403_Forbidden' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/review-reports/{reportId}/resolve',
  summary: 'Resolve a Review Photo Report',
  description:
    'remove_photo takes the photo off the review, deletes the stored image, closes every open report about that photo and tells the author. dismiss closes only this report and keeps the photo. A report that is already handled answers 409 ALREADY_HANDLED.',
  tags: ['Admin - Review Moderation'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ reportId: z.string().openapi({ example: '66ab0e1f2a3b4c5d6e7f8a9b' }) }),
    body: { content: { 'application/json': { schema: z.object({ action: z.enum(['remove_photo', 'dismiss']) }) } } },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    404: { $ref: '#/components/responses/404_NotFound' },
    409: { $ref: '#/components/responses/409_Conflict' },
  },
});

// ==========================================
// ADMIN - POINTS REDEMPTION RULES
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/platform-config/points-redemption',
  summary: 'Read the Rules for Spending Points',
  description: 'Whether players can spend points on bookings, what a point is worth, and the most of a booking points may cover.',
  tags: ['Admin - Platform Settings'],
  security: [{ bearerAuth: [] }],
  responses: { 200: { $ref: '#/components/responses/200_OK' }, 403: { $ref: '#/components/responses/403_Forbidden' } },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/platform-config/points-redemption',
  summary: 'Set the Rules for Spending Points',
  description:
    'Turns spending on or off (off by default), sets the taka one point is worth (whole number 1 to 1000) and the percent cap per booking (0 to 100). The discount comes out of the platform commission, so it can never exceed it whatever is set here.',
  tags: ['Admin - Platform Settings'],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({ enabled: z.boolean(), takaPerPoint: z.number().int().min(1).max(1000), maxPercentPerBooking: z.number().min(0).max(100) }),
        },
      },
    },
  },
  responses: { 200: { $ref: '#/components/responses/200_OK' }, 400: { $ref: '#/components/responses/400_BadRequest' }, 403: { $ref: '#/components/responses/403_Forbidden' } },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/platform-config/payment-settings',
  summary: 'Read the Online Payment Settings',
  description: 'The bKash and Nagad numbers players pay into, the note shown beside them, and the hours an admin has to check a submitted payment.',
  tags: ['Admin - Platform Settings'],
  security: [{ bearerAuth: [] }],
  responses: { 200: { $ref: '#/components/responses/200_OK' },
403: { $ref: '#/components/responses/403_Forbidden' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/platform-config/payment-settings',
  summary: 'Set the Online Payment Settings',
  description: 'Sets the receiving numbers (Bangladesh mobile numbers; leave one empty to stop offering that method), a short instruction note (max 300 characters) and the review window in hours (1 to 168, default 24). With both numbers empty, players cannot book online.',
  tags: ['Admin - Platform Settings'],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({ bkashNumber: z.string().openapi({ example: '01712345678' }), nagadNumber: z.string().openapi({ example: '01812345678' }), instructions: z.string().optional(), reviewHours: z.number().int().min(1).max(168).optional() }),
        },
      },
    },
  },
  responses: { 200: { $ref: '#/components/responses/200_OK' },
400: { $ref: '#/components/responses/400_BadRequest' },
403: { $ref: '#/components/responses/403_Forbidden' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/admin/payment-reviews',
  summary: 'Payments Waiting to Be Checked',
  description: 'Bookings where the player submitted a transaction ID, oldest first. amountToVerify is what should have arrived in eTurf\'s account under that ID. The booking is released automatically when the review window passes.',
  tags: ['Admin - Payments'],
  security: [{ bearerAuth: [] }],
  responses: { 200: { $ref: '#/components/responses/200_OK' },
403: { $ref: '#/components/responses/403_Forbidden' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/admin/payment-reviews/{bookingId}/resolve',
  summary: 'Confirm or Reject a Submitted Payment',
  description: 'confirm: the money arrived, the booking becomes confirmed and the slot booked. reject: it did not; a reason is required, the player is told, and gets a short window to send a correct ID. 409 NOT_SUBMITTED when no payment is waiting on that booking.',
  tags: ['Admin - Payments'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ bookingId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e5' }) }),
    body: {
      content: {
        'application/json': {
          schema: z.object({ action: z.enum(['confirm', 'reject']), note: z.string().optional().openapi({ description: 'Required for reject (3 to 200 characters)' }) }),
        },
      },
    },
  },
  responses: { 200: { $ref: '#/components/responses/200_OK' },
400: { $ref: '#/components/responses/400_BadRequest' },
403: { $ref: '#/components/responses/403_Forbidden' },
404: { $ref: '#/components/responses/404_NotFound' },
409: { $ref: '#/components/responses/409_Conflict' },
  },
});
