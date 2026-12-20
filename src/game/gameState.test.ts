import {
  GameAction,
  IGameState,
  activeScoopTeam,
  answeredCells,
  assignSpecialSquares,
  beginGameState,
  gameReducer,
  makeScoopOrder,
  nextScoopTeam,
  questionRow
} from './gameState';
import { Category } from '../QuestionSets';
import { GameConfig } from '../GameConfig';

const teams = ['A', 'B', 'C'];
const rr: GameConfig = { questionSetId: '2026-1', flowType: 'roundRobin' };
const buzzer: GameConfig = { questionSetId: '2026-1', flowType: 'buzzer' };

function makeCategories(): Category[] {
  const row = (points: number, extra = {}) => ({ points, question: `Q${points}`, size: '1em', answer: `A${points}`, ...extra });
  return [
    { name: 'One', rows: [row(100), row(200, { special: 'NAUGHTY', specialPoints: -100 }), row(300, { special: 'NICE', specialPoints: 150 })] },
    { name: 'Two', rows: [row(100), row(200), row(300)] },
  ];
}

function makeState(overrides: Partial<IGameState> = {}): IGameState {
  return { categories: makeCategories(), pointSum: [0, 0, 0], currentTeamTurn: 0, nextTeamTurn: 1, ...overrides };
}

function run(state: IGameState, config: GameConfig, ...actions: GameAction[]): IGameState {
  return actions.reduce((s, a) => gameReducer(s, a, config, teams), state);
}

const open = (catI: number, rowI: number, scoopOrder = [2, 1]): GameAction => ({ type: 'openQuestion', catI, rowI, scoopOrder });

describe('openQuestion', () => {
  test('opens a plain question straight into asking', () => {
    const s = run(makeState(), rr, open(0, 0));
    expect(s.question).toEqual({
      categoryI: 0,
      rowI: 0,
      phase: 'asking',
      rr: { scoopOrder: [2, 1], scoopPos: -1, scoopedBy: null },
      buzzer: { winner: null, wrongTeams: [] },
      specialOtherTeam: null
    });
    expect(questionRow(s)?.question).toBe('Q100');
  });

  test('a NAUGHTY/NICE question starts on the special card until dismissed', () => {
    let s = run(makeState(), rr, open(0, 1));
    expect(s.question?.phase).toBe('special');
    // Nothing else works while the card is up.
    expect(run(s, rr, { type: 'rrCorrect' })).toBe(s);
    expect(run(s, rr, { type: 'revealAnswer' })).toBe(s);
    s = run(s, rr, { type: 'dismissSpecial' });
    expect(s.question?.phase).toBe('asking');
  });

  test('dismissSpecial is a no-op once asking', () => {
    const s = run(makeState(), rr, open(0, 0));
    expect(run(s, rr, { type: 'dismissSpecial' })).toBe(s);
  });

  test('ignores a second open while a question is up, and cells that do not exist', () => {
    const s = run(makeState(), rr, open(0, 0));
    expect(run(s, rr, open(1, 1))).toBe(s);
    const fresh = makeState();
    expect(run(fresh, rr, open(9, 0))).toBe(fresh);
    expect(run(fresh, rr, open(0, 9))).toBe(fresh);
  });

  test('ignores a cell that has already been played', () => {
    const played = run(makeState(), rr, open(0, 0), { type: 'rrCorrect' }, { type: 'closeQuestion' });
    expect(played.categories[0].rows[0].points).toBeNull();
    expect(run(played, rr, open(0, 0))).toBe(played);
    expect(run(played, buzzer, open(0, 0))).toBe(played);
  });

  test('does not mutate the previous state', () => {
    const before = makeState();
    const snapshot = structuredClone(before);
    run(before, rr, open(0, 0), { type: 'rrCorrect' }, { type: 'closeQuestion' });
    expect(before).toEqual(snapshot);
  });
});

