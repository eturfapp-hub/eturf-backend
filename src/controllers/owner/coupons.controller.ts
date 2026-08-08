import { Request, Response } from 'express';
import { z } from 'zod';
import { Promotion } from '../../models/Promotion.model';
import { Venue } from '../../models/Venue.model';
import { Slot } from '../../models/Slot.model';
import { StaffAssignment } from '../../models/StaffAssignment.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError, NotFoundError, ConflictError } from '../../utils/ApiError';

const baseCouponFields = {
  code: z.string().trim().min(3).max(30),
  title: z.string().min(1).max(120),
  subtitle: z.string().max(200).optional(),
  discount: z.number().positive(),
  type: z.enum(['percentage', 'fixed']),
  maxUses: z.number().int().min(0).default(0),
  expiresAt: z.string().datetime().optional(),
  isPublic: z.boolean().default(true),
};

const createCouponSchema = z.discriminatedUnion('scope', [
  z.object({ scope: z.literal('owner'), ...baseCouponFields }),
  z.object({ scope: z.literal('venue'), venueId: z.string(), ...baseCouponFields }),
  z.object({ scope: z.literal('slot'), venueId: z.string(), slotId: z.string(), ...baseCouponFields }),
]);

const updateCouponSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  subtitle: z.string().max(200).optional(),
  discount: z.number().positive().optional(),
  type: z.enum(['percentage', 'fixed']).optional(),
  maxUses: z.number().int().min(0).optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  isPublic: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

/**
 * Resolves the owner this request is acting on behalf of for a given venue,
 * and confirms the caller may manage promotions for it.
 * Owners must own the venue directly; staff need an active 'manage_promotions'
 * assignment for that specific venue.
 */
async function resolveOwnerForVenue(req: Request, venueId: string): Promise<string> {
  const { role, _id: userId } = req.user!;

  if (role === 'owner') {
    const venue = await Venue.findOne({ _id: venueId, ownerId: userId }).select('ownerId').lean();
    if (!venue) throw new NotFoundError('Venue not found');
    return userId.toString();
  }

  if (role === 'staff') {
    const assignment = await StaffAssignment.findOne({ staffId: userId, venueId, status: 'active' }).lean();
    if (!assignment) throw new ApiError(403, 'You do not have an active assignment for this venue');
    if (!assignment.permissions.includes('manage_promotions')) {
      throw new ApiError(403, "Access denied. Requires delegated permission: 'manage_promotions'");
    }
    return assignment.invitedBy.toString();
  }

  throw new ApiError(403, 'Access denied');
}

/** Loads a promotion and verifies the caller is the effective owner behind it. */
async function assertCanManage(req: Request, promotionId: string) {
  const promotion = await Promotion.findById(promotionId);
  if (!promotion || promotion.scope === 'global') throw new NotFoundError('Coupon not found');

  const { role, _id: userId } = req.user!;
  if (role === 'owner') {
    if (promotion.ownerId?.toString() !== userId.toString()) throw new NotFoundError('Coupon not found');
    return promotion;
  }
  if (role === 'staff') {
    if (!promotion.venueId) throw new ApiError(403, 'Access denied');
    const assignment = await StaffAssignment.findOne({
      staffId: userId,
      venueId: promotion.venueId,
      status: 'active',
    }).lean();
    if (!assignment || !assignment.permissions.includes('manage_promotions')) {
      throw new ApiError(403, "Access denied. Requires delegated permission: 'manage_promotions'");
    }
    return promotion;
  }
  throw new ApiError(403, 'Access denied');
}

export const createCoupon = asyncHandler(async (req: Request, res: Response) => {
  const body = createCouponSchema.parse(req.body);
  const code = body.code.toUpperCase();

  let ownerId: string;
  let venueId: string | undefined;
  let slotId: string | undefined;

  if (body.scope === 'owner') {
    if (req.user!.role !== 'owner') {
      throw new ApiError(403, 'Only an owner can create an owner-wide coupon');
    }
    ownerId = req.user!._id.toString();
  } else {
    ownerId = await resolveOwnerForVenue(req, body.venueId);
    venueId = body.venueId;

    if (body.scope === 'slot') {
      const slot = await Slot.findOne({ _id: body.slotId, venueId: body.venueId }).lean();
      if (!slot) throw new NotFoundError('Slot not found for this venue');
      slotId = body.slotId;
    }
  }

  const promotion = await Promotion.create({
    code,
    title: body.title,
    subtitle: body.subtitle ?? '',
    discount: body.discount,
    type: body.type,
    maxUses: body.maxUses,
    expiresAt: body.expiresAt ? new Date(body.expiresAt) : undefined,
    isPublic: body.isPublic,
    scope: body.scope,
    ownerId,
    venueId,
    slotId,
  });

  res.status(201).json(new ApiResponse(201, { coupon: promotion }, 'Coupon created'));
});

export const listCoupons = asyncHandler(async (req: Request, res: Response) => {
  const { venueId } = req.query as Record<string, string>;
  const { role, _id: userId } = req.user!;

  let ownerId: string;
  if (venueId) {
    ownerId = await resolveOwnerForVenue(req, venueId);
  } else if (role === 'owner') {
    ownerId = userId.toString();
  } else {
    throw new ApiError(400, 'venueId is required for staff');
  }

  const filter: Record<string, any> = { ownerId };
  if (venueId) filter.$or = [{ scope: 'owner' }, { venueId }];

  const coupons = await Promotion.find(filter).sort({ createdAt: -1 }).lean();
  res.json(new ApiResponse(200, { coupons }));
});

export const updateCoupon = asyncHandler(async (req: Request, res: Response) => {
  const body = updateCouponSchema.parse(req.body);
  const promotion = await assertCanManage(req, req.params.couponId);

  if (body.title !== undefined) promotion.title = body.title;
  if (body.subtitle !== undefined) promotion.subtitle = body.subtitle;
  if (body.discount !== undefined) promotion.discount = body.discount;
  if (body.type !== undefined) promotion.type = body.type;
  if (body.maxUses !== undefined) promotion.maxUses = body.maxUses;
  if (body.expiresAt !== undefined) promotion.expiresAt = body.expiresAt ? new Date(body.expiresAt) : undefined;
  if (body.isPublic !== undefined) promotion.isPublic = body.isPublic;
  if (body.isActive !== undefined) promotion.isActive = body.isActive;

  await promotion.save();
  res.json(new ApiResponse(200, { coupon: promotion }, 'Coupon updated'));
});

export const deleteCoupon = asyncHandler(async (req: Request, res: Response) => {
  const promotion = await assertCanManage(req, req.params.couponId);
  if (promotion.usedCount > 0) {
    throw new ConflictError('COUPON_IN_USE', 'Coupon has already been used; deactivate it instead of deleting');
  }
  await promotion.deleteOne();
  res.json(new ApiResponse(200, null, 'Coupon deleted'));
});
