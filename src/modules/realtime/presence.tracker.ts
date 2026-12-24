import type { PresenceUser } from './realtime.types';

export class PresenceTracker {
  private readonly rooms = new Map<string, Map<string, PresenceUser>>();
  private readonly socketTrips = new Map<string, Set<string>>();

  join(tripId: string, socketId: string, user: PresenceUser): PresenceUser[] {
    let room = this.rooms.get(tripId);
    if (!room) {
      room = new Map();
      this.rooms.set(tripId, room);
    }
    room.set(socketId, user);

    let trips = this.socketTrips.get(socketId);
    if (!trips) {
      trips = new Set();
      this.socketTrips.set(socketId, trips);
    }
    trips.add(tripId);

    return this.usersIn(tripId);
  }

  leave(tripId: string, socketId: string): PresenceUser[] {
    const room = this.rooms.get(tripId);
    if (room) {
      room.delete(socketId);
      if (room.size === 0) {
        this.rooms.delete(tripId);
      }
    }

    const trips = this.socketTrips.get(socketId);
    if (trips) {
      trips.delete(tripId);
      if (trips.size === 0) {
        this.socketTrips.delete(socketId);
      }
    }

    return this.usersIn(tripId);
  }

  disconnect(
    socketId: string,
  ): Array<{ tripId: string; users: PresenceUser[] }> {
    const trips = this.socketTrips.get(socketId);
    if (!trips) {
      return [];
    }

    const affected: Array<{ tripId: string; users: PresenceUser[] }> = [];
    for (const tripId of [...trips]) {
      const users = this.leave(tripId, socketId);
      affected.push({ tripId, users });
    }
    return affected;
  }

  usersIn(tripId: string): PresenceUser[] {
    const room = this.rooms.get(tripId);
    if (!room) {
      return [];
    }

    const unique = new Map<string, PresenceUser>();
    for (const user of room.values()) {
      if (!unique.has(user.userId)) {
        unique.set(user.userId, user);
      }
    }
    return [...unique.values()].sort((a, b) => a.name.localeCompare(b.name));
  }
}
