import React from 'react';
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import './App.css';
import Game from './Game';
import NewGameWizard from './NewGameWizard';
import HostJoin from './HostJoin';
// The host's phone screens aren't needed to play on one screen, so they load on demand.
const HostSession = lazy(() => import('./HostSession'));
import { GameConfig, loadGameConfig, saveGameConfig } from './GameConfig';
import { useDisplayRemote } from './remote/useDisplayRemote';
import { TransportFactory, getTransportFactory } from './remote/transportFactory';
import {
  clearRoom,
  generateRoomCode,
  loadAcceptedHostToken,
  loadLastJoinedCode,
  loadRoomCode,
  readJoinParam,
  saveAcceptedHostToken,
  saveLastJoinedCode,
  saveRoomCode
} from './remote/roomCode';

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
  // 'join' and 'host' are this device acting as a host's phone: entering the room code,
  // then controlling the game. They never mix with the TV views.
  view: 'menu' | 'newGame' | 'game' | 'join' | 'host';
  // The code typed on the join screen, prefilled from ?join=CODE or the last visit.
  joinCode?: string;
  // The room the phone is hosting.
  hostCode?: string;
  teams: string[];
  config: GameConfig;
  initialCurrentTeam: number;
  initialNextTeam: number;
  // The host room that is open right now: the lobby while on wizard step 3, or the
  // game's room. It lives here, above both, so it stays open from lobby into game.
  roomCode?: string;
  // The host accepted for a resumed game's room.
  resumeToken?: string | null;
}

function App(props: {
  // How to open a host room. Defaults to the app's registered factory; null/absent
  // means host mode isn't offered. Must keep its identity between renders.
  createTransport?: TransportFactory | null
}) {
  const createTransport = props.createTransport !== undefined ? props.createTransport : getTransportFactory();
  const [state, setState] = useState<AppState>(() => {
    // A QR code opens /?join=CODE: go straight to the join screen with the code filled in.
    // (Not auto-connecting: opening a link shouldn't take the host seat by itself. The URL is
    // tidied in an effect, because this initializer runs twice under StrictMode.)
    const joinParam = createTransport ? readJoinParam(window.location.search) : null;
    return {
      view: joinParam != null ? 'join' : 'menu',
      joinCode: joinParam ?? undefined,
      teams: loadTeams(),
      config: loadGameConfig(),
      initialCurrentTeam: 0,
      initialNextTeam: 1
    };
  });
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('join')) {
      const url = new URL(window.location.href);
      url.searchParams.delete('join');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    }
  }, []);
  const remote = useDisplayRemote(state.roomCode, createTransport, state.resumeToken);

  // One code per wizard session: leaving step 3 and coming back reuses it.
  const lobbyCode = useRef<string | null>(null);
  const openLobby = useCallback(() => {
    if (lobbyCode.current == null) lobbyCode.current = generateRoomCode();
    const code = lobbyCode.current;
    setState(s => s.view === 'newGame' ? {...s, roomCode: code, resumeToken: null} : s);
  }, []);
  // Ignored once the game has started: starting a game unmounts the wizard, and the
  // room must carry on into the game rather than closing.
  const closeLobby = useCallback(() => {
    setState(s => s.view === 'newGame' ? {...s, roomCode: undefined} : s);
  }, []);

  return (
    <div className="App">
      {
        state.view === 'join' && createTransport ? <HostJoin
          initialCode={state.joinCode ?? loadLastJoinedCode() ?? undefined}
          onBack={() => setState({...state, view: 'menu', joinCode: undefined})}
          onConnect={code => {
            saveLastJoinedCode(code);
            setState({...state, view: 'host', joinCode: code, hostCode: code});
          }}
        ></HostJoin> : state.view === 'host' && createTransport && state.hostCode ? <Suspense
          fallback={<div className="App-flex-v" role="status">Loading…</div>}
        >
          <HostSession
            key={state.hostCode}
            code={state.hostCode}
            createTransport={createTransport}
            onLeave={() => setState({...state, view: 'join', hostCode: undefined})}
          ></HostSession>
        </Suspense> : state.view == 'game' ? <Game
          teams={state.teams}
          config={state.config}
          backToMenu={() => setState({...state, view: 'menu', roomCode: undefined, resumeToken: undefined})}
          initialCurrentTeam={state.initialCurrentTeam}
          initialNextTeam={state.initialNextTeam}
          remote={remote}
        ></Game> : state.view === 'newGame' ? <NewGameWizard
          initialConfig={state.config}
          host={createTransport ? { remote, open: openLobby, close: closeLobby } : undefined}
          onCancel={() => setState({...state, view: 'menu', roomCode: undefined})}
          onStart={(config, teams, initialCurrentTeam, initialNextTeam, remoteCode) => {
            localStorage.setItem('teams', JSON.stringify(teams));
            localStorage.setItem('points', JSON.stringify([]));
            localStorage.setItem('done', JSON.stringify([]));
            saveGameConfig(config);
            // A new game gets a new room: forget the old one and whichever phone hosted it.
            clearRoom();
            const hosted = remoteCode != null && remote != null && remote.code === remoteCode;
            if (hosted) {
              // Remember the room and its host so Resume Game can reopen it for the same phone.
              saveRoomCode(remoteCode);
              const token = remote.getToken();
              if (token != null) saveAcceptedHostToken(token);
            }
            lobbyCode.current = null;
            setState({
              view: 'game', teams, config, initialCurrentTeam, initialNextTeam,
              roomCode: hosted ? remoteCode : undefined
            });
          }}
        ></NewGameWizard> : <header className="App-flex-v App-header">
        <img src="/qqlogo.png"/>
        <a
          className="App-link"
          href="javascript:void(0);"
          onClick={() => {
            lobbyCode.current = null;
            setState({...state, view: 'newGame', roomCode: undefined});
          }}
        >
          Setup New Game
        </a>
        <a
          className={"App-link "+ (state.teams.length > 1 ? '': 'disabled')}
          href="javascript:void(0);"
          onClick={() => {
            if (state.teams.length > 1) {
              // A game that was hosted from a phone reopens its room so the phone can rejoin.
              const code = createTransport ? loadRoomCode() : null;
              setState({
                ...state,
                view: 'game',
                roomCode: code ?? undefined,
                resumeToken: code != null ? loadAcceptedHostToken() : null
              });
            }
          }}
        >
          Resume Game
        </a>
        {createTransport && (
          <a
            className="App-link"
            href="javascript:void(0);"
            onClick={() => setState({...state, view: 'join', hostCode: undefined})}
          >
            Join as Host
          </a>
        )}
      </header>
      }
    </div>
  );
}

export default App;
