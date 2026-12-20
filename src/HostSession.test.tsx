import React from 'react';
import type { Mock } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import App from './App';
import HostSession, { CONNECT_TIMEOUT_MS } from './HostSession';
import { DisplayHost } from './remote/displayHost';
import { createMemoryRoom, MemoryRoom } from './remote/memoryTransport';
import { HostSnapshot, RemoteAction } from './remote/protocol';
import { buildSnapshot } from './remote/snapshot';
import { REJOIN_AFTER_HIDDEN_MS } from './remote/useHostRemote';
import { TransportFactory } from './remote/transportFactory';
import { FakePhone } from './remote/testHelpers';
import { beginGameState } from './game/gameState';
import { getQuestionSet } from './QuestionSets';

// The phone against the real TV-side DisplayHost, joined over the in-memory network.

const teams = ['Reds', 'Greens'];
const config = { questionSetId: '2026-1', flowType: 'roundRobin' as const };

let room: MemoryRoom;
let host: DisplayHost;
let actions: RemoteAction[];
let starts: Mock<() => void>;
let phoneJoins: number;
let codeCounter = 0;
let code: string;

// Each test gets its own code: transports are shared per code across the module.
const nextCode = () => 'BCDFGHJKLMNPQRSTVWXZ'.slice(codeCounter, codeCounter + 4);

const phoneFactory: TransportFactory = () => {
  phoneJoins++;
  return room.join();
};

function gameSnapshot(): HostSnapshot {
  const categories = JSON.parse(JSON.stringify(getQuestionSet('2026-1').categories));
  return buildSnapshot({ status: 'playing', teams, config, game: beginGameState(categories, teams) });
}

function startTv(snapshot: HostSnapshot = gameSnapshot()) {
  const tv = room.join('tv');
  host = new DisplayHost();
  host.attach(tv);
  host.onAction(a => actions.push(a));
  host.onStartGame(starts);
  host.sendSnapshot(snapshot);
  return tv;
}

beforeEach(() => {
  localStorage.clear();
  codeCounter = (codeCounter + 1) % 16;
  code = nextCode();
  room = createMemoryRoom({ maxPeers: 4 });
  actions = [];
  starts = vi.fn();
  phoneJoins = 0;
});
afterEach(async () => {
  cleanup();
  await settle(); // let released rooms finish leaving
});

async function settle() {
  await act(async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise(r => setTimeout(r, 5));
      await room.flush();
    }
  });
}

function renderSession(strict = false) {
  const ui = <HostSession code={code} createTransport={phoneFactory} onLeave={onLeave} />;
  return render(strict ? <React.StrictMode>{ui}</React.StrictMode> : ui);
}
const onLeave = vi.fn();

describe('connecting', () => {
  test('says hello with this phone\'s token and shows the game once the snapshot arrives', async () => {
    startTv();
    renderSession();
    expect(screen.getByRole('status')).toHaveTextContent(`Connecting to ${code}`);
    await settle();
    expect(host.getStatus()).toBe('connected');
    expect(host.getToken()).toBe(localStorage.getItem(`hostToken:${code}`));
    expect(screen.getByLabelText('Room code')).toHaveTextContent(code);
    expect(screen.getByLabelText('Scores')).toHaveTextContent('Reds');
  });

  test('works under StrictMode (mount, unmount, mount) with a single join', async () => {
    startTv();
    renderSession(true);
    await settle();
    expect(host.getStatus()).toBe('connected');
    expect(screen.getByLabelText('Room code')).toBeInTheDocument();
    expect(phoneJoins).toBe(1);
  });

  test('the phone can come first: it waits, and connects when the TV shows up', async () => {
    renderSession();
    await settle();
    expect(screen.getByRole('status')).toHaveTextContent(`Connecting to ${code}`);
    startTv();
    await settle();
    expect(host.getStatus()).toBe('connected');
    expect(screen.getByLabelText('Room code')).toBeInTheDocument();
  });

  test('suggests what to check when the TV never answers, and Try again rejoins', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      renderSession();
      await act(async () => { await vi.advanceTimersByTimeAsync(CONNECT_TIMEOUT_MS - 1); });
      expect(screen.queryByText(/Still nothing/)).not.toBeInTheDocument();
      await act(async () => { await vi.advanceTimersByTimeAsync(2); });
      expect(screen.getByText(/Still nothing/)).toBeInTheDocument();
      const joinsBefore = phoneJoins;
      fireEvent.click(screen.getByText('Try again'));
      await act(async () => { await vi.advanceTimersByTimeAsync(50); });
      expect(phoneJoins).toBe(joinsBefore + 1);
      expect(screen.queryByText(/Still nothing/)).not.toBeInTheDocument(); // the clock restarted
    } finally {
      vi.useRealTimers();
    }
  });

  test('"Use a different code" leaves', async () => {
    onLeave.mockClear();
    renderSession();
    fireEvent.click(screen.getByText('Use a different code'));
    expect(onLeave).toHaveBeenCalled();
  });

  test('a room that cannot be opened shows the reason', async () => {
    const failing: TransportFactory = () => { throw new Error('no relay reachable'); };
    render(<HostSession code={code} createTransport={failing} onLeave={() => {}} />);
    await settle();
    expect(screen.getByText("Couldn't connect")).toBeInTheDocument();
    expect(screen.getByText('no relay reachable')).toBeInTheDocument();
  });
});

