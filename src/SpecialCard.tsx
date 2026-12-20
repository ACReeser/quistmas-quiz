import React, { useEffect, useRef } from 'react';
import './App.css';

// How long a display-only screen shows the NAUGHTY/NICE card before moving on by itself.
export const SPECIAL_CARD_AUTO_DISMISS_MS = 2000;

// Full-screen NAUGHTY / NICE card. Interactive screens dismiss it on click; a display-only
// screen (a remote host is driving) dismisses it after a short delay instead.
function SpecialCard(props: {
    special?: 'NAUGHTY' | 'NICE',
    interactive: boolean,
    onDismiss: () => void
}) {
    const { interactive, onDismiss } = props;
    // Keep the latest callback without restarting the timer on every parent render.
    const onDismissRef = useRef(onDismiss);
    onDismissRef.current = onDismiss;
    useEffect(() => {
        if (interactive) return;
        const timer = setTimeout(() => onDismissRef.current(), SPECIAL_CARD_AUTO_DISMISS_MS);
        return () => clearTimeout(timer);
    }, [interactive]);

    return (
        <div
            className={"special-card special-card-" + props.special?.toLowerCase()}
            onClick={interactive ? onDismiss : undefined}
        >
            <div className="special-card-text">{props.special}</div>
        </div>
    );
}

export default SpecialCard;
