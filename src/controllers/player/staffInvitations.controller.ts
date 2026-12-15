import { Request, Response } from 'express';
import { StaffAssignment } from '../../models/StaffAssignment.model';
import { User } from '../../models/User.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { NotFoundError } from '../../utils/ApiError';

/**
 * Staff invitations are opt-in (ET-040): an owner inviting someone creates an 'invited' assignment and
 * changes nothing about that person's account. Only the invitee can accept (which grants access and, for
 * a player, switches the account to the staff role) or decline.
 */

/** GET /profile/staff-invitations: pending invitations addressed to the caller. */
export const listMyStaffInvitations = asyncHandler(async (req: Request, res: Response) => {
  const rows = await StaffAssignment.find({ staffId: req.user!._id, status: 'invited' })
    .populate('venueId', 'name address')
    .populate('invitedBy', 'name')
    .sort({ createdAt: -1 })
    .lean();

  const invitations = rows.map((a: any) => ({
    assignmentId: a._id,
    venue: a.venueId ? { _id: a.venueId._id, name: a.venueId.name, address: a.venueId.address } : null,
    invitedBy: a.invitedBy ? { name: a.invitedBy.name } : null,
    permissions: a.permissions ?? [],
    invitedAt: a.createdAt,
  }));
  res.json(new ApiResponse(200, { invitations }));
});

/** POST /profile/staff-invitations/:assignmentId/accept */
export const acceptStaffInvitation = asyncHandler(async (req: Request, res: Response) => {
  const assignment = await StaffAssignment.findOneAndUpdate(
    { _id: req.params.assignmentId, staffId: req.user!._id, status: 'invited' },
    { status: 'active', joinedAt: new Date() },
    { returnDocument: 'after' }
  );
  if (!assignment) throw new NotFoundError('Invitation not found');

  // The role changes only now, by the invitee's own action. Owners and admins are never converted.
  await User.updateOne({ _id: req.user!._id, role: 'player' }, { role: 'staff' });
  const user = await User.findById(req.user!._id).select('role').lean();

  res.json(new ApiResponse(200, { assignmentId: assignment._id, venueId: assignment.venueId, permissions: assignment.permissions, role: user?.role }, 'Invitation accepted'));
});

/** POST /profile/staff-invitations/:assignmentId/decline */
export const declineStaffInvitation = asyncHandler(async (req: Request, res: Response) => {
  const assignment = await StaffAssignment.findOneAndUpdate(
    { _id: req.params.assignmentId, staffId: req.user!._id, status: 'invited' },
    { status: 'removed', removedAt: new Date() },
    { returnDocument: 'after' }
  );
  if (!assignment) throw new NotFoundError('Invitation not found');
  res.json(new ApiResponse(200, null, 'Invitation declined'));
});
