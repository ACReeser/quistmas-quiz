import type { TransportFactory } from './transportFactory';

// Trystero encrypts its signaling with the Web Crypto API, which browsers only provide on
// secure pages (https, or localhost). On a plain http://<LAN-IP> page it is missing and
// nothing would ever connect, so say so up front instead of hanging.
export function secureContextProblem(): string | null {
  const available = typeof crypto !== 'undefined' && crypto.subtle != null;
  return available
    ? null
    : 'Host mode needs a secure page. Open this site over https (localhost also works).';
}

// The factory the app registers at startup. Trystero and its WebRTC code are only
// downloaded when a room is actually opened, so single-screen play never pays for them.
export const lazyTrysteroFactory: TransportFactory = async code => {
  const problem = secureContextProblem();
  if (problem) throw new Error(problem);
  const { createTrysteroTransport } = await import('./trysteroTransport');
  return createTrysteroTransport(code);
};
