import { Request, Response } from 'express';
import { Friendship, friendshipPairKey } from '../../models/Friendship.model';
import { User } from '../../models/User.model';
import { ApiError, ConflictError, NotFoundError } from '../../utils/ApiError';
import { sendNotification } from '../../services/notification.service';
import { Types } from 'mongoose';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiResponse } from '../../utils/ApiResponse';

/** What other players may see of someone: never an email, phone or storage id. The photo lives at avatar.url. */
const FACE = 'name avatar city';
const faceOf = (u: { _id: unknown; name?: string; avatar?: { url?: string } | null; city?: string }) => ({
  _id: u._id,
  name: u.name,
  profilePhoto: u.avatar?.url || undefined,
  city: u.city,
});

export const listFriends = asyncHandler(async (req: Request, res: Response) => {
  const friendships = await Friendship.find({
    participants: req.user!._id,
    status: 'accepted',
  }).lean();

  // friend id -> the friendship row, so the app can remove a friend (DELETE needs the friendship id)
  const friendshipOf = new Map<string, string>();
  for (const f of friendships) {
    const [a, b] = f.participants as unknown as Types.ObjectId[];
    friendshipOf.set(String(String(a) === String(req.user!._id) ? b : a), String(f._id));
  }

  const users = await User.find({ _id: { $in: [...friendshipOf.keys()] }, status: 'active' })
    .select(`${FACE} lastSeen totalBookings`)
    .lean();
  const friends = users.map((u) => ({ ...faceOf(u), lastSeen: u.lastSeen, totalBookings: u.totalBookings, friendshipId: friendshipOf.get(String(u._id)) }));

  res.json(new ApiResponse(200, { friends }));
});

const isObjectIdString = (v: unknown): v is string => typeof v === 'string' && Types.ObjectId.isValid(v) && String(new Types.ObjectId(v)) === v;

/** Referral codes look like PITCH-ABCD-EF. Normalised before use so " pitch-abcd-ef " finds the same person. */
const REFERRAL_CODE = /^PITCH-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{2}$/;

/**
 * The relationship row for two people. Rows written before pairKey existed have none; they are still found (by their
 * participants) so nothing depends on running migrate:friendships first. Saving such a row fills its pairKey in.
 */
const pairFilter = (a: Types.ObjectId | string, b: Types.ObjectId | string) => ({
  $or: [
    { pairKey: friendshipPairKey(a, b) },
    { pairKey: { $exists: false }, participants: { $all: [a, b] } },
  ],
});

type Relationship = 'none' | 'friends' | 'request_sent' | 'request_received';

/**
 * Find a player by their referral code so you can send them a friend request. Returns only what a stranger may see
 * (name, photo, city), never an email, phone or id-adjacent detail. People who blocked you, people you blocked,
 * and inactive accounts look exactly like a code that does not exist.
 */
export const lookupByReferralCode = asyncHandler(async (req: Request, res: Response) => {
  const raw = typeof req.query.code === 'string' ? req.query.code.trim().toUpperCase() : '';
  if (!REFERRAL_CODE.test(raw)) throw new ApiError(400, 'Enter a valid referral code, like PITCH-AB3D-7K');

  const target = await User.findOne({ referralCode: raw, role: 'player', status: 'active' }).select(FACE).lean();
  if (!target) throw new NotFoundError('No player found with that code');
  if (String(target._id) === String(req.user!._id)) throw new ApiError(400, 'That is your own code');

  const friendship = await Friendship.findOne(pairFilter(req.user!._id, target._id)).lean();
  if (friendship?.status === 'blocked') throw new NotFoundError('No player found with that code');

  let relationship: Relationship = 'none';
  if (friendship?.status === 'accepted') relationship = 'friends';
  else if (friendship?.status === 'pending') relationship = String(friendship.requestedBy) === String(req.user!._id) ? 'request_sent' : 'request_received';

  res.json(new ApiResponse(200, { user: faceOf(target), relationship, friendshipId: friendship?._id }));
});

export const sendFriendRequest = asyncHandler(async (req: Request, res: Response) => {
  const targetId = req.params.userId;
  if (!isObjectIdString(targetId)) throw new NotFoundError('User not found');
  if (targetId === req.user!._id.toString()) throw new ApiError(400, 'Cannot add yourself');

  const target = await User.findOne({ _id: targetId, role: 'player', status: 'active' }).select('_id').lean();
  if (!target) throw new NotFoundError('User not found');

  const ids = [req.user!._id, new Types.ObjectId(targetId)].sort((a, b) =>
    a.toString().localeCompare(b.toString())
  );

  const exists = await Friendship.findOne(pairFilter(ids[0], ids[1]));
  // a block, from either side, must look like "no such user" so nobody can tell they have been blocked
  if (exists?.status === 'blocked') throw new NotFoundError('User not found');
  if (exists) throw new ConflictError('ALREADY_EXISTS', 'Friend request already exists');

  const friendship = await Friendship.create({
    participants: ids,
    requestedBy: req.user!._id,
    status: 'pending',
  });

  const requester = await User.findById(req.user!._id).select('name').lean();
  sendNotification(
    new Types.ObjectId(targetId),
    'friend_request',
    'New Friend Request',
    `${requester?.name || 'A player'} sent you a friend request.`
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
  // never a blocked row: otherwise the person who was blocked could delete the block
  const result = await Friendship.findOneAndDelete({
    _id: req.params.friendshipId,
    participants: req.user!._id,
    status: { $in: ['pending', 'accepted'] },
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
      const other = await User.findById(otherId).select(FACE).lean();
      return {
        friendshipId: f._id,
        direction: f.requestedBy.toString() === req.user!._id.toString() ? 'sent' : 'received',
        user: other ? faceOf(other) : null,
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
  let friendship = await Friendship.findOne(pairFilter(ids[0], ids[1]));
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
