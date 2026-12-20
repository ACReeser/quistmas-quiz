import React, { useEffect, useReducer, useRef } from 'react';
import './App.css';
import Question from './Question';
import BuzzerQuestion from './BuzzerQuestion';
import HostStatusBanner from './HostStatusBanner';
import type { DisplayRemote } from './remote/useDisplayRemote';
import { toGameAction } from './remote/protocol';
import { buildSnapshot } from './remote/snapshot';
import { cloneCategories, getQuestionSet } from './QuestionSets';
import { GameConfig } from './GameConfig';
import {
  GameAction,
  IGameState,
  answeredCells,
  beginGameState,
  gameReducer,
  makeScoopOrder,
  questionRow
} from './game/gameState';

function loadZeroedQuestions(): {cat: number, i: number}[]{
  const ts = localStorage.getItem('done');
  if (ts != null && ts.length > 0 && ts != 'null'){
    const parsed = JSON.parse(ts);
    if (Array.isArray(parsed))
      return parsed;
    else
      return [];
  } else {
    return [];
  }
}
function loadPoints(): number[]{
  const ts = localStorage.getItem('points');
  if (ts != null && ts.length > 0 && ts != 'null'){
    const parsed = JSON.parse(ts);
    if (Array.isArray(parsed))
      return parsed;
    else
      return [];
  } else {
    return [];
  }
}

function Game(props: {
  teams: string[],
  config: GameConfig,
  backToMenu: () => void,
  initialCurrentTeam?: number,
  initialNextTeam?: number,
  // The host's phone, if the game was started with one. While it is connected it drives
  // the game and this screen only displays; if it drops, the on-screen controls come back.
  remote?: DisplayRemote | null,
  // Overrides the above: false hides the board and question buttons so the screen only displays.
  controlsEnabled?: boolean
}) {
  const remote = props.remote ?? null;
  const controlsEnabled = props.controlsEnabled ?? remote?.hostStatus !== 'connected';
  const [state, dispatch] = useReducer(
    (s: IGameState, action: GameAction) => gameReducer(s, action, props.config, props.teams),
    undefined,
    () => {
      const template = beginGameState(
        cloneCategories(getQuestionSet(props.config.questionSetId)),
        props.teams,
        props.initialCurrentTeam ?? 0,
        props.initialNextTeam ?? ((props.teams.length > 1) ? 1 : 0)
      );
      loadZeroedQuestions().forEach((q) => {
        if (q.cat != null && q.i != null){
          const row = template.categories[q.cat]?.rows[q.i];
          if (row) row.points = null;
        }
      });
      loadPoints().forEach((points, i) => {
        if (template.pointSum[i] != null)
          template.pointSum[i] = points;
      });
      return template;
    }
  );

  // Save progress so Resume Game can pick it up.
  useEffect(() => {
    localStorage.setItem('points', JSON.stringify(state.pointSum));
    localStorage.setItem('done', JSON.stringify(answeredCells(state.categories)));
  }, [state.pointSum, state.categories]);

  // Tell the host's phone what is going on (it also sees the answer, which we don't show).
  const sendSnapshot = remote?.sendSnapshot;
  useEffect(() => {
    sendSnapshot?.(buildSnapshot({ status: 'playing', teams: props.teams, config: props.config, game: state }));
  }, [sendSnapshot, state, props.teams, props.config]);

  // Actions from the host's phone go through the same reducer as taps on this screen.
  // The scoop order is random, so the TV makes it, from the latest state.
  const latest = useRef({ state, teamCount: props.teams.length });
  latest.current = { state, teamCount: props.teams.length };
  const onRemoteAction = remote?.onAction;
  useEffect(() => {
    if (!onRemoteAction) return;
    return onRemoteAction(action => {
      const { state: current, teamCount } = latest.current;
      dispatch(toGameAction(action, () => makeScoopOrder(teamCount, current.currentTeamTurn)));
    });
  }, [onRemoteAction]);

  // BuzzerQuestion ignores the round robin parts of the flow; both take the same props.
  const QuestionComponent = props.config.flowType === 'buzzer' ? BuzzerQuestion : Question;
  const zoomQuestion = (catI: number, rowI: number) => {
    return () => {
      // The scoop order is random, so it's made here and passed in to keep the reducer pure.
      dispatch({
        type: 'openQuestion',
        catI,
        rowI,
        scoopOrder: makeScoopOrder(props.teams.length, state.currentTeamTurn)
      });
    }
  }
  // Sets have 3-5 categories, so the board is built from the data.
  const rowCount = Math.max(0, ...state.categories.map(c => c.rows.length));
  const rowIndices = Array.from({length: rowCount}, (_, i) => i);
  const currentRow = questionRow(state);
  return (
    <div className='App-flex-v'>
      {remote && <HostStatusBanner code={remote.code} status={remote.hostStatus} />}
      <div>
        <table className='jeopardy'>
          <thead>
            <tr>
              {
                state.categories.map((cat, catI) => <th key={catI}>{cat.name}</th>)
              }
            </tr>
            {
              rowIndices.map((rowI) => (
                <tr key={rowI}>
                  {
                    state.categories.map((cat, catI) => (
                      <td key={catI} onClick={controlsEnabled ? zoomQuestion(catI, rowI) : undefined}>{cat.rows[rowI]?.points}</td>
                    ))
                  }
                </tr>
              ))
            }
          </thead>
        </table>
      </div>
      <div className='App-flex-h'>
        <div className='App-flex-grow'>
          <img src="/qqlogo.png" className='logo-tiny' onClick={() => props.backToMenu()}/>
        </div>
        {
          props.teams.map((team, i) => {
            return <div className='App-flex-grow team-display App-flex-v-small h-14vh' key={i}>
              <div className="team-display-name">{team}{state.currentTeamTurn === i ? ' 🏁' : ''}</div>
              <div className="team-display-points">{state.pointSum[i]} points</div>
            </div>
          })
        }
      </div>
      {
        // props.config.flowType selects how a question is played.
        state.question != null && currentRow != null ?
        <QuestionComponent
          flow={state.question}
          teams={props.teams}
          teamScores={state.pointSum}
          row={currentRow}
          currentTeamTurn={state.currentTeamTurn}
          dispatch={dispatch}
          showControls={controlsEnabled}
        ></QuestionComponent> : null
      }
    </div>
  );
}

export default Game;
