import { createMemoryRoom, MemoryTransport } from './memoryTransport';
import { acquireTransport, openRoomCount } from './transport';

// Stands in for Trystero: joining the same room twice is an error, as it is there.
function makeFactory() {
  const room = createMemoryRoom();
  const joined = new Set<string>();
  const created: MemoryTransport[] = [];
  const factory = vi.fn((code: string) => {
    if (joined.has(code)) throw new Error(`Already joined room ${code}`);
    joined.add(code);
    const t = room.join();
    const leave = t.leave.bind(t);
    t.leave = async () => { await leave(); joined.delete(code); };
    created.push(t);
    return t;
  });
  return { factory, created, joined, room };
}

// Let the release grace timer and the leave that follows it run.
const settle = async () => {
  await new Promise(r => setTimeout(r, 5));
};

let code = 0;
const nextCode = () => `ROOM${code++}`;

test('the first acquire creates the transport', async () => {
  const { factory } = makeFactory();
  const c = nextCode();
  const handle = await acquireTransport(c, factory);
  expect(factory).toHaveBeenCalledExactlyOnceWith(c);
  expect(handle.transport).toBeDefined();
  handle.release();
  await settle();
});

test('everyone acquiring the same code shares one transport', async () => {
  const { factory } = makeFactory();
  const c = nextCode();
  const [h1, h2] = await Promise.all([acquireTransport(c, factory), acquireTransport(c, factory)]);
  expect(factory).toHaveBeenCalledTimes(1);
  expect(h1.transport).toBe(h2.transport);
  h1.release();
  h2.release();
  await settle();
});

test('the room is left only after the last release', async () => {
  const { factory, joined } = makeFactory();
  const c = nextCode();
  const h1 = await acquireTransport(c, factory);
  const h2 = await acquireTransport(c, factory);
  h1.release();
  await settle();
  expect(joined.has(c)).toBe(true);
  h2.release();
  await settle();
  expect(joined.has(c)).toBe(false);
  expect(openRoomCount()).toBe(0);
});

test('release is idempotent', async () => {
  const { factory, joined } = makeFactory();
  const c = nextCode();
  const h1 = await acquireTransport(c, factory);
  const h2 = await acquireTransport(c, factory);
  h1.release();
  h1.release();
  h1.release();
  await settle();
  expect(joined.has(c)).toBe(true); // h2 still holds it
  h2.release();
  await settle();
  expect(joined.has(c)).toBe(false);
});

test('StrictMode: release then immediately re-acquire keeps the same room, with no rejoin', async () => {
  const { factory, joined } = makeFactory();
  const c = nextCode();
  const first = await acquireTransport(c, factory);
  first.release(); // StrictMode's fake unmount...
  const second = await acquireTransport(c, factory); // ...and remount
  await settle();
  expect(factory).toHaveBeenCalledTimes(1);
  expect(second.transport).toBe(first.transport);
  expect(joined.has(c)).toBe(true);
  second.release();
  await settle();
  expect(joined.has(c)).toBe(false);
});

test('re-acquiring after the room was left joins it afresh', async () => {
  const { factory } = makeFactory();
  const c = nextCode();
  const first = await acquireTransport(c, factory);
  first.release();
  await settle();
  const second = await acquireTransport(c, factory);
  expect(factory).toHaveBeenCalledTimes(2);
  expect(second.transport).not.toBe(first.transport);
  second.release();
  await settle();
});

test('acquiring while a leave is in flight waits for it, so the room is never joined twice', async () => {
  const { factory, joined, created } = makeFactory();
  const c = nextCode();
  const first = await acquireTransport(c, factory);
  // Make leaving slow.
  const realLeave = created[0].leave.bind(created[0]);
  let finishLeave!: () => void;
  created[0].leave = () => new Promise<void>(resolve => { finishLeave = () => realLeave().then(resolve); });

  first.release();
  await settle(); // grace period over: leave has started and is pending
  const pending = acquireTransport(c, factory);
  await settle();
  expect(factory).toHaveBeenCalledTimes(1); // still waiting on the leave
  finishLeave();
  const second = await pending;
  expect(factory).toHaveBeenCalledTimes(2);
  expect(joined.has(c)).toBe(true);
  second.release();
  await settle();
});

test('different codes are independent rooms', async () => {
  const { factory, joined } = makeFactory();
  const c1 = nextCode();
  const c2 = nextCode();
  const h1 = await acquireTransport(c1, factory);
  const h2 = await acquireTransport(c2, factory);
  expect(h1.transport).not.toBe(h2.transport);
  h1.release();
  await settle();
  expect(joined.has(c1)).toBe(false);
  expect(joined.has(c2)).toBe(true);
  h2.release();
  await settle();
});

test('a factory that fails rejects every waiter and leaves nothing behind to block a retry', async () => {
  const c = nextCode();
  const failing = vi.fn(() => { throw new Error('relay down'); });
  await expect(acquireTransport(c, failing)).rejects.toThrow('relay down');
  expect(openRoomCount()).toBe(0);

  const { factory } = makeFactory();
  const handle = await acquireTransport(c, factory);
  expect(handle.transport).toBeDefined();
  handle.release();
  await settle();
});

test('an async factory works too', async () => {
  const { factory } = makeFactory();
  const c = nextCode();
  const handle = await acquireTransport(c, async code => factory(code));
  expect(handle.transport).toBeDefined();
  handle.release();
  await settle();
});
