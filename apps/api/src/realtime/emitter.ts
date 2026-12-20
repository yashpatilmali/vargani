// Sends realtime events to members. Works from the API process (through the Socket.IO server)
// and from the worker process (through Redis, using @socket.io/redis-emitter).
//
// Rooms (decided by the server, never by the client):
//   mandal:<id>:full    Owner and Treasurer, who may see full phone numbers
//   mandal:<id>:masked  everyone else in the mandal
//   user:<id>           one member's devices, for example "your QR was paid"

export const rooms = {
  mandalFull: (mandalId: string) => `mandal:${mandalId}:full`,
  mandalMasked: (mandalId: string) => `mandal:${mandalId}:masked`,
  user: (userId: string) => `user:${userId}`,
};

/** Anything with Socket.IO's `.to(room).emit(event, payload)`. */
interface RoomBroadcaster {
  to(room: string): { emit(event: string, ...args: unknown[]): unknown };
}

export interface RealtimeEmitter {
  /** Full payload to Owner/Treasurer, masked payload (no full phone numbers) to everyone else. */
  toMandal(mandalId: string, event: string, payload: { full: unknown; masked: unknown }): void;
  toUser(userId: string, event: string, payload: unknown): void;
}

export class SocketRealtimeEmitter implements RealtimeEmitter {
  constructor(private readonly target: RoomBroadcaster) {}

  toMandal(mandalId: string, event: string, payload: { full: unknown; masked: unknown }) {
    this.target.to(rooms.mandalFull(mandalId)).emit(event, payload.full);
    this.target.to(rooms.mandalMasked(mandalId)).emit(event, payload.masked);
  }

  toUser(userId: string, event: string, payload: unknown) {
    this.target.to(rooms.user(userId)).emit(event, payload);
  }
}

/** Used by scripts and tests: records events instead of sending them. */
export class RecordingRealtimeEmitter implements RealtimeEmitter {
  readonly events: Array<{ room: string; event: string; payload: unknown }> = [];

  toMandal(mandalId: string, event: string, payload: { full: unknown; masked: unknown }) {
    this.events.push({ room: rooms.mandalFull(mandalId), event, payload: payload.full });
    this.events.push({ room: rooms.mandalMasked(mandalId), event, payload: payload.masked });
  }

  toUser(userId: string, event: string, payload: unknown) {
    this.events.push({ room: rooms.user(userId), event, payload });
  }
}
