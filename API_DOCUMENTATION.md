# eTurf API Documentation

> **Reviewed 2026-12-16 (ET-079).** The exact, complete list of endpoints with their request fields is now generated from the code: see [`docs/API_REFERENCE.md`](docs/API_REFERENCE.md) (and `openapi.json`), which a test keeps in step with the real routes. Authentication is described in [`docs/authentication.md`](docs/authentication.md). This hand-written file keeps the background (envelope, errors, realtime events, jobs) and examples. Where it disagrees with the generated reference, the reference is right. Known stale part: the per-endpoint sections below were written before 2026-12 and omit many routes and newer rules.

Complete reference for every HTTP endpoint exposed by the eTurf backend (see the note above). This
document describes request/response contracts only — there is no "try it"
button here; use the companion Postman collection
(`PitchPerfect-API.postman_collection.json`) or a REST client to actually call
the API.

## Table of Contents

- [Overview](#overview)
- [Authentication](#authentication)
- [Response Envelope](#response-envelope)
- [Error Handling](#error-handling)
- [File Uploads](#file-uploads)
- [Realtime Events (Socket.IO)](#realtime-events-socketio)
- [Background Jobs](#background-jobs)
- [Auth](#auth-apiv1auth)
- [Player · Venues](#player--venues-apiv1venues)
- [Player · Bookings](#player--bookings-apiv1bookings)
- [Player · Profile](#player--profile-apiv1profile)
- [Player · Friends](#player--friends-apiv1friends)
- [Player · Reviews](#player--reviews-apiv1reviews)
- [Owner · Grounds](#owner--grounds-apiv1ownergrounds)
- [Owner · Slots](#owner--slots-apiv1ownerslots)
- [Owner · Bookings](#owner--bookings-apiv1ownerbookings)
- [Owner · Dashboard](#owner--dashboard-apiv1ownerdashboard)
- [Owner · Reports](#owner--reports-apiv1ownerreports)
- [Owner · Payouts](#owner--payouts-apiv1ownerpayouts)
- [Owner · Security](#owner--security-apiv1ownersecurity)
- [Owner · Onboarding](#owner--onboarding-apiv1owneronboarding)
- [Owner · Staff Management](#owner--staff-management-apiv1ownerstaff)
- [Owner · Reviews](#owner--reviews-apiv1ownerreviews)
- [Owner · Coupons](#owner--coupons-apiv1ownercoupons)
- [Admin · Dashboard](#admin--dashboard-apiv1admindashboard)
- [Admin · Owner Applications](#admin--owner-applications-apiv1adminowner-applications)
- [Admin · Pricing Requests](#admin--pricing-requests-apiv1adminpricing-requests)
- [Admin · Coupons](#admin--coupons-apiv1admincoupons)
- [Admin · Venues](#admin--venues-apiv1adminvenues)
- [Admin · Bookings](#admin--bookings-apiv1adminbookings)
- [Admin · Users](#admin--users-apiv1adminusers)
- [Admin · Reports & Revenue](#admin--reports--revenue-apiv1adminreports)
- [Admin · Refunds](#admin--refunds-apiv1adminrefunds)
- [Admin · Owner Payouts](#admin--owner-payouts-apiv1adminpayouts)
- [Admin · Disbursements](#admin--disbursements-apiv1admindisbursements)
- [Admin · Banner Ads](#admin--banner-ads-apiv1adminads)
- [Admin · Broadcast Notifications](#admin--broadcast-notifications-apiv1adminnotifications)
- [Admin · Support Disputes](#admin--support-disputes-apiv1admindisputes)
- [Admin · Audit Logs](#admin--audit-logs-apiv1adminaudit-logs)
- [Admin · Systems Status](#admin--systems-status-apiv1adminsystems-status)

---

## Overview

| | |
|---|---|
| Base URL (local) | `http://localhost:4000` |
| API prefix | `/api/v1` |
| Health check | `GET /health` → `{ "status": "ok" }` |
| Content type | `application/json` for all bodies except upload endpoints (`multipart/form-data`) |
| Rate limit | 100 requests / 60s per IP on all `/api/*` routes (`express-rate-limit`), returns `429` when exceeded |
| CORS | Restricted to `FRONTEND_URL` env var |

All endpoints below are relative to the API prefix, e.g. "Venues → `GET /`"
means `GET /api/v1/venues/`.

## Authentication

Auth is email-OTP based. There is no password — a user requests a 6-digit
code by email, verifies it, and receives a session (access token + refresh
token). See `docs/authentication.md` for the full, current description.

1. `POST /api/v1/auth/send-otp` with an email → a random 6-digit code is
   generated, stored hashed (5 min TTL, 60 s resend cooldown, 5 wrong attempts
   allowed) and (in development, or when SMTP is not configured) printed to the
   server console.
2. `POST /api/v1/auth/verify-otp` with the email + code → creates the user on
   first login (role defaults to `player`) and returns `token` (access JWT,
   1 hour), `refreshToken` (rotating, 30-day session), `expiresIn` and the
   `user` document. `POST /api/v1/auth/refresh` renews the session.
3. Send the token on every protected request:

   ```
   Authorization: Bearer <token>
   ```

4. The token carries the user id, role and a session id, and is verified with
   `JWT_SECRET`. `verifyAuthToken` also checks that the server-side session is
   still live and re-fetches the user on every request, so a signed-out session
   or a blocked/deleted user is rejected immediately, not just at token expiry.

For phone-based auth, `POST /api/v1/auth/phone/send-otp` and
`POST /api/v1/auth/phone/verify-otp` follow the same pattern using `phone`
instead of `email`.

### Roles

The system supports four roles:

| Role | Description |
|---|---|
| `player` | Default role. Can browse venues and make bookings. |
| `owner` | Venue owner. Full access to their own venues, slots, and bookings. |
| `staff` | Hired by an Owner. Limited access to that Owner's venues, scoped by delegated permissions. |
| `admin` | Platform superuser. Full access to all admin endpoints. |

A `staff` user's account contains two additional fields:
- **`employerId`** — the ObjectId of the Owner who hired them.
- **`permissions`** — an array of delegated permission tokens granted by the owner.

### Authorization Layers

Three authorization layers are applied per-route:

- **`verifyAuthToken`** — requires a valid, non-expired JWT for a non-blocked user. For `staff` users, populates `req.user = { _id, role, phone, firebaseUid, employerId, permissions }`.
- **`requireRole('owner', 'staff', 'admin')`** — rejects anyone whose `role` isn't in the list.
- **`requirePermission('token')`** — for staff-delegated actions. Owners and Admins bypass the check automatically. Staff are granted access only if their `permissions` array contains the required token.

Available permission tokens:

| Token | What it unlocks |
|---|---|
| `manage_profile` | Edit venue details, upload cover/gallery photos |
| `manage_pitches` | Create, update, or deactivate pitches |
| `request_pricing` | Submit pricing change requests for admin review |
| `view_financials` | View payout methods, schedule, and earnings reports |

## Response Envelope

Every response (success or error) is a JSON object of the same shape:

```json
{
  "statusCode": 200,
  "data": { "...": "endpoint-specific payload, or null" },
  "message": "Success",
  "success": true
}
```

- `success` is `true` for any `statusCode < 400`, `false` otherwise.
- `data` is `null` for endpoints that don't return a resource (e.g. "mark as
  read", "delete").
- The HTTP status code always matches `statusCode` in the body.

Per-endpoint sections below show only the contents of `data` for brevity,
since the envelope itself never changes.

## Error Handling

All errors funnel through one Express error-handling middleware
(`src/middleware/errorHandler.ts`), so the shape is always the envelope above
with `success: false` and `data: null` (or `{ errors: [...] }` for
validation-style failures).

| Case | Status | `message` | Extra fields |
|---|---|---|---|
| Zod schema validation failure | 400 | `"Validation error"` | `data.details` — Zod's field-error map |
| Thrown `ApiError(status, msg)` | `status` | the message you passed | — |
| Thrown `ConflictError(code, msg)` | 409 | the message you passed | top-level `code` (machine-readable, e.g. `SLOT_NOT_AVAILABLE`) |
| Thrown `NotFoundError(msg)` | 404 | the message you passed | — |
| Mongoose `CastError` (e.g. a malformed ObjectId in the URL) | 400 | `"Invalid <path>: <value>"` | — |
| Anything else (unexpected exception) | 500 | `"Internal server error"` | logged server-side as `Unhandled error: ...` |

Example — requesting a venue that doesn't exist:

```json
{ "statusCode": 404, "data": null, "message": "Venue not found", "success": false }
```

Example — a booking conflict, with a machine-readable `code` a client can
branch on:

```json
{ "statusCode": 409, "data": null, "message": "Slot is no longer available", "success": false, "code": "SLOT_NOT_AVAILABLE" }
```

Known `code` values today: `SLOT_NOT_AVAILABLE`, `INVALID_STATUS`,
`PAYMENT_EXPIRED`, `ALREADY_EXISTS` (friend request), `ALREADY_APPROVED`
(owner identity), `NOT_COMPLETED` / `ALREADY_REVIEWED` (reviews).

Auth/role failures (`401`/`403`) use the same envelope, e.g.:

```json
{ "statusCode": 401, "data": null, "message": "Missing or invalid Authorization header", "success": false }
```

## File Uploads

Image-upload endpoints accept `multipart/form-data`. Files are written
temporarily to the system temp directory (`os.tmpdir()`), validated, streamed to
Cloudinary, then deleted locally.

| Endpoint | Field name(s) | Max files | Cloudinary folder |
|---|---|---|---|
| `POST /api/v1/profile/avatar` | `avatar` | 1 | `eturf/avatars` |
| `POST /api/v1/owner/grounds/:venueId/photos` | `photos` | 6 | `eturf/venues` |
| `POST /api/v1/reviews` | `photos` | 3 | `eturf/reviews` |
| `POST /api/v1/owner/onboarding/identity` | `photos` (index 0 = front, 1 = back) | 2 | `eturf/nid` |

**Validation** (`src/middleware/multer.middleware.ts`):
- **Type**: only `image/jpeg`, `image/png`, `image/webp`, `image/heic`,
  `image/heif`. Anything else is rejected before it ever reaches disk with
  `400 "Unsupported file type: <mimetype>. Only JPEG, PNG, WEBP or HEIC
  images are allowed."`
- **Size**: 10 MB per file. Oversized files are rejected with
  `400 "File too large. Maximum size is 10MB."` Sending more files than a
  field's max count returns `400 "Too many files uploaded."`
- Both checks fail fast (before any Cloudinary call) and use the same
  envelope as every other error.

**Multi-file uploads** (`photos` fields) go through
`uploadMultipleOnCloudinary()` (`src/utils/cloudinary.ts`), which uploads all
files concurrently and is **all-or-nothing**: if any single file fails to
reach Cloudinary, the ones that *did* upload are deleted again so a partial
batch never leaves orphaned images behind, and the request fails with a
`502 ApiError` (`"<n> of <total> image upload(s) failed"`).

**Large images**: every upload is passed through a Cloudinary transformation
that caps the stored image at 1920×1920 (`crop: limit`, so smaller images are
never upscaled) with `quality: auto` / `fetch_format: auto`, so a full-size
phone photo is automatically downsized and compressed rather than stored (and
re-served) at its original size.

## Realtime Events (Socket.IO)

The server also runs a Socket.IO server (`src/socket/slot.socket.ts`) on the
same HTTP port. Whenever a slot is created, updated, deleted, or booked, the
server emits a slot-update event scoped to the venue so connected clients can
refresh availability live. This is a supplementary channel — the REST
endpoints above remain the source of truth.

## Background Jobs

Three scheduled jobs run in-process (see `src/jobs/`):

- **Payment expiry** — auto-cancels `pending_payment` bookings whose payment
  window (`paymentExpiry`) has passed, freeing the slot.
- **Slot cleanup** — housekeeping for stale/expired slot reservations.
- **Weekly stats** — recomputes aggregate venue/owner statistics.

These don't have HTTP endpoints but explain why a booking's `status` can
change to `cancelled` without any client action.

---

## Auth (`/api/v1/auth`)

### `POST /send-otp`
No auth required.

**Body**
```json
{ "email": "player@example.com" }
```
| Field | Type | Rules |
|---|---|---|
| `email` | string | valid email |

**Response** `200`
```json
{ "data": null, "message": "OTP sent successfully to email" }
```
In development the 6-digit code is printed to the server console (no email
provider is wired up yet).

**Errors**: `400` validation error if `email` is missing/invalid.

---

### `POST /verify-otp`
No auth required. Creates the user on first login.

**Body**
```json
{
  "email": "player@example.com",
  "otp": "541247",
  "fcmToken": "optional-device-push-token",
  "deviceName": "optional, e.g. iPhone 15",
  "deviceType": "optional: ios | android | web",
  "referralCode": "optional, e.g. PITCH-AB12-CD"
}
```
| Field | Type | Rules |
|---|---|---|
| `email` | string | valid email |
| `otp` | string | exactly 6 characters |
| `fcmToken` | string | optional |
| `deviceName` | string | optional |
| `deviceType` | enum | optional: `ios`, `android`, `web` |
| `referralCode` | string | optional — credits the referrer if it resolves to a user |

**Response** `200`
```json
{
  "data": {
    "user": {
      "_id": "6a50c35858ec1996d1327947",
      "email": "player@example.com",
      "name": "player",
      "role": "player",
      "referralCode": "PITCH-SRHX-5F",
      "isVerified": true,
      "totalBookings": 0,
      "totalPoints": 0,
      "favorites": [],
      "twoFaEnabled": false,
      "biometricEnabled": false
    },
    "role": "player",
    "token": "eyJhbGciOiJIUzI1NiIs..."
  },
  "message": "Success"
}
```

**Errors**: `400` if the OTP is missing, wrong, or expired (`"Invalid or expired OTP"`).

---

### `POST /logout`
Auth: **required** (any role).

**Body** (optional)
```json
{ "fcmToken": "device-push-token" }
```
If provided, the matching `Device` record is deleted and the user's
`fcmToken` is unset.

**Response** `200` — `data: null`, `message: "Logged out"`.

---

### `PUT /fcm-token`
Auth: **required** (any role). Updates/registers the push-notification token
for the current device.

**Body**
```json
{
  "fcmToken": "device-push-token",
  "deviceName": "optional",
  "deviceType": "optional: ios | android | web"
}
```

**Response** `200` — `data: null`, `message: "FCM token updated"`.

---

## Player · Venues (`/api/v1/venues`)
No auth required — public browsing endpoints.

### `GET /`
List/search approved, active venues.

**Query params**
| Param | Type | Notes |
|---|---|---|
| `city` | string | case-insensitive partial match |
| `minRating` | number | filters `avgRating >=` |
| `amenities` | string | comma-separated, e.g. `parking,washroom` (all must match) |
| `lat`, `lng`, `radius` | number | geo search; `radius` in km, requires all three |
| `sort` | enum | `rating` \| `price` \| `newest` (default: newest) |
| `page` | number | default `1` |
| `limit` | number | default `20` |

**Response** `200`
```json
{
  "data": {
    "venues": [
      {
        "_id": "6a48eb2968f2fc31ed482609",
        "name": "Uttara Champions Ground",
        "city": "Dhaka",
        "address": "Sector 10, Uttara, Dhaka",
        "coverImage": "https://res.cloudinary.com/.../uttara.jpg",
        "amenities": ["parking", "washroom", "floodlights"],
        "dayRate": 3000,
        "nightRate": 3800,
        "avgRating": 4.5,
        "totalReviews": 12,
        "status": "active",
        "location": { "type": "Point", "coordinates": [90.3795, 23.8759] }
      }
    ],
    "total": 3,
    "page": 1,
    "limit": 20
  }
}
```

---

### `GET /:venueId`
Venue detail + its active pitches + latest 5 reviews.

**Response** `200`
```json
{
  "data": {
    "venue": { "...": "full Venue document" },
    "pitches": [
      { "_id": "...", "name": "Pitch 1", "type": "5-a-side", "surface": "artificial", "defaultDayRate": 1500, "defaultNightRate": 2000, "isActive": true }
    ],
    "reviews": [ { "...": "up to 5 most recent Review documents" } ]
  }
}
```
**Errors**: `404` `"Venue not found"`.

---

### `GET /:venueId/slots`
Available/booked slots for one pitch on one date.

**Query params** (both required)
| Param | Type | Notes |
|---|---|---|
| `pitchId` | string | ObjectId |
| `date` | string | `YYYY-MM-DD` |

**Response** `200`
```json
{
  "data": {
    "slots": [
      {
        "_id": "...", "pitchId": "...", "venueId": "...", "date": "2026-07-12",
        "startTime": "18:00", "endTime": "19:00", "durationMinutes": 60,
        "price": 1800, "isNightRate": true, "status": "available"
      }
    ]
  }
}
```
**Errors**: `400` `"pitchId and date are required"` if either query param is missing.

> Note: the venue ID in the path is not currently validated against the
> pitch/slot query — omitting it entirely (calling `/venues/slots`) is
> misrouted to `GET /:venueId` instead and will 400 with a cast error on
> `venueId`. Always include the venue ID segment.

---

### `GET /:venueId/reviews`
Paginated reviews for a venue.

**Query params**: `page` (default `1`), `limit` (default `10`).

**Response** `200`
```json
{ "data": { "reviews": [ { "...": "Review document" } ], "total": 12, "page": 1, "limit": 10 } }
```

---

## Player · Bookings (`/api/v1/bookings`)
Auth: **required** (any role, scoped to `req.user`).

### `GET /`
List the current player's bookings.

**Query params**
| Param | Type | Notes |
|---|---|---|
| `status` | enum | `upcoming` (pending_payment/confirmed) \| `past` (completed/cancelled) \| omit for all |
| `page`, `limit` | number | defaults `1` / `20` |

**Response** `200`
```json
{ "data": { "bookings": [ { "...": "Booking document" } ], "total": 5, "page": 1, "limit": 20 } }
```

---

### `POST /`
Create a booking (atomically reserves the slot).

**Body**
```json
{ "slotId": "6a...", "paymentMethod": "bkash", "couponCode": "WELCOME100" }
```
| Field | Type | Rules |
|---|---|---|
| `slotId` | string | required |
| `paymentMethod` | enum | `bkash` \| `nagad` \| `card` \| `cash` |
| `couponCode` | string | optional — validated and applied server-side; see [Owner · Coupons](#owner--coupons-apiv1ownercoupons) for scoping rules |

If `couponCode` is present, it's resolved against the slot's venue inside the
same transaction that reserves the slot: `global` codes always match,
`owner`-scoped codes must belong to the venue's owner, `venue`/`slot`-scoped
codes must match the exact venue/slot being booked. The discount is deducted
from `totalAmount` before `platformFee`/`ownerPayout` are computed, and the
coupon's `usedCount` is atomically incremented (so two concurrent bookings
can't both slip past `maxUses`).

**Response** `201`
```json
{
  "data": {
    "booking": {
      "_id": "...", "bookingRef": "BK-3F7K2Q", "status": "pending_payment",
      "paymentStatus": "unpaid", "totalAmount": 1700, "discountAmount": 100,
      "couponCode": "WELCOME100", "platformFee": 85,
      "ownerPayout": 1615, "paymentExpiry": "2026-07-10T12:15:00.000Z"
    }
  }
}
```
**Errors**: `409 SLOT_NOT_AVAILABLE` if the slot was just taken; `404` if the
venue/pitch backing the slot no longer exists; `400` (`COUPON_INVALID` /
`COUPON_EXPIRED` / `COUPON_EXHAUSTED` / `COUPON_OUT_OF_SCOPE`) if `couponCode`
doesn't resolve for this slot; `409 COUPON_EXHAUSTED` if another request wins
the race to the last use.

---

### `POST /validate-coupon`
Checkout-time preview: checks a coupon code against a specific slot **without**
creating a booking, using the same scoping rules as `POST /`.

**Body**
```json
{ "slotId": "6a...", "code": "WELCOME100" }
```

**Response** `200`
```json
{ "data": { "code": "WELCOME100", "title": "Welcome Discount", "discountAmount": 100, "finalAmount": 1700 } }
```
**Errors**: `404` `"Slot not found"` / `"Venue not found"`; `400`
(`COUPON_INVALID` / `COUPON_EXPIRED` / `COUPON_EXHAUSTED` / `COUPON_OUT_OF_SCOPE`).

---

### `GET /:bookingId`
Fetch one of the current player's bookings.

**Response** `200` — `{ "data": { "booking": { "..." } } }`
**Errors**: `404` `"Booking not found"` (also returned if the booking belongs
to someone else — the query is scoped to `playerId`).

---

### `POST /:bookingId/pay`
Confirm payment for a `pending_payment` booking.

**Body** (optional)
```json
{ "paymentRef": "external-gateway-transaction-id" }
```

**Response** `200` — `{ "data": { "booking": { "status": "confirmed", "..." } } }`
**Errors**: `404` `"Booking not found"`; `409 INVALID_STATUS` if the booking
isn't awaiting payment; `409 PAYMENT_EXPIRED` if the payment window passed
(the booking is auto-cancelled by the payment-expiry job).

---

### `PUT /:bookingId/cancel`
Cancel the current player's booking.

**Body** (optional)
```json
{ "reason": "Change of plans" }
```

**Response** `200` — `{ "data": { "booking": { "status": "cancelled", "..." } } }`
**Errors**: `404` `"Booking not found"`; `409 INVALID_STATUS` if it can't be
cancelled from its current state (e.g. already completed).

---

## Player · Profile (`/api/v1/profile`)
Auth: **required** (any role).

### `GET /`
Current user's profile. **Response** `200` — `{ "data": { "user": { "..." } } }`.

### `PUT /`
Update profile fields.

**Body** (all optional)
```json
{ "name": "Jamie Rahman", "email": "jamie@example.com", "city": "Dhaka" }
```
`name` min length 2, `email` must be valid, `city` free text.

**Response** `200` — `{ "data": { "user": { "..." } } }`

### `POST /avatar`
`multipart/form-data`, field `avatar` (single image, ≤10MB). Uploads to
Cloudinary and sets `profilePhoto`.

**Response** `200` — `{ "data": { "user": { "profilePhoto": "https://res.cloudinary.com/...", "..." } } }`
**Errors**: `400` `"No image uploaded"` if the field is missing.

### `GET /notifications`
**Query**: `page` (default `1`), `limit` (default `20`).
**Response** `200`
```json
{ "data": { "notifications": [ { "...": "Notification document" } ], "total": 8, "unread": 3, "page": 1 } }
```

### `PUT /notifications/read`
Marks all of the current user's notifications as read.
**Response** `200` — `data: null`, `message: "Notifications marked as read"`.

### `GET /milestones`
Loyalty-tier progress derived from `totalBookings`/`totalPoints`.

**Response** `200`
```json
{
  "data": {
    "points": 120, "totalBookings": 6,
    "currentTier": { "tier": "Silver", "minBookings": 5, "minPoints": 100, "badge": "🥈" },
    "nextTier": { "tier": "Gold", "minBookings": 15, "minPoints": 300, "badge": "🥇" },
    "tiers": [ "... all 5 tiers: Bronze, Silver, Gold, Platinum, Legend" ]
  }
}
```

### `GET /referral`
**Response** `200`
```json
{ "data": { "referralCode": "PITCH-SRHX-5F", "totalReferrals": 4, "rewardedReferrals": 2, "pendingReferrals": 2 } }
```

### `GET /favorites`
Approved venues the user has favorited. **Response** `200` — `{ "data": { "venues": [ ... ] } }`

### `POST /favorites/:venueId`
Add a venue to favorites (idempotent). **Response** `200` — `data: null`, `message: "Added to favorites"`.

### `DELETE /favorites/:venueId`
Remove a venue from favorites. **Response** `200` — `data: null`, `message: "Removed from favorites"`.

### `GET /offers`
Active, non-expired, not-fully-redeemed, **public** promotions.

**Query**: `venueId` (optional). Without it, only `scope: global` coupons are
returned. With it, also includes that venue's public `owner`-wide,
`venue`-scoped, and `slot`-scoped coupons. Coupons created with
`isPublic: false` never appear here — they're "secret" codes a player must be
told and enter manually via `POST /bookings/validate-coupon`.

**Response** `200` — `{ "data": { "offers": [ { "...": "Promotion document" } ] } }`

---

## Player · Friends (`/api/v1/friends`)
Auth: **required** (any role).

### `GET /`
Accepted friends list (name, photo, city, last seen, total bookings only).
**Response** `200` — `{ "data": { "friends": [ { "..." } ] } }`

### `POST /request/:userId`
Send a friend request.
**Response** `201` — `{ "data": { "friendship": { "status": "pending", "..." } } }`
**Errors**: `400` `"Cannot add yourself"`; `404` `"User not found"`;
`409 ALREADY_EXISTS` `"Friend request already exists"` (in either direction).

### `PUT /:friendshipId/accept`
Accept a pending request sent *to* you.
**Response** `200` — `{ "data": { "friendship": { "status": "accepted", "..." } } }`
**Errors**: `404` `"Friend request not found"`; `400` `"Cannot accept your own request"`.

### `DELETE /:friendshipId`
Remove/reject a friendship (either party can call this).
**Response** `200` — `data: null`, `message: "Friendship removed"`.
**Errors**: `404` `"Friendship not found"`.

---

## Player · Reviews (`/api/v1/reviews`)
Auth: **required** (any role).

### `POST /`
`multipart/form-data` — up to 3 images in field `photos`, plus these fields:

| Field | Type | Rules |
|---|---|---|
| `bookingId` | string | required — must be a `completed` booking owned by the caller, not already reviewed |
| `authenticityRating` | number | 1–5 |
| `visibilityRating` | number | 1–5 |
| `hygieneRating` | number | 1–5 |
| `facilityRating` | number | 1–5 |
| `serviceRating` | number | 1–5 |
| `comment` | string | optional, default `""` |

**Response** `201` — `{ "data": { "review": { "overallRating": 4.4, "highlightPhotos": ["https://..."], "..." } } }`
**Errors**: `404` `"Booking not found"`; `409 NOT_COMPLETED` `"Can only review completed bookings"`; `409 ALREADY_REVIEWED`.

---

## Owner · Grounds (`/api/v1/owner/grounds`)
Auth: **required**, role `owner`, `staff`, or `admin`.

> **Staff access note**: All GET endpoints are open to any staff member.
> Write operations require delegated permissions:
> - `POST /` (create venue) — **owner only**.
> - `PUT /:venueId`, `POST /:venueId/photos` — requires `manage_profile` permission.
> - `POST /:venueId/pitches`, `PUT /:venueId/pitches/:pitchId`, `DELETE /:venueId/pitches/:pitchId` — requires `manage_pitches` permission.
> - `POST /:venueId/pricing-requests` — requires `request_pricing` permission.

### `GET /`
List venues owned by the caller (or employer for staff). **Response** `200` — `{ "data": { "venues": [ ... ] } }`

### `POST /`
**Owner only.** Create a new venue (starts `pending`/unapproved until admin review).

**Body**
```json
{
  "name": "New Ground", "description": "optional", "address": "House 1, Road 2",
  "city": "Dhaka", "dayRate": 2000, "nightRate": 2500,
  "amenities": ["parking", "washroom"], "lat": 23.81, "lng": 90.41
}
```
`name` min 2 chars, `address` min 5, `city` min 2, `dayRate`/`nightRate`
positive numbers, `amenities` optional array (default `[]`), `lat`/`lng` optional.

**Response** `201` — `{ "data": { "venue": { "status": "pending", "isApproved": false, "..." } } }`

### `GET /:venueId`
Owner's own venue + its pitches. **Response** `200` — `{ "data": { "venue": {...}, "pitches": [...] } }`
**Errors**: `404` `"Venue not found"` (also if it belongs to another owner).

### `PUT /:venueId`
Partial update (same fields as create, all optional). Requires `manage_profile` permission for staff.
**Response** `200` — `{ "data": { "venue": { "..." } } }`
**Errors**: `404` `"Venue not found"`.

### `POST /:venueId/photos`
`multipart/form-data`, field `photos`, up to 6 images. Appends to
`venue.images`; sets `coverImage` if not already set. Requires `manage_profile` permission for staff.
**Response** `200` — `{ "data": { "venue": { "images": [...], "coverImage": "..." } } }`
**Errors**: `400` `"No photos uploaded"`; `404` `"Venue not found"`.

### `POST /:venueId/pitches`
Create a pitch inside a venue. Requires `manage_pitches` permission for staff.

### `PUT /:venueId/pitches/:pitchId`
Update pitch name, type, surface, or rates. Requires `manage_pitches` permission for staff.

### `DELETE /:venueId/pitches/:pitchId`
Delete a pitch. Requires `manage_pitches` permission for staff.
**Response** `200` — `data: null`, `message: "Pitch removed"`.

### `POST /:venueId/pricing-requests`
Request a rate change for admin approval. Requires `request_pricing` permission for staff.

### `GET /pricing-requests/mine`
List pricing change requests submitted by caller (or employer for staff).

---

## Owner · Slots (`/api/v1/owner/slots`)
Auth: **required**, role `owner`, `staff`, or `admin`. Staff see slots scoped to their employer's venues.

### `GET /`
**Query params** (both required): `venueId`, `date` (`YYYY-MM-DD`).
Returns slots with the linked booking populated (`bookingRef`, `playerId`, `status`).
**Response** `200` — `{ "data": { "slots": [ { "bookingId": { "bookingRef": "...", "..." }, "..." } ] } }`
**Errors**: `400` `"venueId and date required"`; `404` `"Venue not found"`.

### `POST /`
Create a single slot.

**Body**
```json
{
  "pitchId": "...", "venueId": "...", "date": "2026-07-12",
  "startTime": "18:00", "endTime": "19:00", "price": 1800, "durationMinutes": 60
}
```
`date` must match `YYYY-MM-DD`, `startTime`/`endTime` must match `HH:MM`,
`price` positive, `durationMinutes` optional (default `60`). Night-rate flag
is derived automatically from the venue's configured night-rate start hour.

**Response** `201` — `{ "data": { "slot": { "isNightRate": true, "status": "available", "..." } } }`
**Errors**: `404` `"Pitch not found"`.
Also emits a realtime slot-update event.

### `POST /bulk`
Generate a full day-range of slots for a pitch in one call.

**Body**
```json
{
  "pitchId": "...", "venueId": "...", "startDate": "2026-07-12", "endDate": "2026-07-19",
  "openHour": 6, "closeHour": 23, "slotDurationMinutes": 60
}
```
All hour/duration fields optional with the defaults shown.

**Response** `201` — `{ "data": { "created": 119 }, "message": "119 slots generated" }`
**Errors**: `404` `"Venue not found"`.

### `PUT /:slotId`
Update price and/or status of a slot.

**Body** (either/both optional)
```json
{ "price": 2000, "status": "inactive" }
```

**Response** `200` — `{ "data": { "slot": { "..." } } }`
**Errors**: `404` `"Slot not found"`. Emits a realtime slot-update event.

### `DELETE /:slotId`
**Response** `200` — `data: null`, `message: "Slot deleted"`.
**Errors**: `404` `"Slot not found"`. Emits a realtime slot-update event.

---

## Owner · Bookings (`/api/v1/owner/bookings`)
Auth: **required**, role `owner`, `staff`, or `admin`. Scoped to bookings on the
caller's own venues (or employer's venues for staff).

### `GET /`
**Query params**
| Param | Type | Notes |
|---|---|---|
| `search` | string | matches `bookingRef` or `venueName` (case-insensitive) |
| `status` | string | exact booking status |
| `page`, `limit` | number | defaults `1` / `20` |

**Response** `200` — `{ "data": { "bookings": [...], "total": 12, "page": 1, "limit": 20 } }`

### `POST /manual`
Record a walk-in or maintenance booking (no online payment).

**Body**
```json
{
  "pitchId": "...", "venueId": "...", "slotId": "...",
  "category": "walk-in", "teamName": "Walk-in", "phone": "optional",
  "paymentStatus": "unpaid", "rate": 1800,
  "date": "2026-07-12", "startTime": "18:00", "endTime": "19:00"
}
```
`category` is `walk-in` or `maintenance`; `paymentStatus` is `paid` or
`unpaid` (default `unpaid`); `rate` must be positive.

**Response** `201` — `{ "data": { "booking": { "isManual": true, "status": "confirmed", "..." } } }`
**Errors**: `404` `"Venue not found"` / `"Pitch not found"`.

### `GET /:bookingId/receipt`
**Response** `200` — `{ "data": { "booking": { "..." } } }`
**Errors**: `404` `"Booking not found"`.

### `POST /:bookingId/notify`
Send a push notification to the booking's player.

**Body** (optional)
```json
{ "message": "Your slot has been moved to Pitch 2" }
```
Falls back to a generic "update regarding your booking" message if omitted.

**Response** `200` — `data: null`, `message: "Notification sent"`.
**Errors**: `404` `"Booking not found"`.

---

## Owner · Dashboard (`/api/v1/owner/dashboard`)
Auth: **required**, role `owner`, `staff`, or `admin`. Stats are scoped to the
caller's venues (or employer's venues for staff).

### `GET /`
Aggregate stats across all of the caller's venues.

**Response** `200`
```json
{
  "data": {
    "today": { "bookings": 3, "revenue": 5400 },
    "week": { "bookings": 21, "revenue": 37800 },
    "occupancyRate": 62.5,
    "totalVenues": 2
  }
}
```

### `GET /recent-bookings`
Last 5 confirmed/completed bookings across the caller's venues.
**Response** `200` — `{ "data": { "bookings": [ ... ] } }`

---

## Owner · Reports (`/api/v1/owner/reports`)
Auth: **required**, role `owner`, `staff`, or `admin`. All queries are scoped
to the caller's venues (or employer's venues for staff).

### `GET /summary`
**Query**: `period` = `week` (default, 7 days) or `month` (30 days).
Compares the current period to the prior period of equal length.

**Response** `200`
```json
{ "data": { "period": "week", "revenue": 37800, "bookings": 21, "revenueTrend": 12.4, "bookingsTrend": -3.2 } }
```
`revenueTrend`/`bookingsTrend` are percentage change vs. the previous period
(`0` if the previous period had no activity).

### `GET /weekly`
Revenue/booking count per day for the last 7 days, always 7 entries
(zero-filled for days with no activity), Sunday-first.

**Response** `200`
```json
{ "data": { "chart": [ { "day": "Sun", "revenue": 0, "bookings": 0 }, "... 6 more" ] } }
```

### `GET /top-grounds`
Caller's venues ranked by total revenue.
**Response** `200`
```json
{ "data": { "grounds": [ { "venueId": "...", "name": "...", "coverImage": "...", "totalRevenue": 84000, "totalBookings": 44, "avgRating": 4.5 } ] } }
```

### `GET /transactions`
Paginated confirmed/completed bookings, newest first.
**Query**: `page`, `limit` (default `1`/`20`).
**Response** `200` — `{ "data": { "transactions": [...], "total": 44, "page": 1 } }`

---

## Owner · Payouts (`/api/v1/owner/payouts`)
Auth: **required**, role `owner` or `admin`.

### `GET /methods`
All payout methods (bank + MFS) for the caller.
**Response** `200` — `{ "data": { "methods": [ { "...": "PayoutMethod document" } ] } }`

### `POST /bank`
**Body**
```json
{
  "bankName": "BRAC Bank", "accountHolderName": "Jamie Rahman",
  "accountNumber": "1234567890", "routingNumber": "optional", "branchName": "optional"
}
```
**Response** `201` — `{ "data": { "method": { "type": "bank", "..." } } }`

### `PUT /bank/:id`
Partial update of a bank payout method (same fields, all optional).
**Response** `200` — `{ "data": { "method": { "..." } } }`
**Errors**: `404` `"Bank account not found"`.

### `POST /mfs`
**Body**
```json
{ "type": "bkash", "mfsPhone": "01712345678" }
```
`type` is `bkash` \| `nagad` \| `upay`; `mfsPhone` min length 11.
**Response** `201` — `{ "data": { "method": { "..." } } }`

### `PUT /mfs/:id`
Partial update (same fields, optional).
**Response** `200` — `{ "data": { "method": { "..." } } }`
**Errors**: `404` `"MFS gateway not found"`.

### `DELETE /mfs/:id`
**Response** `200` — `data: null`, `message: "Payout method removed"`.
**Errors**: `404` `"Payout method not found"`.

### `GET /schedule`
Static payout schedule info (not owner-specific).
**Response** `200`
```json
{ "data": { "schedule": "Weekly", "nextPayout": "Every Sunday at 11:59 PM", "minimumAmount": 500, "processingDays": "1-3 business days" } }
```

---

## Owner · Security (`/api/v1/owner/security`)
Auth: **required**, role `owner` or `admin`.

### `GET /`
**Response** `200` — `{ "data": { "twoFaEnabled": false, "biometricEnabled": false, "phone": "01712345678" } }`

### `PUT /2fa`
**Body**: `{ "enabled": true }`
**Response** `200` — `{ "data": { "twoFaEnabled": true } }`

### `PUT /biometric`
**Body**: `{ "enabled": true }`
**Response** `200` — `{ "data": { "biometricEnabled": true } }`

### `GET /devices`
All registered devices for the caller, most recently active first.
**Response** `200` — `{ "data": { "devices": [ { "...": "Device document" } ] } }`

### `DELETE /devices/:deviceId`
Revoke (sign out) one device.
**Response** `200` — `data: null`, `message: "Device revoked"`.
**Errors**: `404` `"Device not found"`.

### `POST /devices/revoke-all`
Sign out every device and clear the account's active push token.
**Response** `200` — `data: null`, `message: "All devices signed out"`.

---

## Owner · Onboarding (`/api/v1/owner/onboarding`)
Auth: **required** (any authenticated user — this is how a player *becomes*
an owner).

### `POST /identity`
Step 1: submit NID for verification. `multipart/form-data`, field `photos`
with exactly 2 images (index 0 = front, index 1 = back), plus:

| Field | Type | Rules |
|---|---|---|
| `nidName` | string | min 2 chars |
| `nidNumber` | string | min 10 chars |

**Response** `201` — `data: null`, `message: "Identity submitted for review"`.
**Errors**: `400` `"Front and back NID photos required"` if fewer than 2
images were uploaded; `409 ALREADY_APPROVED` `"Identity already verified"` if
a prior application was already approved.

### `POST /ground`
Step 2: submit ground details (requires step 1 to have been submitted first).

**Body**
```json
{
  "groundName": "New Ground", "turfType": "Artificial 4G",
  "dimensions": "100x60 ft", "address": "House 1, Road 2", "landmarks": "optional"
}
```

**Response** `200` — `{ "data": { "application": { "status": "pending", "..." } }, "message": "Ground details submitted for admin approval" }`
**Errors**: `400` `"Submit identity verification first"` if step 1 hasn't
been completed.

---

## Owner · Staff Management (`/api/v1/owner`)
Auth: **required**, role `owner` or `admin` **only**. Staff members cannot
manage staff. All queries are automatically scoped per venue.

> **How it works**: When an owner invites a staff member to a venue, a
> `StaffAssignment` document is created with `staffId`, `venueId`,
> `invitedBy` (owner ID), and delegated `permissions[]`. The staff user logs in with
> their email/OTP like any other user. On protected requests, `requirePermission`
> queries the `StaffAssignment` document dynamically for the target `venueId` to enforce
> access controls without embedding permissions in global User state.

---

### `GET /staff/permissions`
Returns the list of all available permission tokens with human-readable labels.
No body required.

**Response** `200`
```json
{
  "data": {
    "permissions": [
      { "key": "manage_profile",  "label": "Manage Venue Profile",       "description": "Edit venue details, description, address, and upload photos." },
      { "key": "manage_pitches",  "label": "Manage Pitches",             "description": "Create, update, or deactivate playing fields." },
      { "key": "request_pricing", "label": "Request Pricing Changes",    "description": "Submit hourly rate adjustment requests for admin approval." },
      { "key": "view_financials", "label": "View Financials",            "description": "View payout methods, settlement schedule, and earnings reports." },
      { "key": "manage_reviews",  "label": "Manage Reviews",             "description": "View and respond to player reviews." }
    ]
  }
}
```

---

### `GET /venues/:venueId`
List all staff members assigned to a specific venue.

**Response** `200`
```json
{
  "data": {
    "staff": [
      {
        "assignmentId": "6a50c35858ec1996d1327988",
        "status": "active",
        "permissions": ["manage_profile", "manage_pitches"],
        "joinedAt": "2026-07-28T10:00:00.000Z",
        "staff": {
          "_id": "6a50c35858ec1996d1327960",
          "name": "Arif Hossain",
          "email": "arif@example.com",
          "phone": "01712345678"
        }
      }
    ],
    "total": 1
  }
}
```

---

### `POST /venues/:venueId`
Invite/assign a staff member to a specific venue with delegated permissions.

**Body**
```json
{
  "email": "arif@example.com",
  "name": "Arif Hossain",
  "phone": "01712345678",
  "permissions": ["manage_profile", "manage_pitches"]
}
```

| Field | Type | Rules |
|---|---|---|
| `email` | string | required, valid email |
| `name` | string | required, min 2 chars |
| `phone` | string | optional |
| `permissions` | array | optional, subset of `manage_profile`, `manage_pitches`, `request_pricing`, `view_financials`. Defaults to `[]`. |

**Response** `201`
```json
{
  "data": {
    "staff": {
      "_id": "6a50c35858ec1996d1327960",
      "name": "Arif Hossain",
      "email": "arif@example.com",
      "phone": "01712345678",
      "role": "staff"
    },
    "venueId": "6a50c35858ec1996d1327900",
    "permissions": ["manage_profile", "manage_pitches"]
  },
  "message": "Staff member invited. They can log in using OTP with their email."
}
```

---

### `GET /venues/:venueId/:staffId`
View a staff member's assignment details for a venue.

**Response** `200` — `{ "data": { "assignmentId": "...", "status": "active", "permissions": [...], "staff": { ... } } }`
**Errors**: `404` `"Staff assignment not found"`.

---

### `PUT /venues/:venueId/:staffId/permissions`
Update delegated permissions for a staff member at this venue.

**Body**
```json
{ "permissions": ["manage_profile", "request_pricing", "view_financials"] }
```

| Field | Type | Rules |
|---|---|---|
| `permissions` | array | required, subset of valid tokens. |

**Response** `200`
```json
{
  "data": {
    "assignmentId": "6a50c35858ec1996d1327988",
    "staffId": "6a50c35858ec1996d1327960",
    "venueId": "6a50c35858ec1996d1327900",
    "permissions": ["manage_profile", "request_pricing", "view_financials"]
  },
  "message": "Permissions updated"
}
```

---

### `PUT /venues/:venueId/:staffId/status`
Activate or suspend a staff member's access to a specific venue.

**Body**
```json
{ "status": "active" }
```

| Field | Type | Rules |
|---|---|---|
| `status` | string | required, `'active' | 'suspended'` |

**Response** `200` — `{ "data": { "assignmentId": "...", "status": "active" }, "message": "Staff status updated to 'active'" }`

---

### `DELETE /venues/:venueId/:staffId`
Revoke a staff member's assignment for this venue. If the user has no remaining active venue assignments, their role automatically resets to `player`.

**Response** `200` — `data: null`, `message: "Staff access revoked for this venue."`
**Errors**: `404` `"Staff assignment not found"`.

---

> **Security note**: `requirePermission(perm, venueIdParam)` looks up active `StaffAssignment`
> records dynamically in MongoDB for the target `venueId`. An owner can revoke venue access
> instantly via `DELETE /venues/:venueId/:staffId`.

---

## Owner · Reviews (`/api/v1/owner/reviews`)
Auth: **required**, role `owner`, `staff`, or `admin`. Both endpoints require the
`manage_reviews` permission for staff callers; owners and admins pass automatically.

### `GET /:venueId`
Paginated list of player reviews for a venue the caller owns (or is staffed on).

**Query**: `page` (default `1`), `limit` (default `10`).

**Response** `200` — `{ "data": { "reviews": [ {...} ], "total": 42, "page": 1, "limit": 10 } }`
**Errors**: `404` `"Venue not found"` (also if it belongs to another owner).

### `POST /:venueId/:reviewId/respond`
Add or update the owner/staff reply attached to a specific review.

**Body**
```json
{ "comment": "Thank you for the feedback! We have fixed the lighting issue." }
```
`comment` required, 1–1000 characters.

**Response** `200` — `{ "data": { "review": { "ownerResponse": { "comment": "...", "respondedAt": "2026-08-07T10:00:00.000Z" } } } }`, `message: "Response submitted"`
**Errors**: `400` validation error; `404` `"Review not found"` or `"Venue not found"` (if the review's venue doesn't belong to the caller).

---

## Owner · Coupons (`/api/v1/owner/coupons`)
Auth: **required**, role `owner` or `staff`. Coupons here always carry
`scope: 'owner' | 'venue' | 'slot'` — platform-wide `global` coupons are
admin-only (see [Admin · Coupons](#admin--coupons-apiv1admincoupons)).

**Scoping**
| Scope | Meaning | Who can create it |
|---|---|---|
| `owner` | Applies to every venue the caller owns | Owner role only (not staff) |
| `venue` | Applies to any slot at one specific venue | Owner (if they own it) or staff with `manage_promotions` for that venue |
| `slot` | Applies to exactly one slot | Same as `venue`, plus the slot must belong to that venue |

Staff need the `manage_promotions` permission delegated per-venue (alongside
the existing `manage_profile`, `manage_pitches`, `request_pricing`,
`view_financials`, `manage_reviews` tokens — see
[Owner · Staff Management](#owner--staff-management-apiv1ownerstaff)).

### `GET /`
List coupons the caller manages.

**Query**: `venueId` (required for staff; optional for owners — omitting it
returns only their `owner`-scoped coupons).

**Response** `200` — `{ "data": { "coupons": [ { "...": "Promotion document" } ] } }`
**Errors**: `400` `"venueId is required for staff"`.

### `POST /`
Create a coupon. Body shape depends on `scope`.

**Body — owner scope**
```json
{ "scope": "owner", "code": "MYTURF10", "title": "10% Off All My Grounds", "discount": 10, "type": "percentage", "maxUses": 100, "isPublic": true }
```

**Body — venue scope**
```json
{ "scope": "venue", "venueId": "66a...", "code": "GROUND50", "title": "50 BDT Off This Ground", "discount": 50, "type": "fixed", "maxUses": 200 }
```

**Body — slot scope**
```json
{ "scope": "slot", "venueId": "66a...", "slotId": "66a...", "code": "SLOTDEAL", "title": "Off-Peak Slot Special", "discount": 20, "type": "percentage", "maxUses": 1, "isPublic": false }
```

| Field | Type | Rules |
|---|---|---|
| `scope` | enum | `owner` \| `venue` \| `slot` |
| `venueId` | string | required for `venue`/`slot` |
| `slotId` | string | required for `slot` (must belong to `venueId`) |
| `code` | string | 3–30 chars, uppercased and stored unique |
| `title` | string | required |
| `subtitle` | string | optional |
| `discount` | number | positive; percentage points or a fixed BDT amount depending on `type` |
| `type` | enum | `percentage` \| `fixed` |
| `maxUses` | number | default `0` = unlimited |
| `expiresAt` | ISO datetime | optional |
| `isPublic` | boolean | default `true` — set `false` to keep it out of `GET /profile/offers` (manual-entry-only code) |

**Response** `201` — `{ "data": { "coupon": { "...": "Promotion document" } }, "message": "Coupon created" }`
**Errors**: `403` if an owner-scope coupon is attempted by a non-owner, or the
caller doesn't own/isn't delegated `manage_promotions` for the target venue;
`404` `"Venue not found"` / `"Slot not found for this venue"`.

### `PATCH /:couponId`
Edit title, discount, `maxUses`, `expiresAt`, `isPublic`, or `isActive`.

**Body** (all optional)
```json
{ "isActive": false }
```

**Response** `200` — `{ "data": { "coupon": { "...": "Promotion document" } }, "message": "Coupon updated" }`
**Errors**: `403` if the caller doesn't manage this coupon; `404` `"Coupon not found"`.

### `DELETE /:couponId`
Deletes an unused coupon.

**Response** `200` — `data: null`, `message: "Coupon deleted"`
**Errors**: `409 COUPON_IN_USE` if `usedCount > 0` — deactivate it via `PATCH`
instead of deleting so booking history stays intact; `404` `"Coupon not found"`.

---

## Admin · Dashboard (`/api/v1/admin/dashboard`)
Auth: **required**, role `admin` **only**.

### `GET /`
Returns platform-wide executive metrics, key performance indicators, pending requests count, and recent activity.

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "kpis": {
      "totalUsers": 1250,
      "totalOwners": 45,
      "totalVenues": 58,
      "activeVenues": 48,
      "pendingVenues": 10,
      "totalBookings": 3420,
      "weekBookings": 280,
      "totalGrossBookingValue": 5130000,
      "totalCommission": 513000,
      "weekGrossBookingValue": 420000,
      "weekCommission": 42000
    },
    "ownerRequests": {
      "pendingOwnerApplications": 3,
      "pendingPricingRequests": 2
    },
    "recentBookings": [
      {
        "_id": "66a1b2c3d4e5f6a7b8c9d0ea",
        "bookingRef": "ET-883921",
        "venueName": "Dhanmondi Turf Arena",
        "totalAmount": 1500,
        "platformFee": 150,
        "status": "confirmed",
        "createdAt": "2026-08-05T10:00:00.000Z"
      }
    ]
  },
  "message": "Success",
  "success": true
}
```

---

## Admin · Owner Applications (`/api/v1/admin/owner-applications`)
Auth: **required**, role `admin` **only**.

### `GET /`
List pending or historical owner onboarding verification applications.

**Query Parameters**
| Parameter | Type | Rules | Description |
|---|---|---|---|
| `status` | string | optional | Filter by status (`pending`, `approved`, `rejected`, `modifications_requested`) |
| `search` | string | optional | Search by owner name, phone, or ground name |
| `page` | number | optional | Default `1` |
| `limit` | number | optional | Default `20` |

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "applications": [
      {
        "_id": "66a1b2c3d4e5f6a7b8c9d0ea",
        "ownerId": "651a2b3c4d5e6f7a8b9c0d1e",
        "ownerName": "Karim Rahman",
        "ownerPhone": "01711223344",
        "groundName": "Green Valley Turf",
        "address": "Block D, Bashundhara R/A, Dhaka",
        "status": "pending",
        "nidPhotos": [
          "https://res.cloudinary.com/eturf/image/upload/v1234567/nid_front.jpg",
          "https://res.cloudinary.com/eturf/image/upload/v1234567/nid_back.jpg"
        ],
        "submittedAt": "2026-08-04T14:30:00.000Z"
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 20
  },
  "message": "Success",
  "success": true
}
```

---

### `GET /:applicationId`
Get full details of a specific owner verification application.

**Response** `200` — `{ "statusCode": 200, "data": { "application": { "...application details..." } }, "message": "Success", "success": true }`
**Errors**: `404` `"Application not found"`.

---

### `PUT /:applicationId/approve`
Approve an owner application. Automatically promotes the applicant to the `owner` role (`hasOwnerAccount: true`) and creates an initial venue record.

**Body**
```json
{
  "adminNote": "Verification documents verified successfully."
}
```
| Field | Type | Rules |
|---|---|---|
| `adminNote` | string | optional |

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "application": {
      "_id": "66a1b2c3d4e5f6a7b8c9d0ea",
      "status": "approved",
      "adminNote": "Verification documents verified successfully.",
      "createdVenueId": "66a1b2c3d4e5f6a7b8c9d0eb"
    },
    "venue": {
      "_id": "66a1b2c3d4e5f6a7b8c9d0eb",
      "name": "Green Valley Turf",
      "status": "pending",
      "isApproved": false
    }
  },
  "message": "Owner application approved",
  "success": true
}
```
**Errors**: `404` `"Application not found"`, `409` `"Application already approved"`.

---

### `PUT /:applicationId/reject`
Reject an owner verification application with a mandatory reason.

**Body**
```json
{
  "adminNote": "NID photo quality is blurry and unreadable. Please resubmit."
}
```
| Field | Type | Rules |
|---|---|---|
| `adminNote` | string | required |

**Response** `200` — `{ "statusCode": 200, "data": { "application": { "status": "rejected", "..." } }, "message": "Owner application rejected", "success": true }`
**Errors**: `400` `"adminNote is required when rejecting an application"`, `404` `"Application not found"`.

---

### `PUT /:applicationId/request-modifications`
Request corrections or additional documentation from the owner applicant.

**Body**
```json
{
  "adminNote": "Please submit an updated trade license document."
}
```
| Field | Type | Rules |
|---|---|---|
| `adminNote` | string | required |

**Response** `200` — `{ "statusCode": 200, "data": { "application": { "status": "modifications_requested", "..." } }, "message": "Modifications requested", "success": true }`
**Errors**: `400` `"adminNote is required when requesting modifications"`, `404` `"Application not found"`.

---

## Admin · Pricing Requests (`/api/v1/admin/pricing-requests`)
Auth: **required**, role `admin` **only**.

### `GET /`
List venue rate adjustment requests submitted by venue owners.

**Query Parameters**
| Parameter | Type | Rules | Description |
|---|---|---|---|
| `status` | string | optional | Filter by request status (`pending`, `approved`, `rejected`) |
| `page` | number | optional | Default `1` |
| `limit` | number | optional | Default `20` |

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "requests": [
      {
        "_id": "66a5e4d3c2b1a09876543210",
        "venueId": "66a1b2c3d4e5f6a7b8c9d0eb",
        "venueName": "Dhanmondi Turf Arena",
        "ownerId": "651a2b3c4d5e6f7a8b9c0d1e",
        "currentDayRate": 1200,
        "requestedDayRate": 1500,
        "currentNightRate": 1600,
        "requestedNightRate": 2000,
        "reason": "Increased peak-hour demand and lighting maintenance costs.",
        "status": "pending",
        "createdAt": "2026-08-04T10:00:00.000Z"
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 20
  },
  "message": "Success",
  "success": true
}
```

---

### `PUT /:requestId/approve`
Approve a venue hourly rate adjustment request and immediately apply new day/night rates to the venue profile.

**Body**
```json
{
  "adminNote": "Approved based on peak demand standard adjustments."
}
```
| Field | Type | Rules |
|---|---|---|
| `adminNote` | string | optional |

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "request": {
      "_id": "66a5e4d3c2b1a09876543210",
      "status": "approved",
      "adminNote": "Approved based on peak demand standard adjustments.",
      "reviewedAt": "2026-08-05T09:00:00.000Z"
    }
  },
  "message": "Pricing change approved",
  "success": true
}
```
**Errors**: `404` `"Pricing change request not found"`, `409` `"Request already reviewed"`.

---

### `PUT /:requestId/reject`
Reject a venue hourly rate adjustment request.

**Body**
```json
{
  "adminNote": "Requested rate exceeds platform regional threshold."
}
```
| Field | Type | Rules |
|---|---|---|
| `adminNote` | string | required |

**Response** `200` — `{ "statusCode": 200, "data": { "request": { "status": "rejected", "..." } }, "message": "Pricing change rejected", "success": true }`
**Errors**: `400` `"adminNote is required when rejecting a pricing request"`, `404` `"Pricing change request not found"`, `409` `"Request already reviewed"`.

---

## Admin · Coupons (`/api/v1/admin/coupons`)
Auth: **required**, role `admin` **only**. These are always `scope: 'global'`
— usable on any booking, from any player, at any venue. Owner/venue/slot-scoped
coupons are managed by owners/staff instead (see
[Owner · Coupons](#owner--coupons-apiv1ownercoupons)).

### `GET /`
List all global coupons.

**Response** `200` — `{ "data": { "coupons": [ { "...": "Promotion document" } ] } }`

### `POST /`
Create a platform-wide coupon.

**Body**
```json
{ "code": "WELCOME100", "title": "Welcome Discount", "subtitle": "Flat 100 BDT off on your first turf booking", "discount": 100, "type": "fixed", "maxUses": 1000, "isPublic": true }
```
Same field rules as [Owner · Coupons](#owner--coupons-apiv1ownercoupons) `POST /`, minus `scope`/`venueId`/`slotId` (forced to `scope: 'global'`).

**Response** `201` — `{ "data": { "coupon": { "...": "Promotion document" } }, "message": "Global coupon created" }`

### `PATCH /:couponId`
Edit a global coupon (same fields as create, plus `isActive`, all optional).

**Response** `200` — `{ "data": { "coupon": { "...": "Promotion document" } }, "message": "Coupon updated" }`
**Errors**: `404` `"Coupon not found"`.

### `DELETE /:couponId`
Deletes an unused global coupon.

**Response** `200` — `data: null`, `message: "Coupon deleted"`
**Errors**: `409 COUPON_IN_USE` if `usedCount > 0` — deactivate instead; `404` `"Coupon not found"`.

---

## Admin · Venues (`/api/v1/admin/venues`)
Auth: **required**, role `admin` **only**.

### `GET /`
List all venue grounds registered on the platform across all owners.

**Query Parameters**
| Parameter | Type | Rules | Description |
|---|---|---|---|
| `status` | string | optional | Filter by venue status (`pending`, `active`, `suspended`, `rejected`) |
| `city` | string | optional | Case-insensitive city filter |
| `search` | string | optional | Case-insensitive name filter |
| `page` | number | optional | Default `1` |
| `limit` | number | optional | Default `20` |

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "venues": [
      {
        "_id": "66a1b2c3d4e5f6a7b8c9d0eb",
        "name": "Dhanmondi Turf Arena",
        "city": "Dhaka",
        "status": "active",
        "isApproved": true,
        "dayRate": 1500,
        "nightRate": 2000,
        "rating": 4.8
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 20
  },
  "message": "Success",
  "success": true
}
```

---

### `GET /:venueId`
Retrieve venue document along with all associated pitch configurations.

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "venue": { "_id": "66a1b2c3d4e5f6a7b8c9d0eb", "name": "Dhanmondi Turf Arena", "status": "active" },
    "pitches": [
      { "_id": "66a2c3d4e5f6a7b8c9d0e111", "name": "Pitch A", "format": "7v7", "turfType": "Artificial" }
    ]
  },
  "message": "Success",
  "success": true
}
```
**Errors**: `404` `"Venue not found"`.

---

### `PUT /:venueId/approve`
Approve and publish a venue ground live on the player marketplace (`status: 'active'`, `isApproved: true`).

**Response** `200` — `{ "statusCode": 200, "data": { "venue": { "status": "active", "isApproved": true } }, "message": "Venue approved and is now live", "success": true }`
**Errors**: `404` `"Venue not found"`.

---

### `PUT /:venueId/suspend`
Suspend an active venue ground and hide it from search results (`status: 'suspended'`, `isApproved: false`).

**Body**
```json
{
  "reason": "Safety compliance review required"
}
```
| Field | Type | Rules |
|---|---|---|
| `reason` | string | optional reason appended to venue description |

**Response** `200` — `{ "statusCode": 200, "data": { "venue": { "status": "suspended", "isApproved": false } }, "message": "Venue suspended", "success": true }`
**Errors**: `404` `"Venue not found"`.

---

### `PUT /:venueId/reject`
Reject a pending venue ground registration (`status: 'rejected'`, `isApproved: false`).

**Response** `200` — `{ "statusCode": 200, "data": { "venue": { "status": "rejected", "isApproved": false } }, "message": "Venue rejected", "success": true }`
**Errors**: `404` `"Venue not found"`.

---

### `DELETE /:venueId`
Permanently remove a venue ground, all associated pitches, and unbooked/available slots.

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "removedPitches": 2
  },
  "message": "Venue deleted",
  "success": true
}
```
**Errors**: `404` `"Venue not found"`.

---

## Admin · Bookings (`/api/v1/admin/bookings`)
Auth: **required**, role `admin` **only**.

### `GET /`
Search and filter all match bookings across the entire platform.

**Query Parameters**
| Parameter | Type | Rules | Description |
|---|---|---|---|
| `status` | string | optional | Filter by status (`pending_payment`, `confirmed`, `completed`, `cancelled`) |
| `venueId` | string | optional | Filter by venue ObjectId |
| `search` | string | optional | Search by booking reference or venue name |
| `page` | number | optional | Default `1` |
| `limit` | number | optional | Default `20` |

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "bookings": [
      {
        "_id": "66a1b2c3d4e5f6a7b8c9d0ea",
        "bookingRef": "ET-883921",
        "venueId": "66a1b2c3d4e5f6a7b8c9d0eb",
        "venueName": "Dhanmondi Turf Arena",
        "playerId": "651a2b3c4d5e6f7a8b9c0d99",
        "date": "2026-08-10",
        "totalAmount": 1500,
        "platformFee": 150,
        "ownerPayout": 1350,
        "paymentStatus": "paid",
        "status": "confirmed"
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 20
  },
  "message": "Success",
  "success": true
}
```

---

### `PUT /:bookingId/complete`
Manually mark a confirmed booking as completed and trigger a player review prompt.

**Response** `200` — `{ "statusCode": 200, "data": { "booking": { "status": "completed" } }, "message": "Booking marked as completed", "success": true }`
**Errors**: `404` `"Booking not found"`, `409` `"Only confirmed bookings can be marked completed"`.

---

### `PUT /:bookingId/cancel`
Cancel any booking on behalf of administration.

**Body**
```json
{
  "reason": "Extreme weather closure"
}
```
| Field | Type | Rules |
|---|---|---|
| `reason` | string | optional, defaults to `"Cancelled by admin"` |

**Response** `200` — `{ "statusCode": 200, "data": { "booking": { "status": "cancelled" } }, "message": "Booking cancelled", "success": true }`
**Errors**: `404` `"Booking not found"`.

---

### `PUT /:bookingId/refund`
Mark a paid booking's payment status as refunded (`paymentStatus: 'refunded'`).

**Response** `200` — `{ "statusCode": 200, "data": { "booking": { "paymentStatus": "refunded" } }, "message": "Refund processed", "success": true }`
**Errors**: `400` `"Only paid bookings can be refunded"`, `404` `"Booking not found"`.

---

## Admin · Users (`/api/v1/admin/users`)
Auth: **required**, role `admin` **only**.

### `GET /`
List and manage registered user accounts (players, owners, staff, admins).

**Query Parameters**
| Parameter | Type | Rules | Description |
|---|---|---|---|
| `role` | string | optional | Filter by user role (`player`, `owner`, `staff`, `admin`) |
| `isBlocked` | boolean | optional | Filter by blocked status (`true` / `false`) |
| `search` | string | optional | Search by name, email, phone, or username |
| `page` | number | optional | Default `1` |
| `limit` | number | optional | Default `20` |

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "users": [
      {
        "_id": "651a2b3c4d5e6f7a8b9c0d99",
        "name": "Tanvir Hasan",
        "email": "tanvir@example.com",
        "phone": "01811223344",
        "role": "player",
        "isBlocked": false,
        "createdAt": "2026-06-15T08:00:00.000Z"
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 20
  },
  "message": "Success",
  "success": true
}
```

---

### `GET /:userId`
Fetch complete profile details for a target user.

**Response** `200` — `{ "statusCode": 200, "data": { "user": { "...user profile..." } }, "message": "Success", "success": true }`
**Errors**: `404` `"User not found"`.

---

### `PUT /:userId/block`
Block a user account (`isBlocked: true`). Blocked users are immediately rejected by authentication middleware on all subsequent requests.

**Response** `200` — `{ "statusCode": 200, "data": { "user": { "isBlocked": true } }, "message": "User blocked", "success": true }`
**Errors**: `404` `"User not found"`.

---

### `PUT /:userId/unblock`
Unblock a previously suspended user account (`isBlocked: false`).

**Response** `200` — `{ "statusCode": 200, "data": { "user": { "isBlocked": false } }, "message": "User unblocked", "success": true }`
**Errors**: `404` `"User not found"`.

---

### `POST /`
Directly create a verified user account with pre-assigned role.

**Body**
```json
{
  "name": "Super Admin User",
  "email": "admin@eturf.com",
  "phone": "01700000000",
  "role": "admin"
}
```
| Field | Type | Rules |
|---|---|---|
| `name` | string | required, min 2 chars |
| `email` | string | optional valid email (either `email` or `phone` is required) |
| `phone` | string | optional phone number (either `email` or `phone` is required) |
| `role` | string | enum: `player`, `owner`, `admin`. Defaults to `player` |

**Response** `201`
```json
{
  "statusCode": 201,
  "data": {
    "user": {
      "_id": "66a6f7e8d9c0b1a234567890",
      "name": "Super Admin User",
      "email": "admin@eturf.com",
      "phone": "01700000000",
      "role": "admin",
      "referralCode": "PITCH-XK92-AB",
      "isVerified": true
    }
  },
  "message": "User created",
  "success": true
}
```
**Errors**: `400` `"Either email or phone is required"`.

---

## Admin · Reports & Revenue (`/api/v1/admin/reports`)
Auth: **required**, role `admin` **only**.

### `GET /summary`
Platform-wide financial analytics, commission breakdown, and city-level revenue distribution.

**Query Parameters**
| Parameter | Type | Rules | Description |
|---|---|---|---|
| `period` | string | optional | Timeframe window: `week` (7 days), `month` (30 days), `year` (365 days). Default `month` |

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "period": "month",
    "totals": {
      "totalGrossBookingValue": 2500000,
      "totalCommission": 250000,
      "totalOwnerPayout": 2250000,
      "totalBookings": 1650
    },
    "byCity": [
      {
        "city": "Dhaka",
        "grossBookingValue": 1800000,
        "commission": 180000,
        "bookings": 1200
      },
      {
        "city": "Chittagong",
        "grossBookingValue": 700000,
        "commission": 70000,
        "bookings": 450
      }
    ]
  },
  "message": "Success",
  "success": true
}
```

---

### `GET /export`
Export historical completed transaction records for accounting.

**Query Parameters**
| Parameter | Type | Rules | Description |
|---|---|---|---|
| `from` | string | optional | ISO start date string (e.g., `2026-08-01`) |
| `to` | string | optional | ISO end date string (e.g., `2026-08-31`) |
| `format` | string | optional | `json` (default) or `csv` |

**Response** `200` (JSON format)
```json
{
  "statusCode": 200,
  "data": {
    "transactions": [
      {
        "bookingRef": "ET-883921",
        "venueName": "Dhanmondi Turf Arena",
        "date": "2026-08-05",
        "totalAmount": 1500,
        "platformFee": 150,
        "taxesFees": 0,
        "ownerPayout": 1350,
        "paymentStatus": "paid",
        "status": "confirmed"
      }
    ],
    "total": 1
  },
  "message": "Success",
  "success": true
}
```

If `format=csv`, returns `Content-Type: text/csv` with `Content-Disposition: attachment; filename="transactions.csv"`.

---

## Admin · Refunds (`/api/v1/admin/refunds`)

Auth: **required**, role `admin`.

### `GET /`
List player refund claim applications with search and status queue filtering.

**Query Parameters**
| Parameter | Type | Rules | Description |
|---|---|---|---|
| `status` | string | optional | Filter by claim status (`pending`, `approved`, `rejected`) |
| `search` | string | optional | Search by booking reference, refund reference, player name, or phone |
| `page` | number | optional | Default `1` |
| `limit` | number | optional | Default `20` |

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "refunds": [
      {
        "_id": "66a7b8c9d0e1f2a3b4c5d6e7",
        "refundRef": "RF-994821",
        "bookingId": "66a1b2c3d4e5f6a7b8c9d0ea",
        "bookingRef": "ET-883921",
        "playerId": "651a2b3c4d5e6f7a8b9c0d99",
        "playerName": "Tanvir Hasan",
        "playerPhone": "01811223344",
        "venueName": "Dhanmondi Turf Arena",
        "amount": 1500,
        "reasonCategory": "venue_closed",
        "reasonDetails": "Ground lights failed during match time.",
        "evidencePhotos": [
          "https://res.cloudinary.com/eturf/image/upload/v12345/refund_dark_pitch.jpg"
        ],
        "status": "pending",
        "createdAt": "2026-08-06T11:20:00.000Z"
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 20
  },
  "message": "Success",
  "success": true
}
```

### `GET /:refundId`
Get comprehensive detail view of a refund claim including original booking metadata.

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "refund": {
      "_id": "66a7b8c9d0e1f2a3b4c5d6e7",
      "refundRef": "RF-994821",
      "bookingId": "66a1b2c3d4e5f6a7b8c9d0ea",
      "status": "pending",
      "amount": 1500
    },
    "booking": {
      "_id": "66a1b2c3d4e5f6a7b8c9d0ea",
      "bookingRef": "ET-883921",
      "venueName": "Dhanmondi Turf Arena"
    }
  },
  "message": "Success",
  "success": true
}
```
**Errors**: `404` `"Refund claim not found"`.

### `PUT /:refundId/approve`
Approve player refund claim. Automatically marks payment status as `refunded` and updates booking state.

**Body**
```json
{
  "adminNote": "Verified venue power outage log. Full refund granted."
}
```

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "refund": {
      "_id": "66a7b8c9d0e1f2a3b4c5d6e7",
      "status": "approved",
      "adminNote": "Verified venue power outage log. Full refund granted.",
      "approvedAt": "2026-08-08T10:00:00.000Z"
    }
  },
  "message": "Refund claim approved successfully",
  "success": true
}
```
**Errors**: `404` `"Refund claim not found"`, `409` `"Refund claim already processed"`.

### `PUT /:refundId/reject`
Reject a player refund claim with mandatory administrative justification.

**Body**
```json
{
  "adminNote": "Player arrived 30 minutes after reserved match time."
}
```

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "refund": {
      "_id": "66a7b8c9d0e1f2a3b4c5d6e7",
      "status": "rejected",
      "adminNote": "Player arrived 30 minutes after reserved match time.",
      "rejectedAt": "2026-08-08T10:00:00.000Z"
    }
  },
  "message": "Refund claim rejected",
  "success": true
}
```
**Errors**: `400` `"adminNote is required when rejecting a refund"`, `404` `"Refund claim not found"`.

---

## Admin · Owner Payouts (`/api/v1/admin/payouts`)

Auth: **required**, role `admin`.

### `GET /`
List venue owner settlement calculations, net earnings, and platform commission breakdown.

**Query Parameters**
| Parameter | Type | Rules | Description |
|---|---|---|---|
| `status` | string | optional | Filter by settlement status (`unpaid`, `queued`, `disbursed`) |
| `ownerId` | string | optional | Filter by owner ObjectId |
| `page` | number | optional | Default `1` |
| `limit` | number | optional | Default `20` |

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "payouts": [
      {
        "_id": "66a8c9d0e1f2a3b4c5d6e7f8",
        "payoutRef": "PAY-202607-012",
        "ownerId": "651a2b3c4d5e6f7a8b9c0d1e",
        "ownerName": "Karim Rahman",
        "ownerPhone": "01711223344",
        "venueName": "Dhanmondi Turf Arena",
        "period": "2026-07-01 to 2026-07-31",
        "totalBookings": 45,
        "grossBookingValue": 67500,
        "platformCommission": 10125,
        "netPayoutAmount": 57375,
        "payoutMethod": {
          "type": "bkash",
          "accountNumber": "01711223344"
        },
        "status": "queued",
        "calculatedAt": "2026-08-01T00:00:00.000Z"
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 20
  },
  "message": "Success",
  "success": true
}
```

### `POST /calculate`
Trigger automated platform-wide settlement generation for a targeted date window.

**Body**
```json
{
  "startDate": "2026-07-01",
  "endDate": "2026-07-31"
}
```

**Response** `201`
```json
{
  "statusCode": 201,
  "data": {
    "generatedPayouts": 14,
    "totalNetPayout": 803250
  },
  "message": "Payout calculations completed for target window",
  "success": true
}
```

---

## Admin · Disbursements (`/api/v1/admin/disbursements`)

Auth: **required**, role `admin`.

### `POST /execute`
Batch disburse queued owner payout vouchers via connected MFS (bKash/Nagad) or Bank API integrations.

**Body**
```json
{
  "payoutIds": ["66a8c9d0e1f2a3b4c5d6e7f8"],
  "disbursementGateway": "bkash_merchant",
  "note": "July 2026 Monthly Settlement"
}
```

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "executedCount": 1,
    "totalDisbursedAmount": 57375,
    "transactionVouchers": [
      {
        "payoutId": "66a8c9d0e1f2a3b4c5d6e7f8",
        "trxId": "TRX-BK-99382104",
        "status": "success",
        "disbursedAt": "2026-08-08T10:15:00.000Z"
      }
    ]
  },
  "message": "Batch disbursement completed successfully",
  "success": true
}
```

### `GET /`
Retrieve disbursement execution log vouchers and accounting transaction records.

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "disbursements": [
      {
        "_id": "66a9d0e1f2a3b4c5d6e7f8b1",
        "disbursementRef": "DISB-993810",
        "executedCount": 1,
        "totalDisbursedAmount": 57375,
        "disbursementGateway": "bkash_merchant"
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 20
  },
  "message": "Success",
  "success": true
}
```

---

## Admin · Banner Ads (`/api/v1/admin/ads`)

Auth: **required**, role `admin`.

### `GET /`
List player mobile app hero banners and sponsored turf advertisement campaigns.

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "ads": [
      {
        "_id": "66a9d0e1f2a3b4c5d6e7f8a9",
        "title": "Monsoon Football Carnival 2026",
        "imageUrl": "https://res.cloudinary.com/eturf/image/upload/v1234/carnival_banner.jpg",
        "targetType": "venue",
        "targetId": "66a1b2c3d4e5f6a7b8c9d0eb",
        "position": "home_hero",
        "displayOrder": 1,
        "startDate": "2026-08-01T00:00:00.000Z",
        "endDate": "2026-08-31T23:59:59.000Z",
        "isActive": true
      }
    ]
  },
  "message": "Success",
  "success": true
}
```

### `POST /`
Create a new in-app advertisement banner campaign.

**Body**
```json
{
  "title": "Weekend Off-Peak Discount",
  "imageUrl": "https://res.cloudinary.com/eturf/image/upload/v1234/weekend_banner.jpg",
  "targetType": "external_link",
  "targetUrl": "https://eturf.com/promo/weekend",
  "position": "home_hero",
  "displayOrder": 2,
  "startDate": "2026-08-10T00:00:00.000Z",
  "endDate": "2026-08-20T23:59:59.000Z",
  "isActive": true
}
```

**Response** `201`
```json
{
  "statusCode": 201,
  "data": {
    "ad": {
      "_id": "66a9d0e1f2a3b4c5d6e7f8a9",
      "title": "Weekend Off-Peak Discount",
      "position": "home_hero",
      "isActive": true
    }
  },
  "message": "Banner ad campaign created",
  "success": true
}
```

### `PUT /:adId`
Update banner campaign metadata, position, dates, or active status.

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "ad": {
      "_id": "66a9d0e1f2a3b4c5d6e7f8a9",
      "title": "Weekend Off-Peak Discount - Updated"
    }
  },
  "message": "Ad updated",
  "success": true
}
```
**Errors**: `404` `"Ad campaign not found"`.

### `DELETE /:adId`
Delete or archive an advertisement campaign.

**Response** `200`
```json
{
  "statusCode": 200,
  "data": null,
  "message": "Ad campaign deleted",
  "success": true
}
```

---

## Admin · Broadcast Notifications (`/api/v1/admin/notifications`)

Auth: **required**, role `admin`.

### `POST /broadcast`
Send real-time targeted FCM push notifications to players, owners, or specific regional cities.

**Body**
```json
{
  "title": "Flash Turf Offer!",
  "body": "Get 20% flat discount on all Dhanmondi turfs tonight.",
  "targetAudience": "players",
  "city": "Dhaka"
}
```

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "recipientCount": 1420,
    "deliveredCount": 1395
  },
  "message": "Push notification broadcast sent successfully",
  "success": true
}
```

---

## Admin · Support Disputes (`/api/v1/admin/disputes`)

Auth: **required**, role `admin`.

### `GET /`
List player vs owner dispute tickets.

**Query Parameters**
| Parameter | Type | Rules | Description |
|---|---|---|---|
| `status` | string | optional | `open`, `in_review`, `resolved` |
| `severity` | string | optional | `low`, `medium`, `high`, `critical` |
| `search` | string | optional | Search by reference, subject, or names |
| `page` | number | optional | Default `1` |
| `limit` | number | optional | Default `20` |

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "disputes": [
      {
        "_id": "66ab0e1f2a3b4c5d6e7f8a9b",
        "ticketRef": "DSP-10042",
        "bookingRef": "ET-883921",
        "complainantRole": "player",
        "playerName": "Tanvir Hasan",
        "ownerName": "Karim Rahman",
        "venueName": "Dhanmondi Turf Arena",
        "issueCategory": "facility_quality",
        "subject": "Floodlights went out 20 mins early",
        "status": "in_review",
        "createdAt": "2026-08-07T14:00:00.000Z"
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 20
  },
  "message": "Success",
  "success": true
}
```

### `GET /:disputeId`
Fetch full dispute thread, messages, and evidence files.

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "dispute": {
      "_id": "66ab0e1f2a3b4c5d6e7f8a9b",
      "ticketRef": "DSP-10042",
      "status": "in_review",
      "messages": [
        {
          "messageId": "MSG-99481023",
          "senderName": "Super Admin User",
          "senderRole": "admin",
          "message": "Admin has requested proof of lighting log from venue management.",
          "sentAt": "2026-08-08T09:00:00.000Z"
        }
      ]
    }
  },
  "message": "Success",
  "success": true
}
```

### `PUT /:disputeId/resolve`
Resolve dispute with mandatory decision action.

**Body**
```json
{
  "resolutionAction": "refund_player",
  "resolutionNote": "Partial refund of 500 BDT issued to player due to early light failure."
}
```

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "dispute": {
      "_id": "66ab0e1f2a3b4c5d6e7f8a9b",
      "status": "resolved",
      "resolutionAction": "refund_player",
      "resolutionNote": "Partial refund of 500 BDT issued to player due to early light failure."
    }
  },
  "message": "Dispute resolved",
  "success": true
}
```

### `POST /:disputeId/messages`
Send an official admin response into the dispute conversation.

**Body**
```json
{
  "message": "Admin has requested proof of lighting log from venue management."
}
```

**Response** `201`
```json
{
  "statusCode": 201,
  "data": {
    "messageId": "MSG-99481023"
  },
  "message": "Message posted",
  "success": true
}
```

---

## Admin · Audit Logs (`/api/v1/admin/audit-logs`)

Auth: **required**, role `admin`.

### `GET /`
Searchable administrative security audit trail log.

**Query Parameters**
| Parameter | Type | Rules | Description |
|---|---|---|---|
| `action` | string | optional | Action keyword filter |
| `actorId` | string | optional | Filter by admin user ObjectId |
| `dateFrom` | string | optional | ISO start timestamp |
| `dateTo` | string | optional | ISO end timestamp |
| `page` | number | optional | Default `1` |
| `limit` | number | optional | Default `20` |

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "logs": [
      {
        "_id": "66ac1f2a3b4c5d6e7f8a9b0c",
        "actor": {
          "_id": "66a6f7e8d9c0b1a234567890",
          "name": "Super Admin User",
          "email": "admin@eturf.com",
          "role": "admin"
        },
        "action": "VENUE_SUSPENDED",
        "targetResource": "Venue: Dhanmondi Turf Arena",
        "ipAddress": "103.230.104.12",
        "metadata": { "reason": "Safety review" },
        "timestamp": "2026-08-08T09:30:00.000Z"
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 20
  },
  "message": "Success",
  "success": true
}
```

---

## Admin · Systems Status (`/api/v1/admin/systems-status`)

Auth: **required**, role `admin`.

### `GET /`
Real-time infrastructure performance, database connectivity, and gateway telemetry status.

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "overallStatus": "healthy",
    "uptimeSeconds": 842000,
    "components": [
      { "name": "REST API Server", "status": "operational", "latencyMs": 24 },
      { "name": "MongoDB Database Cluster", "status": "operational", "latencyMs": 8 },
      { "name": "Socket.IO Realtime Server", "status": "operational", "activeConnections": 142 },
      { "name": "bKash Payment Gateway API", "status": "operational", "latencyMs": 180 },
      { "name": "Nagad Payment Gateway API", "status": "operational", "latencyMs": 210 }
    ],
    "recentIncidents": [
      {
        "id": "INC-881",
        "component": "Nagad Payment Gateway API",
        "title": "Elevated latency detected during peak hour",
        "status": "resolved",
        "occurredAt": "2026-08-05T20:15:00.000Z"
      }
    ]
  },
  "message": "Success",
  "success": true
}
```


