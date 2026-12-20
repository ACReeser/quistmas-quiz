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
