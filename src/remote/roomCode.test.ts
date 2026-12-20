import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  clearRoom,
  generateRoomCode,
  getOrCreateHostToken,
  isValidRoomCode,
  loadAcceptedHostToken,
  loadRoomCode,
  normalizeRoomCode,
  parseRoomCode,
  saveAcceptedHostToken,
  saveRoomCode
} from './roomCode';

beforeEach(() => localStorage.clear());

describe('alphabet', () => {
  test('has 20 unambiguous letters: no vowels, no I/O lookalikes, no duplicates', () => {
    expect(ROOM_CODE_ALPHABET).toHaveLength(20);
    expect(new Set(ROOM_CODE_ALPHABET).size).toBe(20);
    for (const bad of 'AEIOUY') expect(ROOM_CODE_ALPHABET).not.toContain(bad);
    expect(ROOM_CODE_ALPHABET).toMatch(/^[A-Z]+$/);
  });

  test('gives 160,000 combinations', () => {
    expect(ROOM_CODE_ALPHABET.length ** ROOM_CODE_LENGTH).toBe(160_000);
  });
});

describe('generateRoomCode', () => {
  test('makes valid 4-letter codes', () => {
    for (let i = 0; i < 200; i++) {
      const code = generateRoomCode();
      expect(code).toHaveLength(4);
      expect(isValidRoomCode(code)).toBe(true);
    }
  });

  test('uses the supplied random source across the whole alphabet', () => {
    expect(generateRoomCode(() => 0)).toBe('BBBB');
    expect(generateRoomCode(() => 19)).toBe('ZZZZ');
    const seq = [0, 1, 2, 3];
    expect(generateRoomCode(() => seq.shift()!)).toBe('BCDF');
  });

  test('actually varies', () => {
    const codes = new Set(Array.from({ length: 50 }, () => generateRoomCode()));
    expect(codes.size).toBeGreaterThan(40);
  });
});

describe('normalize / validate / parse', () => {
  test('uppercases and strips spaces', () => {
    expect(normalizeRoomCode(' b c\td f ')).toBe('BCDF');
  });

  test('isValidRoomCode', () => {
    expect(isValidRoomCode('BCDF')).toBe(true);
    expect(isValidRoomCode('bcdf')).toBe(false); // must be normalized first
    expect(isValidRoomCode('BCD')).toBe(false);
    expect(isValidRoomCode('BCDFG')).toBe(false);
    expect(isValidRoomCode('BCDA')).toBe(false); // vowel
    expect(isValidRoomCode('BCD1')).toBe(false);
    expect(isValidRoomCode('')).toBe(false);
  });

  test('parseRoomCode normalizes, then validates', () => {
    expect(parseRoomCode('b c d f')).toBe('BCDF');
    expect(parseRoomCode('nope')).toBeNull();
    expect(parseRoomCode('')).toBeNull();
    expect(parseRoomCode(null)).toBeNull();
    expect(parseRoomCode(undefined)).toBeNull();
  });
});

describe('TV storage', () => {
  test('remembers the room code so Resume can reuse it', () => {
    expect(loadRoomCode()).toBeNull();
    saveRoomCode('BCDF');
    expect(loadRoomCode()).toBe('BCDF');
  });

  test('ignores a corrupt stored code', () => {
    localStorage.setItem('roomCode', 'garbage!');
    expect(loadRoomCode()).toBeNull();
  });

  test('remembers the accepted host token', () => {
    expect(loadAcceptedHostToken()).toBeNull();
    saveAcceptedHostToken('tok');
    expect(loadAcceptedHostToken()).toBe('tok');
  });

  test('clearRoom forgets both the code and the host', () => {
    saveRoomCode('BCDF');
    saveAcceptedHostToken('tok');
    clearRoom();
    expect(loadRoomCode()).toBeNull();
    expect(loadAcceptedHostToken()).toBeNull();
  });
});

describe('phone host token', () => {
  test('is created once per room code and then reused', () => {
    const first = getOrCreateHostToken('BCDF');
    expect(first.length).toBeGreaterThan(10);
    expect(getOrCreateHostToken('BCDF')).toBe(first);
  });

  test('differs between rooms', () => {
    expect(getOrCreateHostToken('BCDF')).not.toBe(getOrCreateHostToken('GHJK'));
  });
});
