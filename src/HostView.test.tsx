import React from 'react';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import HostView from './HostView';
import HostJoin from './HostJoin';
import { beginGameState, gameReducer, IGameState } from './game/gameState';
import { GameConfig } from './GameConfig';
import { getQuestionSet } from './QuestionSets';
import { HostSnapshot, RemoteAction } from './remote/protocol';
import { buildSnapshot } from './remote/snapshot';

const teams = ['Reds', 'Greens', 'Blues'];
const rrConfig: GameConfig = { questionSetId: '2026-1', flowType: 'roundRobin' };
const buzzerConfig: GameConfig = { ...rrConfig, flowType: 'buzzer' };

function newGame(): IGameState {
  const categories = JSON.parse(JSON.stringify(getQuestionSet('2026-1').categories));
  return beginGameState(categories, teams);
}

// Finds a plain-text cell that is (or isn't) a NAUGHTY/NICE square.
function findCell(game: IGameState, special: boolean) {
  for (let catI = 0; catI < game.categories.length; catI++) {
    for (let rowI = 0; rowI < game.categories[catI].rows.length; rowI++) {
      const row = game.categories[catI].rows[rowI];
      if ((row.special != null) === special && (special || (/^[\x20-\x7E]+$/.test(row.question) && row.imgSrc == null))) return { catI, rowI };
    }
  }
  throw new Error('no such cell');
}

function open(game: IGameState, config: GameConfig, catI: number, rowI: number) {
  return gameReducer(game, { type: 'openQuestion', catI, rowI, scoopOrder: [1, 2] }, config, teams);
}

const snap = (game: IGameState, config = rrConfig) => buildSnapshot({ status: 'playing', teams, config, game });

function setup(snapshot: HostSnapshot, online = true) {
  const actions: RemoteAction[] = [];
  const onStartGame = vi.fn();
  const onLeave = vi.fn();
  const view = render(
    <HostView
      snapshot={snapshot}
      code="BCDF"
      online={online}
      onAction={a => actions.push(a)}
      onStartGame={onStartGame}
      onLeave={onLeave}
    />
  );
  return { actions, onStartGame, onLeave, ...view };
}

afterEach(cleanup);

describe('header', () => {
  test('shows the room code, scores and who has the flag', () => {
    const game = newGame();
    game.pointSum = [100, 0, 300];
    game.currentTeamTurn = 2;
    setup(snap(game));
    expect(screen.getByLabelText('Room code')).toHaveTextContent('BCDF');
    const scores = screen.getByLabelText('Scores');
    expect(scores).toHaveTextContent('Reds 100');
    expect(scores).toHaveTextContent('Blues 300 🏁');
    expect(scores).not.toHaveTextContent('Reds 100 🏁');
  });

  test('the dot shows whether the TV is reachable', () => {
    const { rerender } = setup(snap(newGame()), true);
    expect(screen.getByRole('img', { name: 'Connected' })).toBeInTheDocument();
    rerender(
      <HostView snapshot={snap(newGame())} code="BCDF" online={false} onAction={() => {}} onStartGame={() => {}} onLeave={() => {}} />
    );
    expect(screen.getByRole('img', { name: 'Reconnecting' })).toBeInTheDocument();
  });

  test('Leave goes back', () => {
    const { onLeave } = setup(snap(newGame()));
    fireEvent.click(screen.getByText('Leave'));
    expect(onLeave).toHaveBeenCalled();
  });

  test('has the rotate overlay for portrait (shown by CSS, not JS)', () => {
    setup(snap(newGame()));
    expect(document.querySelector('.host-rotate-overlay')).toHaveTextContent('Rotate your phone');
  });
});

