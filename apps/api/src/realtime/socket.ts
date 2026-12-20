// Socket.IO for live dashboards. Connections must carry a member access token, and the server
// alone decides which mandal rooms a socket may join (after checking membership).
import type { Server as HttpServer } from 'node:http';
import { createAdapter } from '@socket.io/redis-adapter';
import { Types } from 'mongoose';
import { Server } from 'socket.io';
import { can, objectIdSchema } from '@vargani/shared';
import type { Deps } from '../deps';
import { getLogger } from '../lib/logger';
import { verifyAccessToken } from '../modules/auth/tokens';
import { membershipsRepo } from '../repositories/memberships.repo';
import { rooms } from './emitter';

type Ack = (response: { ok: boolean; error?: string }) => void;

export function attachSocketServer(httpServer: HttpServer, deps: Deps): Server {
  const io = new Server(httpServer, {
    path: '/socket.io',
    cors: { origin: deps.config.corsOrigins, credentials: true },
  });

  if (deps.redis) {
    io.adapter(createAdapter(deps.redis.duplicate(), deps.redis.duplicate()));
  }

  io.use(async (socket, next) => {
    try {
      const token = (socket.handshake.auth as { token?: string } | undefined)?.token;
      if (!token) throw new Error('missing token');
      const claims = await verifyAccessToken('member', token);
      socket.data.userId = claims.sub;
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId as string;
    void socket.join(rooms.user(userId));

    socket.on('mandal:join', async (payload: { mandalId?: string }, ack?: Ack) => {
      const reply: Ack = typeof ack === 'function' ? ack : () => undefined;
      const parsed = objectIdSchema.safeParse(payload?.mandalId);
      if (!parsed.success) return reply({ ok: false, error: 'FORBIDDEN' });
      try {
        const membership = await membershipsRepo.findActive(new Types.ObjectId(parsed.data), userId);
        if (!membership) return reply({ ok: false, error: 'FORBIDDEN' });
        const room = can(membership.role, 'phone.full') ? rooms.mandalFull(parsed.data) : rooms.mandalMasked(parsed.data);
        await socket.join(room);
        reply({ ok: true });
      } catch (error) {
        getLogger().error({ err: error }, 'mandal:join failed');
        reply({ ok: false, error: 'INTERNAL' });
      }
    });

    socket.on('mandal:leave', async (payload: { mandalId?: string }) => {
      if (!payload?.mandalId) return;
      await socket.leave(rooms.mandalFull(payload.mandalId));
      await socket.leave(rooms.mandalMasked(payload.mandalId));
    });
  });

  return io;
}
