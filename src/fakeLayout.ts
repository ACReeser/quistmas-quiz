// jsdom has no layout engine, so scrollHeight/clientHeight are always 0 there. This installs a
// crude text-layout model for `.question-text` elements so tests can exercise the font fitting:
// text wraps greedily at word boundaries, characters have a fixed width in em, and every
// line is `line-height` tall. It is deliberately a little pessimistic (wide characters), so
// "fits in the model" means "fits with room to spare on a real TV".

export interface FakeLayoutBox {
    width: number;   // px: the question text area on a 1080p TV
    height: number;
}

// 1920x1080 minus the TV margins (see .modal and .modal .question in App.css) and the
// status bar underneath the question.
export const TV_1080P: FakeLayoutBox = { width: 1690, height: 920 };

const CHAR_EM = 0.58;   // average width of a bold sans-serif character
const WIDE_EM = 1.25;   // emoji and other wide symbols
const LINE_HEIGHT = 1.2; // matches `.question-text` in App.css

function charWidth(ch: string): number {
    const cp = ch.codePointAt(0)!;
    if (ch === ' ') return 0.3;
    return cp > 0x2000 ? WIDE_EM : CHAR_EM;
}

function wordWidth(word: string): number {
    let w = 0;
    for (const ch of word) w += charWidth(ch);
    return w;
}

export interface FakeTextMetrics {
    height: number;        // px the text occupies
    longestWord: number;   // px of the widest unbreakable run
}

export function measureText(text: string, fontPx: number, boxWidth: number): FakeTextMetrics {
    const maxEm = boxWidth / fontPx;
    let lines = 0;
    let longest = 0;
    for (const paragraph of text.split('\n')) {
        let used = 0;
        let lineCount = 1;
        // Emoji strings have no spaces, so they are one long "word" that the browser can
        // still break between emoji; treat each wide symbol as its own breakable unit.
        const words = paragraph.split(' ').flatMap(w => /[^\u0000-\u2000]/u.test(w) ? Array.from(w) : [w]);
        for (const word of words) {
            const w = wordWidth(word);
            longest = Math.max(longest, w);
            const need = used === 0 ? w : used + 0.3 + w;
            if (need > maxEm && used > 0) {
                lineCount++;
                used = w;
            } else {
                used = need;
            }
        }
        lines += lineCount;
    }
    return { height: lines * LINE_HEIGHT * fontPx, longestWord: longest * fontPx };
}

const originals = new Map<string, PropertyDescriptor | undefined>();

function fontPxOf(el: HTMLElement): number {
    return parseFloat(el.style.fontSize) || 16;
}

// Makes `.question-text` elements report layout numbers from the model above. Returns a
// function that restores the real (all-zero) jsdom behaviour.
export function installFakeLayout(box: FakeLayoutBox = TV_1080P, reservedBelow: () => number = () => 0): () => void {
    const isQuestionText = (el: HTMLElement) => el.classList.contains('question-text');
    const metricsOf = (el: HTMLElement) => measureText(el.textContent ?? '', fontPxOf(el), box.width);

    const defs: Record<string, (el: HTMLElement) => number> = {
        clientHeight: () => box.height - reservedBelow(),
        clientWidth: () => box.width,
        scrollHeight: (el) => Math.max(box.height - reservedBelow(), metricsOf(el).height),
        scrollWidth: (el) => Math.max(box.width, metricsOf(el).longestWord),
    };

    for (const [name, compute] of Object.entries(defs)) {
        const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)
            ?? Object.getOwnPropertyDescriptor(Element.prototype, name);
        originals.set(name, original);
        Object.defineProperty(HTMLElement.prototype, name, {
            configurable: true,
            get(this: HTMLElement) {
                if (isQuestionText(this)) return compute(this);
                return original?.get ? original.get.call(this) : 0;
            }
        });
    }

    return () => {
        for (const name of Object.keys(defs)) {
            const original = originals.get(name);
            if (original) Object.defineProperty(HTMLElement.prototype, name, original);
            else delete (HTMLElement.prototype as any)[name];
        }
        originals.clear();
    };
}
