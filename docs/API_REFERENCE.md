# eTurf API reference

> Generated from the OpenAPI document by `npm run docs:api`. Do not edit by hand: change `src/docs/openapi/` and regenerate.
> `tests/contract.test.js` fails when this document describes a route the API does not serve, or when a route is missing from it.
> Interactive version: `/docs` (Swagger UI) and `openapi.json`. Hand-written background (envelope, errors, realtime events, jobs) is in `API_DOCUMENTATION.md`.

Base path: `/api/v1` · 198 operations

## Contents

- [Admin - Ads](#admin---ads) (4)
- [Admin - Bookings & Reports](#admin---bookings--reports) (9)
- [Admin - Coupons](#admin---coupons) (4)
- [Admin - Dashboard](#admin---dashboard) (1)
- [Admin - Disbursements](#admin---disbursements) (2)
- [Admin - Disputes](#admin---disputes) (4)
- [Admin - Notifications](#admin---notifications) (1)
- [Admin - Owner Applications](#admin---owner-applications) (5)
- [Admin - Owner Payouts](#admin---owner-payouts) (2)
- [Admin - Payments](#admin---payments) (2)
- [Admin - Platform Settings](#admin---platform-settings) (4)
- [Admin - Refunds](#admin---refunds) (4)
- [Admin - Review Moderation](#admin---review-moderation) (2)
- [Admin - Security Audit Logs](#admin---security-audit-logs) (1)
- [Admin - Systems Health](#admin---systems-health) (1)
- [Admin - User & Venue Management](#admin---user--venue-management) (13)
- [Authentication](#authentication) (9)
- [Owner - Bookings](#owner---bookings) (6)
- [Owner - Coupons](#owner---coupons) (4)
- [Owner - Dashboard & Analytics](#owner---dashboard--analytics) (9)
- [Owner - Grounds](#owner---grounds) (12)
- [Owner - Onboarding](#owner---onboarding) (5)
- [Owner - Payouts & Security](#owner---payouts--security) (18)
- [Owner - Reviews](#owner---reviews) (2)
- [Owner - Slots](#owner---slots) (5)
- [Owner - Staff Management](#owner---staff-management) (20)
- [Player - Bookings](#player---bookings) (7)
- [Player - Friends](#player---friends) (9)
- [Player - Profile](#player---profile) (26)
- [Player - Reviews](#player---reviews) (2)
- [Player - Venues](#player---venues) (4)
- [Public - Ads](#public---ads) (1)

## Admin - Ads

### `GET /admin/ads`

**List Banner Ads**

List player mobile app hero banners and sponsored turf advertisement campaigns.

Auth: Bearer token required

Responses: 200

### `POST /admin/ads`

**Create Banner Ad**

Create a new in-app advertisement banner campaign.

Auth: Bearer token required

Body:

```
title: string
imageUrl: string
targetType: "venue" | "external_link" | "pitch"
targetUrl?: string
position: string
displayOrder: number
startDate: string
endDate: string
isActive: boolean
```

Responses: 201, 400

### `DELETE /admin/ads/{adId}`

**Delete Banner Ad**

Delete or archive an advertisement campaign.

Auth: Bearer token required

Parameters: `adId` (path, required)

Responses: 200, 404

### `PUT /admin/ads/{adId}`

**Update Banner Ad**

Update banner campaign metadata, position, dates, or active status.

Auth: Bearer token required

Parameters: `adId` (path, required)

Responses: 200, 404

## Admin - Bookings & Reports

### `GET /admin/bookings`

**List All Platform Bookings**

Fetches platform-wide player bookings across all turf venues.

Auth: Bearer token required

Responses: 200

### `PUT /admin/bookings/{bookingId}/cancel`

**Force Cancel Booking**

Administrative override to cancel booking.

Auth: Bearer token required

Parameters: `bookingId` (path, required)

Responses: 200

### `PUT /admin/bookings/{bookingId}/complete`

**Force Complete Booking**

Manually marks booking as completed.

Auth: Bearer token required

Parameters: `bookingId` (path, required)

Responses: 200

### `PUT /admin/bookings/{bookingId}/refund`

**Process Administrative Refund**

Initiates financial refund for disputed booking.

Auth: Bearer token required

Parameters: `bookingId` (path, required)

Responses: 200

### `GET /admin/pricing-requests`

**List Owner Pricing Adjustment Requests**

Fetches pending rate change requests submitted by turf owners.

Auth: Bearer token required

Responses: 200

### `PUT /admin/pricing-requests/{requestId}/approve`

**Approve Owner Pricing Adjustment Request**

Approves new rates for turf venue pitches.

Auth: Bearer token required

Parameters: `requestId` (path, required)

Responses: 200

### `PUT /admin/pricing-requests/{requestId}/reject`

**Reject Owner Pricing Adjustment Request**

Rejects pricing adjustment request.

Auth: Bearer token required

Parameters: `requestId` (path, required)

Responses: 200

### `GET /admin/reports/revenue`

**Platform Revenue Analytics & Financial Overview**

Returns gross booking value, platform commission, and net owner payouts.

Auth: Bearer token required

Responses: 200

### `GET /admin/reports/transactions`

**Export Financial Transactions CSV**

Exports itemized transaction log for accounting.

Auth: Bearer token required

Responses: 200

## Admin - Coupons

### `GET /admin/coupons`

**List Global Coupons**

Fetches all platform-wide (scope: global) coupons.

Auth: Bearer token required

Responses: 200, 401, 403

### `POST /admin/coupons`

**Create Global Coupon**

Creates a platform-wide coupon usable on any booking.

Auth: Bearer token required

Body:

```
code: string
title: string
subtitle?: string
discount: number
type: "percentage" | "fixed"
maxUses?: integer
expiresAt?: string
isPublic?: boolean
```

Responses: 201, 400, 401, 403

### `DELETE /admin/coupons/{couponId}`

**Delete Global Coupon**

Deletes an unused global coupon. Coupons with usedCount > 0 must be deactivated instead (409).

Auth: Bearer token required

Parameters: `couponId` (path, required)

Responses: 200, 401, 403, 404, 409

### `PATCH /admin/coupons/{couponId}`

**Update Global Coupon**

Edits a platform-wide coupon.

Auth: Bearer token required

Parameters: `couponId` (path, required)

Body:

```
code?: string
title?: string
subtitle?: string
discount?: number
type?: "percentage" | "fixed"
maxUses?: integer
expiresAt?: string
isPublic?: boolean
isActive?: boolean
```

Responses: 200, 401, 403, 404

## Admin - Dashboard

### `GET /admin/dashboard`

**Platform-wide Executive Metrics**

Returns total platform revenues, venue count, player registrations, and system health status.

Auth: Bearer token required

Responses: 200, 403

## Admin - Disbursements

### `GET /admin/disbursements`

**List Disbursements**

Retrieve disbursement execution log vouchers and accounting transaction records.

Auth: Bearer token required

Parameters: `page` (query), `limit` (query)

Responses: 200

### `POST /admin/disbursements/execute`

**Batch Execute Disbursements**

Batch disburse queued owner payout vouchers via connected MFS or Bank API integrations.

Auth: Bearer token required

Body:

```
payoutIds: string[]
disbursementGateway: "bkash_merchant" | "nagad_b2c" | "beftn_bank"
note?: string
```

Responses: 200, 400, 404

## Admin - Disputes

### `GET /admin/disputes`

**List Support Disputes**

List player vs owner dispute tickets with filtering parameters.

Auth: Bearer token required

Parameters: `status` (query), `severity` (query), `search` (query), `page` (query), `limit` (query)

Responses: 200

### `GET /admin/disputes/{disputeId}`

**Get Dispute Thread Details**

Fetch full dispute thread, messages, and evidence files.

Auth: Bearer token required

Parameters: `disputeId` (path, required)

Responses: 200, 404

### `POST /admin/disputes/{disputeId}/messages`

**Post Dispute Message**

Send an official admin response into the dispute conversation.

Auth: Bearer token required

Parameters: `disputeId` (path, required)

Body:

```
message: string
```

Responses: 201, 400, 404

### `PUT /admin/disputes/{disputeId}/resolve`

**Resolve Dispute Ticket**

Resolve dispute with mandatory decision action and justification note.

Auth: Bearer token required

Parameters: `disputeId` (path, required)

Body:

```
resolutionAction: "refund_player" | "release_payout_to_owner" | "split_settlement"
resolutionNote: string
```

Responses: 200, 400, 404

## Admin - Notifications

### `POST /admin/notifications/broadcast`

**Broadcast Push Notification**

Send real-time targeted FCM push notifications to players, owners, or specific regional cities.

Auth: Bearer token required

Body:

```
title: string
body: string
targetAudience: "all" | "players" | "owners"
city?: string
```

Responses: 200, 400

## Admin - Owner Applications

### `GET /admin/owner-applications`

**List Pending Owner Verification Applications**

Fetches list of pending turf owner onboarding verification requests.

Auth: Bearer token required

Responses: 200, 403

### `GET /admin/owner-applications/{applicationId}`

**Get Owner Verification Application Details**

Returns trade license, NID photos, and business registration details for review.

Auth: Bearer token required

Parameters: `applicationId` (path, required)

Responses: 200

### `PUT /admin/owner-applications/{applicationId}/approve`

**Approve Owner Application**

Approves a turf owner application in one transaction: marks it approved, creates its (pending) venue and promotes the user to owner. 409 ALREADY_APPROVED if it was already approved.

Auth: Bearer token required

Parameters: `applicationId` (path, required)

Body:

```
adminNote?: string
```

Responses: 200

### `PUT /admin/owner-applications/{applicationId}/reject`

**Reject Owner Application**

Rejects an owner application and notifies the applicant with the note (3 to 500 characters, required). 409 ALREADY_APPROVED once approved.

Auth: Bearer token required

Parameters: `applicationId` (path, required)

Body:

```
adminNote: string
```

Responses: 200

### `PUT /admin/owner-applications/{applicationId}/request-modifications`

**Request Application Modification**

Asks the applicant to fix something (note of 3 to 500 characters, required). 409 ALREADY_APPROVED once approved.

Auth: Bearer token required

Parameters: `applicationId` (path, required)

Body:

```
adminNote: string
```

Responses: 200

## Admin - Owner Payouts

### `GET /admin/payouts`

**List Owner Payouts**

List venue owner settlement calculations, net earnings, and platform commission breakdown.

Auth: Bearer token required

Parameters: `status` (query), `ownerId` (query), `page` (query), `limit` (query)

Responses: 200, 401, 403

### `POST /admin/payouts/calculate`

**Calculate Owner Payouts**

Trigger automated platform-wide settlement generation for a targeted date window.

Auth: Bearer token required

Body:

```
startDate: string
endDate: string
```

Responses: 201, 400

## Admin - Payments

### `GET /admin/payment-reviews`

**Payments Waiting to Be Checked**

Bookings where the player submitted a transaction ID, oldest first. amountToVerify is what should have arrived in eTurf's account under that ID. The booking is released automatically when the review window passes.

Auth: Bearer token required

Responses: 200, 403

### `PUT /admin/payment-reviews/{bookingId}/resolve`

**Confirm or Reject a Submitted Payment**

confirm: the money arrived, the booking becomes confirmed and the slot booked. reject: it did not; a reason is required, the player is told, and gets a short window to send a correct ID. 409 NOT_SUBMITTED when no payment is waiting on that booking.

Auth: Bearer token required

Parameters: `bookingId` (path, required)

Body:

```
action: "confirm" | "reject"
note?: string
```

Responses: 200, 400, 403, 404, 409

## Admin - Platform Settings

### `GET /admin/platform-config/payment-settings`

**Read the Online Payment Settings**

The bKash and Nagad numbers players pay into, the note shown beside them, and the hours an admin has to check a submitted payment.

Auth: Bearer token required

Responses: 200, 403

### `PUT /admin/platform-config/payment-settings`

**Set the Online Payment Settings**

Sets the receiving numbers (Bangladesh mobile numbers; leave one empty to stop offering that method), a short instruction note (max 300 characters) and the review window in hours (1 to 168, default 24). With both numbers empty, players cannot book online.

Auth: Bearer token required

Body:

```
bkashNumber: string
nagadNumber: string
instructions?: string
reviewHours?: integer
```

Responses: 200, 400, 403

### `GET /admin/platform-config/points-redemption`

**Read the Rules for Spending Points**

Whether players can spend points on bookings, what a point is worth, and the most of a booking points may cover.

Auth: Bearer token required

Responses: 200, 403

### `PUT /admin/platform-config/points-redemption`

**Set the Rules for Spending Points**

Turns spending on or off (off by default), sets the taka one point is worth (whole number 1 to 1000) and the percent cap per booking (0 to 100). The discount comes out of the platform commission, so it can never exceed it whatever is set here.

Auth: Bearer token required

Body:

```
enabled: boolean
takaPerPoint: integer
maxPercentPerBooking: number
```

Responses: 200, 400, 403

## Admin - Refunds

### `GET /admin/refunds`

**List Refund Claims**

List player refund claim applications with search and status queue filtering.

Auth: Bearer token required

Parameters: `status` (query), `search` (query), `page` (query), `limit` (query)

Responses: 200, 401, 403

### `GET /admin/refunds/{refundId}`

**Get Refund Claim Details**

Get detail view of a refund claim including original booking metadata and evidence.

Auth: Bearer token required

Parameters: `refundId` (path, required)

Responses: 200, 404

### `PUT /admin/refunds/{refundId}/approve`

**Approve Refund Claim**

Approve player refund claim. Automatically marks payment status as refunded.

Auth: Bearer token required

Parameters: `refundId` (path, required)

Body:

```
adminNote?: string
```

Responses: 200, 404, 409

### `PUT /admin/refunds/{refundId}/reject`

**Reject Refund Claim**

Reject a player refund claim with mandatory administrative justification.

Auth: Bearer token required

Parameters: `refundId` (path, required)

Body:

```
adminNote: string
```

Responses: 200, 400, 404

## Admin - Review Moderation

### `GET /admin/review-reports`

**List Reported Review Photos**

The moderation queue: reports about review photos, oldest open first. Filter with ?status=open|actioned|dismissed (default open). Paged with ?page and ?limit (max 100).

Auth: Bearer token required

Responses: 200, 403

### `PUT /admin/review-reports/{reportId}/resolve`

**Resolve a Review Photo Report**

remove_photo takes the photo off the review, deletes the stored image, closes every open report about that photo and tells the author. dismiss closes only this report and keeps the photo. A report that is already handled answers 409 ALREADY_HANDLED.

Auth: Bearer token required

Parameters: `reportId` (path, required)

Body:

```
action: "remove_photo" | "dismiss"
```

Responses: 200, 404, 409

## Admin - Security Audit Logs

### `GET /admin/audit-logs`

**Search Audit Logs**

Searchable administrative security audit trail log.

Auth: Bearer token required

Parameters: `action` (query), `actorId` (query), `dateFrom` (query), `dateTo` (query), `page` (query), `limit` (query)

Responses: 200

## Admin - Systems Health

### `GET /admin/systems-status`

**Get Systems Health Status**

Real-time infrastructure performance, database connectivity, and gateway telemetry status.

Auth: Bearer token required

Responses: 200

## Admin - User & Venue Management

### `GET /admin/users`

**List All Registered Users**

Fetches system-wide users with filter by role (PLAYER, TURF_OWNER, SUPER_ADMIN).

Auth: Bearer token required

Responses: 200

### `POST /admin/users`

**Create User Account (Admin Provisioning)**

Manually provisions a new user or administrator account.

Auth: Bearer token required

Responses: 201

### `DELETE /admin/users/{userId}`

**Delete (soft-delete) a user**

Admin only (requires the second factor). The record is kept; recorded in the audit log.

Auth: Bearer token required

Parameters: `userId` (path, required)

Responses: 200, 401, 403, 404

### `GET /admin/users/{userId}`

**Get User Account Details**

Fetches user profile, active devices, and transaction history.

Auth: Bearer token required

Parameters: `userId` (path, required)

Responses: 200

### `PUT /admin/users/{userId}/block`

**Block / Ban User Account**

Blocks user from accessing platform.

Auth: Bearer token required

Parameters: `userId` (path, required)

Responses: 200

### `PUT /admin/users/{userId}/suspend`

**Suspend a user**

Admin only (requires the second factor). Recorded in the audit log.

Auth: Bearer token required

Parameters: `userId` (path, required)

Responses: 200, 401, 403, 404

### `PUT /admin/users/{userId}/unblock`

**Unblock / Restore User Account**

Restores access for a previously blocked user account.

Auth: Bearer token required

Parameters: `userId` (path, required)

Responses: 200

### `GET /admin/venues`

**List All Platform Venues (Admin Oversight)**

Fetches system-wide venues including pending approval and suspended venues.

Auth: Bearer token required

Responses: 200

### `DELETE /admin/venues/{venueId}`

**Delete Venue Listing**

Permanently removes venue listing.

Auth: Bearer token required

Parameters: `venueId` (path, required)

Responses: 200

### `GET /admin/venues/{venueId}`

**Get Venue Admin Details**

Fetches complete owner metadata, grounds, bookings history, and reports.

Auth: Bearer token required

Parameters: `venueId` (path, required)

Responses: 200

### `PUT /admin/venues/{venueId}/approve`

**Approve Venue Listing**

Approves turf venue for public player search and slot booking.

Auth: Bearer token required

Parameters: `venueId` (path, required)

Responses: 200

### `PUT /admin/venues/{venueId}/reject`

**Reject Venue Listing**

Rejects venue registration application.

Auth: Bearer token required

Parameters: `venueId` (path, required)

Responses: 200

### `PUT /admin/venues/{venueId}/suspend`

**Suspend Venue Listing**

Temporarily suspends venue listing from player discovery due to policy compliance.

Auth: Bearer token required

Parameters: `venueId` (path, required)

Responses: 200

## Authentication

### `POST /auth/admin/verify-totp`

**Admin sign-in step 2: authenticator code**

The email or phone code only returns a 5-minute challenge for an admin. This call exchanges that challenge plus a 6-digit authenticator (TOTP) code for the admin session. 5 wrong codes lock the account for 15 minutes; a code that was already used is rejected. Returns 503 if the server has no TOTP_ENCRYPTION_KEY.

Auth: none

Body:

```
challengeToken: string
code: string
```

Responses: 200, 400, 401, 403

### `PUT /auth/fcm-token`

**Update Device Firebase FCM Push Token (Deprecated)**

Legacy endpoint. Use PUT /api/v1/auth/push-token instead.

Auth: Bearer token required

Body:

```
deviceId: string
platform: "ios" | "android" | "web"
pushToken: string
appVersion?: string
```

Responses: 200, 401

### `POST /auth/logout`

**User Session Logout**

Invalidates active session token and clears registered device push token.

Auth: Bearer token required

Responses: 200, 401

### `POST /auth/phone/send-otp`

**Send SMS Phone Verification OTP**

Dispatches an SMS verification code to the given mobile phone number.

Auth: none

Body:

```
countryCode?: string
phoneNumber: string
targetApp?: "player" | "owner" | "admin"
```

Responses: 200, 400, 429

### `POST /auth/phone/verify-otp`

**Verify Phone OTP & Authenticate**

Validates SMS OTP code and returns authenticated session tokens.

Auth: none

Body:

```
countryCode?: string
phoneNumber: string
otp: string
targetApp?: "player" | "owner" | "admin"
deviceId?: string
platform?: "ios" | "android" | "web"
pushToken?: string
appVersion?: string
referralCode?: string
```

Responses: 200, 400

### `PUT /auth/push-token`

**Register or Update Device Push Token**

Registers or updates active device platform push token (FCM/APNs) for multi-device push notification delivery.

Auth: Bearer token required

Body:

```
deviceId: string
platform: "ios" | "android" | "web"
pushToken: string
appVersion?: string
```

Responses: 200, 401

### `POST /auth/refresh`

**Exchange a refresh token for a new session**

Rotates the refresh token: the presented token stops working and a new access token (1 hour) and refresh token are returned. Presenting an already-used refresh token revokes the whole session. Rate limited per IP.

Auth: none

Body:

```
refreshToken: string
```

Responses: 200, 400, 401

### `POST /auth/send-otp`

**Send Email Verification OTP**

Dispatches a 6-digit verification code to the target email address with resend cooldown limits.

Auth: none

Body:

```
email: string
targetApp?: "player" | "owner" | "admin"
```

Responses: 200, 400, 429, 500

### `POST /auth/verify-otp`

**Verify Email OTP & Authenticate**

Validates the 6-digit email OTP. Creates user if new, updates device session, and issues JWT access & refresh tokens.

Auth: none

Body:

```
email: string
otp: string
targetApp?: "player" | "owner" | "admin"
deviceId?: string
platform?: "ios" | "android" | "web"
pushToken?: string
appVersion?: string
referralCode?: string
```

Responses: 200, 400, 500

## Owner - Bookings

### `GET /owner/bookings`

**List Incoming Player Bookings**

Fetches incoming player bookings with filter by status and date.

Auth: Bearer token required

Responses: 200

### `POST /owner/bookings/{bookingId}/check-in`

**Check In a Booking**

Marks that the players have arrived. Owners, and staff assigned to the venue. Only a confirmed booking dated today (Dhaka time) can be checked in, once: 409 NOT_CONFIRMED, NOT_TODAY or ALREADY_CHECKED_IN otherwise. Status and money do not change. Staff without view_financials get the booking without its money split.

Auth: Bearer token required

Parameters: `bookingId` (path, required)

Responses: 200, 400, 401, 403, 404, 409

### `POST /owner/bookings/{bookingId}/notify`

**Send Push Notification to Booked Player**

Sends custom SMS/FCM reminder push message to booked player.

Auth: Bearer token required

Parameters: `bookingId` (path, required)

Responses: 200

### `GET /owner/bookings/{bookingId}/receipt`

**Generate Booking Printable Receipt**

Returns printable booking invoice receipt for check-in.

Auth: Bearer token required

Parameters: `bookingId` (path, required)

Responses: 200

### `PUT /owner/bookings/{bookingId}/status`

**Update a booking status**

Owners and staff with access to the venue may confirm, complete or cancel a booking. A cancelled booking cannot be revived and an owner cannot set it to refunded. The change is applied in one transaction.

Auth: Bearer token required

Parameters: `bookingId` (path, required)

Body:

```
status?: "confirmed" | "completed" | "cancelled"
paymentStatus?: string
```

Responses: 200, 400, 401, 403, 404, 409

### `POST /owner/bookings/manual`

**Create Manual / Walk-in Offline Booking**

Registers cash walk-in player bookings directly into schedule.

Auth: Bearer token required

Responses: 201

## Owner - Coupons

### `GET /owner/coupons`

**List Owner/Venue/Slot Coupons**

Lists coupons the caller manages. Owner only (staff get 403). Lists all owner-wide coupons of the signed-in owner; pass venueId to also include coupons scoped to that venue/its slots.

Auth: Bearer token required

Parameters: `venueId` (query)

Responses: 200, 400, 401, 403

### `POST /owner/coupons`

**Create Owner/Venue/Slot Coupon**

Creates a coupon scoped to 'owner' (all of the caller's venues), 'venue', or 'slot'. Owner only (staff get 403). Venue and slot scopes require ownership of that venue.

Auth: Bearer token required

Responses: 201, 400, 401, 403, 404

### `DELETE /owner/coupons/{couponId}`

**Delete Owner/Venue/Slot Coupon**

Deletes an unused coupon. Coupons with usedCount > 0 must be deactivated instead (409).

Auth: Bearer token required

Parameters: `couponId` (path, required)

Responses: 200, 401, 403, 404, 409

### `PATCH /owner/coupons/{couponId}`

**Update Owner/Venue/Slot Coupon**

Edits title, discount, usage limit, expiry, visibility, or active status of a coupon the caller manages.

Auth: Bearer token required

Parameters: `couponId` (path, required)

Body:

```
title?: string
subtitle?: string
discount?: number
type?: "percentage" | "fixed"
maxUses?: integer
expiresAt?: string|null
isPublic?: boolean
isActive?: boolean
```

Responses: 200, 400, 401, 403, 404

## Owner - Dashboard & Analytics

### `GET /owner/dashboard`

**Owner Dashboard Metrics & Analytics**

Returns real-time occupancy rates, total revenue, active bookings, and customer statistics.

Auth: Bearer token required

Responses: 200

### `GET /owner/dashboard/recent-bookings`

**Get Recent Incoming Bookings**

Returns latest 5 player bookings for dashboard timeline.

Auth: Bearer token required

Responses: 200

### `GET /owner/notifications`

**Owner notification inbox**

Paginated notifications for the signed-in owner.

Auth: Bearer token required

Parameters: `page` (query), `limit` (query)

Responses: 200, 401, 403

### `PUT /owner/notifications/{id}/read`

**Mark one owner notification as read**

Another owner's notification id returns 404.

Auth: Bearer token required

Parameters: `id` (path, required)

Responses: 200, 401, 403, 404

### `PUT /owner/notifications/read`

**Mark all owner notifications as read**

Marks every unread notification of the signed-in owner as read.

Auth: Bearer token required

Responses: 200, 401, 403

### `GET /owner/reports/summary`

**Get Financial Reports Summary**

Fetches monthly revenue, net payouts, and tax metrics.

Auth: Bearer token required

Responses: 200

### `GET /owner/reports/top-grounds`

**Get Most Popular Grounds Statistics**

Returns occupancy rankings for venue pitches.

Auth: Bearer token required

Responses: 200

### `GET /owner/reports/transactions`

**Get Detailed Transactions Log**

Returns itemized list of all payment transactions.

Auth: Bearer token required

Responses: 200

### `GET /owner/reports/weekly`

**Get Weekly Revenue Chart Data**

Returns daily revenue breakdowns for weekly charts.

Auth: Bearer token required

Responses: 200

## Owner - Grounds

### `GET /owner/grounds`

**List Owner Turf Venues & Grounds**

Fetches all grounds and turf venues managed by the authenticated turf owner.

Auth: Bearer token required

Responses: 200, 401, 403

### `POST /owner/grounds`

**Create Turf Venue**

Registers a new turf venue under owner profile.

Auth: Bearer token required

Responses: 201, 400, 403

### `GET /owner/grounds/{venueId}`

**Get Owner Venue Details**

Fetches specific venue details including courts and pricing.

Auth: Bearer token required

Parameters: `venueId` (path, required)

Responses: 200, 404

### `PUT /owner/grounds/{venueId}`

**Update Owner Venue Information**

Updates description, amenities, operating hours, and location.

Auth: Bearer token required

Parameters: `venueId` (path, required)

Responses: 200

### `PATCH /owner/grounds/{venueId}/cover-image`

**Choose the venue cover image**

The URL must already be one of the venue's own uploaded photos.

Auth: Bearer token required

Parameters: `venueId` (path, required)

Body:

```
coverImage: string
```

Responses: 200, 400, 401, 403, 404

### `DELETE /owner/grounds/{venueId}/photos`

**Delete one venue photo**

Removes the photo from the venue and, if it was the cover image, picks another.

Auth: Bearer token required

Parameters: `venueId` (path, required)

Body:

```
photoUrl: string
```

Responses: 200, 400, 401, 403, 404

### `POST /owner/grounds/{venueId}/photos`

**Upload Venue Photo Gallery**

Uploads up to 6 gallery photos to Cloudinary.

Auth: Bearer token required

Parameters: `venueId` (path, required)

Responses: 200

### `POST /owner/grounds/{venueId}/pitches`

**Add Pitch / Court to Venue**

Adds a new ground pitch to an owner venue.

Auth: Bearer token required

Parameters: `venueId` (path, required)

Body:

```
venueId: string
name: string
type?: "5-a-side" | "7-a-side" | "11-a-side"
surface?: "artificial" | "grass" | "futsal"
defaultDayRate?: number
defaultNightRate?: number
isActive?: boolean
```

Responses: 201

### `DELETE /owner/grounds/{venueId}/pitches/{pitchId}`

**Delete Pitch / Court**

Deletes a pitch from venue.

Auth: Bearer token required

Parameters: `venueId` (path, required), `pitchId` (path, required)

Responses: 200

### `PUT /owner/grounds/{venueId}/pitches/{pitchId}`

**Update Pitch / Court Information**

Updates pitch dimensions, turf type, or pricing.

Auth: Bearer token required

Parameters: `venueId` (path, required), `pitchId` (path, required)

Responses: 200

### `POST /owner/grounds/{venueId}/pricing-requests`

**Submit Pricing Change Request**

Submits a request to admin to update turf peak/off-peak pricing rates.

Auth: Bearer token required

Parameters: `venueId` (path, required)

Responses: 201

### `GET /owner/grounds/pricing-requests/mine`

**List Owner Pricing Change Requests**

Fetches status of submitted pricing adjustment requests.

Auth: Bearer token required

Responses: 200

## Owner - Onboarding

### `GET /owner/onboarding`

**Get Owner Verification Application Status**

Returns current status of trade license and NID verification application.

Auth: Bearer token required

Responses: 200

### `PUT /owner/onboarding/business`

**Submit Business & Trade License Info**

Updates trade license number and registered corporate entity name.

Auth: Bearer token required

Body:

```
nidNumber: string
tradeLicenseNumber: string
businessName: string
businessAddress: string
bankName: string
accountNumber: string
accountHolderName: string
```

Responses: 200

### `POST /owner/onboarding/ground`

**Submit Initial Turf Venue Info during Onboarding**

Submits initial turf details for admin verification.

Auth: Bearer token required

Responses: 201

### `POST /owner/onboarding/identity`

**Submit NID / Passport Document Photos**

Uploads identity verification documents.

Auth: Bearer token required

Responses: 201

### `POST /owner/onboarding/tax-documents`

**Upload TIN / VAT Tax Documents**

Uploads tax documents for corporate compliance.

Auth: Bearer token required

Responses: 201

## Owner - Payouts & Security

### `PUT /owner/payouts/{id}/default`

**Make a payout method the default**

The method must belong to the signed-in owner.

Auth: Bearer token required

Parameters: `id` (path, required)

Responses: 200, 401, 403, 404

### `GET /owner/payouts/balance`

**Available payout balance**

Returns availableBalance, totalSettled and totalProcessing in BDT, computed on the server from recorded bookings and payouts. Never a fixed or fallback number.

Auth: Bearer token required

Responses: 200, 401, 403

### `POST /owner/payouts/bank`

**Add Bank Account for Settlement Payouts**

Registers a bank account for automated settlements.

Auth: Bearer token required

Responses: 201

### `DELETE /owner/payouts/bank/{id}`

**Delete a bank account**

Only the owner's own bank accounts.

Auth: Bearer token required

Parameters: `id` (path, required)

Responses: 200, 401, 403, 404

### `PUT /owner/payouts/bank/{id}`

**Update a bank account**

Partial update of one of the owner's own bank accounts. Account and routing numbers are validated.

Auth: Bearer token required

Parameters: `id` (path, required)

Body:

```
bankName?: string
accountHolderName?: string
accountNumber?: string
routingNumber?: string
branchName?: string
```

Responses: 200, 400, 401, 403, 404

### `GET /owner/payouts/history`

**Payout history**

Paginated list of the owner's payout requests and payments.

Auth: Bearer token required

Parameters: `page` (query), `limit` (query)

Responses: 200, 401, 403

### `GET /owner/payouts/methods`

**List Configured Payout Accounts**

Returns registered bank accounts and MFS mobile wallets.

Auth: Bearer token required

Responses: 200

### `POST /owner/payouts/mfs`

**Add MFS Wallet (bKash/Nagad Merchant)**

Registers mobile banking gateway for payouts.

Auth: Bearer token required

Responses: 201

### `DELETE /owner/payouts/mfs/{id}`

**Delete a mobile-wallet payout method**

Only the owner's own methods.

Auth: Bearer token required

Parameters: `id` (path, required)

Responses: 200, 401, 403, 404

### `PUT /owner/payouts/mfs/{id}`

**Update a mobile-wallet payout method**

Partial update of one of the owner's own bKash, Nagad or Upay numbers.

Auth: Bearer token required

Parameters: `id` (path, required)

Body:

```
type?: "bkash" | "nagad" | "upay"
mfsPhone?: string
```

Responses: 200, 400, 401, 403, 404

### `POST /owner/payouts/request`

**Request a payout**

Creates a pending request for admin review. The amount is capped by the server-computed balance (whole taka, minimum applies) and the destination must be one of the owner's verified payout methods; destination details are copied from the server's records, never from the request.  Overlapping requests cannot overdraw the balance.

Auth: Bearer token required

Body:

```
amount: integer
destination: string
method?: string
notes?: string
```

Responses: 200, 201, 400, 401, 403, 409

### `GET /owner/payouts/schedule`

**Get Automated Payout Settlement Schedule**

Returns upcoming payout dates and pending balance.

Auth: Bearer token required

Responses: 200

### `GET /owner/security`

**Owner security settings**

Two-factor and biometric preferences of the signed-in owner.

Auth: Bearer token required

Responses: 200, 401, 403

### `PUT /owner/security/2fa`

**Turn the two-factor preference on or off**

Stores the preference on the account.

Auth: Bearer token required

Body:

```
enabled: boolean
```

Responses: 200, 400, 401, 403

### `PUT /owner/security/biometric`

**Turn the biometric lock preference on or off**

Stores the preference on the account.

Auth: Bearer token required

Body:

```
enabled: boolean
```

Responses: 200, 400, 401, 403

### `GET /owner/security/devices`

**List signed-in devices**

Devices registered for the signed-in owner.

Auth: Bearer token required

Responses: 200, 401, 403

### `DELETE /owner/security/devices/{deviceId}`

**Sign out one device**

Revokes the device and the sessions that belong to it.

Auth: Bearer token required

Parameters: `deviceId` (path, required)

Responses: 200, 401, 403, 404

### `POST /owner/security/devices/revoke-all`

**Sign out all devices**

Revokes every device and session of the signed-in owner.

Auth: Bearer token required

Responses: 200, 401, 403

## Owner - Reviews

### `GET /owner/reviews/{venueId}`

**List Venue Reviews**

Fetches paginated player reviews for a venue owned/managed by the authenticated user.

Auth: Bearer token required

Parameters: `venueId` (path, required), `page` (query), `limit` (query)

Responses: 200, 401, 403, 404

### `POST /owner/reviews/{venueId}/{reviewId}/respond`

**Respond to a Player Review**

Adds or updates the owner/staff reply to a player review on this venue.

Auth: Bearer token required

Parameters: `venueId` (path, required), `reviewId` (path, required)

Body:

```
comment: string
```

Responses: 200, 400, 401, 403, 404

## Owner - Slots

### `GET /owner/slots`

**List Owner Operating Slots**

Fetches configured time slots across grounds for specified dates.

Auth: Bearer token required

Responses: 200

### `POST /owner/slots`

**Create Single Time Slot**

Creates an individual time slot for a ground pitch.

Auth: Bearer token required

Responses: 201

### `DELETE /owner/slots/{slotId}`

**Delete Operating Slot**

Removes an unbooked operating slot.

Auth: Bearer token required

Parameters: `slotId` (path, required)

Responses: 200

### `PUT /owner/slots/{slotId}`

**Update Slot Price or Status**

Modifies pricing or locks slot for maintenance.

Auth: Bearer token required

Parameters: `slotId` (path, required)

Responses: 200

### `POST /owner/slots/bulk`

**Bulk Generate Time Slots**

Auto-generates daily operating time slots based on opening hours.

Auth: Bearer token required

Responses: 201

## Owner - Staff Management

### `GET /owner/staff`

**List Hired Staff Members**

Fetches all staff members hired by the calling turf owner.

Auth: Bearer token required

Responses: 200, 401, 403

### `POST /owner/staff`

**Invite staff**

Creates a pending invitation for the venue in the body (venueId), or for the owner's oldest venue when none is given. It takes effect only after the invited user accepts it.

Auth: Bearer token required

Body:

```
email: string
name: string
phone?: string
permissions?: string[]
```

Responses: 201, 400, 401, 403, 404, 409

### `DELETE /owner/staff/{staffId}`

**Remove a staff member**

Removes this owner's assignments of the user. The user goes back to the player role when they have no other active or pending assignment. A staff id that has no assignment from the signed-in owner returns 404.

Auth: Bearer token required

Parameters: `staffId` (path, required)

Responses: 200, 401, 403, 404

### `GET /owner/staff/{staffId}`

**Get one staff member**

Only staff assigned to the signed-in owner's venues; anyone else returns 404.

Auth: Bearer token required

Parameters: `staffId` (path, required)

Responses: 200, 401, 403, 404

### `PUT /owner/staff/{staffId}/permissions`

**Change a staff member's permissions**

Replaces the delegated permissions. Financial reports need view_financials; payouts stay owner-only.

Auth: Bearer token required

Parameters: `staffId` (path, required)

Body:

```
permissions: string[]
```

Responses: 200, 400, 401, 403, 404

### `PUT /owner/staff/{staffId}/status`

**Suspend or reactivate a staff member**

Suspended staff lose access immediately.

Auth: Bearer token required

Parameters: `staffId` (path, required)

Body:

```
status: "active" | "suspended"
```

Responses: 200, 400, 401, 403, 404

### `GET /owner/staff/{venueId}/staff`

**List staff of a venue (alias)**

Alias of GET /owner/staff/venues/{venueId}, kept for older clients.

Auth: Bearer token required

Parameters: `venueId` (path, required)

Responses: 200, 401, 403, 404

### `POST /owner/staff/{venueId}/staff`

**Invite staff to a venue (alias)**

Alias of POST /owner/staff/venues/{venueId}.

Auth: Bearer token required

Parameters: `venueId` (path, required)

Body:

```
email: string
name: string
phone?: string
permissions?: string[]
```

Responses: 201, 400, 401, 403, 404, 409

### `DELETE /owner/staff/{venueId}/staff/{staffId}`

**Remove venue staff (alias)**

Alias of DELETE /owner/staff/venues/{venueId}/{staffId}.

Auth: Bearer token required

Parameters: `venueId` (path, required), `staffId` (path, required)

Responses: 200, 401, 403, 404

### `GET /owner/staff/{venueId}/staff/{staffId}`

**Get a venue staff member (alias)**

Alias of GET /owner/staff/venues/{venueId}/{staffId}.

Auth: Bearer token required

Parameters: `venueId` (path, required), `staffId` (path, required)

Responses: 200, 401, 403, 404

### `PUT /owner/staff/{venueId}/staff/{staffId}/permissions`

**Change venue staff permissions (alias)**

Alias of PUT /owner/staff/venues/{venueId}/{staffId}/permissions.

Auth: Bearer token required

Parameters: `venueId` (path, required), `staffId` (path, required)

Body:

```
permissions: string[]
```

Responses: 200, 400, 401, 403, 404

### `PUT /owner/staff/{venueId}/staff/{staffId}/status`

**Suspend or reactivate venue staff (alias)**

Alias of PUT /owner/staff/venues/{venueId}/{staffId}/status.

Auth: Bearer token required

Parameters: `venueId` (path, required), `staffId` (path, required)

Body:

```
status: "active" | "suspended"
```

Responses: 200, 400, 401, 403, 404

### `GET /owner/staff/me`

**My staff access**

For a staff member: each venue they have an active assignment for, with the permissions granted on it. Owners get their own venues. Used by the app to decide which screens to show; the server enforces the same rules on every request.

Auth: Bearer token required

Responses: 200, 401, 403

### `GET /owner/staff/permissions`

**List Available Staff Permission Tokens**

Returns the full dictionary of permission keys, human-readable labels, and operational scope descriptions.

Auth: Bearer token required

Responses: 200

### `GET /owner/staff/venues/{venueId}`

**List Venue Staff Assignments**

Lists all active, invited, or suspended staff assignments for a specific venue.

Auth: Bearer token required

Parameters: `venueId` (path, required)

Responses: 200

### `POST /owner/staff/venues/{venueId}`

**Invite / Assign Staff to Venue**

Creates a venue-scoped StaffAssignment for a staff member with explicit permission tokens.

Auth: Bearer token required

Parameters: `venueId` (path, required)

Body:

```
email: string
name: string
phone?: string
permissions?: string[]
```

Responses: 201, 400, 409

### `DELETE /owner/staff/venues/{venueId}/{staffId}`

**Revoke Staff Venue Assignment**

Revokes staff assignment for this venue. If no other active assignments remain, demotes user account back to player role.

Auth: Bearer token required

Parameters: `venueId` (path, required), `staffId` (path, required)

Responses: 200, 404

### `GET /owner/staff/venues/{venueId}/{staffId}`

**Get Venue Staff Assignment Details**

Fetches profile, venue assignment details, and active delegated permissions of a single staff member.

Auth: Bearer token required

Parameters: `venueId` (path, required), `staffId` (path, required)

Responses: 200, 404

### `PUT /owner/staff/venues/{venueId}/{staffId}/permissions`

**Update Staff Delegated Permissions**

Replaces active permission tokens for a staff member at this venue.

Auth: Bearer token required

Parameters: `venueId` (path, required), `staffId` (path, required)

Body:

```
permissions: string[]
```

Responses: 200, 404

### `PUT /owner/staff/venues/{venueId}/{staffId}/status`

**Update Staff Assignment Status**

Activates or suspends a staff member assignment for a venue.

Auth: Bearer token required

Parameters: `venueId` (path, required), `staffId` (path, required)

Body:

```
status: "active" | "suspended"
```

Responses: 200, 404

## Player - Bookings

### `GET /bookings`

**List Player Bookings History**

Retrieves booking history for the logged-in player.

Auth: Bearer token required

Responses: 200, 401

### `POST /bookings`

**Create & Reserve Slot Booking**

Holds a slot for the player and creates the booking, unpaid. Players pay online by bKash or Nagad (cash is only for walk-ins an owner enters; card waits for a payment gateway). 409 PAYMENT_NOT_CONFIGURED when that method has no receiving number set up. The response carries depositAmount (to pay online now) and balanceDue (cash at the ground): a venue set to "half" takes about half online, never less than eTurf's commission. After paying, send the transaction ID to POST /bookings/{bookingId}/pay.

Auth: Bearer token required

Body:

```
slotId: string
paymentMethod: "bkash" | "nagad"
couponCode?: string
usePoints?: boolean
```

Responses: 201, 400, 401, 409

### `GET /bookings/{bookingId}`

**Get Booking Receipt & Status**

Fetches detailed receipt and QR code for a specific booking.

Auth: Bearer token required

Parameters: `bookingId` (path, required)

Responses: 200, 401, 404

### `PUT /bookings/{bookingId}/cancel`

**Cancel Player Booking**

Cancels an upcoming booking and releases locked slots according to cancellation policy.

Auth: Bearer token required

Parameters: `bookingId` (path, required)

Responses: 200, 401

### `POST /bookings/{bookingId}/pay`

**Submit the Online Payment**

The player has sent the deposit by bKash or Nagad and gives the transaction ID. This does NOT confirm the booking: the payment is marked "submitted" and an admin checks the ID against the money received (see /admin/payment-reviews). The slot stays held for the review window. 409 TRX_ID_USED when that ID already backs another booking; 409 ALREADY_SUBMITTED when another ID is already waiting; 409 PAYMENT_EXPIRED when the payment window has closed. Sending the same ID twice is accepted.

Auth: Bearer token required

Parameters: `bookingId` (path, required)

Body:

```
trxId: string
```

Responses: 200, 400, 401, 404, 409

### `GET /bookings/payment-instructions`

**Where to Send the Online Payment**

The bKash / Nagad numbers players send their deposit to, the note to show beside them, and how long a submitted payment may wait for checking. Only methods with a number set up are listed; an empty list means online booking is switched off.

Auth: Bearer token required

Responses: 200, 401

### `POST /bookings/validate-coupon`

**Validate a Coupon Code Against a Slot**

Checks a coupon code against a specific slot before checkout and returns the discount preview. Accepts global, owner-wide, venue-scoped, and slot-scoped coupons.

Auth: Bearer token required

Body:

```
slotId: string
code: string
```

Responses: 200, 400, 401, 404

## Player - Friends

### `GET /friends`

**List Player Friends**

Returns list of connected player friends.

Auth: Bearer token required

Responses: 200

### `DELETE /friends/{friendshipId}`

**Remove Friend**

Removes a connected friend.

Auth: Bearer token required

Parameters: `friendshipId` (path, required)

Responses: 200

### `PUT /friends/{friendshipId}/accept`

**Accept Friend Request**

Accepts an incoming friend request.

Auth: Bearer token required

Parameters: `friendshipId` (path, required)

Responses: 200

### `DELETE /friends/{friendshipId}/block`

**Unblock a user**

Only the user who placed the block can remove it.

Auth: Bearer token required

Parameters: `friendshipId` (path, required)

Responses: 200, 400, 401, 403, 404

### `PUT /friends/{friendshipId}/decline`

**Decline Friend Request**

Declines an incoming friend request.

Auth: Bearer token required

Parameters: `friendshipId` (path, required)

Responses: 200

### `POST /friends/block/{userId}`

**Block a user**

Creates or updates the friendship record as blocked by the caller. Blocking yourself or an unknown user is rejected, and it never overwrites a block the other user placed.

Auth: Bearer token required

Parameters: `userId` (path, required)

Responses: 200, 400, 401, 403, 404

### `GET /friends/lookup`

**Find a Player by Referral Code**

Finds an active player by their referral code (PITCH-XXXX-XX) so you can send them a friend request. Returns only name, photo and city, plus your relationship with them (none, friends, request_sent, request_received). A code that does not exist, a player who blocked you, one you blocked and an inactive account all answer 404. Your own code answers 400. Limited to 30 lookups per 15 minutes.

Auth: Bearer token required

Parameters: `code` (query, required)

Responses: 200

### `POST /friends/request/{userId}`

**Send Friend Request**

Sends a match connection request to another active player. A blocked pair answers 404 like an unknown user. Limited to 30 requests per hour.

Auth: Bearer token required

Parameters: `userId` (path, required)

Responses: 200

### `GET /friends/requests`

**List Pending Friend Requests**

Returns incoming and outgoing pending friend requests.

Auth: Bearer token required

Responses: 200

## Player - Profile

### `GET /profile`

**Get Authenticated Player Profile**

Fetches user details and match statistics for authenticated profile.

Auth: Bearer token required

Responses: 200, 401

### `PUT /profile`

**Update Profile Details**

Updates full name and general player preferences.

Auth: Bearer token required

Body:

```
fullName?: string
```

Responses: 200, 401

### `POST /profile/avatar`

**Upload Profile Avatar Image**

Uploads avatar image to Cloudinary and updates user profile.

Auth: Bearer token required

Responses: 200, 401

### `PUT /profile/email/confirm`

**Confirm an email change**

Verifies the code sent to the new address and switches the account email. Wrong codes are counted and the code is locked after 5 tries.

Auth: Bearer token required

Body:

```
email: string
otp: string
```

Responses: 200, 400, 401, 409

### `POST /profile/email/request-otp`

**Start an email change**

Sends a 6-digit code to the NEW address. The email can only be changed by proving ownership of the new address; it is no longer accepted in the profile update. Rate limited and cooldown-protected.

Auth: Bearer token required

Body:

```
email: string
```

Responses: 200, 400, 401, 409

### `GET /profile/favorites`

**Get Favorite Venues**

Returns list of player bookmarked turf venues.

Auth: Bearer token required

Responses: 200

### `DELETE /profile/favorites/{venueId}`

**Remove Venue from Favorites**

Removes venue from saved favorites list.

Auth: Bearer token required

Parameters: `venueId` (path, required)

Responses: 200

### `POST /profile/favorites/{venueId}`

**Add Venue to Favorites**

Bookmarks a turf venue to favorites.

Auth: Bearer token required

Parameters: `venueId` (path, required)

Responses: 200

### `GET /profile/milestones`

**Get Player Achievement Milestones**

Fetches badges, matches played, and player stats.

Auth: Bearer token required

Responses: 200

### `GET /profile/notifications`

**Get User Notifications**

Fetches in-app notifications for bookings, match invites, and system updates.

Auth: Bearer token required

Responses: 200

### `PUT /profile/notifications/{id}/read`

**Mark one of my notifications as read**

Only the owner of the notification can mark it; another user's notification id returns 404.

Auth: Bearer token required

Parameters: `id` (path, required)

Responses: 200, 401, 404

### `PUT /profile/notifications/read`

**Mark Notifications as Read**

Marks all or selected notifications as read.

Auth: Bearer token required

Responses: 200

### `GET /profile/offers`

**Get Promotional Offers & Discounts**

Returns publicly listed active promo codes. Always includes global offers; pass venueId to also include that venue's owner-wide, venue-scoped, and slot-scoped public coupons.

Auth: Bearer token required

Parameters: `venueId` (query)

Responses: 200

### `PUT /profile/phone/confirm`

**Confirm Phone Update**

Verifies SMS OTP and binds new phone number to account.

Auth: Bearer token required

Body:

```
phoneNumber: string
otp: string
```

Responses: 200, 401

### `POST /profile/phone/request-otp`

**Request Phone Update OTP**

Sends SMS code to verify new phone number change.

Auth: Bearer token required

Body:

```
phoneNumber: string
```

Responses: 200, 401

### `GET /profile/points-redemption`

**Preview Spending Points on a Booking**

For a booking price (after any coupon), shows whether spending points is on, how many points the player holds, how many would be used and what it saves. It uses the same calculation as the booking, so the number shown is the number charged; the booking re-checks everything.

Auth: Bearer token required

Parameters: `price` (query, required)

Responses: 200, 400, 401

### `GET /profile/referral`

**Get Player Referral Code & Rewards**

Returns referral code and earned wallet credits.

Auth: Bearer token required

Responses: 200

### `GET /profile/security`

**Get Security Settings**

Returns 2FA status, biometric status, and active devices count.

Auth: Bearer token required

Responses: 200, 401

### `PUT /profile/security/2fa`

**Toggle Two-Factor Authentication**

Enables or disables 2FA security prompt upon login.

Auth: Bearer token required

Body:

```
enabled: boolean
```

Responses: 200

### `PUT /profile/security/biometric`

**Turn the app biometric lock on or off**

Stores the preference on the account. The lock itself is enforced on the device.

Auth: Bearer token required

Body:

```
enabled: boolean
```

Responses: 200, 400, 401

### `GET /profile/security/devices`

**List Active Login Sessions / Devices**

Retrieves all active mobile and web login sessions.

Auth: Bearer token required

Responses: 200

### `DELETE /profile/security/devices/{deviceId}`

**Revoke Device Session**

Logs out and revokes access for a specific device session.

Auth: Bearer token required

Parameters: `deviceId` (path, required)

Responses: 200

### `POST /profile/security/devices/revoke-all`

**Revoke All Active Sessions**

Logs out all active sessions except current device.

Auth: Bearer token required

Responses: 200

### `GET /profile/staff-invitations`

**List my pending staff invitations**

Venues whose owners invited the signed-in user to join their staff. Invitations are opt-in: nothing takes effect until the user accepts.

Auth: Bearer token required

Responses: 200, 401

### `POST /profile/staff-invitations/{assignmentId}/accept`

**Accept a staff invitation**

Activates the assignment and switches the user to the staff role for that venue. Only the invited user can accept.

Auth: Bearer token required

Parameters: `assignmentId` (path, required)

Responses: 200, 400, 401, 403, 404

### `POST /profile/staff-invitations/{assignmentId}/decline`

**Decline a staff invitation**

Removes the pending invitation. Only the invited user can decline.

Auth: Bearer token required

Parameters: `assignmentId` (path, required)

Responses: 200, 400, 401, 403, 404

## Player - Reviews

### `POST /reviews`

**Submit Venue Review**

Reviews a completed booking of yours (one review per booking). Send JSON, or multipart/form-data when attaching photos: up to 3 images (JPEG, PNG, WEBP or HEIC, 10 MB each, checked by content). The five ratings are whole stars 1 to 5; the comment is at most 1000 characters. The review shows your name and profile photo. Limited to 20 per hour.

Auth: Bearer token required

Body:

```
bookingId: string
authenticityRating: integer
visibilityRating: integer
hygieneRating: integer
facilityRating: integer
serviceRating: integer
comment?: string
```

Responses: 201, 401

### `POST /reviews/{reviewId}/photos/report`

**Report a Review Photo**

Flags one photo on someone else's review for an admin to look at (inappropriate, not this venue, personal information, spam, other). The photo must be on that review, you cannot report your own review, and each photo can be reported once per person (409 ALREADY_REPORTED). Limited to 15 per hour.

Auth: Bearer token required

Parameters: `reviewId` (path, required)

Body:

```
photoUrl: string
reason: "inappropriate" | "not_this_venue" | "personal_info" | "spam" | "other"
note?: string
```

Responses: 201, 400, 401, 404

## Player - Venues

### `GET /venues`

**Search & List Turf Venues**

Search turf venues by location, amenity filters, date availability, and price range.

Auth: none

Parameters: `city` (query), `minRating` (query), `sort` (query), `lat` (query), `lng` (query), `radius` (query), `amenities` (query), `date` (query), `time` (query), `format` (query), `page` (query), `limit` (query)

Responses: 200, 400

### `GET /venues/{venueId}`

**Get Venue Details by ID**

Fetches comprehensive details for a specific venue, including grounds, pricing, amenities, and location.

Auth: none

Parameters: `venueId` (path, required)

Responses: 200, 404

### `GET /venues/{venueId}/reviews`

**Get Venue Ratings & Reviews**

Retrieves player feedback, ratings, and comments for a turf venue.

Auth: none

Parameters: `venueId` (path, required)

Responses: 200

### `GET /venues/{venueId}/slots`

**Get Venue Available Slots**

Retrieves operating slots for all grounds under the venue for a given date.

Auth: none

Parameters: `venueId` (path, required), `date` (query)

Responses: 200, 404

## Public - Ads

### `GET /ads`

**List Live Ads**

The ads the app may show now: active, inside their dates, for one placement (?position=, default home_hero), in the admin's order, at most 10. Public. Only title, image, target and https link are returned; an ad whose link or target is unusable is left out.

Auth: none

Parameters: `position` (query)

Responses: 200

