import { Request, Response } from 'express';
import { z } from 'zod';
import { User } from '../../models/User.model';
import { StaffAssignment, STAFF_PERMISSIONS, StaffPermission } from '../../models/StaffAssignment.model';
import { Venue } from '../../models/Venue.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError, NotFoundError } from '../../utils/ApiError';
import { contactPhoneSchema, personNameSchema } from '../../utils/inputFormats';

/**
 * GET /owner/staff/me: what the signed-in staff member may do, per venue (ET-052). The app uses it to show only
 * the sections the role allows. It is a convenience for the UI, never the enforcement: every endpoint still checks
 * the assignment itself. Owners and admins get an empty list (they are not assigned to anything).
 */
export const getMyStaffAccess = asyncHandler(async (req: Request, res: Response) => {
  if (req.user!.role !== 'staff') {
    res.json(new ApiResponse(200, { assignments: [] }));
    return;
  }
  const rows = await StaffAssignment.find({ staffId: req.user!._id, status: 'active' }).populate('venueId', 'name').lean();
  const assignments = rows
    .filter((a: any) => a.venueId)
    .map((a: any) => ({ venueId: a.venueId._id, venueName: a.venueId.name, permissions: a.permissions ?? [] }));
  res.json(new ApiResponse(200, { assignments }));
});

// ─── Validation ───────────────────────────────────────────────────────────────

const permissionsEnum = z.enum([
  'manage_profile',
  'manage_pitches',
  'request_pricing',
  'view_financials',
  'manage_reviews',
]);

const inviteStaffSchema = z.object({
  email: z.string().email(),
  name: personNameSchema,
  phone: contactPhoneSchema.or(z.literal('')).optional(),
  permissions: z.array(permissionsEnum).default([]),
});

const updatePermissionsSchema = z.object({
  permissions: z.array(permissionsEnum),
});

const updateStatusSchema = z.object({
  status: z.enum(['active', 'suspended']),
});

// ─── Helper ───────────────────────────────────────────────────────────────────

/** Asserts that a venue belongs to the requesting owner. */
async function assertOwnsVenue(venueId: string, ownerId: string): Promise<void> {
  const venue = await Venue.findOne({ _id: venueId, ownerId }).lean();
  if (!venue) throw new NotFoundError('Venue not found or you do not own it');
}

// ─── Controllers ──────────────────────────────────────────────────────────────

/**
 * POST /api/v1/owner/staff or /api/v1/owner/venues/:venueId/staff
 * Owner invites a staff member.
 */
export const inviteStaff = asyncHandler(async (req: Request, res: Response) => {
  const body = inviteStaffSchema.parse(req.body);
  let venueId = req.params.venueId || (req.body as any).venueId;
  const ownerId = req.user!._id.toString();

  // If no venueId supplied in URL or body, auto-resolve owner's first active venue
  if (!venueId) {
    const defaultVenue = await Venue.findOne({ ownerId }).sort({ createdAt: 1 }).lean();
    if (defaultVenue) {
      venueId = defaultVenue._id.toString();
    }
  }

  // Verify ownership if venueId exists
  if (venueId) {
    await assertOwnsVenue(venueId, ownerId);
  }

  // Find or create the staff user account
  interface StaffUserRef {
    _id: any;
    name: string;
    email?: string;
    phone?: string;
    role: string;
  }

  const existingUser = await User.findOne({ email: body.email.toLowerCase().trim() }).lean();

  let staffRef: StaffUserRef;

  if (!existingUser) {
    // Create a new staff user account
    const { nanoid } = await import('nanoid');
    const referralCode = (await nanoid(8)).toUpperCase();

    const created = await User.create({
      email: body.email.toLowerCase().trim(),
      name: body.name,
      phone: body.phone,
      role: 'staff',
      referralCode,
      isVerified: false,
      status: 'active',
    });
    staffRef = { _id: created._id, name: created.name, email: created.email, phone: created.phone, role: 'staff' };
  } else if (existingUser.role !== 'staff' && existingUser.role !== 'player') {
    // Owners and admins cannot be invited as staff
    throw new ApiError(409, 'This account cannot be assigned as staff');
  } else {
    // An existing player keeps their account exactly as it is. The staff role is only applied if THEY accept
    // the invitation (profile/staff-invitations); an owner must never change someone else's role.
    staffRef = { _id: existingUser._id, name: existingUser.name, email: existingUser.email, phone: existingUser.phone, role: 'staff' };
  }

  // If venueId is present, create or update StaffAssignment
  if (venueId) {
    const existingAssignment = await StaffAssignment.findOne({
      staffId: staffRef._id,
      venueId,
    }).lean();

    if (existingAssignment) {
      if (existingAssignment.status === 'active' || existingAssignment.status === 'invited') {
        throw new ApiError(409, 'This staff member already has an assignment for this venue');
      }
      // Re-activate a removed/suspended assignment
      await StaffAssignment.updateOne(
        { _id: existingAssignment._id },
        {
          status: 'invited',
          permissions: body.permissions,
          invitedBy: req.user!._id,
          $unset: { removedAt: 1, joinedAt: 1 },
        }
      );
    } else {
      // Create a new StaffAssignment
      await StaffAssignment.create({
        staffId: staffRef._id,
        venueId,
        invitedBy: req.user!._id,
        permissions: body.permissions,
        status: 'invited',
      });
    }
  }

  res.status(201).json(
    new ApiResponse(201, {
      staff: {
        _id: staffRef._id,
        name: staffRef.name,
        email: staffRef.email,
        phone: staffRef.phone,
        role: 'staff',
        permissions: body.permissions,
      },
      venueId,
      permissions: body.permissions,
    }, 'Staff member invited. They can log in using OTP with their email.')
  );
});

