import React from 'react';
import './App.css';
import type { HostStatus } from './remote/displayHost';

// The address a phone opens to join this room (the QR code, in step 5, encodes the same thing).
export function joinUrl(code: string, origin: string = window.location.origin): string {
  return `${origin}/?join=${code}`;
}

// Compact panel for wizard step 3: the room code and whether a host has connected.
function HostLobby(props: {
  code: string | null; // null while the room is being opened
  status: HostStatus;
  error: string | null;
}) {
  const { code, status, error } = props;
  const message = error != null
    ? `Couldn't open the room: ${error}`
    : code == null
      ? 'Opening room…'
      : status === 'connected'
        ? '🎄 Host connected!'
        : status === 'disconnected'
          ? 'Host disconnected. Waiting for them to rejoin…'
          : '📱 Scan to host from your phone';
  return (
    <div className={'host-lobby host-lobby-' + (error != null ? 'error' : status)} aria-label="Host lobby">
      <div className="host-lobby-code" aria-label="Room code">{code ?? '····'}</div>
      <div className="host-lobby-status" role="status">{message}</div>
      {code != null && error == null && status !== 'connected' && (
        <div className="host-lobby-url">or open {joinUrl(code)}</div>
      )}
    </div>
  );
}

export default HostLobby;
