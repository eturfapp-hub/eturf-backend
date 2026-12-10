# eTurf Staff Role & Permission Delegation Documentation

> **Scope and verification note:** Staff mobile functionality is excluded from the initial launch; existing backend support is to be preserved. This document is a design reference, not a verified current route/permission contract. Check the route and permission source before relying on its examples, and see the [Eturf Project Overview](../PROJECT_OVERVIEW.md).

This document serves as the complete technical and architectural guide for the **Staff** role, the **Owner–Staff Relationship**, and the **Venue-Scoped Dynamic Permission Delegation System** in the eTurf backend.

---

## 1. Executive Summary & Core Philosophy

In eTurf, a **Staff** member is an employee assigned by a **Turf/Venue Owner** to manage specific turf venues. Staff members are not global platform administrators — their permissions and venue access are strictly scoped per venue via dedicated **StaffAssignment** records.

### Key Principles
1. **Venue-Scoped Access**: Staff members do not hold global permissions on their `User` profile. Instead, permissions are assigned per venue inside the `StaffAssignment` collection (`staffId`, `venueId`, `permissions[]`, `status`).
2. **Multi-Venue Delegation**: A single staff member can work for multiple venues across different owners in the future. Access is granted and revoked independently per venue.
3. **Dynamic DB Permission Checks**: Permission middleware (`requirePermission`) looks up the `StaffAssignment` document for the target `venueId` dynamically on each request.
4. **Seamless Owner Scoping**: All owner-side controllers resolve effective ownership via `await getEffectiveOwnerId(req, venueId)`, allowing staff members to manage their assigned venue data without modifying controller logic.
5. **Instant Revocation & Role Cleanliness**: Revoking a staff assignment immediately disables access for that venue. If a staff user has no remaining active assignments, their role automatically resets to `player`.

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

Owners can assign any combination of the following 4 permission tokens to a staff member for a specific venue:

| Permission Token | Description & Scope | Associated Endpoints |
|---|---|---|
| `manage_profile` | Edit venue details (description, address, amenities) and upload venue cover/gallery photos. | `PUT /owner/grounds/:venueId`<br>`POST /owner/grounds/:venueId/photos` |
| `manage_pitches` | Add new playing fields/pitches to a venue, update pitch attributes, or deactivate/delete pitches. | `POST /owner/grounds/:venueId/pitches`<br>`PUT /owner/grounds/:venueId/pitches/:pitchId`<br>`DELETE /owner/grounds/:venueId/pitches/:pitchId` |
| `request_pricing` | Submit hourly day/night rate change requests to platform administrators for approval. | `POST /owner/grounds/:venueId/pricing-requests` |
| `view_financials` | Access detailed earnings reports, settlement schedules, and transaction lists. | `GET /owner/reports/summary`<br>`GET /owner/reports/weekly`<br>`GET /owner/reports/transactions`<br>`GET /owner/payouts/*` |

---

## 4. Architecture & Data Flow

### StaffAssignment Model (`src/models/StaffAssignment.model.ts`)
Permissions are stored per venue inside `StaffAssignment`, **not** on the `User` model:

```typescript
export type StaffPermission =
  | 'manage_profile'
  | 'manage_pitches'
  | 'request_pricing'
  | 'view_financials';

export type StaffAssignmentStatus = 'invited' | 'active' | 'suspended' | 'removed';

export interface IStaffAssignment extends Document {
  staffId: Types.ObjectId;      // References User
  venueId: Types.ObjectId;      // References Venue
  invitedBy: Types.ObjectId;    // References Owner User
  permissions: StaffPermission[];
  status: StaffAssignmentStatus;
  joinedAt?: Date;
  removedAt?: Date;
}
```

### Clean Identity User Model (`src/models/User.model.ts`)
The `User` model strictly contains identity, profile, and account status fields:
```typescript
export interface IUser extends Document {
  name: string;
  email?: string;
  phone?: string;
  role: 'player' | 'owner' | 'staff' | 'admin';
  status: 'active' | 'blocked' | 'suspended' | 'pending' | 'deleted';
  avatar?: { publicId: string; url: string };
  // ... no business-specific employerId or permissions fields ...
}
```

