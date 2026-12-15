import { Request, Response } from 'express';
import { Friendship } from '../../models/Friendship.model';
import { User } from '../../models/User.model';
import { ApiError, ConflictError, NotFoundError } from '../../utils/ApiError';
import { sendNotification } from '../../services/notification.service';
import { Types } from 'mongoose';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';

export const listFriends = asyncHandler(async (req: Request, res: Response) => {
  const friendships = await Friendship.find({
    participants: req.user!._id,
    status: 'accepted',
  }).lean();

  const friendIds = friendships.map((f) => {
    const [a, b] = f.participants as unknown as Types.ObjectId[];
    return a.toString() === req.user!._id.toString() ? b : a;
  });

  const friends = await User.find({ _id: { $in: friendIds } })
    .select('name profilePhoto city lastSeen totalBookings')
    .lean();

  res.json(new ApiResponse(200, { friends }));
});

export const sendFriendRequest = asyncHandler(async (req: Request, res: Response) => {
  const targetId = req.params.userId;
  if (targetId === req.user!._id.toString()) throw new ApiError(400, 'Cannot add yourself');

  const target = await User.findById(targetId).lean();
  if (!target) throw new NotFoundError('User not found');

  const ids = [req.user!._id, new Types.ObjectId(targetId)].sort((a, b) =>
    a.toString().localeCompare(b.toString())
  );

  const exists = await Friendship.findOne({ participants: { $all: ids } });
  if (exists) throw new ConflictError('ALREADY_EXISTS', 'Friend request already exists');

  const friendship = await Friendship.create({
    participants: ids,
    requestedBy: req.user!._id,
    status: 'pending',
  });

  sendNotification(
    new Types.ObjectId(targetId),
    'friend_request',
    'New Friend Request',
    `Someone sent you a friend request.`,
    { refId: req.user!._id.toString(), refType: 'booking' }
  ).catch(() => {});

  res.status(201).json(new ApiResponse(201, { friendship }));
});

export const acceptFriendRequest = asyncHandler(async (req: Request, res: Response) => {
  const friendship = await Friendship.findOne({
    _id: req.params.friendshipId,
    participants: req.user!._id,
    status: 'pending',
  });
  if (!friendship) throw new NotFoundError('Friend request not found');
  if (friendship.requestedBy.toString() === req.user!._id.toString()) {
    throw new ApiError(400, 'Cannot accept your own request');
  }

  friendship.status = 'accepted';
  await friendship.save();
  res.json(new ApiResponse(200, { friendship }));
});

export const removeFriend = asyncHandler(async (req: Request, res: Response) => {
  const result = await Friendship.findOneAndDelete({
    _id: req.params.friendshipId,
    participants: req.user!._id,
  });
  if (!result) throw new NotFoundError('Friendship not found');
  res.json(new ApiResponse(200, null, 'Friendship removed'));
});

export const listPendingRequests = asyncHandler(async (req: Request, res: Response) => {
  const friendships = await Friendship.find({
    participants: req.user!._id,
    status: 'pending',
  }).lean();

  const enriched = await Promise.all(
    friendships.map(async (f) => {
      const [a, b] = f.participants as unknown as Types.ObjectId[];
      const otherId = a.toString() === req.user!._id.toString() ? b : a;
      const other = await User.findById(otherId).select('name profilePhoto city').lean();
      return {
        friendshipId: f._id,
        direction: f.requestedBy.toString() === req.user!._id.toString() ? 'sent' : 'received',
        user: other,
      };
    })
  );

  res.json(new ApiResponse(200, { requests: enriched }));
});

export const declineFriendRequest = asyncHandler(async (req: Request, res: Response) => {
  const result = await Friendship.findOneAndDelete({
    _id: req.params.friendshipId,
    participants: req.user!._id,
    status: 'pending',
  });
  if (!result) throw new NotFoundError('Friend request not found');
  res.json(new ApiResponse(200, null, 'Friend request declined'));
});

export const blockUser = asyncHandler(async (req: Request, res: Response) => {
  const targetId = req.params.userId;
  if (!Types.ObjectId.isValid(targetId) || String(new Types.ObjectId(targetId)) !== targetId) throw new NotFoundError('User not found');
  if (targetId === req.user!._id.toString()) throw new ApiError(400, 'Cannot block yourself');
  if (!(await User.exists({ _id: targetId }))) throw new NotFoundError('User not found');

  const ids = [req.user!._id, new Types.ObjectId(targetId)].sort((a, b) =>
    a.toString().localeCompare(b.toString())
  );

  // Look the relationship up first: an upsert on a `$all` filter cannot also set `participants` (MongoDB rejects the
  // conflicting path), which made every block attempt fail with a 500.
  let friendship = await Friendship.findOne({ participants: { $all: ids } });
  if (!friendship) {
    friendship = await Friendship.create({ participants: ids, requestedBy: req.user!._id, status: 'blocked', blockedBy: req.user!._id });
  } else if (friendship.status !== 'blocked') {
    friendship.status = 'blocked';
    friendship.blockedBy = req.user!._id;
    await friendship.save();
  } // already blocked (by either side): nothing to change, and one side's block is never overwritten by the other

  res.json(new ApiResponse(200, { friendship }, 'User blocked'));
});

export const unblockUser = asyncHandler(async (req: Request, res: Response) => {
  const friendship = await Friendship.findOne({
    _id: req.params.friendshipId,
    participants: req.user!._id,
    status: 'blocked',
    blockedBy: req.user!._id,
  });
  if (!friendship) throw new NotFoundError('Blocked relationship not found');
  await Friendship.deleteOne({ _id: friendship._id });
  res.json(new ApiResponse(200, null, 'User unblocked'));
});
