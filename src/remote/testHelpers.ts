import { createMemoryRoom, MemoryRoom, MemoryTransport } from './memoryTransport';
import type { HostSnapshot, Msg, RemoteAction } from './protocol';
import type { TransportFactory } from './transportFactory';

// Test-only: a scripted stand-in for the host's phone.
export class FakePhone {
  readonly received: Msg[] = [];

  constructor(readonly transport: MemoryTransport) {
    transport.onMessage(msg => { this.received.push(msg); });
  }

  hello(token = 'phone-token') {
    this.transport.send({ v: 1, type: 'hello', hostToken: token });
  }
  act(action: RemoteAction) {
    this.transport.send({ v: 1, type: 'action', action });
  }
  startGame() {
    this.transport.send({ v: 1, type: 'startGame' });
  }
  leave() {
    return this.transport.leave();
  }

  of<T extends Msg['type']>(type: T): Extract<Msg, { type: T }>[] {
    return this.received.filter((m): m is Extract<Msg, { type: T }> => m.type === type);
  }
  get snapshots(): HostSnapshot[] {
    return this.of('snapshot').map(m => m.snapshot);
  }
  get lastSnapshot(): HostSnapshot | undefined {
    return this.snapshots[this.snapshots.length - 1];
  }
}

// Test-only: stands in for the internet. The TV's factory and any number of phones
// meet in one in-memory room per room code.
export function createFakeNetwork(maxPeers = 3) {
  const rooms = new Map<string, MemoryRoom>();
  const room = (code: string) => {
    let r = rooms.get(code);
    if (!r) {
      r = createMemoryRoom({ maxPeers });
      rooms.set(code, r);
    }
    return r;
  };
  const createTransport: TransportFactory = code => room(code).join('tv');
  return {
    createTransport,
    phone: (code: string, id?: string) => new FakePhone(room(code).join(id)),
    flush: async () => { await Promise.all([...rooms.values()].map(r => r.flush())); }
  };
}
