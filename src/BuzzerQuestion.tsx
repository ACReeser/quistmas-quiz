import React from 'react';
import './App.css';
import SpecialTeamPicker from './SpecialTeamPicker';
import SpecialCard from './SpecialCard';
import QuestionText from './QuestionText';
import { QuestionRow } from './QuestionSets';
import { GameAction, QuestionFlowState } from './game/gameState';

// Buzzer-mode question: any team may buzz in. The host (who runs the physical buzzers)
// awards the team that answered correctly, or marks teams wrong to remind everyone
// they are locked out. No points are deducted for a wrong buzz.
// Purely presentational: all state lives in `flow` and every button dispatches a GameAction.
// With showControls=false (a remote host is driving) the teams are shown but not clickable.
function BuzzerQuestion(props: {
    flow: QuestionFlowState,
    teams: string[],
    teamScores: number[],
    row: QuestionRow,
    currentTeamTurn: number,
    dispatch: (action: GameAction) => void,
    showControls: boolean
}) {
    const { flow, teams, row, dispatch, showControls } = props;
    const showAnswer = flow.phase === 'answer';
    const { winner, wrongTeams } = flow.buzzer;

    const imageDetails = {
        background: row.imgSrc != null ? `url(${row.imgSrc})` : '',
        class: row.imgSrc != null ? 'is-image' : '',
    };
    const answerText = row.imgSrc != null ? row.answer : 'A: ' + row.answer;
    const teamLabelStyle = { color: 'white', fontWeight: 'bold' };

    const statusLabel = !showAnswer
        ? 'Buzz in!'
        : winner !== null
            ? `Answered by: ${teams[winner]}`
            : 'No points';

    return (
        <div className="modal">
            {flow.phase === 'special' ? (
                <SpecialCard
                    special={row.special}
                    interactive={showControls}
                    onDismiss={() => dispatch({ type: 'dismissSpecial' })}
                />
            ) : (
                <>
                    <QuestionText
                        text={showAnswer ? answerText : row.question}
                        className={imageDetails.class}
                        backgroundImage={imageDetails.background}
                    >
                        {showControls && showAnswer && row.special && winner !== null && (
                            <SpecialTeamPicker
                                teams={teams}
                                teamScores={props.teamScores}
                                answeredBy={winner}
                                specialPoints={row.specialPoints}
                                selected={flow.specialOtherTeam}
                                onSelect={(team) => dispatch({ type: 'pickSpecialTeam', team })}
                            />
                        )}
                    </QuestionText>
                    <div className='App-flex-h' style={{alignItems: 'center', gap: '1em', flexWrap: 'wrap', justifyContent: 'center'}}>
                        {row.special && (
                            <span style={{
                                ...teamLabelStyle,
                                fontSize: '1.2em',
                                margin: '0 1em',
                                padding: '0.3em 0.8em',
                                borderRadius: '0.3em',
                                background: row.special === 'NAUGHTY' ? 'crimson' : 'green'
                            }}>
                                {row.special} ({row.specialPoints != null && row.specialPoints > 0 ? '+' : ''}{row.specialPoints})
                            </span>
                        )}
                        <span style={{ ...teamLabelStyle, fontSize: '1.2em', margin: '0 1em' }}>
                            {statusLabel}
                        </span>
                        {teams.map((team, i) => {
                            const isWinner = winner === i;
                            const isWrong = wrongTeams.includes(i);
                            const teamLabel = team + (props.currentTeamTurn === i ? ' 🏁' : '');
                            if (!showControls) {
                                // Display only: show who is locked out / who won.
                                return (
                                    <span key={i} style={{
                                        ...teamLabelStyle,
                                        padding: '0.3em 0.8em',
                                        borderRadius: '0.3em',
                                        background: isWinner ? 'green' : isWrong ? 'crimson' : '#222',
                                        textDecoration: isWrong && !isWinner ? 'line-through' : 'none'
                                    }}>
                                        {teamLabel}
                                    </span>
                                );
                            }
                            // One connected group: [team label][✅ correct][❌ wrong], no gaps.
                            const segment: React.CSSProperties = {
                                height: 44,
                                margin: 0,
                                border: 'none',
                                borderRadius: 0,
                                color: 'white',
                                fontSize: '1em',
                                cursor: 'pointer'
                            };
                            return (
                                <span key={i} role="group" aria-label={team} style={{
                                    display: 'inline-flex',
                                    alignItems: 'stretch',
                                    overflow: 'hidden',
                                    borderRadius: 8,
                                    border: '2px solid #888'
                                }}>
                                    <span style={{
                                        ...teamLabelStyle,
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        height: 44,
                                        padding: '0 0.8em',
                                        background: isWinner ? 'green' : '#222',
                                        opacity: isWrong && !isWinner ? 0.5 : 1,
                                        textDecoration: isWrong && !isWinner ? 'line-through' : 'none'
                                    }}>
                                        {teamLabel}
                                    </span>
                                    <button
                                        aria-label={`Award ${team}`}
                                        title="Correct answer"
                                        aria-pressed={isWinner}
                                        onClick={() => dispatch({ type: 'buzzAward', team: i })}
                                        style={{
                                            ...segment,
                                            minWidth: 52,
                                            background: isWinner ? '#1b8a3a' : '#3a3a3a',
                                            borderLeft: '2px solid #888'
                                        }}
                                    >
                                        ✅
                                    </button>
                                    <button
                                        aria-label={`Mark ${team} wrong`}
                                        title="Wrong answer"
                                        aria-pressed={isWrong}
                                        onClick={() => dispatch({ type: 'buzzToggleWrong', team: i })}
                                        style={{
                                            ...segment,
                                            minWidth: 52,
                                            background: isWrong ? 'crimson' : '#3a3a3a',
                                            borderLeft: '2px solid #888'
                                        }}
                                    >
                                        ❌
                                    </button>
                                </span>
                            );
                        })}
                        {showControls && !showAnswer && (
                            <button
                                style={{ background: '#222', color: 'white', fontWeight: 'bold', minWidth: 120 }}
                                onClick={() => dispatch({ type: 'revealAnswer' })}
                            >
                                Answer
                            </button>
                        )}
                        {showControls && showAnswer && (
                            <button
                                style={{ background: '#222', color: 'white', fontWeight: 'bold', minWidth: 140, marginLeft: 16 }}
                                onClick={() => dispatch({ type: 'closeQuestion' })}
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
