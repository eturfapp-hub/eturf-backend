# Standardized Error Codes Reference

All API error responses follow a machine-readable JSON structure:

```json
{
  "statusCode": 400,
  "success": false,
  "message": "Human-readable explanation of error",
  "code": "ERROR_CODE_STRING",
  "data": null,
  "errors": []
}
```

---

## Machine-Readable Error Codes Directory

| Error Code | HTTP Status | Description |
| :--- | :--- | :--- |
| `AUTH_INVALID_TOKEN` | 401 | JWT access token is malformed or invalid signature |
| `AUTH_EXPIRED_TOKEN` | 401 | JWT access token has expired; request token refresh |
| `AUTH_UNAUTHORIZED` | 401 | Authorization header missing |
| `AUTH_FORBIDDEN` | 403 | User role lacks sufficient permissions |
| `OTP_INVALID` | 400 | Incorrect verification code provided |
| `OTP_EXPIRED` | 400 | Verification code has passed 5-minute validity window |
| `OTP_COOLDOWN` | 429 | Resend requested before 60-second cooldown elapsed |
| `USER_NOT_FOUND` | 404 | User account does not exist |
| `VENUE_NOT_FOUND` | 404 | Targeted turf venue not found |
| `SLOT_NOT_FOUND` | 404 | Targeted slot not found |
| `SLOT_ALREADY_BOOKED` | 409 | Slot has already been locked or booked |
| `OWNER_REQUIRED` | 403 | Turf Owner role required |
| `ADMIN_REQUIRED` | 403 | Super Admin role required |
| `VALIDATION_ERROR` | 400 | Zod payload validation failed |
| `INTERNAL_SERVER_ERROR` | 500 | Unexpected server error |
