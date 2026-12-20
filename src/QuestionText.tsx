import React, { useLayoutEffect, useRef } from 'react';
import './App.css';
import { MAX_QUESTION_FONT_VH, fitElementText } from './fitText';

// The question (or answer) on the TV: always as big as it can be while still fitting the
// space between the margins and the status bar. Re-fits when the text or the window changes.
// Anything else that belongs in the question area (the special team picker) goes in
// `children` and is laid out below the text, which shrinks to make room for it.
function QuestionText(props: {
    text: string,
    className?: string,
    backgroundImage?: string,
    children?: React.ReactNode
}) {
    const textRef = useRef<HTMLDivElement>(null);
    const hasExtras = props.children != null && props.children !== false;

    useLayoutEffect(() => {
        const el = textRef.current;
        if (!el) return;
        const refit = () => { fitElementText(el, window.innerHeight * MAX_QUESTION_FONT_VH / 100); };
        refit();
        // The text box is sized by the layout, not its content, so it resizes with the window
        // (and when the picker appears or goes away).
        if (typeof ResizeObserver === 'undefined') {
            window.addEventListener('resize', refit);
            return () => window.removeEventListener('resize', refit);
        }
        const observer = new ResizeObserver(refit);
        observer.observe(el);
        return () => observer.disconnect();
    }, [props.text, hasExtras]);

    return (
        <div className={'question ' + (props.className ?? '')} style={{ backgroundImage: props.backgroundImage }}>
            <div className="question-text" ref={textRef}>{props.text}</div>
            {props.children}
        </div>
    );
}

export default QuestionText;
