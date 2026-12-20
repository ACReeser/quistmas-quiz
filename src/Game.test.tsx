import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { vi } from 'vitest';
import Game from './Game';
import { getQuestionSet } from './QuestionSets';

const teams = ['A', 'B'];

function renderGame(questionSetId: string) {
  return render(
    <Game teams={teams} config={{ questionSetId, flowType: 'roundRobin' }} backToMenu={vi.fn()} />
  );
}

beforeEach(() => localStorage.clear());

test.each([
  ['2022-1', 3],
  ['2024-1', 4],
  ['2026-1', 5],
])('set %s renders %i category columns', (id, count) => {
  renderGame(id);
  const headers = screen.getAllByRole('columnheader');
  expect(headers).toHaveLength(count);
  getQuestionSet(id).categories.forEach((c, i) => {
    expect(headers[i]).toHaveTextContent(c.name);
  });
});

function renderBuzzerGame() {
  return render(
    <Game teams={teams} config={{ questionSetId: '2024-1', flowType: 'buzzer' }} backToMenu={vi.fn()} />
  );
}

// Row 0 (100 points) is never a special square.
const openFirstCell = (container: HTMLElement) => fireEvent.click(container.querySelectorAll('td')[0]);

describe('buzzer mode', () => {
  test('awarding the 2nd team gives them the points and moves the flag', () => {
    const { container } = renderBuzzerGame();
    expect(screen.getByText('A 🏁')).toBeInTheDocument();
    openFirstCell(container);
    fireEvent.click(screen.getByRole('button', { name: 'Award B' }));
    fireEvent.click(screen.getByText('Back to Board'));

    expect(screen.getByText('B 🏁')).toBeInTheDocument();
    expect(screen.getByText('100 points')).toBeInTheDocument();
    expect(container.querySelectorAll('td')[0]).toHaveTextContent('');
  });

  test('no winner: no points, flag stays, cell is cleared', () => {
    const { container } = renderBuzzerGame();
    openFirstCell(container);
    fireEvent.click(screen.getByRole('button', { name: 'Mark A wrong' }));
    fireEvent.click(screen.getByText('Answer'));
    expect(screen.getByText('No points')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Back to Board'));

    expect(screen.getByText('A 🏁')).toBeInTheDocument();
    expect(screen.getAllByText('0 points')).toHaveLength(2);
    expect(container.querySelectorAll('td')[0]).toHaveTextContent('');
  });

  test('a team marked wrong can still be awarded the points', () => {
    const { container } = renderBuzzerGame();
    openFirstCell(container);
    fireEvent.click(screen.getByRole('button', { name: 'Mark B wrong' }));
    fireEvent.click(screen.getByRole('button', { name: 'Award B' }));
    fireEvent.click(screen.getByText('Back to Board'));

    expect(screen.getByText('100 points')).toBeInTheDocument();
    expect(screen.getByText('B 🏁')).toBeInTheDocument();
  });

  test('awarding after revealing the answer still works', () => {
    const { container } = renderBuzzerGame();
    openFirstCell(container);
    fireEvent.click(screen.getByText('Answer'));
    fireEvent.click(screen.getByRole('button', { name: 'Award A' }));
    expect(screen.getByText('Answered by: A')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Back to Board'));
    expect(screen.getByText('100 points')).toBeInTheDocument();
  });
});

test('round robin still passes the flag to the next team', () => {
  const { container } = renderGame('2024-1');
  fireEvent.click(container.querySelectorAll('td')[0]);
  fireEvent.click(screen.getByText('Correct ✅'));
  fireEvent.click(screen.getByText('Back to Board'));
  expect(screen.getByText('B 🏁')).toBeInTheDocument();
  expect(screen.getByText('100 points')).toBeInTheDocument();
});

test('answering a question clears its cell without crashing, and the next game starts fresh', () => {
  const { container } = renderGame('2024-1');
  const firstCell = () => container.querySelectorAll('td')[0];
  expect(firstCell()).toHaveTextContent('100');

  fireEvent.click(firstCell());
  fireEvent.click(screen.getByText('Answer'));
  fireEvent.click(screen.getByText('Back to Board'));

  expect(firstCell()).toHaveTextContent('');
  expect(screen.getAllByRole('columnheader')).toHaveLength(4);
  expect(getQuestionSet('2024-1').categories[0].rows[0].points).toBe(100);

  cleanup();
  localStorage.clear();
  const second = renderGame('2024-1');
  expect(second.container.querySelectorAll('td')[0]).toHaveTextContent('100');
});
