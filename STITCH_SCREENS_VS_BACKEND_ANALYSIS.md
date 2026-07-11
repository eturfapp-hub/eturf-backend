# Stitch Mobile Screens vs. Backend — Field &amp; Gap Analysis

**Scope:** 32 Stitch-generated screens (player, owner, admin) under
`stitch_remix_of_remix_of_duplicate_of_booking_confirmation_success/.../`
compared against the current Express + MongoDB backend in `src/`.

**Method:** Three independent passes — (1) player-screen field extraction, (2) owner/admin-screen
field extraction, (3) full backend model/controller/route map — then reconciled below.

**How to read the tables:** `✅ Supported` = field/flow exists end-to-end today. `⚠️ Partial` = model
field exists but no route reads/writes it, or route exists but a field is missing. `❌ Missing` = no
model field and no route — pure mockup-only concept right now.

---

## 1. Executive Summary

The backend already models the **core booking marketplace** loop well: Venue → Pitch → Slot →
Booking → Payment(-status) → Review, plus player profile, favorites, friends, and owner
dashboard/reports/payouts. That's roughly **60–65% of what the 32 screens depict**.

The biggest structural gap is **there is no admin surface at all**. Every admin screen
(`admin_dashboard_overview`, `owner_approval_management`, `user_management`, `ground_management`,
`booking_management`, `revenue_analytics`) has no corresponding controller/route — only
`requireRole('owner','admin')` middleware exists, which lets an admin-flagged user reuse *owner*
endpoints. There is no admin-exclusive endpoint anywhere in the codebase.

The second biggest gap is the **owner-onboarding → approval → role-upgrade pipeline is a dead end**:
`OwnerApplication` can be created (`pending`) but nothing in the codebase ever sets it to
`approved`/`rejected`, and nothing ever flips `User.role` from `player` to `owner`. The mockups
(`owner_verification_step_1/2`, `owner_approval_management`) assume this pipeline is fully wired.

Third: several screens imply **entities that don't exist yet** — Pitch CRUD for owners, a
Payout/Transaction ledger, dedicated Notification/Admin-config CRUD, and an extensible
(non-fixed-4) amenities list.

Auth flow mismatch: the mockups (`phone_login_v2`, `otp_verification_v1`) show **phone-number + OTP**
login. The backend implements **email + OTP** only — `phone` fields exist on `User`/`Otp` models but
no route sends/verifies a phone OTP.

---

## 2. Backend Snapshot (for reference)

Base path: `/api/v1`. Response envelope: `{ statusCode, data, message, success }`.

| Router mount | File |
|---|---|
| `/auth` | `auth.routes.ts` |
| `/venues` | `player/venues.routes.ts` (public) |
| `/profile` | `player/profile.routes.ts` |
| `/bookings` | `player/bookings.routes.ts` |
| `/friends` | `player/friends.routes.ts` |
| `/reviews` | `player/reviews.routes.ts` |
| `/owner/grounds` | `owner/grounds.routes.ts` |
| `/owner/slots` | `owner/slots.routes.ts` |
| `/owner/bookings` | `owner/bookings.routes.ts` |
| `/owner/dashboard` | `owner/dashboard.routes.ts` |
| `/owner/reports` | `owner/reports.routes.ts` |
| `/owner/payouts` | `owner/payouts.routes.ts` |
| `/owner/security` | `owner/security.routes.ts` |
| `/owner/onboarding` | `owner/onboarding.routes.ts` |

Models: `User`, `Venue`, `Pitch`, `Slot`, `Booking`, `Review`, `Friendship`, `Notification`,
`Device`, `Otp`, `OwnerApplication`, `PayoutMethod`, `PlatformConfig`, `Promotion`, `Referral`.

**No admin routes/controllers exist.**

---

## 3. Auth &amp; Onboarding Screens

