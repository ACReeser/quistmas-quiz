import React from 'react';
import './App.css';

function Teams(props: {
    teams: string[],
    firstTeam: number,
    onChange: (teams: string[], firstTeam: number) => void
  }) {
    const { teams, firstTeam, onChange } = props;
    const addTeam = () => {
        onChange([...teams, ''], firstTeam);
    };
    const handleFirstTeamChange = (idx: number) => {
        onChange(teams, idx);
    };
  return (
    <div className='App-flex-v' style={{ alignItems: 'center', justifyContent: 'center', width: '100%' }}>
        {
            teams.length === 0 ? <span>No Teams yet</span> : teams.map((teamName, i) => {
                // Calculate dynamic font size and height based on number of teams
                const baseFont = 2.2;
                const minFont = 1.2;
                const fontSize = `clamp(${minFont}rem, ${baseFont - teams.length * 0.2}rem, 3vw)`;
                const baseHeight = 60;
                const minHeight = 32;
                const height = `clamp(${minHeight}px, ${baseHeight - teams.length * 4}px, 8vh)`;
                return <label key={i} className='App-flex-grow team-row' style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: '12px', width: '100%' }}>
                    <span className='team-label' style={{marginRight: '8px', fontSize}}>T #{i+1}</span>
                    <input
                        type="text"
                        value={teamName}
                        onChange={(ev) => { const newTeams = [...teams]; newTeams[i] = ev.target.value; onChange(newTeams, firstTeam); }}
                        placeholder={'New Team Name'}
                        style={{marginRight: '8px', fontSize, height}}
                        tabIndex={3*i+0 }
                    />
                    <input
                        type="radio"
                        name="firstTeam"
                        checked={firstTeam === i}
                        onChange={() => handleFirstTeamChange(i)}
                        disabled={teams.length < 2}
                        style={{marginRight: '4px', height}}
                    />
                    <span style={{marginLeft: '0.5em', fontSize}} onClick={() => { handleFirstTeamChange(i);}}>First?</span>
                    <button
                        type="button"
                        aria-label="Remove team"
                        style={{marginLeft: '16px', background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '1.5em', color: '#c00', height}}
                        disabled={teams.length <= 2}
                        onClick={() => {
                            const newTeams = teams.filter((_, idx) => idx !== i);
                            let newFirstTeam = firstTeam;
                            // If the removed team was the first team, reset to 0
                            if (i === firstTeam) newFirstTeam = 0;
                            // If the removed team was before the first team, decrement firstTeam
                            else if (i < firstTeam) newFirstTeam = firstTeam - 1;
                            onChange(newTeams, newFirstTeam);
                        }}
                    >
                        🗑️
                    </button>
                </label>
            })
        }
        <button className='team-add' onClick={addTeam} style={{marginBottom: '16px', alignSelf: 'center'}}>Add Team</button>
    </div>
  );
}

export default Teams;
