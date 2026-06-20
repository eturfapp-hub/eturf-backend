import { Request, Response, NextFunction } from 'express';
import { Friendship } from '../../models/Friendship.model';
import { User } from '../../models/User.model';
import { ConflictError, NotFoundError } from '../../middleware/errorHandler';
import { sendNotification } from '../../services/notification.service';
import { Types } from 'mongoose';

export async function listFriends(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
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

    res.json({ friends });
  } catch (err) {
    next(err);
  }
}

export async function sendFriendRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const targetId = req.params.userId;
    if (targetId === req.user!._id.toString()) {
      res.status(400).json({ error: 'Cannot add yourself' });
      return;
    }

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

    res.status(201).json({ friendship });
  } catch (err) {
    next(err);
  }
}

export async function acceptFriendRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const friendship = await Friendship.findOne({
      _id: req.params.friendshipId,
      participants: req.user!._id,
      status: 'pending',
    });
    if (!friendship) throw new NotFoundError('Friend request not found');
    if (friendship.requestedBy.toString() === req.user!._id.toString()) {
      res.status(400).json({ error: 'Cannot accept your own request' });
      return;
    }

    friendship.status = 'accepted';
    await friendship.save();
    res.json({ friendship });
  } catch (err) {
    next(err);
  }
}

export async function removeFriend(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await Friendship.findOneAndDelete({
      _id: req.params.friendshipId,
      participants: req.user!._id,
    });
    if (!result) throw new NotFoundError('Friendship not found');
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}
