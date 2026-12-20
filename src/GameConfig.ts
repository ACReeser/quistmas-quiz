import { DEFAULT_QUESTION_SET_ID, QUESTION_SETS } from './QuestionSets';

export type GameFlowType = 'roundRobin' | 'buzzer';

export interface GameConfig {
  questionSetId: string;
  flowType: GameFlowType;
}

export interface FlowTypeInfo {
  id: GameFlowType;
  label: string;
  description: string;
  available: boolean;
}

export const FLOW_TYPES: FlowTypeInfo[] = [
  {
    id: 'roundRobin',
    label: 'Round Robin',
    description: 'Teams take turns choosing a question. A wrong answer passes to a scoop team.',
    available: true,
  },
  {
    id: 'buzzer',
    label: 'Buzzer',
    description: 'Any team can buzz in to answer.',
    // TODO(buzzer): set to true once the buzzer game flow is implemented.
    available: false,
  },
];

export const DEFAULT_GAME_CONFIG: GameConfig = {
  questionSetId: DEFAULT_QUESTION_SET_ID,
  flowType: 'roundRobin',
};

const STORAGE_KEY = 'gameConfig';

export function loadGameConfig(): GameConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw == null || raw.length === 0 || raw === 'null') return { ...DEFAULT_GAME_CONFIG };
    const parsed = JSON.parse(raw);
    if (parsed == null || typeof parsed !== 'object') return { ...DEFAULT_GAME_CONFIG };
    const questionSetId = QUESTION_SETS.some((s) => s.id === parsed.questionSetId)
      ? parsed.questionSetId
      : DEFAULT_GAME_CONFIG.questionSetId;
    const flowType = FLOW_TYPES.some((f) => f.id === parsed.flowType)
      ? (parsed.flowType as GameFlowType)
      : DEFAULT_GAME_CONFIG.flowType;
    return { questionSetId, flowType };
  } catch {
    return { ...DEFAULT_GAME_CONFIG };
  }
}

export function saveGameConfig(config: GameConfig): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}
