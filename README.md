# Eturf Backend API

Node.js, Express and TypeScript API on MongoDB for the Eturf turf-booking platform: email one-time-code sign-in with server-side sessions, venue and slot management, transactional bookings, owner operations (payouts, reports, staff, coupons), staff delegation, and an admin API protected by a second factor.

## Documentation

| Document | What it is |
|---|---|
| [docs/API_REFERENCE.md](./docs/API_REFERENCE.md) | Generated route reference (authoritative route list) |
| [docs/architecture.md](./docs/architecture.md) | Request flow, folders, jobs, realtime |
| [docs/authentication.md](./docs/authentication.md) | Sign-in, sessions, refresh tokens, admin 2FA |
| [docs/security.md](./docs/security.md) | Controls in place and known gaps |
| [docs/error-codes.md](./docs/error-codes.md) | Response envelope and every emitted code |
| [docs/observability.md](./docs/observability.md) | Logging, request ids, error hook, health checks |
| [docs/payments.md](./docs/payments.md) | bKash/Nagad payment with admin confirmation, full or half payment, fees, payouts (D-22) |
| [docs/openapi.md](./docs/openapi.md), [docs/contributing.md](./docs/contributing.md), [docs/versioning.md](./docs/versioning.md) | Working on the API |
| [STAFF_DOCUMENTATION.md](./STAFF_DOCUMENTATION.md) | Staff role and per-venue permissions |
| [ENDPOINT_DATABASE_MAP.md](./ENDPOINT_DATABASE_MAP.md) | Models and background jobs (endpoint rows are partly dated; see its banner) |
| [API_DOCUMENTATION.md](./API_DOCUMENTATION.md) | Older narrative API guide (see its notice) |
| [Eturf-API.postman_collection.json](./Eturf-API.postman_collection.json) | Hand-maintained Postman requests (checked 2026-12-15: 155 of 184 routes; missing the sessions/refresh, staff invitation, email change, notification, payout balance/history/request, review reply, booking status, cover/photo and a few admin routes). Use `docs/API_REFERENCE.md` for the full list |
| [docs/archive/](./docs/archive/) | Historical specs, not contracts |

Project planning documents (decisions, overview, roadmap, audit, changelog) live in the workspace root next to this repository and are not part of it. When documents disagree, trust the source code and the generated reference.

## Current state

- **Sign-in:** email codes work. Phone codes return `503 SMS_NOT_CONFIGURED` until an SMS provider is chosen. No payment gateway is integrated yet, so payment confirmation and refunds are not provider-verified.
- **Admin:** every admin route needs an authenticator-app code in addition to the email code. Enrol admins with `npm run admin:setup -- --email <address>`.
- **Database:** MongoDB **replica set** required (bookings, payments, cancellations and payouts use transactions). Production refuses to start on a standalone server.
- **Secrets:** nothing has a default. `JWT_SECRET` must be strong or the server will not start; `TOTP_ENCRYPTION_KEY` is required for admin login.

## Local development

```bash
npm ci --ignore-scripts      # install without running dependency scripts
cp .env.example .env         # then fill in the values; never commit it
npm run dev                  # ts-node-dev on PORT (default 4000)
```

Environment variables (see `.env.example` and `src/config/env.ts`): `PORT`, `NODE_ENV`, `LOG_LEVEL`, `MONGODB_URI`, `JWT_SECRET`, `TOTP_ENCRYPTION_KEY`, `FRONTEND_URL`, `CORS_ORIGINS`, `API_BACKEND_URL`, `TRUST_PROXY`, `RATE_LIMIT_GLOBAL_MAX`, `ENABLE_API_DOCS`, `CLOUDINARY_*`, `SMTP_*`, `FIREBASE_SERVICE_ACCOUNT_PATH` or `FIREBASE_SERVICE_ACCOUNT_BASE64` (push notifications only).

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` / `build` / `start` | Develop, compile, run the compiled server |
| `npm run lint` | ESLint |
| `npm test` | Unit and contract tests |
| `npm run test:integration` | Real-database and HTTP tests (needs `MONGO_TEST_URI`, a replica set) |
| `npm run routes:export` / `docs:api` | Regenerate `contract/routes.json` and the API reference |
| `npm run admin:setup` | Enrol an admin's authenticator |
| `npm run migrate:et026` / `migrate:et027` | One-off migrations (indexes, money to whole taka). Run on a copy of the database first |

## Health checks

`GET /health` answers `{ "status": "ok" }` while the process is up. Point an uptime monitor at `GET /health/ready`, which also checks the database.
