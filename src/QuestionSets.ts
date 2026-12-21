import { _2022_Questions_1, _2022_Questions_2, _2023_Questions_1, _2023_Questions_2 } from './AlphaQuestions';
import { _2024_Questions_1, _2024_Questions_2, _2025_Questions_1, _2025_Questions_2, _2026_Questions_1 } from './Questions2024';

export interface QuestionRow {
  points: number | null;
  imgSrc?: string;
  question: string;
  size: string;
  answer: string;
  special?: 'NAUGHTY' | 'NICE';
  specialPoints?: number;
}

export interface Category {
  name: string;
  rows: QuestionRow[];
}

export interface QuestionSet {
  id: string;
  title: string;
  categories: Category[];
}

// Newest first. The first entry is the default.
export const QUESTION_SETS: QuestionSet[] = [
  { id: '2026-1', title: '2026 Set 1', categories: _2026_Questions_1},
  { id: '2025-1', title: '2025 Set 1', categories: _2025_Questions_1 },
  { id: '2025-2', title: '2025 Set 2', categories: _2025_Questions_2 },
  { id: '2024-2', title: '2024 Set 2', categories: _2024_Questions_2 },
  { id: '2024-1', title: '2024 Set 1', categories: _2024_Questions_1 },
  { id: '2023-2', title: '2023 Set 2', categories: _2023_Questions_2 },
  { id: '2023-1', title: '2023 Set 1', categories: _2023_Questions_1 },
  { id: '2022-2', title: '2022 Set 2', categories: _2022_Questions_2 },
  { id: '2022-1', title: '2022 Set 1', categories: _2022_Questions_1 },
];

export const DEFAULT_QUESTION_SET_ID = '2025-1';

export function getQuestionSet(id: string | null | undefined): QuestionSet {
  return (
    QUESTION_SETS.find((s) => s.id === id) ??
    QUESTION_SETS.find((s) => s.id === DEFAULT_QUESTION_SET_ID)!
  );
}

// Games mutate their categories (special squares, answered cells), so always
// play on a deep copy rather than the shared module data.
export function cloneCategories(set: QuestionSet): Category[] {
  return structuredClone(set.categories);
}
