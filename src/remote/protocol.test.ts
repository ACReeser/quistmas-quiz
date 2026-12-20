import {
  GameAction,
  IGameState,
  gameReducer
} from '../game/gameState';
import { GameConfig } from '../GameConfig';
import { Category } from '../QuestionSets';
import {
  HostSnapshot,
  Msg,
  PROTOCOL_VERSION,
  RemoteAction,
  decodeMessage,
  encodeMessage,
  isHostSnapshot,
  parseMessage,
  parseRemoteAction,
  toGameAction
} from './protocol';
import { buildSnapshot } from './snapshot';

const teams = ['A', 'B', 'C'];
const rr: GameConfig = { questionSetId: '2024-1', flowType: 'roundRobin' };

function makeGame(): IGameState {
  const row = (points: number, extra = {}) => ({ points, question: `Q${points}`, size: '2em', answer: `A${points}`, ...extra });
  const categories: Category[] = [
    { name: 'One', rows: [row(100), row(200, { special: 'NAUGHTY', specialPoints: -100, imgSrc: '/x.png' })] },
    { name: 'Two', rows: [row(100), row(200)] }
  ];
  return { categories, pointSum: [0, 50, 0], currentTeamTurn: 1, nextTeamTurn: 2 };
}

describe('every message round-trips through the wire format', () => {
  const game = makeGame();
  const opened = gameReducer(game, { type: 'openQuestion', catI: 0, rowI: 1, scoopOrder: [0, 2] }, rr, teams);
  const snapshot = buildSnapshot({ status: 'playing', teams, config: rr, game: opened });

  const actions: RemoteAction[] = [
    { type: 'openQuestion', catI: 1, rowI: 2 },
    { type: 'dismissSpecial' },
    { type: 'rrCorrect' },
    { type: 'rrIncorrect' },
    { type: 'revealAnswer' },
    { type: 'buzzAward', team: 2 },
    { type: 'buzzToggleWrong', team: 0 },
    { type: 'pickSpecialTeam', team: 1 },
    { type: 'closeQuestion' }
  ];
  const messages: Msg[] = [
    { v: 1, type: 'hello', hostToken: 'abc-123' },
    { v: 1, type: 'startGame' },
    { v: 1, type: 'welcome' },
    { v: 1, type: 'rejected', reason: 'host-taken' },
    { v: 1, type: 'snapshot', snapshot },
    { v: 1, type: 'snapshot', snapshot: buildSnapshot({ status: 'lobby', teams, config: rr }) },
    ...actions.map((action): Msg => ({ v: 1, type: 'action', action }))
  ];

  test.each(messages.map(m => [m.type === 'action' ? `action:${m.action.type}` : m.type, m] as const))('%s', (_name, msg) => {
    expect(decodeMessage(encodeMessage(msg))).toEqual(msg);
  });
});

describe('parseMessage rejects bad input', () => {
  test.each([
    ['not an object', 'hi'],
    ['null', null],
    ['an array', []],
    ['no version', { type: 'startGame' }],
    ['wrong version', { v: 2, type: 'startGame' }],
    ['unknown type', { v: 1, type: 'explode' }],
    ['hello with no token', { v: 1, type: 'hello' }],
    ['hello with an empty token', { v: 1, type: 'hello', hostToken: '' }],
    ['hello with a non-string token', { v: 1, type: 'hello', hostToken: 5 }],
    ['hello with a huge token', { v: 1, type: 'hello', hostToken: 'x'.repeat(129) }],
    ['action with no action', { v: 1, type: 'action' }],
    ['action of an unknown kind', { v: 1, type: 'action', action: { type: 'setScore', team: 0 } }],
    ['rejected with another reason', { v: 1, type: 'rejected', reason: 'because' }],
    ['snapshot with no body', { v: 1, type: 'snapshot' }]
  ])('%s', (_name, raw) => {
    expect(parseMessage(raw)).toBeNull();
  });

  test('decodeMessage drops non-strings and bad JSON', () => {
    expect(decodeMessage({ v: 1, type: 'startGame' })).toBeNull();
    expect(decodeMessage('{nope')).toBeNull();
    expect(decodeMessage('')).toBeNull();
    expect(decodeMessage(undefined)).toBeNull();
  });
});

describe('parseRemoteAction', () => {
  test('strips fields the phone is not allowed to set', () => {
    const parsed = parseRemoteAction({ type: 'openQuestion', catI: 1, rowI: 2, scoopOrder: [1, 0], extra: true });
    expect(parsed).toEqual({ type: 'openQuestion', catI: 1, rowI: 2 });
    expect(parseRemoteAction({ type: 'rrCorrect', pointSum: [999] })).toEqual({ type: 'rrCorrect' });
  });

  test.each([
    ['fractional index', { type: 'openQuestion', catI: 1.5, rowI: 0 }],
    ['negative index', { type: 'openQuestion', catI: -1, rowI: 0 }],
    ['string index', { type: 'openQuestion', catI: '1', rowI: 0 }],
    ['missing index', { type: 'openQuestion', catI: 1 }],
    ['absurd index', { type: 'openQuestion', catI: 1e9, rowI: 0 }],
    ['team as string', { type: 'buzzAward', team: '1' }],
    ['negative team', { type: 'pickSpecialTeam', team: -1 }],
    ['NaN team', { type: 'buzzToggleWrong', team: NaN }],
    ['not an object', 'rrCorrect']
  ])('rejects %s', (_name, raw) => {
    expect(parseRemoteAction(raw)).toBeNull();
  });

  test('startGame is its own message, not an action', () => {
    expect(parseRemoteAction({ type: 'startGame' })).toBeNull();
  });
});

