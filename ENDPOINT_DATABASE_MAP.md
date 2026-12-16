# eTurf API Endpoints & Database Mapping

> **Status (ET-079, 2026-12-15): PARTIALLY ACCURATE.** The model sections and ER diagram were checked against `src/models` and the background-job section was corrected, but individual endpoint rows in section 3 predate several changes (money in whole taka, sessions and refresh tokens, admin second factor, opt-in staff invitations, venue scoping for staff, the `PlatformConfig` and `AuditLog` additions). **For the route list use the generated `docs/API_REFERENCE.md` and `contract/routes.json`.** Fields added since this map was written: `User.adminTotp` (encrypted TOTP secret, last used step, failed attempts, lock), `Otp` hashed code and attempt counters, `Slot` and `AuditLog` compound indexes, and the `Session` collection (section 2.26).

This document provides a comprehensive mapping of all Express REST API endpoints in the eTurf backend to their corresponding database models and collections, along with full schema details and an Entity-Relationship (ER) model.

---

## 1. Database Relationship Map (ER Diagram)

The following diagram visualizes the MongoDB collections (Mongoose models) and how they reference one another via their ObjectIds.

```mermaid
erDiagram
    User ||--o{ Booking : "makes (playerId)"
    User ||--o{ Device : "registers (userId)"
    User ||--o{ Friendship : "participates (participants, requestedBy, blockedBy)"
    User ||--o{ Notification : "receives (userId)"
    User ||--o{ OwnerApplication : "submits (ownerId, reviewedBy)"
    User ||--o{ PayoutMethod : "configures (ownerId)"
    User ||--o{ PointHistory : "earns / redeems (userId)"
    User ||--o{ PricingChangeRequest : "requests (ownerId, reviewedBy)"
    User ||--o{ Referral : "refers / is referred (referrerUid, refereeUid)"
    User ||--o{ Review : "writes (playerId)"
    User ||--o{ Slot : "reserves (reservedBy)"
    User ||--o{ StaffAssignment : "assigned as staff (staffId, invitedBy)"
    User ||--o{ Venue : "owns (ownerId)"
    
    Venue ||--o{ Pitch : "contains (venueId)"
    Venue ||--o{ Slot : "hosts (venueId)"
    Venue ||--o{ Booking : "receives (venueId)"
    Venue ||--o{ Review : "gets reviewed (venueId)"
    Venue ||--o{ OwnerApplication : "created from (createdVenueId)"
    Venue ||--o{ PricingChangeRequest : "affects (venueId)"
    Venue ||--o{ StaffAssignment : "has assigned staff (venueId)"
    
    Pitch ||--o{ Slot : "has slots (pitchId)"
    Pitch ||--o{ Booking : "booked on (pitchId)"
    
    Slot ||--|| Booking : "linked to (bookingId)"
    
    Booking ||--|| Review : "has review (bookingId)"
    Booking ||--o{ PointHistory : "triggers reward (bookingId)"
```

---

## 2. Database Models & Schema Definitions

Here is a detailed specification of each database model (`src/models/*.ts`) including key fields and their references.

### 2.1 User Model (`User`)
Represents identity, auth, and account credentials for players, owners, staff, and admins.
* **`firebaseUid`** (`String`): Unique identifier from Firebase Auth (nullable, indexed).
* **`phone`** (`String`): Unique phone number in E.164 format.
* **`phoneVerified`** (`Boolean`): Defaults to `false`.
* **`name`** (`String`): User's full name.
* **`username`** (`String`): Lowercase, trimmed, unique username.
* **`avatar`**: Object containing `publicId` (Cloudinary ID) and `url` (CDN link).
* **`email`** (`String`): Unique, lowercase email.
* **`role`** (`String`): `'player' | 'owner' | 'staff' | 'admin'`. Defaults to `'player'`.
* **`status`** (`String`): `'active' | 'blocked' | 'suspended' | 'pending' | 'deleted'`. Replaces `isBlocked`.
* **`city`** (`String`): Location city.
* **`address`**: Object containing `street`, `area`, `city`, `landmark`, `country`.
* **`location`**: Geospatial index (`Point` coordinates `[longitude, latitude]`).
* **`isVerified`** (`Boolean`): Platform verification status.
* **`deletedAt`** (`Date`): Soft-delete timestamp (nullable).
* **`referralCode`** (`String`): Unique code generated for referral system.
* **`referredBy`** (`ObjectId` → `User`): Who referred this user.
* **`totalPoints`** (`Number`): Cached points total (source of truth is `PointHistory`).
* **`totalBookings`** (`Number`): Cached count of confirmed bookings.
* **`lastSeen`** (`Date`): Last API activity timestamp.
* **`lastLoginAt`** (`Date`): Last successful login timestamp.
* **`loginCount`** (`Number`): Login count tracker.
* **`favorites`** (`ObjectId[]` → `Venue`): Bookmarked venues.
* **`twoFaEnabled`** (`Boolean`): 2-Factor auth flag.
* **`biometricEnabled`** (`Boolean`): Mobile biometrics flag.

### 2.2 Venue Model (`Venue`)
Represents turf complexes owned by an owner.
* **`ownerId`** (`ObjectId` → `User`): The owner.
* **`name`** (`String`): Venue name.
* **`description`** (`String`): Details.
* **`address`** (`String`): Physical address.
* **`addressDetails`**: `street`, `area`, `city`, `landmark`.
* **`location`**: Geospatial index (`Point` coordinates `[longitude, latitude]`).
* **`city`** (`String`): Location city (indexed).
* **`coverImage`** (`String`): Cloudinary cover photo URL.
* **`images`** (`String[]`): Additional photos.
* **`amenities`** (`String[]`): List of features (e.g. Washroom, Parking).
* **`dayRate`** (`Number`): Base hourly daytime fee.
* **`nightRate`** (`Number`): Base hourly nighttime fee.
* **`avgRating`** (`Number`): Overall review average.
* **`avgAuthenticityRating` | `avgVisibilityRating` | `avgHygieneRating` | `avgFacilityRating` | `avgServiceRating`**: Breakdown criteria ratings (1-5).
* **`totalReviews`** (`Number`): Count of reviews.
* **`status`** (`String`): `'pending' | 'active' | 'suspended' | 'rejected'`.
* **`isApproved`** (`Boolean`): Approval status.
* **`paymentPolicy`** (`String`): `'full'` (default) or `'half'`: how players pay for this venue. Owner only.
* **`pitchCount`** (`Number`): Number of pitches inside the venue.
* **`occupancyRate`** (`Number`): Statistics calculations.
* **`totalRevenue`** (`Number`): Statistics calculations.

### 2.3 Pitch Model (`Pitch`)
Individual playing fields within a venue.
* **`venueId`** (`ObjectId` → `Venue`): Parent venue.
* **`name`** (`String`): Pitch designation (e.g., "Pitch A").
* **`type`** (`String`): `'5-a-side' | '7-a-side' | '11-a-side'`.
* **`surface`** (`String`): `'artificial' | 'grass' | 'futsal'`.
* **`defaultDayRate`** (`Number`): Daytime hourly price for this specific pitch.
* **`defaultNightRate`** (`Number`): Nighttime hourly price for this specific pitch.
* **`isActive`** (`Boolean`): Availability flag.

