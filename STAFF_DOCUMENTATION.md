# Staff Role and Venue-Scoped Permissions

> Rewritten from the source on 2026-12-15 (ET-079). Staff are part of the launch (decision D-03); staff financial visibility is limited to `view_financials` (decision D-10). Every route and permission below was checked against `src/routes/owner/*`, `src/middleware/role.ts` and `src/models/StaffAssignment.model.ts`. The generated `docs/API_REFERENCE.md` is the authoritative route list.

## 1. Model

A **staff** member is a user (`role: 'staff'`) that an owner has assigned to one or more of the owner's venues. Permissions are **per venue**, stored in a `StaffAssignment` document, never on the user:

```ts
type StaffPermission =
  | 'manage_profile' | 'manage_pitches' | 'request_pricing'
  | 'view_financials' | 'manage_reviews' | 'manage_promotions';
type StaffAssignmentStatus = 'invited' | 'active' | 'suspended' | 'removed';
// StaffAssignment: staffId, venueId, invitedBy (owner), permissions[], status, joinedAt?, removedAt?
```

Rules enforced by the code:

1. **Opt-in invitations (ET-040).** An invitation creates an `invited` assignment. It does nothing until the invitee accepts it (`POST /profile/staff-invitations/:assignmentId/accept`; list with `GET /profile/staff-invitations`; decline with `.../decline`). Accepting makes the assignment `active`; a `player` becomes `staff` (owners and admins are never converted).
2. **Active only.** Staff access needs an `active` assignment for the specific venue. `suspended`, `invited` and `removed` give no access.
3. **Scoping (ET-052).** Booking lists, the dashboard, the venue list and pricing requests cover only the staff member's active venues. Foreign venue ids return 404.
4. **Instant revocation.** Removing an assignment ends access at once. If the user has no other active or pending assignment, their role goes back to `player`.
5. **Server-side only.** Hiding a button in the app is not security. The server checks every request.

## 2. Capability matrix

| Action | Owner | Staff, base access | Needs permission |
|---|:---:|:---:|---|
| View dashboard, bookings, slots, venues and pitches (own assigned venues) | yes | yes | none |
| Create manual walk-in bookings, update booking status | yes | yes | none |
| Generate and manage slots | yes | yes | none |
| Edit venue profile, photos, cover image | yes | no | `manage_profile` |
| Create, edit, delete pitches | yes | no | `manage_pitches` |
| Request a price change | yes | no | `request_pricing` |
| Read revenue reports for the venue | yes | no | `view_financials` |
| Read and respond to reviews | yes | no | `manage_reviews` |
| Manage venue coupons | yes | **never** (owners only at launch) | none: reserved token, not grantable |
| See revenue and commission fields on bookings and the dashboard | yes | no | `view_financials` (otherwise removed or `null`) |
| Create a venue, payouts, payout methods, security, tax and business settings, manage staff | yes | **never** | owner and admin only |

## 3. Permission tokens

| Token | Enforced on |
|---|---|
| `manage_profile` | `PUT /owner/grounds/:venueId`, `POST` and `DELETE /owner/grounds/:venueId/photos`, `PATCH /owner/grounds/:venueId/cover-image` |
| `manage_pitches` | `POST /owner/grounds/:venueId/pitches`, `PUT` and `DELETE .../pitches/:pitchId` |
| `request_pricing` | `POST /owner/grounds/:venueId/pricing-requests` |
| `view_financials` | the four `/owner/reports/*` endpoints, for venues where the staff member holds it. **Payout routes stay owner-only** |
| `manage_reviews` | `GET /owner/reviews/:venueId`, `POST /owner/reviews/:venueId/:reviewId/respond` |
| `manage_promotions` | **reserved, not grantable.** Coupons are owner-only at launch (`requireRole('owner')` on `/owner/coupons`); staff get 403 even if the token is present in old data |

**Decision (2026-12-16):** staff do not manage coupons at launch. `manage_promotions` stays in the model only so old data stays valid; the invite and update schemas do not accept it, and `/owner/coupons` is owner-only.

## 4. Guards

- `requireRole('owner','staff','admin')` and friends: 403 `Requires role: ...`.
- `requirePermission(token)` (`src/middleware/role.ts`): admins and owners pass; staff need an active assignment for `req.params.venueId` that includes the token, otherwise 403 `You do not have an active assignment for this venue` or `Access denied. Requires delegated permission: '<token>'`.
- Handlers that take no venue id resolve the staff member's scope from their active assignments (`getEffectiveOwnerId` and the scope helpers), never from the request body.

`tests/integration/staff.integration.js` and `tests/integration/authz.integration.js` cover the cross-owner, removed-staff and missing-permission cases.

## 5. Staff management API (owner and admin)

Mounted at `/api/v1/owner/staff`. Three equivalent path styles exist for compatibility: `/api/v1/owner/staff/...`, `/api/v1/owner/staff/venues/:venueId/...` and `/api/v1/owner/staff/:venueId/staff/...`. There is **no** `/api/v1/owner/venues/:venueId/staff` route. All except `/me` require `owner` or `admin`.

| Method and path | Purpose |
|---|---|
| `GET /permissions` | The grantable permission tokens with labels (five; `manage_promotions` is reserved and not listed) |
| `GET /me` | For staff (or owner): the caller's active assignments `{ assignments: [{ venueId, venueName, permissions }] }` |
| `GET /` or `GET /venues/:venueId` | List staff with status `invited`, `active` or `suspended`; each row has `assignmentId`, `status`, `permissions`, `joinedAt`, `staff` and the response has `total` |
| `POST /` or `POST /venues/:venueId` | Invite `{ email, name, phone?, permissions[] }`. Without a venue id the owner's oldest venue is used. 201 on success; 409 if the person already has an assignment for the venue or cannot be staff |
| `GET /:staffId` | One staff member (only if assigned to the caller's venues) |
| `PUT /:staffId/permissions` | Replace the permission list `{ permissions[] }` |
| `PUT /:staffId/status` | Suspend or reactivate. 409 `INVITATION_PENDING` for someone who has not accepted; 409 `STAFF_REMOVED` for a removed assignment. Owners cannot accept on a person's behalf |
| `DELETE /:staffId` | Revoke access; the user returns to `player` if no other active or pending assignment remains |

Request and response bodies use the standard envelope (see `docs/error-codes.md`). Every mutation here writes an audit log entry.
