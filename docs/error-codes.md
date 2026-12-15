# Error Codes and Response Envelope

> Verified against the source on 2026-12-15 (ET-079). The codes below are the ones the code actually emits. If you add a code, add it here in the same change.

## Envelope

Every response, success or failure, uses the `ApiResponse` shape from `src/utils/ApiResponse.ts`:

```json
{ "statusCode": 409, "data": null, "message": "Slot is no longer available", "success": false, "code": "SLOT_NOT_AVAILABLE" }
```

- `code` is present only when the error has a machine-readable code. Clients must branch on `code`, never on `message`.
- Validation failures add `errors` / `details` describing each rejected field.
- A generic `Internal server error` (500) never carries internal detail. The detail goes to the structured log with the request id (`X-Request-Id` response header). See `observability.md`.

> `src/constants/errorCodes.ts` defines an `ERROR_CODES` table (`AUTH_*`, `OTP_EXPIRED`, `USER_NOT_FOUND`, ...). Nothing outside `src/constants` uses it, so those names are **not** returned by the API. Do not document or depend on them.

## Authentication and session (401 / 403)

| Code | Status | Meaning |
|---|---|---|
| `TOKEN_INVALID` | 401 | Missing, malformed or forged access token |
| `TOKEN_EXPIRED` | 401 | Access token expired. Call `POST /auth/refresh` |
| `SESSION_REVOKED` | 401 | The session was logged out or revoked |
| `REFRESH_INVALID` | 401 | Refresh token unknown, expired or already replaced |
| `REFRESH_RACE` | 401 | A second refresh arrived inside the 10 s race window; retry with the newest token |
| `REFRESH_REUSED` | 401 | A rotated refresh token was replayed. The whole session is revoked |
| `ACCOUNT_INACTIVE` | 403 | The account is blocked, suspended or deleted |

## One-time codes

| Code | Status | Meaning |
|---|---|---|
| `OTP_INVALID` | 401 | Wrong, expired or already-used code. The message is the same for all three on purpose; five wrong tries burn the code |
| `OTP_COOLDOWN` | 429 | A new code was requested inside the 60 s cooldown |
| `OTP_DELIVERY_FAILED` | 503 | The email could not be sent |
| `SMS_NOT_CONFIGURED` | 503 | Phone codes are unavailable because no SMS provider is configured (outside development) |

## Admin second factor

| Code | Status | Meaning |
|---|---|---|
| `ADMIN_2FA_REQUIRED` | 401 | An admin token without the second factor was used on any route |
| `ADMIN_2FA_INVALID` | 401 | Wrong authenticator code |
| `ADMIN_2FA_CHALLENGE_EXPIRED` | 401 | The 5-minute challenge ran out; start the login again |
| `ADMIN_2FA_NOT_ENROLLED` | 403 | The admin has no authenticator yet (`npm run admin:setup`) |
| `ADMIN_2FA_LOCKED` | 429 | Five wrong codes; locked for 15 minutes |
| `ADMIN_2FA_UNAVAILABLE` | 503 | `TOTP_ENCRYPTION_KEY` is not configured |

## Input

| Code | Status | Meaning |
|---|---|---|
| `INVALID_INPUT` | 400 | Failed schema validation. `details` lists the fields |
| `INVALID_IMAGE` | 400 | Uploaded file is not an accepted image |
| `EMAIL_CHANGE_REQUIRES_VERIFICATION` | 400 | Email was sent in a profile update; use the verified change flow |
| `DUPLICATE` | 409 | A unique index rejected the write (Mongo error 11000) |

## Bookings, slots and venues (409 unless noted)

`ALREADY_EXISTS`, `BOOKING_CLOSED`, `BOOKING_REFUNDED`, `INVALID_STATUS`, `NOT_COMPLETED`, `PAYMENT_EXPIRED`, `PITCH_UNAVAILABLE`, `SLOT_EXISTS`, `SLOT_IN_PAST`, `SLOT_IN_USE`, `SLOT_NOT_AVAILABLE`, `SLOT_NOT_HELD`, `VENUE_UNAVAILABLE`.

Admin review conflicts: `ALREADY_APPROVED`, `ALREADY_REVIEWED`.

## Coupons

`COUPON_INVALID`, `COUPON_EXPIRED`, `COUPON_EXHAUSTED`, `COUPON_OUT_OF_SCOPE`, `COUPON_IN_USE`.

## Money and staff

| Code | Status | Meaning |
|---|---|---|
| `INSUFFICIENT_BALANCE` | 409 | A payout request is larger than the available balance |
| `INVITATION_PENDING` | 409 | An owner tried to suspend or reactivate staff who have not accepted the invitation yet |
| `STAFF_REMOVED` | 409 | The assignment was removed; the owner must invite the person again |

## Errors without a `code`

- **403 role / permission:** `Requires role: owner or admin`, `You do not have an active assignment for this venue`, `Access denied. Requires delegated permission: '<token>'`.
- **404:** the message names the resource. Foreign resources also return 404 so ids cannot be probed.
- **413 / 400:** oversized or malformed JSON bodies.
- **429 (rate limit):** `Too many requests. Please try again later.` The global limit is 100 requests per minute per IP, with stricter per-route limits on OTP, login and refresh.
- **500:** `Internal server error`.