| Screen | Fields shown | Backend status |
|---|---|---|
| `phone_login_v2` | `countryCode`, `phoneNumber` | ❌ **Missing.** Backend auth is email+OTP only (`auth.controller.ts:sendOtp/verifyOtp`, body `{ email }`). No phone-OTP send/verify endpoint, despite `User.phone` and `Otp.phone` fields existing on the model. |
| `otp_verification_v1` | `otpCode` (6-digit), `phoneNumber` display, `resendTimer` | ⚠️ **Partial.** OTP verify flow exists (`verifyOtp`) but keyed by email, not phone. Resend cooldown isn't modeled server-side (Otp doc just has `expiresAt`; no rate-limit timestamp). |
| `welcome_screen_v2` / `welcome_cinematic_immersive` | Marketing only; implicit `userRole` selection (player vs "Join us as owner") | ✅ Navigation-only; role selection maps to `User.role` enum, but see §6 for the upgrade-path gap. |
| `profile_setup_enhanced_form` | `profilePhoto`, `fullName`, `username`, `email` (optional), `address.street/area/city` | ⚠️ **Partial.** `User.name`, `email`, `profilePhoto`, `city` exist and are updatable via `PUT /profile` + `POST /profile/avatar`. **Missing:** `username` (no field on `User` model at all), and structured `address.street`/`address.area` (only flat `city` exists, no street/area sub-fields). |

**Recommendation:** Decide once whether primary auth is phone or email — right now the UI and API disagree. If phone stays as the login mechanism, add `sendPhoneOtp`/`verifyPhoneOtp` endpoints or repurpose the existing ones to accept either identifier. Add `username` and structured address fields to `User` if the profile-setup screen is authoritative.

---

## 4. Player: Home, Explore, Ground Details

| Screen | Fields shown | Backend status |
|---|---|---|
| `marketplace_home_simplified_nav` | `location`, `searchQuery`, filter chips (near-me, price, size, rating), ground card (`name`, `images[]`, `rating`, `badge`, `address`, `nextAvailableSlot`, `pricePerHour`, `isFavorited`) | ✅ Mostly **Supported** via `GET /venues` (`city, minRating, sort, lat, lng, radius, amenities, page, limit`) and `Venue` model (`avgRating`, `images`, `dayRate/nightRate`, `city`). ⚠️ **Missing:** `nextAvailableSlot` (no field/aggregation returns "next open slot" per venue — would need a computed join against `Slot`), `badge`/tag concept ("Popular"/"Open Now" — not modeled), `isFavorited` flag isn't merged into the venue-list response (favorites live separately under `/profile/favorites`, client must cross-reference). |
| `explore_grounds` | `searchQuery`, `location`, `date`, `time`, format chips (5v5/7v7/11v11/Indoor), `recentSearches[]` | ⚠️ **Partial.** `GET /venues` has no `date`/`time`/`format` query params (only `city/minRating/sort/lat/lng/radius/amenities`) — can't filter grounds by "available at this date/time" or pitch type directly at the venue-list level (only at `GET /venues/:id/slots` per-venue). `recentSearches` history is not persisted anywhere. |
| `ground_details_map_bottom_v1` | `groundName`, `images[]`, `rating`, `reviewCount`, `address`, `distanceFromUser`, `amenities[]`, date/slot picker, `totalPrice`, lat/lng, `walkingDistanceMinutes` | ✅ **Supported** via `GET /venues/:venueId` (venue+pitches+reviews) and `GET /venues/:venueId/slots`. ⚠️ `distanceFromUser`/`walkingDistanceMinutes` not computed server-side (client would need to compute from lat/lng itself; no distance field returned). |

---

## 5. Player: Booking &amp; Payment Flow

| Screen | Fields shown | Backend status |
|---|---|---|
| `booking_details_payment` | booking summary, `paymentMethod` (bKash/Nagad/Card), `bookingFee`, `platformServiceCharge`, `totalPayable` | ✅ **Supported.** `POST /bookings` body `{ slotId, paymentMethod }`; `Booking` model has `totalAmount`, `platformFee`, `ownerPayout`. Matches well. |
| `booking_confirmation_with_share` | confirmation summary + share action | ✅ **Supported** for data (booking response has all fields). ❌ **Missing:** no share-link/deep-link generation endpoint (`share.generateLink`) — purely a client-side share-sheet concern, fine to leave client-only. |
| `manual_booking_success` (owner-facing, listed under player set) | `playerIdentity`/team, `paymentStatus`, `timeSlot`, `facility`, "Message Player", "Print Receipt", "Share via WhatsApp" | ⚠️ **Partial.** `POST /owner/bookings/manual` and `GET /owner/bookings/:id/receipt` cover the data. ❌ **Missing:** no messaging/chat system (`messaging.startThread` has no backend at all). |
| `booking_history` (owner-facing) | search, `playerName`, `bookingId`, `status`, `amountPaid`/`amountRefunded`, `cancellationReason`, "Rebook Slot" | ✅ Mostly **Supported** via `GET /owner/bookings` (`search, status, page, limit`) and `Booking.cancelReason`. ❌ **Missing:** "Rebook from template" endpoint. |
| `my_bookings_search_icon_update` (player) | `upcoming`/`past` tabs, booking card, "Cancel Booking" | ✅ **Supported** via `GET /bookings?status=upcoming|past` and `PUT /bookings/:id/cancel`. |

