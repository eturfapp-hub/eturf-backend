import { Request, Response } from 'express';
import { z } from 'zod';
import { Venue } from '../../models/Venue.model';
import { Pitch } from '../../models/Pitch.model';
import { Slot } from '../../models/Slot.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { NotFoundError } from '../../utils/ApiError';
import { searchRegex } from '../../utils/queryParams';

export const listVenuesAdmin = asyncHandler(async (req: Request, res: Response) => {
  const { status, city, search, page = '1', limit = '20' } = req.query as Record<string, string>;

  const filter: Record<string, any> = {};
  if (status) filter.status = status;
  if (city) filter.city = searchRegex(city);
  if (search) filter.name = searchRegex(search);

  const skip = (parseInt(page) - 1) * parseInt(limit);
  const [venues, total] = await Promise.all([
    Venue.find(filter).sort({ createdAt: -1 }).skip(skip).limit(parseInt(limit)).lean(),
    Venue.countDocuments(filter),
  ]);

  res.json(new ApiResponse(200, { venues, total, page: parseInt(page), limit: parseInt(limit) }));
});

export const getVenueAdmin = asyncHandler(async (req: Request, res: Response) => {
  const venue = await Venue.findById(req.params.venueId).lean();
  if (!venue) throw new NotFoundError('Venue not found');
  const pitches = await Pitch.find({ venueId: venue._id }).lean();
  res.json(new ApiResponse(200, { venue, pitches }));
});

export const approveVenue = asyncHandler(async (req: Request, res: Response) => {
  const venue = await Venue.findByIdAndUpdate(
    req.params.venueId,
    { status: 'active', isApproved: true },
    { returnDocument: 'after' }
  );
  if (!venue) throw new NotFoundError('Venue not found');
  res.json(new ApiResponse(200, { venue }, 'Venue approved and is now live'));
});

const suspendSchema = z.object({ reason: z.string().optional() });

export const suspendVenue = asyncHandler(async (req: Request, res: Response) => {
  const { reason } = suspendSchema.parse(req.body);
  const venue = await Venue.findByIdAndUpdate(
    req.params.venueId,
    { status: 'suspended', isApproved: false, description: reason ? `[SUSPENDED: ${reason}]` : undefined },
    { returnDocument: 'after' }
  );
  if (!venue) throw new NotFoundError('Venue not found');
  res.json(new ApiResponse(200, { venue }, 'Venue suspended'));
});

export const rejectVenue = asyncHandler(async (req: Request, res: Response) => {
  const venue = await Venue.findByIdAndUpdate(
    req.params.venueId,
    { status: 'rejected', isApproved: false },
    { returnDocument: 'after' }
  );
  if (!venue) throw new NotFoundError('Venue not found');
  res.json(new ApiResponse(200, { venue }, 'Venue rejected'));
});

export const deleteVenueAdmin = asyncHandler(async (req: Request, res: Response) => {
  const venue = await Venue.findByIdAndDelete(req.params.venueId);
  if (!venue) throw new NotFoundError('Venue not found');

  const pitches = await Pitch.find({ venueId: venue._id }).select('_id').lean();
  await Promise.all([
    Pitch.deleteMany({ venueId: venue._id }),
    Slot.deleteMany({ venueId: venue._id, status: { $in: ['available', 'inactive'] } }),
  ]);

  res.json(new ApiResponse(200, { removedPitches: pitches.length }, 'Venue deleted'));
});
