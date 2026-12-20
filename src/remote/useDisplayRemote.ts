import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { DisplayHost, HostStatus } from './displayHost';
import type { HostSnapshot, RemoteAction } from './protocol';
import { acquireTransport } from './transport';
import type { TransportFactory } from './transportFactory';

// What the TV's screens need from the host connection.
export interface DisplayRemote {
  code: string;
  hostStatus: HostStatus;
  // Set if the room couldn't be opened (e.g. no relay reachable).
  error: string | null;
  // These keep their identity for as long as the room is open.
  sendSnapshot: (snapshot: HostSnapshot) => void;
  onAction: (cb: (action: RemoteAction) => void) => () => void;
  onStartGame: (cb: () => void) => () => void;
  // Read live (not from render state), for callbacks that may run before a re-render.
  isConnected: () => boolean;
  getToken: () => string | null;
}

const noopSubscribe = () => () => {};
const waiting = (): HostStatus => 'waiting';

// Opens the room for `code` while the caller is mounted. Returns null when there is no
// room to open (no code, or host mode isn't available).
// `initialToken` is a previously accepted host (Resume Game); it is only read when the
// code first appears.
export function useDisplayRemote(
  code: string | undefined,
  createTransport: TransportFactory | null | undefined,
  initialToken?: string | null
): DisplayRemote | null {
  const host = useMemo(
    () => (code && createTransport ? new DisplayHost({ token: initialToken }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [code, createTransport]
  );
  const [error, setError] = useState<string | null>(null);

  const hostStatus = useSyncExternalStore(
    host ? host.subscribeStatus : noopSubscribe,
    host ? host.getStatus : waiting
  );

  useEffect(() => {
    if (!host || !code || !createTransport) return;
    setError(null);
    let cancelled = false;
    let stop: (() => void) | undefined;
    let release: (() => void) | undefined;
    acquireTransport(code, createTransport).then(
      handle => {
        if (cancelled) {
          handle.release();
          return;
        }
        release = handle.release;
        stop = host.attach(handle.transport);
      },
      err => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    );
    return () => {
      cancelled = true;
      stop?.();
      release?.();
    };
  }, [host, code, createTransport]);

  return useMemo(
    () =>
      host && code
        ? {
            code,
            hostStatus,
            error,
            sendSnapshot: host.sendSnapshot,
            onAction: host.onAction,
            onStartGame: host.onStartGame,
            isConnected: host.isConnected,
            getToken: host.getToken
          }
        : null,
    [host, code, hostStatus, error]
  );
}
