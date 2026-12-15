// ET-079: routes that existed without an OpenAPI entry. Every route here is checked by tests/contract.test.js, so a path
// that does not exist, or a new route without an entry, fails CI.
import { z } from 'zod';
import { registry } from './registry';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
type Status = 200 | 201 | 400 | 401 | 403 | 404 | 409;

const toOpenApiPath = (p: string) => '/api/v1' + p.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
const ref = (s: Status) => {
  const name = { 200: '200_OK', 201: '201_Created', 400: '400_BadRequest', 401: '401_Unauthorized', 403: '403_Forbidden', 404: '404_NotFound', 409: '409_Conflict' }[s];
  return { $ref: `#/components/responses/${name}` };
};
const objectId = z.string().length(24).openapi({ description: 'MongoDB ObjectId' });

function doc(opts: {
  method: Method;
  path: string;
  tag: string;
  summary: string;
  description: string;
  body?: z.ZodTypeAny;
  query?: Record<string, z.ZodTypeAny>;
  auth?: boolean;
  statuses?: Status[];
}) {
  const params = [...opts.path.matchAll(/:([A-Za-z0-9_]+)/g)].map((m) => m[1]);
  const authed = opts.auth !== false;
  const statuses = opts.statuses ?? [200, 400, 401, 403, 404];
  registry.registerPath({
    method: opts.method,
    path: toOpenApiPath(opts.path),
    summary: opts.summary,
    description: opts.description,
    tags: [opts.tag],
    ...(authed ? { security: [{ bearerAuth: [] }] } : {}),
    request: {
      ...(params.length ? { params: z.object(Object.fromEntries(params.map((p) => [p, objectId]))) } : {}),
      ...(opts.query ? { query: z.object(opts.query) } : {}),
      ...(opts.body ? { body: { content: { 'application/json': { schema: opts.body } } } } : {}),
    },
    responses: Object.fromEntries(statuses.map((s) => [s, ref(s)])),
  });
}

const enabled = z.object({ enabled: z.boolean() });
const permission = z.enum(['manage_profile', 'manage_pitches', 'request_pricing', 'view_financials', 'manage_promotions']);
const inviteBody = z.object({
  email: z.string().email(), name: z.string().min(2), phone: z.string().optional(), permissions: z.array(permission).default([]),
});
const permissionsBody = z.object({ permissions: z.array(permission) });
const statusBody = z.object({ status: z.enum(['active', 'suspended']) });
const bank = z.object({
  bankName: z.string().min(2).max(80), accountHolderName: z.string(), accountNumber: z.string().regex(/^\d{6,20}$/),
  routingNumber: z.string().optional(), branchName: z.string().optional(),
});
const mfs = z.object({ type: z.enum(['bkash', 'nagad', 'upay']), mfsPhone: z.string().regex(/^01[3-9]\d{8}$/) });

// ---- Authentication ----
doc({ method: 'post', path: '/auth/refresh', tag: 'Authentication', auth: false, statuses: [200, 400, 401],
  summary: 'Exchange a refresh token for a new session',
  description: 'Rotates the refresh token: the presented token stops working and a new access token (1 hour) and refresh token are returned. Presenting an already-used refresh token revokes the whole session. Rate limited per IP.',
  body: z.object({ refreshToken: z.string().min(20).max(300) }) });
doc({ method: 'post', path: '/auth/admin/verify-totp', tag: 'Authentication', auth: false, statuses: [200, 400, 401, 403],
  summary: 'Admin sign-in step 2: authenticator code',
  description: 'The email or phone code only returns a 5-minute challenge for an admin. This call exchanges that challenge plus a 6-digit authenticator (TOTP) code for the admin session. 5 wrong codes lock the account for 15 minutes; a code that was already used is rejected. Returns 503 if the server has no TOTP_ENCRYPTION_KEY.',
  body: z.object({ challengeToken: z.string().min(20).max(2000), code: z.string().regex(/^\d{6}$/) }) });

