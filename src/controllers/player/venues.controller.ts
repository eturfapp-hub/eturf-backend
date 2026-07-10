import { Request, Response } from 'express';
import { Venue } from '../../models/Venue.model';
import { Pitch } from '../../models/Pitch.model';
import { Slot } from '../../models/Slot.model';
import { Review } from '../../models/Review.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError } from '../../utils/ApiError';

export const listVenues = asyncHandler(async (req: Request, res: Response) => {
  const { city, minRating, sort, lat, lng, radius, amenities, page = '1', limit = '20' } = req.query as Record<string, string>;

  const filter: Record<string, any> = { isApproved: true, status: 'active' };

  if (city) filter.city = new RegExp(city, 'i');
  if (minRating) filter.avgRating = { $gte: parseFloat(minRating) };
  if (amenities) filter.amenities = { $all: amenities.split(',') };

  if (lat && lng && radius) {
    filter.location = {
      $near: {
        $geometry: { type: 'Point', coordinates: [parseFloat(lng), parseFloat(lat)] },
        $maxDistance: parseFloat(radius) * 1000,
      },
    };
  }

  const sortMap: Record<string, any> = {
    rating: { avgRating: -1 },
    price: { dayRate: 1 },
    newest: { createdAt: -1 },
  };
  const sortOpt = sortMap[sort] ?? { createdAt: -1 };

  const skip = (parseInt(page) - 1) * parseInt(limit);
  const [venues, total] = await Promise.all([
    Venue.find(filter).sort(sortOpt).skip(skip).limit(parseInt(limit)).lean(),
    Venue.countDocuments(filter),
  ]);

  res.json(new ApiResponse(200, { venues, total, page: parseInt(page), limit: parseInt(limit) }));
});

export const getVenue = asyncHandler(async (req: Request, res: Response) => {
  const venue = await Venue.findById(req.params.venueId).lean();
  if (!venue) throw new ApiError(404, 'Venue not found');

  const pitches = await Pitch.find({ venueId: venue._id, isActive: true }).lean();
  const reviews = await Review.find({ venueId: venue._id })
    .sort({ createdAt: -1 })
    .limit(5)
    .lean();

  res.json(new ApiResponse(200, { venue, pitches, reviews }));
});

export const getVenueSlots = asyncHandler(async (req: Request, res: Response) => {
  const { pitchId, date } = req.query as { pitchId?: string; date?: string };
  if (!pitchId || !date) throw new ApiError(400, 'pitchId and date are required');

  const slots = await Slot.find({ pitchId, date }).sort({ startTime: 1 }).lean();
  res.json(new ApiResponse(200, { slots }));
});

export const getVenueReviews = asyncHandler(async (req: Request, res: Response) => {
  const { page = '1', limit = '10' } = req.query as Record<string, string>;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const [reviews, total] = await Promise.all([
    Review.find({ venueId: req.params.venueId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Review.countDocuments({ venueId: req.params.venueId }),
  ]);

  res.json(new ApiResponse(200, { reviews, total, page: parseInt(page), limit: parseInt(limit) }));
});
