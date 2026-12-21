// Guards against emoji that render as empty boxes (tofu).
//
// A browser picks a font per character: it walks the font-family stack and uses the first
// font whose unicode-range includes the character AND whose file has a glyph for it. Anything
// that nothing covers falls through to the OS emoji font, and Windows 10's Segoe UI Emoji
// predates Unicode 15 (e.g. 🫏 U+1FACF "donkey"), so it draws a box there.
//
// jsdom can't render fonts, so this checks the part we control: every emoji used by the
// questions must be inside the unicode-range of a web font that is actually in the .App
// font stack. That makes the result independent of whatever emoji font the OS has.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as questionModules from './Questions2024';
import type { Category } from './QuestionSets';

// Read from disk: vitest replaces every imported .css (even `?raw`) with an empty string.
const readRelative = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const appCss = readRelative('./App.css');
const indexHtml = readRelative('../index.html');
// Google serves Noto Color Emoji in slices; the snapshot's header says how to refresh it.
const notoSnapshotCss = readRelative('./testdata/noto-color-emoji.css');

type Range = [number, number];
type FontFaces = Map<string, Range[]>; // lower-cased family -> union of its @font-face ranges

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/** "U+1F300-1F5FF, U+2600, U+4??" -> [[0x1F300, 0x1F5FF], [0x2600, 0x2600], [0x400, 0x4FF]] */
export function parseUnicodeRange(value: string): Range[] {
  const ranges: Range[] = [];
  for (const token of value.split(',')) {
    const m = /^U\+([0-9a-f?]+)(?:-([0-9a-f]+))?$/i.exec(token.trim());
    if (!m) throw new Error(`Unparseable unicode-range token: "${token.trim()}"`);
    const [, start, end] = m;
    ranges.push(
      start.includes('?')
        ? [parseInt(start.replace(/\?/g, '0'), 16), parseInt(start.replace(/\?/g, 'f'), 16)]
        : [parseInt(start, 16), parseInt(end ?? start, 16)],
    );
  }
  return ranges;
}