describe('round robin', () => {
  test('correct from the original team gives them the points and passes the flag', () => {
    const s = run(makeState(), rr, open(0, 0), { type: 'rrCorrect' });
    expect(s.question?.phase).toBe('answer');
    expect(s.question?.rr.scoopedBy).toBe(0);

    const closed = run(s, rr, { type: 'closeQuestion' });
    expect(closed.question).toBeUndefined();
    expect(closed.pointSum).toEqual([100, 0, 0]);
    expect(closed.categories[0].rows[0].points).toBeNull();
    expect(closed.currentTeamTurn).toBe(1);
    expect(closed.nextTeamTurn).toBe(2);
  });

  test('incorrect hands the question to each scooper in order, once each', () => {
    let s = run(makeState(), rr, open(0, 0, [2, 1]));
    expect(activeScoopTeam(s.question!, s.currentTeamTurn)).toBe(0);
    expect(nextScoopTeam(s.question!)).toBe(2);

    s = run(s, rr, { type: 'rrIncorrect' });
    expect(s.question?.phase).toBe('asking');
    expect(activeScoopTeam(s.question!, s.currentTeamTurn)).toBe(2);
    expect(nextScoopTeam(s.question!)).toBe(1);

    s = run(s, rr, { type: 'rrIncorrect' });
    expect(s.question?.phase).toBe('asking');
    expect(activeScoopTeam(s.question!, s.currentTeamTurn)).toBe(1);
    expect(nextScoopTeam(s.question!)).toBeUndefined();
  });

  test('a scooper who is correct gets the points, and the flag still moves on from the original team', () => {
    const s = run(makeState(), rr, open(0, 0, [2, 1]), { type: 'rrIncorrect' }, { type: 'rrCorrect' });
    expect(s.question?.rr.scoopedBy).toBe(2);
    const closed = run(s, rr, { type: 'closeQuestion' });
    expect(closed.pointSum).toEqual([0, 0, 100]);
    expect(closed.currentTeamTurn).toBe(1);
    expect(closed.nextTeamTurn).toBe(2);
  });

  test('everyone wrong: answer is revealed, nobody scores, flag stays, cell is still cleared', () => {
    let s = run(makeState(), rr, open(0, 0, [2, 1]), { type: 'rrIncorrect' }, { type: 'rrIncorrect' });
    expect(s.question?.phase).toBe('asking');
    s = run(s, rr, { type: 'rrIncorrect' });
    expect(s.question?.phase).toBe('answer');
    expect(s.question?.rr.scoopedBy).toBeNull();

    const closed = run(s, rr, { type: 'closeQuestion' });
    expect(closed.pointSum).toEqual([0, 0, 0]);
    expect(closed.currentTeamTurn).toBe(0);
    expect(closed.nextTeamTurn).toBe(1);
    expect(closed.categories[0].rows[0].points).toBeNull();
  });

  test('incorrect with nobody to scoop (single team) goes straight to the answer', () => {
    const s = run(makeState(), rr, open(0, 0, []), { type: 'rrIncorrect' });
    expect(s.question?.phase).toBe('answer');
    expect(s.question?.rr.scoopedBy).toBeNull();
  });

  test('revealing the answer directly means no points', () => {
    const s = run(makeState(), rr, open(0, 0), { type: 'revealAnswer' });
    expect(s.question?.phase).toBe('answer');
    const closed = run(s, rr, { type: 'closeQuestion' });
    expect(closed.pointSum).toEqual([0, 0, 0]);
    expect(closed.currentTeamTurn).toBe(0);
    expect(closed.categories[0].rows[0].points).toBeNull();
  });

  test('correct/incorrect are ignored once the answer is showing', () => {
    const s = run(makeState(), rr, open(0, 0), { type: 'rrCorrect' });
    expect(run(s, rr, { type: 'rrCorrect' })).toBe(s);
    expect(run(s, rr, { type: 'rrIncorrect' })).toBe(s);
    expect(run(s, rr, { type: 'revealAnswer' })).toBe(s);
  });

  test('flag wraps around the teams', () => {
    const s = run(makeState({ currentTeamTurn: 2, nextTeamTurn: 0 }), rr, open(0, 0, [0, 1]), { type: 'rrCorrect' }, { type: 'closeQuestion' });
    expect(s.pointSum).toEqual([0, 0, 100]);
    expect(s.currentTeamTurn).toBe(0);
    expect(s.nextTeamTurn).toBe(1);
  });

  test('buzzer actions are ignored', () => {
    const s = run(makeState(), rr, open(0, 0));
    expect(run(s, rr, { type: 'buzzAward', team: 1 })).toBe(s);
    expect(run(s, rr, { type: 'buzzToggleWrong', team: 1 })).toBe(s);
  });
});

