import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import Question from './Question';
import QuestionText from './QuestionText';
import { fitFontSize, MAX_QUESTION_FONT_VH, MIN_QUESTION_FONT_PX } from './fitText';
import { TV_1080P, installFakeLayout, measureText } from './fakeLayout';
import { QUESTION_SETS, QuestionRow } from './QuestionSets';
import { QuestionFlowState } from './game/gameState';

describe('fitFontSize', () => {
  test('returns the largest size that fits', () => {
    expect(fitFontSize(px => px <= 37, 8, 200)).toBeGreaterThan(36.4);
    expect(fitFontSize(px => px <= 37, 8, 200)).toBeLessThanOrEqual(37);
  });

  test('uses the maximum when everything fits, and the minimum when nothing does', () => {
    expect(fitFontSize(() => true, 8, 200)).toBe(200);
    expect(fitFontSize(() => false, 8, 200)).toBe(8);
  });

  test('measures only a handful of sizes', () => {
    const fits = vi.fn((px: number) => px <= 100);
    fitFontSize(fits, 8, 300);
    expect(fits.mock.calls.length).toBeLessThan(15);
  });
});

describe('QuestionText', () => {
  let restore: () => void;
  beforeEach(() => { restore = installFakeLayout(); });
  afterEach(() => restore());

  const fontPx = () => parseFloat(screen.getByTestId('qt').querySelector<HTMLElement>('.question-text')!.style.fontSize);
  const longText = 'The world\'s first commercial Christmas card was commissioned by Sir Henry Cole in 1843. It caused a scandal because it depicted a young child drinking what?';

  test('short text gets the biggest size allowed', () => {
    render(<div data-testid="qt"><QuestionText text="Chi" /></div>);
    expect(fontPx()).toBeCloseTo(window.innerHeight * MAX_QUESTION_FONT_VH / 100, 0);
  });

  test('long text is shrunk until it no longer overflows', () => {
    render(<div data-testid="qt"><QuestionText text={longText} /></div>);
    const size = fontPx();
    expect(size).toBeLessThan(window.innerHeight * MAX_QUESTION_FONT_VH / 100);
    expect(measureText(longText, size, TV_1080P.width).height).toBeLessThanOrEqual(TV_1080P.height);
    // ...and not needlessly small: a bit bigger would not have fit.
    expect(measureText(longText, size + 2, TV_1080P.width).height).toBeGreaterThan(TV_1080P.height);
  });

  test('a long word that cannot wrap shrinks the text rather than overflowing sideways', () => {
    const word = 'Supercalifragilisticexpialidocious'.repeat(2);
    render(<div data-testid="qt"><QuestionText text={word} /></div>);
    expect(measureText(word, fontPx(), TV_1080P.width).longestWord).toBeLessThanOrEqual(TV_1080P.width);
  });

  test('refits when the text changes', () => {
    const { rerender } = render(<div data-testid="qt"><QuestionText text="Chi" /></div>);
    const small = fontPx();
    rerender(<div data-testid="qt"><QuestionText text={longText} /></div>);
    expect(fontPx()).toBeLessThan(small);
  });

  test('never goes below the minimum, even for hopeless text', () => {
    const text = 'word '.repeat(20000);
    render(<div data-testid="qt"><QuestionText text={text} /></div>);
    expect(fontPx()).toBe(MIN_QUESTION_FONT_PX);
  });

  test('renders its children (the special picker) after the text', () => {
    render(<div data-testid="qt"><QuestionText text="Q"><button>Pick</button></QuestionText></div>);
    expect(screen.getByRole('button', { name: 'Pick' })).toBeInTheDocument();
  });
});

describe('Question uses the fitted size, not a hardcoded one', () => {
  let restore: () => void;
  beforeEach(() => { restore = installFakeLayout(); });
  afterEach(() => restore());

  const flow: QuestionFlowState = {
    categoryI: 0, rowI: 0, phase: 'asking',
    rr: { scoopOrder: [1], scoopPos: -1, scoopedBy: null },
    buzzer: { winner: null, wrongTeams: [] },
    specialOtherTeam: null
  };
  const props = { teams: ['A', 'B'], teamScores: [0, 0], currentTeamTurn: 0, dispatch: vi.fn(), showControls: false };

  test('the row\'s legacy `size` is ignored', () => {
    const row: QuestionRow = { points: 100, question: 'Chi', size: '1px', answer: 'x' };
    const { container } = render(<Question {...props} flow={flow} row={row} />);
    const size = parseFloat(container.querySelector<HTMLElement>('.question-text')!.style.fontSize);
    expect(size).toBeGreaterThan(100);
  });
});

// Catches questions that are too long for the screen. Each question (and its answer) is
// laid out with the fake model on a 1080p TV and must still be readable from the couch.
describe('every question and answer fits on a TV at a readable size', () => {
  const MIN_READABLE_PX = 1080 * 0.07; // 7vh

  const cases = QUESTION_SETS.flatMap(set =>
    set.categories.flatMap(cat =>
      cat.rows.flatMap((row, i) => {
        const where = `${set.id} > ${cat.name} > ${row.points ?? i}`;
        const out: [string, string][] = [];
        if (row.question) out.push([`${where} (question)`, row.question]);
        if (row.answer) out.push([`${where} (answer)`, row.imgSrc != null ? row.answer : 'A: ' + row.answer]);
        return out;
      })
    )
  );

  test.each(cases)('%s', (_name, text) => {
    const fitted = fitFontSize(
      px => {
        const m = measureText(text, px, TV_1080P.width);
        return m.height <= TV_1080P.height && m.longestWord <= TV_1080P.width;
      },
      MIN_QUESTION_FONT_PX,
      1080 * MAX_QUESTION_FONT_VH / 100
    );
    expect(fitted).toBeGreaterThanOrEqual(MIN_READABLE_PX);
  });
});
