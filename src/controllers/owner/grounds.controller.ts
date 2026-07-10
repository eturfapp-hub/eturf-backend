import { Request, Response } from 'express';
import { z } from 'zod';
import { Venue } from '../../models/Venue.model';
import { Pitch } from '../../models/Pitch.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError, NotFoundError } from '../../utils/ApiError';

const createVenueSchema = z.object({
  name: z.string().min(2),
  description: z.string().default(''),
  address: z.string().min(5),
  city: z.string().min(2),
  dayRate: z.number().positive(),
  nightRate: z.number().positive(),
  amenities: z.array(z.string()).default([]),
  lat: z.number().optional(),
  lng: z.number().optional(),
});

const updateVenueSchema = createVenueSchema.partial();

export const listMyVenues = asyncHandler(async (req: Request, res: Response) => {
  const venues = await Venue.find({ ownerId: req.user!._id }).lean();
  res.json(new ApiResponse(200, { venues }));
});

export const createVenue = asyncHandler(async (req: Request, res: Response) => {
  const body = createVenueSchema.parse(req.body);

  const venue = await Venue.create({
    ownerId: req.user!._id,
    ...body,
    location: {
      type: 'Point',
      coordinates: [body.lng ?? 0, body.lat ?? 0],
    },
    status: 'pending',
    isApproved: false,
  });

  res.status(201).json(new ApiResponse(201, { venue }));
});

export const getMyVenue = asyncHandler(async (req: Request, res: Response) => {
  const venue = await Venue.findOne({ _id: req.params.venueId, ownerId: req.user!._id }).lean();
  if (!venue) throw new NotFoundError('Venue not found');

  const pitches = await Pitch.find({ venueId: venue._id }).lean();
  res.json(new ApiResponse(200, { venue, pitches }));
});

export const updateVenue = asyncHandler(async (req: Request, res: Response) => {
  const body = updateVenueSchema.parse(req.body);
  const update: Record<string, any> = { ...body };
  if (body.lat !== undefined && body.lng !== undefined) {
    update.location = { type: 'Point', coordinates: [body.lng, body.lat] };
    delete update.lat; delete update.lng;
  }

  const venue = await Venue.findOneAndUpdate(
    { _id: req.params.venueId, ownerId: req.user!._id },
    update,
    { new: true }
  );
  if (!venue) throw new NotFoundError('Venue not found');
  res.json(new ApiResponse(200, { venue }));
});

export const uploadVenuePhotos = asyncHandler(async (req: Request, res: Response) => {
  const urls: string[] = (req as any).cloudinaryUrls ?? [];
  if (!urls.length) throw new ApiError(400, 'No photos uploaded');

  const venue = await Venue.findOneAndUpdate(
    { _id: req.params.venueId, ownerId: req.user!._id },
    { $push: { images: { $each: urls } }, $setOnInsert: { coverImage: urls[0] } },
    { new: true }
  );
  if (!venue) throw new NotFoundError('Venue not found');

  if (!venue.coverImage) {
    venue.coverImage = urls[0];
    await venue.save();
  }

  res.json(new ApiResponse(200, { venue }));
});
