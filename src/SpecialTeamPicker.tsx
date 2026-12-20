import React from 'react';

// "Pick other team" picker shown for NAUGHTY / NICE squares once a team has answered.
// The answering team is left out of the list.
function SpecialTeamPicker(props: {
    teams: string[],
    teamScores: number[],
    answeredBy: number | null,
    specialPoints?: number,
    selected: number | null,
    onSelect: (teamIndex: number) => void
}) {
    return (
        <div style={{
            fontSize: '5vh',
            marginTop: '4vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '2vh'
        }}>
            <span style={{ color: 'white', fontWeight: 'bold' }}>Pick other team:</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1vh', alignItems: 'center' }}>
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
                                fontSize: '3.5vh',
                                minWidth: '40vh',
                                padding: '1vh 2vh',
                                border: isSelected ? '3px solid white' : 'none',
                                borderRadius: '1vh',
                                cursor: 'pointer',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center'
                            }}
                        >
                            <div>{team}</div>
                            <div style={{ fontSize: '2.5vh', marginTop: '0.5vh' }}>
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