### 2.4 Slot Model (`Slot`)
Hourly schedules available for booking.
* **`pitchId`** (`ObjectId` → `Pitch`): Associated pitch.
* **`venueId`** (`ObjectId` → `Venue`): Associated venue.
* **`date`** (`String`): Date in `YYYY-MM-DD` format.
* **`startTime`** (`String`): Start time (e.g., `"14:00"`).
* **`endTime`** (`String`): End time (e.g., `"15:00"`).
* **`durationMinutes`** (`Number`): defaults to 60.
* **`price`** (`Number`): Hourly rate (factors day/night rates).
* **`isNightRate`** (`Boolean`): If slot is after sunset.
* **`status`** (`String`): `'available' | 'booked' | 'reserved' | 'inactive'`.
* **`bookingId`** (`ObjectId` → `Booking`): Associated booking if status is `booked`.
* **`reservedUntil`** (`Date`): Lock expiry timestamp for pending bookings.
* **`reservedBy`** (`ObjectId` → `User`): The player checkout session owner.

### 2.5 Booking Model (`Booking`)
Reservations and transactions.
* **`bookingRef`** (`String`): Unique human-readable booking identifier.
* **`playerId`** (`ObjectId` → `User`): Booking player.
* **`venueId`** (`ObjectId` → `Venue`): Venue booked.
* **`pitchId`** (`ObjectId` → `Pitch`): Pitch booked.
* **`slotId`** (`ObjectId` → `Slot`): Slot reserved.
* **`venueName` | `venueAddress` | `pitchName`** (`String`): Snapshot fields to preserve history.
* **`date` | `startTime` | `endTime`** (`String`): Event timing snapshot.
* **`totalAmount`** (`Number`): Total price the player pays (online part plus any cash part).
* **`platformFee`** (`Number`): Platform commission cut.
* **`ownerPayout`** (`Number`): Remaining net payout for the owner.
* **`couponCode`** (`String`): Applied `Promotion.code`, if any (uppercased snapshot).
* **`discountAmount`** (`Number`): BDT deducted from `totalAmount` by the coupon. Defaults to `0`.
* **`status`** (`String`): `'pending_payment' | 'confirmed' | 'cancelled' | 'completed'`.
* **`paymentStatus`** (`String`): `'unpaid' | 'submitted' | 'paid' | 'refunded'`. `submitted` = the player sent a transaction ID and an admin has not checked it yet.
* **`paymentMethod`** (`String`): `'bkash' | 'nagad' | 'card' | 'cash'`. Players use bkash/nagad; cash is walk-ins an owner enters.
* **`paymentRef`** (`String`): The transaction ID the player sent (a copy of `trxId`).
* **`trxId`** (`String`): The bKash/Nagad transaction ID; unique across bookings (partial unique index). Freed when an admin rejects it.
* **`paymentPolicy`** (`String`): `'full' | 'half'`, copied from the venue when the booking is made.
* **`depositAmount`** (`Number`): Paid online now. Absent on older bookings (the whole price was online).
* **`balanceDue`** (`Number`): Paid in cash at the ground (half-payment venues). eTurf pays the owner `ownerPayout - balanceDue`.
* **`paymentSubmittedAt`** (`Date`) | **`paymentNote`** (`String`): When the ID was sent; why an admin rejected the last one.
* **`pointsUsed`** | **`pointsDiscount`** (`Number`): Points spent and the taka they saved (paid from the commission).
* **`checkedInAt`** | **`checkedInBy`**: When venue staff checked the players in.
* **`paymentExpiry`** (`Date`): Absolute deadline for paying pending reservations.
* **`cancelledBy`** (`String`): Whom cancelled the booking ('player' | 'owner' | 'admin').
* **`cancelReason`** (`String`): Reasoning details.
* **`hasReview`** (`Boolean`): Review status check.
* **`isManual`** (`Boolean`): `true` if booked manually by owner.

### 2.6 Review Model (`Review`)
Player feedback for completed bookings.
* **`playerId`** (`ObjectId` → `User`): Review writer.
* **`playerName` | `playerPhoto`** (`String`): Snapshot info.
* **`bookingId`** (`ObjectId` → `Booking`): Associated unique booking.
* **`venueId`** (`ObjectId` → `Venue`): Rated venue.
* **`matchType`** (`String`): defaults to `"5v5 Match"`.
* **`matchDate`** (`String`): Timing snapshot.
* **`isVerifiedBooking`** (`Boolean`): Always true (only bookings can be reviewed).
* **`authenticityRating` | `visibilityRating` | `hygieneRating` | `facilityRating` | `serviceRating`** (`Number`): Ratings (1 to 5).
* **`overallRating`** (`Number`): Calculated average (1 to 5).
* **`comment`** (`String`): Written critique.
* **`highlightPhotos`** (`String[]`): Cloudinary uploaded review image URLs.
* **`ownerResponse`** (`{ comment: String, respondedAt: Date }`): Optional reply from the venue owner/staff.

### 2.7 Friendship Model (`Friendship`)
Social graph connections between players.
* **`participants`** (`[ObjectId, ObjectId]` → `User`): The two users involved.
* **`requestedBy`** (`ObjectId` → `User`): Requester.
* **`status`** (`String`): `'pending' | 'accepted' | 'blocked'`.
* **`blockedBy`** (`ObjectId` → `User`): If status is `'blocked'`, which user initiated it.

### 2.8 Device Model (`Device`)
Registered mobile & web client devices for authentication and push notifications.
* **`userId`** (`ObjectId` → `User`): Connected user account.
* **`deviceId`** (`String`): Client-generated unique physical device ID.
* **`platform`** (`String`): `'android' | 'ios' | 'web'`.
* **`pushToken`** (`String`): FCM / APNs push notification token (indexed, sparse).
* **`appVersion`** (`String`): Client application version string.
* **`lastSeen`** (`Date`): Last device activity timestamp.

### 2.9 Notification Model (`Notification`)
System events sent to user dashboards.
* **`userId`** (`ObjectId` → `User`): Recipient.
* **`type`** (`String`): `'booking_confirmed' | 'booking_cancelled' | 'payment_expiry' | 'friend_request' | 'match_invite' | 'owner_approved' | 'review_reminder'`.
* **`title`** (`String`): Header.
* **`body`** (`String`): Main text.
* **`isRead`** (`Boolean`): Read state.
* **`refId`** (`String`): ID of target resource.
* **`refType`** (`String`): `'booking' | 'match' | 'venue'`.

### 2.10 Otp Model (`Otp`)
One-time security credentials.
* **`email`** (`String`): Recipient email.
* **`phone`** (`String`): Recipient phone number.
* **`otp`** (`String`): 6-digit code.
* **`expiresAt`** (`Date`): Expiry time. Expired records auto-purged by MongoDB TTL index.

### 2.11 OwnerApplication Model (`OwnerApplication`)
KYC and registration requests by players wanting to onboard as owners.
* **`ownerId`** (`ObjectId` → `User`): Applicant.
* **`ownerName` | `ownerPhone`** (`String`): Contact details.
* **`nidName` | `nidNumber` | `nidFrontPhoto` | `nidBackPhoto`** (`String`): NID ID verification snapshots.
* **`groundName` | `turfType` | `dimensions` | `address`** (`String`): Initial venue details.
* **`addressDetails`**: street, area, city, landmark.
* **`location`**: Coordinates point.
* **`landmarks`** (`String`): Nearby landmarks.
* **`status`** (`String`): `'pending' | 'approved' | 'rejected' | 'modifications_requested'`.
* **`adminNote`** (`String`): Feedback from reviewer.
* **`reviewedBy`** (`ObjectId` → `User`): Admin reviewer.
* **`reviewedAt`** (`Date`): Decision timestamp.
* **`submittedAt`** (`Date`): Creation timestamp.
* **`createdVenueId`** (`ObjectId` → `Venue`): Venue created upon approval.
* **`businessName` | `tradeLicenseNumber` | `taxIdNumber`** (`String`): Business validation.
* **`taxDocuments`** (`String[]`): Trade license/tax document URLs.

