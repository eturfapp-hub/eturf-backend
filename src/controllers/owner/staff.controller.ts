import { Request, Response } from 'express';
import { z } from 'zod';
import { User, StaffPermission } from '../../models/User.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError, NotFoundError } from '../../utils/ApiError';

const VALID_PERMISSIONS: StaffPermission[] = [
  'manage_profile',
  'manage_pitches',
  'request_pricing',
  'view_financials',
];

const inviteStaffSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2),
  phone: z.string().optional(),
  permissions: z.array(z.enum(['manage_profile', 'manage_pitches', 'request_pricing', 'view_financials'])).default([]),
});

const updatePermissionsSchema = z.object({
  permissions: z.array(z.enum(['manage_profile', 'manage_pitches', 'request_pricing', 'view_financials'])),
});

/**
 * POST /api/v1/owner/staff
 * Owner creates a staff account linked to themselves.
 */
export const inviteStaff = asyncHandler(async (req: Request, res: Response) => {
  const body = inviteStaffSchema.parse(req.body);

  // Check if email is already in use
  const existing = await User.findOne({ email: body.email }).lean();
  if (existing) throw new ApiError(409, 'An account with this email already exists');

  // Generate a unique referral code for the staff user
  const { nanoid } = await import('nanoid');
  const referralCode = (await nanoid(8)).toUpperCase();

  const staff = await User.create({
    email: body.email,
    name: body.name,
    phone: body.phone,
    role: 'staff',
    employerId: req.user!._id,
    permissions: body.permissions,
    referralCode,
    isVerified: false,
  });

  res.status(201).json(
    new ApiResponse(201, {
      staff: {
        _id: staff._id,
        name: staff.name,
        email: staff.email,
        phone: staff.phone,
        role: staff.role,
        permissions: staff.permissions,
        employerId: staff.employerId,
        createdAt: staff.createdAt,
      },
    }, 'Staff member added. They can log in using OTP with their email.')
  );
});

/**
 * GET /api/v1/owner/staff
 * Owner lists all staff members hired by them.
 */
export const listStaff = asyncHandler(async (req: Request, res: Response) => {
  const staffMembers = await User.find({ role: 'staff', employerId: req.user!._id })
    .select('_id name email phone role permissions lastSeen createdAt')
    .lean();

  res.json(new ApiResponse(200, { staff: staffMembers, total: staffMembers.length }));
});

/**
 * GET /api/v1/owner/staff/:staffId
 * Owner views a single staff member's details.
 */
export const getStaffMember = asyncHandler(async (req: Request, res: Response) => {
  const staff = await User.findOne({
    _id: req.params.staffId,
    role: 'staff',
    employerId: req.user!._id,
  }).select('_id name email phone role permissions lastSeen createdAt').lean();

  if (!staff) throw new NotFoundError('Staff member not found');
  res.json(new ApiResponse(200, { staff }));
});

/**
 * PUT /api/v1/owner/staff/:staffId/permissions
 * Owner updates the delegated permission tokens for a staff member.
 */
export const updateStaffPermissions = asyncHandler(async (req: Request, res: Response) => {
  const { permissions } = updatePermissionsSchema.parse(req.body);

  const staff = await User.findOneAndUpdate(
    { _id: req.params.staffId, role: 'staff', employerId: req.user!._id },
    { permissions },
    { new: true }
  ).select('_id name email permissions');

  if (!staff) throw new NotFoundError('Staff member not found');
  res.json(new ApiResponse(200, { staff }, 'Permissions updated'));
});

/**
 * DELETE /api/v1/owner/staff/:staffId
 * Owner revokes a staff member's access by clearing their employerId and resetting their role to 'player'.
 */
export const revokeStaff = asyncHandler(async (req: Request, res: Response) => {
  const staff = await User.findOneAndUpdate(
    { _id: req.params.staffId, role: 'staff', employerId: req.user!._id },
    { role: 'player', $unset: { employerId: 1, permissions: 1 } },
    { new: true }
  );

  if (!staff) throw new NotFoundError('Staff member not found');
  res.json(new ApiResponse(200, null, 'Staff access revoked. User account demoted to player.'));
});

/**
 * GET /api/v1/owner/staff/permissions
 * Returns the list of all available permission tokens with descriptions.
 */
export const listAvailablePermissions = asyncHandler(async (_req: Request, res: Response) => {
  const permissions = [
    { key: 'manage_profile', label: 'Manage Venue Profile', description: 'Edit venue details, description, address, and upload photos.' },
    { key: 'manage_pitches', label: 'Manage Pitches', description: 'Create, update, or deactivate playing fields.' },
    { key: 'request_pricing', label: 'Request Pricing Changes', description: 'Submit hourly rate adjustment requests for admin approval.' },
    { key: 'view_financials', label: 'View Financials', description: 'View payout methods, settlement schedule, and earnings reports.' },
  ];
  res.json(new ApiResponse(200, { permissions }));
});
