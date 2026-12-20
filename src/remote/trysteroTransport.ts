import { joinRoom } from 'trystero';
import { decodeMessage, encodeMessage } from './protocol';
import type { Transport } from './transport';

// The real network: WebRTC data channels between the TV and the host's phone, found
// through Trystero's default signaling (public Nostr relays, so no server of our own).
// Only loaded when a room is opened (see lazyTransport.ts).

export const TRYSTERO_APP_ID = 'quistmas.alexreeser.dev';

// The room is private to people who know the code: it's the encryption password for
// signaling, so outsiders can't even see who is in the room.
// The cap counts people, not tabs (a phone's two tabs are one user), and includes the TV.
// It is 3 rather than 2 so that a second phone can still connect long enough to be told
// "someone else is hosting" (see DisplayHost) instead of just hanging; it gets nothing else.
const MAX_USERS = 3;

// The slice of a Trystero room this file uses, so tests can stand in for it.
export interface TrysteroRoomLike {
  makeAction(namespace: string): {
    send(data: string, options?: { target?: string }): Promise<void>;
    onMessage(handler: (data: string, context: { peerId: string }) => unknown): () => void;
  };
  onPeerJoin(handler: (context: { peerId: string }) => unknown, options?: { replay?: boolean }): () => void;
  onPeerLeave(handler: (context: { peerId: string }) => unknown): () => void;
  onError(handler: (error: { code: string; message: string }) => unknown): () => void;
  leave(): Promise<void>;
}

export type JoinRoomFn = (config: { appId: string; password: string; maxUsers: number }, roomId: string) => TrysteroRoomLike;

// Compile-time only: our config must be something the real joinRoom accepts (the cast
// below would otherwise hide a mismatch after a Trystero upgrade).
export const _configIsAccepted: Parameters<typeof joinRoom>[0] = {} as Parameters<JoinRoomFn>[0];

export function createTrysteroTransport(code: string, join: JoinRoomFn = joinRoom as unknown as JoinRoomFn): Transport {
  const room = join({ appId: TRYSTERO_APP_ID, password: 'qq-' + code, maxUsers: MAX_USERS }, code);
  const channel = room.makeAction('qq');

  // A throwing listener must not break Trystero's own event handling.
  const guard = <A extends unknown[]>(cb: (...args: A) => void) => (...args: A) => {
    try {
      cb(...args);
    } catch (err) {
      console.error(err);
    }
  };

  room.onError(error => {
    // Not fatal on its own (other relays may work): the connect timeout in the UI covers
    // the case where nothing ever gets through.
    console.warn(`[host mode] ${error.code}: ${error.message}`);
  });

  return {
    send(msg, peerId) {
      channel.send(encodeMessage(msg), peerId === undefined ? undefined : { target: peerId }).catch(() => {
        // The peer left between deciding to send and sending: same as a message lost on the wire.
      });
    },
    onMessage(cb) {
      return channel.onMessage(guard((data, { peerId }) => {
        const msg = decodeMessage(data);
        if (msg !== null) cb(msg, peerId); // anything that isn't a valid message is dropped
      }));
    },
    // replay: peers who connected before this listener was added still get announced.
    onPeerJoin(cb) {
      return room.onPeerJoin(guard(({ peerId }) => cb(peerId)), { replay: true });
    },
    onPeerLeave(cb) {
      return room.onPeerLeave(guard(({ peerId }) => cb(peerId)));
    },
    leave() {
      return room.leave();
    }
  };
}
