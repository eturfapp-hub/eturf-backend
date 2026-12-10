# Platform Security Specifications

> **Security specification, not certification:** The controls below are desired/documented claims and have not all been verified against production configuration or runtime behavior. See the [Eturf Project Overview](../../PROJECT_OVERVIEW.md) for audited implementation findings; do not use this document alone as launch-security evidence.

## Security Controls Overview

| Security Domain | Mechanism | Implementation Detail |
| :--- | :--- | :--- |
| **Authentication** | Bearer JWT + Refresh Tokens | Stateless JWT verification via `verifyAuthToken` |
| **Authorization (RBAC)** | Role Middleware | Strict role validation (`PLAYER`, `TURF_OWNER`, `SUPER_ADMIN`) |
| **Request Rate Limiting** | `express-rate-limit` | Maximum 100 requests per minute per IP |
| **HTTP Headers Security** | `helmet` | Enforces Content-Security-Policy, HSTS, XSS protection |
| **CORS Policy** | Origin Whitelisting | Restricted to configured `FRONTEND_URL` |
| **Input Sanitization** | Zod Strict Schemas | Rejects unexpected request properties automatically |

---

## OpenAPI Security Schemes

```json
{
  "components": {
    "securitySchemes": {
      "bearerAuth": {
        "type": "http",
        "scheme": "bearer",
        "bearerFormat": "JWT"
      },
      "refreshTokenAuth": {
        "type": "apiKey",
        "in": "header",
        "name": "x-refresh-token"
      }
    }
  }
}
```
