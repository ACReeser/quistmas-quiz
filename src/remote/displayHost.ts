import type { HostSnapshot, RemoteAction } from './protocol';
import type { PeerId, Transport } from './transport';

// The TV's side of a room. No React in here, so it can be tested against the memory
// transport. It owns:
//  - the single-host lock: the first token to say hello is the host; anyone else with a
//    different token is rejected, while the host can come back (refresh, screen lock) by
//    saying hello again with the same token;
//  - routing: only the host peer's actions and startGame are passed on, everyone else's
//    are ignored;
//  - the latest snapshot, which only ever goes to the host peer, and which is re-sent
//    whenever a host (re)connects.

export type HostStatus = 'waiting' | 'connected' | 'disconnected';

export class DisplayHost {
  private token: string | null;
  private hostPeer: PeerId | null = null;
  private status: HostStatus = 'waiting';
  private latest: HostSnapshot | null = null;
  private transport: Transport | null = null;
  private readonly statusCbs = new Set<() => void>();
  private readonly actionCbs = new Set<(action: RemoteAction) => void>();
  private readonly startCbs = new Set<() => void>();

  // `token` is a previously accepted host token (Resume Game), so the same phone can
  // rejoin and nobody else can take over.
  constructor(options: { token?: string | null } = {}) {
    this.token = options.token ?? null;
  }

  // Arrow properties so they keep a stable identity and can be handed to React as-is.
  readonly getStatus = (): HostStatus => this.status;
  readonly getToken = (): string | null => this.token;
  readonly isConnected = (): boolean => this.status === 'connected';

  readonly subscribeStatus = (cb: () => void): (() => void) => {
    this.statusCbs.add(cb);
    return () => { this.statusCbs.delete(cb); };
  };
  readonly onAction = (cb: (action: RemoteAction) => void): (() => void) => {
    this.actionCbs.add(cb);
    return () => { this.actionCbs.delete(cb); };
  };
  readonly onStartGame = (cb: () => void): (() => void) => {
    this.startCbs.add(cb);
    return () => { this.startCbs.delete(cb); };
  };

  // Remembers the snapshot and sends it to the host, if there is one right now.
  readonly sendSnapshot = (snapshot: HostSnapshot): void => {
    this.latest = snapshot;
    this.pushSnapshot();
  };

  // Starts listening on a transport. Returns a function that stops.
  attach(transport: Transport): () => void {
    if (this.transport !== transport) {
      // A different connection than before: whoever was the host is no longer on it.
      this.transport = transport;
      if (this.hostPeer !== null) {
        this.hostPeer = null;
        this.setStatus('disconnected');
      }
    }
    const offMessage = transport.onMessage((msg, from) => {
      switch (msg.type) {
        case 'hello':
          this.handleHello(msg.hostToken, from);
          break;
        case 'action':
          if (from === this.hostPeer) [...this.actionCbs].forEach(cb => cb(msg.action));
          break;
        case 'startGame':
          if (from === this.hostPeer) [...this.startCbs].forEach(cb => cb());
          break;
        default:
          break; // welcome / rejected / snapshot are things the TV sends, not receives
      }
    });
    const offLeave = transport.onPeerLeave(peer => {
      // A stale leave from a connection the host already replaced doesn't count.
      if (peer === this.hostPeer) {
        this.hostPeer = null;
        this.setStatus('disconnected');
      }
    });
    return () => {
      offMessage();
      offLeave();
    };
  }

  private handleHello(hostToken: string, from: PeerId) {
    const transport = this.transport;
    if (!transport) return;
    if (this.token === null) {
      this.token = hostToken; // first phone in becomes the host
    } else if (this.token !== hostToken) {
      transport.send({ v: 1, type: 'rejected', reason: 'host-taken' }, from);
      return;
    }
    this.hostPeer = from; // a newer connection with the same token replaces the older one
    this.setStatus('connected');
    transport.send({ v: 1, type: 'welcome' }, from);
    this.pushSnapshot();
  }

  private pushSnapshot() {
    if (this.transport && this.hostPeer !== null && this.latest) {
      this.transport.send({ v: 1, type: 'snapshot', snapshot: this.latest }, this.hostPeer);
    }
  }

  private setStatus(status: HostStatus) {
    if (this.status === status) return;
    this.status = status;
    [...this.statusCbs].forEach(cb => cb());
  }
}
