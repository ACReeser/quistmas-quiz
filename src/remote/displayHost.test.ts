import { DisplayHost } from './displayHost';
import { createMemoryRoom } from './memoryTransport';
import { RemoteAction } from './protocol';
import { buildSnapshot } from './snapshot';
import { FakePhone } from './testHelpers';
import { gameReducer, IGameState } from '../game/gameState';
import { GameConfig } from '../GameConfig';

const teams = ['A', 'B'];
const config: GameConfig = { questionSetId: '2024-1', flowType: 'roundRobin' };

function setup(options: { token?: string | null } = {}) {
  const room = createMemoryRoom({ maxPeers: 4 });
  const tv = room.join('tv');
  const host = new DisplayHost(options);
  const detach = host.attach(tv);
  const actions: RemoteAction[] = [];
  const starts = vi.fn();
  host.onAction(a => actions.push(a));
  host.onStartGame(starts);
  const phone = (id?: string) => new FakePhone(room.join(id));
  return { room, tv, host, detach, actions, starts, phone };
}

const lobbySnapshot = () => buildSnapshot({ status: 'lobby', teams, config });

describe('single-host lock', () => {
  test('the first phone to say hello becomes the host', async () => {
    const { room, host, phone } = setup();
    const p = phone();
    expect(host.getStatus()).toBe('waiting');
    p.hello('tok-1');
    await room.flush();
    expect(host.getStatus()).toBe('connected');
    expect(host.getToken()).toBe('tok-1');
    expect(p.of('welcome')).toHaveLength(1);
    expect(p.of('rejected')).toHaveLength(0);
  });

  test('a second phone with a different token is rejected and cannot do anything', async () => {
    const { room, host, actions, starts, phone } = setup();
    const first = phone();
    const second = phone();
    first.hello('tok-1');
    await room.flush();
    host.sendSnapshot(lobbySnapshot());
    second.hello('tok-2');
    await room.flush();

    expect(second.of('rejected')).toEqual([{ v: 1, type: 'rejected', reason: 'host-taken' }]);
    expect(second.of('welcome')).toHaveLength(0);
    expect(host.getToken()).toBe('tok-1');

    second.act({ type: 'rrCorrect' });
    second.startGame();
    await room.flush();
    expect(actions).toEqual([]);
    expect(starts).not.toHaveBeenCalled();
    expect(second.snapshots).toEqual([]); // the host's view is never sent to anyone else
  });

  test('a rejected phone keeps being rejected, and the host stays connected', async () => {
    const { room, host, phone } = setup();
    const first = phone();
    const second = phone();
    first.hello('tok-1');
    second.hello('tok-2');
    second.hello('tok-2');
    await room.flush();
    expect(second.of('rejected')).toHaveLength(2);
    expect(host.getStatus()).toBe('connected');
  });

  test('the host can reconnect with the same token from a new connection', async () => {
    const { room, host, actions, phone } = setup();
    const before = phone('phone-before');
    before.hello('tok-1');
    await room.flush();
    await before.leave();
    await room.flush();
    expect(host.getStatus()).toBe('disconnected');

    const after = phone('phone-after');
    after.hello('tok-1');
    await room.flush();
    expect(host.getStatus()).toBe('connected');
    expect(after.of('welcome')).toHaveLength(1);

    after.act({ type: 'rrCorrect' });
    await room.flush();
    expect(actions).toEqual([{ type: 'rrCorrect' }]);
  });

  test('a refresh that reconnects before the old connection is noticed gone still works', async () => {
    const { room, host, actions, phone } = setup();
    const oldTab = phone('old');
    oldTab.hello('tok-1');
    await room.flush();

    const newTab = phone('new');
    newTab.hello('tok-1'); // takes over while 'old' is still around
    await room.flush();
    expect(host.getStatus()).toBe('connected');

    oldTab.act({ type: 'rrIncorrect' }); // no longer the host connection
    newTab.act({ type: 'rrCorrect' });
    await room.flush();
    expect(actions).toEqual([{ type: 'rrCorrect' }]);

    await oldTab.leave(); // the late leave must not drop the new connection
    await room.flush();
    expect(host.getStatus()).toBe('connected');
  });

  test('the lock holds while the host is away', async () => {
    const { room, host, phone } = setup();
    const first = phone('first');
    first.hello('tok-1');
    await room.flush();
    await first.leave();
    await room.flush();

    const intruder = phone('intruder');
    intruder.hello('tok-2');
    await room.flush();
    expect(intruder.of('rejected')).toHaveLength(1);
    expect(host.getStatus()).toBe('disconnected');
  });

  test('a resumed game only lets the previously accepted phone back in', async () => {
    const { room, host, phone } = setup({ token: 'tok-1' });
    const stranger = phone();
    stranger.hello('tok-2');
    await room.flush();
    expect(stranger.of('rejected')).toHaveLength(1);
    expect(host.getStatus()).toBe('waiting');

    const hostPhone = phone();
    hostPhone.hello('tok-1');
    await room.flush();
    expect(host.getStatus()).toBe('connected');
  });
});