// ---- Player: profile ----
const P = 'Player - Profile';
doc({ method: 'post', path: '/profile/email/request-otp', tag: P, statuses: [200, 400, 401, 409],
  summary: 'Start an email change', description: 'Sends a 6-digit code to the NEW address. The email can only be changed by proving ownership of the new address; it is no longer accepted in the profile update. Rate limited and cooldown-protected.',
  body: z.object({ email: z.string().email() }) });
doc({ method: 'put', path: '/profile/email/confirm', tag: P, statuses: [200, 400, 401, 409],
  summary: 'Confirm an email change', description: 'Verifies the code sent to the new address and switches the account email. Wrong codes are counted and the code is locked after 5 tries.',
  body: z.object({ email: z.string().email(), otp: z.string().length(6) }) });
doc({ method: 'get', path: '/profile/staff-invitations', tag: P, statuses: [200, 401],
  summary: 'List my pending staff invitations', description: 'Venues whose owners invited the signed-in user to join their staff. Invitations are opt-in: nothing takes effect until the user accepts.' });
doc({ method: 'post', path: '/profile/staff-invitations/:assignmentId/accept', tag: P,
  summary: 'Accept a staff invitation', description: 'Activates the assignment and switches the user to the staff role for that venue. Only the invited user can accept.' });
doc({ method: 'post', path: '/profile/staff-invitations/:assignmentId/decline', tag: P,
  summary: 'Decline a staff invitation', description: 'Removes the pending invitation. Only the invited user can decline.' });
doc({ method: 'put', path: '/profile/notifications/:id/read', tag: P, statuses: [200, 401, 404],
  summary: 'Mark one of my notifications as read', description: 'Only the owner of the notification can mark it; another user\'s notification id returns 404.' });
doc({ method: 'put', path: '/profile/security/biometric', tag: P, statuses: [200, 400, 401],
  summary: 'Turn the app biometric lock on or off', description: 'Stores the preference on the account. The lock itself is enforced on the device.', body: enabled });

// ---- Player: friends ----
doc({ method: 'post', path: '/friends/block/:userId', tag: 'Player - Friends',
  summary: 'Block a user', description: 'Creates or updates the friendship record as blocked by the caller. Blocking yourself or an unknown user is rejected, and it never overwrites a block the other user placed.' });
doc({ method: 'delete', path: '/friends/:friendshipId/block', tag: 'Player - Friends',
  summary: 'Unblock a user', description: 'Only the user who placed the block can remove it.' });

// ---- Owner: bookings and grounds ----
doc({ method: 'put', path: '/owner/bookings/:bookingId/status', tag: 'Owner - Bookings', statuses: [200, 400, 401, 403, 404, 409],
  summary: 'Update a booking status', description: 'Owners and staff with access to the venue may confirm, complete or cancel a booking. A cancelled booking cannot be revived and an owner cannot set it to refunded. The change is applied in one transaction.',
  body: z.object({ status: z.enum(['confirmed', 'completed', 'cancelled']).optional(), paymentStatus: z.string().optional() }) });
doc({ method: 'patch', path: '/owner/grounds/:venueId/cover-image', tag: 'Owner - Grounds',
  summary: 'Choose the venue cover image', description: 'The URL must already be one of the venue\'s own uploaded photos.',
  body: z.object({ coverImage: z.string().url() }) });
doc({ method: 'delete', path: '/owner/grounds/:venueId/photos', tag: 'Owner - Grounds',
  summary: 'Delete one venue photo', description: 'Removes the photo from the venue and, if it was the cover image, picks another.',
  body: z.object({ photoUrl: z.string().min(1) }) });

// ---- Owner: notifications ----
doc({ method: 'get', path: '/owner/notifications', tag: 'Owner - Dashboard & Analytics', statuses: [200, 401, 403],
  summary: 'Owner notification inbox', description: 'Paginated notifications for the signed-in owner.',
  query: { page: z.string().optional(), limit: z.string().optional() } });
doc({ method: 'put', path: '/owner/notifications/:id/read', tag: 'Owner - Dashboard & Analytics', statuses: [200, 401, 403, 404],
  summary: 'Mark one owner notification as read', description: 'Another owner\'s notification id returns 404.' });
