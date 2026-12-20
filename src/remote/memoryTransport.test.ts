import { createMemoryRoom, createMemoryTransportPair } from './memoryTransport';
import { Msg } from './protocol';

const hello: Msg = { v: 1, type: 'hello', hostToken: 'tok' };
const welcome: Msg = { v: 1, type: 'welcome' };

describe('pair', () => {
  test('both sides see each other join, even when listening only after joining', async () => {
    const { room, a, b } = createMemoryTransportPair();
    const aSees = vi.fn();
    const bSees = vi.fn();
    a.onPeerJoin(aSees);
    b.onPeerJoin(bSees);
    await room.flush();
    expect(aSees).toHaveBeenCalledWith('b');
    expect(bSees).toHaveBeenCalledWith('a');
  });

  test('delivers messages both ways and says who they are from', async () => {
    const { room, a, b } = createMemoryTransportPair();
    const atA = vi.fn();
    const atB = vi.fn();
    a.onMessage(atA);
    b.onMessage(atB);
    b.send(hello);
    a.send(welcome, 'b');
    await room.flush();
    expect(atA).toHaveBeenCalledExactlyOnceWith(hello, 'b');
    expect(atB).toHaveBeenCalledExactlyOnceWith(welcome, 'a');
  });

  test('delivery is asynchronous', async () => {
    const { room, a, b } = createMemoryTransportPair();
    const atB = vi.fn();
    b.onMessage(atB);
    a.send(welcome);
    expect(atB).not.toHaveBeenCalled();
    await room.flush();
    expect(atB).toHaveBeenCalledTimes(1);
  });

  test('messages are copies: mutating the sent object afterwards changes nothing', async () => {
    const { room, a, b } = createMemoryTransportPair();
    const received: Msg[] = [];
    b.onMessage(m => received.push(m));
    const msg = { v: 1 as const, type: 'hello' as const, hostToken: 'before' };
    a.send(msg);
    msg.hostToken = 'after';
    await room.flush();
    expect(received).toEqual([{ v: 1, type: 'hello', hostToken: 'before' }]);
  });

  test('a send to a peer that is not there goes nowhere', async () => {
    const { room, a, b } = createMemoryTransportPair();
    const atB = vi.fn();
    b.onMessage(atB);
    a.send(welcome, 'nobody');
    await room.flush();
    expect(atB).not.toHaveBeenCalled();
  });

  test('invalid wire data is dropped', async () => {
    const { room, a, b } = createMemoryTransportPair();
    const atB = vi.fn();
    b.onMessage(atB);
    a.sendRaw('{nope');
    a.sendRaw(JSON.stringify({ v: 1, type: 'explode' }));
    a.sendRaw(JSON.stringify({ v: 1, type: 'hello' }));
    a.sendRaw(JSON.stringify(welcome));
    await room.flush();
    expect(atB).toHaveBeenCalledExactlyOnceWith(welcome, 'a');
  });

  test('unsubscribing stops delivery', async () => {
    const { room, a, b } = createMemoryTransportPair();
    const atB = vi.fn();
    const off = b.onMessage(atB);
    a.send(welcome);
    await room.flush();
    off();
    a.send(welcome);
    await room.flush();
    expect(atB).toHaveBeenCalledTimes(1);
  });
});

