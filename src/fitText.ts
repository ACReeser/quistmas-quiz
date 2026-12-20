// Picks the largest font size (in px) at which some text still fits its box.
//
// `fits(px)` must answer "does the text fit at this size?" and be monotonic: if it fits at
// some size it also fits at every smaller one (true of wrapping text). The search is a
// binary search, so ~10 layouts are measured instead of one per candidate size.
// If the text doesn't even fit at `min`, `min` is returned (readable beats invisible).
export function fitFontSize(
    fits: (px: number) => boolean,
    min: number,
    max: number,
    precision = 0.5
): number {
    if (max <= min) return min;
    if (fits(max)) return max;
    let lo = min; // assumed to fit (or the best we can do)
    let hi = max; // known not to fit
    while (hi - lo > precision) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) lo = mid;
        else hi = mid;
    }
    return lo;
}

// The biggest the question text ever gets, as a percentage of the screen height. A one-word
// answer shouldn't balloon to fill the entire screen.
export const MAX_QUESTION_FONT_VH = 30;
// Below this the text is unreadable from the couch anyway.
export const MIN_QUESTION_FONT_PX = 8;

// True when the element's content is clipped (taller or wider than the element itself).
export function overflows(el: HTMLElement): boolean {
    return el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth;
}

// Sets `el.style.fontSize` to the largest size at which its content doesn't overflow it.
// `el` must have a size that doesn't depend on its content (e.g. a flex item with
// `min-height: 0; overflow: hidden`), otherwise there is nothing to fit into.
export function fitElementText(el: HTMLElement, maxPx: number): number {
    const px = fitFontSize(
        (size) => {
            el.style.fontSize = size + 'px';
            return !overflows(el);
        },
        MIN_QUESTION_FONT_PX,
        Math.max(MIN_QUESTION_FONT_PX, maxPx)
    );
    el.style.fontSize = px + 'px';
    return px;
}
