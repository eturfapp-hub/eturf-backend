# Authentication & Authorization

> Reviewed against the code on 2026-12-16 (ET-079). Sources: `src/controllers/auth.controller.ts`, `src/services/otp.service.ts`, `src/services/session.service.ts`, `src/middleware/auth.ts`, `src/middleware/role.ts`. The exact request and response shapes are in `API_REFERENCE.md` (generated).

## Overview
There are no passwords. A user proves control of an email address with a one-time code and receives a server-side session: a short-lived access token (JWT) and a rotating refresh token.

## Sign-in with an email code
1. `POST /api/v1/auth/send-otp { email }` sends a random 6-digit code. Codes are stored hashed, expire after **5 minutes** and can be requested again after **60 seconds**. Requests are also rate-limited per IP and per account.
2. `POST /api/v1/auth/verify-otp { email, otp }` checks the code. A code allows **5 wrong attempts**, then it is deleted. A used code cannot be used again. A new account is created on first sign-in with the `player` role.
3. The response contains `token` (access token), `refreshToken`, `expiresIn` and the `user`.

**Phone codes are not available.** No SMS provider is integrated, so `POST /auth/phone/send-otp` and `/auth/phone/verify-otp` answer `503 SMS_NOT_CONFIGURED` outside development, where the code is only printed to the server console.

## Sessions and tokens
- **Access token:** HS256 JWT, **1 hour**, carrying the user id, role and a session id (`sid`). It is only valid while that server-side session is live, so signing out, revoking a device or blocking a user takes effect immediately.
- **Refresh token:** `POST /api/v1/auth/refresh { refreshToken }` returns a new access token and a new refresh token. The old one stops working. The session has an absolute lifetime of **30 days**. Presenting a refresh token that was already used revokes the whole session (a 10-second window tolerates two near-simultaneous refreshes from the same client).
- **Sign out:** `POST /auth/logout` ends the current session. Owners can end one device's sessions (`DELETE /owner/security/devices/{deviceId}`) or all of them (`POST /owner/security/devices/revoke-all`). There is no equivalent "sign out everywhere" route for players yet.
- **Server secret:** the server refuses to start without a strong `JWT_SECRET` (at least 32 characters, not a placeholder).
- **Mobile app:** the app keeps the tokens in the device keychain (`expo-secure-store`), renews the access token silently and signs the user out when a refresh fails.

## Roles
| Role | Description |
|---|---|
| `player` | Default. Browses venues, books, reviews. |
| `owner` | Owns venues. Everything under `/owner/*` is limited to the owner's own venues. |
| `staff` | Invited by an owner. Works only on the venues of their active assignments, limited by the permissions granted for each. |
| `admin` | Platform operator. Needs a second factor (below). |

### Staff
- An owner invites by email. The invitation is **opt-in**: nothing takes effect until the invited user accepts it (`/profile/staff-invitations`).
- Permissions per venue: `manage_profile`, `manage_pitches`, `request_pricing`, `view_financials`. (`manage_promotions` exists in the model but the invite and update validation rejects it, so it cannot be granted.)
- Financial reports are readable by staff only where they hold `view_financials`, and money fields are removed from booking responses otherwise. Payouts, security, staff management, tax and business details are owner-only.
- `GET /owner/staff/me` returns the caller's venues and permissions; the server enforces the same rules on every request.

### Admin second factor
Signing in as an admin with the email or phone code does not give a session. It returns a 5-minute challenge, and `POST /auth/admin/verify-totp { challengeToken, code }` exchanges it plus a 6-digit authenticator (TOTP) code for the session. 5 wrong codes lock the account for 15 minutes and a code that was already used is rejected. Admin sessions without the second factor are rejected everywhere, including the live socket server. Admins cannot be created through the API: enrol with `npm run admin:setup -- --email <address>` (needs `TOTP_ENCRYPTION_KEY`; without it admin sign-in answers 503).

## Authorization checks
1. `verifyAuthToken` validates the token and the live session, loads the user and rejects blocked or deleted accounts.
2. `requireRole(...)` allows the route only for the listed roles.
3. Ownership is checked against the data: owner and staff handlers resolve the venue from the request and return `404` for venues the caller has no access to, so a guessed id leaks nothing. `tests/integration/security.integration.js` runs every route as each kind of caller (no token, forged, revoked, wrong role, wrong owner, removed staff).
4. Admin and money-related actions are written to the audit log.

## Known gaps
- No password or account recovery: losing access to the email address means losing the account.
- Admin recovery codes do not exist; recovery means an operator re-running `admin:setup`.
- Admin panel sign-in (ET-103): send the email code with `targetApp: "admin"` on both `/auth/send-otp` and `/auth/verify-otp`. Only an existing admin is sent a code (the answer is identical for anyone else), and verifying never creates an account or a session for a non-admin; it answers the generic `OTP_INVALID`. The admin session lasts 8 hours and has no refresh token. The panel itself is being wired up under ET-103 to ET-124.
