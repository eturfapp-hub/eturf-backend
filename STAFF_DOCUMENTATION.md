# eTurf Staff Role & Permission Delegation Documentation

This document serves as the complete technical and architectural guide for the **Staff** role, the **Owner–Staff Relationship**, and the **Dynamic Permission Delegation System** in the eTurf backend.

---

## 1. Executive Summary & Core Philosophy

In eTurf, a **Staff** member is an employee hired by a specific **Turf/Venue Owner**. Staff members are not global platform administrators — their access is strictly scoped to the venues owned by their employer (`employerId`).

### Key Principles
1. **Employer Scoping**: Every staff user is attached to an Owner via `employerId: ObjectId`. A staff member can only see and manage grounds/slots/bookings belonging to their employer.
2. **Dynamic Permission Delegation**: Owners have full control over what their staff members can do. Owners can grant or revoke specific granular permission tokens at any time.
3. **Seamless Scoping**: All owner-side controllers transparently resolve queries using `getEffectiveOwnerId(req)`, so staff members naturally interact with their employer's data without needing special controller logic branches.
4. **Instant Revocation**: Revoking a staff member's access or updating their permission tokens takes effect immediately on their next API request without requiring a forced re-login.

---

## 2. Owner vs. Staff Capability Matrix

| Feature / Action | Owner | Staff (Default) | Staff (With Delegated Permission) | Required Permission Token |
|---|:---:|:---:|:---:|---|
| **View Dashboard & KPIs** | ✅ | ✅ | ✅ | None (Base Staff Access) |
| **View Bookings & Receipts** | ✅ | ✅ | ✅ | None (Base Staff Access) |
| **Create Manual Walk-in Bookings** | ✅ | ✅ | ✅ | None (Base Staff Access) |
| **View Slots & Generate Bulk Slots** | ✅ | ✅ | ✅ | None (Base Staff Access) |
| **View Venues & Pitches** | ✅ | ✅ | ✅ | None (Base Staff Access) |
| **Edit Venue Profile & Upload Photos** | ✅ | ❌ | ✅ | `manage_profile` |
| **Create, Update, or Remove Pitches** | ✅ | ❌ | ✅ | `manage_pitches` |
| **Request Rate/Price Adjustments** | ✅ | ❌ | ✅ | `request_pricing` |
| **View Financial Reports & Payouts** | ✅ | ❌ | ✅ | `view_financials` |
| **Create New Venue Ground** | ✅ | ❌ | ❌ | Owner-Only |
| **Manage Payout Methods (Bank/MFS)** | ✅ | ❌ | ❌ | Owner-Only |
| **Invite / Manage / Revoke Staff** | ✅ | ❌ | ❌ | Owner-Only |

---

## 3. Delegated Permission Tokens

Owners can assign any combination of the following 4 permission tokens to a staff member:

| Permission Token | Description & Scope | Associated Endpoints |
|---|---|---|
| `manage_profile` | Grants permission to edit venue details (description, address, amenities) and upload venue cover/gallery photos. | `PUT /owner/grounds/:venueId`<br>`POST /owner/grounds/:venueId/photos` |
| `manage_pitches` | Grants permission to add new playing fields/pitches to a venue, update pitch attributes, or deactivate/delete pitches. | `POST /owner/grounds/:venueId/pitches`<br>`PUT /owner/grounds/:venueId/pitches/:pitchId`<br>`DELETE /owner/grounds/:venueId/pitches/:pitchId` |
| `request_pricing` | Grants permission to submit hourly day/night rate change requests to platform administrators for approval. | `POST /owner/grounds/:venueId/pricing-requests` |
| `view_financials` | Grants permission to access detailed earnings reports, settlement schedules, and transaction lists. | `GET /owner/reports/summary`<br>`GET /owner/reports/weekly`<br>`GET /owner/reports/transactions`<br>`GET /owner/payouts/*` |

---

## 4. Authentication & Data Flow Architecture

### Database Schema Additions (`User.model.ts`)
```typescript
export type StaffPermission =
  | 'manage_profile'
  | 'manage_pitches'
  | 'request_pricing'
  | 'view_financials';

export interface IUser {
  // ... standard user fields ...
  role: 'player' | 'owner' | 'staff' | 'admin';
  employerId?: Types.ObjectId;     // For staff: references employing Owner's User._id
  permissions?: StaffPermission[]; // Granted permission tokens
}
```

### Express Request Integration (`src/types/express.d.ts`)
When a staff member authenticates, `verifyAuthToken` populates `req.user`:
```typescript
req.user = {
  _id: user._id,
  firebaseUid: user.firebaseUid,
  role: user.role, // 'staff'
  phone: user.phone,
  employerId: user.employerId, // Owner's _id
  permissions: ['manage_profile', 'manage_pitches'] // Active permissions
}
```