### Effective Owner Scoping (`getEffectiveOwnerId`)
```typescript
export async function getEffectiveOwnerId(req: Request, venueId?: string): Promise<string> {
  if (!req.user) return '';
  const { role, _id } = req.user;

  if (role === 'staff' && venueId) {
    const assignment = await StaffAssignment.findOne({ staffId: _id, venueId, status: 'active' }).lean();
    if (assignment?.invitedBy) return assignment.invitedBy.toString();
  }
  return _id.toString();
}
```

### Dynamic Guard Middleware (`requirePermission`)
```typescript
export function requirePermission(requiredPerm: StaffPermission, venueIdParam = 'venueId') {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) return next(new ApiError(401, 'Unauthenticated'));
    const { role, _id } = req.user;

    if (role === 'admin' || role === 'owner') return next();

    if (role === 'staff') {
      const venueId = req.params[venueIdParam];
      const assignment = await StaffAssignment.findOne({ staffId: _id, venueId, status: 'active' }).lean();
      if (assignment?.permissions.includes(requiredPerm)) return next();
      return next(new ApiError(403, `Access denied. Requires delegated permission: '${requiredPerm}'`));
    }
    next(new ApiError(403, 'Access denied'));
  };
}
```

---

## 5. Staff Management API Reference (`/api/v1/owner/venues/:venueId/staff`)

All endpoints under `/api/v1/owner/venues/:venueId/staff` require `verifyAuthToken` and `requireRole('owner', 'admin')`.

### 5.1 List Available Permission Tokens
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

### 5.2 List Hired Staff Members for Venue
- **HTTP Method**: `GET`
- **Path**: `/api/v1/owner/venues/:venueId/staff`
- **Auth**: Required (`owner`, `admin`)
- **Response** `200 OK`:
```json
{
  "statusCode": 200,
  "data": {
    "staff": [
      {
        "assignmentId": "6a50c35858ec1996d1327988",
        "status": "active",
        "permissions": ["manage_profile", "manage_pitches"],
        "joinedAt": "2026-07-28T10:00:00.000Z",
        "staff": {
          "_id": "6a50c35858ec1996d1327960",
          "name": "Arif Hossain",
          "email": "arif@example.com",
          "phone": "01712345678"
        }
      }
    ],
    "total": 1
  },
  "message": "Success",
  "success": true
}
```

---

### 5.3 Invite / Assign Staff Member to Venue
- **HTTP Method**: `POST`
- **Path**: `/api/v1/owner/venues/:venueId/staff`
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
      "role": "staff"
    },
    "venueId": "6a50c35858ec1996d1327900",
    "permissions": ["manage_profile", "manage_pitches"]
  },
  "message": "Staff member invited. They can log in using OTP with their email.",
  "success": true
}
```

---

### 5.4 Update Staff Delegated Permissions
- **HTTP Method**: `PUT`
- **Path**: `/api/v1/owner/venues/:venueId/staff/:staffId/permissions`
- **Auth**: Required (`owner`, `admin`)
- **Request Body**:
```json
{
  "permissions": ["manage_profile", "request_pricing", "view_financials"]
}
```

---

### 5.5 Update Staff Assignment Status
- **HTTP Method**: `PUT`
- **Path**: `/api/v1/owner/venues/:venueId/staff/:staffId/status`
- **Auth**: Required (`owner`, `admin`)
- **Request Body**:
```json
{
  "status": "active"
}
```

---

### 5.6 Revoke Staff Access for Venue
- **HTTP Method**: `DELETE`
- **Path**: `/api/v1/owner/venues/:venueId/staff/:staffId`
- **Auth**: Required (`owner`, `admin`)
- **Response** `200 OK`:
```json
{
  "statusCode": 200,
  "data": null,
  "message": "Staff access revoked for this venue.",
  "success": true
}
```
*Note: If the staff member has no other active venue assignments, their role is automatically reset to `player`.*
