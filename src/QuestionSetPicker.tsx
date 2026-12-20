import React from 'react';
import './App.css';
import { QUESTION_SETS } from './QuestionSets';

function QuestionSetPicker(props: {
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="card-grid" role="radiogroup" aria-label="Question set">
      {QUESTION_SETS.map((set) => {
        const selected = set.id === props.selectedId;
        return (
          <div
            key={set.id}
            className={'select-card' + (selected ? ' selected' : '')}
            role="radio"
            aria-checked={selected}
            tabIndex={0}
            onClick={() => props.onSelect(set.id)}
            onKeyDown={(ev) => {
              if (ev.key === 'Enter' || ev.key === ' ') {
                ev.preventDefault();
                props.onSelect(set.id);
              }
            }}
          >
            {selected && <span className="select-card-banner" aria-hidden="true">Selected</span>}
            <div className="select-card-title">{set.title}</div>
            <ul className="select-card-list">
              {set.categories.map((c, i) => (
                <li key={i}>{c.name}</li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

export default QuestionSetPicker;
