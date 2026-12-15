# Backend Architecture

> Rewritten from the source on 2026-12-15 (ET-079). The earlier version described an "enterprise" repository layer and testability guarantees that the code does not have. This one only states what exists. The authoritative route list is `API_REFERENCE.md` (generated); the authoritative route manifest is `../contract/routes.json`.

## Stack

Node 20.19+, Express 4, TypeScript, Mongoose 9 on MongoDB (a replica set is required), zod 4 for validation, Socket.IO for realtime, node-cron 4 for scheduled jobs, Cloudinary for images, Nodemailer for email. Deployed as a long-running server (`src/app.ts`) or as a serverless entry (`api/index.ts`).

## How a request flows

```
client -> requestLogger (X-Request-Id) -> helmet + API CSP -> CORS allow-list
       -> JSON body parsing -> sanitizeInput -> global rate limit
       -> audit middleware (money / admin mutations) -> route
       -> verifyAuthToken -> requireRole / requirePermission
       -> controller (zod parse inline) -> service or model -> ApiResponse
       -> errorHandler (ApiError -> coded JSON; anything else -> generic 500 + log)
```

There is **no repository layer**. Controllers parse input with zod (mostly inline; `src/validators/validateRequest.ts` is used on only a few routes) and call Mongoose models directly. The `src/services` files hold only logic shared by several controllers or that needs transactions.

## Folders (`src/`)

| Folder | Contents |
|---|---|
| `config/` | `env.ts` (validated environment), `database.ts` (connection, replica-set check), `cors.ts` (origin allow-list, API CSP), Cloudinary |
| `controllers/` | `player/`, `owner/`, `admin/` handlers plus `auth.controller.ts` |
| `routes/` | `auth.routes.ts`, `player/`, `owner/`, `admin/`. Mounted under `/api/v1/...` in `app.ts` |
| `middleware/` | `auth.ts`, `role.ts`, `venueAccess.ts`, `rateLimiters.ts`, `audit.ts`, `multer.middleware.ts`, `requestLogger.ts`, `errorHandler.ts` |
| `models/` | 26 Mongoose models (User, Session, Otp, Venue, Pitch, Slot, Booking, Payout, PayoutMethod, Disbursement, Refund, Dispute, Promotion, Review, StaffAssignment, AuditLog, Notification, Device, ...) |
| `services/` | `booking`, `coupon`, `slot`, `session`, `otp`, `totp`, `adminAuth`, `email`, `notification`, `review` |
| `jobs/` | `payment-expiry` (every minute), `auto-slot-generator` (01:00 Dhaka), `weekly-stats` (Monday 09:00 Dhaka) |
| `socket/` | `slot.socket.ts` |
| `schemas/`, `validators/`, `interfaces/`, `types/` | zod schemas, validation helper, shared types |
| `docs/` | OpenAPI generation (`openapi/`), Swagger setup |
| `utils/` | `ApiError`, `ApiResponse`, `dhakaTime`, `queryParams`, `logger`, `monitoring`, `routeTable`, `money` helpers |
| `scripts/` | seed data, `adminSetup`, migrations `migrateEt026Indexes` and `migrateEt027Money` |

## API surface

Mounted prefixes: `auth`, `venues`, `bookings`, `profile`, `friends`, `reviews`; `owner/{grounds,slots,bookings,dashboard,reports,payouts,security,onboarding,staff,reviews,coupons,notifications}`; `admin/{dashboard,owner-applications,venues,users,bookings,reports,pricing-requests,coupons,refunds,payouts,disbursements,ads,notifications,disputes,audit-logs,systems-status}`. All under `/api/v1`. Plus `/health`, `/health/ready` and (outside production) `/docs`.

## Cross-cutting rules

- **Money** is whole taka in integers. **Dates and "today"** use Asia/Dhaka through `utils/dhakaTime.ts`.
- **Transactions:** booking creation, payment confirmation, cancellation, expiry and payout requests run inside MongoDB transactions. `connectDB` refuses to start in production on a standalone server.
- **Slots and bookings:** a partial unique index (`slotId_active_unique`, only `pending_payment` and `confirmed` bookings) plus the transaction prevents double booking. `payment-expiry` releases unpaid holds.
- **Authorization** lives in route guards and inside the queries (owner and staff scoping). See `security.md`.
- **Errors:** `ApiError` carries a status and an optional code. See `error-codes.md`.
- **Logging:** one JSON line per request and per error; see `observability.md`.

## Realtime (Socket.IO)

Clients may pass the access token in the handshake (`auth.token`); it is checked like the HTTP API (HS256, live session, active user, admin second factor). Without a valid token the connection is a guest that can only join public venue rooms. Server events: `slot:update` (room `venue:<id>`) and `notification:new` (room `user:<id>`). Client events: `join:venue`, `leave:venue`. The socket server needs a long-running process; it does not work on a serverless host (ET-023).

## Scheduled jobs

The three cron jobs start with the long-running server. A serverless deployment must trigger the same work from an external scheduler (open task ET-023).

## Testing and docs tooling

- `npm test`: unit and contract tests (`tests/*.test.js`).
- `npm run test:integration`: real-database and HTTP tests; needs `MONGO_TEST_URI` pointing at a replica set.
- `npm run routes:export` regenerates `contract/routes.json`; `npm run docs:api` regenerates `docs/API_REFERENCE.md` and `openapi.json`. The contract test fails when either is stale.
