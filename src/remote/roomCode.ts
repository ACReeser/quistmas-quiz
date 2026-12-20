// Room codes pair a host's phone with the TV. They're short enough to type, and drawn
// from letters that can't be confused with each other or with digits (no vowels, so no
// accidental words either). 20^4 = 160,000 combinations.
//
// The code is NOT a secret on its own; see the host token below for the single-host lock.

export const ROOM_CODE_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ';
export const ROOM_CODE_LENGTH = 4;

// Uniform random integer in [0, max). Uses crypto when available, rejecting values that
// would bias the result.
function secureRandomInt(max: number): number {
  const c = globalThis.crypto;
  if (c?.getRandomValues) {
    const limit = Math.floor(0x100000000 / max) * max;
    const buf = new Uint32Array(1);
    do {
      c.getRandomValues(buf);
    } while (buf[0] >= limit);
    return buf[0] % max;
  }
  return Math.floor(Math.random() * max);
}

export function generateRoomCode(randomInt: (max: number) => number = secureRandomInt): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

// What people type or paste: any case, with stray spaces ("b c d f").
export function normalizeRoomCode(input: string): string {
  return input.toUpperCase().replace(/\s+/g, '');
}

export function isValidRoomCode(code: string): boolean {
  return code.length === ROOM_CODE_LENGTH && [...code].every(ch => ROOM_CODE_ALPHABET.includes(ch));
}

// Normalizes, then returns the code only if it's valid.
export function parseRoomCode(input: string | null | undefined): string | null {
  if (input == null) return null;
  const code = normalizeRoomCode(input);
  return isValidRoomCode(code) ? code : null;
}

// ---- Host token (single-host lock) ----
// The phone makes a random token per room code and sends it with `hello`. The TV accepts
// the first token it sees for its room and rejects every other one, while a rejoin with the
// same token (refresh, screen lock, reconnect) is accepted again.

export function createHostToken(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  return Array.from({ length: 4 }, () => Math.random().toString(36).slice(2)).join('');
}

// ---- TV side storage: the room survives a refresh so Resume Game reuses it ----
const ROOM_CODE_KEY = 'roomCode';
const ROOM_HOST_TOKEN_KEY = 'roomHostToken';

export function loadRoomCode(): string | null {
  return parseRoomCode(localStorage.getItem(ROOM_CODE_KEY));
}

export function saveRoomCode(code: string): void {
  localStorage.setItem(ROOM_CODE_KEY, code);
}

export function loadAcceptedHostToken(): string | null {
  const token = localStorage.getItem(ROOM_HOST_TOKEN_KEY);
  return token != null && token.length > 0 ? token : null;
}

export function saveAcceptedHostToken(token: string): void {
  localStorage.setItem(ROOM_HOST_TOKEN_KEY, token);
}

// "New Game": a fresh code, and whichever phone hosted before is no longer the host.
export function clearRoom(): void {
  localStorage.removeItem(ROOM_CODE_KEY);
  localStorage.removeItem(ROOM_HOST_TOKEN_KEY);
}

// ---- Phone side: reading the code from a join link, and remembering the last one ----

// `?join=CODE` (what the QR code opens). Returns null when the param is absent; otherwise
// the normalized text, which may still be invalid (the join screen shows it for fixing).
export function readJoinParam(search: string): string | null {
  const raw = new URLSearchParams(search).get('join');
  return raw == null ? null : normalizeRoomCode(raw).slice(0, ROOM_CODE_LENGTH);
}

const LAST_JOINED_KEY = 'lastHostCode';

export function loadLastJoinedCode(): string | null {
  return parseRoomCode(localStorage.getItem(LAST_JOINED_KEY));
}

export function saveLastJoinedCode(code: string): void {
  localStorage.setItem(LAST_JOINED_KEY, code);
}

// ---- Phone side storage: one token per room code ----
const hostTokenKey = (code: string) => `hostToken:${code}`;

export function getOrCreateHostToken(code: string): string {
  const key = hostTokenKey(code);
  const existing = localStorage.getItem(key);
  if (existing != null && existing.length > 0) return existing;
  const token = createHostToken();
  localStorage.setItem(key, token);
  return token;
}
