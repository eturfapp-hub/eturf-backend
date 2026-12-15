# Security Overview

> Verified against the source on 2026-12-15 (ET-079). This describes what the code does today. It is an engineering description, not a certification. For the session and token details see `authentication.md`; for response and error codes see `error-codes.md`.

## Roles

`player`, `owner`, `staff`, `admin` (`User.role`). There are no passwords: people sign in with a one-time code sent by email (phone codes are unavailable until an SMS provider is chosen). Staff permissions are not on the user; they are per venue in `StaffAssignment` (see `../STAFF_DOCUMENTATION.md`).

## Authentication and sessions

- Access token: JWT (HS256), 1 hour, carries a session id (`sid`). The server checks the session on every request, so a revoked session stops working immediately.
- Refresh token: opaque, stored hashed, 30-day absolute lifetime, rotated on every use. Replaying a rotated token revokes the whole session (`REFRESH_REUSED`). A 10 s window tolerates a double submit (`REFRESH_RACE`).
- `JWT_SECRET` is required and must be strong; the server refuses to start in production with a missing or weak value.
- Admin accounts also need an authenticator-app code (TOTP). An admin token without the second factor is rejected on every route, including Socket.IO. The secret is stored encrypted with `TOTP_ENCRYPTION_KEY`; five wrong codes lock the admin for 15 minutes.
- One-time codes are random, stored hashed, valid 5 minutes, allow 5 wrong tries, and have a 60 s resend cooldown.

## Authorization

- Route guards: `requireRole(...)` and `requirePermission(token)` in `src/middleware/role.ts`.
- Ownership is enforced inside the data access, not only by role: owners reach only their own venues, staff only venues with an active assignment, players only their own bookings. Foreign ids return 404 so ids cannot be probed.
- Staff see financial fields only for venues where they hold `view_financials` (decision D-10); payout routes stay owner-only.
- `tests/integration/authz.integration.js` checks all documented routes against no token, forged token, revoked session, blocked user, wrong role and wrong owner.

## HTTP hardening (`src/app.ts`)

- `helmet` with its default headers, plus a strict API `Content-Security-Policy` (the API docs page overrides it).
- CORS is an allow-list built from `FRONTEND_URL`, `API_BACKEND_URL` and `CORS_ORIGINS`. Production never allows localhost or `*`.
- `sanitizeInput` rejects Mongo operator keys (`$...`, dotted keys) in bodies, queries and params, collapses repeated query parameters, and clamps `page` and `limit`. User text used in searches goes through an escaping helper (`searchRegex`).
- Request bodies are validated with zod. Schemas are not generally strict, so unknown keys are stripped by the schema in use rather than rejected; controllers build update objects from named fields (no mass assignment).
- Interactive API docs are off in production unless `ENABLE_API_DOCS=true`.

## Rate limiting

- Global: 100 requests per minute per IP on `/api` (`RATE_LIMIT_GLOBAL_MAX` overrides).
- Stricter limiters (`src/middleware/rateLimiters.ts`): OTP send and verify (per identifier and per IP), admin TOTP, refresh, booking writes, coupon checks, and image uploads (per user).
- In production the counters live in MongoDB so they hold across instances. Behind a load balancer set `TRUST_PROXY` to the number of proxy hops, or every client shares the proxy's IP.

## Data protection

- Money is whole taka (integers). Booking, payment, cancellation, expiry and payout changes run in MongoDB transactions, so the database must be a replica set; production refuses to start otherwise.
- Secrets live only in environment variables. `.env`, `google-services.json` and key files are git-ignored in this repo, and `scripts/check-hidden-payload.cjs` (run in CI) flags hidden payloads in config files.
- The structured logger redacts credentials, masks emails and phone numbers, and never logs request bodies, query strings, headers or IP addresses. OTP codes are printed only in development.
- Admin and money-related actions write an audit log entry (`src/middleware/audit.ts`).

## Known gaps

- No payment gateway yet (ET-015), so payments are not verified against a provider.
- Phone login is unavailable until an SMS provider is configured.
- No independent penetration test has been done. The ET-072 re-test was internal.
- Audit log entries are append-only by convention, not by database permission.
- Image uploads are checked by declared type, file signature and size; there is no malware scanning of uploads.