### 2.12 PayoutMethod Model (`PayoutMethod`)
Settlement channels configured by owners.
* **`ownerId`** (`ObjectId` → `User`): Owner.
* **`type`** (`String`): `'bank' | 'bkash' | 'nagad' | 'upay'`.
* **`isActive`** (`Boolean`): Available status.
* **`isDefault`** (`Boolean`): Default target channel.
* **`verificationStatus`** (`String`): `'pending' | 'verified' | 'rejected'`.
* **`settlementCycle`** (`String`): Defaults to `"Weekly"`.
* **`bankName` | `accountHolderName` | `accountNumber` | `routingNumber` | `branchName`** (`String`): Bank routing info.
* **`mfsPhone`** (`String`): Mobile financial services recipient phone.

### 2.13 PlatformConfig Model (`PlatformConfig`)
Global variables and parameters.
* **`commissionRate`** (`Number`): Defaults to `0.15` (15%).
* **`paymentExpiryMinutes`** (`Number`): Defaults to `15`.
* **`nightRateStartHour`** (`Number`): Hour (0-23) triggering night rate (defaults to 18).
* **`referralRewardBDT`** (`Number`): BDT reward per referral (defaults to 20).
* **`maxReviewPhotos`** (`Number`): Defaults to 3.
* **`paymentBkashNumber`** | **`paymentNagadNumber`** (`String`): Where players send their online payment; empty = that method is not offered.
* **`paymentInstructions`** (`String`): A short note shown beside the number (max 300).
* **`paymentReviewHours`** (`Number`): Hours an admin has to check a submitted payment (default 24).
* **`pointsRedemptionEnabled`** | **`pointsTakaValue`** | **`pointsMaxPercentPerBooking`**: Spending points on bookings (off by default).
* **`reviewSubCategories`** (`String[]`): Subcategories breakdown.
* **`supportPhone`** (`String`): Contact phone.
* **`maintenanceMode`** (`Boolean`): Blocks access when `true`.
* **`appVersion`**: Version locks (`ios`, `android`, `forceUpdate`).

### 2.14 PricingChangeRequest Model (`PricingChangeRequest`)
Owner submissions to alter active venue rates.
* **`ownerId`** (`ObjectId` → `User`): Submitting owner.
* **`venueId`** (`ObjectId` → `Venue`): Affected venue.
* **`currentDayRate` | `currentNightRate`** (`Number`): Original rates.
* **`requestedDayRate` | `requestedNightRate`** (`Number`): Target rates.
* **`reason`** (`String`): Reasoning.
* **`status`** (`String`): `'pending' | 'approved' | 'rejected'`.
* **`adminNote`** (`String`): Review comments.
* **`reviewedBy`** (`ObjectId` → `User`): Approver.
* **`reviewedAt`** (`Date`): Decision date.

### 2.15 Promotion Model (`Promotion`)
Discounts and promo codes.
* **`code`** (`String`): Unique code (e.g. `"WINTER50"`).
* **`title` | `subtitle`** (`String`): Display copy.
* **`discount`** (`Number`): Value of deduction.
* **`type`** (`String`): `'percentage' | 'fixed'`.
* **`maxUses`** (`Number`): Cap count. `0` = unlimited.
* **`usedCount`** (`Number`): Total redemptions.
* **`expiresAt`** (`Date`): Code expiry date.
* **`isActive`** (`Boolean`): State toggle.
* **`scope`** (`String`): `'global' | 'owner' | 'venue' | 'slot'`. `global` coupons (admin-managed) apply anywhere; the other three are owner/staff-managed and narrow to `ownerId`, `venueId`, or `slotId` respectively.
* **`ownerId`** (`ObjectId` → `User`): Denormalized owner, set on every non-`global` scope (even `venue`/`slot`) so an owner's coupons can be listed with a single `ownerId` query.
* **`venueId`** (`ObjectId` → `Venue`): Set for `venue` and `slot` scopes.
* **`slotId`** (`ObjectId` → `Slot`): Set for `slot` scope only.
* **`isPublic`** (`Boolean`): Defaults to `true`. `false` hides it from `GET /profile/offers` — a manual-entry-only code the player must be told out-of-band.

### 2.17 StaffAssignment Model (`StaffAssignment`)
Venue-scoped staff assignments and delegated permission tokens.
* **`staffId`** (`ObjectId` → `User`): The staff member.
* **`venueId`** (`ObjectId` → `Venue`): Target venue.
* **`invitedBy`** (`ObjectId` → `User`): Employer / owner who invited this staff member.
* **`permissions`** (`StaffPermission[]`): Granted delegated tokens (`manage_profile`, `manage_pitches`, `request_pricing`, `view_financials`, `manage_reviews`, `manage_promotions`).
* **`status`** (`String`): `'invited' | 'active' | 'suspended' | 'removed'`.
* **`joinedAt`** (`Date`): Activation timestamp.
* **`removedAt`** (`Date`): Revocation timestamp.

### 2.18 PointHistory Model (`PointHistory`)
Immutable ledger of all point credits and redemptions. Source of truth for player points.
* **`userId`** (`ObjectId` → `User`): Account owner.
* **`amount`** (`Number`): Point delta (positive for credit, negative for debit).
* **`type`** (`String`): `'booking_reward' | 'referral_reward' | 'admin_grant' | 'redemption'`.
* **`description`** (`String`): Human-readable reason.
* **`bookingId`** (`ObjectId` → `Booking`): Optional associated booking reference.
* **`referralId`** (`ObjectId` → `Referral`): Optional associated referral reference.
* **`createdBy`** (`ObjectId` → `User`): Creator of the ledger entry.

### 2.19 Refund Model (`Refund`)
Player refund claim applications and administrative settlement decisions.
* **`refundRef`** (`String`): Unique refund claim identifier (e.g. `RF-994821`).
* **`bookingId`** (`ObjectId` → `Booking`): Original booking.
* **`bookingRef`** (`String`): Booking reference snapshot.
* **`playerId`** (`ObjectId` → `User`): Player applying for refund.
* **`playerName` | `playerPhone` | `venueName`** (`String`): Metadata snapshots.
* **`amount`** (`Number`): Requested refund BDT.
* **`reasonCategory` | `reasonDetails`** (`String`): Reason code and optional detailed description.
* **`evidencePhotos`** (`String[]`): Cloudinary upload image URLs.
* **`status`** (`String`): `'pending' | 'approved' | 'rejected'`.
* **`adminNote`** (`String`): Administrative justification notes.
* **`approvedAt` | `rejectedAt`** (`Date`): Decision timestamps.

### 2.20 Payout Model (`Payout`)
Calculated owner settlement ledgers and commission breakdown.
* **`payoutRef`** (`String`): Unique payout reference (e.g. `PAY-202607-012`).
* **`ownerId`** (`ObjectId` → `User`): Target venue owner.
* **`ownerName` | `ownerPhone` | `venueName`** (`String`): Metadata snapshots.
* **`period`** (`String`): Settlement date range window.
* **`totalBookings`** (`Number`): Total completed bookings inside period.
* **`grossBookingValue`** (`Number`): Gross revenue generated.
* **`platformCommission`** (`Number`): Platform cut withheld.
* **`netPayoutAmount`** (`Number`): Net payable amount to venue owner.
* **`payoutMethod`**: `{ type: String, accountNumber: String }`.
* **`status`** (`String`): `'unpaid' | 'queued' | 'disbursed'`.
* **`calculatedAt` | `disbursedAt`** (`Date`): Calculation and payment execution dates.

