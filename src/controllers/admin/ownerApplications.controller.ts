import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { OwnerApplication } from '../../models/OwnerApplication.model';
import { User } from '../../models/User.model';
import { Venue } from '../../models/Venue.model';
import { sendNotification } from '../../services/notification.service';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError, NotFoundError, ConflictError } from '../../utils/ApiError';
import { searchRegex } from '../../utils/queryParams';

const NOTE_MIN = 3;
const NOTE_MAX = 500;

const reviewSchema = z.object({
  adminNote: z.string().trim().max(NOTE_MAX).optional(),
});

function requireNote(adminNote: string | undefined, what: string): string {
  if (!adminNote || adminNote.length < NOTE_MIN) {
    throw new ApiError(400, `adminNote is required when ${what} (at least ${NOTE_MIN} characters)`);
  }
  return adminNote;
}

// An approved application already created a venue and promoted the user, so it can no longer be rejected or sent
// back for changes (that would leave an owner with no approved application).
async function moveUnlessApproved(id: string, set: Record<string, unknown>) {
  const application = await OwnerApplication.findOneAndUpdate(
    { _id: id, status: { $ne: 'approved' } },
    { $set: set },
    { returnDocument: 'after' }
  );
  if (application) return application;
  if (!(await OwnerApplication.exists({ _id: id }))) throw new NotFoundError('Application not found');
  throw new ConflictError('ALREADY_APPROVED', 'Application already approved');
}

export const listOwnerApplications = asyncHandler(async (req: Request, res: Response) => {
  const { status, search, page = '1', limit = '20' } = req.query as Record<string, string>;

  const filter: Record<string, any> = {};
  if (status) filter.status = status;
  if (search) {
    filter.$or = [
      { ownerName: searchRegex(search) },
      { ownerPhone: searchRegex(search) },
      { groundName: searchRegex(search) },
    ];
  }

  const skip = (parseInt(page) - 1) * parseInt(limit);
  const [applications, total] = await Promise.all([
    OwnerApplication.find(filter).sort({ submittedAt: -1 }).skip(skip).limit(parseInt(limit)).lean(),
    OwnerApplication.countDocuments(filter),
  ]);

  res.json(new ApiResponse(200, { applications, total, page: parseInt(page), limit: parseInt(limit) }));
});

export const getOwnerApplication = asyncHandler(async (req: Request, res: Response) => {
  const application = await OwnerApplication.findById(req.params.applicationId).lean();
  if (!application) throw new NotFoundError('Application not found');
  res.json(new ApiResponse(200, { application }));
});

export const approveOwnerApplication = asyncHandler(async (req: Request, res: Response) => {
  const { adminNote } = reviewSchema.parse(req.body);
  const id = req.params.applicationId;

  // One transaction: claiming the application, creating its venue and promoting the user succeed or fail together,
  // and two admins approving at the same moment cannot both get through (only one claim matches status != approved).
  const session = await mongoose.startSession();
  let application: any = null;
  let createdVenue: any = null;
  try {
    await session.withTransaction(async () => {
      createdVenue = null;
      application = await OwnerApplication.findOneAndUpdate(
        { _id: id, status: { $ne: 'approved' } },
        { $set: { status: 'approved', adminNote, reviewedBy: req.user!._id, reviewedAt: new Date() } },
        { returnDocument: 'after', session }
      );
      if (!application) {
        const exists = await OwnerApplication.exists({ _id: id }).session(session);
        if (!exists) throw new NotFoundError('Application not found');
        throw new ConflictError('ALREADY_APPROVED', 'Application already approved');
      }

      if (!application.createdVenueId) {
        const [venue] = await Venue.create(
          [
            {
              ownerId: application.ownerId,
              name: application.groundName,
              description: '',
              address: application.address,
              addressDetails: application.addressDetails,
              city: application.addressDetails?.city || 'Unknown',
              location: application.location,
              dayRate: 0,
              nightRate: 0,
              amenities: [],
              status: 'pending',
              isApproved: false,
            },
          ],
          { session }
        );
        createdVenue = venue;
        application.createdVenueId = venue._id as any;
        await application.save({ session });
      }

      // Owner status is determined solely by role === 'owner'
      await User.findByIdAndUpdate(application.ownerId, { role: 'owner' }, { session });
    });
  } finally {
    await session.endSession();
  }

  sendNotification(
    application.ownerId,
    'owner_approved',
    'Owner Application Approved!',
    `Congratulations! Your owner application for "${application.groundName}" has been approved. Set your rates and photos to publish your ground.`,
    { refId: application._id.toString(), refType: 'venue' }
  ).catch(() => {});

  res.json(new ApiResponse(200, { application, venue: createdVenue }, 'Owner application approved'));
});

export const rejectOwnerApplication = asyncHandler(async (req: Request, res: Response) => {
  const parsed = reviewSchema.parse(req.body);
  const adminNote = requireNote(parsed.adminNote, 'rejecting an application');

  const application = await moveUnlessApproved(req.params.applicationId, {
    status: 'rejected',
    adminNote,
    reviewedBy: req.user!._id,
    reviewedAt: new Date(),
  });

  sendNotification(
    application.ownerId,
    'owner_approved',
    'Owner Application Rejected',
    `Your owner application for "${application.groundName}" was rejected. Reason: ${adminNote}`,
    { refId: application._id.toString(), refType: 'venue' }
  ).catch(() => {});

  res.json(new ApiResponse(200, { application }, 'Owner application rejected'));
});

export const requestOwnerApplicationModifications = asyncHandler(async (req: Request, res: Response) => {
  const parsed = reviewSchema.parse(req.body);
  const adminNote = requireNote(parsed.adminNote, 'requesting modifications');

  const application = await moveUnlessApproved(req.params.applicationId, {
    status: 'modifications_requested',
    adminNote,
    reviewedBy: req.user!._id,
    reviewedAt: new Date(),
  });

  sendNotification(
    application.ownerId,
    'owner_approved',
    'Modifications Requested',
    `Please update your owner application for "${application.groundName}": ${adminNote}`,
    { refId: application._id.toString(), refType: 'venue' }
  ).catch(() => {});

  res.json(new ApiResponse(200, { application }, 'Modifications requested'));
});
