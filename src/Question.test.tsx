import { render, screen, fireEvent, act } from '@testing-library/react';
import { vi } from 'vitest';
import Question from './Question';
import BuzzerQuestion from './BuzzerQuestion';
import Game from './Game';
import { SPECIAL_CARD_AUTO_DISMISS_MS } from './SpecialCard';
import { QuestionFlowState } from './game/gameState';
import { QuestionRow } from './QuestionSets';

const teams = ['A', 'B'];
const row: QuestionRow = { points: 200, question: 'What is up?', size: '1em', answer: 'The sky' };
const specialRow: QuestionRow = { ...row, special: 'NICE', specialPoints: 100 };

const flow = (over: Partial<QuestionFlowState> = {}): QuestionFlowState => ({
  categoryI: 0,
  rowI: 0,
  phase: 'asking',
  rr: { scoopOrder: [1], scoopPos: -1, scoopedBy: null },
  buzzer: { winner: null, wrongTeams: [] },
  specialOtherTeam: null,
  ...over
});

const base = { teams, teamScores: [0, 0], currentTeamTurn: 0 };

describe('display-only (showControls=false)', () => {
  test('round robin shows the question and who is up, with no buttons', () => {
    render(<Question {...base} flow={flow()} row={row} dispatch={vi.fn()} showControls={false} />);
    expect(screen.getByText('What is up?')).toBeInTheDocument();
    expect(screen.getByText('Up: A')).toBeInTheDocument();
    expect(screen.getByText('Scoop: B')).toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  test('round robin shows the answer and result, with no picker or buttons', () => {
    render(
      <Question {...base} flow={flow({ phase: 'answer', rr: { scoopOrder: [1], scoopPos: 0, scoopedBy: 1 }, specialOtherTeam: null })}
        row={specialRow} dispatch={vi.fn()} showControls={false} />
    );
    expect(screen.getByText(/A: The sky/)).toBeInTheDocument();
    expect(screen.getByText('Scooped by: B')).toBeInTheDocument();
    expect(screen.queryByText('Pick other team:')).not.toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  test('buzzer shows locked-out teams and the winner without buttons', () => {
    render(
      <BuzzerQuestion {...base} flow={flow({ buzzer: { winner: null, wrongTeams: [1] } })} row={row} dispatch={vi.fn()} showControls={false} />
    );
    expect(screen.getByText('Buzz in!')).toBeInTheDocument();
    expect(screen.getByText('B')).toHaveStyle({ textDecoration: 'line-through' });
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  test('the special card dismisses itself after a couple of seconds', () => {
    vi.useFakeTimers();
    try {
      const dispatch = vi.fn();
      const { rerender } = render(<Question {...base} flow={flow({ phase: 'special' })} row={specialRow} dispatch={dispatch} showControls={false} />);
      expect(screen.getByText('NICE')).toBeInTheDocument();
      // Re-rendering with a fresh dispatch callback must not restart the timer.
      act(() => { vi.advanceTimersByTime(SPECIAL_CARD_AUTO_DISMISS_MS - 500); });
      rerender(<Question {...base} flow={flow({ phase: 'special' })} row={specialRow} dispatch={dispatch} showControls={false} />);
      expect(dispatch).not.toHaveBeenCalled();
      act(() => { vi.advanceTimersByTime(500); });
      expect(dispatch).toHaveBeenCalledWith({ type: 'dismissSpecial' });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('with controls', () => {
  test('buttons dispatch actions', () => {
    const dispatch = vi.fn();
    render(<Question {...base} flow={flow()} row={row} dispatch={dispatch} showControls />);
    fireEvent.click(screen.getByText('Correct ✅'));
    fireEvent.click(screen.getByText('Incorrect ❌'));
    fireEvent.click(screen.getByText('Answer'));
    expect(dispatch.mock.calls.map(c => c[0].type)).toEqual(['rrCorrect', 'rrIncorrect', 'revealAnswer']);
  });

  test('the special card does not auto-dismiss, but a click dismisses it', () => {
    vi.useFakeTimers();
    try {
      const dispatch = vi.fn();
      const { container } = render(<Question {...base} flow={flow({ phase: 'special' })} row={specialRow} dispatch={dispatch} showControls />);
      act(() => { vi.advanceTimersByTime(SPECIAL_CARD_AUTO_DISMISS_MS * 3); });
      expect(dispatch).not.toHaveBeenCalled();
      fireEvent.click(container.querySelector('.special-card')!);
      expect(dispatch).toHaveBeenCalledWith({ type: 'dismissSpecial' });
    } finally {
      vi.useRealTimers();
    }
  });

  test('buzzer buttons dispatch actions', () => {
    const dispatch = vi.fn();
    render(<BuzzerQuestion {...base} flow={flow()} row={row} dispatch={dispatch} showControls />);
    fireEvent.click(screen.getByRole('button', { name: 'Award B' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark A wrong' }));
    expect(dispatch).toHaveBeenNthCalledWith(1, { type: 'buzzAward', team: 1 });
    expect(dispatch).toHaveBeenNthCalledWith(2, { type: 'buzzToggleWrong', team: 0 });
  });
});

describe('Game controlsEnabled', () => {
  beforeEach(() => localStorage.clear());

  test('board cells do nothing when controls are disabled', () => {
    const { container } = render(
      <Game teams={teams} config={{ questionSetId: '2024-1', flowType: 'roundRobin' }} backToMenu={vi.fn()} controlsEnabled={false} />
    );
    fireEvent.click(container.querySelectorAll('td')[0]);
    expect(screen.queryByText(/Up: /)).not.toBeInTheDocument();
    expect(container.querySelector('.modal')).toBeNull();
  });
});

test('clicking a played cell does nothing and does not duplicate it in the saved game', () => {
  localStorage.clear();
  const { container } = render(
    <Game teams={teams} config={{ questionSetId: '2024-1', flowType: 'roundRobin' }} backToMenu={vi.fn()} />
  );
  const cell = container.querySelectorAll('td')[0];
  fireEvent.click(cell);
  fireEvent.click(screen.getByText('Answer'));
  fireEvent.click(screen.getByText('Back to Board'));

  fireEvent.click(cell);
  expect(container.querySelector('.modal')).toBeNull();
  expect(JSON.parse(localStorage.getItem('done')!)).toEqual([{ cat: 0, i: 0 }]);
});

describe('Game persistence', () => {
  beforeEach(() => localStorage.clear());

  test('points and played cells are saved in the existing localStorage format', () => {
    const { container } = render(
      <Game teams={teams} config={{ questionSetId: '2024-1', flowType: 'roundRobin' }} backToMenu={vi.fn()} />
    );
    fireEvent.click(container.querySelectorAll('td')[0]);
    fireEvent.click(screen.getByText('Correct ✅'));
    fireEvent.click(screen.getByText('Back to Board'));
    expect(JSON.parse(localStorage.getItem('points')!)).toEqual([100, 0]);
    expect(JSON.parse(localStorage.getItem('done')!)).toEqual([{ cat: 0, i: 0 }]);
  });

  test('a saved game resumes with its points and played cells', () => {
    localStorage.setItem('points', JSON.stringify([300, 50]));
    localStorage.setItem('done', JSON.stringify([{ cat: 0, i: 0 }]));
    const { container } = render(
      <Game teams={teams} config={{ questionSetId: '2024-1', flowType: 'roundRobin' }} backToMenu={vi.fn()} />
    );
    expect(screen.getByText('300 points')).toBeInTheDocument();
    expect(screen.getByText('50 points')).toBeInTheDocument();
    expect(container.querySelectorAll('td')[0]).toHaveTextContent('');
  });
});