describe('buzzer', () => {
  test('awarding a team gives them the points and the flag', () => {
    const s = run(makeState(), buzzer, open(0, 0), { type: 'buzzAward', team: 2 });
    expect(s.question?.phase).toBe('answer');
    expect(s.question?.buzzer.winner).toBe(2);

    const closed = run(s, buzzer, { type: 'closeQuestion' });
    expect(closed.pointSum).toEqual([0, 0, 100]);
    expect(closed.currentTeamTurn).toBe(2);
    expect(closed.nextTeamTurn).toBe(0);
    expect(closed.categories[0].rows[0].points).toBeNull();
  });

  test('wrong teams toggle on and off, and do not stop a team being awarded', () => {
    let s = run(makeState(), buzzer, open(0, 0), { type: 'buzzToggleWrong', team: 1 }, { type: 'buzzToggleWrong', team: 2 });
    expect(s.question?.buzzer.wrongTeams).toEqual([1, 2]);
    s = run(s, buzzer, { type: 'buzzToggleWrong', team: 1 });
    expect(s.question?.buzzer.wrongTeams).toEqual([2]);
    expect(s.question?.phase).toBe('asking');

    s = run(s, buzzer, { type: 'buzzAward', team: 2 }, { type: 'closeQuestion' });
    expect(s.pointSum).toEqual([0, 0, 100]);
  });

  test('revealing with no winner means no points and the flag stays', () => {
    const s = run(makeState(), buzzer, open(0, 0), { type: 'revealAnswer' }, { type: 'closeQuestion' });
    expect(s.pointSum).toEqual([0, 0, 0]);
    expect(s.currentTeamTurn).toBe(0);
    expect(s.categories[0].rows[0].points).toBeNull();
  });

  test('awarding after the reveal, or changing the award, works', () => {
    const s = run(makeState(), buzzer, open(0, 0), { type: 'revealAnswer' }, { type: 'buzzAward', team: 0 }, { type: 'buzzAward', team: 1 }, { type: 'closeQuestion' });
    expect(s.pointSum).toEqual([0, 100, 0]);
    expect(s.currentTeamTurn).toBe(1);
  });

  test('ignores teams that do not exist and round robin actions', () => {
    const s = run(makeState(), buzzer, open(0, 0));
    expect(run(s, buzzer, { type: 'buzzAward', team: 3 })).toBe(s);
    expect(run(s, buzzer, { type: 'buzzAward', team: -1 })).toBe(s);
    expect(run(s, buzzer, { type: 'buzzToggleWrong', team: 7 })).toBe(s);
    expect(run(s, buzzer, { type: 'rrCorrect' })).toBe(s);
    expect(run(s, buzzer, { type: 'rrIncorrect' })).toBe(s);
  });
});

describe('NAUGHTY / NICE', () => {
  test('NAUGHTY takes points off the picked team and clamps at 0', () => {
    // Row 1 of category 0 is NAUGHTY (-100)
    const base = makeState({ pointSum: [0, 30, 500] });
    const s = run(base, buzzer, open(0, 1), { type: 'dismissSpecial' }, { type: 'buzzAward', team: 0 }, { type: 'pickSpecialTeam', team: 1 }, { type: 'closeQuestion' });
    expect(s.pointSum).toEqual([200, 0, 500]); // B: 30 - 100 clamps to 0
    expect(s.currentTeamTurn).toBe(0);
  });

  test('NAUGHTY removes the full amount when the team can afford it', () => {
    const base = makeState({ pointSum: [0, 0, 500] });
    const s = run(base, buzzer, open(0, 1), { type: 'dismissSpecial' }, { type: 'buzzAward', team: 0 }, { type: 'pickSpecialTeam', team: 2 }, { type: 'closeQuestion' });
    expect(s.pointSum).toEqual([200, 0, 400]);
  });

  test('NICE adds points to the picked team in round robin', () => {
    // Row 2 of category 0 is NICE (+150)
    const s = run(makeState(), rr, open(0, 2), { type: 'dismissSpecial' }, { type: 'rrCorrect' }, { type: 'pickSpecialTeam', team: 2 }, { type: 'closeQuestion' });
    expect(s.pointSum).toEqual([300, 0, 150]);
    expect(s.currentTeamTurn).toBe(1);
  });

  test('the team that answered cannot be picked', () => {
    const s = run(makeState(), rr, open(0, 2), { type: 'dismissSpecial' }, { type: 'rrCorrect' });
    expect(run(s, rr, { type: 'pickSpecialTeam', team: 0 })).toBe(s);
  });

  test('picking needs a winner, a special square, and the answer showing', () => {
    // asking phase
    const asking = run(makeState(), rr, open(0, 2), { type: 'dismissSpecial' });
    expect(run(asking, rr, { type: 'pickSpecialTeam', team: 1 })).toBe(asking);
    // answer shown but nobody won
    const noWinner = run(asking, rr, { type: 'revealAnswer' });
    expect(run(noWinner, rr, { type: 'pickSpecialTeam', team: 1 })).toBe(noWinner);
    // not a special square
    const plain = run(makeState(), rr, open(0, 0), { type: 'rrCorrect' });
    expect(run(plain, rr, { type: 'pickSpecialTeam', team: 1 })).toBe(plain);
  });

  test('re-awarding in buzzer mode clears a pick that is now the winner', () => {
    let s = run(makeState(), buzzer, open(0, 2), { type: 'dismissSpecial' }, { type: 'buzzAward', team: 0 }, { type: 'pickSpecialTeam', team: 1 });
    expect(s.question?.specialOtherTeam).toBe(1);
    s = run(s, buzzer, { type: 'buzzAward', team: 1 });
    expect(s.question?.specialOtherTeam).toBeNull();
    // keeps the pick when the new winner is somebody else
    s = run(s, buzzer, { type: 'pickSpecialTeam', team: 2 }, { type: 'buzzAward', team: 0 });
    expect(s.question?.specialOtherTeam).toBe(2);
  });

  test('no pick means only the answering team scores', () => {
    const s = run(makeState(), rr, open(0, 2), { type: 'dismissSpecial' }, { type: 'rrCorrect' }, { type: 'closeQuestion' });
    expect(s.pointSum).toEqual([300, 0, 0]);
  });

  test('a pick is ignored when nobody scored', () => {
    const s = run(makeState({ pointSum: [0, 50, 0] }), buzzer, open(0, 2), { type: 'dismissSpecial' }, { type: 'revealAnswer' }, { type: 'closeQuestion' });
    expect(s.pointSum).toEqual([0, 50, 0]);
  });
});

