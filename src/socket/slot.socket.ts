import { Server } from 'socket.io';

let io: Server;

export function initSocket(socketServer: Server): void {
  io = socketServer;
  io.on('connection', (socket) => {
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

export function getIO(): Server {
  return io;
}
