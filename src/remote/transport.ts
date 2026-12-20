import type { Msg } from './protocol';

// A thin seam between the app and whatever carries the messages (Trystero/WebRTC in the
// browser, an in-memory room in tests). Implementations deliver only messages that passed
// `decodeMessage`, so everything above this line can trust the shape of what it gets.

export type PeerId = string;

export interface Transport {
  // Send to one peer, or to every peer when peerId is omitted.
  send(msg: Msg, peerId?: PeerId): void;
  // Each subscription returns its unsubscribe function.
  onMessage(cb: (msg: Msg, peerId: PeerId) => void): () => void;
  onPeerJoin(cb: (peerId: PeerId) => void): () => void;
  onPeerLeave(cb: (peerId: PeerId) => void): () => void;
  leave(): Promise<void>;
}

// ---- One transport per room code, shared and ref counted ----
//
// React StrictMode mounts, unmounts and remounts effects, and Trystero throws if the same
// room is joined twice. So hooks don't create transports directly: they `acquire` one for a
// code and `release` it on cleanup. The room is only left once nobody holds it, and a short
// grace period lets the StrictMode remount grab it back instead of leaving and rejoining.

export const RELEASE_GRACE_MS = 0;

export interface TransportHandle {
  transport: Transport;
  // Idempotent. The room is left after the last handle is released.
  release(): void;
}

interface RoomEntry {
  ready: Promise<Transport>;
  refs: number;
  leaveTimer?: ReturnType<typeof setTimeout>;
  leaving?: Promise<void>;
}

const rooms = new Map<string, RoomEntry>();

export async function acquireTransport(
  code: string,
  factory: (code: string) => Transport | Promise<Transport>
): Promise<TransportHandle> {
  // A room that is mid-leave has to finish leaving before it can be joined again.
  let entry = rooms.get(code);
  while (entry?.leaving) {
    await entry.leaving;
    entry = rooms.get(code);
  }

  if (!entry) {
    const created: RoomEntry = {
      ready: Promise.resolve().then(() => factory(code)),
      refs: 0
    };
    rooms.set(code, created);
    created.ready.catch(() => {
      if (rooms.get(code) === created) rooms.delete(code);
    });
    entry = created;
  }

  const held = entry;
  held.refs++;
  if (held.leaveTimer !== undefined) {
    clearTimeout(held.leaveTimer);
    held.leaveTimer = undefined;
  }

  let transport: Transport;
  try {
    transport = await held.ready;
  } catch (err) {
    held.refs--;
    throw err;
  }

  let released = false;
  return {
    transport,
    release() {
      if (released) return;
      released = true;
      held.refs--;
      if (held.refs > 0) return;
      held.leaveTimer = setTimeout(() => {
        held.leaveTimer = undefined;
        if (held.refs > 0) return;
        held.leaving = held.ready
          .then(t => t.leave(), () => undefined)
          .finally(() => {
            if (rooms.get(code) === held) rooms.delete(code);
          });
      }, RELEASE_GRACE_MS);
    }
  };
}

// For tests: how many rooms are currently held open (including ones about to be left).
export function openRoomCount(): number {
  return rooms.size;
}
