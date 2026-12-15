# Logging, monitoring and health (ET-024, ET-028)

## Database requirement
The API refuses to start in production unless MongoDB is a **replica set** (MongoDB Atlas is one by default) or a sharded cluster. Bookings, payments, cancellations, expiry and payouts use multi-document transactions, which a standalone server rejects. In development a standalone server only produces a warning, and booking-related calls will fail. For a local replica set start `mongod --replSet rs0` and run `rs.initiate()` once.

## Logs
- `src/utils/logger.ts`: one JSON line per entry in production (a readable line in development). Set the minimum level with `LOG_LEVEL` (`debug` | `info` | `warn` | `error`). Tests are silent unless `LOG_LEVEL` is set.
- **Redaction is built in:** values under keys such as `otp`, `code`, `token`, `refreshToken`, `password`, `secret`, `authorization`, `pushToken`, `accountNumber`, `mfsPhone` are replaced by `[redacted]`; `email` and `phone` keys are masked; errors are reduced to name, message, code and stack. Do not put personal data in the free-text message: pass identifiers in the context object.
- **Access log:** every request gets an id (`X-Request-Id`, an acceptable incoming one is kept) and one line with method, route *pattern*, status, duration, user id and role. No query string, body, headers or IP addresses are logged. `/health` probes that succeed are not logged. Requests slower than 3 seconds log a warning.
- Unexpected errors answer `500 Internal server error` and are logged once with the request id, so a customer's report can be matched to the entry.
- Deliberate exceptions: `src/config/env.ts` prints configuration problems with `console` because they happen before logging is configured (field names only, never values), and the development-only code printing in `email.service.ts` and `otp.service.ts` (guarded by `NODE_ENV === 'development'`).

## Health
- `GET /health`: liveness, answers `{ "status": "ok" }` and nothing else.
- `GET /health/ready`: readiness, pings the database; `200 { "status": "ok" }` or `503 { "status": "unavailable" }` with no detail. **Point the uptime monitor at `/health/ready`.**

## Error monitoring
`captureException(err, context)` is called for unexpected request errors, failed scheduled jobs, unhandled rejections and uncaught exceptions (the process then exits so the host restarts it). It currently only logs. To send errors to a service, install its SDK and register it once at startup, for example:

```ts
import * as Sentry from '@sentry/node';
Sentry.init({ dsn: process.env.SENTRY_DSN });
setErrorReporter((err, ctx) => Sentry.captureException(err, { extra: ctx }));
```
Context passed to a reporter has already been redacted. A failing reporter never affects the API.

## Not done yet
- No monitoring service is connected (decision: which one, and where its data may live).
- No uptime monitor or alert exists; both need the hosting decision (ET-023, ET-076).
- The mobile app does not report crashes (ET-028 app side).
- On Vercel (`api/index.ts`) the database check runs when a cold start connects, and a standalone database makes every request fail with an error in the log; the crash handlers and scheduled jobs only run when the app is started as a server (ET-023).
