import { Request, Response } from 'express';
import { z } from 'zod';
import { Promotion } from '../../models/Promotion.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ConflictError, NotFoundError } from '../../utils/ApiError';

const createCouponSchema = z.object({
  code: z.string().trim().min(3).max(30),
  title: z.string().min(1).max(120),
  subtitle: z.string().max(200).optional(),
  discount: z.number().positive(),
  type: z.enum(['percentage', 'fixed']),
  maxUses: z.number().int().min(0).default(0),
  expiresAt: z.string().datetime().optional(),
  isPublic: z.boolean().default(true),
});

const updateCouponSchema = createCouponSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const createGlobalCoupon = asyncHandler(async (req: Request, res: Response) => {
  const body = createCouponSchema.parse(req.body);

  const promotion = await Promotion.create({
    ...body,
    code: body.code.toUpperCase(),
    subtitle: body.subtitle ?? '',
    expiresAt: body.expiresAt ? new Date(body.expiresAt) : undefined,
    scope: 'global',
  });

  res.status(201).json(new ApiResponse(201, { coupon: promotion }, 'Global coupon created'));
});

export const listGlobalCoupons = asyncHandler(async (_req: Request, res: Response) => {
  const coupons = await Promotion.find({ scope: 'global' }).sort({ createdAt: -1 }).lean();
  res.json(new ApiResponse(200, { coupons }));
});

export const updateGlobalCoupon = asyncHandler(async (req: Request, res: Response) => {
  const body = updateCouponSchema.parse(req.body);
  const promotion = await Promotion.findOne({ _id: req.params.couponId, scope: 'global' });
  if (!promotion) throw new NotFoundError('Coupon not found');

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

export const deleteGlobalCoupon = asyncHandler(async (req: Request, res: Response) => {
  const promotion = await Promotion.findOne({ _id: req.params.couponId, scope: 'global' });
  if (!promotion) throw new NotFoundError('Coupon not found');
  if (promotion.usedCount > 0) {
    throw new ConflictError('COUPON_IN_USE', 'Coupon has already been used; deactivate it instead of deleting');
  }
  await promotion.deleteOne();
  res.json(new ApiResponse(200, null, 'Coupon deleted'));
});