---

## 6. Player: Profile, Security, Payments

| Screen | Fields shown | Backend status |
|---|---|---|
| `edit_profile_2` (player) | `profilePhoto`, `fullName`, `email` (read-only), `phoneNumber`, `city` | ⚠️ **Partial.** `PUT /profile` only accepts `{ name, email, city }` — **`phoneNumber` update is not supported** (phone is set only at OTP/registration time, no update route), and the screen correctly shows email as locked (matches backend intent, since email is the login key). |
| `user_profile_1` / `user_profile_2` / `log_out_...` | profile summary, "Become an Owner", Points &amp; Milestones, My Friends, Referral Code, Offers, Favorites, "Switch to Owner Dashboard" (dual-role) | ✅ Milestones (`GET /profile/milestones`), Referral (`GET /profile/referral`), Offers (`GET /profile/offers`), Favorites (`GET /profile/favorites`), Friends (`GET /friends`) **all exist**. ❌ **Missing/broken:** "Become an Owner" → onboarding routes exist but never actually grant the `owner` role (see §8); "Switch to Owner Dashboard" implies a dual-role/mode-switch model — `User.role` is a single enum, not a settable list, so a user can't hold both roles simultaneously today, only `hasOwnerAccount: boolean` exists and is **never set by any code path**. Referral screen will show real referral **code** but the *history/reward list* will always be empty — `Referral` documents are never created (only `User.referredBy` is set at signup; no reward is ever computed). |
| `security_settings` (owner-facing in mockup set) | 2FA toggle, biometric toggle, device/session list, revoke | ✅ **Supported — but only for owners.** `GET/PUT /owner/security/*` exists and is fully wired to `User.twoFaEnabled/biometricEnabled` and `Device` model. ⚠️ **Gap:** there is no equivalent `/profile/security` (player) route — if the player app also needs this screen, it's currently owner-only by role-guard, not by design intent. |
| `mobile_financial_services` (payout gateways) | bKash/Nagad/Upay cards, `accountNumber`, add/edit/delete gateway | ✅ **Supported** via `POST/PUT/DELETE /owner/payouts/mfs` and `PayoutMethod` model. |

---

## 7. Owner: Grounds / Pitches / Slots

| Screen | Fields shown | Backend status |
|---|---|---|
| `owner_verification_step_1_nid` | `full_name`, `nid_number`, `nid_front_image`, `nid_back_image` | ✅ **Supported.** `POST /owner/onboarding/identity` matches exactly (`OwnerApplication.nidName/nidNumber/nidFrontPhoto/nidBackPhoto`). |
| `owner_verification_step_2_ground_details` | `ground_name`, `turf_type` (enum), `dimensions` (enum), `full_address`, `nearby_landmarks` | ✅ **Supported.** `POST /owner/onboarding/ground` matches `OwnerApplication` fields 1:1. |
| `add_ground_unified_location_flow` / `add_ground_with_day_night_rates` | `cover_photo`, `ground_name`, map-pin **or** manual address (`building_street`, `area_subdistrict`, `city`), `day_rate`, `night_rate`, amenities (4 fixed checkboxes) | ✅ Mostly **Supported.** `POST /owner/grounds` takes `name, description, address, city, dayRate, nightRate, amenities[], lat, lng` + `POST /owner/grounds/:id/photos`. ⚠️ **Gap:** mockup splits address into `building_street` + `area_subdistrict` + `city`; backend only has one flat `address: string` + `city` — sub-fields would need to be concatenated client-side or the model extended. |
| `edit_ground_add_amenities_button` | Same as above + a "+" button implying **custom/extensible amenities**, not just the fixed 4 | ⚠️ **Partial.** `Venue.amenities: string[]` is already a free-form array (not fixed enum), so extensible amenities **are supported by the data model** — the mockup's "+" affordance is achievable without a schema change, just needs the UI to POST arbitrary strings. `PUT /owner/grounds/:venueId` supports partial updates including `amenities`. |
| `ground_management` (admin table) | facility table with `status` transitions (Active/Pending/Suspended), "Suspend"/"Delete" | ❌ **Missing entirely.** No admin ground-moderation endpoint. `Venue.status` and `Venue.isApproved` exist on the model but nothing ever transitions them from `pending` → `active` — **every venue an owner creates is permanently invisible to players** (`GET /venues` filters `isApproved:true, status:'active'`) until someone manually edits Mongo. This is a **launch-blocking gap**. |
| `my_grounds_updated_nav` (owner) | ground card list, status badge, "+ Add New Ground" | ✅ **Supported** via `GET /owner/grounds`. |
| `slot_management` / `advanced_slot_management` | date picker, slot list (`time_range`, `price`, `available/active` toggle), "Add Slot", inline price edit, "Book Manually" shortcut, slot "history" | ✅ Mostly **Supported.** `GET/POST /owner/slots`, `POST /owner/slots/bulk`, `PUT /owner/slots/:id` (`price`, `status`), `DELETE /owner/slots/:id`. ❌ **Missing:** no slot change-history/audit log endpoint (the "history" icon in `advanced_slot_management` has nothing behind it). No direct Pitch CRUD (create/rename/delete a pitch/court) — only `GET /owner/grounds/:id` returns pitches; there's no `POST/PUT/DELETE` for `Pitch` at all, so a screen implying "add a new court to this ground" has no backend support. |