/**
 * GET /api/v1/owner/staff or /api/v1/owner/venues/:venueId/staff
 * Owner lists all staff members.
 */
export const listStaff = asyncHandler(async (req: Request, res: Response) => {
  const { venueId } = req.params;
  const ownerId = req.user!._id.toString();

  const query: Record<string, any> = {
    invitedBy: req.user!._id,
    status: { $in: ['invited', 'active', 'suspended'] },
  };

  if (venueId) {
    await assertOwnsVenue(venueId, ownerId);
    query.venueId = venueId;
  }

  const assignments = await StaffAssignment.find(query)
    .populate('staffId', '_id name email phone lastSeen createdAt')
    .lean();

  const staff = assignments.map((a: any) => ({
    _id: a.staffId?._id || a.staffId,
    name: a.staffId?.name || 'Staff Member',
    email: a.staffId?.email || '',
    phone: a.staffId?.phone || '',
    role: 'staff',
    status: a.status,
    permissions: a.permissions || [],
    joinedAt: a.joinedAt || a.createdAt,
    assignmentId: a._id,
    venueId: a.venueId,
    staff: a.staffId,
  }));

  res.json(new ApiResponse(200, { staff, total: staff.length }));
});

/**
 * GET /api/v1/owner/staff/:staffId
 */
export const getStaffMember = asyncHandler(async (req: Request, res: Response) => {
  const { venueId, staffId } = req.params;
  const ownerId = req.user!._id.toString();

  const filter: Record<string, any> = {
    staffId,
    invitedBy: req.user!._id,
  };
  if (venueId) {
    await assertOwnsVenue(venueId, ownerId);
    filter.venueId = venueId;
  }

  const assignment = await StaffAssignment.findOne(filter)
    .populate('staffId', '_id name email phone lastSeen createdAt')
    .lean();

  // Only staff the caller manages are visible. (This used to fall back to returning the name, email and
  // phone of ANY user id.)
  if (!assignment) throw new NotFoundError('Staff member not found');

  const staffUser: any = assignment.staffId;
  res.json(new ApiResponse(200, {
    staff: {
      _id: staffUser?._id || assignment.staffId,
      name: staffUser?.name || 'Staff Member',
      email: staffUser?.email || '',
      phone: staffUser?.phone || '',
      role: 'staff',
      permissions: assignment.permissions,
      status: assignment.status,
    },
    assignmentId: assignment._id,
    venueId: assignment.venueId,
  }));
});

/**
 * PUT /api/v1/owner/staff/:staffId/permissions
 */
