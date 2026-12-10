# Authentication & Authorization Architecture

> **Historical design reference:** Token rotation, Redis-backed OTP storage, and other sequence details below are not verified as current behavior. Check the current auth routes/controllers and the [Eturf Project Overview](../../PROJECT_OVERVIEW.md) before relying on them.

## Overview
Eturf BD implements passwordless, multi-channel authentication via Email OTP and Mobile Phone SMS OTP with JWT token rotation.

---

## Authentication Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Player as Player Mobile App
    participant API as Express API (/api/v1/auth)
    participant Redis as OTP Store / DB
    participant Email as Email Service (Nodemailer)
    
    Player->>API: POST /send-otp { email }
    API->>API: Validate Zod Schema & Check Cooldown (60s)
    API->>Redis: Save 6-digit hashed OTP (Expires 5m)
    API->>Email: Send HTML OTP Template
    API-->>Player: 200 OK { cooldownSeconds: 60 }
    
    Player->>API: POST /verify-otp { email, otp, deviceName }
    API->>Redis: Fetch & Verify OTP
    API->>API: Generate Access Token (JWT) & Refresh Token
    API-->>Player: 200 OK { accessToken, refreshToken, user }
```

---

## Token Specifications
- **Access Token**: Short-lived Bearer JWT (expires in 15 minutes or 7 days based on environment).
- **Refresh Token**: Stored securely for token rotation without re-requesting OTP.
- **Role-Based Access Control (RBAC)**: Roles encoded directly in JWT payload (`PLAYER`, `TURF_OWNER`, `SUPER_ADMIN`).
