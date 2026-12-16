import { Request, Response } from 'express';
import { z } from 'zod';
import { positiveTakaSchema } from '../../utils/money';
import { Venue } from '../../models/Venue.model';
import { Pitch } from '../../models/Pitch.model';
import { PricingChangeRequest } from '../../models/PricingChangeRequest.model';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError, NotFoundError, ConflictError } from '../../utils/ApiError';
import { getEffectiveOwnerId, getVenueScope } from '../../utils/authHelpers';
import { isOwnCloudinaryUrl, publicIdFromUrl } from '../../utils/cloudinaryUrl';
import { deleteCloudinaryImage } from '../../utils/cloudinary';
import { applyPitchRateChange, applyVenueRateChange } from '../../services/pricing.service';
import { recordAuditEvent } from '../../middleware/audit';

const MAX_VENUE_PHOTOS = 20;

const addressDetailsSchema = z.object({
  street: z.string().optional(),
  city: z.string().optional(),
  landmark: z.string().optional(),
});

const createVenueSchema = z.object({
  name: z.string().min(2),
  description: z.string().default(''),
  address: z.string().min(5),
  addressDetails: addressDetailsSchema.optional(),
  city: z.string().min(2),
  // Bangladesh structured location
  division: z.string().optional(),
  district: z.string().optional(),
  thana: z.string().optional(),
  street: z.string().optional(),
  dayRate: positiveTakaSchema,
  nightRate: positiveTakaSchema,
  amenities: z.array(z.string()).default([]),
  status: z.enum(['pending', 'active', 'inactive', 'rejected']).optional(),
  // 'full': players pay the whole price online. 'half': about half online, the rest in cash at the ground (D-22).
  paymentPolicy: z.enum(['full', 'half']).optional(),
  autoGenerateSlots: z.boolean().optional().default(true),
  slotStartTime: z.string().optional().default('06:00'),
  slotEndTime: z.string().optional().default('00:00'),
  lat: z.number().optional().default(23.8223),
  lng: z.number().optional().default(90.4271),
});

const updateVenueSchema = createVenueSchema.partial();

const pitchSchema = z.object({
  name: z.string().min(1),
  type: z.enum(['5-a-side', '7-a-side', '11-a-side']).default('5-a-side'),
  surface: z.enum(['artificial', 'grass', 'futsal']).default('artificial'),
  defaultDayRate: positiveTakaSchema,
  defaultNightRate: positiveTakaSchema,
});

const updatePitchSchema = pitchSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const listMyVenues = asyncHandler(async (req: Request, res: Response) => {
  // Owners: their venues. Staff: only the venues they are assigned to (ET-052).
  const venues = (await getVenueScope(req, '')).venues as Array<Record<string, any>>;

  const venuesWithPitches = await Promise.all(
    venues.map(async (v) => {
      const pitches = await Pitch.find({ venueId: v._id }).lean();
      return { ...v, pitches };
    })
  );

  res.json(new ApiResponse(200, { venues: venuesWithPitches }));
});

export const createVenue = asyncHandler(async (req: Request, res: Response) => {
  const { lat, lng, ...body } = createVenueSchema.parse(req.body);

  const venue = await Venue.create({
    ownerId: req.user!._id,
    ...body,
    location: {
      type: 'Point',
      coordinates: [lng, lat],
    },
    // Structured BD address
    division: body.division || '',
    district: body.district || '',
    thana: body.thana || '',
    street: body.street || '',
    status: 'pending',
    isApproved: false,
  });

  res.status(201).json(new ApiResponse(201, { venue }));
});

export const getMyVenue = asyncHandler(async (req: Request, res: Response) => {
  const ownerId = await getEffectiveOwnerId(req, req.params.venueId);
  const venue = await Venue.findOne({ _id: req.params.venueId, ownerId }).lean();
  if (!venue) throw new NotFoundError('Venue not found');

  const pitches = await Pitch.find({ venueId: venue._id }).lean();
  res.json(new ApiResponse(200, { venue, pitches }));
});

/**
 * Owners may only pause/resume an APPROVED venue (active <-> inactive).
 * pending / suspended / rejected are admin-controlled states: a requested change is ignored
 * (not rejected), because clients re-send the whole form on every save. Returns the status to
 * apply, or undefined to leave the status untouched.
 */
export function ownerAllowedStatusChange(
  current: { status: string; isApproved?: boolean },
  requested?: string
): 'active' | 'inactive' | undefined {
  if (requested !== 'active' && requested !== 'inactive') return undefined;
  if (current.status !== 'active' && current.status !== 'inactive') return undefined;
  if (requested === 'active' && !current.isApproved) return undefined;
  return requested === current.status ? undefined : requested;
}

