import React from 'react';
import { useState } from 'react';
import './App.css';
import Game from './Game';
import NewGameWizard from './NewGameWizard';
import { GameConfig, loadGameConfig, saveGameConfig } from './GameConfig';

function loadTeams(): string[]{
  const ts = localStorage.getItem('teams');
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

interface AppState {
  view: 'menu' | 'newGame' | 'game';
  teams: string[];
  config: GameConfig;
  initialCurrentTeam: number;
  initialNextTeam: number;
}

function App() {
  const [state, setState] = useState<AppState>(() => ({
    view: 'menu',
    teams: loadTeams(),
    config: loadGameConfig(),
    initialCurrentTeam: 0,
    initialNextTeam: 1
  }));
  return (
    <div className="App">
      {
        state.view == 'game' ? <Game
          teams={state.teams}
          config={state.config}
          backToMenu={() => setState({...state, view: 'menu'})}
          initialCurrentTeam={state.initialCurrentTeam}
          initialNextTeam={state.initialNextTeam}
        ></Game> : state.view === 'newGame' ? <NewGameWizard
          initialConfig={state.config}
          onCancel={() => setState({...state, view: 'menu'})}
          onStart={(config, teams, initialCurrentTeam, initialNextTeam) => {
            localStorage.setItem('teams', JSON.stringify(teams));
            localStorage.setItem('points', JSON.stringify([]));
            localStorage.setItem('done', JSON.stringify([]));
            saveGameConfig(config);
            setState({view: 'game', teams, config, initialCurrentTeam, initialNextTeam});
          }}
        ></NewGameWizard> : <header className="App-flex-v App-header">
        <img src="/qqlogo.png"/>
        <a
          className="App-link"
          href="javascript:void(0);"
          onClick={() => {setState({...state, view: 'newGame'})}}
        >
          Setup New Game
        </a>
        <a
          className={"App-link "+ (state.teams.length > 1 ? '': 'disabled')}
          href="javascript:void(0);"
          onClick={() => {
            if (state.teams.length > 1) {
              setState({...state, view: 'game'})}
            }
          }
        >
          Resume Game
        </a>
      </header>
      }
    </div>
  );
}

export default App;
