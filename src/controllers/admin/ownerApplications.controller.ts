import { Request, Response } from 'express';
import { z } from 'zod';
import { OwnerApplication } from '../../models/OwnerApplication.model';
import { User } from '../../models/User.model';
import { Venue } from '../../models/Venue.model';
import { sendNotification } from '../../services/notification.service';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';
import { ApiError, NotFoundError, ConflictError } from '../../utils/ApiError';
import { searchRegex } from '../../utils/queryParams';

const reviewSchema = z.object({
  adminNote: z.string().optional(),
});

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

  const application = await OwnerApplication.findById(req.params.applicationId);
  if (!application) throw new NotFoundError('Application not found');
  if (application.status === 'approved') {
    throw new ConflictError('ALREADY_APPROVED', 'Application already approved');
  }

  application.status = 'approved';
  application.adminNote = adminNote;
  application.reviewedBy = req.user!._id;
  application.reviewedAt = new Date();

  let createdVenue = null;
  if (!application.createdVenueId) {
    createdVenue = await Venue.create({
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
    });
    application.createdVenueId = createdVenue._id as any;
  }
  await application.save();

  // Updated: removed hasOwnerAccount — owner status is determined solely by role === 'owner'
  await User.findByIdAndUpdate(application.ownerId, { role: 'owner' });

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
  const { adminNote } = reviewSchema.parse(req.body);
  if (!adminNote) throw new ApiError(400, 'adminNote is required when rejecting an application');

  const application = await OwnerApplication.findByIdAndUpdate(
    req.params.applicationId,
    { status: 'rejected', adminNote, reviewedBy: req.user!._id, reviewedAt: new Date() },
    { returnDocument: 'after' }
  );
  if (!application) throw new NotFoundError('Application not found');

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
  const { adminNote } = reviewSchema.parse(req.body);
  if (!adminNote) throw new ApiError(400, 'adminNote is required when requesting modifications');

  const application = await OwnerApplication.findByIdAndUpdate(
    req.params.applicationId,
    { status: 'modifications_requested', adminNote, reviewedBy: req.user!._id, reviewedAt: new Date() },
    { returnDocument: 'after' }
  );
  if (!application) throw new NotFoundError('Application not found');

  sendNotification(
    application.ownerId,
    'owner_approved',
    'Modifications Requested',
    `Please update your owner application for "${application.groundName}": ${adminNote}`,
    { refId: application._id.toString(), refType: 'venue' }
  ).catch(() => {});

  res.json(new ApiResponse(200, { application }, 'Modifications requested'));
});