export const updateVenue = asyncHandler(async (req: Request, res: Response) => {
  const { status: requestedStatus, ...body } = updateVenueSchema.parse(req.body);
  // How players pay is a commercial setting: only the owner changes it, not staff who may edit the venue profile.
  if (body.paymentPolicy !== undefined && req.user!.role !== 'owner') {
    throw new ApiError(403, 'Only the owner can change how players pay for this venue', [], 'OWNER_ONLY');
  }
  const update: Record<string, any> = { ...body };
  if (body.lat !== undefined && body.lng !== undefined) {
    update.location = { type: 'Point', coordinates: [body.lng, body.lat] };
    delete update.lat; delete update.lng;
  }

  const ownerId = await getEffectiveOwnerId(req, req.params.venueId);
  const current = await Venue.findOne({ _id: req.params.venueId, ownerId }).select('status isApproved dayRate nightRate').lean();
  if (!current) throw new NotFoundError('Venue not found');

  const nextStatus = ownerAllowedStatusChange(current, requestedStatus);
  if (nextStatus) update.status = nextStatus;

  const venue = await Venue.findOneAndUpdate(
    { _id: req.params.venueId, ownerId },
    update,
    { returnDocument: 'after', runValidators: true }
  );
  if (!venue) throw new NotFoundError('Venue not found');

  // A rate change must reach the pitches and the slots still for sale, and it is always recorded (ET-041, D-18).
  if (venue.dayRate !== current.dayRate || venue.nightRate !== current.nightRate) {
    const slotsRepriced = await applyVenueRateChange(venue._id, venue.dayRate, venue.nightRate);
    await recordAuditEvent(req, 'PRICE_CHANGE venue (owner edit)', `venue:${venue._id}`, {
      from: { dayRate: current.dayRate, nightRate: current.nightRate },
      to: { dayRate: venue.dayRate, nightRate: venue.nightRate },
      slotsRepriced,
    });
  }
  res.json(new ApiResponse(200, { venue }));
});

export const uploadVenuePhotos = asyncHandler(async (req: Request, res: Response) => {
  const urls: string[] = (req as any).cloudinaryUrls ?? [];
  if (!urls.length) throw new ApiError(400, 'No photos uploaded');

  const ownerId = await getEffectiveOwnerId(req, req.params.venueId);

  // Find existing to check if coverImage is already set
  const existing = await Venue.findOne({ _id: req.params.venueId, ownerId }).lean();
  if (!existing) throw new NotFoundError('Venue not found');
  if ((existing.images?.length ?? 0) + urls.length > MAX_VENUE_PHOTOS) {
    // The just-uploaded files are deleted again because this response is an error.
    throw new ApiError(400, `A venue can have at most ${MAX_VENUE_PHOTOS} photos.`);
  }

  const updateOp: Record<string, any> = {
    $push: { images: { $each: urls } },
  };

  // Set coverImage to first uploaded photo if not yet set
  if (!existing.coverImage) {
    updateOp.$set = { coverImage: urls[0] };
  }

  const venue = await Venue.findByIdAndUpdate(req.params.venueId, updateOp, { returnDocument: 'after' });
  if (!venue) throw new NotFoundError('Venue not found');

  res.json(new ApiResponse(200, { venue }));
});

export const setVenueCoverImage = asyncHandler(async (req: Request, res: Response) => {
  const { coverImage } = z.object({ coverImage: z.string().url('Must be a valid image URL') }).parse(req.body);
  // Only one of this venue's own uploaded photos (hosted on our Cloudinary account) can be the cover:
  // never an arbitrary URL (tracking pixels, other people's images, javascript:/data: links).
  if (!isOwnCloudinaryUrl(coverImage)) throw new ApiError(400, 'Cover image must be one of your uploaded photos.');
  const ownerId = await getEffectiveOwnerId(req, req.params.venueId);
  const venue = await Venue.findOneAndUpdate(
    { _id: req.params.venueId, ownerId, images: coverImage },
    { coverImage },
    { returnDocument: 'after' }
  );
  if (!venue) {
    await assertOwnsVenue(req.params.venueId, req); // 404 for a venue that is not theirs
    throw new ApiError(400, 'Cover image must be one of this venue\'s uploaded photos.');
  }
  res.json(new ApiResponse(200, { venue }, 'Cover image updated'));
});

export const deleteVenuePhoto = asyncHandler(async (req: Request, res: Response) => {
  const { photoUrl } = z.object({ photoUrl: z.string().min(1, 'Photo URL is required') }).parse(req.body);
  const ownerId = await getEffectiveOwnerId(req, req.params.venueId);

  const existing = await Venue.findOne({ _id: req.params.venueId, ownerId });
  if (!existing) throw new NotFoundError('Venue not found');

  if (!(existing.images || []).includes(photoUrl)) throw new NotFoundError('Photo not found on this venue');
  const updatedImages = (existing.images || []).filter((img) => img !== photoUrl);
  let updatedCoverImage = existing.coverImage;

  if (existing.coverImage === photoUrl) {
    updatedCoverImage = updatedImages.length > 0 ? updatedImages[0] : '';
  }

  const venue = await Venue.findByIdAndUpdate(
    req.params.venueId,
    { images: updatedImages, coverImage: updatedCoverImage },
    { returnDocument: 'after' }
  );

  // Also remove the file from Cloudinary (storage cost + the photo must really disappear).
  const publicId = publicIdFromUrl(photoUrl);
  if (publicId) await deleteCloudinaryImage(publicId);

  res.json(new ApiResponse(200, { venue }, 'Photo deleted successfully'));
});

