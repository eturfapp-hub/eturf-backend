import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Venue } from '../../models/Venue.model';
import { Pitch } from '../../models/Pitch.model';
import { Slot } from '../../models/Slot.model';
import { Review } from '../../models/Review.model';
import { User } from '../../models/User.model';
import { env } from '../../config/env';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError } from '../../utils/ApiError';
import { hasSlotStarted, upcomingSlotFilter } from '../../utils/dhakaTime';
import { searchRegex } from '../../utils/queryParams';

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function getOptionalFavoriteVenueIds(req: Request): Promise<Set<string>> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) return new Set();
  try {
    const decoded = jwt.verify(authHeader.split(' ')[1], env.JWT_SECRET) as { userId: string };
    const user = await User.findById(decoded.userId).select('favorites').lean();
    return new Set((user?.favorites ?? []).map((id) => id.toString()));
  } catch {
    return new Set();
  }
}

export const listVenues = asyncHandler(async (req: Request, res: Response) => {
  const {
    city,
    minRating,
    sort,
    lat,
    lng,
    radius,
    amenities,
    date,
    time,
    format,
    page = '1',
    limit = '20',
  } = req.query as Record<string, string>;

  const filter: Record<string, any> = { isApproved: true, status: 'active' };

  if (city) filter.city = searchRegex(city);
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

  // Only the known pitch types are accepted: an arbitrary (or object-valued) query param must never reach the query.
  const PITCH_TYPES = ['5-a-side', '7-a-side', '11-a-side'] as const;
  const pitchType = PITCH_TYPES.find((t) => t === format);
  if (pitchType) {
    const pitchIds = await Pitch.find({ type: pitchType, isActive: true }).select('venueId').lean();
    filter._id = { $in: [...new Set(pitchIds.map((p) => p.venueId.toString()))] };
  }

  if (date) {
    const slotFilter: Record<string, any> = { date, status: 'available' };
    if (time) slotFilter.startTime = { $lte: time }, (slotFilter.endTime = { $gt: time });
    const availableSlots = await Slot.find(slotFilter).select('venueId').lean();
    const venueIdsWithSlots = new Set(availableSlots.map((s) => s.venueId.toString()));
    filter._id = filter._id
      ? { $in: [...filter._id.$in].filter((id: string) => venueIdsWithSlots.has(id)) }
      : { $in: [...venueIdsWithSlots] };
  }

  const sortMap: Record<string, any> = {
    rating: { avgRating: -1 },
    price: { dayRate: 1 },
    newest: { createdAt: -1 },
  };
  const sortOpt = sortMap[sort] ?? { createdAt: -1 };

  const skip = (parseInt(page) - 1) * parseInt(limit);
  const [venues, total, favoriteIds] = await Promise.all([
    Venue.find(filter).sort(sortOpt).skip(skip).limit(parseInt(limit)).lean(),
    Venue.countDocuments(filter),
    getOptionalFavoriteVenueIds(req),
  ]);

  const upcoming = upcomingSlotFilter();
  const nextSlots = await Promise.all(
    venues.map((v) =>
      Slot.findOne({ venueId: v._id, status: 'available', ...upcoming })
        .sort({ date: 1, startTime: 1 })
        .lean()
    )
  );

  const userLat = lat ? parseFloat(lat) : undefined;
  const userLng = lng ? parseFloat(lng) : undefined;

  const enriched = venues.map((v, i) => {
    const nextAvailableSlot = nextSlots[i];
    return {
      ...v,
      isFavorited: favoriteIds.has((v._id as any).toString()),
      distanceKm:
        userLat !== undefined && userLng !== undefined
          ? parseFloat(haversineKm(userLat, userLng, v.location.coordinates[1], v.location.coordinates[0]).toFixed(2))
          : undefined,
      nextAvailableSlot: nextAvailableSlot
        ? { date: nextAvailableSlot.date, startTime: nextAvailableSlot.startTime, endTime: nextAvailableSlot.endTime }
        : null,
    };
  });

  res.json(new ApiResponse(200, { venues: enriched, total, page: parseInt(page), limit: parseInt(limit) }));
});

export const getVenue = asyncHandler(async (req: Request, res: Response) => {
  const venue = await Venue.findById(req.params.venueId).lean();
  if (!venue) throw new ApiError(404, 'Venue not found');

  const { lat, lng } = req.query as Record<string, string>;
  const upcoming = upcomingSlotFilter();

  const [pitches, reviews, favoriteIds, nextAvailableSlot] = await Promise.all([
    Pitch.find({ venueId: venue._id, isActive: true }).lean(),
    Review.find({ venueId: venue._id }).sort({ createdAt: -1 }).limit(5).lean(),
    getOptionalFavoriteVenueIds(req),
    Slot.findOne({ venueId: venue._id, status: 'available', ...upcoming })
      .sort({ date: 1, startTime: 1 })
      .lean(),
  ]);

  const distanceKm =
    lat && lng
      ? parseFloat(haversineKm(parseFloat(lat), parseFloat(lng), venue.location.coordinates[1], venue.location.coordinates[0]).toFixed(2))
      : undefined;

  res.json(new ApiResponse(200, {
    venue: {
      ...venue,
      isFavorited: favoriteIds.has(venue._id.toString()),
      distanceKm,
      nextAvailableSlot: nextAvailableSlot
        ? { date: nextAvailableSlot.date, startTime: nextAvailableSlot.startTime, endTime: nextAvailableSlot.endTime }
        : null,
    },
    pitches,
    reviews,
  }));
});

export const getVenueSlots = asyncHandler(async (req: Request, res: Response) => {
  const { pitchId, date } = req.query as { pitchId?: string; date?: string };
  if (!pitchId || !date) throw new ApiError(400, 'pitchId and date are required');

  const found = await Slot.find({ pitchId, date }).sort({ startTime: 1 }).lean();
  // A slot whose start time has passed (Dhaka time) can no longer be booked; show it as unavailable.
  const slots = found.map((s) => (s.status === 'available' && hasSlotStarted(s) ? { ...s, status: 'inactive' as const } : s));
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