doc({ method: 'put', path: '/owner/notifications/read', tag: 'Owner - Dashboard & Analytics', statuses: [200, 401, 403],
  summary: 'Mark all owner notifications as read', description: 'Marks every unread notification of the signed-in owner as read.' });

// ---- Owner: payouts and security ----
const PO = 'Owner - Payouts & Security';
doc({ method: 'get', path: '/owner/payouts/balance', tag: PO, statuses: [200, 401, 403],
  summary: 'Available payout balance', description: 'Returns availableBalance, totalSettled and totalProcessing in BDT, computed on the server from recorded bookings and payouts. Never a fixed or fallback number.' });
doc({ method: 'get', path: '/owner/payouts/history', tag: PO, statuses: [200, 401, 403],
  summary: 'Payout history', description: 'Paginated list of the owner\'s payout requests and payments.', query: { page: z.string().optional(), limit: z.string().optional() } });
doc({ method: 'post', path: '/owner/payouts/request', tag: PO, statuses: [200, 201, 400, 401, 403, 409],
  summary: 'Request a payout', description: 'Creates a pending request for admin review. The amount is capped by the server-computed balance (whole taka, minimum applies) and the destination must be one of the owner\'s verified payout methods; destination details are copied from the server\'s records, never from the request.  Overlapping requests cannot overdraw the balance.',
  body: z.object({ amount: z.number().int().min(1), destination: z.string().min(2), method: z.string().optional(), notes: z.string().max(500).optional() }) });
doc({ method: 'put', path: '/owner/payouts/:id/default', tag: PO, statuses: [200, 401, 403, 404],
  summary: 'Make a payout method the default', description: 'The method must belong to the signed-in owner.' });
doc({ method: 'put', path: '/owner/payouts/bank/:id', tag: PO, statuses: [200, 400, 401, 403, 404],
  summary: 'Update a bank account', description: 'Partial update of one of the owner\'s own bank accounts. Account and routing numbers are validated.', body: bank.partial() });
doc({ method: 'delete', path: '/owner/payouts/bank/:id', tag: PO, statuses: [200, 401, 403, 404],
  summary: 'Delete a bank account', description: 'Only the owner\'s own bank accounts.' });
doc({ method: 'put', path: '/owner/payouts/mfs/:id', tag: PO, statuses: [200, 400, 401, 403, 404],
  summary: 'Update a mobile-wallet payout method', description: 'Partial update of one of the owner\'s own bKash, Nagad or Upay numbers.', body: mfs.partial() });
doc({ method: 'delete', path: '/owner/payouts/mfs/:id', tag: PO, statuses: [200, 401, 403, 404],
  summary: 'Delete a mobile-wallet payout method', description: 'Only the owner\'s own methods.' });
doc({ method: 'get', path: '/owner/security', tag: PO, statuses: [200, 401, 403],
  summary: 'Owner security settings', description: 'Two-factor and biometric preferences of the signed-in owner.' });
doc({ method: 'put', path: '/owner/security/2fa', tag: PO, statuses: [200, 400, 401, 403],
  summary: 'Turn the two-factor preference on or off', description: 'Stores the preference on the account.', body: enabled });
doc({ method: 'put', path: '/owner/security/biometric', tag: PO, statuses: [200, 400, 401, 403],
  summary: 'Turn the biometric lock preference on or off', description: 'Stores the preference on the account.', body: enabled });
doc({ method: 'get', path: '/owner/security/devices', tag: PO, statuses: [200, 401, 403],
  summary: 'List signed-in devices', description: 'Devices registered for the signed-in owner.' });
doc({ method: 'delete', path: '/owner/security/devices/:deviceId', tag: PO, statuses: [200, 401, 403, 404],
  summary: 'Sign out one device', description: 'Revokes the device and the sessions that belong to it.' });
doc({ method: 'post', path: '/owner/security/devices/revoke-all', tag: PO, statuses: [200, 401, 403],
  summary: 'Sign out all devices', description: 'Revokes every device and session of the signed-in owner.' });