describe('the single-host lock, from the phone', () => {
  test('a second phone is told someone else is hosting, and cannot act', async () => {
    startTv();
    const first = new FakePhone(room.join('first'));
    first.hello('someone-elses-token');
    await settle();
    renderSession();
    await settle();
    expect(screen.getByText('Someone else is hosting')).toBeInTheDocument();
    expect(screen.queryByLabelText('Room code')).not.toBeInTheDocument();
    expect(host.getToken()).toBe('someone-elses-token');
  });

  test('a phone that refreshes keeps its seat (same token)', async () => {
    startTv();
    const first = renderSession();
    await settle();
    expect(host.getStatus()).toBe('connected');
    first.unmount();
    await settle();
    expect(host.getStatus()).toBe('disconnected');
    renderSession();
    await settle();
    expect(host.getStatus()).toBe('connected');
    expect(screen.getByLabelText('Room code')).toBeInTheDocument();
  });
});

describe('playing', () => {
  test('tapping a square opens it on the TV, and the TV\'s snapshots update the screen', async () => {
    startTv();
    renderSession();
    await settle();
    const first = screen.getAllByRole('button').find(b => b.className.includes('host-cell'))!;
    fireEvent.click(first);
    fireEvent.click(screen.getByText('Open question'));
    await settle();
    expect(actions).toEqual([{ type: 'openQuestion', catI: 0, rowI: 0 }]);

    // The TV answers with a snapshot that has the question open.
    const categories = JSON.parse(JSON.stringify(getQuestionSet('2026-1').categories));
    const snapshot = buildSnapshot({
      status: 'playing', teams, config,
      game: {
        ...beginGameState(categories, teams),
        question: {
          categoryI: 0, rowI: 0, phase: 'asking',
          rr: { scoopOrder: [1], scoopPos: -1, scoopedBy: null },
          buzzer: { winner: null, wrongTeams: [] },
          specialOtherTeam: null
        }
      }
    });
    act(() => host.sendSnapshot(snapshot));
    await settle();
    expect(screen.getByLabelText('Controls')).toHaveTextContent('Up: Reds');

    fireEvent.click(screen.getByText(/✅ Correct/));
    await settle();
    expect(actions[1]).toEqual({ type: 'rrCorrect' });
  });

  test('Start Game in the lobby reaches the TV', async () => {
    startTv(buildSnapshot({ status: 'lobby', teams, config }));
    renderSession();
    await settle();
    fireEvent.click(screen.getByText('Start Game'));
    await settle();
    expect(starts).toHaveBeenCalledTimes(1);
  });
});

describe('losing and regaining the TV', () => {
  test('shows Reconnecting over the last view, then carries on when the TV is back', async () => {
    const tv = startTv();
    renderSession();
    await settle();
    expect(screen.queryByText('Reconnecting to the TV…')).not.toBeInTheDocument();

    await act(async () => { await tv.leave(); });
    await settle();
    expect(screen.getByText('Reconnecting to the TV…')).toBeInTheDocument();
    expect(screen.getByLabelText('Room code')).toBeInTheDocument(); // the stale board is still underneath

    // The TV page reloads: a new connection, and a DisplayHost that remembers the host's token.
    const tv2 = room.join('tv-2');
    host.attach(tv2);
    await settle();
    expect(screen.queryByText('Reconnecting to the TV…')).not.toBeInTheDocument();
    expect(host.getStatus()).toBe('connected');
  });

  test('actions are not sent while the TV is away', async () => {
    const tv = startTv();
    renderSession();
    await settle();
    await act(async () => { await tv.leave(); });
    await settle();
    // The overlay covers the buttons; Leave is the way out.
    onLeave.mockClear();
    fireEvent.click(screen.getAllByText('Leave').slice(-1)[0]);
    expect(onLeave).toHaveBeenCalled();
    expect(actions).toEqual([]);
  });
});

