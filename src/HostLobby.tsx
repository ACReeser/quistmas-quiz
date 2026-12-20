import React, { useEffect, useState } from 'react';
import './App.css';
import type { HostStatus } from './remote/displayHost';

const isLoopback = (hostname: string) =>
  hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1';

// The address a phone should use to reach this page. Normally the page's own address. But a
// TV page opened as localhost can't be reached that way from a phone, so in development the
// dev server supplies the machine's LAN address (see vite.config.ts) and that is used instead.
export function joinOrigin(
  location: { hostname: string; origin: string } = window.location,
  devLanOrigin: string | undefined = window.__DEV_LAN_ORIGIN__
): string {
  return devLanOrigin && isLoopback(location.hostname) ? devLanOrigin : location.origin;
}

// The address a phone opens to join this room (the QR code encodes the same thing).
export function joinUrl(code: string, origin: string = joinOrigin()): string {
  return `${origin}/?join=${code}`;
}

// Draws the QR code as an SVG image. The qrcode library is loaded on demand, so it only
// costs anything when a lobby is actually shown.
function useQrImage(text: string | null): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    setSrc(null);
    if (text == null) return;
    let cancelled = false;
    import('qrcode')
      .then(mod => {
        const qr = 'default' in mod ? mod.default : mod;
        return qr.toString(text, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' });
      })
      .then(svg => {
        if (!cancelled) setSrc('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
      })
      .catch(() => {
        // No QR is fine: the code and the address are still on screen.
      });
    return () => { cancelled = true; };
  }, [text]);
  return src;
}

// Compact panel for wizard step 3: the room code, a QR code to scan, and whether a host has connected.
function HostLobby(props: {
  code: string | null; // null while the room is being opened
  status: HostStatus;
  error: string | null;
}) {
  const { code, status, error } = props;
  const showJoin = code != null && error == null && status !== 'connected';
  const qr = useQrImage(showJoin ? joinUrl(code) : null);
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
      {showJoin && qr && <img className="host-lobby-qr" src={qr} alt={`QR code to join room ${code}`} />}
      <div className="host-lobby-code" aria-label="Room code">{code ?? '····'}</div>
      <div className="host-lobby-status" role="status">{message}</div>
      {showJoin && (
        <div className="host-lobby-url">or open {joinUrl(code)}</div>
      )}
    </div>
  );
}

export default HostLobby;
