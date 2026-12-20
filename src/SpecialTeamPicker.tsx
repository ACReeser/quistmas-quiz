import React from 'react';

// "Pick other team" picker shown for NAUGHTY / NICE squares once a team has answered.
// The answering team is left out of the list.
// `compact` is the phone's version: rem sizes and a tighter layout instead of the TV's vh sizes.
function SpecialTeamPicker(props: {
    teams: string[],
    teamScores: number[],
    answeredBy: number | null,
    specialPoints?: number,
    selected: number | null,
    onSelect: (teamIndex: number) => void,
    compact?: boolean
}) {
    const compact = props.compact === true;
    return (
        <div
            className={compact ? 'special-picker special-picker-compact' : 'special-picker'}
            style={compact ? {
                fontSize: '1rem',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'stretch',
                gap: '0.4rem'
            } : {
                fontSize: '5vh',
                marginTop: '4vh',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '2vh'
            }}
        >
            <span style={{ color: 'white', fontWeight: 'bold' }}>Pick other team:</span>
            <div style={compact
                ? { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(7rem, 1fr))', gap: '0.4rem' }
                : { display: 'flex', flexDirection: 'column', gap: '1vh', alignItems: 'center' }}
            >
                {props.teams.map((team, i) => {
                    if (i === props.answeredBy) return null; // Can't pick the team that answered correctly
                    const currentScore = props.teamScores[i] || 0;
                    const newScore = Math.max(0, currentScore + (props.specialPoints || 0));
                    const isSelected = props.selected === i;
                    return (
                        <button
                            key={i}
                            onClick={() => props.onSelect(i)}
                            style={{
                                background: isSelected ? 'gold' : '#444',
                                color: isSelected ? 'black' : 'white',
                                fontWeight: 'bold',
                                fontSize: compact ? '1rem' : '3.5vh',
                                minWidth: compact ? 0 : '40vh',
                                minHeight: compact ? 44 : undefined,
                                padding: compact ? '0.3rem 0.5rem' : '1vh 2vh',
                                margin: compact ? 0 : undefined,
                                border: isSelected ? '3px solid white' : 'none',
                                borderRadius: compact ? '0.5rem' : '1vh',
                                cursor: 'pointer',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center'
                            }}
                        >
                            <div>{team}</div>
                            <div style={{ fontSize: compact ? '0.8rem' : '2.5vh', marginTop: compact ? 0 : '0.5vh' }}>
                                {currentScore} → {newScore}
                            </div>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

export default SpecialTeamPicker;
