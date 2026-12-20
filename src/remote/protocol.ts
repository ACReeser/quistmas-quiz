import type { GameFlowType } from '../GameConfig';
import type { GameAction, QuestionFlowState } from '../game/gameState';

// Messages between the TV (display, authoritative) and the host's phone (remote).
// Everything on the wire is JSON text and is validated on receipt: a peer is only
// trusted as far as `parseMessage` lets it go.

export const PROTOCOL_VERSION = 1;

// ---- Host snapshot: what the phone renders. Only ever sent to the host peer. ----

export interface SnapshotCell {
  points: number | null; // null = already played
  special?: 'NAUGHTY' | 'NICE'; // host-only hint
}

export interface SnapshotQuestion {
  text: string;
  answer: string; // the phone always sees this; the TV only shows it once revealed
  imgSrc?: string;
  size: string;
  special?: 'NAUGHTY' | 'NICE';
  specialPoints?: number;
  flow: QuestionFlowState;
}

export interface HostSnapshot {
  status: 'lobby' | 'playing';
  teams: string[];
  scores: number[];
  currentTeamTurn: number;
  nextTeamTurn: number;
  flowType: GameFlowType;
  setTitle: string;
  board: { name: string; cells: SnapshotCell[] }[];
  question?: SnapshotQuestion;
}

// ---- Actions the phone may send ----
// The phone never sends the scoop order: it's random, so the TV makes it when it turns
// an `openQuestion` intent into a real GameAction (see toGameAction).

export type OpenQuestionIntent = { type: 'openQuestion'; catI: number; rowI: number };
export type RemoteAction = Exclude<GameAction, { type: 'openQuestion' }> | OpenQuestionIntent;

export function toGameAction(action: RemoteAction, makeScoopOrder: () => number[]): GameAction {
  return action.type === 'openQuestion'
    ? { type: 'openQuestion', catI: action.catI, rowI: action.rowI, scoopOrder: makeScoopOrder() }
    : action;
}

// ---- Messages ----

export type RejectReason = 'host-taken';

export type PhoneMsg =
  | { v: 1; type: 'hello'; hostToken: string }
  | { v: 1; type: 'action'; action: RemoteAction }
  | { v: 1; type: 'startGame' };

export type DisplayMsg =
  | { v: 1; type: 'welcome' }
  | { v: 1; type: 'rejected'; reason: RejectReason }
  | { v: 1; type: 'snapshot'; snapshot: HostSnapshot };

export type Msg = PhoneMsg | DisplayMsg;

// ---- Encoding ----

export function encodeMessage(msg: Msg): string {
  return JSON.stringify(msg);
}

// Returns null for anything that isn't a well-formed message of this protocol version.
export function decodeMessage(text: unknown): Msg | null {
  if (typeof text !== 'string') return null;
  try {
    return parseMessage(JSON.parse(text));
  } catch {
    return null;
  }
}

const MAX_TOKEN_LENGTH = 128;

export function parseMessage(raw: unknown): Msg | null {
  if (!isRecord(raw) || raw.v !== PROTOCOL_VERSION) return null;
  switch (raw.type) {
    case 'hello':
      return typeof raw.hostToken === 'string' && raw.hostToken.length > 0 && raw.hostToken.length <= MAX_TOKEN_LENGTH
        ? { v: 1, type: 'hello', hostToken: raw.hostToken }
        : null;
    case 'action': {
      const action = parseRemoteAction(raw.action);
      return action ? { v: 1, type: 'action', action } : null;
    }
    case 'startGame':
      return { v: 1, type: 'startGame' };
    case 'welcome':
      return { v: 1, type: 'welcome' };
    case 'rejected':
      return raw.reason === 'host-taken' ? { v: 1, type: 'rejected', reason: 'host-taken' } : null;
    case 'snapshot':
      return isHostSnapshot(raw.snapshot) ? { v: 1, type: 'snapshot', snapshot: raw.snapshot } : null;
    default:
      return null;
  }
}

// Rebuilds the action from known fields only, so extra properties a peer tacks on
// (like a scoopOrder) never reach the reducer.
export function parseRemoteAction(raw: unknown): RemoteAction | null {
  if (!isRecord(raw)) return null;
  switch (raw.type) {
    case 'openQuestion':
      return isIndex(raw.catI) && isIndex(raw.rowI) ? { type: 'openQuestion', catI: raw.catI, rowI: raw.rowI } : null;
    case 'dismissSpecial':
    case 'rrCorrect':
    case 'rrIncorrect':
    case 'revealAnswer':
    case 'closeQuestion':
      return { type: raw.type };
    case 'buzzAward':
    case 'buzzToggleWrong':
    case 'pickSpecialTeam':
      return isIndex(raw.team) ? { type: raw.type, team: raw.team } : null;
    default:
      return null;
  }
}

// ---- Validation helpers ----

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}
function isIndex(x: unknown): x is number {
  return Number.isInteger(x) && (x as number) >= 0 && (x as number) < 10_000;
}
function isFiniteNumber(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}
function isArrayOf<T>(x: unknown, check: (item: unknown) => item is T): x is T[] {
  return Array.isArray(x) && x.every(check);
}
const isString = (x: unknown): x is string => typeof x === 'string';
const isOptional = (x: unknown, check: (v: unknown) => boolean) => x === undefined || check(x);
const isSpecial = (x: unknown) => x === 'NAUGHTY' || x === 'NICE';
const isNullableIndex = (x: unknown) => x === null || isIndex(x);

export function isQuestionFlow(x: unknown): x is QuestionFlowState {
  if (!isRecord(x)) return false;
  const { rr, buzzer } = x as Record<string, unknown>;
  return (
    isIndex(x.categoryI) &&
    isIndex(x.rowI) &&
    (x.phase === 'special' || x.phase === 'asking' || x.phase === 'answer') &&
    isRecord(rr) &&
    isArrayOf(rr.scoopOrder, isIndex) &&
    Number.isInteger(rr.scoopPos) && (rr.scoopPos as number) >= -1 &&
    isNullableIndex(rr.scoopedBy) &&
    isRecord(buzzer) &&
    isNullableIndex(buzzer.winner) &&
    isArrayOf(buzzer.wrongTeams, isIndex) &&
    isNullableIndex(x.specialOtherTeam)
  );
}

function isSnapshotQuestion(x: unknown): x is SnapshotQuestion {
  return (
    isRecord(x) &&
    isString(x.text) &&
    isString(x.answer) &&
    isString(x.size) &&
    isOptional(x.imgSrc, isString) &&
    isOptional(x.special, isSpecial) &&
    isOptional(x.specialPoints, isFiniteNumber) &&
    isQuestionFlow(x.flow)
  );
}

function isSnapshotCell(x: unknown): x is SnapshotCell {
  return isRecord(x) && (x.points === null || isFiniteNumber(x.points)) && isOptional(x.special, isSpecial);
}

export function isHostSnapshot(x: unknown): x is HostSnapshot {
  return (
    isRecord(x) &&
    (x.status === 'lobby' || x.status === 'playing') &&
    isArrayOf(x.teams, isString) &&
    isArrayOf(x.scores, isFiniteNumber) &&
    isIndex(x.currentTeamTurn) &&
    isIndex(x.nextTeamTurn) &&
    (x.flowType === 'roundRobin' || x.flowType === 'buzzer') &&
    isString(x.setTitle) &&
    Array.isArray(x.board) &&
    x.board.every(c => isRecord(c) && isString(c.name) && isArrayOf(c.cells, isSnapshotCell)) &&
    isOptional(x.question, isSnapshotQuestion)
  );
}