### 2.21 Disbursement Model (`Disbursement`)
Batch payout execution vouchers dispatched to payment gateways / banks.
* **`disbursementRef`** (`String`): Unique batch disbursement voucher reference.
* **`payoutIds`** (`ObjectId[]` → `Payout`): Included payout ObjectIds.
* **`disbursementGateway`** (`String`): `'bkash_merchant' | 'nagad_b2c' | 'beftn_bank'`.
* **`executedCount`** (`Number`): Count of processed payouts.
* **`totalDisbursedAmount`** (`Number`): Cumulative BDT disbursed.
* **`transactionVouchers`**: Array of `{ payoutId, trxId, status, disbursedAt }`.
* **`executedBy`** (`ObjectId` → `User`): Admin user initiating the disbursement.

### 2.22 Ad Model (`Ad`)
Player mobile app promotional hero banners and sponsored turf campaigns.
* **`title`** (`String`): Campaign title.
* **`imageUrl`** (`String`): Cloudinary CDN banner image URL.
* **`targetType`** (`String`): `'venue' | 'external_link' | 'pitch'`.
* **`targetId`** (`ObjectId` → `Venue` / `Pitch`): Associated resource ID.
* **`targetUrl`** (`String`): External destination link URL.
* **`position`** (`String`): Display slot (defaults to `'home_hero'`).
* **`displayOrder`** (`Number`): Sorting sequence order.
* **`startDate` | `endDate`** (`Date`): Campaign active date window.
* **`isActive`** (`Boolean`): Publication status toggle.

### 2.23 Dispute Model (`Dispute`)
Support ticket system for player vs venue owner conflict resolution.
* **`ticketRef`** (`String`): Unique ticket reference identifier (e.g. `DSP-10042`).
* **`bookingId`** (`ObjectId` → `Booking`): Associated booking reference (optional).
* **`complainantRole`** (`String`): `'player' | 'owner'`.
* **`playerId` | `ownerId`** (`ObjectId` → `User`): Disputing parties.
* **`venueName` | `subject` | `issueCategory`** (`String`): Issue metadata.
* **`severity`** (`String`): `'low' | 'medium' | 'high' | 'critical'`.
* **`status`** (`String`): `'open' | 'in_review' | 'resolved'`.
* **`resolutionAction`** (`String`): `'refund_player' | 'release_payout_to_owner' | 'split_settlement'`.
* **`resolutionNote`** (`String`): Resolution reasoning summary.
* **`messages`**: Thread array of `{ messageId, senderId, senderName, senderRole, message, sentAt }`.

### 2.24 AuditLog Model (`AuditLog`)
Administrative security trail for high-privilege actions.
* **`actor`**: `{ _id, name, email, role }` snapshot.
* **`action`** (`String`): Action identifier token (e.g. `VENUE_SUSPENDED`).
* **`targetResource`** (`String`): Target entity descriptor.
* **`ipAddress`** (`String`): Request IP address.
* **`metadata`** (`Object`): Arbitrary contextual payload details.
* **`timestamp`** (`Date`): Event logging date.

### 2.25 Incident Model (`Incident`)
System health telemetry and infrastructure incidents tracker.
* **`incidentId`** (`String`): Incident reference code (e.g. `INC-881`).
* **`component`** (`String`): Target component name.
* **`title`** (`String`): Incident summary.
* **`status`** (`String`): `'investigating' | 'identified' | 'monitoring' | 'resolved'`.
* **`occurredAt` | `resolvedAt`** (`Date`): Outage duration timestamps.

---

### 2.26 Session Model (`Session`)
Server-side login session (ET-037). `userId`, `deviceId`, `refreshHash` and `prevRefreshHash` (SHA-256 only, never the token), `rotatedAt`, `expiresAt` (TTL index deletes expired sessions), `revokedAt`, `lastUsedAt`. The access token carries the session id as `sid`; revoking the session invalidates it at once.

---

## 3. Endpoints to Database Mapping Matrix

### 3.1 Authentication endpoints (`/api/v1/auth`)

| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`POST`** | `/send-otp` | Public | Generates & sends OTP code to email. | `Otp` | **Create**: Creates OTP record. |
| **`POST`** | `/verify-otp` | Public | Validates OTP. Registers player on first login. | `Otp`, `User` | **Read**: Verifies OTP.<br>**Create**: Saves new User if absent.<br>**Update**: Sets `phoneVerified` or `lastSeen` on User. |
| **`POST`** | `/phone/send-otp` | Public | Sends OTP verification code to phone number. | `Otp` | **Create**: Creates OTP record. |
| **`POST`** | `/phone/verify-otp` | Public | Validates phone OTP. Connects phone to account. | `Otp`, `User` | **Read**: Verifies OTP.<br>**Update**: Sets `phoneVerified: true` and updates user object. |
| **`POST`** | `/logout` | Authenticated | Ends this session on the server and removes this device's push token. | `Session`, `Device` | **Update**: sets `Session.revokedAt`; **Delete**: the device record. |
| **`PUT`** | `/fcm-token` | Authenticated | Legacy: use `PUT /auth/push-token`. Registers/updates user FCM notification token. | `Device` | **Create / Update**: Sets FCM token for current device. |

---

### 3.2 Player endpoints

#### Venues & Slots (`/api/v1/venues`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/` | Public | Lists active venues filtered by city or coordinates. | `Venue` | **Read**: Fetches multiple Venues with `'active'` status. |
| **`GET`** | `/:venueId` | Public | Retrieves specific venue details, including pitches. | `Venue`, `Pitch` | **Read**: Fetches Venue and its child Pitches. |
| **`GET`** | `/:venueId/slots` | Public | Retrieves available slots for a venue on a given date. | `Slot`, `Pitch` | **Read**: Fetches Slots matching venue, date, and available status. |
| **`GET`** | `/:venueId/reviews` | Public | Retrieves reviews posted for a venue. | `Review`, `User` | **Read**: Fetches Reviews populated with Player profile info. |

#### Bookings (`/api/v1/bookings`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/` | Player | Lists current user's bookings. | `Booking` | **Read**: Fetches Bookings where `playerId == user._id`. |
| **`POST`** | `/` | Player | Locks a slot and creates a pending booking; optional `couponCode` is resolved and applied atomically. | `Booking`, `Slot`, `User`, `Referral`, `Promotion` | **Create**: Creates Booking record with `discountAmount` deducted from `totalAmount`.<br>**Update**: Sets Slot status to `'reserved'`, sets `reservedBy` and `reservedUntil`; `$inc`s `Promotion.usedCount` inside the same transaction. |
| **`POST`** | `/validate-coupon` | Player | Previews a coupon's discount against a slot without booking. | `Slot`, `Venue`, `Promotion` | **Read**: Resolves and scope-checks the coupon; no writes. |
| **`GET`** | `/:bookingId` | Player | Detailed view of a booking. | `Booking` | **Read**: Fetches specific Booking. |
| **`POST`** | `/:bookingId/pay` | Player | Simulates gateway payment success. Confirms slot booking. | `Booking`, `Slot`, `Referral`, `User` | **Update**: Sets Booking status to `'confirmed'`, payment to `'paid'`. Updates Slot status to `'booked'`. Credits referral balances. |
| **`PUT`** | `/:bookingId/cancel` | Player | Cancels a booking. Releases slot. | `Booking`, `Slot`, `User` | **Update**: Sets Booking status to `'cancelled'`, payment status to `'refunded'`. Sets Slot status to `'available'`. Decrements user booking counts. |

