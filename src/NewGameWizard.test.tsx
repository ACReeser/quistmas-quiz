import { render, screen, fireEvent, within } from '@testing-library/react';
import { vi } from 'vitest';
import NewGameWizard, { nextTeam } from './NewGameWizard';
import { QUESTION_SETS } from './QuestionSets';
import { DEFAULT_GAME_CONFIG, loadGameConfig, saveGameConfig } from './GameConfig';

function renderWizard(onStart = vi.fn()) {
  render(<NewGameWizard initialConfig={DEFAULT_GAME_CONFIG} onStart={onStart} onCancel={vi.fn()} />);
  return onStart;
}

test('shows three dots with step 1 active', () => {
  renderWizard();
  expect(screen.getAllByTestId('wizard-dot')).toHaveLength(3);
  expect(screen.getByLabelText('Step 1 of 3')).toBeInTheDocument();
  expect(screen.getAllByTestId('wizard-dot')[0]).toHaveClass('dot-current');
});

test('renders every question set with its category names', () => {
  renderWizard();
  const group = screen.getByRole('radiogroup', { name: 'Question set' });
  const cards = within(group).getAllByRole('radio');
  expect(cards).toHaveLength(QUESTION_SETS.length);
  QUESTION_SETS.forEach((set, i) => {
    expect(within(cards[i]).getByText(set.title)).toBeInTheDocument();
    set.categories.forEach((c) => {
      expect(within(cards[i]).getAllByText(c.name).length).toBeGreaterThan(0);
    });
  });
});

test('only the selected set shows the Selected banner, and cards show no category count', () => {
  renderWizard();
  expect(screen.getAllByText('Selected')).toHaveLength(1);
  expect(screen.getByText('2026 Set 1').closest('[role="radio"]')).toContainElement(screen.getByText('Selected'));
  fireEvent.click(screen.getByText('2023 Set 1'));
  expect(screen.getAllByText('Selected')).toHaveLength(1);
  expect(screen.getByText('2023 Set 1').closest('[role="radio"]')).toContainElement(screen.getByText('Selected'));
  expect(screen.queryByText(/\d+ categories/)).not.toBeInTheDocument();
});

test('Next is disabled until a set is chosen', () => {
  render(
    <NewGameWizard
      initialConfig={{ questionSetId: null as unknown as string, flowType: 'roundRobin' }}
      onStart={vi.fn()}
      onCancel={vi.fn()}
    />
  );
  expect(screen.getByText('Next')).toBeDisabled();
  fireEvent.click(screen.getByText('2024 Set 1'));
  expect(screen.getByText('Next')).toBeEnabled();
});

test('walks all three steps and begins with the chosen config', () => {
  const onStart = renderWizard();
  fireEvent.click(screen.getByText('2022 Set 1'));
  fireEvent.click(screen.getByText('Next'));

  expect(screen.getByLabelText('Step 2 of 3')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Add Team'));
  const inputs = screen.getAllByPlaceholderText('New Team Name');
  fireEvent.change(inputs[2], { target: { value: 'Elves' } });
  fireEvent.click(screen.getAllByRole('radio')[2]); // Elves goes first
  fireEvent.click(screen.getByText('Next'));

  expect(screen.getByLabelText('Step 3 of 3')).toBeInTheDocument();
  const buzzer = screen.getByText('Buzzer').closest('[role="radio"]')!;
  expect(buzzer).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(buzzer);
  expect(buzzer).toHaveAttribute('aria-checked', 'false');

  fireEvent.click(screen.getByText('Begin Game'));
  expect(onStart).toHaveBeenCalledWith(
    { questionSetId: '2022-1', flowType: 'roundRobin' },
    ['Team 1', 'Team 2', 'Elves'],
    2,
    0
  );
});

test('Back returns to the previous step and completed dots jump back', () => {
  renderWizard();
  fireEvent.click(screen.getByText('Next'));
  fireEvent.click(screen.getByText('Next'));
  fireEvent.click(screen.getByText('Back'));
  expect(screen.getByLabelText('Step 2 of 3')).toBeInTheDocument();
  fireEvent.click(screen.getAllByTestId('wizard-dot')[0]);
  expect(screen.getByLabelText('Step 1 of 3')).toBeInTheDocument();
});

test('nextTeam wraps around', () => {
  expect(nextTeam(0, ['a', 'b'])).toBe(1);
  expect(nextTeam(1, ['a', 'b'])).toBe(0);
});

describe('loadGameConfig', () => {
  beforeEach(() => localStorage.clear());

  test('falls back to defaults when missing or corrupt', () => {
    expect(loadGameConfig()).toEqual(DEFAULT_GAME_CONFIG);
    localStorage.setItem('gameConfig', '{not json');
    expect(loadGameConfig()).toEqual(DEFAULT_GAME_CONFIG);
    localStorage.setItem('gameConfig', JSON.stringify({ questionSetId: 'nope', flowType: 'nope' }));
    expect(loadGameConfig()).toEqual(DEFAULT_GAME_CONFIG);
  });

  test('round-trips a saved config', () => {
    saveGameConfig({ questionSetId: '2024-2', flowType: 'buzzer' });
    expect(loadGameConfig()).toEqual({ questionSetId: '2024-2', flowType: 'buzzer' });
  });
});
