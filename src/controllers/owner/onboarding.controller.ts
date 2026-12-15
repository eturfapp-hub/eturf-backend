import { Request, Response } from 'express';
import { z } from 'zod';
import { OwnerApplication } from '../../models/OwnerApplication.model';
import { User } from '../../models/User.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError, ConflictError } from '../../utils/ApiError';
import { nidNumberSchema } from '../../utils/inputFormats';

const identitySchema = z.object({
  nidName: z.string().min(2),
  nidNumber: nidNumberSchema,
});

const addressDetailsSchema = z.object({
  street: z.string().optional(),
  city: z.string().optional(),
  landmark: z.string().optional(),
});

const groundSchema = z.object({
  groundName: z.string().min(2),
  turfType: z.string().min(2),
  dimensions: z.string().min(2),
  address: z.string().min(5),
  addressDetails: addressDetailsSchema.optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  landmarks: z.string().optional(),
});

const businessDetailsSchema = z.object({
  businessName: z.string().min(2).optional(),
  tradeLicenseNumber: z.string().optional(),
  taxIdNumber: z.string().optional(),
});

export const submitIdentity = asyncHandler(async (req: Request, res: Response) => {
  const body = identitySchema.parse(req.body);
  const urls: string[] = (req as any).cloudinaryUrls ?? [];
  if (urls.length < 2) throw new ApiError(400, 'Front and back NID photos required');

  const user = await User.findById(req.user!._id).lean();
  const existing = await OwnerApplication.findOne({
    ownerId: req.user!._id,
    status: { $in: ['pending', 'approved'] },
  }).lean();
  if (existing?.status === 'approved') {
    throw new ConflictError('ALREADY_APPROVED', 'Identity already verified');
  }

  await OwnerApplication.findOneAndUpdate(
    { ownerId: req.user!._id },
    {
      ownerId: req.user!._id,
      ownerName: user?.name ?? '',
      ownerPhone: user?.phone ?? '',
      nidName: body.nidName,
      nidNumber: body.nidNumber,
      nidFrontPhoto: urls[0],
      nidBackPhoto: urls[1],
      status: 'pending',
      submittedAt: new Date(),
    },
    { upsert: true, returnDocument: 'after' }
  );

  res.status(201).json(new ApiResponse(201, null, 'Identity submitted for review'));
});

export const submitGround = asyncHandler(async (req: Request, res: Response) => {
  const { lat, lng, ...body } = groundSchema.parse(req.body);

  const update: Record<string, any> = { ...body, submittedAt: new Date() };
  if (lat !== undefined && lng !== undefined) {
    update.location = { type: 'Point', coordinates: [lng, lat] };
  }

  const application = await OwnerApplication.findOneAndUpdate(
    { ownerId: req.user!._id },
    update,
    { returnDocument: 'after' }
  );

  if (!application) throw new ApiError(400, 'Submit identity verification first');

  res.json(new ApiResponse(200, { application }, 'Ground details submitted for admin approval'));
});

export const getMyApplication = asyncHandler(async (req: Request, res: Response) => {
  const application = await OwnerApplication.findOne({ ownerId: req.user!._id }).lean();
  res.json(new ApiResponse(200, { application }));
});

export const submitBusinessDetails = asyncHandler(async (req: Request, res: Response) => {
  const body = businessDetailsSchema.parse(req.body);

  const application = await OwnerApplication.findOneAndUpdate(
    { ownerId: req.user!._id },
    body,
    { returnDocument: 'after' }
  );
  if (!application) throw new ApiError(400, 'Submit identity verification first');

  res.json(new ApiResponse(200, { application }, 'Business details saved'));
});

export const uploadTaxDocuments = asyncHandler(async (req: Request, res: Response) => {
  const urls: string[] = (req as any).cloudinaryUrls ?? [];
  if (!urls.length) throw new ApiError(400, 'No documents uploaded');

  const application = await OwnerApplication.findOneAndUpdate(
    { ownerId: req.user!._id },
    { $push: { taxDocuments: { $each: urls } } },
    { returnDocument: 'after' }
  );
  if (!application) throw new ApiError(400, 'Submit identity verification first');

  res.json(new ApiResponse(200, { application }, 'Tax documents uploaded'));
});