#### Profile & Security (`/api/v1/profile`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/` | Player | Fetches current user profile. | `User` | **Read**: Fetches active User record. |
| **`PUT`** | `/` | Player | Updates username, profile photo, address, location. | `User` | **Update**: Mutates profile details. |
| **`POST`** | `/avatar` | Player | Uploads profile photo to Cloudinary. | `User` | **Update**: Modifies `profilePhoto` URL. |
| **`POST`** | `/phone/request-otp` | Player | Request OTP code to verify new phone. | `Otp` | **Create**: Creates OTP record. |
| **`PUT`** | `/phone/confirm` | Player | Validates OTP and updates phone number. | `Otp`, `User` | **Read**: Verifies OTP.<br>**Update**: Updates user `phone` and sets `phoneVerified: true`. |
| **`GET`** | `/security` | Player | Fetches current 2FA and Biometric parameters. | `User` | **Read**: Fetches security settings. |
| **`PUT`** | `/security/2fa` | Player | Toggles 2-Factor Auth state. | `User` | **Update**: Sets `twoFaEnabled`. |
| **`PUT`** | `/security/biometric` | Player | Toggles biometric login permissions. | `User` | **Update**: Sets `biometricEnabled`. |
| **`GET`** | `/security/devices` | Player | Lists active devices / session tokens. | `Device` | **Read**: Fetches list of Devices where `userId == user._id`. |
| **`DELETE`** | `/security/devices/:deviceId`| Player | Revokes/Logs out a specific logged-in device session. | `Device` | **Delete**: Removes the device session from database. |
| **`POST`** | `/security/devices/revoke-all`| Player | Revokes all active sessions except current. | `Device` | **Delete**: Purges other Devices for user. |
| **`GET`** | `/notifications` | Player | Fetches system notifications. | `Notification` | **Read**: Fetches latest Notifications. |
| **`PUT`** | `/notifications/read` | Player | Marks all unread notifications as read. | `Notification` | **Update**: Bulk updates `isRead: true` for recipient. |
| **`GET`** | `/milestones` | Player | Computes user loyalty milestones (e.g. book count).| `Booking`, `User` | **Read**: Calculates milestones using total bookings. |
| **`GET`** | `/referral` | Player | Retrieves referral logs and credits. | `Referral`, `User` | **Read**: Fetches Referral statistics. |
| **`GET`** | `/favorites` | Player | Lists bookmarked venues. | `User`, `Venue` | **Read**: Reads User favorites array, populates Venues. |
| **`POST`** | `/favorites/:venueId` | Player | Add a venue to bookmarks. | `User` | **Update**: Pushes venueId to favorites array. |
| **`DELETE`**| `/favorites/:venueId` | Player | Remove a venue from bookmarks. | `User` | **Update**: Pulls venueId from favorites array. |
| **`GET`** | `/offers` | Player | Returns active, public promotional discount campaigns; pass `venueId` to also include that venue's owner/venue/slot-scoped public coupons. | `Promotion`, `Venue` | **Read**: Fetches active, `isPublic: true` Promotions matching scope. |

#### Friends (`/api/v1/friends`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/` | Player | Lists accepted friends (active accounts only), each with its `friendshipId`. | `Friendship`, `User` | **Read**: Queries Friendships where status is `'accepted'`. |
| **`GET`** | `/lookup?code=` | Player | Finds an active player by referral code (PITCH-XXXX-XX); returns only name, photo, city and your relationship with them. 30 lookups per 15 min. | `User`, `Friendship` | **Read**: a blocked pair, an inactive account and an unknown code all answer 404. |
| **`GET`** | `/requests` | Player | Lists pending incoming friend requests. | `Friendship`, `User` | **Read**: Queries Friendships where status is `'pending'`. |
| **`POST`** | `/request/:userId` | Player | Sends a friend request. | `Friendship` | **Create**: Creates a pending Friendship between users. |
| **`PUT`** | `/:friendshipId/accept`| Player | Approves a friend request. | `Friendship` | **Update**: Sets status to `'accepted'`. |
| **`PUT`** | `/:friendshipId/decline`| Player | Rejects a friend request. | `Friendship` | **Delete / Update**: Removes the pending Friendship record. |
| **`DELETE`**| `/:friendshipId` | Player | Removes an existing friendship. | `Friendship` | **Delete**: Deletes the Friendship record. |
| **`POST`** | `/block/:userId` | Player | Blocks a user, terminating friendship. | `Friendship` | **Create / Update**: Sets status to `'blocked'`, assigns `blockedBy`. |
| **`DELETE`**| `/:friendshipId/block`| Player | Unblocks a previously blocked user. | `Friendship` | **Delete**: Removes blocked Friendship log. |

#### Reviews (`/api/v1/reviews`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`POST`** | `/` | Player | Creates review for booking and updates venue rating.| `Review`, `Booking`, `Venue` | **Create**: Saves Review details.<br>**Update**: Sets `hasReview: true` on Booking, updates cumulative rating statistics on Venue. |

---

### 3.3 Owner endpoints

#### Grounds Management (`/api/v1/owner/grounds`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/` | Owner / Admin | Lists venues owned by current user. | `Venue` | **Read**: Fetches Venues owned by current user. |
| **`POST`** | `/` | Owner / Admin | Directly registers a new venue (admin approved/active).| `Venue` | **Create**: Instantiates new Venue. |
| **`GET`** | `/:venueId` | Owner / Admin | Fetches venue + pitches details. | `Venue`, `Pitch` | **Read**: Reads specific owner Venue. |
| **`PUT`** | `/:venueId` | Owner / Admin | Updates details/rates of a venue. | `Venue` | **Update**: Modifies address, description, etc. |
| **`POST`** | `/:venueId/photos` | Owner / Admin | Uploads turf photos to Cloudinary. | `Venue` | **Update**: appends URLs to `images` list. |
| **`POST`** | `/:venueId/pitches` | Owner / Admin | Creates a pitch inside the venue. | `Pitch` | **Create**: Instantiates new Pitch. |
| **`PUT`** | `/:venueId/pitches/:pitchId` | Owner / Admin | Updates pitch configuration. | `Pitch` | **Update**: Updates rates/surface. |
| **`DELETE`**| `/:venueId/pitches/:pitchId` | Owner / Admin | Deletes a pitch. | `Pitch` | **Delete**: Deletes Pitch. |
| **`POST`** | `/:venueId/pricing-requests` | Owner / Admin | Submits a pricing adjustment request for admin approval.| `PricingChangeRequest`| **Create**: Pricing request log. |
| **`GET`** | `/pricing-requests/mine` | Owner / Admin | Lists pricing requests submitted by this owner. | `PricingChangeRequest`| **Read**: Fetches PricingChangeRequests. |

#### Slots Management (`/api/v1/owner/slots`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/` | Owner / Admin | Lists slots matching grounds/date filter. | `Slot` | **Read**: Fetches Slots for owner's pitches. |
| **`POST`** | `/` | Owner / Admin | Creates a single booking slot. | `Slot` | **Create**: Instantiates new Slot. |
| **`POST`** | `/bulk` | Owner / Admin | Bulk generates available booking slots. | `Slot` | **Create**: Generates array of Slots. |
| **`PUT`** | `/:slotId` | Owner / Admin | Modifies slot price or status. | `Slot` | **Update**: Updates Slot rates. |
| **`DELETE`**| `/:slotId` | Owner / Admin | Deletes a slot. | `Slot` | **Delete**: Removes Slot. |

#### Bookings (`/api/v1/owner/bookings`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/` | Owner / Admin | List bookings placed on owner venues. | `Booking` | **Read**: Reads Bookings referencing owner's venues. |
| **`POST`** | `/manual` | Owner / Admin | Directly books a slot for offline/cash payments. | `Booking`, `Slot` | **Create**: Creates Booking (isManual: true).<br>**Update**: Slots marked as `'booked'`. |
| **`GET`** | `/:bookingId/receipt`| Owner / Admin | Retrieves receipt snapshot data for a booking. | `Booking` | **Read**: Fetches specific Booking record. |
| **`POST`** | `/:bookingId/notify` | Owner / Admin | Dispatches custom push notifications to player. | `Booking`, `Notification`, `Device` | **Create**: Notification record.<br>**Read**: Devices FCM token. |

