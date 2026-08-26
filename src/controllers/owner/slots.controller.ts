import { Request, Response } from 'express';
import { z } from 'zod';
import { Slot } from '../../models/Slot.model';
import { Pitch } from '../../models/Pitch.model';
import { Venue } from '../../models/Venue.model';
import { generateSlotsBulk } from '../../services/slot.service';
import { emitSlotUpdate } from '../../socket/slot.socket';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError, NotFoundError } from '../../utils/ApiError';
import { getEffectiveOwnerId } from '../../utils/authHelpers';


const createSlotSchema = z.object({
  pitchId: z.string(),
  venueId: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  price: z.number().positive(),
  durationMinutes: z.number().default(60),
});

const bulkSchema = z.object({
  pitchId: z.string(),
  venueId: z.string(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  openHour: z.number().min(0).max(23).default(6),
  closeHour: z.number().min(1).max(24).default(23),
  slotDurationMinutes: z.number().default(60),
});

export const listOwnerSlots = asyncHandler(async (req: Request, res: Response) => {
  const { venueId, date, pitchId } = req.query as { venueId?: string; date?: string; pitchId?: string };
  if (!venueId || !date) throw new ApiError(400, 'venueId and date required');

  const ownerId = await getEffectiveOwnerId(req, venueId);
  const venue = await Venue.findOne({ _id: venueId, ownerId }).lean();
  if (!venue) throw new NotFoundError('Venue not found');

  const filter: Record<string, any> = { venueId, date };
  if (pitchId) filter.pitchId = pitchId;

  const slots = await Slot.find(filter)
    .populate('bookingId', 'bookingRef playerId status category isManual')
    .populate('pitchId', 'name defaultDayRate defaultNightRate')
    .sort({ startTime: 1 })
    .lean();

  res.json(new ApiResponse(200, { slots }));
});

export const createSlot = asyncHandler(async (req: Request, res: Response) => {
  const body = createSlotSchema.parse(req.body);

  const ownerId = await getEffectiveOwnerId(req, body.venueId);
  const venue = await Venue.findOne({ _id: body.venueId, ownerId }).lean();
  if (!venue) throw new NotFoundError('Venue not found');

  const pitch = await Pitch.findOne({ _id: body.pitchId, venueId: body.venueId }).lean();
  if (!pitch) throw new NotFoundError('Pitch not found');

  const startH = parseInt(body.startTime.split(':')[0], 10);
  const config = await (await import('../../models/PlatformConfig.model')).PlatformConfig.findOne().lean();
  const isNightRate = startH >= (config?.nightRateStartHour ?? 18);

  const slot = await Slot.create({ ...body, isNightRate, status: 'available' });
  emitSlotUpdate(body.venueId, slot._id.toString(), 'available', body.date);
  res.status(201).json(new ApiResponse(201, { slot }));
});

export const createBulkSlots = asyncHandler(async (req: Request, res: Response) => {
  const body = bulkSchema.parse(req.body);

  const ownerId = await getEffectiveOwnerId(req, body.venueId);
  const venue = await Venue.findOne({ _id: body.venueId, ownerId }).lean();
  if (!venue) throw new NotFoundError('Venue not found');

  const created = await generateSlotsBulk(body);
  res.status(201).json(new ApiResponse(201, { created }, `${created} slots generated`));
});

export const updateSlot = asyncHandler(async (req: Request, res: Response) => {
  const { price, status } = req.body as { price?: number; status?: string };

  const existing = await Slot.findById(req.params.slotId).lean();
  if (!existing) throw new NotFoundError('Slot not found');

  const ownerId = await getEffectiveOwnerId(req, existing.venueId.toString());
  const venue = await Venue.findOne({ _id: existing.venueId, ownerId }).lean();
  if (!venue) throw new NotFoundError('Slot not found');

  const update: Record<string, any> = {};
  if (price !== undefined) update.price = price;
  if (status !== undefined) update.status = status;

  const slot = await Slot.findByIdAndUpdate(req.params.slotId, update, { new: true });
  if (!slot) throw new NotFoundError('Slot not found');

  emitSlotUpdate(slot.venueId.toString(), slot._id.toString(), slot.status, slot.date);
  res.json(new ApiResponse(200, { slot }));
});

export const deleteSlot = asyncHandler(async (req: Request, res: Response) => {
  const existing = await Slot.findById(req.params.slotId).lean();
  if (!existing) throw new NotFoundError('Slot not found');

  const ownerId = await getEffectiveOwnerId(req, existing.venueId.toString());
  const venue = await Venue.findOne({ _id: existing.venueId, ownerId }).lean();
  if (!venue) throw new NotFoundError('Slot not found');

  const slot = await Slot.findByIdAndDelete(req.params.slotId);
  if (!slot) throw new NotFoundError('Slot not found');
  emitSlotUpdate(slot.venueId.toString(), slot._id.toString(), 'deleted', slot.date);
  res.json(new ApiResponse(200, null, 'Slot deleted'));
});