describe('closeQuestion', () => {
  test('is a no-op with no question open', () => {
    const s = makeState();
    expect(run(s, rr, { type: 'closeQuestion' })).toBe(s);
  });

  test('closing early ("no winner") clears the cell without scoring', () => {
    const s = run(makeState(), rr, open(1, 0), { type: 'closeQuestion' });
    expect(s.question).toBeUndefined();
    expect(s.pointSum).toEqual([0, 0, 0]);
    expect(s.categories[1].rows[0].points).toBeNull();
    expect(s.categories[0].rows[0].points).toBe(100);
  });

  test('only the played cell changes', () => {
    const s = run(makeState(), rr, open(1, 1), { type: 'rrCorrect' }, { type: 'closeQuestion' });
    expect(answeredCells(s.categories)).toEqual([{ cat: 1, i: 1 }]);
  });
});

describe('helpers', () => {
  test('makeScoopOrder lists every other team exactly once', () => {
    for (let current = 0; current < 4; current++) {
      const order = makeScoopOrder(4, current);
      expect([...order].sort()).toEqual([0, 1, 2, 3].filter(t => t !== current));
    }
    expect(makeScoopOrder(1, 0)).toEqual([]);
  });

  test('makeScoopOrder uses the supplied random source', () => {
    expect(makeScoopOrder(4, 0, () => 0)).toEqual([2, 3, 1]);
    expect(makeScoopOrder(4, 0, () => 0.999)).toEqual([1, 2, 3]);
  });

  test('beginGameState zeroes scores and assigns 2 NAUGHTY and 2 NICE on 200-400 squares', () => {
    const categories: Category[] = Array.from({ length: 5 }, (_, c) => ({
      name: `C${c}`,
      rows: [100, 200, 300, 400, 500].map(points => ({ points, question: 'q', size: '1em', answer: 'a' }))
    }));
    const s = beginGameState(categories, teams, 1, 2);
    expect(s.pointSum).toEqual([0, 0, 0]);
    expect(s.currentTeamTurn).toBe(1);
    expect(s.nextTeamTurn).toBe(2);

    const specials = categories.flatMap(c => c.rows.map((r, i) => ({ r, i }))).filter(x => x.r.special);
    expect(specials).toHaveLength(4);
    expect(specials.filter(x => x.r.special === 'NAUGHTY')).toHaveLength(2);
    expect(specials.filter(x => x.r.special === 'NICE')).toHaveLength(2);
    specials.forEach(({ r, i }) => {
      expect([1, 2, 3]).toContain(i);
      const half = Math.floor(r.points! / 2);
      expect(r.specialPoints).toBe(r.special === 'NAUGHTY' ? -half : half);
    });
  });

  test('assignSpecialSquares copes with a board that is too small for 4 squares', () => {
    const categories: Category[] = [{ name: 'Only', rows: [100, 200, 300, 400, 500].map(points => ({ points, question: 'q', size: '1em', answer: 'a' })) }];
    assignSpecialSquares(categories);
    // Only rows 200-400 are eligible, so just 3 squares exist: 2 NAUGHTY + 1 NICE.
    expect(categories[0].rows.filter(r => r.special)).toHaveLength(3);
    expect(categories[0].rows[0].special).toBeUndefined();
    expect(categories[0].rows[4].special).toBeUndefined();
  });

  test('answeredCells lists cells with null points', () => {
    const categories = makeCategories();
    categories[1].rows[2].points = null;
    categories[0].rows[0].points = null;
    expect(answeredCells(categories)).toEqual([{ cat: 0, i: 0 }, { cat: 1, i: 2 }]);
  });
});