#### Owner Dashboard & Analytics (`/api/v1/owner/dashboard` & `reports`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/owner/dashboard/` | Owner / Admin | Aggregates earnings, rating, and occupancy counts. | `Booking`, `Venue`, `Pitch`, `Review`| **Read**: Performs database aggregations. |
| **`GET`** | `/owner/dashboard/recent-bookings`| Owner / Admin | Lists latest bookings for dashboard feed. | `Booking` | **Read**: Fetches top 5 recent Bookings. |
| **`GET`** | `/owner/reports/summary`| Owner / Admin | Calculates financial metrics (gross, platform cut, net).| `Booking`, `Venue` | **Read**: Aggregates verified revenues. |
| **`GET`** | `/owner/reports/weekly` | Owner / Admin | Returns weekly analytics charts dataset. | `Booking` | **Read**: Groups earnings by date intervals. |
| **`GET`** | `/owner/reports/top-grounds`| Owner / Admin | Ranks pitches by revenue/bookings. | `Booking`, `Venue` | **Read**: Aggregates bookings per pitch. |
| **`GET`** | `/owner/reports/transactions`| Owner / Admin | Lists payments ledger history. | `Booking` | **Read**: Fetches transactions. |

#### Payouts & Security (`/api/v1/owner/payouts` & `security`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/payouts/methods` | Owner / Admin | Lists bank & mobile wallet settlement methods. | `PayoutMethod` | **Read**: Reads owner's PayoutMethods. |
| **`POST`** | `/payouts/bank` | Owner / Admin | Registers a bank account for payouts. | `PayoutMethod` | **Create**: Adds new bank payout. |
| **`PUT`** | `/payouts/bank/:id` | Owner / Admin | Updates bank account details. | `PayoutMethod` | **Update**: Mutates bank details. |
| **`DELETE`**| `/payouts/bank/:id` | Owner / Admin | Removes a bank payout method. | `PayoutMethod` | **Update / Delete**: Deletes or deactivates. |
| **`POST`** | `/payouts/mfs` | Owner / Admin | Registers mobile financial service (bKash/Nagad). | `PayoutMethod` | **Create**: Adds MFS payout. |
| **`PUT`** | `/payouts/mfs/:id` | Owner / Admin | Updates mobile financial service details. | `PayoutMethod` | **Update**: Mutates MFS phone number. |
| **`DELETE`**| `/payouts/mfs/:id` | Owner / Admin | Removes mobile wallet settlement details. | `PayoutMethod` | **Update / Delete**: Deletes or deactivates. |
| **`PUT`** | `/payouts/:id/default`| Owner / Admin | Sets primary payout channel. | `PayoutMethod` | **Update**: Sets default method. |
| **`GET`** | `/payouts/schedule` | Owner / Admin | Fetches global platform settlement parameters. | `PlatformConfig` | **Read**: Fetches commission rate and schedule. |
| **`GET`** | `/security/` | Owner / Admin | Fetches current 2FA and Biometrics settings. | `User` | **Read**: Fetches active User record. |
| **`PUT`** | `/security/2fa` | Owner / Admin | Toggles 2-Factor Auth state. | `User` | **Update**: Sets `twoFaEnabled`. |
| **`PUT`** | `/security/biometric` | Owner / Admin | Toggles biometric logins. | `User` | **Update**: Sets `biometricEnabled`. |
| **`GET`** | `/security/devices` | Owner / Admin | Lists active login locations. | `Device` | **Read**: Fetches current user's Devices. |
| **`DELETE`**| `/security/devices/:deviceId`| Owner / Admin | Revokes session (logs out device). | `Device` | **Delete**: Removes Device log. |
| **`POST`** | `/security/devices/revoke-all`| Owner / Admin | Logs out all devices except the active device. | `Device` | **Delete**: Purges other Devices for owner. |

#### Onboarding (`/api/v1/owner/onboarding`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/` | Player | Fetches status of onboarding application. | `OwnerApplication` | **Read**: Reads request where `ownerId == user._id`. |
| **`POST`** | `/identity` | Player | Uploads NID card images and applicant info. | `OwnerApplication` | **Create / Update**: Starts/saves KYC details. |
| **`POST`** | `/ground` | Player | Submits initial turf details for approval. | `OwnerApplication` | **Update**: Appends ground configurations. |
| **`PUT`** | `/business` | Player | Saves business trade details. | `OwnerApplication` | **Update**: Saves tax numbers / business identity. |
| **`POST`** | `/tax-documents` | Player | Uploads tax files and submits application. | `OwnerApplication` | **Update**: Uploads files, sets status to `'pending'`. |

#### Reviews Management (`/api/v1/owner/reviews`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/:venueId` | Owner / Staff (`manage_reviews`) / Admin | Paginated list of reviews for a venue owned/managed by the caller. | `Review`, `Venue`, `StaffAssignment` | **Read**: Fetches Reviews scoped to venue; verifies ownership via `Venue`/`StaffAssignment`. |
| **`POST`** | `/:venueId/:reviewId/respond` | Owner / Staff (`manage_reviews`) / Admin | Adds or updates the owner's reply to a player review. | `Review`, `Venue`, `StaffAssignment` | **Update**: Sets `ownerResponse.comment` and `ownerResponse.respondedAt` on Review. |

#### Coupons (`/api/v1/owner/coupons`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/` | Owner / Staff (`manage_promotions`) | Lists coupons the caller manages (`owner`-wide plus `venueId`-scoped if given). | `Promotion`, `Venue`, `StaffAssignment` | **Read**: Fetches Promotions filtered by resolved `ownerId`/`venueId`. |
| **`POST`** | `/` | Owner / Staff (`manage_promotions`) | Creates an `owner`, `venue`, or `slot`-scoped coupon. | `Promotion`, `Venue`, `Slot`, `StaffAssignment` | **Create**: Inserts Promotion; verifies venue ownership or delegated `manage_promotions` for `venue`/`slot` scope; `owner` scope requires the owner role. |
| **`PATCH`** | `/:couponId` | Owner / Staff (`manage_promotions`) | Edits or deactivates a coupon the caller manages. | `Promotion`, `StaffAssignment` | **Update**: Mutates coupon fields after an ownership/delegation check. |
| **`DELETE`** | `/:couponId` | Owner / Staff (`manage_promotions`) | Deletes an unused coupon. | `Promotion`, `StaffAssignment` | **Delete**: Removes Promotion if `usedCount === 0`, else `409`. |

---

### 3.4 Admin endpoints

#### Dashboard & Applications (`/api/v1/admin/dashboard` & `owner-applications`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/admin/dashboard` | Admin | Fetches global statistics overview. | `User`, `Venue`, `Booking` | **Read**: Aggregates counts across platform. |
| **`GET`** | `/admin/owner-applications` | Admin | Lists onboarding submissions from prospective owners. | `OwnerApplication` | **Read**: Fetches KYC applications. |
| **`GET`** | `/admin/owner-applications/:applicationId`| Admin | Fetches specific registration request details. | `OwnerApplication` | **Read**: Reads specific onboarding folder. |
| **`PUT`** | `/admin/owner-applications/:applicationId/approve`| Admin | Approves application. Creates Venue and promotes user to Owner. | `OwnerApplication`, `User`, `Venue` | **Update**: Sets application status to `'approved'`, User role to `'owner'`. Creates active Venue. |
| **`PUT`** | `/admin/owner-applications/:applicationId/reject`| Admin | Rejects onboarding application. | `OwnerApplication` | **Update**: Sets status to `'rejected'`. |
| **`PUT`** | `/admin/owner-applications/:applicationId/request-modifications`| Admin | Sends back application requesting corrections. | `OwnerApplication` | **Update**: Sets status to `'modifications_requested'`. |

