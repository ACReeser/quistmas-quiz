import type { Transport } from './transport';

// How the app opens a room. Kept apart from the hooks so tests can use the memory
// transport and the real WebRTC one (step 5) can be loaded lazily.
export type TransportFactory = (code: string) => Transport | Promise<Transport>;

let registered: TransportFactory | null = null;

// null means host mode isn't available, and the UI doesn't offer it.
export function getTransportFactory(): TransportFactory | null {
  return registered;
}

export function setTransportFactory(factory: TransportFactory | null): void {
  registered = factory;
}
