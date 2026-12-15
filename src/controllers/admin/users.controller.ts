import { Request, Response } from 'express';
import { z } from 'zod';
import { User } from '../../models/User.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError, NotFoundError } from '../../utils/ApiError';
import { searchRegex } from '../../utils/queryParams';

function generateReferralCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'PITCH-';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  code += '-';
  for (let i = 0; i < 2; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

export const listUsersAdmin = asyncHandler(async (req: Request, res: Response) => {
  // Changed: replaced isBlocked filter with status filter
  const { role, status, search, page = '1', limit = '20' } = req.query as Record<string, string>;

  const filter: Record<string, any> = {};
  if (role) filter.role = role;
  // status replaces the old isBlocked boolean filter
  if (status) filter.status = status;
  if (search) {
    filter.$or = [
      { name: searchRegex(search) },
      { email: searchRegex(search) },
      { phone: searchRegex(search) },
      { username: searchRegex(search) },
    ];
  }

  const skip = (parseInt(page) - 1) * parseInt(limit);
  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(parseInt(limit)).lean(),
    User.countDocuments(filter),
  ]);

  res.json(new ApiResponse(200, { users, total, page: parseInt(page), limit: parseInt(limit) }));
});

export const getUserAdmin = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findById(req.params.userId).lean();
  if (!user) throw new NotFoundError('User not found');
  res.json(new ApiResponse(200, { user }));
});

/** Block a user — sets status to 'blocked' instead of isBlocked: true */
export const blockUserAdmin = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findByIdAndUpdate(
    req.params.userId,
    { status: 'blocked' },
    { returnDocument: 'after' }
  ).lean();
  if (!user) throw new NotFoundError('User not found');
  res.json(new ApiResponse(200, { user }, 'User blocked'));
});

/** Unblock a user — sets status back to 'active' instead of isBlocked: false */
export const unblockUserAdmin = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findByIdAndUpdate(
    req.params.userId,
    { status: 'active' },
    { returnDocument: 'after' }
  ).lean();
  if (!user) throw new NotFoundError('User not found');
  res.json(new ApiResponse(200, { user }, 'User unblocked'));
});

/** Suspend a user */
export const suspendUserAdmin = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findByIdAndUpdate(
    req.params.userId,
    { status: 'suspended' },
    { returnDocument: 'after' }
  ).lean();
  if (!user) throw new NotFoundError('User not found');
  res.json(new ApiResponse(200, { user }, 'User suspended'));
});

/** Soft-delete a user */
export const deleteUserAdmin = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findByIdAndUpdate(
    req.params.userId,
    { status: 'deleted', deletedAt: new Date() },
    { returnDocument: 'after' }
  ).lean();
  if (!user) throw new NotFoundError('User not found');
  res.json(new ApiResponse(200, null, 'User deleted'));
});

const createUserSchema = z.object({
  name: z.string().min(2),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  // 'admin' is deliberately not creatable through the API: admins are created/enrolled with the server-side script (npm run admin:setup).
  role: z.enum(['player', 'owner']).default('player'),
});

export const createUserAdmin = asyncHandler(async (req: Request, res: Response) => {
  const body = createUserSchema.parse(req.body);
  if (!body.email && !body.phone) throw new ApiError(400, 'Either email or phone is required');

  const user = await User.create({
    ...body,
    email: body.email?.toLowerCase().trim(),
    referralCode: generateReferralCode(),
    isVerified: true,
    status: 'active',
  });

  res.status(201).json(new ApiResponse(201, { user }, 'User created'));
});
