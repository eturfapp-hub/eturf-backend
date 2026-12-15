import { Request, Response } from 'express';
import { Ad } from '../../models/Ad.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { NotFoundError } from '../../utils/ApiError';
import { CreateAdSchema, UpdateAdSchema } from '../../schemas/admin.schema';

export const listAdsAdmin = asyncHandler(async (_req: Request, res: Response) => {
  const ads = await Ad.find().sort({ displayOrder: 1, createdAt: -1 }).lean();
  res.json(new ApiResponse(200, { ads }));
});

export const createAdAdmin = asyncHandler(async (req: Request, res: Response) => {
  const data = CreateAdSchema.parse(req.body);

  const ad = await Ad.create({
    ...data,
    startDate: new Date(data.startDate),
    endDate: new Date(data.endDate),
  });

  res.status(201).json(new ApiResponse(201, { ad }, 'Banner ad campaign created'));
});

export const updateAdAdmin = asyncHandler(async (req: Request, res: Response) => {
  const data = UpdateAdSchema.parse(req.body);

  const updateFields: Record<string, any> = { ...data };
  if (data.startDate) updateFields.startDate = new Date(data.startDate);
  if (data.endDate) updateFields.endDate = new Date(data.endDate);

  const ad = await Ad.findByIdAndUpdate(req.params.adId, updateFields, { returnDocument: 'after' }).lean();
  if (!ad) throw new NotFoundError('Ad campaign not found');

  res.json(new ApiResponse(200, { ad }, 'Ad updated'));
});

export const deleteAdAdmin = asyncHandler(async (req: Request, res: Response) => {
  const ad = await Ad.findByIdAndDelete(req.params.adId);
  if (!ad) throw new NotFoundError('Ad campaign not found');

  res.json(new ApiResponse(200, null, 'Ad campaign deleted'));
});