describe('toGameAction', () => {
  test('openQuestion gets a scoop order made by the TV', () => {
    const make = vi.fn(() => [2, 0]);
    expect(toGameAction({ type: 'openQuestion', catI: 1, rowI: 3 }, make)).toEqual({
      type: 'openQuestion', catI: 1, rowI: 3, scoopOrder: [2, 0]
    });
    expect(make).toHaveBeenCalledTimes(1);
  });

  test('other actions pass through untouched and do not call the scoop maker', () => {
    const make = vi.fn(() => [1]);
    const action: GameAction = { type: 'buzzAward', team: 1 };
    expect(toGameAction(action as RemoteAction, make)).toBe(action);
    expect(make).not.toHaveBeenCalled();
  });
});

describe('buildSnapshot', () => {
  test('lobby: no board, zero scores, no question', () => {
    const s = buildSnapshot({ status: 'lobby', teams, config: rr });
    expect(s.status).toBe('lobby');
    expect(s.scores).toEqual([0, 0, 0]);
    expect(s.board).toEqual([]);
    expect(s.question).toBeUndefined();
    expect(s.setTitle).toBe('2024 Set 1');
    expect(s.flowType).toBe('roundRobin');
    expect(isHostSnapshot(s)).toBe(true);
  });

  test('playing: board shows remaining cells and host-only special markers', () => {
    const game = makeGame();
    game.categories[1].rows[0].points = null;
    const s = buildSnapshot({ status: 'playing', teams, config: rr, game });
    expect(s.scores).toEqual([0, 50, 0]);
    expect(s.currentTeamTurn).toBe(1);
    expect(s.nextTeamTurn).toBe(2);
    expect(s.board).toEqual([
      { name: 'One', cells: [{ points: 100 }, { points: 200, special: 'NAUGHTY' }] },
      { name: 'Two', cells: [{ points: null }, { points: 200 }] }
    ]);
    expect(s.question).toBeUndefined();
  });

  test('an open question includes the answer, even before it is revealed', () => {
    const game = gameReducer(makeGame(), { type: 'openQuestion', catI: 0, rowI: 1, scoopOrder: [0, 2] }, rr, teams);
    const s = buildSnapshot({ status: 'playing', teams, config: rr, game });
    expect(game.question?.phase).toBe('special'); // the TV hasn't shown the answer
    expect(s.question).toMatchObject({
      text: 'Q200',
      answer: 'A200',
      size: '2em',
      imgSrc: '/x.png',
      special: 'NAUGHTY',
      specialPoints: -100,
      flow: { categoryI: 0, rowI: 1, phase: 'special' }
    });
    expect(isHostSnapshot(s)).toBe(true);
  });

  test('optional question fields are omitted when absent', () => {
    const game = gameReducer(makeGame(), { type: 'openQuestion', catI: 1, rowI: 1, scoopOrder: [] }, rr, teams);
    const q = buildSnapshot({ status: 'playing', teams, config: rr, game }).question!;
    expect(q).not.toHaveProperty('imgSrc');
    expect(q).not.toHaveProperty('special');
    expect(q).not.toHaveProperty('specialPoints');
  });

  test('the flow in a snapshot is a copy of the TV state, not a live reference to the question list', () => {
    const game = gameReducer(makeGame(), { type: 'openQuestion', catI: 0, rowI: 0, scoopOrder: [0, 2] }, rr, teams);
    const decoded = decodeMessage(encodeMessage({ v: 1, type: 'snapshot', snapshot: buildSnapshot({ status: 'playing', teams, config: rr, game }) }));
    expect(decoded?.type === 'snapshot' && decoded.snapshot.question?.flow).toEqual(game.question);
  });
});

describe('isHostSnapshot', () => {
  const valid = (): HostSnapshot => buildSnapshot({ status: 'playing', teams, config: rr, game: makeGame() });

  test('accepts a real snapshot', () => {
    expect(isHostSnapshot(valid())).toBe(true);
  });

  test.each<[string, (s: any) => void]>([
    ['bad status', s => { s.status = 'paused'; }],
    ['teams not strings', s => { s.teams = [1, 2]; }],
    ['scores not numbers', s => { s.scores = ['0']; }],
    ['bad flow type', s => { s.flowType = 'chaos'; }],
    ['board cell with a bad special', s => { s.board[0].cells[0].special = 'MEAN'; }],
    ['board cell with string points', s => { s.board[0].cells[0].points = '100'; }],
    ['board not an array', s => { s.board = {}; }],
    ['question missing its flow', s => { s.question = { text: 'q', answer: 'a', size: '1em' }; }],
    ['question flow with a bad phase', s => {
      s.question = { text: 'q', answer: 'a', size: '1em', flow: { categoryI: 0, rowI: 0, phase: 'dancing', rr: { scoopOrder: [], scoopPos: -1, scoopedBy: null }, buzzer: { winner: null, wrongTeams: [] }, specialOtherTeam: null } };
    }]
  ])('rejects %s', (_name, mutate) => {
    const s = valid();
    mutate(s);
    expect(isHostSnapshot(s)).toBe(false);
  });
});

test('PROTOCOL_VERSION matches the literal in the message types', () => {
  expect(PROTOCOL_VERSION).toBe(1);
});
