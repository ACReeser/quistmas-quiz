import React from 'react';
import './App.css';
import SpecialTeamPicker from './SpecialTeamPicker';
import SpecialCard from './SpecialCard';
import QuestionText from './QuestionText';
import { QuestionRow } from './QuestionSets';
import { GameAction, QuestionFlowState, activeScoopTeam, nextScoopTeam } from './game/gameState';

// Round robin question. Purely presentational: all state lives in `flow` and every
// button dispatches a GameAction. With showControls=false (a remote host is driving)
// only the question, special card, status labels and scores are shown.
function Question(props: {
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
    const scoopedBy = flow.rr.scoopedBy;

    const imageDetails = {
        background: row.imgSrc != null ? `url(${row.imgSrc})` : '',
        class: row.imgSrc != null ? 'is-image' : '',
    };
    const answerText = row.imgSrc != null ? row.answer : 'A: ' + row.answer;
    const teamLabelStyle = { color: 'white', fontWeight: 'bold' };

    // Team currently "active" for answering
    const activeTeam = teams[activeScoopTeam(flow, props.currentTeamTurn)] || '';
    const nextScoopIndex = nextScoopTeam(flow);
    const nextScoop = nextScoopIndex != null ? teams[nextScoopIndex] || '' : '';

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
                        {showControls && showAnswer && row.special && scoopedBy !== null && (
                            <SpecialTeamPicker
                                teams={teams}
                                teamScores={props.teamScores}
                                answeredBy={scoopedBy}
                                specialPoints={row.specialPoints}
                                selected={flow.specialOtherTeam}
                                onSelect={(team) => dispatch({ type: 'pickSpecialTeam', team })}
                            />
                        )}
                    </QuestionText>
                    <div className='App-flex-h' style={{alignItems: 'center', gap: '1em'}}>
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
                    {!showAnswer
                        ? 'Up: ' + activeTeam
                        : (scoopedBy === null)
                            ? 'No points'
                            : (scoopedBy === props.currentTeamTurn)
                                ? `Answered by: ${teams[props.currentTeamTurn]}`
                                : `Scooped by: ${teams[scoopedBy]}`
                    }
                        </span>
                {showControls && (<>
                <button
                    style={{ background: 'green', color: 'white', fontWeight: 'bold', minWidth: 100, marginRight: 8, opacity: !showAnswer ? 1 : 0.5, cursor: !showAnswer ? 'pointer' : 'not-allowed' }}
                    onClick={() => dispatch({ type: 'rrCorrect' })}
                    disabled={showAnswer}
                >
                    Correct ✅
                </button>
                <button
                    style={{ background: 'crimson', color: 'white', fontWeight: 'bold', minWidth: 100, marginRight: 16, opacity: !showAnswer ? 1 : 0.5, cursor: !showAnswer ? 'pointer' : 'not-allowed' }}
                    onClick={() => dispatch({ type: 'rrIncorrect' })}
                    disabled={showAnswer}
                >
                    Incorrect ❌
                </button>
                </>)}
                {nextScoop && !showAnswer && (
                    <span style={{ ...teamLabelStyle, fontSize: '1em', marginLeft: 8 }}>
                        Scoop: {nextScoop}
                    </span>
                )}
                {showControls && !showAnswer && (<button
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

export default Question;