---

## 8. Owner: Bookings, Dashboard, Reports

| Screen | Fields shown | Backend status |
|---|---|---|
| `owner_manual_booking_form_1` / `_2` | slot summary, `player_team_name`, `phone_number`, `payment_status`, `booking_category`/`booking_reason` (walk-in/maintenance), `slot_rate`, `taxes_fees`, `total_amount` | ✅ **Supported.** `POST /owner/bookings/manual` covers `category, teamName, phone, paymentStatus, rate, date, startTime, endTime`. ⚠️ Oddity carried over from backend map: manual/walk-in bookings are attributed to the **owner's own `playerId`** (no real walk-in customer record) — fine for MVP but means "customer" isn't a queryable entity later. `taxes_fees` shown in mockup has no equivalent field (`platformFee` is hardcoded to `0` for manual bookings). |
| `owner_dashboard_operational_pro` | today's bookings/revenue, occupancy %, pending payments, recent slots feed | ✅ Mostly **Supported** via `GET /owner/dashboard` (`today, week, occupancyRate, totalVenues`) + `GET /owner/dashboard/recent-bookings`. ⚠️ `pending_payments_amount` (aggregate of unpaid bookings) is not directly returned by the dashboard endpoint today. |
| `owner_settings_quick_actions_update` | profile summary, "Payout Methods" (with verification badge), "Tax Documents", "Business Details", nav links | ⚠️ **Partial.** Payout methods ✅. ❌ **Missing:** "Tax Documents" and "Business Details" have no backend model/route at all — pure UI placeholders today. |
| `payout_methods` / `add_new_bank_account` / `edit_payout_details` | bank card w/ `verification_status`, `settlement_cycle`; add/edit bank form (`bank_name`, `account_holder_name`, `account_number`, `routing_number`, `branch_name`) | ✅ Mostly **Supported.** `POST/PUT /owner/payouts/bank`, model has all fields. ❌ **Missing:** no bank-account **delete** endpoint (only MFS has delete), no "set as default/primary" endpoint, `verification_status`/`settlement_cycle` fields don't exist on `PayoutMethod` model (only `isActive: boolean`) — these are purely decorative in the mockup right now. |
| `revenue_analytics` (admin) / `reports_analytics` (owner) | owner side: `total_revenue`, `total_bookings`, weekly chart, top grounds, recent transactions — ✅ **Supported** via `GET /owner/reports/summary|weekly|top-grounds|transactions`. Admin side: platform-wide gross booking value, commission, per-city breakdown, exportable table — ❌ **Missing entirely**, no admin financial rollup endpoint exists. |
| `booking_management` (admin table) | all-bookings table, filter tabs, "Mark Completed"/"Cancel"/"Refund", export | ❌ **Missing entirely.** No admin booking-moderation endpoint (owner's `GET/PUT` are scoped to their own venues only). No refund workflow/endpoint at all (only `paymentStatus: 'refunded'` enum value exists, nothing sets it programmatically outside player self-cancel). |

---

## 9. Owner Approval / Admin (biggest gap area)

| Screen | Fields shown | Backend status |
|---|---|---|
| `owner_approval_management` | approvals queue (`owner_name`, `owner_phone`, `ground_name`, `location`, `submitted_date`, `approval_status`), detail panel, "Approve"/"Reject"/"Request Modifications" | ❌ **Missing entirely.** `OwnerApplication.status` enum already supports `pending/approved/rejected/modifications_requested` and has `adminNote/reviewedBy/reviewedAt` fields ready — **but no route ever writes to them.** This is the single highest-value gap to close: the data model is done, only the admin controller/route is missing. |
| `admin_dashboard_overview` | platform KPIs, recent bookings, "Owner Requests" panel (approve/decline new partner + pricing-update requests) | ❌ **Missing entirely.** No admin dashboard aggregation endpoint. "Pricing update request" concept (owner asks to change rates, needs approval) has no model at all. |
| `user_management` | users table (`role`, `bookings_count`, `account_status`), Block/Unblock, "Create New User" | ⚠️ **Partial.** `User.isBlocked: boolean` exists on the model — **but no endpoint ever reads or sets it.** No admin user-list endpoint, no block/unblock endpoint, no admin-initiated user creation. |
| `ground_management` (admin) | see §7 — ground approve/suspend | ❌ Missing (see above; tied to the same `Venue.status/isApproved` gap). |

**Net effect:** the whole admin experience (6 screens) needs a new `src/routes/admin/*` + `src/controllers/admin/*` layer built essentially from scratch. The good news: every model field the admin screens need (`OwnerApplication.status/adminNote/reviewedBy`, `Venue.status/isApproved`, `User.isBlocked/role`) already exists — this is a controller/route gap, not a schema gap.

---

## 10. Field-Level Gaps Summary (quick-reference table)

| Entity | Fields shown in mockups but absent from backend models | Notes |
|---|---|---|
| `User` | `username`, structured `address.street/area`, phone-based login | add if profile_setup_enhanced_form is authoritative |
| `Venue` | `nextAvailableSlot`, `badge`/tag, `pitchCount`/`occupancyRate`/`totalRevenue` (fields exist but are **never written**, so any screen reading them directly from `Venue` gets stale zeros — they're computed live elsewhere instead) | recompute-on-write or keep as derived query, not raw fields |
| `PayoutMethod` | `verification_status`, `settlement_cycle`, bank delete endpoint, "set default" | |
| `Booking` | `taxes_fees` as a distinct line item (only `platformFee` exists) | |
| `Notification` | `payment_expiry`, `match_invite`, `owner_approved`, `review_reminder` types declared but **never emitted** by any job/controller | payment-expiry job should be checked — likely a real gap |
| `Friendship` | pending-requests list, decline (vs delete), block-user flow (schema supports `blocked` status + `blockedBy` but nothing sets it) | |
| `Review` | "My Reviews" listing for player, owner replies, edit/delete | |
| *(new)* Admin | entire approval/moderation/user-mgmt/platform-config/promotions CRUD surface | see §9 |
| *(new)* Tax Documents / Business Details | no model at all | owner_settings_quick_actions_update |
| *(new)* Messaging | "Message Player" action has no chat backend | manual_booking_success |
| *(new)* Pitch CRUD | owners can't add/edit/remove individual courts/pitches, only the parent Venue | |

---

## 11. Priority Recommendations

1. **Unblock venue visibility (P0):** Wire an approval action (even a minimal admin endpoint) that flips `Venue.status → 'active'` and `isApproved → true` — right now every venue an owner creates is invisible to players forever.
2. **Close the owner-approval loop (P0):** Build `PUT /admin/owner-applications/:id/approve|reject`, which should also flip the applicant's `User.role → 'owner'` (currently never happens anywhere). This single change unblocks `owner_verification_step_2`, `owner_approval_management`, and the "Become an Owner" flow in `user_profile_1`.
3. **Decide the auth identifier (P0):** Reconcile phone-based mockups vs. email-based backend before building more UI on either assumption.
4. **Stand up a minimal admin layer (P1):** `admin_dashboard_overview`, `user_management`, `ground_management`, `booking_management`, `revenue_analytics` all need new routes — but reuse existing model fields (`isBlocked`, `status`, `isApproved`) rather than adding new ones.
5. **Small model additions (P2):** `username`, split address fields, `PayoutMethod.verificationStatus/settlementCycle`, `Booking` tax-fee line item.
6. **Defer/descope (P3, low value vs. effort):** in-app messaging (`manual_booking_success`), tax-document management, slot change-history/audit log, "rebook from template".