describe('routing', () => {
  test('actions and start only count from the host connection', async () => {
    const { room, actions, starts, phone } = setup();
    const lurker = phone(); // never says hello
    const host = phone();
    host.hello('tok-1');
    await room.flush();

    lurker.act({ type: 'rrCorrect' });
    lurker.startGame();
    host.act({ type: 'openQuestion', catI: 1, rowI: 2 });
    host.act({ type: 'buzzAward', team: 1 });
    host.startGame();
    await room.flush();

    expect(actions).toEqual([{ type: 'openQuestion', catI: 1, rowI: 2 }, { type: 'buzzAward', team: 1 }]);
    expect(starts).toHaveBeenCalledTimes(1);
  });

  test('actions before hello are ignored', async () => {
    const { room, actions, phone } = setup();
    const p = phone();
    p.act({ type: 'rrCorrect' });
    await room.flush();
    expect(actions).toEqual([]);
  });

  test('messages a phone should never send (snapshot, welcome) are ignored', async () => {
    const { room, host, actions, phone } = setup();
    const p = phone();
    p.transport.send({ v: 1, type: 'snapshot', snapshot: lobbySnapshot() });
    p.transport.send({ v: 1, type: 'welcome' });
    await room.flush();
    expect(host.getStatus()).toBe('waiting');
    expect(actions).toEqual([]);
  });

  test('unsubscribing stops delivery', async () => {
    const { room, host, phone } = setup();
    const cb = vi.fn();
    const off = host.onAction(cb);
    off();
    const p = phone();
    p.hello();
    p.act({ type: 'rrCorrect' });
    await room.flush();
    expect(cb).not.toHaveBeenCalled();
  });
});

describe('snapshots', () => {
  test('go only to the host, and the latest one is sent when the host connects', async () => {
    const { room, host, phone } = setup();
    const bystander = phone();
    const hostPhone = phone();

    host.sendSnapshot(lobbySnapshot()); // nobody to send to yet
    hostPhone.hello('tok-1');
    await room.flush();
    expect(hostPhone.snapshots).toHaveLength(1);
    expect(hostPhone.lastSnapshot?.status).toBe('lobby');

    host.sendSnapshot({ ...lobbySnapshot(), status: 'playing' });
    await room.flush();
    expect(hostPhone.snapshots).toHaveLength(2);
    expect(hostPhone.lastSnapshot?.status).toBe('playing');
    expect(bystander.snapshots).toEqual([]);
  });

  test('a reconnecting host is caught up with the latest snapshot', async () => {
    const { room, host, phone } = setup();
    const first = phone('first');
    first.hello('tok-1');
    await room.flush();
    await first.leave();
    await room.flush();

    host.sendSnapshot({ ...lobbySnapshot(), status: 'playing' });
    const second = phone('second');
    second.hello('tok-1');
    await room.flush();
    expect(second.lastSnapshot?.status).toBe('playing');
  });

  test('nothing is sent while the host is away', async () => {
    const { room, host, phone } = setup();
    const p = phone();
    p.hello('tok-1');
    await room.flush();
    await p.leave();
    await room.flush();
    expect(() => host.sendSnapshot(lobbySnapshot())).not.toThrow();
  });

  test('the snapshot the host gets includes the answer to the open question', async () => {
    const { room, host, phone } = setup();
    const categories = [{ name: 'One', rows: [{ points: 100, question: 'What is up?', size: '1em', answer: 'The sky' }] }];
    const game: IGameState = { categories, pointSum: [0, 0], currentTeamTurn: 0, nextTeamTurn: 1 };
    const open = gameReducer(game, { type: 'openQuestion', catI: 0, rowI: 0, scoopOrder: [1] }, config, teams);
    host.sendSnapshot(buildSnapshot({ status: 'playing', teams, config, game: open }));

    const p = phone();
    p.hello('tok-1');
    await room.flush();
    expect(p.lastSnapshot?.question).toMatchObject({ text: 'What is up?', answer: 'The sky' });
    expect(open.question?.phase).toBe('asking'); // yet the TV hasn't revealed it
  });
});

describe('status and connection', () => {
  test('subscribers hear about changes, and only real changes', async () => {
    const { room, host, phone } = setup();
    const cb = vi.fn();
    host.subscribeStatus(cb);
    const p = phone();
    p.hello('tok-1');
    p.hello('tok-1'); // already connected: no change
    await room.flush();
    expect(cb).toHaveBeenCalledTimes(1);
    await p.leave();
    await room.flush();
    expect(cb).toHaveBeenCalledTimes(2);
    expect(host.getStatus()).toBe('disconnected');
  });

  test('detaching stops it listening', async () => {
    const { room, host, detach, phone } = setup();
    detach();
    const p = phone();
    p.hello('tok-1');
    await room.flush();
    expect(host.getStatus()).toBe('waiting');
    expect(p.received).toEqual([]);
  });

  test('attaching to a different connection drops the old host', async () => {
    const { room, host, phone } = setup();
    const p = phone();
    p.hello('tok-1');
    await room.flush();
    expect(host.getStatus()).toBe('connected');

    const room2 = createMemoryRoom();
    host.attach(room2.join('tv'));
    expect(host.getStatus()).toBe('disconnected');
    expect(host.getToken()).toBe('tok-1'); // still the one allowed back in
  });
});
