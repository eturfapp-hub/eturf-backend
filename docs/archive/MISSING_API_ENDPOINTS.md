# eTurf Admin API — Missing Endpoints Specification

> **ARCHIVED (ET-079, 2026-12-15) — HISTORICAL.** This was the spec for admin endpoints that were missing when it was written. All of them now exist in `src/routes/admin/*`, and some details differ (it mentions a `manager` role that does not exist; roles are `player`, `owner`, `staff`, `admin`). Do not use it as a contract. The current routes are in `../API_REFERENCE.md` (generated) and `../../contract/routes.json`.

This document provides the complete API contracts for the administrative endpoints required by the **Eturf Admin BD Portal** (`stadia-white-admin-portal`) that were missing from the core backend documentation (`API_DOCUMENTATION.md`).

All endpoints in this specification follow the standard **eTurf API conventions**:
- **Base URL**: `http://localhost:4000/api/v1`
- **Authentication**: `Authorization: Bearer <token>` (Requires `admin` or `manager` role)
- **Response Envelope**: Every endpoint returns the standard JSON response envelope.

---

## Table of Contents

- [Overview & Standards](#overview--standards)
- [Admin · Refund Claims & Processing (`/api/v1/admin/refunds`)](#admin--refund-claims--processing-apiv1adminrefunds)
- [Admin · Owner Payouts Queue (`/api/v1/admin/payouts`)](#admin--owner-payouts-queue-apiv1adminpayouts)
- [Admin · Payment Execution & Disbursements (`/api/v1/admin/disbursements`)](#admin--payment-execution--disbursements-apiv1admindisbursements)
- [Admin · Ads & Banner Campaigns (`/api/v1/admin/ads`)](#admin--ads--banner-campaigns-apiv1adminads)
- [Admin · Push Broadcast Notifications (`/api/v1/admin/notifications`)](#admin--push-broadcast-notifications-apiv1adminnotifications)
- [Admin · Support Tickets & Disputes (`/api/v1/admin/disputes`)](#admin--support-tickets--disputes-apiv1admindisputes)
- [Admin · Security Audit Logs (`/api/v1/admin/audit-logs`)](#admin--security-audit-logs-apiv1adminaudit-logs)
- [Admin · Systems Health Telemetry (`/api/v1/admin/systems-status`)](#admin--systems-health-telemetry-apiv1adminsystems-status)

---

## Overview & Standards

### Response Envelope Format
```json
{
  "statusCode": 200,
  "data": { ... },
  "message": "Success",
  "success": true
}
```

### Standard Error Envelope
```json
{
  "statusCode": 400,
  "data": null,
  "message": "Validation error or business logic failure description",
  "success": false
}
```

---

## Admin · Refund Claims & Processing (`/api/v1/admin/refunds`)
Auth: **required**, role `admin`, `manager`, or `operator`.

### `GET /`
List player refund claim applications with search and status queue filtering.

**Query Parameters**
| Parameter | Type | Rules | Description |
|---|---|---|---|
| `status` | string | optional | Filter by claim status (`pending`, `approved`, `rejected`) |
| `search` | string | optional | Search by booking reference, player name, or phone |
| `page` | number | optional | Default `1` |
| `limit` | number | optional | Default `20` |

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "refunds": [
      {
        "_id": "66a7b8c9d0e1f2a3b4c5d6e7",
        "refundRef": "RF-994821",
        "bookingId": "66a1b2c3d4e5f6a7b8c9d0ea",
        "bookingRef": "ET-883921",
        "playerId": "651a2b3c4d5e6f7a8b9c0d99",
        "playerName": "Tanvir Hasan",
        "playerPhone": "01811223344",
        "venueName": "Dhanmondi Turf Arena",
        "amount": 1500,
        "reasonCategory": "venue_closed",
        "reasonDetails": "Ground lights failed during match time.",
        "evidencePhotos": [
          "https://res.cloudinary.com/eturf/image/upload/v12345/refund_dark_pitch.jpg"
        ],
        "status": "pending",
        "createdAt": "2026-08-06T11:20:00.000Z"
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 20
  },
  "message": "Success",
  "success": true
}
```

---

### `GET /:refundId`
Get comprehensive detail view of a refund claim including original booking metadata and evidence.

**Response** `200` — `{ "statusCode": 200, "data": { "refund": { "...full claim details..." } }, "message": "Success", "success": true }`  
**Errors**: `404` `"Refund claim not found"`.

---

### `PUT /:refundId/approve`
Approve player refund claim. Automatically marks payment status as `refunded` and updates booking state.

**Body**
```json
{
  "adminNote": "Verified venue power outage log. Full refund granted."
}
```

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "refund": {
      "_id": "66a7b8c9d0e1f2a3b4c5d6e7",
      "status": "approved",
      "adminNote": "Verified venue power outage log. Full refund granted.",
      "approvedAt": "2026-08-08T10:00:00.000Z"
    }
  },
  "message": "Refund claim approved successfully",
  "success": true
}
```
**Errors**: `404` `"Refund claim not found"`, `409` `"Refund claim already processed"`.

---

### `PUT /:refundId/reject`
Reject a player refund claim with mandatory administrative justification.

**Body**
```json
{
  "adminNote": "Player arrived 30 minutes after reserved match time."
}
```
| Field | Type | Rules |
|---|---|---|
| `adminNote` | string | **required** |

**Response** `200` — `{ "statusCode": 200, "data": { "refund": { "status": "rejected", "..." } }, "message": "Refund claim rejected", "success": true }`  
**Errors**: `400` `"adminNote is required when rejecting a refund"`, `404` `"Refund claim not found"`.

---

## Admin · Owner Payouts Queue (`/api/v1/admin/payouts`)
Auth: **required**, role `admin` or `manager`.

### `GET /`
List venue owner settlement calculations, net earnings, and platform commission breakdown.

**Query Parameters**
| Parameter | Type | Rules | Description |
|---|---|---|---|
| `status` | string | optional | Filter by settlement status (`unpaid`, `queued`, `disbursed`) |
| `ownerId` | string | optional | Filter by owner ObjectId |
| `page` | number | optional | Default `1` |
| `limit` | number | optional | Default `20` |

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "payouts": [
      {
        "_id": "66a8c9d0e1f2a3b4c5d6e7f8",
        "payoutRef": "PAY-202607-012",
        "ownerId": "651a2b3c4d5e6f7a8b9c0d1e",
        "ownerName": "Karim Rahman",
        "ownerPhone": "01711223344",
        "venueName": "Dhanmondi Turf Arena",
        "period": "2026-07-01 to 2026-07-31",
        "totalBookings": 45,
        "grossBookingValue": 67500,
        "platformCommission": 10125,
        "netPayoutAmount": 57375,
        "payoutMethod": {
          "type": "bkash",
          "accountNumber": "01711223344"
        },
        "status": "queued",
        "calculatedAt": "2026-08-01T00:00:00.000Z"
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 20
  },
  "message": "Success",
  "success": true
}
```

---

### `POST /calculate`
Trigger automated platform-wide settlement generation for a targeted date window.

**Body**
```json
{
  "startDate": "2026-07-01",
  "endDate": "2026-07-31"
}
```

**Response** `201`
```json
{
  "statusCode": 201,
  "data": {
    "generatedPayouts": 14,
    "totalNetPayout": 803250
  },
  "message": "Payout calculations completed for target window",
  "success": true
}
```

---

## Admin · Payment Execution & Disbursements (`/api/v1/admin/disbursements`)
Auth: **required**, role `admin` or `manager`.

### `POST /execute`
Batch disburse queued owner payout vouchers via connected MFS (bKash/Nagad) or Bank API integrations.

**Body**
```json
{
  "payoutIds": ["66a8c9d0e1f2a3b4c5d6e7f8"],
  "disbursementGateway": "bkash_merchant",
  "note": "July 2026 Monthly Settlement"
}
```
| Field | Type | Rules |
|---|---|---|
| `payoutIds` | array | **required**, list of payout ObjectIds |
| `disbursementGateway` | string | **required** (`bkash_merchant` \| `nagad_b2c` \| `beftn_bank`) |

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "executedCount": 1,
    "totalDisbursedAmount": 57375,
    "transactionVouchers": [
      {
        "payoutId": "66a8c9d0e1f2a3b4c5d6e7f8",
        "trxId": "TRX-BK-99382104",
        "status": "success",
        "disbursedAt": "2026-08-08T10:15:00.000Z"
      }
    ]
  },
  "message": "Batch disbursement completed successfully",
  "success": true
}
```

---

### `GET /`
Retrieve disbursement execution log vouchers and accounting transaction records.

**Response** `200` — `{ "statusCode": 200, "data": { "disbursements": [ { "...voucher details..." } ] }, "message": "Success", "success": true }`

---

## Admin · Ads & Banner Campaigns (`/api/v1/admin/ads`)
Auth: **required**, role `admin` or `manager`.

### `GET /`
List player mobile app hero banners and sponsored turf advertisement campaigns.

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "ads": [
      {
        "_id": "66a9d0e1f2a3b4c5d6e7f8a9",
        "title": "Monsoon Football Carnival 2026",
        "imageUrl": "https://res.cloudinary.com/eturf/image/upload/v1234/carnival_banner.jpg",
        "targetType": "venue",
        "targetId": "66a1b2c3d4e5f6a7b8c9d0eb",
        "position": "home_hero",
        "displayOrder": 1,
        "startDate": "2026-08-01T00:00:00.000Z",
        "endDate": "2026-08-31T23:59:59.000Z",
        "isActive": true
      }
    ]
  },
  "message": "Success",
  "success": true
}
```

---

### `POST /`
Create a new in-app advertisement banner campaign.

**Body**
```json
{
  "title": "Weekend Off-Peak Discount",
  "imageUrl": "https://res.cloudinary.com/eturf/image/upload/v1234/weekend_banner.jpg",
  "targetType": "external_link",
  "targetUrl": "https://eturf.com/promo/weekend",
  "position": "home_hero",
  "displayOrder": 2,
  "startDate": "2026-08-10T00:00:00.000Z",
  "endDate": "2026-08-20T23:59:59.000Z",
  "isActive": true
}
```

**Response** `201` — `{ "statusCode": 201, "data": { "ad": { "...created ad document..." } }, "message": "Banner ad campaign created", "success": true }`

---

### `PUT /:adId`
Update banner campaign metadata, position, dates, or active status.

**Response** `200` — `{ "statusCode": 200, "data": { "ad": { "..." } }, "message": "Ad updated", "success": true }`  
**Errors**: `404` `"Ad campaign not found"`.

---

### `DELETE /:adId`
Delete or archive an advertisement campaign.

**Response** `200` — `{ "statusCode": 200, "data": null, "message": "Ad campaign deleted", "success": true }`

---

## Admin · Push Broadcast Notifications (`/api/v1/admin/notifications`)
Auth: **required**, role `admin` or `operator`.

### `POST /broadcast`
Send real-time targeted FCM push notifications to players, owners, or specific regional cities.

**Body**
```json
{
  "title": "Flash Turf Offer!",
  "body": "Get 20% flat discount on all Dhanmondi turfs tonight.",
  "targetAudience": "players",
  "city": "Dhaka"
}
```
| Field | Type | Rules |
|---|---|---|
| `title` | string | **required**, min 2 chars |
| `body` | string | **required**, min 5 chars |
| `targetAudience` | string | **required** (`all` \| `players` \| `owners`) |
| `city` | string | optional city filter |

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "recipientCount": 1420,
    "deliveredCount": 1395
  },
  "message": "Push notification broadcast sent successfully",
  "success": true
}
```

---

## Admin · Support Tickets & Disputes (`/api/v1/admin/disputes`)
Auth: **required**, role `admin` or `operator`.

### `GET /`
List player vs owner dispute tickets.

**Query Parameters**: `status` (`open`, `in_review`, `resolved`), `severity`, `search`, `page`, `limit`.

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "disputes": [
      {
        "_id": "66ab0e1f2a3b4c5d6e7f8a9b",
        "ticketRef": "DSP-10042",
        "bookingRef": "ET-883921",
        "complainantRole": "player",
        "playerName": "Tanvir Hasan",
        "ownerName": "Karim Rahman",
        "venueName": "Dhanmondi Turf Arena",
        "issueCategory": "facility_quality",
        "subject": "Floodlights went out 20 mins early",
        "status": "in_review",
        "createdAt": "2026-08-07T14:00:00.000Z"
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 20
  },
  "message": "Success",
  "success": true
}
```

---

### `GET /:disputeId`
Fetch full dispute thread, messages, and evidence files.

**Response** `200` — `{ "statusCode": 200, "data": { "dispute": { "...thread details..." } }, "message": "Success", "success": true }`

---

### `PUT /:disputeId/resolve`
Resolve dispute with mandatory decision action.

**Body**
```json
{
  "resolutionAction": "refund_player",
  "resolutionNote": "Partial refund of 500 BDT issued to player due to early light failure."
}
```
| Field | Type | Rules |
|---|---|---|
| `resolutionAction` | string | **required** (`refund_player` \| `release_payout_to_owner` \| `split_settlement`) |
| `resolutionNote` | string | **required** |

**Response** `200` — `{ "statusCode": 200, "data": { "dispute": { "status": "resolved", "..." } }, "message": "Dispute resolved", "success": true }`

---

### `POST /:disputeId/messages`
Send an official admin response into the dispute conversation.

**Body**
```json
{
  "message": "Admin has requested proof of lighting log from venue management."
}
```

**Response** `201` — `{ "statusCode": 201, "data": { "messageId": "..." }, "message": "Message posted", "success": true }`

---

## Admin · Security Audit Logs (`/api/v1/admin/audit-logs`)
Auth: **required**, role `admin` or `manager`.

### `GET /`
Searchable administrative security audit trail log.

**Query Parameters**: `action`, `actorId`, `dateFrom`, `dateTo`, `page`, `limit`.

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "logs": [
      {
        "_id": "66ac1f2a3b4c5d6e7f8a9b0c",
        "actor": {
          "_id": "66a6f7e8d9c0b1a234567890",
          "name": "Super Admin User",
          "email": "admin@eturf.com",
          "role": "admin"
        },
        "action": "VENUE_SUSPENDED",
        "targetResource": "Venue: Dhanmondi Turf Arena",
        "ipAddress": "103.230.104.12",
        "metadata": { "reason": "Safety review" },
        "timestamp": "2026-08-08T09:30:00.000Z"
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 20
  },
  "message": "Success",
  "success": true
}
```

---

## Admin · Systems Health Telemetry (`/api/v1/admin/systems-status`)
Auth: **required**, role `admin`.

### `GET /`
Real-time infrastructure performance, database connectivity, and gateway telemetry status.

**Response** `200`
```json
{
  "statusCode": 200,
  "data": {
    "overallStatus": "healthy",
    "uptimeSeconds": 842000,
    "components": [
      { "name": "REST API Server", "status": "operational", "latencyMs": 24 },
      { "name": "MongoDB Database Cluster", "status": "operational", "latencyMs": 8 },
      { "name": "Socket.IO Realtime Server", "status": "operational", "activeConnections": 142 },
      { "name": "bKash Payment Gateway API", "status": "operational", "latencyMs": 180 },
      { "name": "Nagad Payment Gateway API", "status": "operational", "latencyMs": 210 }
    ],
    "recentIncidents": [
      {
        "id": "INC-881",
        "component": "Nagad Payment Gateway API",
        "title": "Elevated latency detected during peak hour",
        "status": "resolved",
        "occurredAt": "2026-08-05T20:15:00.000Z"
      }
    ]
  },
  "message": "Success",
  "success": true
}
```
