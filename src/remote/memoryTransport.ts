import { decodeMessage, encodeMessage, Msg } from './protocol';
import type { PeerId, Transport } from './transport';

// An in-memory stand-in for the network, so the TV and phone logic can be tested
// together without WebRTC. It behaves like the real thing where it matters:
//  - messages are serialized to JSON and validated on the way, like the wire;
//  - delivery and join/leave events are asynchronous (microtasks), so callbacks can be
//    registered right after joining and still see the peers that were already there;
//  - peers beyond `maxPeers` end up isolated, as with Trystero's maxUsers.

export interface MemoryTransport extends Transport {
  readonly peerId: PeerId;
  // Test hook: put arbitrary text on the "wire" (it's dropped on receipt if invalid).
  sendRaw(text: string, peerId?: PeerId): void;
}

export interface MemoryRoom {
  join(peerId?: PeerId): MemoryTransport;
  // Resolves once every queued delivery and event has been handled.
  flush(): Promise<void>;
}

interface Peer {
  id: PeerId;
  active: boolean;
  connected: boolean; // false for a peer that didn't fit in the room
  messageCbs: Set<(msg: Msg, from: PeerId) => void>;
  joinCbs: Set<(peer: PeerId) => void>;
  leaveCbs: Set<(peer: PeerId) => void>;
}

export interface MemoryRoomOptions {
  maxPeers?: number;
  // What to do when a handler throws. By default the error is rethrown asynchronously so
  // it surfaces as an uncaught error (and fails a test) instead of being swallowed.
  onHandlerError?: (err: unknown) => void;
}

export function createMemoryRoom(options: MemoryRoomOptions = {}): MemoryRoom {
  const maxPeers = options.maxPeers ?? Infinity;
  const onHandlerError = options.onHandlerError ?? ((err: unknown) => { queueMicrotask(() => { throw err; }); });

  // One throwing handler must not stop the others from hearing the event.
  function callAll<A extends unknown[]>(cbs: Set<(...args: A) => void>, ...args: A) {
    for (const cb of [...cbs]) {
      try {
        cb(...args);
      } catch (err) {
        onHandlerError(err);
      }
    }
  }
  const peers = new Map<PeerId, Peer>();
  let nextId = 1;

  const queue: (() => void)[] = [];
  let scheduled = false;
  function enqueue(fn: () => void) {
    queue.push(fn);
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(drain);
  }
  function drain() {
    while (queue.length > 0) {
      const fn = queue.shift()!;
      fn();
    }
    scheduled = false;
  }

  const connectedOthers = (self: Peer) =>
    [...peers.values()].filter(p => p !== self && p.active && p.connected);

  function join(requestedId?: PeerId): MemoryTransport {
    const id = requestedId ?? `peer-${nextId++}`;
    if (peers.has(id)) throw new Error(`Peer id "${id}" is already in the room`);
    const peer: Peer = {
      id,
      active: true,
      connected: [...peers.values()].filter(p => p.active && p.connected).length < maxPeers,
      messageCbs: new Set(),
      joinCbs: new Set(),
      leaveCbs: new Set()
    };
    const existing = connectedOthers(peer);
    peers.set(id, peer);

    if (peer.connected) {
      for (const other of existing) {
        enqueue(() => { if (other.active) callAll(other.joinCbs, id); });
        enqueue(() => { if (peer.active) callAll(peer.joinCbs, other.id); });
      }
    }

    function deliver(text: string, peerId?: PeerId) {
      if (!peer.active || !peer.connected) return;
      const targets = peerId === undefined ? connectedOthers(peer) : connectedOthers(peer).filter(p => p.id === peerId);
      for (const target of targets) {
        enqueue(() => {
          if (!target.active) return;
          const msg = decodeMessage(text);
          if (msg === null) return; // invalid on the wire: dropped, like the real transport
          callAll(target.messageCbs, msg, id);
        });
      }
    }

    return {
      peerId: id,
      send: (msg, peerId) => deliver(encodeMessage(msg), peerId),
      sendRaw: deliver,
      onMessage(cb) {
        peer.messageCbs.add(cb);
        return () => { peer.messageCbs.delete(cb); };
      },
      onPeerJoin(cb) {
        peer.joinCbs.add(cb);
        return () => { peer.joinCbs.delete(cb); };
      },
      onPeerLeave(cb) {
        peer.leaveCbs.add(cb);
        return () => { peer.leaveCbs.delete(cb); };
      },
      async leave() {
        if (!peer.active) return;
        const others = connectedOthers(peer);
        peer.active = false;
        peers.delete(id);
        peer.messageCbs.clear();
        peer.joinCbs.clear();
        peer.leaveCbs.clear();
        if (!peer.connected) return;
        for (const other of others) {
          enqueue(() => { if (other.active) callAll(other.leaveCbs, id); });
        }
      }
    };
  }

  async function flush() {
    while (scheduled || queue.length > 0) await Promise.resolve();
  }

  return { join, flush };
}

// Two peers in their own private room, the common case for a TV and a phone.
export function createMemoryTransportPair(): { room: MemoryRoom; a: MemoryTransport; b: MemoryTransport } {
  const room = createMemoryRoom({ maxPeers: 2 });
  return { room, a: room.join('a'), b: room.join('b') };
}