/** Every @font-face in the CSS. A rule without a unicode-range covers all of Unicode. */
export function parseFontFaces(css: string): FontFaces {
  const faces: FontFaces = new Map();
  for (const [, body] of stripComments(css).matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const family = /font-family\s*:\s*(['"]?)([^;'"]+)\1\s*;?/i.exec(body)?.[2].trim().toLowerCase();
    if (!family) continue;
    const range = /unicode-range\s*:\s*([^;]+)/i.exec(body)?.[1];
    const ranges: Range[] = range ? parseUnicodeRange(range) : [[0, 0x10ffff]];
    faces.set(family, [...(faces.get(family) ?? []), ...ranges]);
  }
  return faces;
}

/** The font-family list of the first rule for `selector`, lower-cased and unquoted. */
export function parseFontStack(css: string, selector: string): string[] {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rule = new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(stripComments(css));
  const list = rule && /(?:^|[;\s])font-family\s*:\s*([^;}]+)/i.exec(rule[1])?.[1];
  if (!list) throw new Error(`No font-family found for ${selector}`);
  return list.split(',').map((f) => f.trim().replace(/^['"]|['"]$/g, '').toLowerCase());
}

const inRanges = (cp: number, ranges: Range[]) => ranges.some(([lo, hi]) => cp >= lo && cp <= hi);

// Web fonts available to the page: the ones declared in App.css, plus Noto Color Emoji
// when index.html asks Google Fonts for it. (Libre Franklin is a text font; it's not modelled.)
function availableWebFonts(): FontFaces {
  const faces = parseFontFaces(appCss);
  if (/fonts\.googleapis\.com\/css2\?[^"']*family=Noto\+Color\+Emoji/.test(indexHtml)) {
    for (const [family, ranges] of parseFontFaces(notoSnapshotCss)) {
      faces.set(family, [...(faces.get(family) ?? []), ...ranges]);
    }
  }
  return faces;
}

// Emoji, plus the joiners (ZWJ, variation selector-16) that glue multi-part emoji together.
const NEEDS_EMOJI_FONT = /[\p{Extended_Pictographic}\u200D\uFE0F]/u;

function emojiCodepoints(text: string): number[] {
  return [...new Set([...text].filter((ch) => NEEDS_EMOJI_FONT.test(ch)).map((ch) => ch.codePointAt(0)!))];
}

const hex = (cp: number) => `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;

describe('unicode-range / font stack parsing', () => {
  test('parses single codepoints, ranges and wildcards', () => {
    expect(parseUnicodeRange('U+2a, u+1F300-1F5FF, U+4??')).toEqual([
      [0x2a, 0x2a],
      [0x1f300, 0x1f5ff],
      [0x400, 0x4ff],
    ]);
  });

  test('reads @font-face rules and ignores comments', () => {
    const faces = parseFontFaces(`
      /* @font-face { font-family: 'Ghost'; unicode-range: U+1; } */
      @font-face { font-family: "A B"; src: url(x.woff2); unicode-range: U+1-3; }
      @font-face { font-family: 'A B'; unicode-range: U+10; }
      @font-face { font-family: Plain; src: url(y.woff2); }
    `);
    expect(faces.has('ghost')).toBe(false);
    expect(faces.get('a b')).toEqual([[1, 3], [0x10, 0x10]]);
    expect(faces.get('plain')).toEqual([[0, 0x10ffff]]);
  });

  test('reads the font stack of a selector', () => {
    expect(parseFontStack(`.X { color: red; }\n.App { font-family: "Custom Emoji", Roboto, sans-serif; }`, '.App'))
      .toEqual(['custom emoji', 'roboto', 'sans-serif']);
  });

  test('the Noto snapshot knows donkey (U+1FACF, Unicode 15) and wine glass, but not unassigned space', () => {
    const noto = parseFontFaces(notoSnapshotCss).get('noto color emoji')!;
    expect(inRanges(0x1facf, noto)).toBe(true);
    expect(inRanges(0x1f377, noto)).toBe(true);
    expect(inRanges(0x10ffff, noto)).toBe(false);
  });
});

describe('emoji used by the questions are covered by the .App font stack', () => {
  test('index.html loads Noto Color Emoji from Google Fonts', () => {
    expect(indexHtml).toMatch(/fonts\.googleapis\.com\/css2\?[^"']*family=Noto\+Color\+Emoji/);
  });

  const webFonts = availableWebFonts();
  const stack = parseFontStack(appCss, '.App');

  test('the .App font stack actually lists a web font that has emoji', () => {
    const emojiFamilies = stack.filter((family) => webFonts.has(family) && inRanges(0x1f377, webFonts.get(family)!));
    expect(emojiFamilies, `font stack is: ${stack.join(', ')}`).not.toEqual([]);
  });

  const sets = Object.entries(questionModules).filter(
    (entry): entry is [string, Category[]] => Array.isArray(entry[1]),
  );

  test('found the question sets', () => {
    expect(sets.map(([name]) => name)).toEqual(expect.arrayContaining(['_2024_Questions_1', '_2025_Questions_2']));
  });

  test.each(sets)('%s: every emoji has a font in the stack', (setName, categories) => {
    const uncovered: string[] = [];
    for (const category of categories) {
      for (const row of category.rows) {
        for (const [field, text] of [['question', row.question], ['answer', row.answer], ['category', category.name]]) {
          for (const cp of emojiCodepoints(text)) {
            const covered = stack.some((family) => inRanges(cp, webFonts.get(family) ?? []));
            if (!covered) {
              uncovered.push(
                `${hex(cp)} ${String.fromCodePoint(cp)}  in ${field} of "${category.name}" ${row.points}`,
              );
            }
          }
        }
      }
    }
    expect(
      uncovered,
      `Not covered by any web font in the .App stack (${stack.join(', ')}), so they depend on the OS emoji font`,
    ).toEqual([]);
  });
});
