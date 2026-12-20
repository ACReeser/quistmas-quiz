import type { Mock } from 'vitest';
import { encodeMessage, Msg } from './protocol';
import { createTrysteroTransport, JoinRoomFn, TRYSTERO_APP_ID, TrysteroRoomLike } from './trysteroTransport';

// A scripted stand-in for a Trystero room, so the adapter's behaviour can be checked
// without WebRTC or relays.
function fakeRoom() {
  const handlers = {
    message: new Set<(data: string, ctx: { peerId: string }) => unknown>(),
    join: new Set<(ctx: { peerId: string }) => unknown>(),
    leave: new Set<(ctx: { peerId: string }) => unknown>(),
    error: new Set<(e: { code: string; message: string }) => unknown>()
  };
  const send: Mock<(data: string, options?: { target?: string }) => Promise<void>> = vi.fn(() => Promise.resolve());
  const onPeerJoin: Mock<TrysteroRoomLike['onPeerJoin']> = vi.fn((h: (ctx: { peerId: string }) => unknown) => { handlers.join.add(h); return () => { handlers.join.delete(h); }; });
  const room: TrysteroRoomLike = {
    makeAction: (): ReturnType<TrysteroRoomLike['makeAction']> => ({
      send,
      onMessage: h => { handlers.message.add(h); return () => { handlers.message.delete(h); }; }
    }),
    onPeerJoin,
    onPeerLeave: h => { handlers.leave.add(h); return () => handlers.leave.delete(h); },
    onError: h => { handlers.error.add(h); return () => handlers.error.delete(h); },
    leave: vi.fn(() => Promise.resolve())
  };
  const join: Mock<JoinRoomFn> = vi.fn(() => room);
  return { room, join, handlers, send, onPeerJoin };
}

const hello: Msg = { v: 1, type: 'hello', hostToken: 'tok' };

describe('createTrysteroTransport', () => {
  test('joins a private room named by the code', () => {
    const { join } = fakeRoom();
    createTrysteroTransport('BCDF', join);
    expect(join).toHaveBeenCalledTimes(1);
    const [config, roomId] = join.mock.calls[0];
    expect(roomId).toBe('BCDF');
    expect(config.appId).toBe(TRYSTERO_APP_ID);
    expect(config.password).toBe('qq-BCDF');
    expect(config.maxUsers).toBeGreaterThanOrEqual(3); // TV + host + a phone that must be told "taken"
  });

  test('sends encoded text, to everyone or to one peer', () => {
    const { join, send } = fakeRoom();
    const t = createTrysteroTransport('BCDF', join);
    t.send(hello);
    t.send(hello, 'peer-9');
    expect(send).toHaveBeenNthCalledWith(1, encodeMessage(hello), undefined);
    expect(send).toHaveBeenNthCalledWith(2, encodeMessage(hello), { target: 'peer-9' });
  });

  test('a failed send (the peer just left) does not throw or reject unhandled', async () => {
    const { join, send } = fakeRoom();
    send.mockRejectedValueOnce(new Error('peer gone'));
    const t = createTrysteroTransport('BCDF', join);
    expect(() => t.send(hello, 'peer-9')).not.toThrow();
    await Promise.resolve();
  });

  test('delivers only valid messages, with the sender', () => {
    const { join, handlers } = fakeRoom();
    const t = createTrysteroTransport('BCDF', join);
    const got: [Msg, string][] = [];
    t.onMessage((m, from) => got.push([m, from]));
    const deliver = (data: unknown) => handlers.message.forEach(h => h(data as string, { peerId: 'p1' }));
    deliver(encodeMessage(hello));
    deliver('not json');
    deliver(JSON.stringify({ v: 2, type: 'hello', hostToken: 'x' }));
    deliver(JSON.stringify({ v: 1, type: 'action', action: { type: 'nope' } }));
    deliver(42);
    deliver(new Uint8Array([1, 2, 3]));
    expect(got).toEqual([[hello, 'p1']]);
  });

  test('a throwing listener does not break delivery to the others', () => {
    const { join, handlers } = fakeRoom();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const t = createTrysteroTransport('BCDF', join);
    const ok = vi.fn();
    t.onMessage(() => { throw new Error('boom'); });
    t.onMessage(ok);
    handlers.message.forEach(h => h(encodeMessage(hello), { peerId: 'p1' }));
    expect(ok).toHaveBeenCalledTimes(1);
    errors.mockRestore();
  });

  test('reports peers joining and leaving, replaying ones already there', () => {
    const { join, handlers, onPeerJoin } = fakeRoom();
    const t = createTrysteroTransport('BCDF', join);
    const joined: string[] = [];
    const left: string[] = [];
    t.onPeerJoin(p => joined.push(p));
    t.onPeerLeave(p => left.push(p));
    expect(onPeerJoin.mock.calls[0][1]).toEqual({ replay: true });
    handlers.join.forEach(h => h({ peerId: 'a' }));
    handlers.leave.forEach(h => h({ peerId: 'a' }));
    expect(joined).toEqual(['a']);
    expect(left).toEqual(['a']);
  });

  test('unsubscribe stops delivery', () => {
    const { join, handlers } = fakeRoom();
    const t = createTrysteroTransport('BCDF', join);
    const cb = vi.fn();
    const off = t.onMessage(cb);
    off();
    handlers.message.forEach(h => h(encodeMessage(hello), { peerId: 'p1' }));
    expect(cb).not.toHaveBeenCalled();
  });

  test('relay errors are logged, not thrown', () => {
    const { join, handlers } = fakeRoom();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    createTrysteroTransport('BCDF', join);
    expect(() => handlers.error.forEach(h => h({ code: 'relay-failed', message: 'down' }))).not.toThrow();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  test('leave leaves the room', async () => {
    const { join, room } = fakeRoom();
    const t = createTrysteroTransport('BCDF', join);
    await t.leave();
    expect(room.leave).toHaveBeenCalledTimes(1);
  });
});
