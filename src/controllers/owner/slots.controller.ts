import { Request, Response } from 'express';
import { z } from 'zod';
import { positiveTakaSchema } from '../../utils/money';
import { isValidObjectId } from 'mongoose';
import { Slot } from '../../models/Slot.model';
import { Pitch } from '../../models/Pitch.model';
import { generateSlotsBulk } from '../../services/slot.service';
import { emitSlotUpdate } from '../../socket/slot.socket';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError, ConflictError, NotFoundError } from '../../utils/ApiError';
import { assertVenueAccess } from '../../utils/authHelpers';


const createSlotSchema = z.object({
  pitchId: z.string(),
  venueId: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  price: positiveTakaSchema,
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

  await assertVenueAccess(req, venueId);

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

  await assertVenueAccess(req, body.venueId);

  // The pitch must belong to the authorised venue (no cross-venue slot creation)
  const pitch = await Pitch.findOne({ _id: body.pitchId, venueId: body.venueId }).lean();
  if (!pitch) throw new NotFoundError('Pitch not found');

  const startH = parseInt(body.startTime.split(':')[0], 10);
  const config = await (await import('../../models/PlatformConfig.model')).PlatformConfig.findOne().lean();
  const isNightRate = startH >= (config?.nightRateStartHour ?? 18);

  let slot;
  try {
    slot = await Slot.create({ ...body, isNightRate, status: 'available' });
  } catch (err: any) {
    if (err?.code === 11000) {
      throw new ConflictError('SLOT_EXISTS', 'A slot already exists for this pitch, date and start time');
    }
    throw err;
  }
  emitSlotUpdate(body.venueId, slot._id.toString(), 'available', body.date);
  res.status(201).json(new ApiResponse(201, { slot }));
});

export const createBulkSlots = asyncHandler(async (req: Request, res: Response) => {
  const body = bulkSchema.parse(req.body);

  await assertVenueAccess(req, body.venueId);

  const pitch = await Pitch.findOne({ _id: body.pitchId, venueId: body.venueId }).lean();
  if (!pitch) throw new NotFoundError('Pitch not found');

  const created = await generateSlotsBulk(body);
  res.status(201).json(new ApiResponse(201, { created }, `${created} slots generated`));
});

const updateSlotSchema = z
  .object({
    price: positiveTakaSchema.optional(),
    // Owners may only open/close a free slot. 'booked'/'reserved' are set by the booking flow only.
    status: z.enum(['available', 'inactive']).optional(),
  })
  .refine((v) => v.price !== undefined || v.status !== undefined, { message: 'price or status is required' });

/** Loads a slot and authorises the caller against the slot's venue. Unknown or foreign slots answer 404. */
async function loadAuthorisedSlot(req: Request, slotId: string) {
  if (!isValidObjectId(slotId)) throw new NotFoundError('Slot not found');
  const slot = await Slot.findById(slotId);
  if (!slot) throw new NotFoundError('Slot not found');
  try {
    await assertVenueAccess(req, slot.venueId.toString());
  } catch (err) {
    if (err instanceof NotFoundError) throw new NotFoundError('Slot not found');
    throw err;
  }
  return slot;
}

function assertSlotEditable(slot: { status: string }) {
  if (slot.status === 'booked' || slot.status === 'reserved') {
    throw new ConflictError('SLOT_IN_USE', 'This slot has a booking or active reservation and cannot be changed');
  }
}

export const updateSlot = asyncHandler(async (req: Request, res: Response) => {
  const body = updateSlotSchema.parse(req.body);

  const slot = await loadAuthorisedSlot(req, req.params.slotId);
  assertSlotEditable(slot);

  if (body.price !== undefined) slot.price = body.price;
  if (body.status !== undefined) slot.status = body.status;
  await slot.save();

  emitSlotUpdate(slot.venueId.toString(), slot._id.toString(), slot.status, slot.date);
  res.json(new ApiResponse(200, { slot }));
});

export const deleteSlot = asyncHandler(async (req: Request, res: Response) => {
  const slot = await loadAuthorisedSlot(req, req.params.slotId);
  assertSlotEditable(slot);

  await slot.deleteOne();
  emitSlotUpdate(slot.venueId.toString(), slot._id.toString(), 'deleted', slot.date);
  res.json(new ApiResponse(200, null, 'Slot deleted'));
});
