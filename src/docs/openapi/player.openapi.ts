import { z } from 'zod';
import { registry } from './registry';
import { SearchQuerySchema } from '../../schemas/search.schema';

// ==========================================
// PLAYER - VENUES
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/venues',
  summary: 'Search & List Turf Venues',
  description: 'Search turf venues by location, amenity filters, date availability, and price range.',
  tags: ['Player - Venues'],
  request: { query: SearchQuerySchema },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    400: { $ref: '#/components/responses/400_BadRequest' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/venues/{venueId}',
  summary: 'Get Venue Details by ID',
  description: 'Fetches comprehensive details for a specific venue, including grounds, pricing, amenities, and location.',
  tags: ['Player - Venues'],
  request: {
    params: z.object({
      venueId: z.string().openapi({ description: 'MongoDB ObjectId of target venue', example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/venues/{venueId}/slots',
  summary: 'Get Venue Available Slots',
  description: 'Retrieves operating slots for all grounds under the venue for a given date.',
  tags: ['Player - Venues'],
  request: {
    params: z.object({
      venueId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
    }),
    query: z.object({
      date: z.string().optional().openapi({ example: '2026-08-01' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/venues/{venueId}/reviews',
  summary: 'Get Venue Ratings & Reviews',
  description: 'Retrieves player feedback, ratings, and comments for a turf venue.',
  tags: ['Player - Venues'],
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
// PLAYER - BOOKINGS
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/bookings',
  summary: 'List Player Bookings History',
  description: 'Retrieves booking history for the logged-in player.',
  tags: ['Player - Bookings'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/bookings',
  summary: 'Create & Reserve Slot Booking',
  description:
    'Holds a slot for the player and creates the booking, unpaid. Players pay online by bKash or Nagad (cash is only for walk-ins an owner enters; card waits for a payment gateway). 409 PAYMENT_NOT_CONFIGURED when that method has no receiving number set up. The response carries depositAmount (to pay online now) and balanceDue (cash at the ground): a venue set to "half" takes about half online, never less than eTurf\'s commission. After paying, send the transaction ID to POST /bookings/{bookingId}/pay.',
  tags: ['Player - Bookings'],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            slotId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e4' }),
            paymentMethod: z.enum(['bkash', 'nagad']).openapi({ example: 'bkash' }),
            couponCode: z.string().optional().openapi({ example: 'WELCOME100' }),
            usePoints: z.boolean().optional().openapi({ description: 'Spend as many points as the rules allow (409 POINTS_DISABLED when spending is off). The platform pays for the discount; the owner is paid the same.' }),
          }),
        },
      },
    },
  },
  responses: {
    201: { $ref: '#/components/responses/201_Created' },
    400: { $ref: '#/components/responses/400_BadRequest' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
    409: { $ref: '#/components/responses/409_Conflict' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/bookings/{bookingId}',
  summary: 'Get Booking Receipt & Status',
  description: 'Fetches detailed receipt and QR code for a specific booking.',
  tags: ['Player - Bookings'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      bookingId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e5' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/bookings/{bookingId}/pay',
  summary: 'Submit the Online Payment',
  description:
    'The player has sent the deposit by bKash or Nagad and gives the transaction ID. This does NOT confirm the booking: the payment is marked "submitted" and an admin checks the ID against the money received (see /admin/payment-reviews). The slot stays held for the review window. 409 TRX_ID_USED when that ID already backs another booking; 409 ALREADY_SUBMITTED when another ID is already waiting; 409 PAYMENT_EXPIRED when the payment window has closed. Sending the same ID twice is accepted.',
  tags: ['Player - Bookings'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      bookingId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e5' }),
    }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            trxId: z.string().openapi({ example: '8N7A6D5EE7', description: '6 to 20 letters and digits, from the bKash or Nagad confirmation message' }),
          }),
        },
      },
    },
  },
  responses: {
200: { $ref: '#/components/responses/200_OK' },
    400: { $ref: '#/components/responses/400_BadRequest' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
    404: { $ref: '#/components/responses/404_NotFound' },
    409: { $ref: '#/components/responses/409_Conflict' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/bookings/{bookingId}/cancel',
  summary: 'Cancel Player Booking',
  description: 'Cancels an upcoming booking and releases locked slots according to cancellation policy.',
  tags: ['Player - Bookings'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      bookingId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e5' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/bookings/validate-coupon',
  summary: 'Validate a Coupon Code Against a Slot',
  description:
    'Checks a coupon code against a specific slot before checkout and returns the discount preview. Accepts global, owner-wide, venue-scoped, and slot-scoped coupons.',
  tags: ['Player - Bookings'],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            slotId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e4' }),
            code: z.string().openapi({ example: 'WELCOME100' }),
          }),
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    400: { $ref: '#/components/responses/400_BadRequest' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

// ==========================================
// PLAYER - PROFILE & SECURITY
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/profile',
  summary: 'Get Authenticated Player Profile',
  description: 'Fetches user details and match statistics for authenticated profile.',
  tags: ['Player - Profile'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/profile',
  summary: 'Update Profile Details',
  description: 'Updates full name and general player preferences.',
  tags: ['Player - Profile'],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/x-www-form-urlencoded': {
          schema: z.object({
            fullName: z.string().optional().openapi({ example: 'Tanvir Ahmed' }),
          }),
        },
        'application/json': {
          schema: z.object({
            fullName: z.string().optional().openapi({ example: 'Tanvir Ahmed' }),
          }),
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/profile/avatar',
  summary: 'Upload Profile Avatar Image',
  description: 'Uploads avatar image to Cloudinary and updates user profile.',
  tags: ['Player - Profile'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/profile/phone/request-otp',
  summary: 'Request Phone Update OTP',
  description: 'Sends SMS code to verify new phone number change.',
  tags: ['Player - Profile'],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/x-www-form-urlencoded': {
          schema: z.object({
            phoneNumber: z.string().openapi({ example: '+8801712345678' }),
          }),
        },
        'application/json': {
          schema: z.object({
            phoneNumber: z.string().openapi({ example: '+8801712345678' }),
          }),
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/profile/phone/confirm',
  summary: 'Confirm Phone Update',
  description: 'Verifies SMS OTP and binds new phone number to account.',
  tags: ['Player - Profile'],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/x-www-form-urlencoded': {
          schema: z.object({
            phoneNumber: z.string().openapi({ example: '+8801712345678' }),
            otp: z.string().length(6).openapi({ example: '584920' }),
          }),
        },
        'application/json': {
          schema: z.object({
            phoneNumber: z.string().openapi({ example: '+8801712345678' }),
            otp: z.string().length(6).openapi({ example: '584920' }),
          }),
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/profile/security',
  summary: 'Get Security Settings',
  description: 'Returns 2FA status, biometric status, and active devices count.',
  tags: ['Player - Profile'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/profile/security/2fa',
  summary: 'Toggle Two-Factor Authentication',
  description: 'Enables or disables 2FA security prompt upon login.',
  tags: ['Player - Profile'],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        'application/x-www-form-urlencoded': {
          schema: z.object({ enabled: z.boolean().openapi({ example: true }) }),
        },
        'application/json': {
          schema: z.object({ enabled: z.boolean().openapi({ example: true }) }),
        },
      },
    },
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/profile/security/devices',
  summary: 'List Active Login Sessions / Devices',
  description: 'Retrieves all active mobile and web login sessions.',
  tags: ['Player - Profile'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/profile/security/devices/{deviceId}',
  summary: 'Revoke Device Session',
  description: 'Logs out and revokes access for a specific device session.',
  tags: ['Player - Profile'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      deviceId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0eb' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/profile/security/devices/revoke-all',
  summary: 'Revoke All Active Sessions',
  description: 'Logs out all active sessions except current device.',
  tags: ['Player - Profile'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/profile/notifications',
  summary: 'Get User Notifications',
  description: 'Fetches in-app notifications for bookings, match invites, and system updates.',
  tags: ['Player - Profile'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/profile/notifications/read',
  summary: 'Mark Notifications as Read',
  description: 'Marks all or selected notifications as read.',
  tags: ['Player - Profile'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/profile/points-redemption',
  summary: 'Preview Spending Points on a Booking',
  description:
    'For a booking price (after any coupon), shows whether spending points is on, how many points the player holds, how many would be used and what it saves. It uses the same calculation as the booking, so the number shown is the number charged; the booking re-checks everything.',
  tags: ['Player - Profile'],
  security: [{ bearerAuth: [] }],
  request: { query: z.object({ price: z.string().openapi({ example: '1000', description: 'Price in whole taka' }) }) },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    400: { $ref: '#/components/responses/400_BadRequest' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/profile/milestones',
  summary: 'Get Player Achievement Milestones',
  description: 'Fetches badges, matches played, and player stats.',
  tags: ['Player - Profile'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/profile/referral',
  summary: 'Get Player Referral Code & Rewards',
  description: 'Returns referral code and earned wallet credits.',
  tags: ['Player - Profile'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/profile/favorites',
  summary: 'Get Favorite Venues',
  description: 'Returns list of player bookmarked turf venues.',
  tags: ['Player - Profile'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/profile/favorites/{venueId}',
  summary: 'Add Venue to Favorites',
  description: 'Bookmarks a turf venue to favorites.',
  tags: ['Player - Profile'],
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
  path: '/api/v1/profile/favorites/{venueId}',
  summary: 'Remove Venue from Favorites',
  description: 'Removes venue from saved favorites list.',
  tags: ['Player - Profile'],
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
  method: 'get',
  path: '/api/v1/profile/offers',
  summary: 'Get Promotional Offers & Discounts',
  description:
    'Returns publicly listed active promo codes. Always includes global offers; pass venueId to also include that venue\'s owner-wide, venue-scoped, and slot-scoped public coupons.',
  tags: ['Player - Profile'],
  security: [{ bearerAuth: [] }],
  request: {
    query: z.object({
      venueId: z.string().optional().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0e2' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

// ==========================================
// PLAYER - FRIENDS & SOCIAL
// ==========================================

registry.registerPath({
  method: 'get',
  path: '/api/v1/friends',
  summary: 'List Player Friends',
  description: 'Returns list of connected player friends.',
  tags: ['Player - Friends'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/friends/requests',
  summary: 'List Pending Friend Requests',
  description: 'Returns incoming and outgoing pending friend requests.',
  tags: ['Player - Friends'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/friends/lookup',
  summary: 'Find a Player by Referral Code',
  description:
    'Finds an active player by their referral code (PITCH-XXXX-XX) so you can send them a friend request. Returns only name, photo and city, plus your relationship with them (none, friends, request_sent, request_received). A code that does not exist, a player who blocked you, one you blocked and an inactive account all answer 404. Your own code answers 400. Limited to 30 lookups per 15 minutes.',
  tags: ['Player - Friends'],
  security: [{ bearerAuth: [] }],
  request: {
    query: z.object({
      code: z.string().openapi({ example: 'PITCH-AB3D-7K' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/friends/request/{userId}',
  summary: 'Send Friend Request',
  description: 'Sends a match connection request to another active player. A blocked pair answers 404 like an unknown user. Limited to 30 requests per hour.',
  tags: ['Player - Friends'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      userId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0ec' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/friends/{friendshipId}/accept',
  summary: 'Accept Friend Request',
  description: 'Accepts an incoming friend request.',
  tags: ['Player - Friends'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      friendshipId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0ed' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/v1/friends/{friendshipId}/decline',
  summary: 'Decline Friend Request',
  description: 'Declines an incoming friend request.',
  tags: ['Player - Friends'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      friendshipId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0ed' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/v1/friends/{friendshipId}',
  summary: 'Remove Friend',
  description: 'Removes a connected friend.',
  tags: ['Player - Friends'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({
      friendshipId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0ed' }),
    }),
  },
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
  },
});

// ==========================================
// PLAYER - REVIEWS
// ==========================================

registry.registerPath({
  method: 'post',
  path: '/api/v1/reviews',
  summary: 'Submit Venue Review',
  description:
    'Reviews a completed booking of yours (one review per booking). Send JSON, or multipart/form-data when attaching photos: up to 3 images (JPEG, PNG, WEBP or HEIC, 10 MB each, checked by content). The five ratings are whole stars 1 to 5; the comment is at most 1000 characters. The review shows your name and profile photo. Limited to 20 per hour.',
  tags: ['Player - Reviews'],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      content: {
        'multipart/form-data': {
          schema: z.object({
            bookingId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0ee' }),
            authenticityRating: z.number().int().min(1).max(5),
            visibilityRating: z.number().int().min(1).max(5),
            hygieneRating: z.number().int().min(1).max(5),
            facilityRating: z.number().int().min(1).max(5),
            serviceRating: z.number().int().min(1).max(5),
            comment: z.string().max(1000).optional(),
            photos: z.array(z.string().openapi({ type: 'string', format: 'binary' })).max(3).optional(),
          }),
        },
        'application/json': {
          schema: z.object({
            bookingId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0ee' }),
            authenticityRating: z.number().int().min(1).max(5),
            visibilityRating: z.number().int().min(1).max(5),
            hygieneRating: z.number().int().min(1).max(5),
            facilityRating: z.number().int().min(1).max(5),
            serviceRating: z.number().int().min(1).max(5),
            comment: z.string().max(1000).optional(),
          }),
        },
      },
    },
  },
  responses: {
    201: { $ref: '#/components/responses/201_Created' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/v1/reviews/{reviewId}/photos/report',
  summary: 'Report a Review Photo',
  description:
    'Flags one photo on someone else\'s review for an admin to look at (inappropriate, not this venue, personal information, spam, other). The photo must be on that review, you cannot report your own review, and each photo can be reported once per person (409 ALREADY_REPORTED). Limited to 15 per hour.',
  tags: ['Player - Reviews'],
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ reviewId: z.string().openapi({ example: '66a1b2c3d4e5f6a7b8c9d0ee' }) }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            photoUrl: z.string().openapi({ example: 'https://res.cloudinary.com/demo/image/upload/v1/eturf/reviews/abc.jpg' }),
            reason: z.enum(['inappropriate', 'not_this_venue', 'personal_info', 'spam', 'other']),
            note: z.string().max(300).optional(),
          }),
        },
      },
    },
  },
  responses: {
    201: { $ref: '#/components/responses/201_Created' },
    400: { $ref: '#/components/responses/400_BadRequest' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
    404: { $ref: '#/components/responses/404_NotFound' },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/ads',
  summary: 'List Live Ads',
  description:
    'The ads the app may show now: active, inside their dates, for one placement (?position=, default home_hero), in the admin\'s order, at most 10. Public. Only title, image, target and https link are returned; an ad whose link or target is unusable is left out.',
  tags: ['Public - Ads'],
  request: { query: z.object({ position: z.string().optional().openapi({ example: 'home_hero' }) }) },
  responses: { 200: { $ref: '#/components/responses/200_OK' } },
});

registry.registerPath({
  method: 'get',
  path: '/api/v1/bookings/payment-instructions',
  summary: 'Where to Send the Online Payment',
  description: 'The bKash / Nagad numbers players send their deposit to, the note to show beside them, and how long a submitted payment may wait for checking. Only methods with a number set up are listed; an empty list means online booking is switched off.',
  tags: ['Player - Bookings'],
  security: [{ bearerAuth: [] }],
  responses: {
    200: { $ref: '#/components/responses/200_OK' },
    401: { $ref: '#/components/responses/401_Unauthorized' },
  },
});