describe('coming back to the page', () => {
  function setVisibility(state: 'hidden' | 'visible') {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
  }
  afterEach(() => {
    vi.restoreAllMocks();
    delete (document as unknown as Record<string, unknown>).visibilityState;
  });

  test('after a long time away it rejoins and says hello again', async () => {
    startTv();
    renderSession();
    await settle();
    expect(phoneJoins).toBe(1);

    let now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    setVisibility('hidden');
    now += REJOIN_AFTER_HIDDEN_MS + 1;
    setVisibility('visible');
    await settle();

    expect(phoneJoins).toBe(2);
    expect(host.getStatus()).toBe('connected');
    expect(screen.getByLabelText('Room code')).toBeInTheDocument();
  });

  test('a quick glance away does not drop the connection', async () => {
    startTv();
    renderSession();
    await settle();
    let now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    setVisibility('hidden');
    now += 500;
    setVisibility('visible');
    await settle();
    expect(phoneJoins).toBe(1);
  });
});

describe('App: reaching the host screens', () => {
  const setUrl = (search: string) => window.history.replaceState(null, '', '/' + search);
  afterEach(() => setUrl(''));

  test('?join=CODE opens the join screen with the code filled in, and tidies the URL', async () => {
    setUrl('?join=bcdf');
    render(<App createTransport={phoneFactory} />);
    expect(screen.getByLabelText(/room code/i)).toHaveValue('BCDF');
    expect(window.location.search).toBe('');
  });

  test('the join link survives StrictMode', () => {
    setUrl('?join=BCDF');
    render(<React.StrictMode><App createTransport={phoneFactory} /></React.StrictMode>);
    expect(screen.getByLabelText(/room code/i)).toHaveValue('BCDF');
  });

  test('without host support the link is ignored and there is no Join as Host', () => {
    setUrl('?join=BCDF');
    render(<App createTransport={null} />);
    expect(screen.getByText(/setup new game/i)).toBeInTheDocument();
    expect(screen.queryByText('Join as Host')).not.toBeInTheDocument();
  });

  test('menu -> Join as Host -> enter the code -> connected', async () => {
    startTv();
    render(<App createTransport={phoneFactory} />);
    fireEvent.click(screen.getByText('Join as Host'));
    fireEvent.change(screen.getByLabelText(/room code/i), { target: { value: code } });
    fireEvent.click(screen.getByText('Connect'));
    await settle();
    expect(screen.getByLabelText('Room code')).toHaveTextContent(code);
    expect(host.getStatus()).toBe('connected');
  });

  test('the last code is remembered for next time', async () => {
    startTv();
    const first = render(<App createTransport={phoneFactory} />);
    fireEvent.click(screen.getByText('Join as Host'));
    fireEvent.change(screen.getByLabelText(/room code/i), { target: { value: code } });
    fireEvent.click(screen.getByText('Connect'));
    await settle();
    first.unmount();
    await settle();

    render(<App createTransport={phoneFactory} />);
    fireEvent.click(screen.getByText('Join as Host'));
    expect(screen.getByLabelText(/room code/i)).toHaveValue(code);
  });

  test('Leave goes back to the join screen, Back to the menu', async () => {
    startTv();
    render(<App createTransport={phoneFactory} />);
    fireEvent.click(screen.getByText('Join as Host'));
    fireEvent.change(screen.getByLabelText(/room code/i), { target: { value: code } });
    fireEvent.click(screen.getByText('Connect'));
    await settle();
    fireEvent.click(screen.getByText('Leave'));
    expect(screen.getByLabelText(/room code/i)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Back'));
    expect(screen.getByText('Setup New Game')).toBeInTheDocument();
  });
});