describe('lobby', () => {
  test('Start Game asks the TV to begin', () => {
    const { onStartGame } = setup(buildSnapshot({ status: 'lobby', teams, config: rrConfig }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Start Game'));
    expect(onStartGame).toHaveBeenCalledTimes(1);
  });
});

describe('board', () => {
  test('tapping a square asks first, and only then opens the question', () => {
    const game = newGame();
    const { actions } = setup(snap(game));
    const cell = game.categories[1].rows[2];
    fireEvent.click(screen.getByLabelText(new RegExp(`^${game.categories[1].name} ${cell.points}`)));
    expect(actions).toEqual([]);
    expect(screen.getByRole('dialog')).toHaveTextContent(`${game.categories[1].name} for ${cell.points}?`);
    fireEvent.click(screen.getByText('Open question'));
    expect(actions).toEqual([{ type: 'openQuestion', catI: 1, rowI: 2 }]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('cancelling sends nothing', () => {
    const game = newGame();
    const { actions } = setup(snap(game));
    fireEvent.click(screen.getAllByLabelText(new RegExp(`^${game.categories[0].name} `, 'i'))[0]);
    fireEvent.click(screen.getByText('Cancel'));
    expect(actions).toEqual([]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('played squares are not buttons, and special squares are marked for the host', () => {
    const game = newGame();
    game.categories[0].rows[0].points = null;
    setup(snap(game));
    const total = game.categories.reduce((n, c) => n + c.rows.length, 0);
    expect(screen.getAllByRole('button').filter(b => b.className.includes('host-cell'))).toHaveLength(total - 1);
    expect(document.querySelectorAll('.host-cell-mark')).toHaveLength(4);
  });

  test('the confirmation goes away if that square gets played meanwhile', () => {
    const game = newGame();
    const { rerender } = setup(snap(game));
    fireEvent.click(screen.getByLabelText(new RegExp(`^${game.categories[0].name} ${game.categories[0].rows[0].points}`)));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    const played = newGame();
    played.categories = game.categories.map((c, i) =>
      i === 0 ? { ...c, rows: c.rows.map((r, j) => (j === 0 ? { ...r, points: null } : r)) } : c
    );
    rerender(
      <HostView snapshot={snap(played)} code="BCDF" online onAction={() => {}} onStartGame={() => {}} onLeave={() => {}} />
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('round robin question', () => {
  function question(catI?: number, rowI?: number) {
    const game = newGame();
    const cell = catI === undefined ? findCell(game, false) : { catI, rowI: rowI! };
    return { game: open(game, rrConfig, cell.catI, cell.rowI), cell };
  }

  test('shows the question and, always, the answer', () => {
    const { game, cell } = question();
    setup(snap(game));
    const row = game.categories[cell.catI].rows[cell.rowI];
    expect(screen.getByLabelText('Question and answer')).toHaveTextContent(row.question);
    expect(screen.getByLabelText('Question and answer')).toHaveTextContent(row.answer);
  });

  test('says who is up and who the scoop goes to', () => {
    const { game } = question();
    setup(snap(game));
    expect(screen.getByLabelText('Controls')).toHaveTextContent('Up: Reds');
    expect(screen.getByLabelText('Controls')).toHaveTextContent('If wrong: scoop to Greens');
  });

  test('Correct / Incorrect / Reveal / No winner send the matching actions', () => {
    const { game } = question();
    const { actions } = setup(snap(game));
    fireEvent.click(screen.getByText(/Correct/));
    fireEvent.click(screen.getByText(/Incorrect/));
    fireEvent.click(screen.getByText('Reveal answer on TV'));
    fireEvent.click(screen.getByText('No winner · Back to Board'));
    expect(actions.map(a => a.type)).toEqual(['rrCorrect', 'rrIncorrect', 'revealAnswer', 'closeQuestion']);
  });

  test('after a wrong answer the scoop team is up, and the last one has no one behind them', () => {
    const { game } = question();
    const scooping = gameReducer(game, { type: 'rrIncorrect' }, rrConfig, teams);
    const { unmount } = setup(snap(scooping));
    expect(screen.getByLabelText('Controls')).toHaveTextContent('Scoop: Greens');
    expect(screen.getByLabelText('Controls')).toHaveTextContent('If wrong: scoop to Blues');
    unmount();
    const last = gameReducer(scooping, { type: 'rrIncorrect' }, rrConfig, teams);
    setup(snap(last));
    expect(screen.getByLabelText('Controls')).toHaveTextContent('Scoop: Blues');
    expect(screen.getByLabelText('Controls')).toHaveTextContent('If wrong: nobody scores');
  });

  test('once answered it shows the winner and the points, and goes back to the board', () => {
    const { game, cell } = question();
    const answered = gameReducer(game, { type: 'rrCorrect' }, rrConfig, teams);
    const { actions } = setup(snap(answered));
    const points = game.categories[cell.catI].rows[cell.rowI].points;
    expect(screen.getByLabelText('Controls')).toHaveTextContent(`✅ Reds +${points}`);
    expect(screen.queryByText('Reveal answer on TV')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Back to Board'));
    expect(actions).toEqual([{ type: 'closeQuestion' }]);
  });

  test('a question nobody got says so', () => {
    let { game } = question();
    for (let i = 0; i < 3; i++) game = gameReducer(game, { type: 'rrIncorrect' }, rrConfig, teams);
    setup(snap(game));
    expect(screen.getByLabelText('Controls')).toHaveTextContent('Nobody scored');
    expect(screen.getByText('No winner · Back to Board')).toBeInTheDocument();
  });
});

describe('NAUGHTY / NICE', () => {
  const special = () => {
    const game = newGame();
    const cell = findCell(game, true);
    return { game: open(game, rrConfig, cell.catI, cell.rowI), cell };
  };

  test('shows the badge and lets the host skip the card on the TV', () => {
    const { game } = special();
    const { actions } = setup(snap(game));
    expect(screen.getByLabelText('Question and answer')).toHaveTextContent(/NAUGHTY|NICE/);
    expect(screen.queryByText(/Correct/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Skip card'));
    expect(actions).toEqual([{ type: 'dismissSpecial' }]);
  });

  test('after an answer, picks the other team (not the winner)', () => {
    const { game } = special();
    let g = gameReducer(game, { type: 'dismissSpecial' }, rrConfig, teams);
    g = gameReducer(g, { type: 'rrCorrect' }, rrConfig, teams);
    const { actions } = setup(snap(g));
    const picker = document.querySelector('.special-picker')!;
    expect(picker).toBeInTheDocument();
    expect(picker.textContent).not.toContain('Reds');
    fireEvent.click(within(picker as HTMLElement).getByText('Greens'));
    expect(actions).toEqual([{ type: 'pickSpecialTeam', team: 1 }]);
  });

  test('no picker until someone has scored', () => {
    const { game } = special();
    let g = gameReducer(game, { type: 'dismissSpecial' }, rrConfig, teams);
    for (let i = 0; i < 3; i++) g = gameReducer(g, { type: 'rrIncorrect' }, rrConfig, teams);
    setup(snap(g));
    expect(document.querySelector('.special-picker')).not.toBeInTheDocument();
  });
});

describe('buzzer question', () => {
  function buzzer() {
    const game = newGame();
    const cell = findCell(game, false);
    return open(game, buzzerConfig, cell.catI, cell.rowI);
  }

  test('awards a team, and marks teams wrong', () => {
    const { actions } = setup(snap(buzzer(), buzzerConfig));
    fireEvent.click(screen.getByLabelText('Award Greens'));
    fireEvent.click(screen.getByLabelText('Mark Blues wrong'));
    expect(actions).toEqual([
      { type: 'buzzAward', team: 1 },
      { type: 'buzzToggleWrong', team: 2 }
    ]);
  });

  test('shows locked-out teams and the winner', () => {
    let g = buzzer();
    g = gameReducer(g, { type: 'buzzToggleWrong', team: 2 }, buzzerConfig, teams);
    g = gameReducer(g, { type: 'buzzAward', team: 0 }, buzzerConfig, teams);
    setup(snap(g, buzzerConfig));
    expect(screen.getByLabelText('Mark Blues wrong')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Mark Greens wrong')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByLabelText('Controls')).toHaveTextContent('✅ Reds');
  });

  test('has no round robin buttons', () => {
    setup(snap(buzzer(), buzzerConfig));
    expect(screen.queryByText(/Correct/)).not.toBeInTheDocument();
    expect(screen.getByText('Reveal answer on TV')).toBeInTheDocument();
  });
});

describe('join screen', () => {
  test('Connect stays off until the code is valid, and normalizes what is typed', () => {
    const onConnect = vi.fn();
    render(<HostJoin onConnect={onConnect} onBack={() => {}} />);
    const input = screen.getByLabelText(/room code/i);
    const connect = screen.getByText('Connect');
    expect(connect).toBeDisabled();
    fireEvent.change(input, { target: { value: 'b c' } });
    expect(input).toHaveValue('BC');
    expect(connect).toBeDisabled();
    fireEvent.change(input, { target: { value: 'bcdfgh' } });
    expect(input).toHaveValue('BCDF');
    expect(connect).toBeEnabled();
    fireEvent.click(connect);
    expect(onConnect).toHaveBeenCalledWith('BCDF');
  });

  test('a code with letters that never appear in codes says so and cannot connect', () => {
    const onConnect = vi.fn();
    render(<HostJoin initialCode="ABCD" onConnect={onConnect} onBack={() => {}} />);
    expect(screen.getByText('Connect')).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Codes only use these letters');
  });

  test('starts with the code it was given (from the QR code)', () => {
    render(<HostJoin initialCode="bcdf" onConnect={() => {}} onBack={() => {}} />);
    expect(screen.getByLabelText(/room code/i)).toHaveValue('BCDF');
    expect(screen.getByText('Connect')).toBeEnabled();
  });
});

