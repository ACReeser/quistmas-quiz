import React from 'react';
import { useState } from 'react';
import './App.css';
import SpecialTeamPicker from './SpecialTeamPicker';

// Buzzer-mode question: any team may buzz in. The host (who runs the physical buzzers)
// clicks the team that answered correctly, or marks teams wrong to remind everyone
// they are locked out. No points are deducted for a wrong buzz.
function BuzzerQuestion(props: {
    teams: string[],
    teamScores: number[],
    question: string,
    size: string,
    answer: string,
    imgSrc?: string,
    close: (teamIndexForPoints: number, otherTeamIndex?: number) => void,
    currentTeamTurn: number,
    nextTeamTurn?: number, // accepted so Game can render either mode with the same props; unused here
    special?: 'NAUGHTY' | 'NICE',
    specialPoints?: number
}) {
    const [showSpecialCard, setShowSpecialCard] = useState(props.special != null);
    const [showAnswer, setShowAnswer] = useState(false);
    const [winner, setWinner] = useState<number | null>(null);
    const [wrongTeams, setWrongTeams] = useState<number[]>([]);
    const [selectedOtherTeam, setSelectedOtherTeam] = useState<number | null>(null);

    const imageDetails = {
        background: props.imgSrc != null ? `url(${props.imgSrc})` : '',
        class: props.imgSrc != null ? 'is-image' : '',
    };
    const answerText = props.imgSrc != null ? props.answer : 'A: ' + props.answer;
    const teamLabelStyle = { color: 'white', fontWeight: 'bold' };

    function awardTo(i: number) {
        setWinner(i);
        setShowAnswer(true);
        // The winner can't also be the "other team" for a naughty/nice square.
        if (selectedOtherTeam === i) setSelectedOtherTeam(null);
    }

    function toggleWrong(i: number) {
        setWrongTeams(prev => prev.includes(i) ? prev.filter(t => t !== i) : [...prev, i]);
    }

    function handleBackToBoard() {
        props.close(winner ?? -1, selectedOtherTeam ?? undefined);
    }

    const statusLabel = !showAnswer
        ? 'Buzz in!'
        : winner !== null
            ? `Answered by: ${props.teams[winner]}`
            : 'No points';

    return (
        <div className="modal">
            {showSpecialCard ? (
                <div
                    className={"special-card special-card-" + props.special?.toLowerCase()}
                    onClick={() => setShowSpecialCard(false)}
                >
                    <div className="special-card-text">{props.special}</div>
                </div>
            ) : (
                <>
                    <div className={"question " + imageDetails.class} style={{ fontSize: props.size, backgroundImage: imageDetails.background }}>
                        {showAnswer ? answerText : props.question}
                        {showAnswer && props.special && winner !== null && (
                            <SpecialTeamPicker
                                teams={props.teams}
                                teamScores={props.teamScores}
                                answeredBy={winner}
                                specialPoints={props.specialPoints}
                                selected={selectedOtherTeam}
                                onSelect={setSelectedOtherTeam}
                            />
                        )}
                    </div>
                    <div className='App-flex-h' style={{alignItems: 'center', gap: '1em', flexWrap: 'wrap', justifyContent: 'center'}}>
                        {props.special && (
                            <span style={{
                                ...teamLabelStyle,
                                fontSize: '1.2em',
                                margin: '0 1em',
                                padding: '0.3em 0.8em',
                                borderRadius: '0.3em',
                                background: props.special === 'NAUGHTY' ? 'crimson' : 'green'
                            }}>
                                {props.special} ({props.specialPoints != null && props.specialPoints > 0 ? '+' : ''}{props.specialPoints})
                            </span>
                        )}
                        <span style={{ ...teamLabelStyle, fontSize: '1.2em', margin: '0 1em' }}>
                            {statusLabel}
                        </span>
                        {props.teams.map((team, i) => {
                            const isWinner = winner === i;
                            const isWrong = wrongTeams.includes(i);
                            return (
                                <span key={i} style={{ display: 'inline-flex', alignItems: 'center' }}>
                                    <button
                                        aria-label={`Award ${team}`}
                                        onClick={() => awardTo(i)}
                                        style={{
                                            background: isWinner ? 'green' : '#222',
                                            color: 'white',
                                            fontWeight: 'bold',
                                            minWidth: 100,
                                            opacity: isWrong && !isWinner ? 0.4 : 1,
                                            textDecoration: isWrong && !isWinner ? 'line-through' : 'none',
                                            cursor: 'pointer'
                                        }}
                                    >
                                        {team}{props.currentTeamTurn === i ? ' 🏁' : ''}
                                    </button>
                                    <button
                                        aria-label={`Mark ${team} wrong`}
                                        aria-pressed={isWrong}
                                        onClick={() => toggleWrong(i)}
                                        style={{
                                            background: isWrong ? 'crimson' : '#444',
                                            color: 'white',
                                            fontSize: '0.8em',
                                            marginLeft: 2,
                                            cursor: 'pointer'
                                        }}
                                    >
                                        ❌
                                    </button>
                                </span>
                            );
                        })}
                        {!showAnswer && (
                            <button
                                style={{ background: '#222', color: 'white', fontWeight: 'bold', minWidth: 120 }}
                                onClick={() => setShowAnswer(true)}
                            >
                                Answer
                            </button>
                        )}
                        {showAnswer && (
                            <button
                                style={{ background: '#222', color: 'white', fontWeight: 'bold', minWidth: 140, marginLeft: 16 }}
                                onClick={handleBackToBoard}
                            >
                                Back to Board
                            </button>
                        )}
                    </div>
                </>
            )}
        </div>
    );
}

export default BuzzerQuestion;
