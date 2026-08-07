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
  description: 'Approves turf owner application and grants TURF_OWNER platform role.',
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
  path: '/api/v1/admin/owner-applications/{applicationId}/reject',
  summary: 'Reject Owner Application',
  description: 'Rejects turf owner partner application with reason notification.',
  tags: ['Admin - Owner Applications'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      applicationId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0ea' }),
    }),
    body: {
      content: {
        'application/x-www-form-urlencoded': {
          schema: z.object({
            rejectionReason: z.string().openapi({ example: 'Invalid trade license document.' }),
          }),
        },
        'application/json': {
          schema: z.object({
            rejectionReason: z.string().openapi({ example: 'Invalid trade license document.' }),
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
  description: 'Requests applicant to re-upload blurred or invalid documents.',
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