describe('leaving', () => {
  test('the other side is told, and the leaver gets and sends nothing more', async () => {
    const { room, a, b } = createMemoryTransportPair();
    const aLeft = vi.fn();
    const atB = vi.fn();
    a.onPeerLeave(aLeft);
    b.onMessage(atB);
    await room.flush();

    await b.leave();
    await room.flush();
    expect(aLeft).toHaveBeenCalledExactlyOnceWith('b');

    a.send(welcome);
    b.send(hello); // a no-op after leaving
    await room.flush();
    expect(atB).not.toHaveBeenCalled();
  });

  test('leave is idempotent', async () => {
    const { room, a, b } = createMemoryTransportPair();
    const aLeft = vi.fn();
    a.onPeerLeave(aLeft);
    await b.leave();
    await b.leave();
    await room.flush();
    expect(aLeft).toHaveBeenCalledTimes(1);
  });

  test('a message already in flight to a peer that then leaves is not delivered', async () => {
    const { room, a, b } = createMemoryTransportPair();
    const atB = vi.fn();
    b.onMessage(atB);
    a.send(welcome);
    await b.leave();
    await room.flush();
    expect(atB).not.toHaveBeenCalled();
  });

  test('the same peer id can come back after leaving, and sees the others again', async () => {
    const { room, a, b } = createMemoryTransportPair();
    await b.leave();
    await room.flush();
    const b2 = room.join('b');
    const aSees = vi.fn();
    const b2Sees = vi.fn();
    a.onPeerJoin(aSees);
    b2.onPeerJoin(b2Sees);
    await room.flush();
    expect(aSees).toHaveBeenCalledWith('b');
    expect(b2Sees).toHaveBeenCalledWith('a');
  });
});

describe('room', () => {
  test('broadcast reaches every other peer but not the sender', async () => {
    const room = createMemoryRoom();
    const [a, b, c] = [room.join(), room.join(), room.join()];
    const got = { a: vi.fn(), b: vi.fn(), c: vi.fn() };
    a.onMessage(got.a);
    b.onMessage(got.b);
    c.onMessage(got.c);
    a.send(welcome);
    await room.flush();
    expect(got.a).not.toHaveBeenCalled();
    expect(got.b).toHaveBeenCalledTimes(1);
    expect(got.c).toHaveBeenCalledTimes(1);
  });

  test('a targeted send reaches only that peer', async () => {
    const room = createMemoryRoom();
    const [a, b, c] = [room.join(), room.join(), room.join()];
    const atB = vi.fn();
    const atC = vi.fn();
    b.onMessage(atB);
    c.onMessage(atC);
    a.send(welcome, b.peerId);
    await room.flush();
    expect(atB).toHaveBeenCalledTimes(1);
    expect(atC).not.toHaveBeenCalled();
  });

  test('peers get unique ids, and a duplicate id is refused', () => {
    const room = createMemoryRoom();
    const a = room.join();
    const b = room.join();
    expect(a.peerId).not.toBe(b.peerId);
    expect(() => room.join(a.peerId)).toThrow(/already in the room/);
  });

  test('a peer beyond maxPeers is isolated, like Trystero maxUsers', async () => {
    const { room, a, b } = createMemoryTransportPair();
    const c = room.join('c');
    const seen = { a: vi.fn(), b: vi.fn(), c: vi.fn() };
    a.onPeerJoin(seen.a);
    a.onMessage(seen.a);
    b.onMessage(seen.b);
    c.onPeerJoin(seen.c);
    c.onMessage(seen.c);
    c.send(hello);
    a.send(welcome);
    await room.flush();
    expect(seen.c).not.toHaveBeenCalled(); // sees no peers, hears nothing
    expect(seen.b).toHaveBeenCalledTimes(1); // only the real peer got a's message
    expect(seen.a).not.toHaveBeenCalledWith(hello, 'c'); // and a never hears c
    await c.leave();
    await room.flush();
  });

  test('a handler that throws is reported, and does not stop other handlers or later events', async () => {
    const errors: unknown[] = [];
    const room = createMemoryRoom({ maxPeers: 2, onHandlerError: e => errors.push(e) });
    const a = room.join('a');
    const b = room.join('b');
    const good = vi.fn();
    b.onMessage(() => { throw new Error('boom'); });
    b.onMessage(good);
    a.send(welcome);
    a.send(hello);
    await room.flush();
    expect(errors.map(e => (e as Error).message)).toEqual(['boom', 'boom']);
    expect(good).toHaveBeenCalledTimes(2);
  });
});
