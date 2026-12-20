import React from 'react';
import { render, screen, fireEvent, act, cleanup, waitFor } from '@testing-library/react';
import App from './App';
import { getQuestionSet } from './QuestionSets';
import { isValidRoomCode, loadAcceptedHostToken, loadRoomCode } from './remote/roomCode';
import { createFakeNetwork } from './remote/testHelpers';

// The whole TV side with a scripted phone: wizard lobby -> game -> disconnect -> resume.

const row = getQuestionSet('2026-1').categories[0].rows[0]; // first cell: 100 points, never special

let net: ReturnType<typeof createFakeNetwork>;
beforeEach(() => {
  localStorage.clear();
  net = createFakeNetwork();
});

// Lets effects run, the room open, and every message arrive.
async function settle() {
  await act(async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise(r => setTimeout(r, 5));
      await net.flush();
    }
  });
}

function renderApp(strict = false) {
  const app = <App createTransport={net.createTransport} />;
  return render(strict ? <React.StrictMode>{app}</React.StrictMode> : app);
}

async function toHostStep() {
  fireEvent.click(screen.getByText('Setup New Game'));
  fireEvent.click(screen.getByText('Next'));
  fireEvent.click(screen.getByText('Next'));
  await settle();
}

const roomCode = () => screen.getByLabelText('Room code').textContent!;
const modal = () => document.querySelector('.modal');
const questionText = () => document.querySelector('.modal .question')?.textContent;
const firstCell = () => document.querySelectorAll('td')[0];

async function connectedHost(token = 'tok-1') {
  const phone = net.phone(roomCode());
  phone.hello(token);
  await settle();
  return phone;
}

async function startHostedGame() {
  await toHostStep();
  const phone = await connectedHost();
  fireEvent.click(screen.getByText('Begin Game'));
  await settle();
  return phone;
}

describe('wizard step 3', () => {
  test('without host support nothing changes', async () => {
    render(<App createTransport={null} />);
    fireEvent.click(screen.getByText('Setup New Game'));
    fireEvent.click(screen.getByText('Next'));
    fireEvent.click(screen.getByText('Next'));
    expect(screen.getByText('Game Flow')).toBeInTheDocument();
    expect(screen.queryByLabelText('Host lobby')).not.toBeInTheDocument();
    expect(screen.queryByText('Play on this screen')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('wizard-dot')).toHaveLength(3);
  });

  test('shows the flow choice and the host lobby with a room code', async () => {
    renderApp();
    await toHostStep();
    expect(screen.getByText('Game Flow & Host')).toBeInTheDocument();
    expect(screen.getAllByTestId('wizard-dot')).toHaveLength(3);
    expect(screen.getByRole('radiogroup', { name: 'Game flow' })).toBeInTheDocument();
    expect(isValidRoomCode(roomCode())).toBe(true);
    expect(screen.getByRole('status')).toHaveTextContent('Scan to host from your phone');
    expect(screen.getByText('Play on this screen')).toBeInTheDocument();
    expect(screen.getByText('Begin Game')).toBeInTheDocument();
  });

  test('shows a QR code for the join link until a host connects', async () => {
    renderApp();
    await toHostStep();
    await waitFor(() => expect(screen.getByAltText(`QR code to join room ${roomCode()}`)).toBeInTheDocument());
    const qr = screen.getByAltText(/QR code to join room/) as HTMLImageElement;
    expect(qr.src.startsWith('data:image/svg+xml')).toBe(true);
    expect(decodeURIComponent(qr.src)).toContain('<svg');
    await connectedHost();
    expect(screen.queryByAltText(/QR code to join room/)).not.toBeInTheDocument();
  });

  test('the room is only opened once step 3 is reached', async () => {
    renderApp();
    fireEvent.click(screen.getByText('Setup New Game'));
    await settle();
    expect(screen.queryByLabelText('Host lobby')).not.toBeInTheDocument();
    expect(loadRoomCode()).toBeNull();
  });

  test('a phone that joins shows as the host, and sees the lobby', async () => {
    renderApp();
    await toHostStep();
    const phone = await connectedHost();
    expect(screen.getByRole('status')).toHaveTextContent('Host connected');
    expect(phone.of('welcome')).toHaveLength(1);
    expect(phone.lastSnapshot).toMatchObject({
      status: 'lobby',
      teams: ['Team 1', 'Team 2'],
      flowType: 'roundRobin',
      setTitle: '2026 Set 1'
    });
  });

  test('changing the flow after the host connects updates the phone', async () => {
    renderApp();
    await toHostStep();
    const phone = await connectedHost();
    fireEvent.click(screen.getByText('Buzzer'));
    await settle();
    expect(phone.lastSnapshot?.flowType).toBe('buzzer');
  });

  test('a second phone is rejected and the TV still shows the first as host', async () => {
    renderApp();
    await toHostStep();
    const first = await connectedHost('tok-1');
    const second = net.phone(roomCode());
    second.hello('tok-2');
    await settle();
    expect(second.of('rejected')).toHaveLength(1);
    expect(first.of('rejected')).toHaveLength(0);
    expect(screen.getByRole('status')).toHaveTextContent('Host connected');
  });

  test('going back closes the room, and coming back reuses the same code', async () => {
    renderApp();
    await toHostStep();
    const code = roomCode();
    const phone = net.phone(code);
    const left = vi.fn();
    phone.transport.onPeerLeave(left);
    await settle();

    fireEvent.click(screen.getByText('Back'));
    await settle();
    expect(left).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText('Next'));
    await settle();
    expect(roomCode()).toBe(code);
  });

  test('the phone can start the game', async () => {
    renderApp();
    await toHostStep();
    const phone = await connectedHost();
    phone.startGame();
    await settle();
    expect(screen.getAllByRole('columnheader').length).toBeGreaterThan(0);
    expect(screen.getByText('📱 Host connected')).toBeInTheDocument();
    expect(phone.lastSnapshot?.status).toBe('playing');
  });

  test('a start request from a phone that is not the host is ignored', async () => {
    renderApp();
    await toHostStep();
    await connectedHost('tok-1');
    const intruder = net.phone(roomCode());
    intruder.hello('tok-2');
    intruder.startGame();
    await settle();
    expect(screen.queryAllByRole('columnheader')).toHaveLength(0);
    expect(screen.getByLabelText('Host lobby')).toBeInTheDocument();
  });

  test('works under StrictMode', async () => {
    renderApp(true);
    await toHostStep();
    const phone = await connectedHost();
    expect(screen.getByRole('status')).toHaveTextContent('Host connected');
    expect(phone.of('welcome')).toHaveLength(1);
  });
});