### Effective Owner Scoping (`getEffectiveOwnerId`)
To prevent data leakage between different owners, the backend uses `getEffectiveOwnerId(req)` across all owner controllers:
```typescript
export function getEffectiveOwnerId(req: Request): string {
  if (!req.user) return '';
  const { role, _id, employerId } = req.user;
  if (role === 'staff' && employerId) {
    return employerId.toString(); // Staff acts on behalf of their employer
  }
  return _id.toString(); // Owner acts on behalf of themselves
}
```

### Dynamic Guard Middleware (`requirePermission`)
```typescript
export function requirePermission(requiredPerm: StaffPermission) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) return next(new ApiError(401, 'Unauthenticated'));
    const { role, permissions } = req.user;

    // Owners and Admins bypass permission checks
    if (role === 'admin' || role === 'owner') return next();

    // Staff members must possess the required token
    if (role === 'staff' && permissions?.includes(requiredPerm)) return next();

    next(new ApiError(403, `Access denied. Requires delegated permission: '${requiredPerm}'`));
  };
}
```

---

## 5. Staff Management API Reference (`/api/v1/owner/staff`)

All endpoints under `/api/v1/owner/staff` are **owner-only** (`requireRole('owner', 'admin')`). Staff members cannot access staff management endpoints.

### 5.1 List Available Permission Tokens
Returns all system permission tokens with human-readable labels and descriptions. Useful for frontend permission assignment UIs.

- **HTTP Method**: `GET`
- **Path**: `/api/v1/owner/staff/permissions`
- **Auth**: Required (`owner`, `admin`)
- **Response** `200 OK`:
```json
{
  "statusCode": 200,
  "data": {
    "permissions": [
      {
        "key": "manage_profile",
        "label": "Manage Venue Profile",
        "description": "Edit venue details, description, address, and upload photos."
      },
      {
        "key": "manage_pitches",
        "label": "Manage Pitches",
        "description": "Create, update, or deactivate playing fields."
      },
      {
        "key": "request_pricing",
        "label": "Request Pricing Changes",
        "description": "Submit hourly rate adjustment requests for admin approval."
      },
      {
        "key": "view_financials",
        "label": "View Financials",
        "description": "View payout methods, settlement schedule, and earnings reports."
      }
    ]
  },
  "message": "Success",
  "success": true
}
```

---

### 5.2 List Hired Staff Members
Lists all staff members hired by the authenticated owner.

- **HTTP Method**: `GET`
- **Path**: `/api/v1/owner/staff`
- **Auth**: Required (`owner`, `admin`)
- **Response** `200 OK`:
```json
{
  "statusCode": 200,
  "data": {
    "staff": [
      {
        "_id": "6a50c35858ec1996d1327960",
        "name": "Arif Hossain",
        "email": "arif@example.com",
        "phone": "01712345678",
        "role": "staff",
        "permissions": ["manage_profile", "manage_pitches"],
        "employerId": "6a50c35858ec1996d1327947",
        "createdAt": "2026-07-28T10:00:00.000Z"
      }
    ],
    "total": 1
  },
  "message": "Success",
  "success": true
}
```

---

### 5.3 Invite / Add New Staff Member
Creates a staff user account linked to the calling owner. The staff member can log in using standard email OTP.

- **HTTP Method**: `POST`
- **Path**: `/api/v1/owner/staff`
- **Auth**: Required (`owner`, `admin`)
- **Request Body**:
```json
{
  "email": "arif@example.com",
  "name": "Arif Hossain",
  "phone": "01712345678",
  "permissions": ["manage_profile", "manage_pitches"]
}
```
- **Validation Rules**:
  - `email`: Required, valid email string (must be unique).
  - `name`: Required, string (min 2 chars).
  - `phone`: Optional, string.
  - `permissions`: Optional array of valid tokens (`manage_profile`, `manage_pitches`, `request_pricing`, `view_financials`). Defaults to `[]`.
- **Response** `201 Created`:
```json
{
  "statusCode": 201,
  "data": {
    "staff": {
      "_id": "6a50c35858ec1996d1327960",
      "name": "Arif Hossain",
      "email": "arif@example.com",
      "phone": "01712345678",
      "role": "staff",
      "permissions": ["manage_profile", "manage_pitches"],
      "employerId": "6a50c35858ec1996d1327947",
      "createdAt": "2026-07-28T10:00:00.000Z"
    }
  },
  "message": "Staff member added. They can log in using OTP with their email.",
  "success": true
}
```
- **Errors**: `409 Conflict` if the email address is already registered.

