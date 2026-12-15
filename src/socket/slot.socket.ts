import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { User } from '../models/User.model';

export interface NotificationPayload {
  notifId: string;
  type: string;
  title: string;
  body: string;
  isRead: boolean;
  refId?: string;
  refType?: 'booking' | 'match' | 'venue';
  createdAt: Date | string;
}

let io: Server;

export function initSocket(socketServer: Server): void {
  io = socketServer;

  // Authenticate socket if a JWT token is provided; guests can still join public venue rooms.
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    if (!token) {
      return next();
    }

    try {
      const decoded = jwt.verify(token, env.JWT_SECRET) as { userId?: string; amr?: string[]; purpose?: string };
      if (decoded?.userId && !decoded.purpose) {
        const user = await User.findById(decoded.userId).select('_id status role').lean();
        // Admin sessions must have passed the second factor, same as the HTTP API.
        const adminWithout2fa = user?.role === 'admin' && !decoded.amr?.includes('totp');
        if (user && user.status === 'active' && !adminWithout2fa) {
          socket.data.userId = user._id.toString();
        }
      }
    } catch {
      // Invalid/expired token: allow connection as unauthenticated guest for venue slots
    }
    next();
  });

  io.on('connection', (socket) => {
    if (socket.data.userId) {
      socket.join(`user:${socket.data.userId}`);
    }

    socket.on('join:venue', (venueId: string) => {
      socket.join(`venue:${venueId}`);
    });
    socket.on('leave:venue', (venueId: string) => {
      socket.leave(`venue:${venueId}`);
    });
  });
}

export function emitSlotUpdate(
  venueId: string,
  slotId: string,
  status: string,
  date: string
): void {
  if (io) {
    io.to(`venue:${venueId}`).emit('slot:update', { slotId, status, date });
  }
}

export function emitNotification(userId: string, notification: NotificationPayload): void {
  if (io) {
    io.to(`user:${userId}`).emit('notification:new', notification);
  }
}

export function getIO(): Server {
  return io;
}