describe('starting the game', () => {
  test('Begin Game with a host connected hands play to the phone and remembers the room', async () => {
    renderApp();
    await toHostStep();
    const code = roomCode();
    const phone = await connectedHost('tok-1');
    fireEvent.click(screen.getByText('Begin Game'));
    await settle();

    expect(screen.getByText('📱 Host connected')).toBeInTheDocument();
    expect(loadRoomCode()).toBe(code);
    expect(loadAcceptedHostToken()).toBe('tok-1');
    expect(phone.lastSnapshot?.status).toBe('playing');

    // The TV board is display-only now.
    fireEvent.click(firstCell());
    expect(modal()).toBeNull();
  });

  test('the phone stays connected from lobby into game (no drop)', async () => {
    renderApp();
    await toHostStep();
    const code = roomCode();
    const phone = net.phone(code);
    const left = vi.fn();
    phone.transport.onPeerLeave(left);
    phone.hello();
    await settle();
    fireEvent.click(screen.getByText('Begin Game'));
    await settle();
    expect(left).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('Play on this screen ignores the host: on-screen controls, no room kept', async () => {
    renderApp();
    await toHostStep();
    const phone = await connectedHost();
    const left = vi.fn();
    phone.transport.onPeerLeave(left);
    fireEvent.click(screen.getByText('Play on this screen'));
    await settle();

    expect(loadRoomCode()).toBeNull();
    expect(loadAcceptedHostToken()).toBeNull();
    expect(screen.queryByText(/Host/)).not.toBeInTheDocument();
    expect(left).toHaveBeenCalled(); // the room was closed
    fireEvent.click(firstCell());
    expect(modal()).not.toBeNull();
  });

  test('Begin Game with no host connected plays on this screen', async () => {
    renderApp();
    await toHostStep();
    fireEvent.click(screen.getByText('Begin Game'));
    await settle();
    expect(loadRoomCode()).toBeNull();
    expect(screen.queryByText(/Host/)).not.toBeInTheDocument();
    fireEvent.click(firstCell());
    expect(modal()).not.toBeNull();
  });
});

describe('playing from the phone', () => {
  test('the phone picks a square, sees the answer first, and scores it', async () => {
    renderApp();
    const phone = await startHostedGame();

    phone.act({ type: 'openQuestion', catI: 0, rowI: 0 });
    await settle();
    expect(modal()).not.toBeNull();
    expect(screen.getByText('Up: Team 1')).toBeInTheDocument();
    // The phone has the answer while the TV is still showing the question.
    expect(phone.lastSnapshot?.question).toMatchObject({ text: row.question, answer: row.answer });
    expect(questionText()).toContain(row.question);
    expect(questionText()).not.toContain(row.answer);
    // ...and the TV shows no controls.
    expect(screen.queryByText('Correct ✅')).not.toBeInTheDocument();
    expect(screen.queryByText('Back to Board')).not.toBeInTheDocument();

    phone.act({ type: 'rrCorrect' });
    await settle();
    expect(screen.getByText('Answered by: Team 1')).toBeInTheDocument();
    expect(questionText()).toContain(row.answer);

    phone.act({ type: 'closeQuestion' });
    await settle();
    expect(modal()).toBeNull();
    expect(screen.getByText('100 points')).toBeInTheDocument();
    expect(screen.getByText('Team 2 🏁')).toBeInTheDocument();
    expect(firstCell()).toHaveTextContent('');
    expect(phone.lastSnapshot?.scores).toEqual([100, 0]);
    expect(phone.lastSnapshot?.board[0].cells[0].points).toBeNull();
    expect(JSON.parse(localStorage.getItem('points')!)).toEqual([100, 0]);
  });

  test('a scoop works from the phone, with the scoop order made by the TV', async () => {
    renderApp();
    const phone = await startHostedGame();
    phone.act({ type: 'openQuestion', catI: 0, rowI: 0 });
    await settle();
    expect(phone.lastSnapshot?.question?.flow.rr.scoopOrder).toEqual([1]);
    phone.act({ type: 'rrIncorrect' });
    await settle();
    expect(screen.getByText('Up: Team 2')).toBeInTheDocument();
    phone.act({ type: 'rrCorrect' });
    await settle();
    expect(screen.getByText('Scooped by: Team 2')).toBeInTheDocument();
  });

  test('a scoop order sneaked into an action by the phone is not used', async () => {
    renderApp();
    const phone = await startHostedGame();
    phone.transport.sendRaw(JSON.stringify({
      v: 1, type: 'action', action: { type: 'openQuestion', catI: 0, rowI: 0, scoopOrder: [0, 0, 0] }
    }));
    await settle();
    expect(phone.lastSnapshot?.question?.flow.rr.scoopOrder).toEqual([1]);
  });

  test('a NAUGHTY/NICE card on the TV dismisses itself, and the phone sees the special', async () => {
    renderApp();
    const phone = await startHostedGame();
    const special = phone.lastSnapshot!.board.flatMap((c, catI) => c.cells.map((cell, rowI) => ({ cell, catI, rowI })))
      .find(x => x.cell.special)!;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      phone.act({ type: 'openQuestion', catI: special.catI, rowI: special.rowI });
      await settle();
      expect(phone.lastSnapshot?.question?.flow.phase).toBe('special');
      expect(document.querySelector('.special-card')).not.toBeNull();
      await act(async () => { await vi.advanceTimersByTimeAsync(2100); await net.flush(); });
      await settle();
      expect(document.querySelector('.special-card')).toBeNull();
      expect(phone.lastSnapshot?.question?.flow.phase).toBe('asking');
    } finally {
      vi.useRealTimers();
    }
  });

  test('buzzer game: the phone awards a team', async () => {
    renderApp();
    await toHostStep();
    fireEvent.click(screen.getByText('Buzzer'));
    const phone = await connectedHost();
    fireEvent.click(screen.getByText('Begin Game'));
    await settle();

    phone.act({ type: 'openQuestion', catI: 0, rowI: 0 });
    phone.act({ type: 'buzzToggleWrong', team: 0 });
    await settle();
    expect(screen.getByText('Buzz in!')).toBeInTheDocument();
    phone.act({ type: 'buzzAward', team: 1 });
    await settle();
    expect(screen.getByText('Answered by: Team 2')).toBeInTheDocument();
    phone.act({ type: 'closeQuestion' });
    await settle();
    expect(screen.getByText('Team 2 🏁')).toBeInTheDocument();
    expect(screen.getByText('100 points')).toBeInTheDocument();
  });

  test('actions from a phone that is not the host do nothing', async () => {
    renderApp();
    const host = await startHostedGame();
    const intruder = net.phone(loadRoomCode()!);
    intruder.hello('tok-2');
    intruder.act({ type: 'openQuestion', catI: 0, rowI: 0 });
    await settle();
    expect(modal()).toBeNull();
    expect(intruder.of('rejected')).toHaveLength(1);
    expect(intruder.snapshots).toEqual([]);
    expect(host.of('rejected')).toHaveLength(0);
  });
});

describe('host disconnects', () => {
  test('shows a banner with the code and gives the TV its controls back, until the host rejoins', async () => {
    renderApp();
    const phone = await startHostedGame();
    const code = loadRoomCode()!;
    fireEvent.click(firstCell());
    expect(modal()).toBeNull(); // phone is driving

    await phone.leave();
    await settle();
    expect(screen.getByRole('alert')).toHaveTextContent(`Host disconnected — rejoin with ${code}`);
    fireEvent.click(firstCell());
    expect(modal()).not.toBeNull();
    expect(screen.getByText('Correct ✅')).toBeInTheDocument();

    // The same phone comes back, and is caught up with the game as it now stands.
    const back = net.phone(code, 'phone-2');
    back.hello('tok-1');
    await settle();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('📱 Host connected')).toBeInTheDocument();
    expect(back.lastSnapshot?.question?.flow.categoryI).toBe(0);
    expect(screen.queryByText('Correct ✅')).not.toBeInTheDocument();
  });

  test('a different phone cannot take over while the host is away', async () => {
    renderApp();
    const phone = await startHostedGame();
    await phone.leave();
    await settle();
    const intruder = net.phone(loadRoomCode()!, 'intruder');
    intruder.hello('tok-2');
    await settle();
    expect(intruder.of('rejected')).toHaveLength(1);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});

describe('leaving and resuming', () => {
  test('going back to the menu closes the room but keeps it for Resume', async () => {
    renderApp();
    const phone = await startHostedGame();
    const code = loadRoomCode()!;
    const left = vi.fn();
    phone.transport.onPeerLeave(left);
    fireEvent.click(document.querySelector('.logo-tiny')!);
    await settle();
    expect(screen.getByText('Setup New Game')).toBeInTheDocument();
    expect(left).toHaveBeenCalled();
    expect(loadRoomCode()).toBe(code);
  });

  test('Resume reopens the room: waiting chip, on-screen controls, and only the same phone gets back in', async () => {
    const first = renderApp();
    const phone = await startHostedGame();
    const code = loadRoomCode()!;
    phone.act({ type: 'openQuestion', catI: 0, rowI: 0 });
    phone.act({ type: 'rrCorrect' });
    phone.act({ type: 'closeQuestion' });
    await settle();
    expect(screen.getByText('100 points')).toBeInTheDocument();

    // The TV is refreshed.
    first.unmount();
    cleanup();
    await phone.leave();
    await settle();
    renderApp();
    fireEvent.click(screen.getByText('Resume Game'));
    await settle();

    expect(screen.getByText(`📱 Host: ${code} (waiting)`)).toBeInTheDocument();
    expect(screen.getByText('100 points')).toBeInTheDocument(); // progress kept
    fireEvent.click(document.querySelectorAll('td')[1]); // controls are on while waiting
    expect(modal()).not.toBeNull();

    const stranger = net.phone(code, 'stranger');
    stranger.hello('tok-9');
    await settle();
    expect(stranger.of('rejected')).toHaveLength(1);
    expect(screen.queryByText('📱 Host connected')).not.toBeInTheDocument();

    const returning = net.phone(code, 'returning');
    returning.hello('tok-1');
    await settle();
    expect(screen.getByText('📱 Host connected')).toBeInTheDocument();
    expect(returning.lastSnapshot?.status).toBe('playing');
    expect(returning.lastSnapshot?.scores).toEqual([100, 0]);
  });

  test('Resume of a game that was played on this screen has no host chip', async () => {
    renderApp();
    await toHostStep();
    fireEvent.click(screen.getByText('Play on this screen'));
    await settle();
    fireEvent.click(document.querySelector('.logo-tiny')!);
    await settle();
    fireEvent.click(screen.getByText('Resume Game'));
    await settle();
    expect(screen.queryByText(/Host/)).not.toBeInTheDocument();
  });

  test('starting a new game forgets the old room and host', async () => {
    renderApp();
    await startHostedGame();
    const oldCode = loadRoomCode()!;
    fireEvent.click(document.querySelector('.logo-tiny')!);
    await settle();

    fireEvent.click(screen.getByText('Setup New Game'));
    fireEvent.click(screen.getByText('Next'));
    fireEvent.click(screen.getByText('Next'));
    await settle();
    expect(roomCode()).not.toBe(oldCode);
    fireEvent.click(screen.getByText('Play on this screen'));
    await settle();
    expect(loadRoomCode()).toBeNull();
    expect(loadAcceptedHostToken()).toBeNull();
  });
});