async function assertOwnsVenue(venueId: string, req: Request) {
  const ownerId = await getEffectiveOwnerId(req, venueId);
  const venue = await Venue.findOne({ _id: venueId, ownerId }).lean();
  if (!venue) throw new NotFoundError('Venue not found');
  return venue;
}

export const createPitch = asyncHandler(async (req: Request, res: Response) => {
  const body = pitchSchema.parse(req.body);
  await assertOwnsVenue(req.params.venueId, req);

  const pitch = await Pitch.create({ venueId: req.params.venueId, ...body, isActive: true });
  await Venue.findByIdAndUpdate(req.params.venueId, { $inc: { pitchCount: 1 } });

  res.status(201).json(new ApiResponse(201, { pitch }));
});

export const updatePitch = asyncHandler(async (req: Request, res: Response) => {
  const body = updatePitchSchema.parse(req.body);
  await assertOwnsVenue(req.params.venueId, req);

  const before = await Pitch.findOne({ _id: req.params.pitchId, venueId: req.params.venueId }).select('defaultDayRate defaultNightRate').lean();
  const pitch = await Pitch.findOneAndUpdate(
    { _id: req.params.pitchId, venueId: req.params.venueId },
    body,
    { returnDocument: 'after' }
  );
  if (!pitch || !before) throw new NotFoundError('Pitch not found');

  if (pitch.defaultDayRate !== before.defaultDayRate || pitch.defaultNightRate !== before.defaultNightRate) {
    const slotsRepriced = await applyPitchRateChange(pitch);
    await recordAuditEvent(req, 'PRICE_CHANGE pitch (owner edit)', `pitch:${pitch._id}`, {
      venueId: String(pitch.venueId),
      from: { dayRate: before.defaultDayRate, nightRate: before.defaultNightRate },
      to: { dayRate: pitch.defaultDayRate, nightRate: pitch.defaultNightRate },
      slotsRepriced,
    });
  }

  res.json(new ApiResponse(200, { pitch }));
});

export const deletePitch = asyncHandler(async (req: Request, res: Response) => {
  await assertOwnsVenue(req.params.venueId, req);

  const pitch = await Pitch.findOneAndDelete({ _id: req.params.pitchId, venueId: req.params.venueId });
  if (!pitch) throw new NotFoundError('Pitch not found');

  await Venue.findByIdAndUpdate(req.params.venueId, { $inc: { pitchCount: -1 } });
  res.json(new ApiResponse(200, null, 'Pitch removed'));
});

const pricingRequestSchema = z.object({
  requestedDayRate: positiveTakaSchema,
  requestedNightRate: positiveTakaSchema,
  reason: z.string().optional(),
});

export const requestPricingChange = asyncHandler(async (req: Request, res: Response) => {
  const body = pricingRequestSchema.parse(req.body);
  const venue = await assertOwnsVenue(req.params.venueId, req);

  // Owners control their own prices (D-18): the change applies at once, reaches the pitches and the slots still for
  // sale (ET-041), and is recorded in the audit log together with the old and new rates.
  const slotsRepriced = await applyVenueRateChange(venue._id, body.requestedDayRate, body.requestedNightRate);

  const ownerId = await getEffectiveOwnerId(req, req.params.venueId);
  const request = await PricingChangeRequest.create({
    ownerId,
    venueId: venue._id,
    currentDayRate: venue.dayRate,
    currentNightRate: venue.nightRate,
    requestedDayRate: body.requestedDayRate,
    requestedNightRate: body.requestedNightRate,
    reason: body.reason || 'Owner Price Adjustment',
    status: 'approved',
    reviewedAt: new Date(),
  });

  await recordAuditEvent(req, 'PRICE_CHANGE venue (owner request)', `venue:${venue._id}`, {
    from: { dayRate: venue.dayRate, nightRate: venue.nightRate },
    to: { dayRate: body.requestedDayRate, nightRate: body.requestedNightRate },
    slotsRepriced,
    reason: body.reason,
  });

  res.status(201).json(new ApiResponse(201, { request, slotsRepriced }, 'Pricing updated successfully'));
});

export const listMyPricingRequests = asyncHandler(async (req: Request, res: Response) => {
  const { venueIds } = await getVenueScope(req);
  const requests = await PricingChangeRequest.find({ venueId: { $in: venueIds } }).sort({ createdAt: -1 }).lean();
  res.json(new ApiResponse(200, { requests }));
});
