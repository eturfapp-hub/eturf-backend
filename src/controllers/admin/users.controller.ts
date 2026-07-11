import { Request, Response } from 'express';
import { z } from 'zod';
import { User } from '../../models/User.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError, NotFoundError } from '../../utils/ApiError';

function generateReferralCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'PITCH-';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  code += '-';
  for (let i = 0; i < 2; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

export const listUsersAdmin = asyncHandler(async (req: Request, res: Response) => {
  const { role, isBlocked, search, page = '1', limit = '20' } = req.query as Record<string, string>;

  const filter: Record<string, any> = {};
  if (role) filter.role = role;
  if (isBlocked !== undefined) filter.isBlocked = isBlocked === 'true';
  if (search) {
    filter.$or = [
      { name: new RegExp(search, 'i') },
      { email: new RegExp(search, 'i') },
      { phone: new RegExp(search, 'i') },
      { username: new RegExp(search, 'i') },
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

export const blockUserAdmin = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findByIdAndUpdate(req.params.userId, { isBlocked: true }, { new: true }).lean();
  if (!user) throw new NotFoundError('User not found');
  res.json(new ApiResponse(200, { user }, 'User blocked'));
});

export const unblockUserAdmin = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findByIdAndUpdate(req.params.userId, { isBlocked: false }, { new: true }).lean();
  if (!user) throw new NotFoundError('User not found');
  res.json(new ApiResponse(200, { user }, 'User unblocked'));
});

const createUserSchema = z.object({
  name: z.string().min(2),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  role: z.enum(['player', 'owner', 'admin']).default('player'),
});

export const createUserAdmin = asyncHandler(async (req: Request, res: Response) => {
  const body = createUserSchema.parse(req.body);
  if (!body.email && !body.phone) throw new ApiError(400, 'Either email or phone is required');

  const user = await User.create({
    ...body,
    email: body.email?.toLowerCase(),
    referralCode: generateReferralCode(),
    isVerified: true,
  });

  res.status(201).json(new ApiResponse(201, { user }, 'User created'));
});