// ---- Owner: staff ----
const S = 'Owner - Staff Management';
doc({ method: 'get', path: '/owner/staff/me', tag: S, statuses: [200, 401, 403],
  summary: 'My staff access', description: 'For a staff member: each venue they have an active assignment for, with the permissions granted on it. Owners get their own venues. Used by the app to decide which screens to show; the server enforces the same rules on every request.' });
doc({ method: 'post', path: '/owner/staff', tag: S, statuses: [201, 400, 401, 403, 404, 409],
  summary: 'Invite staff', description: 'Creates a pending invitation for the venue in the body (venueId), or for the owner\'s oldest venue when none is given. It takes effect only after the invited user accepts it.', body: inviteBody });
doc({ method: 'get', path: '/owner/staff/:staffId', tag: S, statuses: [200, 401, 403, 404],
  summary: 'Get one staff member', description: 'Only staff assigned to the signed-in owner\'s venues; anyone else returns 404.' });
doc({ method: 'put', path: '/owner/staff/:staffId/permissions', tag: S, statuses: [200, 400, 401, 403, 404],
  summary: 'Change a staff member\'s permissions', description: 'Replaces the delegated permissions. Financial reports need view_financials; payouts stay owner-only.', body: permissionsBody });
doc({ method: 'put', path: '/owner/staff/:staffId/status', tag: S, statuses: [200, 400, 401, 403, 404],
  summary: 'Suspend or reactivate a staff member', description: 'Suspended staff lose access immediately.', body: statusBody });
doc({ method: 'delete', path: '/owner/staff/:staffId', tag: S, statuses: [200, 401, 403, 404],
  summary: 'Remove a staff member', description: 'Removes this owner\'s assignments of the user. The user goes back to the player role when they have no other active or pending assignment. A staff id that has no assignment from the signed-in owner returns 404.' });
doc({ method: 'get', path: '/owner/staff/:venueId/staff', tag: S, statuses: [200, 401, 403, 404],
  summary: 'List staff of a venue (alias)', description: 'Alias of GET /owner/staff/venues/{venueId}, kept for older clients.' });
doc({ method: 'post', path: '/owner/staff/:venueId/staff', tag: S, statuses: [201, 400, 401, 403, 404, 409],
  summary: 'Invite staff to a venue (alias)', description: 'Alias of POST /owner/staff/venues/{venueId}.', body: inviteBody });
doc({ method: 'get', path: '/owner/staff/:venueId/staff/:staffId', tag: S, statuses: [200, 401, 403, 404],
  summary: 'Get a venue staff member (alias)', description: 'Alias of GET /owner/staff/venues/{venueId}/{staffId}.' });
doc({ method: 'put', path: '/owner/staff/:venueId/staff/:staffId/permissions', tag: S, statuses: [200, 400, 401, 403, 404],
  summary: 'Change venue staff permissions (alias)', description: 'Alias of PUT /owner/staff/venues/{venueId}/{staffId}/permissions.', body: permissionsBody });
doc({ method: 'put', path: '/owner/staff/:venueId/staff/:staffId/status', tag: S, statuses: [200, 400, 401, 403, 404],
  summary: 'Suspend or reactivate venue staff (alias)', description: 'Alias of PUT /owner/staff/venues/{venueId}/{staffId}/status.', body: statusBody });
doc({ method: 'delete', path: '/owner/staff/:venueId/staff/:staffId', tag: S, statuses: [200, 401, 403, 404],
  summary: 'Remove venue staff (alias)', description: 'Alias of DELETE /owner/staff/venues/{venueId}/{staffId}.' });

// ---- Admin ----
doc({ method: 'put', path: '/admin/users/:userId/suspend', tag: 'Admin - User & Venue Management', statuses: [200, 401, 403, 404],
  summary: 'Suspend a user', description: 'Admin only (requires the second factor). Recorded in the audit log.' });
doc({ method: 'delete', path: '/admin/users/:userId', tag: 'Admin - User & Venue Management', statuses: [200, 401, 403, 404],
  summary: 'Delete (soft-delete) a user', description: 'Admin only (requires the second factor). The record is kept; recorded in the audit log.' });
