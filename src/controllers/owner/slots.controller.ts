import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { Slot } from '../../models/Slot.model';
import { Pitch } from '../../models/Pitch.model';
import { Venue } from '../../models/Venue.model';
import { generateSlotsBulk } from '../../services/slot.service';
import { emitSlotUpdate } from '../../socket/slot.socket';
import { NotFoundError } from '../../middleware/errorHandler';
import { Types } from 'mongoose';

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

export async function listOwnerSlots(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { venueId, date } = req.query as { venueId?: string; date?: string };
    if (!venueId || !date) { res.status(400).json({ error: 'venueId and date required' }); return; }

    const venue = await Venue.findOne({ _id: venueId, ownerId: req.user!._id }).lean();
    if (!venue) throw new NotFoundError('Venue not found');

    const slots = await Slot.find({ venueId, date })
      .populate('bookingId', 'bookingRef playerId status')
      .sort({ startTime: 1 })
      .lean();

    res.json({ slots });
  } catch (err) {
    next(err);
  }
}

export async function createSlot(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = createSlotSchema.parse(req.body);

    const pitch = await Pitch.findById(body.pitchId).lean();
    if (!pitch) throw new NotFoundError('Pitch not found');

    const startH = parseInt(body.startTime.split(':')[0], 10);
    const config = await (await import('../../models/PlatformConfig.model')).PlatformConfig.findOne().lean();
    const isNightRate = startH >= (config?.nightRateStartHour ?? 18);

    const slot = await Slot.create({ ...body, isNightRate, status: 'available' });
    emitSlotUpdate(body.venueId, slot._id.toString(), 'available', body.date);
    res.status(201).json({ slot });
  } catch (err) {
    next(err);
  }
}

export async function createBulkSlots(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = bulkSchema.parse(req.body);

    const venue = await Venue.findOne({ _id: body.venueId, ownerId: req.user!._id }).lean();
    if (!venue) throw new NotFoundError('Venue not found');

    const created = await generateSlotsBulk(body);
    res.status(201).json({ created, message: `${created} slots generated` });
  } catch (err) {
    next(err);
  }
}

export async function updateSlot(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { price, status } = req.body as { price?: number; status?: string };
    const update: Record<string, any> = {};
    if (price !== undefined) update.price = price;
    if (status !== undefined) update.status = status;

    const slot = await Slot.findByIdAndUpdate(req.params.slotId, update, { new: true });
    if (!slot) throw new NotFoundError('Slot not found');

    emitSlotUpdate(slot.venueId.toString(), slot._id.toString(), slot.status, slot.date);
    res.json({ slot });
  } catch (err) {
    next(err);
  }
}

export async function deleteSlot(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const slot = await Slot.findByIdAndDelete(req.params.slotId);
    if (!slot) throw new NotFoundError('Slot not found');
    emitSlotUpdate(slot.venueId.toString(), slot._id.toString(), 'deleted', slot.date);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}
