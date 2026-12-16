import { z } from 'zod';
import { registry } from './registry';
import { GroundSchema } from '../../schemas/ground.schema';
import { OwnerOnboardingSchema } from '../../schemas/owner.schema';
import { ReviewSchema } from '../../schemas/review.schema';

// ==========================================
// OWNER - GROUNDS & VENUES
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/grounds',
  summary: 'List Owner Turf Venues & Grounds',
  description: 'Fetches all grounds and turf venues managed by the authenticated turf owner.',
  tags: ['Owner - Grounds'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
    403: { $ref: '#/components/responses/403_Forbidden' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/owner/grounds',
  summary: 'Create Turf Venue',
  description: 'Registers a new turf venue under owner profile.',
  tags: ['Owner - Grounds'],
  security: [{ bearerAuth: [] }],
  responses: {
    201: { $ref: '#/components/responses/201_Created' },
    400: { $ref: '#/components/responses/400_BadRequest' },
    403: { $ref: '#/components/responses/403_Forbidden' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/grounds/{venueId}',
  summary: 'Get Owner Venue Details',
  description: 'Fetches specific venue details including courts and pricing.',
  tags: ['Owner - Grounds'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/owner/grounds/{venueId}',
  summary: 'Update Owner Venue Information',
  description: 'Updates description, amenities, operating hours, and location.',
  tags: ['Owner - Grounds'],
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
  method: 'post',
  path: '/api/v1/owner/grounds/{venueId}/photos',
  summary: 'Upload Venue Photo Gallery',
  description: 'Uploads up to 6 gallery photos to Cloudinary.',
  tags: ['Owner - Grounds'],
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
  method: 'post',
  path: '/api/v1/owner/grounds/{venueId}/pitches',
  summary: 'Add Pitch / Court to Venue',
  description: 'Adds a new ground pitch to an owner venue.',
  tags: ['Owner - Grounds'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
    }),
    body: {
      content: {
        'application/x-www-form-urlencoded': {
          schema: GroundSchema.omit({ _id: true, createdAt: true, updatedAt: true }),
        },
        'application/json': {
          schema: GroundSchema.omit({ _id: true, createdAt: true, updatedAt: true }),
        },
      },
    },
  },
  responses: {
    201: { $ref: '#/components/responses/201_Created' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/owner/grounds/{venueId}/pitches/{pitchId}',
  summary: 'Update Pitch / Court Information',
  description: 'Updates pitch dimensions, turf type, or pricing.',
  tags: ['Owner - Grounds'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
      pitchId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e3' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/owner/grounds/{venueId}/pitches/{pitchId}',
  summary: 'Delete Pitch / Court',
  description: 'Deletes a pitch from venue.',
  tags: ['Owner - Grounds'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
      pitchId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e3' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/owner/grounds/{venueId}/pricing-requests',
  summary: 'Submit Pricing Change Request',
  description: 'Submits a request to admin to update turf peak/off-peak pricing rates.',
  tags: ['Owner - Grounds'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
    }),
  },
  responses: {
    201: { $ref: '#/components/responses/201_Created' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/grounds/pricing-requests/mine',
  summary: 'List Owner Pricing Change Requests',
  description: 'Fetches status of submitted pricing adjustment requests.',
  tags: ['Owner - Grounds'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

// ==========================================
// OWNER - SLOTS MANAGEMENT
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/slots',
  summary: 'List Owner Operating Slots',
  description: 'Fetches configured time slots across grounds for specified dates.',
  tags: ['Owner - Slots'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/owner/slots',
  summary: 'Create Single Time Slot',
  description: 'Creates an individual time slot for a ground pitch.',
  tags: ['Owner - Slots'],
  security: [{ bearerAuth: [] }],
  responses: {
    201: { $ref: '#/components/responses/201_Created' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/owner/slots/bulk',
  summary: 'Bulk Generate Time Slots',
  description: 'Auto-generates daily operating time slots based on opening hours.',
  tags: ['Owner - Slots'],
  security: [{ bearerAuth: [] }],
  responses: {
    201: { $ref: '#/components/responses/201_Created' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/owner/slots/{slotId}',
  summary: 'Update Slot Price or Status',
  description: 'Modifies pricing or locks slot for maintenance.',
  tags: ['Owner - Slots'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      slotId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e4' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/owner/slots/{slotId}',
  summary: 'Delete Operating Slot',
  description: 'Removes an unbooked operating slot.',
  tags: ['Owner - Slots'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      slotId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e4' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

// ==========================================
// OWNER - BOOKINGS
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/bookings',
  summary: 'List Incoming Player Bookings',
  description: 'Fetches incoming player bookings with filter by status and date.',
  tags: ['Owner - Bookings'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/owner/bookings/manual',
  summary: 'Create Manual / Walk-in Offline Booking',
  description: 'Registers cash walk-in player bookings directly into schedule.',
  tags: ['Owner - Bookings'],
  security: [{ bearerAuth: [] }],
  responses: {
    201: { $ref: '#/components/responses/201_Created' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/bookings/{bookingId}/receipt',
  summary: 'Generate Booking Printable Receipt',
  description: 'Returns printable booking invoice receipt for check-in.',
  tags: ['Owner - Bookings'],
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
  method: 'post',
  path: '/api/v1/owner/bookings/{bookingId}/notify',
  summary: 'Send Push Notification to Booked Player',
  description: 'Sends custom SMS/FCM reminder push message to booked player.',
  tags: ['Owner - Bookings'],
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
// OWNER - DASHBOARD & REPORTS
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/dashboard',
  summary: 'Owner Dashboard Metrics & Analytics',
  description: 'Returns real-time occupancy rates, total revenue, active bookings, and customer statistics.',
  tags: ['Owner - Dashboard & Analytics'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/dashboard/recent-bookings',
  summary: 'Get Recent Incoming Bookings',
  description: 'Returns latest 5 player bookings for dashboard timeline.',
  tags: ['Owner - Dashboard & Analytics'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/reports/summary',
  summary: 'Get Financial Reports Summary',
  description: 'Fetches monthly revenue, net payouts, and tax metrics.',
  tags: ['Owner - Dashboard & Analytics'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/reports/weekly',
  summary: 'Get Weekly Revenue Chart Data',
  description: 'Returns daily revenue breakdowns for weekly charts.',
  tags: ['Owner - Dashboard & Analytics'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/reports/top-grounds',
  summary: 'Get Most Popular Grounds Statistics',
  description: 'Returns occupancy rankings for venue pitches.',
  tags: ['Owner - Dashboard & Analytics'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/reports/transactions',
  summary: 'Get Detailed Transactions Log',
  description: 'Returns itemized list of all payment transactions.',
  tags: ['Owner - Dashboard & Analytics'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

// ==========================================
// OWNER - PAYOUTS & BANKING
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/payouts/methods',
  summary: 'List Configured Payout Accounts',
  description: 'Returns registered bank accounts and MFS mobile wallets.',
  tags: ['Owner - Payouts & Security'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/owner/payouts/bank',
  summary: 'Add Bank Account for Settlement Payouts',
  description: 'Registers a bank account for automated settlements.',
  tags: ['Owner - Payouts & Security'],
  security: [{ bearerAuth: [] }],
  responses: {
    201: { $ref: '#/components/responses/201_Created' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/owner/payouts/mfs',
  summary: 'Add MFS Wallet (bKash/Nagad Merchant)',
  description: 'Registers mobile banking gateway for payouts.',
  tags: ['Owner - Payouts & Security'],
  security: [{ bearerAuth: [] }],
  responses: {
    201: { $ref: '#/components/responses/201_Created' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/payouts/schedule',
  summary: 'Get Automated Payout Settlement Schedule',
  description: 'Returns upcoming payout dates and pending balance.',
  tags: ['Owner - Payouts & Security'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

// ==========================================
// OWNER - ONBOARDING
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/onboarding',
  summary: 'Get Owner Verification Application Status',
  description: 'Returns current status of trade license and NID verification application.',
  tags: ['Owner - Onboarding'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/owner/onboarding/identity',
  summary: 'Submit NID / Passport Document Photos',
  description: 'Uploads identity verification documents.',
  tags: ['Owner - Onboarding'],
  security: [{ bearerAuth: [] }],
  responses: {
    201: { $ref: '#/components/responses/201_Created' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/owner/onboarding/ground',
  summary: 'Submit Initial Turf Venue Info during Onboarding',
  description: 'Submits initial turf details for admin verification.',
  tags: ['Owner - Onboarding'],
  security: [{ bearerAuth: [] }],
  responses: {
    201: { $ref: '#/components/responses/201_Created' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/owner/onboarding/business',
  summary: 'Submit Business & Trade License Info',
  description: 'Updates trade license number and registered corporate entity name.',
  tags: ['Owner - Onboarding'],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/x-www-form-urlencoded': {
          schema: OwnerOnboardingSchema,
        },
        'application/json': {
          schema: OwnerOnboardingSchema,
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/owner/onboarding/tax-documents',
  summary: 'Upload TIN / VAT Tax Documents',
  description: 'Uploads tax documents for corporate compliance.',
  tags: ['Owner - Onboarding'],
  security: [{ bearerAuth: [] }],
  responses: {
    201: { $ref: '#/components/responses/201_Created' },
  },
});

// ==========================================
// OWNER - STAFF MANAGEMENT & DELEGATED PERMISSIONS
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/staff/permissions',
  summary: 'List System Permission Tokens for Staff Delegation',
  description: 'Returns available delegated permission tokens (manage_profile, manage_pitches, request_pricing, view_financials).',
  tags: ['Owner - Staff Management'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
    403: { $ref: '#/components/responses/403_Forbidden' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/staff',
  summary: 'List Hired Staff Members',
  description: 'Fetches all staff members hired by the calling turf owner.',
  tags: ['Owner - Staff Management'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
    403: { $ref: '#/components/responses/403_Forbidden' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/staff/permissions',
  summary: 'List Available Staff Permission Tokens',
  description: 'Returns the full dictionary of permission keys, human-readable labels, and operational scope descriptions.',
  tags: ['Owner - Staff Management'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/staff/venues/{venueId}',
  summary: 'List Venue Staff Assignments',
  description: 'Lists all active, invited, or suspended staff assignments for a specific venue.',
  tags: ['Owner - Staff Management'],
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
  method: 'post',
  path: '/api/v1/owner/staff/venues/{venueId}',
  summary: 'Invite / Assign Staff to Venue',
  description: 'Creates a venue-scoped StaffAssignment for a staff member with explicit permission tokens.',
  tags: ['Owner - Staff Management'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
    }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            email: z.string().email().openapi({ example: 'staff@example.com' }),
            name: z.string().min(2).openapi({ example: 'Arif Hossain' }),
            phone: z.string().optional().openapi({ example: '01712345678' }),
            permissions: z.array(z.enum(['manage_profile', 'manage_pitches', 'request_pricing', 'view_financials'])).optional().openapi({ example: ['manage_profile', 'manage_pitches'] }),
          }),
        },
      },
    },
  },
  responses: {
    201: { $ref: '#/components/responses/201_Created' },
    400: { $ref: '#/components/responses/400_BadRequest' },
    409: { $ref: '#/components/responses/409_Conflict' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/staff/venues/{venueId}/{staffId}',
  summary: 'Get Venue Staff Assignment Details',
  description: 'Fetches profile, venue assignment details, and active delegated permissions of a single staff member.',
  tags: ['Owner - Staff Management'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
      staffId: z.string().openapi({ example: '66a50c3585ec1996d1327960' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/owner/staff/venues/{venueId}/{staffId}/permissions',
  summary: 'Update Staff Delegated Permissions',
  description: 'Replaces active permission tokens for a staff member at this venue.',
  tags: ['Owner - Staff Management'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
      staffId: z.string().openapi({ example: '66a50c3585ec1996d1327960' }),
    }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            permissions: z.array(z.enum(['manage_profile', 'manage_pitches', 'request_pricing', 'view_financials'])).openapi({ example: ['manage_profile', 'view_financials'] }),
          }),
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/owner/staff/venues/{venueId}/{staffId}/status',
  summary: 'Update Staff Assignment Status',
  description: 'Activates or suspends a staff member assignment for a venue.',
  tags: ['Owner - Staff Management'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
      staffId: z.string().openapi({ example: '66a50c3585ec1996d1327960' }),
    }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            status: z.enum(['active', 'suspended']).openapi({ example: 'active' }),
          }),
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/owner/staff/venues/{venueId}/{staffId}',
  summary: 'Revoke Staff Venue Assignment',
  description: 'Revokes staff assignment for this venue. If no other active assignments remain, demotes user account back to player role.',
  tags: ['Owner - Staff Management'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
      staffId: z.string().openapi({ example: '66a50c3585ec1996d1327960' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});


// ==========================================
// OWNER - REVIEWS
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/reviews/{venueId}',
  summary: 'List Venue Reviews',
  description: 'Fetches paginated player reviews for a venue owned/managed by the authenticated user.',
  tags: ['Owner - Reviews'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
    }),
    query: z.object({
      page: z.string().optional().openapi({ example: '1' }),
      limit: z.string().optional().openapi({ example: '10' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
    403: { $ref: '#/components/responses/403_Forbidden' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/owner/reviews/{venueId}/{reviewId}/respond',
  summary: 'Respond to a Player Review',
  description: 'Adds or updates the owner/staff reply to a player review on this venue.',
  tags: ['Owner - Reviews'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
      reviewId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e6' }),
    }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            comment: z.string().min(1).max(1000).openapi({ example: 'Thank you for the feedback! We have fixed the lighting issue.' }),
          }),
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    400: { $ref: '#/components/responses/400_BadRequest' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
    403: { $ref: '#/components/responses/403_Forbidden' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

// ==========================================
// OWNER - COUPONS & PROMOTIONS
// ==========================================

const ownerCouponCreateSchema = z.discriminatedUnion('scope', [
  z.object({
    scope: z.literal('owner'),
    code: z.string().openapi({ example: 'MYTURF10' }),
    title: z.string().openapi({ example: '10% Off All My Grounds' }),
    subtitle: z.string().optional().openapi({ example: 'Valid across every venue I own' }),
    discount: z.number().openapi({ example: 10 }),
    type: z.enum(['percentage', 'fixed']).openapi({ example: 'percentage' }),
    maxUses: z.number().int().min(0).optional().openapi({ example: 100 }),
    expiresAt: z.string().datetime().optional(),
    isPublic: z.boolean().optional().openapi({ example: true }),
  }),
  z.object({
    scope: z.literal('venue'),
    venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
    code: z.string().openapi({ example: 'GROUND50' }),
    title: z.string().openapi({ example: '50 BDT Off This Ground' }),
    subtitle: z.string().optional(),
    discount: z.number().openapi({ example: 50 }),
    type: z.enum(['percentage', 'fixed']).openapi({ example: 'fixed' }),
    maxUses: z.number().int().min(0).optional(),
    expiresAt: z.string().datetime().optional(),
    isPublic: z.boolean().optional(),
  }),
  z.object({
    scope: z.literal('slot'),
    venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
    slotId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e4' }),
    code: z.string().openapi({ example: 'SLOTDEAL' }),
    title: z.string().openapi({ example: 'Off-Peak Slot Special' }),
    subtitle: z.string().optional(),
    discount: z.number().openapi({ example: 20 }),
    type: z.enum(['percentage', 'fixed']).openapi({ example: 'percentage' }),
    maxUses: z.number().int().min(0).optional(),
    expiresAt: z.string().datetime().optional(),
    isPublic: z.boolean().optional(),
  }),
]);

registry.registerPath({
  method: 'get',
  path: '/api/v1/owner/coupons',
  summary: 'List Owner/Venue/Slot Coupons',
  description:
    'Lists coupons the caller manages. Owner only (staff get 403). Lists all owner-wide coupons of the signed-in owner; pass venueId to also include coupons scoped to that venue/its slots.',
  tags: ['Owner - Coupons'],
  security: [{ bearerAuth: [] }],
  request: {
    query: z.object({
      venueId: z.string().optional().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    400: { $ref: '#/components/responses/400_BadRequest' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
    403: { $ref: '#/components/responses/403_Forbidden' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/owner/coupons',
  summary: 'Create Owner/Venue/Slot Coupon',
  description:
    "Creates a coupon scoped to 'owner' (all of the caller's venues), 'venue', or 'slot'. Owner only (staff get 403). Venue and slot scopes require ownership of that venue.",
  tags: ['Owner - Coupons'],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/json': { schema: ownerCouponCreateSchema },
      },
    },
  },
  responses: {
    201: { $ref: '#/components/responses/201_Created' },
    400: { $ref: '#/components/responses/400_BadRequest' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
    403: { $ref: '#/components/responses/403_Forbidden' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/v1/owner/coupons/{couponId}',
  summary: 'Update Owner/Venue/Slot Coupon',
  description: 'Edits title, discount, usage limit, expiry, visibility, or active status of a coupon the caller manages.',
  tags: ['Owner - Coupons'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      couponId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0f1' }),
    }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            title: z.string().optional(),
            subtitle: z.string().optional(),
            discount: z.number().optional(),
            type: z.enum(['percentage', 'fixed']).optional(),
            maxUses: z.number().int().min(0).optional(),
            expiresAt: z.string().datetime().nullable().optional(),
            isPublic: z.boolean().optional(),
            isActive: z.boolean().optional(),
          }),
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    400: { $ref: '#/components/responses/400_BadRequest' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
    403: { $ref: '#/components/responses/403_Forbidden' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/owner/coupons/{couponId}',
  summary: 'Delete Owner/Venue/Slot Coupon',
  description: 'Deletes an unused coupon. Coupons with usedCount > 0 must be deactivated instead (409).',
  tags: ['Owner - Coupons'],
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

registry.registerPath({
  method: 'post',
  path: '/api/v1/owner/bookings/{bookingId}/check-in',
  summary: 'Check In a Booking',
  description:
    'Marks that the players have arrived. Owners, and staff assigned to the venue. Only a confirmed booking dated today (Dhaka time) can be checked in, once: 409 NOT_CONFIRMED, NOT_TODAY or ALREADY_CHECKED_IN otherwise. Status and money do not change. Staff without view_financials get the booking without its money split.',
  tags: ['Owner - Bookings'],
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ bookingId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0ee' }) }) },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    400: { $ref: '#/components/responses/400_BadRequest' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
    403: { $ref: '#/components/responses/403_Forbidden' },
    404: { $ref: '#/components/responses/404_NotFound' },
    409: { $ref: '#/components/responses/409_Conflict' },
  },
});
