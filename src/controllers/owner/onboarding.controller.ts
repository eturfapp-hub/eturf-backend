import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { OwnerApplication } from '../../models/OwnerApplication.model';
import { User } from '../../models/User.model';
import { ConflictError } from '../../middleware/errorHandler';

const identitySchema = z.object({
  nidName: z.string().min(2),
  nidNumber: z.string().min(10),
});

const groundSchema = z.object({
  groundName: z.string().min(2),
  turfType: z.string().min(2),
  dimensions: z.string().min(2),
  address: z.string().min(5),
  landmarks: z.string().optional(),
});

export async function submitIdentity(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = identitySchema.parse(req.body);
    const urls: string[] = (req as any).cloudinaryUrls ?? [];
    if (urls.length < 2) {
      res.status(400).json({ error: 'Front and back NID photos required' });
      return;
    }

    const user = await User.findById(req.user!._id).lean();
    const existing = await OwnerApplication.findOne({
      ownerId: req.user!._id,
      status: { $in: ['pending', 'approved'] },
    }).lean();
    if (existing?.status === 'approved') {
      throw new ConflictError('ALREADY_APPROVED', 'Identity already verified');
    }

    await OwnerApplication.findOneAndUpdate(
      { ownerId: req.user!._id },
      {
        ownerId: req.user!._id,
        ownerName: user?.name ?? '',
        ownerPhone: user?.phone ?? '',
        nidName: body.nidName,
        nidNumber: body.nidNumber,
        nidFrontPhoto: urls[0],
        nidBackPhoto: urls[1],
        status: 'pending',
        submittedAt: new Date(),
      },
      { upsert: true, new: true }
    );

    res.status(201).json({ success: true, message: 'Identity submitted for review' });
  } catch (err) {
    next(err);
  }
}

export async function submitGround(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = groundSchema.parse(req.body);

    const application = await OwnerApplication.findOneAndUpdate(
      { ownerId: req.user!._id },
      { ...body, submittedAt: new Date() },
      { new: true }
    );

    if (!application) {
      res.status(400).json({ error: 'Submit identity verification first' });
      return;
    }

    res.json({ success: true, message: 'Ground details submitted for admin approval', application });
  } catch (err) {
    next(err);
  }
}
