import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { Booking } from '../../models/Booking.model';
import { createBooking, confirmPayment, cancelBooking } from '../../services/booking.service';

const createSchema = z.object({
  slotId: z.string(),
  paymentMethod: z.enum(['bkash', 'nagad', 'card', 'cash']),
});

const paySchema = z.object({
  paymentRef: z.string().optional(),
});

export async function listMyBookings(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { status, page = '1', limit = '20' } = req.query as Record<string, string>;

    const filter: Record<string, any> = { playerId: req.user!._id };

    if (status === 'upcoming') {
      filter.status = { $in: ['pending_payment', 'confirmed'] };
    } else if (status === 'past') {
      filter.status = { $in: ['completed', 'cancelled'] };
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [bookings, total] = await Promise.all([
      Booking.find(filter).sort({ createdAt: -1 }).skip(skip).limit(parseInt(limit)).lean(),
      Booking.countDocuments(filter),
    ]);

    res.json({ bookings, total, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    next(err);
  }
}

export async function getBooking(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const booking = await Booking.findOne({
      _id: req.params.bookingId,
      playerId: req.user!._id,
    }).lean();
    if (!booking) { res.status(404).json({ error: 'Booking not found' }); return; }
    res.json({ booking });
  } catch (err) {
    next(err);
  }
}

export async function makeBooking(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = createSchema.parse(req.body);
    const booking = await createBooking({ playerId: req.user!._id, ...body });
    res.status(201).json({ booking });
  } catch (err) {
    next(err);
  }
}

export async function payBooking(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { paymentRef } = paySchema.parse(req.body);
    const booking = await confirmPayment(req.params.bookingId, req.user!._id, paymentRef);
    res.json({ booking });
  } catch (err) {
    next(err);
  }
}

export async function cancelMyBooking(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { reason } = req.body as { reason?: string };
    const booking = await cancelBooking(req.params.bookingId, req.user!._id, reason);
    res.json({ booking });
  } catch (err) {
    next(err);
  }
}