#### Venues Management (`/api/v1/admin/venues`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/` | Admin | List all venues. | `Venue` | **Read**: Fetches all Venues. |
| **`GET`** | `/:venueId` | Admin | Fetches details of a specific venue. | `Venue` | **Read**: Reads venue. |
| **`PUT`** | `/:venueId/approve` | Admin | Approves/activates a venue. | `Venue` | **Update**: Sets status to `'active'`, `isApproved: true`. |
| **`PUT`** | `/:venueId/suspend` | Admin | Suspends venue operation. | `Venue` | **Update**: Sets status to `'suspended'`. |
| **`PUT`** | `/:venueId/reject` | Admin | Rejects a venue. | `Venue` | **Update**: Sets status to `'rejected'`. |
| **`DELETE`**| `/:venueId` | Admin | Deletes venue from database. | `Venue` | **Delete**: Deletes Venue record. |

#### Users Management (`/api/v1/admin/users`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/` | Admin | Lists all user accounts. | `User` | **Read**: Queries Users list. |
| **`POST`** | `/` | Admin | Direct creator for new accounts. | `User` | **Create**: Instantiates new User. |
| **`GET`** | `/:userId` | Admin | Fetches user details. | `User` | **Read**: Fetches specific User. |
| **`PUT`** | `/:userId/block` | Admin | Suspends user access (blocks JWT verification).| `User` | **Update**: Sets `isBlocked: true`. |
| **`PUT`** | `/:userId/unblock` | Admin | Restores suspended user account. | `User` | **Update**: Sets `isBlocked: false`. |

#### Bookings (`/api/v1/admin/bookings`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/` | Admin | Lists all bookings. | `Booking` | **Read**: Fetches all Bookings. |
| **`PUT`** | `/:bookingId/complete`| Admin | Forces booking status completion. | `Booking` | **Update**: Sets status to `'completed'`. |
| **`PUT`** | `/:bookingId/cancel`| Admin | Cancels booking and releases slots. | `Booking`, `Slot` | **Update**: Sets Booking status to `'cancelled'`, Slot to `'available'`. |
| **`PUT`** | `/:bookingId/refund`| Admin | Processes customer refund transaction. | `Booking` | **Update**: Sets payment status to `'refunded'`. |

#### Reports & Pricing Requests (`/api/v1/admin/reports` & `pricing-requests`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/admin/reports/revenue`| Admin | Global revenue aggregate summaries. | `Booking` | **Read**: Performs financial aggregations. |
| **`GET`** | `/admin/reports/transactions`| Admin | Exports transaction CSV/JSON sheet. | `Booking` | **Read**: Lists all Booking payments. |
| **`GET`** | `/admin/pricing-requests/` | Admin | Lists pending rate adjustment requests. | `PricingChangeRequest`| **Read**: Queries pending change requests. |
| **`PUT`** | `/admin/pricing-requests/:requestId/approve`| Admin | Approves pricing request. Mutates venue default rates. | `PricingChangeRequest`, `Pitch` | **Update**: Sets request status to `'approved'`, updates default rates on affected Pitch. |
| **`PUT`** | `/admin/pricing-requests/:requestId/reject`| Admin | Rejects pricing request. | `PricingChangeRequest`| **Update**: Sets request status to `'rejected'`. |

#### Coupons (`/api/v1/admin/coupons`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/` | Admin | Lists all platform-wide coupons. | `Promotion` | **Read**: Fetches Promotions where `scope === 'global'`. |
| **`POST`** | `/` | Admin | Creates a `global` coupon usable on any booking. | `Promotion` | **Create**: Inserts Promotion with `scope: 'global'`. |
| **`PATCH`** | `/:couponId` | Admin | Edits or deactivates a global coupon. | `Promotion` | **Update**: Mutates coupon fields. |
| **`DELETE`** | `/:couponId` | Admin | Deletes an unused global coupon. | `Promotion` | **Delete**: Removes Promotion if `usedCount === 0`, else `409`. |

#### Refunds (`/api/v1/admin/refunds`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/` | Admin | Lists player refund claim applications with search and status queue filtering. | `Refund` | **Read**: Queries Refund records. |
| **`GET`** | `/:refundId` | Admin | Get comprehensive detail view of a refund claim including original booking metadata. | `Refund`, `Booking` | **Read**: Reads Refund and associated Booking. |
| **`PUT`** | `/:refundId/approve` | Admin | Approve player refund claim and update booking payment status. | `Refund`, `Booking` | **Update**: Sets Refund status to `'approved'`, Booking payment to `'refunded'`. |
| **`PUT`** | `/:refundId/reject` | Admin | Reject player refund claim with justification. | `Refund` | **Update**: Sets Refund status to `'rejected'`. |

#### Owner Payouts Queue (`/api/v1/admin/payouts`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/` | Admin | Lists venue owner settlement calculations and commission breakdown. | `Payout` | **Read**: Queries Payout records. |
| **`POST`** | `/calculate` | Admin | Triggers automated platform-wide settlement generation for a date window. | `Payout`, `Booking`, `PayoutMethod`, `PlatformConfig` | **Create**: Generates new Payout documents. |

#### Payment Execution & Disbursements (`/api/v1/admin/disbursements`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`POST`** | `/execute` | Admin | Batch disburse queued owner payout vouchers via MFS/Bank. | `Disbursement`, `Payout` | **Create**: Inserts Disbursement log.<br>**Update**: Marks Payout status as `'disbursed'`. |
| **`GET`** | `/` | Admin | Retrieve disbursement execution log vouchers. | `Disbursement` | **Read**: Queries Disbursement records. |

#### Ads & Banners (`/api/v1/admin/ads`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/` | Admin | List player mobile app hero banners and sponsored turf advertisement campaigns. | `Ad` | **Read**: Fetches Ad documents. |
| **`POST`** | `/` | Admin | Create a new in-app advertisement banner campaign. | `Ad` | **Create**: Instantiates new Ad document. |
| **`PUT`** | `/:adId` | Admin | Update banner campaign metadata, position, dates, or active status. | `Ad` | **Update**: Mutates Ad fields. |
| **`DELETE`** | `/:adId` | Admin | Delete or archive an advertisement campaign. | `Ad` | **Delete**: Removes Ad document. |

#### Push Broadcast Notifications (`/api/v1/admin/notifications`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`POST`** | `/broadcast` | Admin | Send real-time targeted FCM push notifications to players, owners, or specific cities. | `Notification`, `Device`, `User` | **Create**: Bulk creates Notification records.<br>**Read**: Fetches Device FCM tokens. |

#### Support Tickets & Disputes (`/api/v1/admin/disputes`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/` | Admin | List player vs owner dispute tickets. | `Dispute` | **Read**: Queries Dispute records. |
| **`GET`** | `/:disputeId` | Admin | Fetch full dispute thread, messages, and evidence files. | `Dispute` | **Read**: Fetches specific Dispute ticket. |
| **`PUT`** | `/:disputeId/resolve` | Admin | Resolve dispute with mandatory decision action. | `Dispute`, `Booking` | **Update**: Sets status to `'resolved'`, optionally marks Booking payment as `'refunded'`. |
| **`POST`** | `/:disputeId/messages` | Admin | Send an official admin response into the dispute conversation. | `Dispute` | **Update**: Pushes message into `messages` array. |

#### Security Audit Logs (`/api/v1/admin/audit-logs`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/` | Admin | Searchable administrative security audit trail log. | `AuditLog` | **Read**: Queries AuditLog records. |

