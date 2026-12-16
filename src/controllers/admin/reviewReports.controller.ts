import { Request, Response } from 'express';
import { z } from 'zod';
import { Types } from 'mongoose';
import { Review } from '../../models/Review.model';
import { ReviewReport } from '../../models/ReviewReport.model';
import { NotFoundError, ConflictError } from '../../utils/ApiError';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { deleteCloudinaryImage } from '../../utils/cloudinary';
import { publicIdFromUrl } from '../../utils/cloudinaryUrl';
import { sendNotification } from '../../services/notification.service';
import { logger } from '../../utils/logger';

const isId = (v: unknown): v is string => typeof v === 'string' && Types.ObjectId.isValid(v) && String(new Types.ObjectId(v)) === v;

/** The moderation queue: reported review photos, oldest first, with enough context to decide. */
export const listReviewReports = asyncHandler(async (req: Request, res: Response) => {
  const asked = typeof req.query.status === 'string' ? req.query.status : 'open';
  const status: 'open' | 'actioned' | 'dismissed' = asked === 'actioned' || asked === 'dismissed' ? asked : 'open';
  const filter = { status };
  const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? '20'), 10) || 20));

  const [reports, total] = await Promise.all([
    ReviewReport.find(filter)
      .sort(status === 'open' ? { createdAt: 1 } : { handledAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('reviewId', 'playerName comment highlightPhotos venueId')
      .populate('reporterId', 'name role')
      .lean(),
    ReviewReport.countDocuments(filter),
  ]);

  res.json(new ApiResponse(200, { reports, total, page, limit }));
});

const resolveSchema = z.object({ action: z.enum(['remove_photo', 'dismiss']) });

/**
 * remove_photo: takes the photo off the review (and out of our image storage) and closes every open report about
 * that same photo. dismiss: closes just this report and leaves the photo up.
 */
export const resolveReviewReport = asyncHandler(async (req: Request, res: Response) => {
  const { action } = resolveSchema.parse(req.body);
  if (!isId(req.params.reportId)) throw new NotFoundError('Report not found');

  const report = await ReviewReport.findById(req.params.reportId);
  if (!report) throw new NotFoundError('Report not found');
  if (report.status !== 'open') throw new ConflictError('ALREADY_HANDLED', 'This report has already been handled');

  const handled = { handledBy: req.user!._id, handledAt: new Date() };

  if (action === 'dismiss') {
    report.set({ status: 'dismissed', ...handled });
    await report.save();
    res.json(new ApiResponse(200, { report }, 'Report dismissed'));
    return;
  }

  const pulled = await Review.findOneAndUpdate(
    { _id: report.reviewId, highlightPhotos: report.photoUrl },
    { $pull: { highlightPhotos: report.photoUrl } },
    { returnDocument: 'after' }
  ).select('playerId').lean();

  await ReviewReport.updateMany(
    { reviewId: report.reviewId, photoUrl: report.photoUrl, status: 'open' },
    { $set: { status: 'actioned', ...handled } }
  );

  // Best effort, after the database is already right: free the stored image and tell the author.
  const publicId = publicIdFromUrl(report.photoUrl);
  if (publicId) deleteCloudinaryImage(publicId).catch((err) => logger.error('review photo delete failed', { err, publicId }));
  if (pulled) {
    sendNotification(
      pulled.playerId as Types.ObjectId,
      'broadcast',
      'A photo on your review was removed',
      'A photo you added to your review was removed because it broke our community rules.'
    ).catch(() => {});
  }

  const updated = await ReviewReport.findById(report._id).lean();
  res.json(new ApiResponse(200, { report: updated, photoWasStillOnReview: !!pulled }, 'Photo removed'));
});
