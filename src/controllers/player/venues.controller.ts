import { Request, Response, NextFunction } from 'express';
import { Venue } from '../../models/Venue.model';
import { Pitch } from '../../models/Pitch.model';
import { Slot } from '../../models/Slot.model';
import { Review } from '../../models/Review.model';

export async function listVenues(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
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

    res.json({ venues, total, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    next(err);
  }
}

export async function getVenue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const venue = await Venue.findById(req.params.venueId).lean();
    if (!venue) { res.status(404).json({ error: 'Venue not found' }); return; }

    const pitches = await Pitch.find({ venueId: venue._id, isActive: true }).lean();
    const reviews = await Review.find({ venueId: venue._id })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();

    res.json({ venue, pitches, reviews });
  } catch (err) {
    next(err);
  }
}

export async function getVenueSlots(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { pitchId, date } = req.query as { pitchId?: string; date?: string };
    if (!pitchId || !date) {
      res.status(400).json({ error: 'pitchId and date are required' });
      return;
    }
    const slots = await Slot.find({ pitchId, date }).sort({ startTime: 1 }).lean();
    res.json({ slots });
  } catch (err) {
    next(err);
  }
}

export async function getVenueReviews(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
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

    res.json({ reviews, total, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    next(err);
  }
}
