import { Request, Response } from 'express';
import { z } from 'zod';
import { User } from '../../models/User.model';
import { StaffAssignment, STAFF_PERMISSIONS, StaffPermission } from '../../models/StaffAssignment.model';
import { Venue } from '../../models/Venue.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError, NotFoundError } from '../../utils/ApiError';

// ─── Validation ───────────────────────────────────────────────────────────────

const permissionsEnum = z.enum([
  'manage_profile',
  'manage_pitches',
  'request_pricing',
  'view_financials',
  'manage_reviews',
  'manage_promotions',
]);

const inviteStaffSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2),
  phone: z.string().optional(),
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
 * POST /api/v1/owner/venues/:venueId/staff
 * Owner invites a staff member to a specific venue.
 */
export const inviteStaff = asyncHandler(async (req: Request, res: Response) => {
  const body = inviteStaffSchema.parse(req.body);
  const { venueId } = req.params;
  const ownerId = req.user!._id.toString();

  // Verify ownership
  await assertOwnsVenue(venueId, ownerId);

  // Find or create the staff user account
  // We build a minimal plain object to avoid Mongoose type conflicts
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
    if (existingUser.role === 'player') {
      // Promote player to staff role
      await User.updateOne({ _id: existingUser._id }, { role: 'staff' });
    }
    staffRef = { _id: existingUser._id, name: existingUser.name, email: existingUser.email, phone: existingUser.phone, role: 'staff' };
  }

  // Check for an existing assignment to this venue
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

  res.status(201).json(
    new ApiResponse(201, {
      staff: {
        _id: staffRef._id,
        name: staffRef.name,
        email: staffRef.email,
        phone: staffRef.phone,
        role: 'staff',
      },
      venueId,
      permissions: body.permissions,
    }, 'Staff member invited. They can log in using OTP with their email.')
  );
});


/**
 * GET /api/v1/owner/venues/:venueId/staff
 * Owner lists all staff members assigned to a specific venue.
 */
export const listStaff = asyncHandler(async (req: Request, res: Response) => {
  const { venueId } = req.params;
  const ownerId = req.user!._id.toString();

  await assertOwnsVenue(venueId, ownerId);

  const assignments = await StaffAssignment.find({
    venueId,
    invitedBy: req.user!._id,
    status: { $in: ['invited', 'active', 'suspended'] },
  })
    .populate('staffId', '_id name email phone lastSeen createdAt')
    .lean();

  const staff = assignments.map((a) => ({
    assignmentId: a._id,
    status: a.status,
    permissions: a.permissions,
    joinedAt: a.joinedAt,
    staff: a.staffId,
  }));

  res.json(new ApiResponse(200, { staff, total: staff.length }));
});

/**
 * GET /api/v1/owner/venues/:venueId/staff/:staffId
 * Owner views a single staff member's assignment details.
 */
export const getStaffMember = asyncHandler(async (req: Request, res: Response) => {
  const { venueId, staffId } = req.params;
  const ownerId = req.user!._id.toString();

  await assertOwnsVenue(venueId, ownerId);

  const assignment = await StaffAssignment.findOne({
    staffId,
    venueId,
    invitedBy: req.user!._id,
  })
    .populate('staffId', '_id name email phone lastSeen createdAt')
    .lean();

  if (!assignment) throw new NotFoundError('Staff assignment not found');

  res.json(new ApiResponse(200, {
    assignmentId: assignment._id,
    status: assignment.status,
    permissions: assignment.permissions,
    joinedAt: assignment.joinedAt,
    staff: assignment.staffId,
  }));
});

/**
 * PUT /api/v1/owner/venues/:venueId/staff/:staffId/permissions
 * Owner updates the delegated permissions for a staff member at this venue.
 */
export const updateStaffPermissions = asyncHandler(async (req: Request, res: Response) => {
  const { permissions } = updatePermissionsSchema.parse(req.body);
  const { venueId, staffId } = req.params;
  const ownerId = req.user!._id.toString();

  await assertOwnsVenue(venueId, ownerId);

  const assignment = await StaffAssignment.findOneAndUpdate(
    { staffId, venueId, invitedBy: req.user!._id },
    { permissions },
    { new: true }
  );

  if (!assignment) throw new NotFoundError('Staff assignment not found');

  res.json(new ApiResponse(200, {
    assignmentId: assignment._id,
    staffId: assignment.staffId,
    venueId: assignment.venueId,
    permissions: assignment.permissions,
  }, 'Permissions updated'));
});

/**
 * PUT /api/v1/owner/venues/:venueId/staff/:staffId/status
 * Owner activates or suspends a staff member's access to this venue.
 */
export const updateStaffStatus = asyncHandler(async (req: Request, res: Response) => {
  const { status } = updateStatusSchema.parse(req.body);
  const { venueId, staffId } = req.params;
  const ownerId = req.user!._id.toString();

  await assertOwnsVenue(venueId, ownerId);

  const update: Record<string, any> = { status };
  if (status === 'active') update.joinedAt = new Date();

  const assignment = await StaffAssignment.findOneAndUpdate(
    { staffId, venueId, invitedBy: req.user!._id },
    update,
    { new: true }
  );

  if (!assignment) throw new NotFoundError('Staff assignment not found');

  res.json(new ApiResponse(200, { assignmentId: assignment._id, status: assignment.status }, `Staff status updated to '${status}'`));
});

/**
 * DELETE /api/v1/owner/venues/:venueId/staff/:staffId
 * Owner revokes a staff member's access to this venue.
 * If the staff member has no other active assignments, their role is reset to 'player'.
 */
export const revokeStaff = asyncHandler(async (req: Request, res: Response) => {
  const { venueId, staffId } = req.params;
  const ownerId = req.user!._id.toString();

  await assertOwnsVenue(venueId, ownerId);

  const assignment = await StaffAssignment.findOneAndUpdate(
    { staffId, venueId, invitedBy: req.user!._id },
    { status: 'removed', removedAt: new Date() },
    { new: true }
  );

  if (!assignment) throw new NotFoundError('Staff assignment not found');

  // Check if this staff member has any remaining active assignments
  const activeAssignments = await StaffAssignment.countDocuments({
    staffId,
    status: { $in: ['invited', 'active'] },
  });

  if (activeAssignments === 0) {
    // No other active assignments — demote the user back to player
    await User.updateOne({ _id: staffId, role: 'staff' }, { role: 'player' });
  }

  res.json(new ApiResponse(200, null, 'Staff access revoked for this venue.'));
});

/**
 * GET /api/v1/owner/staff/permissions
 * Returns the list of all available permission tokens with descriptions.
 */
export const listAvailablePermissions = asyncHandler(async (_req: Request, res: Response) => {
  const permissions: Array<{ key: StaffPermission; label: string; description: string }> = [
    { key: 'manage_profile', label: 'Manage Venue Profile', description: 'Edit venue details, description, address, and upload photos.' },
    { key: 'manage_pitches', label: 'Manage Pitches', description: 'Create, update, or deactivate playing fields.' },
    { key: 'request_pricing', label: 'Request Pricing Changes', description: 'Submit hourly rate adjustment requests for admin approval.' },
    { key: 'view_financials', label: 'View Financials', description: 'View payout methods, settlement schedule, and earnings reports.' },
    { key: 'manage_reviews', label: 'Manage Reviews', description: 'View and respond to player reviews.' },
    { key: 'manage_promotions', label: 'Manage Promotions', description: 'Create and edit venue- and slot-scoped discount coupons.' },
  ];
  res.json(new ApiResponse(200, { permissions }));
});