---

### 5.4 Get Staff Member Detail
Retrieves profile and permissions of a single staff member.

- **HTTP Method**: `GET`
- **Path**: `/api/v1/owner/staff/:staffId`
- **Auth**: Required (`owner`, `admin`)
- **Response** `200 OK`:
```json
{
  "statusCode": 200,
  "data": {
    "staff": {
      "_id": "6a50c35858ec1996d1327960",
      "name": "Arif Hossain",
      "email": "arif@example.com",
      "phone": "01712345678",
      "role": "staff",
      "permissions": ["manage_profile", "manage_pitches"],
      "employerId": "6a50c35858ec1996d1327947",
      "createdAt": "2026-07-28T10:00:00.000Z"
    }
  },
  "message": "Success",
  "success": true
}
```
- **Errors**: `404 Not Found` if `staffId` does not exist or belongs to another owner.

---

### 5.5 Update Staff Permissions
Replaces the permission tokens granted to a staff member.

- **HTTP Method**: `PUT`
- **Path**: `/api/v1/owner/staff/:staffId/permissions`
- **Auth**: Required (`owner`, `admin`)
- **Request Body**:
```json
{
  "permissions": ["manage_profile", "request_pricing", "view_financials"]
}
```
- **Response** `200 OK`:
```json
{
  "statusCode": 200,
  "data": {
    "staff": {
      "_id": "6a50c35858ec1996d1327960",
      "name": "Arif Hossain",
      "email": "arif@example.com",
      "permissions": ["manage_profile", "request_pricing", "view_financials"]
    }
  },
  "message": "Permissions updated",
  "success": true
}
```
- **Errors**: `404 Not Found` if `staffId` is invalid.

---

### 5.6 Revoke Staff Access
Demotes the staff user's role back to `player` and clears their `employerId` and `permissions` linkage. The user account is preserved so they can still log in as a regular player.

- **HTTP Method**: `DELETE`
- **Path**: `/api/v1/owner/staff/:staffId`
- **Auth**: Required (`owner`, `admin`)
- **Response** `200 OK`:
```json
{
  "statusCode": 200,
  "data": null,
  "message": "Staff access revoked. User account demoted to player.",
  "success": true
}
```
- **Errors**: `404 Not Found` if `staffId` is invalid.

---

## 6. End-to-End Workflow & Lifecycle

```mermaid
sequenceDiagram
    autonumber
    actor Owner as Venue Owner
    actor Staff as Staff Member
    participant API as eTurf Backend API
    participant DB as MongoDB

    Owner->>API: POST /api/v1/owner/staff (email, name, permissions)
    API->>DB: Create User (role='staff', employerId=owner._id, permissions=[...])
    API-->>Owner: 201 Created (Staff record returned)

    Staff->>API: POST /api/v1/auth/send-otp (staff email)
    API-->>Staff: 200 OK (OTP sent)
    Staff->>API: POST /api/v1/auth/verify-otp (email + OTP)
    API-->>Staff: 200 OK (Returns JWT containing userId, role='staff')

    Staff->>API: GET /api/v1/owner/grounds (Bearer Token)
    API->>DB: Fetch venues where ownerId = staff.employerId
    API-->>Staff: 200 OK (List of employer's venues)

    Staff->>API: PUT /api/v1/owner/grounds/:venueId (Update Details)
    Note over API: Checks requirePermission('manage_profile')
    alt Permission Granted
        API->>DB: Update Venue
        API-->>Staff: 200 OK (Venue updated)
    else Permission Missing
        API-->>Staff: 403 Forbidden ("Requires delegated permission: 'manage_profile'")
    end

    Owner->>API: DELETE /api/v1/owner/staff/:staffId
    API->>DB: Demote user to role='player', unset employerId & permissions
    API-->>Owner: 200 OK ("Staff access revoked")
```

---

## 7. Verification & Testing

To test staff role functionality using the companion Postman collection ([PitchPerfect-API.postman_collection.json](file:///c:/Users/arafa/Documents/Arafat/eturf-backend/eturf-backend/PitchPerfect-API.postman_collection.json)):

1. Log in as an **Owner** (`POST /auth/verify-otp`).
2. Navigate to **Owner — Staff Management → Invite Staff Member**.
3. Submit the request. The test script automatically saves the generated `_id` into the `{{staffId}}` collection variable.
4. Log in as the newly created **Staff** member using their email.
5. Use the staff token to request `/owner/grounds`, `/owner/slots`, and `/owner/bookings` to verify proper employer venue scoping.
6. Test restricted write operations (e.g. updating pitches or venue photos) with and without the requisite permission token to verify `requirePermission` enforcement.
