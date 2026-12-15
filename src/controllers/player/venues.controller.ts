import { Request, Response } from 'express';
import { Venue } from '../../models/Venue.model';
import { Pitch } from '../../models/Pitch.model';
import { Slot } from '../../models/Slot.model';
import { Review } from '../../models/Review.model';
import { User } from '../../models/User.model';
import { authenticateAccessToken } from '../../services/session.service';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError } from '../../utils/ApiError';
import { hasSlotStarted, upcomingSlotFilter } from '../../utils/dhakaTime';
import { searchRegex } from '../../utils/queryParams';
import { z } from 'zod';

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
    const decoded = await authenticateAccessToken(authHeader.split(' ')[1]);
    const user = await User.findById(decoded.userId).select('favorites').lean();
    return new Set((user?.favorites ?? []).map((id) => id.toString()));
  } catch {
    return new Set();
  }
}

/** An empty query value (`?lat=`) means "not given", never zero. */
const optional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (v === '' || v === undefined ? undefined : v), schema.optional());

/** The venue list's filters (ET-038): numbers must be real numbers in range, dates and times must look like dates and times. */
const listVenuesQuery = z.object({
  city: optional(z.string().max(100)),
  minRating: optional(z.coerce.number().min(0).max(5)),
  sort: optional(z.string().max(30)),
  lat: optional(z.coerce.number().min(-90).max(90)),
  lng: optional(z.coerce.number().min(-180).max(180)),
  radius: optional(z.coerce.number().positive().max(500)),
  amenities: optional(z.string().max(200)),
  date: optional(
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD').refine((d) => {
        const t = Date.parse(`${d}T00:00:00Z`); // NaN for month 13 etc.; toISOString() would throw on that
        return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
      }, 'date does not exist'),
  ),
  time: optional(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'time must be HH:MM (24-hour)')),
  format: optional(z.string().max(30)),
  page: optional(z.coerce.number().int().min(1).max(100000)),
  limit: optional(z.coerce.number().int().min(1).max(100)),
});

const EARTH_RADIUS_KM = 6378.1;
/** A near-me search is sorted in code, so it only looks at this many venues inside the radius. */
const NEAR_ME_MAX_VENUES = 500;

export const listVenues = asyncHandler(async (req: Request, res: Response) => {
  const q = listVenuesQuery.parse(req.query);
  const { city, minRating, sort, lat, lng, radius, amenities, date, time, format } = q;
  const page = q.page ?? 1;
  const limit = q.limit ?? 20;

  const filter: Record<string, any> = { isApproved: true, status: 'active' };

  if (city) filter.city = searchRegex(city);
  if (minRating !== undefined) filter.avgRating = { $gte: minRating };
  if (amenities) filter.amenities = { $all: amenities.split(',') };

  // "Near me". $near cannot be used here: MongoDB refuses it inside countDocuments (every such request was a 500), so the
  // radius is a $geoWithin filter and the nearest-first order is applied below.
  const nearMe = lat !== undefined && lng !== undefined && radius !== undefined;
  if (nearMe) {
    filter.location = { $geoWithin: { $centerSphere: [[lng, lat], radius / EARTH_RADIUS_KM] } };
  }

  // Only the known pitch types are accepted: an arbitrary (or object-valued) query param must never reach the query.
  const PITCH_TYPES = ['5-a-side', '7-a-side', '11-a-side'] as const;
  const pitchType = PITCH_TYPES.find((t) => t === format);
  if (pitchType) {
    const venueIdsWithPitch = await Pitch.distinct('venueId', { type: pitchType, isActive: true });
    filter._id = { $in: venueIdsWithPitch.map((id) => String(id)) };
  }

  if (date) {
    const slotFilter: Record<string, any> = { date, status: 'available' };
    if (time) slotFilter.startTime = { $lte: time }, (slotFilter.endTime = { $gt: time });
    const venueIdsWithSlots = new Set((await Slot.distinct('venueId', slotFilter)).map((id) => String(id)));
    filter._id = filter._id
      ? { $in: [...filter._id.$in].filter((id: string) => venueIdsWithSlots.has(id)) }
      : { $in: [...venueIdsWithSlots] };
  }

  const sortMap: Record<string, any> = {
    rating: { avgRating: -1 },
    price: { dayRate: 1 },
    newest: { createdAt: -1 },
  };
  const knownSort = sort && Object.prototype.hasOwnProperty.call(sortMap, sort) ? sortMap[sort] : undefined;
  const sortOpt = knownSort ?? { createdAt: -1 };

  const skip = (page - 1) * limit;
  let venues: any[]; // plain (lean) venue documents
  let total: number;
  let favoriteIds: Set<string>;
  if (nearMe && !knownSort) {
    // Nearest first, which is what $near used to give.
    const [inRadius, favs] = await Promise.all([Venue.find(filter).limit(NEAR_ME_MAX_VENUES).lean(), getOptionalFavoriteVenueIds(req)]);
    const distance = (v: (typeof inRadius)[number]) => haversineKm(lat!, lng!, v.location.coordinates[1], v.location.coordinates[0]);
    inRadius.sort((a, b) => distance(a) - distance(b));
    total = inRadius.length;
    venues = inRadius.slice(skip, skip + limit);
    favoriteIds = favs;
  } else {
    [venues, total, favoriteIds] = await Promise.all([
      Venue.find(filter).sort(sortOpt).skip(skip).limit(limit).lean(),
      Venue.countDocuments(filter),
      getOptionalFavoriteVenueIds(req),
    ]);
  }

  const upcoming = upcomingSlotFilter();
  // The next free slot of every venue on this page in ONE query (was one query per venue).
  const nextByVenue = new Map<string, { date: string; startTime: string; endTime: string }>();
  if (venues.length) {
    const firstSlots = await Slot.aggregate([
      { $match: { venueId: { $in: venues.map((v) => v._id) }, status: 'available', ...upcoming } },
      { $sort: { date: 1, startTime: 1 } },
      { $group: { _id: '$venueId', date: { $first: '$date' }, startTime: { $first: '$startTime' }, endTime: { $first: '$endTime' } } },
    ]);
    for (const s of firstSlots) nextByVenue.set(String(s._id), { date: s.date, startTime: s.startTime, endTime: s.endTime });
  }

  const userLat = lat;
  const userLng = lng;

  const enriched = venues.map((v) => {
    const nextAvailableSlot = nextByVenue.get(String(v._id));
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

  res.json(new ApiResponse(200, { venues: enriched, total, page, limit }));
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

  // Players need availability and price only. Who holds a slot, which booking it belongs to and when the hold
  // ends are other people's data and are never sent.
  const found = await Slot.find({ pitchId, date }).select('-reservedBy -bookingId -reservedUntil').sort({ startTime: 1 }).lean();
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
