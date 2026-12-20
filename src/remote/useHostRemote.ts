import { useCallback, useEffect, useRef, useState } from 'react';
import type { HostSnapshot, PhoneMsg, RemoteAction } from './protocol';
import { getOrCreateHostToken } from './roomCode';
import { acquireTransport, PeerId, RELEASE_GRACE_MS } from './transport';
import type { TransportFactory } from './transportFactory';

// The phone's side of a room: joins, says hello with this phone's host token, and keeps
// the latest snapshot the TV sent.
//
//  connecting: joining the room, or the TV went away and we're waiting for it to return
//  connected:  the TV said welcome (a snapshot follows right behind it)
//  rejected:   another phone already holds the host seat
//  error:      the room couldn't be opened at all
export type HostConnection = 'connecting' | 'connected' | 'rejected' | 'error';

export interface HostRemote {
  connection: HostConnection;
  error: string | null;
  // The newest snapshot. Kept while reconnecting so the screen doesn't blank out.
  snapshot: HostSnapshot | null;
  sendAction: (action: RemoteAction) => void;
  startGame: () => void;
  // Leave the room and join it again from scratch.
  reconnect: () => void;
}

// Phones freeze or kill WebRTC connections in the background without any warning, so a
// page that was hidden this long rejoins when it comes back.
export const REJOIN_AFTER_HIDDEN_MS = 3000;

interface Session {
  send(msg: PhoneMsg): void;
  stop(): void;
}

export function useHostRemote(code: string | null, createTransport: TransportFactory | null | undefined): HostRemote {
  const [connection, setConnection] = useState<HostConnection>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<HostSnapshot | null>(null);
  const [attempt, setAttempt] = useState(0);
  const session = useRef<Session | null>(null);
  const connectionRef = useRef(connection);
  connectionRef.current = connection;

  useEffect(() => {
    if (!code || !createTransport) return;
    setConnection('connecting');
    setError(null);

    let dead = false;
    let teardown: (() => void) | undefined;
    const me: Session = {
      send: () => {},
      stop() {
        dead = true;
        teardown?.();
        teardown = undefined;
        if (session.current === me) session.current = null;
      }
    };

    acquireTransport(code, createTransport).then(
      handle => {
        if (dead) {
          handle.release();
          return;
        }
        const transport = handle.transport;
        const hostToken = getOrCreateHostToken(code);
        let tv: PeerId | null = null; // whoever welcomed us

        const hello = () => transport.send({ v: 1, type: 'hello', hostToken });
        const offs = [
          transport.onMessage((msg, from) => {
            switch (msg.type) {
              case 'welcome':
                tv = from;
                setConnection('connected');
                break;
              case 'rejected':
                setConnection('rejected');
                break;
              case 'snapshot':
                if (tv !== null && from !== tv) break;
                tv = from;
                setSnapshot(msg.snapshot);
                setConnection('connected');
                break;
              default:
                break; // hello / action / startGame are things the phone sends
            }
          }),
          // The TV (re)appears: introduce ourselves. This is also how we recover after
          // the TV refreshes, since it forgets which peer was the host.
          transport.onPeerJoin(() => hello()),
          transport.onPeerLeave(peer => {
            if (peer === tv) {
              tv = null;
              setConnection(c => (c === 'connected' ? 'connecting' : c));
            }
          })
        ];

        me.send = msg => transport.send(msg, tv ?? undefined);
        teardown = () => {
          offs.forEach(off => off());
          handle.release();
        };
        session.current = me;
        hello();
      },
      err => {
        if (dead) return;
        setError(err instanceof Error ? err.message : String(err));
        setConnection('error');
      }
    );

    return () => me.stop();
  }, [code, createTransport, attempt]);

  const reconnect = useCallback(() => {
    // Let go of the room first and give it a moment to actually be left (it is released
    // on a timer, and re-acquiring before that would just reuse the old connection).
    session.current?.stop();
    setTimeout(() => setAttempt(a => a + 1), RELEASE_GRACE_MS + 1);
  }, []);

  // Coming back to the page after a while away: rejoin.
  useEffect(() => {
    if (!code || !createTransport) return;
    let hiddenAt: number | null = null;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
      hiddenAt = null;
      if (away >= REJOIN_AFTER_HIDDEN_MS && connectionRef.current !== 'rejected') reconnect();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [code, createTransport, reconnect]);

  const sendAction = useCallback((action: RemoteAction) => {
    session.current?.send({ v: 1, type: 'action', action });
  }, []);
  const startGame = useCallback(() => {
    session.current?.send({ v: 1, type: 'startGame' });
  }, []);

  return { connection, error, snapshot, sendAction, startGame, reconnect };
}