export const updateStaffPermissions = asyncHandler(async (req: Request, res: Response) => {
  const { permissions } = updatePermissionsSchema.parse(req.body);
  const { venueId, staffId } = req.params;
  const ownerId = req.user!._id.toString();

  const filter: Record<string, any> = { staffId, invitedBy: req.user!._id };
  if (venueId) {
    await assertOwnsVenue(venueId, ownerId);
    filter.venueId = venueId;
  }

  const assignment = await StaffAssignment.findOneAndUpdate(
    filter,
    { permissions },
    { returnDocument: 'after' }
  );
  if (!assignment) throw new NotFoundError('Staff assignment not found');

  const staffUser = await User.findById(staffId).lean();

  res.json(new ApiResponse(200, {
    staff: {
      _id: staffUser?._id || staffId,
      name: staffUser?.name || 'Staff Member',
      email: staffUser?.email || '',
      phone: staffUser?.phone || '',
      permissions,
      role: 'staff',
    },
    assignmentId: assignment?._id,
    permissions,
  }, 'Permissions updated'));
});

/**
 * PUT /api/v1/owner/staff/:staffId/status
 */
export const updateStaffStatus = asyncHandler(async (req: Request, res: Response) => {
  const { status } = updateStatusSchema.parse(req.body);
  const { venueId, staffId } = req.params;
  const ownerId = req.user!._id.toString();

  const filter: Record<string, any> = { staffId, invitedBy: req.user!._id };
  if (venueId) {
    await assertOwnsVenue(venueId, ownerId);
    filter.venueId = venueId;
  }

  // Owners can suspend/reactivate staff who accepted. They cannot accept on someone's behalf.
  const current = await StaffAssignment.findOne(filter).lean();
  if (!current) throw new NotFoundError('Staff assignment not found');
  if (current.status === 'invited') throw new ApiError(409, 'This staff member has not accepted the invitation yet.', [], 'INVITATION_PENDING');
  if (current.status === 'removed') throw new ApiError(409, 'This staff member has been removed. Invite them again.', [], 'STAFF_REMOVED');

  const update: Record<string, any> = { status };
  if (status === 'active') update.joinedAt = new Date();

  const assignment = await StaffAssignment.findOneAndUpdate(
    filter,
    update,
    { returnDocument: 'after' }
  );

  if (!assignment) throw new NotFoundError('Staff assignment not found');

  res.json(new ApiResponse(200, { assignmentId: assignment._id, status: assignment.status }, `Staff status updated to '${status}'`));
});

/**
 * DELETE /api/v1/owner/staff/:staffId
 */
export const revokeStaff = asyncHandler(async (req: Request, res: Response) => {
  const { venueId, staffId } = req.params;
  const ownerId = req.user!._id.toString();

  const filter: Record<string, any> = { staffId, invitedBy: req.user!._id };
  if (venueId) {
    await assertOwnsVenue(venueId, ownerId);
    filter.venueId = venueId;
  }

  const revoked = await StaffAssignment.updateMany(
    filter,
    { status: 'removed', removedAt: new Date() }
  );
  // Nothing of the caller's matched: do not touch the user's role and do not pretend it worked.
  if (revoked.matchedCount === 0) throw new NotFoundError('Staff assignment not found');

  // Check if this staff member has any remaining active assignments
  const activeAssignments = await StaffAssignment.countDocuments({
    staffId,
    status: { $in: ['invited', 'active'] },
  });

  if (activeAssignments === 0) {
    await User.updateOne({ _id: staffId, role: 'staff' }, { role: 'player' });
  }

  res.json(new ApiResponse(200, null, 'Staff access revoked.'));
});

/**
 * GET /api/v1/owner/staff/permissions
 */
export const listAvailablePermissions = asyncHandler(async (_req: Request, res: Response) => {
  const permissions: Array<{ key: StaffPermission; label: string; description: string }> = [
    { key: 'manage_profile', label: 'Manage Venue Profile', description: 'Edit venue details, description, address, and upload photos.' },
    { key: 'manage_pitches', label: 'Manage Pitches', description: 'Create, update, or deactivate playing fields.' },
    { key: 'request_pricing', label: 'Request Pricing Changes', description: 'Submit hourly rate adjustment requests for admin approval.' },
    { key: 'view_financials', label: 'View Financials', description: 'View revenue reports for this venue. Payout methods and withdrawals stay owner-only.' },
    { key: 'manage_reviews', label: 'Manage Reviews', description: 'View and respond to player reviews.' },
  ];
  res.json(new ApiResponse(200, { permissions }));
});