#### Systems Health Telemetry (`/api/v1/admin/systems-status`)
| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/` | Admin | Real-time infrastructure performance, database connectivity, and telemetry status. | `Incident` | **Read**: Queries recent Incident logs and checks Mongoose connection state. |

---

### 3.5 Routes added since this map was written
Checked against `contract/routes.json` on 2026-12-15 (ET-079). Together with sections 3.1 to 3.4 this covers all 184 routes. Paths are relative to `/api/v1`.

### 3.5.1 Sessions, profile, owner and admin additions


| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`PUT`** | `/auth/push-token` | Authenticated | Registers or updates this device's push token (replaces the legacy `PUT /auth/fcm-token`). | `Device` | **Create / Update**: one record per device. |
| **`POST`** | `/auth/refresh` | Public (refresh token) | Rotates the refresh token and returns a new 1-hour access token. Replaying a used refresh token revokes the session. | `Session` | **Read / Update**: swaps the stored refresh hash. |
| **`POST`** | `/auth/admin/verify-totp` | Public (admin challenge) | Admin sign-in step 2: exchanges the 5-minute challenge and an authenticator code for the admin session. | `User`, `Session` | **Read / Update**: checks and records the code step, failed attempts and lock on `User.adminTotp`; **Create**: the session. |
| **`POST`** | `/profile/email/request-otp` | Authenticated | Sends a code to the NEW email address to start a verified email change. | `Otp` | **Create**: OTP record for the new address. |
| **`PUT`** | `/profile/email/confirm` | Authenticated | Verifies the code and switches the account email. | `Otp`, `User` | **Read / Update**: verifies and burns the code, updates `User.email`. |
| **`PUT`** | `/profile/notifications/:id/read` | Authenticated (own notification) | Marks one of the caller's notifications as read; another user's id returns 404. | `Notification` | **Update**: sets the read flag. |
| **`GET`** | `/profile/staff-invitations` | Authenticated | Lists the caller's pending staff invitations. | `StaffAssignment`, `Venue`, `User` | **Read**. |
| **`POST`** | `/profile/staff-invitations/:assignmentId/accept` | Authenticated | Accepts an invitation: assignment becomes `active`; a `player` becomes `staff` (owners and admins are never converted). | `StaffAssignment`, `User` | **Update**: assignment status and `joinedAt`; user role (players only). |
| **`POST`** | `/profile/staff-invitations/:assignmentId/decline` | Authenticated | Declines an invitation. | `StaffAssignment` | **Update**: status `removed`. |
| **`PUT`** | `/owner/bookings/:bookingId/status` | Owner, Staff (assigned venue), Admin | Confirms, completes or cancels a booking; a cancelled booking cannot be revived and `refunded` cannot be set here. | `Booking`, `Slot` | **Update** in one transaction. |
| **`PATCH`** | `/owner/grounds/:venueId/cover-image` | Owner, Staff with `manage_profile` | Chooses the cover image; the URL must already be one of the venue's photos. | `Venue` | **Update**: `coverImage`. |
| **`DELETE`** | `/owner/grounds/:venueId/photos` | Owner, Staff with `manage_profile` | Deletes one venue photo (and re-picks the cover if needed). | `Venue` | **Update**: removes the photo entry. |
| **`GET`** | `/owner/notifications` | Owner, Staff, Admin | Paginated notification inbox of the caller. | `Notification` | **Read**. |
| **`PUT`** | `/owner/notifications/:id/read` | Owner, Staff, Admin | Marks one of the caller's notifications as read; another user's id returns 404. | `Notification` | **Update**. |
| **`PUT`** | `/owner/notifications/read` | Owner, Staff, Admin | Marks all of the caller's notifications as read. | `Notification` | **Update** (many). |
| **`GET`** | `/owner/payouts/balance` | Owner, Admin | Available balance, total settled and total processing, computed on the server. | `Booking`, `Payout` | **Read**: aggregate. |
| **`GET`** | `/owner/payouts/history` | Owner, Admin | Paginated payout requests and payments. | `Payout` | **Read**. |
| **`POST`** | `/owner/payouts/request` | Owner, Admin | Creates a pending payout request capped by the computed balance, inside a transaction. | `Payout`, `PayoutMethod`, `Booking` | **Create**: payout; **Update**: marks covered bookings with `payoutId`. |
| **`DELETE`** | `/admin/users/:userId` | Admin (with 2FA) | Soft-deletes a user (record kept, audit logged). | `User` | **Update**: `status: deleted`, `deletedAt`. |
| **`PUT`** | `/admin/users/:userId/suspend` | Admin (with 2FA) | Suspends a user. | `User` | **Update**: `status: suspended`. |

### 3.5.2 Staff management (`/api/v1/owner/staff`)
Three equivalent path styles exist (`/owner/staff/...`, `/owner/staff/venues/:venueId/...`, `/owner/staff/:venueId/staff/...`); see `STAFF_DOCUMENTATION.md`.

| Method | Path | Authentication / Role | Description | Interacts With (Collections) | Operations |
|---|---|---|---|---|---|
| **`GET`** | `/owner/staff/permissions` | Owner, Admin | Grantable permission tokens with labels. | N/A | None (static list). |
| **`GET`** | `/owner/staff/me` | Owner, Staff, Admin | The caller's active staff assignments with permissions. | `StaffAssignment`, `Venue` | **Read**. |
| **`GET`** | `/owner/staff (also `/venues/:venueId`, `/:venueId/staff`)` | Owner, Admin | Lists staff with status invited, active or suspended. | `StaffAssignment`, `User` | **Read**. |
| **`POST`** | `/owner/staff (also `/venues/:venueId`, `/:venueId/staff`)` | Owner, Admin | Invites a staff member; the assignment stays `invited` until they accept. | `User`, `StaffAssignment` | **Create**: user if new, assignment. |
| **`GET`** | `/owner/staff/:staffId (same three path styles)` | Owner, Admin | One staff member. | `StaffAssignment`, `User` | **Read**. |
| **`PUT`** | `/owner/staff/:staffId/permissions (same three path styles)` | Owner, Admin | Replaces the permission list. | `StaffAssignment` | **Update**. |
| **`PUT`** | `/owner/staff/:staffId/status (same three path styles)` | Owner, Admin | Suspends or reactivates an accepted assignment. | `StaffAssignment` | **Update**. |
| **`DELETE`** | `/owner/staff/:staffId (same three path styles)` | Owner, Admin | Revokes access; the user returns to `player` if no other active or pending assignment. | `StaffAssignment`, `User` | **Update**: status `removed`; role reset. |

---

## 4. Background Jobs & Database Side-Effects

Besides API endpoints, background worker cron tasks running in the server context perform automated state transitions and mutations:

### 4.1 Payment Expiry Job (`payment-expiry.job.ts`)
* **Trigger**: Runs every minute.
* **Logic**: Finds `Booking` records with status `'pending_payment'` where `paymentExpiry` is past the current system time.
* **Database Operations**:
  * **Update**: Sets `Booking` status to `'cancelled'` and `cancelReason` to `"Payment timeout (15 mins)"`.
  * **Update**: Releases locked `Slot` records, changing their status back to `'available'` and removing `reservedBy` / `reservedUntil`.

### 4.2 Auto Slot Generator (`auto-slot-generator.job.ts`)
* **Trigger**: Runs daily at 01:00 Asia/Dhaka.
* **Logic**: Tops up future availability for active venues unless `autoGenerateSlots` is `false`.
* **Database Operations**:
  * **Insert**: New `Slot` documents (skipping ones that already exist).
* The former hourly `slot-cleanup` job was removed in ET-048: the payment-expiry job already releases expired reservations. Slots are no longer generated on every server boot.

### 4.3 Weekly Stats Job (`weekly-stats.job.ts`)
* **Trigger**: Mondays at 09:00 Asia/Dhaka.
* **Logic**: Sums confirmed-booking revenue per venue with one aggregate query.
* **Database Operations**:
  * **Read**: Aggregates `Booking` totals per venue.
  * **Update**: Sets `Venue.totalRevenue` with one `bulkWrite`.
