import React, { useState } from 'react';
import './App.css';
import Question from './Question';
import BuzzerQuestion from './BuzzerQuestion';
import { Category, cloneCategories, getQuestionSet } from './QuestionSets';
import { GameConfig } from './GameConfig';

// Randomly assigns NAUGHTY and NICE squares (2 of each) to eligible questions
// Eligible = 200, 300, or 400 point questions (not 100 or 500)
// Evenly distributed across categories and point values
function assignSpecialSquares(categories: IGameState['categories']) {
  // Build list of eligible squares (row indices 1, 2, 3 = 200, 300, 400 points)
  const eligible: {catI: number, rowI: number}[] = [];
  for (let catI = 0; catI < categories.length; catI++) {
    for (let rowI = 1; rowI <= 3; rowI++) { // Skip row 0 (100) and row 4 (500)
      eligible.push({catI, rowI});
    }
  }
  
  // Shuffle the eligible squares using Fisher-Yates algorithm
  for (let i = eligible.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [eligible[i], eligible[j]] = [eligible[j], eligible[i]];
  }
  
  // Try to pick 4 squares with good distribution
  // Strategy: Pick from shuffled list but try to avoid same category/row when possible
  const picked: {catI: number, rowI: number}[] = [];
  const usedCats = new Set<number>();
  const usedRows = new Set<number>();
  
  // First pass: try to pick with maximum diversity
  for (const square of eligible) {
    if (picked.length >= 4) break;
    if (!usedCats.has(square.catI) && !usedRows.has(square.rowI)) {
      picked.push(square);
      usedCats.add(square.catI);
      usedRows.add(square.rowI);
    }
  }
  
  // Second pass: fill remaining slots with any available squares
  for (const square of eligible) {
    if (picked.length >= 4) break;
    if (!picked.some(p => p.catI === square.catI && p.rowI === square.rowI)) {
      picked.push(square);
    }
  }
  
  // Assign first 2 as NAUGHTY, last 2 as NICE
  // Also compute specialPoints: half of the question points, negative for NAUGHTY, positive for NICE
  for (let i = 0; i < picked.length; i++) {
    const {catI, rowI} = picked[i];
    const isNaughty = i < 2;
    categories[catI].rows[rowI].special = isNaughty ? 'NAUGHTY' : 'NICE';
    const points = categories[catI].rows[rowI].points;
    if (points) {
      categories[catI].rows[rowI].specialPoints = isNaughty ? -Math.floor(points / 2) : Math.floor(points / 2);
    }
  }
}

interface IGameState{
  categories: Category[],
  pointSum: number[],
  currentQuestion?: {
    question: string, 
    categoryI: number, 
    rowI: number, 
    size: string, 
    answer: string,
    imgSrc?: string,
    special?: 'NAUGHTY' | 'NICE',
    specialPoints?: number
  },
  currentTeamTurn: number,
  nextTeamTurn: number
}

function beginGameState(categories: Category[], teams: string[], initialCurrentTeam: number = 0, initialNextTeam: number = 1): IGameState{
  const gameState: IGameState = {
    categories,
    pointSum: teams.map(x => 0),
    currentTeamTurn: initialCurrentTeam,
    nextTeamTurn: initialNextTeam
  };
  
  // Assign NAUGHTY and NICE squares
  assignSpecialSquares(gameState.categories);
  
  return gameState;
}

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
  initialNextTeam?: number
}) {
  const [state, setState] = useState<IGameState>(() => {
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
    return template
  });
  // BuzzerQuestion ignores nextTeamTurn; both take the same props otherwise.
  const QuestionComponent = props.config.flowType === 'buzzer' ? BuzzerQuestion : Question;
  const zoomQuestion =(catI: number, rowI: number) => {
    return () => {
      const cat = state.categories[catI];
      if (cat){
        const row = cat.rows[rowI];
        if (row){
          setState({
            ...state,
            currentQuestion: {
              question: row.question, 
              categoryI: catI, 
              rowI: rowI, 
              size: row.size, 
              answer: row.answer,
              imgSrc: row.imgSrc,
              special: row.special,
              specialPoints: row.specialPoints
            }
          });
        }
      }
    }
  }
  // Sets have 3-5 categories, so the board is built from the data.
  const rowCount = Math.max(0, ...state.categories.map(c => c.rows.length));
  const rowIndices = Array.from({length: rowCount}, (_, i) => i);
  return (
    <div className='App-flex-v'>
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
                      <td key={catI} onClick={zoomQuestion(catI, rowI)}>{cat.rows[rowI]?.points}</td>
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
        state.currentQuestion != null ?
        <QuestionComponent
          teams={props.teams}
          teamScores={state.pointSum}
          question={state.currentQuestion.question}
          size={state.currentQuestion.size}
          answer={state.currentQuestion.answer}
          imgSrc={state.currentQuestion.imgSrc}
          currentTeamTurn={state.currentTeamTurn}
          nextTeamTurn={state.nextTeamTurn}
          special={state.currentQuestion.special}
          specialPoints={state.currentQuestion.specialPoints}
          close={(teamIndexForPoints: number, naughtyNiceTeamIndex?: number) => {
            // Copy categories as an array (spreading into {} would turn it into an object).
            const categories = state.categories.map(c => ({...c, rows: c.rows.map(r => ({...r}))}));
            const newPoints = [...state.pointSum];
            let newCurrent = state.currentTeamTurn;
            let newNext = state.nextTeamTurn;
            if (state.currentQuestion){
              if (teamIndexForPoints > -1){
                const questionPoints = categories[state.currentQuestion.categoryI].rows[state.currentQuestion.rowI].points;
                if (questionPoints && newPoints[teamIndexForPoints] != null){
                  newPoints[teamIndexForPoints] += questionPoints;
                }
                // Apply special points to other team if this is a special question
                if (naughtyNiceTeamIndex != null && naughtyNiceTeamIndex >= 0 && state.currentQuestion.specialPoints != null) {
                  if (newPoints[naughtyNiceTeamIndex] != null) {
                    newPoints[naughtyNiceTeamIndex] = Math.max(0, newPoints[naughtyNiceTeamIndex] + state.currentQuestion.specialPoints);
                  }
                }
                localStorage.setItem('points', JSON.stringify(newPoints));
              }
              categories[state.currentQuestion.categoryI].rows[state.currentQuestion.rowI].points = null;
              localStorage.setItem('done', JSON.stringify(loadZeroedQuestions().concat([{cat: state.currentQuestion.categoryI, i: state.currentQuestion.rowI}])));
              if (teamIndexForPoints > -1) {
                if (props.config.flowType === 'buzzer') {
                  // Buzzer: the team that answered correctly takes the flag.
                  newCurrent = teamIndexForPoints;
                  newNext = (teamIndexForPoints + 1) % props.teams.length;
                } else {
                  // Round robin: advance the turn if a team was selected
                  newCurrent = state.nextTeamTurn;
                  newNext = (state.nextTeamTurn + 1) % props.teams.length;
                }
              }
            }
            setState({
              ...state,
              currentQuestion: undefined,
              categories: categories,
              pointSum: newPoints,
              currentTeamTurn: newCurrent,
              nextTeamTurn: newNext
            })
          }}
        ></QuestionComponent> : null
      }
    </div>
  );
}

export default Game;
